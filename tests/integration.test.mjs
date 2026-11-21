import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../server.mjs';
import {newClaim} from '../public/claims-domain.mjs';
import {newBuild,suggestedKit} from '../public/cyberdeck-domain.mjs';
import {createTripPack,configureBasemap} from '../public/domain.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url))),work=path.join(root,'work');
await fs.mkdir(work,{recursive:true});const fixture=await fs.mkdtemp(path.join(work,'integration-'));
let failAI=false,localChats=0;
const aiOptions={config:{endpoint:'http://127.0.0.1:11434',model:'qwen3.5:9b',digest:'a'.repeat(64)},fetchImpl:async(url,options)=>{
 assert.ok(url.startsWith('http://127.0.0.1:11434/'));assert.equal(options.headers.Authorization,undefined);
 if(url.endsWith('/api/tags'))return Response.json({models:[{name:'qwen3.5:9b',digest:'a'.repeat(64)}]});
 if(url.endsWith('/api/show'))return Response.json({details:{format:'gguf'},model_info:{'general.architecture':'qwen35'}});
 if(url.endsWith('/api/ps'))return Response.json({models:[]});
 if(url.endsWith('/api/version'))return Response.json({version:'isolated-fixture'});
 if(url.endsWith('/api/chat')){localChats++;if(failAI)return Response.json({error:'isolated failure'},{status:500});const b=JSON.parse(options.body),id=b.format.properties.recordIds.items.enum[0];assert.ok(!options.body.includes('Fixture owner'));assert.ok(!options.body.includes('Synthetic isolated provenance'));return Response.json({model:'qwen3.5:9b',done:true,done_reason:'stop',message:{content:JSON.stringify({recordIds:[id],intents:['evidence','next_steps'],checkIds:['original_record']})},prompt_eval_count:100,eval_count:30});}
 throw Error('Unexpected local route');
}};

let app,checks=0;const ok=(x,label)=>{assert.ok(x,label);checks++;};
const call=(p,method='GET',body,revision)=>fetch(app.url+p,{method,headers:body?{'Content-Type':'application/json',...(revision!==undefined?{'If-Match':String(revision)}:{})}:{},body:body?JSON.stringify(body):undefined});
try{
 app=await startServer({aiOptions,port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports')});
 let state=await (await call('/api/state')).json();ok(state.revision===0&&state.trips.length===0,'empty isolated initial state');
 for(const file of ['/','/app.mjs','/domain.mjs','/claims.mjs','/opportunities.mjs','/cyberdeck.mjs','/fieldkit.mjs','/research-data.mjs','/data/research.json','/data/claims-guide.json','/data/cyberdeck-guide.json']){const r=await call(file);ok(r.status===200,file);ok((await r.text()).length>10,'nonempty '+file);}
 const research=await (await call('/data/research.json')).json(),area=research.areas[0],trip={id:'fixture-trip',title:'Isolated integration trip',date:'2026-11-21',endDate:'2026-11-22',target:'gold',materialGoal:'detectable',areaIds:[area.id],workflow:'gold',status:'draft'};
 state.trips=[trip];state.logs=[{id:'fixture-log',tripId:trip.id,areaId:area.id,date:'2026-11-21',hours:1.5,outcome:'no-find',notes:'Synthetic isolated effort record'}];
 state.finds=[{id:'fixture-find',name:'Fixture only',tripId:trip.id,mineral:'quartz',date:'2026-11-21',status:'kept',provenance:'Synthetic isolated provenance',photo:'data:image/png;base64,iVBORw0KGgo='}];
 state.transactions=[{id:'fixture-cost',date:'2026-11-21',type:'expense',amount:12.5}];
 state.claims=[newClaim('fixture-claim')];state.claims[0].name='Fixture case';
 state.comparables=[{id:'fixture-comp',title:'Unverified asking price fixture',form:'display',status:'asking',currency:'USD',price:100,checkedOn:'2026-11-18',confirmedSale:false}];
 state.cyberdeck=newBuild();state.cyberdeck.owner='Fixture owner';
 state.fieldKits=[{id:'fixture-kit',tripId:trip.id,areaId:area.id,owner:'Fixture owner',...suggestedKit('visual',area)}];
 let r=await call('/api/state','PUT',state,state.revision);ok(r.status===200,'cross-module state saves');state=await r.json();
 const localStatus=await(await call('/api/ai/status')).json();ok(localStatus.available&&localStatus.provider==='ollama-local'&&!localStatus.apiBilling,'local-only runtime state');
 const priorAI=structuredClone(state),requestAI={areaId:area.id,target:'azurite',question:'Which original source should be checked before planning this locality?',planningProfile:{homeBase:'Tucson, AZ',ownerName:'Fixture owner'}};
 let aiResponse=await call('/api/ai/research','POST',requestAI);ok(aiResponse.status===200,'local cited draft route');const draft=await aiResponse.json();ok(draft.provider==='ollama-local'&&draft.knownSources.length>0&&!draft.searched,'local draft citations');ok(draft.answerVersion===2&&draft.evidence.length>0&&draft.nextChecks.length>0,'structured catalog answer');assert.deepEqual(await(await call('/api/state')).json(),priorAI);checks++;
 failAI=true;aiResponse=await call('/api/ai/research','POST',requestAI);ok(aiResponse.status===503,'local model error shown');assert.deepEqual(await(await call('/api/state')).json(),priorAI);checks++;failAI=false;
 aiResponse=await call('/api/ai/research','POST',{...requestAI,web:true});ok(aiResponse.status===422,'web mode rejected');ok(localChats===2,'no hidden retries or cloud fallback');
 state.aiRuns=[{...draft,id:'fixture-local-ai',areaId:area.id,question:requestAI.question}];const savedAI=await call('/api/state','PUT',state,state.revision);ok(savedAI.status===200,'local draft persists through explicit state save');state=await savedAI.json();

 const revision=state.revision,backup=await (await call('/api/export')).json();
 ok(backup.fieldKits[0].items.length>0&&backup.cyberdeck.owner==='Fixture owner','backup preserves hardware/kit');
 ok(backup.comparables[0].status==='asking'&&backup.transactions.length===1,'market evidence separate from ledger');
 for(const mutate of [s=>s.settings.costsComplete='false',s=>s.settings.costsComplete=1,s=>s.finds[0].mineral=42,s=>s.finds[0].quality={},s=>s.finds[0].permission=[],s=>s.finds[0].provenance=9,s=>s.fieldKits[0].items[0].packed=true,s=>s.cyberdeck.requirements.targetHours=-1,s=>{s.comparables[0].status='sold';},s=>s.claims[0].land.evidence=42,s=>delete s.trips[0].areaIds,s=>s.aiRuns={},s=>s.trips[0].status='ready',s=>s.aiRuns[0].evidence[0].events={},s=>s.aiRuns[0].evidence[0].historicalFact={},s=>s.aiRuns[0].nextChecks={},s=>s.aiRuns[0].nextChecks[0].action=42,s=>s.aiRuns[0].focus=['verified_rights'],s=>s.aiRuns[0].unknowns='none',s=>s.aiRuns[0].answerVersion=999,s=>s.aiRuns[0].evidence[0].publicationDate={},s=>s.aiRuns[0].evidence[0].url='javascript:alert(1)']){
  const bad=structuredClone(backup);mutate(bad);r=await call('/api/import','POST',{state:bad},revision);ok(r.status===422,'malformed cross-module backup rejected');
  const current=await(await call('/api/state')).json();assert.deepEqual(current,backup);checks++;
 }
 configureBasemap(JSON.parse(await fs.readFile(path.join(root,'public/data/basemap.json'),'utf8')));
 const pack=createTripPack(trip,research,state.settings,{kits:state.fieldKits,logs:state.logs,finds:state.finds});
 r=await call('/api/save-export','POST',{name:'isolated-field-pack.html',content:pack});ok(r.status===201||r.status===200,'pack export save');const saved=await r.json();
 r=await call(saved.url);ok(r.status===200,'export retrievable');const bytes=await r.text();ok(bytes===pack,'exact export bytes');
 ok(/attachment/.test(r.headers.get('content-disposition')),'download response');
 await app.close();app=await startServer({aiOptions,port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports')});
 state=await(await call('/api/state')).json();assert.deepEqual(state,backup);checks++;
 r=await call('/api/import','POST',{state:backup},state.revision);ok(r.status===200,'valid cross-module restore');
 const restored=await r.json();ok(restored.revision===state.revision+1,'restore revision advances');
 ok((await fs.readdir(path.join(fixture,'data','backups'))).length>0,'recovery snapshots created');
 r=await call('/api/stop','POST',{confirm:false});ok(r.status===422,'stop requires explicit JSON confirmation');
 r=await call('/api/stop','POST',{confirm:true});ok(r.status===200,'clean stop endpoint responds');await app.close();app=null;
 console.log('INTEGRATION_CHECKS_PASSED '+checks+' checks: isolated HTTP modules/state/backup/import/restart/exact exports/clean stop; no live workspace writes or API calls.');
}finally{
 await app?.close();
 const absolute=path.resolve(fixture),expected=path.resolve(work)+path.sep;
 if(!absolute.startsWith(expected)||!path.basename(absolute).startsWith('integration-'))throw Error('Fixture cleanup boundary mismatch');
 await fs.rm(absolute,{recursive:true,force:true});
}
