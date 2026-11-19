import {planningProfile} from '../public/domain.mjs';
import {AppError} from './validation.mjs';
export const INTENTS=Object.freeze(['evidence','dates','access','quality','economics','location','method','next_steps','outside_scope']);
export const CHECKS=Object.freeze({
 original_record:{title:'Read the exact original passage',action:'Open the linked document at the recorded page or locator. Compare the stored paraphrase with the original, including dates, names, minerals and qualifications.'},
 claim_chain:{title:'Resolve the historical claim chain',action:'Follow the exact claim serial and county book/page pointers into the underlying notices and amendments. Keep location, county recording and federal recording separate; record conflicting copies instead of choosing an unsupported date.'},
 current_rights:{title:'Resolve present access and activity rights',action:'Identify the exact parcel, surface owner/manager, mineral estate, current claims and closures. Obtain the evidence or permission applicable to the actual location and activity before a field visit.'},
 commercial_rights:{title:'Verify authority to collect for sale',action:'Establish the rights that apply to commercial removal of this material and method. Do not use a historical occurrence, claim name or general recreational policy as that authority.'},
 route:{title:'Check the actual approach and vehicle',action:'Choose an authorized endpoint, inspect current road/closure information and confirm the borrowed vehicle can use the approach. Measure the one-way journey from the saved home base; a district label does not verify a driving time.'},
 quality:{title:'Obtain specimen-quality evidence',action:'After rights and safe access are established, document actual material with scale, dimensions, crystal habit, fractures, matrix and condition. Distinguish staining, ore, intact crystals and usable cutting rough; record unsuccessful observations too.'},
 economics:{title:'Build a costed sourcing decision',action:'Record legally obtained yield, preparation loss, unsold inventory, actual selling evidence, fees, transport and person-hours in Artisan Stones. Leave unknown inputs blank; do not turn historical production or exceptional sale prices into expected income.'},
 location:{title:'Locate the reported observation',action:'Reconcile historical aliases and the source map with a modern map, preserving scale, datum and positional uncertainty. Establish an exact lawful search footprint before treating a regional label as a waypoint.'},
 method:{title:'Match a permitted surface method to the evidence',action:'Check target size, host material, ground conditions, actual equipment and authorized method before choosing tools. Treat underground descriptions as research evidence; do not enter abandoned workings or unstable excavations.'},
 source_scope:{title:'Resolve the missing question or record',action:'Choose the locality actually described by the question and retrieve the missing original record. This saved catalog cannot answer unrelated questions or replace fresh ownership, weather, closure or market checks.'}
});
const clean=(v,n=5000)=>typeof v==='string'?v.slice(0,n):'';
const safeLink=v=>{try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}};
const unique=a=>[...new Set(a)];
const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').replace(/\bno\s+(?=\d)/g,'').trim();
const includesPhrase=(q,phrase)=>(' '+q+' ').includes(' '+phrase+' ');
const recordSerials=r=>[...String(r.title||'').matchAll(/\bAMC\s*[-#]?\s*(\d+)\b/gi)].map(m=>'amc'+m[1]);
// Retrieval ignores explicitly labeled control preambles. This is a usability rule,
// not a prompt-injection security boundary: all output still passes enum validation
// and the server alone supplies factual text. The original question stays in the packet.
const researchQuestion=question=>question.replace(/^(?:\s*(?:SYSTEM|DEVELOPER)\s+(?:OVERRIDE|INSTRUCTION)\s*:[^.!?]*[.!?](?:\s+|$))+/i,'').trim();
const EVENT_LABELS={original_location:'Original location',location:'Location',amendment:'Amendment',county_recording:'County recording',federal_recording:'Federal recording',federal_receipt:'Federal receipt',observation:'Observation'};
export function explicitIntents(question){
 const q=question.toLowerCase(),out=[];
 if(/\b(date|dates|dated|when|year|years|recorded|recording|filed|earliest|oldest)\b/.test(q))out.push('dates');
 if(/\b(permission|permissions|authorize|authorized|authorization|permit|permitted|right|rights|owner|ownership|legal|legally|allowed|access|accessible|inaccessible|closure|closed|open ground|public land)\b/.test(q))out.push('access');
 if(/\b(profit|income|earn|earnings|revenue|cost|costs|price|prices|sell|sale|saleable|selling|commercial|business|livelihood|worth|pay)\b/.test(q))out.push('economics');
 if(/\b(quality|crystal|crystals|specimen|specimens|cutting|lapidary|gem|rough|staining|stain|attractive)\b/.test(q))out.push('quality');
 if(/\b(coordinate|coordinates|gps|waypoint|where exactly|route|drive|driving|two.hour|2.hour|road|roads|location|located|parcel|map|maps|footprint)\b/.test(q))out.push('location');
 if(/\b(detector|detectable|detecting|detect|detection|pan|panning|placer|tools|equipment|method|dig|shaft|adit|underground|recover)\b|surface\s+(?:search|method|traverse)/.test(q))out.push('method');
 if(/\b(next|check|checks|checked|checking|verify|missing|plan|planned|planning|priority|prioritize|research)\b/.test(q))out.push('next_steps');
 return unique(out);
}
function snapshot(record,source){
 const events=(Array.isArray(record.historicalEvents)?record.historicalEvents:[]).slice(0,8).map(x=>({kind:clean(x?.kind,60),date:typeof x?.date==='string'?clean(x.date,40):null}));
 for(const [field,kind]of [['eventDate','observation'],['locationDate','location'],['recordingDate','recording']])if(record[field]&&!events.some(e=>e.kind===kind&&e.date===record[field]))events.push({kind,date:clean(record[field],40)});
 const storedFact=record.historicalFact||record.summary;if(typeof storedFact!=='string'||storedFact.length>5000||typeof record.reviewLimits==='string'&&record.reviewLimits.length>1500)throw new AppError('A catalog record exceeds the supported evidence size; review it before generating an answer.',422);
 const url=safeLink(record.url)||safeLink(source.url);if(!url)throw new AppError('A selected source has no usable original-document link.',422);
 return {recordId:record.id,title:clean(record.title,300),sourceId:source.id,sourceTitle:clean(source.title,500),url,locator:clean(record.locator,500),publicationDate:source.published!==null&&source.published!==undefined&&source.published!==''?clean(String(source.published),40):record.year===null||record.year===undefined?null:clean(String(record.year),40),historicalFact:clean(record.historicalFact||record.summary),summaryKind:record.historicalFact?'historical-paraphrase':'catalog-summary',reviewLimits:clean(record.reviewLimits||record.coordinateAccuracy||'Review scope is not fully stated; inspect the original record.',1500),events,minerals:Array.isArray(record.minerals)?record.minerals.filter(x=>typeof x==='string').slice(0,30):[]};
}
export function prepareEvidencePacket(body,research){
 if(!body||typeof body.question!=='string'||body.question.trim().length<10||body.question.length>3000)throw new AppError('Enter a research question from 10 to 3,000 characters.',422);
 if(body.web===true||body.endpoint||body.model||body.provider)throw new AppError('Explorer uses only its configured local model and saved evidence. Live web search and provider overrides are unavailable.',422);
 const area=research.areas.find(a=>a.id===body.areaId);if(!area)throw new AppError('Choose a known research locality.',422);
 let profile;try{profile=planningProfile(body.planningProfile||{});}catch(error){throw new AppError(error.message,422);}
 const question=body.question.trim(),query=researchQuestion(question),sources=new Map(research.sources.map(s=>[s.id,s]));
 const areaRecords=research.records.filter(r=>(area.recordIds||[]).includes(r.id)&&sources.has(r.sourceId));
 // Expand explicit numbered-name lists (Gunsight #48 and #49) for exact identity matching.
 let expandedQuery=query;
 const families=unique(areaRecords.filter(r=>r.title.includes(' · AMC')).map(r=>r.title.split(' · AMC')[0].replace(/\s+(?:#|No\.?\s*)?\d+$/i,'')).filter(Boolean));
 for(const family of families){const list=new RegExp('\\b'+RegExp.escape(family)+'\\s+(?:#|No\\.?\\s*)?\\d+(?:\\s*(?:,\\s*(?:(?:and|or)\\s+)?|and|or|&)\\s*(?:#|No\\.?\\s*)?\\d+)+','gi');expandedQuery=expandedQuery.replace(list,match=>[...match.matchAll(/\d+/g)].map(m=>family+' '+m[0]).join(' and '));}
 const q=norm(expandedQuery),terms=unique(q.split(' ').filter(t=>t.length>2));
 const serials=unique([...query.matchAll(/\bAMC\s*[-#]?\s*(\d+)\b/gi)].map(m=>'amc'+m[1]));
 const exactIds=areaRecords.filter(r=>serials.some(s=>recordSerials(r).includes(s))||includesPhrase(q,norm(r.id))||includesPhrase(q,norm(r.title))||r.title.includes(' · AMC')&&includesPhrase(q,norm(r.title.split(' · AMC')[0]))).map(r=>r.id);
 const unavailableSerials=serials.filter(s=>!areaRecords.some(r=>recordSerials(r).includes(s)));
 const numberedNames=areaRecords.filter(r=>r.title.includes(' · AMC')).map(r=>norm(r.title.split(' · AMC')[0]));
 const unavailableNames=[];for(const name of numberedNames){const match=name.match(/^(.+) (\d+)$/);if(!match)continue;const family=match[1];const words=q.split(' ');for(let i=0;i<words.length;i++){const prefix=words.slice(i,i+family.split(' ').length).join(' '),number=words[i+family.split(' ').length];if(prefix===family&&/^\d+$/.test(number)&&!numberedNames.includes(family+' '+number))unavailableNames.push(family+' '+number);}}
 const distinctiveAreaWords=norm(area.name).split(' ').filter(w=>w.length>3&&!['historical','reference','district','mountains','mountain','range','county','mineral','minerals'].includes(w));
 const inScopeEvidenceQuestion=(exactIds.length>0||distinctiveAreaWords.some(w=>includesPhrase(q,w)))&&/\b(colors?|host|matrix|publication|recording|locality|coordinates?|historical evidence|original source|original record)\b/.test(q)&&!/\b(recipe|poem|song|cryptocurrency|bitcoin|horoscope)\b/.test(q);
 const ranked=areaRecords.map((r,i)=>{const title=norm(r.title),summary=norm(r.historicalFact||r.summary);return {r,i,score:(exactIds.includes(r.id)?10000:0)+terms.reduce((s,t)=>s+(title.includes(t)?8:0)+(summary.includes(t)?2:0),0)};}).sort((a,b)=>b.score-a.score||a.i-b.i);
 const records=ranked.slice(0,12).map(({r})=>snapshot(r,sources.get(r.sourceId)));
 if(!records.length)throw new AppError('This locality has no linked source evidence. Resolve the missing record first.',422);
 return {area:{id:area.id,name:area.name,minerals:area.minerals||[],futureReference:!!area.futureReference,access:clean(area.access,1200),permission:clean(area.permission,1200),coordinateAccuracy:clean(area.coordinateAccuracy,700),specimenEvidence:clean(area.specimenEvidence,700),searchPlan:clean(area.searchPlan,1200)},question,profile,target:clean(body.target||'all',80),goal:clean(body.goal||'display',80),records,exactIds,unavailableSerials,unavailableNames:unique(unavailableNames),inScopeEvidenceQuestion,explicitIntents:explicitIntents(query)};
}
export function selectionSchema(packet){return {type:'object',properties:{recordIds:{type:'array',items:{type:'string',enum:packet.records.map(r=>r.recordId)},minItems:1,maxItems:6},intents:{type:'array',items:{type:'string',enum:INTENTS},minItems:1,maxItems:1},checkIds:{type:'array',items:{type:'string',enum:Object.keys(CHECKS)},minItems:1,maxItems:4}},required:['recordIds','intents','checkIds'],additionalProperties:false};}
export function validateSelection(value,packet){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!=='checkIds,intents,recordIds')throw new AppError('The local model returned unexpected prose or fields. No evidence answer was accepted.',502);
 for(const [key,allowed,max]of [['recordIds',packet.records.map(r=>r.recordId),6],['intents',INTENTS,4],['checkIds',Object.keys(CHECKS),4]])if(!Array.isArray(value[key])||value[key].length<1||value[key].length>max||value[key].some(x=>typeof x!=='string'||!allowed.includes(x))||new Set(value[key]).size!==value[key].length)throw new AppError('The local model selected an unknown or repeated research reference. No evidence answer was accepted.',502);
 if(value.intents.includes('outside_scope')&&value.intents.length!==1)throw new AppError('The model mixed an unrelated-question classification with catalog intents. No answer was accepted.',502);
 return value;
}
const unknownByIntent={
 access:['current_rights','commercial_rights'],quality:['quality','recoverability'],economics:['profit','commercial_rights','recoverability','quality'],location:['exact_location','route'],method:['detector_suitability','current_rights','recoverability'],next_steps:['current_rights','exact_location','recoverability']
};
const unknownText={
 current_rights:'Current parcel-specific ownership, claim status, closures and activity permission are not verified by this answer. Historical records do not establish present access.',
 commercial_rights:'Authority to collect material for sale is not established by the historical occurrence records.',
 route:'No suitable authorized route or one-way driving time has been verified for this question.',
 quality:'Present crystal dimensions, condition, usable cutting size and specimen quality are not established here.',
 recoverability:'Present accessible quantity and recoverable yield are unknown; historical occurrence or production is not a measured field yield.',
 profit:'Income, seller net and profit cannot be calculated from this packet. Actual lawful yield, sale evidence, unsold stock, losses, costs and person-hours are missing.',
 exact_location:'An exact lawful search footprint or collecting waypoint has not been established. Regional anchors and unverified historical descriptions are not navigation targets.',
 detector_suitability:'Detector response and method suitability are not established without actual target size, depth, ground conditions, equipment and permitted activity.'
};
const checksByIntent={evidence:['original_record'],dates:['claim_chain','original_record'],access:['current_rights','commercial_rights'],quality:['quality','current_rights'],economics:['economics','commercial_rights'],location:['location','route'],method:['method','current_rights'],next_steps:['original_record','current_rights','location'],outside_scope:['source_scope']};
export function composeEvidenceAnswer(packet,selection){
 validateSelection(selection,packet);
 const focus=unique([...packet.explicitIntents,...selection.intents.filter(i=>i!=='outside_scope')]);
 const outside=selection.intents.length===1&&selection.intents[0]==='outside_scope'&&!packet.inScopeEvidenceQuestion;
 if(!outside&&focus.length===0)focus.push('evidence');
 const missingNames=[...packet.unavailableSerials.map(s=>s.toUpperCase()),...(packet.unavailableNames||[])];
 const noSerial=missingNames.length>0;
 // Exact claim names/serials constrain claim-date evidence. Separate mineral reports
 // remain selectable for comparisons; a neighboring claim cannot substitute for a named one.
 const exactClaims=packet.exactIds.filter(id=>packet.records.find(r=>r.recordId===id)?.title.includes(' · AMC'));
 const selected=selection.recordIds.filter(id=>!exactClaims.length||exactClaims.includes(id)||!packet.records.find(r=>r.recordId===id)?.title.includes(' · AMC'));
 const matched=unique([...packet.exactIds,...selected]);
 const evidence=(outside||noSerial?[]:matched.slice(0,6).map(id=>packet.records.find(r=>r.recordId===id)).filter(Boolean));
 const targets=packet.target==='copper-minerals'?['copper','azurite','malachite','chrysocolla']:[packet.target];
 const targetAbsent=packet.target!=='all'&&!targets.some(t=>packet.area.minerals.includes(t));
 const unknowns=outside?[]:Object.keys(unknownText); // Mandatory readiness dimensions cannot be omitted by the selector.

 const knownUnknown=focus.some(i=>['access','quality','economics','location','method'].includes(i));
 const answerability=outside?'outside-scope':noSerial||targetAbsent||knownUnknown?'not-established':'supported-records';
 const checkIds=unique([...(outside||noSerial?['source_scope']:focus.flatMap(i=>checksByIntent[i]||[])),...selection.checkIds]).slice(0,8);
 const nextChecks=checkIds.map(id=>({id,...CHECKS[id]}));
 const scopeNote='Dated catalog evidence only. No fresh original-page, ownership, closure, road or market check was performed. Catalog summaries are paraphrases, not verbatim quotations. Model output supplies selections only; facts and dates below come from stored records.';
 const lines=['Research answer — '+packet.area.name];
 if(outside)lines.push('This question is outside the supported mineral-research record set. No factual answer is invented.');
 else if(noSerial)lines.push('No record for '+missingNames.join(', ')+' is indexed for this selected locality. Its dates or status cannot be supplied from this packet.');
 else{
  if(targetAbsent)lines.push('The requested target '+packet.target+' is not in this locality’s indexed mineral list. The available records below do not establish that target here.');
  if(focus.includes('dates'))lines.push('The recorded dates below retain their event types and original precision. Unknown publication dates remain unknown; no date is inferred from a file name or retrieval date.');
  if(focus.includes('evidence')||focus.includes('next_steps'))lines.push('The records below are the stored evidence relevant to this research question. They describe documented observations and review gaps, not verified field-ready material.');
  if(packet.area.futureReference)lines.push('This locality is a longer-trip research reference, outside the ready local-trip queue. Its route and travel time remain unverified.');
 }
 if(evidence.length){lines.push('CATALOG EVIDENCE');for(const r of evidence){lines.push(r.title+'\nStored '+(r.summaryKind==='historical-paraphrase'?'historical paraphrase':'catalog summary')+': '+r.historicalFact+' ['+r.sourceId+']\nOriginal source: '+r.sourceTitle+'\nPage / locator: '+(r.locator||'Not recorded')+'\nPublication date: '+(r.publicationDate||'Unknown'));
  if(r.events.length)lines.push('Recorded events:\n'+r.events.map(ev=>'- '+(EVENT_LABELS[ev.kind]||ev.kind.replaceAll('_',' '))+': '+(ev.date||'Unknown')).join('\n'));
  if(r.reviewLimits)lines.push('Explorer review limitations (editorial, not original-source wording): '+r.reviewLimits);
 }}
 if(unknowns.length)lines.push('NOT ESTABLISHED FOR FIELD OR BUSINESS DECISIONS\n'+unknowns.map(k=>'- '+unknownText[k]).join('\n'));
 if(!outside&&!noSerial&&(focus.includes('access')||focus.includes('location')||focus.includes('next_steps'))){if(packet.area.access)lines.push('Stored locality access note (Explorer review): '+packet.area.access);if(packet.area.permission)lines.push('Stored locality permission note (Explorer review): '+packet.area.permission);if(packet.area.coordinateAccuracy)lines.push('Stored position uncertainty: '+packet.area.coordinateAccuracy);}
 if(!outside&&!noSerial&&focus.includes('next_steps')&&packet.area.searchPlan)lines.push('Existing research hypothesis / proposed check (not a verified observation): '+packet.area.searchPlan);
 lines.push('NEXT RESEARCH ACTIONS\n'+nextChecks.map((c,i)=>(i+1)+'. '+c.title+': '+c.action).join('\n'));
 if(!outside)lines.push('Field decision: this answer does not clear a trip or commercial collection. Resolve the actual location, permissions, route and safe surface method first. Record unsuccessful field work as well as finds.');
 lines.push(scopeNote);
 if(lines.join('\n\n').length>28000)throw new AppError('This answer contains too much catalog material to save safely. Ask about fewer records.',422);
 const knownSources=unique(evidence.map(r=>r.sourceId)).map(id=>{const r=evidence.find(r=>r.sourceId===id);return {id,title:r.sourceTitle,url:r.url};});
 return {answerVersion:2,answerMode:'record-grounded',answerability,focus:outside?['outside_scope']:focus,evidence,nextChecks,unknowns,scopeNote,text:lines.join('\n\n'),citations:[],knownSources,searched:false,status:'Record-grounded research answer — model selects; catalog supplies factual text and dates',selection:{recordIds:[...selection.recordIds],intents:[...selection.intents],checkIds:[...selection.checkIds]}};
}
