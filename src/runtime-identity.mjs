// Vercel injects a short-lived signed workload identity into the server request.
export function runtimeIdentity(req){
 const token=req.headers?.['x-vercel-oidc-token'];
 if(typeof token!=='string'||token.length>8000||token.split('.').length!==3)throw Error('Runtime workload identity unavailable');
 return token;
}
