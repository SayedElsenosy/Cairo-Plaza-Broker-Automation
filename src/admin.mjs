import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {database} from './db.mjs';
export const site='https://cairo-plaza-broker-automation.vercel.app';
export const source='https://real-estate-offer-generator.sayedelsenosy65.workers.dev';
export const nonce=()=>randomBytes(32).toString('base64url');
export const valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
export const hash=v=>createHash('sha256').update(v).digest('hex');
export const challenge=v=>createHash('sha256').update(v).digest('base64url');
export function same(a,b){return valid(a)&&valid(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));}
export function cookie(req,name){const v=(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(name+'='));return v.length===1?v[0].slice(name.length+1):'';}
export function setCookie(name,value,age){return name+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+age;}
export async function admin(req,sql=database()){const v=cookie(req,'__Host-broker_session');if(!valid(v))return false;const r=await sql`SELECT 1 FROM broker_admin_sessions WHERE token_hash=${hash(v)} AND expires_at>now()`;return r.length===1;}
export function safeOrigin(req){
 try{
  const configured=new URL(process.env.APP_ORIGIN||site);
  if(configured.protocol!=='https:'||configured.username||configured.password||configured.pathname!=='/'||configured.search||configured.hash)return false;
  return req.headers.origin===configured.origin;
 }catch{return false;}
}
export function privateHeaders(res){res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');}
