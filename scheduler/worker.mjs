import {controlTrigger} from './control-trigger.mjs';
const repo='SayedElsenosy/Cairo-Plaza-Broker-Automation';
export const schedules={'*/5 * * * *':'send.yml','7 * * * *':'prepare-daily.yml'};

export async function dispatchScheduled(controller,env,{fetchImpl=fetch,log=value=>console.log(JSON.stringify(value))}={}){
 const workflow=schedules[controller.cron];
 if(!workflow)throw Error('unsupported_schedule');
 if(env.ENABLED!=='true')return {status:'disabled'};
 if(typeof env.GITHUB_DISPATCH_TOKEN!=='string'||!env.GITHUB_DISPATCH_TOKEN.startsWith('github_pat_'))throw Error('dedicated_fine_grained_token_required');
 const dryRun=env.DRY_RUN!=='false';
 if(dryRun&&workflow==='prepare-daily.yml')return {status:'dry_run_preparation_skipped'};
 const body={ref:'main',...(workflow==='send.yml'?{inputs:{dry_run:String(dryRun)}}:{})};
 let response;
 try{
  response=await fetchImpl('https://api.github.com/repos/'+repo+'/actions/workflows/'+workflow+'/dispatches',{
   method:'POST',headers:{Authorization:'Bearer '+env.GITHUB_DISPATCH_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'Cairo-Plaza-Scheduler','X-GitHub-Api-Version':'2026-03-10'},
   // Workers supports manual/follow only. Never forward the credential to redirects.
   body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)
  });
 }catch{throw Error('github_dispatch_network_failed');}
 const result={workflow,status:response.status,dry_run:dryRun,scheduled_at:controller.scheduledTime};
 if(response.status===200){
  // Current GitHub API versions return accepted run details; older versions use 204.
  // Never retry an accepted dispatch if its optional response body cannot be read.
  try{const details=await response.json();if(Number.isSafeInteger(details.workflow_run_id)&&details.workflow_run_id>0)result.run_id=details.workflow_run_id;}catch{}
 }
 log(result);
 if(![200,204].includes(response.status))throw Error('github_dispatch_http_'+response.status);
 return result;
}
export default {
 // The control endpoint trusts only this production dashboard's signed identity.
 fetch:controlTrigger,
 async scheduled(controller,env){await dispatchScheduled(controller,env);}
};
