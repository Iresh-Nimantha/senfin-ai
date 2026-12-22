import { listNotificationsForUser } from './notification-repository';
import type { PersistentNotificationRecord } from './types';

/**
 * Recovers notifications created after a client's last known timestamp cursor
 * during Realtime reconnection or multi-device refresh, preventing gaps and duplicates.
 */
export function recoverMissedNotifications(params: {
  recipientUserId: string;
  sinceIso?: string | null;
  limit?: number;
}): {
  notifications: PersistentNotificationRecord[];
  latestTimestamp: string | null;
} {
  const all = listNotificationsForUser({
    recipientUserId: params.recipientUserId,
    includeArchived: false,
    limit: params.limit ?? 50,
  });
  const filtered = params.sinceIso
    ? all.filter((n) => n.createdAt.localeCompare(params.sinceIso!) > 0)
    : all;

  return {
    notifications: filtered,
    latestTimestamp: all[0]?.createdAt ?? params.sinceIso ?? null,
  };
}
