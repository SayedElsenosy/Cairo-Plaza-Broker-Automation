// Resolve exact live plan terms; never guess an ID or recalculate the offer.
export function resolveFloorPlans(plans){
 const one=(months,down,interval)=>{const matches=plans.filter(p=>p.months===months&&Number(p.downPaymentPct)===down&&p.installmentIntervalMonths===interval);if(matches.length!==1)throw Error('Required floor payment plan missing or ambiguous');return matches[0];};
 return {commercial:one(60,5,3),standard:one(80,1.25,1)};
}
export const commercialFloor=floor=>floor==='basement'||floor==='ground';
export const planCaption=plan=>plan?.months===60&&Number(plan.downPaymentPct)===5?'مقدم 5% وتقسيط على 5 سنوات':plan?.months===80?'سداد على 80 شهرًا':'';
export async function floorInventory(client,date){
 const plans=resolveFloorPlans(await client.plans());
 const batches=await Promise.all([plans.commercial,plans.standard].map(async plan=>{
 const rows=await client.inventory(date,plan.id);
 if(rows.some(u=>u.plan?.id!==plan.id))throw Error('Inventory plan differs from floor policy');
 return rows.filter(u=>commercialFloor(u.floor)===(plan.id===plans.commercial.id)).map(u=>({...u,plan:{...u.plan,...{name:plan.name,months:plan.months,downPaymentPct:plan.downPaymentPct,installmentIntervalMonths:plan.installmentIntervalMonths}}}));
 }));return batches.flat();
}
