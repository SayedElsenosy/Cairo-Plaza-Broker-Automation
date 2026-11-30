import {runtimeIdentity} from './runtime-identity.mjs';
const endpoint='https://cairo-plaza-broker-scheduler.sayedelsenosy65.workers.dev/control';
export async function triggerConnection(req,{fetchImpl=fetch,dryRun=false}={}){
 try{
  const r=await fetchImpl(endpoint,{method:'POST',headers:{Authorization:'Bearer '+runtimeIdentity(req),'Content-Type':'application/json'},
   body:JSON.stringify({dry_run:dryRun}),redirect:'error',signal:AbortSignal.timeout(20000)});
  return r.status===202;
 }catch{return false;}
}
