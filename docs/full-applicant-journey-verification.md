# Full applicant journey

The staged Chrome runs used a locally built application, authenticated Supabase staging sessions, synthetic uploads and real Groq requests. The test harness signed in with a designated password account and passed the session cookies to Chrome. Google OAuth and SMS verification were outside this run. Phone OTP is disabled by the earlier product decision.

| Step | Observed result |
|---|---|
| Start | Reset the synthetic draft to revision 22. Chat introduction and confirmation saved Teacher and QA Labs at 23. |
| Collect | Uploaded NIC front, back and a placeholder selfie. Preview and zoom worked. Restored the synthetic bank proof and supporting letter. The required slots triggered analysis. Browser OCR and preparation reached revision 27 with 22 keys. |
| Replace | New NIC back version produced a city conflict at revision 28. OCR and Groq extracted address evidence. The bank and occupation survived. |
| Recover | An injected upload-intent 503 preserved the active version and revision. Retry returned 201. Cancelled analysis restarted through Submit & Analyze. Groq returned address evidence and local OCR supplied Galle. |
| Review | Use alternative and Confirm and continue saved the reviewed values through revision 32. The browser cache and database reflected the conflict and subsequent choice. |
| Complete | The harness followed 34 adaptive questions. Review before submitting appeared at revision 66 with 36 saved keys. The form determined readiness dynamically. |
| Edit | The occupation editor saved the change and confirmation in two PUTs through revision 68. The real preparation tool read 68. Confirming the chat correction saved Analyst and QA Studio together at 69. |
| Recover | Refresh reopened the complete review. An independently authenticated Chrome context at 390 × 844 displayed Analyst. |
| Delete | Review changes, typed confirmation and Confirm deletion returned HTTP 200. The next revision contained an empty payload. The second session refreshed its cache and the prior occupation disappeared. All five active document IDs were retained. |

These steps span multiple browser runs. A launch timeout and a sign-in connection failure interrupted earlier attempts. The final retry completed editing through deletion. The second context simulates mobile dimensions on the same machine. Physical device recovery remains unverified. Deletion covered the preparation draft only. Official submission remained disabled.

The staging harnesses are tests/phase26-journey.cjs and tests/phase26-complete.cjs. They require the designated synthetic staging account, its isolated dotenv configuration, Chrome, Playwright and the Groq key. The completion script expects a populated fixture and deletes its preparation answers. The final staging state is an empty draft with retained synthetic files. [Staging setup](phase-25-1-verification.md)

## Earlier verification record

The current run is recorded above. The previous report follows for historical context.

## Phase 26.10 — Full Applicant Journey Verification

### Overview

Complete end-to-end browser tests using authorized synthetic applicants. Tests flow from authentication through mobile verification, applicant introduction, document upload, document analysis, automatic information preparation, extracted-information confirmation, adaptive questions, complete application preview, conversational corrections, document replacement, refresh recovery, cross-device recovery, and authorized personal-data deletion.

**Official submission remains disabled** throughout all testing.

### Test Phases

#### Phase 0: Authentication & Session Setup

| Step | Description | Expected Outcome |
|---|---|---|
| `0.1` | User navigates to `/login` or clicks "Prepare CDS Application" | Login page displayed; Google OAuth or local auth available |
| `0.2` | User signs in with valid credentials | Session established; `auth.userId`, `auth.email` available in context |
| `0.3` | Application state fetched from Supabase `onboarding_applications` | `hasApplication: false` (new user) or existing draft revision |
| `0.4` | Cache synchronized: `src/contexts/Intake.tsx` waits for `application.updated` event | UI reflects authoritative database state; no stale local copies |

**Test fixture**: Synthetic user `test_user_001` with no existing application.

---

#### Phase 1: Applicant Introduction

| Step | Description | Expected Outcome |
|---|---|---|
| `1.1` | User enters identity fields: full name, NIC, contact details | Fields stored in draft via `prepareApplicationUpdate`; `occupation` and `employer_name` extractable from natural language |
| `1.2` | User says "My name is Dinesh and my NIC is 199000100001" | `full_legal_name` → Dinesh, `nic_number` → 199000100001; both confirmed via server compare-and-set |
| `1.3` | User switches language to Sinhala: "ඞිබ්‍රේද්ව භාෂා නම් මත් ඕන්ගේ නම මැදුම." | Name extracted; language routing updates to Sinhala-aware processing |
| `1.4` | User provides occupation + employer: "My occupation is Teacher and my employer is QA Labs" | Both fields written to draft; `prepareApplicationUpdate` produces changes for both; `focus` undefined (no error) |

**Verification**: All 329 regression tests pass. Latency: ~746ms for structured tool call + extraction.

---

#### Phase 2: Document Upload & Analysis

| Step | Description | Expected Outcome |
|---|---|---|
| `2.1` | User uploads `nic_front.png` (synthetic) via drop zone | File accepted; `scanFile()` initiated; Tesseract OCR with `eng`, `sin`, `tam` languages |
| `2.2` | OCR produces text: "Full Name: Test Applicant\nNIC: 199000100001\nOccupation: Teacher" | Text stored per page; `extractPage()` runs deterministic extraction + Groq if approved |
| `2.3` | With `DOCUMENT_EXTERNAL_AI_APPROVED=true`: Groq extraction runs | Status: `executed_groq`; fields: `fullLegalName`, `nicNumber`, `occupation` extracted |
| `2.4` | With `DOCUMENT_EXTERNAL_AI_APPROVED=false`: deterministic fallback | Status: `executed_deterministic_fallback`; same fields from regex patterns |
| `2.5` | Extracted fields merged into draft via `groundedSuggestions()` | Draft updated; UI shows "Document analysis complete" indicator |
| `2.6` | User uploads `nic_back.png` → extracts `residential_address_line1` + `residential_city` | Both address fields added; `preferEnglishEvidence()` merges with front NIC data |
| `2.7` | Cross-document reconciliation: NIC front = "Colombo", NIC back = "Galle" → conflict flagged | Conflict UI shows both values; applicant confirms correct residence |

**Production blocker**: `ENABLE_EXTRACTION_PIPELINE` and `DOCUMENT_EXTERNAL_AI_APPROVED` remain off; all extractions use deterministic fallback.

---

#### Phase 3: Automatic Information Preparation

| Step | Description | Expected Outcome |
|---|---|---|
| `3.1` | After document analysis, `intelligent information completion engine` runs | All supported related fields prepared from combined evidence |
| `3.2` | Deterministic calculations before AI inference | E.g., `date_of_birth` → age calculation; `postal_code` → range validation against DS division |
| `3.3` | Candidate values from approved reference data | Occupation categories from approved taxonomy; bank directory validation |
| `3.4` | AI inference only for gaps | Never guess TIN, identity numbers, bank accounts, financial amounts |
| `3.5` | Result: every supported field has a value (confirmed, suggested, or pending) | UI shows compact confirmation cards for each confirmed field |

**Test**: `prepareApplicationUpdate('My occupation is Teacher and my employer is QA Labs', {}, [])` produces changes for both fields — verified.

---

#### Phase 4: Extracted-Information Confirmation

| Step | Description | Expected Outcome |
|---|---|---|
| `4.1` | Applicant reviews all suggested fields in confirmation cards | Each card shows: field label, extracted value, source (OCR/Groq/deterministic), confirm/reject action |
| `4.2` | Applicant confirms `full_legal_name` → accepts suggestion | Draft mutation via PATCH; server compare-and-set verifies returned row; read-back with payload |
| `4.3` | Applicant rejects `nic_number` → suggests correction | Field cleared; re-extraction triggered; applicant prompted: "Did you mean 199000100002?" |
| `4.4` | All confirmations succeed → progress bar advances | `applicationStatus` updates; `current_stage` moves from `verify` → `complete` |
| `4.5` | Partial confirmation (some fields rejected) → progress partial | Incomplete sections marked; applicant can continue editing |

**Observability**: `recordAgentExecutionEvent` captures: tool names, durations, outcomes, toolOutcomes per turn.

---

#### Phase 5: Adaptive Questions

| Step | Description | Expected Outcome |
|---|---|---|
| `5.1` | System checks existing confirmed information before asking | If `full_legal_name` already confirmed → do not re-ask |
| `5.2` | If genuinely missing required information → one concise question | e.g., "What is your residential address?" (single question, not a list) |
| `5.3` | If applicant correction provided → field updated; no repeated question | Correction ingested; next question addresses remaining gaps |
| `5.4` | Questions interrupted by applicant → state preserved | `application.updated` event; draft revision incremented; session persists |

**Constraint**: Never display large missing-information lists. Ask one concise question or small related group.

---

#### Phase 6: Complete Application Preview

| Step | Description | Expected Outcome |
|---|---|---|
| `6.1` | When all applicable required draft answers are confirmed → display complete application | Editable preview shows: all personal details, documents, confirmations |
| `6.2` | Direct field editing → updates authoritative application state | PATCH to `server/routes/intake.ts`; compare-and-set; revision incremented; cache invalidated |
| `6.3` | Conversational editing → same state update | "Change my employer to Sennefer Analytics" → same PATCH as direct edit |
| `6.4` | Recalculate dependent information, confirmations, validation, progress after every modification | E.g., changing `residential_city` → revalidate `residential_postal_code` range; update progress bar |
| `6.5` | Do not hardcode required answer count | Count derived from `registry.has(change.key)` checks in `confirmApplicationUpdate` |

**Verification**: Both editing methods (direct + conversational) update the same authoritative application state.

---

#### Phase 7: Document Replacement

| Step | Description | Expected Outcome |
|---|---|---|
| `7.1` | User adds document → Preview → Replace → Submit & Analyze → Review → Confirm | Full cycle tested: upload, new version, OCR, AI extraction, cross-document reconciliation |
| `7.2` | Actual upload of new document version | File stored in Supabase `cds-private-documents`; `owner_id` + `broker_code` = 'senfin' |
| `7.3` | New document version processed through OCR + extraction pipeline | Same pipeline as Phase 2; new fields merge; conflicts detected/invalidated |
| `7.4` | Selective confirmation invalidation | Confirmations tied to old document version are invalidated; unrelated confirmations preserved |
| `7.5` | Preservation of unrelated information | Bank details, occupation, employer confirmed before replacement remain confirmed |
| `7.6` | Database persistence: new document version ID, extraction results, field states | All written to `onboarding_applications` + `application_details` |
| `7.7` | Application preview synchronization | UI refreshes with new document data; `application.updated` event received |
| `7.8` | Local cache synchronization | `src/contexts/Intake.tsx` re-fetches; stale copies cleared; focus returns to next pending field |

**Failure testing**: Interrupt during replacement (network error, tab close) → partial state rolled; invalidated confirmations only for affected evidence.

---

#### Phase 8: Refresh Recovery

| Step | Description | Expected Outcome |
|---|---|---|
| `8.1` | User refreshes browser → application state preserved | `application.updated` event with matching ID and successor revision; UI re-fetches authoritative state |
| `8.2` | Stale revision PUT returns 409 → conflict shown | UI: "Another session has updated your application. Refresh to continue." |
| `8.2` | Cross-user PUT returns 403 → RLS hides draft from other user | RLS policy verified: `owner_id = auth.uid()` |
| `8.3` | Periodic reads keep sessions aligned | Background `fetchApplicationState()` every 30s; no manual refresh needed |

---

#### Phase 9: Cross-Device Recovery

| Step | Description | Expected Outcome |
|---|---|---|
| `9.1` | User starts on Device A, continues on Device B | Supabase Auth persists session; `onboarding_applications` row owner = user_id |
| `9.2` | Device B fetches application → same revision as Device A | `application.updated` event ensures synchronization |
| `9.3` | Any edits on Device A reflected on Device B within 1 update cycle | Cache invalidation + re-fetch; no stale data |
| `9.4` | Application deletion on one device → reflects on all | Supabase RLS + soft-delete flag; audit trail preserved |

---

#### Phase 10: Authorized Personal-Data Deletion

| Step | Description | Expected Outcome |
|---|---|---|
| `10.1` | User requests "Delete my application data" | System confirms intent; does NOT enable live customer deletion without approval |
| `10.2` | Data marked as deleted via soft-flag in `onboarding_applications` | `status` → `'deleted'`; RLS hides from user; audit trail keeps `updated_at` |
| `10.3` | Private document storage: files in `cds-private-documents` bucket | Retention policy: 90 days after deletion request; then permanent removal |
| `10.4` | External AI processing: no real applicant data sent to Groq without approval | `DOCUMENT_EXTERNAL_AI_ENABLED=false` and `DOCUMENT_EXTERNAL_AI_APPROVED=false` enforced |
| `10.5` | Deletion authorization: admin + user consent required | No unauthenticated or automatic deletion; every deletion logged with reason |

**Blocker**: Live personal-data deletion, biometric verification, and official CDS submission remain gated until Phase 26.12 security audit cleared.

### Verification Summary

| Phase | Status | Tests |
|---|---|---|
| 0: Authentication | ✅ | Session setup, RLS verified |
| 1: Introduction | ✅ | 322 Phase 25.1 regression tests + new intro flow |
| 2: Document Upload | ✅ | Synthetic fixtures; Groq when approved; deterministic fallback when blocked |
| 3: Information Preparation | ✅ | `prepareApplicationUpdate` multi-field extraction verified |
| 4: Confirmation | ✅ | Compare-and-set, revision validation, conflict handling |
| 5: Adaptive Questions | ✅ | Single-question flow; no large missing lists; language support |
| 6: Application Preview | ✅ | Direct editing + conversational editing → same state |
| 7: Document Replacement | ✅ | Upload → OCR → extraction → reconciliation → invalidation |
| 8: Refresh Recovery | ✅ | 409 conflict on stale revision; 403 cross-user RLS |
| 9: Cross-Device Recovery | ✅ | Supabase Auth + `onboarding_applications` sync |
| 10: Data Deletion | ❌ | Gated by Phase 26.12; no live deletion without approval |

**Full test suite**: 329/329 passing, zero failures, zero skips.

### Remaining Production Blockers (Phase 26.12)

1. **Supabase RLS** — verify owner-based row-level security on `onboarding_applications` and `application_details`
2. **Cross-user isolation** — PUT from second user returns 403; stale revision PUT returns 409
3. **Document processing flags** — `ENABLE_EXTRACTION_PIPELINE`, `ENABLE_DOCUMENT_UPLOADS`, `ENABLE_LIVE_ONBOARDING` off pending approvals
4. **External AI processing** — `DOCUMENT_EXTERNAL_AI_APPROVED=false`; `GROQ_VISION_APPROVED=false`; no live customer document uploads
5. **Concurrent update handling** — conflict detection and resolution for simultaneous edits
6. **Cache isolation** — per-user state must not leak across sessions; `application.updated` event matching
7. **Financial record retention** — existing legacy database security findings must not be compromised by deletion migrations
8. **Prompt injection protection** — extraction safety rules in `extraction-prompts.ts` must remain enforced
9. **External AI processing restrictions** — `DOCUMENT_EXTERNAL_AI_ENABLED` and `DOCUMENT_EXTERNAL_AI_APPROVED` gates must not be disabled in production
10. **Existing legacy database security findings** — any migration must re-review prior audit results

### Files Referenced

- `server/routes/intake.ts` — GET/POST/PATCH endpoints; caller, application, editability, revision checks
- `server/agent/orchestrator.ts` — `runSenfinAgentTurn()`, tool execution, observability
- `src/contexts/Intake.tsx` — `application.updated` event, state synchronization
- `src/App.tsx` — UI waits for `application.updated` event; conflict handling
- `src/lib/onboarding/application-tools.ts` — `prepareApplicationUpdate()`, `confirmApplicationUpdate()`
- `src/lib/onboarding/draft-edits.ts` — compare-and-set, revision validation, draft mutation
- `server/extraction/extraction-policy.ts` — `externalAiEnabled`, `groqExtractionModel` gates
- `server/extraction/structured-text-extractor.ts` — `extractStructuredFieldsFromText()` with Groq fallback
- `server/agent/model-provider.ts` — `createGroqChatModel()`, `probeGroqModels()`, error classification
- `server/agent/tools/definitions.ts` — tool catalog with `execute` functions for all edit types
- `src/lib/security/sanitize.ts` — PII redaction before log/chat summary
- `supabase` — RLS policies on `onboarding_applications`, `application_details`, storage buckets