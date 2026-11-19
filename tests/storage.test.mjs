import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {fileURLToPath} from 'node:url';
import {createStore} from '../lib/storage.mjs';
import {validateState,defaultState} from '../lib/validation.mjs';
import {startServer} from '../server.mjs';

const project = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
await fs.mkdir(path.join(project,'work'),{recursive:true});
const fixture = await fs.mkdtemp(path.join(project,'work','storage-check-'));
const data = path.join(fixture,'data');
const publicPath = path.join(fixture,'public');
await fs.mkdir(publicPath); await fs.writeFile(path.join(publicPath,'index.html'),'<h1>Isolated Explorer test</h1>');
await fs.writeFile(path.join(fixture,'private.txt'),'MUST_NOT_LEAK');
let app, store;
let count = 0;
const check = (value,message) => { assert.ok(value,message); count++; };
const expectStatus = async (response,status) => { assert.equal(response.status,status);count++;return response; };
const raw = (url,requestPath,headers={}) => new Promise((resolve,reject) => {
  const u = new URL(url); const req = http.request({hostname:u.hostname,port:u.port,path:requestPath,headers},res=>{
    const chunks=[]; res.on('data',c=>chunks.push(c)); res.on('end',()=>resolve({status:res.statusCode,text:Buffer.concat(chunks).toString()}));
  }); req.on('error',reject);req.end();
});
try {
  const initial = defaultState();
  assert.deepEqual(initial.trips,[]); assert.deepEqual(initial.finds,[]); assert.deepEqual(initial.transactions,[]); count+=3;
  store = await createStore(data);
  assert.deepEqual(store.read(),initial); count++;
  await assert.rejects(createStore(data),/Another Explorer writer/);count++;
  const first = store.read();
  first.trips.push({id:'trip-1',title:'Isolated fixture',date:'2026-12-01',endDate:'2026-12-02',workflow:'specimen',status:'draft',areaIds:['test-area'],budget:null});
  first.finds.push({id:'find-1',name:'Fixture',mineral:'copper',date:'2026-12-01',photo:'data:image/png;base64,iVBORw0KGgo=',latitude:null,longitude:null,weight:null,status:'kept',provenance:'synthetic fixture only'});
  first.transactions.push({id:'tx-1',date:'2026-12-01',type:'expense',amount:12.5});
  first.logs.push({id:'log-1',date:'2026-12-01',hours:2,outcome:'no-find'});
  first.feedback.push({id:'fb-1',date:'2026-12-01',rating:'uncertain'});
  const saved = await store.replace(first,0);
  assert.equal(saved.revision,1);count++;
  const concurrent = await Promise.allSettled([store.replace(saved,1),store.replace(saved,1)]);
  assert.equal(concurrent.filter(r=>r.status==='fulfilled').length,1);count++;
  assert.equal(concurrent.find(r=>r.status==='rejected').reason.status,409);count++;
  const current = store.read(); assert.equal(current.revision,2);count++;
  const bads = [
    {...current,schemaVersion:2},
    {...current,transactions:[{id:'bad',date:'2026-02-30',type:'expense',amount:4}]},
    {...current,transactions:[{id:'bad',date:'2026-12-01',type:'expense',amount:-1}]},
    {...current,transactions:[{id:'bad',date:'2026-12-01',type:'expense',amount:Infinity}]},
    {...current,logs:[{id:'a',hours:1,outcome:'find'},{id:'a',hours:0,outcome:'no-find'}]},
    {...current,finds:[{id:'bad',name:'Bad',photo:'data:image/svg+xml;base64,AAA='}]},
    {...current,finds:[{id:'bad',name:'Bad',latitude:91}]},
    {...current,trips:[{id:'bad',title:'Bad',date:'2026-12-03',endDate:'2026-12-01'}]},
    {...current,logs:[{id:'bad',hours:1,outcome:'invented'}]},
    JSON.parse(JSON.stringify(current).replace('"settings":{','"settings":{"__proto__":{},'))
  ];
  const bytesBefore = await fs.readFile(store.file,'utf8');
  const backupsBefore = (await fs.readdir(store.backupPath)).length;
  for (const bad of bads) {
    await assert.rejects(store.replace(bad,2),{status:422});count++;
    assert.equal(await fs.readFile(store.file,'utf8'),bytesBefore);count++;
  }
  assert.equal((await fs.readdir(store.backupPath)).length,backupsBefore);count++;
  await assert.rejects(store.replace(current,undefined),{status:428});count++;
  const recoveryFiles = await fs.readdir(store.backupPath);
  const recovery = await Promise.all(recoveryFiles.map(f=>fs.readFile(path.join(store.backupPath,f),'utf8').then(JSON.parse)));
  check(recovery.some(s=>s.revision===0&&s.trips.length===0),'initial recovery snapshot');
  check(recovery.some(s=>s.revision===1&&s.finds[0].photo===first.finds[0].photo),'photo in recovery snapshot');
  const mutable = store.read(); mutable.trips[0].title='UNSAVED';
  assert.notEqual(store.read().trips[0].title,'UNSAVED');count++;
  await store.close();store=null;
  store=await createStore(data);assert.equal(store.read().revision,2);assert.equal(store.read().logs[0].outcome,'no-find');count+=2;
  await store.close();store=null;
  app=await startServer({port:0,dataPath:data,publicPath,exportPath:path.join(fixture,'exports')});
  const base=app.url; const headers={'Content-Type':'application/json','Origin':base,'If-Match':'2'};
  await expectStatus(await fetch(base+'/'),200);
  const health=await (await fetch(base+'/api/health')).json();
  assert.equal(health.dataPath,await fs.realpath(data));count++;
  await expectStatus(await fetch(base+'/api/state',{headers:{Origin:'https://evil.example'}}),403);
  await expectStatus(await fetch(base+'/api/state',{headers:{Origin:'http://127.0.0.1:9999'}}),403);
  const valid=await (await fetch(base+'/api/state')).json();
  await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers:{...headers,Origin:'https://evil.example'},body:JSON.stringify(valid)}),403);
  await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers:{'Content-Type':'text/plain','If-Match':'2'},body:JSON.stringify(valid)}),415);
  await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(valid)}),428);
  await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers,body:'{bad'}),400);
  const accepted=await (await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers,body:JSON.stringify(valid)}),200)).json();
  assert.equal(accepted.revision,3);count++;
  await expectStatus(await fetch(base+'/api/state',{method:'PUT',headers,body:JSON.stringify(valid)}),409);
  const foreign=await raw(base,'/api/state',{Host:'evil.example'});assert.equal(foreign.status,403);count++;
  for(const traversal of ['/../private.txt','/%2e%2e/private.txt','/foo/%2E%2E/private.txt','/foo%5c..%5cprivate.txt','/data/state.json']) {
    const r=await raw(base,traversal);check([403,404].includes(r.status),'traversal denied '+traversal);check(!r.text.includes('MUST_NOT_LEAK'),'private bytes not disclosed');
  }
  const beforeImport=await (await fetch(base+'/api/state')).json();
  await expectStatus(await fetch(base+'/api/import',{method:'POST',headers:{...headers,'If-Match':'3'},body:JSON.stringify({state:{broken:true}})}),422);
  assert.deepEqual(await (await fetch(base+'/api/state')).json(),beforeImport);count++;
  const exported=await (await expectStatus(await fetch(base+'/api/export'),200)).json();
  assert.equal(exported.finds[0].photo,first.finds[0].photo);count++;
  exported.trips[0].title='Restored fixture';
  const imported=await (await expectStatus(await fetch(base+'/api/import',{method:'POST',headers:{...headers,'If-Match':'3'},body:JSON.stringify({state:exported})}),200)).json();
  assert.equal(imported.revision,4);assert.equal(imported.trips[0].title,'Restored fixture');count+=2;
  check((await fs.readdir(app.store.backupPath)).some(f=>f.includes('pre-import')),'pre-import recovery file');
  for(const name of ['../escape.json','C:\\escape.json','CON.json','foo.exe','a..json']) {
    await expectStatus(await fetch(base+'/api/save-export',{method:'POST',headers,body:JSON.stringify({name,content:'no'})}),422);
  }
  const artifact=await (await expectStatus(await fetch(base+'/api/save-export',{method:'POST',headers,body:JSON.stringify({name:'trip-pack.html',content:'<!doctype html><h1>Offline fixture</h1>'})}),201)).json();
  check(artifact.path.startsWith(await fs.realpath(path.join(fixture,'exports'))),'exports stay in fixture');
  const download=await expectStatus(await fetch(base+artifact.url),200);
  assert.equal(await download.text(),'<!doctype html><h1>Offline fixture</h1>');count++;
  check(download.headers.get('content-disposition').startsWith('attachment;'),'download disposition');
  const artifact2=await (await fetch(base+'/api/save-export',{method:'POST',headers,body:JSON.stringify({name:'trip-pack.html',content:'second'})})).json();
  assert.notEqual(artifact.name,artifact2.name);count++;
  check((await (await fetch(base+'/api/exports')).json()).files.length===2,'exports listed');
  await app.close();app=null;
  app=await startServer({port:0,dataPath:data,publicPath});
  assert.equal((await (await fetch(app.url+'/api/state')).json()).trips[0].title,'Restored fixture');count++;
  await app.close();app=null;
  const failedStartup=path.join(fixture,'failed-startup');
  await assert.rejects(startServer({port:0,dataPath:failedStartup,publicPath:path.join(fixture,'missing-public')}));count++;
  const afterFailedStartup=await createStore(failedStartup);await afterFailedStartup.close();count++;
  // Corrupt-file startup fails closed without replacing the user's last file.
  const corrupt=path.join(fixture,'corrupt');
  await fs.mkdir(corrupt);await fs.writeFile(path.join(corrupt,'state.json'),'{broken');
  await assert.rejects(createStore(corrupt));count++;
  assert.equal(await fs.readFile(path.join(corrupt,'state.json'),'utf8'),'{broken');count++;
  console.log('STORAGE_CHECKS_PASSED '+count+' assertions; isolated fixtures; persistence, concurrency, recovery, validation, host/origin and traversal controls.');
} finally {
  if(app)await app.close();
  if(store)await store.close();
  // Remove only this resolved test-owned path, after every writer is closed.
  const resolved=await fs.realpath(fixture);
  if(!resolved.startsWith((await fs.realpath(path.join(project,'work')))+path.sep)||!path.basename(resolved).startsWith('storage-check-'))throw new Error('Refusing unsafe fixture cleanup.');
  await fs.rm(resolved,{recursive:true,force:true});
}
