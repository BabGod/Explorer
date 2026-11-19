import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {defaultState} from '../lib/validation.mjs';
const nodes=new Map(),listeners=new Map();let inMemoryState=defaultState(),ready;
inMemoryState.settings.maxDriveMinutes=90;inMemoryState.settings.vehicle='Paved roads only; no high-clearance assumption';
const firstPage=new Promise(r=>ready=r);let timeout,checks=0,statusRequests=0,failStatus=false,modelFailure=null;
const check=(value,message)=>{assert.ok(value,message);checks++;};
const equal=(a,b)=>{assert.deepEqual(a,b);checks++;};
const localBase={provider:'ollama-local',model:'qwen3.5:9b',endpoint:'http://127.0.0.1:11434',configured:true,connected:false,available:false,loaded:false,exercised:false,running:false,mode:'offline',reason:'Fixture Ollama is offline.',limits:{contextTokens:8192,outputTokens:700,timeoutSeconds:120},hardware:{cpu:'AMD Ryzen 7 7700X',ramGiB:32,gpu:'NVIDIA GeForce RTX 4070',vramGiB:12},modelStorage:'C:/Users/Braeden/.ollama/models',version:'fixture-version',sourceScope:'Dated supplied records only',apiBilling:false};
const groundedAnswer={provider:'ollama-local',answerVersion:2,answerMode:'record-grounded',focus:['historical-evidence','access'],answerability:'supported-records',text:'Fixture catalog answer [fixture-source]. <script>not markup</script>',citations:[],knownSources:[{id:'fixture-source',url:'https://www.blm.gov/programs/recreation/rockhounding',title:'Fixture source reference'}],scopeNote:'Dated records only <scope> & unknown current access.',evidence:[{recordId:'fixture-record-1',title:'Historic <claim> & mineral record',sourceId:'fixture-source',sourceTitle:'Agency <report> & catalog',url:'https://www.blm.gov/programs/recreation/rockhounding#page=19',locator:'Printed p. 19 / table <A> & map',publicationDate:null,historicalFact:'Catalog says green fluorite <in veins> & calcite.',reviewLimits:'Explorer review: present exposure <unknown> & no access finding.',events:[{kind:'claim-location',date:'1962-09-20'},{kind:'recording',date:'1979-03'},{kind:'historical-event',date:'1915'},{kind:'discovery',date:null}]},{recordId:'fixture-record-2',title:'Second dated record',sourceId:'fixture-source',sourceTitle:'Second publication',url:'javascript:alert(1)',locator:null,publicationDate:'1972',historicalFact:'A second catalog paraphrase.',reviewLimits:'No new verification.',events:[]}],nextChecks:[{id:'original-pages',title:'Inspect <original> pages',action:'Compare page 19 & map <A> before relying on the record.'}],searched:false,model:'qwen3.5:9b',generatedAt:'2026-11-19T12:00:00.000Z',usage:{inputTokens:30,outputTokens:13},status:'completed',elapsedMs:1250,metrics:{loadMs:100,generationMs:1150,tokensPerSecond:11.3}};
let answerResponse=groundedAnswer;
let runtimeStatus={...localBase},holdModel=false,releaseModel,modelStarted;const modelRequests=[],timers=new Set();
const node=id=>{if(!nodes.has(id)){let html='';nodes.set(id,{id,value:'',isConnected:true,classList:{add(){},remove(){},toggle(){}},get innerHTML(){return html;},set innerHTML(v){html=v;if(id==='#page'&&v)ready();},textContent:'',append(){},focus(){},setSelectionRange(){},showModal(){this.open=true;},close(){this.open=false;}});}return nodes.get(id);};
const originals=Object.fromEntries(['document','location','window','history','fetch','FormData','setTimeout','clearTimeout'].map(k=>[k,globalThis[k]]));
globalThis.setTimeout=(fn,delay,...args)=>{const handle=originals.setTimeout(fn,delay,...args);timers.add(handle);return handle;};
globalThis.clearTimeout=handle=>{timers.delete(handle);originals.clearTimeout(handle);};
globalThis.document={activeElement:null,querySelector:node,getElementById:id=>node('#'+id),addEventListener:(kind,fn)=>{const list=listeners.get(kind)||[];list.push(fn);listeners.set(kind,list);},createElement:()=>({isConnected:true})};
globalThis.location={hash:'#guide'};globalThis.window={scrollTo(){}};globalThis.history={replaceState(){}};
globalThis.FormData=class {constructor(form){this.values=new Map(Object.entries(form.values||{}));}get(key){return this.values.get(key)??null;}has(key){return this.values.has(key);}[Symbol.iterator](){return this.values[Symbol.iterator]();}};
globalThis.fetch=async(url,options={})=>{
 if(url==='/api/state'){
  if(options.method==='PUT'){const incoming=JSON.parse(options.body);assert.equal(options.headers['If-Match'],String(inMemoryState.revision));inMemoryState={...incoming,revision:inMemoryState.revision+1};}
  return Response.json(inMemoryState);
 }
 if(url==='/api/health')return Response.json({ok:true,dataPath:'G:/AI/ISOLATED MEMORY/data',exportPath:'G:/AI/ISOLATED MEMORY/exports'});
 if(url==='/api/exports')return Response.json({files:[]});
 if(url==='/api/ai/status'){statusRequests++;if(failStatus)throw Error('Fixture status endpoint failure');return Response.json(runtimeStatus);}
 if(url==='/api/ai/research'){
  equal(options.method,'POST');const body=JSON.parse(options.body);modelRequests.push(body);
  equal(Object.keys(body).sort(),['areaId','goal','planningProfile','question','target']);
  if(holdModel)await new Promise(resolve=>{releaseModel=resolve;modelStarted();});
  if(modelFailure)return Response.json({error:modelFailure},{status:503});
  runtimeStatus={...runtimeStatus,loaded:true,exercised:true};
  return Response.json(answerResponse);
 }
 if(typeof url==='string'&&url.startsWith('/data/'))return Response.json(JSON.parse(await fs.readFile(new URL('../public'+url,import.meta.url),'utf8')));
 throw Error('Unexpected fixture request; external/runtime requests are forbidden: '+url);
};
const click=async(action,id='')=>{const el={dataset:{action,id},closest:()=>null,disabled:false};for(const fn of listeners.get('click')||[])await fn({target:{closest:selector=>selector==='[data-action]'?el:null},preventDefault(){}});};
const change=async(id,value)=>{for(const fn of listeners.get('change')||[])await fn({target:{id,value}});};
const input=async(id,value)=>{for(const fn of listeners.get('input')||[])await fn({target:{id,value}});};
const submitAI=async(values={})=>{
 const button={disabled:false,textContent:''},error={className:'form-error',textContent:''};
 const form={id:'ai-form',values:{question:'Which cited source should be checked next?',...values},querySelector:s=>s==='[type=submit]'?button:s==='.form-error'?error:null};
 for(const fn of listeners.get('submit')||[])await fn({target:form,preventDefault(){}});
 return {button,error};
};
const page=()=>node('#page').innerHTML;
const aiDisabled=()=>/<button class="btn primary" type="submit" disabled/.test(page());
try{
 await import('../public/app.mjs');
 await Promise.race([firstPage,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('Application boot did not render: '+node('#app').innerHTML.slice(0,600))),5000);})]);clearTimeout(timeout);
 check(page().includes('Neptune / Fluxore fluorite'),'boot loads the final expansion');
 check(node('#app').innerHTML.includes('Amethyst'),'expanded target available on first load');
 check(node('#app').innerHTML.includes('How Explorer works'),'explanation is in main navigation');
 check(!page().includes('McConnico historical amethyst lead'),'longer reference excluded from local dossiers');
 await change('target-select','amethyst');equal(inMemoryState.settings.target,'amethyst');check(page().includes('No supporting locality'));
 await click('guide-tab','future');check(page().includes('Four Peaks'));check(page().includes('McConnico'));
 await change('target-select','fluorite');await click('guide-tab','inventory');check(page().includes('Indian Creek'));check(page().includes('page=19'));
 await click('nav','sources');check(page().includes('8 pages inspected from 671'));check(page().includes('0 direct county images imported'));check(page().includes('Registry entries'));check(page().includes('Imported publication span'));check(page().includes('1910–2026'));
 await click('record','hist-amc36134');check(node('#dialog').innerHTML.includes('1962-09-20'));check(node('#dialog').innerHTML.includes('1979-03-15'));check(node('#dialog').innerHTML.includes('Publication date unknown'));
 await click('nav','trips');check(page().includes('No trips scheduled'));
 await click('nav','overview');check(page().includes('How Explorer works'),'overview exposes explanation');
 await click('nav','research');
 check(page().includes('LOCAL MODEL OFFLINE'));check(page().includes('planning profile'));check(page().includes('How Explorer works'));
 check(page().includes('qwen3.5:9b'));check(page().includes('NO API BILLING'));check(aiDisabled(),'offline button disabled');
 check(!page().includes('name="web"')&&!page().includes('name="consent"'),'paid/web consent controls removed');
 check(!page().includes('OpenAI')&&!page().includes('billed to my project'),'no paid-provider UI');
 check(page().includes('Save research brief'),'brief remains usable without a model');
 check(/<button type="button"[^>]*data-action="ai-refresh"/.test(page()),'refresh explicitly cannot submit the research form');
 const offline=await submitAI();equal(modelRequests.length,0);check(offline.error.textContent.includes('offline'),'forced offline submission is blocked');
 await input('ai-question','Keep this research question across refresh.');
 runtimeStatus={...localBase,connected:true,available:true,mode:'ready',reason:'Fixture model is available but not loaded.'};
 const beforeRefresh=statusRequests;await click('ai-refresh');equal(statusRequests,beforeRefresh+1);
 check(page().includes('LOCAL MODEL READY'));check(page().includes('Installed and available'));check(page().includes('Not loaded now'));check(page().includes('Not yet exercised'));check(!aiDisabled());
 check(page().includes('Keep this research question across refresh.'),'refresh preserves typed question');
 await submitAI({question:'short'});equal(modelRequests.length,0);check(page().includes('between 10 and 3000 characters'));
 holdModel=true;const started=new Promise(resolve=>modelStarted=resolve);
 const pendingSubmission=submitAI({question:'Compare the cited fluorite evidence and next access check.',web:'on',consent:'on'});
 await started;await input('ai-question','A different question typed while generation is in progress.');
 await submitAI({question:'Duplicate requests must be ignored while generating.'});equal(modelRequests.length,1);
 releaseModel();await pendingSubmission;holdModel=false;
 equal(modelRequests.length,1);equal(modelRequests[0].target,'fluorite');equal(modelRequests[0].planningProfile.maxDriveMinutes,90);
 equal(modelRequests[0].planningProfile.vehicle,'Paved roads only; no high-clearance assumption');
 check(!Object.hasOwn(modelRequests[0],'web')&&!Object.hasOwn(modelRequests[0],'confirmPublicTransfer'),'legacy form inputs cannot add remote/search flags');
 equal(inMemoryState.aiRuns.length,1);equal(inMemoryState.aiRuns[0].provider,'ollama-local');
 equal(inMemoryState.aiRuns[0].question,modelRequests[0].question);check(page().includes('A different question typed while generation is in progress.'),'new input is retained while saved draft keeps submitted question');
 check(page().includes('Research answers'));check(page().includes('Answer from records'));check(page().includes('RECORD ANSWER · ENGINE V2'));check(page().includes('data-answer-version="2"'));check(page().includes('Local inference exercised'));check(page().includes('Loaded now'));check(page().includes('13 output tokens'));
 check(page().includes('href="https://www.blm.gov/programs/recreation/rockhounding"'),'known source ID is linked');
 check(page().includes('&lt;script&gt;not markup&lt;/script&gt;')&&!page().includes('<script>not markup</script>'),'model output remains escaped');
 check(page().indexOf('data-answer-version="2"')<page().indexOf('Source-backed locality brief'),'new answers precede the background locality brief');
 equal(inMemoryState.aiRuns[0].evidence,groundedAnswer.evidence);equal(inMemoryState.aiRuns[0].answerVersion,2);
 for(const value of ['Relevant records supplied','Catalog fact / paraphrase','Explorer review limits','Traceable evidence','Next evidence checks','Original page / locator','fixture-record-1','fixture-source','Unknown · not supplied','Claim location','1962-09-20','Recording','1979-03 · month only','Historical event','1915 · year only','Discovery','1972 · year only','No typed event dates supplied.','No original page locator supplied'])check(page().includes(value),'record answer includes '+value);
 check(page().includes('<dt>Publication date</dt><dd>Unknown · not supplied</dd>'),'publication null stays unknown independently of event and answer dates');
 check(page().includes('href="https://www.blm.gov/programs/recreation/rockhounding#page=19"'),'source original-page link retained');
 check(!page().includes('href="javascript:'),'unsafe evidence URL does not become a link');
 for(const value of ['Historic &lt;claim&gt; &amp; mineral record','Agency &lt;report&gt; &amp; catalog','Printed p. 19 / table &lt;A&gt; &amp; map','Catalog says green fluorite &lt;in veins&gt; &amp; calcite.','Explorer review: present exposure &lt;unknown&gt; &amp; no access finding.','Inspect &lt;original&gt; pages','Compare page 19 &amp; map &lt;A&gt;','Dated records only &lt;scope&gt; &amp; unknown current access.'])check(page().includes(value),'escaped evidence field '+value);
 const revision=inMemoryState.revision;modelFailure='Fixture local generation timed out.';await submitAI();
 equal(inMemoryState.aiRuns.length,1);equal(inMemoryState.revision,revision);
 check(page().includes('Fixture local generation timed out.'));check(!aiDisabled(),'failed request does not permanently disable ready model');
 modelFailure=null;runtimeStatus={...runtimeStatus,available:false,loaded:false,mode:'model-missing',reason:'Fixture model is not installed.'};
 await click('ai-refresh');check(page().includes('MODEL NOT INSTALLED'));check(aiDisabled());await submitAI();equal(modelRequests.length,2);
 runtimeStatus={...runtimeStatus,mode:'model-blocked',reason:'Fixture model is blocked by local configuration.'};
 await click('ai-refresh');check(page().includes('MODEL UNAVAILABLE'));check(aiDisabled());
 runtimeStatus={...runtimeStatus,available:true,loaded:true,mode:'ready',running:true,reason:'Fixture local model is handling another request.'};
 await click('ai-refresh');check(page().includes('LOCAL GENERATION RUNNING'));check(aiDisabled());await submitAI();equal(modelRequests.length,2);
 runtimeStatus={...runtimeStatus,running:false};failStatus=true;await click('ai-refresh');
 check(page().includes('LOCAL MODEL OFFLINE'));check(page().includes('status could not be refreshed'));check(aiDisabled());
 failStatus=false;await click('ai-refresh');check(!aiDisabled(),'refresh recovers after status endpoint failure');
 const oldDraft={...groundedAnswer,text:'Earlier free prose [fixture-source] <old>.',answerVersion:undefined,answerMode:undefined};
 answerResponse=oldDraft;await submitAI({question:'Show a saved earlier-format fixture for provenance.'});
 const earlier=page().match(/<article class="panel research-answer" data-answer-version="earlier">[\s\S]*?<\/article>/)?.[0]||'';
 check(earlier.includes('Earlier AI draft · source attribution unverified.'),'old local drafts retain unverified attribution label');
 check(earlier.includes('Earlier free prose'),'old result remains available');check(earlier.includes('&lt;old&gt;'),'old prose remains escaped');
 check(!earlier.includes('RECORD ANSWER · ENGINE V2')&&!earlier.includes('Catalog fact / paraphrase'),'older metadata cannot acquire new engine proof');
 answerResponse={...groundedAnswer,answerability:'not-established',evidence:[],text:'The supplied records do not establish crystal size.'};await submitAI({question:'What exact crystal size is established here?'});
 check(page().includes('Not established by supplied records'));check(page().includes('No supporting record was selected for this answer.'));check(page().includes('Next evidence checks'));
 answerResponse={...groundedAnswer,answerability:'outside-scope',evidence:[],text:'This request is outside the record library.',nextChecks:[]};await submitAI({question:'What is outside this record library?'});
 check(page().includes('Outside the record library'));equal(inMemoryState.aiRuns.length,4);
 await click('nav','how');
 for(const value of ['The data flow','AMD Ryzen 7 7700X','32 GB RAM','NVIDIA GeForce RTX 4070','12 GB VRAM','http://127.0.0.1:11434','qwen3.5:9b','C:/Users/Braeden/.ollama/models','G:/AI/Documents/Codex/2026-11-18/explorer/app','65%','35%','8192','700','120','returns only allowed record IDs','Record answer engine v2 rejects model-authored prose','model cannot create factual wording or invent dates','Unknowns remain unknown','Catalog facts are paraphrases','Earlier AI drafts retain an explicit unverified-attribution label','Failed requests are not saved','does not retry them automatically','not a discovery probability','Current access','county/BLM receipts','realized results','standalone field pack does not include the model','not cloud sync'])check(page().includes(value),'explanation covers '+value);
 check(page().includes('existing model storage is on C:'),'model location is not conflated with app G storage');
 for(const route of ['finds','logs','settings']){await click('nav',route);check(page().length>100);}

}finally{clearTimeout(timeout);for(const handle of timers)originals.clearTimeout(handle);for(const[k,v]of Object.entries(originals)){if(v===undefined)delete globalThis[k];else globalThis[k]=v;}}
 console.log('CONTROLLER_CHECKS_PASSED '+checks+' assertions: actual app boot, record answers/dates/limits/legacy provenance, local readiness/refresh/submission/failure and explanation with in-memory DOM/fetch fixtures. No browser, layout, local runtime call or live model verification claimed.');
