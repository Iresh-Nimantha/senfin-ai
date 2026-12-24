import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPage } from '../src/lib/documents/scan';
import { applicationForm } from '../src/lib/onboarding/application';
import { candidate, evidenceChecks, mergeDraft } from '../src/lib/onboarding/intake';
import { savedDetailsSection } from '../src/lib/onboarding/conversation';
import { summarizePreparation } from '../server/agent/preparation-progress';

test('NIC and statement retain separate multiline evidence and match formatting', () => {
  const nic = extractPage('nic_back', 'Address: 12 Main Road,\nKandy\nDate of issue: 2020-01-01', 1);
  const bank = extractPage('bank_statement', "Account holder’s name: Test Perera\nCustomer address: 12 Main Rd.\nKandy\nAccount No: 000123456789\nTransactions\nAddress: Other", 1);
  const draft = mergeDraft({ full_legal_name: candidate('Test Perera') }, { ...nic, ...bank });
  assert.equal(draft.residential_address_line1.value, '12 Main Road, Kandy');
  assert.equal(draft.residential_city.value, 'Kandy');
  assert.equal(draft.bank_mailing_address.value, '12 Main Rd., Kandy');
  assert.equal(evidenceChecks(draft).sameAddress, true);
  assert.equal(evidenceChecks(draft).name, 'aligned');
  assert.equal(draft.matches_nic_address, undefined);
  assert.equal(evidenceChecks({...draft, bank_mailing_address: candidate('15 Main Road, Kandy')}).sameAddress, false);
  assert.equal(evidenceChecks({...draft, full_legal_name: {...draft.full_legal_name, conflict:'Other'}}).name, undefined);
  assert.equal(summarizePreparation(draft)?.bank.accountNumberOnFile, true);
  assert.doesNotMatch(JSON.stringify(summarizePreparation(draft)), /000123456789|Perera|Kandy/);
});

test('private lookups include Unicode hyphens and avoid intercepting corrections', () => {
  for (const input of ['Do you have any bank‑account details on file for me?', 'What is my account number?', 'Remember my bank details?'])
    assert.equal(savedDetailsSection(input), 'bank');
  assert.equal(savedDetailsSection('My bank is Example'), undefined);
  assert.equal(savedDetailsSection('Change my bank account'), undefined);
  assert.equal(savedDetailsSection('What is my NIC address?'), 'residential_address');
});

test('broker is fixed, unsupported spellings and unconfirmed fields stay out of the payload', () => {
  const form = applicationForm({
    selected_broker: {...candidate('Other broker'), confirmed: true},
    full_legal_name: {...candidate('කමල්'), confirmed: true},
    bank_name: candidate('Test Bank'),
  });
  assert.equal(form.details.selected_broker, 'Senfin Securities Limited');
  assert.equal(form.details.full_name, undefined);
  assert.equal(form.details.bank_name, undefined);
  assert.equal(form.ready, false);
});
