import {createCampaign} from './campaign.mjs';
export const fixture={project:'cairo-plaza',status:'AVAILABLE',code:'DEMO-ONLY',revision:'demo',floor:'fifth',type:'clinic',area:60,pricePerMeterMinor:6700000,totalMinor:402000000,plan:{id:'DEMO',payments:[{kind:'down_payment',amountMinor:40200000,dueDate:'2026-11-28'},{kind:'installment',amountMinor:361800000,dueDate:'2027-02-28'}]}};
console.log('DEMO ONLY – بيانات افتراضية غير صالحة للنشر\n'+createCampaign(fixture,'2026-11-28').post);
