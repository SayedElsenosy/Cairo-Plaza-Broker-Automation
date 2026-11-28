import pg from 'pg';
import {cipher} from './auth-state.mjs';
import {createOfferClient,cairoDate} from '../../src/offer-client.mjs';
cipher(process.env.SESSION_ENCRYPTION_KEY);
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:15000});
try{
 if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
 await pool.query('SELECT id,auto_enabled,manual_enabled FROM wa_sender_settings WHERE id=1');
 const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:process.env.OFFER_API_TOKEN});
 const plans=await client.plans();const {rows}=await pool.query('SELECT payment_plan_id FROM campaign_settings WHERE id=1');
 const units=await client.inventory(cairoDate(),rows[0]?.payment_plan_id||undefined);
 console.log(JSON.stringify({database:'ok',offerService:'ok',plans:plans.length,units:units.length,whatsapp:'not_checked',sent:false}));
}catch{console.error('Configuration/source check failed. No messages sent. Check migration, dedicated token and service URL.');process.exitCode=1;}finally{await pool.end();}
