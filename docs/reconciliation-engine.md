# Reconciliation Engine

`runReconciliationEngine` in `/server/reconciliation/reconciliation-service.ts` merges:
1. Phase 11 extracted document candidates (via `collectDocumentCandidatesFromPhase11`).
2. Authenticated account email (never Google profile display name as legal name).
3. OTP-verified mobile number strictly when `phoneVerified === true`.
4. Applicant manual entries, confirmed values, and authorized staff corrections.
5. Safe deterministic derivations and approved bank/branch reference matches.

Produces unified `RegistrationFieldState[]`, `SmartDefaultSuggestion[]`, `FieldConflictRecord[]`, `FieldProvenanceRecord[]`, `DerivedFieldDependency[]`, `CategoryInvalidationOutcome[]`, cross-document checks, and the Phase 13 `AdaptiveCollectionPlan`.
