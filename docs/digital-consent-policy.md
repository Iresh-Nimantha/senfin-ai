# Digital Consent Policy

## Core Principles

Implemented in `server/consent/consent-policy.ts` and `server/consent/consent-service.ts`:

1. **Explicit Applicant Action Only**: Checkboxes always render unchecked initially (`allStartUnchecked: true` verified in browser). Acceptance requires `explicitConfirmation: true`; automated or LLM-initiated consent attempts are rejected with `EXPLICIT_CONFIRMATION_REQUIRED`.
2. **Two-Step Prepare / Confirm Flow**: Applicants must first invoke `POST /api/applications/:id/consents/prepare` to obtain a short-lived `PreparedConsentAction` bound to `consentKey`, `textVersion`, `contentHash`, `language`, `expectedRevision`, `applicationSnapshotHash`, and `idempotencyKey`, then submit `POST /api/applications/:id/consents/confirm`.
3. **No Bundled Marketing Consent**: `optional_market_updates` is strictly separated (`mandatoryState: 'optional'`). Leaving it unselected or declining it never blocks CDS application submission.
4. **Mandatory Decline Protection**: Attempting to explicitly decline a mandatory declaration returns `MANDATORY_DECLINE_FORBIDDEN`.
5. **Production Legal Gate**: Mandatory or conditional agreements with `approvalStatus: 'pending_approval'` block submission in live production mode (`LEGAL_TEXT_PENDING_APPROVAL`).
6. **Language Fidelity**: Each acceptance records the exact `language` (`en`, `si`, or `ta`) displayed to the applicant at the time of acceptance.

## Consent Acceptance Record (`ConsentAcceptanceRecord`)

Records are history-preserving and owner-scoped:
- `recordId`, `applicationId`, `ownerUserId`, `consentKey`
- `accepted`, `textVersion`, `language`, `contentHash`
- `applicationSnapshotHash` (nullable for non-snapshot-bound consents), `applicationRevision`
- `acceptedAt`, `acceptanceMethod`
- `status: 'active' | 'invalidated' | 'superseded'`
- `invalidationReason`, `invalidatedAt`

## Targeted Invalidation

`invalidateSubmissionBoundConsents` marks ONLY active records where `boundToApplicationSnapshot === true` as `invalidated` (retaining full history — never deleting records). Unrelated optional marketing consent (`optional_market_updates`) and non-snapshot-bound notices remain `active`.

## AI Assistant Restriction

The conversational assistant may explain agreements (`get_required_consents`, `get_consent_details`, `get_consent_status`) or prepare a review (`prepare_consent_review`), but cannot record consent acceptance on behalf of the applicant.
