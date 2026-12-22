# Broker Message Contract — Phase 16

## Message Model (`server/communication/types.ts`)
- Engine version: `2026.16.1`
- Allowed `BrokerMessageType` values include applicant types (`applicant_reply`, `general_message`, `support_message`) and workflow/staff types (`application_update`, `information_request`, `document_request`, `correction_request`, `adviser_message`, `decision_notification`).
- Formal types (`FORMAL_WORKFLOW_MESSAGE_TYPES`) cannot be submitted via the applicant path or without `isFormalWorkflowOrigin: true`.

## Delivery & Read States
- Delivery progression is forward-only: `sent` → `persisted` → `delivered` → `read` (`advanceMessageDeliveryState`).
- Receiving a Realtime broadcast event alone never marks a message `read`.

## Content & Attachment Rules (`server/communication/message-validation.ts`)
- Disallows active HTML/script tags, `javascript:` URLs, `data:text/html`, and inline event handlers.
- Strips control chars (preserving `\n` and `\t`), normalizes NFC, and enforces max lengths.
- Flags suspected prompt-injection patterns with `prompt_injection_signal` so downstream AI explanation prompts isolate the message strictly as untrusted data.
- Attachments must pass ownership checks and always record `countsAsKycEvidence: false`.
