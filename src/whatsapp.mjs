// Read-only official Cloud API probe. Never registers a number or sends messages.
export async function verifyWhatsApp({env=process.env,fetchImpl=fetch}={}) {
 const base={provider:'meta_cloud_api',delivery:'disabled',existingGroupImport:false};
 const token=env.WHATSAPP_ACCESS_TOKEN,id=env.WHATSAPP_PHONE_NUMBER_ID,version=env.WHATSAPP_GRAPH_VERSION;
 if(!token||!id||!version)return {...base,state:'not_configured'};
 if(!/^\d+$/.test(id)||!/^v\d+\.0$/.test(version))return {...base,state:'invalid_configuration'};
 try {
  const response=await fetchImpl(`https://graph.facebook.com/${version}/${id}?fields=id,platform_type,is_on_biz_app`,{method:'GET',headers:{Authorization:`Bearer ${token}`},redirect:'error',signal:AbortSignal.timeout(8000),cache:'no-store'});
  if(!response.ok)return {...base,state:'verification_failed'};
  const data=await response.json();
  if(data.id!==id||data.platform_type!=='CLOUD_API'||typeof data.is_on_biz_app!=='boolean')return {...base,state:'verification_failed'};
  return {...base,state:'account_verified',coexistence:data.is_on_biz_app,checkedAt:new Date().toISOString()};
 }catch{return {...base,state:'verification_failed'};}
}
