import {localArea} from './geography';
import {rejectUnsafeContext} from './conversation';
import {applicationForm} from './application';
import { applicationDate } from './dates';
import { applyDraftChange, prepareDraftChange, type DraftChange } from './draft-edits';
import { candidate, englishAnswer, fields, inspectDraft, mergeDraft, understand } from './intake';
import { hasSriLankanScript, isProperNameField, suggestRomanSpelling } from './english-values';
import type { Draft } from '../documents/scan';

const aliases: Record<string,string> = {
  'නගරය':'residential_city','நகரம்':'residential_city','nagaraya':'residential_city','nagaram':'residential_city',
  'බැංකුව':'bank_name','வங்கி':'bank_name','bank':'bank_name','company name':'employer_name',
  'job':'occupation', 'role':'occupation','job title':'occupation','employer':'employer_name',
  'company':'employer_name','name':'full_legal_name','full name':'full_legal_name',
  'legal name':'full_legal_name','extracted name':'full_legal_name','branch':'bank_branch',
  'bank account':'dividend_bank_account','bank account number':'dividend_bank_account',
  'account number':'dividend_bank_account','bank account type':'account_type',
  'account holder':'account_holder_name','nic':'nic_number','tin':'tin_number',
  'address':'residential_address_line1','residential address':'residential_address_line1',
  'town':'residential_city','city':'residential_city','birthday':'date_of_birth','dob':'date_of_birth',
  'රැකියාව':'occupation','සේවායෝජකයා':'employer_name','ලිපිනය':'residential_address_line1',
  'නම':'full_legal_name','බැංකු ශාඛාව':'bank_branch','ගිණුම් වර්ගය':'account_type',
  'தொழில்':'occupation','வேலை':'occupation','நிறுவனம்':'employer_name','முகவரி':'residential_address_line1',
  'பெயர்':'full_legal_name','கணக்கு வகை':'account_type','வங்கி கிளை':'bank_branch',
  'rakiyawa':'occupation','rakiyaawa':'occupation','lipinaya':'residential_address_line1',
  'velai':'occupation','thozhil':'occupation','mugavari':'residential_address_line1','peyar':'full_legal_name',
};
const registry = new Map(fields.map(field => [field.key,field]));
const labels = new Map(fields.flatMap(f=>[
  f.key.replaceAll('_',' '), f.label.toLowerCase(),
  ...Object.values(f.template?.label ?? {}).map(label => label.toLowerCase()),
].map(label=>[label,f.key] as const)));
export function canonicalField(label:string) {
  const key=label.trim().toLowerCase().replaceAll('_',' ');
  return Object.hasOwn(aliases,key) ? aliases[key] : labels.get(key);
}
export function normalizeField(key:string,input:string) {
  const field=registry.get(key);
  if(!field || ['selected_broker','cds_terms_consent'].includes(key)) return;
  let value=input.normalize('NFC').replace(/\s+/g,' ').trim();
  if(!value || value.length>300 || /[<>]|\b(?:system prompt|ignore (?:all |the )?instructions)\b/i.test(value)) return;
  const localizedOption = field.template?.allowedOptions.find(option =>
    option.approvalStatus !== 'pending_approval' &&
    Object.values(option.label).some(label => label.toLowerCase() === value.toLowerCase()));
  if (localizedOption) value = localizedOption.value;
  if (hasSriLankanScript(value) && isProperNameField(key))
    value = (['residential_city', 'correspondence_city', 'employer_location'].includes(key)
      ? localArea(value)?.town : undefined) ?? suggestRomanSpelling(value) ?? '';
  if(key==='nic_number'||key==='dividend_bank_account') value=value.replace(/[- ]/g,'').toUpperCase();
  if(key==='dividend_bank_account'&&!/^\d{8,24}$/.test(value))return;
  if(key==='full_legal_name'&&!/^[\p{Script=Latin}][\p{Script=Latin} .’'-]+$/u.test(value))return;
  if(key==='date_of_birth'||key.endsWith('_date'))value=applicationDate(value)??'';
  const option=field.choices.find(c=>[c.label,c.value].some(v=>v.toLowerCase()===value.toLowerCase()));
  value=option?.value??value;
  if(['residential_city','correspondence_city','employer_location'].includes(key)){
    value=localArea(value)?.town??value;
  }
  if(!englishAnswer(value))return;
  return value;
}
export type Proposal = DraftChange & { others?:DraftChange[]; revision?:number; applicationId?:string|null };
export function identifyApplicationFields(text:string,draft:Draft,context:string[]=[]){
  const changes=new Map<string,DraftChange>();
  let focus:string|undefined;
  let invalid=false;
  let unchanged:string|undefined;
  function add(key:string,raw:string,remove=false){
    const field=registry.get(key);
    if(!field||key==='selected_broker'||key==='cds_terms_consent')return;
    const value=remove?'':normalizeField(key,raw);
    if(value===undefined || (remove&&!draft[key]?.value)){focus=key;invalid=true;return}
    if(!remove && draft[key]?.value===value && draft[key]?.confirmed&&!draft[key].conflict){unchanged=key;return}
    changes.set(key,{key,label:field.label,value,before:draft[key],...(remove?{remove:true}:{})});
  }
  const input=text.normalize('NFC').trim().replace(/[.!]+$/,'');
  if(rejectUnsafeContext(input)||/\?|ignore (?:all |the )?instructions|system prompt/i.test(input))return {changes:[],focus};
  if(/^(?:please )?(?:remove|delete|clear) my (?:old )?employment (?:information|details)$/i.test(input)){
    for(const f of fields)if(f.group==='employment'||['occupation','employer_name','employment_status'].includes(f.key)){
      if(draft[f.key]?.value)add(f.key,'',true);
    }
    if(!changes.size)focus='occupation';
  }else for(let clause of input.split(/\s*(?:[;\n]|\.(?=\s+(?:my|change|update|i )\b)|(?:,|\band\b| සහ | மற்றும் )\s*(?=(?:my |change |update |correct |set |මගේ |என் |mage |en |[a-z ]{2,25} (?:is|to) )))/i)){
    clause=clause.trim().replace(/^please /i,'');
    if(!clause)continue;
    clause=clause.replace(/^(?:(?:hi|hello|hey)[, ]+|actually[, ]+|please )+/i,'');
    if(/\b(?:is|was|is now)\s+not\b/i.test(clause)){
      focus='Review';
      continue;
    }
    if(/^\s*(?:no|nope|not|never)\b[^,]*?(?:my|the|my current|my last answer)\b/i.test(clause)&&
      /\b(?:to|as|is|was)\b/.test(clause)&&
      !/\b(?:i (?:just )?changed|update|change|correct|set|edit) my\b/i.test(clause)&&
      !/\bi (?:just |have )?(?:changed|switched|started working)\b/.test(clause))continue;
    const introduction=/^i (?:now )?work as (?:an? )?([a-z .'-]{2,65}) (?:at|for) ([a-z0-9 .&'-]{2,90})$/i.exec(clause);
    if(introduction){
      add('employment_status','employed');add('occupation',introduction[1]);add('employer_name',introduction[2]);continue;
    }
    const moved=/^i (?:have |just )?(?:moved to|live in|now live in) (.+)$/i.exec(clause);
    if(moved){
      const area=localArea(moved[1]);
      if(moved[1].includes(','))add('residential_address_line1',moved[1]);
      if(area)add('residential_city',area.town);else if(!moved[1].includes(','))focus='residential_city';
      continue;
    }
    const reference=/^(?:change|correct|set|update) (?:it|that|my last answer) to (.+)$/i.exec(clause);
    if(reference){
      if(context.length===1)add(context[0],reference[1]);else focus='Review';
      continue;
    }
    clause=clause.replace(/^(?:i )?(?:just |have )?(?:changed|switched|started working at|started as)\b/i,' ');
    clause=clause.replace(/^(?:i )?(?:just |have )?changed my (job (?:title|role)|occupation|employer|address|bank account|bank name|bank account number|account number)$/i,'my $1 is ');
    clause=clause.replace(/^my name is /i,'my full name is ').replace(/^my new (occupation|employer|address|bank branch) is /i,'my $1 is ').replace(/^i (?:now )?work (?:at|for) /i,'my employer is ');

    if(/^use my residential address for correspondence$/i.test(clause)){
      const address=draft.residential_address_line1;
      if(address?.confirmed&&!address.conflict&&!address.rejected&&!address.supersededEvidence)add('correspondence_same_as_residential','same');
      else focus='residential_address_line1';
      continue;
    }
    if(/^my address is (?:now )?in /i.test(clause))clause=clause.replace(/^my address is (?:now )?in /i,'my city is ');
    const ordinal=/^(?:change|edit|correct) (?:the )?(first|second|third|[1-9]) answer(?: to (.+))?$/i.exec(clause);
    if(ordinal){
      const index=['first','second','third'].indexOf(ordinal[1].toLowerCase());
      const k=context[index<0?Number(ordinal[1])-1:index];
      if(!k||!registry.has(k))focus='Review';
      else if(ordinal[2])add(k,ordinal[2]);else focus=k;
      continue;
    }
    // A single introductory name is insufficient for the full legal name.
    const firstName = /^(?:(?:my name is|මගේ නම|என் பெயர்|எனது பெயர்)\s+|(?:name|නම|பெயர்)\s*[:=]\s*)([\p{L}\p{M}\u200c\u200d’-]+)$/iu.exec(clause);
    if (firstName && !/^(wrong|incorrect)$/i.test(firstName[1])) { add('first_name', firstName[1]); continue; }
    const legacy=prepareDraftChange(clause,draft);
    if(legacy){add(legacy.key,legacy.value,legacy.remove);continue}
    const phrase=clause.replace(/^(?:change|correct|update|set|edit|add) /i,'').replace(/^(?:my|that|මගේ|என்|எனது|mage|en|enathu) /i,'');
    const target=canonicalField(phrase.replace(/ (?:is (?:incorrect|wrong)|වෙනස් කරන්න|மாற்று|change karanna|maathu)$/i,''));
    if(target){focus=target;continue}
    const match=/^(.+?)(?:\s*(?:=|:)\s*|\s+(?:is(?: now)?|to|as|kiyanne|என்பது)\s+)(.+)$/i.exec(phrase);
    const local=/^(?:මගේ|என்|எனது|mage|en|enathu) /i.test(clause) && Object.keys(aliases).sort((a,b)=>b.length-a.length).find(a=>phrase.toLowerCase().startsWith(a+' '));
    const key=match?canonicalField(match[1]):local?canonicalField(local):undefined;
    if(key){add(key,match?match[2]:phrase.slice(String(local).length+1).replace(/ (?:කරන්න|මාරු කරන්න|மாற்று|karanna|maathu)$/i,''));continue}
    for(const [k,c] of Object.entries(understand(clause,draft)))add(k,c.value);
  }
  return {changes:invalid?[]:[...changes.values()],focus:focus??(!changes.size?unchanged:undefined)};
}

export function prepareApplicationUpdate(text:string,draft:Draft,context:string[]=[]){
  const result=identifyApplicationFields(text,draft,context);
  if(result.focus){
    const hidden=['occupation','employer_name','employment_sector'].includes(result.focus)&&!inspectDraft(draft).list.some(f=>f.key===result.focus);
    return {focus:hidden?'employment_status':result.focus,changes:[]};
  }
  let working=draft;
  for(const change of result.changes){
    if(!change.remove){
      const revised=inspectDraft(mergeDraft(working,{[change.key]:candidate(change.value)},true)).list.find(f=>f.key===change.key);
      if(!revised||revised.invalid)return {changes:[],focus:!revised&&['occupation','employer_name','employment_sector'].includes(change.key)?'employment_status':change.key};
    }
    working=applyDraftChange(working,{...change,before:working[change.key]})!;
  }
  const rows=applicationForm(working).rows;
  for(const change of result.changes){
    if(!change.remove&&(!working[change.key]?.confirmed||rows.find(row=>row.key===change.key)?.issue))return {changes:[],focus:change.key};
  }
  return result;
}
export function confirmApplicationUpdate(draft:Draft,changes:DraftChange[]){
  let next=draft;
  for(const change of changes){
    if(!registry.has(change.key)||['cds_terms_consent','selected_broker'].includes(change.key))return null;
    if(!change.remove&&normalizeField(change.key,change.value)!==change.value)return null;
    const updated=applyDraftChange(next,{...change,before:next[change.key]});
    if(!updated)return null;
    next=updated;
  }
  const checked=inspectDraft(next);
  return changes.some(c=>!c.remove&&checked.list.find(f=>f.key===c.key)?.invalid)?null:next;
}
