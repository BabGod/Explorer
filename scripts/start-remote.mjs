import {startRemoteGateway} from '../lib/remote-access.mjs';
try{
 const gateway=await startRemoteGateway();
 console.log('Explorer private HTTPS: '+gateway.origin+' (requires enrolled phones and trusted certificate)');
 let closing=false;for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{if(closing)return;closing=true;try{await gateway.close();process.exit(0);}catch{process.exit(1);}});
}catch(e){console.error('Remote access did not start: '+e.message);process.exitCode=1;}

