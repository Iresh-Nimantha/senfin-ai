import { englishAnswer, inspectDraft, withBroker } from './intake';
import { lookupBankRouting } from './bank-directory';
import type { Draft } from '../documents/scan';
import { cdsCategories, cdsProfile, type CdsCategory } from './cds-application-categories';

const aliases: Record<string, string> = {
  full_legal_name: 'full_name',
  dividend_bank_account: 'account_number',
  investment_objective: 'investment_profile',
  pep_declaration: 'is_pep',
};
const core = [
  'residency',
  'personal_account',
  'existing_cds',
  'matches_nic_address',
  'tin_available',
  'nic_number',
  'full_legal_name',
  'date_of_birth',
  'gender',
  'nationality',
  'bank_name',
  'branch_code',
  'dividend_bank_account',
  'account_type',
  'employment_status',
  'occupation',
  'source_of_funds',
  'investment_objective',
  'pep_declaration',
  'fatca_crs_obligations',
];
const excluded = new Set([
  'tax_registered_address',
  'legal_name_si',
  'legal_name_ta',
  'legal_name_en',
  'nic_printed_sex',
  'nic_printed_occupation',
  'documents_available',
  'cds_terms_consent',
]);

export function applicationForm(draft: Draft) {
  draft = withBroker(draft);
  const state = inspectDraft(draft);
  const selected = draft.applicant_category?.value;
  const category: CdsCategory | undefined = selected && Object.hasOwn(cdsCategories, selected)
    ? selected as CdsCategory
    : draft.residency?.value === 'Non-resident' ? 'foreign_individual'
    : /company|corporate|business/i.test(selected ?? '') ? 'local_company' : undefined;
  const profile = cdsProfile(category, core);
  const specialized = !!category && category !== 'resident_individual';
  const required = profile.required;
  required.add('selected_broker');
  if (!specialized && (draft.pep_declaration?.value === 'yes' || draft.fatca_crs_obligations?.value === 'yes'))
    required.add('tax_residence');
  if (draft.tin_available?.value === 'Yes') required.add('tin_number');
  if (draft.existing_cds?.value === 'Yes') {
    required.add('existing_cds_participant');
    if (category) {
      required.add('existing_cds_prefix');
      required.add('existing_cds_suffix');
    }
  }
  if (category && draft.fatca_us_person?.value === 'Yes') required.add('us_tin');
  if (category && draft.dual_citizenship?.value === 'Yes') {
    required.add('dual_citizenship_country');
    required.add('dual_citizenship_passport_number');
  }
  if (category === 'local_company' && draft.same_participant_contacts?.value === 'No') {
    for (const field of ['name', 'designation', 'mobile', 'email', 'id_number'])
      required.add('participant_contact_1_' + field);
  }
  if (category === 'local_company' || category === 'margin_account') {
    const roles = category === 'local_company' ? ['cds_contact', 'participant_contact', 'approver'] : ['approver'];
    for (const role of roles) {
      if (role === 'participant_contact' && draft.same_participant_contacts?.value === 'Yes') continue;
      const prefix = role + '_2_';
      if (Object.keys(draft).some(key => key.startsWith(prefix) && draft[key].value && !draft[key].rejected)) {
        for (const field of category === 'margin_account' ? ['name', 'id_number'] : ['name', 'designation', 'mobile', 'email', 'id_number'])
          required.add(prefix + field);
      }
    }
  }
  if (category === 'foreign_individual' && draft.correspondence_same_as_residential?.value === 'different') {
    for (const field of ['correspondence_address_line1','correspondence_city','correspondence_country']) required.add(field);
    if (/^sri lanka$/i.test(draft.correspondence_country?.value.trim() ?? '')) required.add('local_correspondence_visa');
  }
  const rows = state.list
    .filter((f) => !excluded.has(f.key) && (profile.visible(f.key) || required.has(f.key)))
    .filter((f) => !f.key.startsWith('participant_contact_') || draft.same_participant_contacts?.value !== 'Yes')
    .map((f) => {
      const item = draft[f.key];
      const value = item?.value.trim() ?? '';
      const accepted =
        f.status === 'Confirmed' && !item.rejected && !item.supersededEvidence && englishAnswer(value);
      const issue =
        f.key === 'mobile_number' && value && !/^(?:\+94|0)7\d{8}$/.test(value.replace(/[ -]/g,''))
          ? 'Enter a Sri Lankan mobile number starting with 07 or +947.'
          : f.key === 'branch_code' && value && !/^\d{2,8}$/.test(value)
          ? 'Use the numeric branch code from your bank.'
          : value && !englishAnswer(value)
          ? 'Enter the English spelling shown on your documents.'
          : f.key === 'dividend_bank_account' && value && !/^\d{8,24}$/.test(value)
            ? 'Check the full 8–24 digit account number against your bank proof.'
            : f.key.endsWith('email') && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
              ? 'Check the email address.'
            : f.key === 'account_type' && category === 'foreign_individual' && value && !/\b(?:IIA|CTRA|Inward Investment Account|Capital Transactions? Rupee Account)\b/i.test(value)
              ? 'Confirm the IIA or CTRA account type with your bank.'
            : f.key === 'source_of_funds' && value && value.length < 5
              ? 'Describe your funding source in more detail.'
              : f.key === 'gender' && state.nic.ok && value && value !== state.nic.encodedGender
                ? 'Check this difference with your NIC.'
                : f.key === 'full_legal_name' && value && !value.includes(' ')
                  ? 'Check the complete legal name with your NIC.'
                  : '';
      return {
        ...f,
        applicationKey: aliases[f.key] ?? f.key,
        needed: required.has(f.key) || (f.required && (!specialized || f.key === 'occupation' || f.key === 'employer_name' || f.key === 'business_name')),
        accepted: accepted && !issue,
        issue,
        value,
      };
    });
  const pending = rows.filter((r) => !r.accepted && (r.needed || (r.value && !draft[r.key]?.rejected)));
  const lastReviewedSection = rows
    .filter(row => row.accepted && draft[row.key]?.confirmedAt)
    .sort((left, right) => (draft[right.key].confirmedAt ?? '').localeCompare(draft[left.key].confirmedAt ?? ''))[0]?.group;
  const next = pending.find(row => row.issue || row.status === 'Invalid' || row.status === 'Conflict') ??
    pending.find(row => row.needed && row.group === lastReviewedSection) ??
    pending.find(row => row.needed) ?? pending[0];
  const details: Record<string, string> = {};
  for (const row of rows) {
    if (row.accepted) details[row.applicationKey] =
      row.applicationKey === 'account_number' && category === 'resident_individual' && row.value.length === 15
        ? row.value.slice(3) : row.value;
  }
  const blockers = state.notices.slice();
  if (state.nic.ok && state.nic.dobCrossCheck === 'mismatch') delete details.date_of_birth;
  const routing = lookupBankRouting(details.bank_name ?? '', details.bank_branch ?? '');
  if (
    (routing?.bankCode && details.bank_code && routing.bankCode !== details.bank_code) ||
    (routing?.branchCode && details.branch_code && routing.branchCode !== details.branch_code)
  ) {
    blockers.push('The entered routing code differs from LankaPay’s directory. Check the bank and branch codes.');
  }
  if (details.existing_cds === 'Not sure' || details.existing_cds_participant === 'Not sure')
    blockers.push('Check your CDS account through e-Connect or with the broker before opening another account.');
  if (details.existing_cds_participant === 'Same participant')
    blockers.push('Contact this participant to service your existing CDS account.');
  if (
    details.matches_nic_address === 'No' &&
    !state.evidence.some((e) => e.type === 'address_proof' && e.read)
  )
    blockers.push(
      'Add separate address evidence for review. A local scan cannot verify its date or acceptance by the broker.',
    );
  if (
    details.matches_nic_address === 'Yes' &&
    draft.residential_address_line1?.source.startsWith('nic_') &&
    draft.residential_address_line1.original.trim().toLowerCase() !==
      details.residential_address_line1?.toLowerCase()
  )
    blockers.push('Your address differs from the NIC text. Review the spelling and address evidence.');
  if (['student', 'retired', 'unemployed'].includes(details.employment_status) && !details.occupation) {
    required.delete('occupation');
    details.occupation = details.employment_status;
    const status = rows.find((row) => row.key === 'employment_status');
    if (status) status.label = 'Employment status and occupation';
  }
  if (details.nic_number && !/^([0-9]{9}[VX]|[0-9]{12})$/.test(details.nic_number))
    blockers.push('Check NIC format and use uppercase V or X.');
  if (details.fatca_crs_obligations === 'no' && details.fatca_us_person === 'Yes')
    blockers.push('Review your FATCA answers with staff.');
  if (details.communication_method && !/^(?:e-?mail|post(?:al)?|sms|phone|mobile)$/i.test(details.communication_method))
    blockers.push('Check the communication method. Use Email, Post, SMS or Phone.');
  if ([...required].some((key) => !rows.some((r) => r.key === key)))
    blockers.push('The account category needs staff review for a required field.');
  const ready = pending.length === 0 && !blockers.length;
  return { rows, pending, next, details, blockers, evidence: state.evidence, documentChecklist: profile.evidence,
    category, ready, canSaveToBroker: ready && !specialized };
}

export function applicationStages(draft: Draft, form = applicationForm(draft)) {
  const evidence = form.evidence;
  const unread = evidence.filter(item =>
    ['nic_front', 'nic_back', 'bank_proof'].includes(item.type) && !item.read);
  const scanned = (type: string) => evidence.some(item => item.type === type && item.read);
  const missingDocuments = form.category === 'foreign_individual'
    ? Number(!scanned('passport_bio')) + Number(!scanned('address_proof')) + Number(!scanned('bank_proof'))
    : form.category === 'local_company'
      ? Number(!scanned('company_registration')) + Number(!scanned('bank_proof')) + 2
      : form.category === 'margin_account' ? form.documentChecklist.length : unread.length;
  const groups = [
    { label: 'Personal and account details', groups: ['personal', 'account', 'contact'] },
    { label: 'Address and bank details', groups: ['residential_address', 'correspondence_address', 'bank'] },
    { label: 'Work and investment', groups: ['employment', 'financial', 'investment'] },
    { label: 'Tax and declarations', groups: ['tax_tin', 'compliance', 'broker'] },
    { label: 'Company and authorized people', groups: ['company_information', 'cds_instructions', 'participant_instructions', 'approvers'] },
  ];
  return [
    { label: 'Document extraction', remaining: missingDocuments, complete: missingDocuments === 0 },
    ...groups.filter(group => form.rows.some(row => group.groups.includes(row.group))).map(({ label, groups: categories }) => {
      const remaining = form.pending.filter(row => categories.includes(row.group)).length;
      return { label, remaining, complete: remaining === 0 };
    }),
    { label: 'Application review', remaining: form.blockers.length, complete: form.ready },
  ];
}

export function acceptedQuestionnaireValues(draft: Draft) {
  return Object.fromEntries(
    applicationForm(draft)
      .rows.filter(
        (r) =>
          r.accepted && r.template?.editableState === 'editable' && !r.template.isComplianceQuestion,
      )
      .map((r) => [r.key, r.value]),
  );
}
