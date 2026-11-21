// Imported before app boot. Localhost and incomplete test/document contexts are strict no-ops.
export function isRemoteContext(location){
 return !!location&&typeof location.href==='string'&&typeof location.origin==='string'&&location.protocol==='https:'&&typeof location.hostname==='string'&&!!location.hostname&&!['localhost','127.0.0.1','::1','[::1]'].includes(location.hostname)&&!location.hostname.startsWith('127.');
}
export function createRemoteClient(scope=globalThis){
 if(!isRemoteContext(scope.location)||typeof scope.fetch!=='function')return {ready:Promise.resolve({remote:false}),dispose(){}};
 const original=scope.fetch.bind(scope);let info,disposed=false,expired=false,bar,label,button,reconnect,dialog,form,pairInput,pairError,pairButton;
 const leave=()=>scope.location.replace('/remote/pair');
 const session=async()=>{
  const response=await original('/remote/session',{credentials:'same-origin',cache:'no-store',redirect:'error'});
  const value=await response.json();if(!response.ok||value.authenticated!==true||typeof value.csrf!=='string')throw Error(value.error||'Remote session could not be verified.');
  return value;
 };
 const showPair=()=>{if(!disposed&&dialog&&!dialog.open){dialog.showModal();pairInput.focus();}};
 const showStatus=()=>{
  if(!label)return;
  label.textContent=expired?'Session ended. Unsaved fields are still on this page. Reconnect, then retry your save. ':'Private remote session · '+(info.role==='owner'?'Owner':'Member')+' · shared workspace ';
  label.setAttribute('role',expired?'alert':'status');button.hidden=expired;reconnect.hidden=!expired;
 };
 const ready=original('/remote/session',{credentials:'same-origin',cache:'no-store',redirect:'error'}).then(async response=>{
  if(response.status===401){leave();throw Error('Pair this phone to open Explorer.');}
  const value=await response.json();if(!response.ok||value.authenticated!==true||typeof value.csrf!=='string')throw Error(value.error||'Remote session could not be verified.');
  info=value;return {remote:true,...value};
 });
 const wrapped=async(input,init)=>{
  const url=new URL(typeof input==='string'||input instanceof URL?String(input):input.url,scope.location.href);
  if(url.origin!==scope.location.origin||!url.pathname.startsWith('/api/'))return original(input,init);
  await ready;
  const request=new Request(input instanceof Request?input:new URL(String(input),scope.location.href),init),headers=new Headers(request.headers),requestSession=info;
  if(!['GET','HEAD'].includes(request.method))headers.set('X-Explorer-CSRF',requestSession.csrf);
  const response=await original(new Request(request,{headers,credentials:'same-origin',cache:'no-store',redirect:'error'}));
  if(response.status===401){
   if(info!==requestSession)throw Error('This earlier request expired before reconnection. It was not retried; review the form and try again.');
   expired=true;showStatus();showPair();throw Error('Your remote session ended. Unsaved fields remain open. Reconnect this phone, then retry your save. This request was not retried.');
  }
  return response;
 };
 scope.fetch=wrapped;
 ready.then(()=>{
  if(disposed||!scope.document?.body)return;
  bar=scope.document.createElement('aside');bar.id='remote-session-status';bar.setAttribute('aria-label','Remote session');
  bar.style.cssText='position:fixed;bottom:8px;right:8px;z-index:30;max-width:calc(100vw - 16px);background:#f8f7f2;color:#243128;border:1px solid #b9c3b9;padding:8px 12px;border-radius:8px;box-shadow:0 2px 10px #0002;font:14px system-ui';
  label=scope.document.createElement('span');
  button=scope.document.createElement('button');button.type='button';button.textContent='Sign out';button.style.cssText='min-height:44px;padding:8px;cursor:pointer';
  reconnect=scope.document.createElement('button');reconnect.type='button';reconnect.textContent='Reconnect';reconnect.style.cssText=button.style.cssText;reconnect.addEventListener('click',showPair);
  dialog=scope.document.createElement('dialog');dialog.id='remote-reconnect';dialog.className='explorer-install';dialog.setAttribute('aria-labelledby','remote-reconnect-title');
  const heading=scope.document.createElement('h2');heading.id='remote-reconnect-title';heading.textContent='Reconnect this phone';
  const explanation=scope.document.createElement('p');explanation.textContent='Your unsaved form is still open underneath. Enter a new one-use pairing token from the PC. After reconnecting, review your form and press Save again. Nothing is sent automatically.';
  form=scope.document.createElement('form');form.id='remote-reconnect-form';
  const inputLabel=scope.document.createElement('label');inputLabel.textContent='One-use pairing token';inputLabel.htmlFor='remote-reconnect-token';
  pairInput=scope.document.createElement('input');pairInput.id='remote-reconnect-token';pairInput.type='password';pairInput.autocomplete='off';pairInput.autocapitalize='none';pairInput.spellcheck=false;pairInput.required=true;pairInput.maxLength=100;pairInput.style.cssText='display:block;width:100%;box-sizing:border-box;margin:12px 0;min-height:44px;font:16px system-ui';
  pairError=scope.document.createElement('p');pairError.setAttribute('role','alert');
  pairButton=scope.document.createElement('button');pairButton.type='submit';pairButton.textContent='Reconnect securely';pairButton.className='btn primary';
  const close=scope.document.createElement('button');close.type='button';close.textContent='Keep form open';close.className='btn ghost';close.addEventListener('click',()=>dialog.close());
  form.append(inputLabel,pairInput,pairError,pairButton,close);dialog.append(heading,explanation,form);
  dialog.addEventListener('close',()=>{pairInput.value='';});
  form.addEventListener('submit',async event=>{
   event.preventDefault();if(pairButton.disabled)return;pairButton.disabled=true;pairError.textContent='';
   const token=pairInput.value.trim();pairInput.value='';
   try{
    const r=await original('/remote/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token}),credentials:'same-origin',cache:'no-store',redirect:'error'});
    if(!r.ok){const value=await r.json().catch(()=>({}));throw Error(value.error||'Pairing failed. Check the token and connection.');}
    info=await session();expired=false;showStatus();dialog.close();label.textContent='Reconnected. Your unsaved form is still open; review it and retry Save. ';
   }catch(e){pairError.textContent=e.message||'Reconnection failed. Your unsaved form is still open.';}
   finally{pairInput.value='';pairButton.disabled=false;}
  });
  button.addEventListener('click',async()=>{
   button.disabled=true;
   try{const r=await original('/remote/logout',{method:'POST',headers:{'Content-Type':'application/json','X-Explorer-CSRF':info.csrf},body:'{}',credentials:'same-origin',cache:'no-store',redirect:'error'});
    if(!r.ok)throw Error('Sign out could not be confirmed. Retry when connected.');
    info=null;leave();
   }catch(e){label.textContent=e.message+' ';button.disabled=false;}
  });
  bar.append(label,button,reconnect);scope.document.body.append(bar,dialog);showStatus();
 }).catch(()=>{}); // The exported readiness promise retains the failure for app boot.
 return {ready,dispose(){disposed=true;if(scope.fetch===wrapped)scope.fetch=original;dialog?.close();dialog?.remove();bar?.remove();}};
}
const client=createRemoteClient();
export const remoteReady=client.ready;

