import crypto from 'node:crypto';
import { authorizeApplicantMessageSend } from './message-authorization';
import {
  computeReplyContentHash,
  getPreparedReply,
  getStoredMessageById,
  savePreparedReply,
} from './message-repository';
import { validateAttachmentOwnership, validateMessageContent } from './message-validation';
import { MESSAGE_LIMITS, type PreparedBrokerReply } from './types';

/**
 * Prepares a draft applicant reply bound to the authenticated owner, application,
 * optional parent message, validated content, routing, expiration, and idempotency key.
 * NEVER sends the message automatically.
 */
export function prepareApplicantReply(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  hasAssignedAdviser: boolean;
  subject?: string | null;
  body: string;
  messageType?: 'applicant_reply' | 'general_message' | 'support_message';
  replyToMessageId?: string | null;
  attachmentDocumentIds?: readonly string[];
  ownedDocuments?: ReadonlyArray<{ documentId: string; documentType: string; fileName: string }>;
  idempotencyKey?: string;
  nowMs?: number;
}):
  | { ok: true; prepared: PreparedBrokerReply }
  | { ok: false; code: string; message: string } {
  const messageType = params.messageType ?? 'applicant_reply';
  const auth = authorizeApplicantMessageSend({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
    messageType,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  if (params.replyToMessageId) {
    const parent = getStoredMessageById(params.replyToMessageId);
    if (!parent || parent.applicationId !== params.applicationId || parent.ownerUserId !== params.authenticatedUserId) {
      return {
        ok: false,
        code: 'INVALID_REPLY_TARGET',
        message: 'The message you are replying to was not found in this application.',
      };
    }
  }

  const contentCheck = validateMessageContent({
    subject: params.subject ?? null,
    body: params.body,
    messageType,
  });
  if (!contentCheck.ok) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE_CONTENT',
      message: contentCheck.error ?? 'Invalid message content.',
    };
  }

  const requestedAttachments = params.attachmentDocumentIds ?? [];
  if (requestedAttachments.length > 0) {
    const attCheck = validateAttachmentOwnership({
      requestedDocumentIds: requestedAttachments,
      ownedDocuments: params.ownedDocuments ?? [],
    });
    if (!attCheck.ok) {
      return { ok: false, code: 'INVALID_ATTACHMENT', message: attCheck.error };
    }
  }

  const now = params.nowMs ?? Date.now();
  const prepared: PreparedBrokerReply = {
    preparationId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    replyToMessageId: params.replyToMessageId ?? null,
    subject: contentCheck.sanitizedSubject,
    body: contentCheck.sanitizedBody,
    messageType,
    attachmentDocumentIds: [...requestedAttachments],
    recipientRouting: params.hasAssignedAdviser ? 'assigned_adviser' : 'broker_review_queue',
    idempotencyKey: params.idempotencyKey ?? `reply-${crypto.randomUUID()}`,
    contentHash: computeReplyContentHash({
      applicationId: params.applicationId,
      replyToMessageId: params.replyToMessageId ?? null,
      subject: contentCheck.sanitizedSubject,
      body: contentCheck.sanitizedBody,
      messageType,
    }),
    expiresAt: new Date(now + MESSAGE_LIMITS.preparedReplyTtlMs).toISOString(),
    createdAt: new Date(now).toISOString(),
    consumedAt: null,
  };

  savePreparedReply(prepared);
  return { ok: true, prepared };
}

export function validatePreparedReplyForSend(params: {
  preparationId: string;
  authenticatedUserId: string;
  applicationId: string;
  nowMs?: number;
}):
  | { ok: true; prepared: PreparedBrokerReply }
  | { ok: false; code: string; message: string } {
  const prep = getPreparedReply(params.preparationId);
  if (!prep) {
    return {
      ok: false,
      code: 'PREPARATION_NOT_FOUND',
      message: 'Prepared reply draft not found. Please preview your reply again.',
    };
  }
  if (prep.ownerUserId !== params.authenticatedUserId || prep.applicationId !== params.applicationId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Prepared reply belongs to another user or application.',
    };
  }
  if (prep.consumedAt) {
    return {
      ok: false,
      code: 'PREPARATION_ALREADY_USED',
      message: 'This prepared reply draft has already been sent.',
    };
  }
  const now = params.nowMs ?? Date.now();
  if (now > Date.parse(prep.expiresAt)) {
    return {
      ok: false,
      code: 'PREPARATION_EXPIRED',
      message: 'Prepared reply draft expired. Please review and send again.',
    };
  }
  return { ok: true, prepared: prep };
}
