export const validId=v=>typeof v==='string'&&/^[1-9]\d{0,17}$/.test(v);
export const validJid=v=>typeof v==='string'&&/^\d{5,32}(-\d{5,20})?@g\.us$/.test(v);
export const validTime=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export function validGroup(b){return validId(b?.groupId)&&typeof b.paused==='boolean'&&typeof b.enabled==='boolean'&&typeof b.permitted==='boolean'&&(b.jid===null||validJid(b.jid))&&(!b.enabled||Boolean(b.jid&&b.permitted));}
export function validSettings(b){return typeof b.auto==='boolean'&&typeof b.manual==='boolean'&&Number.isInteger(b.min)&&b.min>=1&&Number.isInteger(b.max)&&b.max>=b.min&&b.max<=1440&&Number.isInteger(b.limit)&&b.limit>=1&&b.limit<=500;}
