import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mergeResearch} from '../lib/research-expansion.mjs';
const read=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url)));
const base=read('../public/data/research.json'),extra=read('../public/data/research-expansion.json'),data=mergeResearch(base,extra);
const ids=new Set(data.areas.map(a=>a.id)),sources=new Set(data.sources.map(s=>s.id)),recordIds=new Set(data.records.map(r=>r.id));
assert.equal(ids.size,data.areas.length);assert.equal(sources.size,data.sources.length);assert.equal(recordIds.size,data.records.length);
for(const a of data.areas){assert.equal(a.fieldReady,false);assert.equal(a.driveMinutes,null);for(const id of a.recordIds)assert.ok(recordIds.has(id),id);}
for(const a of extra.areas){assert.equal(a.lat,null);assert.equal(a.lon,null);assert.equal(a.geometry,null);assert.equal(a.mapReady,false);assert.equal(a.searchFootprint,null);assert.ok(a.fieldEquipment);assert.equal(a.priority.specimen,0);}
for(const r of data.records){assert.ok(sources.has(r.sourceId));for(const id of r.areaIds)assert.ok(ids.has(id));assert.ok(r.url.startsWith('https:'));}
for(const m of data.minerals)for(const id of m.sourceIds)assert.ok(sources.has(id),id);
assert.ok(extra.areas.some(a=>a.minerals.includes('fluorite')&&!a.futureReference));
assert.ok(extra.areas.filter(a=>a.minerals.includes('amethyst')).every(a=>a.futureReference&&a.tripSelection==='hold'));
const claim=data.records.find(r=>r.id==='hist-amc36134');assert.equal(claim.year,null);assert.ok(claim.historicalEvents.some(e=>e.kind==='original_location'&&e.date==='1962-09-20'));assert.ok(claim.historicalEvents.some(e=>e.kind==='federal_recording'&&e.date==='1979-03-15'));
assert.ok(claim.historicalFact.includes('Survey table'));assert.ok(claim.reviewLimits.includes('not verified by this historical record'));assert.ok(!claim.historicalFact.includes('not inspected'));assert.ok(claim.summary.includes('Explorer review limits:'));
assert.equal(extra.coverage.counts.direct_county_records_imported,0);assert.equal(extra.coverage.counts.field_ready_areas,0);
for(const row of extra.inventory){assert.equal(row.geometry,null);assert.equal(row.current_access,'not_checked');}
console.log('EXPANSION_CHECKS_PASSED: source/record/area links, separate event dates, future-only amethyst, no invented geometry, exact coverage limits.');
