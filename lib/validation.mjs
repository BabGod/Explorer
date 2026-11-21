import {validateFieldPreparationState} from '../public/cyberdeck-domain.mjs';
import {validateClaims} from './claims-validation.mjs';
import {validateOpportunityState} from '../public/opportunity-domain.mjs';
export class AppError extends Error {
  constructor(message, status = 400) { super(message); this.name = 'AppError'; this.status = status; }
}
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);
const collections = ['trips', 'finds', 'transactions', 'logs', 'feedback'];
const own = (v, k) => Object.prototype.hasOwnProperty.call(v, k);
const fail = message => { throw new AppError(message, 422); };
const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
function bounded(value, path = 'state', depth = 0) {
  if (depth > 10) fail(path + ' is nested too deeply.');
  if (value === null || typeof value === 'boolean') return;
  if (typeof value === 'number') { if (!Number.isFinite(value)) fail(path + ' must be finite.'); return; }
  if (typeof value === 'string') {
    const max = path.endsWith('.photo') ? 3_000_000 : 30_000;
    if (value.length > max) fail(path + ' exceeds the size limit.');
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 10_000) fail(path + ' has too many entries.');
    value.forEach((entry, i) => bounded(entry, path + '[' + i + ']', depth + 1)); return;
  }
  if (!plain(value)) fail(path + ' must contain JSON values.');
  const entries = Object.entries(value);
  if (entries.length > 100) fail(path + ' has too many properties.');
  for (const [key, entry] of entries) {
    if (forbidden.has(key) || key.length > 100) fail('Unsupported property in ' + path + '.');
    bounded(entry, path + '.' + key, depth + 1);
  }
}
function text(value, path, required = false, max = 500) {
  if (value === undefined || value === null || value === '') { if (required) fail(path + ' is required.'); return; }
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) fail(path + ' must be text of at most ' + max + ' characters.');
}
function number(value, path, min, max, required = false) {
  if (value === undefined || value === null || value === '') { if (required) fail(path + ' is required.'); return; }
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) fail(path + ' must be between ' + min + ' and ' + max + '.');
}
function date(value, path, required = false) {
  if (value === undefined || value === null || value === '') { if (required) fail(path + ' is required.'); return; }
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(path + ' must be YYYY-MM-DD.');
  const d = new Date(value + 'T12:00:00Z');
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== value) fail(path + ' must be a real calendar date.');
}
function choice(value, path, choices, required = false) {
  if (value === undefined || value === null || value === '') { if (required) fail(path + ' is required.'); return; }
  if (!choices.includes(value)) fail(path + ' has an unsupported value.');
}
function id(value, path, required = false) { text(value, path, required, 160); }
function validateGroundedAnswer(run){
 if(run.answerVersion===undefined&&run.answerMode===undefined)return;
 if(run.answerVersion!==2||run.answerMode!=='record-grounded'||run.provider!=='ollama-local')fail('Unsupported structured research answer provenance.');
 choice(run.answerability,'Research answerability',['supported-records','not-established','outside-scope'],true);text(run.scopeNote,'Research scope note',true,2000);
 const intents=['evidence','dates','access','quality','economics','location','method','next_steps','outside_scope'],uncertainties=['current_rights','commercial_rights','route','quality','recoverability','profit','exact_location','detector_suitability'];
 const list=(items,label,allowed,max,min=0)=>{if(!Array.isArray(items)||items.length<min||items.length>max||new Set(items).size!==items.length||items.some(x=>typeof x!=='string'||!allowed.includes(x)))fail(label+' must contain supported unique values.');};
 list(run.focus,'Research focus',intents,9,1);list(run.unknowns,'Research unknowns',uncertainties,8);
 if(!Array.isArray(run.evidence)||run.evidence.length>6)fail('Research evidence must be a bounded list.');
 const ids=new Set();for(const r of run.evidence){
  if(!plain(r))fail('Research evidence must contain objects.');id(r.recordId,'Evidence record ID',true);if(ids.has(r.recordId))fail('Duplicate research evidence record.');ids.add(r.recordId);id(r.sourceId,'Evidence source ID',true);
  text(r.title,'Evidence title',true,300);text(r.sourceTitle,'Evidence source title',true,500);text(r.historicalFact,'Stored evidence summary',true,5000);text(r.reviewLimits,'Evidence review limits',false,1500);text(r.locator,'Evidence locator',false,500);text(r.publicationDate,'Evidence publication date',false,40);text(r.url,'Evidence source URL',true,2000);
  let url;try{url=new URL(r.url);}catch{fail('Evidence source URL must be an absolute web URL.');}if(!['http:','https:'].includes(url.protocol)||url.username||url.password)fail('Evidence source URL must be a web URL without credentials.');
  if(!Array.isArray(r.events)||r.events.length>11)fail('Evidence events must be a bounded list.');for(const ev of r.events){if(!plain(ev))fail('Evidence event must be an object.');text(ev.kind,'Evidence event kind',true,60);if(ev.date!==null)text(ev.date,'Evidence event date',true,40);}
 }
 if(run.answerability==='outside-scope'&&run.evidence.length!==0)fail('An outside-scope answer cannot claim record evidence.');
 if(!Array.isArray(run.nextChecks)||!run.nextChecks.length||run.nextChecks.length>8)fail('Research next checks must be a bounded nonempty list.');for(const c of run.nextChecks){if(!plain(c))fail('Research next check must be an object.');id(c.id,'Research check ID',true);text(c.title,'Research check title',true,300);text(c.action,'Research check action',true,2000);}
 if(run.selection!==undefined){if(!plain(run.selection))fail('Research selection must be an object.');if(!Array.isArray(run.selection.recordIds)||run.selection.recordIds.length>6||run.selection.recordIds.some(x=>typeof x!=='string'||x.length>160))fail('Research selection record IDs are invalid.');list(run.selection.intents,'Research selected intents',intents,4,1);if(!Array.isArray(run.selection.checkIds)||run.selection.checkIds.length>4||run.selection.checkIds.some(x=>typeof x!=='string'||x.length>160))fail('Research selected checks are invalid.');}
}
export function defaultState() {
  return {
    schemaVersion: 1, revision: 0,
    settings: {homeBase: 'Tucson, AZ', maxDriveMinutes: 120, vehicle: 'Borrowed truck; capability unconfirmed', camping: 'Unspecified', budget: null, detector: 'Unspecified', preference: 'Unspecified'},
    trips: [], finds: [], transactions: [], logs: [], feedback: [], claims: [], comparables: [], opportunityScenarios: [], futureTrips: []
  };
}
export function validateState(input) {
  if (!plain(input)) fail('Backup must be a JSON object.');
  bounded(input);
  try { if(input.claims!==undefined)validateClaims(input.claims); validateOpportunityState(input); validateFieldPreparationState(input); }catch(error){fail(error.message);}
  if(input.futureTrips!==undefined){if(!Array.isArray(input.futureTrips))fail("Future trips must be a list.");const ids=new Set();for(const row of input.futureTrips){if(!plain(row)||typeof row.id!=="string"||!row.id||ids.has(row.id)||typeof row.name!=="string"||!row.name.trim())fail("Each future trip needs a unique id and name.");ids.add(row.id);}}
  if (input.schemaVersion !== 1) fail('Unsupported schema version. Expected 1.');
  if (!Number.isSafeInteger(input.revision) || input.revision < 0) fail('Revision must be a non-negative integer.');
  if (!plain(input.settings)) fail('Settings must be an object.');
  if(own(input.settings,'costsComplete')&&typeof input.settings.costsComplete!=='boolean')fail('settings.costsComplete must be true or false.');
  number(input.settings.maxDriveMinutes, 'settings.maxDriveMinutes', 1, 1440);
  number(input.settings.budget, 'settings.budget', 0, 1_000_000_000);
  for(const key of ['homeBase','vehicle','camping','detector','preference','walking','ownerName','companionName','target','materialGoal'])text(input.settings[key], 'settings.'+key, false);
  for (const name of collections) {
    if (!Array.isArray(input[name])) fail(name + ' must be an array.');
    const ids = new Set();
    input[name].forEach((row, i) => {
      const path = name + '[' + i + ']';
      if (!plain(row)) fail(path + ' must be an object.');
      id(row.id, path + '.id', true);
      if (ids.has(row.id)) fail('Duplicate id in ' + name + '.');
      ids.add(row.id);
      date(row.date, path + '.date', name === 'transactions');
      id(row.areaId, path + '.areaId'); id(row.tripId, path + '.tripId'); id(row.findId, path + '.findId');
      if (name === 'trips') {
        text(row.title, path + '.title', true);
        date(row.endDate, path + '.endDate');
        if (row.date && row.endDate && row.endDate < row.date) fail('Trip end date cannot precede its start date.');
        choice(row.workflow, path + '.workflow', ['specimen', 'gold']);
        choice(row.status, path + '.status', ['draft', 'ready', 'completed']);
        number(row.budget, path + '.budget', 0, 1_000_000_000);
        if (true) {
          if (!Array.isArray(row.areaIds) || row.areaIds.length > 100) fail(path + '.areaIds must be a list of at most 100 ids.');
          row.areaIds.forEach(value => id(value, path + '.areaIds', true));
        }
        for(const key of ['accessCheck','routeCheck','vehicle','lodging','detector','target','materialGoal'])text(row[key],path+'.'+key,false,10000);
        for(const key of ['siteDescription','activityPermission','stopConditions'])text(row[key],path+'.'+key,false,10000);
        choice(row.plannedActivity,path+'.plannedActivity',['surface-observation','surface-collection','hand-excavation','other']);
        if(row.status==='ready'&&(!row.date||!row.accessCheck?.trim()||!row.routeCheck?.trim()))fail('Ready trips need a date and actual access and route evidence.');
        if(row.status==='ready'&&row.plannedActivity==='hand-excavation'&&['siteDescription','activityPermission','stopConditions'].some(key=>!row[key]?.trim()))fail('Ready excavation plans need an exact search footprint, activity-specific permission and stop conditions.');
        if (own(row, 'checklist') && !plain(row.checklist)) fail(path + '.checklist must be an object.');
      }
      if (name === 'finds') {
        text(row.name, path + '.name', true);
        for(const key of ['mineral','quality','permission','provenance'])text(row[key],path+'.'+key,false,10000);
        number(row.latitude, path + '.latitude', -90, 90);
        number(row.longitude, path + '.longitude', -180, 180);
        number(row.weight, path + '.weight', 0, 1_000_000_000);
        choice(row.status, path + '.status', ['kept', 'listed', 'sold']);
        if (row.photo !== undefined && row.photo !== null && row.photo !== '' && (typeof row.photo !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(row.photo))) fail(path + '.photo must be an embedded PNG, JPEG or WebP image.');
      }
      if (name === 'transactions') {
        choice(row.type, path + '.type', ['expense', 'revenue'], true);
        number(row.amount, path + '.amount', 0, 1_000_000_000, true);
      }
      if (name === 'logs') {
        number(row.hours, path + '.hours', 0, 1000, true);
        choice(row.outcome, path + '.outcome', ['find', 'no-find', 'recon'], true);
      }
      if (name === 'feedback') choice(row.rating, path + '.rating', ['useful', 'uncertain', 'not-useful'], true);
    });
  }

  if(input.aiRuns!==undefined){
    if(!Array.isArray(input.aiRuns)||input.aiRuns.length>20)fail('AI drafts must be a list of at most 20 results.');
    const ids=new Set();for(const run of input.aiRuns){
      if(!plain(run))fail('AI draft must be an object.');validateGroundedAnswer(run);id(run.id,'AI draft id',true);if(ids.has(run.id))fail('Duplicate AI draft id.');ids.add(run.id);
      text(run.text,'AI draft text',true,30000);text(run.generatedAt,'AI draft timestamp',false,100);id(run.areaId,'AI locality id',true);
      for(const key of ['model','status','question'])text(run[key],'AI '+key,false,3000);
      if(run.searched!==undefined&&typeof run.searched!=='boolean')fail('AI search status must be true or false.');
      for(const key of ['citations','knownSources']){if(!Array.isArray(run[key])||run[key].length>500)fail('AI '+key+' must be a bounded list.');for(const c of run[key]){
        if(!plain(c))fail('AI source reference must be an object.');text(c.url,'AI source URL',true,2000);text(c.title,'AI source title',false,1000);
        if(key==='citations'){number(c.start,'Citation start',0,run.text.length,true);number(c.end,'Citation end',0,run.text.length,true);if(!Number.isInteger(c.start)||!Number.isInteger(c.end)||c.end<=c.start)fail('Citation offsets are invalid.');}else id(c.id,'Known source id',true);
      }}
    }
  }

  if (Buffer.byteLength(JSON.stringify(input)) > 18_000_000) fail('State exceeds the 18 MB limit; export photos and reduce embedded image sizes.');
  return structuredClone(input);
}
