import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {startServer} from '../server.mjs';
import {defaultState} from '../lib/validation.mjs';
import {completeness,newClaim} from '../public/claims-domain.mjs';

export async function runClaimsImportRegression() {
  const project=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const work=path.join(project,'work');await fs.mkdir(work,{recursive:true});
  const fixture=await fs.mkdtemp(path.join(work,'claims-import-'));
  let app,assertions=0;
  const eq=(a,b)=>{assert.deepEqual(a,b);assertions++;};
  try {
    app=await startServer({port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports'),publicPath:path.join(project,'public')});
    const base=app.url;
    const importState=async(state,revision)=>fetch(base+'/api/import',{method:'POST',headers:{'Content-Type':'application/json','Origin':base,'If-Match':String(revision)},body:JSON.stringify({state})});
    const claim=newClaim('import-fixture','2026-11-18');claim.name='Isolated import fixture';
    claim.land.evidence='Preserve this dated evidence';claim.filing.countyRoute='Preserve this route';claim.location.legalDescription='Preserve this description';
    let input=defaultState();input.claims=[claim,{id:'legacy-partial'}];
    let response=await importState(input,0);eq(response.status,200);
    const baseline=await response.json();eq(baseline.revision,1);
    const stateFile=path.join(fixture,'data','state.json'),backups=path.join(fixture,'data','backups');
    const beforeDisk=await fs.readFile(stateFile,'utf8'),beforeBackups=await fs.readdir(backups);
    const paths=[['land','evidence'],['filing','countyRoute'],['location','legalDescription'],['review','exportedName'],['review','packetSha256']];
    for(const [group,key] of paths){
      const malformed=structuredClone(baseline);malformed.claims[0][group][key]=42;
      response=await importState(malformed,baseline.revision);eq(response.status,422);
      const error=await response.json();assert.match(error.error,/must be text/);assertions++;
      eq(await (await fetch(base+'/api/state')).json(),baseline);
      eq(await fs.readFile(stateFile,'utf8'),beforeDisk);
      eq(await fs.readdir(backups),beforeBackups);
    }
    // Positive import after the failures proves the route still accepts an incomplete, valid legacy draft.
    const partial=structuredClone(baseline);partial.claims=[{id:'legacy-partial',name:'Partial',land:{evidence:null},filing:{countyRoute:null},location:{legalDescription:null}}];
    response=await importState(partial,baseline.revision);eq(response.status,200);
    const accepted=await response.json();eq(accepted.revision,2);eq(accepted.claims,partial.claims);
    assert.doesNotThrow(()=>completeness(accepted.claims[0],null,'2026-11-18'));assertions++;
    await app.close();app=null;
    app=await startServer({port:0,dataPath:path.join(fixture,'data'),exportPath:path.join(fixture,'exports'),publicPath:path.join(project,'public')});
    eq(await (await fetch(app.url+'/api/state')).json(),accepted);
    console.log('CLAIMS_IMPORT_CHECKS_PASSED '+assertions+' assertions; invalid imports preserved state, revision, disk bytes and backups; valid partial import survived restart.');
    return assertions;
  } finally {
    if(app)await app.close();
    const resolved=await fs.realpath(fixture),realWork=await fs.realpath(work);
    if(!resolved.startsWith(realWork+path.sep)||!path.basename(resolved).startsWith('claims-import-'))throw new Error('Refusing unsafe fixture cleanup.');
    await fs.rm(resolved,{recursive:true,force:true});
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)await runClaimsImportRegression();
