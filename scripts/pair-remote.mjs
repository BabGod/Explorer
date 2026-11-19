import {readConfig,REMOTE_ROOT,protectDirectory,issuePairing,revokeDevice} from '../lib/remote-access.mjs';
try{
 const [action,device,...rest]=process.argv.slice(2);
 if(!action||action==='--help'){console.log('Create a one-use local token file: node scripts/pair-remote.mjs pair braeden-phone|roommate-phone\nRevoke a device immediately: node scripts/pair-remote.mjs revoke braeden-phone|roommate-phone|all\nToken files are private; transfer the token directly, never in URLs/messages/logs. Pairing expires after 30 minutes.');}
 else{
  if(rest.length||!['pair','revoke'].includes(action)||!device)throw Error('Use --help for pairing/revocation syntax.');
  const config=await readConfig();await protectDirectory(REMOTE_ROOT);
  if(action==='pair'){const result=await issuePairing({config,deviceId:device});console.log(result.file);}
  else{await revokeDevice({config,deviceId:device});console.log('Revoked '+device+'. Existing sessions and pending tokens no longer authorize access.');}
 }
}catch(e){console.error('Remote pairing stopped: '+e.message);process.exitCode=1;}

