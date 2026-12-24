import assert from 'node:assert/strict';
import test from 'node:test';
import { scanReadiness } from '../src/lib/documents/slots';
import { applicationForm } from '../src/lib/onboarding/application';
import { candidate, introductionAnswers, mergeDraft } from '../src/lib/onboarding/intake';
import { omitSource, optionalAnswer } from '../src/lib/onboarding/optional-answers';

const file = (documentType: string, state = 'blocked_gate') => ({documentType, state, preliminary:{ok:true}});
const identity = [file('nic_front'),file('nic_back')];
const resident = [...identity,file('bank_passbook')];

test('a scan waits for all required files and every selected upload', () => {
  assert.deepEqual(scanReadiness({}, identity, []).missing, ['bank_proof']);
  assert.equal(scanReadiness({}, resident, []).ready, true);
  for (const state of ['waiting','uploading','validating','finalizing','needs_confirmation','needs_replacement','failed','cancelled']) {
    assert.equal(scanReadiness({}, [...resident, file('selfie', state)], []).ready, false);
  }
  assert.equal(scanReadiness({}, [...resident, file('selfie', 'ready_for_extraction')], []).ready, true);
  const uploaded = [{id:'a', documentType:'bank_proof', isActive:true}];
  assert.equal(scanReadiness({}, identity, uploaded).ready, true);
  assert.equal(scanReadiness({}, [...identity,file('bank_statement','waiting')], uploaded).ready, false);
});

test('evidence requirements adapt to applicant category and conditional documents', () => {
  const foreign = {applicant_category:candidate('foreign_individual')};
  assert.deepEqual(scanReadiness(foreign, resident, []).missing, ['passport_bio','address_proof']);
  assert.equal(scanReadiness(foreign,[file('address_proof'),file('passport_bio'),file('bank_proof')],[]).ready,true);
  assert.deepEqual(scanReadiness({matches_nic_address:candidate('No'),tin_available:candidate('Yes')}, resident, []).missing,
    ['address_proof','tin_evidence']);
});

test('optional proposals have an explicit decision and never enter the payload automatically', () => {
  const draft = introductionAnswers('Software engineer', 'employed', 'I want to invest for long-term savings.');
  const form = applicationForm(draft);
  const designation = form.rows.find(row => row.key === 'designation')!;
  const suggestion = optionalAnswer(designation, draft);
  assert.ok(suggestion?.kind === 'suggestion');
  assert.equal(suggestion.text, 'Software engineer');
  assert.equal(form.details.designation, undefined);
  for (const row of form.rows.filter(row => !row.needed && !row.value))
    assert.ok(optionalAnswer(row, draft)?.text, row.key);
  const confirmed = mergeDraft(draft, {designation:{...suggestion.answer, confirmed:true}}, true);
  assert.equal(applicationForm(confirmed).details.designation, 'Software engineer');
  const revised = mergeDraft(confirmed, {occupation:candidate('Teacher')}, true);
  assert.equal(applicationForm(revised).details.designation, undefined);
  assert.equal(optionalAnswer(designation, revised)?.text, 'Teacher');
  const omitted = mergeDraft(revised, {designation:{...candidate('', omitSource), rejected:true}},true);
  assert.equal(optionalAnswer(designation, omitted)?.kind,'omitted');
  assert.equal(applicationForm(omitted).details.designation, undefined);
  assert.equal(optionalAnswer(designation, {...draft,occupation:{...draft.occupation, conflict:'Doctor'}})?.kind, 'omit');
});
