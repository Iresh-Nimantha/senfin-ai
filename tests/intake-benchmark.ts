// Synthetic deterministic component check. Run with node --import tsx tests/intake-benchmark.ts
import { strict as assert } from 'node:assert';
import { inspectDraft, candidate, mergeDraft } from '../src/lib/onboarding/intake';
import { extractPage, type Draft } from '../src/lib/documents/scan';

const target: Record<string,string> = {
  full_legal_name:'Test Applicant', nic_number:'199000100001', date_of_birth:'1990-01-01',
  bank_name:'Test Bank', bank_branch:'Central', account_holder_name:'Test Applicant',
  dividend_bank_account:'0012345678', account_currency:'LKR',
};
const extracted = {
  ...extractPage('nic_front','Full name: Test Applicant\nNIC: 199000100001\nDOB: 1990-01-01',1),
  ...extractPage('bank_proof','Bank name: Test Bank\nBranch: Central\nAccount holder: Test Applicant\nAccount number: 0012345678\nCurrency: LKR',1),
};
const matches=Object.entries(target).filter(([k,v])=>extracted[k]?.value===v).length;
assert.equal(matches,8);
const draft=mergeDraft({},extracted);
const derived=Object.keys(draft).filter(k=>!extracted[k]).length;
const triggered=['employer_name','occupation','foreign_tax_jurisdiction','pep_details','correspondence_city','correspondence_address_line1'];
const conditions=inspectDraft({
  employment_status:candidate('employed'), tax_residency_outside_sl:candidate('yes'),
  pep_declaration:candidate('yes'),correspondence_same_as_residential:candidate('different'),
});
for(const key of triggered) assert.ok(conditions.tasks.some(t=>t.key===key && t.status==='Missing'));
const conflicts=['bank_name','nic_number','dividend_bank_account','date_of_birth'];
for(const key of conflicts){
  assert.ok(mergeDraft(draft,{[key]:candidate('Mismatch')})[key].conflict);
  assert.ok(!mergeDraft(draft,{[key]:candidate(target[key])})[key].conflict);
}
let simulated:Draft={};
const questions:string[]=[];
for(const value of ['Yes','Resident','Sri Lankan','No','employed','Teacher','Long-term savings','Yes']){
  const key=inspectDraft(simulated).tasks[0].key;
  questions.push(key);
  simulated=mergeDraft(simulated,{[key]:{...candidate(value),confirmed:true}},true);
}
console.log({matches,derived,missing:triggered.length,conflicts:conflicts.length,questions,repeated:questions.length-new Set(questions).size});
