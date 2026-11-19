import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const data=JSON.parse(fs.readFileSync(path.join(root,'public/data/research.json'),'utf8'));
const requiredText=(v,label)=>assert.equal(typeof v==='string'&&v.trim().length>0,true,label);
function refs(items,label){
 assert.ok(Array.isArray(items)&&items.length>0,label+' must be non-empty');
 const ids=new Set();
 for(const x of items){requiredText(x.id,label+' id');assert.ok(!ids.has(x.id),'duplicate '+label+' id');ids.add(x.id);}
 return ids;
}
function url(v){
 const u=new URL(v);
 assert.equal(u.protocol,'https:','sources require HTTPS');
 assert.ok(/(^|\.)(usgs\.gov|arizona\.edu|blm\.gov|fs\.usda\.gov|gps\.gov)$/.test(u.hostname),'source must be a primary agency domain');
}
function validate(r){
 assert.equal(r.schemaVersion,1);
 assert.match(r.reviewedAt,/^\d{4}-\d{2}-\d{2}$/);
 assert.equal(r.status,'draft');
 const ss=refs(r.sources,'sources'),rr=refs(r.records,'records'),aa=refs(r.areas,'areas'),mm=refs(r.minerals,'minerals');
 for(const s of r.sources){
  ['title','agency','kind','notes','offlineRights'].forEach(k=>requiredText(s[k],'source '+k));
  url(s.url);assert.match(s.accessed,/^\d{4}-\d{2}-\d{2}$/);
  assert.ok(s.published===null||/^\d{4}(?:-\d{2}-\d{2})?$/.test(s.published),'publication date');
 }
 for(const rec of r.records){
  assert.ok(ss.has(rec.sourceId),'missing record source');
  url(rec.url);
  assert.ok(Number.isInteger(rec.year)&&rec.year>1800&&rec.year<=2026);
  assert.ok(Array.isArray(rec.areaIds)&&rec.areaIds.length>0);
  rec.areaIds.forEach(id=>assert.ok(aa.has(id),'missing record area'));
  rec.minerals.forEach(id=>assert.ok(mm.has(id),'unknown record mineral'));
  ['summary','evidenceType','locator','coordinateAccuracy'].forEach(k=>requiredText(rec[k],'record '+k));
  assert.equal(rec.bookEdition,null,'no invented book edition');
  assert.equal(rec.bookPage,null,'no invented book page');
 }
 for(const a of r.areas){
  ['name','region','summary','geology','evidence','searchPlan','searchMethod','stopCriteria','observations','access','permission','coordinateAccuracy','coordinateSource','coordinateRole','specimenEvidence','detectorSuitability','priorityRationale'].forEach(k=>requiredText(a[k],'area '+k));
  assert.ok(Number.isFinite(a.lat)&&a.lat>31&&a.lat<33);
  assert.ok(Number.isFinite(a.lon)&&a.lon>-112&&a.lon<-110);
  assert.equal(a.mapDisplay,'regional-reference-only');
  assert.equal(a.geometry,null,'no inferred polygon');
  assert.equal(a.searchFootprint,null,'no unverified search footprint');
  assert.equal(a.mapReady,false);
  assert.equal(a.fieldReady,false);
  assert.equal(a.driveMinutes,null,'no invented routed drive time');
  assert.equal(a.permissionStatus,'unknown');
  ['ownershipStatus','claimsStatus','mineralEstateStatus','collectingStatus','disturbanceStatus','commercialStatus','overnightStatus'].forEach(k=>assert.equal(a[k],'not_checked'));
  assert.equal(a.findProbability,null,'no fabricated discovery odds');
  assert.equal(a.priority.access,0,'no access score before clearance');
  assert.equal(a.priority.specimen,0,'no quality score from commodity/occurrence evidence');
  assert.ok(Number.isInteger(a.priority.evidence)&&a.priority.evidence>=0&&a.priority.evidence<=5);
  assert.ok(a.recordIds.length>0);
  a.recordIds.forEach(id=>assert.ok(rr.has(id),'missing area record'));
  a.coordinateSourceIds.forEach(id=>assert.ok(ss.has(id),'missing coordinate source'));
  a.alternatives.forEach(id=>assert.ok(aa.has(id)&&id!==a.id,'bad alternative'));
  assert.deepEqual(a.authorizedAlternatives,[]);
  a.minerals.forEach(id=>assert.ok(mm.has(id),'unknown area mineral'));
  assert.ok(a.cautions.length>=2);
 }
 for(const m of r.minerals){
  ['name','formula','description','identification','cautions'].forEach(k=>requiredText(m[k],'mineral '+k));
  assert.ok(m.sourceIds.length>0);
  m.sourceIds.forEach(id=>assert.ok(ss.has(id),'missing mineral source'));
 }
 const h=r.areas.find(a=>a.id==='harshaw');
 assert.equal(h.tripSelection,'hold');
 assert.equal(h.roadRestriction.districtWide,false);
 assert.equal(h.roadRestriction.effectiveThrough,'2026-11-30');
 assert.ok(ss.has(h.roadRestriction.sourceId));
 assert.equal(r.rankingPolicy.isModel,false);
 assert.equal(r.rankingPolicy.discoveryProbability,false);
 return true;
}
validate(data);
let controls=0;
for(const mutate of [
 r=>r.sources.push({...r.sources[0]}),
 r=>r.records[0].sourceId='missing-source',
 r=>r.areas[0].recordIds=['missing-record'],
 r=>r.areas[0].coordinateSourceIds=['missing-coordinate-source'],
 r=>r.areas[0].permissionStatus='open',
 r=>r.areas[0].driveMinutes=120,
 r=>r.areas[0].geometry={type:'Polygon',coordinates:[]},
 r=>r.areas[0].priority.specimen=4,
 r=>r.sources[0].url='javascript:alert(1)',
 r=>r.sources=[],
 r=>r.records[0].bookPage='42',
 r=>r.areas[0].searchMethod=''
]){
 const broken=structuredClone(data);mutate(broken);
 assert.throws(()=>validate(broken));controls++;
}
assert.equal(data.sources.find(s=>s.id==='azgs-b120').published,'1925');
console.log('RESEARCH_CHECKS_PASSED');
console.log(JSON.stringify({sources:data.sources.length,records:data.records.length,areas:data.areas.length,minerals:data.minerals.length,rejectedNegativeControls:controls}));

