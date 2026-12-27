# Phase 28 · Supabase staging and release review

27 December 2026 · Applicant release on hold

## Production change

With explicit approval, applied the SQL in [0020](../supabase/migrations/0020_legacy_rls.sql) as `senfin_legacy_backend_only_rls` with a three-second lock timeout. Do not replay 0020 against this project. Reconcile the remote migration history with the repository before a batch deployment.

| Metadata check | Before | After |
|---|---:|---:|
| Legacy tables | 24 | 24 |
| Tables with RLS | 0 | 24 |
| Tables with anonymous or authenticated client grants | 24 | 0 |
| Legacy policies | 0 | 24 |
| Tables readable by service role | 24 | 24 |

The existing isolation test passed on 24 disposable staging tables in a rolled-back transaction. The follow-up production security advisor had no RLS-disabled errors. Across 74 PostgreSQL log events in the available window, none contained “permission denied for table”. This sample cannot rule out regressions in infrequent callers. Monitor legacy integrations. Resolve a legitimate dependency through an approved backend path, without restoring blanket client grants.

The advisor still flagged four anonymous and twenty authenticated security-definer grants, nine RLS tables without policies and disabled leaked-password protection. Three anonymous grants are trigger functions. The fourth is save_application_details. Both customer submit and reply RPCs deny anonymous execution. These are inventory findings, not proof of exploitation. Review each grant against its intended callers. No other production changes, application deployment or production record writes were performed.

## Real staging results

The local production client and Express server used the dedicated senfin-desk-staging project. The tests started with two authenticated synthetic users and an existing draft. The browser received session cookies from password sign-in. No real applicant documents or external AI processing were used.

| Scenario | Observed result |
|---|---|
| Draft and inbox | Owner received 200. Other account received 404 for review and inbox. |
| Correction access | Before the fix, the other account received 200. After the fix, it received 403 and the owner received 200. No private data disclosure was established by the status alone. |
| Related access | The second account was denied on extracted fields, conflicts, questionnaire, validation, final review and messages. All 65 ownership checks in the seven route modules now require an affirmative result. |
| Storage | Downloaded all five synthetic private files. Replaced the synthetic broker letter with identical bytes via signed upload and completion. Downloaded the new version and compared it byte for byte. Version history changed. |
| Draft integrity | A cross-account write returned 403, a stale write returned 409 and the direct cross-account draft query returned no rows. |
| Form | Browser chat changed the city. A separate sign-in read the same saved answers. Reload opened the application. A complete synthetic PUT produced zero pending fields and zero review issues. |
| Consent | Missing consent returned 400. An incomplete application with consent returned 422. In Edge, the complete application opened review with consent unchecked and enabled Submit after the check. The browser did not send a successful submission. |
| Database submission | The [rollback test](../supabase/inspection/submission_contacts_staging_test.sql) rejected seven missing-answer cases and an email mismatch. The authenticated RPC accepted the complete fixture. Stored answers matched exactly and the transaction rolled back. Repeated after the storage replacement. |
| Restoration | Original 22-field payload restored and compared after the browser tests. Revision advanced from 72 to 83. The application remains a draft. |
| Staff compatibility | Read-only dashboard test passed anonymous denial, customer restrictions, MFA staff queue and private fixture read. Staff writes were disabled. |
| Local checks | 343 passed, zero failed, skipped or cancelled. Lint and typecheck both run TypeScript. Production build, whitespace and unsafe-pattern checks passed. Offline npm audit reported zero findings. It cannot confirm current advisories. |

## Reproduction

Use Node with the project dependencies, Playwright and Edge. Set SENFIN_STAGING_FILE to the protected staging environment file if it is outside the default sibling workspace. Do not copy secrets into the project.

- Run `node --import tsx tests/phase28-staging.cjs` against the existing incomplete Test Applicant fixture. This exercises authorization, rejected submissions and private previews. The harness restricts the target project and blocks the successful submission RPC.
- Set PHASE28_CHECK to edit for temporary draft changes, read-back, browser consent and restoration. Reserve the synthetic account for this run. A concurrent change prevents automatic overwrite. REPLACE_TEST_COPY=1 explicitly creates a new version of the synthetic letter. SKIP_PREVIEWS=1 skips storage checks.
- Run the submission inspection SQL only on staging. It verifies the synthetic applicant and five test documents and uses the current revision.
- Run `node tests/staging-dashboard-access.cjs` with the read-only staging staff fixture and `node --import tsx --test --test-concurrency=2 --test-timeout=180000 tests/*.test.ts` locally.

## Remaining gates

1. Test fresh Google sign-in and real mobile verification with controlled test identities. The test continued an existing application and did not deliver an OTP.
2. Verify the complete browser-to-broker handoff and a staff-initiated correction and resubmission in an isolated disposable case. The current test separates browser consent from the database rollback test. The latest staff instruction is informational. Only server-side correction scope can authorize a change.
3. Test camera autofocus, glare and automatic capture on phones, virtual keyboards, screen readers, translations and native-language OCR against approved samples. See the [visual baseline](phase-28-visual-verification.md).
4. Obtain approved bank and branch reference data and sign-off for external document processing, retention and deletion. Keep external processing off in verification. Do not treat the existing live configuration as approval.
5. Review remaining advisor warnings, run a fresh dependency audit in an approved environment and verify legacy monitoring. Confirm deployment and rollback plans before shipping the application code.
