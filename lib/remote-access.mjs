import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import https from 'node:https';
import {isIP} from 'node:net';
import {randomBytes,createHash,timingSafeEqual,X509Certificate} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';

const run=promisify(execFile);
export const PROJECT_ROOT=fileURLToPath(new URL('../',import.meta.url));
export const CONFIG_PATH=path.join(PROJECT_ROOT,'remote-access.config.json');
export const REMOTE_ROOT=path.join(PROJECT_ROOT,'remote');
export const LIMITS=Object.freeze({body:20_000_000,pairBody:2048,pairMinutes:30,idleHours:12,sessionDays:7,pairAttempts:6,attemptWindowMs:300000,requests:16,writes:2,upstreamMs:125000});
const COOKIE='__Host-explorer-remote', hash=x=>createHash('sha256').update(x).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string')return false;const aa=Buffer.from(a),bb=Buffer.from(b);return aa.length===bb.length&&timingSafeEqual(aa,bb);};
const ip=x=>String(x||'').replace(/^::ffff:/,'');
const own=(o,k)=>Object.hasOwn(o,k);
const fault=(message,status=403,code='REMOTE_DENIED')=>Object.assign(new Error(message),{status,code});
const within=(base,file)=>file.startsWith(base+path.sep);
export function validateConfig(c,{fixture=false}={}){
 if(!c||c.version!==1||c.enabled!==true)throw Error('Remote access is disabled or its configuration is invalid.');
 if(!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(c.host||'')||c.host.length>253||/localhost$/.test(c.host)||isIP(c.host))throw Error('Supply the enrolled PC DNS name, without scheme, port or wildcard.');
 if(isIP(c.bindAddress)!==4||(!fixture&&!/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(c.bindAddress)))throw Error('A literal NetBird IPv4 address is required; no LAN or wildcard bind.');
 if(fixture&&!/^127\./.test(c.bindAddress))throw Error('Fixtures bind only loopback.');
 if(c.port!==48767&&!(fixture&&c.port===0))throw Error('Production remote port must be 48767.');
 if(!Array.isArray(c.devices)||c.devices.length!==2||new Set(c.devices.map(d=>d.id)).size!==2||new Set(c.devices.map(d=>d.ip)).size!==2||c.devices.filter(d=>d.role==='owner').length!==1)throw Error('Configure exactly two distinct phone identities, one owner.');
 for(const d of c.devices){
  if(!/^[a-z][a-z0-9-]{0,31}$/.test(d.id||'')||['constructor','prototype','__proto__'].includes(d.id)||!['owner','member'].includes(d.role)||typeof d.label!=='string'||d.label.length<1||d.label.length>60||isIP(d.ip)!==4||d.ip===c.bindAddress)throw Error('Invalid phone identity.');
  if(fixture&&!/^127\./.test(d.ip))throw Error('Fixture clients must be loopback.');
  if(!fixture&&(!/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(d.ip)||!isKey(d.publicKey)))throw Error('Each phone needs its actual mesh address and public key.');
 }
 if(!fixture&&(!isKey(c.pcPublicKey)||typeof c.interfaceName!=='string'||!c.interfaceName||!path.isAbsolute(c.netbirdExecutable||'')))throw Error('Configure the enrolled NetBird interface, PC key and executable.');
 return c;
}
const isKey=x=>typeof x==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(x);
export function meshDeviceIds(c,s,{requireAllDevices=true}={}){
 validateConfig(c);
 if(!s?.management?.connected||String(s.netbirdIp).split('/')[0]!==c.bindAddress||s.fqdn?.replace(/\.$/,'')!==c.host||s.publicKey!==c.pcPublicKey)throw Error('NetBird identity, DNS or address does not match configuration.');
 const present=c.devices.filter(d=>s.peers?.details?.some(p=>String(p.netbirdIp).split('/')[0]===d.ip&&p.publicKey===d.publicKey)).map(d=>d.id);
 if(requireAllDevices&&present.length!==c.devices.length)throw Error('A configured phone identity is absent from the authorized NetBird peer map.');
 return present;
}
export async function verifyMesh(c,{requireAllDevices=true}={}){
 validateConfig(c);
 const iface=os.networkInterfaces()[c.interfaceName];
 if(!iface?.some(a=>!a.internal&&a.address===c.bindAddress))throw Error('The configured mesh interface/address is absent. No fallback listener was opened.');
 const {stdout}=await run(c.netbirdExecutable,['status','--json'],{windowsHide:true,timeout:5000,maxBuffer:1_000_000});
 let s;try{s=JSON.parse(stdout);}catch{throw Error('NetBird status was not valid JSON.');}
 return meshDeviceIds(c,s,{requireAllDevices});
}
export function createMeshChecker(config,{readStatus=()=>verifyMesh(config,{requireAllDevices:false}),now=Date.now,refreshMs=15000}={}){
 let checkedAt=-Infinity,pending,allowed=[];
 return async device=>{
  if(now()-checkedAt>=refreshMs){
   if(!pending)pending=readStatus().then(ids=>{allowed=ids;checkedAt=now();}).finally(()=>{pending=null;});
   await pending;
  }
  if(!device||!allowed.includes(device.id))throw fault('This phone is no longer in the authorized NetBird peer map.');
 };
}
export async function readConfig(configPath=CONFIG_PATH){
 const c=validateConfig(JSON.parse(await fs.readFile(configPath,'utf8')));
 if(path.resolve(configPath)!==path.resolve(CONFIG_PATH))throw Error('Production uses the repository remote-access.config.json only.');
 return c;
}
const samePath=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
export async function validatePrivateStoragePath(dir,{create=false}={}){
 const resolved=path.resolve(dir),production=path.resolve(REMOTE_ROOT),work=path.join(PROJECT_ROOT,'work'),relative=path.relative(work,resolved);
 const fixture=!relative.startsWith('..')&&!path.isAbsolute(relative)&&relative.split(path.sep)[0].startsWith('remote-check-');
 if(!samePath(resolved,production)&&!within(production,resolved)&&!fixture)throw Error('Private storage is restricted to remote/ or work/remote-check-* fixtures.');
 let current=path.parse(resolved).root,missing=false;
 for(const piece of resolved.slice(current.length).split(path.sep).filter(Boolean)){
  current=path.join(current,piece);let st;try{st=await fs.lstat(current);}catch(e){if(e.code==='ENOENT'&&create){missing=true;continue;}throw e;}
  if(missing||st.isSymbolicLink()||!st.isDirectory()||!samePath(await fs.realpath(current),current))throw Error('Private storage must use a physical directory without reparse points.');
 }
 if(create)await fs.mkdir(resolved,{recursive:true,mode:0o700});
 if(!samePath(await fs.realpath(resolved),resolved)||(await fs.lstat(resolved)).isSymbolicLink())throw Error('Private storage must use its physical path.');
 return resolved;
}
export async function runPrivateStorageTool(dir,extra=[]){
 if(process.platform!=='win32')throw Error('Windows storage tool requested on another platform.');
 const executable='pwsh.exe',script=path.join(PROJECT_ROOT,'scripts','protect-remote-storage.ps1');
 try{const {stdout}=await run(executable,['-NoLogo','-NoProfile','-NonInteractive','-File',script,'-Directory',dir,...extra],{windowsHide:true,timeout:90000,maxBuffer:262144});return JSON.parse(stdout.trim());}
 catch(e){throw Error('Private storage operation refused: '+String(e.stderr||e.message).replace(/\x1b\[[0-9;]*m/g,'').trim().slice(0,3000));}
}
async function privateTree(dir){
 const entries=[],pending=[{file:dir,depth:0}];while(pending.length){const next=pending.pop();if(next.depth>24||entries.length+pending.length>=4096)throw Error('Private storage exceeds bounded traversal limits.');const st=await fs.lstat(next.file);if(st.isSymbolicLink()||!samePath(await fs.realpath(next.file),next.file)||(!st.isDirectory()&&!st.isFile())||st.isFile()&&st.nlink!==1)throw Error('Private storage cannot contain links, reparse points or nonregular files.');entries.push({file:next.file,directory:st.isDirectory()});if(st.isDirectory())for(const name of await fs.readdir(next.file))pending.push({file:path.join(next.file,name),depth:next.depth+1});}return entries;
}
export async function protectDirectory(dir){
 const resolved=await validatePrivateStoragePath(dir,{create:true}),entries=await privateTree(resolved);
 if(process.platform==='win32')await runPrivateStorageTool(resolved);else for(const entry of entries)await fs.chmod(entry.file,entry.directory?0o700:0o600);
 return resolved;
}
export async function privateWrite(file,bytes,{exclusive=false}={}){
 const parent=await fs.realpath(path.dirname(file));if(parent!==path.resolve(path.dirname(file)))throw Error('Private file path must be physical.');
 if(exclusive){await fs.writeFile(file,bytes,{flag:'wx',mode:0o600});return;}
 try{if(!(await fs.lstat(file)).isFile())throw Error('Private destination is not a regular file.');}catch(e){if(e.code!=='ENOENT')throw e;}
 const temp=file+'.tmp-'+randomBytes(8).toString('hex');
 try{const h=await fs.open(temp,'wx',0o600);try{await h.writeFile(bytes);await h.sync();}finally{await h.close();}await fs.rename(temp,file);}finally{await fs.rm(temp,{force:true});}
}
const validOwner=o=>o&&Number.isSafeInteger(o.pid)&&o.pid>0&&o.pid<=2147483647&&typeof o.id==='string'&&/^[A-Za-z0-9_-]{20,100}$/.test(o.id);
async function lockOwner(file){const stat=await fs.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size>4096)throw Error('Invalid lock file.');const raw=await fs.readFile(file,'utf8');if(Buffer.byteLength(raw)>4096)throw Error('Invalid lock size.');const value=JSON.parse(raw);if(!validOwner(value))throw Error('Invalid lock owner.');return value;}
async function noRepair(dir){try{await fs.lstat(path.join(dir,'.auth-repair.json'));throw fault('Remote storage is in local maintenance. Retry after the owner completes repair.',503,'REMOTE_MAINTENANCE');}catch(e){if(e.code!=='ENOENT')throw e;}}
async function acquireOwnedLock(dir,name){
 const file=path.join(dir,name),id=secret();let handle;
 // Retain the descriptor for the whole operation. Offline repair takes FileShare.None,
 // so a live creator is protected even before its owner JSON is complete.
 try{handle=await fs.open(file,'wx+',0o600);await handle.writeFile(JSON.stringify({pid:process.pid,id}));await handle.sync();
  let released=false;return{async release(){if(released)return;released=true;try{const owner=await lockOwner(file);if(owner.id!==id||owner.pid!==process.pid)throw Error('Lock ownership changed; it was not removed.');await fs.unlink(file);}finally{await handle.close();}}};
 }catch(e){if(handle){try{const owned=await handle.stat({bigint:true}),current=await fs.lstat(file,{bigint:true});if(current.isFile()&&!current.isSymbolicLink()&&current.dev===owned.dev&&current.ino===owned.ino)await fs.unlink(file);}catch{}finally{await handle.close();}}throw e;}
}
async function withAuth(dir,fn){
 await validatePrivateStoragePath(dir);let lease,damaged=false;
 for(let attempt=0;attempt<200;attempt++){
  await noRepair(dir);
  try{lease=await acquireOwnedLock(dir,'.auth.lock');break;}catch(e){if(e.code!=='EEXIST')throw e;
   try{const old=await lockOwner(path.join(dir,'.auth.lock'));damaged=false;try{process.kill(old.pid,0);}catch(p){if(p.code==='ESRCH')throw fault('Remote identity lock needs offline owner repair; authentication remains closed.',503,'REMOTE_REPAIR_REQUIRED');if(p.code!=='EPERM')throw p;}}
   catch(check){if(check.code==='ENOENT')continue;if(check.status)throw check;damaged=true;}
   await new Promise(resolve=>setTimeout(resolve,10));
  }
 }
 if(!lease){if(damaged)throw fault('Remote identity lock is damaged; ask the owner to run offline lock repair.',503,'REMOTE_REPAIR_REQUIRED');throw fault('Remote identity storage is busy. Retry once it is idle.',503);}
 try{
  await noRepair(dir);
  const file=path.join(dir,'auth.json');let a;
  try{a=JSON.parse(await fs.readFile(file,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;a={version:1,tokens:[],sessions:[],attempts:{}};}
  if(a.version!==1||!Array.isArray(a.tokens)||a.tokens.length>2||!Array.isArray(a.sessions)||a.sessions.length>6||!a.attempts||typeof a.attempts!=='object')throw Error('Remote identity store is invalid; access remains closed.');
  const result=await fn(a);await privateWrite(file,JSON.stringify(a));return result;
 }finally{await lease.release();}
}
export async function issuePairing({directory=REMOTE_ROOT,config,deviceId,now=Date.now()}){
 const d=config.devices.find(x=>x.id===deviceId);if(!d)throw Error('Choose a configured device ID.');
 const token=secret(),expiresAt=now+LIMITS.pairMinutes*60000;
 await withAuth(directory,a=>{a.tokens=a.tokens.filter(t=>t.deviceId!==d.id);a.tokens.push({deviceId:d.id,hash:hash(token),expiresAt});delete a.attempts[d.id];});
 const file=path.join(directory,'pair-'+d.id+'-'+randomBytes(6).toString('hex')+'.txt');
 try{await privateWrite(file,'Explorer pairing for '+d.label+'\nOpen https://'+config.host+':'+config.port+'/remote/pair\nExpires '+new Date(expiresAt).toISOString()+'\n\n'+token+'\n',{exclusive:true});}
 catch(e){await withAuth(directory,a=>{a.tokens=a.tokens.filter(t=>t.hash!==hash(token));});throw e;}
 return {file,expiresAt}; // The reusable value is never returned or printed by the CLI.
}
export async function revokeDevice({directory=REMOTE_ROOT,config,deviceId}){
 if(deviceId!=='all'&&!config.devices.some(d=>d.id===deviceId))throw Error('Choose a configured device ID or all.');
 await withAuth(directory,a=>{a.sessions=a.sessions.filter(s=>deviceId!=='all'&&s.deviceId!==deviceId);a.tokens=a.tokens.filter(s=>deviceId!=='all'&&s.deviceId!==deviceId);});
}
const cookie=(value,expired=false)=>COOKIE+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+(expired?'0':LIMITS.sessionDays*86400);
function cookieToken(req){
 const list=(req.headers.cookie||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(COOKIE+'='));
 if(list.length!==1)return '';
 const value=list[0].slice(COOKIE.length+1);return /^[A-Za-z0-9_-]{43}$/.test(value)?value:'';
}
const csrf=s=>createHash('sha256').update('explorer-csrf:'+s).digest('base64url');
function rawPath(req){
 if(typeof req.url!=='string'||!req.url.startsWith('/')||req.url.startsWith('//')||req.url.length>2048||req.url.includes('#'))throw fault('Invalid request path.');
 const raw=req.url.split('?')[0];let p;try{p=decodeURIComponent(raw);}catch{throw fault('Invalid request path.',400);}
 if(p.includes('%')||p.includes('\\')||/[\x00-\x1f\x7f]/.test(p)||p.split('/').some(x=>x==='.'||x==='..')||p.includes('//'))throw fault('Invalid request path.');
 return p;
}
const readRoutes=new Set(['/api/health','/api/state','/api/export','/api/exports','/api/ai/status']);
const writeRoutes=new Map([['/api/state','PUT'],['/api/import','POST'],['/api/save-export','POST'],['/api/ai/research','POST']]);
const publicCache=new Set(['/offline.html','/mobile.css','/manifest.webmanifest','/icons/explorer-192.png','/icons/explorer-512.png','/icons/maskable-512.png','/icons/explorer-180.png','/icons/explorer.svg']);
function routeAllowed(p,method){
 if(p.startsWith('/api/'))return readRoutes.has(p)&&method==='GET'||writeRoutes.get(p)===method;
 if(p.startsWith('/remote/'))return false;
 return ['GET','HEAD'].includes(method)&&!p.startsWith('/.');
}
function headers(res,cache='no-store'){
 res.setHeader('Cache-Control',cache);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');
 res.setHeader('X-Frame-Options','DENY');res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
}
function json(res,status,value,extra={}){headers(res);res.writeHead(status,{'Content-Type':'application/json; charset=utf-8',...extra});res.end(JSON.stringify(value));}
async function body(req,max){
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw fault('Use application/json.',415);
 if(Number(req.headers['content-length'])>max)throw fault('Request is too large.',413);
 let size=0;const chunks=[];
 for await(const chunk of req.iterator({destroyOnReturn:false})){size+=chunk.length;if(size>max){req.resume();throw fault('Request is too large.',413);}chunks.push(chunk);}
 return Buffer.concat(chunks);
}
const PAIR_PAGE='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Pair this phone · Explorer</title><style>body{font:18px system-ui;max-width:38rem;margin:3rem auto;padding:1.5rem;background:#f8f7f2;color:#243128}input,button{box-sizing:border-box;width:100%;min-height:48px;margin:10px 0;font:inherit;padding:12px}p{line-height:1.5}</style><main><h1>Connect this phone</h1><p>Keep NetBird connected. Enter the one-use pairing token from the owner’s local pairing file. Both people share this Explorer workspace.</p><form id="pair"><label for="token">Pairing token</label><input id="token" type="password" autocomplete="off" autocapitalize="none" spellcheck="false" required maxlength="100"><button>Connect securely</button><p id="status" role="status"></p></form><p>This does not install certificate trust or verify cellular access. A new token is needed after logout or session expiry.</p></main><script>document.querySelector("#pair").addEventListener("submit",async e=>{e.preventDefault();const b=e.target.querySelector("button"),t=document.querySelector("#token"),s=document.querySelector("#status");b.disabled=true;s.textContent="Connecting…";try{const r=await fetch("/remote/pair",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:t.value.trim()}),cache:"no-store",credentials:"same-origin"});const v=await r.json();t.value="";if(!r.ok)throw Error(v.error||"Pairing failed");location.replace("/");}catch(x){s.textContent=x.message||"Connection unavailable. Nothing was saved.";b.disabled=false;}});</script></html>';

async function gateway({config,directory,tls,upstream,now=Date.now,checkMesh=async()=>{},port=config.port}){
 const target=new URL(upstream),authority=config.host+':'+port;let actualAuthority=authority,origin='https://'+authority;
 let inflight=0,writes=0,closing=false;
 const server=https.createServer({...tls,minVersion:'TLSv1.2',maxHeaderSize:16384},async(req,res)=>{
  headers(res);let counted=false,writing=false;
  const finish=()=>{if(counted){inflight--;counted=false;}if(writing){writes--;writing=false;}};
  res.once('close',finish);res.once('finish',finish);
  try{
   if(closing)throw fault('Remote access is stopping.',503);
   if(inflight>=LIMITS.requests)throw fault('Remote access is busy. Try again shortly.',429);
   inflight++;counted=true;
   const device=config.devices.find(d=>d.ip===ip(req.socket.remoteAddress));if(!device)throw fault('This device is not allowed.');
   if(req.headers.host!==actualAuthority)throw fault('Unexpected remote host.');
   if(req.headers.origin!==undefined&&req.headers.origin!==origin)throw fault('Cross-origin access is not allowed.');
   if(req.headers['sec-fetch-site']==='cross-site')throw fault('Cross-site access is not allowed.');
   const p=rawPath(req),mutating=!['GET','HEAD'].includes(req.method);
   if(mutating&&req.headers.origin!==origin)throw fault('An exact remote Origin is required.');
   if(mutating){if(writes>=LIMITS.writes)throw fault('Another upload is in progress. Try again.',429);writes++;writing=true;}
   await checkMesh(device);
   if(p==='/remote/pair'&&req.method==='GET'){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(PAIR_PAGE);return;
   }
   if(p==='/remote/pair'&&req.method==='POST'){
    let input;try{input=JSON.parse(await body(req,LIMITS.pairBody));}catch(e){if(e.status)throw e;throw fault('Invalid pairing request.',400);}
    const token=typeof input?.token==='string'?input.token:'',session=secret(),stamp=now();
    const result=await withAuth(directory,a=>{
     const attempts=a.attempts[device.id]||{start:stamp,count:0};if(stamp-attempts.start>=LIMITS.attemptWindowMs){attempts.start=stamp;attempts.count=0;}
     if(attempts.count>=LIMITS.pairAttempts)return {error:'Too many pairing attempts. Wait five minutes or request a new local token.',status:429};
     attempts.count++;a.attempts[device.id]=attempts;
     const t=a.tokens.find(t=>t.deviceId===device.id&&t.expiresAt>stamp&&equal(t.hash,hash(token)));
     if(!/^[A-Za-z0-9_-]{43}$/.test(token)||!t)return {error:'Pairing token is invalid, used or expired.',status:401};
     a.tokens=a.tokens.filter(x=>x!==t);a.sessions=a.sessions.filter(s=>s.deviceId!==device.id);
     a.sessions.push({hash:hash(session),deviceId:device.id,ip:device.ip,issuedAt:stamp,lastSeen:stamp,expiresAt:stamp+LIMITS.sessionDays*86400000});
     delete a.attempts[device.id];return {ok:true};
    });
    if(result.error){json(res,result.status,{error:result.error});return;}
    json(res,200,{paired:true},{'Set-Cookie':cookie(session)});return;
   }
   // Deny unsupported APIs before touching any upstream, regardless of encoding or session.
   if(p!=='/remote/session'&&p!=='/remote/logout'&&!routeAllowed(p,req.method))throw fault('Remote route or method is not available.',403);
   const token=cookieToken(req),stamp=now();
   const session=await withAuth(directory,a=>{
    a.sessions=a.sessions.filter(s=>s.expiresAt>stamp&&stamp-s.lastSeen<LIMITS.idleHours*3600000);
    const s=a.sessions.find(s=>s.deviceId===device.id&&s.ip===device.ip&&equal(s.hash,hash(token)));
    if(s)s.lastSeen=stamp;return s?{...s}:null;
   });
   if(!session){
    if(p==='/'&&req.method==='GET'){res.writeHead(303,{Location:'/remote/pair','Set-Cookie':cookie('',true)});res.end();return;}
    throw fault('Remote session expired or not paired. Pair this phone to continue.',401,'REMOTE_AUTH_REQUIRED');
   }
   if(mutating&&!equal(req.headers['x-explorer-csrf'],csrf(token)))throw fault('Remote CSRF token is missing or invalid.');
   if(p==='/remote/session'&&req.method==='GET'){json(res,200,{authenticated:true,deviceId:device.id,label:device.label,role:device.role,csrf:csrf(token),expiresAt:session.expiresAt});return;}
   if(p==='/remote/logout'&&req.method==='POST'){
    await body(req,LIMITS.pairBody);
    await withAuth(directory,a=>{a.sessions=a.sessions.filter(s=>!equal(s.hash,hash(token)));});
    json(res,200,{loggedOut:true},{'Set-Cookie':cookie('',true)});return;
   }
   if(p.startsWith('/remote/'))throw fault('Remote route or method is not available.');
   if(p==='/api/import'&&device.role!=='owner')throw fault('Only the workspace owner can use the backup-import action.');
   const payload=mutating?await body(req,LIMITS.body):null;
   const forwarded={Host:target.host};
   for(const key of ['accept','accept-language','content-type','if-match','if-none-match','if-modified-since'])if(typeof req.headers[key]==='string')forwarded[key]=req.headers[key];
   if(mutating||req.headers.origin)forwarded.Origin=target.origin;
   if(payload)forwarded['Content-Length']=String(payload.length);
   await new Promise(resolve=>{
    const out=http.request({hostname:'127.0.0.1',port:target.port,method:req.method,path:p.split('/').map(encodeURIComponent).join('/')+new URL(req.url,origin).search,headers:forwarded,agent:false},incoming=>{
     const safe={};for(const key of ['content-type','content-length','content-disposition','etag','last-modified','vary'])if(incoming.headers[key]!==undefined)safe[key]=incoming.headers[key];
     // Only fixed public PWA support assets retain cacheable response semantics.
     headers(res,publicCache.has(p)&&!req.url.includes('?')&&incoming.statusCode===200&&!/(?:private|no-store)/i.test(incoming.headers['cache-control']||'')?'no-cache':'no-store');
     res.writeHead(incoming.statusCode,safe);incoming.pipe(res);incoming.once('end',resolve);incoming.once('error',()=>{res.destroy();resolve();});
    });
    const timer=setTimeout(()=>out.destroy(Object.assign(Error('timeout'),{code:'TIMEOUT'})),LIMITS.upstreamMs);timer.unref();
    out.once('close',()=>clearTimeout(timer));
    out.once('error',()=>{if(!res.headersSent)json(res,502,{error:'The local Explorer server is unavailable. No automatic retry was attempted.'});else res.destroy();resolve();});
    res.once('close',()=>out.destroy());
    out.end(payload);
   });
  }catch(e){if(e.status===413&&!res.headersSent)res.setHeader('Connection','close');if(!res.headersSent)json(res,e.status||503,{error:e.status?e.message:'Remote access is unavailable. Ask the owner to inspect local configuration.',code:e.code||'REMOTE_UNAVAILABLE'});else res.destroy();}
 });
 server.requestTimeout=30000;server.headersTimeout=15000;server.keepAliveTimeout=5000;
 server.on('upgrade',(_req,socket)=>socket.destroy());
 server.on('connect',(_req,socket)=>socket.destroy());
 await noRepair(directory);let gatewayLease;try{gatewayLease=await acquireOwnedLock(directory,'.gateway.lock');await noRepair(directory);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,config.bindAddress,()=>{server.removeListener('error',reject);resolve();});});}catch(e){if(gatewayLease)await gatewayLease.release();throw e;}
 actualAuthority=config.host+':'+server.address().port;origin='https://'+actualAuthority;
 let closePromise;return {server,origin,close:()=>closePromise??=(async()=>{closing=true;try{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}finally{await gatewayLease.release();}})()};
}
export async function readLeafTLS(directory,certPath,keyPath){
 const tlsRoot=path.join(directory,'tls');
 for(const p of [certPath,keyPath]){
  const real=await fs.realpath(p);
  if(real!==p||!within(tlsRoot,real)||!(await fs.lstat(p)).isFile())throw Error('Gateway TLS must be regular leaf files under remote/tls; links and CA keys are forbidden.');
 }
 return {cert:await fs.readFile(certPath),key:await fs.readFile(keyPath)};
}
export async function startRemoteGateway(){
 const config=await readConfig();await verifyMesh(config,{requireAllDevices:false});
 const directory=await protectDirectory(REMOTE_ROOT);
 const certPath=path.resolve(PROJECT_ROOT,config.tls?.cert||''),keyPath=path.resolve(PROJECT_ROOT,config.tls?.key||'');
 const tls=await readLeafTLS(directory,certPath,keyPath),cert=new X509Certificate(tls.cert);
 if(cert.ca||!cert.checkHost(config.host)||Date.parse(cert.validTo)<=Date.now()||Date.parse(cert.validFrom)>Date.now())throw Error('The server certificate is invalid, expired or mismatched.');
 const checkMesh=createMeshChecker(config);
 return gateway({config,directory,tls,upstream:'http://127.0.0.1:48765',checkMesh});
}
// Explicit fixture-only factory: never accepts a production address, port, data tree or upstream.
export async function startRemoteFixture({config,directory,tls,upstream,now,checkMesh}){
 validateConfig(config,{fixture:true});
 const real=await fs.realpath(directory),work=await fs.realpath(path.join(PROJECT_ROOT,'work')),u=new URL(upstream);
 if(!within(work,real)||!path.relative(work,real).split(path.sep)[0].startsWith('remote-check-')||u.hostname!=='127.0.0.1'||u.protocol!=='http:'||[48765,48766,48767].includes(Number(u.port))||!u.port||u.pathname!=='/'||u.username||u.password)throw Error('Unsafe fixture boundary.');
 return gateway({config,directory:real,tls,upstream,now,checkMesh});
}

