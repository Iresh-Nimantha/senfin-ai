import crypto from 'node:crypto';
import { NOTIFICATION_EVENT_REGISTRY } from './notification-event-registry';
import { saveNotificationIfNew } from './notification-repository';
import type { NotificationEventType, PersistentNotificationRecord } from './types';

/**
 * Generates a persistent notification strictly from an authoritative, already-committed
 * domain event. Deduplicates on (eventId, recipientUserId).
 * Never stores sensitive KYC values inside notification parameters.
 */
export function generateNotificationFromCommittedEvent(params: {
  eventType: NotificationEventType;
  eventId: string;
  recipientUserId: string;
  applicationId: string | null;
  relatedEntityId: string;
  safeParameters?: Record<string, string | number | boolean | null>;
  nowIso?: string;
}): { created: boolean; notification: PersistentNotificationRecord } {
  const mapping = NOTIFICATION_EVENT_REGISTRY[params.eventType];
  const record: PersistentNotificationRecord = {
    notificationId: crypto.randomUUID(),
    recipientUserId: params.recipientUserId,
    applicationId: params.applicationId,
    notificationType: params.eventType,
    eventId: params.eventId,
    titleKey: mapping.titleKey,
    messageKey: mapping.messageKey,
    messageParameters: params.safeParameters ?? {},
    relatedEntityType: mapping.relatedEntityType,
    relatedEntityId: params.relatedEntityId,
    actionType: mapping.actionType,
    priority: mapping.priority,
    createdAt: params.nowIso ?? new Date().toISOString(),
    readAt: null,
    archivedAt: null,
  };
  const saved = saveNotificationIfNew(record);
  return { created: saved.created, notification: saved.record };
}
