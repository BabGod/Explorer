import {spawnSync} from 'node:child_process';
const suites=['storage','launcher','desktop-shortcut','mobile','remote-access','remote-storage','remote-integration','research','map','domain','claims','research-answer','ai','opportunities','cyberdeck','integration','expansion','controller'];
for(const name of suites){
 const result=spawnSync(process.execPath,['tests/'+name+'.test.mjs'],{stdio:'inherit',cwd:new URL('..',import.meta.url),env:process.env});
 if(result.status!==0)process.exit(result.status||1);
}
console.log('ALL_ISOLATED_SUITES_PASSED: '+suites.length+' suites; browser/device/live API checks are separate.');
