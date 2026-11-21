import assert from 'node:assert/strict';
import {createRemoteClient} from '../public/remote-client.mjs';
let checks=0;
const ok=(value,message)=>{assert.ok(value,message);checks++;};
function fixture(){
 const nodes=new Map(),calls=[],redirects=[];let authorized=true,csrf='initial-csrf',pairFails=false,holdNext=false,heldReady,releaseHeld;
 const createElement=tag=>({tag,children:[],listeners:new Map(),style:{},value:'',open:false,disabled:false,hidden:false,
  setAttribute(name,value){this[name]=value;},append(...children){this.children.push(...children);for(const child of children)if(child.id)nodes.set(child.id,child);},
  addEventListener(kind,fn){this.listeners.set(kind,fn);},focus(){},showModal(){this.open=true;},close(){this.open=false;this.listeners.get('close')?.();},remove(){nodes.delete(this.id);},
  async fire(kind){await this.listeners.get(kind)?.({preventDefault(){}});}
 });
 const body=createElement('body'),draft=createElement('textarea');draft.id='unsaved-draft';draft.value='UI fixture unsaved notes';body.append(draft);
 const scope={document:{body,createElement,getElementById:id=>nodes.get(id)},location:{protocol:'https:',hostname:'explorer.test',origin:'https://explorer.test:48767',href:'https://explorer.test:48767/',replace:url=>redirects.push(url)},fetch:async(input,init)=>{
  const url=typeof input==='string'?input:new URL(input.url).pathname;calls.push({url,input,init});
  if(url==='/remote/session')return authorized?Response.json({authenticated:true,csrf,role:'owner'}):Response.json({error:'Session ended'},{status:401});
  if(url==='/remote/pair'){
   if(pairFails||JSON.parse(init.body).token!=='fixture-one-use-token')return Response.json({error:'Invalid fixture token'},{status:401});
   authorized=true;csrf='new-csrf';return Response.json({ok:true});
  }
  if(holdNext&&url==='/api/state'){holdNext=false;return new Promise(resolve=>{releaseHeld=resolve;heldReady();});}
  return authorized?Response.json({ok:true}):Response.json({error:'Session ended'},{status:401});
 }};
 return {scope,nodes,calls,redirects,draft,expire(){authorized=false;},failPair(){pairFails=true;},allowPair(){pairFails=false;},holdApi(){holdNext=true;return new Promise(resolve=>heldReady=resolve);},releaseUnauthorized(){releaseHeld(Response.json({error:'Old expired request'},{status:401}));}};
}
const f=fixture(),client=createRemoteClient(f.scope);await client.ready;await Promise.resolve();
ok(f.nodes.has('remote-reconnect'),'reconnect dialog available without replacing existing form');
f.expire();
await assert.rejects(f.scope.fetch('/api/state',{method:'PUT',body:'{}'}),/Unsaved fields remain open/);checks++;
ok(f.redirects.length===0,'expired save never navigates away');
ok(f.draft.value==='UI fixture unsaved notes','draft remains unchanged');
ok(f.calls.filter(x=>x.url==='/api/state').length===1,'failed mutation is not retried');
const dialog=f.nodes.get('remote-reconnect'),form=f.nodes.get('remote-reconnect-form'),token=f.nodes.get('remote-reconnect-token');
ok(dialog.open,'expiry opens reconnect modal over existing form');
token.value='secret that is being abandoned';dialog.close();ok(token.value==='','closing clears token but preserves draft');
await assert.rejects(f.scope.fetch('/api/health'),/session ended/);checks++;
ok(dialog.open&&f.redirects.length===0,'expired health probe does not discard draft');
f.failPair();token.value='fixture-one-use-token';await form.fire('submit');
ok(dialog.open,'bad pairing keeps recovery dialog open');ok(token.value==='','failed pairing clears token');
ok(f.redirects.length===0&&f.draft.value==='UI fixture unsaved notes','bad pairing preserves original page');
f.allowPair();token.value='fixture-one-use-token';await form.fire('submit');
ok(!dialog.open&&token.value==='','successful pairing closes and clears recovery form');
ok(f.calls.filter(x=>x.url==='/api/state').length===1,'successful pairing does not replay failed write');
ok(f.redirects.length===0&&f.draft.value==='UI fixture unsaved notes','successful pairing retains original unsaved draft');
await f.scope.fetch('/api/state',{method:'PUT',body:'{"reviewed":true}'});
const saved=f.calls.at(-1);ok(saved.input.headers.get('X-Explorer-CSRF')==='new-csrf','explicit retry uses new session CSRF');
ok(f.calls.filter(x=>x.url==='/api/state').length===2,'only explicit save retry sends second write');
await f.scope.fetch('https://foreign.test/api/state',{method:'POST',body:'{}'});
ok(f.calls.at(-1).init.headers===undefined,'CSRF never goes to foreign origin');
client.dispose();ok(!f.nodes.has('remote-reconnect')&&!f.nodes.has('remote-session-status'),'dispose removes client UI');
const race=fixture(),raceClient=createRemoteClient(race.scope);await raceClient.ready;await Promise.resolve();
const started=race.holdApi(),oldRequest=race.scope.fetch('/api/state',{method:'PUT',body:'{}'}).catch(error=>error);await started;
race.expire();await assert.rejects(race.scope.fetch('/api/health'),/session ended/);checks++;
race.nodes.get('remote-reconnect-token').value='fixture-one-use-token';await race.nodes.get('remote-reconnect-form').fire('submit');
ok(!race.nodes.get('remote-reconnect').open,'race control successfully reconnects first');
race.releaseUnauthorized();ok((await oldRequest).message.includes('earlier request'),'delayed failed request is still rejected');
ok(!race.nodes.get('remote-reconnect').open&&race.redirects.length===0,'old-session 401 cannot expire a new valid session');
await race.scope.fetch('/api/state',{method:'PUT',body:'{}'});ok(race.calls.at(-1).input.headers.get('X-Explorer-CSRF')==='new-csrf','new session survives delayed old failure');raceClient.dispose();
const initial=fixture();initial.expire();const unauthenticated=createRemoteClient(initial.scope);
await assert.rejects(unauthenticated.ready,/Pair this phone/);checks++;
ok(initial.redirects.length===1&&initial.redirects[0]==='/remote/pair','unpaired initial boot still navigates to pairing');unauthenticated.dispose();
console.log('REMOTE_CLIENT_CHECKS_PASSED '+checks+' controls: expired saves retain drafts, recovery fails safely, new CSRF, no write replay, no remote browser or production calls.');
