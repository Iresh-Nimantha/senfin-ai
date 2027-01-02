export const cdsCategories = {
  resident_individual: 'Resident Individual',
  foreign_individual: 'Non-Resident / Foreign Individual',
  local_company: 'Local Company',
  margin_account: 'Margin Account',
} as const;

export type CdsCategory = keyof typeof cdsCategories;

const names = ['title', 'initials', 'names_denoted_by_initials', 'surname', 'full_legal_name'];
const bank = ['bank_name', 'bank_branch', 'dividend_bank_account', 'account_type'];
const kyc = ['employment_status', 'source_of_funds', 'investment_objective', 'expected_annual_investment',
  'investment_strategy', 'fatca_crs_obligations', 'fatca_us_person', 'dual_citizenship', 'pep_declaration',
  'litigation_disclosure'];
const representativeKeys = ['name', 'designation', 'telephone', 'fax', 'mobile', 'email', 'id_number'];
const approverKeys = ['name', 'designation', 'director_status', 'mobile', 'email', 'id_number', 'passport_expiry_date'];

function people(role: string, keys: string[]) {
  return [1, 2].flatMap(number => keys.map(key => `${role}_${number}_${key}`));
}

export const cdsAdditionalGroups: Record<string, string[]> = {
  personal: ['names_denoted_by_initials', 'passport_expiry_date', 'sri_lankan_passport_holder'],
  contact: ['e_statement_email'],
  employment: ['office_email', 'connected_business_activities'],
  broker: ['existing_cds_prefix', 'existing_cds_suffix', 'preferred_iia_bank'],
  compliance: ['litigation_disclosure', 'us_tin', 'dual_citizenship_country', 'dual_citizenship_passport_number'],
  residential_address: ['residential_address_line3', 'local_correspondence_visa'],
  correspondence_address: ['correspondence_address_line3'],
  company_information: ['company_name', 'entity_nature', 'company_registration_number', 'incorporation_date',
    'incorporation_place', 'registered_address', 'company_correspondence_address', 'company_telephone',
    'company_fax', 'company_mobile', 'initiator_designation', 'initiator_id_number', 'business_products_services'],
  cds_instructions: people('cds_contact', representativeKeys),
  participant_instructions: ['same_participant_contacts', ...people('participant_contact', representativeKeys)],
  approvers: [...people('approver', approverKeys), 'approver_authority_reference'],
};

const groups = (...names: string[]) => names.flatMap(name => cdsAdditionalGroups[name]);
const additional = new Set(Object.values(cdsAdditionalGroups).flat());
const personalOptional = ['alternate_contact', 'residential_address_line2', 'residential_address_line3',
  'correspondence_address_line2', 'correspondence_address_line3', 'broker_branch', 'adviser',
  'tin_number', 'office_email', 'connected_business_activities', 'pep_details', 'pep_family_associate',
  'pep_close_associate', 'pep_relationship', 'foreign_tax_jurisdiction', 'tax_residence',
  'dual_citizenship_country', 'dual_citizenship_passport_number', 'us_tin', 'source_of_wealth'];
const sharedOptional = ['existing_cds_prefix', 'existing_cds_suffix', 'bank_code', 'branch_code', 'account_holder_name', 'account_currency'];
const residentExtras = [...names, 'selected_broker', 'premises_status', 'expected_annual_investment',
  'investment_strategy', 'connected_business_activities', 'fatca_us_person', 'dual_citizenship',
  'litigation_disclosure'];

const profiles = {
  foreign_individual: {
    required: [...names, 'passport_number', 'passport_expiry_date', 'sri_lankan_passport_holder',
      'nationality', 'date_of_birth', 'gender', 'selected_broker', 'existing_cds', 'residential_address_line1',
      'residential_city', 'country', 'correspondence_same_as_residential', ...bank, ...kyc],
    optional: [...personalOptional, ...sharedOptional, 'preferred_iia_bank', 'local_correspondence_visa', 'occupation',
      'employer_name', 'employer_address', 'business_name', 'office_contact',
      'correspondence_address_line1', 'correspondence_city', 'correspondence_country', 'e_statement_email'],
    evidence: ['Passport', 'Proof of residence', 'IIA or CTRA bank proof', 'Local visa proof if applicable'],
  },
  local_company: {
    required: ['full_legal_name', 'first_name', 'surname', 'initiator_designation', 'initiator_id_number',
      'company_name', 'entity_nature', 'company_registration_number', 'incorporation_date',
      'incorporation_place', 'registered_address', 'company_correspondence_address', 'e_statement_email',
      'company_telephone', 'selected_broker', 'existing_cds', 'business_products_services',
      'expected_annual_investment', 'source_of_funds', 'fatca_us_person', 'pep_declaration',
      'connected_business_activities', 'litigation_disclosure', ...bank, 'bank_code', 'branch_code',
      'same_participant_contacts', 'cds_contact_1_name', 'cds_contact_1_designation', 'cds_contact_1_mobile',
      'cds_contact_1_email', 'cds_contact_1_id_number', 'approver_1_name', 'approver_1_designation',
      'approver_1_director_status', 'approver_1_mobile', 'approver_1_email', 'approver_1_id_number'],
    optional: [...groups('company_information', 'cds_instructions', 'participant_instructions', 'approvers'),
      ...sharedOptional, 'title', 'adviser', 'us_tin', 'pep_details'],
    evidence: ['Certificate of incorporation', 'Articles of association', 'Signing authority or board resolution', 'Company bank proof'],
  },
  margin_account: {
    required: ['cds_account_type', 'selected_broker', 'existing_cds_prefix', 'existing_cds_suffix',
      'e_statement_email', ...bank, 'approver_1_name', 'approver_1_id_number', 'approver_authority_reference',
      'litigation_disclosure'],
    optional: [...sharedOptional, ...groups('approvers'), 'adviser'],
    evidence: ['Existing CDS account details', 'Bank proof', 'Approver identification and authority proof', 'Margin agreement'],
  },
};

export function cdsProfile(category: CdsCategory | undefined, legacyCore: string[]) {
  if (!category || category === 'resident_individual') return {
    required: new Set(category ? [...legacyCore, ...residentExtras] : legacyCore),
    visible: (key: string) => !additional.has(key) || category === 'resident_individual' &&
      [...residentExtras, ...personalOptional, ...sharedOptional].includes(key),
    evidence: ['NIC front', 'NIC back', 'Bank proof'],
  };
  const profile = profiles[category];
  const allowedFields = new Set([...profile.required, ...profile.optional]);
  return { required: new Set(profile.required), visible: (key: string) => allowedFields.has(key), evidence: profile.evidence };
}
