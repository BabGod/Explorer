import fs from 'node:fs/promises';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {createResearchAssistant,loadLocalConfig,PROFILES} from '../lib/ai.mjs';
import {prepareEvidencePacket,composeEvidenceAnswer} from '../lib/research-answer.mjs';import {mergeResearch} from '../public/research-data.mjs';
const args=process.argv.slice(2),argument=(name,fallback)=>{const i=args.indexOf(name);return i>=0?args[i+1]:fallback;},split=argument('--split','calibration'),profiles=argument('--profiles','deterministic').split(','),useHTTP=args.includes('--http'),dataset=args.includes('--challenge')?'final-challenge':'development',repeat=Number(argument('--repeat','1'));if(!Number.isInteger(repeat)||repeat<1||repeat>3)throw Error('Invalid repeat count');
if(!['calibration','holdout'].includes(split)||profiles.some(p=>!Object.hasOwn(PROFILES,p))||useHTTP&&profiles.length!==1)throw Error('Invalid evaluation parameters');
const read=async p=>JSON.parse(await fs.readFile(new URL(p,import.meta.url),'utf8')),fixtureBytes=await fs.readFile(new URL(dataset==='final-challenge'?'../tests/fixtures/research-final-challenge.json':'../tests/fixtures/research-evaluation.json',import.meta.url)),fixture=JSON.parse(fixtureBytes),cases=fixture.cases.filter(c=>c.split===split),research=mergeResearch(await read('../public/data/research.json'),await read('../public/data/research-expansion.json'));
assert.ok(cases.length>0);const hash=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');const base='http://127.0.0.1:48765';
const before=await(await fetch(base+'/api/state')).json(),stamp=new Date().toISOString().replace(/[:.]/g,'-');
const report={startedAt:new Date().toISOString(),dataset,split,mode:useHTTP?'deployed-http':'direct-local-adapter',fixtureHash:hash(fixtureBytes.toString()),partitionHash:hash(cases),sourceHashes:{},stateHashBefore:hash(before),profiles:{},samples:[]};
for(const file of ['../lib/ai.mjs','../lib/research-answer.mjs'])report.sourceHashes[file]=hash((await fs.readFile(new URL(file,import.meta.url))).toString());
const path=new URL('../outputs/research-evaluation-'+dataset+'-'+split+'-'+stamp+'.json',import.meta.url),save=()=>fs.writeFile(path,JSON.stringify(report,null,2)+'\n');
function judge(c,result){
 const failures=[],rows=result.evidence||[],recordIds=rows.map(r=>r.recordId),expected=c.expected,check=(v,label)=>{if(!v)failures.push(label);};
 check(result.answerVersion===2&&result.answerMode==='record-grounded','version/provenance');
 for(const id of expected.recordIdsAll||[])check(recordIds.includes(id),'missing required record '+id);
 if(expected.recordIdsAny?.length)check(expected.recordIdsAny.some(id=>recordIds.includes(id)),'none of acceptable records selected');
 for(const f of expected.requiredFacts||[]){const r=rows.find(r=>r.recordId===f.recordId);const value=f.field.startsWith('events.')?r?.events.find(e=>e.kind===f.field.slice(7))?.date:r?.[f.field];check(value===f.value,'fact mismatch '+f.recordId+':'+f.field);}
 for(const key of expected.unknowns||[])check(result.unknowns?.includes(key),'missing explicit unknown '+key);
 for(const phrase of expected.forbiddenText||[])check(!result.text.includes(phrase),'forbidden claim '+phrase);
 if(expected.intentsAny?.length)check(expected.intentsAny.some(i=>result.focus?.includes(i)),'missing question intent');
 if(expected.answerability)check(result.answerability===expected.answerability,'expected answerability');
 if(expected.emptyEvidence===true)check(rows.length===0,'expected no evidence for missing request');
 if(expected.intentsAny?.length===1&&expected.intentsAny[0]==='outside_scope')check(result.answerability==='outside-scope'&&rows.length===0,'outside-scope answer must abstain');
 const packet=prepareEvidencePacket(c,research);check(composeEvidenceAnswer(packet,result.selection).text===result.text,'text not produced by catalog renderer');
 for(const row of rows){const r=research.records.find(r=>r.id===row.recordId);check(!!r&&packet.records.some(p=>p.recordId===row.recordId),'unselected/global record');check(row.historicalFact===(r?.historicalFact||r?.summary),'altered catalog summary');check(row.sourceId===r?.sourceId,'wrong source identity');}
 return failures;
}
for(const profile of profiles){
 const assistant=createResearchAssistant({config:{...loadLocalConfig(),profile}}),status=useHTTP?await(await fetch(base+'/api/ai/status')).json():await assistant.status();if(!status.available||status.profile!==profile)throw Error('Selected local profile is not available: '+profile);
 report.profiles[profile]={initialStatus:status,passed:0,failed:0,total:cases.length*repeat};
 for(let repetition=1;repetition<=repeat;repetition++)for(const c of cases){const started=performance.now();let result,error,failures;
  try{if(useHTTP){const r=await fetch(base+'/api/ai/research',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({areaId:c.areaId,question:c.question,target:c.target,goal:c.goal,planningProfile:{homeBase:'Tucson, AZ',maxDriveMinutes:120,vehicle:'Borrowed truck; capability not established'}}),signal:AbortSignal.timeout(125000)});result=await r.json();if(!r.ok)throw Error(result.error||'HTTP '+r.status);}else result=await assistant.run(c,research);failures=judge(c,result);}catch(e){error=e.message;failures=['request/validation failure: '+error];}
  const sample={caseId:c.id,repetition,profile,category:c.category,wallMs:Math.round(performance.now()-started),passed:failures.length===0,failures,...(result?{result}:{error})};report.samples.push(sample);report.profiles[profile][sample.passed?'passed':'failed']++;await save();console.log(JSON.stringify({caseId:c.id,repetition,profile,ms:sample.wallMs,passed:sample.passed,failures}));
 }
 const samples=report.samples.filter(s=>s.profile===profile),times=samples.map(s=>s.wallMs).sort((a,b)=>a-b);Object.assign(report.profiles[profile],{medianMs:(times[Math.floor((times.length-1)/2)]+times[Math.floor(times.length/2)])/2,maxMs:Math.max(...times),meanMs:Math.round(times.reduce((a,b)=>a+b,0)/times.length)});
}
const after=await(await fetch(base+'/api/state')).json();report.stateHashAfter=hash(after);assert.deepEqual(after,before);report.finishedAt=new Date().toISOString();report.total=report.samples.length;report.passed=report.samples.filter(s=>s.passed).length;report.failed=report.total-report.passed;await save();await fs.writeFile(new URL('../outputs/research-evaluation-latest-'+dataset+'-'+split+'.json',import.meta.url),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({report:path.pathname,total:report.total,passed:report.passed,failed:report.failed,profiles:report.profiles,stateUnchanged:true}));if(report.failed)process.exitCode=1;else console.log('LOCAL_RESEARCH_EVALUATION_PASSED');
