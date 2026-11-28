import {admin,privateHeaders,safeOrigin} from '../src/admin.mjs';
import {verifyWhatsApp} from '../src/whatsapp.mjs';
export default async function handler(req,res){
 privateHeaders(res);
 if(req.method!=='POST')return res.status(405).json({ok:false});
 if(!safeOrigin(req))return res.status(403).json({ok:false});
 try{
  if(!await admin(req))return res.status(401).json({ok:false});
  return res.status(200).json({ok:true,...await verifyWhatsApp()});
 }catch{return res.status(503).json({ok:false,status:'unavailable'});}
}
