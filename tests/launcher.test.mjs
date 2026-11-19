import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),work=path.join(root,'work');
await fs.mkdir(work,{recursive:true});const fixture=await fs.mkdtemp(path.join(work,'launcher-check-'));
let checks=0;const ok=(x,m)=>{assert.ok(x,m);checks++;};
const ps=process.platform==='win32'?'pwsh':null;
try{
 await fs.mkdir(path.join(fixture,'scripts'));
 await fs.copyFile(path.join(root,'scripts/start-local.mjs'),path.join(fixture,'scripts/start-local.mjs'));
 await fs.writeFile(path.join(fixture,'server.mjs'),"export async function startServer(options){console.log('OPTIONS '+JSON.stringify(options));return {url:'http://127.0.0.1:48765',store:{dataPath:options.dataPath},exportPath:options.exportPath,close:async()=>{}};}");
 const env={...process.env,PORT:'59999',EXPLORER_DATA_DIR:path.join(fixture,'WRONG-data'),EXPLORER_EXPORT_DIR:path.join(fixture,'WRONG-exports')};
 const child=spawnSync(process.execPath,[path.join(fixture,'scripts/start-local.mjs')],{env,encoding:'utf8',timeout:10000});assert.equal(child.status,0,child.stderr);checks++;
 const config=JSON.parse(child.stdout.split('\n').find(x=>x.startsWith('OPTIONS ')).slice(8));
 const valid=o=>o.port===48765&&o.dataPath===path.join(fixture,'data')&&o.exportPath===path.join(fixture,'exports');
 ok(valid(config),'production entry ignores ambient test overrides');
 ok(!valid({port:59999,dataPath:env.EXPLORER_DATA_DIR,exportPath:env.EXPLORER_EXPORT_DIR}),'negative redirected config is rejected by the same oracle');
 if(!ps)throw Error('Launcher acceptance requires the configured Windows PowerShell7 runtime');
 const probe=path.join(root,'tests/fixtures/launcher-probe.ps1');
 for(const mode of ['ownfailed','reused','foreign','stopdrain','stopheld','stopforeign']){
  const audit=path.join(fixture,mode+'.jsonl'),target=path.join(root,mode.startsWith('stop')?'Stop-Explorer.ps1':'Start-Explorer.ps1');
  const result=spawnSync(ps,['-NoLogo','-NoProfile','-NonInteractive','-File',probe,'-Mode',mode,'-Target',target,'-Audit',audit],{encoding:'utf8',timeout:15000,env});
  const events=(await fs.readFile(audit,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;})).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
  ok(!result.error,mode+' process completed: '+result.error);
  const starts=events.filter(e=>e.kind==='start'),stops=events.filter(e=>e.kind==='stop-child'),requests=events.filter(e=>e.kind==='stop-request');
  if(mode==='ownfailed'){ok(result.status!==0,'failed startup is an error');ok(starts.length===1&&starts[0].value.arguments[0]==='scripts/start-local.mjs'&&starts[0].value.windowStyle==='Hidden','launcher selects fixed entry and hidden child: '+result.stderr);ok(stops.length===1&&stops[0].value===424242,'only own failed child is cleaned');}
  if(mode==='reused'){ok(result.status!==0&&starts.length===1&&stops.length===0,'changed PID identity cannot be terminated');}
  if(mode==='foreign'){ok(result.status!==0&&starts.length===0&&stops.length===0,'foreign export path rejected before launch');}
  if(mode==='stopdrain'){ok(result.status===0,result.stderr);ok(events.filter(e=>e.kind==='poll').length>=3&&requests.length===1,'Stop waits for writer release after listener disappears');ok(result.stdout.includes('writer lock was released'),'clean stop means drained writer');}
  if(mode==='stopheld'){ok(result.status!==0&&requests.length===1&&stops.length===0,'pending writer produces error without forced stop');ok(result.stderr.includes('shutdown is still pending'),'pending shutdown remains truthful');}
  if(mode==='stopforeign'){ok(result.status!==0&&requests.length===0&&stops.length===0,'foreign exports cannot be stopped');}
 }
 console.log('LAUNCHER_CHECKS_PASSED '+checks+' checks; isolated child option capture and PowerShell lifecycle controls; no live app/model/data changes.');
}finally{
 const real=await fs.realpath(fixture);assert.ok(real.startsWith((await fs.realpath(work))+path.sep)&&path.basename(real).startsWith('launcher-check-'));
 await fs.rm(real,{recursive:true,force:true});
}
