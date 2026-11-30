// Shared by automatic delivery and the dashboard's WhatsApp copy action.
// This is transport formatting only. The reviewed campaign and numeric values stay unchanged.
const number='(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\\.[0-9]+)?%?';
const numericRuns=new RegExp('\\u2066`('+number+')`\\u2069|`('+number+')`|(?<![\\p{L}\\p{N}/`])('+number+')(?![\\p{L}\\p{N}/`])','gu');
export function formatWhatsAppPost(post){
 if(typeof post!=='string'||!post.trim())throw Error('Missing campaign message');
 return post.replace(numericRuns,(match,isolated,code,plain)=>isolated?match:'\u2066`'+(code??plain)+'`\u2069');
}
