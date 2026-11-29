import {openDatabase} from './database.mjs';
import {cipher} from './auth-state.mjs';
import {createWhatsApp} from './whatsapp.mjs';
import {createScheduler} from './scheduler.mjs';
import {createOfferClient} from '../../src/offer-client.mjs';
const env=process.env;
if(!env.DATABASE_URL)throw Error('DATABASE_URL required');
cipher(env.SESSION_ENCRYPTION_KEY);
createOfferClient({baseUrl:env.OFFER_API_BASE_URL,token:env.OFFER_API_TOKEN});
let wa,db,loop,heartbeat,exiting=false;
function fatal(reason){if(exiting)return;exiting=true;console.error(reason);clearInterval(loop);clearInterval(heartbeat);wa?.stop().catch(()=>{}).finally(()=>process.exit(1));setTimeout(()=>process.exit(1),2000).unref();}
db=await openDatabase(env.DATABASE_URL,()=>fatal('database_lock_lost'));
// Migrations are explicit, never silently applied on each boot.
await db.sql`SELECT id FROM wa_sender_settings WHERE id=1`;
await db.sql`UPDATE wa_link_state SET linked=false,qr_data_url=NULL,qr_expires_at=NULL,heartbeat_at=now(),detail='starting' WHERE id=1`;
wa=createWhatsApp({sql:db.sql,key:env.SESSION_ENCRYPTION_KEY,fatal});
const scheduler=createScheduler({sql:db.sql,wa,env,guard:()=>db.heartbeat()});await scheduler.initialize();
await wa.start();
heartbeat=setInterval(async()=>{try{await db.heartbeat();await db.sql`UPDATE wa_link_state SET heartbeat_at=now(),qr_data_url=CASE WHEN qr_expires_at<=now() THEN NULL ELSE qr_data_url END,qr_expires_at=CASE WHEN qr_expires_at<=now() THEN NULL ELSE qr_expires_at END WHERE id=1`;}catch{fatal('database_unavailable');}},15000);
loop=setInterval(()=>scheduler.tick().catch(()=>fatal('scheduler_database_error')),15000);
await scheduler.tick();
console.log('Sender running. Scan the QR in the authenticated dashboard. No HTTP listener.');
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(exiting)return;exiting=true;clearInterval(loop);clearInterval(heartbeat);await wa.stop();await db.close();process.exit(0);});
