
import {esc,safeUrl,todayAZ,METHODS,optionalNumber,suggestedKit,kitSummary,kitExport,validateFieldPreparationState} from './cyberdeck-domain.mjs';
const GOALS=[['display','Display specimens'],['lapidary','Lapidary rough'],['gold','Placer / native-metal research']];
const opts=(rows,value)=>rows.map(([id,name])=>'<option value="'+esc(id)+'"'+(id===value?' selected':'')+'>'+esc(name)+'</option>').join('');
const field=(name,label,value='',type='text',extra='')=>'<label class="form-field">'+esc(label)+'<input name="'+name+'" type="'+type+'" value="'+esc(value??'')+'" '+extra+'></label>';
const note=(name,label,value='')=>'<label class="form-field kit-wide">'+esc(label)+'<textarea name="'+name+'" rows="3">'+esc(value)+'</textarea></label>';
const select=(name,label,rows,value)=>'<label class="form-field">'+esc(label)+'<select name="'+name+'">'+opts(rows,value)+'</select></label>';
const btn=(id,label,extra='')=>'<button class="btn" type="button" data-kit-action="'+id+'" '+extra+'>'+esc(label)+'</button>';
export async function mountFieldKit(container,ctx){
 const areas=ctx.research?.areas||[];let selectedId='',lastExport=null,busy=false;
 const state=()=>ctx.getState(),kits=()=>state().fieldKits||[],selected=()=>kits().find(x=>x.id===selectedId);
 const initialTrip=ctx.tripId||state().trips?.find(x=>x.id===ctx.target)?.id||'',initialArea=ctx.areaId||areas.find(x=>x.id===ctx.target)?.id||'';
 selectedId=kits().find(x=>(!initialTrip||x.tripId===initialTrip)&&(!initialArea||x.areaId===initialArea))?.id||'';
 async function commit(kit,message){const next=structuredClone(state());next.fieldKits||=[];kit.updatedAt=new Date().toISOString();const index=next.fieldKits.findIndex(x=>x.id===kit.id);if(index<0)next.fieldKits.push(kit);else next.fieldKits[index]=kit;validateFieldPreparationState(next);await ctx.saveState(next);selectedId=kit.id;render();ctx.toast?.(message||'Field kit saved.');}
 function error(message){const box=container.querySelector('[data-kit-error]');if(box){box.textContent=message;box.hidden=false;}else ctx.toast?.(message);}
 function openDialog(title,kind,body,id=''){const d=container.querySelector('#kit-dialog');d.setAttribute('aria-label',title);d.innerHTML='<form data-kit-form="'+kind+'" data-kit-id="'+esc(id)+'"><div class="panel-head"><h2>'+esc(title)+'</h2>'+btn('close','Close')+'</div><div class="panel-body"><p class="notice" role="alert" data-kit-error hidden></p><div class="form-grid">'+body+'</div><div class="kit-actions"><button class="btn primary" type="submit">Save kit</button>'+btn('close','Cancel')+'</div></div></form>';d.showModal();}
 function choices(){return{trips:[['','No trip linked yet'],...(state().trips||[]).map(x=>[x.id,x.title||x.id])],areas:[['','Site not selected'],...areas.map(x=>[x.id,x.name]) ]};}
 function render(){
  if(!container.isConnected)return;const kit=selected(),summary=kit?kitSummary(kit):null,area=areas.find(x=>x.id===kit?.areaId),trip=state().trips?.find(x=>x.id===kit?.tripId);
  container.innerHTML='<section id="fieldkit-root"><style>#fieldkit-root .kit-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}#fieldkit-root .kit-wide{grid-column:1/-1}#fieldkit-root .panel{margin-bottom:20px}#fieldkit-root .kit-small{color:var(--muted,#687973);font-size:.86rem}#fieldkit-root td{vertical-align:top}#fieldkit-root dialog{width:min(820px,92vw);max-height:88vh;border:1px solid #ccdcd5;border-radius:12px;padding:0;background:var(--panel,#fff);color:inherit}#fieldkit-root dialog::backdrop{background:#14332c66}#fieldkit-root a{overflow-wrap:anywhere}</style>'+
  '<div class="panel"><div class="panel-head"><div><small>FIELD PREPARATION · SITE &amp; METHOD</small><h2>Tool &amp; supply kits</h2></div>'+btn('create','Create a kit')+'</div><div class="panel-body"><p>Start with a conditional list for the actual site and method. Set quantities for the party and conditions, record ownership, then pack. Equipment does not establish collecting rights or truck capability.</p>'+
  (kits().length?'<label class="form-field">Saved kits<select data-kit-select><option value="">Choose a saved kit</option>'+kits().map(k=>'<option value="'+esc(k.id)+'"'+(k.id===selectedId?' selected':'')+'>'+esc((state().trips?.find(t=>t.id===k.tripId)?.title||'Unlinked trip')+' · '+(areas.find(a=>a.id===k.areaId)?.name||'Unselected site')+' · '+(METHODS.find(m=>m[0]===k.method)?.[1]||k.method))+'</option>').join('')+'</select></label>':'<p class="notice">No kits recorded. Suggested quantities and ownership will start unknown.</p>')+'</div></div>'+
  (kit?'<div class="panel"><div class="panel-head"><h2>'+esc(trip?.title||area?.name||'Unlinked preparation kit')+'</h2><div class="kit-actions">'+btn('metadata','Edit scope / owner')+btn('export','Export kit')+'</div></div><div class="panel-body"><p><strong>Owner:</strong> '+esc(kit.owner||'Unassigned')+' · <strong>Goal:</strong> '+esc(GOALS.find(x=>x[0]===kit.goal)?.[1]||'Not specified')+' · <strong>Method:</strong> '+esc(METHODS.find(x=>x[0]===kit.method)?.[1])+'</p><p><strong>Site:</strong> '+esc(area?.name||'Unselected')+' · <strong>Permission:</strong> '+esc(area?.permission||'Not verified')+'</p><p>'+esc(kit.notes)+'</p><p class="notice">'+summary.packed+'/'+summary.total+' essential items packed; '+summary.unknown+' rows have unresolved quantity/ownership. '+esc(summary.label)+'</p>'+
  ((kit.method==='gold-detector')?'<p class="notice">A detector is conditional on native-metal target size, local ground response, equipment suitability and permission. Mineral names or copper-bearing rock do not establish useful metallic response.</p>':'<p class="kit-small">Detector equipment is not assumed for visual specimen or lapidary searches.</p>')+
  (area?.fieldEquipment?'<details><summary>Site-specific method, prerequisites and stop rules</summary><p>'+esc(area.fieldEquipment.site_reason)+'</p><p>'+esc(area.fieldEquipment.recovery_method)+'</p><p>'+esc(area.fieldEquipment.identification)+'</p><ul>'+[...(area.fieldEquipment.prerequisites||[]),...(area.fieldEquipment.stop_rules||[])].map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul><p class="kit-small">'+esc(area.fieldEquipment.recommendation_basis)+'</p></details>':'')+
  (area?.stopCriteria?'<p><strong>Stop criteria:</strong> '+esc(area.stopCriteria)+'</p>':'')+
  (lastExport?'<p><a href="'+esc(lastExport.url)+'" download>Download saved kit</a> · '+esc(lastExport.path||lastExport.name)+'</p>':'')+
  '<div class="kit-actions">'+btn('item','Add custom item')+btn('suggest','Review method suggestions')+'</div></div></div>'+
  '<div class="panel"><div class="panel-head"><h2>Editable packing record</h2></div><div class="panel-body">'+(kit.items.length?'<div class="table-wrap"><table><thead><tr><th>Item / rationale</th><th>Priority</th><th>Quantity</th><th>Ownership</th><th>Packed</th><th></th></tr></thead><tbody>'+kit.items.map(x=>'<tr><td><strong>'+esc(x.name)+'</strong><br>'+esc(x.reason)+'<br><small>'+esc(x.notes)+'</small>'+(safeUrl(x.sourceUrl)?'<br><a href="'+esc(safeUrl(x.sourceUrl))+'" target="_blank" rel="noopener noreferrer">Source / context</a>':'<br><small>Practical suggestion / user judgment; source not entered</small>')+'</td><td>'+esc(x.priority)+'</td><td>'+esc(x.quantity??'Unspecified')+' '+esc(x.unit||'')+'</td><td>'+esc(x.ownership)+'</td><td><label><input type="checkbox" data-kit-packed="'+esc(x.id)+'" '+(x.packed?'checked':'')+' '+(x.ownership!=='owned'||!x.quantity?'disabled':'')+' aria-label="'+esc('Packed '+x.name)+'"> '+(x.packed?'Packed':'Not packed')+'</label></td><td>'+btn('item','Edit','data-kit-id="'+esc(x.id)+'"')+'</td></tr>').join('')+'</tbody></table></div>':'<p>No items. Add appropriate supplies before relying on this packing record.</p>')+'<p class="kit-small">A packed checkbox is enabled only after a positive quantity and owned status are saved. Essential/optional and rationale are editable; suggestions are not a universal packing prescription.</p></div></div>':'')+
  '<dialog id="kit-dialog"></dialog></section>';
 }
 container.onclick=async e=>{
  const el=e.target.closest('[data-kit-action]');if(!el)return;e.preventDefault();e.stopPropagation();if(busy)return;
  const kind=el.dataset.kitAction,id=el.dataset.kitId,kit=selected()?structuredClone(selected()):null;
  try{
   if(kind==='close'){container.querySelector('#kit-dialog').close();return;}
   if(kind==='create'||kind==='metadata'){
    const values=kit&&kind==='metadata'?kit:{tripId:initialTrip,areaId:initialArea||state().trips?.find(t=>t.id===initialTrip)?.areaIds?.[0]||'',owner:'',goal:'display',method:'visual',notes:''},c=choices();
    openDialog(kind==='create'?'Create site / method kit':'Edit kit scope','metadata',select('tripId','Trip',c.trips,values.tripId)+select('areaId','Site / district',c.areas,values.areaId)+field('owner','Owner / person responsible',values.owner)+select('goal','Goal',GOALS,values.goal||'display')+select('method','Collection / observation method override',METHODS,values.method)+note('notes','Site-specific requirements / stop criteria',values.notes)+'<p class="kit-wide">New kits get method suggestions with unknown quantities and ownership. Changing an existing method preserves edited rows; review suggestions and remove inappropriate equipment explicitly.</p>',kind==='metadata'?kit.id:'');return;
   }
   if(!kit)throw Error('Select a saved kit first.');
   if(kind==='item'){
    const row=kit.items.find(x=>x.id===id)||{id:crypto.randomUUID(),name:'',priority:'optional',quantity:null,unit:'',ownership:'unknown',packed:false,reason:'',sourceUrl:'',notes:''};
    openDialog('Tool / supply item','item',field('name','Item / exact tool',row.name,'text','required maxlength="300"')+select('priority','Priority',[['essential','Essential for this plan'],['optional','Optional']],row.priority)+field('quantity','Quantity (blank = unknown)',row.quantity,'number','min="0" max="10000" step="any"')+field('unit','Unit / sizing (litres, pairs, etc.)',row.unit||'')+select('ownership','Ownership',[['unknown','Unknown'],['need','Need / arrange'],['owned','Owned / available']],row.ownership)+select('packed','Packed',[['false','Not packed'],['true','Packed']],String(row.packed))+note('reason','Why this item fits this site / method',row.reason)+field('sourceUrl','Source or manufacturer URL',row.sourceUrl,'url')+note('notes','Quantity basis / suitability / other notes',row.notes)+(id?'<div class="kit-wide">'+btn('remove-item','Remove this row','data-kit-id="'+esc(id)+'"')+'</div>':''),row.id);return;
   }
   if(kind==='remove-item'){kit.items=kit.items.filter(x=>x.id!==id);await commit(kit,'Item removed.');return;}
   if(kind==='suggest'){
    const a=areas.find(x=>x.id===kit.areaId)||{},suggestions=suggestedKit(kit.method,a,kit.goal,ctx.research?.sources||[]),missing=suggestions.items.filter(x=>!kit.items.some(i=>i.id===x.id));
    openDialog('Method suggestions','suggest','<p class="kit-wide">Add '+missing.length+' missing suggestions for '+esc(METHODS.find(x=>x[0]===kit.method)?.[1])+'. Existing names, quantities, ownership and notes are preserved. Remove any earlier-method equipment you no longer need.</p><ul class="kit-wide">'+missing.map(x=>'<li>'+esc(x.name)+' — '+esc(x.reason)+'</li>').join('')+'</ul>');return;
   }
   if(kind==='export'){lastExport=await ctx.exportFile('explorer-kit-'+kit.id.replace(/[^a-zA-Z0-9-]/g,'').slice(0,60)+'-'+todayAZ()+'.html',kitExport(kit,areas.find(x=>x.id===kit.areaId),state().trips?.find(x=>x.id===kit.tripId)));render();ctx.toast?.('Field kit exported for offline use.');return;}
  }catch(err){error(err.message);}
 };
 container.onsubmit=async e=>{
  const form=e.target.closest('[data-kit-form]');if(!form)return;e.preventDefault();e.stopPropagation();if(busy)return;busy=true;const button=form.querySelector('[type=submit]');button.disabled=true;
  try{
   const f=Object.fromEntries(new FormData(form)),kind=form.dataset.kitForm,id=form.dataset.kitId;
   let kit=selected()?structuredClone(selected()):null;
   if(kind==='metadata'){
    const prior=id?kits().find(k=>k.id===id):null;
    if(!prior&&kits().some(k=>k.tripId===f.tripId&&k.areaId===f.areaId&&k.method===f.method))throw Error('A kit already exists for this trip, site and method. Select it to edit.');
    const template=suggestedKit(f.method,areas.find(x=>x.id===f.areaId)||{},f.goal,ctx.research?.sources||[]);
    kit={...(prior?structuredClone(prior):{id:crypto.randomUUID(),items:template.items}),tripId:f.tripId,areaId:f.areaId,owner:f.owner,goal:f.goal,method:f.method,notes:f.notes||(!prior?template.notes:'')};
   }
   if(!kit)throw Error('Select a saved kit first.');
   if(kind==='item'){const previous=kit.items.find(x=>x.id===id);const row={...(previous||{}),id,name:f.name,priority:f.priority,quantity:optionalNumber(f.quantity),unit:f.unit,ownership:f.ownership,packed:f.packed==='true',reason:f.reason,sourceUrl:f.sourceUrl,notes:f.notes};const index=kit.items.findIndex(x=>x.id===id);if(index<0)kit.items.push(row);else kit.items[index]=row;}
   if(kind==='suggest'){const template=suggestedKit(kit.method,areas.find(x=>x.id===kit.areaId)||{},kit.goal,ctx.research?.sources||[]);for(const row of template.items)if(!kit.items.some(x=>x.id===row.id))kit.items.push(row);}
   await commit(kit);
  }catch(err){error(err.message);}finally{busy=false;if(button.isConnected)button.disabled=false;}
 };
 container.onchange=async e=>{
  if(e.target.matches('[data-kit-select]')){selectedId=e.target.value;lastExport=null;render();return;}
  if(e.target.name==='tripId'){const areaSelect=e.target.form?.elements.namedItem('areaId'),trip=state().trips?.find(x=>x.id===e.target.value);if(areaSelect&&!areaSelect.value&&trip?.areaIds?.[0])areaSelect.value=trip.areaIds[0];}
  if(e.target.name==='goal'&&e.target.form?.dataset.kitForm==='metadata'&&!e.target.form.dataset.kitId){const method=e.target.form.elements.namedItem('method');method.value=({display:'visual',lapidary:'rough',gold:'gold-pan'})[e.target.value];}
  if(e.target.matches('[data-kit-packed]')){
   const input=e.target,kit=structuredClone(selected()),row=kit.items.find(x=>x.id===input.dataset.kitPacked);if(!row)return;row.packed=input.checked;
   try{await commit(kit,input.checked?'Item marked packed.':'Item marked unpacked.');}catch(err){input.checked=!input.checked;ctx.toast?.(err.message);}
  }
 };
 render();
}
