import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const root=process.cwd();
const list=spawnSync('git',['ls-files','--cached','-z'],{encoding:'utf8',cwd:root});assert.equal(list.status,0,'Git tracked-source listing');
const files=list.stdout.split('\0').filter(Boolean);assert.ok(files.length>20,'Source tree must be staged before publication audit');
const forbidden=/(^|\/)(?:data|exports|work|outputs|remote|\.unlazy|node_modules)\/|(^|\/)\.env|(?:^|\/)(?:local-ai|remote-access)\.config\.json$|\.(?:pem|key|pfx|p12|cer|crt|log)$/i;
// public/data is public research included deliberately; only root data is private state.
const denied=name=>forbidden.test(name)&&!(name.startsWith('public/data/')&&/^public\/data\/[a-z0-9-]+\.(json|png)$/i.test(name));
assert.ok(denied('data/state.json')&&denied('work/private.txt')&&denied('local-ai.config.json')&&!denied('public/data/research.json')&&denied('public/data/private.key')&&denied('public/data/work/secret.txt'),'Positive and negative path controls');
const secret=[/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/,/\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{50,}|sk-proj-[A-Za-z0-9_-]{30,})/];
let bytes=0;
for(const name of files){assert.ok(!denied(name),'Private or generated path tracked: '+name);assert.ok(!name.split('/').includes('..'));const blob=spawnSync('git',['show',':'+name],{cwd:root,maxBuffer:26_000_000});assert.equal(blob.status,0,'Read exact staged blob '+name);const b=blob.stdout;assert.ok(b.length<25_000_000,'Review large source asset: '+name);bytes+=b.length;if(!/\.(?:png|ico|jpg|jpeg|webp|woff2)$/i.test(name)){const text=b.toString('utf8');assert.ok(!secret.some(re=>re.test(text)),'Possible credential/private key in '+name);}}
console.log('SOURCE_PACKAGE_CHECKS_PASSED '+JSON.stringify({files:files.length,bytes,privateRecordsExcluded:true,secretsPatternCheckPassed:true,limitation:'Bounded path and known-secret-pattern checks plus manual staged review; not proof against every possible secret.'}));
