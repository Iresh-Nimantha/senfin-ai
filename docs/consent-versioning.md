# Consent Versioning

## Version Identifiers

- `CONSENT_REGISTRY_VERSION`: `'2026.15.1-consent'` (identifies the overall agreement catalog version stored on submission snapshots and readiness results).
- `CONSENT_SNAPSHOT_SCHEMA_VERSION`: `'1.0.0'` (identifies the canonical consent bundle hash schema).
- Per-agreement `textVersion`: currently `'2026.15.1-preview'` across all registered entries pending legal sign-off.
- Per-agreement `contentHash`: deterministic SHA-256 hex digest computed by `computeAgreementContentHash` (`server/consent/consent-versioning.ts`) over canonical sorted `{ consentKey, textVersion, effectiveDate, approvedText }`.

## Mismatch & Staleness Detection

During `evaluateConsentRequirements`, every existing acceptance record is validated against the active registry definition:

1. **Version Mismatch** (`isVersionMismatch`): `latest.textVersion !== def.textVersion` triggers `CONSENT_VERSION_UPDATED`.
2. **Content Hash Mismatch** (`isContentHashMismatch`): `latest.contentHash !== def.contentHash` triggers `CONSENT_VERSION_UPDATED`, even if a text edit forgot to bump `textVersion`.
3. **Snapshot Hash Drift**: For definitions with `boundToApplicationSnapshot === true`, if `currentApplicationSnapshotHash !== latest.applicationSnapshotHash`, the evaluation emits `CONSENT_SNAPSHOT_INVALIDATED`.
4. **Status Check**: Any record with `status !== 'active'` emits `CONSENT_INVALIDATED`.

When any condition fires on a mandatory or conditional agreement, `isSatisfied` becomes `false` and `requiresReacceptance` becomes `true`.

## Bundle Snapshot

`buildConsentBundleSnapshot` (`server/consent/consent-snapshot.ts`) computes a deterministic SHA-256 hash across active consent records excluding volatile timestamps so identical acceptance states produce identical hashes.

## Migration & Legal Update Workflow

When compliance signs off official English, Sinhala, and Tamil wording:
1. Update the affected entry's `approvedText`, `textVersion`, `effectiveDate`, `sourceReference`, and set `approvalStatus: 'approved'`.
2. Bump `CONSENT_REGISTRY_VERSION`.
3. Previous `2026.15.1-preview` acceptances automatically fail `isVersionMismatch` / `isContentHashMismatch` and require fresh explicit acceptance without deleting historical records.
