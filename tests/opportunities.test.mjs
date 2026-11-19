import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {optionalNumber,esc,safeUrl,isDate,validateOpportunityState,validateComparable,validateScenario,marketSummary,scenarioEconomics,upsertOpportunityRecord,removeOpportunityRecord,opportunityReport,opportunitySummary,filterOpportunities,SCENARIO_FIELDS} from '../public/opportunity-domain.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base={schemaVersion:1,revision:0,settings:{},trips:[],finds:[],transactions:[{id:'actual',date:'2026-11-01',type:'expense',amount:7}],logs:[],feedback:[]};
const sold={id:'sold-1',opportunityId:'test-material',title:'Documented small specimen',form:'display',status:'sold',currency:'USD',price:30,shipping:5,sizeMm:22,weightGrams:null,saleDate:'2026-11-01',checkedOn:'2026-11-18',sourceUrl:'https://example.com/actual-result',sourceTitle:'Receipt reference',saleEvidence:'Fixture receipt supports item price of USD 30.',confirmedSale:true,quality:'small intact crystals',condition:'minor edge damage',treatment:'unknown',locality:'Not certified',provenance:'Receipt only'};
const asking={...sold,id:'asking',status:'asking',price:1200,confirmedSale:false,saleDate:'',saleEvidence:''};
const unknown={...sold,id:'unknown',status:'sold-price-unknown',price:null,confirmedSale:false,saleEvidence:'Ended listing; actual accepted price hidden.'};
validateComparable(sold);validateComparable(asking);validateComparable(unknown);
assert.equal(optionalNumber(''),null);assert.equal(optionalNumber('  '),null);assert.equal(optionalNumber('0'),0);
assert.throws(()=>optionalNumber('not a number'));assert.throws(()=>optionalNumber('-1'));
const summary=marketSummary([sold,asking,unknown],'test-material','display');
assert.equal(summary.confirmedSold,1);assert.equal(summary.asking,1);assert.equal(summary.soldPriceUnknown,1);assert.deepEqual(summary.priceRange,{low:30,high:30});
assert.equal(summary.forecast,false);
assert.match(marketSummary([]).demandLabel,/matching demand unknown/);
assert.equal(marketSummary([]).priceRange,null);
assert.equal(marketSummary([asking,unknown]).priceRange,null);
assert.equal(marketSummary([sold],'test-material','rough').confirmedSold,0);
assert.equal(marketSummary([{...sold,confirmedSale:false}]).confirmedSold,0);
assert.equal(marketSummary([{...sold,confirmedSale:false}]).soldPriceUnknown,1);
assert.throws(()=>validateComparable({...sold,confirmedSale:false}));
assert.throws(()=>validateComparable({...sold,price:null}));
assert.throws(()=>validateComparable({...sold,saleDate:'2026-02-30'}));
assert.throws(()=>validateComparable({...sold,saleDate:'2026-11-19'}));
assert.throws(()=>validateComparable({...unknown,price:99}));
assert.throws(()=>validateComparable({...sold,currency:'EUR'}));
assert.throws(()=>validateComparable({...sold,sourceUrl:'javascript:alert(1)'}));
const scenario={id:'scenario',opportunityId:'test-material',title:'Explicit three-unit what-if',form:'display',date:'2026-11-18',units:3,unitPrice:40,shippingIncomePerUnit:0,acquisitionCost:10,travelCost:20,prepHours:2,hourlyRate:15,consumables:5,prepLossCost:0,packagingPerUnit:2,postagePerUnit:5,feePercent:12,feePerUnit:.3,breakageReserve:3,otherCost:2,rightsStatus:'unknown',rightsEvidence:'',quantityBasis:'What-if: three units assumed sold; not a recovery or demand forecast.',priceBasis:'What-if USD 40; no demand claim.',qualityEvidence:'Not verified',costBasis:'Fixture values only',notes:''};
validateScenario(scenario);
const result=scenarioEconomics(scenario);
const independentlySummed=10+20+(2*15)+5+0+(3*2)+(3*5)+(120*.12)+(3*.3)+3+2;
assert.equal(result.revenue,120);
assert.ok(Math.abs(result.totalCost-independentlySummed)<1e-9);
assert.ok(Math.abs(result.remainder-13.7)<1e-9);
assert.ok(Math.abs(result.breakEvenUnitPrice-34.81060606060606)<1e-9);
assert.equal(result.rightsEvidenceRecorded,false);assert.equal(result.actualProfit,false);
const shipping=scenarioEconomics({...scenario,shippingIncomePerUnit:3});
assert.equal(shipping.revenue,129);assert.equal(shipping.itemRevenue,120);assert.equal(shipping.shippingIncome,9);assert.ok(Math.abs(shipping.totalCost-107.38)<1e-9);assert.ok(Math.abs(shipping.remainder-21.62)<1e-9);
assert.ok(Math.abs(shipping.breakEvenUnitPrice-31.81060606060606)<1e-9);
assert.equal(result.laborCost,30);assert.ok(Math.abs(result.sellingFees-15.3)<1e-9);
for(const[k]of SCENARIO_FIELDS){
 const missing=scenarioEconomics({...scenario,[k]:null});
 assert.equal(missing.complete,false);assert.equal(missing.totalCost,null);assert.equal(missing.remainder,null);assert.ok(missing.missing.some(x=>x.key===k));
}
const zero=Object.fromEntries(SCENARIO_FIELDS.map(([k])=>[k,0]));
assert.equal(scenarioEconomics({...scenario,...zero}).remainder,0);
assert.equal(scenarioEconomics({...scenario,...zero}).breakEvenUnitPrice,null);
assert.equal(scenarioEconomics({...scenario,feePercent:100}).breakEvenUnitPrice,null);
assert.throws(()=>scenarioEconomics({...scenario,feePercent:100.1}));
assert.throws(()=>scenarioEconomics({...scenario,units:1.5}));
assert.throws(()=>scenarioEconomics({...scenario,travelCost:-1}));
assert.throws(()=>scenarioEconomics({...scenario,units:1e9,unitPrice:1e9}));
assert.throws(()=>validateScenario({...scenario,priceBasis:''}));
assert.throws(()=>validateScenario({...scenario,quantityBasis:''}));
assert.throws(()=>validateScenario({...scenario,rightsStatus:'documented',rightsEvidence:''}));
validateOpportunityState(base);
const saved=upsertOpportunityRecord(base,'comparables',sold);
assert.equal(saved.comparables.length,1);assert.equal(base.comparables,undefined);assert.deepEqual(saved.transactions,base.transactions);
const updated=upsertOpportunityRecord(saved,'comparables',{...sold,title:'Edited'});assert.equal(updated.comparables.length,1);assert.equal(updated.comparables[0].title,'Edited');assert.equal(saved.comparables[0].title,sold.title);
const withScenario=upsertOpportunityRecord(updated,'opportunityScenarios',scenario);
assert.deepEqual(withScenario.transactions,base.transactions);
assert.equal(removeOpportunityRecord(withScenario,'comparables',sold.id).comparables.length,0);
assert.equal(withScenario.comparables.length,1);
assert.throws(()=>upsertOpportunityRecord(base,'transactions',sold));
assert.throws(()=>validateOpportunityState({...base,comparables:[sold,sold]}));
assert.throws(()=>validateOpportunityState({...base,opportunityScenarios:{}}));
assert.throws(()=>validateOpportunityState({...base,comparables:[JSON.parse('{"id":"bad","__proto__":{}}')]}));
assert.equal(safeUrl('javascript:alert(1)'),null);
assert.equal(safeUrl('https://user:secret@example.com'),null);
assert.equal(safeUrl('https://example.com/?q=a&b=c'),'https://example.com/?q=a&b=c');
const dangerous='<script>alert("x")</script><img src=x onerror=alert(1)>';
const fixtureData={marketEvidence:[{source_id:'source',material:dangerous,locality:dangerous,verification:dangerous,comparison_limit:dangerous,reported_sold_usd:null}],schemaVersion:1,reviewedAt:'2026-11-18',sources:[{id:'source',title:dangerous,url:'javascript:alert(1)'}],opportunities:[{id:'test-material',title:dangerous,decision:dangerous,nextStep:dangerous,qualityGate:dangerous,areaIds:['area-1']}]};
const html=opportunityReport(fixtureData,{...withScenario,comparables:[{...sold,title:dangerous,sourceUrl:'javascript:alert(1)',sourceTitle:dangerous}]});
assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img '));assert.ok(!html.includes('href="javascript:'));
assert.ok(esc('"x"&').includes('&quot;x&quot;&amp;'));
const cleanReport=opportunityReport(fixtureData,withScenario);
assert.ok(cleanReport.includes('22 mm longest dimension'));
assert.ok(cleanReport.includes('Receipt only'));
assert.ok(cleanReport.includes('minor edge damage'));
assert.ok(cleanReport.includes('Fixture values only'));
assert.ok(cleanReport.includes('2026-11-01'));
assert.ok(opportunityReport(null,base).includes('No market evidence recorded. Demand unknown.'));
assert.equal(opportunitySummary({id:'area-1'},withScenario,fixtureData).length,1);
assert.equal(opportunitySummary({id:'other'},withScenario,fixtureData).length,0);


// Aggregate target semantics must match the main app without broadening exact species.
const familyFixtures=[...['copper','azurite','malachite','chrysocolla'].map(id=>({id,minerals:[id]})),{id:'quartz-only',minerals:['quartz']},{id:'no-mineral'}];
const familySnapshot=JSON.stringify(familyFixtures);
assert.deepEqual(filterOpportunities(familyFixtures,'copper-minerals').map(o=>o.id),['copper','azurite','malachite','chrysocolla']);
for(const mineral of ['copper','azurite','malachite','chrysocolla'])assert.deepEqual(filterOpportunities(familyFixtures,mineral).map(o=>o.id),[mineral]);
assert.equal(filterOpportunities(familyFixtures,'all').length,6);
assert.equal(filterOpportunities(familyFixtures).length,6);
assert.equal(filterOpportunities(familyFixtures,'').length,6);
assert.deepEqual(filterOpportunities(familyFixtures,'quartz').map(o=>o.id),['quartz-only']);
assert.deepEqual(filterOpportunities(familyFixtures,'silver'),[]);
assert.deepEqual(filterOpportunities([], 'copper-minerals'),[]);
assert.equal(JSON.stringify(familyFixtures),familySnapshot,'Filtering cannot mutate records or counts');

if(process.argv.includes('--domain-only')){console.log('OPPORTUNITY_DOMAIN_CHECKS_PASSED');process.exit(0);}
const data=JSON.parse(fs.readFileSync(path.join(root,'public/data/opportunities.json'),'utf8'));
function validateDataset(d){
 assert.equal(d.schemaVersion,1);assert.ok(d.opportunities.length>=3);assert.ok(d.sources.length>0);assert.ok(isDate(d.reviewedAt));
 assert.match(d.upstreamImport.sha256,/^[a-f0-9]{64}$/);assert.ok(d.upstreamImport.path.startsWith('G:/AI/'));
 const sources=new Set(d.sources.map(s=>s.id));assert.equal(sources.size,d.sources.length);const ids=new Set();
 for(const o of d.opportunities){
  assert.ok(!ids.has(o.id));ids.add(o.id);for(const k of ['title','status','decision','evidence','qualityGate','recoverability','costRisk','nextStep','stopCriteria','marketEvidenceSummary','locationScope'])assert.ok(typeof o[k]==='string'&&o[k].length>10,k);
  assert.ok(o.sourceIds.length>0);o.sourceIds.forEach(id=>assert.ok(sources.has(id),'source reference'));
  assert.equal(o.matchedSoldComparablesVerified,0);assert.equal(o.expectedYield,null);assert.equal(o.expectedProfit,null);
  assert.equal(o.geometry,null);assert.equal(o.commercialRights,'not_checked');assert.equal(o.fieldReadiness,'not_ready');
  assert.ok(Array.isArray(o.areaIds));assert.ok(o.upstreamAreaIds.length>0);assert.ok(o.minerals.length>0);
 }
 assert.ok(d.opportunities.some(o=>o.minerals.includes('chrysocolla')));assert.ok(d.opportunities.some(o=>o.minerals.includes('quartz')||o.minerals.includes('chalcedony')));
 for(const s of d.sources){assert.ok(safeUrl(s.url));assert.ok(isDate(s.accessed));assert.ok(s.notes.length>10);}
 assert.ok(d.limitations.some(x=>/sold|demand/i.test(x)));
 const lots=new Set();for(const m of d.marketEvidence){assert.ok(!lots.has(m.market_id));lots.add(m.market_id);assert.ok(sources.has(m.source_id));assert.equal(m.evidence_kind,'auction_house_reported_sold');assert.ok(m.reported_sold_usd>0);assert.equal(m.currency,'USD');assert.ok(isDate(m.sale_date));assert.equal(m.settlement_audited,false);assert.equal(m.seller_net_usd,null);assert.equal(m.current_market_value_usd,null);assert.equal(m.premium_basis,'not_verified');assert.ok(['opened_archive','indexed_exact_lot_archive'].includes(m.verification));}
 for(const m of d.nonSaleEvidence){assert.ok(sources.has(m.source_id));assert.equal(m.reported_sold_usd,null);assert.equal(m.evidence_kind,'upcoming_estimate_not_sale');assert.ok(m.estimate_low_usd>=0);}
 return true;
}
validateDataset(data);
const originalOpportunityCount=data.opportunities.length;
assert.equal(originalOpportunityCount,4);
assert.deepEqual(filterOpportunities(data.opportunities,'copper-minerals').map(o=>o.id),['silica-bound-copper']);
assert.deepEqual(filterOpportunities(data.opportunities,'chrysocolla').map(o=>o.id),['silica-bound-copper']);
assert.deepEqual(filterOpportunities(data.opportunities,'fluorite').map(o=>o.id),['fluorite-matrix']);
assert.equal(filterOpportunities(data.opportunities,'quartz').length,3);
assert.equal(filterOpportunities(data.opportunities,'all').length,originalOpportunityCount);
assert.equal(filterOpportunities(data.opportunities,'silver').length,0);
assert.equal(data.opportunities.length,originalOpportunityCount);
const badDataset=change=>{const d=structuredClone(data);change(d);assert.throws(()=>validateDataset(d));};
badDataset(d=>d.opportunities[0].expectedProfit=120);
badDataset(d=>d.opportunities[0].expectedYield=10);
badDataset(d=>d.opportunities[0].sourceIds.push('missing-source'));
badDataset(d=>d.opportunities.push(d.opportunities[0]));
badDataset(d=>d.opportunities[0].commercialRights='verified');
badDataset(d=>d.marketEvidence[0].seller_net_usd=d.marketEvidence[0].reported_sold_usd);
badDataset(d=>d.nonSaleEvidence[0].reported_sold_usd=d.nonSaleEvidence[0].estimate_low_usd);
badDataset(d=>d.sources[0].accessed='2026-02-30');
const artifacts=data.upstreamImport.artifacts;assert.equal(artifacts.length,2);
const provenancePath=a=>path.join(root,'tests/fixtures/research-provenance',path.basename(a.path));
for(const a of artifacts){const bytes=fs.readFileSync(provenancePath(a));assert.equal(createHash('sha256').update(bytes).digest('hex'),a.sha256,'Upstream artifact changed; review and re-import explicitly');assert.equal(bytes.length,a.bytes);}
const upstream=JSON.parse(fs.readFileSync(provenancePath(data.upstreamImport),'utf8'));
const expanded=JSON.parse(fs.readFileSync(provenancePath(artifacts.find(a=>a.role==='expanded-source-register')),'utf8'));
assert.deepEqual(data.marketEvidence,upstream.market_evidence);assert.deepEqual(data.nonSaleEvidence,upstream.non_sale_evidence);
for(const o of data.opportunities){assert.ok(upstream.commercial_comparison.some(x=>x.material===o.upstreamMaterial));o.upstreamAreaIds.forEach(id=>assert.ok(upstream.research_areas.some(a=>a.area_id===id)));}
for(const s of data.sources){const original=expanded.sources.find(x=>x.source_id===s.id);assert.ok(original,s.id);assert.equal(s.url,original.url);assert.equal(s.accessed,original.retrieved_on);}
assert.equal(marketSummary([]).confirmedSold,0,'Published results never seed mutable user evidence');
assert.equal(data.comparables,undefined);assert.equal(data.transactions,undefined);
console.log('OPPORTUNITIES_CHECKS_PASSED');
console.log(JSON.stringify({opportunities:data.opportunities.length,sources:data.sources.length,publishedSales:data.marketEvidence.length,nonSales:data.nonSaleEvidence.length,unknownCostCases:SCENARIO_FIELDS.length,datasetFailureControls:8,upstreamHashesVerified:2,copperFamilyFilterVerified:true,transactionsPreserved:true,injectionControls:true}));
