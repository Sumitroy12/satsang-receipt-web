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
  // The IP limit is separate from the account lock: keep resetting the lock so only the IP limit applies.
  for (let i=0;i<10;i++) { await assert.rejects(g.login('incorrect','attacker-ip'), /Incorrect staff password/); g.setState('admin',{fails:0}); }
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
  await assert.rejects(g.register({...registration,email:'other@example.com',password:'abc'},'another-ip'),/4 to 128/);
  await g.updateStaff({id:person.id,status:'active'},{role:'admin',isOwner:true});
  const session=await g.login(registration.password,'login-ip','staff@example.com');
  assert.equal((await g.authorize(session,'login-ip',false)).role,'staff');
  const env={ALLOWED_ORIGIN:'https://mandir.example',GATEWAY:{getByName:()=>g}};
  const denied=await worker.fetch(new Request('https://api.example/staff',{headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session}}),env);
  assert.equal(denied.status,403,'staff cannot list or approve accounts');
  const deniedWrite=await worker.fetch(new Request('https://api.example/staff',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({id:person.id,status:'active'})}),env);
  assert.equal(deniedWrite.status,403);
  const deniedConfig=await worker.fetch(new Request('https://api.example/config',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({kind:'settings',value:{}})}),env);
  assert.equal(deniedConfig.status,403,'staff cannot change settings');
  const deniedRegister=await worker.fetch(new Request('https://api.example/collections',{method:'POST',headers:{Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'},body:JSON.stringify({name:'x',mandirName:'x',mandirCode:'XX',area:'',status:'open'})}),env);
  assert.equal(deniedRegister.status,403,'staff cannot create or manage registers');
  const admin=await g.login('administrator-secret','admin-ip','owner@example.com');
  assert.equal((await g.authorize(admin,'admin-ip',false)).role,'admin');
  await g.updateStaff({id:person.id,status:'disabled'},{role:'admin',isOwner:true});
  await assert.rejects(g.authorize(session,'login-ip',false),/Please sign in/);
  await assert.rejects(g.login(registration.password,'login-ip','staff@example.com'),/does not have access/);
  await g.signOut(admin);await assert.rejects(g.authorize(admin,'admin-ip',false),/Please sign in/);
});

test('owner delegates approval to admins, roles cannot be self-elevated, and demotion takes effect immediately', async () => {
  const g=gateway();g.env.SHARED_PASSWORD='owner-password';g.env.FIREBASE_EMAIL='owner@example.com';
  const owner={role:'admin',isOwner:true};
  await g.register({name:'Delegated admin',email:'admin@example.com',password:'test-password-12345'},'admin-register');
  const admin=(await g.staffAccounts())[0];
  await g.updateStaff({id:admin.id,status:'active'},owner);
  const session=await g.login('test-password-12345','admin-login','admin@example.com');
  await assert.rejects(g.updateStaff({id:admin.id,status:'active',role:'admin'},{role:'staff'}),/Administrator access/);
  await g.updateStaff({id:admin.id,status:'active',role:'admin'},owner);
  const identity=await g.authorize(session,'admin-api',false);
  assert.equal(identity.role,'admin');assert.equal(identity.isOwner,false);
  await g.register({name:'Pending staff',email:'pending@example.com',password:'pending-password-123'},'staff-register');
  const pending=(await g.staffAccounts()).find(p=>p.email==='pending@example.com');
  const env={ALLOWED_ORIGIN:'https://mandir.example',GATEWAY:{getByName:()=>g}};
  const headers={Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'};
  const call=body=>worker.fetch(new Request('https://api.example/staff',{method:'POST',headers,body:JSON.stringify(body)}),env);
  assert.equal((await call({id:pending.id,status:'active'})).status,200,'delegated admin approves staff');
  assert.equal((await call({id:pending.id,status:'active',role:'admin'})).status,403,'only owner grants admin');
  assert.equal((await call({id:admin.id,status:'disabled'})).status,403,'delegated admin cannot disable admins');
  await g.updateStaff({id:admin.id,status:'active',role:'staff'},owner);
  assert.equal((await g.authorize(session,'admin-api',false)).role,'staff');
  assert.equal((await call({id:pending.id,status:'disabled'})).status,403,'old session loses admin privileges immediately');
  await assert.rejects(g.updateStaff({id:'admin',status:'disabled'},owner),/not found/,'owner account cannot be changed through staff endpoint');
});

test('passwords: change, lock after five wrong tries, forgot, unlock and reset', async () => {
  const g=gateway();g.env.SHARED_PASSWORD='owner-password';g.env.FIREBASE_EMAIL='owner@example.com';
  const owner={role:'admin',isOwner:true};
  await g.register({name:'Staff',email:'s@example.com',password:'1234'},'r');
  const id=(await g.staffAccounts())[0].id;
  await g.updateStaff({id,status:'active'},owner);
  const session=await g.login('1234','ip-1','s@example.com');
  await assert.rejects(g.changePassword(session,{current:'nope',next:'abcd'}),/Current password/);
  await g.changePassword(session,{current:'1234',next:'abcd'});
  await g.login('abcd','ip-2','s@example.com');
  for(let i=0;i<4;i++)await assert.rejects(g.login('bad','ip-3','s@example.com'),/incorrect/);
  await assert.rejects(g.login('bad','ip-3','s@example.com'),/locked/);
  await assert.rejects(g.login('abcd','ip-4','s@example.com'),/locked/,'right password stays locked out');
  await g.forgot({email:'s@example.com'},'ip-5');
  let person=(await g.staffAccounts())[0];assert.equal(person.locked,true);assert.equal(person.resetRequested,true);
  await assert.rejects(g.updateStaff({id,action:'unlock'},{role:'staff'}),/Administrator access/);
  await g.updateStaff({id,action:'unlock'},{role:'admin',isOwner:false});
  await g.login('abcd','ip-6','s@example.com');
  await g.updateStaff({id,action:'reset',password:'temp'},{role:'admin',isOwner:false});
  await g.login('temp','ip-7','s@example.com');
  person=(await g.staffAccounts())[0];assert.equal(person.resetRequested,false);
  // Owner: locked by guesses, unlocked by another admin; in-app change, secret change recovers.
  for(let i=0;i<5;i++)await assert.rejects(g.login('bad','ip-8'));
  assert.equal((await g.staffAccounts()).find(p=>p.isOwner).locked,true);
  await assert.rejects(g.updateStaff({id:'admin',action:'reset',password:'taken'},{role:'admin'}),/Only the owner/);
  await g.updateStaff({id:'admin',action:'unlock'},{role:'admin'});
  const own=await g.login('owner-password','ip-9');
  await g.changePassword(own,{current:'owner-password',next:'new-owner'});
  await assert.rejects(g.login('owner-password','ip-10'),/Incorrect/);
  await g.login('new-owner','ip-11');
  g.env.SHARED_PASSWORD='rotated-secret';
  await g.login('rotated-secret','ip-12');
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

test('collection separation, central mandir codes, closed registers and atomic numbering', async () => {
  await originalFetch('http://127.0.0.1:8089/emulator/v1/projects/' + project + '/databases/(default)/documents', { method: 'DELETE' });
  const legacy=gateway();
  await legacy.save(operation());await legacy.save(operation());
  for(const id of [1,2]){
    const response=await originalFetch(base+'/receipts/'+id,{headers:{Authorization:'Bearer '+token(uid)}});const document=await response.json();
    const fields=document.fields.receipt.mapValue.fields;
    for(const name of ['collectionId','collectionName','collectionArea','mandirName','mandirCode','mandirSequence','mandirReceiptNo','mandirNumberKey'])delete fields[name];
    const seeded=await originalFetch(base+'/receipts/'+id,{method:'PATCH',headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify({fields:document.fields})});assert.equal(seeded.status,200,'seed a legacy receipt without collection metadata in the emulator');
  }

  const g=gateway();
  const createRequest={creationId:crypto.randomUUID(),name:'Creation retry',mandirName:'Retry test mandir',mandirCode:'RETRY',area:'',status:'open'};
  const firstCreated=await g.updateCollection(createRequest);const secondCreated=await g.updateCollection(createRequest);assert.equal(firstCreated.id,secondCreated.id);assert.equal((await g.collections()).filter(r=>r.id===firstCreated.id).length,1);
  const chandrapur=await g.updateCollection({name:'Arghya collection',mandirName:'Sri Mandir, Chandrapur',mandirCode:'SVNCP',area:'Chandrapur',status:'open'});
  const pune=await g.updateCollection({name:'Arghya collection',mandirName:'Sri Mandir, Pune',mandirCode:'SCPNE',area:'Pune',status:'open'});
  const c1=operation(),p1=operation(),c2=operation();
  const [a,b,c]=await Promise.all([g.save(c1,chandrapur.id),g.save(p1,pune.id),g.save(c2,chandrapur.id)]);
  assert.equal(a.data.receipt.receiptNo,'SVNCP/2026-27/0001');
  assert.equal(b.data.receipt.receiptNo,'SCPNE/2026-27/0001');
  assert.equal(c.data.receipt.receiptNo,'SVNCP/2026-27/0002');
  assert.equal((await g.save(operation(),'main')).data.receipt.receiptNo,'SR/2026-27/0003');
  assert.equal((await g.save(c1,chandrapur.id)).data.receipt.id,a.data.receipt.id);
  await assert.rejects(g.save(c1,pune.id),/different register/);
  assert.equal((await g.list(null,chandrapur.id)).rows.length,2);
  assert.equal((await g.list(null,pune.id)).rows.length,1);
  assert.equal((await g.list(null,'main')).rows.length,3);
  await assert.rejects(g.receipt(a.data.receipt.id,pune.id),/not found in this register/);
  const forged={...a.data,receipt:{...a.data.receipt,collectionId:pune.id}};
  await assert.rejects(g.save({requestId:crypto.randomUUID(),edit:true,row:forged},pune.id),/not found in this register/);
  const edited=await g.save({requestId:crypto.randomUUID(),edit:true,row:{...a.data,receipt:{...a.data.receipt,donorName:'Corrected in Chandrapur'}}},chandrapur.id);
  assert.equal(edited.data.receipt.receiptNo,a.data.receipt.receiptNo);
  assert.equal(edited.data.receipt.cloudRevision,2);
  const secondArea=await g.updateCollection({name:'Second area',mandirName:chandrapur.mandirName,mandirCode:'SVNCP',area:'West',status:'open'});
  const d=await g.save(operation(),secondArea.id);assert.equal(d.data.receipt.receiptNo,'SVNCP/2026-27/0003');
  assert.equal((await g.list(null,chandrapur.id)).rows.length,2);
  assert.equal((await g.list(null,secondArea.id)).rows.length,1);
  await g.saveConfig({kind:'head',value:{id:0,nameHi:'A',nameBn:'A',nameEn:'Chandrapur only',sort:3,active:true,quickAmounts:''}},chandrapur.id);
  assert.equal((await g.config('heads',chandrapur.id)).length,4);
  assert.equal((await g.config('heads',pune.id)).length,3);
  await assert.rejects(g.saveConfig({kind:'settings',value:{collectionId:chandrapur.id}},pune.id),/different register/);
  assert.equal((await g.config('settings',pune.id)).mandirName.en,pune.mandirName);
  await assert.rejects(g.updateCollection({...chandrapur,mandirCode:'OTHER'}),/cannot change/);
  const pending=operation();
  await Promise.all([g.save(pending,chandrapur.id),g.updateCollection({...chandrapur,status:'closed'})]);
  await assert.rejects(g.save(operation(),chandrapur.id),/collection is closed/);
  assert.equal((await g.save(pending,chandrapur.id)).state,'saved','retry of committed save still works after closure');
  assert.ok((await g.list(null,chandrapur.id)).rows.length>0,'closed history remains readable');
  await g.updateCollection({...chandrapur,status:'open'});
  assert.equal((await g.save(operation(),chandrapur.id)).data.receipt.receiptNo,'SVNCP/2026-27/0005');
  g.env.SHARED_PASSWORD='admin-password';g.env.FIREBASE_EMAIL='owner@example.com';
  await g.register({name:'Staff',email:'staff@example.com',password:'long-test-password'},'registration-ip');
  const staff=(await g.staffAccounts())[0];await g.updateStaff({id:staff.id,status:'active'},{role:'admin',isOwner:true});
  const session=await g.login('long-test-password','staff-ip','staff@example.com');
  const env={ALLOWED_ORIGIN:'https://mandir.example',GATEWAY:{getByName:()=>g}};
  const headers={Origin:env.ALLOWED_ORIGIN,Authorization:'Bearer '+session,'Content-Type':'application/json'};
  const forbidden=await worker.fetch(new Request('https://api.example/collections',{method:'POST',headers,body:JSON.stringify({...pune,status:'closed'})}),env);
  assert.equal(forbidden.status,403);
  const scoped=await worker.fetch(new Request('https://api.example/collections/'+pune.id+'/receipts',{headers}),env);
  assert.equal(scoped.status,200);assert.equal((await scoped.json()).rows.length,1);
  const catalog=await worker.fetch(new Request('https://api.example/collections',{headers}),env);
  assert.equal(catalog.status,200);assert.ok((await catalog.json()).length>=3);
});

test('receipt delete is admin-only: staff get removed ids and never deleted receipt data', async () => {
  const enc = (v) => v === null ? { nullValue: null } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } } : typeof v === 'number' ? { integerValue: String(v) } : typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
  const doc = (row) => ({ found: { name: 'x', fields: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, enc(v)])) }, document: { fields: Object.fromEntries(Object.entries(row).map(([k, v]) => [k, enc(v)])) } });
  const live = { receipt: { id: 1, collectionId: 'main', donorName: 'Live', cloudRevision: 1, deletedAt: null, updatedAt: '2026-12-17T00:00:01.000Z' }, items: [] };
  const gone = { receipt: { id: 2, collectionId: 'main', donorName: 'Gone', cloudRevision: 2, deletedAt: '2026-12-17T00:00:02.000Z', deletedBy: 'Administrator' }, items: [] };
  const g = gateway();
  g.api = async (suffix) => {
    if (suffix === ':runQuery') return [doc(live), doc(gone)];
    if (suffix === '/collections/main') return null;
    return null;
  };
  const staff = await g.list(null, 'main', false);
  assert.deepEqual(staff.rows.map(r => r.receipt.id), [1], 'staff must not see the deleted receipt');
  assert.deepEqual(staff.removed, [2], 'staff device must be told to drop the deleted id');
  assert.equal(JSON.stringify(staff).includes('Gone'), false, 'deleted donor data must not reach staff');
  const admin = await g.list(null, 'main', true);
  assert.deepEqual(admin.rows.map(r => r.receipt.id).sort(), [1, 2], 'administrators see deleted receipts');
  assert.deepEqual(admin.removed, []);
  g.api = async (suffix) => (suffix.startsWith('/receipts/2') ? { fields: doc(gone).document.fields } : null);
  assert.equal(await g.receipt(2, 'main', false), null, 'staff cannot open a deleted receipt');
  assert.equal((await g.receipt(2, 'main', true)).receipt.deletedAt, gone.receipt.deletedAt, 'administrators can open it');
});
