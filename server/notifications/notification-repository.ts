import { buildNotificationDedupeKey } from './notification-deduplication';
import type {
  NotificationDeliveryAttempt,
  NotificationPreferenceRecord,
  PersistentNotificationRecord,
} from './types';

const notificationsById = new Map<string, PersistentNotificationRecord>();
const dedupeKeys = new Set<string>();
const preferencesByUser = new Map<string, NotificationPreferenceRecord>();
const deliveryAttempts: NotificationDeliveryAttempt[] = [];

export function resetNotificationStoresForTests(): void {
  notificationsById.clear();
  dedupeKeys.clear();
  preferencesByUser.clear();
  deliveryAttempts.length = 0;
}

export function saveNotificationIfNew(
  record: PersistentNotificationRecord,
): { created: boolean; record: PersistentNotificationRecord } {
  const key = buildNotificationDedupeKey(record.eventId, record.recipientUserId);
  if (dedupeKeys.has(key)) {
    for (const existing of notificationsById.values()) {
      if (existing.eventId === record.eventId && existing.recipientUserId === record.recipientUserId) {
        return { created: false, record: existing };
      }
    }
  }
  dedupeKeys.add(key);
  notificationsById.set(record.notificationId, record);
  return { created: true, record };
}

export function getNotificationById(notificationId: string): PersistentNotificationRecord | null {
  return notificationsById.get(notificationId) ?? null;
}

export function listNotificationsForUser(params: {
  recipientUserId: string;
  unreadOnly?: boolean;
  includeArchived?: boolean;
  limit?: number;
}): PersistentNotificationRecord[] {
  const limit = Math.min(Math.max(1, params.limit ?? 30), 50);
  return [...notificationsById.values()]
    .filter((n) => n.recipientUserId === params.recipientUserId)
    .filter((n) => (params.includeArchived ? true : n.archivedAt === null))
    .filter((n) => (params.unreadOnly ? n.readAt === null : true))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.notificationId.localeCompare(a.notificationId))
    .slice(0, limit);
}

export function markNotificationReadById(params: {
  notificationId: string;
  recipientUserId: string;
  nowIso: string;
}): PersistentNotificationRecord | null {
  const existing = notificationsById.get(params.notificationId);
  if (!existing || existing.recipientUserId !== params.recipientUserId) return null;
  if (!existing.readAt) {
    existing.readAt = params.nowIso;
  }
  return existing;
}

export function markAllNotificationsReadForUser(params: {
  recipientUserId: string;
  nowIso: string;
}): number {
  let updated = 0;
  for (const n of notificationsById.values()) {
    if (n.recipientUserId === params.recipientUserId && n.archivedAt === null && n.readAt === null) {
      n.readAt = params.nowIso;
      updated += 1;
    }
  }
  return updated;
}

export function archiveNotificationById(params: {
  notificationId: string;
  recipientUserId: string;
  nowIso: string;
}): PersistentNotificationRecord | null {
  const existing = notificationsById.get(params.notificationId);
  if (!existing || existing.recipientUserId !== params.recipientUserId) return null;
  // Archiving hides the notification from active inbox without deleting audit evidence.
  existing.archivedAt = existing.archivedAt ?? params.nowIso;
  return existing;
}

export function getStoredNotificationPreferences(userId: string): NotificationPreferenceRecord | null {
  return preferencesByUser.get(userId) ?? null;
}

export function saveStoredNotificationPreferences(
  prefs: NotificationPreferenceRecord,
): NotificationPreferenceRecord {
  preferencesByUser.set(prefs.userId, prefs);
  return prefs;
}

export function recordDeliveryAttempt(attempt: NotificationDeliveryAttempt): void {
  deliveryAttempts.push(attempt);
}

export function listDeliveryAttemptsForNotification(
  notificationId: string,
): NotificationDeliveryAttempt[] {
  return deliveryAttempts.filter((a) => a.notificationId === notificationId);
}
