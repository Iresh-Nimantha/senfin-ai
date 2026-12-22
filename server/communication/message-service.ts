import crypto from 'node:crypto';
import {
  authorizeApplicantMessageRead,
  authorizeApplicantMessageSend,
  authorizeStaffMessageSend,
} from './message-authorization';
import { emitBrokerCommunicationEvent } from './message-event-service';
import { paginateBrokerMessages } from './message-pagination';
import { calculateUnreadMessageSummary, recordMessageReadReceipt } from './message-read-receipts';
import {
  findMessageByIdempotencyKey,
  getNextMessageSequence,
  getStoredMessageById,
  listBrokerEventsForApplication,
  listStoredMessagesForApplication,
  markPreparedReplyConsumed,
  projectPublicBrokerMessage,
  saveStoredBrokerMessage,
} from './message-repository';
import { validateAttachmentOwnership, validateMessageContent } from './message-validation';
import { prepareApplicantReply, validatePreparedReplyForSend } from './reply-preparation';
import type {
  BrokerEventRecord,
  BrokerMessage,
  BrokerMessageType,
  MessagePageResult,
  StaffMessageAuthorizationInput,
  StoredBrokerMessageRecord,
} from './types';

export {
  calculateUnreadMessageSummary,
  listBrokerEventsForApplication,
  prepareApplicantReply,
  recordMessageReadReceipt,
};

export function getAuthorizedMessagesPage(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  cursor?: string | null;
  limit?: number;
  unreadOnly?: boolean;
}):
  | { ok: true; page: MessagePageResult }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantMessageRead({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
    targetApplicationId: params.applicationId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  const all = listStoredMessagesForApplication(params.applicationId, params.applicationOwnerUserId);
  const sliced = paginateBrokerMessages({
    allMessages: all,
    cursor: params.cursor,
    limit: params.limit,
    unreadOnly: params.unreadOnly,
  });
  return {
    ok: true,
    page: {
      messages: sliced.items.map(projectPublicBrokerMessage),
      nextCursor: sliced.nextCursor,
      hasMore: sliced.hasMore,
      totalCount: sliced.totalCount,
    },
  };
}

export function getAuthorizedMessageDetails(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  messageId: string;
}):
  | { ok: true; message: BrokerMessage; relatedReplies: BrokerMessage[] }
  | { ok: false; code: string; message: string } {
  const baseAuth = authorizeApplicantMessageRead({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!baseAuth.allowed) {
    return { ok: false, code: baseAuth.code, message: baseAuth.message };
  }
  const rec = getStoredMessageById(params.messageId);
  if (!rec) {
    return { ok: false, code: 'NOT_FOUND', message: 'Message not found.' };
  }
  const matchAuth = authorizeApplicantMessageRead({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: rec.ownerUserId,
    targetApplicationId: params.applicationId,
    messageApplicationId: rec.applicationId,
  });
  if (!matchAuth.allowed) {
    return { ok: false, code: matchAuth.code, message: matchAuth.message };
  }
  const relatedReplies = listStoredMessagesForApplication(
    params.applicationId,
    params.applicationOwnerUserId,
  )
    .filter((m) => m.replyToMessageId === rec.messageId)
    .map(projectPublicBrokerMessage);

  return {
    ok: true,
    message: projectPublicBrokerMessage(rec),
    relatedReplies,
  };
}

/**
 * Commits an explicitly confirmed applicant message after validating preparation,
 * ownership, content, optional attachments, and idempotency key.
 * NEVER sends automatically from an AI turn.
 */
export function sendApplicantBrokerMessage(params: {
  authenticatedUserId: string;
  applicantDisplayName: string;
  applicationId: string;
  applicationOwnerUserId: string;
  preparationId: string;
  subject?: string | null;
  body: string;
  messageType: 'applicant_reply' | 'general_message' | 'support_message';
  replyToMessageId?: string | null;
  attachmentDocumentIds?: readonly string[];
  ownedDocuments?: ReadonlyArray<{ documentId: string; documentType: string; fileName: string }>;
  clientRequestId: string;
  explicitUserSendAction: boolean;
  claimedSenderKind?: string;
  claimedRecipientStaffId?: string | null;
  brokerCompanyId?: string | null;
  brokerBranchId?: string | null;
  nowIso?: string;
}):
  | {
      ok: true;
      message: BrokerMessage;
      idempotentReplay: boolean;
      event: BrokerEventRecord | null;
      securityFlags: string[];
    }
  | { ok: false; code: string; message: string } {
  if (!params.explicitUserSendAction) {
    return {
      ok: false,
      code: 'EXPLICIT_SEND_REQUIRED',
      message: 'Explicit applicant Send confirmation is required before transmitting a message.',
    };
  }

  const auth = authorizeApplicantMessageSend({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
    claimedSenderKind: params.claimedSenderKind,
    messageType: params.messageType,
    claimedRecipientStaffId: params.claimedRecipientStaffId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  // Idempotency replay check BEFORE checking consumed preparation
  const replay = findMessageByIdempotencyKey({
    applicationId: params.applicationId,
    senderUserId: params.authenticatedUserId,
    clientRequestId: params.clientRequestId,
  });
  if (replay) {
    return {
      ok: true,
      message: projectPublicBrokerMessage(replay),
      idempotentReplay: true,
      event: null,
      securityFlags: [],
    };
  }

  const prepCheck = validatePreparedReplyForSend({
    preparationId: params.preparationId,
    authenticatedUserId: params.authenticatedUserId,
    applicationId: params.applicationId,
  });
  if (!prepCheck.ok) {
    return { ok: false, code: prepCheck.code, message: prepCheck.message };
  }

  const contentCheck = validateMessageContent({
    subject: params.subject ?? null,
    body: params.body,
    messageType: params.messageType,
  });
  if (!contentCheck.ok) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE_CONTENT',
      message: contentCheck.error ?? 'Invalid message content.',
    };
  }

  const attCheck = validateAttachmentOwnership({
    requestedDocumentIds: params.attachmentDocumentIds ?? [],
    ownedDocuments: params.ownedDocuments ?? [],
  });
  if (!attCheck.ok) {
    return { ok: false, code: 'INVALID_ATTACHMENT', message: attCheck.error };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const record: StoredBrokerMessageRecord = {
    messageId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.applicationOwnerUserId,
    senderUserId: params.authenticatedUserId,
    senderKind: 'applicant',
    senderDisplayName: params.applicantDisplayName,
    senderRoleLabel: 'Applicant',
    messageType: params.messageType,
    subject: contentCheck.sanitizedSubject,
    body: contentCheck.sanitizedBody,
    attachmentReferences: attCheck.attachments,
    replyToMessageId: params.replyToMessageId ?? prepCheck.prepared.replyToMessageId,
    relatedEntityReference: null,
    clientRequestId: params.clientRequestId,
    createdAt: nowIso,
    sequence: getNextMessageSequence(),
    readState: 'unread',
    readAt: null,
    deliveryState: 'persisted',
    brokerCompanyId: params.brokerCompanyId ?? null,
    brokerBranchId: params.brokerBranchId ?? null,
    recipientReadByUserIds: {},
  };

  saveStoredBrokerMessage(record);
  markPreparedReplyConsumed(params.preparationId, nowIso);

  const event = emitBrokerCommunicationEvent({
    eventType: 'applicant.message_sent',
    applicationId: params.applicationId,
    ownerUserId: params.applicationOwnerUserId,
    entityRef: record.messageId,
    actorKind: 'applicant',
    occurredAt: nowIso,
    metadata: {
      messageType: record.messageType,
      hasReplyTarget: Boolean(record.replyToMessageId),
      attachmentCount: record.attachmentReferences.length,
    },
  });

  return {
    ok: true,
    message: projectPublicBrokerMessage(record),
    idempotentReplay: false,
    event,
    securityFlags: contentCheck.flags,
  };
}

/**
 * Authorized broker/adviser staff message path (originating from the separate Admin Dashboard).
 * Reconciles staff RBAC, broker/branch/assignment scope, and prevents general messages from
 * becoming formal correction/decision workflows.
 */
export function recordAuthorizedStaffMessage(params: {
  staffAuth: StaffMessageAuthorizationInput;
  staffDisplayName: string;
  staffRoleLabel: string;
  senderKind: 'broker_staff' | 'adviser';
  applicationId: string;
  applicationOwnerUserId: string;
  subject?: string | null;
  body: string;
  messageType: BrokerMessageType;
  replyToMessageId?: string | null;
  relatedEntityReference?: string | null;
  clientRequestId: string;
  isFormalWorkflowOrigin?: boolean;
  nowIso?: string;
}):
  | {
      ok: true;
      message: BrokerMessage;
      idempotentReplay: boolean;
      event: BrokerEventRecord | null;
      securityFlags: string[];
    }
  | { ok: false; code: string; message: string } {
  const auth = authorizeStaffMessageSend(params.staffAuth);
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  const contentCheck = validateMessageContent({
    subject: params.subject ?? null,
    body: params.body,
    messageType: params.messageType,
    isFormalWorkflowOrigin: params.isFormalWorkflowOrigin,
  });
  if (!contentCheck.ok) {
    return {
      ok: false,
      code: 'INVALID_MESSAGE_CONTENT',
      message: contentCheck.error ?? 'Invalid staff message content.',
    };
  }

  const replay = findMessageByIdempotencyKey({
    applicationId: params.applicationId,
    senderUserId: params.staffAuth.staffUserId,
    clientRequestId: params.clientRequestId,
  });
  if (replay) {
    return {
      ok: true,
      message: projectPublicBrokerMessage(replay),
      idempotentReplay: true,
      event: null,
      securityFlags: [],
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  const record: StoredBrokerMessageRecord = {
    messageId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.applicationOwnerUserId,
    senderUserId: params.staffAuth.staffUserId,
    senderKind: params.senderKind,
    senderDisplayName: params.staffDisplayName,
    senderRoleLabel: params.staffRoleLabel,
    messageType: params.messageType,
    subject: contentCheck.sanitizedSubject,
    body: contentCheck.sanitizedBody,
    attachmentReferences: [],
    replyToMessageId: params.replyToMessageId ?? null,
    relatedEntityReference: params.relatedEntityReference ?? null,
    clientRequestId: params.clientRequestId,
    createdAt: nowIso,
    sequence: getNextMessageSequence(),
    readState: 'unread',
    readAt: null,
    deliveryState: 'persisted',
    brokerCompanyId: params.staffAuth.brokerCompanyId,
    brokerBranchId: params.staffAuth.brokerBranchId,
    recipientReadByUserIds: {},
  };

  saveStoredBrokerMessage(record);

  const event = emitBrokerCommunicationEvent({
    eventType: 'broker.message_received',
    applicationId: params.applicationId,
    ownerUserId: params.applicationOwnerUserId,
    entityRef: record.messageId,
    actorKind: params.senderKind,
    occurredAt: nowIso,
    metadata: {
      messageType: record.messageType,
      hasRelatedEntity: Boolean(record.relatedEntityReference),
    },
  });

  return {
    ok: true,
    message: projectPublicBrokerMessage(record),
    idempotentReplay: false,
    event,
    securityFlags: contentCheck.flags,
  };
}
