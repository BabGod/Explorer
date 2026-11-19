/* Public static support assets only. Bump this version whenever cached bytes change.
 * Deliberately no dashboard/index cache, API/export cache, background sync or queued writes.
 * Updates activate through the browser lifecycle; never reload a page with unsaved forms. */
'use strict';
const CACHE_PREFIX='explorer-static-';
const CACHE_NAME=CACHE_PREFIX+'2026-11-19-v2';
const STATIC_ASSETS=new Map([
 ['/offline.html','text/html'],['/mobile.css','text/css'],
 ['/manifest.webmanifest','application/manifest+json'],
 ['/icons/explorer-192.png','image/png'],['/icons/explorer-512.png','image/png'],
 ['/icons/maskable-512.png','image/png'],['/icons/explorer-180.png','image/png'],
 ['/icons/explorer.svg','image/svg+xml']
]);
function staticPath(request){
 if(request.method!=='GET')return null;
 const url=new URL(request.url);
 return url.origin===self.location.origin&&!url.search&&STATIC_ASSETS.has(url.pathname)?url.pathname:null;
}
function safeStaticResponse(response,path){
 const url=response.url?new URL(response.url):null;
 return response.status===200&&!response.redirected&&response.type!=='opaque'&&
 (!url||(url.origin===self.location.origin&&url.pathname===path&&!url.search))&&
 (response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()===STATIC_ASSETS.get(path)&&
 !/(?:^|,)\s*(?:private|no-store)\b/i.test(response.headers.get('cache-control')||'')&&
 response.headers.get('vary')!=='*';
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const entries=[];
 for(const path of STATIC_ASSETS.keys()){
  const request=new Request(new URL(path,self.location.origin),{credentials:'same-origin',cache:'reload'});
  const response=await fetch(request);
  if(!safeStaticResponse(response,path))throw new Error('Public offline asset unavailable: '+path);
  entries.push([request,response]);
 }
 const cache=await caches.open(CACHE_NAME);
 for(const [request,response]of entries)await cache.put(request,response);
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith(CACHE_PREFIX)&&name!==CACHE_NAME)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url),path=staticPath(request);
 if(path){event.respondWith((async()=>{
  const cache=await caches.open(CACHE_NAME),saved=await cache.match(request);
  if(saved)return saved;
  const response=await fetch(request);
  if(safeStaticResponse(response,path))await cache.put(request,response.clone());
  return response;
 })());return;}
 // API URLs, exports, non-GET requests, query URLs and other origins pass through untouched.
 if(request.method!=='GET'||url.origin!==self.location.origin||url.search||request.mode!=='navigate'||!['/','/index.html'].includes(url.pathname))return;
 event.respondWith((async()=>{
  try{return await fetch(request);}catch{
   const cache=await caches.open(CACHE_NAME),offline=await cache.match(new URL('/offline.html',self.location.origin).href);
   return offline||new Response('Explorer needs a connection to your PC. Offline saves are unavailable.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
  }
 })());
});
