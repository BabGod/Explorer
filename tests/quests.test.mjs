import assert from 'node:assert/strict';
import fs from 'node:fs';
import {deriveQuests,renderQuestBoard} from '../public/quests.mjs';
import {mergeResearch} from '../public/research-data.mjs';

const checks=[];
function check(name,fn){fn();checks.push(name);}
const area=(id,overrides={})=>({id,name:'Reference '+id,region:'Fixture region',lat:31.8,lon:-110.8,minerals:['azurite'],recordIds:[],evidence:'Historical occurrence, present material unknown.',summary:'Fixture documentary lead',coordinateAccuracy:'Approximate district context only.',permission:'Unresolved activity-specific rights.',tripSelection:'hold-until-site-clearance',...overrides});
const record=(id,areaIds,overrides={})=>({id,areaIds,minerals:['azurite'],title:'Original '+id,sourceId:'survey',year:1915,url:'https://pubs.usgs.gov/fixture.pdf#page=3',locator:'p. 3',historicalFact:'A historical mineral occurrence.',...overrides});
const research={
 minerals:[{id:'azurite',name:'Azurite'},{id:'gold',name:'Gold'},{id:'copper',name:'Copper'}],
 sources:[{id:'survey',title:'Original survey',url:'https://pubs.usgs.gov/fixture.pdf'}],
 areas:[
  area('alpha',{name:'Shared district name',recordIds:['declared','wrong-target']}),
  area('alpha-copy',{name:'Shared district name'}),
  area('gold',{minerals:['gold']}),
  area('unlocated',{lat:null,lon:null,searchPlan:'WITHHELD_FIELD_INSTRUCTION'}),
  area('held',{tripSelection:'hold',searchPlan:'WITHHELD_FIELD_INSTRUCTION'}),
  area('future',{futureReference:true}),
  area('outside',{lat:36,lon:-110}),
  area('copper',{minerals:['chrysocolla']})
 ],
 records:[
  record('declared',[],{historicalEvents:[{kind:'Reported operation',date:'1904'}]}),
  record('reverse',['alpha']),record('wrong-target',['alpha'],{minerals:['gold']}),
  record('name-match',['alpha-copy']),record('gold-record',['gold'],{minerals:['gold']}),
  record('unlocated-record',['unlocated']),record('held-record',['held']),
  record('outside-record',['outside']),record('copper-record',['copper'],{minerals:['chrysocolla']})
 ]
};
const ready=(id='alpha-plan',overrides={})=>({id,title:'Scoped fixture visit',areaIds:['alpha'],target:'azurite',materialGoal:'display',status:'ready',date:'2026-11-21',siteDescription:'Fixture footprint only',plannedActivity:'surface-observation',accessCheck:'User-recorded dated evidence',activityPermission:'Observation scope recorded by user',routeCheck:'User-recorded route evidence',stopConditions:'Stop at footprint or activity mismatch',...overrides});
const empty={trips:[],logs:[],finds:[]};
const get=(state=empty,options={})=>deriveQuests({research,state,target:'azurite',...options});
const alpha=(state=empty,options={})=>get(state,options).find(quest=>quest.id==='alpha');
const render=(state=empty,options={})=>renderQuestBoard({research,state,target:'azurite',...options});
const card=(html,id)=>html.match(new RegExp('<article[^>]+data-quest-id="'+id+'"[\\s\\S]*?</article>'))?.[0];

check('Exact identity joins and target-specific original records',()=>{
 const quest=alpha({trips:[ready(),ready('unrelated',{areaIds:['alpha-copy']})],logs:[{areaId:'alpha-copy',tripId:'alpha-plan',hours:9,outcome:'find'}],finds:[{areaId:'alpha-copy',tripId:'alpha-plan'}]});
 assert.deepEqual(quest.records.map(row=>row.id),['declared','reverse']);
 assert.deepEqual(quest.plans.map(row=>row.id),['alpha-plan']);
 assert.equal(quest.logs.length,0);assert.equal(quest.finds.length,0);assert.equal(quest.hours,0);
});
check('Multi-area plans do not propagate another area’s logs or finds',()=>{
 const quest=alpha({trips:[ready('multi',{areaIds:['alpha','gold']})],logs:[{areaId:'gold',tripId:'multi',hours:4,outcome:'find'},{tripId:'multi',hours:8,outcome:'find'}],finds:[{areaId:'gold',tripId:'multi'}]});
 assert.equal(quest.plans.length,1);assert.equal(quest.logs.length,0);assert.equal(quest.finds.length,0);
});
check('No-find observations retain effort without a failure or absence conclusion',()=>{
 const state={trips:[],finds:[{areaId:'alpha'}],logs:[{areaId:'alpha',hours:1.25,outcome:'no-find'},{areaId:'alpha',hours:0.5,outcome:'recon'},{areaId:'alpha',hours:0,outcome:'no-find'},{areaId:'alpha',hours:null,outcome:'recon'},{areaId:'alpha',hours:-4,outcome:'recon'},{areaId:'gold',hours:99,outcome:'find'}]};
 const quest=alpha(state);assert.equal(quest.hours,1.75);assert.equal(quest.unknownHours,2);assert.equal(quest.noFinds,2);assert.equal(quest.finds.length,1);assert.equal(quest.stage,'review');
 const html=card(render(state),'alpha');assert.match(html,/1.75 h/);assert.match(html,/do not mark a quest failed or establish district-wide absence/);assert.doesNotMatch(html,/success rate|predicted yield|reward points/i);
});
check('Target and goal independently select saved plans',()=>{
 const state={...empty,trips:[ready('wrong-target',{target:'gold'}),ready('wrong-goal',{materialGoal:'lapidary'}),ready('matching')]};
 assert.deepEqual(alpha(state).relevantPlans.map(row=>row.id),['matching']);
 const cut=alpha(state,{goal:'lapidary'});assert.equal(cut.target,'azurite');assert.equal(cut.goal,'lapidary');assert.equal(cut.plan.id,'wrong-goal');
 const mismatch=alpha({...empty,trips:[ready('wrong-target',{target:'gold'})]});assert.equal(mismatch.plan,null);assert.equal(mismatch.fieldChecksRecorded,false);
 assert.deepEqual(get(empty,{target:'gold'}).map(row=>row.id),['gold']);
});
check('Copper-family filtering matches the existing selector semantics',()=>{
 const state={...empty,trips:[ready('azurite'),ready('family',{target:'copper-minerals'}),ready('gold',{target:'gold'})]};
 const family=alpha(state,{target:'copper-minerals'});assert.deepEqual(family.relevantPlans.map(row=>row.id),['azurite','family']);
 assert.ok(get(empty,{target:'copper-minerals'}).some(row=>row.id==='copper'));
 assert.ok(!get(empty,{target:'copper-minerals'}).some(row=>row.id==='gold'));
 assert.equal(get(empty,{target:'copper'}).length,0,'Copper family is distinct from native copper');
});
check('Ready plans require all seven recorded field checks',()=>{
 const complete=alpha({...empty,trips:[ready()]});assert.equal(complete.fieldChecksRecorded,true);assert.equal(complete.stageLabel,'Field checks recorded');
 for(const key of ['date','siteDescription','plannedActivity','accessCheck','activityPermission','routeCheck','stopConditions']){
  const quest=alpha({...empty,trips:[ready('incomplete',{[key]:''})]});
  assert.equal(quest.fieldChecksRecorded,false,key);assert.equal(quest.stage,'plan',key);assert.ok(quest.missing.some(row=>row.id===key),key);
 }
 for(const value of ['2026-02-30','tomorrow'])assert.equal(alpha({...empty,trips:[ready('bad-date',{date:value})]}).fieldChecksRecorded,false);
 for(const value of ['excavation','unknown','toString',['surface-observation']])assert.equal(alpha({...empty,trips:[ready('bad-activity',{plannedActivity:value})]}).fieldChecksRecorded,false);
 assert.doesNotMatch(render({...empty,trips:[ready('bad-activity',{plannedActivity:'toString'})]}),/function toString/);
 for(const key of ['siteDescription','accessCheck','activityPermission','routeCheck','stopConditions'])assert.equal(alpha({...empty,trips:[ready('blank',{[key]:' \t '})]}).fieldChecksRecorded,false,key);
 for(const activity of ['surface-observation','surface-collection','hand-excavation','other'])assert.equal(alpha({...empty,trips:[ready('valid',{plannedActivity:activity})]}).fieldChecksRecorded,true,activity);
 for(const status of ['draft','completed'])assert.equal(alpha({...empty,trips:[ready('not-ready',{status})]}).fieldChecksRecorded,false,status);
 const html=card(render({...empty,trips:[ready()]}),'alpha');assert.match(html,/User-recorded field checks are not agency permission or independent verification/);
});
check('Legacy ready status cannot manufacture a completed scope',()=>{
 const legacy={id:'old-plan',areaIds:['alpha'],target:'azurite',status:'ready',date:'2026-11-21',accessCheck:'Earlier note',routeCheck:'Earlier route'};
 const state={...empty,trips:[legacy]},before=JSON.stringify(state),quest=alpha(state);
 assert.equal(quest.fieldChecksRecorded,false);assert.equal(quest.stage,'plan');assert.equal(quest.plan.id,'old-plan');assert.equal(JSON.stringify(state),before);
 assert.deepEqual(quest.missing.map(row=>row.id),['siteDescription','plannedActivity','activityPermission','stopConditions']);
});
check('Held and unlocated leads stay blocked regardless of complete plan notes',()=>{
 const state={...empty,trips:[ready('held-plan',{areaIds:['held']}),ready('unlocated-plan',{areaIds:['unlocated']})],logs:[{areaId:'held',hours:1,outcome:'find'}]};
 const quests=get(state),held=quests.find(row=>row.id==='held'),unlocated=quests.find(row=>row.id==='unlocated');
 assert.equal(held.fieldChecksRecorded,false);assert.equal(held.stage,'hold');assert.equal(unlocated.fieldChecksRecorded,false);assert.equal(unlocated.stage,'locate');assert.equal(unlocated.mapped,false);
 const html=render(state);for(const id of ['held','unlocated']){const part=card(html,id);assert.match(part,/Archive and map review only/);assert.match(part,/Do not proceed to collection or excavation/);assert.doesNotMatch(part,/WITHHELD_FIELD_INSTRUCTION/);assert.doesNotMatch(part,/>Field checks recorded</);}
 assert.doesNotMatch(card(html,'held'),/data-action="trip-area"/);
});
check('Map remains bounded and future references stay out of local quests',()=>{
 const quests=get(),html=render();assert.ok(!quests.some(row=>row.id==='future'));
 const map=html.slice(html.indexOf('<svg'),html.indexOf('</svg>')+6);
 assert.match(map,/data-id="alpha"/);assert.doesNotMatch(map,/data-id="(?:unlocated|outside|future)"/);
 assert.equal(quests.find(row=>row.id==='outside').mapped,false);assert.match(card(html,'outside'),/OUTSIDE REGIONAL OVERVIEW/);
 assert.match(html,/No excavation footprint, access route or permission polygon is inferred/);
});
check('Evidence and historical events retain separate dates and original links',()=>{
 const html=card(render(),'alpha');assert.match(html,/Publication: 1915/);assert.match(html,/Reported operation — 1904/);assert.match(html,/These are separate from publication and current access/);assert.match(html,/href="https:\/\/pubs\.usgs\.gov\/fixture\.pdf#page=3"/);assert.match(html,/source survey/);
 const unsupported={...research,records:[]},state={...empty,trips:[ready()]};
 assert.equal(deriveQuests({research:unsupported,state,target:'azurite'})[0].stage,'research');
 assert.match(renderQuestBoard({research:unsupported,state,target:'azurite'}),/No linked record in this index supports the selected target/);
});
check('HTML escapes records, user notes, ids, source links and search text',()=>{
 const payload='<img src=x onerror="alert(1)">',malicious={...research,areas:[area('unsafe" onclick="bad',{name:payload,summary:payload,evidence:payload})],records:[record('bad',['unsafe" onclick="bad'],{title:payload,url:'javascript:alert(1)',historicalFact:payload,sourceId:payload})]};
 const state={...empty,trips:[ready('plan" onclick="bad',{areaIds:['unsafe" onclick="bad'],title:payload,siteDescription:payload,activityPermission:payload,stopConditions:payload})]};
 const html=renderQuestBoard({research:malicious,state,target:'azurite'});assert.doesNotMatch(html,/<img| onclick="|href="javascript:/);assert.match(html,/&lt;img/);assert.match(html,/&quot; onclick=&quot;bad/);
 const search=renderQuestBoard({research,state:empty,query:'" onfocus="bad'});assert.match(search,/value="&quot; onfocus=&quot;bad"/);assert.doesNotMatch(search,/ onfocus="/);
});
check('Actions integrate with existing dossier, trip and journal handlers',()=>{
 const draft=card(render(),'alpha');assert.match(draft,/data-action="area" data-id="alpha"/);assert.match(draft,/data-action="trip-area" data-id="alpha"/);
 const planned=card(render({...empty,trips:[ready()]}),'alpha');assert.match(planned,/data-action="trip-edit" data-id="alpha-plan"/);assert.doesNotMatch(planned,/data-action="trip-area"/);
 assert.match(render(),/id="guide-search"/);assert.match(render(),/data-action="nav" data-id="logs"/);assert.match(render(),/data-action="nav" data-id="trips"/);
 assert.match(render(empty,{target:'unsupported'}),/No supporting quest in this index/);
 assert.deepEqual(get(empty,{query:'  SHARED DISTRICT  '}).map(row=>row.id),['alpha','alpha-copy']);
 assert.ok(get(empty,{query:'present material unknown'}).some(row=>row.id==='alpha'),'Search includes evidence text');
});
check('Production catalog derives without mutation or invented positions',()=>{
 const load=name=>JSON.parse(fs.readFileSync(new URL('../public/data/'+name,import.meta.url)));
 const actual=mergeResearch(load('research.json'),load('research-expansion.json')),before=JSON.stringify(actual);
 const actualQuests=deriveQuests({research:actual,state:empty});
 assert.equal(actualQuests.length,actual.areas.filter(row=>!row.futureReference).length);
 assert.equal(actualQuests.filter(row=>row.mapped).length,6,'Only six published district anchors exist in this catalog');
 assert.ok(actualQuests.some(row=>row.unlocated));assert.ok(actualQuests.some(row=>row.held));
 for(const quest of actualQuests){assert.equal(quest.fieldChecksRecorded,false);assert.equal(quest.plans.length,0);assert.equal(quest.logs.length,0);assert.equal(quest.finds.length,0);assert.ok(actual.areas.includes(quest.area));}
 const html=renderQuestBoard({research:actual,state:empty});assert.equal((html.match(/data-quest-id=/g)||[]).length,actualQuests.length);assert.doesNotMatch(html,/NaN|undefined/);
 assert.equal(JSON.stringify(actual),before);assert.deepEqual(empty,{trips:[],logs:[],finds:[]});
});

console.log('QUEST_CHECKS_PASSED: '+checks.length+' fixture and catalog checks; exact joins, separate targets/goals, field gates, held/unlocated limits, no-find meaning, source dates, safe HTML, existing actions and immutable derivation. Browser layout verification remains separate.');
