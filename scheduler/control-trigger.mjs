import {createRemoteJWKSet,decodeJwt,jwtVerify} from 'jose';
const team='sayed-elsenosys-projects';
const issuers=['https://oidc.vercel.com','https://oidc.vercel.com/'+team];
const keys=new Map(issuers.map(issuer=>[issuer,createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'))]));
export async function verifyDashboard(token,{keyForIssuer=issuer=>keys.get(issuer)}={}){
 if(typeof token!=='string'||token.length>8000)throw Error('unauthorized');
 const issuer=decodeJwt(token).iss;
 if(!keys.has(issuer))throw Error('unauthorized');
 const {payload}=await jwtVerify(token,keyForIssuer(issuer),{
  issuer,audience:'https://vercel.com/'+team,algorithms:['RS256'],
  subject:'owner:'+team+':project:cairo-plaza-broker-automation:environment:production',
  requiredClaims:['exp','iat','nbf','owner_id','project_id','environment']
 });
 if(payload.owner_id!=='team_kiiBwj5J44iL1s9QTzzXbXkQ'||payload.project_id!=='prj_U1bS1alMOmq4pvGcCaXHY5Ym9zjL'||payload.environment!=='production')throw Error('unauthorized');
}
export async function controlTrigger(request,env,{verify=verifyDashboard,fetchImpl=fetch,log=console.log}={}){
 if(!request||new URL(request.url).pathname!=='/control'||request.method!=='POST')return new Response('Not found',{status:404});
 try{await verify(request.headers.get('Authorization')?.replace(/^Bearer /,''));}
 catch{return new Response('Unauthorized',{status:401});}
 if(env.ENABLED!=='true')return new Response('Disabled',{status:503});
 if(!env.GITHUB_DISPATCH_TOKEN?.startsWith('github_pat_'))return new Response('Unavailable',{status:503});
 let dryRun=true;
 try{const body=await request.json();if(typeof body.dry_run!=='boolean')throw Error();dryRun=body.dry_run;}
 catch{return new Response('Invalid request',{status:400});}
 // Only connection management: this workflow has no delivery or offer step.
 try{
  const r=await fetchImpl('https://api.github.com/repos/SayedElsenosy/Cairo-Plaza-Broker-Automation/actions/workflows/connection.yml/dispatches',{
   method:'POST',headers:{Authorization:'Bearer '+env.GITHUB_DISPATCH_TOKEN,Accept:'application/vnd.github+json','Content-Type':'application/json','User-Agent':'Cairo-Plaza-Connection','X-GitHub-Api-Version':'2026-03-10'},
   body:JSON.stringify({ref:'main',inputs:{dry_run:String(dryRun)}}),redirect:'manual',signal:AbortSignal.timeout(15000)
  });
  log(JSON.stringify({event:'connection_dispatch',status:r.status,dry_run:dryRun}));
  if(![200,204].includes(r.status))throw Error();
  return Response.json({ok:true},{status:202,headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({ok:false},{status:503,headers:{'Cache-Control':'no-store'}});}
}
