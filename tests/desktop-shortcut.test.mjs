import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
if(process.platform!=='win32')throw Error('Desktop shortcut acceptance requires Windows and PowerShell 7; this is not a skipped pass.');
const root=fileURLToPath(new URL('../',import.meta.url)),work=path.join(root,'work'),probe=path.join(root,'tests/fixtures/desktop-shortcut-probe.ps1');
await fs.mkdir(work,{recursive:true});const suite=await fs.mkdtemp(path.join(work,'desktop-shortcut-check-'));
const normalize=x=>path.resolve(x).toLowerCase();let checks=0,cases=0;
const ok=(condition,label)=>{assert.ok(condition,label);checks++;};
const equal=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);checks++;};
const parseEvents=async file=>(await fs.readFile(file,'utf8').catch(e=>{if(e.code==='ENOENT')return '';throw e;})).split(/\r?\n/).filter(Boolean).map(JSON.parse);
const startupFixture="param([switch]$NoBrowser)\n[IO.File]::WriteAllText([Environment]::GetEnvironmentVariable('EXPLORER_SHORTCUT_ARGS_AUDIT'),(@{noBrowser=[bool]$NoBrowser;root=$PSScriptRoot;arguments=@($args)}|ConvertTo-Json -Compress))\nexit 0\n";
async function fixture(name){
 const dir=path.join(suite,name+' $ & safe path');
 for(const child of ['scripts','public/icons','Desktop','Programs','Fake Chrome'])await fs.mkdir(path.join(dir,child),{recursive:true});
 for(const file of ['Open-Explorer.ps1','Install-Explorer-Shortcut.ps1'])await fs.copyFile(path.join(root,'scripts',file),path.join(dir,'scripts',file));
 await fs.writeFile(path.join(dir,'Start-Explorer.ps1'),startupFixture);
 await fs.writeFile(path.join(dir,'public/icons/explorer.ico'),Buffer.from([0,0,1,0]));
 await fs.writeFile(path.join(dir,'Fake Chrome/chrome.exe'),'fixture, never executed');
 return dir;
}
async function run(dir,operation,mode,location='Both'){
 const audit=path.join(dir,'audit-'+cases+'.jsonl'),nativeAudit=path.join(dir,'native-arguments.json');cases++;
 const target=path.join(dir,'scripts',operation==='Open'?'Open-Explorer.ps1':'Install-Explorer-Shortcut.ps1');
 const child=spawnSync('pwsh',['-NoLogo','-NoProfile','-NonInteractive','-File',probe,'-Mode',mode,'-Operation',operation,'-Target',target,'-Audit',audit,'-FixtureRoot',dir,'-Location',location],{
  encoding:'utf8',timeout:15000,maxBuffer:1_000_000,windowsHide:true,
  env:{...process.env,EXPLORER_SHORTCUT_ARGS_AUDIT:nativeAudit,PORT:'59999',EXPLORER_DATA_DIR:path.join(dir,'wrong-data'),EXPLORER_EXPORT_DIR:path.join(dir,'wrong-exports')}
 });
 ok(!child.error,operation+'/'+mode+' finishes within its bound: '+child.error);
 return {...child,events:await parseEvents(audit),nativeAudit,target};
}
function events(result,kind){return result.events.filter(x=>x.kind===kind);}
function failure(result,label,expectedText){
 ok(result.status!==0,label+' returns failure instead of success');
 ok(!result.stdout.includes('shortcuts verified')&&!result.stdout.includes('app-window launch requested'),label+' does not claim completion');
 if(expectedText)ok((result.stderr+result.stdout).includes(expectedText),label+' explains failure: '+result.stderr);
}
try {
 for(const mode of ['success','native-arguments']){
  const dir=await fixture('open-'+mode),r=await run(dir,'Open',mode);equal(r.status,0,JSON.stringify({stderr:r.stderr,events:r.events}));
  const helper=events(r,'helper-start'),chrome=events(r,'chrome-start');
  equal(helper.length,1,'one startup helper');equal(chrome.length,1,'one Chrome app-window request '+JSON.stringify({mode,stdout:r.stdout,stderr:r.stderr,events:r.events}));
  equal(helper[0].value.arguments,['-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+path.join(dir,'Start-Explorer.ps1')+'" -NoBrowser'],'quoted fixed startup file and NoBrowser');
  equal(helper[0].value.windowStyle,'Hidden','startup helper hidden');
  equal(normalize(helper[0].value.workingDirectory.replaceAll(String.fromCharCode(96)+'[','[').replaceAll(String.fromCharCode(96)+']',']')),normalize(dir),'startup cwd is relocated application');
  equal(chrome[0].value.arguments,['--app=http://127.0.0.1:48765'],'fixed loopback app URL unaffected by ambient overrides');
  equal(chrome[0].value.windowStyle,'Normal','requested Chrome interface is visible');
  equal(events(r,'health')[0].value.uri,'http://127.0.0.1:48765/api/health','health belongs to fixed local instance');
  ok(r.events.findIndex(x=>x.kind==='health')<r.events.findIndex(x=>x.kind==='chrome-start'),'health verified before Chrome');
  equal(events(r,'error-popup').length,0,'no false error on success');
  if(mode==='native-arguments'){
   const captured=JSON.parse(await fs.readFile(r.nativeAudit,'utf8'));
   equal(captured.noBrowser,true,'real hidden PowerShell subprocess receives switch');
   equal(normalize(captured.root),normalize(dir),'real native quoting preserves spaces, dollar and ampersand');
   equal(captured.arguments,[],'metacharacters never become extra commands/arguments');
  }
 }
 const openFailures=[
  ['missing-start','startup script is missing',0],
  ['missing-pwsh','PowerShell 7 could not be found',0],
  ['missing-chrome','Google Chrome is not installed',0],
  ['helper-start-error','Fixture helper start failed',1],
  ['helper-failure','startup failed (exit 11)',1],
  ['helper-timeout','startup is still pending',1],
  ['health-down','health endpoint did not respond',1],
  ['health-not-ok','not the expected Explorer workspace',1],
  ['foreign-health','not the expected Explorer workspace',1],
  ['chrome-error','Fixture Chrome launch failed',1]
 ];
 for(const [mode,message,helperCount] of openFailures){
  const dir=await fixture('open-'+mode),r=await run(dir,'Open',mode);failure(r,mode,message);
  equal(events(r,'helper-start').length,helperCount,mode+' helper boundary');
  equal(events(r,'chrome-start').length,mode==='chrome-error'?1:0,mode+' never opens Chrome before valid startup');
  equal(events(r,'error-popup').length,1,mode+' provides visible error for hidden launcher');
  ok((await fs.readFile(path.join(dir,'work/desktop-launcher-error.log'),'utf8')).includes(message),mode+' writes bounded launcher error evidence');
 }
 for(const operation of ['Open','Install']){const dir=await fixture('bracket-[path]-'+operation),r=await run(dir,operation,'success');failure(r,'bracket path','without square brackets');equal(events(r,'helper-start').length+events(r,'chrome-start').length+events(r,'link-save').length,0,'unsupported bracket path has no launch or install side effect');}
 const installDir=await fixture('install-idempotent'),first=await run(installDir,'Install','success');
 equal(first.status,0,first.stderr);
 equal(events(first,'link-save').length,2,'both user locations saved');
 equal(events(first,'helper-start').length+events(first,'chrome-start').length,0,'installer launches no app or server');
 const names=['Desktop','Programs'].map(x=>path.join(installDir,x,'Explorer Field Guide.lnk'));
 const filesBefore=await Promise.all(names.map(x=>fs.readFile(x,'utf8')));
 for(const [index,json] of filesBefore.entries()){
  const link=JSON.parse(json);equal(path.basename(link.TargetPath).toLowerCase(),'pwsh.exe','shortcut uses PowerShell7 executable');
  equal(link.Arguments,'-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "'+path.join(installDir,'scripts/Open-Explorer.ps1')+'"','shortcut uses quoted relocated entry');
  equal(normalize(link.WorkingDirectory),normalize(installDir),'shortcut app cwd');
  equal(link.IconLocation,path.join(installDir,'public/icons/explorer.ico')+',0','shortcut custom Explorer icon');
  equal(link.WindowStyle,7,'shortcut starts minimized before hidden helper');
  ok(events(first,'link-read').filter(e=>e.value===names[index]).length>=2,'each saved link reread independently');
 }
 ok(first.stdout.includes('Taskbar pinning has not been performed'),'installer distinguishes actual taskbar pin');
 await fs.writeFile(path.join(installDir,'Desktop/Unrelated.lnk'),'untouched fixture');
 const second=await run(installDir,'Install','success');equal(second.status,0,second.stderr);
 equal(await Promise.all(names.map(x=>fs.readFile(x,'utf8'))),filesBefore,'repeat install is byte-stable in COM fixture');
 equal(await fs.readFile(path.join(installDir,'Desktop/Unrelated.lnk'),'utf8'),'untouched fixture','unrelated links preserved');

 const foreignDir=await fixture('install-foreign');
 const foreignPath=path.join(foreignDir,'Programs/Explorer Field Guide.lnk');
 const foreignContents=JSON.stringify({TargetPath:'C:\\Windows\\notepad.exe',Arguments:'unrelated',WorkingDirectory:'C:\\',IconLocation:'',Description:'User existing shortcut',WindowStyle:1});
 await fs.writeFile(foreignPath,foreignContents);
 const foreign=await run(foreignDir,'Install','success');failure(foreign,'existing foreign link','unrelated shortcut already exists');
 equal(events(foreign,'link-save').length,0,'preflight catches second destination conflict before writing first');
 equal(await fs.readFile(foreignPath,'utf8'),foreignContents,'same-named unrelated link preserved');
 ok(!await fs.stat(path.join(foreignDir,'Desktop/Explorer Field Guide.lnk')).then(()=>true,()=>false),'first destination was not partially installed');

 for(const [mode,message] of [
  ['missing-icon','Required Explorer file is missing'],
  ['missing-open','Required Explorer file is missing'],
  ['missing-start','Required Explorer file is missing'],
  ['missing-pwsh','PowerShell 7 executable could not be found'],
  ['com-error','Fixture COM unavailable'],
  ['empty-folder','did not resolve'],
  ['missing-folder','folder is unavailable'],
  ['save-error','Fixture shortcut save denied'],
  ['save-missing','did not produce a file'],
  ['save-corrupt','fields did not verify']
 ]){
  const dir=await fixture('install-'+mode),r=await run(dir,'Install',mode);failure(r,mode,message);
  equal(events(r,'helper-start').length+events(r,'chrome-start').length,0,'failed install starts no app');
  if(!mode.startsWith('save-'))equal(events(r,'link-save').length,0,'preflight failure creates no shortcuts');
 }
 const previewDir=await fixture('install-preview'),preview=await run(previewDir,'Install','whatif');
 equal(preview.status,0,preview.stderr);equal(events(preview,'link-save').length,0,'WhatIf saves nothing');ok(preview.stdout.includes('Preview only'),'WhatIf is honest');
 for(const location of ['Desktop','StartMenu']){
  const dir=await fixture('install-'+location),r=await run(dir,'Install','success',location);equal(r.status,0,r.stderr);
  equal(events(r,'link-save').length,1,'single requested location only');
  equal(path.dirname(events(r,'link-save')[0].value.path),path.join(dir,location==='Desktop'?'Desktop':'Programs'),'correct current-user special folder');
 }
 // Check the test boundary itself fails with a malformed shortcut, not just absence.
 const good=JSON.parse(filesBefore[0]),valid=x=>x.Arguments===good.Arguments&&x.IconLocation===good.IconLocation&&x.WindowStyle===7;
 ok(valid(good),'shortcut-field positive control');
 ok(!valid({...good,Arguments:'-Command malicious'}),'same oracle rejects changed command');
 ok(!valid({...good,IconLocation:'missing.ico,0'}),'same oracle rejects wrong icon');
 console.log('DESKTOP_SHORTCUT_CHECKS_PASSED '+checks+' checks across '+cases+' isolated scenarios; native argument probe only, mocked COM/Chrome/server, no live shortcut or pin installed.');
} finally {
 const realSuite=await fs.realpath(suite),realWork=await fs.realpath(work);
 assert.ok(realSuite.startsWith(realWork+path.sep)&&path.basename(realSuite).startsWith('desktop-shortcut-check-'),'cleanup stays inside owned fixture directory');
 await fs.rm(realSuite,{recursive:true,force:true});
}
