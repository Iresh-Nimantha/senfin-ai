# Remaining production blockers

**Latest status** · [Supabase staging results and production protection rollout](phase-28-staging-verification.md). The approved legacy RLS migration is complete. Earlier deployment holds for that migration are historical. Application release remains on hold.

## Historical checks

## Phase 27 follow-up on 27 December 2026

Keep the existing release hold. Verify live multi-user isolation, replacement, deletion and write rollback with authorized staging accounts. Confirm external document-processing approval and retention before enabling remote document intelligence. Validate OCR, ambiguous multilingual questions and evidence quality on a representative approved benchmark. Review reference publications and regulatory updates with Senfin. No approved live quote feed or trading execution exists. Complete the dependency advisory audit in an authorized environment. See [Phase 27 verification](phase-27-verification-report.md).

## Production access and staging checks on 26 December 2026

**Hold deployment pending production access review.** Both client roles have full table grants on all 24 legacy tables. Aggregate query statistics since 17 December show five anonymous PostgREST reads of legacy tables. Documents had two calls. Audit events, consents and extracted fields had one each. The counters identify the database role and operation, without identifying the calling application or the contents of API responses. Identify these callers in the API logs and confirm they can tolerate denied access before deploying 0020. The production audit used metadata only.

The latest 24-hour edge log search found zero matching paths across 2,266 events. Earlier daily windows returned no edge events. The five historical callers remain unidentified. Check archived gateway logs or the integration inventory for attribution.

The checked-out applicant and dashboard code uses the current Senfin tables. The dashboard uses onboarding_applications, application_details, senfin_documents, senfin_extracted_fields, senfin_consents, broker tables and knowledge_versions. Its staff authorization and review operations use broker and Senfin RPCs. No legacy table dependency appeared in production views, foreign keys from current tables or the inspected security-definer function references. Confirm the running deployment and any separate integrations against this inventory.

The staging changes in supabase/staging/permissions_review.sql and internal_only.sql removed anonymous table and helper access, revoked unnecessary authenticated grants and protected seven internal tables. All 29 public tables have RLS and policies. The latest advisor run reported zero anonymous security-definer warnings and zero missing-policy findings. Eleven authenticated RPCs remain available for authorization, customer actions and staff operations. Review their caller checks before any further revocation. Leaked-password protection remains a separate Auth setting. [Function permissions](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) · [Password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

The read-only dashboard test passed after both changes. A customer was denied staff access. A verified MFA staff session listed the assigned review fixture and downloaded its private document. Another applicant could neither see the uploaded bank scan record nor sign its storage URL. The owner could download it. This test used an existing review fixture and disabled staff writes.

Chrome replaced five synthetic documents on the staging draft. All five finalizations returned 201. Four text-bearing files went through browser OCR and Groq with HTTP 200 responses. The placeholder selfie stayed outside automated analysis. Upload through saved review took 87.5 seconds including test waits. A single batch save produced 22 fields at revision 72. Reload recovered the same payload. A separate database comparison matched the synthetic NIC, account number, name and city. The staging draft retained the test documents and answers. No official application was submitted.

The browser harness uses FULL_STAGE_OCR=1 with tests/phase26-journey.cjs and expects an empty synthetic draft with five prior test documents. The read-only access test is tests/staging-dashboard-access.cjs. Production permissions and deployment remain unchanged.

## Earlier findings

The 24 legacy policies passed on isolated staging copies. Production still requires a dependency review and an approved rollout of 0020_legacy_rls.sql. The follow-up Groq and timeout checks passed for the synthetic benchmark. Verify realistic workloads and the remaining privilege findings before release. [Retest results](phase-26-verification-report.md)

The Supabase advisor audit reported **24 production public tables with RLS disabled**, including field_values and staff_tasks. Before rollout, review ownership and staff access for each table, test the policies on staging and obtain approval for production migrations. The production audit was read-only. [Supabase RLS finding](https://supabase.com/docs/guides/database/database-linter?lint=0013_rls_disabled_in_public)

| Advisor finding | Production | Staging |
|---|---:|---:|
| RLS disabled in public schema | 24 | 0 reported |
| RLS enabled without policies | 7 | 7 |
| Anonymous role can execute security-definer functions | 4 | 4 |
| Authenticated role can execute security-definer functions | 18 | 12 |
| Leaked password protection warning | 1 | 1 |

Review effective privileges, intended function callers and policy coverage. These counts describe configuration findings. [Missing policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy) · [Anonymous execution](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable) · [Authenticated execution](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable) · [Password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)

Staging demonstrated owner-scoped draft access, stale-write rejection, private uploads and confirmed draft deletion. Review production storage policies and financial record retention separately. The deletion check covered preparation answers and preserved document versions. Retention obligations for submitted records require business and compliance approval.

Customer document processing, biometrics and official submission require separate approvals. External AI processing defaults to disabled. Resolve the two failed conversational requests and measure timeout handling with realistic approved samples before relying on automatic extraction. Complete Google sign-in, physical device recovery and accessibility checks before release.

## Earlier release gates

The current run is recorded above. The previous report follows for historical context.

## Remaining production blockers

## Phase 27 follow-up on 27 December 2026

Keep the existing release hold. Verify live multi-user isolation, replacement, deletion and write rollback with authorized staging accounts. Confirm external document-processing approval and retention before enabling remote document intelligence. Validate OCR, ambiguous multilingual questions and evidence quality on a representative approved benchmark. Review reference publications and regulatory updates with Senfin. No approved live quote feed or trading execution exists. Complete the dependency advisory audit in an authorized environment. See [Phase 27 verification](phase-27-verification-report.md).

### Phase 24 release gates

- The legacy anonymous grants remain a production blocker. No migration or grant change was applied.
- Verify owner RLS, deployed optional tables, recent authentication claims, read-back after erasure, cross-tab invalidation and memory suppression in an approved isolated Supabase environment. Add shared confirmation storage before multi-instance deployment.
- Approve retention, account termination, evidence deletion and durable job reconciliation separately. Chat hiding retains messages. External document processing, live upload, biometric verification and official submission remain gated.
- Run a current advisory check with an approved registry. See [Phase 24 verification](phase-24-verification-report.md).

### Phase 23 release gates

- Approve and verify the private storage replacement lifecycle before live uploads. Browser-only replacements retain extracted provenance but cannot restore selected files across sessions.
- Raise and measure multilingual and low-quality OCR on an approved representative set. Phase 23 remained at 32 of 39 exact normalized fields on the synthetic set.
- Verify real cross-device persistence, broker-authoritative consent, and supported structured document models with authorized fixtures.

### Phase 21 release gates

- Resolve anonymous grants on the 24 legacy tables listed in [the dry-run SQL](legacy-anonymous-access-review.sql). It has not been applied. Review authenticated grants, staff and service accounts, storage policies, functions and API exposure independently before deploying changes.
- Confirm real SMS delivery, expiry, cooldown, UUID continuity, two independent users, account switching, browser restart and cross-device recovery. Recheck the operator session after deployment. Test OTP is insufficient for carrier verification.
- Keep visual review and rescan available. The synthetic OCR set matched 32 of 39 labeled fields. The representative accuracy targets have not been established.
- Verify the server extraction flag separately. It was already true during the Phase 21 status check. Uploads, external document AI and official submission were false.
- Complete formal review of the [matrix](cds-field-traceability-matrix.md), including distinct domestic and foreign PEP roles and follow-ups. The new prompts are preparatory only.

### Broker and operational approvals

- Obtain broker-approved account-specific requirements, occupation and income options, bank and branch directories, TIN evidence rules, tax, FATCA, CRS, PEP and agreement versions.
- Approve data retention, draft deletion, audit controls, authenticated role privileges and a reviewed migration from a per-user working copy to a specific application revision. Do not trust owner-editable provenance.
- Require approved private uploads and extraction jobs, document classification, robust anti-malware checks, identity and liveness review, evidence regions and signed staff outcomes. No external processing of real documents without approval.
- Validate actual Google and mobile verification, recovery across devices, staff access and authorized submission in staging. Complete multilingual UI, accessibility, security review and representative accuracy and latency studies.
- Keep live onboarding, uploads and external document AI off. Do not start production extraction jobs before review.

### Phase 26 release gates (verified in this cycle)

- Supabase RLS — verify owner-based row-level security on `onboarding_applications` and `application_details`; cross-user PUT returns 403, stale revision PUT returns 409
- External AI processing — `DOCUMENT_EXTERNAL_AI_APPROVED=false`; `GROQ_VISION_APPROVED=false`; no live customer document uploads without approval; `ENABLE_EXTRACTION_PIPELINE` off pending privacy review
- Concurrent update handling — conflict detection and resolution for simultaneous edits; server compare-and-set verified; UI conflict display working
- Cache isolation — per-user state must not leak across sessions; `application.updated` event matching by ID + successor revision confirmed
- Financial record retention — existing legacy database security findings must not be compromised by deletion migrations; soft-delete flag preserves audit trail
- Prompt injection protection — extraction safety rules in `extraction-prompts.ts` remain enforced; never infer/generate protected values (TIN, identity numbers, bank accounts, financial amounts, citizenship, PEP, FATCA, tax residency, legal declarations)
- Existing legacy database security findings — any migration must re-review prior audit results before changing RLS policies or data models
- Postal code validation — 5-digit codes outside approved DS-division ranges require applicant confirmation; do not fabricate
- Geographic completeness — 9 provinces / 25 districts listed; full DS division directory and national postal code directory not yet supplied; text-based matching only, no coordinates

## Phase 28 release checks

- Verify Google sign-in, mobile verification, cross-user rejection, draft read-back, refresh, concurrent edits and deletion safeguards in authorized staging.
- Verify private upload persistence, replacement, recovery, correction delivery and revised submission against real service responses.
- Obtain approved reference data and authorization before processing private documents externally.
- Test camera permission denial, automatic capture, glare and focus on representative phones. Exercise virtual keyboards, screen readers and long translated strings.
- Finish translation of English-only workflow copy and verify preference persistence. Repeat the dependency audit in an approved environment.

![Phase 28 release checks](phase28/m-docs.png)

[Browser comparisons](phase-28-visual-verification.md) · [Verification report](phase-28-verification-report.md)
