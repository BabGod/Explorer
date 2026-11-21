import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import {spawnSync} from 'node:child_process';
import {X509Certificate} from 'node:crypto';
import {PROJECT_ROOT,protectDirectory,issuePairing,revokeDevice,startRemoteFixture,validateConfig,LIMITS,verifyMesh,readLeafTLS,createMeshChecker} from '../lib/remote-access.mjs';
import {provisionTLS} from '../scripts/setup-remote.mjs';
import {repairRemoteAuth} from '../scripts/repair-remote-auth.mjs';
import {createRemoteClient,isRemoteContext} from '../public/remote-client.mjs';
const work=path.join(PROJECT_ROOT,'work');await fs.mkdir(work,{recursive:true});
const fixture=await fs.mkdtemp(path.join(work,'remote-check-')),directory=await protectDirectory(path.join(fixture,'remote'));
let checks=0,gateway,upstream,seen=[],revision=0,value='',at=Date.now(),hold=false,release,fixturePeers=['owner','member'];
const ok=(condition,label)=>{assert.ok(condition,label);checks++;};
const config={version:1,enabled:true,host:'explorer.fixture.test',bindAddress:'127.0.0.1',port:0,devices:[{id:'owner',label:'Owner fixture',role:'owner',ip:'127.0.0.2'},{id:'member',label:'Member fixture',role:'member',ip:'127.0.0.3'}]};
let tls,ca,port;
const request=(url,options={})=>new Promise((resolve,reject)=>{
 const {method='GET',body,headers={},source='127.0.0.2',cookie,csrf,origin=true,wrongCA=false}=options;
 const payload=body===undefined?null:(typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body));
 const req=https.request({hostname:'127.0.0.1',port,servername:config.host,ca:wrongCA?'invalid CA':ca,localAddress:source,path:url,method,agent:false,headers:{Host:config.host+':'+port,...(origin?{Origin:gateway.origin}:{}),...(payload!==null?{'Content-Type':'application/json',...(headers['Transfer-Encoding']?{}:{'Content-Length':Buffer.byteLength(payload)})}:{}),...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-Explorer-CSRF':csrf}:{}),...headers}},res=>{
  const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>{const text=Buffer.concat(chunks).toString();let json;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,text,json});});
 });
 req.on('error',reject);req.end(payload);
});
async function newToken(deviceId){
 const info=await issuePairing({directory,config,deviceId,now:at});
 const text=await fs.readFile(info.file,'utf8'),token=text.trim().split('\n').at(-1);
 ok(/^[A-Za-z0-9_-]{43}$/.test(token),'pairing file contains a 256-bit token');
 ok(!JSON.stringify(info).includes(token),'pairing helper returns only file/expiry');
 ok(!(await fs.readFile(path.join(directory,'auth.json'),'utf8')).includes(token),'token store contains hashes only');
 return token;
}
async function pair(deviceId='owner'){
 const source=config.devices.find(d=>d.id===deviceId).ip,token=await newToken(deviceId);
 const r=await request('/remote/pair',{method:'POST',source,body:{token}});
 ok(r.status===200,'valid device pairs');
 const cookie=r.headers['set-cookie'][0].split(';')[0];
 ok(/Secure; HttpOnly; SameSite=Strict/.test(r.headers['set-cookie'][0]),'strict secure HttpOnly cookie');
 const s=await request('/remote/session',{source,cookie});
 ok(s.status===200&&s.json.authenticated&&s.json.role===(deviceId==='owner'?'owner':'member'),'session identity');
 return {source,cookie,csrf:s.json.csrf,token};
}
try{
 tls=await provisionTLS({directory,host:config.host,bindAddress:config.bindAddress,password:'isolated-fixture-password'});
 ca=await fs.readFile(tls.rootCertificate);
 ok((await fs.readFile(path.join(directory,'ca','root-key.pem'),'utf8')).includes('ENCRYPTED PRIVATE KEY'),'CA signing key encrypted');
 ok(new X509Certificate(await fs.readFile(tls.phoneCertificate)).fingerprint256===tls.fingerprint,'phone DER root matches the verified fingerprint');
 await assert.rejects(readLeafTLS(directory,tls.cert,path.join(directory,'ca','root-key.pem')));checks++;
 const link=path.join(directory,'tls','ca-link');await fs.symlink(path.join(directory,'ca'),link,process.platform==='win32'?'junction':'dir');
 await assert.rejects(readLeafTLS(directory,tls.cert,path.join(link,'root-key.pem')));checks++;
 await fs.unlink(link); // Remove the intentionally hostile fixture before hardening/provisioning again.
 const cert=new X509Certificate(await fs.readFile(tls.cert));
 ok(!cert.ca&&cert.checkHost(config.host),'leaf is scoped to configured DNS');
 const renewed=await provisionTLS({directory,host:config.host,bindAddress:config.bindAddress,password:'isolated-fixture-password',renew:true});
 ok(renewed.fingerprint===tls.fingerprint&&renewed.cert!==tls.cert,'renew retains root trust and creates distinct leaf');
 await assert.rejects(provisionTLS({directory,host:config.host,bindAddress:config.bindAddress,password:'wrong-fixture-password',renew:true}));checks++;
 upstream=http.createServer(async(req,res)=>{
  seen.push({path:req.url,method:req.method,headers:req.headers});
  if(req.headers.host!=='127.0.0.1:'+upstream.address().port||req.headers.origin&&req.headers.origin!=='http://127.0.0.1:'+upstream.address().port){res.writeHead(403);res.end();return;}
  let body='';for await(const b of req)body+=b;
  const reply=(code,data,extra={})=>{res.writeHead(code,{'Content-Type':'application/json',...extra});res.end(JSON.stringify(data));};
  if(req.url==='/api/state'&&req.method==='GET')return reply(200,{revision,value},{ETag:'"'+revision+'"'});
  if(req.url==='/api/state'&&req.method==='PUT'){
   if(req.headers['if-match']!==String(revision))return reply(409,{error:'Revision conflict'});
   let data;try{data=JSON.parse(body);}catch{return reply(422,{error:'Fixture validation'});}
   if(typeof data.value!=='string')return reply(422,{error:'Fixture validation'});
   value=data.value;revision++;return reply(200,{revision,value});
  }
  if(req.url==='/api/import')return reply(200,{restored:true});
  if(req.url==='/api/save-export')return reply(201,{saved:true});
  if(req.url==='/api/ai/research'){
   if(hold)await new Promise(r=>{release=r;});
   return reply(503,{error:'Fixture AI offline'});
  }
  if(req.url==='/api/export')return reply(200,{revision,value},{'Content-Disposition':'attachment; filename="fixture.json"'});
  if(req.url==='/offline.html'||req.url==='/app.mjs'){res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-cache'});res.end('fixture public asset');return;}
  return reply(200,{ok:true});
 });
 await new Promise(r=>upstream.listen(0,'127.0.0.1',r));
 const args={config,directory,tls:{key:await fs.readFile(renewed.key),cert:await fs.readFile(renewed.cert)},upstream:'http://127.0.0.1:'+upstream.address().port,now:()=>at,checkMesh:createMeshChecker(config,{readStatus:async()=>fixturePeers,now:()=>at})};
 gateway=await startRemoteFixture(args);port=gateway.server.address().port;
 await assert.rejects(repairRemoteAuth({directory,fixture:true,gatewayPort:port}),/live writer|live owner|gateway/);checks++;
 ok(!!(await fs.stat(path.join(directory,'.gateway.lock'))),'live gateway ownership remains after refused repair');
 ok(!await fs.stat(path.join(directory,'.auth-repair.json')).then(()=>true,()=>false),'refused repair clears only its own maintenance marker');
 ok((await request('/remote/pair',{origin:false})).status===200,'pairing page needs no session');
 ok((await request('/',{origin:false})).status===303,'unpaired app goes to pairing');
 ok((await request('/api/state')).status===401,'state requires session');
 await assert.rejects(request('/remote/pair',{wrongCA:true}));checks++;
 const startCount=seen.length;
 for(const options of [{source:'127.0.0.4'},{headers:{Host:'attacker.test:'+port}},{headers:{Origin:'https://attacker.test'}},{headers:{Origin:'null'}},{headers:{'Sec-Fetch-Site':'cross-site'}}])ok((await request('/remote/pair',options)).status===403,'ingress rejects unknown identity/host/origin');
 ok(seen.length===startCount,'ingress controls never reach upstream');
 const earlyToken=await newToken('owner');at+=LIMITS.pairMinutes*60000+1;
 ok((await request('/remote/pair',{method:'POST',body:{token:earlyToken}})).status===401,'expired pairing token rejected');
 for(let i=0;i<5;i++)await request('/remote/pair',{method:'POST',body:{token:'invalid'}});
 ok((await request('/remote/pair',{method:'POST',body:{token:'invalid'}})).status===429,'persistent pairing attempt limit');
 let owner=await pair(),member=await pair('member');
 ok((await request('/remote/pair',{method:'POST',body:{token:owner.token}})).status===401,'pair token cannot be reused');
 ok((await request('/remote/session',{source:member.source,cookie:owner.cookie})).status===401,'session bound to its phone');
 ok((await request('/remote/session',{cookie:owner.cookie+'; '+owner.cookie})).status===401,'ambiguous duplicate cookies rejected');
 const beforeForbidden=seen.length;
 for(const route of ['/api/stop','/api/%73top','/api%2Fstop','/api/%2573top','/api/./stop','/api/../api/stop','//api/stop','/api/stop?x=1','/api/stop/','/api/unknown'])ok((await request(route,{...owner,method:'POST',body:{confirm:true}})).status===403,'remote stop/unknown routes denied '+route);
 ok((await request('/api/state',{...owner,method:'DELETE',body:{}})).status===403,'unlisted method blocked');
 ok((await request('/api/state',{...owner,method:'PUT',body:{value:'bad'},csrf:''})).status===403,'CSRF required');
 ok((await request('/api/state',{...owner,method:'PUT',body:{value:'bad'},csrf:'é'.repeat(43)})).status===403,'Unicode CSRF is rejected normally, without timingSafeEqual length exception');
 ok((await request('/api/state',{...owner,method:'PUT',body:{value:'bad'},origin:false})).status===403,'mutations require Origin');
 ok((await request('/api/import',{...member,method:'POST',body:{}})).status===403,'member cannot invoke dedicated full-backup import endpoint');
 ok(seen.length===beforeForbidden,'all denied writes leave upstream untouched');
 let r=await request('/api/state',{...owner,headers:{'X-Forwarded-For':'1.2.3.4',Forwarded:'for=1.2.3.4','X-NetBird-User':'forged','Authorization':'Bearer forbidden'}});
 ok(r.status===200&&r.headers.etag==='"0"','state and ETag preserved');
 const seenHeaders=seen.at(-1).headers;
 ok(!seenHeaders.authorization&&!seenHeaders.cookie&&!seenHeaders.forwarded&&!seenHeaders['x-forwarded-for']&&!seenHeaders['x-netbird-user']&&!seenHeaders['x-explorer-csrf'],'identity and hop headers stripped');
 ok(seenHeaders.host==='127.0.0.1:'+upstream.address().port&&seenHeaders.origin==='http://127.0.0.1:'+upstream.address().port,'rewrite occurs only after ingress checks');
 const edits=await Promise.all([request('/api/state',{...owner,method:'PUT',headers:{'If-Match':'0'},body:{value:'owner'}}),request('/api/state',{...member,method:'PUT',headers:{'If-Match':'0'},body:{value:'member'}})]);
 ok(edits.filter(r=>r.status===200).length===1&&edits.filter(r=>r.status===409).length===1&&revision===1,'two phones preserve revision conflict');
 r=await request('/api/state',{...owner,method:'PUT',headers:{'If-Match':'1'},body:{wrong:true}});
 ok(r.status===422&&revision===1,'backend validation status preserved');
 ok((await request('/api/import',{...owner,method:'POST',body:{}})).status===200,'owner restore allowed');
 ok((await request('/api/export',owner)).headers['content-disposition'].includes('fixture.json'),'download header preserved');
 ok((await request('/api/state',owner)).headers['cache-control']==='no-store','API cannot be cached');
 ok((await request('/app.mjs',owner)).headers['cache-control']==='no-store','private app response not cached');
 ok((await request('/offline.html',owner)).headers['cache-control']==='no-cache','public offline shell remains cacheable');
 for(const asset of ['/mobile.css','/manifest.webmanifest','/icons/explorer-192.png','/icons/explorer-512.png','/icons/maskable-512.png','/icons/explorer-180.png','/icons/explorer.svg'])ok((await request(asset,owner)).headers['cache-control']==='no-cache','public worker support asset cache contract '+asset);
 ok((await request('/offline.html?query=1',owner)).headers['cache-control']==='no-store','queried asset is not cacheable');
 r=await request('/exports/field%20pack.html',owner);ok(r.status===200&&seen.at(-1).path==='/exports/field%20pack.html','export filenames with spaces are safely forwarded');
 const countBeforeSize=seen.length;
 r=await request('/api/state',{...owner,method:'PUT',body:'{}',headers:{'Content-Length':String(LIMITS.body+1),'If-Match':'1'}});
 ok(r.status===413&&seen.length===countBeforeSize,'declared oversize rejected before upstream');
 r=await request('/api/state',{...owner,method:'PUT',body:Buffer.alloc(LIMITS.body+1,32),headers:{'Transfer-Encoding':'chunked','If-Match':'1'}});
 ok(r.status===413&&seen.length===countBeforeSize,'actual chunked oversize receives 413 without forwarding');
 r=await request('/api/state',{...owner,method:'PUT',body:{},headers:{'Content-Type':'text/plain'}});
 ok(r.status===415,'non-JSON write rejected');
 r=await request('/api/ai/research',{...owner,method:'POST',body:{}});
 ok(r.status===503&&r.json.error==='Fixture AI offline','AI upstream status preserved without retry');
 const durable=await fs.readFile(path.join(directory,'auth.json'),'utf8');
 ok(!durable.includes(owner.cookie.split('=')[1])&&!durable.includes(member.cookie.split('=')[1]),'session store contains hashes only');
 await gateway.close();gateway=await startRemoteFixture(args);port=gateway.server.address().port;
 ok((await request('/remote/session',owner)).status===200,'session survives adapter restart');
 fixturePeers=['owner'];at+=15001;
 ok((await request('/api/state',owner)).status===200,'remaining phone works after other peer removed from mesh');
 const beforeRemoved=seen.length;
 ok((await request('/api/state',member)).status===403,'removed mesh peer denied despite valid cookie');
 ok(seen.length===beforeRemoved,'removed mesh peer never reaches upstream');
 fixturePeers=['owner','member'];at+=15001;
 ok((await request('/api/state',member)).status===200,'same enrolled peer can return without affecting other phone');
 await revokeDevice({directory,config,deviceId:'member'});
 ok((await request('/api/state',member)).status===401,'durable per-phone revocation');
 ok((await request('/api/state',owner)).status===200,'other phone stays authorized');
 r=await request('/remote/logout',{...owner,method:'POST',body:{}});
 ok(r.status===200&&r.headers['set-cookie'][0].includes('Max-Age=0'),'logout clears cookie');
 ok((await request('/api/state',owner)).status===401,'logout revokes server session');
 owner=await pair();at+=LIMITS.idleHours*3600000+1;
 ok((await request('/remote/session',owner)).status===401,'idle expiry enforced');
 owner=await pair();
 for(let i=0;i<16;i++){at+=11*3600000;await request('/remote/session',owner);}
 ok((await request('/remote/session',owner)).status===401,'absolute expiry despite activity');
 owner=await pair();member=await pair('member');
 hold=true;
 const first=request('/api/ai/research',{...owner,method:'POST',body:{}});
 for(let i=0;i<100&&!release;i++)await new Promise(r=>setTimeout(r,10));
 ok(!!release,'controlled upstream request is held');
 // One body upload held open occupies the second mutation slot, without forwarding it.
 const slow=https.request({hostname:'127.0.0.1',port,servername:config.host,ca,localAddress:member.source,path:'/api/state',method:'PUT',agent:false,headers:{Host:config.host+':'+port,Origin:gateway.origin,Cookie:member.cookie,'X-Explorer-CSRF':member.csrf,'Content-Type':'application/json','Content-Length':100}});
 slow.on('error',()=>{});slow.write('{');await new Promise(r=>setTimeout(r,100));
 ok((await request('/api/state',{...owner,method:'PUT',body:{value:'limited'},headers:{'If-Match':'1'}})).status===429,'mutation concurrency is bounded');
 slow.destroy();release();await first;hold=false;
 await revokeDevice({directory,config,deviceId:'all'});
 ok((await request('/api/state',owner)).status===401,'revoke all invalidates owner too');
 for(const patch of [{bindAddress:'0.0.0.0'},{bindAddress:'192.168.1.8'},{bindAddress:'127.0.0.1'},{port:48766},{host:'evil.test/path'}]){
  assert.throws(()=>validateConfig({...config,...patch}));checks++;
 }
 await assert.rejects(startRemoteFixture({...args,upstream:'http://127.0.0.1:48765'}));checks++;
 await assert.rejects(startRemoteFixture({...args,upstream:'http://example.com:80'}));checks++;
 const fakeProduction={...config,bindAddress:'100.100.1.2',port:48767,interfaceName:'not-an-interface',netbirdExecutable:'G:/not-installed/netbird.exe',pcPublicKey:'A'.repeat(43)+'=',devices:config.devices.map((d,i)=>({...d,ip:'100.100.1.'+(i+3),publicKey:'B'.repeat(43)+'='}))};
 await assert.rejects(verifyMesh(fakeProduction));checks++;
 // Client integration: no localhost probes, exact-origin writes get CSRF, no retries.
 let calls=[];const scope={location:{hostname:'127.0.0.1',protocol:'http:'},fetch:async(...a)=>{calls.push(a);return Response.json({});}};
 await createRemoteClient(scope).ready;ok(calls.length===0,'localhost makes no remote query');
 await createRemoteClient({location:{hash:''},fetch:scope.fetch}).ready;ok(calls.length===0,'controller incomplete location is a no-op');
 let redirected=false;
 const remoteScope={location:{hostname:config.host,protocol:'https:',origin:'https://'+config.host+':444',href:'https://'+config.host+':444/',replace:()=>{redirected=true;}},fetch:async(input,init)=>{calls.push({input,init});if(input==='/remote/session')return Response.json({authenticated:true,csrf:'test-csrf',role:'member'});return Response.json({ok:true});}};
 const client=createRemoteClient(remoteScope);await client.ready;
 await remoteScope.fetch('/api/state',{method:'PUT',body:'{}',headers:{'Content-Type':'application/json'}});
 ok(calls.at(-1).input.headers.get('x-explorer-csrf')==='test-csrf','fetch integration adds CSRF to same-origin API writes');
 await remoteScope.fetch('https://other.test/api/state',{method:'PUT',body:'{}'});
 ok(calls.at(-1).input==='https://other.test/api/state'&&!calls.at(-1).init.headers,'never sends session CSRF to a foreign origin');
 client.dispose();
 ok(!isRemoteContext({protocol:'https:',hostname:'localhost'}),'HTTPS localhost remains local');
 ok(!isRemoteContext({protocol:'https:',hostname:'incomplete.test'}),'incomplete remote location remains a no-op');
 // Actual CLI help is safe and uses no live config, token output or setup changes.
 for(const script of ['setup-remote.mjs','pair-remote.mjs']){
  const child=spawnSync(process.execPath,[path.join(PROJECT_ROOT,'scripts',script),'--help'],{encoding:'utf8',timeout:5000});
  ok(child.status===0&&child.stdout.includes('Explorer')||script==='pair-remote.mjs'&&child.status===0&&child.stdout.includes('token file'),'safe CLI help '+script);
 }
 console.log('REMOTE_ACCESS_CHECKS_PASSED '+checks+' checks; actual isolated TLS adapter, fake loopback upstream, two client identities, durable controls and trusted CA; no browser/model/production writes.');
}finally{
 release?.();await gateway?.close();if(upstream)await new Promise(r=>upstream.close(r));
 const real=await fs.realpath(fixture);assert.ok(real.startsWith((await fs.realpath(work))+path.sep)&&path.basename(real).startsWith('remote-check-'));await fs.rm(real,{recursive:true,force:true});
}

