import { generateNotificationFromCommittedEvent } from '../notifications/notification-generator';
import type { NotificationEventType } from '../notifications/types';
import { appendCorrectionAuditEvent, listCorrectionAuditEvents } from './correction-repository';
import type { CorrectionAuditEvent } from './types';

/**
 * Emits sanitized correction audit events and generates durable Phase 16
 * notifications strictly from authoritative committed events (never sensitive field values).
 */
export function recordCorrectionEventAndNotify(params: {
  correctionRequestId: string | null;
  applicationId: string;
  recipientUserId: string;
  actorUserId: string;
  actorRole: 'applicant' | 'staff' | 'system';
  eventType: CorrectionAuditEvent['eventType'];
  sanitizedMetadata?: Record<string, string | number | boolean | null>;
  notificationEventType?: NotificationEventType;
  nowIso?: string;
}): CorrectionAuditEvent {
  const timestamp = params.nowIso ?? new Date().toISOString();
  const auditEvent = appendCorrectionAuditEvent({
    correctionRequestId: params.correctionRequestId,
    applicationId: params.applicationId,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    eventType: params.eventType,
    sanitizedMetadata: sanitizeAuditMetadata(params.sanitizedMetadata ?? {}),
    timestamp,
  });

  if (params.notificationEventType) {
    try {
      generateNotificationFromCommittedEvent({
        eventId: auditEvent.eventId,
        eventType: params.notificationEventType,
        recipientUserId: params.recipientUserId,
        applicationId: params.applicationId,
        relatedEntityId: params.correctionRequestId ?? params.applicationId,
        safeParameters: {
          applicationId: params.applicationId,
          correctionRequestId: params.correctionRequestId,
        },
        nowIso: timestamp,
      });
    } catch {
      // Notification generation failure must not corrupt authoritative audit event
    }
  }

  return auditEvent;
}

const SENSITIVE_KEY_PATTERN = /(nic|account|token|otp|secret|password|ssn|tin|phone|email|documentbody|raw)/i;

function sanitizeAuditMetadata(
  raw: Record<string, string | number | boolean | null>,
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      out[k] = '[REDACTED]';
    } else if (typeof v === 'string' && v.length > 120) {
      out[k] = `${v.slice(0, 117)}...`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export { listCorrectionAuditEvents };
