import test from 'node:test';
import assert from 'node:assert/strict';
import { preferEnglishEvidence } from '../src/lib/documents/scan';
import { candidate, mergeDraft } from '../src/lib/onboarding/intake';

test('non-English NIC evidence cannot produce an English surname', () => {
  const fields = mergeDraft({}, { full_legal_name: candidate('සමන් පෙරේරා') });
  assert.equal(fields.surname, undefined);
  assert.equal(fields.full_legal_name.value, 'සමන් පෙරේරා');
});

test('focused OCR can supply a labelled English name without replacing identifiers or valid names', () => {
  const fields = {full_legal_name: candidate('சமன்'), nic_number: candidate('900010001V')};
  preferEnglishEvidence(fields, {full_legal_name: candidate('Test 001')});
  assert.equal(fields.full_legal_name.value, 'சமன்');
  preferEnglishEvidence(fields, {full_legal_name: candidate('Test Applicant'), nic_number: candidate('wrong')});
  preferEnglishEvidence(fields, {full_legal_name: candidate('Different Applicant')});
  assert.equal(fields.full_legal_name.value, 'Test Applicant');
  assert.equal(fields.nic_number.value, '900010001V');
});
