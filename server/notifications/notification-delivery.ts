import crypto from 'node:crypto';
import { recordDeliveryAttempt } from './notification-repository';
import type {
  NotificationDeliveryAttempt,
  NotificationPreferenceRecord,
  PersistentNotificationRecord,
} from './types';

/**
 * Dispatches notification delivery attempts while keeping unconfigured external
 * channels (email, operational SMS, browser push) strictly disabled.
 * Never reuses authentication OTP SMS credentials for operational notifications.
 */
export function dispatchNotificationDelivery(params: {
  notification: PersistentNotificationRecord;
  preferences: NotificationPreferenceRecord;
  nowIso?: string;
}): NotificationDeliveryAttempt[] {
  const nowIso = params.nowIso ?? new Date().toISOString();
  const attempts: NotificationDeliveryAttempt[] = [
    {
      attemptId: crypto.randomUUID(),
      notificationId: params.notification.notificationId,
      channel: 'in_app',
      status: 'delivered',
      sanitizedReason: null,
      attemptedAt: nowIso,
    },
  ];

  const externalChecks: Array<{
    channel: 'email' | 'sms' | 'browser_push';
    configured: boolean;
    enabled: boolean;
  }> = [
    {
      channel: 'email',
      configured: params.preferences.externalChannelsConfigured.email,
      enabled: params.preferences.emailEnabled,
    },
    {
      channel: 'sms',
      configured: params.preferences.externalChannelsConfigured.sms,
      enabled: params.preferences.smsEnabled,
    },
    {
      channel: 'browser_push',
      configured: params.preferences.externalChannelsConfigured.browserPush,
      enabled: params.preferences.browserPushEnabled,
    },
  ];

  for (const ch of externalChecks) {
    attempts.push({
      attemptId: crypto.randomUUID(),
      notificationId: params.notification.notificationId,
      channel: ch.channel,
      status: !ch.configured
        ? 'disabled_unconfigured'
        : !ch.enabled
          ? 'skipped_preference'
          : 'delivered',
      sanitizedReason: !ch.configured ? 'PROVIDER_NOT_CONFIGURED' : null,
      attemptedAt: nowIso,
    });
  }

  for (const a of attempts) {
    recordDeliveryAttempt(a);
  }
  return attempts;
}
