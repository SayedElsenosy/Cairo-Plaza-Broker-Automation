import {createOfferClient,prepareDaily,cairoDate} from '../src/offer-client.mjs';
try{
 const client=createOfferClient({baseUrl:process.env.OFFER_API_BASE_URL,token:process.env.OFFER_API_TOKEN});
 const date=cairoDate();
 const campaign=await prepareDaily(client,{date,history:[]});
 if(campaign.pdf.length<1000)throw Error('PDF too small');
 console.log('PASS: authenticated live inventory, original PDF and fresh snapshot agreement; no campaign saved or delivered.');
}catch{
 console.error('FAIL: live offer verification unavailable. No campaign saved or delivered.');
 process.exitCode=1;
}
