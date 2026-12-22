import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import {
  getStoredNotificationPreferences,
  saveStoredNotificationPreferences,
} from './notification-repository';
import type { NotificationPreferenceRecord } from './types';

export function buildDefaultNotificationPreferences(
  userId: string,
  preferredLanguage: SupportedLocale = 'en',
): NotificationPreferenceRecord {
  return {
    userId,
    inAppEnabled: true,
    emailEnabled: false,
    smsEnabled: false,
    browserPushEnabled: false,
    optionalAnnouncementsEnabled: false,
    preferredLanguage,
    externalChannelsConfigured: {
      email: false,
      sms: false,
      browserPush: false,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function getNotificationPreferencesForUser(
  userId: string,
  defaultLanguage: SupportedLocale = 'en',
): NotificationPreferenceRecord {
  return getStoredNotificationPreferences(userId) ?? buildDefaultNotificationPreferences(userId, defaultLanguage);
}

/**
 * Updates applicant notification preferences.
 * Authoritative in-app notifications always stay enabled, and unconfigured external
 * provider channels (email / SMS / push) remain safely disabled until provisioned.
 */
export function updateNotificationPreferencesForUser(params: {
  userId: string;
  updates: {
    emailEnabled?: boolean;
    smsEnabled?: boolean;
    browserPushEnabled?: boolean;
    optionalAnnouncementsEnabled?: boolean;
    preferredLanguage?: SupportedLocale;
  };
  nowIso?: string;
}): NotificationPreferenceRecord {
  const current = getNotificationPreferencesForUser(params.userId);
  const next: NotificationPreferenceRecord = {
    ...current,
    inAppEnabled: true,
    // External channels stay disabled while provider adapters remain unconfigured.
    emailEnabled: current.externalChannelsConfigured.email
      ? Boolean(params.updates.emailEnabled ?? current.emailEnabled)
      : false,
    smsEnabled: current.externalChannelsConfigured.sms
      ? Boolean(params.updates.smsEnabled ?? current.smsEnabled)
      : false,
    browserPushEnabled: current.externalChannelsConfigured.browserPush
      ? Boolean(params.updates.browserPushEnabled ?? current.browserPushEnabled)
      : false,
    optionalAnnouncementsEnabled:
      params.updates.optionalAnnouncementsEnabled ?? current.optionalAnnouncementsEnabled,
    preferredLanguage: params.updates.preferredLanguage ?? current.preferredLanguage,
    updatedAt: params.nowIso ?? new Date().toISOString(),
  };
  return saveStoredNotificationPreferences(next);
}
