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
function staffEmail(value) {
  if(typeof value!=='string'||value.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(value.trim()))throw new ApiError(400,'Enter a valid email address');
  return value.trim().toLowerCase();
}
async function jsonBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Request body required');
  const parts = []; let length = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; length += value.length; if (length > 262144) { await reader.cancel(); throw new ApiError(413, 'Request too large'); } parts.push(value); } }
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
    if(typeof body.password!=='string'||body.password.length<12||body.password.length>128)throw new ApiError(400,'Use a password with 12 to 128 characters');
    if(email===(this.env.FIREBASE_EMAIL||'').toLowerCase()||this.rows('SELECT id FROM staff WHERE email=?',email).length)throw new ApiError(409,'This email already has an account. Please sign in.');
    if(this.rows("SELECT COUNT(*) AS count FROM staff WHERE status='pending'")[0].count>=100)throw new ApiError(429,'Registration is temporarily full. Contact the mandir administrator.');
    const salt=crypto.randomUUID();const hash=await passwordHash(body.password,salt);
    this.sql.exec('INSERT INTO staff VALUES (?,?,?,?,?,?,?)',crypto.randomUUID(),email,body.name.trim(),hash,salt,'pending',Date.now());
    return {message:'Registration received. The mandir administrator must approve your account before you can sign in.'};
  }
  async login(password,ip,email=''){
    this.limit('login:'+ip,10,900000);
    let staffId='admin';
    if(email && staffEmail(email)!==(this.env.FIREBASE_EMAIL||'').toLowerCase()){
      const user=this.rows('SELECT * FROM staff WHERE email=?',staffEmail(email))[0];
      const hash=await passwordHash(password,user?.salt||'unregistered-staff-account');
      if(!user||!await equal(hash,user.hash))throw new ApiError(401,'Email or password is incorrect');
      if(user.status!=='active')throw new ApiError(403,user.status==='pending'?'Your account is waiting for administrator approval.':'Your account does not have access. Contact the mandir administrator.');
      staffId=user.id;
    }else if(!this.env.SHARED_PASSWORD || !await equal(password,this.env.SHARED_PASSWORD)) throw new ApiError(401,'Incorrect staff password');
    const token=crypto.randomUUID()+crypto.randomUUID(); const hashed=Array.from(await digest(token)).join('-');
    this.sql.exec('DELETE FROM sessions WHERE expires<?',Date.now());
    this.sql.exec('DELETE FROM session_staff WHERE session_id NOT IN (SELECT id FROM sessions)');
    this.sql.exec('INSERT INTO sessions VALUES (?,?)',hashed,Date.now()+28800000);
    this.sql.exec('INSERT INTO session_staff VALUES (?,?)',hashed,staffId);
    return token;
  }
  async authorize(token,ip,write) {
    this.limit('ip:'+ip,180);
    const hashed=Array.from(await digest(token)).join('-');
    if(!this.rows('SELECT id FROM sessions WHERE id=? AND expires>?',hashed,Date.now()).length) throw new ApiError(401,'Please sign in');
    this.limit((write?'write:':'read:')+hashed,write?40:120);
    const identity=this.rows('SELECT staff_id FROM session_staff WHERE session_id=?',hashed)[0];
    if(!identity)throw new ApiError(401,'Please sign in');
    if(identity.staff_id==='admin')return {role:'admin',name:'Administrator',email:this.env.FIREBASE_EMAIL};
    const user=this.rows("SELECT id,name,email FROM staff WHERE id=? AND status='active'",identity.staff_id)[0];
    if(!user)throw new ApiError(401,'Please sign in');
    return {...user,role:'staff'};
  }
  async signOut(token){const id=Array.from(await digest(token)).join('-');this.sql.exec('DELETE FROM sessions WHERE id=?',id);this.sql.exec('DELETE FROM session_staff WHERE session_id=?',id);return {ok:true};}
  async staffAccounts(){return this.rows('SELECT id,email,name,status,created FROM staff ORDER BY created DESC');}
  async updateStaff(body){
    if(typeof body?.id!=='string'||!['active','rejected','disabled'].includes(body.status))throw new ApiError(400,'Invalid staff update');
    if(!this.rows('SELECT id FROM staff WHERE id=?',body.id).length)throw new ApiError(404,'Staff account not found');
    this.sql.exec('UPDATE staff SET status=? WHERE id=?',body.status,body.id);
    if(body.status!=='active'){
      this.sql.exec('DELETE FROM sessions WHERE id IN (SELECT session_id FROM session_staff WHERE staff_id=?)',body.id);
      this.sql.exec('DELETE FROM session_staff WHERE staff_id=?',body.id);
    }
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
  async receipt(id){const data=await this.api('/receipts/'+id);return data?decodeFields(data.fields):null;}

  defaultHeads(){return [
    {id:1,nameHi:'प्रणामी',nameBn:'প্রণামী',nameEn:'Pranami',sort:0,active:true,quickAmounts:''},
    {id:2,nameHi:'दक्षिणा',nameBn:'দক্ষিণা',nameEn:'Dakshina',sort:1,active:true,quickAmounts:''},
    {id:3,nameHi:'आनंद बाज़ार',nameBn:'আনন্দ বাজার',nameEn:'Ananda Bazar',sort:2,active:true,quickAmounts:''}
  ];}
  async config(kind) {
    if(!['settings','heads','fields'].includes(kind))throw new ApiError(404,'Configuration not found');
    const row=this.rows('SELECT value FROM configuration WHERE name=?',kind)[0];
    return row?JSON.parse(row.value):(kind==='heads'?this.defaultHeads():kind==='fields'?[]:null);
  }
  async branding(ip) {
    this.limit('branding:'+ip,60);
    const settings=await this.config('settings');
    const photo=settings?.templePhotoDataUrl;
    return {templePhotoDataUrl:typeof photo==='string'&&photo.length<=180000&&/^data:image\/(jpeg|png|webp);base64,/.test(photo)?photo:''};
  }
  async saveConfig(body) {
    const kind=body?.kind;
    if(!['settings','head','field','deleteHead','deleteField'].includes(kind))throw new ApiError(400,'Invalid configuration operation');
    const name=kind==='settings'?'settings':kind==='head'||kind==='deleteHead'?'heads':'fields';
    if(kind==='settings'&&(!body.value||typeof body.value!=='object'||Array.isArray(body.value)))throw new ApiError(400,'Invalid settings');
    if(kind==='head'||kind==='field'){
      const value=body.value;
      if(!value||!Number.isSafeInteger(value.id)||!Number.isFinite(value.sort)||typeof value.active!=='boolean')throw new ApiError(400,'Invalid configuration item');
      for(const key of(kind==='head'?['nameHi','nameBn','nameEn','quickAmounts']:['labelHi','labelBn','labelEn','options']))if(typeof value[key]!=='string'||value[key].length>4000)throw new ApiError(400,'Invalid configuration text');
    }
    return this.ctx.storage.transactionSync(()=>{
      const old=this.rows('SELECT value FROM configuration WHERE name=?',name)[0];
      let value=old?JSON.parse(old.value):(name==='heads'?this.defaultHeads():name==='fields'?[]:null),id=0;
      if(kind==='settings')value=body.value;
      else if(kind.startsWith('delete')){if(!Number.isSafeInteger(body.id))throw new ApiError(400,'Invalid item ID');value=value.filter(item=>item.id!==body.id);}
      else{
        id=body.value.id>0?body.value.id:Math.max(0,...value.map(item=>item.id))+1;
        value=[...value.filter(item=>item.id!==id),{...body.value,id}].sort((a,b)=>a.sort-b.sort||a.id-b.id);
        if(value.length>1000)throw new ApiError(400,'Too many configuration items');
      }
      this.sql.exec('INSERT INTO configuration VALUES (?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value',name,JSON.stringify(value));
      return {id};
    });
  }
  async list(since){
    const q={from:[{collectionId:'receipts'}],orderBy:[{field:{fieldPath:'updatedAt'},direction:'ASCENDING'}]};
    if(since){if(!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(since)||!Number.isFinite(Date.parse(since)))throw new ApiError(400,'Invalid sync cursor'); q.where={fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',value:{timestampValue:since}}};}
    const results=await this.api(':runQuery',{structuredQuery:q});
    let cursor=since||null;const rows=[];
    for(const result of results){if(!result.document)continue; const data=decodeFields(result.document.fields); rows.push({receipt:data.receipt,items:data.items});cursor=data.updatedAt;}
    return {rows,cursor};
  }
  async save(body){
    if(this.queuedSaves>=50)throw new ApiError(429,'The register is busy. Please retry this save shortly.');
    this.queuedSaves++;
    const result=this.saveTail.then(()=>this.commitReceipt(body));
    this.saveTail=result.then(()=>{this.queuedSaves--;},()=>{this.queuedSaves--;});
    return result;
  }
  async commitReceipt(body){
    if(typeof body?.requestId!=='string'||!/^[a-zA-Z0-9-]{20,100}$/.test(body.requestId))throw new ApiError(400,'Invalid save request');
    const row=validate(body.row);if(row.items.length>20)throw new ApiError(400,'Maximum 20 receipt items');
    for(let attempt=0;attempt<5;attempt++){
      const started=await this.api(':beginTransaction',{options:{readWrite:{}}});const transaction=started.transaction;
      try{
        const names=[this.base()+'/operations/'+body.requestId,this.base()+'/register/numbering'];
        if(body.edit===true)names.push(this.base()+'/receipts/'+row.receipt.id);
        const records=await this.api(':batchGet',{documents:names,transaction});
        const docs=new Map(records.filter(r=>r.found).map(r=>[r.found.name,decodeFields(r.found.fields)]));
        const previous=docs.get(names[0]);if(previous){await this.api(':rollback',{transaction});return {state:'saved',data:previous.row};}
        const saved=JSON.parse(JSON.stringify(row));const r=saved.receipt;const fy=financialYear(r.epochDay);const now=Date.now();let counter=null;
        if(body.edit===true){
          const oldRow=docs.get(names[2]);if(!oldRow)throw new ApiError(404,'Receipt not found');const old=oldRow.receipt;
          if(old.cloudRevision!==r.cloudRevision)throw new ApiError(409,'Receipt changed on another device. Refresh and reopen it.');
          if(old.status!=='ACTIVE'||old.fy!==fy)throw new ApiError(409,'This receipt cannot be changed');
          Object.assign(r,{id:old.id,fy:old.fy,seq:old.seq,receiptNo:old.receiptNo,createdAt:old.createdAt,cloudRevision:old.cloudRevision+1,editedAt:now,history:[...old.history,{at:now,epochDay:old.epochDay,donorName:old.donorName,phone:old.phone||'',address:old.address,amountPaise:old.amountPaise,payMode:old.payMode,refNo:old.refNo,note:old.note,custom:old.custom,items:oldRow.items.map(i=>({name:i.nameHi,amountPaise:i.amountPaise}))}]});
        }else{
          counter=docs.get(names[1])||{prefix:'SR',lastId:0,sequences:{},floorFy:fy,floor:1};
          const seq=(counter.sequences[fy]||0)+1;
          Object.assign(r,{id:counter.lastId+1,fy,seq,receiptNo:[counter.prefix,fy,String(seq).padStart(4,'0')].join('/'),status:'ACTIVE',cancelReason:'',sendState:'NOT_SENT',sentAt:null,cloudRevision:1,createdAt:now,history:[],editedAt:null});
          counter={...counter,lastId:r.id,sequences:{...counter.sequences,[fy]:seq}};
        }
        const writes=[{update:{name:this.base()+'/receipts/'+r.id,fields:encodeFields({...saved,lastOperationId:body.requestId})},updateTransforms:[{fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}]},{update:{name:names[0],fields:encodeFields({row:saved,receiptId:r.id,revision:r.cloudRevision,kind:body.edit===true?'edit':'create'})}}];
        if(counter)writes.push({update:{name:names[1],fields:encodeFields(counter)}});
        await this.api(':commit',{transaction,writes});return {state:'saved',data:saved};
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
        }else{
          const token=(request.headers.get('Authorization')||'').replace(/^Bearer /,'');
          const identity=await gateway.authorize(token,ip,request.method==='POST');
          if(url.pathname==='/me'&&request.method==='GET')response=reply(identity);
          else if(url.pathname==='/logout'&&request.method==='POST')response=reply(await gateway.signOut(token));
          else if(url.pathname==='/staff'&&['GET','POST'].includes(request.method)){
            if(identity.role!=='admin')throw new ApiError(403,'Administrator access required');
            response=reply(request.method==='GET'?await gateway.staffAccounts():await gateway.updateStaff(await jsonBody(request)));
          }
          else if(url.pathname==='/status'&&request.method==='GET'){await gateway.api('/register/numbering').catch(e=>{throw e;});response=reply({ready:true});}
          else if(/^\/config\/(settings|heads|fields)$/.test(url.pathname)&&request.method==='GET')response=reply(await gateway.config(url.pathname.split('/')[2]));
          else if(url.pathname==='/config'&&request.method==='POST')response=reply(await gateway.saveConfig(await jsonBody(request)));
          else if(url.pathname==='/receipts'&&request.method==='GET')response=reply(await gateway.list(url.searchParams.get('since')));
          else if(/^\/receipts\/\d+$/.test(url.pathname)&&request.method==='GET')response=reply(await gateway.receipt(url.pathname.split('/')[2]));
          else if(url.pathname==='/receipts'&&request.method==='POST')response=reply(await gateway.save(await jsonBody(request)));
          else throw new ApiError(404,'Not found');
        }
      }
    }catch(e){const status=e.status||(/Please sign in|Incorrect staff/.test(e.message)?401:/Too many/.test(e.message)?429:/changed|cannot be changed|conflict/.test(e.message)?409:/not found/.test(e.message)?404:503);response=reply({error:status===503?'Service temporarily unavailable. Please retry.':e.message},status);if(status===429)response.headers.set('Retry-After','60');}
    response=new Response(response.body,response);for(const[k,v]of Object.entries(cors))response.headers.set(k,v);response.headers.set('X-Content-Type-Options','nosniff');return response;
  }
};
