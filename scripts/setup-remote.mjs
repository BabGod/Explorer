// Explicit operator provisioning only. No services, firewall rules or certificate trust are installed.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {randomBytes,X509Certificate} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {PROJECT_ROOT,REMOTE_ROOT,CONFIG_PATH,verifyMesh,validateConfig,protectDirectory,privateWrite,readConfig} from '../lib/remote-access.mjs';
export const OPENSSL=process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl';
function openssl(args,password,executable=OPENSSL){
 return new Promise((resolve,reject)=>{
  const child=spawn(executable,args,{stdio:['pipe','ignore','pipe'],windowsHide:true});let errors='';
  child.stderr.on('data',b=>{if(errors.length<4096)errors+=b.toString();});
  const timer=setTimeout(()=>child.kill(),30000);
  child.once('error',e=>{clearTimeout(timer);reject(e);});
  child.once('close',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Local certificate operation failed. Check OpenSSL availability and the CA password.'));});
  child.stdin.on('error',()=>{});child.stdin.end(password===undefined?'':password+'\n');
 });
}
export async function provisionTLS({directory,host,bindAddress,password,renew=false,executable=OPENSSL}){
 if(typeof password!=='string'||password.length<16||/[\r\n\0]/.test(password))throw Error('Use a CA password of at least 16 characters, without newlines.');
 if(!/^[a-z0-9.-]+$/.test(host)||!/^\d+\.\d+\.\d+\.\d+$/.test(bindAddress))throw Error('Invalid certificate identity.');
 directory=await protectDirectory(directory);
 const ca=path.join(directory,'ca');await fs.mkdir(path.join(directory,'tls'),{recursive:true,mode:0o700});
 const stage=await fs.mkdtemp(path.join(directory,'.tls-stage-')),leaf=path.join(directory,'tls',new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(4).toString('hex'));
 try{
  if(!renew){
   try{await fs.access(ca);throw Error('A CA already exists. Use --renew with an existing configuration, or repeat initial identity flags with --resume if configuration is missing, to retain phone trust.');}catch(e){if(e.code!=='ENOENT')throw e;}
   await fs.mkdir(path.join(stage,'ca'));
   await openssl(['genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:3072','-aes-256-cbc','-pass','stdin','-out',path.join(stage,'ca','root-key.pem')],password,executable);
   await openssl(['req','-new','-x509','-sha256','-days','3650','-key',path.join(stage,'ca','root-key.pem'),'-passin','stdin','-out',path.join(stage,'ca','root-cert.pem'),'-subj','/CN=Explorer Private Root','-addext','basicConstraints=critical,CA:TRUE,pathlen:0','-addext','keyUsage=critical,keyCertSign,cRLSign'],password,executable);
  }
  const signer=renew?ca:path.join(stage,'ca');
  await fs.mkdir(path.join(stage,'leaf'));
  const key=path.join(stage,'leaf','server-key.pem'),csr=path.join(stage,'server.csr'),cert=path.join(stage,'leaf','server-cert.pem'),ext=path.join(stage,'extensions.cnf');
  await openssl(['genpkey','-algorithm','RSA','-pkeyopt','rsa_keygen_bits:2048','-out',key],undefined,executable);
  await openssl(['req','-new','-sha256','-key',key,'-out',csr,'-subj','/CN='+host],undefined,executable);
  await fs.writeFile(ext,'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:'+host+',IP:'+bindAddress+'\n',{mode:0o600});
  await openssl(['x509','-req','-sha256','-days','90','-in',csr,'-CA',path.join(signer,'root-cert.pem'),'-CAkey',path.join(signer,'root-key.pem'),'-passin','stdin','-set_serial','0x'+randomBytes(16).toString('hex'),'-extfile',ext,'-out',cert],password,executable);
  await openssl(['verify','-CAfile',path.join(signer,'root-cert.pem'),'-verify_hostname',host,cert],undefined,executable);
  if(!renew)await fs.rename(path.join(stage,'ca'),ca);
  await fs.rename(path.join(stage,'leaf'),leaf);
  await openssl(['x509','-in',path.join(ca,'root-cert.pem'),'-outform','DER','-out',path.join(ca,'root-cert.cer')],undefined,executable);
  const rootCert=new X509Certificate(await fs.readFile(path.join(ca,'root-cert.pem')));
  return {cert:path.join(leaf,'server-cert.pem'),key:path.join(leaf,'server-key.pem'),rootCertificate:path.join(ca,'root-cert.pem'),phoneCertificate:path.join(ca,'root-cert.cer'),fingerprint:rootCert.fingerprint256};
 }finally{const physical=await fs.realpath(stage);if(!physical.startsWith(directory+path.sep)||!path.basename(physical).startsWith('.tls-stage-'))throw Error('Unexpected staging path.');await fs.rm(physical,{recursive:true,force:true});}
}
async function passwordPrompt(prompt){
 if(!process.stdin.isTTY)throw Error('Run setup in an interactive local terminal; CA passwords are never accepted in arguments or environment variables.');
 process.stdout.write(prompt);process.stdin.setRawMode(true);process.stdin.resume();
 return new Promise((resolve,reject)=>{
  let value='';const done=(error)=>{process.stdin.off('data',onData);process.stdin.setRawMode(false);process.stdin.pause();process.stdout.write('\n');error?reject(error):resolve(value);};
  const onData=b=>{for(const ch of b.toString()){if(ch==='\u0003'){done(Error('Setup cancelled.'));return;}if(ch==='\r'||ch==='\n'){done();return;}if(ch==='\u007f'||ch==='\b')value=value.slice(0,-1);else if(ch>=' '&&value.length<256)value+=ch;}};
  process.stdin.on('data',onData);
 });
}
function argumentsOf(args){
 const options={};for(let i=0;i<args.length;i++){if(['--help','--renew','--resume'].includes(args[i]))options[args[i].slice(2)]=true;else{if(!args[i].startsWith('--')||!args[i+1]||args[i+1].startsWith('--'))throw Error('Each setup flag needs a value. Use --help.');options[args[i].slice(2)]=args[++i];}}
 const allowed=['help','renew','resume','host','bind','interface','netbird','pc-key','owner-ip','owner-key','member-ip','member-key'];
 if(Object.keys(options).some(k=>!allowed.includes(k)))throw Error('Unknown setup flag. Use --help.');
 return options;
}
async function main(){
 const o=argumentsOf(process.argv.slice(2));
 if(o.resume&&o.renew)throw Error('Choose --resume for missing first configuration, or --renew for an existing configuration, not both.');
 if(o.help||!Object.keys(o).length){
  console.log('Explorer private HTTPS setup (no host/network changes)\nNew: node scripts/setup-remote.mjs --host PC.netbird.cloud --bind ACTUAL_MESH_IP --interface ACTUAL_INTERFACE --netbird ABSOLUTE_NETBIRD_EXE --pc-key PC_PUBLIC_KEY --owner-ip PHONE1_IP --owner-key PHONE1_PUBLIC_KEY --member-ip PHONE2_IP --member-key PHONE2_PUBLIC_KEY\nResume interrupted first setup: repeat the original identity flags with --resume; this preserves the existing CA and requires its signing password.\nRenew before 90-day leaf expiry: node scripts/setup-remote.mjs --renew\nRequires already enrolled NetBird identities and matching status. Prompts privately for an encrypted CA-key password. Files go under this repository remote/. Never bypass phone certificate warnings.');return;
 }
 if(process.platform!=='win32')throw Error('Production setup is for this Windows host.');
 let c;
 if(o.renew)c=await readConfig();else{
  try{await fs.access(CONFIG_PATH);throw Error('Remote configuration already exists; use --renew.');}catch(e){if(e.code!=='ENOENT')throw e;}
  c={version:1,enabled:true,host:o.host,bindAddress:o.bind,port:48767,interfaceName:o.interface,netbirdExecutable:o.netbird,pcPublicKey:o['pc-key'],devices:[{id:'braeden-phone',label:'Braeden',role:'owner',ip:o['owner-ip'],publicKey:o['owner-key']},{id:'roommate-phone',label:'Roommate',role:'member',ip:o['member-ip'],publicKey:o['member-key']}]};
 }
 validateConfig(c);await verifyMesh(c); // Refuse fake/offline identity before creating production artifacts.
 let password=await passwordPrompt('CA signing password (hidden, at least 16 characters): ');
 if(!o.renew&&!o.resume){const confirm=await passwordPrompt('Confirm CA signing password: ');if(password!==confirm)throw Error('Passwords did not match.');}
 const tls=await provisionTLS({directory:REMOTE_ROOT,host:c.host,bindAddress:c.bindAddress,password,renew:!!(o.renew||o.resume)});password='';
 c.tls={cert:path.relative(PROJECT_ROOT,tls.cert),key:path.relative(PROJECT_ROOT,tls.key)};
 await privateWrite(CONFIG_PATH,JSON.stringify(c,null,2)+'\n');
 const instructions='Explorer private phone TLS\nPublic root certificate: '+tls.phoneCertificate+'\nSHA-256 fingerprint: '+tls.fingerprint+'\nURL: https://'+c.host+':48767\n\nInstall only root-cert.cer, never root-key.pem or server-key.pem. Verify this fingerprint against the local PC. iOS: install the certificate profile, then Settings > General > About > Certificate Trust Settings > explicitly trust Explorer Private Root. Android: use the handset certificate-authority installation flow, then verify the browser trusts this exact hostname without a warning. Do not disable validation.\n\nPair each phone using scripts/pair-remote.mjs. No firewall rule, service, VPN enrollment, OS trust or automatic startup was configured. Enable only the two phone peers to this PC TCP48767, remove NetBird default ALL-to-ALL, and limit the Windows firewall rule to the actual mesh interface/peers. Start with scripts/start-remote.mjs after these checks.\n\nBoth users share the workspace. The dedicated backup-import action is owner-only; both editors can edit, delete or replace shared records through normal saves. Remote stop is unavailable. New pairing is required after logout or expiry. Keep the PC online.\n\nLeaf expires after 90 days. Renew locally with node scripts/setup-remote.mjs --renew, entering the same CA password, then cleanly restart only the HTTPS adapter. Existing phone root trust remains valid. Keep encrypted CA-key backup separate and offline; the gateway never reads it. Remove this exact phone CA/profile when retiring access. Preserve old leaf files until restart is verified.\n';
 await privateWrite(path.join(REMOTE_ROOT,'PHONE-SETUP.txt'),instructions);
 console.log('Prepared configuration: '+CONFIG_PATH+'\nPhone trust and renewal instructions: '+path.join(REMOTE_ROOT,'PHONE-SETUP.txt')+'\nNot enabled on either phone; networking and browser acceptance remain pending.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(e=>{console.error('Remote setup stopped: '+e.message);process.exitCode=1;});

