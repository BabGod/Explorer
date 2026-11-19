import fs from 'node:fs/promises';
import {createResearchAssistant} from '../lib/ai.mjs';
import {mergeResearch} from '../public/research-data.mjs';
const read=async p=>JSON.parse(await fs.readFile(new URL(p,import.meta.url),'utf8'));
const research=mergeResearch(await read('../public/data/research.json'),await read('../public/data/research-expansion.json'));
const ai=createResearchAssistant({fetchImpl:async(u,o)=>{const r=await fetch(u,o);if(u.endsWith('/api/chat')){const data=await r.clone().json();await fs.writeFile(new URL('../outputs/local-ai-diagnostic.json',import.meta.url),JSON.stringify(data,null,2)+'\n');console.log(JSON.stringify(data));}return r;}});
try{console.log(JSON.stringify(await ai.run({areaId:'helvetia',question:'In under 120 words, does this historical Helvetia record establish collecting rights or specimen quality? What should be checked next? Cite the supplied source.',target:'azurite',goal:'display',planningProfile:{homeBase:'Tucson, AZ',maxDriveMinutes:120,vehicle:'Borrowed truck; condition and route not checked'}},research)));}catch(e){console.log(e.message);process.exitCode=1;}
