import {database} from '../src/db.mjs';
import {runtimeIdentity} from '../src/runtime-identity.mjs';
import {createOfferClient,prepareDaily,cairoDate} from '../src/offer-client.mjs';
export const config={maxDuration:60};
// Explicitly armed by an administrator through the database, at most one
// verification per arming. Never returns any inventory, credentials or PDF.
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET')return res.status(405).json({ok:false});
 try{
  const sql=database();
  const claimed=await sql`UPDATE source_verification SET state='running',stage='identity',checked_at=now() WHERE id=1 AND state='armed' RETURNING id`;
  if(!claimed.length){const [s]=await sql`SELECT state,stage,checked_at FROM source_verification WHERE id=1`;return res.status(200).json({ok:s?.state==='passed',state:s?.state??'idle',stage:s?.stage??null});}
  let stage='identity';
  try{
   const token=runtimeIdentity(req);
   const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token});
   stage='inventory';await sql`UPDATE source_verification SET stage=${stage} WHERE id=1`;
   const date=cairoDate();
   const inventory=await client.floorInventory(date);
   if(!inventory.length)throw Error('No available inventory');
   stage='offer';await sql`UPDATE source_verification SET stage=${stage} WHERE id=1`;
   let detail='selection';
   const diagnosticClient={message:(...args)=>{detail='ai_generation';return client.message(...args)},floorInventory:async day=>{detail='inventory_recheck';return client.floorInventory(day)},inventory:async day=>{detail='inventory_recheck';return client.inventory(day)},pdf:async c=>{detail='pdf_request';const result=await client.pdf(c);detail='pdf_received';return result}};
   const result=await prepareDaily(diagnosticClient,{date,history:[]}).catch(error=>{
    const message=String(error?.message||'');
    const status=/^Offer service rejected request: (\d{3})$/.exec(message)?.[1];
    throw Object.assign(new Error('Verification failed'),{diagnostic:status?'source_http_'+status:message.startsWith('Inventory summary changed')?'summary_changed':message.startsWith('Offer or current inventory')?'snapshot_or_pdf_mismatch':message.startsWith('No verified available units')?'no_verified_units':message.startsWith('Unit or payment plan')?'unit_changed':detail});
   });
   if(result.pdf.length<1000)throw Error('Invalid PDF');
   await sql`UPDATE source_verification SET state='passed',stage='complete',checked_at=now() WHERE id=1`;
   return res.status(200).json({ok:true,state:'passed',stage:'complete'});
  }catch(error){
   await sql`UPDATE source_verification SET state='failed',stage=${stage},checked_at=now() WHERE id=1`;
   return res.status(503).json({ok:false,state:'failed',stage,diagnostic:error?.diagnostic??'unavailable'});
  }
 }catch{return res.status(503).json({ok:false,state:'unavailable'});}
}
