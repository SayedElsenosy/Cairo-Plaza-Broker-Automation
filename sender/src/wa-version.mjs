// Baileys may return its bundled default for a failed lookup. Never open a
// production socket with that fallback: pending deliveries must stay untouched.
export async function resolveWhatsAppVersion(lookup) {
 let result;
 try{result=await lookup({signal:AbortSignal.timeout(8000)});}
 catch{throw Error('whatsapp_web_version_unavailable');}
 if(result?.isLatest!==true||!Array.isArray(result.version)||result.version.length!==3||
    !result.version.every(n=>Number.isSafeInteger(n)&&n>0)){
  throw Error('whatsapp_web_version_unavailable');
 }
 return [...result.version];
}
