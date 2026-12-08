import test from 'node:test';
import assert from 'node:assert/strict';
import {hasApprovedPdfTemplate} from '../src/approved-pdf-templates.mjs';
import {readDispatchCampaign} from '../src/dispatch-campaign.mjs';
import {prepareAutomaticDaily,saveAutomaticDaily} from '../src/automatic-daily.mjs';

test('only verified Studio project templates are allowed through dispatch', async()=>{
 for(const projectId of ['cairo-plaza','kawn','vida','aqmar','nasa','other']){
  const approved=['cairo-plaza','kawn','vida'].includes(projectId);
  const row={projectId,automatic:true,queueId:'42'};
  assert.equal(hasApprovedPdfTemplate(projectId),approved);
  for(const automatic of [true,false]){
   row.automatic=automatic;
   assert.equal(await readDispatchCampaign('2026-12-08',async()=>[row]),approved?row:null);
  }
 }
});
test('daily rotation skips pending and unknown templates without contacting their catalog',async()=>{
 const sql=async (parts)=>parts.join("").includes('AS has_daily')?[{auto_enabled:true,has_daily:false}]:[];
 const client={projects:async()=>[{id:'aqmar'},{id:'nasa'},{id:'other'},{id:'cairo-plaza'}],
  catalog:()=>assert.fail('unapproved template must not reach the catalog')};
 const campaign={code:'verified'};
 const result=await prepareAutomaticDaily({sql,client,date:'2026-12-08',multi:true,
  prepare:async()=>campaign,save:async c=>({status:'activated',same:c===campaign})});
 assert.deepEqual(result,{status:'activated',same:true});
});
test('save cannot create a daily live campaign with an unapproved template',async()=>{
 const c={code:'x',floor:'g',pdf:new Uint8Array(1),post:'text',summaryHash:'x',snapshotHash:'x',
  snapshot:{project:'aqmar',code:'x',floor:'g',plan:{id:'p'}}};
 await assert.rejects(saveAutomaticDaily(c,async()=>assert.fail('no write allowed')),/template not approved/);
});
