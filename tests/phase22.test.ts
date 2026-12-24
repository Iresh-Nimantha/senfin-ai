import test from 'node:test';
import assert from 'node:assert/strict';
import { candidate, mergeDraft, understand } from '../src/lib/onboarding/intake';
import { confirmationBatch, preparation } from '../src/lib/onboarding/preparation';
import { extractPage } from '../src/lib/documents/scan';

test('documents and explicit conversation populate a single review with remaining applicable questions', () => {
  const draft = mergeDraft(mergeDraft({}, understand('I am a student')), {
    ...extractPage('nic_front', 'Full name： Test Applicant\nNIC: 199000100001', 1),
    ...extractPage('nic_back', 'Residential address: No. 42, First Road, 01234', 1),
  });
  const state = preparation(draft);
  assert.equal(draft.date_of_birth.value, '1990-01-01');
  assert.equal(draft.building_number.value, '42');
  assert.equal(draft.residential_postal_code.value, '01234');
  assert.equal(draft.building_number.confirmed, undefined);
  assert.equal(draft.source_of_funds, undefined);
  assert.ok(!state.questions.some((field) => field.key === 'employer_name'));
  assert.ok(state.questions.some((field) => field.key === 'source_of_funds'));
  assert.ok(
    !state.questions.some((field) => field.key === 'full_legal_name' && field.status === 'Missing'),
  );
  assert.equal(
    state.groups.filter((group) => group.rows.some((field) => field.key === 'nic_number')).length,
    1,
  );
  assert.ok(state.missingEvidence.some((item) => item.type === 'bank_proof'));
  assert.ok(!state.missingEvidence.some((item) => item.type === 'nic_back'));
});

test('category confirmation excludes declarations, questionable OCR and existing conflicts', () => {
  const draft = mergeDraft(
    {},
    {
      nic_number: { ...candidate('199000100001'), confidence: 55 },
      bank_name: { ...candidate('First Bank'), conflict: 'Second Bank' },
      bank_branch: candidate('Central'),
      pep_declaration: candidate('no'),
      fatca_us_person: candidate('No'),
    },
  );
  const batch = confirmationBatch(draft, Object.keys(draft));
  assert.deepEqual(Object.keys(batch), ['bank_branch']);
  assert.ok(batch.bank_branch.confirmed);
  assert.equal(preparation(draft).next?.key, 'bank_name');
});

test('changing residential evidence replaces provisional components and keeps explicit answers', () => {
  const before = mergeDraft({}, { residential_address_line1: candidate('No. 42, First Road, 01234') });
  const after = mergeDraft(before, { residential_address_line1: candidate('7 Second Street') }, true);
  assert.equal(after.building_number.value, '7');
  assert.equal(after.residential_postal_code, undefined);
  const same = preparation(mergeDraft(after, { correspondence_same_as_residential: candidate('same') }));
  assert.ok(!same.questions.some((field) => field.key === 'correspondence_address_line1'));
});
