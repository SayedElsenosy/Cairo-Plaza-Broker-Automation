export function groupName(value){
 if(typeof value!=='string')return null;
 const name=value.normalize('NFKC').trim().replace(/\s+/gu,' ');
 if(name.length<2||name.length>120||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name))return null;
 return name;
}
