import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';
import {fileURLToPath} from 'node:url';
import {startServer} from '../server.mjs';
import {protectDirectory,issuePairing,startRemoteFixture} from '../lib/remote-access.mjs';
import {provisionTLS} from '../scripts/setup-remote.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),work=path.join(root,'work');
await fs.mkdir(work,{recursive:true});const fixture=await fs.mkdtemp(path.join(work,'remote-check-integration-'));
let app,gateway,ca,port,checks=0;
const ok=(x,n)=>{assert.ok(x,n);checks++;};
const config={version:1,enabled:true,host:'explorer.fixture.test',bindAddress:'127.0.0.1',port:0,devices:[{id:'owner',label:'Fixture owner',role:'owner',ip:'127.0.0.2'},{id:'member',label:'Fixture member',role:'member',ip:'127.0.0.3'}]};
const request=(route,{method='GET',body,headers={},source='127.0.0.2',cookie,csrf}={})=>new Promise((resolve,reject)=>{
 const bytes=body===undefined?null:Buffer.from(JSON.stringify(body));
 const req=https.request({hostname:'127.0.0.1',port,servername:config.host,localAddress:source,ca,agent:false,path:route,method,headers:{Host:config.host+':'+port,Origin:gateway.origin,...(bytes?{'Content-Type':'application/json','Content-Length':bytes.length}:{}),...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-Explorer-CSRF':csrf}:{}),...headers}},res=>{
  const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>{const text=Buffer.concat(chunks).toString();let json;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,text,json,headers:res.headers});});
 });req.on('error',reject);req.end(bytes);
});
try {
 const directory=await protectDirectory(path.join(fixture,'remote'));
 const tls=await provisionTLS({directory,host:config.host,bindAddress:config.bindAddress,password:'isolated-integration-signing-password'});
 ca=await fs.readFile(tls.rootCertificate);
 app=await startServer({port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports'),aiOptions:{config:null,fetchImpl:()=>{throw Error('Unexpected actual model/network request');}}});
 gateway=await startRemoteFixture({config,directory,tls:{key:await fs.readFile(tls.key),cert:await fs.readFile(tls.cert)},upstream:app.url});port=gateway.server.address().port;
 async function pair(id){const d=config.devices.find(x=>x.id===id),p=await issuePairing({directory,config,deviceId:id}),token=(await fs.readFile(p.file,'utf8')).trim().split('\n').at(-1);const r=await request('/remote/pair',{method:'POST',source:d.ip,body:{token}});ok(r.status===200,'pair '+id);const cookie=r.headers['set-cookie'][0].split(';')[0],s=await request('/remote/session',{source:d.ip,cookie});ok(s.status===200,'session '+id);return {source:d.ip,cookie,csrf:s.json.csrf};}
 const owner=await pair('owner'),member=await pair('member');
 ok((await request('/api/state')).status===401,'unpaired request blocked before actual server');
 for(const url of ['/','/app.mjs','/mobile.mjs','/remote-client.mjs','/data/research.json','/manifest.webmanifest','/sw.js'])ok((await request(url,owner)).status===200,'actual asset '+url);
 ok((await request('/manifest.webmanifest',owner)).headers['content-type'].includes('application/manifest+json'),'manifest actual MIME');
 ok((await request('/api/health',owner)).json.dataPath===await fs.realpath(path.join(fixture,'data')),'proxy points only to isolated real app');
 const state=(await request('/api/state',owner)).json;ok(state.revision===0&&state.trips.length===0,'isolated initial state');
 const a=structuredClone(state),b=structuredClone(state);a.settings.homeBase='Owner fixture base';b.settings.homeBase='Member fixture base';
 const race=await Promise.all([request('/api/state',{...owner,method:'PUT',headers:{'If-Match':'0'},body:a}),request('/api/state',{...member,method:'PUT',headers:{'If-Match':'0'},body:b})]);
 ok(race.filter(x=>x.status===200).length===1&&race.filter(x=>x.status===409).length===1,'real server preserves two-device compare-and-swap');
 const saved=(await request('/api/state',member)).json;ok(saved.revision===1,'shared edit is durable');
 const backup=await request('/api/export',owner);assert.deepEqual(backup.json,saved);checks++;
 ok(backup.headers['cache-control']==='no-store'&&backup.headers['content-disposition'].includes('attachment'),'backup remains private download');
 const denied=await request('/api/import',{...member,method:'POST',headers:{'If-Match':'1'},body:{state:saved}});ok(denied.status===403,'member backup-import action denied');
 const malformed={...saved,logs:'invalid'};
 ok((await request('/api/import',{...owner,method:'POST',headers:{'If-Match':'1'},body:{state:malformed}})).status===422,'actual invalid import response');
 assert.deepEqual((await request('/api/state',owner)).json,saved);checks++;
 const content='<!doctype html><title>Isolated pack</title><p>Fixture only</p>';
 const exportResult=await request('/api/save-export',{...member,method:'POST',body:{name:'remote field pack.html',content}});ok(exportResult.status===201,'actual export write');
 const downloaded=await request(exportResult.json.url,member);ok(downloaded.status===200&&downloaded.text===content,'download exact HTML bytes');
 ok(downloaded.headers['cache-control']==='no-store','export private cache policy');
 ok((await request('/api/stop',{...owner,method:'POST',body:{confirm:true}})).status===403,'remote stop denied');
 ok((await request('/api/health',owner)).status===200,'denied stop preserved server');
 const ai=(await request('/api/ai/status',owner)).json;ok(ai.apiBilling===false&&ai.configured===false,'missing local config is honest and makes no model call');
 ok((await fs.readdir(path.join(fixture,'data','backups'))).length>0,'actual recovery backup created');
 console.log('REMOTE_INTEGRATION_CHECKS_PASSED '+checks+' checks: real isolated app behind real TLS gateway, two sessions, shared revision conflict, backup/import/download boundaries; no production/model/browser/phone use.');
} finally {
 await gateway?.close();await app?.close();const real=await fs.realpath(fixture),physicalWork=await fs.realpath(work);assert.ok(real.startsWith(physicalWork+path.sep)&&path.basename(real).startsWith('remote-check-integration-'));await fs.rm(real,{recursive:true,force:true});
}
