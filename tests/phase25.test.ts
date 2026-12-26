import test from 'node:test';
import assert from 'node:assert/strict';
import type { Express, RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { registerApplicationFill } from '../server/routes/application-fill';
import { applicationForm, acceptedQuestionnaireValues, applicationStages } from '../src/lib/onboarding/application';
import { lookupBankRouting } from '../src/lib/onboarding/bank-directory';
import { prepareDraftChange, applyDraftChange } from '../src/lib/onboarding/draft-edits';
import { candidate, inspectDraft, mergeDraft, understand } from '../src/lib/onboarding/intake';
import { privacyIntent } from '../src/lib/privacy';
import type { Draft } from '../src/lib/documents/scan';
import { extractPage } from '../src/lib/documents/scan';
import { pdfRows } from '../src/lib/documents/pdf-rows';
import { checkSubmission } from '../server/routes/submission-check';

test('resident broker review exposes all mandatory questions and accepts account lengths supported by both forms and storage', () => {
  const draft = fixture();
  draft.applicant_category = { ...candidate('resident_individual'), confirmed: true };
  for (const digits of ['00123456', '0012345678', '0'.repeat(24)]) {
    draft.dividend_bank_account = { ...candidate(digits), confirmed: true };
    const form = applicationForm(draft);
    assert.ok(form.pending.some(row => row.key === 'investment_strategy' && row.needed));
    assert.ok(!form.blockers.some(issue => issue.includes('required field')));
    assert.equal(form.details.account_number, digits);
  }
  for (const invalid of ['0123456', '1'.repeat(25), '00123456x']) {
    draft.dividend_bank_account = { ...candidate(invalid), confirmed: true };
    assert.ok(applicationForm(draft).pending.some(row => row.key === 'dividend_bank_account' && row.issue));
  }
});

test('CDS category forms apply distinct checklists and resident account formatting preserves evidence', () => {
  const draft = fixture();
  const answer = (value: string) => ({ ...candidate(value), confirmed: true });
  draft.applicant_category = answer('resident_individual');
  const resident = applicationForm(draft);
  assert.equal(resident.details.account_number, '234567812345');
  assert.equal(draft.dividend_bank_account.value, '001234567812345');
  assert.ok(resident.pending.some(row => row.key === 'names_denoted_by_initials'));
  assert.ok(resident.pending.some(row => row.key === 'litigation_disclosure'));
  draft.applicant_category = answer('foreign_individual');
  const foreign = applicationForm(draft);
  assert.ok(foreign.pending.some(row => row.key === 'passport_expiry_date'));
  assert.ok(!foreign.rows.some(row => row.key === 'nic_number'));
  assert.ok(foreign.pending.some(row => row.key === 'account_type' && row.issue.includes('IIA')));
  assert.equal(foreign.canSaveToBroker, false);
  draft.applicant_category = answer('local_company');
  draft.same_participant_contacts = answer('Yes');
  const company = applicationForm(draft);
  assert.ok(company.pending.some(row => row.key === 'cds_contact_1_email'));
  assert.ok(!company.rows.some(row => row.key === 'participant_contact_1_email'));
  draft.applicant_category = answer('margin_account');
  const margin = applicationForm(draft);
  assert.ok(margin.pending.some(row => row.key === 'approver_authority_reference'));
  assert.ok(!margin.rows.some(row => row.key === 'employment_status'));
});

test('passport and registration certificates propose printed fields without confirming them', () => {
  const passport = extractPage('passport_bio',
    'Passport number: N1234567\nGiven names: Test Person\nSurname: Applicant\nExpiry date: 2032/01/02',
    1);
  assert.equal(passport.full_legal_name.value, 'Test Person Applicant');
  assert.equal(passport.passport_expiry_date.value, '2032-01-02');
  assert.equal(passport.passport_number.confirmed, undefined);
  const company = extractPage('company_registration',
    'Company name: Example Limited\nRegistration number: PV 12345\nIncorporation date: 2020/02/03',1);
  assert.equal(company.company_name.value, 'Example Limited');
  assert.equal(company.company_registration_number.value, 'PV 12345');
  assert.equal(company.incorporation_date.value, '2020-02-03');
});

test('public routing codes fill only matched banking fields and refresh after a branch change', () => {
  const lookup = lookupBankRouting('Bank of Ceylon', 'Buttala Branch');
  assert.equal(lookup?.bankCode, '7010');
  assert.equal(lookup?.branchCode, '560');
  assert.equal(lookupBankRouting('BOC', 'Kandy')?.branchCode, '002');
  assert.equal(lookupBankRouting('Unknown bank', 'Buttala'), null);
  let draft = mergeDraft({}, { bank_name: candidate('Bank of Ceylon'), bank_branch: candidate('Buttala') });
  assert.equal(draft.branch_code.value, '560');
  assert.equal(draft.account_type, undefined);
  assert.equal(draft.branch_code.confirmed, undefined);
  draft.branch_code.confirmed = true;
  draft = mergeDraft(draft, { bank_branch: candidate('Kandy') }, true);
  assert.equal(draft.branch_code.value, '002');
  assert.equal(draft.branch_code.confirmed, undefined);
  assert.equal(extractPage('bank_statement', 'SAVINGS ACCOUNT STATEMENT', 1).account_type.value, 'Savings');
});

test('reports stage progress and distinguishes same participant from different participant', () => {
  const draft = fixture();
  const confirm = (value: string) => ({ ...candidate(value), confirmed: true });
  draft.existing_cds = confirm('Yes');
  assert.ok(applicationForm(draft).pending.some(field => field.key === 'existing_cds_participant'));
  draft.existing_cds_participant = confirm('Same participant');
  assert.ok(applicationForm(draft).blockers.some(blocker => blocker.includes('existing CDS account')));
  draft.existing_cds_participant = confirm('Different participant');
  assert.ok(applicationForm(draft).ready);
  const stages = applicationStages(draft);
  assert.equal(stages.find(stage => stage.label === 'Personal and account details')?.complete, true);
  assert.equal(stages.find(stage => stage.label === 'Document extraction')?.complete, false);
});

test('reuses a confirmed legal name for explicit self-employment and clears the reuse when identity changes', () => {
  const draft: Draft = {
    full_legal_name: { ...candidate('Test Applicant'), confirmed: true },
    account_holder_name: candidate('T. Applicant', 'bank_statement · PDF'),
  };
  const proposed = understand(
    'I work for myself. My primary source of funds is my savings. My goal is capital growth.',
    draft,
  );
  assert.equal(proposed.employment_status.value, 'self_employed');
  assert.equal(proposed.business_name.value, 'Test Applicant');
  assert.equal(proposed.source_of_funds.value, 'Personal savings');
  assert.equal(proposed.investment_objective.value, 'Capital growth');
  assert.equal(applicationForm(mergeDraft(draft, proposed)).details.source_of_funds, undefined);
  assert.equal(understand('I work as a teacher.', draft).source_of_funds, undefined);
  const updated = mergeDraft(draft, proposed);
  assert.equal(updated.account_holder_name.value, 'T. Applicant');
  assert.equal(
    mergeDraft(updated, { full_legal_name: candidate('New Applicant') }, true).business_name,
    undefined,
  );
});

test('confirmed compatible bank names clear the reminder while different holders still require review', () => {
  const draft: Draft = {
    full_legal_name: { ...candidate('Test Applicant'), confirmed: true },
    account_holder_name: candidate('T. Applicant'),
  };
  assert.ok(inspectDraft(draft).notices.some((n) => n.includes('different name format')));
  draft.account_holder_name.confirmed = true;
  assert.ok(!inspectDraft(draft).notices.some((n) => n.includes('different name format')));
  draft.account_holder_name.value = 'Another Person';
  assert.ok(inspectDraft(draft).notices.some((n) => n.includes('differs substantially')));
});

test('groups separately drawn statement columns and transfers only confirmed account details', () => {
  const cell = (str: string, x: number, y: number) => ({
    str,
    transform: [1, 0, 0, 1, x, y],
    height: 10,
  });
  const text = pdfRows([
    cell('STATEMENT OF ACCOUNT', 120, 200),
    cell('BANK OF CEYLON', 120, 180),
    cell('Ms Test Applicant', 40, 155),
    cell('ACCOUNT NO', 40, 130),
    cell('BRANCH CODE /', 40, 115),
    cell('CURRENCY', 40, 100),
    cell(':', 140, 132),
    cell(':', 140, 117),
    cell(':', 140, 102),
    cell('0000012345', 150, 130),
    cell('Example Branch', 150, 115),
    cell('LKR', 150, 100),
    cell('DATE', 40, 80),
    cell('PARTICULARS', 120, 80),
    cell('Account Type: transaction text', 120, 70),
  ]);
  const draft = extractPage('bank_statement', text, 1);
  assert.equal(draft.bank_name.value, 'Bank of Ceylon');
  assert.equal(draft.bank_branch.value, 'Example Branch');
  assert.equal(draft.account_holder_name.value, 'Test Applicant');
  assert.equal(draft.dividend_bank_account.value, '0000012345');
  assert.equal(draft.account_currency.value, 'LKR');
  assert.equal(draft.account_type, undefined);
  assert.equal(draft.branch_code, undefined);
  assert.equal(applicationForm(draft).details.account_number, undefined);
  draft.dividend_bank_account.confirmed = true;
  assert.equal(applicationForm(draft).details.account_number, '0000012345');
});

test('reads English NIC values printed below multilingual labels', () => {
  const front = extractPage(
    'nic_front',
    'Name :\n\n| TEST APPLICANT\nSex: / Male\nDate of Birth: 1990/01/01',
    1,
    85,
  );
  assert.equal(front.full_legal_name.value, 'TEST APPLICANT');
  assert.equal(front.nic_printed_sex.value, 'male');
  const back = extractPage(
    'nic_back',
    'Address\nලිපිනය\n12 FIRST LANE, EXAMPLE ROAD, TEST TOWN.\nDate of issue:',
    1,
    85,
  );
  assert.equal(back.residential_city.value, 'TEST TOWN');
  assert.equal(back.residential_address_line1.value, '12 FIRST LANE, EXAMPLE ROAD, TEST TOWN.');
});

function fixture(): Draft {
  const raw = {
    residency: 'Resident',
    personal_account: 'Yes',
    existing_cds: 'No',
    matches_nic_address: 'Yes',
    tin_available: 'No',
    full_legal_name: 'Test Applicant',
    nic_number: '199000100001',
    date_of_birth: '1990-01-01',
    residential_address_line1: '12 First Road',
    residential_city: 'Colombo',
    correspondence_same_as_residential: 'same',
    bank_name: 'Test Bank',
    bank_branch: 'Central',
    account_holder_name: 'Test Applicant',
    dividend_bank_account: '001234567812345',
    employment_status: 'student',
    source_of_funds: 'Savings',
    tax_residency_outside_sl: 'no',
    pep_declaration: 'no',
    gender: 'male',
    nationality: 'Sri Lankan',
    branch_code: '001',
    account_type: 'Savings',
    investment_objective: 'Long-term savings',
    fatca_crs_obligations: 'no',
  };
  return Object.fromEntries(
    Object.entries(raw).map(([key, v]) => [key, { ...candidate(v), confirmed: true }]),
  );
}
test('final review includes verified email and confirmed contact answers and expands matching correspondence', () => {
  const draft = fixture();
  draft.communication_method = { ...candidate('E-mail'), confirmed: true };
  draft.mobile_number = { ...candidate('0771234567'), confirmed: true };
  const result = checkSubmission(draft, 'test@example.com', null);
  assert.deepEqual(result.issues, []);
  assert.equal(result.details.email_address, 'test@example.com');
  assert.equal(result.details.mobile_number, '0771234567');
  assert.equal(result.details.verified_phone_number, undefined);
  assert.equal(result.details.correspondence_address_line1, result.details.residential_address_line1);
  assert.equal(result.details.correspondence_city, result.details.residential_city);
  draft.correspondence_same_as_residential.value = 'different';
  assert.ok(checkSubmission(draft, 'test@example.com', null).issues.length);
  draft.correspondence_address_line1 = { ...candidate('55 Second Road'), confirmed: true };
  draft.correspondence_city = { ...candidate('Galle'), confirmed: true };
  assert.equal(checkSubmission(draft, 'test@example.com', null).details.correspondence_city, 'Galle');
});

test('missing and invalid fields block final review even with a verified email', () => {
  const draft = fixture();
  assert.ok(checkSubmission(draft, null, null).issues.length >= 3);
  draft.communication_method = { ...candidate('Email'), confirmed: true };
  assert.ok(checkSubmission(draft, 'test@example.com', null).issues.some(issue => issue.includes('mobile')));
  assert.equal(checkSubmission(draft, 'test@example.com', '+94771234567').details.verified_phone_number, '+94771234567');
  draft.mobile_number = { ...candidate('invalid'), confirmed: true };
  assert.ok(checkSubmission(draft, 'test@example.com', null).issues.some(issue => issue.includes('07')));
  draft.tin_available.value = 'Yes';
  assert.ok(checkSubmission(draft, 'test@example.com', null).form.pending.some(row => row.key === 'tin_number'));
});

test('application uses English accepted values, never copies raw evidence, consent or rejected answers', () => {
  const draft = fixture();
  draft.legal_name_si = candidate('සිංහල');
  const form = applicationForm(draft);
  assert.ok(form.ready, JSON.stringify([form.pending.map((r) => r.key), form.blockers]));
  assert.equal(form.details.full_name, 'Test Applicant');
  assert.equal(form.details.account_number, '001234567812345');
  assert.equal(form.details.branch_code, '001');
  assert.equal(form.details.legal_name_si, undefined);
  assert.equal(form.details.cds_terms_consent, undefined);
  assert.equal(form.details.occupation, 'student');
  assert.equal(acceptedQuestionnaireValues(draft).pep_declaration, undefined);
  draft.full_legal_name.value = 'சமன்';
  assert.equal(applicationForm(draft).ready, false);
  assert.equal(applicationForm(draft).details.full_name, undefined);
  draft.bank_name.rejected = true;
  assert.equal(applicationForm(draft).details.bank_name, undefined);
});
test('name changes are proposals and preserve evidence, clearing selects only draft', () => {
  const draft = fixture();
  const proposal = prepareDraftChange('change my name to Saman', draft);
  assert.ok(proposal);
  const changed = applyDraftChange(draft, proposal)!;
  assert.equal(changed.full_legal_name.original, 'Test Applicant');
  assert.equal(draft.full_legal_name.value, 'Test Applicant');
  assert.equal(applicationForm(changed).ready, false);
  assert.equal(privacyIntent('clear all details on the application'), 'draft');
  const derived = mergeDraft({}, { nic_number: candidate('199000100001') });
  assert.equal(derived.gender.value, 'male');
  assert.ok(!derived.gender.confirmed);
});
test('live application requires eligibility, revision and explicit review, refuses mismatched readback', async () => {
  const owner = randomUUID(),
    application = randomUUID();
  let enabled = false,
    status = 'in_progress',
    writes = 0,
    corrupt = false;
  const record = { revision: 3, answers: {} as Record<string, string> };
  const payload = fixture();
  const db = {
    auth: {
      getUser: () => ({
        data: {
          user: { id: owner, phone: 'test', phone_confirmed_at: 'test', email_confirmed_at: 'test' },
        },
      }),
    },
    from(table: string) {
      const query = {
        select() {
          return query;
        },
        eq(key: string, value: string) {
          assert.equal(value, key === 'user_id' ? owner : application);
          return query;
        },
        single() {
          return {
            data:
              table === 'onboarding_applications'
                ? { id: application, status, current_stage: 'complete' }
                : { revision: 9, payload },
          };
        },
        maybeSingle() {
          return { data: structuredClone(record) };
        },
      };
      return query;
    },
    rpc(
      name: string,
      params: {
        application: string;
        details: Record<string, string>;
        expected_revision: number;
        consent: boolean;
      },
    ) {
      assert.equal(name, 'save_application_details');
      assert.equal(params.application, application);
      assert.equal(params.consent, false);
      assert.equal(params.expected_revision, record.revision);
      record.answers = structuredClone(params.details);
      if (corrupt) record.answers.full_name = 'Altered';
      writes++;
      return { data: ++record.revision };
    },
  };
  let handler: RequestHandler;
  registerApplicationFill(
    {
      post(_: string, h: RequestHandler) {
        handler = h;
      },
    } as unknown as Express,
    () => db as unknown as SupabaseClient,
    () => enabled,
  );
  async function post(patch: Record<string, unknown> = {}) {
    let code = 200;
    let result: { verified?: boolean; revision?: number } = {};
    const response = {
      set() {},
      status(n: number) {
        code = n;
        return response;
      },
      json(data: typeof result) {
        result = data;
      },
    };
    await handler(
      {
        headers: { origin: 'http://localhost:3000' },
        body: { owner, application, draftRevision: 9, ...patch },
      } as never,
      response as never,
      () => {},
    );
    return { code, ...result };
  }
  assert.equal((await post()).code, 409);
  enabled = true;
  assert.equal((await post({ owner: randomUUID() })).code, 403);
  assert.equal((await post({ draftRevision: 8 })).code, 409);
  status = 'submitted';
  assert.equal((await post()).code, 409);
  status = 'in_progress';
  assert.equal((await post()).revision, 3);
  assert.equal((await post({ confirm: true, revision: 2 })).code, 409);
  assert.equal(writes, 0);
  assert.equal((await post({ confirm: true, revision: 3 })).verified, true);
  assert.equal(record.answers.full_name, 'Test Applicant');
  corrupt = true;
  assert.equal((await post({ confirm: true, revision: 4 })).code, 503);
  record.answers.foreign_key = 'retained';
  assert.equal((await post()).code, 409);
});
