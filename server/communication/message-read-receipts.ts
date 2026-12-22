import { authorizeMessageReadReceipt } from './message-authorization';
import {
  getStoredMessageById,
  listAllStoredMessagesForOwner,
  listStoredMessagesForApplication,
  markStoredMessageRead,
  projectPublicBrokerMessage,
} from './message-repository';
import type { BrokerMessage, UnreadMessageSummary } from './types';

/**
 * Marks an inbound message as read by the authenticated recipient.
 * Applicants cannot mutate staff read receipts on their own outbound messages.
 */
export function recordMessageReadReceipt(params: {
  messageId: string;
  applicationId: string;
  actorUserId: string;
  actorKind: 'applicant' | 'staff';
  nowIso?: string;
}):
  | { ok: true; message: BrokerMessage; alreadyRead: boolean }
  | { ok: false; code: 'NOT_FOUND' | 'FORBIDDEN' | 'LOCKED'; message: string } {
  const existing = getStoredMessageById(params.messageId);
  if (!existing) {
    return { ok: false, code: 'NOT_FOUND', message: 'Message not found.' };
  }
  if (existing.applicationId !== params.applicationId) {
    return { ok: false, code: 'FORBIDDEN', message: 'Message does not belong to this application.' };
  }
  if (params.actorKind === 'applicant' && existing.ownerUserId !== params.actorUserId) {
    return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
  }
  const receiptAuth = authorizeMessageReadReceipt({
    actorKind: params.actorKind,
    messageSenderKind: existing.senderKind,
  });
  if (!receiptAuth.allowed) {
    return { ok: false, code: 'LOCKED', message: receiptAuth.message };
  }
  const alreadyRead = Boolean(existing.recipientReadByUserIds[params.actorUserId]);
  const updated = markStoredMessageRead({
    messageId: params.messageId,
    readerUserId: params.actorUserId,
    nowIso: params.nowIso ?? new Date().toISOString(),
  });
  return {
    ok: true,
    message: projectPublicBrokerMessage(updated ?? existing),
    alreadyRead,
  };
}

/**
 * Authoritative server-side unread counts scoped strictly to the applicant.
 * Excludes applicant-authored outbound messages from unread inbound totals.
 */
export function calculateUnreadMessageSummary(params: {
  ownerUserId: string;
  applicationId?: string | null;
}): UnreadMessageSummary {
  const all = listAllStoredMessagesForOwner(params.ownerUserId).filter(
    (m) => m.senderKind !== 'applicant' && m.readState === 'unread',
  );
  const currentApp = params.applicationId
    ? listStoredMessagesForApplication(params.applicationId, params.ownerUserId).filter(
        (m) => m.senderKind !== 'applicant' && m.readState === 'unread',
      )
    : [];

  let latestUnreadAt: string | null = null;
  for (const m of all) {
    if (!latestUnreadAt || m.createdAt.localeCompare(latestUnreadAt) > 0) {
      latestUnreadAt = m.createdAt;
    }
  }

  return {
    totalUnreadBrokerMessages: all.length,
    currentApplicationUnreadCount: currentApp.length,
    latestUnreadAt,
  };
}
