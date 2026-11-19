// The saved desktop launcher always uses this workspace, regardless of ambient test variables.
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startServer} from '../server.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
try{
 const app=await startServer({port:48765,dataPath:path.join(root,'data'),exportPath:path.join(root,'exports')});
 console.log('Explorer local preview: '+app.url);
 console.log('Data: '+app.store.dataPath);
 console.log('Exports: '+app.exportPath);
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>app.close().then(()=>process.exit(0),()=>process.exit(1)));
}catch(error){console.error('Explorer could not start: '+error.message);process.exitCode=1;}
