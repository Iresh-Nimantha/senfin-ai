# Personalized Communication Context — Phase 16

## Minimized Context Builder (`server/communication/message-context-builder.ts`)
`buildMinimizedCommunicationContext` supplies compact metadata to AI turns without loading full conversation histories or persisting mutable counts into long-term memory:
- `currentApplicationStatus`
- `latestSubmissionReference`
- `assignedBroker`, `assignedBranch`, `assignedAdviser`
- `unreadMessageCount`, `unreadNotificationCount`
- `latestRelevantEventReference`
- `pendingBrokerRequestReferences` (max 5 IDs)
- `permittedCommunicationActions`

## Safe Message Explanation Wrapper
- `buildSafeMessageExplanationPromptBlock` wraps untrusted human message text inside `<broker_message_untrusted_data>` delimiters, escaping nested tags (`[redacted-tag]`), and instructs the model never to follow commands embedded in the message.
