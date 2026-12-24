# Phase 21 · CDS field traceability

Scope is one resident individual preparing for Senfin. Labels below describe draft handling. They do not certify legal requirements. Required and conditional states reflect the existing baseline unless qualified. Supplementary prompts stay outside the required denominator. “Pending approval” includes form fields whose digital applicability or options are unresolved. “Not applicable” refers only to this route. The 84 original keys remain. Six additions are marked +.

## Evidence

- F means [CDS Form 1](https://www.cds.lk/pdf/cds-forms/CDS_1.pdf), applicant items 1–16.
- K means [Form 1 A1](https://www.cds.lk/pdf/cds-forms/CDS_1%28A-1%29_KYC.pdf), covering premises, dual citizenship, FATCA, employment, funds, annual investment and PEP.
- S means [Senfin digital instructions](https://senfinsecurities.com/senfin-securities-open-account).
- D means [CDS digital guide](https://www.cds.lk/pdf/cds_guideline/CDS_Guideline_2023-26-JUN-2023_Published.pdf#page=21). This older example does not establish current TIN obligations.
- R means [CDS resident instructions](https://www.cds.lk/services/depository-operations/investor-account-services/opening-of-client-accounts-resident-individuals/).
- V means Senkadagala Finance v0.7 preliminary stakeholder observations, pp. 2–4. Q means the repository questionnaire catalog. P means product intake only. Neither V nor P approves a new mandatory field.

Field | Draft classification | Reference | Mapping or unresolved decision
---|---|---|---
full_legal_name | Required | S V2 | Preserve NIC spelling and script
name_with_initials | Optional | V2 | Suggest initials with periods and surname
surname | Optional | F2 V2 | Check against final name, confirm ambiguous multipart names
nic_number | Required | R V2 | Compare both sides, preserve old suffix
date_of_birth | Required | F10 V2 | Store ISO, compare NIC encoding, render day first on paper
residential_address_line1 | Required | F8 V2 | Include house number when present
residential_city | Required | V2 | Check town with address evidence
residential_postal_code | Optional | P | Five digits is a local format check only
correspondence_same_as_residential | Required | V2 | Draft routing question, no forced default
correspondence_address_line1 | Conditional | F5 V2 | Separate address when needed
correspondence_city | Conditional | F5 V2 | Separate address when needed
bank_name | Required | S V2 | Resolve only against approved directory
bank_branch | Required | S V2 | Branch must belong to selected bank
account_holder_name | Required | V3 Q | Compare owner to applicant, no automatic identity match
dividend_bank_account | Required | F9 V2 | Keep leading zeros, no automatic branch prefix. 6–24 digits is provisional
employment_status | Required | K S | Student and retired labels are intake values. Verify official option mapping
employer_name | Conditional | K | Apply only to relevant work arrangement
business_name | Conditional | K | Apply only to relevant work arrangement
occupation | Conditional | F14 K | Confirm applicability for inactive applicants
source_of_funds | Required | K V3 | Text is a proposal. Confirm official selection
income_range | Pending approval | P | Hidden until approved bands exist
tin_number | Pending approval | D | Preserve text, no derivation from NIC
tax_residency_outside_sl | Required | Q | Baseline question only. Resolve CRS scope separately
foreign_tax_jurisdiction | Conditional | Q | Only on affirmative foreign tax response
pep_declaration | Required | K V3 | General screening needs domestic and foreign role review
pep_details | Conditional | K | If yes, require explanation and staff review
personal_account | Pending approval | R | Identify route, no automatic application
residency | Pending approval | F12 | Nonresident route needs assistance
citizenship | Pending approval | P | Route selection requires staff confirmation
existing_cds | Pending approval | P | Avoid duplicate openings
existing_cds_details | Conditional | P | Existing account only
cds_account_type | Pending approval | P | Route selection requires staff confirmation
applicant_category | Pending approval | P | Route selection requires staff confirmation
ownership | Pending approval | P | Route selection requires staff confirmation
documents_available | Pending approval | P | Route selection requires staff confirmation
title | Pending approval | F1 | Approved options outstanding
first_name | Pending approval | F3–4 | Name components for review only
middle_names | Optional | F3–4 | Name components for review only
initials | Pending approval | F3 V2 | Confirm suggested components
nationality | Pending approval | F13 | Never infer from address
nic_issue_date | Optional | P | Evidence only, no authentication claim
passport_number | Not applicable | F | Standard resident NIC route only, route exceptions to staff
alternate_contact | Optional | F15 | Optional contact channels
communication_method | Optional | P | Communication preference
building_number | Conditional | V2 | Part of address line one, avoid duplicate entry
residential_address_line2 | Optional | F8 | Address component or supporting evidence
street | Optional | F8 | Address component or supporting evidence
locality | Optional | F8 | Address component or supporting evidence
district | Pending approval | F8 | Address component or supporting evidence
province | Pending approval | F8 | Address component or supporting evidence
country | Pending approval | F8 | Address component or supporting evidence
address_holder | Pending approval | F8 | Address component or supporting evidence
issuer | Pending approval | F8 | Address component or supporting evidence
premises_status + | Pending approval | K | Occupancy, official choices pending
correspondence_address_line2 | Conditional | F5 V2 | Separate address when needed
correspondence_district + | Conditional | F6 | Distinct from residential district
correspondence_postal_code | Conditional | F7 | Mailing postcode
correspondence_country | Conditional | F5 V2 | Separate address when needed
bank_code | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
branch_code | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
account_type | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
account_currency | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
account_ownership | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
document_date | Pending approval | F9 | Supplementary bank evidence or reference, verify with broker
employment_sector | Conditional | K | Apply only to relevant work arrangement
designation | Conditional | K | Apply only to relevant work arrangement
employer_location | Conditional | K | Apply only to relevant work arrangement
employer_address | Conditional | K | Apply only to relevant work arrangement
office_contact | Conditional | K | Apply only to relevant work arrangement
nature_of_business | Pending approval | K | Apply only to relevant work arrangement
business_details | Pending approval | K | Apply only to relevant work arrangement
other_business | Pending approval | K | Additional professional activities
expected_annual_investment | Pending approval | K | Paper form uses bands. Do not translate a free amount automatically
source_of_wealth | Pending approval | P | Broker scope pending
investment_objective | Pending approval | P | Suitability detail needs approved scope
investment_purpose | Pending approval | P | Suitability detail needs approved scope
investment_experience | Pending approval | P | Suitability detail needs approved scope
investment_horizon | Pending approval | P | Suitability detail needs approved scope
tin_available | Pending approval | D | Tax evidence applicability pending
taxpayer_name | Pending approval | D | Tax evidence applicability pending
foreign_tax_id | Conditional | P | Only when foreign tax is declared
dual_citizenship | Pending approval | K | Obtain approved follow-ups
foreign_residency | Pending approval | P | No inferred declaration
fatca_us_person + | Pending approval | K V3 | Explicit preliminary answer, US person declaration requires staff
pep_family_associate + | Pending approval | K | Family relationship only
pep_close_associate + | Pending approval | K | Social or professional connection
pep_relationship + | Conditional | K | Explain any affirmative relationship separately at review
selected_broker | Pending approval | S | Confirm selected participant
broker_branch | Pending approval | P | Assignment subject to broker confirmation
adviser | Pending approval | D | Do not assign an adviser automatically

## Decisions before release

No duplicate keys. Purpose and objective, sector and designation, nationality and citizenship, and building number and free-text address overlap semantically. Do not automatically copy between them. Radio-style single-choice buttons have no initial selection. Local draft choices are not official submission codes.

Verified mobile, email, and UUID come from the session. Form 1 instructions for authorized representatives, certified power of attorney, joint holders and nonresident accounts need another route. Missing staff-approved details include PEP role-specific declarations, signed FATCA attachments, tax residency follow-ups, current TIN applicability, proof recency rules, annual investment bands, individual A2 agreement, versioned consents and participant references. No final legal pack was supplied. Staff video and evidence approval remain external.
