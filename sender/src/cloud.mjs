import {openDatabase} from './database.mjs';
import {directDatabaseUrl,runCloud} from './cloud-runner.mjs';
import {workerError} from '../../src/worker-errors.mjs';

const mode=process.argv.includes('--probe')?'probe':process.argv.includes('--link')?'link':process.argv.includes('--manage')?'manage':'send';
const dryRun=process.argv.includes('--dry-run')||mode==='send'&&!process.argv.includes('--send');
const controller=new AbortController();
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>controller.abort());
let db;
const deadline=setTimeout(()=>controller.abort(),mode==='link'?260000:480000);
try{
 db=await openDatabase(directDatabaseUrl(process.env.DATABASE_URL),()=>controller.abort());
 const result=await runCloud({db,env:process.env,mode,dryRun,signal:controller.signal,makeWhatsApp:async(options={})=>{
  const {createWhatsApp}=await import('./whatsapp.mjs');
  const {cipher}=await import('./auth-state.mjs');
  cipher(process.env.SESSION_ENCRYPTION_KEY);
  return createWhatsApp({sql:db.sql,key:process.env.SESSION_ENCRYPTION_KEY,fatal:()=>controller.abort(),...options});
 }});
 console.log(JSON.stringify({mode:dryRun?'dry-run':mode,result,sent:result==='sent'}));
}catch(error){
 console.error(JSON.stringify({event:'worker_failure',reason:workerError(error)}));
 console.error('Cloud worker failed. Check direct URL, migration, lock, session key and provider configuration. No credentials are logged.');
 process.exitCode=1;
}finally{
 clearTimeout(deadline);
 await db?.close();
}
