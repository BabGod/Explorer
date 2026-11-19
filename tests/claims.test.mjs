import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {newClaim,completeness,feeEstimate,guideFreshness,claimCalendarItems,claimPacket,claimsICS,submissionStatus,receiptState,validDate,addDays,safeUrl,esc} from '../public/claims-domain.mjs';
import {validateClaims} from '../lib/claims-validation.mjs';
import {runClaimsImportRegression} from './claims-import.test.mjs';
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const guide=JSON.parse(await fs.readFile(path.join(root,'public/data/claims-guide.json'),'utf8'));
let checks=0;
const ok=(v,m)=>{assert.ok(v,m);checks++;};
const eq=(a,b)=>{assert.deepEqual(a,b);checks++;};
const rejects=fn=>{assert.throws(fn);checks++;};
ok(guide.upstreamStatus==='research_module_reviewed_not_deployed','reviewed legal content');
eq(guide.verifiedOn,'2026-11-18');ok(guide.sources.length>=37,'primary registry retained');
const sourceIds=new Set(guide.sources.map(s=>s.id));
for(const rule of guide.referenceRules){ok(rule.sourceIds.length>0,'rule sources');ok(rule.sourceIds.every(id=>sourceIds.has(id)),'resolved rule references');}
ok(guide.unresolved.some(x=>x.includes('FY2027')),'fee uncertainty retained');
ok(guide.integrations.automation.actual_submissions===false,'no submission performed');
ok(guide.integrations.mlrs.supported_public_submission_api==='not_found_in_reviewed_official_documentation','no fake filing API');
ok(guide.landBranches.some(b=>b.id==='arizona_state_trust'&&b.text.includes('No federal claim staking')),'state trust separated');
const fresh='2026-11-18',draft=newClaim('fixture',fresh);draft.name='Isolated fixture';
validateClaims([draft]);checks++;
eq(submissionStatus(draft).submittedByExplorer,false);
eq(submissionStatus(draft).label,'Preparation only');
eq(feeEstimate(draft,guide,fresh).known,false);
ok(completeness(draft,guide,fresh).filter(x=>!x.complete).length>=9,'incomplete draft remains visible');
eq(validDate('2026-02-30'),false);eq(validDate('2028-02-29'),true);eq(addDays('2026-11-18',90),'2027-02-16');
eq(addDays('2028-02-29',1),'2028-03-01');eq(addDays('bad',90),null);eq(addDays('9999-12-31',90),null);
eq(guideFreshness(guide,'2026-12-18').fresh,true);eq(guideFreshness(guide,'2026-12-19').fresh,false);
eq(guideFreshness(null,fresh).fresh,false);eq(guideFreshness(guide,'2026-11-17').fresh,false);
const c=structuredClone(draft);
Object.assign(c,{owner:'Fixture owner',type:'lode',mineral:'Gold',county:'Pima',locationDate:'2026-11-18',acres:20});
c.claimants=[{name:'Fixture person',address:'Fixture address',contact:'Fixture contact',eligibility:'citizen',eligibilityEvidence:'Fixture evidence'}];
c.land={branch:'federal_public_domain',surfaceOwner:'Fixture',mineralEstate:'Fixture federal public domain',entryStatus:'reviewed-open',checkedOn:fresh,sourceUrl:'https://www.blm.gov/',evidence:'Fixture title review',existingClaims:'Fixture case documents',withdrawals:'Fixture withdrawal review'};
c.discovery={classification:'locatable',reviewedOn:fresh,evidence:'Fixture actual discovery review'};
c.location={township:'Fixture',range:'Fixture',section:'Fixture',meridian:'Fixture',legalDescription:'Fixture legal description',datum:'WGS84',accuracyMeters:10,lengthFeet:1000,widthFeet:500,toEndOneFeet:400,toEndTwoFeet:600,course:'N 15 E',monumentType:'Fixture centerline stone monument; dimensions in field evidence',boundaryNotes:'Fixture bounds',mapEvidence:'Fixture map',tie:'Fixture tie',corners:[{label:'A',lat:32,lon:-110,notes:'Fixture'}]};
c.filing={plannedDate:'2026-12-01',countyRoute:'Fixture route review',blmRoute:'Fixture MLRS route',signatureReview:'Fixture signatures',feeConfirmedOn:fresh,annualMode:'paid',assessmentStartYear:2027,relatedClaimCount:1,waiverReview:false,transitionWaiver:false,annualEvidence:'Fixture annual evidence'};
c.fieldTasks=c.fieldTasks.map(t=>({...t,done:true,date:fresh,evidence:'Fixture evidence'}));
c.ruleSnapshot={verifiedOn:guide.verifiedOn,rules:guide.rules,fees:guide.fees,sources:guide.sources};
validateClaims([c]);checks++;ok(completeness(c,guide,fresh).every(x=>x.complete),'known-positive completeness control');
const fees=feeEstimate(c,guide,fresh);eq(fees.total,274);eq(fees.county,30);eq(fees.rollover,0);
eq(feeEstimate(c,null,fresh).total,274);eq(feeEstimate(c,guide,'2026-12-19').total,null);eq(feeEstimate(c,{...guide,rules:null},fresh).known,false);
const placer=structuredClone(c);placer.type='placer';placer.acres=20;eq(feeEstimate(placer,guide,fresh).total,274);
placer.acres=20.01;eq(feeEstimate(placer,guide,fresh).known,false);
placer.claimants.push({...placer.claimants[0],name:'Second actual fixture locator'});eq(feeEstimate(placer,guide,fresh).total,474);
placer.acres=null;eq(feeEstimate(placer,guide,fresh).known,false);
const rollover=structuredClone(c);rollover.locationDate='2026-08-31';rollover.filing.plannedDate='2026-09-01';eq(feeEstimate(rollover,guide,fresh).total,474);
rollover.locationDate='2026-09-01';eq(feeEstimate(rollover,guide,fresh).total,274);
rollover.filing.plannedDate='2027-01-01';eq(feeEstimate(rollover,guide,fresh).known,false);
for(const branch of ['arizona_state_trust','federal_acquired','srha','tribal_private_restricted']){const special=structuredClone(c);special.land.branch=branch;eq(feeEstimate(special,guide,fresh).known,false);eq(claimCalendarItems({claims:[special]},guide,fresh).length,0);}
const events=claimCalendarItems({claims:[c]},guide,fresh);eq(events.filter(e=>['county','blm','monuments'].includes(e.kind)).map(e=>e.date),['2027-02-16','2027-02-16','2027-02-16']);
eq(events.filter(e=>e.kind==='annual').map(e=>e.date),['2027-09-01','2028-09-01']);
eq(claimCalendarItems({claims:[c]},null,fresh),events);
const annual=structuredClone(c);annual.filing.annualMode='small_miner';annual.filing.waiverReview=true;annual.filing.transitionWaiver=true;
const waiverDates=claimCalendarItems({claims:[annual]},guide,fresh);
ok(waiverDates.some(e=>e.date==='2027-12-30'&&e.title.includes('transition NOIH')),'transition due');
ok(waiverDates.some(e=>e.date==='2028-12-30'&&e.title.includes('assessment affidavit')),'ended-year affidavit distinct');
annual.filing.waiverReview=false;ok(!claimCalendarItems({claims:[annual]},guide,fresh).some(e=>e.title.includes('affidavit')),'unreviewed waiver does not generate affidavit');
annual.filing.annualMode='special';eq(claimCalendarItems({claims:[annual]},guide,fresh).filter(e=>e.kind==='annual').length,0);
c.annualTasks.push({id:'custom',title:'Review agency letter',date:'2027-03-03',done:false,evidence:'Fixture'});
ok(claimCalendarItems({claims:[c]},guide,fresh).some(e=>e.taskId==='custom'),'custom task persisted');
const ics=claimsICS(c,guide,fresh);ok(ics.includes('BEGIN:VCALENDAR')&&ics.includes('20270216'),'calendar portable output');
const before=structuredClone(c);const packet=claimPacket(c,guide,fresh);
ok(packet.includes('PREPARATION DRAFT')&&packet.includes('submitted nothing'),'packet not submission');
ok(packet.includes('Fixture owner'),'owner included');
ok(packet.includes('https://www.ecfr.gov/current/title-43/part-3830'),'direct primary source retained');
eq(c,before);eq(submissionStatus(c).label,'Preparation only');
c.review={confirmed:true,date:fresh,reviewer:'Fixture reviewer',notes:'Fixture review'};
c.review.packetSha256=createHash('sha256').update(packet).digest('hex');eq(c.review.packetSha256.length,64);
eq(submissionStatus(c).label,'Preparation only');
const specialPacket=structuredClone(c);specialPacket.land.branch='arizona_state_trust';ok(!claimPacket(specialPacket,guide,fresh).includes('Locator signature'),'special routes do not emit staking notice');
const rawReceipt={status:'recorded',identifier:'FIXTURE ONLY',recordedDate:fresh,receiptUrl:'',notes:'Fixture agency document',confirmed:false};
eq(receiptState(rawReceipt),'unconfirmed');
eq(receiptState({status:'submitted_pending',paymentAmount:274,paymentReference:'FIXTURE PAYMENT'}),'submitted-pending');
rawReceipt.confirmed=true;eq(receiptState(rawReceipt),'receipt-recorded');
c.receipts.county=structuredClone(rawReceipt);eq(submissionStatus(c).label,'One receipt recorded');
c.receipts.blm={...rawReceipt,status:'submitted_pending'};eq(submissionStatus(c).label,'One receipt recorded');
c.receipts.blm={...rawReceipt,status:'rejected',confirmed:false};eq(submissionStatus(c).label,'One receipt recorded');
c.receipts.blm=structuredClone(rawReceipt);eq(submissionStatus(c).label,'Both receipts recorded');eq(submissionStatus(c).submittedByExplorer,false);
validateClaims([c]);checks++;
const invalid=[];
let b=structuredClone(c);b.locationDate='2026-02-30';invalid.push(b);
b=structuredClone(c);b.acres=-1;invalid.push(b);
b=structuredClone(c);b.location.corners[0].lat=91;invalid.push(b);
b=structuredClone(c);b.location.corners[0].lon=null;invalid.push(b);
b=structuredClone(c);b.receipts.blm.identifier='';invalid.push(b);
b=structuredClone(c);b.receipts.blm.status='submitted_pending';invalid.push(b);
b=structuredClone(c);b.receipts.blm.receiptUrl='javascript:alert(1)';invalid.push(b);
b=structuredClone(c);b.fieldTasks[0].evidence='';invalid.push(b);
b=structuredClone(c);b.filing.waiverReview=true;b.filing.relatedClaimCount=11;invalid.push(b);
b=structuredClone(c);b.filing.assessmentStartYear=2027.5;invalid.push(b);
b=structuredClone(c);b.land.branch='invented';invalid.push(b);
b=structuredClone(c);b.claimants[0].eligibility='permanent-resident-auto-qualified';invalid.push(b);
for(const item of invalid)rejects(()=>validateClaims([item]));
rejects(()=>validateClaims([c,c]));
eq(safeUrl('javascript:alert(1)'), '');eq(safeUrl('https://www.blm.gov/'),'https://www.blm.gov/');
const hostile=structuredClone(c);hostile.name='<script>alert(1)</script>';hostile.claimants[0].address='"><img src=x onerror=alert(1)>';
const hostilePacket=claimPacket(hostile,guide,fresh);
ok(!hostilePacket.includes('<script>alert(1)</script>'),'script text escaped');ok(hostilePacket.includes('&lt;script&gt;'),'escape positive control');
ok(!hostilePacket.includes('<img src=x'),'attribute markup escaped');
eq(esc('<"&'), '&lt;&quot;&amp;');
const source=await fs.readFile(path.join(root,'public/claims.mjs'),'utf8');
ok(source.includes("crypto.subtle.digest('SHA-256'"),'exact preview hash');
ok(source.includes("frame.setAttribute('sandbox','')"),'preview sandbox');
ok(source.includes("preview=null;modal.querySelector"),'editing invalidates preview');
ok(!source.includes('pay.gov/')&&!source.includes("method:'POST'"),'module never posts to an agency');
ok(source.includes('data-claim-action="annual-edit"'),'follow-up editing control');
const css=await fs.readFile(path.join(root,'public/claims.css'),'utf8');
ok(!css.includes('#14242e')&&!css.includes('#21393f'),'light stylesheet respects shared variables');

const noticeCheck=claim=>completeness(claim,guide,fresh).find(item=>item.key==='notice');
eq(noticeCheck(c).complete,true);
for(const [key,label] of [['toEndOneFeet','Location monument to first end (feet)'],['toEndTwoFeet','Location monument to other end (feet)'],['course','General course'],['monumentType','Monument type']]){
  const incomplete=structuredClone(c);delete incomplete.location[key];
  validateClaims([incomplete]);checks++; // Partial drafts stay valid.
  eq(noticeCheck(incomplete).complete,false);
  const output=claimPacket(incomplete,guide,fresh);
  ok(output.includes('<dt>'+label+'</dt><dd>Not recorded</dd>'),'packet identifies missing '+key);
  ok(output.includes('MISSING / RECHECK: Lode notice content'),'packet checklist exposes missing notice');
}
for(const changes of [{toEndOneFeet:400,toEndTwoFeet:500},{toEndOneFeet:-1,toEndTwoFeet:1001},{toEndOneFeet:Infinity,toEndTwoFeet:500},{toEndOneFeet:null,toEndTwoFeet:1000},{toEndOneFeet:1001,toEndTwoFeet:0},{course:'   '},{monumentType:'   '}]){
  const incomplete=structuredClone(c);Object.assign(incomplete.location,changes);eq(noticeCheck(incomplete).complete,false);
}
const boundaryMonument=structuredClone(c);boundaryMonument.location.toEndOneFeet=0;boundaryMonument.location.toEndTwoFeet=1000;
eq(noticeCheck(boundaryMonument).complete,true); // Zero is recorded, distinct from unknown.
const placerNotice=structuredClone(c);placerNotice.type='placer';
for(const key of ['lengthFeet','widthFeet','toEndOneFeet','toEndTwoFeet','course'])delete placerNotice.location[key];
validateClaims([placerNotice]);checks++;eq(noticeCheck(placerNotice).complete,true);
ok(!claimPacket(placerNotice,guide,fresh).includes('<dt>Location monument to first end (feet)</dt>'),'placer packet excludes lode-only end-distance rows');
delete placerNotice.location.monumentType;eq(noticeCheck(placerNotice).complete,false);
const consumedTextPaths=[
  ['name'],['owner'],['mineral'],['county'],['areaId'],['notes'],['createdAt'],['updatedAt'],['calendarExportName'],
  ['land','surfaceOwner'],['land','mineralEstate'],['land','evidence'],['land','existingClaims'],['land','withdrawals'],
  ['filing','countyRoute'],['filing','blmRoute'],['filing','signatureReview'],['filing','annualEvidence'],
  ['location','township'],['location','range'],['location','section'],['location','meridian'],['location','legalDescription'],['location','datum'],['location','boundaryNotes'],['location','mapEvidence'],['location','course'],['location','tie'],['location','monumentType'],
  ['review','reviewer'],['review','notes'],['review','packetSha256'],['review','exportedName'],['review','exportFormat'],
  ['claimants',0,'name'],['claimants',0,'address'],['claimants',0,'contact'],['claimants',0,'eligibilityEvidence'],
  ['discovery','evidence'],['fieldTasks',0,'title'],['fieldTasks',0,'evidence'],['location','corners',0,'label'],['location','corners',0,'notes'],
  ['receipts','county','identifier'],['receipts','county','notes'],['receipts','county','paymentReference'],['audit',0,'action'],['audit',0,'date'],
  ['ruleSnapshot','sources',0,'id'],['ruleSnapshot','sources',0,'title'],['ruleSnapshot','sources',0,'notes'],['ruleSnapshot','sources',0,'sections']
];
for(const pathParts of consumedTextPaths){
  const malformed=structuredClone(c);let object=malformed;
  for(const part of pathParts.slice(0,-1))object=object[part];
  object[pathParts.at(-1)]=42;
  assert.throws(()=>validateClaims([malformed]),error=>error instanceof Error&&!(error instanceof TypeError),pathParts.join('.'));checks++;
}
for(const wrong of [42,{},true,[]]){
  const malformed=structuredClone(c);malformed.land.evidence=wrong;rejects(()=>validateClaims([malformed]));
}
const longText=structuredClone(c);longText.location.legalDescription='x'.repeat(10001);rejects(()=>validateClaims([longText]));
for(const partial of [{id:'legacy-partial'}, {id:'partial-text',name:null,land:{evidence:null},filing:{countyRoute:null},location:{legalDescription:null},review:{notes:null}}]){
  validateClaims([partial]);checks++;ok(completeness(partial,guide,fresh).some(row=>!row.complete),'partial safely remains incomplete');
  ok(claimPacket(partial,guide,fresh).includes('PREPARATION DRAFT'),'partial packet remains exportable');
}
for(const badSnapshot of [{sources:42},{sources:[null]},{rules:[]},{fees:42}]){
  const malformed=structuredClone(c);malformed.ruleSnapshot=badSnapshot;rejects(()=>validateClaims([malformed]));
}

checks+=await runClaimsImportRegression();
console.log('CLAIMS_CHECKS_PASSED '+checks+' assertions: reviewed sources, incomplete/positive controls, fees, stale data, annual dates, exact packet review, receipts, validation and escaping.');
