import assert from 'node:assert/strict';
import test from 'node:test';
import { applicationDate, birthCorrection, displayDate } from '../src/lib/onboarding/dates';
import { applyDraftChange, prepareDraftChange } from '../src/lib/onboarding/draft-edits';
import { applicationForm } from '../src/lib/onboarding/application';
import { extractPage, groundedSuggestions } from '../src/lib/documents/scan';
import { activeDocument, evidenceSources, validReplacement } from '../src/lib/documents/slots';
import { candidate, mergeDraft } from '../src/lib/onboarding/intake';

test('chat and NIC day-first dates resolve to the same persisted application field', () => {
  for (const phrase of ['my birth day is 05/11/2002', 'Update my birthday to 5.11.2002.',
    'I was born on 2002-11-05', 'DOB: 05-11-2002', 'My date of birth is 05/11/2002']) {
    assert.equal(birthCorrection(phrase), '2002-11-05');
  }
  const draft = { date_of_birth: {...candidate('2002-05-11', 'nic_front · OCR'), confirmed: true} };
  const change = prepareDraftChange('my birth day is 05/11/2002', draft)!;
  const corrected = applyDraftChange(draft, change)!;
  assert.equal(corrected.date_of_birth.original, '2002-05-11');
  assert.equal(displayDate(corrected.date_of_birth.value), '5 November 2002');
  assert.equal(applicationForm(corrected).details.date_of_birth, '2002-11-05');
  const printed = extractPage('nic_front', 'Date of Birth: 05/11/2002', 1);
  assert.equal(printed.date_of_birth.value, '2002-11-05');
  assert.equal(mergeDraft(corrected, printed).date_of_birth.conflict, undefined);
  assert.equal(applyDraftChange(corrected, change), null);
  assert.equal(applicationDate('29/02/2001'), null);
  assert.equal(applicationDate('29/02/2000'), '2000-02-29');
  assert.equal(birthCorrection('My friend was born on 11/05/2002'), null);
  assert.equal(prepareDraftChange('my dob is 31/04/2002', draft), null);
});

test('one active document per slot, including bank aliases and reloaded source fields', () => {
  const rows = [{ id: 'a', documentType: 'bank_proof', isActive: true },
    { id: 'b', documentType: 'nic_front', isActive: false }];
  assert.equal(activeDocument(rows, 'bank_passbook')?.id, 'a');
  assert.equal(validReplacement(rows, 'bank_statement'), false);
  assert.equal(validReplacement(rows, 'bank_statement', 'a'), true);
  assert.equal(validReplacement(rows, 'bank_statement', 'b'), false);
  assert.equal(validReplacement(rows, 'nic_front', 'a'), false);
  assert.equal(validReplacement(rows, 'nic_front'), true);
  assert.deepEqual(evidenceSources({bank_name: {...candidate('Test'), previousSource:'bank_statement · PDF · abc'}}, 'bank_passbook'), ['bank_statement · PDF · abc']);
});

test('Groq suggestions require a matching source page, excerpt and allowed field', () => {
  const page = { pageNumber: 1, text: 'DOB: 05/11/2002' };
  const field = { fieldKey:'dateOfBirth', sourcePage:1, value:'05/11/2002', supportingText:page.text };
  const result = groundedSuggestions('nic_front', [page], [field]);
  assert.equal(result.date_of_birth.value, '2002-11-05');
  assert.ok(!result.date_of_birth.confirmed);
  for (const patch of [{value:'11/05/2002'}, {sourcePage:2}, {unreadable:true}, {fieldKey:'selected_broker'},
    {supportingText:'Not present'}, {uncertaintyReasons:['blurred']}])
    assert.deepEqual(groundedSuggestions('nic_front', [page], [{...field,...patch}]), {});
});
