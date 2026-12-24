# Remaining production blockers

## Phase 24 release gates

- The legacy anonymous grants remain a production blocker. No migration or grant change was applied.
- Verify owner RLS, deployed optional tables, recent authentication claims, read-back after erasure, cross-tab invalidation and memory suppression in an approved isolated Supabase environment. Add shared confirmation storage before multi-instance deployment.
- Approve retention, account termination, evidence deletion and durable job reconciliation separately. Chat hiding retains messages. External document processing, live upload, biometric verification and official submission remain gated.
- Run a current advisory check with an approved registry. See [Phase 24 verification](phase-24-verification-report.md).

## Phase 23 release gates

- Approve and verify the private storage replacement lifecycle before live uploads. Browser-only replacements retain extracted provenance but cannot restore selected files across sessions.
- Raise and measure multilingual and low-quality OCR on an approved representative set. Phase 23 remained at 32 of 39 exact normalized fields on the synthetic set.
- Verify real cross-device persistence, broker-authoritative consent, and supported structured document models with authorized fixtures.

## Phase 21 release gates

- Resolve anonymous grants on the 24 legacy tables listed in [the dry-run SQL](legacy-anonymous-access-review.sql). It has not been applied. Review authenticated grants, staff and service accounts, storage policies, functions and API exposure independently before deploying changes.
- Confirm real SMS delivery, expiry, cooldown, UUID continuity, two independent users, account switching, browser restart and cross-device recovery. Recheck the operator session after deployment. Test OTP is insufficient for carrier verification.
- Keep visual review and rescan available. The synthetic OCR set matched 32 of 39 labeled fields. The representative accuracy targets have not been established.
- Verify the server extraction flag separately. It was already true during the Phase 21 status check. Uploads, external document AI and official submission were false.
- Complete formal review of the [matrix](cds-field-traceability-matrix.md), including distinct domestic and foreign PEP roles and follow-ups. The new prompts are preparatory only.

## Broker and operational approvals

- Obtain broker-approved account-specific requirements, occupation and income options, bank and branch directories, TIN evidence rules, tax, FATCA, CRS, PEP and agreement versions.
- Approve data retention, draft deletion, audit controls, authenticated role privileges and a reviewed migration from a per-user working copy to a specific application revision. Do not trust owner-editable provenance.
- Require approved private uploads and extraction jobs, document classification, robust anti-malware checks, identity and liveness review, evidence regions and signed staff outcomes. No external processing of real documents without approval.
- Validate actual Google and mobile verification, recovery across devices, staff access and authorized submission in staging. Complete multilingual UI, accessibility, security review and representative accuracy and latency studies.
- Keep live onboarding, uploads and external document AI off. Do not start production extraction jobs before review.
