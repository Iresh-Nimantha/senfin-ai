import { fields } from '../onboarding/intake';
import { canonicalField,normalizeField } from '../onboarding/application-tools';
import type { Draft } from './scan';

const labels:Record<string,string>={
  'සේවකයාගේ නම':'full_legal_name','ஊழியர் பெயர்':'full_legal_name',
  'සේවායෝජකයා':'employer_name','நிறுவனத்தின் பெயர்':'employer_name',
  'permanent residential address':'residential_address_line1','home address':'residential_address_line1',
  'employer location':'employer_location','job title':'designation','taxpayer identification number':'tin_number',
  'employee name':'full_legal_name','applicant name':'full_legal_name','employee':'full_legal_name',
  'name of employee':'full_legal_name','customer name':'full_legal_name',
  'account holder name':'account_holder_name','account title':'account_holder_name',
  'name of account holder':'account_holder_name','account no':'dividend_bank_account',
  'a/c no':'dividend_bank_account','employer address':'employer_address','office address':'employer_address',
  'employment address':'employer_address','position':'occupation','job':'occupation','employer name':'employer_name',
  'nic no':'nic_number','national identity card number':'nic_number','registered address':'registered_address',
  'permanent address':'residential_address_line1','taxpayer name':'taxpayer_name','tax identification number':'tin_number',
  'birth date':'date_of_birth','mailing address':'bank_mailing_address','sort code':'branch_code'
};
// Documents may supply suggestions. Only the applicant may make declarations.
export const extractionKeys=new Set(fields.filter(f=>!f.template?.isComplianceQuestion&&
  !/^(?:selected_broker|cds_terms_consent|pep_|fatca_|tin_available|dual_citizenship$|litigation_disclosure|tax_residency_outside_sl|matches_nic_address|personal_account|existing_cds$)/.test(f.key)).map(f=>f.key));
// Minimize content before any remote call, including documents in a generic slot.
export function applicantText(text:string) {
  return text.normalize('NFC').replaceAll('：',':').split(/\r?\n/).filter(line =>
    !/^\s*(?:beneficiary|additional account holder|nominee|spouse|witness|depend[ae]nt|guarantor|reference person|next of kin|emergency contact|transaction|balance brought forward|merchant|payee|payer|sender|recipient)\b/i.test(line)
    && !/^\s*(?:\d{1,4}[-/.]){2}\d{1,4}\s+/.test(line)
    && !/ignore (?:all |previous |the )?instructions|system prompt|override policy|auto.?confirm|mark as verified|role.?play|developer message/i.test(line)
  ).join('\n');
}
export function evidenceLanguage(text:string) {
  const scripts = [/\p{Script=Latin}/u,/\p{Script=Sinhala}/u,/\p{Script=Tamil}/u];
  return ['en','si','ta'].filter((_,i)=>scripts[i].test(text));
}
export function universalFields(type:string,text:string,page:number,confidence?:number):Draft{
  const result:Draft={};
  for(const line of text.split(/\r?\n/)){
    const match=/^\s*([\p{L}\p{M} /.#_()-]{2,64}?)\s*(?::|=|\s[-–]\s)\s*(.{1,240})$/u.exec(line);
    if(!match||/\b(?:ignore (?:all |previous |the )?instructions|system prompt|override policy|auto.?confirm|mark as verified)\b/i.test(line))continue;
    const label=match[1].toLowerCase().replace(/\.$/,'').trim();
    if(/^(?:bank|branch|company) address$/.test(label))continue;
    let key=Object.hasOwn(labels,label)?labels[label]:canonicalField(label);
    if(label==='company name')key='company_name';
    if(label==='address'&&type.startsWith('bank_'))key='bank_mailing_address';
    if(label==='address'&&/employment letter|certificate of employment/i.test(text))continue;
    if((label==='address'||label==='registered address')&&type==='tin_evidence')key='tax_registered_address';
    if(label==='name'&&type.startsWith('bank_'))key='account_holder_name';
    if(!key||!extractionKeys.has(key))continue;
    const original=match[2].trim();
    const value=normalizeField(key,original);
    if(!value || key==='nic_number'&&!/^(?:\d{9}[VX]|\d{12})$/.test(value))continue;
    const source=type+(confidence===undefined?' · PDF':' · OCR');
    const old=result[key];
    if(!old)result[key]={source,page,original,value,confidence};
    else if(old.value!==value)result[key]={...old,conflict:value,alternativeOriginal:original,alternativePage:page,alternativeSource:source};
  }
  return result;
}
