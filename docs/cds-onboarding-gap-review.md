# Senfin CDS onboarding gap review

23 December 2026 · Resident Sri Lankan adults applying individually · Product recommendations for broker review

## Decision

Pilot application preparation and correction with a Senfin reviewer. Keep live document transfer and submission disabled until the broker confirms the official submission channel, the evidence rules and who can approve each step. A useful pilot can show how many applications pass first review without asking applicants to start over.

The Senkadagala Finance v0.7 PDF dated 29 October 2026 describes a preliminary current process. Pages 2–4 contain staff observations. Page 5's roughly 80% abandonment estimate has no verified denominator or follow-up window. The pasted 23-section field inventory is a design proposal. Neither establishes the final rules for Senfin Securities.

## Applicant journey

1. **Check the route before asking for documents.** Ask whether the applicant is applying personally, is resident in Sri Lanka, is at least 18, has a valid NIC, and already has an account or unfinished application with this broker. Offer resume, account support or assisted review as appropriate. Verify age against confirmed DOB later. Do not block someone solely because they use a different broker. See the [CDS FAQ](https://www.cds.lk/faq/).
2. **Verify contact details.** Show separate statuses for Senfin sign-in, mobile ownership and any CSE contact checks. A Google account or a Supabase confirmation cannot by itself establish completion of an external verification. Record provider, timestamp and verified contact reference. Keep OTPs out of chat, analytics and model requests.
3. **Prepare evidence.** For the Senfin digital route, explain NIC front and back, bank proof and selfie before capture. Ask for current address proof when needed. Label which evidence must be captured in the CSE app. Keep a separate reviewer route for exceptional evidence. See [Senfin's instructions](https://senfinsecurities.com/senfin-securities-open-account), [CDS digital guidance](https://www.cds.lk/pdf/cds_guideline/CDS_Guideline_2023-26-JUN-2023_Published.pdf) and [CDS resident routes](https://www.cds.lk/services/depository-operations/investor-account-services/opening-of-client-accounts-resident-individuals/).
4. **Complete and confirm.** Extract candidates into a review card. Show the source beside each suggestion. Ask only for missing or conflicting details. Keep the original document value, proposed value and applicant-confirmed value distinct. Never auto-answer declarations.
5. **Review and hand over.** Show all applicant-fixable issues together. On submission freeze the data, evidence versions and signed wording. Distinguish broker receipt, corrections, acceptance and external account opening. Require a verified external acknowledgement before displaying an opened account. See [CDS investor services](https://www.cds.lk/services/depository-operations/investor-account-services/overview/).

## Field coverage and decisions

The shared [registration registry](../src/lib/onboarding/field-registry.ts) defines 11 entries. The [question catalog](../server/questionnaire/question-catalog.ts) declares 29 top-level fields. Ten keys overlap. The 19 questionnaire-only keys include NIC, birth date, bank branch and employer. Preferred broker branch appears only in the smaller registry. This is a coverage mismatch, not evidence that every extra question must be mandatory.

| Area | What to add or reconcile | Acceptance check |
| --- | --- | --- |
| Applicant and account | Separate citizenship, residency, dual nationality, applicant type, participant and existing account status. | A resident with a different broker can proceed. Same-broker holders see support or recovery. |
| Legal name | Preserve NIC spelling, full expanded names, surname and dotted initials separately from preferred chat name. Apply the reported last-name convention as a suggestion. | A compound surname can be corrected without changing the NIC image or chat name. |
| NIC and DOB | Compare front and back, format, derived DOB and applicant entry. Detect incomplete images. | A mismatch opens one focused review card. An unreadable NIC is never silently accepted. |
| Address | Distinguish permanent, current and correspondence addresses. Add district, town consistency and building number in line 1 where one exists. Track proof type and issue date. | A home without a number can proceed. An address differing from the NIC opens a proof request. |
| Banking | Separate bank code, branch code, account number, holder and type. Preserve leading zeros. Maintain approved bank-specific rules with effective dates. | A branch prefix is flagged only for a confirmed rule. No branch digits are automatically removed. |
| Employment and funds | Add connected professional activities and expected annual investment band. Keep income, investment amount and funding source distinct. | A salaried applicant can also disclose savings. A self-employed applicant gets business questions. |
| Tax and compliance | Add explicit dual-citizenship and US-person questions, conditional FATCA evidence and PEP questions covering applicant, relatives and close associates. Confirm TIN, CRS and exception rules with compliance. | No declaration is preselected. A disclosure triggers the correct follow-up and human review. |
| Statements and terms | Confirm delivery preferences, broker agreement, CDS declaration, language, signature method and version. | A material amendment requires reconfirmation under an approved policy. |

Map these decisions to [CDS Form 1](https://www.cds.lk/pdf/cds-forms/CDS_1.pdf), [Form 1(A1)](https://www.cds.lk/pdf/cds-forms/CDS_1%28A-1%29_KYC.pdf) and the [official listing for Form 1(A2)](https://www.cds.lk/services/depository-operations/investor-account-services/opening-of-client-accounts-resident-individuals/). Confirm the current digital equivalents and obtain the approved A2 text. Paper fields and digital steps can differ.

## Delivery order

### First pilot

- Assign each field a stable key, source section, required condition, collection channel, validator, confirmation rule, reviewer and effective version. Automatically check that every blocking rule has a reachable input and that progress counts only applicable fields.
- Build a pre-submission screen grouping issues by root cause. Each item shows what differs, why it matters, how to fix it and whether staff can resolve it. Retain unaffected confirmations. Revalidate dependent fields after any change.
- Protect the chat boundary. The [orchestrator](../server/agent/orchestrator.ts) constructs model messages from prompt and history. Filter sensitive content before external processing. The [composer draft](../src/App.tsx) uses browser storage. Avoid retaining sensitive drafts there. Test with synthetic identifiers and inspect outbound payloads.
- Remove the generic passport alternative from resident digital fallback guidance. Keep a GN certificate in an exception queue until the broker confirms a specific permitted route. Never imply that it universally replaces a NIC.

### Reviewer pilot

- Provide a reviewer inbox with assignment, evidence comparison, reason codes, one consolidated correction request and a revision diff. Send a generic notification with an authenticated return link. Keep sensitive values out of email. Make links resilient to sign-out and device changes.
- Confirm whether video verification is universal or exception-based. The [selfie policy](../server/identity/selfie-screening-policy.ts) assumes a WhatsApp call. The PDF reports the practice, while Senfin describes more than one approval path. Track scheduled, completed, retry and escalated outcomes. Use approved channels and avoid recording calls by default.
- Replace [preview consent text](../server/consent/consent-registry.ts) after legal approval. Test ownership isolation, reviewer permissions, private file access, retention and deletion, duplicate submission prevention, handover retries and staff audit trails.

### Measure before expanding

Track first-review pass rate, correction rounds per application, median staff minutes, correction completion within seven days and time to broker acceptance. Count only eligible cohorts with complete observation windows. Report unresolved applications separately. Compare by issue category, language and device without storing document contents or OTPs in analytics.

## Most useful next inputs

1. A redacted set of accepted and returned applications, correction emails and final fixes, with pseudonymous IDs tying revisions together.
2. Current CSE app screens from registration to acknowledgement, blank broker forms, approved declarations and a reviewer checklist.
3. Bank and branch rules with synthetic valid and invalid examples, address proof age limits and exception evidence rules.
4. Written ownership of Senkadagala Finance, Senfin Securities and CSE/CDS responsibilities, including verification channels, submission permissions and terminal statuses.
5. Anonymized timestamps for first submission, return, correction, resubmission and acceptance. Exclude real identity documents, credentials, contact details and financial identifiers.
