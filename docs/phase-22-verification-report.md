# Phase 22 · Applicant experience

The normal chat workspace has no permanent draft toolbar. The welcome screen offers a single CDS entry or continuation action. Natural-language requests and current assistant actions lead to the same inline panel. Existing conversation records and the 90-field registry keep their original shape.

## Interface audit

| Area | Previous preparation experience | Phase 22 |
|---|---|---|
| Start and resume | Persistent draft controls and stage toolbar | Welcome action and contextual chat entry |
| Introduction | Introduction inside a multi-tab dialog | Optional description and a short question |
| Documents | Seven primary tiles, per-document result editors and technical metadata | Four primary tiles, conditional extras, one batch action and one handoff to review |
| Review | Separate Review, All, section selection and extracted-field editing | One review with five expandable groups, inline edits and source details on demand |
| Questions | Next, Missing and All exposed through the same draft dialog | One question at a time and a text summary on request |
| Readiness | Separate workflow views | One preparation summary with a contextual link for an existing broker application |

Six applicant interface families remain across chat, introduction, documents, review, contextual questions and readiness. The primary preparation workflow uses one inline panel and the compact document picker. Camera, preview, account settings and the existing broker application dialogs continue to serve their own entry points. Historical chat cards still render. The newest task suppresses the cards it replaces.

## Measurements

The prior All mode could render 69 eligible fields for an empty draft and 77 on the shared synthetic journey. The new flow showed exactly one input or choice group in the question card. Review groups start collapsed for general review and open for a targeted request or a field conflict. The document list displays file status and provides one review handoff.

The shared fixture prepared 18 compound draft values from a work and funding statement, a NIC image and a bank PDF. Six required answers and three visible screening answers were still blank in the component calculation. Candidate confirmations remain separate from those counts. The browser exercise completed one remaining question with no repeat after confirmation, corrected one account number and retained its leading zero after reload. Fixture count and timing are observations from that path. There was no full prior journey timing or applicant study.

The browser checks passed at 390 × 844 and 1440 × 900. The scripted journey took 10.36 seconds and 8.42 seconds respectively, including recovery, fixed waits and one remaining question. They used synthetic documents, simulated authentication and draft API responses, real Vite UI and browser OCR, plus the server draft payload validator. They checked review, correction, reload, question focus and horizontal layout. The component suite covered the completion rules and the selective confirmation action. A complete accessibility audit and full localized interface review remain open. Catalog labels and choice copy use the selected language where available.

## Evidence quality and gates

The Phase 21 OCR fixtures still matched 32 of 39 expected field values after adding Unicode and separator normalization. A contrast retry did not improve that result and was dropped. Existing sideways recovery works on the rotated fixture. Sinhala and Tamil names, blur and cropping remain limiting cases. The scanner reports partial results and lets applicants retake a file or correct the affected field.

The completion pass uses explicit statements, deterministic NIC and name rules, the normalized street number and clearly delimited postcode when present, and existing bank reference and owner-name checks. Confirmed values are preserved and conflicting evidence gets review. Bulk confirmation requires a click and excludes declarations, uncertain OCR, deterministic suggestions and conflicting fields. Geographic and occupation mapping still require approved reference sets. Contact identity comes from the authenticated profile. The existing broker questionnaire retains its validated handoff. No new provider receives document data.

TypeScript, lint and production build passed. npm audit reported zero known vulnerabilities. 273 tests passed, including three new regression tests. No live database changes were made in Phase 22. See [remaining blockers](remaining-production-blockers.md) and the [review-only legacy grants script](legacy-anonymous-access-review.sql). Official submission remains disabled.
