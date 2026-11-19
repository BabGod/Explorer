export const esc=(v='')=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function safeUrl(v){try{const u=new URL(v);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export const todayAZ=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Phoenix',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const FORM_OPTIONS=[['display','Display specimen'],['rough','Lapidary rough'],['cabochon','Finished cabochon'],['other','Other / not comparable']];
export const COMPARABLE_STATUS=[['asking','Asking price only'],['sold','Confirmed sold price'],['sold-price-unknown','Sold / ended; actual price unknown'],['unknown','Demand not established']];
export const SCENARIO_FIELDS=[
 ['units','Units assumed sold (not just prepared)',true],
 ['unitPrice','Assumed item selling price per unit (USD)'],
 ['shippingIncomePerUnit','Buyer-paid shipping received per unit (USD)'],
 ['acquisitionCost','Acquisition / material cost (USD)'],
 ['travelCost','Allocated travel / field cost (USD)'],
 ['prepHours','Field, preparation and selling labor (person-hours)'],
 ['hourlyRate','Value assigned to labor (USD/hour)'],
 ['consumables','Consumables / cutting / polishing (USD)'],
 ['prepLossCost','Additional discarded / damaged material cost (USD)'],
 ['packagingPerUnit','Packaging per unit (USD)'],
 ['postagePerUnit','Full postage paid to carrier per unit (USD)'],
 ['feePercent','Selling / payment fees (% of item + shipping receipts)'],
 ['feePerUnit','Extra per-unit fees, including tax-related fee effects (USD)'],
 ['breakageReserve','Damage / return reserve for scenario (USD)'],
 ['otherCost','Other costs: equipment / identification / storage (USD)']
];
export function optionalNumber(value){if(value===null||value===undefined||String(value).trim()==='')return null;const n=Number(value);if(!Number.isFinite(n)||n<0||n>1e9)throw new Error('Use a number from 0 to 1,000,000,000, or leave the field blank.');return n;}
export function isDate(v){if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;const d=new Date(v+'T12:00:00Z');return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===v;}
const blank=v=>v===undefined||v===null||v==='';
const text=(v,label,required=false,max=6000)=>{if(blank(v)){if(required)throw new Error(label+' is required.');return;}if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw new Error(label+' must be text of at most '+max+' characters.');};
const number=(v,label,integer=false)=>{if(blank(v))return;if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1e9||(integer&&!Number.isInteger(v)))throw new Error(label+' must be a nonnegative '+(integer?'whole number':'number')+'.');};
const date=(v,label,required=false)=>{if(blank(v)){if(required)throw new Error(label+' is required.');return;}if(!isDate(v))throw new Error(label+' must be a real date.');};
const choice=(v,label,values)=>{if(!values.includes(v))throw new Error(label+' has an unsupported value.');};
function shape(row){if(!row||typeof row!=='object'||Array.isArray(row))throw new Error('Evidence must be an object.');if(Object.keys(row).some(k=>['__proto__','prototype','constructor'].includes(k)))throw new Error('Unsupported evidence property.');}
function evidenceLink(row){text(row.sourceUrl,'Source URL',false,2000);if(row.sourceUrl&&!safeUrl(row.sourceUrl))throw new Error('Use an absolute http or https source URL without credentials.');}
export function validateComparable(row){
 shape(row);text(row.id,'Comparable ID',true,160);text(row.opportunityId,'Opportunity ID',false,160);
 text(row.title,'Comparable description',true,300);choice(row.status,'Comparable status',COMPARABLE_STATUS.map(x=>x[0]));choice(row.form,'Material form',FORM_OPTIONS.map(x=>x[0]));
 if(row.currency!=='USD')throw new Error('Record USD comparables; do not silently mix currencies.');
 ['price','shipping','sizeMm','weightGrams'].forEach(k=>number(row[k],k));date(row.checkedOn,'Review date',true);date(row.saleDate,'Sale date');
 for(const k of ['areaId','mineral','quality','condition','treatment','locality','provenance','saleEvidence','notes','sourceTitle'])text(row[k],k);
 if(typeof row.confirmedSale!=='boolean')throw new Error('Sale confirmation must be true or false.');
 evidenceLink(row);
 if(row.saleDate&&row.saleDate>row.checkedOn)throw new Error('A sale date cannot be after the date its evidence was checked.');
 if(row.status==='sold'){
  if(!(row.price>0)||!row.confirmedSale||!isDate(row.saleDate)||!row.saleEvidence?.trim())throw new Error('A confirmed sale needs a positive actual price, sale date, evidence and your explicit confirmation.');
 }
 if(row.status==='sold-price-unknown'&&!blank(row.price))throw new Error('Leave price unknown when the actual sold price is not established.');
 return row;
}
export function validateScenario(row){
 shape(row);text(row.id,'Scenario ID',true,160);text(row.title,'Scenario title',true,300);text(row.opportunityId,'Opportunity ID',false,160);
 choice(row.form,'Material form',FORM_OPTIONS.map(x=>x[0]));date(row.date,'Scenario date',true);
 SCENARIO_FIELDS.forEach(([key,label,integer])=>number(row[key],label,integer));
 if(!blank(row.feePercent)&&row.feePercent>100)throw new Error('Percentage fees cannot exceed 100%.');
 choice(row.rightsStatus,'Sourcing rights',['unknown','documented','not-authorized']);
 for(const k of ['rightsEvidence','qualityEvidence','priceBasis','quantityBasis','costBasis','notes'])text(row[k],k);
 if(row.rightsStatus==='documented'&&!row.rightsEvidence?.trim())throw new Error('Record the source and scope of the rights evidence.');
 if(!blank(row.units)&&!row.quantityBasis?.trim())throw new Error('Record whether scenario units are documented sold units or an explicit what-if sold-count assumption.');
 if(!blank(row.unitPrice)&&!row.priceBasis?.trim())throw new Error('Record the evidence or explicit assumption behind the scenario price.');
 scenarioEconomics(row);
 return row;
}
export function validateOpportunityState(state){
 for(const[name,validator]of [['comparables',validateComparable],['opportunityScenarios',validateScenario]]){
  if(state[name]===undefined)continue;
  else {
   if(!Array.isArray(state[name])||state[name].length>5000)throw new Error(name+' must be a list of at most 5,000 records.');
   const seen=new Set();for(const row of state[name]){validator(row);if(seen.has(row.id))throw new Error('Duplicate ID in '+name+'.');seen.add(row.id);}
  }
 }
 return true;
}

export function upsertOpportunityRecord(state,collection,row){
 if(!['comparables','opportunityScenarios'].includes(collection))throw new Error('Unsupported evidence collection.');
 const next=structuredClone(state);next[collection]||=[];const i=next[collection].findIndex(x=>x.id===row.id);if(i<0)next[collection].push(structuredClone(row));else next[collection][i]=structuredClone(row);validateOpportunityState(next);return next;
}
export function removeOpportunityRecord(state,collection,id){
 if(!['comparables','opportunityScenarios'].includes(collection))throw new Error('Unsupported evidence collection.');
 const next=structuredClone(state);next[collection]=(next[collection]||[]).filter(x=>x.id!==id);validateOpportunityState(next);return next;
}
export function confirmedSold(row){return row.status==='sold'&&row.confirmedSale===true&&typeof row.price==='number'&&Number.isFinite(row.price)&&row.price>0&&isDate(row.saleDate)&&typeof row.saleEvidence==='string'&&row.saleEvidence.trim().length>0;}
export function marketSummary(rows=[],opportunityId='',form=''){
 const list=rows.filter(r=>(!opportunityId||r.opportunityId===opportunityId)&&(!form||r.form===form));
 const sold=list.filter(confirmedSold);const prices=sold.map(r=>r.price);
 return {total:list.length,confirmedSold:sold.length,asking:list.filter(r=>r.status==='asking').length,soldPriceUnknown:list.filter(r=>r.status==='sold-price-unknown'||r.status==='sold'&&!confirmedSold(r)).length,
 unknown:list.filter(r=>r.status==='unknown').length,priceRange:prices.length?{low:Math.min(...prices),high:Math.max(...prices)}:null,
 demandLabel:sold.length?'User-documented sales; comparability and repeat demand still unproven':'No user-confirmed sold-price record; matching demand unknown',forecast:false};
}
export function scenarioEconomics(s){
 for(const[key,label,integer]of SCENARIO_FIELDS)number(s[key],label,integer);
 if(!blank(s.feePercent)&&s.feePercent>100)throw new Error('Percentage fees cannot exceed 100%.');
 const missing=SCENARIO_FIELDS.filter(([k])=>blank(s[k])).map(([key,label])=>({key,label}));
 const itemRevenue=blank(s.units)||blank(s.unitPrice)?null:s.units*s.unitPrice;
 const shippingIncome=blank(s.units)||blank(s.shippingIncomePerUnit)?null:s.units*s.shippingIncomePerUnit;
 const revenue=itemRevenue===null||shippingIncome===null?null:itemRevenue+shippingIncome;
 if(revenue!==null&&Math.abs(revenue)>Number.MAX_SAFE_INTEGER/100)throw new Error('Scenario is too large to calculate cents reliably.');
 const full=missing.length===0;
 if(!full)return {complete:false,missing,revenue,itemRevenue,shippingIncome,totalCost:null,laborCost:null,sellingFees:null,remainder:null,breakEvenUnitPrice:null,rightsEvidenceRecorded:s.rightsStatus==='documented'&&!!s.rightsEvidence?.trim(),label:'Incomplete scenario — costs or assumptions unknown',actualProfit:false};
 const labor=s.prepHours*s.hourlyRate;
 const fixed=s.acquisitionCost+s.travelCost+labor+s.consumables+s.prepLossCost+s.breakageReserve+s.otherCost;
 const perUnit=s.packagingPerUnit+s.postagePerUnit+s.feePerUnit;
 const fees=revenue*s.feePercent/100+s.units*s.feePerUnit;
 const cost=fixed+s.units*perUnit+revenue*s.feePercent/100;
 if(!Number.isFinite(cost)||Math.abs(cost)>Number.MAX_SAFE_INTEGER/100)throw new Error('Scenario is too large to calculate cents reliably.');
 return {complete:true,missing:[],revenue,itemRevenue,shippingIncome,totalCost:cost,laborCost:labor,sellingFees:fees,remainder:revenue-cost,
 breakEvenUnitPrice:s.units>0&&s.feePercent<100?(fixed/s.units+perUnit)/(1-s.feePercent/100)-s.shippingIncomePerUnit:null,
 rightsEvidenceRecorded:s.rightsStatus==='documented'&&!!s.rightsEvidence?.trim(),label:'Conditional scenario only — not a forecast or actual profit',actualProfit:false};
}
const COPPER_FAMILY=new Set(['copper','azurite','malachite','chrysocolla']);
export function filterOpportunities(opportunities=[],target='all'){
 if(!target||target==='all')return opportunities.slice();
 return opportunities.filter(o=>target==='copper-minerals'?(o.minerals||[]).some(id=>COPPER_FAMILY.has(id)):(o.minerals||[]).includes(target));
}
export function opportunitySummary(area,state,data){
 if(!area||!data)return [];
 return (data.opportunities||[]).filter(o=>(o.areaIds||[]).includes(area.id)).map(o=>({id:o.id,title:o.title,status:o.status,decision:o.decision,nextStep:o.nextStep,demand:[o.marketEvidenceSummary,marketSummary(state.comparables||[],o.id).demandLabel].filter(Boolean).join(' ')}));
}
const money=v=>v===null||!Number.isFinite(v)?'Unknown':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(v);
function link(url,label){const safe=safeUrl(url);return safe?'<a href="'+esc(safe)+'" rel="noopener noreferrer">'+esc(label)+'</a>':esc(label);}
export function reportedMarketEvidenceHtml(data){
 const records=data?.marketEvidence||[],notSales=data?.nonSaleEvidence||[];
 const source=id=>data?.sources?.find(s=>s.id===id);
 const provenance='<p>These historical auction-house results are published reports, not independently audited settled transactions. Buyer-premium basis, condition, treatment and seller net are unresolved. They do not establish current value, typical field finds, or repeat demand; they are never added to your ledger or user comparables.</p>';
 const rows=records.map(r=>{const s=source(r.source_id);return '<tr><td><b>'+esc(r.material)+'</b><br>'+esc(r.locality)+'<br>'+esc(r.dimensions_cm?r.dimensions_cm.join(' × ')+' cm':r.weight_ct?r.weight_ct+' carats':'Size unknown')+'</td><td>'+money(r.reported_sold_usd)+'<br>'+esc(r.sale_date)+'<br>Auction '+esc(r.auction)+' · lot '+esc(r.lot)+'</td><td>'+esc(r.verification==='opened_archive'?'Archive opened in source review':'Indexed exact-lot result; direct verification limited')+'<br>'+esc(r.comparison_limit)+'</td><td>'+link(s?.url,s?.title||r.source_id)+'<br>Checked '+esc(s?.accessed||'unknown')+'</td></tr>';}).join('');
 const estimate=notSales.map(r=>{const s=source(r.source_id);return '<p><b>Not a sale:</b> '+esc(r.material)+' · auction '+esc(r.auction)+' lot '+esc(r.lot)+' · '+money(r.estimate_low_usd)+' lower estimate. Scheduled '+esc(r.scheduled_date)+' as recorded on '+esc(data?.reviewedAt||'unknown')+'. No sold result imported. '+link(s?.url,s?.title||r.source_id)+'.</p>';}).join('');
 return '<section><h3>Published market context</h3>'+provenance+(rows?'<div class="table-wrap"><table><thead><tr><th>Material and size</th><th>Reported sold total (USD)</th><th>Verification and comparison limits</th><th>Original result</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<p>No published sold-price context loaded.</p>')+estimate+'</section>';
}
export function opportunityReport(data,state){
 const sources=data?.sources||[];
 const para=(label,value)=>'<p><b>'+esc(label)+':</b> '+esc(blank(value)?'Unknown':value)+'</p>';
 const blocks=(data?.opportunities||[]).map(o=>'<section><h2>'+esc(o.title)+'</h2>'+para('Decision',o.decision)+para('Location scope',o.locationScope)+para('Historical evidence',o.evidence)+para('Quality gate',o.qualityGate)+para('Recoverability and rights',o.recoverability)+para('Processing and selling risks',o.costRisk)+para('Next check',o.nextStep)+para('Stop or deprioritize',o.stopCriteria)+para('Published market context',o.marketEvidenceSummary)+para('Your demand evidence',marketSummary(state.comparables||[],o.id).demandLabel)+'<p>Sources: '+(o.sourceIds||[]).map(id=>{const s=sources.find(x=>x.id===id);return s?link(s.url,s.title):esc(id);}).join(' · ')+'</p></section>').join('');
 const comps=(state.comparables||[]).map(c=>'<section><h3>'+esc(c.title)+'</h3>'+para('Evidence category',COMPARABLE_STATUS.find(x=>x[0]===c.status)?.[1]||c.status)+para('Form',FORM_OPTIONS.find(x=>x[0]===c.form)?.[1]||c.form)+para('Item price',money(c.price))+para('Shipping charged separately',money(c.shipping))+para('Dimensions',blank(c.sizeMm)?'Unknown':c.sizeMm+' mm longest dimension')+para('Weight',blank(c.weightGrams)?'Unknown':c.weightGrams+' grams')+para('Quality',c.quality)+para('Condition',c.condition)+para('Treatment',c.treatment)+para('Locality',c.locality)+para('Provenance',c.provenance)+para('Sale date',c.saleDate)+para('Evidence checked on',c.checkedOn)+para('Actual-price evidence',c.saleEvidence)+para('Comparability notes',c.notes)+'<p>'+link(c.sourceUrl,c.sourceTitle||'Original evidence')+'</p></section>').join('');
 const scenarios=(state.opportunityScenarios||[]).map(s=>{const v=scenarioEconomics(s);return '<section><h3>'+esc(s.title)+'</h3><p>'+esc(v.label)+'</p><p>Scenario receipts (items + shipping): '+money(v.revenue)+'; full modeled costs: '+money(v.totalCost)+'; remainder after labor: '+money(v.remainder)+'.</p><p>Break-even item price per unit: '+money(v.breakEvenUnitPrice)+'. Zero units or 100% fees do not have a meaningful break-even price.</p><p>Unknown inputs: '+esc(v.missing.map(x=>x.label).join(', ')||'None; entered assumptions still require evidence')+'.</p>'+para('Scenario date',s.date)+para('Units basis',s.quantityBasis)+para('Price basis',s.priceBasis)+para('Quality and recoverability evidence',s.qualityEvidence)+para('Cost basis',s.costBasis)+para('Rights',s.rightsStatus+' — '+(s.rightsEvidence||'No evidence recorded'))+'<dl>'+SCENARIO_FIELDS.map(([k,l])=>'<dt>'+esc(l)+'</dt><dd>'+esc(blank(s[k])?'Unknown':s[k])+'</dd>').join('')+'</dl>'+para('Notes',s.notes)+'</section>';}).join('');
 return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Explorer opportunity review</title><style>body{font:16px/1.55 system-ui;color:#203943;margin:32px auto;padding:0 22px;max-width:1100px;overflow-wrap:anywhere}h1,h2{font-family:Georgia,serif}section{border-top:1px solid #cbd9db;padding:18px 0}table{border-collapse:collapse;width:100%;table-layout:fixed}td,th{border:1px solid #ccd9dc;padding:10px;vertical-align:top;text-align:left;font-size:14px}a{color:#17665d}dt{font-weight:600}dd{margin-bottom:8px}</style><h1>Explorer · opportunity review</h1><p>Prepared '+esc(todayAZ())+'. Evidence and scenarios only. No forecast discoveries, sale submission, or revenue entry.</p>'+blocks+reportedMarketEvidenceHtml(data)+'<h2>Your market evidence</h2><p>Asking prices, reported sales with unknown prices and user-documented actual prices remain separate. Size, form, treatment, damage, provenance and transaction terms must be comparable.</p>'+(comps||'<p>No market evidence recorded. Demand unknown.</p>')+'<h2>Conditional cost scenarios</h2><p>Buyer shipping charges are receipts; full carrier postage is a cost. Pass-through sales tax is not revenue; include any related fee effects in extra fees. Zero applies only when a cost has been checked.</p>'+(scenarios||'<p>No cost scenarios recorded.</p>')+'<h2>Dated source register</h2><ul>'+sources.map(s=>'<li>'+link(s.url,s.title)+' — reviewed '+esc(s.accessed||s.checkedOn||data.reviewedAt||'unknown')+'. '+esc(s.notes||'')+'</li>').join('')+'</ul><p>'+esc(data?.limitations?.join(' ')||'')+'</p></html>';
}
