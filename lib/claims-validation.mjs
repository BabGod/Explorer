const text=(v,label,max=10000)=>{
  if(v!==undefined&&v!==null&&(typeof v!=='string'||v.length>max))throw new Error(label+' must be text of at most '+max+' characters.');
};
const texts=(value,label,keys,max=10000)=>{for(const key of keys)text(value[key],label+'.'+key,max);};
const obj=(v,label)=>{if(!v||typeof v!=='object'||Array.isArray(v))throw new Error(label+' must be an object.');};
const date=(v,label)=>{
  if(v===undefined||v===null||v==='')return;
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T12:00:00Z'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)throw new Error(label+' must be a real YYYY-MM-DD date.');
};
const number=(v,label,min,max)=>{
  if(v===undefined||v===null||v==='')return;
  if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)throw new Error(label+' is outside its allowed numeric range.');
};
const bool=(v,label)=>{if(v!==undefined&&typeof v!=='boolean')throw new Error(label+' must be true or false.');};
const list=(v,label,max)=>{if(!Array.isArray(v)||v.length>max)throw new Error(label+' must be a bounded list.');};
const choice=(v,label,allowed)=>{if(v!==undefined&&!allowed.includes(v))throw new Error(label+' has an unsupported value.');};
const url=(v,label)=>{
  text(v,label,2000);if(!v)return;
  try{if(!['http:','https:'].includes(new URL(v).protocol))throw 0;}catch{throw new Error(label+' must be an http or https URL.');}
};
const sourceIds=(value,label)=>{
  if(value===undefined)return;list(value,label,200);
  for(const id of value)text(id,label+' entry',160);
};
function validateSnapshot(snapshot) {
  obj(snapshot,'Rule snapshot');date(snapshot.verifiedOn,'Rule snapshot verification date');
  if(snapshot.sources!==undefined){
    list(snapshot.sources,'Snapshot sources',200);
    for(const source of snapshot.sources){
      obj(source,'Snapshot source');text(source.id,'Snapshot source id',160);
      text(source.title,'Snapshot source title',1000);url(source.url,'Snapshot source URL');
      date(source.checkedOn,'Snapshot source check date');texts(source,'Snapshot source',['notes','sections']);
    }
  }
  if(snapshot.rules!==undefined){
    obj(snapshot.rules,'Snapshot rules');
    for(const name of ['countyRecording','federalRecording','monuments','annualMaintenance','annualDocuments','dimensions']){
      const rule=snapshot.rules[name];if(rule===undefined)continue;
      obj(rule,'Snapshot rule '+name);sourceIds(rule.sourceIds,'Snapshot rule sources');
      for(const key of ['days','month','day','lodeLength','lodeWidth','placerPerLocator','placerMax'])number(rule[key],'Snapshot rule '+key,0,100000);
    }
  }
  if(snapshot.fees!==undefined){
    obj(snapshot.fees,'Snapshot fees');sourceIds(snapshot.fees.sourceIds,'Snapshot fee sources');
    for(const key of ['processing','location','maintenance','placerUnitAcres','countyStandard','annualDocument'])number(snapshot.fees[key],'Snapshot fee '+key,0,1e9);
    bool(snapshot.fees.requiresReconfirmation,'Fee reconfirmation');
  }
}
export function validateClaims(claims) {
  list(claims,'Claims',2000);const ids=new Set();
  for(const c of claims) {
    obj(c,'Claim');text(c.id,'Claim id',160);
    if(!c.id||ids.has(c.id))throw new Error('Each claim needs a unique id.');ids.add(c.id);
    texts(c,'Claim',['name','owner','mineral','county','areaId'],500);
    text(c.notes,'Claim notes');texts(c,'Claim',['createdAt','updatedAt'],100);
    text(c.calendarExportName,'Calendar export filename',220);
    date(c.locationDate,'Location date');number(c.acres,'Claim acreage',0,1e7);bool(c.archived,'Archived');
    choice(c.type,'Claim type',['unselected','lode','placer','millsite','tunnel']);
    if(c.claimants!==undefined){
      list(c.claimants,'Claimants',100);
      for(const p of c.claimants){
        obj(p,'Claimant');texts(p,'Claimant',['name','address','contact','eligibilityEvidence']);
        choice(p.eligibility,'Eligibility',['unverified','citizen','declared-intent','us-entity','other-review']);
      }
    }
    if(c.discovery!==undefined){
      obj(c.discovery,'Discovery');date(c.discovery.reviewedOn,'Discovery review date');
      text(c.discovery.evidence,'Discovery evidence');
      choice(c.discovery.classification,'Material classification',['unknown','locatable','saleable','leasable','specialist']);
    }
    if(c.filing!==undefined){
      const f=c.filing;obj(f,'Filing review');
      texts(f,'Filing',['countyRoute','blmRoute','signatureReview','annualEvidence']);
      date(f.plannedDate,'Planned filing date');date(f.feeConfirmedOn,'Fee confirmation date');
      number(f.assessmentStartYear,'Assessment start year',2024,2100);number(f.relatedClaimCount,'Related-party claims count',0,100000);
      if(f.assessmentStartYear!==undefined&&f.assessmentStartYear!==null&&!Number.isInteger(f.assessmentStartYear))throw new Error('Assessment start year must be a whole year.');
      if(f.relatedClaimCount!==undefined&&f.relatedClaimCount!==null&&!Number.isInteger(f.relatedClaimCount))throw new Error('Related-party claim count must be a whole number.');
      choice(f.annualMode,'Annual mode',['unreviewed','paid','small_miner','special']);
      bool(f.waiverReview,'Waiver review');bool(f.transitionWaiver,'Transition waiver');
      if(f.waiverReview&&Number.isInteger(f.assessmentStartYear)&&c.locationDate&&f.assessmentStartYear+'-09-01'<=c.locationDate)throw new Error('Initial maintenance cannot be waived; review the next assessment year.');
      if(f.waiverReview&&(!f.annualEvidence?.trim()||!Number.isInteger(f.relatedClaimCount)||f.relatedClaimCount>10))throw new Error('Reviewed small-miner waiver needs evidence and a nationwide related-party count of 10 or fewer.');
    }
    if(c.land!==undefined){
      obj(c.land,'Land review');texts(c.land,'Land',['surfaceOwner','mineralEstate','evidence','existingClaims','withdrawals']);
      choice(c.land.branch,'Land branch',['unknown','federal_public_domain','federal_acquired','srha','other_split_estate','arizona_state_trust','tribal_private_restricted','saleable_or_leasable']);
      date(c.land.checkedOn,'Land checked date');url(c.land.sourceUrl,'Land source URL');
      choice(c.land.entryStatus,'Mineral entry status',['unknown','reviewed-open','closed','conflict']);
    }
    if(c.location!==undefined){
      const l=c.location;obj(l,'Location');
      texts(l,'Location',['township','range','section','meridian','legalDescription','datum','boundaryNotes','mapEvidence','course','tie','monumentType']);
      for(const key of ['accuracyMeters','lengthFeet','widthFeet','toEndOneFeet','toEndTwoFeet'])number(l[key],key,0,1e9);
      if(l.corners!==undefined){
        list(l.corners,'Corners',200);
        for(const p of l.corners){
          obj(p,'Corner');text(p.label,'Corner label',160);number(p.lat,'Corner latitude',-90,90);number(p.lon,'Corner longitude',-180,180);
          if(p.lat===null||p.lon===null||p.lat===''||p.lon===''||p.lat===undefined||p.lon===undefined)throw new Error('Each corner needs latitude and longitude.');
          text(p.notes,'Corner notes');
        }
      }
    }
    for(const kind of ['fieldTasks','annualTasks'])if(c[kind]!==undefined){
      list(c[kind],kind,500);const taskIds=new Set();
      for(const t of c[kind]){
        obj(t,'Task');text(t.id,'Task id',160);
        if(!t.id||taskIds.has(t.id))throw new Error('Task ids must be unique.');taskIds.add(t.id);
        text(t.title,'Task title',1000);date(t.date,'Task date');bool(t.done,'Task done');text(t.evidence,'Task evidence');
        if(t.done&&(!t.date||!t.evidence?.trim()))throw new Error('Completed tasks need a date and evidence.');
      }
    }
    if(c.review!==undefined){
      obj(c.review,'Review');bool(c.review.confirmed,'Review confirmation');date(c.review.date,'Review date');
      text(c.review.reviewer,'Reviewer',500);text(c.review.notes,'Review notes');
      text(c.review.packetSha256,'Reviewed packet hash',64);text(c.review.exportedName,'Reviewed export filename',220);
      text(c.review.exportFormat,'Reviewed export format',20);
      if(c.review.packetSha256&&!/^[a-f0-9]{64}$/i.test(c.review.packetSha256))throw new Error('Reviewed packet hash must be a SHA-256 hexadecimal digest.');
      if(c.review.exportFormat&&!['html','json'].includes(c.review.exportFormat))throw new Error('Reviewed export format must be html or json.');
      if(c.review.confirmed&&(!c.review.date||!c.review.reviewer?.trim()))throw new Error('A confirmed review needs reviewer and date.');
    }
    if(c.receipts!==undefined){
      obj(c.receipts,'Receipts');
      for(const channel of ['county','blm'])if(c.receipts[channel]!==undefined){
        const r=c.receipts[channel];obj(r,channel+' receipt');
        choice(r.status,'Agency receipt status',['not_started','draft','submitted_pending','recorded','rejected','needs_correction','withdrawn']);
        text(r.identifier,'Receipt identifier',500);number(r.paymentAmount,'Actual payment amount',0,1e9);
        date(r.paymentDate,'Payment date');text(r.paymentReference,'Payment reference',500);
        date(r.recordedDate,'Receipt date');url(r.receiptUrl,'Receipt URL');text(r.notes,'Receipt notes');bool(r.confirmed,'Receipt confirmation');
        if(r.confirmed&&r.status!=='recorded')throw new Error('Only an actually recorded agency status can confirm a receipt.');
        if(r.confirmed&&(!r.identifier?.trim()||!r.recordedDate||!(r.receiptUrl?.trim()||r.notes?.trim())))throw new Error('Confirmed '+channel+' receipts need an identifier, date and evidence.');
      }
    }
    if(c.audit!==undefined){
      list(c.audit,'Audit events',10000);
      for(const a of c.audit){obj(a,'Audit event');text(a.date,'Audit date',100);text(a.action,'Audit action',2000);}
    }
    if(c.ruleSnapshot!==undefined&&c.ruleSnapshot!==null)validateSnapshot(c.ruleSnapshot);
  }
  return claims;
}
