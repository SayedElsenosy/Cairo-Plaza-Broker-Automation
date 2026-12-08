import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {chooseCatalogUnit,prepareCatalog,projectRotation,restoreCatalog} from '../src/catalog-campaign.mjs';

const project={id:'vida',name:'VIDA'},date='2026-12-07',planId='vida-verified',
 stock=[{code:'A-90',floor:'1',area:90},{code:'A-50',floor:'1',area:50},{code:'B-60',floor:'2',area:60},{code:'B-110',floor:'2',area:110}];
const render=async()=>Buffer.from('%PDF-1.7 verified synthetic');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
function quote(p){
 const unit=stock.find(u=>u.code===p.code);
 const schedule={rows:[{type:'DOWN_PAYMENT',due:date,amount:'100000.00'},{type:'INSTALLMENT',due:'2027-01-07',amount:'900000.00'}]};
 const s={project:p.projectId,projectName:'VIDA',code:p.code,floor:p.floor,area:unit.area,date,listPrice:'1000000.00',totalPrice:'1000000.00',
  plan:{id:planId,name:'Verified',months:12,interval:3,downPayment:'100000.00'},schedule};
 return {offer:{project:'VIDA',vidaArtwork:{intro:'intro',end:'end'},unit:{code:p.code,floor:p.floor,area:String(unit.area),price:'1000000.00'},issuedAt:date,schedules:[schedule]},broker:{snapshot:s,snapshotHash:hash(s)}};
}
const client={catalog:async()=>({date,project,planId,available:stock}),catalogQuote:async a=>quote(a)};
test('rotate projects by last sent and smallest available within rotating floors',()=>{
 assert.deepEqual(projectRotation([{id:'vida'},{id:'aqmar'},{id:'cairo-plaza'}],[{project:'aqmar',date:'2026-12-01'},{project:'cairo-plaza',date:'2026-12-05'}]).map(x=>x.id),['vida','aqmar','cairo-plaza']);
 assert.equal(chooseCatalogUnit(stock,[]).code,'A-50');
 assert.equal(chooseCatalogUnit(stock,[{code:'A-50',floor:'1',date:'2026-12-06'}]).code,'B-60');
});
test('prepare and restore the exact verified VIDA quote with no WhatsApp calls',async()=>{
 const c=await prepareCatalog({client,date,project,history:[],render});
 assert.equal(c.code,'A-50');assert.equal(c.snapshot.project,'vida');assert.match(c.post,/VIDA/);assert.doesNotMatch(c.post,/كايرو/);
 const saved={...c,projectId:'vida',planId};
 assert.equal((await restoreCatalog({client,saved,today:date,render})).post,c.post);
 for(const mutate of [
  q=>{q.offer.unit.price='2000000.00';},
  q=>{q.offer.schedules=[{rows:[]}];},
  q=>{q.broker.snapshot.project='nasa';q.broker.snapshotHash=hash(q.broker.snapshot);},
 ]){
  const corrupt={...client,catalogQuote:async a=>{const q=quote(a);mutate(q);return q;}};
  await assert.rejects(restoreCatalog({client:corrupt,saved,today:date,render}),/Saved campaign changed/);
 }
});
test('Kawn fails closed if the Studio artwork is absent, both when preparing and restoring',async()=>{
 const kawn={id:'kawn',name:'Kawn'};
 const mock={catalog:async()=>({date,project:kawn,planId,available:stock}),
  catalogQuote:async args=>{
   const q=quote(args);
   q.offer.project=kawn.name;q.broker.snapshot.projectName=kawn.name;
   q.broker.snapshotHash=hash(q.broker.snapshot);
   q.offer.kawnArtwork={intro:'intro',clinic:'clinic',end:'end'};
   return q;
  }};
 const prepared=await prepareCatalog({client:mock,date,project:kawn,history:[],render});
 const broken={...mock,catalogQuote:async args=>{const q=await mock.catalogQuote(args);delete q.offer.kawnArtwork.clinic;return q;}};
 const never=()=>assert.fail('must not render a generic substitute');
 await assert.rejects(prepareCatalog({client:broken,date,project:kawn,history:[],render:never}),/artwork missing/);
 await assert.rejects(restoreCatalog({client:broken,saved:{...prepared,projectId:kawn.id,planId},today:date,render:never}),/artwork missing/);
});
for(const projectId of ['aqmar','nasa'])test(projectId+' requires its approved Studio brochure, never a generic file',async()=>{
 const selected={id:projectId,name:'VIDA'},offer=async args=>quote(args);
 const mock={catalog:async()=>({date,project:selected,planId,available:stock}),catalogQuote:offer};
 const never=()=>assert.fail('generic rendering not allowed');
 await assert.rejects(prepareCatalog({client:mock,date,project:selected,history:[],render:never}),/Studio brochure PDF missing/);
 const withArtwork={...mock,catalogQuote:async args=>{const q=await offer(args);q.offer.brochureArtwork={project:projectId,intro:'JVBERi0abc',end:'JVBERi0abc',introPages:projectId==='nasa'?4:7,endPages:1};return q;}};
 const prepared=await prepareCatalog({client:withArtwork,date,project:selected,history:[],render});
 await assert.rejects(restoreCatalog({client:mock,saved:{...prepared,projectId,planId},today:date,render:never}),/Studio brochure PDF missing/);
});
