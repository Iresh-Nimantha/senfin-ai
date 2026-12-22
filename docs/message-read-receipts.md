# Message Read Receipts — Phase 16

## Implementation (`server/communication/message-read-receipts.ts`)
- `recordMessageReadReceipt` enforces message-to-application ownership, applicant ownership, and actor-side lock before marking read.
- Idempotent: returns `alreadyRead: true` if already marked by that recipient without overwriting original read timestamp.

## Unread Count Calculation
- `calculateUnreadMessageSummary` counts strictly inbound non-applicant messages with `readState === 'unread'`, scoped to the authenticated `ownerUserId`.
- Applicant-authored outbound messages are never included in applicant unread counts.
- Returns both `totalUnreadBrokerMessages` and `currentApplicationUnreadCount` plus `latestUnreadAt`.

## UI Integration
- `NotificationBell` displays a numeric badge (`9+` cap) hidden automatically when unread count equals `0`.
- `BrokerMessagesDialog` displays per-message read state strictly from server metadata.
