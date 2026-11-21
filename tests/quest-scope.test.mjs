import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {defaultState,validateState} from '../lib/validation.mjs';
import {startServer} from '../server.mjs';
import {createTripPack} from '../public/domain.mjs';
let checks=0;const ok=(value,label)=>{assert.ok(value,label);checks++;};
const state=defaultState(),trip={id:'quest-scope-fixture',title:'UI fixture only',areaIds:[],date:'2026-11-21',status:'ready',accessCheck:'Synthetic scoped access evidence',routeCheck:'Synthetic route evidence',siteDescription:'Synthetic footprint <A> & boundary',plannedActivity:'hand-excavation',activityPermission:'Synthetic activity evidence <B>',stopConditions:'Synthetic stop if <limit>'};
state.trips=[trip];validateState(state);checks++;
for(const field of ['siteDescription','activityPermission','stopConditions'])for(const missing of [undefined,'','   ',42,{}]){
 const bad=structuredClone(state);bad.trips[0][field]=missing;
 assert.throws(()=>validateState(bad));checks++;
}
for(const activity of ['excavate-anywhere',42,{}]){const bad=structuredClone(state);bad.trips[0].plannedActivity=activity;assert.throws(()=>validateState(bad));checks++;}
const old=structuredClone(state);for(const field of ['siteDescription','plannedActivity','activityPermission','stopConditions'])delete old.trips[0][field];validateState(old);checks++;
const draft=structuredClone(old);draft.trips[0].status='draft';draft.trips[0].plannedActivity='hand-excavation';validateState(draft);checks++;
const pack=createTripPack(trip,{areas:[],records:[],sources:[]},state.settings);
for(const value of ['Synthetic footprint &lt;A&gt; &amp; boundary','hand-excavation','Synthetic activity evidence &lt;B&gt;','Synthetic stop if &lt;limit&gt;'])ok(pack.includes(value),'scope field escaped in offline pack');
const work=await fs.realpath(new URL('../work/',import.meta.url)),fixture=await fs.mkdtemp(path.join(work,'quest-scope-'));let app;
try{
 const options={port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports')};app=await startServer(options);
 let response=await fetch(app.url+'/api/state',{method:'PUT',headers:{'Content-Type':'application/json','If-Match':'0'},body:JSON.stringify(state)});ok(response.status===200,'valid fixture saves');const saved=await response.json();
 const malformed=structuredClone(saved);delete malformed.trips[0].activityPermission;
 response=await fetch(app.url+'/api/import',{method:'POST',headers:{'Content-Type':'application/json','If-Match':String(saved.revision)},body:JSON.stringify({state:malformed})});ok(response.status===422,'incomplete excavation import rejected');
 assert.deepEqual(await(await fetch(app.url+'/api/state')).json(),saved);checks++;
 await app.close();app=await startServer(options);const reloaded=await(await fetch(app.url+'/api/state')).json();
 assert.deepEqual(reloaded.trips[0],trip);checks++;
 console.log('QUEST_SCOPE_CHECKS_PASSED '+checks+' controls: activity/scope validation, legacy drafts, escaped offline pack and isolated persistence/import preservation. No field authorization inferred.');
}finally{await app?.close();const real=await fs.realpath(fixture);assert.ok(real.startsWith(work+path.sep)&&path.basename(real).startsWith('quest-scope-'));await fs.rm(real,{recursive:true,force:true});}
