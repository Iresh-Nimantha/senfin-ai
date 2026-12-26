# CDS submission completeness

The production audit checked the single submitted Senfin record against the resident registration fields and applicable conditional requirements. Four keys were missing.

| Key | Source for future submissions |
|---|---|
| email_address | Verified Supabase account email |
| mobile_number | Confirmed contact answer, or verified_phone_number when supplied by authenticated phone verification |
| correspondence_address_line1 | Confirmed correspondence address or the residential line when the applicant chose the same address |
| correspondence_city | Confirmed correspondence city or the residential city under the same choice |

The dashboard reads application_details.answers directly. The previous submission used only accepted draft fields. The account email and phone were displayed separately, and the same-address choice hid the separate address questions. The new review builder combines these sources and keeps a separately entered correspondence address intact. The applicant must confirm a communication method. An unverified phone entered in the application stays labelled mobile_number.

GET /api/intake/review shows the contact details and issues. POST rechecks the latest saved answers, document IDs and revisions. An incomplete request returns 422 with the issues. The assistant can provide a short tip using field identifiers and validation reasons. A provider failure leaves the checks in force. A successful write requires a matching database readback.

Migration 0021_submission_contacts.sql was applied on staging. It checks the authenticated email and phone source, required answers and address consistency while preserving the document and revision locks. The migration checks the original function fingerprint. Coordinate the app and database release together. The production record still needs an authorized correction. Review the original contact evidence and obtain confirmation before changing a submitted record.

## Verification

- 334 regression tests passed. Typecheck and Vercel build passed.
- The authenticated staging endpoint returned 37 issues for the incomplete test fixture and preserved revision 72.
- The staging SQL test rejected seven missing fields and a substituted email, saved a complete synthetic record, compared the entire stored JSON and rolled back the transaction.
- Chrome tested the review preview, a simulated 422, disabled submission, renewed consent and the success screen using mocked HTTP responses.

The staging SQL harness is supabase/inspection/submission_contacts_staging_test.sql. It requires the synthetic revision 72 fixture with five test documents. The endpoint check uses CHECK_STAGE_REVIEW=1 with tests/phase26-journey.cjs. No production submission or historical record was changed.
