# Notification Delivery Policy — Phase 16

## Channel Enforcement (`server/notifications/notification-delivery.ts`)
- **In-App (`in_app`)**: Active and authoritative. Always enabled for security, compliance, and application status history.
- **Email (`email`)**: Disabled (`status: 'disabled_unconfigured'`) until an approved email provider adapter is configured.
- **Operational SMS (`sms`)**: Disabled (`status: 'disabled_unconfigured'`). Auth OTP SMS provider is strictly never reused for operational notifications.
- **Browser Push (`browser_push`)**: Disabled (`status: 'disabled_unconfigured'`) until push subscription and VAPID keys are provisioned.

## Deduplication
- `buildNotificationDedupeKey(eventId, recipientUserId)` guarantees repeated event deliveries never create duplicate applicant notifications.
- Every delivery attempt is recorded with explicit status and sanitized reason (`listDeliveryAttemptsForNotification`).
