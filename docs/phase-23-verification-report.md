# Phase 23 verification · 23 December 2026

## Regression and integration

- 279 automated tests passed, including six new Phase 23 tests. They cover explicit multilingual text labels, bank header minimization, combined NIC evidence, legacy conversion, chat edit validation, stale proposals, replacement and progress completion.
- TypeScript, lint, production build and diff checks passed. npm audit reported zero vulnerabilities with the same dependency lockfile during Phase 22.
- The 390 × 844 and 1440 × 900 synthetic browser flows passed. They used real browser OCR, real PDF processing and the production draft schema with intercepted auth and persistence APIs. Both covered replacement, masked account review, value correction, leading-zero retention, reload, explicit conversational confirmation and a remaining question. Desktop also verified the automatically opened complete draft preview with reduced motion using a restored synthetic draft.
- The connected Supabase role test inserted a synthetic value, saved a correction at revision two, rejected a stale revision and observed owner isolation. The transaction rolled back. This verifies the database policy and update semantics. The UI used a simulated API and real cross-device persistence remains unverified.
- No new dependency, migration, remote document processor or live upload was needed. Registered server extraction and broker-authoritative workflows were not invoked.

## OCR

The same 12 synthetic fixture set matched **32/39** exact normalized field instances, or **82.1%**. Character errors were **70/445** on the fixture values. Exact counts were legal name 5/9, NIC 8/9, date of birth 7/9, bank name 3/3, branch 3/3, account holder 3/3 and account number 3/3. The benchmark has no labeled address image. Address labels and postal parsing were checked with synthetic text only.

The post-change fixture run included blur, crop, rotation, low light, Sinhala, Tamil, old and new NICs, passbook-style image, native PDF and scanned PDF. No failed case was removed. Latency ranged from 1.77 seconds for the native PDF to 11.60 seconds for the rotated card under concurrent checks. Browser fixtures each exercised one manual account correction. Real applicant correction frequency remains unmeasured. Broader labels improve evidence coverage while the benchmark shows no OCR accuracy gain.

## Remaining

Representative OCR accuracy, authorized cloud extraction, persistent storage versions, fully evaluated draft edits across devices, biometric review, official broker data requirements and submission remain [release blockers](remaining-production-blockers.md).
