import { corroborate } from '../documents/fusion';
import {areaCandidates,localArea} from './geography';
import { normalizeSriLankanAddress } from '../../../server/reconciliation/address-normalizer';
import { compareAccountHolderName } from '../../../server/reconciliation/account-holder-matcher';
import { localizedStatus, rejectUnsafeContext, classifyGaps } from './conversation';
import { matchBankReference } from '../../../server/reconciliation/bank-reference-service';
import { matchBranchWithinBank } from '../../../server/reconciliation/branch-reference-service';
import { QUESTIONNAIRE_FIELD_TEMPLATES as catalog } from '../../../server/questionnaire/question-catalog';
import { decodeSriLankanNic } from '../../../server/identity/nic-decoder';
import { parseSriLankanName } from '../../../server/reconciliation/name-parser';
import { evaluateClientCondition } from '../questionnaire/client-schema';
import type { Draft, Candidate } from '../documents/scan';
import { bankDirectoryLabel, lookupBankRouting } from './bank-directory';
import { cdsAdditionalGroups, cdsCategories } from './cds-application-categories';

const supplementary: Record<string, string> = {
  account:
    'personal_account residency citizenship existing_cds existing_cds_participant existing_cds_details cds_account_type applicant_category ownership documents_available',
  personal: 'gender title first_name middle_names initials nationality nic_issue_date passport_number legal_name_en legal_name_si legal_name_ta place_of_birth nic_printed_sex nic_printed_occupation',
  contact: 'mobile_number alternate_contact communication_method',
  residential_address:
    'matches_nic_address building_number residential_address_line2 street locality district province country address_holder issuer premises_status',
  correspondence_address:
    'correspondence_address_line2 correspondence_district correspondence_postal_code correspondence_country',
  bank: 'bank_code branch_code account_type account_currency account_ownership document_date additional_account_holder bank_mailing_address bank_swift statement_start_date statement_end_date',
  employment:
    'employment_sector designation employer_location employer_address office_contact nature_of_business business_details other_business',
  financial: 'expected_annual_investment source_of_wealth',
  investment: 'investment_objective investment_strategy investment_purpose investment_experience investment_horizon',
  tax_tin: 'tin_available taxpayer_name foreign_tax_id tax_registered_address',
  compliance:
    'fatca_crs_obligations tax_residence dual_citizenship foreign_residency fatca_us_person pep_family_associate pep_close_associate pep_relationship',
  broker: 'selected_broker broker_branch adviser',
};
const options: Record<string, string[]> = {
  sri_lankan_passport_holder: ['Yes', 'No'],
  same_participant_contacts: ['Yes', 'No'],
  litigation_disclosure: ['Yes', 'No'],
  matches_nic_address:['Yes','No'],
  gender: ['male','female'],
  fatca_crs_obligations:['yes','no'],
  employment_sector: ['Private', 'Government', 'Other'],
  residency: ['Resident', 'Non-resident'],
  personal_account: ['Yes', 'No'],
  existing_cds: ['Yes', 'No', 'Not sure'],
  existing_cds_participant: ['Same participant', 'Different participant', 'Not sure'],
  tin_available: ['Yes', 'No'],
  documents_available: ['Yes', 'No'],
  dual_citizenship: ['Yes', 'No'],
  fatca_us_person: ['Yes', 'No'],
  pep_family_associate: ['Yes', 'No'],
  pep_close_associate: ['Yes', 'No'],
  foreign_residency: ['Yes', 'No'],
};
const titles: Record<string, string> = {
  mobile_number: 'Sri Lankan mobile number for CDS contact',
  matches_nic_address: 'Does your residential address match the NIC?',
  fatca_crs_obligations: 'Do you have FATCA or CRS obligations?',
  tax_residence: 'Country of tax residence',
  fatca_us_person: 'Do you consider yourself a US person under FATCA?',
  pep_family_associate: 'Are you related to a politically exposed person?',
  pep_close_associate: 'Are you closely connected to a PEP socially or professionally?',
  pep_relationship: 'Describe the relationship for staff review',
  legal_name_en: 'Printed name in English',
  legal_name_si: 'Printed name in Sinhala',
  legal_name_ta: 'Printed name in Tamil',
  nic_printed_occupation: 'Occupation printed on NIC',
  nic_printed_sex: 'Sex printed on NIC',
  bank_swift:'SWIFT/BIC as printed',
  premises_status: 'Residential occupancy arrangement',
  personal_account: 'Are you opening this account for yourself?',
  existing_cds: 'Do you already have a CDS account?',
  existing_cds_participant: 'Is your existing CDS account with this broker or participant?',
  documents_available: 'Do you have both sides of your NIC and bank proof?',
  tin_available: 'Do you have a TIN?',
  account_type: 'Bank account type',
  document_date: 'Document date',
  expected_annual_investment: 'Expected annual investment (LKR)',
};
export const fields = [
  ...catalog
    .filter((q) => !['email_address', 'verified_phone_number', 'cds_terms_consent'].includes(q.fieldKey))
    .map((q) => ({
      key: q.fieldKey,
      group: q.categoryKey as string,
      label: q.label.en,
      template: q,
      choices: q.allowedOptions
        .filter((o) => o.approvalStatus !== 'pending_approval')
        .map((o) => ({ value: o.value, label: o.label.en })),
    })),
  ...[
    ...Object.entries(supplementary).map(([group, keys]) => [group, keys.split(' ')] as const),
    ...Object.entries(cdsAdditionalGroups),
  ].flatMap(([group, keys]) =>
    keys.map((key) => ({
      key,
      group,
      label: titles[key] ?? (key[0].toUpperCase() + key.slice(1)).replaceAll('_', ' '),
      template: undefined,
      choices: key === 'applicant_category'
        ? Object.entries(cdsCategories).map(([value, label]) => ({ value, label }))
        : (options[key] ?? (key.endsWith('_director_status') ? ['Yes','No'] : [])).map((value) => ({ value, label: value })),
    })),
  ),
];
export function candidate(value: string, source = 'Your answer'): Candidate {
  return { value, original: value, source, updated: new Date().toISOString() };
}

export function addPublicBankSuggestions(draft: Draft): Draft {
  if (draft.bank_name?.conflict || draft.bank_name?.rejected || draft.bank_name?.supersededEvidence)
    return draft;
  const branch = draft.bank_branch;
  const entry = lookupBankRouting(draft.bank_name?.value ?? '',
    branch?.conflict || branch?.rejected || branch?.supersededEvidence ? '' : branch?.value);
  if (!entry) return draft;
  const suggestions: Draft = {};
  for (const [key, value] of [['bank_code', entry.bankCode], ['branch_code', entry.branchCode]] as const) {
    if (value && !draft[key]?.value && !draft[key]?.rejected) suggestions[key] = candidate(value, bankDirectoryLabel);
  }
  return Object.keys(suggestions).length ? { ...draft, ...suggestions } : draft;
}
export const reusedLegalNameSource = 'Confirmed legal name';

export function reusableLegalName(draft: Draft) {
  const legal = draft.full_legal_name;
  return legal?.confirmed && !legal.conflict && !legal.rejected && !legal.supersededEvidence &&
    englishAnswer(legal.value) ? legal.value : undefined;
}

export const workAnswerExamples: Readonly<Record<string, readonly string[]>> = {
  source_of_funds: ['Salary', 'Personal savings', 'Business income', 'Investment income', 'Pension'],
  investment_objective: ['Long-term savings', 'Capital growth', 'Regular investment income', 'Capital preservation'],
};

export function introductionAnswers(role: string, status: string, text: string, draft: Draft = {}) {
  const found = understand(text, draft);
  const title = role.trim().replace(/\s+/g,' ');
  if (title && title.length <= 80 && /^[A-Za-z][A-Za-z .&'’/-]*$/.test(title) && !rejectUnsafeContext(title)) {
    const statusOnly = /^(student|retired|unemployed|self[- ]employed|employed)$/i.test(title);
    if (statusOnly) found.employment_status = candidate(title.toLowerCase().replace(/[ -]/,'_'), 'Introduction');
    else found.occupation = candidate(title, 'Introduction');
  }
  if (['employed','student','retired','unemployed','self_employed'].includes(status))
    found.employment_status = candidate(status, 'Introduction');
  return found;
}

export function understand(text: string, draft: Draft = {}) {
  const found: Draft = {};
  if (rejectUnsafeContext(text)) return found;
  for (const clause of text.split(/[.!;\n]+/)) {
    if (
      /\b(not|never|no|formerly|used to|don't|don’t|without|if|isn't|was|my friend|my wife|my husband)\b|\?/i.test(
        clause,
      )
    )
      continue;
    const local = clause.trim().normalize('NFC');
    if (Object.hasOwn(localizedStatus, local)) {
      found.employment_status = candidate(localizedStatus[local], 'Introduction');
      continue;
    }
    if (!/\b(i|i’m|my)\b/i.test(clause)) continue;
    function add(key: string, value: string) {
      found[key] = candidate(value, 'Introduction');
    }
    const explicitRole = local.match(/^my (?:current )?(?:occupation|job title|role|designation) (?:is|:) (?:an? )?([A-Za-z][A-Za-z &’'-]{1,79})$/i);
    if (explicitRole) add('occupation', explicitRole[1]);
    const status = clause.match(
      /\b(?:i am|i['’]m|my employment status is) (?:now )?(?:an? )?(student|retired|unemployed)\b/i,
    )?.[1];
    const role = clause
      .match(/\b(?:work as|i am|i['’]m) (?:an? )?([\p{L} -]{2,60}?)(?= at | in | for | and |,|$)/iu)?.[1]
      ?.trim();
    const ownEmployer = /\b(?:i am my own employer|i['’]m my own employer|i work for myself)\b/i.test(clause);
    if (ownEmployer || /\b(?:i am|i['’]m|my employment status is) (?:now )?self[- ]employed\b/i.test(clause))
      add('employment_status', 'self_employed');
    else if (status) add('employment_status', status.toLowerCase());
    else if (
      /\b(?:i work|i am employed|i['’]m employed|private sector employee|government employee)\b/i.test(
        clause,
      )
    )
      add('employment_status', 'employed');
    if (
      role &&
      !/student|retired|unemployed|self[- ]employed|employee/i.test(role) &&
      /work as|engineer|teacher|doctor|accountant|manager|designer|developer|nurse|business owner/i.test(
        role + ' ' + (clause.includes('work as') ? 'work as' : ''),
      )
    )
      add('occupation', role);
    if (
      /\b(?:i work|i am|i['’]m|my employer)\b/i.test(clause) &&
      /private (company|sector|firm)/i.test(clause)
    )
      add('employment_sector', 'Private');
    if (
      /\b(?:i work|i am|i['’]m|my employer)\b/i.test(clause) &&
      /government (employee|sector|department)|public sector/i.test(clause)
    )
      add('employment_sector', 'Government');
    const place = clause.match(/\b(?:company|work|office|firm) in ([\p{L} ]+?)(?:,| and |$)/iu);
    if (place) add('employer_location', place[1].trim());
    if (/invest.*\bmy salary\b|my salary.*invest|my source of funds is (?:my )?salary/i.test(clause))
      add('source_of_funds', 'Salary');
    if (/(?:invest|my goal|my objective|i want).*long[- ]term savings/i.test(clause))
      add('investment_objective', 'Long-term savings');
    const source = local.match(/^(?:my (?:primary )?source of (?:investment )?funds is|my (?:investment )?funds come from|i (?:intend|plan) to invest (?:from|using)|i (?:fund|will fund) my investments (?:from|with))\s+(.+)$/i)?.[1];
    const objective = local.match(/^(?:my (?:investment )?(?:goal|objective) is|i (?:want|intend|plan) to invest for)\s+(.+)$/i)?.[1];
    for (const [key, answer] of [['source_of_funds', source], ['investment_objective', objective]] as const) {
      const value = answer?.trim().replace(/^my\s+/i, '');
      if (!value || value.length > 120 || !englishAnswer(value)) continue;
      const option = workAnswerExamples[key]?.find(example => example.toLowerCase() === value.toLowerCase());
      add(key, option ?? (/^savings$/i.test(value) && key === 'source_of_funds' ? 'Personal savings' : value));
    }
    const employer = local.match(/^my employer(?:'s name)? is\s+(.+)$/i)?.[1]?.trim();
    if (employer && englishAnswer(employer)) add('employer_name', employer);
    const business = local.match(/^my (?:business|practice)(?: name)? is\s+(.+)$/i)?.[1]?.trim();
    if (business && englishAnswer(business)) add('business_name', business);
    const legalName = reusableLegalName(draft);
    if (legalName && ownEmployer && !found.business_name && !draft.business_name?.value && !draft.business_name?.rejected) {
      found.business_name = candidate(legalName, reusedLegalNameSource);
    }
    if (legalName && /^(?:my bank account is in my own(?: legal)? name|i am the sole holder of my bank account)$/i.test(local) &&
      !draft.account_holder_name?.value && !draft.account_holder_name?.rejected &&
      !draft.additional_account_holder?.value && draft.account_ownership?.value.toLowerCase() !== 'joint') {
      found.account_holder_name = candidate(legalName, reusedLegalNameSource);
    }
    if (/\b(?:i own (?:a |my )?business|i am a business owner)\b/i.test(clause))
      add('occupation', 'Business owner');
    if (/\bmy own (?:personal )?cds account/i.test(clause)) add('personal_account', 'Yes');
  }
  return found;
}
export function mergeDraft(previous: Draft, incoming: Draft, edit = false) {
  const next = { ...previous };
  function merge(key: string, c: Candidate, replace = false) {
    const old = next[key];
    if (!replace && old?.value) {
      if (old.value.toLowerCase() === c.value.toLowerCase()) {
        next[key] = corroborate(old,c);
        return;
      }
      if (key === 'nic_number' && old.value !== c.value) {
        const left = decodeSriLankanNic(old.value);
        const right = decodeSriLankanNic(c.value);
        if (left.ok && right.ok && (left.legacyAsTwelveDigits ?? left.normalizedNic) === (right.legacyAsTwelveDigits ?? right.normalizedNic)) { next[key] = corroborate(old,c); return; }
      }
      if (!old.conflict && old.value.toLowerCase() !== c.value.toLowerCase())
        next[key] = {
          ...old,
          conflict: c.value,
          alternativeSource: c.source,
          ...(c.documentId ? {alternativeDocumentId: c.documentId} : {}),
          ...(c.page
            ? {
                alternativePage: c.page,
                alternativeOriginal: c.original,
                alternativeConfidence: c.confidence,
              }
            : {}),
        };
    } else if (replace || !old?.rejected) next[key] = { ...c, updated: new Date().toISOString() };
  }
  for (const [key, c] of Object.entries(incoming)) merge(key, c, edit);
  if (incoming.employer_name?.value && !next.employment_status?.value && !next.employment_status?.rejected)
    merge('employment_status',candidate('employed','Suggested from employer_name'));
  if(incoming.employer_name?.rejected && next.employment_status?.source==='Suggested from employer_name' && !next.employment_status.confirmed)delete next.employment_status;
  const priorCategory = previous.applicant_category?.value;
  if (priorCategory && incoming.applicant_category && priorCategory !== next.applicant_category?.value) {
    for (const key of ['full_legal_name', 'bank_name', 'bank_branch', 'bank_code', 'branch_code',
      'dividend_bank_account', 'account_holder_name', 'account_type', 'residency', 'existing_cds',
      'existing_cds_participant', 'source_of_funds', 'employment_status', 'pep_declaration',
      'fatca_us_person', 'fatca_crs_obligations', 'litigation_disclosure']) {
      if (next[key]?.confirmed) next[key] = { ...next[key], confirmed: false, confirmedAt: undefined };
    }
  }
  if (!reusableLegalName(next) || previous.full_legal_name?.value !== next.full_legal_name?.value) {
    for (const key of ['account_holder_name', 'business_name']) {
      if (next[key]?.source === reusedLegalNameSource) delete next[key];
    }
  }
  // A changed parent invalidates earlier confirmations, even when the child later becomes visible again.
  const children: Record<string, string[]> = {
    residential_city: ['district','province','residential_postal_code'],
    occupation: ['designation'],
    investment_objective: ['investment_purpose', 'investment_horizon'],
    employment_status: [
      'occupation',
      'employer_name',
      'business_name',
      'employment_sector',
      'employer_address',
      'designation',
      'office_contact',
      'employer_location',
    ],
    bank_name: [
      'bank_code',
      'bank_branch',
      'branch_code',
      'dividend_bank_account',
      'account_holder_name',
      'account_type',
    ],
    bank_branch: ['branch_code', 'dividend_bank_account'],
    dividend_bank_account: ['account_holder_name', 'account_type'],
    existing_cds: ['existing_cds_participant', 'existing_cds_details'],
    pep_declaration: ['pep_details'],
    pep_family_associate: ['pep_relationship'],
    pep_close_associate: ['pep_relationship'],
    tax_residency_outside_sl: ['foreign_tax_jurisdiction', 'foreign_tax_id'],
    correspondence_same_as_residential: [
      'correspondence_address_line1',
      'correspondence_city',
      'correspondence_postal_code',
      'correspondence_district',
      'correspondence_country',
    ],
    full_legal_name: ['name_with_initials', 'surname', 'first_name', 'initials', 'middle_names', 'names_denoted_by_initials'],
    nic_number: ['date_of_birth','gender','matches_nic_address'],
    residential_address_line1:['residential_city','street','country','matches_nic_address','building_number','residential_postal_code','correspondence_same_as_residential'],
  };
  for (const [parent, dependents] of Object.entries(children)) {
    if (!incoming[parent] || previous[parent]?.value === next[parent].value) continue;
    for (const key of dependents) {
      const child = next[key];
      if (child?.source === 'Suggested from ' + parent && !child.confirmed && !incoming[key]) {
        delete next[key];
        continue;
      }
      if (child?.confirmed) next[key] = { ...child, confirmed: false, confirmedAt: undefined };
      if (child?.source === bankDirectoryLabel || child?.source === 'Approved directory') {
        if (!incoming[key]) delete next[key];
      }
    }
  }
  if (incoming.bank_name || incoming.bank_branch) {
    const bank = matchBankReference(next.bank_name?.value);
    if (bank.matched && ['exact_match', 'alias_match'].includes(bank.status)) {
      merge('bank_code', candidate(bank.matched.bankCode, 'Approved directory'));
      const branch = matchBranchWithinBank(bank.matched.bankId, next.bank_branch?.value);
      if (branch.matched && ['exact_match', 'alias_match'].includes(branch.status))
        merge('branch_code', candidate(branch.matched.branchCode, 'Approved directory'));
    }
  }
  if (incoming.residential_address_line1 && previous.residential_address_line1?.value !== next.residential_address_line1.value) {
    const address = next.residential_address_line1.value;
    const { streetNumber, postalCode } = normalizeSriLankanAddress(address);
    const source = 'Residential address';
    const safeParts = {
      residential_city: address.includes(',') && !next.residential_address_line1.conflict ? localArea(address)?.town : undefined,
      building_number: streetNumber,
      residential_postal_code: postalCode && /[, ]\d{5}$/.test(address) && streetNumber !== postalCode ? postalCode : null,
    };
    for (const [key,value] of Object.entries(safeParts)) {
      if (next[key]?.source === source && !next[key].confirmed && !next[key].rejected) delete next[key];
      if (value) merge(key,candidate(value,source));
    }
  }
  for (const parent of ['full_legal_name', 'nic_number']) {
    if (!incoming[parent] || previous[parent]?.value === next[parent].value) continue;
    const source = parent === 'nic_number' ? 'NIC encoding' : 'Name breakdown';
    for (const [key, item] of Object.entries(next)) {
      if (item.source === source && !previous[key]?.confirmed && !item.rejected) delete next[key];
      else if (item.alternativeSource === source)
        next[key] = { ...item, conflict: undefined, alternativeSource: undefined };
    }
    const raw = next[parent].value;
    if (!raw) continue;
    if (parent === 'nic_number') {
      const nic = decodeSriLankanNic(raw);
      if (nic.ok) {
        merge('date_of_birth', candidate(nic.encodedDateOfBirth, source));
        merge('gender',candidate(nic.encodedGender,source));
      }
    } else {
      // Keep multilingual NIC evidence for review without inventing English name parts.
      if (!englishAnswer(raw) || !/^[\p{Script=Latin} .'’\-]+$/u.test(raw)) continue;
      const n = parseSriLankanName(raw);
      if (n.suggestedSurname) merge('surname', candidate(n.suggestedSurname, source));
      if (n.suggestedNameWithInitials)
        merge('name_with_initials', candidate(n.suggestedNameWithInitials, source));
      if (n.givenTokens.length && !n.isUncertain) {
        if (n.givenTokens.every(token => token.replace(/\./g, '').length > 1))
          merge('names_denoted_by_initials', candidate(n.givenTokens.join(' '), source));
        merge('first_name', candidate(n.givenTokens[0], source));
        merge(
          'initials',
          candidate(
            n.givenTokens
              .map((t) => t[0])
              .join('.')
              .toUpperCase(),
            source,
          ),
        );
        if (n.givenTokens.length > 1)
          merge('middle_names', candidate(n.givenTokens.slice(1).join(' '), source));
      }
    }
  }
  return addPublicBankSuggestions(next);
}
const priority =
  'personal_account residency citizenship existing_cds employment_status occupation investment_objective documents_available nic_number full_legal_name'.split(
    ' ',
  );
const conditions: Record<string, [string, string]> = {
  existing_cds_participant: ['existing_cds', 'Yes'],
  existing_cds_details: ['existing_cds', 'Yes'],
  foreign_tax_id: ['tax_residency_outside_sl', 'yes'],
  ...Object.fromEntries(
    ['designation', 'employer_location', 'employer_address', 'office_contact', 'employment_sector'].map(
      (k) => [k, ['employment_status', 'employed'] as [string, string]],
    ),
  ),
};
// Restrict application answers, never rewrite the original OCR evidence.
export function englishAnswer(value:string) {
  return /^[\x20-\x7E\p{Script=Latin}’‘“”–—]+$/u.test(value.trim()) && /[a-zA-Z0-9]/.test(value);
}
export const brokerName = 'Senfin Securities Limited';

export function withBroker(draft: Draft): Draft {
  return { ...draft, selected_broker: {
    value: brokerName, original: brokerName, source: 'Application broker', confirmed: true,
  }};
}

export function evidenceChecks(draft: Draft) {
  const read = (key: string) => {
    const item = draft[key];
    return item && !item.conflict && !item.rejected && !item.supersededEvidence ? item.value.trim() : '';
  };
  const identity = read('full_legal_name');
  const holder = read('account_holder_name');
  const residence = read('residential_address_line1');
  const mailing = read('bank_mailing_address');
  const normalize = (v: string) => v.toLowerCase().replace(/^(?:no\.?|number)\s+/,'')
    .replace(/[.,\s]+/g, ' ').replace(/\b(?:rd|ln|st)\b/g, part =>
      part === 'rd' ? 'road' : part === 'ln' ? 'lane' : 'street').trim();
  return {
    name: identity && holder ? compareAccountHolderName({
      identityLegalName: identity, bankAccountHolderName: holder
    }).ownershipStatus : undefined,
    residence, mailing,
    sameAddress: residence && mailing ? normalize(residence) === normalize(mailing) : undefined,
  };
}

export function inspectDraft(draft: Draft) {
  draft = withBroker(draft);
  const values = Object.fromEntries(Object.entries(draft).map(([k, c]) => [k, c.value]));
  const nic = decodeSriLankanNic(values.nic_number, { expectedDateOfBirth: values.date_of_birth });
  const notices: string[] = [];
  if(values.residential_city && areaCandidates(values.residential_city,values.residential_postal_code,values.district).length>1)
    notices.push('More than one locality matches this town. Confirm the district or postal code.');
  if (nic.ok && nic.dobCrossCheck === 'mismatch')
    notices.push('Birth date differs from the NIC encoding. Check both before continuing.');
  if (nic.ok && !nic.isAdult18Plus) notices.push('Ask the broker to check age eligibility.');
  if(nic.ok && values.nic_printed_sex && values.nic_printed_sex!==nic.encodedGender) notices.push('The printed sex differs from the NIC encoding. Check both values.');
  if(values.additional_account_holder || values.account_ownership?.toLowerCase()==='joint') notices.push('Staff must check whether the joint bank account can be used.');
  const bankMatch = compareAccountHolderName({identityLegalName:values.full_legal_name,bankAccountHolderName:values.account_holder_name});
  if (bankMatch.possibleJointOrThirdPartyNotice) notices.push(bankMatch.possibleJointOrThirdPartyNotice);
  else if (
    bankMatch.ownershipStatus === 'compatible_confirm_required' &&
    (bankMatch.outcome !== 'compatible_format' || !reusableLegalName(draft) ||
      !draft.account_holder_name?.confirmed || draft.account_holder_name.conflict ||
      draft.account_holder_name.supersededEvidence)
  ) notices.push('The bank uses a different name format. Check that it is your account.');
  for (const k of ['address_holder', 'taxpayer_name']) {
    const clean = (s: string) => s.toLowerCase().replace(/[\s.]/g, '');
    if (values[k] && values.full_legal_name && clean(values[k]) !== clean(values.full_legal_name))
      notices.push(
        'Check ' + k.replaceAll('_', ' ') + ' against the legal name. Staff review may be needed.',
      );
  }
  if (values.fatca_us_person === 'Yes') notices.push('Ask staff for the approved FATCA declaration.');
  if (
    values.pep_family_associate === 'Yes' ||
    values.pep_close_associate === 'Yes' ||
    values.pep_declaration === 'yes'
  )
    notices.push('Staff compliance review is needed for this PEP answer.');
  if (
    values.building_number &&
    values.residential_address_line1 &&
    !values.residential_address_line1.includes(values.building_number)
  )
    notices.push('Check that address line 1 includes the building number.');
  if (values.personal_account === 'No' || values.residency === 'Non-resident')
    if (!['foreign_individual','local_company','margin_account'].includes(values.applicant_category))
      notices.push('Ask staff to confirm the correct account category.');
  if (values.tin_available === 'No' && values.tin_number)
    notices.push('TIN provided but availability is set to No.');
  const list = fields
    .map((f) => {
      const t = f.template,
        c = draft[f.key],
        v = c?.value?.trim(),
        rule = t?.validationRules;
      const cond = conditions[f.key];
      const visible =
        f.key === 'pep_relationship'
          ? values.pep_family_associate === 'Yes' || values.pep_close_associate === 'Yes'
          : f.key === 'occupation' && values.occupation && !values.employment_status
            ? true
            : t
              ? evaluateClientCondition(t.visibilityConditions, values) === 'true'
              : cond
                ? values[cond[0]] === cond[1]
                : !f.key.startsWith('correspondence_') ||
                  values.correspondence_same_as_residential === 'different';
      const required =
        t?.requiredState === 'required' ||
        (t?.requiredState === 'conditional_required' &&
          evaluateClientCondition(t.visibilityConditions, values) === 'true');
      const invalid =
        !!v &&
        ((!englishAnswer(v) && !['legal_name_si','legal_name_ta'].includes(f.key)) ||
          (rule?.pattern && !new RegExp(rule.pattern).test(v)) ||
          v.length < (rule?.minLength ?? 1) ||
          v.length > (rule?.maxLength ?? 300) ||
          (f.key === 'nic_number' && !nic.ok) ||
          ((f.key.endsWith('date') || f.key === 'date_of_birth') &&
            (!/^\d{4}-\d\d-\d\d$/.test(v) ||
              !Number.isFinite(Date.parse(v)) ||
              new Date(v).toISOString().slice(0, 10) !== v ||
              (f.key.includes('expiry_date') ? Date.parse(v) < Date.now() : Date.parse(v) > Date.now()))) ||
          (f.key === 'expected_annual_investment' && !/^\d+(\.\d{1,2})?$/.test(v)) ||
          (f.choices.length > 0 && !f.choices.some((o) => o.value === v)));
      const status = !visible
        ? 'Inactive'
        : c?.conflict
          ? 'Conflict'
          : !v
            ? 'Missing'
            : invalid
              ? 'Invalid'
              : c.confirmed
                ? 'Confirmed'
                : 'Review';
      const rank = priority.indexOf(f.key);
      return {
        ...f,
        required,
        visible,
        invalid,
        status,
        rank:
          status === 'Conflict'
            ? -3
            : invalid
              ? -2
              : rank >= 0
                ? rank
                : v
                  ? 12
                  : required
                    ? 20
                    : [
                          'fatca_us_person',
                          'pep_family_associate',
                          'pep_close_associate',
                          'pep_relationship',
                        ].includes(f.key)
                      ? 25
                      : 30,
      };
    })
    .filter((f) => f.visible);
  const tasks = list
    .filter((f) => f.status !== 'Confirmed' && f.rank < 30)
    .sort((a, b) => a.rank - b.rank);
  const required = list.filter((f) => f.required);
  const evidence = ['nic_front', 'nic_back', 'bank_proof', 'address_proof', 'tin_evidence', 'passport_bio', 'company_registration'].map(
    (type) => ({
      type,
      read: Object.values(draft).some((c) => c.page && (c.source.startsWith(type + ' ') || type==='bank_proof' && /^bank_(?:statement|passbook) /.test(c.source)) && c.value),
    }),
  );
  return {
    list,
    tasks,
    nic,
    notices,
    evidence,
    gaps: classifyGaps(draft, list),
    total: required.length,
    confirmed: required.filter((f) => f.status === 'Confirmed').length,
  };
}
