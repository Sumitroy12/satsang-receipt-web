import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
globalThis.MockDurableObject = class { constructor(ctx, env) { this.ctx = ctx; this.env = env; } };
const source = (await readFile(new URL('./worker.js', import.meta.url), 'utf8')).replace("import { DurableObject } from 'cloudflare:workers';", 'const DurableObject = globalThis.MockDurableObject;');
const { FirebaseGateway, default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const uid = 'htiCS5C7yggaRU4g654FLaQAX5l2';
const project = 'demo-satsang';
function token(sub) { const now = Math.floor(Date.now() / 1000); return Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub, user_id: sub, aud: project, iss: 'https://securetoken.google.com/' + project, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password' } })).toString('base64url') + '.'; }
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, options) => originalFetch(String(url).replace('https://firestore.googleapis.com', 'http://127.0.0.1:8089'), options);
const base = 'http://127.0.0.1:8089/v1/projects/' + project + '/databases/(default)/documents';
function gateway() { const db = new DatabaseSync(':memory:'); const g = new FirebaseGateway({ storage: { sql: { exec(sql,...args) { const rows = db.prepare(sql).all(...args); return { toArray: () => rows }; } }, transactionSync(fn) { db.exec('BEGIN'); try { const result=fn(); db.exec('COMMIT'); return result; } catch(e) { db.exec('ROLLBACK'); throw e; } } } }, { FIREBASE_PROJECT: project }); g.bearer = async () => token(uid); return g; }
function operation() { return { requestId: crypto.randomUUID(), edit: false, row: { receipt: { epochDay: Math.floor(Date.UTC(2026, 10, 1) / 86400000), donorName: 'Emulator donor', phone: null, address: '', refNo: '', note: '', cancelReason: '', payMode: 'CASH', lang: 'en', status: 'ACTIVE', sendState: 'NOT_SENT', custom: [] }, items: [{ headId: 1, nameHi: 'Donation', nameBn: 'Donation', nameEn: 'Donation', amountPaise: 10100 }] } }; }

test('shared login rejects invalid/expired sessions and enforces login and read limits', async () => {
  const g = gateway(); g.env.SHARED_PASSWORD = 'test-only-shared-password';
  for (let i=0;i<10;i++) await assert.rejects(g.login('incorrect','attacker-ip'), /Incorrect staff password/);
  await assert.rejects(g.login('incorrect','attacker-ip'), /Too many requests/);
  const session = await g.login('test-only-shared-password','staff-ip');
  await assert.rejects(g.authorize('invalid','other-ip',false), /Please sign in/);
  for (let i=0;i<120;i++) await g.authorize(session,'staff-ip',false);
  await assert.rejects(g.authorize(session,'staff-ip',false), /Too many requests/);
  g.sql.exec('UPDATE sessions SET expires=0');
  await assert.rejects(g.authorize(session,'fresh-ip',false), /Please sign in/);
});

test('public mandir branding exposes only a bounded photo, never private settings', async () => {
  const g=gateway();
  await g.saveConfig({kind:'settings',value:{templePhotoDataUrl:'data:image/jpeg;base64,dGVzdA==',devPinHash:'private-pin-hash',signatureDataUrl:'private-signature',uiLang:'hi'}});
  assert.deepEqual(await g.branding('visitor'),{templePhotoDataUrl:'data:image/jpeg;base64,dGVzdA=='});
  await g.saveConfig({kind:'settings',value:{templePhotoDataUrl:'https://outside.example/photo'}});
  assert.deepEqual(await g.branding('visitor'),{templePhotoDataUrl:''});
});

test('staff registration requires approval, keeps passwords hashed, and revokes sessions', async () => {
  const g=gateway();g.env.SHARED_PASSWORD='administrator-secret';g.env.FIREBASE_EMAIL='owner@example.com';
  const registration={name:'Temple staff',email:' Staff@Example.com ',password:'staff-password-2026'};
  await g.register(registration,'register-ip');
  const person=(await g.staffAccounts())[0];
  assert.equal(person.status,'pending');assert.equal(person.email,'staff@example.com');
  assert.equal('hash' in person,false);
  const stored=g.rows('SELECT hash,salt FROM staff')[0];assert.notEqual(stored.hash,registration.password);assert.ok(stored.salt);
  await assert.rejects(g.login(registration.password,'login-ip','staff@example.com'),/waiting for administrator/);
  await assert.rejects(g.login('incorrect','bad-ip','staff@example.com'),/incorrect/);
  await assert.rejects(g.register({...registration,email:'owner@example.com'},'another-ip'),/already has an account/);
  await assert.rejects(g.register(registration,'another-ip'),/already has an account/);
  await assert.rejects(g.register({...registration,email:'other@example.com',password:'short'},'another-ip'),/12 to 128/);
  await g.updateStaff({id:person.id,status:'active'});
  const session=await g.login(registration.password,'login-ip','staff@example.com');
  assert.equal((await g.authorize(session,'login-ip',false)).role,'staff');
  const env={ALLOWED_ORIGIN:'https://mandir.example',GATEWAY:{getByName:()=>g}};
  const denied=await worker.fetch(new Request('https://api.example/staff',{headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session}}),env);
  assert.equal(denied.status,403,'staff cannot list or approve accounts');
  const deniedWrite=await worker.fetch(new Request('https://api.example/staff',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({id:person.id,status:'active'})}),env);
  assert.equal(deniedWrite.status,403);
  const admin=await g.login('administrator-secret','admin-ip','owner@example.com');
  assert.equal((await g.authorize(admin,'admin-ip',false)).role,'admin');
  await g.updateStaff({id:person.id,status:'disabled'});
  await assert.rejects(g.authorize(session,'login-ip',false),/Please sign in/);
  await assert.rejects(g.login(registration.password,'login-ip','staff@example.com'),/does not have access/);
  await g.signOut(admin);await assert.rejects(g.authorize(admin,'admin-ip',false),/Please sign in/);
});

test('Firebase gateway and deployed-rule source: concurrency, retries, stale edits, and unauthorized access', async () => {
  await originalFetch('http://127.0.0.1:8089/emulator/v1/projects/' + project + '/databases/(default)/documents', { method: 'DELETE' });
  const g = gateway();
  assert.equal((await originalFetch(base + '/receipts')).status, 403, 'anonymous access must be denied');
  assert.equal((await originalFetch(base + '/receipts', { headers: { Authorization: 'Bearer ' + token('outsider') } })).status, 403, 'other authenticated users must be denied');
  const operations = Array.from({ length: 5 }, operation);
  const results = await Promise.all(operations.map(op => g.save(op)));
  assert.deepEqual(results.map(r => r.data.receipt.seq).sort((a,b) => a-b), [1,2,3,4,5]);
  assert.equal((await g.save(operations[0])).data.receipt.id, results[0].data.receipt.id, 'retry must reuse the original receipt');
  const row = results[0].data;
  const edited = await g.save({ requestId: crypto.randomUUID(), edit: true, row: { ...row, receipt: { ...row.receipt, donorName: 'Corrected name' } } });
  assert.equal(edited.data.receipt.seq, row.receipt.seq);
  assert.equal(edited.data.receipt.cloudRevision, 2);
  await assert.rejects(g.save({ requestId: crypto.randomUUID(), edit: true, row }), /changed on another device/);
  const bad = await originalFetch(base + ':commit', { method: 'POST', headers: { Authorization: 'Bearer ' + token(uid), 'Content-Type': 'application/json' }, body: JSON.stringify({ writes: [{ update: { name: 'projects/' + project + '/databases/(default)/documents/register/numbering', fields: { lastId: { integerValue: '999' } } } }] }) });
  assert.equal(bad.status, 403, 'counter cannot be advanced without its receipt and operation');
  const list = await g.list(null); assert.equal(list.rows.length, 5);
  const changes = await g.list(list.cursor); assert.ok(changes.rows.length >= 1 && changes.rows.length <= 5);
  assert.equal((await g.config('heads')).length, 3);
  await g.saveConfig({ kind: 'settings', value: { setupDone: true, mandirName: { hi: 'Mandir', bn: 'Mandir', en: 'Mandir' } } });
  assert.equal((await g.config('settings')).setupDone, true);
  const created = await g.saveConfig({ kind: 'head', value: { id: 0, nameHi: 'New', nameBn: 'New', nameEn: 'New', sort: 3, active: true, quickAmounts: '' } });
  assert.equal(created.id, 4);
  assert.equal((await g.config('heads')).length, 4);
});
