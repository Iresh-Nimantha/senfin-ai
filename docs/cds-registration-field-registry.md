# CDS preparation fields · Phase 20 snapshot

See the [current Phase 21 matrix](cds-field-traceability-matrix.md) for all 90 fields.

Generated from src/lib/onboarding/intake.ts and the questionnaire catalog. Required states refer to local baseline rules. Supplementary prompts are for preparation only. The approval status of the full broker format remains open. Visibility is recalculated when parent answers change. Keep identifiers as text and dates as YYYY-MM-DD.

Verified email, mobile, language and account UUID come from authentication. Derived age, encoded sex and NIC format are read-only. Official consent, participant and staff assignments, evidence approvals and submission identifiers belong to the authorized backend.

Field | Label | Group | Requirement | Type | Options or pattern
--- | --- | --- | --- | --- | ---
full_legal_name | Full legal name (as per NIC / Passport) | personal | required | string | 
name_with_initials | Name with initials | personal | optional | string | 
surname | Surname / Last name | personal | optional | string | 
nic_number | NIC number | personal | required | identifier_string | ^(?:[0-9]{9}[vVxX]&#124;[0-9]{12})$
date_of_birth | Date of birth | personal | required | date | 
residential_address_line1 | Residential street address | residential_address | required | string | 
residential_city | Town / city | residential_address | required | string | 
residential_postal_code | Postal code | residential_address | optional | identifier_string | ^[0-9]{5}$
correspondence_same_as_residential | Is your correspondence address the same as your residential address? | correspondence_address | required | string | same, different
correspondence_address_line1 | Correspondence street address | correspondence_address | conditional_required | string | 
correspondence_city | Correspondence town / city | correspondence_address | conditional_required | string | 
bank_name | Settlement / dividend bank | bank | required | string | 
bank_branch | Bank branch | bank | required | string | 
account_holder_name | Account holder name | bank | required | string | 
dividend_bank_account | Account number | bank | required | identifier_string | ^[0-9]{6,24}$
employment_status | Employment status | employment | required | string | employed, self_employed, student, retired, unemployed, other
employer_name | Employer name | employment | conditional_required | string | 
business_name | Business / practice name | employment | conditional_required | string | 
occupation | Occupation / role | employment | conditional_required | string | 
source_of_funds | Primary source of funds | financial | required | string | 
income_range | Income range (approved bands pending) | financial | pending_rule_approval | string | 
tin_number | Tax Identification Number (TIN) | tax_tin | pending_rule_approval | identifier_string | 
tax_residency_outside_sl | Are you a tax resident in any country outside Sri Lanka? | tax_tin | required | string | yes, no
foreign_tax_jurisdiction | Foreign tax jurisdiction(s) | tax_tin | conditional_required | string | 
pep_declaration | Politically Exposed Person (PEP) declaration | compliance | required | string | yes, no
pep_details | PEP role or relationship details | compliance | conditional_required | string | 
personal_account | Are you opening this account for yourself? | account | supplementary | string | Yes, No
residency | Residency | account | supplementary | string | Resident, Non-resident
citizenship | Citizenship | account | supplementary | string | 
existing_cds | Do you already have a CDS account? | account | supplementary | string | Yes, No
existing_cds_details | Existing cds details | account | supplementary | string | 
cds_account_type | Cds account type | account | supplementary | string | 
applicant_category | Applicant category | account | supplementary | string | 
ownership | Ownership | account | supplementary | string | 
documents_available | Do you have both sides of your NIC and bank proof? | account | supplementary | string | Yes, No
title | Title | personal | supplementary | string | 
first_name | First name | personal | supplementary | string | 
middle_names | Middle names | personal | supplementary | string | 
initials | Initials | personal | supplementary | string | 
nationality | Nationality | personal | supplementary | string | 
nic_issue_date | Nic issue date | personal | supplementary | string | 
passport_number | Passport number | personal | supplementary | string | 
alternate_contact | Alternate contact | contact | supplementary | string | 
communication_method | Communication method | contact | supplementary | string | 
building_number | Building number | residential_address | supplementary | string | 
residential_address_line2 | Residential address line2 | residential_address | supplementary | string | 
street | Street | residential_address | supplementary | string | 
locality | Locality | residential_address | supplementary | string | 
district | District | residential_address | supplementary | string | 
province | Province | residential_address | supplementary | string | 
country | Country | residential_address | supplementary | string | 
address_holder | Address holder | residential_address | supplementary | string | 
issuer | Issuer | residential_address | supplementary | string | 
correspondence_address_line2 | Correspondence address line2 | correspondence_address | supplementary | string | 
correspondence_postal_code | Correspondence postal code | correspondence_address | supplementary | string | 
correspondence_country | Correspondence country | correspondence_address | supplementary | string | 
bank_code | Bank code | bank | supplementary | string | 
branch_code | Branch code | bank | supplementary | string | 
account_type | Bank account type | bank | supplementary | string | 
account_currency | Account currency | bank | supplementary | string | 
account_ownership | Account ownership | bank | supplementary | string | 
document_date | Document date | bank | supplementary | string | 
employment_sector | Employment sector | employment | supplementary | string | Private, Government, Other
designation | Designation | employment | supplementary | string | 
employer_location | Employer location | employment | supplementary | string | 
employer_address | Employer address | employment | supplementary | string | 
office_contact | Office contact | employment | supplementary | string | 
nature_of_business | Nature of business | employment | supplementary | string | 
business_details | Business details | employment | supplementary | string | 
other_business | Other business | employment | supplementary | string | 
expected_annual_investment | Expected annual investment (LKR) | financial | supplementary | string | 
source_of_wealth | Source of wealth | financial | supplementary | string | 
investment_objective | Investment objective | investment | supplementary | string | 
investment_purpose | Investment purpose | investment | supplementary | string | 
investment_experience | Investment experience | investment | supplementary | string | 
investment_horizon | Investment horizon | investment | supplementary | string | 
tin_available | Do you have a TIN? | tax_tin | supplementary | string | Yes, No
taxpayer_name | Taxpayer name | tax_tin | supplementary | string | 
foreign_tax_id | Foreign tax id | tax_tin | supplementary | string | 
dual_citizenship | Dual citizenship | compliance | supplementary | string | Yes, No
foreign_residency | Foreign residency | compliance | supplementary | string | Yes, No
selected_broker | Selected broker | broker | supplementary | string | 
broker_branch | Broker branch | broker | supplementary | string | 
adviser | Adviser | broker | supplementary | string | 
