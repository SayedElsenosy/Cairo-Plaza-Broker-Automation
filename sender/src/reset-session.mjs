import {openDatabase} from './database.mjs';
if(process.argv[2]!=='--confirm-local-session-reset')throw Error('Stop sender first; pass --confirm-local-session-reset to remove only this project session.');
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL required');
const db=await openDatabase(process.env.DATABASE_URL);
try{await db.sql.transaction(async sql=>{
 await sql`UPDATE wa_sender_settings SET auto_enabled=false,manual_enabled=false WHERE id=1`;
 await sql`DELETE FROM wa_auth_state`;
 await sql`UPDATE wa_link_state SET linked=false,qr_data_url=NULL,qr_expires_at=NULL,heartbeat_at=NULL,detail='session_reset' WHERE id=1`;
});console.log('Local project session reset. Sending disabled. Start sender and scan a new QR.');}finally{await db.close();}
