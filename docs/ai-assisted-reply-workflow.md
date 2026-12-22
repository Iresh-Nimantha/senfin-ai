# AI-Assisted Reply Workflow — Phase 16

## Two-Step Prepare-and-Send Safeguard
1. **Prepare (`prepareApplicantReply`)**: Validates ownership, optional `replyToMessageId`, content (XSS/length/control chars), and optional attachment ownership. Generates a `preparationId`, SHA-256 `contentHash`, routing target (`assigned_adviser` or `broker_review_queue`), and 10-minute expiration (`MESSAGE_LIMITS.preparedReplyTtlMs`).
2. **Preview (`ReplyPreviewCard`)**: Renders exact draft text, recipient label, validity window, and an explicit confirmation checkbox. The **Send reply** button stays disabled until the applicant confirms review.
3. **Commit (`sendApplicantBrokerMessage`)**: Requires `explicitUserSendAction: true`, checks idempotency via `${applicationId}:${senderUserId}:${clientRequestId}` before consuming preparation, persists the message, marks preparation consumed, and emits `applicant.message_sent`.

## Hard Guarantee
- Zero automatic sending from AI agent turns (`prepare_broker_reply` only prepares drafts).
