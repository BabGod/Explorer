export const CLAIM_TYPES = [['unselected','Choose claim type'],['lode','Lode'],['placer','Placer'],['millsite','Mill site'],['tunnel','Tunnel site']];
export const ELIGIBILITY = [['unverified','Not yet verified'],['citizen','US citizen — evidence reviewed'],['declared-intent','Citizenship application filed — evidence reviewed'],['us-entity','US-organized entity — evidence reviewed'],['other-review','Other / specialist review needed']];
export const DEFAULT_FIELD_TASKS = [
  {id:'notice',title:'Prepare and post the applicable location notice; document monument and signing'},
  {id:'boundary',title:'Mark and document boundaries and required monuments for this claim type'},
  {id:'map',title:'Prepare and review the required location map, tie, scale and legal description'}
];
export const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function safeUrl(value) { try { const u=new URL(value);return ['https:','http:'].includes(u.protocol)?u.href:''; } catch { return ''; } }
export function todayAZ() { return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()); }
export function validDate(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00Z');return Number.isFinite(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
export function addDays(date,days) { if(!validDate(date)||!Number.isInteger(days))return null;const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);if(!Number.isFinite(d.valueOf()))return null;const result=d.toISOString().slice(0,10);return validDate(result)?result:null; }
export function snapshotAge(verifiedOn,asOf=todayAZ()) { if(!validDate(verifiedOn)||!validDate(asOf))return null;return Math.floor((Date.parse(asOf+'T12:00:00Z')-Date.parse(verifiedOn+'T12:00:00Z'))/86400000); }
export function guideFreshness(guide,asOf=todayAZ()) {
  const age=snapshotAge(guide?.verifiedOn,asOf);
  return {age,fresh:age!==null&&age>=0&&age<=30,label:age===null?'Undated source snapshot':age<0?'Source date needs review':age>30?'Source snapshot needs recheck':'Source snapshot checked '+guide.verifiedOn};
}
export function newClaim(id,date=todayAZ()) {
  return {id,name:'',owner:'',discovery:{classification:'unknown',evidence:'',reviewedOn:''},filing:{plannedDate:'',countyRoute:'',blmRoute:'',signatureReview:'',feeConfirmedOn:'',annualMode:'unreviewed',assessmentStartYear:null,waiverReview:false,transitionWaiver:false,relatedClaimCount:null,annualEvidence:''},type:'unselected',mineral:'',county:'',areaId:'',locationDate:'',acres:null,claimants:[{name:'',address:'',contact:'',eligibility:'unverified',eligibilityEvidence:''}],
    land:{branch:'unknown',surfaceOwner:'',mineralEstate:'',entryStatus:'unknown',checkedOn:'',sourceUrl:'',evidence:'',existingClaims:'',withdrawals:''},
    location:{township:'',range:'',section:'',meridian:'',legalDescription:'',datum:'',accuracyMeters:null,corners:[],boundaryNotes:'',mapEvidence:'',lengthFeet:null,widthFeet:null,toEndOneFeet:null,toEndTwoFeet:null,course:'',tie:'',monumentType:''},
    fieldTasks:DEFAULT_FIELD_TASKS.map(t=>({...t,done:false,date:'',evidence:''})),review:{confirmed:false,date:'',reviewer:'',notes:''},
    receipts:{county:{status:'not_started',identifier:'',recordedDate:'',receiptUrl:'',notes:'',confirmed:false},blm:{status:'not_started',identifier:'',recordedDate:'',receiptUrl:'',notes:'',confirmed:false}},
    annualTasks:[],audit:[{date:date,action:'Draft case created locally'}],notes:'',createdAt:date,updatedAt:date,archived:false};
}
export function receiptState(receipt) {
  if(receipt?.status==='recorded'&&receipt?.confirmed&&receipt.identifier?.trim()&&validDate(receipt.recordedDate)&&(receipt.receiptUrl?.trim()||receipt.notes?.trim()))return 'receipt-recorded';
  if(['submitted_pending','rejected','needs_correction','withdrawn'].includes(receipt?.status))return receipt.status.replaceAll('_','-');
  if(receipt?.identifier||receipt?.recordedDate||receipt?.receiptUrl||receipt?.notes)return 'unconfirmed';
  return 'not-recorded';
}
export function submissionStatus(claim) {
  const county=receiptState(claim.receipts?.county),blm=receiptState(claim.receipts?.blm);
  return {county,blm,label:county==='receipt-recorded'&&blm==='receipt-recorded'?'Both receipts recorded':county==='receipt-recorded'||blm==='receipt-recorded'?'One receipt recorded':'Preparation only',submittedByExplorer:false};
}
function noticeContentRecorded(claim) {
  const l=claim.location||{},hasText=value=>typeof value==='string'&&value.trim().length>0;
  const common=hasText(claim.name)&&validDate(claim.locationDate)&&Array.isArray(claim.claimants)&&claim.claimants.length>0&&claim.claimants.every(p=>hasText(p.name)&&hasText(p.address))&&hasText(l.tie)&&hasText(l.monumentType);
  if(!common)return false;
  if(claim.type==='placer')return hasText(l.legalDescription)&&hasText(l.mapEvidence);
  if(claim.type!=='lode')return false;
  const {lengthFeet:length,widthFeet:width,toEndOneFeet:first,toEndTwoFeet:second}=l;
  // Arithmetic agreement is a preparation check, not a survey tolerance or legal determination.
  return Number.isFinite(length)&&length>0&&Number.isFinite(width)&&width>0&&Number.isFinite(first)&&first>=0&&first<=length&&Number.isFinite(second)&&second>=0&&second<=length&&Math.abs(first+second-length)<=Math.max(1e-6,Math.abs(length)*1e-9)&&hasText(l.course);
}
export function completeness(claim,guide,asOf=todayAZ()) {
  const l=claim.location||{},land=claim.land||{};
  return [
    {key:'identity',label:'Claim name, type, target mineral and county',complete:!!(claim.name?.trim()&&claim.type&&claim.type!=='unselected'&&claim.mineral?.trim()&&claim.county?.trim())},
    {key:'claimants',label:'All claimant names, mailing contacts and eligibility evidence',complete:!!claim.claimants?.length&&claim.claimants.every(p=>p.name?.trim()&&p.address?.trim()&&p.contact?.trim()&&!['unverified','other-review'].includes(p.eligibility)&&p.eligibilityEvidence?.trim())},
    {key:'discovery',label:'Actual discovery and locatable-material classification evidence',complete:claim.discovery?.classification==='locatable'&&!!claim.discovery?.evidence?.trim()&&validDate(claim.discovery?.reviewedOn)},
    {key:'route',label:'Ordinary federal public-domain route or specialist branch resolved',complete:land.branch==='federal_public_domain'&&['lode','placer'].includes(claim.type)},
    {key:'date',label:'Actual location date recorded',complete:validDate(claim.locationDate)},
    {key:'land',label:'Dated surface/mineral estate, withdrawals and conflicting-rights review',complete:land.entryStatus==='reviewed-open'&&validDate(land.checkedOn)&&!!(land.surfaceOwner?.trim()&&land.mineralEstate?.trim()&&land.evidence?.trim()&&land.existingClaims?.trim()&&land.withdrawals?.trim())},
    {key:'description',label:'Legal description, PLSS references and map/tie evidence',complete:!!(l.legalDescription?.trim()&&l.township?.trim()&&l.range?.trim()&&l.section?.trim()&&l.meridian?.trim()&&l.mapEvidence?.trim()&&l.tie?.trim())},
    {key:'notice',label:claim.type==='lode'?'Lode notice content: coherent end distances, course and monument description':'Claim-type notice, legal description and corner-monument evidence',complete:noticeContentRecorded(claim)},
    {key:'dimensions',label:'Dimensions checked for claim type and actual locator count',complete:claim.type==='lode'?Number.isFinite(l.lengthFeet)&&l.lengthFeet>0&&l.lengthFeet<=((guide||claim.ruleSnapshot)?.rules?.dimensions?.lodeLength||0)&&Number.isFinite(l.widthFeet)&&l.widthFeet>0&&l.widthFeet<=((guide||claim.ruleSnapshot)?.rules?.dimensions?.lodeWidth||0):claim.type==='placer'&&Number.isFinite(claim.acres)&&claim.acres>0&&claim.acres<=Math.min((guide||claim.ruleSnapshot)?.rules?.dimensions?.placerMax||0,((guide||claim.ruleSnapshot)?.rules?.dimensions?.placerPerLocator||0)*(claim.claimants||[]).filter(p=>p.name?.trim()).length)},
    {key:'boundary',label:'Boundary description, datum and coordinate uncertainty',complete:!!(l.boundaryNotes?.trim()&&l.datum?.trim()&&Number.isFinite(l.accuracyMeters)&&l.accuracyMeters>=0)},
    {key:'field',label:'Applicable field notice, monument and map tasks documented',complete:DEFAULT_FIELD_TASKS.every(t=>claim.fieldTasks?.some(f=>f.id===t.id&&f.done&&validDate(f.date)&&f.evidence?.trim()))},
    {key:'filing',label:'Planned routes, signature review and current fee confirmation',complete:validDate(claim.filing?.plannedDate)&&validDate(claim.filing?.feeConfirmedOn)&&!!(claim.filing?.countyRoute?.trim()&&claim.filing?.blmRoute?.trim()&&claim.filing?.signatureReview?.trim())},
    {key:'rules',label:'Dated legal and fee sources rechecked within app review window',complete:guideFreshness(guide||claim.ruleSnapshot,asOf).fresh}
  ];
}
export function feeEstimate(claim,guide,asOf=todayAZ()) {
  const snapshot=guide||claim.ruleSnapshot,fees=snapshot?.fees,freshness=guideFreshness(snapshot,asOf);
  const unknown={known:false,total:null,maintenance:null,county:null,reason:'Recheck current fees, ordinary federal route, claim type and acreage before estimating.',sourceIds:fees?.sourceIds||[],verifiedOn:snapshot?.verifiedOn||null};
  if(!freshness.fresh||!fees||!snapshot?.rules?.federalRecording||!Number.isInteger(snapshot.rules.federalRecording.days)||!Array.isArray(snapshot.sources)||claim.land?.branch!=='federal_public_domain'||!['lode','placer'].includes(claim.type))return unknown;
  if(![fees.processing,fees.location,fees.maintenance].every(n=>Number.isFinite(n)&&n>=0))return unknown;
  let units=1;
  if(claim.type==='placer') {
    if(!Number.isFinite(claim.acres)||claim.acres<=0||!Number.isFinite(fees.placerUnitAcres)||fees.placerUnitAcres<=0)return {...unknown,reason:'Enter reviewed placer acreage to estimate maintenance.'};
    const max=snapshot.rules?.dimensions,locators=(claim.claimants||[]).filter(p=>p.name?.trim()).length;
    if(!max||claim.acres>Math.min(max.placerMax,max.placerPerLocator*locators))return {...unknown,reason:'Placer acreage exceeds the recorded locator-count limit; review actual qualified co-locators and geometry.'};
    units=Math.ceil(claim.acres/fees.placerUnitAcres);
  }
  const maintenance=fees.maintenance*units,filingDate=claim.filing?.plannedDate;
  let rollover=null;
  if(validDate(claim.locationDate)&&validDate(filingDate)) {
    if(filingDate<claim.locationDate||filingDate>addDays(claim.locationDate,snapshot.rules.federalRecording.days))return {...unknown,reason:'Planned filing falls outside the nominal location-to-recording window. Resolve timeliness with each office.'};
    const start=d=>Number(d.slice(0,4))-(d.slice(5)<'09-01'?1:0);
    rollover=start(filingDate)>start(claim.locationDate)?maintenance:0;
  }
  return {known:true,total:fees.processing+fees.location+maintenance+(rollover||0),maintenance,rollover,county:claim.county?.trim()&&Number.isFinite(fees.countyStandard)?fees.countyStandard:null,units,components:{processing:fees.processing,location:fees.location,maintenance},verifiedOn:snapshot.verifiedOn,sourceIds:fees.sourceIds||[],reason:(rollover===null?'Initial BLM components only; planned date is missing, so assessment-year rollover is unknown. ':rollover>0?'Includes a second maintenance component for the planned September rollover; any waiver exception needs individual review. ':'Initial BLM components for the entered dates. ')+'Displayed baseline only; confirm FY2027/current fees and county instrument charges. No waiver is presumed.'};
}
export function claimCalendarItems(state,guide,asOf=todayAZ()) {
  const items=[];
  for(const claim of state.claims||[]) {
    if(claim.archived)continue;
    const rules=(guide||claim.ruleSnapshot)?.rules,ordinary=claim.land?.branch==='federal_public_domain'&&['lode','placer'].includes(claim.type);
    if(rules&&ordinary&&validDate(claim.locationDate)) {
      for(const [key,title,rule] of [['county','County recording planning deadline',rules.countyRecording],['blm','BLM recording planning deadline',rules.federalRecording],['monuments','Boundary monumenting planning deadline',rules.monuments]]) {
        if(Number.isInteger(rule?.days)&&rule.days>=0&&validDate(addDays(claim.locationDate,rule.days)))items.push({id:claim.id+'-'+key,date:addDays(claim.locationDate,rule.days),title:claim.name+': '+title,claimId:claim.id,kind:key,sourceIds:rule.sourceIds||[],provisional:true});
      }
      const maintenance=rules.annualMaintenance,filing=claim.filing||{};
      if(maintenance&&Number.isInteger(maintenance.month)&&Number.isInteger(maintenance.day)) {
        const startYear=Number.isInteger(filing.assessmentStartYear)?filing.assessmentStartYear:Math.max(Number(asOf.slice(0,4)),Number(claim.locationDate.slice(0,4)));
        const mode=filing.annualMode||'unreviewed';
        if(mode!=='special')for(let year=startYear;year<=startYear+1;year++) {
          const date=year+'-'+String(maintenance.month).padStart(2,'0')+'-'+String(maintenance.day).padStart(2,'0');
          if(validDate(date)&&date>claim.locationDate)items.push({id:claim.id+'-maintenance-'+year,date,title:claim.name+': '+(mode==='paid'?'annual maintenance payment review':mode==='small_miner'?'reviewed paper waiver / maintenance review':'maintenance / waiver decision review'),claimId:claim.id,kind:'annual',sourceIds:maintenance.sourceIds||[],provisional:true});
        }
        const annual=rules.annualDocuments;
        if(mode==='small_miner'&&filing.waiverReview&&Number.isInteger(filing.assessmentStartYear)&&annual&&startYear+'-09-01'>claim.locationDate) {
          if(filing.transitionWaiver)items.push({id:claim.id+'-transition-'+startYear,date:startYear+'-'+String(annual.month).padStart(2,'0')+'-'+String(annual.day).padStart(2,'0'),title:claim.name+': transition NOIH / county counterpart review',claimId:claim.id,kind:'annual',provisional:true});
          items.push({id:claim.id+'-work-'+startYear,date:(startYear+1)+'-'+String(maintenance.month).padStart(2,'0')+'-'+String(maintenance.day).padStart(2,'0'),title:claim.name+': complete qualifying assessment work for waived year',claimId:claim.id,kind:'annual',provisional:true});
          items.push({id:claim.id+'-affidavit-'+startYear,date:(startYear+1)+'-'+String(annual.month).padStart(2,'0')+'-'+String(annual.day).padStart(2,'0'),title:claim.name+': assessment affidavit / fee / county counterpart review',claimId:claim.id,kind:'annual',provisional:true});
        }
      }
    }
    for(const task of claim.annualTasks||[])if(validDate(task.date))items.push({id:claim.id+'-task-'+task.id,date:task.date,title:claim.name+': '+task.title,claimId:claim.id,taskId:task.id,kind:'custom',done:!!task.done,provisional:false});
  }
  return items.sort((a,b)=>a.date.localeCompare(b.date)||a.title.localeCompare(b.title));
}
function icsText(value) { return String(value??'').replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/;/g,'\\;').replace(/,/g,'\\,'); }
export function claimsICS(claim,guide,asOf=todayAZ()) {
  const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Explorer//Claim preparation//EN','CALSCALE:GREGORIAN'];
  for(const item of claimCalendarItems({claims:[claim]},guide,asOf))lines.push('BEGIN:VEVENT','UID:'+icsText(item.id)+'@explorer.local','DTSTAMP:'+asOf.replaceAll('-','')+'T120000Z','DTSTART;VALUE=DATE:'+item.date.replaceAll('-',''),'SUMMARY:'+icsText(item.title),'DESCRIPTION:'+icsText(item.provisional?'Planning reminder from a dated source snapshot. Recheck legal deadline and holiday rules; this is not proof of filing.':'User-entered follow-up task. Completion is recorded separately.'),'END:VEVENT');
  lines.push('END:VCALENDAR');return lines.join('\r\n')+'\r\n';
}
export function claimPacket(claim,guide,asOf=todayAZ()) {
  const checks=completeness(claim,guide,asOf),status=submissionStatus(claim),fees=feeEstimate(claim,guide,asOf),l=claim.location||{};
  const facts=(entries)=>'<dl>'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v===null||v===undefined||v===''?'Not recorded':v)+'</dd>').join('')+'</dl>';
  const sources=(guide?.sources||claim.ruleSnapshot?.sources||[]).map(s=>'<li><a href="'+esc(safeUrl(s.url))+'">'+esc(s.title)+'</a> · checked '+esc(s.checkedOn||guide?.verifiedOn||'unknown')+'</li>').join('');
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(claim.name)+' — preparation packet</title><style>body{font:16px/1.55 system-ui,sans-serif;color:#182831;max-width:960px;margin:40px auto;padding:0 24px}h1{font:38px Georgia}h2{border-top:1px solid #b7c6ca;padding-top:24px;margin-top:32px}dt{font-weight:650}dd{margin:0 0 14px;white-space:pre-wrap;overflow-wrap:anywhere}a{color:#135762}.notice{padding:18px;background:#edf3f3;border-left:4px solid #527b80}table{width:100%;border-collapse:collapse}td,th{padding:9px;border:1px solid #c3d0d4;text-align:left;overflow-wrap:anywhere}li{margin:8px 0}.small{font-size:13px;color:#50606a}@media print{body{margin:0;max-width:none}h2{break-after:avoid}tr{break-inside:avoid}}</style><body><p class="small">EXPLORER · LOCAL PREPARATION PACKET · '+esc(asOf)+'</p><h1>'+esc(claim.name||'Untitled claim')+'</h1><p class="notice">PREPARATION DRAFT. This document is not an official filing, a legal boundary survey, a discovery determination or permission to enter, collect or sell. Explorer has submitted nothing and paid nothing. Review the current agency requirements and signed notice/map before using an official filing route.</p>'+facts([['Case owner',claim.owner],['Claim type',claim.type],['Target mineral',claim.mineral],['County',claim.county],['Location date',claim.locationDate],['Acreage (user entered)',claim.acres],['Current local status',status.label],['User review',claim.review?.confirmed?'User marked reviewed on '+claim.review.date+' by '+claim.review.reviewer:'Not reviewed'],['Review notes',claim.review?.notes]])+
    '<h2>Completeness review</h2><ul>'+checks.map(c=>'<li>'+(c.complete?'Recorded':'MISSING / RECHECK')+': '+esc(c.label)+'</li>').join('')+'</ul><h2>Claimants</h2>'+(claim.claimants||[]).map(p=>facts([['Name',p.name],['Mailing address',p.address],['Contact',p.contact],['Eligibility category',p.eligibility],['Eligibility evidence',p.eligibilityEvidence]])).join('')+
    '<h2>Discovery and mineral classification</h2>'+facts(Object.entries(claim.discovery||{}))+'<h2>Land and competing-rights review</h2>'+facts(Object.entries(claim.land||{}))+
    (claim.land?.branch==='federal_public_domain'&&['lode','placer'].includes(claim.type)?'<h2>Location notice preparation — ordinary route draft</h2>'+ facts([['Claim name',claim.name],['Actual date of location',claim.locationDate],...(claim.type==='lode'?[['Length (feet)',l.lengthFeet],['Width (feet)',l.widthFeet],['Location monument to first end (feet)',l.toEndOneFeet],['Location monument to other end (feet)',l.toEndTwoFeet],['General course',l.course]]:[]),['Monument type',l.monumentType],['Natural object / permanent monument tie',l.tie],['Locator signature','________________________  Date: __________  (sign only the reviewed required notice)']]):'<h2>Specialist route review</h2><p>No General Mining Law staking notice generated for this unresolved or special land/site branch. Resolve the applicable owner/agency process before field location.</p>')+
    '<h2>Legal description and boundary evidence</h2>'+facts([['Township',l.township],['Range',l.range],['Section',l.section],['Meridian',l.meridian],['Legal description',l.legalDescription],['Datum',l.datum],['Coordinate accuracy (meters, user estimate)',l.accuracyMeters],['Boundary notes',l.boundaryNotes],['Required map evidence / attachment reference',l.mapEvidence]])+
    '<table><thead><tr><th>Corner</th><th>Latitude</th><th>Longitude</th><th>Monument / bearing / distance notes</th></tr></thead><tbody>'+(l.corners||[]).map(c=>'<tr><td>'+esc(c.label)+'</td><td>'+esc(c.lat)+'</td><td>'+esc(c.lon)+'</td><td>'+esc(c.notes)+'</td></tr>').join('')+'</tbody></table><p class="small">Coordinate table is reference evidence only. Attach and review the map required for the actual claim type and county. No boundary coordinates were generated by Explorer.</p>'+
    '<h2>Field work evidence</h2>'+(claim.fieldTasks||[]).map(t=>facts([['Task',t.title],['Completed',t.done?'User recorded completed':'Not recorded'],['Date',t.date],['Evidence',t.evidence]])).join('')+
    '<h2>Dated fee snapshot</h2>'+facts([['Source checked',guide?.verifiedOn||claim.ruleSnapshot?.verifiedOn],['Initial BLM estimate',fees.known?'USD '+fees.total.toFixed(2):'Unknown / recheck'],['County per-instrument displayed baseline',fees.county===null?'Unknown; verify with county recorder':'USD '+fees.county.toFixed(2)+'; confirm extras and instrument count'],['Estimate limits',fees.reason]])+
    '<h2>Filing and annual-route review</h2>'+facts(Object.entries(claim.filing||{}))+'<h2>Planning dates</h2><ul>'+claimCalendarItems({claims:[claim]},guide,asOf).map(t=>'<li>'+esc(t.date)+' — '+esc(t.title)+(t.provisional?' · verify deadline':'')+'</li>').join('')+'</ul><p class="small">Calendar dates are reminders from the dated rule snapshot. Exceptions, assessment-year bridges and agency receipt rules require review. No automatic holiday adjustment is applied.</p>'+
    '<h2>County and BLM receipt evidence</h2>'+['county','blm'].map(channel=>'<h3>'+channel.toUpperCase()+'</h3>'+facts([['Local receipt status',status[channel]],...Object.entries(claim.receipts?.[channel]||{})])).join('')+
    '<h2>Source-linked preparation instructions</h2>'+(guide?.referenceRules||[]).map(r=>'<h3>'+esc(r.title)+'</h3><p>'+esc(r.text)+'</p><p class="small">Source references: '+esc(r.sourceIds.join(', '))+'</p>').join('')+'<h2>Sources and filing handoff</h2><p>Use the official county recorder and BLM/MLRS routes. There is no direct filing API connected in Explorer. Save actual separate receipt identifiers and agency evidence after completing external actions yourself.</p><ul>'+sources+'</ul><h2>Case notes</h2>'+facts([['Notes',claim.notes]])+'<h2>Local audit trail</h2><ul>'+(claim.audit||[]).map(a=>'<li>'+esc(a.date)+' — '+esc(a.action)+'</li>').join('')+'</ul></body></html>';
}
