import {createRemoteJWKSet,jwtVerify} from 'jose';
const issuer='https://token.actions.githubusercontent.com';
const audience='https://cairo-plaza-broker-automation.vercel.app/api/scheduled-prepare';
const repo='SayedElsenosy/Cairo-Plaza-Broker-Automation';
const workflow=repo+'/.github/workflows/prepare-daily.yml@refs/heads/main';
const keys=createRemoteJWKSet(new URL(issuer+'/.well-known/jwks'),{timeoutDuration:5000,cooldownDuration:30000});
export async function schedulerIdentity(header,keyset=keys){
 if(typeof header!=='string'||!header.startsWith('Bearer ')||header.length>12000)return null;
 try{
  const {payload:p}=await jwtVerify(header.slice(7),keyset,{issuer,audience,algorithms:['RS256'],requiredClaims:['iat','exp','nbf'],maxTokenAge:'10m',clockTolerance:5});
  if(p.repository!==repo||p.repository_id!=='1475441471'||p.repository_owner_id!=='133570940'||p.ref!=='refs/heads/main'||p.workflow_ref!==workflow||!['schedule','workflow_dispatch','push'].includes(p.event_name))return null;
  return {event:p.event_name};
 }catch{return null;}
}
