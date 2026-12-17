import { DurableObject } from 'cloudflare:workers';

const enc = new TextEncoder();
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
async function digest(text) { return new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(text))); }
async function equal(a, b) { const x = await digest(a), y = await digest(b); let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i]; return diff === 0; }
async function passwordHash(password,salt) {
  const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:enc.encode(salt),iterations:100000},key,256);
  return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('');
}
const MAX_WRONG = 5;
const LOCKED = 'This account is locked after 5 wrong passwords. Ask an administrator to unlock it.';
// No complexity rules by choice; the 5-attempt lock is what stops guessing.
function newPassword(value) {
  if(typeof value!=='string'||value.length<4||value.length>128)throw new ApiError(400,'Use a password with 4 to 128 characters');
  return value;
}
function staffEmail(value) {
  if(typeof value!=='string'||value.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value.trim()))throw new ApiError(400,'Enter a valid email address');
  return value.trim().toLowerCase();
}
async function jsonBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Request body required');
  const parts = []; let length = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > 1048576) { await reader.cancel(); throw new ApiError(413, 'Request too large'); } parts.push(value); } }
  finally { reader.releaseLock(); }
  const bytes = new Uint8Array(length); let offset = 0; for (const p of parts) { bytes.set(p, offset); offset += p.length; }
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch { throw new ApiError(400, 'Invalid JSON'); }
}
function validate(row) {
  const r = row?.receipt;
  if (!r || !Number.isSafeInteger(r.epochDay) || r.epochDay < 0 || r.epochDay > Math.floor((Date.now() + 19800000) / 86400000)) throw new ApiError(400, 'Invalid receipt date');
  for (const [key, max] of Object.entries({ donorName: 200, address: 2000, refNo: 200, note: 4000, cancelReason: 2000 })) if (typeof r[key] !== 'string' || r[key].length > max) throw new ApiError(400, 'Invalid ' + key);
  if (!r.donorName.trim() || (r.phone !== null && (typeof r.phone !== 'string' || r.phone.length > 40))) throw new ApiError(400, 'Invalid donor');
  if (!['CASH','UPI','CHEQUE','BANK'].includes(r.payMode) || !['hi','bn','en'].includes(r.lang)) throw new ApiError(400, 'Invalid receipt values');
  if (!['ACTIVE','CANCELLED'].includes(r.status) || !['NOT_SENT','OPENED','SENT_CONFIRMED'].includes(r.sendState)) throw new ApiError(400, 'Invalid status');
  if (r.status === 'CANCELLED' && !r.cancelReason.trim()) throw new ApiError(400, 'Cancellation reason required');
  if (!Array.isArray(row.items) || row.items.length < 1 || row.items.length > 100) throw new ApiError(400, 'Invalid items');
  let total = 0;
  for (const it of row.items) {
    if (!Number.isSafeInteger(it.headId) || !Number.isSafeInteger(it.amountPaise) || it.amountPaise <= 0) throw new ApiError(400, 'Invalid amount');
    for (const k of ['nameHi','nameBn','nameEn']) if (typeof it[k] !== 'string' || it[k].length > 300) throw new ApiError(400, 'Invalid item name');
    total += it.amountPaise;
  }
  if (!Number.isSafeInteger(total) || total > 100000000000) throw new ApiError(400, 'Amount too large');
  if (!Array.isArray(r.custom) || r.custom.length > 100) throw new ApiError(400, 'Invalid custom fields');
  for (const c of r.custom) if (!Number.isSafeInteger(c.fieldId) || typeof c.value !== 'string' || c.value.length > 4000 || !c.label || ['hi','bn','en'].some(k => typeof c.label[k] !== 'string' || c.label[k].length > 300)) throw new ApiError(400, 'Invalid custom field');
  return { receipt: { ...r, donorName: r.donorName.trim(), amountPaise: total }, items: row.items };
}
function financialYear(day) { const d = new Date(day * 86400000); const y = d.getUTCFullYear() - (d.getUTCMonth() < 3 ? 1 : 0); return y + '-' + String((y + 1) % 100).padStart(2, '0'); }


export class FirebaseGateway extends DurableObject {
  constructor(ctx,env) {
    super(ctx,env); this.sql=ctx.storage.sql; this.token=null; this.saveTail=Promise.resolve(); this.queuedSaves=0;
    this.sql.exec('CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS configuration (name TEXT PRIMARY KEY, value TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS staff (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, hash TEXT NOT NULL, salt TEXT NOT NULL, status TEXT NOT NULL, created INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS session_staff (session_id TEXT PRIMARY KEY, staff_id TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS staff_roles (staff_id TEXT PRIMARY KEY, role TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS auth_state (staff_id TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0, reset_requested INTEGER NOT NULL DEFAULT 0)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS collection_registers (id TEXT PRIMARY KEY, value TEXT NOT NULL)');
  }
  rows(query,...values){return this.sql.exec(query,...values).toArray();}
  limit(key,max,period=60000) {
    const now=Date.now(); this.sql.exec('DELETE FROM limits WHERE expires<?',now);
    const row=this.rows('SELECT count FROM limits WHERE key=?',key)[0];
    if(row?.count>=max) throw new ApiError(429,'Too many requests. Please try again shortly.');
    this.sql.exec('INSERT INTO limits VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1',key,now+period);
  }
  async register(body,ip){
    this.limit('register:'+ip,5,3600000);
    const email=staffEmail(body.email);
    if(typeof body.name!=='string'||!body.name.trim()||body.name.length>100)throw new ApiError(400,'Enter your name');
    newPassword(body.password);
    if(email===(this.env.FIREBASE_EMAIL||'').toLowerCase()||this.rows('SELECT id FROM staff WHERE email=?',email).length)throw new ApiError(409,'This email already has an account. Please sign in.');
    if(this.rows("SELECT COUNT(*) AS count FROM staff WHERE status='pending'")[0].count>=100)throw new ApiError(429,'Registration is temporarily full. Contact the mandir administrator.');
    const salt=crypto.randomUUID();const hash=await passwordHash(body.password,salt);
    this.sql.exec('INSERT INTO staff VALUES (?,?,?,?,?,?,?)',crypto.randomUUID(),email,body.name.trim(),hash,salt,'pending',Date.now());
    return {message:'Registration received. The mandir administrator must approve your account before you can sign in.'};
  }
  state(id){return this.rows('SELECT * FROM auth_state WHERE staff_id=?',id)[0]||{fails:0,locked_until:0,reset_requested:0};}
  setState(id,change){
    const s={...this.state(id),...change};
    this.sql.exec('INSERT INTO auth_state VALUES (?,?,?,?) ON CONFLICT(staff_id) DO UPDATE SET fails=excluded.fails,locked_until=excluded.locked_until,reset_requested=excluded.reset_requested',id,s.fails,s.locked_until,s.reset_requested);
  }
  async ownerMatches(password){
    const secret=this.env.SHARED_PASSWORD;if(!secret)return false;
    const row=this.rows("SELECT value FROM configuration WHERE name='owner-password'")[0];
    const changed=row&&JSON.parse(row.value);
    // Changing the deployed secret discards the in-app password: the owner's recovery path.
    if(changed&&changed.secret===await passwordHash(secret,changed.salt))return equal(await passwordHash(password,changed.salt),changed.hash);
    return equal(password,secret);
  }
  /** Checks a password, counting wrong ones and locking the account at MAX_WRONG. */
  async checkPassword(id,matches,wrong){
    const before=this.state(id);
    if(before.locked_until>Date.now())throw new ApiError(423,LOCKED);
    if(await matches()){this.setState(id,{fails:0,locked_until:0});return;}
    // Read again: parallel guesses must each count.
    const now=this.state(id);const fails=(before.locked_until?0:now.fails)+1;
    if(fails<MAX_WRONG){this.setState(id,{fails,locked_until:0});throw new ApiError(401,wrong);}
    // The owner may be the only administrator, so that lock also lifts after a day.
    this.setState(id,{fails:0,locked_until:id==='admin'?Date.now()+86400000:Number.MAX_SAFE_INTEGER});
    throw new ApiError(423,LOCKED);
  }
  revoke(staffId,keep=''){
    this.sql.exec('DELETE FROM sessions WHERE id<>? AND id IN (SELECT session_id FROM session_staff WHERE staff_id=?)',keep,staffId);
    this.sql.exec('DELETE FROM session_staff WHERE session_id<>? AND staff_id=?',keep,staffId);
  }
  async login(password,ip,email=''){
    this.limit('login:'+ip,10,900000);
    let staffId='admin';
    if(email && staffEmail(email)!==(this.env.FIREBASE_EMAIL||'').toLowerCase()){
      const user=this.rows('SELECT * FROM staff WHERE email=?',staffEmail(email))[0];
      const matches=async()=>{const hash=await passwordHash(password,user?.salt||'unregistered-staff-account');return Boolean(user)&&equal(hash,user.hash);};
      if(!user){await matches();throw new ApiError(401,'Email or password is incorrect');}
      await this.checkPassword(user.id,matches,'Email or password is incorrect');
      if(user.status!=='active')throw new ApiError(403,user.status==='pending'?'Your account is waiting for administrator approval.':'Your account does not have access. Contact the mandir administrator.');
      staffId=user.id;
    }else await this.checkPassword('admin',()=>this.ownerMatches(password),'Incorrect staff password');
    const token=crypto.randomUUID()+crypto.randomUUID(); const hashed=Array.from(await digest(token)).join('-');
    this.sql.exec('DELETE FROM sessions WHERE expires<?',Date.now());
    this.sql.exec('DELETE FROM session_staff WHERE session_id NOT IN (SELECT id FROM sessions)');
    this.sql.exec('INSERT INTO sessions VALUES (?,?)',hashed,Date.now()+28800000);
    this.sql.exec('INSERT INTO session_staff VALUES (?,?)',hashed,staffId);
    return token;
  }
  async changePassword(token,body){
    const session=Array.from(await digest(token)).join('-');
    const id=this.rows('SELECT staff_id FROM session_staff WHERE session_id=?',session)[0]?.staff_id;
    if(!id)throw new ApiError(401,'Please sign in');
    const next=newPassword(body?.next);const current=typeof body?.current==='string'?body.current.slice(0,200):'';
    const user=id==='admin'?null:this.rows('SELECT * FROM staff WHERE id=?',id)[0];
    await this.checkPassword(id,async()=>id==='admin'?this.ownerMatches(current):equal(await passwordHash(current,user.salt),user.hash),'Current password is wrong');
    await this.storePassword(id,next);
    this.revoke(id,session);
    return {ok:true};
  }
  async storePassword(id,password){
    const salt=crypto.randomUUID();const hash=await passwordHash(password,salt);
    if(id!=='admin'){this.sql.exec('UPDATE staff SET hash=?,salt=? WHERE id=?',hash,salt,id);return;}
    const value=JSON.stringify({hash,salt,secret:await passwordHash(this.env.SHARED_PASSWORD,salt)});
    this.sql.exec("INSERT INTO configuration VALUES ('owner-password',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value",value);
  }
  /** "Forgot password": flags the account for the administrators. The reply never says if it exists. */
  async forgot(body,ip){
    this.limit('forgot:'+ip,5,3600000);
    const email=staffEmail(body?.email);
    const id=email===(this.env.FIREBASE_EMAIL||'').toLowerCase()?'admin':this.rows('SELECT id FROM staff WHERE email=?',email)[0]?.id;
    if(id)this.setState(id,{reset_requested:1});
    return {message:'If this account exists, the administrators can now see your request. Ask them for a temporary password.'};
  }
  async authorize(token,ip,write) {
    this.limit('ip:'+ip,180);
    const hashed=Array.from(await digest(token)).join('-');
    if(!this.rows('SELECT id FROM sessions WHERE id=? AND expires>?',hashed,Date.now()).length) throw new ApiError(401,'Please sign in');
    this.limit((write?'write:':'read:')+hashed,write?40:120);
    const identity=this.rows('SELECT staff_id FROM session_staff WHERE session_id=?',hashed)[0];
    if(!identity)throw new ApiError(401,'Please sign in');
    if(identity.staff_id==='admin')return {role:'admin',isOwner:true,name:'Administrator',email:this.env.FIREBASE_EMAIL};
    const user=this.rows("SELECT id,name,email FROM staff WHERE id=? AND status='active'",identity.staff_id)[0];
    if(!user)throw new ApiError(401,'Please sign in');
    return {...user,isOwner:false,role:this.rows('SELECT role FROM staff_roles WHERE staff_id=?',user.id)[0]?.role||'staff'};
  }
  async signOut(token){const id=Array.from(await digest(token)).join('-');this.sql.exec('DELETE FROM sessions WHERE id=?',id);this.sql.exec('DELETE FROM session_staff WHERE session_id=?',id);return {ok:true};}
  async staffAccounts(){
    const flags=id=>{const s=this.state(id);return {locked:s.locked_until>Date.now(),resetRequested:Boolean(s.reset_requested)};};
    const list=this.rows("SELECT s.id,s.email,s.name,s.status,s.created,COALESCE(r.role,'staff') AS role FROM staff s LEFT JOIN staff_roles r ON r.staff_id=s.id ORDER BY s.created DESC").map(p=>({...p,...flags(p.id)}));
    // The owner is listed only when another administrator has something to do for them.
    const owner=flags('admin');
    if(owner.locked||owner.resetRequested)list.push({id:'admin',email:this.env.FIREBASE_EMAIL,name:'Owner',status:'active',created:0,role:'admin',isOwner:true,...owner});
    return list;
  }
  async updateStaff(body,actor){
    if(actor?.role!=='admin')throw new ApiError(403,'Administrator access required');
    if(body?.action==='unlock'||body?.action==='reset'){
      const target=(await this.staffAccounts()).find(p=>p.id===body.id)||(body.id==='admin'?{id:'admin',role:'admin',isOwner:true}:null);
      if(!target)throw new ApiError(404,'Staff account not found');
      if(body.action==='reset'){
        if(target.isOwner)throw new ApiError(403,'Only the owner can change the owner password');
        if(!actor.isOwner&&target.role==='admin')throw new ApiError(403,'Only the owner can manage administrators');
        await this.storePassword(target.id,newPassword(body.password));
        this.revoke(target.id);
      }
      this.setState(target.id,{fails:0,locked_until:0,reset_requested:body.action==='reset'?0:this.state(target.id).reset_requested});
      return {ok:true};
    }
    if(typeof body?.id!=='string'||!['active','rejected','disabled'].includes(body.status)|| (body.role!==undefined&&!['admin','staff'].includes(body.role)))throw new ApiError(400,'Invalid staff update');
    const target=(await this.staffAccounts()).find(p=>p.id===body.id&&!p.isOwner);
    if(!target)throw new ApiError(404,'Staff account not found');
    if(!actor.isOwner&&(body.role!==undefined||target.role==='admin'))throw new ApiError(403,'Only the owner can manage administrators');
    if(body.role==='admin'&&body.status!=='active')throw new ApiError(400,'Approve access before making an administrator');
    if(body.role!==undefined)this.sql.exec('INSERT INTO staff_roles VALUES (?,?) ON CONFLICT(staff_id) DO UPDATE SET role=excluded.role',body.id,body.role);
    this.sql.exec('UPDATE staff SET status=? WHERE id=?',body.status,body.id);
    if(body.status!=='active')this.revoke(body.id);
    return {ok:true};
  }
  async bearer(){
    if(this.token && this.token.until>Date.now()) return this.token.value;
    const response=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key='+encodeURIComponent(this.env.FIREBASE_API_KEY),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:this.env.FIREBASE_EMAIL,password:this.env.FIREBASE_PASSWORD,returnSecureToken:true}),signal:AbortSignal.timeout(15000)});
    if(!response.ok) throw new ApiError(503,'Backend sign-in is unavailable');
    const data=await response.json(); this.token={value:data.idToken,until:Date.now()+(Number(data.expiresIn)-60)*1000};return this.token.value;
  }
  base(){return 'projects/'+this.env.FIREBASE_PROJECT+'/databases/(default)/documents';}
  async api(suffix,body) {
    const response=await fetch('https://firestore.googleapis.com/v1/'+this.base()+suffix,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+await this.bearer(),'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
    if(response.status===404 && body===undefined)return null; if(!response.ok){const e=await response.json().catch(()=>({})); if(e.error?.status==='ABORTED'||e.error?.status==='FAILED_PRECONDITION')throw new ApiError(409,'Transaction conflict'); throw new ApiError(503,'Database request failed');}
    return response.json();
  }
  async receipt(id,collectionId='main',admin=false){
    await this.collection(collectionId);
    const data=await this.api('/receipts/'+id);if(!data)return null;
    const row=decodeFields(data.fields);
    if((row.receipt.collectionId||'main')!==collectionId)throw new ApiError(404,'Receipt not found in this register');
    if(row.receipt.deletedAt&&!admin)return null;
    return this.exposeRow(row,collectionId);
  }
  exposeRow(row,collectionId){
    const receipt={...row.receipt,collectionId,seq:row.receipt.mandirSequence||row.receipt.seq,receiptNo:row.receipt.mandirReceiptNo||row.receipt.receiptNo};
    delete receipt.mandirNumberKey;
    return {receipt,items:row.items};
  }
  configKey(kind,collectionId='main'){return collectionId==='main'?kind:collectionId+':'+kind;}
  async collections(){
    if(!this.rows("SELECT id FROM collection_registers WHERE id='main'").length){
      const settings=await this.config('settings');
      const value={id:'main',name:'Existing receipt register',mandirName:settings?.mandirName?.en||settings?.mandirName?.hi||'Satsang Sri Mandir',mandirCode:'SR',area:'',status:'open',created:Date.now()};
      this.sql.exec('INSERT OR IGNORE INTO collection_registers VALUES (?,?)','main',JSON.stringify(value));
      if(!settings)this.sql.exec("INSERT OR IGNORE INTO configuration VALUES ('settings',?)",JSON.stringify({setupDone:true,uiLang:'en',languagePreferenceVersion:1,mandirName:{hi:'सत्संग श्री मंदिर',bn:'সৎসঙ্গ শ্রী মন্দির',en:value.mandirName},mandirCode:'SR',collectionArea:''}));
    }
    return this.rows('SELECT value FROM collection_registers').map(row=>JSON.parse(row.value)).sort((a,b)=>a.created-b.created);
  }
  async collection(id){
    if(typeof id!=='string'||!/^([a-zA-Z0-9-]{1,80})$/.test(id))throw new ApiError(400,'Invalid collection register');
    if(id==='main')await this.collections();
    const row=this.rows('SELECT value FROM collection_registers WHERE id=?',id)[0];
    if(!row)throw new ApiError(404,'Collection register not found');
    return JSON.parse(row.value);
  }
  async updateCollection(body){
    return this.enqueue(async()=>{
      if(body?.creationId){
        if(typeof body.creationId!=='string'||! /^[a-zA-Z0-9-]{20,80}$/.test(body.creationId))throw new ApiError(400,'Invalid register creation request');
        const prior=this.rows('SELECT value FROM collection_registers WHERE id=?',body.creationId)[0];
        if(prior){const value=JSON.parse(prior.value);if(typeof body.mandirName!=='string'||value.mandirCode!==body.mandirCode||value.mandirName!==body.mandirName.trim())throw new ApiError(409,'This creation request belongs to another register');return value;}
      }
      const old=body?.id?await this.collection(body.id):null;
      for(const key of ['name','mandirName','area'])if(typeof body?.[key]!=='string'||body[key].length>200||(key!=='area'&&!body[key].trim()))throw new ApiError(400,'Enter a valid '+key);
      if(!['open','closed'].includes(body.status))throw new ApiError(400,'Choose an open or closed register');
      if(typeof body.mandirCode!=='string'||! /^[A-Z][A-Z0-9]{1,11}$/.test(body.mandirCode))throw new ApiError(400,'Enter the central mandir code, for example SVNCP or SCPNE');
      if(old&&body.mandirCode!==(old.mandirCode||'SR'))throw new ApiError(409,'The mandir code cannot change after a register is created');
      const existing=(await this.collections()).find(item=>item.id!==old?.id&&item.mandirCode===body.mandirCode);
      if(existing&&existing.mandirName.toLowerCase()!==body.mandirName.trim().toLowerCase())throw new ApiError(409,'This central code already belongs to '+existing.mandirName+'. Use the same mandir name.');
      if(!old&&(await this.collections()).length>=100)throw new ApiError(400,'Maximum 100 collection registers');
      const value={id:old?.id||body.creationId||crypto.randomUUID(),name:body.name.trim(),mandirName:body.mandirName.trim(),mandirCode:body.mandirCode,area:body.area.trim(),status:body.status,created:old?.created||Date.now()};
      return this.ctx.storage.transactionSync(()=>{
        this.sql.exec('INSERT INTO collection_registers VALUES (?,?) ON CONFLICT(id) DO UPDATE SET value=excluded.value',value.id,JSON.stringify(value));
        const key=this.configKey('settings',value.id),row=this.rows('SELECT value FROM configuration WHERE name=?',key)[0];
        const settings=row?JSON.parse(row.value):{setupDone:true,uiLang:'en',languagePreferenceVersion:1};
        const mandirName=settings.mandirName||{hi:'',bn:'',en:''};
        settings.mandirName={...mandirName,en:value.mandirName};
        settings.collectionArea=value.area;
        settings.mandirCode=value.mandirCode;
        settings.setupDone=true;
        this.sql.exec('INSERT INTO configuration VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',key,JSON.stringify(settings));
        return value;
      });
    });
  }

  defaultHeads(){return [
    {id:1,nameHi:'प्रणामी',nameBn:'প্রণামী',nameEn:'Pranami',sort:0,active:true,quickAmounts:''},
    {id:2,nameHi:'दक्षिणा',nameBn:'দক্ষিণা',nameEn:'Dakshina',sort:1,active:true,quickAmounts:''},
    {id:3,nameHi:'आनंद बाज़ार',nameBn:'আনন্দ বাজার',nameEn:'Ananda Bazar',sort:2,active:true,quickAmounts:''}
  ];}
  async config(kind,collectionId='main') {
    if(!['settings','heads','fields'].includes(kind))throw new ApiError(404,'Configuration not found');
    const row=this.rows('SELECT value FROM configuration WHERE name=?',this.configKey(kind,collectionId))[0];
    const value=row?JSON.parse(row.value):(kind==='heads'?this.defaultHeads():kind==='fields'?[]:null);
    if(kind==='settings'){
      const entry=this.rows('SELECT value FROM collection_registers WHERE id=?',collectionId)[0];
      if(entry){const collection=JSON.parse(entry.value);return {...value,collectionId,setupDone:value?.setupDone??true,mandirName:{hi:'',bn:'',...value?.mandirName,en:collection.mandirName},mandirCode:collection.mandirCode||'SR',collectionArea:collection.area,collectionName:collection.name};}
    }
    return value;
  }
  async branding(ip) {
    this.limit('branding:'+ip,60);
    const settings=await this.config('settings');
    const photo=settings?.templePhotoDataUrl;
    return {templePhotoDataUrl:typeof photo==='string'&&photo.length<=180000&&/^data:image\/(jpeg|png|webp);base64,/.test(photo)?photo:''};
  }
  async saveConfig(body,collectionId='main') {
    const kind=body?.kind;
    if(!['settings','head','field','deleteHead','deleteField'].includes(kind))throw new ApiError(400,'Invalid configuration operation');
    const name=kind==='settings'?'settings':kind==='head'||kind==='deleteHead'?'heads':'fields';
    const key=this.configKey(name,collectionId);
    if(kind==='settings'&&(!body.value||typeof body.value!=='object'||Array.isArray(body.value)))throw new ApiError(400,'Invalid settings');
    if(kind==='settings'&&body.value.collectionId&&body.value.collectionId!==collectionId)throw new ApiError(409,'Settings belong to a different register');
    if(kind==='head'||kind==='field'){
      const value=body.value;
      if(!value||!Number.isSafeInteger(value.id)||!Number.isFinite(value.sort)||typeof value.active!=='boolean')throw new ApiError(400,'Invalid configuration item');
      for(const key of(kind==='head'?['nameHi','nameBn','nameEn','quickAmounts']:['labelHi','labelBn','labelEn','options']))if(typeof value[key]!=='string'||value[key].length>4000)throw new ApiError(400,'Invalid configuration text');
    }
    return this.ctx.storage.transactionSync(()=>{
      const old=this.rows('SELECT value FROM configuration WHERE name=?',key)[0];
      let value=old?JSON.parse(old.value):(name==='heads'?this.defaultHeads():name==='fields'?[]:null),id=0;
      if(kind==='settings')value=body.value;
      else if(kind.startsWith('delete')){if(!Number.isSafeInteger(body.id))throw new ApiError(400,'Invalid item ID');value=value.filter(item=>item.id!==body.id);}
      else{
        id=body.value.id>0?body.value.id:Math.max(0,...value.map(item=>item.id))+1;
        value=[...value.filter(item=>item.id!==id),{...body.value,id}].sort((a,b)=>a.sort-b.sort||a.id-b.id);
        if(value.length>1000)throw new ApiError(400,'Too many configuration items');
      }
      this.sql.exec('INSERT INTO configuration VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',key,JSON.stringify(value));
      return {id};
    });
  }
  async list(since,collectionId='main',admin=false){
    await this.collection(collectionId);
    const q={from:[{collectionId:'receipts'}],orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'}]};
    if(since){if(!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(since)||!Number.isFinite(Date.parse(since)))throw new ApiError(400,'Invalid sync cursor'); q.where={fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:since}}};}
    if(!since&&collectionId!=='main'){
      q.where={fieldFilter:{field:{fieldPath:'receipt.collectionId'},op:'EQUAL',value:{stringValue:collectionId}}};
      delete q.orderBy;
    }
    const results=await this.api(':runQuery',{structuredQuery:q});
    let cursor=since||null;const rows=[],removed=[];
    for(const result of results){if(!result.document)continue; const data=decodeFields(result.document.fields);if(!cursor||data.updatedAt>cursor)cursor=data.updatedAt;if((data.receipt.collectionId||'main')!==collectionId)continue;
      if(data.receipt.deletedAt&&!admin){removed.push(data.receipt.id);continue;}
      rows.push(this.exposeRow(data,collectionId));}
    return {rows,cursor,removed};
  }
  async enqueue(task){
    if(this.queuedSaves>=50)throw new ApiError(429,'The register is busy. Please retry this save shortly.');
    this.queuedSaves++;
    const result=this.saveTail.then(task);
    this.saveTail=result.then(()=>{this.queuedSaves--;},()=>{this.queuedSaves--;});
    return result;
  }
  async save(body,collectionId='main'){return this.enqueue(()=>this.commitReceipt(body,collectionId));}
  async setDeleted(id,deleted,collectionId='main',actor='Administrator'){return this.enqueue(()=>this.commitDeleted(id,deleted,collectionId,actor));}
  async commitDeleted(id,deleted,collectionId,actor){
    await this.collection(collectionId);
    for(let attempt=0;attempt<5;attempt++){
      const started=await this.api(':beginTransaction',{options:{readWrite:{}}});const transaction=started.transaction;
      try{
        const name=this.base()+'/receipts/'+id;
        const records=await this.api(':batchGet',{documents:[name],transaction});
        const found=records.find(r=>r.found);if(!found)throw new ApiError(404,'Receipt not found');
        const row=decodeFields(found.found.fields);
        if((row.receipt.collectionId||'main')!==collectionId)throw new ApiError(404,'Receipt not found in this register');
        if(Boolean(row.receipt.deletedAt)===deleted)throw new ApiError(409,deleted?'Receipt is already deleted':'Receipt is not deleted');
        row.receipt={...row.receipt,deletedAt:deleted?new Date().toISOString():null,deletedBy:deleted?actor:'',cloudRevision:row.receipt.cloudRevision+1};
        await this.api(':commit',{transaction,writes:[{update:{name,fields:encodeFields(row)},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]}]});
        return {state:'saved',data:this.exposeRow(row,collectionId)};
      }catch(e){await this.api(':rollback',{transaction}).catch(()=>{}); if(e.message==='Transaction conflict'&&attempt<4)continue;throw e;}
    }
    throw new ApiError(503,'Please retry this change');
  }
  async commitReceipt(body,collectionId='main'){
    const collection=await this.collection(collectionId);
    if(typeof body?.requestId!=='string'||!/^[a-zA-Z0-9-]{20,100}$/.test(body.requestId))throw new ApiError(400,'Invalid save request');
    const row=validate(body.row);if(row.items.length>20)throw new ApiError(400,'Maximum 20 receipt items');
    if(body.edit===true&&(!Number.isSafeInteger(row.receipt.id)||row.receipt.id<1))throw new ApiError(400,'Invalid receipt ID');
    if(row.receipt.collectionId&&row.receipt.collectionId!==collectionId)throw new ApiError(409,'This receipt belongs to a different register');
    for(let attempt=0;attempt<5;attempt++){
      const started=await this.api(':beginTransaction',{options:{readWrite:{}}});const transaction=started.transaction;
      try{
        const names=[this.base()+'/operations/'+body.requestId,this.base()+'/register/numbering'];
        if(body.edit===true)names.push(this.base()+'/receipts/'+row.receipt.id);
        const records=await this.api(':batchGet',{documents:names,transaction});
        const docs=new Map(records.filter(r=>r.found).map(r=>[r.found.name,decodeFields(r.found.fields)]));
        const previous=docs.get(names[0]);if(previous){await this.api(':rollback',{transaction});if((previous.row.receipt.collectionId||'main')!==collectionId)throw new ApiError(409,'Save request belongs to a different register');return {state:'saved',data:this.exposeRow(previous.row,collectionId)};}
        if(collection.status!=='open')throw new ApiError(409,'This collection is closed. Ask the administrator to reopen it.');
        const saved=JSON.parse(JSON.stringify(row));const r=saved.receipt;const fy=financialYear(r.epochDay);const now=Date.now();let counter=null;
        if(body.edit===true){
          const oldRow=docs.get(names[2]);if(!oldRow)throw new ApiError(404,'Receipt not found');const old=oldRow.receipt;
          if((old.collectionId||'main')!==collectionId)throw new ApiError(404,'Receipt not found in this register');
          if(old.cloudRevision!==r.cloudRevision)throw new ApiError(409,'Receipt changed on another device. Refresh and reopen it.');
          if(old.status!=='ACTIVE'||old.fy!==fy||old.deletedAt)throw new ApiError(409,'This receipt cannot be changed');
          Object.assign(r,{id:old.id,fy:old.fy,seq:old.seq,receiptNo:old.receiptNo,createdAt:old.createdAt,cloudRevision:old.cloudRevision+1,editedAt:now,history:[...old.history,{at:now,epochDay:old.epochDay,donorName:old.donorName,phone:old.phone||'',address:old.address,amountPaise:old.amountPaise,payMode:old.payMode,refNo:old.refNo,note:old.note,custom:old.custom,items:oldRow.items.map(i=>({name:i.nameEn||i.nameHi,amountPaise:i.amountPaise}))}]});
          Object.assign(r,{mandirCode:old.mandirCode||collection.mandirCode||'SR',mandirSequence:old.mandirSequence||old.seq,mandirReceiptNo:old.mandirReceiptNo||old.receiptNo,mandirNumberKey:old.mandirNumberKey||((old.mandirCode||'SR')+'/'+fy+'/'+String(old.mandirSequence||old.seq).padStart(12,'0'))});
        }else{
          counter=docs.get(names[1])||{prefix:'SR',lastId:0,sequences:{},floorFy:fy,floor:1};
          let baseline=this.rows("SELECT value FROM configuration WHERE name='legacy-numbering-baseline'")[0];
          if(!baseline){const value=JSON.stringify(counter.sequences);this.sql.exec("INSERT OR IGNORE INTO configuration VALUES ('legacy-numbering-baseline',?)",value);baseline={value};}
          const code=collection.mandirCode||'SR',start=code+'/'+fy+'/';
          const latest=await this.api(':runQuery',{transaction,structuredQuery:{from:[{collectionId:'receipts'}],where:{compositeFilter:{op:'AND',filters:[{fieldFilter:{field:{fieldPath:'receipt.mandirNumberKey'},op:'GREATER_THAN_OR_EQUAL',value:{stringValue:start}}},{fieldFilter:{field:{fieldPath:'receipt.mandirNumberKey'},op:'LESS_THAN',value:{stringValue:start+'\uf8ff'}}}]}},orderBy:[{field:{fieldPath:'receipt.mandirNumberKey'},direction:'DESCENDING'}],limit:1}});
          const last=latest.find(result=>result.document);
          const lastSequence=last?decodeFields(last.document.fields).receipt.mandirSequence:0;
          const mandirSequence=Math.max(lastSequence||0,code==='SR'?(JSON.parse(baseline.value)[fy]||0):0)+1;
          const seq=(counter.sequences[fy]||0)+1;
          Object.assign(r,{id:counter.lastId+1,fy,seq,receiptNo:[counter.prefix,fy,String(seq).padStart(4,'0')].join('/'),status:'ACTIVE',cancelReason:'',sendState:'NOT_SENT',sentAt:null,cloudRevision:1,createdAt:now,history:[],editedAt:null});
          Object.assign(r,{mandirCode:code,mandirSequence,mandirReceiptNo:code+'/'+fy+'/'+String(mandirSequence).padStart(4,'0'),mandirNumberKey:start+String(mandirSequence).padStart(12,'0')});
          counter={...counter,lastId:r.id,sequences:{...counter.sequences,[fy]:seq}};
        }
        Object.assign(r,{collectionId,collectionName:collection.name,mandirName:collection.mandirName,collectionArea:collection.area});
        const writes=[{update:{name:this.base()+'/receipts/'+r.id,fields:encodeFields({...saved,lastOperationId:body.requestId})},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]},{update:{name:names[0],fields:encodeFields({row:saved,receiptId:r.id,revision:r.cloudRevision,kind:body.edit===true?'edit':'create'})}}];
        if(counter)writes.push({update:{name:names[1],fields:encodeFields(counter)}});
        await this.api(':commit',{transaction,writes});return {state:'saved',data:this.exposeRow(saved,collectionId)};
      }catch(e){await this.api(':rollback',{transaction}).catch(()=>{}); if(e.message==='Transaction conflict'&&attempt<4)continue;throw e;}
    }
    throw new ApiError(503,'Please retry this save');
  }
}
function encode(value){if(value===null)return {nullValue:null};if(Array.isArray(value))return {arrayValue:{values:value.map(encode)}};if(typeof value==='object')return {mapValue:{fields:encodeFields(value)}};if(typeof value==='boolean')return {booleanValue:value};if(typeof value==='number')return Number.isInteger(value)?{integerValue:String(value)}:{doubleValue:value};return {stringValue:value};}
function encodeFields(data){return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,encode(v)]));}
function decode(v){if('nullValue'in v)return null;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('booleanValue'in v)return v.booleanValue;if('stringValue'in v)return v.stringValue;if('timestampValue'in v)return v.timestampValue;if('arrayValue'in v)return (v.arrayValue.values||[]).map(decode);return decodeFields(v.mapValue?.fields||{});}
function decodeFields(data){return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,decode(v)]));}
export default {
  async fetch(request,env){
    const url=new URL(request.url);const origin=request.headers.get('Origin');
    const cors=origin===env.ALLOWED_ORIGIN?{'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Vary':'Origin'}:{};
    let response;
    try{
      if(request.method==='OPTIONS'){if(!cors.Vary)throw new ApiError(403,'Origin denied');response=new Response(null,{status:204});}
      else if(url.pathname==='/health'&&request.method==='GET')response=reply({service:'satsang-firebase-gateway',sitekey:env.TURNSTILE_SITE_KEY});
      else{
        if(!cors.Vary)throw new ApiError(403,'Origin denied');
        const gateway=env.GATEWAY.getByName('mandir-main');const ip=request.headers.get('CF-Connecting-IP')||'unknown';
        if(url.pathname==='/branding'&&request.method==='GET')response=reply(await gateway.branding(ip));
        else if(['/login','/register'].includes(url.pathname)&&request.method==='POST'){
          const body=await jsonBody(request);if(typeof body.password!=='string'||body.password.length>200||typeof body.turnstileToken!=='string'||body.turnstileToken.length>2048)throw new ApiError(400,'Complete the login verification');
          const verification=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:body.turnstileToken,remoteip:ip}),signal:AbortSignal.timeout(15000)});
          const check=await verification.json();if(!check.success||check.hostname!==new URL(env.ALLOWED_ORIGIN).hostname||check.action!=='staff_login')throw new ApiError(403,'Login verification failed. Please try again.');
          response=url.pathname==='/register'?reply(await gateway.register(body,ip),201):reply({token:await gateway.login(body.password,ip,body.email||'')});
        }else if(url.pathname==='/forgot'&&request.method==='POST'){
          const body=await jsonBody(request);if(typeof body.turnstileToken!=='string'||body.turnstileToken.length>2048)throw new ApiError(400,'Complete the login verification');
          const verification=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET_KEY,response:body.turnstileToken,remoteip:ip}),signal:AbortSignal.timeout(15000)});
          const check=await verification.json();if(!check.success||check.hostname!==new URL(env.ALLOWED_ORIGIN).hostname||check.action!=='staff_login')throw new ApiError(403,'Login verification failed. Please try again.');
          response=reply(await gateway.forgot(body,ip));
        }else{
          const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
          const identity=await gateway.authorize(token,ip,request.method==='POST');
          const scoped=url.pathname.match(/^\/collections\/([a-zA-Z0-9-]{1,80})(\/(?:config|receipts)(?:\/[^/]+){0,2})$/);
          const collectionId=scoped?scoped[1]:'main',path=scoped?scoped[2]:url.pathname;
          if(scoped)await gateway.collection(collectionId);
          if(url.pathname==='/me'&&request.method==='GET')response=reply(identity);
          else if(url.pathname==='/password'&&request.method==='POST')response=reply(await gateway.changePassword(token,await jsonBody(request)));
          else if(url.pathname==='/logout'&&request.method==='POST')response=reply(await gateway.signOut(token));
          else if(url.pathname==='/staff'&&['GET','POST'].includes(request.method)){
            if(identity.role!=='admin')throw new ApiError(403,'Administrator access required');
            response=reply(request.method==='GET'?await gateway.staffAccounts():await gateway.updateStaff(await jsonBody(request),identity));
          }
          else if(url.pathname==='/collections'&&request.method==='GET')response=reply(await gateway.collections());
          else if(url.pathname==='/collections'&&request.method==='POST'){
            if(identity.role!=='admin')throw new ApiError(403,'Only the administrator can configure collection registers');
            response=reply(await gateway.updateCollection(await jsonBody(request)));
          }
          else if(url.pathname==='/status'&&request.method==='GET'){await gateway.api('/register/numbering').catch(e=>{throw e;});response=reply({ready:true});}
          else if(/^\/config\/(settings|heads|fields)$/.test(path)&&request.method==='GET')response=reply(await gateway.config(path.split('/')[2],collectionId));
          else if(path==='/config'&&request.method==='POST'){
            if(identity.role!=='admin')throw new ApiError(403,'Only the administrator can change mandir settings');
            response=reply(await gateway.saveConfig(await jsonBody(request),collectionId));
          }
          else if(path==='/receipts'&&request.method==='GET')response=reply(await gateway.list(url.searchParams.get('since'),collectionId,identity.role==='admin'));
          else if(/^\/receipts\/\d+$/.test(path)&&request.method==='GET')response=reply(await gateway.receipt(path.split('/')[2],collectionId,identity.role==='admin'));
          else if(/^\/receipts\/\d+\/(delete|restore)$/.test(path)&&request.method==='POST'){
            if(identity.role!=='admin')throw new ApiError(403,'Only the administrator can delete or restore receipts');
            const parts=path.split('/');
            response=reply(await gateway.setDeleted(parts[2],parts[3]==='delete',collectionId,identity.name||'Administrator'));
          }
          else if(path==='/receipts'&&request.method==='POST')response=reply(await gateway.save(await jsonBody(request),collectionId));
          else throw new ApiError(404,'Not found');
        }
      }
    }catch(e){const status=e.status||(/locked/.test(e.message)?423:/Current password|Use a password|Enter |Invalid |Choose /.test(e.message)?400:/Only |Administrator access|administrator approval|does not have access/.test(e.message)?403:/already has an account/.test(e.message)?409:/Please sign in|Incorrect staff|Email or password/.test(e.message)?401:/Too many/.test(e.message)?429:/changed|cannot be changed|conflict/.test(e.message)?409:/not found/.test(e.message)?404:503);response=reply({error:status===503?'Service temporarily unavailable. Please retry.':e.message},status);if(status===429)response.headers.set('Retry-After','60');}
    response=new Response(response.body,response);for(const[k,v]of Object.entries(cors))response.headers.set(k,v);response.headers.set('X-Content-Type-Options','nosniff');return response;
  }
};
