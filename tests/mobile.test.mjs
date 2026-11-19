import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import zlib from 'node:zlib';
import {createConnectionMonitor,registerOfflineWorker} from '../public/mobile.mjs';
let checks=0;
const ok=(value,message)=>{assert.ok(value,message);checks++;};
const eq=(actual,expected,message)=>{assert.deepEqual(actual,expected,message);checks++;};
const swSource=await fs.readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const origin='https://explorer.test';
const mime={'.html':'text/html','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml'};
const supportedAssets=['/offline.html','/mobile.css','/manifest.webmanifest','/icons/explorer-192.png','/icons/explorer-512.png','/icons/maskable-512.png','/icons/explorer-180.png','/icons/explorer.svg'];
const key=request=>typeof request==='string'?new URL(request,origin).href:request.url;
function worker(){
 const handlers=new Map(),stores=new Map(),calls=[];let claimed=0;
 const caches={async open(name){if(!stores.has(name))stores.set(name,new Map());const rows=stores.get(name);return {async put(request,response){rows.set(key(request),response.clone());},async match(request){return rows.get(key(request))?.clone();}};},async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);}};
 let network=async request=>{
  const path=new URL(request.url).pathname;
  assert.ok(supportedAssets.includes(path),'fixture forbids any unapproved network/file path');
  const ext=path.slice(path.lastIndexOf('.')),body=await fs.readFile(new URL('../public'+path,import.meta.url));
  const response=new Response(body,{headers:{'Content-Type':mime[ext],'Cache-Control':'no-cache'}});Object.defineProperty(response,'url',{value:origin+path});return response;
 };
 const sandbox={URL,Request,Response,Map,Error,caches,fetch:async request=>{calls.push(key(request));return network(request);},self:{location:{origin},clients:{async claim(){claimed++;}},addEventListener(kind,fn){handlers.set(kind,fn);}}};
 vm.runInNewContext(swSource,sandbox,{filename:'actual-public-sw.js'});
 const lifecycle=async kind=>{let pending;handlers.get(kind)({waitUntil(value){pending=value;}});await pending;};
 const route=(path,{method='GET',mode='cors',url}={})=>{let pending=null;handlers.get('fetch')({request:{url:url||origin+path,method,mode},respondWith(value){assert.equal(pending,null,'single response');pending=value;}});return pending;};
 return {calls,stores,lifecycle,route,setNetwork(fn){network=fn;},get claimed(){return claimed;}};
}
const w=worker();await w.lifecycle('install');
eq(w.calls.map(u=>new URL(u).pathname),supportedAssets,'install fetches only named public support assets');
eq(w.stores.size,1);const cacheName=[...w.stores.keys()][0];eq(w.stores.get(cacheName).size,supportedAssets.length);
ok(!w.stores.get(cacheName).has(origin+'/'),'dashboard never precached');
const networkCalls=w.calls.length;w.setNetwork(async()=>{throw Error('Fixture network offline');});
const cachedIcon=await w.route('/icons/explorer-192.png');eq(cachedIcon.status,200);eq(cachedIcon.headers.get('content-type'),'image/png');eq(w.calls.length,networkCalls,'positive static cache control works without network');
for(const path of ['/api/state','/api/health','/api/export','/api/import','/api/ai/status','/api/ai/research','/api/save-export','/api/exports','/exports/private.html','/exports/private.json','/data/state.json','/private.json','/app.mjs','/index.html?user=fixture','/?query=private','/icons/explorer-192.png?private=value']){
 eq(w.route(path),null,'unapproved URL passes through '+path);
 eq(w.route(path,{mode:'navigate'}),null,'unapproved navigation passes through '+path);
}
for(const method of ['POST','PUT','DELETE','PATCH','HEAD'])for(const path of ['/','/api/state','/offline.html','/icons/explorer-192.png'])eq(w.route(path,{method,mode:'navigate'}),null,'no mutation or HEAD interception '+method+' '+path);
eq(w.route('/offline.html',{url:'https://other.test/offline.html'}),null,'other origin bypasses cache');
eq(w.calls.length,networkCalls,'excluded request handler never called fetch/cache');
const fallback=await w.route('/',{mode:'navigate'});eq(fallback.status,200);ok((await fallback.text()).includes('Offline changes are not saved or queued'),'offline document is truthful');
const indexFallback=await w.route('/index.html',{mode:'navigate'});ok((await indexFallback.text()).includes('contains no saved workspace data'));
const privateNavigation='<html>Fixture current dashboard; do not cache user content.</html>';
w.setNetwork(async()=>new Response(privateNavigation,{headers:{'Content-Type':'text/html'}}));
eq(await (await w.route('/',{mode:'navigate'})).text(),privateNavigation,'live navigation remains live');
ok(!w.stores.get(cacheName).has(origin+'/'),'live dashboard still uncached');
for(const status of [401,403,500,503]){w.setNetwork(async()=>new Response('fixture network status',{status}));eq((await w.route('/',{mode:'navigate'})).status,status,'HTTP auth/errors not hidden by offline page');}
w.stores.get(cacheName).delete(origin+'/icons/explorer-192.png');
w.setNetwork(async()=>new Response('private fixture',{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store'}}));
eq(await (await w.route('/icons/explorer-192.png')).text(),'private fixture');ok(!w.stores.get(cacheName).has(origin+'/icons/explorer-192.png'),'private response never stored');
w.stores.set('explorer-static-old',new Map());w.stores.set('another-application-cache',new Map());await w.lifecycle('activate');
ok(!w.stores.has('explorer-static-old'));ok(w.stores.has('another-application-cache'));ok(w.stores.has(cacheName));eq(w.claimed,1);
const empty=worker();empty.setNetwork(async()=>{throw Error('offline');});const noCache=await empty.route('/',{mode:'navigate'});eq(noCache.status,503);ok((await noCache.text()).includes('Offline saves are unavailable'));
for(const failure of ['wrong-mime','private','redirect']){
 const bad=worker();bad.setNetwork(async()=>{const response=new Response('unauthorized fixture',{headers:{'Content-Type':failure==='wrong-mime'?'application/json':'text/html',...(failure==='private'?{'Cache-Control':'no-store'}:{})}});if(failure==='redirect')Object.defineProperty(response,'redirected',{value:true});return response;});
 await assert.rejects(bad.lifecycle('install'),/Public offline asset unavailable/);checks++;eq(bad.stores.size,0,'failed install has no partly filled cache');
}
const states=[],requests=[],nav={onLine:true};let healthResponse=()=>Response.json({ok:true});
const monitor=createConnectionMonitor({navigatorObject:nav,onChange:s=>states.push(s),fetchImpl:async(url,options)=>{requests.push({url,options});return healthResponse();}});
eq(await monitor.check(),'connected');eq(requests[0].url,'/api/health');eq(requests[0].options.cache,'no-store');eq(requests[0].options.credentials,'same-origin');
nav.onLine=false;eq(await monitor.check(),'offline');eq(requests.length,1,'offline skips network');
nav.onLine=true;healthResponse=()=>Response.json({ok:false});eq(await monitor.check(),'unreachable');
healthResponse=()=>{throw Error('fixture transport failure');};eq(await monitor.check(),'unreachable');
healthResponse=()=>Response.json({ok:true});eq(await monitor.check(),'connected','explicit retry recovers');monitor.close();const afterClose=requests.length;eq(await monitor.check(),null);eq(requests.length,afterClose,'closed monitor does not request health');
const raceStates=[];let release;let call=0;
const racing=createConnectionMonitor({navigatorObject:{onLine:true},onChange:s=>raceStates.push(s),fetchImpl:async()=>++call===1?new Promise(resolve=>release=resolve):Response.json({ok:true})});
const stale=racing.check();await racing.check();release(Response.json({ok:false}));await stale;eq(raceStates,['connected'],'late failed check cannot replace fresh connected status');racing.close();
const timeoutMonitor=createConnectionMonitor({navigatorObject:{onLine:true},timeoutMs:5,fetchImpl:async(url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('timeout')),{once:true}))});
eq(await timeoutMonitor.check(),'unreachable','bounded health timeout');timeoutMonitor.close();
const registrations=[],fakeNav={serviceWorker:{async register(...args){registrations.push(args);return {scope:origin+'/'};}}};
eq((await registerOfflineWorker({isSecureContext:false,location:{protocol:'http:'}},fakeNav)).registered,false);eq(registrations.length,0);
eq((await registerOfflineWorker({isSecureContext:true,location:{protocol:'file:'}},fakeNav)).registered,false);
eq((await registerOfflineWorker({isSecureContext:true,location:{protocol:'https:'}},fakeNav)).registered,true);
eq(registrations,[['/sw.js',{scope:'/',updateViaCache:'none'}]],'worker scoped to app origin with fresh update check');
eq((await registerOfflineWorker({isSecureContext:true,location:{protocol:'https:'}},{serviceWorker:{async register(){throw Error('fixture denied');}}})).registered,false,'registration failure is handled');
const manifest=JSON.parse(await fs.readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
eq(manifest.start_url,'/');eq(manifest.scope,'/');eq(manifest.display,'standalone');ok(manifest.icons.some(i=>i.purpose==='maskable'));
for(const item of [...manifest.icons,{src:'/icons/explorer-180.png',sizes:'180x180'}]){
 const data=await fs.readFile(new URL('../public'+item.src,import.meta.url)),size=Number(item.sizes.split('x')[0]);
 eq([...data.subarray(0,8)],[137,80,78,71,13,10,26,10]);eq(data.readUInt32BE(16),size);eq(data.readUInt32BE(20),size);
 let at=8,idat=[];while(at<data.length){const n=data.readUInt32BE(at),type=data.toString('ascii',at+4,at+8);if(type==='IDAT')idat.push(data.subarray(at+8,at+8+n));at+=12+n;}const pixels=zlib.inflateSync(Buffer.concat(idat));eq(pixels.length,size*(size*4+1));for(let y=0;y<size;y++)for(let x=0;x<size;x++)assert.equal(pixels[y*(size*4+1)+4+x*4],255);checks++;
}
const ico=await fs.readFile(new URL('../public/icons/explorer.ico',import.meta.url));eq(ico.readUInt16LE(2),1);eq(ico.readUInt16LE(4),4);for(let i=0;i<4;i++){const entry=6+i*16,size=ico.readUInt32LE(entry+8),at=ico.readUInt32LE(entry+12);ok(at+size<=ico.length);eq([...ico.subarray(at,at+8)],[137,80,78,71,13,10,26,10]);}
console.log('MOBILE_CHECKS_PASSED '+checks+' assertions: actual service-worker lifecycle/fetch execution, private-data exclusions, connection recovery/races, registration and decoded icon formats. No browser, layout, installation or device behavior claimed.');
