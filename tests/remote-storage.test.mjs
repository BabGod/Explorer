import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {once} from 'node:events';
import {PROJECT_ROOT,protectDirectory,issuePairing,runPrivateStorageTool} from '../lib/remote-access.mjs';
import {repairRemoteAuth} from '../scripts/repair-remote-auth.mjs';
if(process.platform!=='win32')throw Error('REMOTE_STORAGE_CHECKS requires real Windows ACL and file-sharing semantics.');
const run=promisify(execFile),work=path.join(PROJECT_ROOT,'work');await fs.mkdir(work,{recursive:true});
const fixture=await fs.mkdtemp(path.join(work,'remote-check-storage-'));
const directory=path.join(fixture,'remote'),children=new Set(),servers=new Set();let checks=0;
const ok=(condition,label)=>{assert.ok(condition,label);checks++;};
const equal=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
async function rejects(fn,pattern,label){await assert.rejects(fn,pattern,label);checks++;}
const probe=path.join(fixture,'acl-probe.ps1');
const probeCode=String.raw`param([string]$Root,[ValidateSet('Seed','Audit')][string]$Mode)
$ErrorActionPreference='Stop'
$everyone=[Security.Principal.SecurityIdentifier]::new('S-1-1-0')
$users=[Security.Principal.SecurityIdentifier]::new('S-1-5-32-545')
if($Mode -eq 'Seed'){
 & icacls.exe $Root /grant '*S-1-1-0:(OI)(CI)R' | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Fixture root grant failed'}
 $child=Join-Path $Root 'tls\protected'
 & icacls.exe $child /inheritance:d /grant '*S-1-1-0:(OI)(CI)R' | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Fixture child grant failed'}
 $leaf=Join-Path $child 'leaf-key.pem'
 & icacls.exe $leaf /inheritance:d /grant '*S-1-5-32-545:R' | Out-Null
 if($LASTEXITCODE -ne 0){throw 'Fixture file grant failed'}
}
$items=@((Get-Item -LiteralPath $Root -Force)) + @(Get-ChildItem -LiteralPath $Root -Force -Recurse)
$result=foreach($item in $items){
 $acl=Get-Acl -LiteralPath $item.FullName
 [pscustomobject]@{path=$item.FullName;owner=$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value;protected=$acl.AreAccessRulesProtected;rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object{[pscustomobject]@{sid=$_.IdentityReference.Value;rights=[int]$_.FileSystemRights;type=$_.AccessControlType.ToString();inherited=$_.IsInherited}})}
}
@($result)|ConvertTo-Json -Depth 6 -Compress
`;
await fs.writeFile(probe,probeCode);
const audit=async(root=directory,mode='Audit')=>JSON.parse((await run('pwsh.exe',['-NoLogo','-NoProfile','-NonInteractive','-File',probe,'-Root',root,'-Mode',mode],{windowsHide:true,timeout:15000,maxBuffer:500000})).stdout);
function assertPrivate(rows,protectedRequired=true){for(const row of rows){ok(row.rules.length===2&&row.rules.every(r=>[row.owner,'S-1-5-18'].includes(r.sid)&&r.type==='Allow'&&r.rights===2032127),'exact owner+SYSTEM DACL: '+path.basename(row.path));if(protectedRequired)ok(row.protected&&row.rules.every(r=>!r.inherited),'explicit protected DACL: '+path.basename(row.path));}}
const config={host:'explorer.fixture.test',port:40000,devices:[{id:'owner',label:'Isolated owner',role:'owner'}]};
const pair=()=>issuePairing({directory,config,deviceId:'owner'});
const authFile=path.join(directory,'auth.json'),lockFile=path.join(directory,'.auth.lock');
let port;
async function freePort(){const server=http.createServer();server.listen(0,'127.0.0.1');await once(server,'listening');const p=server.address().port;await new Promise(r=>server.close(r));return p;}
async function holdFile(file,raw){
 const program="const fs=require('node:fs');const h=fs.openSync(process.argv[1],'wx+');fs.writeFileSync(h,process.argv[2]);process.send({ready:true});setInterval(()=>{},1000);";
 const child=spawn(process.execPath,['-e',program,file,raw],{windowsHide:true,stdio:['ignore','ignore','pipe','ipc']});children.add(child);
 await Promise.race([once(child,'message'),once(child,'exit').then(([code])=>{throw Error('Fixture holder exited early: '+code);}),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Fixture holder readiness timed out')),5000);t.unref();})]);return child;
}
async function stopChild(child){const exited=once(child,'exit');child.kill();await exited;children.delete(child);}
const repair=()=>repairRemoteAuth({directory,fixture:true,gatewayPort:port});
try{
 await protectDirectory(directory);
 await fs.mkdir(path.join(directory,'ca'));await fs.mkdir(path.join(directory,'tls/protected'),{recursive:true});
 await fs.writeFile(path.join(directory,'ca/root-key.pem'),'fixture-only encrypted-key placeholder');
 await fs.writeFile(path.join(directory,'tls/protected/leaf-key.pem'),'fixture-only leaf');
 const seeded=await audit(directory,'Seed');
 ok(seeded[0].rules.some(r=>r.sid==='S-1-1-0'),'positive control: root has actual explicit Everyone grant');
 ok(seeded.some(r=>r.path.endsWith('protected')&&r.protected&&r.rules.some(a=>a.sid==='S-1-1-0')),'positive control: protected child retains broad explicit grant');
 ok(seeded.some(r=>r.path.endsWith('leaf-key.pem')&&r.rules.some(a=>a.sid==='S-1-5-32-545')),'positive control: child has different broad principal');
 await protectDirectory(directory);assertPrivate(await audit());
 await protectDirectory(directory);assertPrivate(await audit());
 await fs.writeFile(path.join(directory,'new-private-file.txt'),'new descendant');
 const future=(await audit()).find(x=>x.path.endsWith('new-private-file.txt'));assertPrivate([future],false);
 await audit(directory,'Seed');
 await rejects(()=>runPrivateStorageTool(directory,['-MaxEntries','2']),/bounded entry count/,'bounded preflight');
 ok((await audit())[0].rules.some(r=>r.sid==='S-1-1-0'),'over-limit preflight made no partial DACL mutation');
 await rejects(()=>runPrivateStorageTool(directory,['-MaxDepth','1']),/bounded directory depth/);
 await protectDirectory(directory);
 const outside=path.join(fixture,'outside');await fs.mkdir(outside);await fs.writeFile(path.join(outside,'unchanged.txt'),'outside fixture boundary');
 const outsideBefore=await audit(outside),junction=path.join(directory,'escape');
 await fs.symlink(outside,junction,'junction');
 await rejects(()=>protectDirectory(directory),/links|reparse|physical/);
 await rejects(()=>runPrivateStorageTool(directory),/Reparse/);
 equal(await audit(outside),outsideBefore,'junction target ACLs were never changed');
 await fs.unlink(junction);
 const ancestor=path.join(fixture,'bridge');await fs.symlink(outside,ancestor,'junction');
 await rejects(()=>protectDirectory(path.join(ancestor,'must-not-exist')),/physical|reparse/);
 ok(!await fs.stat(path.join(outside,'must-not-exist')).then(()=>true,()=>false),'ancestor link rejected before mkdir outside target');
 await fs.unlink(ancestor);
 const hard=path.join(directory,'hard-linked.txt');await fs.link(path.join(outside,'unchanged.txt'),hard);
 await rejects(()=>protectDirectory(directory),/links/);
 await rejects(()=>runPrivateStorageTool(directory),/Hard-linked/);
 equal(await audit(outside),outsideBefore,'hard-link target ACLs were never changed');await fs.unlink(hard);
 await rejects(()=>protectDirectory(path.join(work,'not-a-private-target')),/restricted/);
 port=await freePort();await pair();
 ok(!await fs.stat(lockFile).then(()=>true,()=>false),'normal owned lock is released');
 ok(!(await fs.readdir(directory)).some(x=>x.includes('.prepare-')),'normal locking creates no hard-link staging artifact');
 let authBefore=await fs.readFile(authFile);
 for(const raw of ['', '{', 'null', '{"pid":0,"id":"invalid"}']){
  await fs.writeFile(lockFile,raw);
  await rejects(pair,{status:503,code:'REMOTE_REPAIR_REQUIRED'},'damaged lock fails closed with explicit repair state');
  equal(await fs.readFile(authFile),authBefore,'denied pairing preserves auth store');
  const result=await repair();equal(result.removed,['.auth.lock'],'offline repair removes only abandoned lock');
  equal(await fs.readFile(path.join(directory,result.archives[0]),'utf8'),raw,'original damaged bytes retained privately');
  equal(await fs.readFile(authFile),authBefore,'repair never resets tokens/sessions');
  ok(!await fs.stat(path.join(directory,'.auth-repair.json')).then(()=>true,()=>false),'maintenance marker cleared');
  await pair();authBefore=await fs.readFile(authFile);
 }
 const liveMetadata=JSON.stringify({pid:process.pid,id:'L'.repeat(43)});
 await fs.writeFile(lockFile,liveMetadata);
 await rejects(repair,/live owner/,'live PID owner refused even without an open descriptor');
 equal(await fs.readFile(lockFile,'utf8'),liveMetadata,'live owner lock unchanged');await fs.unlink(lockFile);
 const holder=await holdFile(lockFile,'');
 await rejects(repair,/live writer|holds.*open/,'empty live-writer descriptor is not mistaken for a crash');
 equal((await fs.stat(lockFile)).size,0,'active empty lock not deleted');
 await stopChild(holder);await repair();
 const partialHolder=await holdFile(lockFile,'{');await stopChild(partialHolder);await rejects(pair,{status:503,code:'REMOTE_REPAIR_REQUIRED'});await repair();await pair();
 const guardPath=path.join(directory,'.auth-repair.guard');await fs.unlink(guardPath);
 const guardHolder=await holdFile(guardPath,'');
 await rejects(repair,/repair|exclusive guard/,'competing OS repair guard refused');
 await stopChild(guardHolder);await repair();
 const marker=path.join(directory,'.auth-repair.json');
 await fs.writeFile(marker,JSON.stringify({pid:process.pid,id:'R'.repeat(43)}));
 await rejects(pair,{status:503,code:'REMOTE_MAINTENANCE'});
 await rejects(repair,/live repair owner/);await fs.unlink(marker);
 await fs.writeFile(marker,'');
 await rejects(pair,{status:503,code:'REMOTE_MAINTENANCE'});
 await repair();await pair();authBefore=await fs.readFile(authFile);
 const legacy=http.createServer();servers.add(legacy);legacy.listen(0,'127.0.0.1');await once(legacy,'listening');
 await fs.writeFile(lockFile,'');
 await rejects(()=>repairRemoteAuth({directory,fixture:true,gatewayPort:legacy.address().port}),/listener is still active/,'legacy/live listener refused without a gateway marker');
 equal((await fs.stat(lockFile)).size,0,'listener refusal preserves damaged lock');
 await new Promise(r=>legacy.close(r));servers.delete(legacy);await repair();
 const dead=spawn(process.execPath,['-e','process.exit(0)'],{windowsHide:true,stdio:'ignore'});await once(dead,'exit');
 await fs.writeFile(lockFile,JSON.stringify({pid:dead.pid,id:'D'.repeat(43)}));
 await rejects(pair,{status:503,code:'REMOTE_REPAIR_REQUIRED'});
 await repair();await pair();
 await fs.writeFile(lockFile,'{');
 const cli=await run(process.execPath,[path.join(PROJECT_ROOT,'scripts/repair-remote-auth.mjs'),'--fixture-directory',directory,'--fixture-port',String(port),'--repair'],{windowsHide:true,timeout:30000,maxBuffer:100000});
 equal(JSON.parse(cli.stdout).removed,['.auth.lock'],'explicit CLI repair exercises same scoped control');
 await rejects(()=>repairRemoteAuth({directory:outside,fixture:false}),/restricted|Production/);
 await rejects(()=>repairRemoteAuth({directory,fixture:true,gatewayPort:48767}),/production port/);
 equal(await fs.readFile(path.join(outside,'unchanged.txt'),'utf8'),'outside fixture boundary','unrelated bytes preserved');
 const validAuth=await fs.readFile(authFile);await fs.writeFile(authFile,'{');await rejects(pair,SyntaxError,'invalid auth store remains closed');ok(!await fs.stat(lockFile).then(()=>true,()=>false),'failed auth read releases only its own lock');equal(await fs.readFile(authFile,'utf8'),'{','repair logic never silently resets invalid auth store');await fs.writeFile(authFile,validAuth);
 assertPrivate(await audit(),false);
 console.log('REMOTE_STORAGE_CHECKS_PASSED '+checks+' checks; actual Windows DACLs/protected children, exclusive handles, live owners/listeners, scoped archival repair, no production configuration changes.');
}finally{
 for(const server of servers)await new Promise(r=>server.close(r));
 for(const child of children){const exited=once(child,'exit');child.kill();await exited;}
 const real=await fs.realpath(fixture),realWork=await fs.realpath(work);
 assert.ok(real.startsWith(realWork+path.sep)&&path.basename(real).startsWith('remote-check-'));
 await fs.rm(real,{recursive:true,force:true});
}
