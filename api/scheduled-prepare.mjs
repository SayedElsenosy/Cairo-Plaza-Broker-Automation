import {schedulerIdentity} from '../src/scheduler-identity.mjs';
import {runtimeIdentity} from '../src/runtime-identity.mjs';
import {runPrepareJob} from '../src/prepare-job.mjs';
import {database} from '../src/db.mjs';
export const config={maxDuration:60};
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST')return res.status(405).json({ok:false});
 const identity=await schedulerIdentity(req.headers.authorization);
 if(!identity)return res.status(401).json({ok:false});
 try{
  const sql=database();
  // Push is only a signed connection check, never generates a campaign.
  if(identity.event==='push'){await sql`SELECT 1 FROM campaign_settings WHERE id=1`;return res.status(200).json({ok:true,status:'identity_verified'});}
  const result=await runPrepareJob({sql,scheduled:true,oidcToken:runtimeIdentity(req)});
  return res.status(200).json({ok:true,...result});
 }catch{return res.status(503).json({ok:false,status:'preparation_unavailable'});}
}
