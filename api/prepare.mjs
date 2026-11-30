import {runtimeIdentity} from '../src/runtime-identity.mjs';
import {jobAuthorized,runPrepareJob} from '../src/prepare-job.mjs';
export const config={maxDuration:60};
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='POST')return res.status(405).json({ok:false});
 if(!jobAuthorized(req.headers.authorization,process.env.CRON_SECRET))return res.status(401).json({ok:false});
 try{return res.status(200).json({ok:true,...await runPrepareJob({scheduled:true,oidcToken:runtimeIdentity(req)})});}
 catch{return res.status(503).json({ok:false,status:'preparation_unavailable'});}
}
