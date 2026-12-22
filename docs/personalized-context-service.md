# Personalized Context Service

Implemented server-side in `server/services/applicant-context-service.ts` and exposed at `GET /api/assistant/context`.

## PII Minimization

Returns only minimal operational state needed for guidance and future Phase 06 LangChain.js integration:
- `authState`, `userId`, `displayName`, `preferredLanguage`, `phoneVerified`
- `hasApplication`, `applicationStatus`, `currentStage`
- `uploadedDocumentTypes` (type names only — never signed URLs or images)
- `extractionJobStatus`, `confirmedFieldCategories`, `missingInformationCategories`
- `hasAssignedAdviser`, `unreadNotificationCount`, `allowedActions`
- `suggestions` (state-aware starter prompts)

Never includes raw NIC numbers, bank account numbers, identity images, access tokens, refresh tokens, or OTP codes.

## Context-Aware Suggestion Rules (`buildContextualSuggestions`)

- **Guest**: General CDS and Senfin questions.
- **Authenticated without application**: Start registration, required documents, advisers, approval timeline.
- **Incomplete editable application**: Next authorized step (never suggests document uploads when `upload_documents` is not in `allowedActions`).
- **Submitted / under_review / terminal application**: Status check, adviser contact, settlement info (never suggests starting a duplicate application).
