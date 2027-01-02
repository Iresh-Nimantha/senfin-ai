import directory from './postal-directory.json';

// Sri Lanka Post directory (2022), DCS Statistical Abstract 2023 table 1.2.
// Postal delivery areas are suggestions, never proof of residence.
const districts:Record<string,[string,string]>={
 CO:['Colombo','Western'],GQ:['Gampaha','Western'],KT:['Kalutara','Western'],
 KY:['Kandy','Central'],MT:['Matale','Central'],NW:['Nuwara Eliya','Central'],
 GL:['Galle','Southern'],MH:['Matara','Southern'],HB:['Hambantota','Southern'],
 JA:['Jaffna','Northern'],KO:['Kilinochchi','Northern'],MB:['Mannar','Northern'],
 MP:['Mullaitivu','Northern'],VA:['Vavuniya','Northern'],
 APR:['Ampara','Eastern'],AR:['Ampara','Eastern'],BC:['Batticaloa','Eastern'],TC:['Trincomalee','Eastern'],
 KG:['Kurunegala','North Western'],PX:['Puttalam','North Western'],
 PR:['Polonnaruwa','North Central'],AD:['Anuradhapura','North Central'],
 MJ:['Monaragala','Uva'],BD:['Badulla','Uva'],RN:['Ratnapura','Sabaragamuwa'],KE:['Kegalle','Sabaragamuwa'],
};
const aliases:Record<string,string[]>={
 Colombo:['කොළඹ','கொழும்பு','Kolamba'],Negombo:['Negambo','මීගමුව','நீர்கொழும்பு','Meegamuwa'],
 Gampaha:['ගම්පහ','கம்பஹா'],Kandy:['මහනුවර','கண்டி','Mahanuwara'],Jaffna:['යාපනය','யாழ்ப்பாணம்','Yalpanam'],
 Galle:['ගාල්ල','காலி'],Trincomalee:['ත්‍රිකුණාමලය','திருகோணமலை','Trinco'],
 Batticaloa:['මඩකලපුව','மட்டக்களப்பு'],Kurunegala:['කුරුණෑගල','குருநாகல்'],
 Anuradhapura:['අනුරාධපුරය','அனுராதபுரம்'],Badulla:['බදුල්ල','பதுளை'],
 Ratnapura:['රත්නපුර','இரத்தினபுரி','Rathnapura'],Monaragala:['Moneragala'],
 Kilinochchi:['கிளிநொச்சி','කිලිනොච්චිය'],Kalutara:['කළුතර','களுத்துறை','Kaluthara'],
};
const normal=(text:string)=>text.normalize('NFC').toLowerCase().replace(/[\s.-]+/g,'');
const variants=new Map(Object.entries(aliases).flatMap(([name,list])=>list.map(alias=>[normal(alias),name] as const)));
type Area={town:string;district:string;province:string;postalCode?:string};
const lookup=new Map<string,Area[]>();
function add(town:string,code:string,postalCode?:string){
 const [district,province]=districts[code];
 const key=normal(town);
 const entries=lookup.get(key)??[];
 if(!entries.some(e=>e.district===district&&e.postalCode===postalCode))
   entries.push({town,district,province,postalCode});
 lookup.set(key,entries);
}
for(const [name,code,post] of directory)add(variants.get(normal(name))??name,code,post);
for(const [code,[name]] of Object.entries(districts))if(!lookup.has(normal(name)))add(name,code);
for(const name of ['Kolonnawa','Hanwella','Kesbewa','Ratmalana','Padukka'])if(!lookup.has(normal(name)))add(name,'CO');
for(const name of ['Katana','Divulapitiya','Mirigama','Minuwangoda','Dompe','Biyagama','Kelaniya'])if(!lookup.has(normal(name)))add(name,'GQ');
export function areaCandidates(address:string,postal?:string,district?:string){
 const clean=address.trim().replace(/(?:[, ]+Sri Lanka)?[, ]*$/i,'');
 const suffix=clean.match(/(?:^|[, ]+)(\d{5})$/)?.[1];
 const part=clean.replace(/[, ]+\d{5}$/,'').split(',').pop()??'';
 const key=normal(part);
 const postcode=postal||suffix;
 return (lookup.get(normal(variants.get(key)??part))??[]).filter(entry=>
  (!postcode||!entry.postalCode||entry.postalCode===postcode)&&(!district||normal(entry.district)===normal(district)));
}
export function localArea(address:string,postal?:string,district?:string){
 const candidates=areaCandidates(address,postal,district);
 if(candidates.length===1)return candidates[0];
}
