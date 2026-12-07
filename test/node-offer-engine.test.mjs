import test from 'node:test';import assert from 'node:assert/strict';
import {createOfferClient} from '../src/offer-client.mjs';
import {brokerSnapshot,brokerSchedule,createArabicOfferPdf} from '../src/vendor/offer-engine.mjs';
const date='2026-11-30',unit={code:'NODE-TEST',floor:'1',type:'Retail',area:'121',price:'18150000',status:'Available',sourceHeaders:['Price per sqm','Out Area','Price per sqm ( Out area )'],sourceCells:['150','','']};
const plan={projectId:'cairo-plaza',id:'eighty',name:'80 months',downPaymentPct:'1.25',months:80,maintenancePct:'6',startOffsetMonths:1,installmentIntervalMonths:1,discountPct:'0',secondDownPaymentPct:'0',secondDownOffsetMonths:0,quarterlyEndAtTerm:false,ordinaryInstallmentRebate:'0',deliveryMonths:null,deliveryCollectionEnabled:false,deliveryCollectionPct:'0'};
const config={baseUrl:'https://example.invalid',token:'x'.repeat(40)};
test('Node input preserves exact schedule, rates and rejects unreconciled stock',async()=>{
 const client=createOfferClient({...config,fetchImpl:async url=>{assert.equal(url.searchParams.get('format'),'node-v1');return Response.json({format:'node-v1',date,plan,units:[unit,{...unit,code:'BROKEN',price:'1'},{...unit,code:'SOLD',status:'Reserved'}]});}});
 const [row,...extra]=await client.inventory(date,plan.id);assert.equal(extra.length,0);assert.equal(row.totalMinor,1815000000);assert.equal(row.pricePerMeterMinor,15000000);assert.equal(row.plan.payments.find(p=>p.kind==='down_payment').amountMinor,22687500);assert.equal(row.plan.payments.filter(p=>p.kind==='installment').length,79);
 await assert.rejects(client.inventory(date,'different'),/plan differs/);
 const schedule=brokerSchedule(unit,plan,new Date(date+'T12:00:00Z'));
 const pdf=await createArabicOfferPdf({company:'Cairo Plaza',project:'Cairo Plaza',unit,issuedAt:date,floor:null,location:null,schedules:[schedule]});
 assert.equal(Buffer.from(pdf).subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>20000);
});
test('PDF input cannot be rendered when source hash differs from verified preview',async()=>{
 const client=createOfferClient({...config,fetchImpl:async()=>Response.json({language:'ar',offer:{}},{headers:{'x-offer-snapshot-sha256':'b'.repeat(64)}})});
 await assert.rejects(client.pdf({date,code:unit.code,floor:'first',snapshotHash:'a'.repeat(64),snapshot:{plan:{id:plan.id}}}),/snapshot differs/);
});
test('source capacity failures keep safe stage and code, never response text',async()=>{
 const client=createOfferClient({...config,fetchImpl:async()=>Response.json({error_code:1102,error:'sensitive provider detail'},{status:503})});
 await assert.rejects(client.inventory(date,plan.id),e=>e.stage==='inventory'&&e.providerStatus===503&&e.providerCode===1102&&!e.message.includes('sensitive'));
});
test('Studio PDF engine preserves the project-specific render paths for all five projects', async()=>{
 // Tiny, independently generated PDFs stand in for the Studio's original artwork inputs.
 const part=n=>{
  const objects=['<< /Type /Catalog /Pages 2 0 R >>',
   '<< /Type /Pages /Count '+n+' /Kids ['+Array.from({length:n},(_,i)=>(i+4)+' 0 R').join(' ')+'] >>',
   '<< /Length 0 >>\nstream\nendstream',
   ...Array.from({length:n},()=> '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 960 540] /Resources << >> /Contents 3 0 R >>')];
  let pdf='%PDF-1.4\n';const offsets=[];
  objects.forEach((o,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n';});
  const xref=pdf.length;
  pdf+='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
  return Buffer.from(pdf).toString('base64');
 };
 const schedule=brokerSchedule(unit,plan,new Date(date+'T12:00:00Z'));
 const data={company:'Elaf',project:'Kawn',unit:{code:'A-CL-5th-TEST',floor:'05-5th',type:'Clinic',area:'121',price:'18150000',status:'Available'},
  issuedAt:date,floor:null,location:null,kawnLocation:null,schedules:[schedule],kawnArtwork:{intro:part(11),clinic:part(2),end:part(2)}};
 const pdf=await createArabicOfferPdf(data);
 const txt=Buffer.from(pdf).toString('latin1');
 assert.equal((txt.match(/\/Type \/Page\s/g)||[]).length,18);
 assert.equal((txt.match(/\/MediaBox \[ 0 0 960 540 \]/g)||[]).length,18);
 await assert.rejects(createArabicOfferPdf({...data,kawnArtwork:{...data.kawnArtwork,intro:part(1)}}),/Unexpected Kawn reference page count/);
 const base={company:'Elaf',project:'Sample',unit,issuedAt:date,floor:null,location:null,schedules:[schedule]};
 const pages=pdf=>(Buffer.from(pdf).toString('latin1').match(/\/Type \/Page\s/g)||[]).length;
 assert.equal(pages(await createArabicOfferPdf({...base,project:'Vida',vidaArtwork:{intro:part(9),end:part(1)}})),13);
 const cairo=await createArabicOfferPdf({...base,project:'Cairo Plaza',cairoPremium:true});
 assert.ok(pages(cairo)>pages(await createArabicOfferPdf({...base,project:'Cairo Plaza'})));
 const buildJpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAeACgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDqqKKKyJCiiigAooooAKKKKACiiigAooooA//Z', 'base64');
 const img='data:image/jpeg;base64,'+buildJpeg.toString('base64');
 const nasa=await createArabicOfferPdf({...base,project:'NASA',nasaLocation:{image:img,outline:'M 4 4 L 80 4 L 80 60 Z'}});
 assert.match(Buffer.from(nasa).toString('latin1'),/\/Subtype \/Image/);
 const aqmar=await createArabicOfferPdf({...base,project:'Aqmar',aqmarDrawing:{floorImage:img,masterImage:img,building:'1'}});
 assert.match(Buffer.from(aqmar).toString('latin1'),/\/Subtype \/Image/);
 assert.ok(pages(aqmar)>pages(nasa));
});
