# Conversational Context Contract

Implemented in `server/agent/context-builder.ts`, extending Phase 04's `ApplicantContextService`.

## Separation of Contexts
1. **`InternalAuthorizationContext` (server-only, never sent to Groq)**: Contains `userId`, `applicationId`, `applicationOwnerId`, `applicationRevision`, `verificationLevel`, `supabase` client handle, and security gate flags.
2. **`ModelVisibleAgentContext` (serialized into `<applicant_context_untrusted_data>`)**: Contains only minimized status flags — `authState`, `displayName`, `preferredLanguage`, `phoneVerified`, `maskedPhoneNumber`, `applicationStatus`, `currentStage`, `uploadedDocumentTypes`, `extractionJobStatus`, `confirmedFieldCategories`, `missingInformationCategories`, `hasAssignedAdviser`, `allowedActions`, `pendingTaskSummary`, `conversationSummary`, and `referenceHint`.

## Excluded Data
Never included in model prompts: auth tokens, OTP codes, complete NIC numbers, raw phone numbers, bank account numbers, identity images, or internal UUIDs.

## Token Budgeting & Continuity
- `trimMessagesToTokenBudget` caps recent conversation history (default `1600` tokens, ~6400 chars) and redacts PII patterns via `redactSensitiveText`.
- `pendingTask` preserves an active onboarding task across informational interruptions (e.g., asking *"What is CDS?"* mid-registration and replying *"Continue"*).
- `conversationSummary` provides the typed slot ready for Phase 07 persistent summarization.
