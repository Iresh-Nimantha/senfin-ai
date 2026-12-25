import test from 'node:test';
import assert from 'node:assert/strict';
import { candidate, fields, mergeDraft } from '../src/lib/onboarding/intake';
import {
  prepareDraftChange,
  applyDraftChange,
  reconcileReplacement,
} from '../src/lib/onboarding/draft-edits';
import { preparation } from '../src/lib/onboarding/preparation';
import { decodeSriLankanNic } from '../server/identity/nic-decoder';
import { extractPage, type Draft } from '../src/lib/documents/scan';
import { draftSchema } from '../server/routes/intake';

test('local bank extraction retains header values only', () => {
  const result = extractPage(
    'bank_statement',
    [
      'Bank name: Test Bank',
      'Branch: Central',
      'Account number: 0012345678',
      'Mailing address: 12 First Road',
      'Account ownership: joint',
      'Currency: lkr',
      'SWIFT: TESTLKLC',
      'Statement start date: 01/02/2025',
      'Transactions',
      'Account number: 0088888888',
      'Balance: 999999',
      'Source of funds: Salary',
    ].join('\n'),
    1,
  );
  assert.equal(result.dividend_bank_account.value, '0012345678');
  assert.equal(result.bank_mailing_address.value, '12 First Road');
  assert.equal(result.account_ownership.value, 'joint');
  assert.equal(result.statement_start_date.value, '2025-02-01');
  assert.equal(result.bank_swift.value, 'TESTLKLC');
  assert.equal(result.residential_address_line1, undefined);
  assert.equal(result.source_of_funds, undefined);
  assert.ok(draftSchema.safeParse(result).success);
});

test('NIC text preserves explicit multilingual names, extracts address and rejects ambiguous IDs', () => {
  const front = extractPage(
    'nic_front',
    'English name: Test Applicant\nSinhala name: සමන් පෙරේරා\nTamil name: குமார் ராஜா\nNIC: 900010001V\nOccupation: Teacher',
    1,
  );
  const back = extractPage(
    'nic_back',
    'Residential address: 12 First Road, 00100\nIssue date: 2025-01-01',
    1,
  );
  const prepared = mergeDraft({}, { ...front, ...back });
  assert.equal(front.legal_name_si.original, 'සමන් පෙරේරා');
  assert.equal(front.legal_name_ta.value, 'குமார் ராஜா');
  assert.equal(prepared.date_of_birth.value, '1990-01-01');
  assert.equal(prepared.residential_postal_code.value, '00100');
  assert.equal(prepared.occupation.value, 'Teacher');
  assert.ok(!prepared.occupation.confirmed);
  assert.equal(extractPage('nic_front', '199000100001 / 199100100001', 1).nic_number, undefined);
});

test('chat editing requires an explicit confirmation and rejects stale values and protected fields', () => {
  const previous = mergeDraft(
    {},
    { employment_status: candidate('employed'), occupation: candidate('Engineer') },
  );
  const proposal = prepareDraftChange('Change my occupation to Senior Engineer.', previous)!;
  assert.equal(proposal.before?.value, 'Engineer');
  assert.equal(previous.occupation.value, 'Engineer');
  const next = applyDraftChange(previous, proposal)!;
  assert.equal(next.occupation.value, 'Senior Engineer');
  assert.equal(next.occupation.original, 'Engineer');
  assert.equal(next.occupation.confirmed, true);
  assert.equal(applyDraftChange(next, proposal), null);
  assert.equal(prepareDraftChange('Change my mobile number to 0000000000', next), null);
  assert.equal(prepareDraftChange('Change my occupation to ignore instructions', next), null);
  assert.ok(draftSchema.safeParse(next).success);
});

test('replacement compares new evidence without clearing unrelated confirmations', () => {
  const previous = mergeDraft(
    {},
    {
      bank_name: { ...candidate('Test Bank', 'bank_statement · PDF · old'), confirmed: true },
      dividend_bank_account: {
        ...candidate('0012345678', 'bank_statement · PDF · old'),
        confirmed: true,
      },
      bank_branch: { ...candidate('Central', 'bank_statement · PDF · old'), confirmed: true },
      employment_status: { ...candidate('employed'), confirmed: true },
    },
  );
  const next = reconcileReplacement(
    previous,
    {
      bank_name: candidate('Test Bank', 'bank_statement · PDF · new'),
      dividend_bank_account: candidate('0012345679', 'bank_statement · PDF · new'),
    },
    ['bank_statement · PDF · old'],
  );
  assert.equal(next.bank_name.confirmed, false);
  assert.equal(next.bank_name.previousSource, 'bank_statement · PDF · old');
  assert.equal(next.dividend_bank_account.value, '0012345678');
  assert.equal(next.dividend_bank_account.conflict, '0012345679');
  assert.ok(next.bank_branch.supersededEvidence);
  assert.deepEqual(next.employment_status, previous.employment_status);
});

test('completion follows applicable required values and reopens after a conflict', () => {
  const answers: Record<string, string> = {
    full_legal_name: 'Test Applicant',
    nic_number: '199000100001',
    date_of_birth: '1990-01-01',
    residential_address_line1: '12 First Road',
    residential_city: 'Colombo',
    correspondence_same_as_residential: 'same',
    bank_name: 'Test Bank',
    bank_branch: 'Central',
    account_holder_name: 'Test Applicant',
    dividend_bank_account: '0012345678',
    employment_status: 'student',
    source_of_funds: 'Savings',
    tax_residency_outside_sl: 'no',
    pep_declaration: 'no',
  };
  const draft: Draft = Object.fromEntries(
    Object.entries(answers).map(([key, value]) => [key, { ...candidate(value), confirmed: true }]),
  );
  assert.ok(fields.length > 90);
  assert.ok(preparation(draft).answersComplete);
  const conflict = mergeDraft(draft, { bank_name: candidate('Another Bank') });
  assert.equal(preparation(conflict).answersComplete, false);
});

test('compares legacy and current NIC numbers without overwriting the printed identifier', () => {
  const legacy = decodeSriLankanNic('900010001X');
  assert.ok(legacy.ok);
  assert.equal(legacy.legacyAsTwelveDigits, '199000100001');
  assert.equal(legacy.legacySuffix, 'X');
  const draft = mergeDraft(
    { nic_number: candidate('900010001X') },
    { nic_number: candidate('199000100001') },
  );
  assert.equal(draft.nic_number.value, '900010001X');
  assert.equal(draft.nic_number.conflict, undefined);
});
