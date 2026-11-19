// Progressive mobile controls; state and save semantics remain owned by app.mjs.
export function createConnectionMonitor({fetchImpl=globalThis.fetch,navigatorObject=globalThis.navigator,onChange=()=>{},timeoutMs=5000}={}){
 let controller=null,sequence=0,closed=false;
 const publish=status=>{if(!closed)onChange(status);return status;};
 async function check(){
  if(closed)return null;
  const current=++sequence;controller?.abort();
  if(navigatorObject?.onLine===false)return publish('offline');
  controller=new AbortController();const signal=controller.signal;
  const timer=setTimeout(()=>controller?.signal===signal&&controller.abort(),timeoutMs);
  try{
   const response=await fetchImpl('/api/health',{cache:'no-store',credentials:'same-origin',headers:{Accept:'application/json'},signal});
   const body=response.ok?await response.json():null;
   if(current!==sequence||closed)return null;
   return publish(body?.ok===true?'connected':'unreachable');
  }catch{if(current===sequence&&!closed)return publish(navigatorObject?.onLine===false?'offline':'unreachable');return null;}
  finally{clearTimeout(timer);}
 }
 return {check,close(){closed=true;sequence++;controller?.abort();}};
}
export async function registerOfflineWorker(win=globalThis.window,nav=globalThis.navigator){
 if(!win?.isSecureContext||!nav?.serviceWorker||!['http:','https:'].includes(win.location.protocol))return {registered:false,reason:'Secure app connection and browser support required.'};
 try{const registration=await nav.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});return {registered:true,registration};}
 catch{return {registered:false,reason:'Offline support could not be registered. The connected workspace remains available.'};}
}
export function mountMobile({doc=globalThis.document,win=globalThis.window,nav=globalThis.navigator,fetchImpl=globalThis.fetch}={}){
 if(!doc?.body||!win)return null;
 if(doc.getElementById('explorer-mobile-controls'))return null;
 const holder=doc.createElement('div');holder.id='explorer-mobile-controls';
 holder.innerHTML='<section class="explorer-connection" id="explorer-connection" role="status" aria-live="polite" hidden><p></p><button type="button" data-mobile-action="retry">Retry connection</button></section><button type="button" class="mobile-nav-shade" tabindex="-1" aria-label="Close navigation" data-mobile-action="close-nav" hidden></button><dialog class="explorer-install" id="explorer-install" aria-labelledby="explorer-install-title"><h2 id="explorer-install-title">Explorer on this device</h2><p data-install-message>Use your private Explorer address on your phone. The PC must be awake with Explorer running and your private connection available.</p><p>On a supported secure connection, your browser can install Explorer or add it to the Home Screen. Installing adds a convenient app window; it does not set up remote access.</p><p>Private records are not cached. No offline changes are queued. Download a standalone trip pack before leaving connection coverage.</p><div class="actions"><button type="button" class="btn primary" data-mobile-action="install" hidden>Install Explorer</button><button type="button" class="btn ghost" data-mobile-action="close-info">Close</button></div></dialog>';
 doc.body.prepend(holder);
 const banner=holder.querySelector('#explorer-connection'),shade=holder.querySelector('.mobile-nav-shade'),info=holder.querySelector('#explorer-install');
 const narrow=win.matchMedia('(max-width: 700px)'),standalone=win.matchMedia('(display-mode: standalone)');
 let menuOpen=false,lastSidebar=null,installPrompt=null,disposed=false,lastCheck=0,scheduled=false;
 const attr=(el,name,value)=>{if(el&&el.getAttribute(name)!==value)el.setAttribute(name,value);};
 const removeAttr=(el,name)=>{if(el?.hasAttribute(name))el.removeAttribute(name);};
 const setInert=(el,value)=>{if(el&&el.inert!==value)el.inert=value;};
 function sync(){
  if(disposed)return;
  const sidebar=doc.getElementById('sidebar'),workspace=doc.querySelector('.workspace'),toggle=doc.querySelector('.mobile-menu');
  if(!sidebar)return;
  if(sidebar!==lastSidebar){lastSidebar=sidebar;menuOpen=false;}
  let close=sidebar.querySelector('.mobile-nav-close');
  if(!close){close=doc.createElement('button');close.type='button';close.className='mobile-nav-close';close.dataset.mobileAction='close-nav';close.textContent='Close navigation';sidebar.prepend(close);}
  let tools=sidebar.querySelector('.mobile-app-tools');
  if(!tools){tools=doc.createElement('div');tools.className='mobile-app-tools';tools.innerHTML='<button type="button" class="btn ghost" data-mobile-action="info">Install / phone access</button><p>Private workspace · connection to the PC required</p>';(sidebar.querySelector('.sidebar-foot')||sidebar).append(tools);}
  const infoButton=tools.querySelector('button'),label=standalone.matches||nav.standalone?'App information':installPrompt?'Install Explorer':'Install / phone access';
  if(infoButton.textContent!==label)infoButton.textContent=label;
  if(!narrow.matches)menuOpen=false;
  const open=narrow.matches&&menuOpen;
  if(sidebar.classList.contains('open')!==open)sidebar.classList.toggle('open',open);
  setInert(sidebar,narrow.matches&&!open);setInert(workspace,open);
  attr(toggle,'aria-expanded',String(open));attr(toggle,'aria-controls','sidebar');attr(toggle,'aria-label',open?'Close navigation':'Open navigation');
  if(open){attr(sidebar,'role','dialog');attr(sidebar,'aria-modal','true');attr(sidebar,'aria-label','Explorer navigation');}
  else{removeAttr(sidebar,'role');removeAttr(sidebar,'aria-modal');removeAttr(sidebar,'aria-label');}
  shade.hidden=!open;shade.classList.toggle('is-open',open);
  if(doc.body.dataset.mobileNav!==(open?'open':'closed'))doc.body.dataset.mobileNav=open?'open':'closed';
 }
 function setMenu(open,restore=true){menuOpen=!!open;sync();if(menuOpen)doc.querySelector('.mobile-nav-close')?.focus();else if(restore)doc.querySelector('.mobile-menu')?.focus();}
 function showInfo(){setMenu(false,false);info.querySelector('[data-mobile-action=install]').hidden=!installPrompt;info.showModal();}
 async function install(){
  if(!installPrompt)return;
  const prompt=installPrompt;installPrompt=null;info.querySelector('[data-mobile-action=install]').hidden=true;sync();
  try{await prompt.prompt();const choice=await prompt.userChoice;info.querySelector('[data-install-message]').textContent=choice?.outcome==='accepted'?'Installation was requested. Follow your browser’s installation status; the PC connection is still required.':'Installation was dismissed. You can continue using Explorer in this browser.';}
  catch{info.querySelector('[data-install-message]').textContent='Installation did not finish. You can continue using Explorer in this browser.';}
 }
 function positionBanner(){doc.documentElement.style.setProperty('--mobile-banner-height',banner.hidden?'0px':banner.offsetHeight+'px');}
 const infoClosed=()=>{if(narrow.matches)doc.querySelector('.mobile-menu')?.focus();};
 info.addEventListener('close',infoClosed);
 const monitor=createConnectionMonitor({fetchImpl,navigatorObject:nav,onChange:status=>{
  banner.hidden=status==='connected';banner.querySelector('p').textContent=status==='offline'?'This device is offline. Workspace saves and local research need a connection to your Explorer PC. No changes are queued. Keep this page open to retain unsaved fields.':'The Explorer server is unavailable. This page may show earlier loaded information. Saves are not confirmed; no offline changes are queued. Keep unsaved forms open and reconnect.';positionBanner();
 }});
 function check(){lastCheck=Date.now();return monitor.check();}
 function click(event){
  const action=event.target.closest?.('[data-mobile-action]')?.dataset.mobileAction;
  if(action){event.preventDefault();event.stopImmediatePropagation();if(action==='close-nav')setMenu(false);if(action==='info')showInfo();if(action==='close-info')info.close();if(action==='install')void install();if(action==='retry')void check();return;}
  if(narrow.matches&&event.target.closest?.('[data-action="menu"]')){event.preventDefault();event.stopImmediatePropagation();setMenu(!menuOpen);return;}
  if(menuOpen&&event.target.closest?.('#sidebar [data-action="nav"],#sidebar a.brand')){setMenu(false,false);queueMicrotask(()=>doc.getElementById('main')?.focus({preventScroll:true}));}
 }
 function keydown(event){
  if(!menuOpen)return;
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();setMenu(false);return;}
  if(event.key!=='Tab')return;
  const controls=[...doc.querySelectorAll('#sidebar button:not([disabled]),#sidebar a[href]')].filter(el=>!el.hidden);
  const first=controls[0],last=controls.at(-1);if(!first)return;
  if(!doc.getElementById('sidebar')?.contains(doc.activeElement)){event.preventDefault();first.focus();return;}
  if(event.shiftKey&&doc.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&doc.activeElement===last){event.preventDefault();first.focus();}
 }
 const beforeInstall=event=>{event.preventDefault();installPrompt=event;sync();};
 const installed=()=>{installPrompt=null;info.querySelector('[data-mobile-action=install]').hidden=true;info.querySelector('[data-install-message]').textContent='Explorer was installed on this device. A connection to your PC is still required.';sync();};
 const focus=()=>{if(doc.visibilityState!=='hidden'&&Date.now()-lastCheck>15000)void check();};
 const observer=new win.MutationObserver(()=>{if(!scheduled){scheduled=true;queueMicrotask(()=>{scheduled=false;sync();});}});
 observer.observe(doc.getElementById('app')||doc.body,{childList:true,subtree:true});
 doc.addEventListener('click',click,true);doc.addEventListener('keydown',keydown,true);doc.addEventListener('visibilitychange',focus);
 win.addEventListener('resize',positionBanner);win.addEventListener('online',check);win.addEventListener('offline',check);win.addEventListener('focus',focus);win.addEventListener('beforeinstallprompt',beforeInstall);win.addEventListener('appinstalled',installed);narrow.addEventListener('change',sync);standalone.addEventListener('change',sync);
 sync();void check();void registerOfflineWorker(win,nav);
 return {checkConnection:check,destroy(){menuOpen=false;sync();disposed=true;monitor.close();observer.disconnect();doc.removeEventListener('click',click,true);doc.removeEventListener('keydown',keydown,true);doc.removeEventListener('visibilitychange',focus);win.removeEventListener('resize',positionBanner);win.removeEventListener('online',check);win.removeEventListener('offline',check);win.removeEventListener('focus',focus);win.removeEventListener('beforeinstallprompt',beforeInstall);win.removeEventListener('appinstalled',installed);narrow.removeEventListener('change',sync);standalone.removeEventListener('change',sync);setInert(doc.querySelector('.workspace'),false);setInert(doc.getElementById('sidebar'),false);doc.querySelector('.mobile-nav-close')?.remove();doc.querySelector('.mobile-app-tools')?.remove();delete doc.body.dataset.mobileNav;doc.documentElement.style.setProperty('--mobile-banner-height','0px');info.removeEventListener('close',infoClosed);holder.remove();}};
}
if(typeof document!=='undefined'&&typeof window!=='undefined')mountMobile();
