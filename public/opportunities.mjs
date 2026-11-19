import {esc,safeUrl,todayAZ,FORM_OPTIONS,COMPARABLE_STATUS,SCENARIO_FIELDS,optionalNumber,marketSummary,scenarioEconomics,upsertOpportunityRecord,removeOpportunityRecord,opportunityReport,reportedMarketEvidenceHtml,filterOpportunities} from './opportunity-domain.mjs';
const money=v=>v===null||v===undefined||!Number.isFinite(v)?'Unknown':new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(v);
const button=(label,action,id='',kind='')=>'<button type="button" class="btn '+kind+'" data-op-action="'+action+'" data-id="'+esc(id)+'">'+esc(label)+'</button>';
const badge=(s,tone='gray')=>'<span class="badge '+tone+'">'+esc(s)+'</span>';
const link=(url,label)=>safeUrl(url)?'<a href="'+esc(safeUrl(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+'</a>':esc(label);
const display=v=>v===undefined||v===null||v===''?'Unknown':String(v);
function field(label,name,value='',type='text',options=null,full=false,required=false){
 const id='op-'+name;
 const input=options?'<select id="'+id+'" name="'+name+'">'+options.map(([v,l])=>'<option value="'+esc(v)+'"'+(String(value??'')===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select>':
 type==='textarea'?'<textarea id="'+id+'" name="'+name+'"'+(required?' required':'')+' maxlength="6000">'+esc(value??'')+'</textarea>':
 '<input id="'+id+'" name="'+name+'" type="'+type+'" value="'+esc(value??'')+'"'+(type==='number'?' min="0" step="any" max="1000000000"':type==='text'?' maxlength="300"':'')+(required?' required':'')+'>';
 return '<label for="'+id+'" class="form-field'+(full?' full':'')+'"><span>'+esc(label)+'</span>'+input+'</label>';
}
const fact=(label,value)=>'<div class="fact"><h3>'+esc(label)+'</h3><p>'+esc(display(value))+'</p></div>';
const nameFor=(options,value)=>options.find(x=>x[0]===value)?.[1]||display(value);
export async function mountOpportunities(container,ctx){
 const root=document.createElement('div');root.id='opportunities-root';root.className='opportunities-root';container.replaceChildren(root);
 let data=null,loadError='',tab='opportunities',filter=typeof ctx.target==='string'?ctx.target:'all',exported=null;
 let activeDialog=null;
 const state=()=>ctx.getState();
 const notify=s=>ctx.toast?.(s);
 const opportunities=()=>data?.opportunities||[];
 const lookup=id=>opportunities().find(x=>x.id===id);
 const oppOptions=()=>[['','General / not linked'],...opportunities().map(o=>[o.id,o.title])];
 const titleFor=id=>lookup(id)?.title||(id?'Saved opportunity: '+id:'General evidence');
 try{const r=await fetch('/data/opportunities.json',{cache:'no-cache'});if(!r.ok)throw new Error('Source index unavailable');data=await r.json();if(data.schemaVersion!==1||!Array.isArray(data.opportunities)||!Array.isArray(data.sources)||data.opportunities.some(o=>!o||typeof o.id!=='string'||!Array.isArray(o.minerals)||!Array.isArray(o.sourceIds))||data.sources.some(s=>!s||typeof s.id!=='string')||(data.marketEvidence!==undefined&&!Array.isArray(data.marketEvidence))||(data.nonSaleEvidence!==undefined&&!Array.isArray(data.nonSaleEvidence)))throw new Error('Source index format invalid');}
 catch(err){data=null;loadError='Opportunity sources could not load. Your saved evidence and cost scenarios remain available; source recommendations are unavailable.';}
 if(!root.isConnected)return;
 function metric(label,value,note){return '<div class="metric"><span class="metric-top">'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>';}
 function sourceLinks(ids){return (ids||[]).map(id=>{const s=data?.sources.find(x=>x.id===id);return s?link(s.url,s.title):'Source unavailable';}).join(' · ');}
 function render(){
  if(!root.isConnected)return;
  const summary=marketSummary(state().comparables||[]);
  root.innerHTML='<div class="section-head"><div><div class="eyebrow">Artisan Stones · evidence before investment</div><h2>Opportunity notebook</h2><p>Compare materials, documented demand and complete costs. This notebook does not add revenue or predict finds.</p></div>'+button('Export opportunity review','export','','ghost')+'</div>'+
   (loadError?'<div class="error" role="alert">'+esc(loadError)+' '+button('Retry sources','retry','','small')+'</div>':'')+
   '<div class="tabs" role="tablist" aria-label="Opportunity notebook sections">'+[['opportunities','Material opportunities'],['comparables','Market evidence'],['scenarios','Cost scenarios']].map(([id,label])=>'<button type="button" role="tab" aria-selected="'+(tab===id)+'" class="'+(tab===id?'active':'')+'" data-op-action="tab" data-id="'+id+'">'+label+'</button>').join('')+'</div>'+
   (exported?'<div class="notice info">Review saved on G. '+(/^\/exports\/[A-Za-z0-9_.% -]+$/.test(exported.url||'')?'<a href="'+esc(exported.url)+'" download>Download the opportunity review</a>':'Saved file: '+esc(exported.name||''))+'</div>':'')+
   (tab==='opportunities'?renderOpportunities():tab==='comparables'?renderComparables(summary):renderScenarios());
 }
 function renderOpportunities(){
  const list=filterOpportunities(opportunities(),filter);
  return '<div class="notice info">These are research opportunities, not proven products. A named mineral, high ore grade or current metal price does not establish an attractive, recoverable specimen or a buyer.</div>'+
   '<div class="actions" style="margin-bottom:18px">'+badge(data?'Sources reviewed '+(data.reviewedAt||'unknown'):'Sources unavailable')+(filter&&filter!=='all'?'<span class="small">'+esc('Filtered by '+filter)+'</span>'+button('Show all material opportunities','all','','small'):'<span class="small">Broader candidates are included even when they were not an initial target.</span>')+'</div>'+
   (list.length?'<div class="grid3">'+list.map(o=>{
    const m=marketSummary(state().comparables||[],o.id);
    return '<article class="research-card"><div class="card-top">'+badge(o.status||'Research hypothesis','amber')+'<h3>'+esc(o.title)+'</h3><p class="small">'+esc((o.minerals||[]).join(' · '))+'</p></div><div class="card-body"><p>'+esc(o.decision)+'</p>'+fact('Where this applies',o.locationScope)+fact('Quality gate',o.qualityGate)+fact('Published market context',o.marketEvidenceSummary)+fact('Your market evidence',m.demandLabel)+fact('Next practical check',o.nextStep)+'<details><summary>Evidence, effort and stopping rules</summary>'+fact('Historical evidence',o.evidence)+fact('Recoverability and rights',o.recoverability)+fact('Processing and selling risks',o.costRisk)+fact('Stop / deprioritize',o.stopCriteria)+'<p class="small">'+sourceLinks(o.sourceIds)+'</p></details></div><div class="card-bottom"><div class="actions">'+button('Add comparable','new-comparable',o.id,'small')+button('Model costs','new-scenario',o.id,'small ghost')+'</div></div></article>';
   }).join('')+'</div>':'<div class="empty"><h3>No supported opportunity in this filter</h3><p>Missing coverage is not evidence that the material is absent. Browse broader candidates or add your own documented market evidence.</p>'+button('Show all material opportunities','all')+'</div>')+
   (data?'<section class="panel" style="margin-top:22px"><div class="panel-body"><details><summary>Dated source register and import scope</summary><p>'+esc(data.scope||'')+'</p><ul>'+data.sources.map(s=>'<li>'+link(s.url,s.title)+'<br><small>'+esc(s.agency||s.issuer||'')+' · reviewed '+esc(s.accessed||s.checkedOn||data.reviewedAt)+' · '+esc(s.notes||'')+'</small></li>').join('')+'</ul><p class="small">'+esc(data.limitations?.join(' ')||'')+'</p></details></div></section>':'');
 }
 function renderComparables(summary){
  const rows=state().comparables||[];
  return '<div class="metrics">'+metric('Confirmed sold prices',summary.confirmedSold,'User-documented transactions')+metric('Asking prices',summary.asking,'Not evidence of realized demand')+metric('Sold price unknown',summary.soldPriceUnknown,'Excluded from sold-price range')+metric('Unclassified evidence',summary.unknown,'Demand remains unresolved')+'</div>'+
   '<section class="panel"><div class="panel-body">'+reportedMarketEvidenceHtml(data)+'</div></section><div class="actions" style="margin-bottom:18px">'+button('Add market evidence','new-comparable','','primary')+'</div>'+
   '<p>Compare the same form, size, quality, damage, treatment and provenance. Prices are item prices in USD; shipping is recorded separately. No average here is used to project a sale.</p>'+
   '<section class="panel"><div class="panel-head"><h2>Your comparable records</h2><small>'+rows.length+' records</small></div>'+
   (rows.length?'<div class="table-wrap"><table><thead><tr><th>Comparable / material</th><th>Evidence type</th><th>Item price / shipping</th><th>Quality and provenance</th><th>Actions</th></tr></thead><tbody>'+rows.map(c=>'<tr><td><strong>'+esc(c.title)+'</strong><small>'+esc(titleFor(c.opportunityId))+' · '+esc(nameFor(FORM_OPTIONS,c.form))+'</small>'+link(c.sourceUrl,c.sourceTitle||'Original evidence')+'</td><td>'+badge(nameFor(COMPARABLE_STATUS,c.status),c.status==='sold'?'teal':'amber')+'<small>Reviewed '+esc(c.checkedOn)+(c.saleDate?' · sold '+esc(c.saleDate):'')+'</small></td><td>'+money(c.price)+'<small>Shipping '+money(c.shipping)+'</small></td><td>'+esc(display(c.quality))+'<small>Condition: '+esc(display(c.condition))+'<br>Treatment: '+esc(display(c.treatment))+'<br>Locality: '+esc(display(c.locality))+'<br>Provenance: '+esc(display(c.provenance))+'<br>Longest dimension: '+esc(display(c.sizeMm))+' mm · weight: '+esc(display(c.weightGrams))+' g</small></td><td>'+button('Edit','edit-comparable',c.id,'small')+'</td></tr>').join('')+'</tbody></table></div>':'<div class="empty"><h3>No market evidence recorded</h3><p>Start with an actual comparable source. A listing or mineral price is not proof a specimen sold.</p>'+button('Add market evidence','new-comparable')+'</div>')+'</section>';
 }
 function results(s){
  let v;try{v=scenarioEconomics(s);}catch(err){return '<div class="error">'+esc(err.message)+'</div>';}
  return '<div class="notice '+(v.complete?'info':'')+'"><strong>'+esc(v.label)+'</strong><p style="margin:8px 0">Scenario receipts (items + shipping): <b>'+money(v.revenue)+'</b> · full modeled costs: <b>'+money(v.totalCost)+'</b> · remainder after labor: <b>'+money(v.remainder)+'</b></p><p style="margin:0">Break-even item price per unit: <b>'+money(v.breakEvenUnitPrice)+'</b>.</p>'+(v.missing.length?'<p class="small" style="margin:8px 0 0">Unknown: '+esc(v.missing.map(x=>x.label).join('; '))+'. Enter zero only when that cost truly does not apply.</p>':'')+'<p class="small" style="margin:8px 0 0">'+(v.rightsEvidenceRecorded?'User rights evidence recorded; its scope still needs review.':'Commercial sourcing rights are unresolved or not authorized.')+' Quantities and prices are assumptions unless supported by your evidence. Zero units or 100% fees cannot produce a meaningful break-even unit price.</p></div>';
 }
 function renderScenarios(){
  const rows=state().opportunityScenarios||[];
  return '<div class="actions" style="margin-bottom:18px">'+button('Create cost scenario','new-scenario','','primary')+'</div><p>Model a specified batch after preparation losses. Enter units assumed sold, not all prepared inventory. Include all batch acquisition and unsuccessful field effort, field and preparation labor, consumables, packaging, postage, selling fees, damaged material and return reserves; costs tied up in unsold pieces still count. Keep sales tax collected and remitted outside revenue, but include any fees charged on that tax in extra fees. Avoid counting the same loss twice.</p>'+
   (rows.length?rows.map(s=>'<section class="panel"><div class="panel-head"><div><h2>'+esc(s.title)+'</h2><small>'+esc(titleFor(s.opportunityId))+' · '+esc(nameFor(FORM_OPTIONS,s.form))+' · '+esc(s.date)+'</small></div>'+button('Edit scenario','edit-scenario',s.id,'small')+'</div><div class="panel-body">'+results(s)+'<details><summary>Assumptions and rights evidence</summary>'+fact('Units basis',s.quantityBasis)+fact('Price basis',s.priceBasis)+fact('Quality / recovery evidence',s.qualityEvidence)+fact('Cost assumptions',s.costBasis)+fact('Rights',s.rightsStatus+' · '+display(s.rightsEvidence))+fact('Notes',s.notes)+'</details></div></section>').join(''):'<div class="empty"><h3>No cost scenarios yet</h3><p>Start with blank costs. A conditional worksheet stays separate from recorded business results.</p>'+button('Create cost scenario','new-scenario')+'</div>');
 }
 function closeDialog(){if(activeDialog){activeDialog.close();activeDialog.remove();activeDialog=null;}}
 function dialog(title,body,onSave,deleteInfo,submitLabel='Save evidence'){
  closeDialog();const el=document.createElement('dialog');activeDialog=el;el.setAttribute('aria-label',title);
  el.innerHTML='<div class="dialog-head"><h2>'+esc(title)+'</h2>'+button('Close','close','','ghost small')+'</div><div class="dialog-body"><form id="opportunity-form">'+body+'<div class="form-error" role="alert"></div><div class="dialog-foot"><div>'+(deleteInfo?button('Remove record','delete-ask',deleteInfo,'danger small'):'')+'</div><div class="actions">'+button('Cancel','close','','ghost')+'<button type="submit" class="btn primary">'+esc(submitLabel)+'</button></div></div></form></div>';
  root.append(el);el.showModal();el.addEventListener('cancel',()=>{activeDialog=null;el.remove();});
  el.querySelector('form').addEventListener('submit',async event=>{
   event.preventDefault();const error=el.querySelector('.form-error'),save=el.querySelector('[type=submit]');error.textContent='';error.className='form-error';save.disabled=true;
   try{await onSave(new FormData(event.currentTarget));closeDialog();render();notify('Opportunity evidence saved locally.');}
   catch(err){error.className='form-error error';error.textContent=err.message;}
   finally{save.disabled=false;}
  });
  return el;
 }
 function comparableForm(row={},opportunityId=''){
  const body='<p>Use confirmed sold only when the actual transaction price is supported. An ended listing, a hidden accepted offer, or an asking price belongs in another category.</p><div class="form-grid">'+
   field('Comparable description','title',row.title||'','text',null,true,true)+field('Opportunity','opportunityId',row.opportunityId||opportunityId,'text',oppOptions())+
   field('Material form','form',row.form||'display','text',FORM_OPTIONS)+field('Evidence category','status',row.status||'asking','text',COMPARABLE_STATUS)+
   field('Actual / asking item price (USD)','price',row.price??'','number')+field('Shipping charged separately (USD)','shipping',row.shipping??'','number')+
   field('Longest dimension (mm)','sizeMm',row.sizeMm??'','number')+field('Weight (grams)','weightGrams',row.weightGrams??'','number')+
   field('Sale date, if established','saleDate',row.saleDate||'','date')+field('Date you checked this evidence','checkedOn',row.checkedOn||todayAZ(),'date',null,false,true)+
   field('Source title / seller / auction','sourceTitle',row.sourceTitle||'')+field('Source URL (or describe private evidence below)','sourceUrl',row.sourceUrl||'','url',null,true)+
   field('Actual-price evidence / receipt or auction reference','saleEvidence',row.saleEvidence||'','textarea',null,true)+
   field('Crystal / cutting quality and size context','quality',row.quality||'','textarea')+field('Damage, repairs or flaws','condition',row.condition||'','textarea')+
   field('Treatment / stabilization / dye status','treatment',row.treatment||'unknown')+field('Locality claimed by the source','locality',row.locality||'')+
   field('Locality and ownership provenance confidence','provenance',row.provenance||'','textarea',null,true)+field('Comparability limits and notes','notes',row.notes||'','textarea',null,true)+
   '</div><label class="inline-check" style="margin-top:18px"><input name="confirmedSale" type="checkbox"'+(row.confirmedSale?' checked':'')+'>I checked the actual sold amount and its evidence, rather than assuming the asking price was paid.</label>';
  dialog(row.id?'Edit market evidence':'Add market evidence',body,async fd=>{
   const c={id:row.id||crypto.randomUUID(),currency:'USD',confirmedSale:fd.has('confirmedSale')};
   for(const key of ['title','opportunityId','form','status','saleDate','checkedOn','sourceTitle','sourceUrl','saleEvidence','quality','condition','treatment','locality','provenance','notes'])c[key]=String(fd.get(key)||'').trim();
   for(const key of ['price','shipping','sizeMm','weightGrams'])c[key]=optionalNumber(fd.get(key));
   await ctx.saveState(upsertOpportunityRecord(state(),'comparables',c));
  },row.id?'comparables|'+row.id:null,'Save comparable');
 }
 function scenarioFromForm(fd,row={}){
  const s={id:row.id||crypto.randomUUID()};
  for(const k of ['title','opportunityId','form','date','rightsStatus','rightsEvidence','qualityEvidence','quantityBasis','priceBasis','costBasis','notes'])s[k]=String(fd.get(k)||'').trim();
  for(const[k]of SCENARIO_FIELDS)s[k]=optionalNumber(fd.get(k));
  return s;
 }
 function scenarioForm(row={},opportunityId=''){
  const body='<p>This is a conditional worksheet, not a forecast of field recovery. Leave unknown costs blank. Enter zero only when you have established that a cost does not apply. Buyer shipping charges are receipts; full carrier postage is a cost. Pass-through sales tax is not revenue; include its fee effects in extra fees.</p><div class="form-grid">'+
   field('Scenario title','title',row.title||'','text',null,true,true)+field('Opportunity','opportunityId',row.opportunityId||opportunityId,'text',oppOptions())+
   field('Material form','form',row.form||'display','text',FORM_OPTIONS)+field('Scenario date','date',row.date||todayAZ(),'date',null,false,true)+
   SCENARIO_FIELDS.map(([k,l])=>field(l,k,row[k]??'','number')).join('')+
   field('Units basis: documented sold units or explicit what-if sold count','quantityBasis',row.quantityBasis||'','textarea',null,true)+
   field('Price basis: comparable evidence or explicit assumption','priceBasis',row.priceBasis||'','textarea',null,true)+
   field('Quality, preparation loss and recoverability evidence','qualityEvidence',row.qualityEvidence||'','textarea',null,true)+
   field('Cost source dates / assumptions; prevent duplicate loss costs','costBasis',row.costBasis||'','textarea',null,true)+
   field('Commercial sourcing rights','rightsStatus',row.rightsStatus||'unknown','text',[['unknown','Unknown / not checked'],['documented','User evidence recorded'],['not-authorized','Not authorized']])+
   field('Rights evidence, scope and date','rightsEvidence',row.rightsEvidence||'','textarea',null,true)+field('Scenario notes','notes',row.notes||'','textarea',null,true)+
   '</div><div class="op-scenario-preview" aria-live="polite">'+results(row)+'</div>';
  const dlg=dialog(row.id?'Edit conditional cost scenario':'Create conditional cost scenario',body,async fd=>{
   await ctx.saveState(upsertOpportunityRecord(state(),'opportunityScenarios',scenarioFromForm(fd,row)));
  },row.id?'opportunityScenarios|'+row.id:null,'Save scenario');
  dlg.querySelector('form').addEventListener('input',event=>{
   const box=dlg.querySelector('.op-scenario-preview');try{box.innerHTML=results(scenarioFromForm(new FormData(event.currentTarget),row));}catch(err){box.innerHTML='<div class="error">'+esc(err.message)+'</div>';}
  });
 }
 root.addEventListener('click',async event=>{
  const el=event.target.closest('[data-op-action]');if(!el||!root.contains(el))return;
  const action=el.dataset.opAction,id=el.dataset.id;
  try{
   if(action==='tab'){tab=id;render();}
   if(action==='all'){filter='all';tab='opportunities';render();}
   if(action==='close')closeDialog();
   if(action==='retry'){await mountOpportunities(container,ctx);}
   if(action==='new-comparable')comparableForm({},id);
   if(action==='edit-comparable'){const r=(state().comparables||[]).find(x=>x.id===id);if(r)comparableForm(r);}
   if(action==='new-scenario')scenarioForm({},id);
   if(action==='edit-scenario'){const r=(state().opportunityScenarios||[]).find(x=>x.id===id);if(r)scenarioForm(r);}
   if(action==='delete-ask'){const[c,...keyParts]=id.split('|');const key=keyParts.join('|');dialog('Remove opportunity record','<p>Remove this record from the notebook? Existing recovery backups remain available.</p>',async()=>{await ctx.saveState(removeOpportunityRecord(state(),c,key));},null,'Remove record');}
   if(action==='export'){el.disabled=true;exported=await ctx.exportFile('explorer-opportunity-review-'+todayAZ()+'.html',opportunityReport(data,state()));render();notify('Opportunity review saved on G.');}
  }catch(err){notify(err.message);}finally{if(el.isConnected)el.disabled=false;}
 });
 render();
}

