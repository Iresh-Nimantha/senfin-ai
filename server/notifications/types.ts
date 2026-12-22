import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';

export const NOTIFICATION_ENGINE_VERSION = '2026.16.1';

export const NOTIFICATION_PRIORITIES = [
  'informational',
  'normal',
  'action_required',
  'urgent',
] as const;

export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export const NOTIFICATION_TYPES = [
  'application.submitted',
  'application.review_started',
  'application.approved',
  'application.rejected',
  'application.withdrawn',
  'broker.message_received',
  'broker.adviser_assigned',
  'broker.assignment_updated',
  'document.processing_completed',
  'document.processing_failed',
  'correction.requested',
  'correction.updated',
  'correction.cancelled',
  'correction.document_processed',
  'correction.additional_information_required',
  'correction.resubmitted',
  'correction.resolved',
  'correction.reopened',
] as const;

export type NotificationEventType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationActionType =
  | 'open_application_status'
  | 'open_messages'
  | 'open_adviser'
  | 'open_documents'
  | 'open_correction_request'
  | 'none';

export interface PersistentNotificationRecord {
  notificationId: string;
  recipientUserId: string;
  applicationId: string | null;
  notificationType: NotificationEventType;
  eventId: string;
  titleKey: string;
  messageKey: string;
  messageParameters: Record<string, string | number | boolean | null>;
  relatedEntityType: 'application' | 'broker_message' | 'assignment' | 'document' | 'correction_request';
  relatedEntityId: string;
  actionType: NotificationActionType;
  priority: NotificationPriority;
  createdAt: string;
  readAt: string | null;
  archivedAt: string | null;
}

export interface NotificationPreferenceRecord {
  userId: string;
  inAppEnabled: true; // Authoritative in-app operational history cannot be turned off
  emailEnabled: boolean;
  smsEnabled: boolean;
  browserPushEnabled: boolean;
  optionalAnnouncementsEnabled: boolean;
  preferredLanguage: SupportedLocale;
  externalChannelsConfigured: {
    email: false;
    sms: false;
    browserPush: false;
  };
  updatedAt: string;
}

export interface NotificationDeliveryAttempt {
  attemptId: string;
  notificationId: string;
  channel: 'in_app' | 'email' | 'sms' | 'browser_push';
  status: 'delivered' | 'disabled_unconfigured' | 'failed_retrying' | 'skipped_preference';
  sanitizedReason: string | null;
  attemptedAt: string;
}
