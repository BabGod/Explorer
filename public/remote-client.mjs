// Imported before app boot. Localhost and incomplete test/document contexts are strict no-ops.
export function isRemoteContext(location){
 return !!location&&typeof location.href==='string'&&typeof location.origin==='string'&&location.protocol==='https:'&&typeof location.hostname==='string'&&!!location.hostname&&!['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname)&&!location.hostname.startsWith('127.');
}
export function createRemoteClient(scope=globalThis){
 if(!isRemoteContext(scope.location)||typeof scope.fetch!=='function')return {ready:Promise.resolve({remote:false}),dispose(){}};
 const original=scope.fetch.bind(scope);let info,disposed=false;
 const leave=()=>scope.location.replace('/remote/pair');
 const ready=original('/remote/session',{credentials:'same-origin',cache:'no-store',redirect:'error'}).then(async response=>{
  if(response.status===401){leave();throw Error('Pair this phone to open Explorer.');}
  const value=await response.json();if(!response.ok||value.authenticated!==true||typeof value.csrf!=='string')throw Error(value.error||'Remote session could not be verified.');
  info=value;return {remote:true,...value};
 });
 const wrapped=async(input,init)=>{
  const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,scope.location.href);
  if(url.origin!==scope.location.origin||!url.pathname.startsWith('/api/'))return original(input,init);
  await ready;
  const request=new Request(input instanceof Request?input:new URL(String(input),scope.location.href),init),headers=new Headers(request.headers);
  if(!['GET','HEAD'].includes(request.method))headers.set('X-Explorer-CSRF',info.csrf);
  const response=await original(new Request(request,{headers,credentials:'same-origin',cache:'no-store',redirect:'error'}));
  if(response.status===401){leave();throw Error('Your remote session ended. Pair this phone again; this request was not retried.');}
  return response;
 };
 scope.fetch=wrapped;
 ready.then(()=>{
  if(disposed||!scope.document?.body)return;
  const bar=scope.document.createElement('aside');bar.id='remote-session-status';bar.setAttribute('aria-label','Remote session');
  bar.style.cssText='position:fixed;bottom:8px;right:8px;z-index:30;max-width:calc(100vw - 16px);background:#f8f7f2;color:#243128;border:1px solid #b9c3b9;padding:8px 12px;border-radius:8px;box-shadow:0 2px 10px #0002;font:14px system-ui';
  const label=scope.document.createElement('span');label.textContent='Private remote session · '+(info.role==='owner'?'Owner':'Member')+' · shared workspace ';
  const button=scope.document.createElement('button');button.type='button';button.textContent='Sign out';button.style.cssText='min-height:44px;padding:8px;cursor:pointer';
  button.addEventListener('click',async()=>{
   button.disabled=true;
   try{const r=await original('/remote/logout',{method:'POST',headers:{'Content-Type':'application/json','X-Explorer-CSRF':info.csrf},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error'});
    if(!r.ok)throw Error('Sign out could not be confirmed. Retry when connected.');
    info=null;leave();
   }catch(e){label.textContent=e.message+' ';button.disabled=false;}
  });
  bar.append(label,button);scope.document.body.append(bar);
 }).catch(()=>{}); // The exported readiness promise retains the failure for app boot.
 return {ready,dispose(){disposed=true;if(scope.fetch===wrapped)scope.fetch=original;scope.document?.getElementById('remote-session-status')?.remove();}};
}
const client=createRemoteClient();
export const remoteReady=client.ready;

