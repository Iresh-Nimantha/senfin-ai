# Legal Agreement Registry

## Source of Truth

The versioned legal agreement catalog lives in `server/consent/consent-registry.ts` under `CONSENT_REGISTRY_VERSION = '2026.15.1-consent'`.

## Registered Agreements

| `consentKey` | Category | Mandatory State | `boundToApplicationSnapshot` | `approvalStatus` | Source Reference |
| --- | --- | --- | --- | --- | --- |
| `information_accuracy_declaration` | `information_accuracy` | `mandatory` | `true` | `pending_approval` | `senfin-legal-pending-signoff` |
| `privacy_data_processing_notice` | `data_processing` | `mandatory` | `false` | `pending_approval` | `senfin-privacy-notice-pending-signoff` |
| `cds_application_declaration` | `cds_agreement` | `mandatory` | `true` | `pending_approval` | `cse-cds-agreement-pending-import` |
| `broker_service_acknowledgment` | `broker_agreement` | `mandatory` | `true` | `pending_approval` | `senfin-broker-terms-pending-signoff` |
| `optional_market_updates` | `marketing_optional` | `optional` | `false` | `approved` | `senfin-marketing-opt-in-policy` |

All entries currently carry `textVersion: '2026.15.1-preview'`, `effectiveDate: '2026-12-01'`, `supportedLanguages: ['en', 'si', 'ta']`, and `acceptanceMethod: 'explicit_checkbox_click'`.

## Integrity Hashing

Each definition computes its canonical SHA-256 `contentHash` at registry construction via `computeAgreementContentHash({ consentKey, textVersion, effectiveDate, approvedText })`.

## No Fabricated Legal Text

Official legally binding Senfin Securities and CSE CDS legal wording has **not** yet been supplied by compliance/legal counsel. Mandatory items contain transparent technical preview notices in English, Sinhala, and Tamil and remain explicitly flagged `approvalStatus: 'pending_approval'`.

## Production Fail-Closed Behavior

In live production mode (`liveProductionMode: true`), any applicable mandatory or conditional agreement with `approvalStatus !== 'approved'` returns `LEGAL_TEXT_PENDING_APPROVAL`, sets `blocksProductionSubmission: true`, and blocks submission until approved legal copy is imported and signed off.
