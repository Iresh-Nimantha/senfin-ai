# Notification Architecture — Phase 16

## Core Design (`server/notifications/`)
- Engine version: `2026.16.1`.
- Notifications are generated strictly after authoritative domain events commit (`emitCommittedEventNotification`), never from speculative AI text or client-claimed state.
- Persistent records carry localized `titleKey`, `messageKey`, sanitized `messageParameters`, `relatedEntityType`, `relatedEntityId`, `actionType`, `priority`, `readAt`, and `archivedAt`.

## Non-Destructive Archive
- `archiveNotification` sets `archivedAt` while retaining the record for audit history (`listNotificationsForUser(..., { includeArchived: true })`).

## API Endpoints (`server/routes/phase16-routes.ts`)
- `GET /api/notifications`
- `GET /api/notifications/unread-count`
- `POST /api/notifications/:id/read`
- `POST /api/notifications/read-all`
- `POST /api/notifications/:id/archive`
- `GET /api/preferences/notifications`
- `PATCH /api/preferences/notifications`

All endpoints enforce authentication, CSRF origin checks, rate limits, Zod validation, and `Cache-Control: private, no-store, max-age=0`.
