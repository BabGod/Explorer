import {escapeHTML as e,safeURL,overviewSVG,isDate} from './domain.mjs';

const COPPER=new Set(['copper','azurite','malachite','chrysocolla']);
const GOALS={display:'Display specimens',lapidary:'Lapidary material',detectable:'Detectable native metal'};
const ACTIVITIES={
 'surface-observation':'Surface observation',
 'surface-collection':'Surface collection',
 'hand-excavation':'Hand excavation',
 other:'Other scoped activity'
};
const text=value=>typeof value==='string'?value.trim():'';
const list=value=>Array.isArray(value)?value:[];
const matches=(minerals,target)=>target==='all'||list(minerals).some(id=>target==='copper-minerals'?COPPER.has(id):id===target);
const located=area=>Number.isFinite(area.lat)&&Number.isFinite(area.lon)&&Math.abs(area.lat)<=90&&Math.abs(area.lon)<=180;
// Match the fixed regional overview in domain.mjs; an out-of-frame point stays a text lead.
const plotted=area=>located(area)&&area.lon>=-112.1&&area.lon<=-109.4&&area.lat>=31.3&&area.lat<=32.85;
const checksFor=trip=>[
 ['date','Outing date',isDate(trip?.date)],
 ['siteDescription','Exact site and search footprint',!!text(trip?.siteDescription)],
 ['plannedActivity','Specific planned activity',typeof trip?.plannedActivity==='string'&&Object.hasOwn(ACTIVITIES,trip.plannedActivity)],
 ['accessCheck','Current land, access and collecting evidence',!!text(trip?.accessCheck)],
 ['activityPermission','Permission and limits for the chosen activity',!!text(trip?.activityPermission)],
 ['routeCheck','Verified route and vehicle suitability',!!text(trip?.routeCheck)],
 ['stopConditions','Stop conditions and boundaries',!!text(trip?.stopConditions)]
].map(([id,label,recorded])=>({id,label,recorded}));
const planMatches=(trip,target,goal)=>{
 const targetMatches=target==='all'||trip.target===target||(target==='copper-minerals'&&COPPER.has(trip.target));
 return targetMatches&&(trip.materialGoal||'display')===goal;
};

/** Derived read-only view: no quest copy can drift from the workspace's existing records. */
export function deriveQuests({research={},state={},target='all',goal='display',query=''}={}){
 const needle=text(query).toLocaleLowerCase(),goalId=Object.hasOwn(GOALS,goal)?goal:'display';
 const minerals=new Map(list(research.minerals).map(m=>[m.id,m.name]));
 const targetName=target==='all'?'Documented target material':target==='copper-minerals'?'Copper minerals':minerals.get(target)||target;
 return list(research.areas).filter(area=>!area.futureReference&&matches(area.minerals,target)&&(!needle||[area.name,area.summary,area.evidence,...list(area.minerals)].join(' ').toLocaleLowerCase().includes(needle))).map(area=>{
  const records=list(research.records).filter(record=>(list(area.recordIds).includes(record.id)||list(record.areaIds).includes(area.id))&&matches(record.minerals,target));
  const plans=list(state.trips).filter(trip=>list(trip.areaIds).includes(area.id));
  const relevantPlans=plans.filter(trip=>planMatches(trip,target,goalId));
  // Workspace order is retained. Each plan remains independently inspectable below the card.
  const plan=relevantPlans.at(-1)||null,checks=checksFor(plan);
  const held=area.tripSelection==='hold',unlocated=!located(area);
  const missing=checks.filter(check=>!check.recorded);
  const fieldChecksRecorded=!!plan&&plan.status==='ready'&&!held&&!unlocated&&missing.length===0;
  const logs=list(state.logs).filter(log=>log.areaId===area.id),finds=list(state.finds).filter(find=>find.areaId===area.id);
  const knownHours=logs.filter(log=>Number.isFinite(log.hours)&&log.hours>=0);
  const hours=knownHours.reduce((sum,log)=>sum+log.hours,0),noFinds=logs.filter(log=>log.outcome==='no-find').length;
  const stage=held?'hold':unlocated?'locate':logs.length?'review':!records.length?'research':fieldChecksRecorded?'checks':plan?'plan':'research';
  const stageLabel={hold:'On hold',locate:'Locate the exact site',review:'Observations to review',checks:'Field checks recorded',plan:'Plan in progress',research:'Research lead'}[stage];
  return {id:area.id,area,target,goal:goalId,targetName,goalName:GOALS[goalId],records,plans,relevantPlans,plan,checks,missing,held,unlocated,mapped:plotted(area),fieldChecksRecorded,logs,finds,hours,unknownHours:logs.length-knownHours.length,noFinds,stage,stageLabel};
 });
}

const button=(label,action,id='',kind='ghost')=>'<button type="button" class="btn '+kind+'" data-action="'+e(action)+'" data-id="'+e(id)+'">'+e(label)+'</button>';
const fact=(label,value)=>'<div><dt>'+e(label)+'</dt><dd>'+e(value)+'</dd></div>';
const badge=(label,kind='gray')=>'<span class="badge '+kind+'">'+e(label)+'</span>';
const sourceLink=(url,label)=>{const safe=safeURL(url);return safe==='#'?'<span>'+e(label)+'</span>':'<a href="'+e(safe)+'" target="_blank" rel="noopener noreferrer">'+e(label)+'</a>';};
const publication=(record,source)=>{
 const value=record.publicationDate??record.year??source?.publicationDate??source?.year;
 return (typeof value==='string'&&value.trim())||(typeof value==='number'&&Number.isFinite(value))?String(value):'Unknown';
};
function evidenceHTML(quest,research){
 const sources=new Map(list(research.sources).map(source=>[source.id,source]));
 return quest.records.length?'<ul>'+quest.records.map(record=>{
  const source=sources.get(record.sourceId),events=list(record.historicalEvents);
  return '<li>'+sourceLink(record.url||source?.url,record.title||record.id)+'<br><small>Publication: '+e(publication(record,source))+' · '+e(record.locator||'Original page not supplied')+' · source '+e(record.sourceId||'not supplied')+'</small><p>'+e(record.historicalFact||record.summary||'No catalog paraphrase supplied.')+'</p>'+(events.length?'<p class="small">Historical events: '+events.map(event=>e(event.kind||'Event')+' — '+e(event.date||'Unknown')).join('; ')+'. These are separate from publication and current access.</p>':'')+'</li>';
 }).join('')+'</ul>':'<p>No linked record in this index supports the selected target for this lead. Resolve that evidence gap before a field plan.</p>';
}
function questCard(quest,research){
 const {area,plan}=quest;
 const next=quest.held?'Resolve the documented hold through original records and current site restrictions.':quest.unlocated?'Locate the original reference and establish a defensible exact footprint.':!quest.records.length?'Find a target-specific original record.':!plan?'Draft a plan with a precise objective and site/activity checks.':quest.missing.length?'Record '+quest.missing[0].label.toLowerCase()+'.':plan.status!=='ready'?'Review the completed plan checks before changing its status.':'Recheck dated permissions, conditions and route near departure.';
 const proposedTest=quest.held||quest.unlocated?'Archive and map review only until the held or unlocated site is resolved.':text(area.searchPlan)||'Use the original records to define one bounded, authorized surface test.';
 const rationale=text(area.plainLanguageRationale?.inference)||text(area.evidence)||text(area.summary)||'A site-specific hypothesis has not been established.';
 const limit=text(area.plainLanguageRationale?.limitation)||text(area.specimenEvidence)||'Present material, quality and recoverability are not established.';
 const stop=quest.held||quest.unlocated?'Do not proceed to collection or excavation from this research lead. Resolve its site and restriction evidence first.':text(plan?.stopConditions)||text(area.stopCriteria)||'Stop at a permission, site, route or activity-scope mismatch; no unreviewed alternative is authorized.';
 const positionLabel=quest.unlocated?'UNMAPPED':quest.mapped?'DISTRICT REFERENCE':'OUTSIDE REGIONAL OVERVIEW';
 const progress=fact('Plans for this target / goal',quest.relevantPlans.length+' of '+quest.plans.length+' linked plans')
  +fact('Area observations',quest.logs.length+' field logs · '+quest.noFinds+' no-find records')
  +fact('Recorded effort',Number(quest.hours.toFixed(2))+' h'+(quest.unknownHours?' · '+quest.unknownHours+' log(s) missing valid hours':''))
  +fact('Area specimen records',quest.finds.length);
 const activityLabel=typeof plan?.plannedActivity==='string'&&Object.hasOwn(ACTIVITIES,plan.plannedActivity)?ACTIVITIES[plan.plannedActivity]:'Not specified';
 const planDetails=plan?`<p><strong>${e(plan.title||'Linked plan')}</strong> · ${e(plan.date||'Date not set')} · ${e(plan.status||'Draft')}</p>
  <dl class="ai-status-facts">${fact('Activity',activityLabel)}${fact('Exact site / footprint',plan.siteDescription||'Not recorded')}${fact('Activity-specific permission',plan.activityPermission||'Not recorded')}</dl>`
  :'<p>No saved plan matches the current target and material goal.</p>';
 const planLinks=quest.plans.length?'<h3>Linked plans</h3><div class="actions">'+quest.plans.map(trip=>button('Review '+(trip.title||'plan'),'trip-edit',trip.id,'small ghost')).join('')+'</div>':'';
 const primary=quest.held?'':button(plan?'Review quest plan':'Draft research plan',plan?'trip-edit':'trip-area',plan?.id||area.id,'small primary');
 return `<article class="research-card" data-quest-id="${e(quest.id)}">
  <div class="card-top"><div class="actions">${badge(quest.stageLabel,quest.held?'red':quest.stage==='checks'?'teal':'amber')}${badge(positionLabel)}</div>
   <h2>${e(area.name)}</h2><small>${e(area.region||'Region not supplied')}</small></div>
  <div class="card-body"><div class="eyebrow">Quest objective</div><h3>${e(quest.targetName)} · ${e(quest.goalName)}</h3>
   <p>${e(area.evidence||area.summary||'Original evidence still needs review.')}</p><p><strong>Next check:</strong> ${e(next)}</p>
   <dl class="ai-status-facts">${progress}</dl>
   ${quest.logs.length?'<p class="small">Area totals include all targets. No-find observations refine the tested footprint and method; they do not mark a quest failed or establish district-wide absence.</p>':''}
   <details><summary>Evidence, test and field checks</summary>
    <h3>Reason to investigate</h3><p>${e(rationale)}</p><h3>Proposed test</h3><p>${e(proposedTest)}</p>
    <h3>What remains unknown</h3><p>${e(limit)}</p><p>${e(area.coordinateAccuracy||'Position accuracy not established.')}</p>
    <p>${e(area.permission||'Current land and activity-specific rights are unresolved.')}</p>
    <h3>Plan checks</h3><ul>${quest.checks.map(check=>'<li>'+e(check.label)+': '+(check.recorded?'recorded by you':'missing')+'</li>').join('')}</ul>
    ${planDetails}<p class="notice">User-recorded field checks are not agency permission or independent verification. District markers are not excavation sites. Personal collection, digging and commercial removal have separate activity scopes; recheck current evidence before each outing.</p>
    <h3>Stop or revise</h3><p>${e(stop)}</p><h3>Original records</h3>${evidenceHTML(quest,research)}${planLinks}
   </details></div>
  <div class="card-bottom"><div class="actions">${button('Open quest dossier','area',area.id,'small ghost')}${primary}${quest.logs.length?button('Review field journal','nav','logs','small ghost'):''}</div></div>
 </article>`;
}

export function renderQuestBoard({research={},state={},target='all',goal='display',query=''}={}){
 const quests=deriveQuests({research,state,target,goal,query}),mapped=quests.filter(quest=>quest.mapped),unlocated=quests.filter(quest=>quest.unlocated).length;
 const metric=(label,value,note)=>'<div class="metric"><div class="metric-top">'+e(label)+'</div><strong class="number">'+value+'</strong><small>'+e(note)+'</small></div>';
 const metrics=metric('Research quests',quests.length,'Target evidence; goal-specific plans')
  +metric('Mapped references',mapped.length,'District context, not excavation coordinates')
  +metric('Quests with plans',quests.filter(quest=>quest.relevantPlans.length).length,'Matching the selected target and material goal')
  +metric('Observed quests',quests.filter(quest=>quest.logs.length).length,'Area records inform the next test');
 const cards=quests.length?'<div class="grid2">'+quests.map(quest=>questCard(quest,research)).join('')+'</div>'
  :'<section class="panel"><div class="empty"><h2>No supporting quest in this index</h2><p>Clear the search or choose another researched target. Unlocated and future references never become invented field sites.</p>'+button('Open the field guide','nav','guide')+'</div></section>';
 return `<div class="pagehead"><div><div class="eyebrow">Explorer / Research to fieldwork</div><h1>The quest board</h1>
  <p>The map connects research leads to a specific objective, a reviewed plan and the observations you bring back.</p></div>
  <div class="actions">${button('Review expeditions','nav','trips')}${button('Open field journal','nav','logs')}</div></div>
  <div class="metrics">${metrics}</div>
  <section class="panel"><div class="panel-head"><div><h2>The research map</h2><small>Research → site and activity checks → expedition → observations</small></div></div>
   <div class="map-wrap">${overviewSVG(mapped.map(quest=>quest.area),{mode:'permission'})}</div>
   <div class="map-legend"><span>${mapped.length} approximate regional references</span><span>${unlocated} unlocated leads remain in the cards below</span></div>
   <div class="panel-body"><p>Choose a marker to open its dossier. Markers show published regional context. No excavation footprint, access route or permission polygon is inferred from them.</p></div></section>
  <div class="filters"><label class="search"><input id="guide-search" aria-label="Search quests" placeholder="Search quest names, minerals or evidence…" value="${e(query)}"></label>
   <span class="filter-count">${quests.length} matching quests · longer-trip references remain in Field guide</span></div>${cards}`;
}
