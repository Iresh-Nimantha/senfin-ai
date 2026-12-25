import { privateChatValue } from '../src/lib/onboarding/private-chat';
import test from 'node:test';
import assert from 'node:assert/strict';
import { candidate, fields, inspectDraft, mergeDraft, understand } from '../src/lib/onboarding/intake';
import { extractPage, type Draft } from '../src/lib/documents/scan';
import { draftSchema } from '../server/routes/intake';

test('introduction provides only six explicit suggestions', () => {
  const d = understand(
    'I work as a software engineer at a private company in Colombo. I want to invest some of my salary for long-term savings.',
  );
  assert.deepEqual(Object.fromEntries(Object.entries(d).map(([k, c]) => [k, c.value])), {
    employment_status: 'employed',
    employment_sector: 'Private',
    occupation: 'software engineer',
    employer_location: 'Colombo',
    source_of_funds: 'Salary',
    investment_objective: 'Long-term savings',
  });
  assert.deepEqual(understand('I am not employed. Can I invest my salary?'), {});
  assert.deepEqual(understand('What documents do I need?'), {});
});
for (const [description, status] of [
  ['a government employee', 'employed'],
  ['self-employed', 'self_employed'],
  ['a student', 'student'],
  ['retired', 'retired'],
  ['unemployed', 'unemployed'],
]) {
  test(description, () =>
    assert.equal(understand('I am ' + description).employment_status.value, status),
  );
}
test('bank fields preserve digits and suggest a name without verifying legal identity', () => {
  const bank = extractPage(
    'bank_proof',
    'Bank name: Example Bank\nBranch: Central\nAccount holder: Test Person\nAccount number: 0012345678\nCurrency: lkr',
    1,
  );
  assert.equal(bank.dividend_bank_account.value, '0012345678');
  assert.equal(bank.account_holder_name.value, 'Test Person');
  assert.equal(bank.account_currency.value, 'LKR');
  assert.equal(bank.full_legal_name.value, 'Test Person');
  assert.match(bank.full_legal_name.source,/Holder suggestion/);
  assert.ok(!bank.full_legal_name.confirmed);
  assert.ok(inspectDraft({ ...bank, full_legal_name: candidate('Another Person') }).notices.length);
});
test('NIC formats, empty OCR, cross-check, correction and stale dates', () => {
  assert.deepEqual(extractPage('nic_front', 'blurred', 1), {});
  const d = mergeDraft({}, extractPage('nic_front', 'NIC: 900010001V', 1));
  assert.equal(d.date_of_birth.value, '1990-01-01');
  const changed = mergeDraft(d, { nic_number: candidate('199100100001') }, true);
  assert.equal(changed.date_of_birth.value, '1991-01-01');
  assert.ok(inspectDraft({ ...changed, date_of_birth: candidate('1990-01-01') }).notices.length);
  assert.equal(inspectDraft({ nic_number: candidate('199199900001') }).tasks[0].status, 'Invalid');
});
test('confirmed answers survive scans, conflicts and rejection', () => {
  const old = { bank_name: { ...candidate('First'), confirmed: true } };
  const d = mergeDraft(old, { bank_name: candidate('Second') });
  assert.equal(d.bank_name.value, 'First');
  assert.equal(inspectDraft(d).tasks[0].status, 'Conflict');
  assert.equal(
    mergeDraft(
      { occupation: { ...candidate(''), rejected: true } },
      { occupation: candidate('Teacher') },
    ).occupation.value,
    '',
  );
  assert.deepEqual(draftSchema.parse(JSON.parse(JSON.stringify(d))), d);
});
test('conditional fields, compliance and no consent shortcut', () => {
  const d: Draft = {};
  for (const [k, v] of Object.entries({
    pep_declaration: 'yes',
    tax_residency_outside_sl: 'yes',
    correspondence_same_as_residential: 'different',
    employment_status: 'self_employed',
  }))
    d[k] = candidate(v);
  const keys = inspectDraft(d).tasks.map((t) => t.key);
  for (const key of [
    'pep_details',
    'foreign_tax_jurisdiction',
    'correspondence_address_line1',
    'business_name',
  ])
    assert.ok(keys.includes(key), key);
  assert.ok(!keys.includes('employer_name'));
  assert.ok(!fields.some((f) => f.key === 'cds_terms_consent'));
  assert.equal(inspectDraft(d).confirmed, 0);
  assert.equal(inspectDraft({}).tasks.filter((f) => f.required).length, inspectDraft({}).total);
});
test('no arbitrary identity, OTP, staff or consent keys', () => {
  for (const key of [
    'otp',
    'user_id',
    'email_address',
    'verified_phone_number',
    'cds_terms_consent',
    'staff_verified',
    'submitted',
    'constructor',
  ]) {
    assert.equal(draftSchema.safeParse({ [key]: candidate('yes') }).success, false);
  }
});

test('private messages do not enter chat', () => {
  for (const phrase of [
    'OTP 123456',
    '123456',
    'my NIC is 900010001V',
    'Account number: 00123456',
    '199000100001',
  ])
    assert.ok(privateChatValue(phrase));
  assert.equal(privateChatValue('How do I verify my mobile number?'), false);
});
test('changed parent removes stale confirmation, hidden answers do not count', () => {
  const draft = mergeDraft(
    {
      employment_status: candidate('employed'),
      employer_name: { ...candidate('Example'), confirmed: true },
    },
    { employment_status: candidate('student') },
    true,
  );
  assert.equal(draft.employer_name.confirmed, false);
  assert.ok(!inspectDraft(draft).list.some((f) => f.key === 'employer_name'));
  assert.equal(understand('I am a business owner').occupation.value, 'Business owner');
  assert.ok(
    inspectDraft({ tin_available: candidate('No'), tin_number: candidate('123456789') }).notices.length,
  );
});
