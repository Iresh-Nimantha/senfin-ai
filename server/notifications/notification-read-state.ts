import {
  archiveNotificationById,
  listNotificationsForUser,
  markAllNotificationsReadForUser,
  markNotificationReadById,
} from './notification-repository';
import type { PersistentNotificationRecord } from './types';

export function getUnreadNotificationCount(recipientUserId: string): number {
  return listNotificationsForUser({
    recipientUserId,
    unreadOnly: true,
    includeArchived: false,
    limit: 50,
  }).length;
}

export function markNotificationRead(params: {
  notificationId: string;
  recipientUserId: string;
  nowIso?: string;
}): PersistentNotificationRecord | null {
  return markNotificationReadById({
    notificationId: params.notificationId,
    recipientUserId: params.recipientUserId,
    nowIso: params.nowIso ?? new Date().toISOString(),
  });
}

export function markAllNotificationsRead(params: {
  recipientUserId: string;
  nowIso?: string;
}): number {
  return markAllNotificationsReadForUser({
    recipientUserId: params.recipientUserId,
    nowIso: params.nowIso ?? new Date().toISOString(),
  });
}

export function archiveNotification(params: {
  notificationId: string;
  recipientUserId: string;
  nowIso?: string;
}): PersistentNotificationRecord | null {
  return archiveNotificationById({
    notificationId: params.notificationId,
    recipientUserId: params.recipientUserId,
    nowIso: params.nowIso ?? new Date().toISOString(),
  });
}
