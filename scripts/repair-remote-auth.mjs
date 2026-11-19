import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {PROJECT_ROOT,REMOTE_ROOT,runPrivateStorageTool,validatePrivateStoragePath} from '../lib/remote-access.mjs';

export async function repairRemoteAuth({directory=REMOTE_ROOT,fixture=false,gatewayPort=48767}={}){
 if(process.platform!=='win32')throw Error('Scoped offline lock repair currently requires Windows PowerShell 7.');
 const resolved=await validatePrivateStoragePath(directory,{create:false});
 const work=path.join(PROJECT_ROOT,'work'),relative=path.relative(work,resolved);
 if(fixture){
  if(relative.startsWith('..')||path.isAbsolute(relative)||!relative.split(path.sep)[0].startsWith('remote-check-')||!Number.isInteger(gatewayPort)||gatewayPort<1||gatewayPort>65535||[48765,48766,48767].includes(gatewayPort))throw Error('Fixture repair must use an isolated remote-check directory and non-production port.');
 }else if(resolved!==path.resolve(REMOTE_ROOT)||gatewayPort!==48767)throw Error('Production repair is restricted to this project remote directory and fixed gateway port.');
 return runPrivateStorageTool(resolved,['-Mode','Repair','-GatewayPort',String(gatewayPort)]);
}
async function main(){
 const args=process.argv.slice(2);
 if(!args.length||args.includes('--help')){
  console.log('Offline Explorer auth-lock repair (Windows only)\nStop the private gateway normally, then run: node scripts/repair-remote-auth.mjs --repair\nRefuses live gateway/writer owners, open lock handles, active gateway listeners and concurrent repair. Archives only abandoned lock metadata under private remote/; never resets auth.json, pairing/session credentials or authorization.\nA crashed repair marker can be recovered only while its OS guard and owner are inactive. No process is stopped and no service is started.\nIsolated test option: --fixture-directory PATH --fixture-port EPHEMERAL_PORT --repair');return;
 }
 let fixtureDirectory,fixturePort,requested=false;
 for(let i=0;i<args.length;i++){
  if(args[i]==='--repair'){if(requested)throw Error('Duplicate repair flag.');requested=true;}
  else if(args[i]==='--fixture-directory'&&!fixtureDirectory&&args[i+1])fixtureDirectory=args[++i];
  else if(args[i]==='--fixture-port'&&fixturePort===undefined&&args[i+1])fixturePort=Number(args[++i]);
  else throw Error('Unknown or incomplete option. Use --help.');
 }
 if(!requested)throw Error('Explicit --repair is required. Use --help.');
 if((fixtureDirectory===undefined)!==(fixturePort===undefined))throw Error('Both isolated fixture options are required together.');
 const result=await repairRemoteAuth(fixtureDirectory?{directory:fixtureDirectory,fixture:true,gatewayPort:fixturePort}:{});
 console.log(JSON.stringify(result));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(e=>{console.error('Remote lock repair stopped: '+e.message);process.exitCode=1;});
