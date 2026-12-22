import { dispatchNotificationDelivery } from './notification-delivery';
import { generateNotificationFromCommittedEvent } from './notification-generator';
import {
  getNotificationPreferencesForUser,
  updateNotificationPreferencesForUser,
} from './notification-preferences';
import {
  archiveNotification,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from './notification-read-state';
import { recoverMissedNotifications } from './notification-recovery';
import { listNotificationsForUser } from './notification-repository';
import type { NotificationEventType, PersistentNotificationRecord } from './types';

export {
  archiveNotification,
  getNotificationPreferencesForUser,
  getUnreadNotificationCount,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  recoverMissedNotifications,
  updateNotificationPreferencesForUser,
};

/**
 * Generates, deduplicates, persists, and dispatches a notification strictly
 * after an authoritative domain event has committed.
 */
export function emitCommittedEventNotification(params: {
  eventType: NotificationEventType;
  eventId: string;
  recipientUserId: string;
  applicationId: string | null;
  relatedEntityId: string;
  safeParameters?: Record<string, string | number | boolean | null>;
  nowIso?: string;
}): { created: boolean; notification: PersistentNotificationRecord } {
  const generated = generateNotificationFromCommittedEvent(params);
  if (generated.created) {
    const prefs = getNotificationPreferencesForUser(params.recipientUserId);
    dispatchNotificationDelivery({
      notification: generated.notification,
      preferences: prefs,
      nowIso: params.nowIso,
    });
  }
  return generated;
}
