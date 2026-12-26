# Phase 26 implementation

The existing chat and application panel now share the saved draft revision. The assistant reads the current preparation summary from Supabase. The server validates proposals and checks ownership and revision before accepting a confirmed change. The client reconciles its scoped cache with the returned state and recalculates progress from applicable questions.

Document processing waits for the required uploads. The collection dialog batches prepared changes, keeps source evidence and presents conflicts for review. Replacement invalidates affected confirmations while retaining unrelated answers. Interrupted scans can restart. Local extraction handles labels across document categories and filters instructions embedded in document text. External semantic extraction has a separate approval gate.

The conversation parser handles compound introductions, corrections, recent targets and multilingual locality phrases. The geographic directory supports postal suggestions for unique matches. Missing sensitive values require direct evidence or an applicant answer. The complete application opens when the applicable required answers are confirmed.

The implementation uses the existing chat, activity timeline and review panel. The document dialog supports smaller screens. The browser checks covered upload, preview, retry, confirmation and editing. Animation accessibility and scrolling smoothness need dedicated measurements.

Key changes are in server/routes/intake.ts, server/agent/preparation-progress.ts, src/contexts/Intake.tsx, src/lib/documents/universal.ts, src/lib/onboarding/application-tools.ts and src/components/documents/DocumentCollectionDialog.tsx. [Verification index](phase-26-verification-report.md)
