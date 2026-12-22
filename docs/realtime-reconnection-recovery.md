# Realtime Reconnection & Recovery — Phase 16

## Backoff & Session Refresh (`src/lib/realtime/connection-manager.ts`)
- On `CHANNEL_ERROR` or `TIMED_OUT`, transitions to `'error'` and schedules reconnect with exponential backoff (`1.5s` base, capped at `30s`).
- Refreshes auth session (`client.auth.refreshSession()`) before re-subscribing active channels.

## Deduplication
- Maintains a bounded FIFO set (`MAX_SEEN_EVENT_IDS = 500`) keyed by `eventId` (falling back to `${channelName}:${eventType}:${messageId|notificationId}`).
- Duplicate broadcasts are dropped cleanly before invoking UI callbacks.

## Missed-Event Recovery (`server/notifications/notification-recovery.ts`)
- Upon reconnect after a prior connection, `onRecoverMissedEvents(sinceIso)` invokes server cursor recovery.
- `recoverMissedNotifications` returns committed notifications created after `sinceIso` so transient disconnects never silently lose updates.
