import crypto from 'node:crypto';
import type {
  BrokerEventRecord,
  BrokerMessage,
  PreparedBrokerReply,
  StoredBrokerMessageRecord,
} from './types';

const messagesById = new Map<string, StoredBrokerMessageRecord>();
const messageIdsByApp = new Map<string, string[]>();
const idempotencyMap = new Map<string, string>(); // key: `${applicationId}:${senderUserId}:${clientRequestId}` -> messageId
const preparedReplies = new Map<string, PreparedBrokerReply>();
const brokerEvents: BrokerEventRecord[] = [];
let messageSequenceCounter = 0;

export function resetCommunicationStoresForTests(): void {
  messagesById.clear();
  messageIdsByApp.clear();
  idempotencyMap.clear();
  preparedReplies.clear();
  brokerEvents.length = 0;
  messageSequenceCounter = 0;
}

export function getNextMessageSequence(): number {
  messageSequenceCounter += 1;
  return messageSequenceCounter;
}

export function projectPublicBrokerMessage(record: StoredBrokerMessageRecord): BrokerMessage {
  return {
    messageId: record.messageId,
    applicationId: record.applicationId,
    senderKind: record.senderKind,
    senderDisplayName: record.senderDisplayName,
    senderRoleLabel: record.senderRoleLabel,
    messageType: record.messageType,
    subject: record.subject,
    body: record.body,
    attachmentReferences: [...record.attachmentReferences],
    replyToMessageId: record.replyToMessageId,
    relatedEntityReference: record.relatedEntityReference,
    clientRequestId: record.clientRequestId,
    createdAt: record.createdAt,
    sequence: record.sequence,
    readState: record.readState,
    readAt: record.readAt,
    deliveryState: record.deliveryState,
  };
}

export function findMessageByIdempotencyKey(params: {
  applicationId: string;
  senderUserId: string;
  clientRequestId: string;
}): StoredBrokerMessageRecord | null {
  const key = `${params.applicationId}:${params.senderUserId}:${params.clientRequestId}`;
  const existingId = idempotencyMap.get(key);
  if (!existingId) return null;
  return messagesById.get(existingId) ?? null;
}

export function saveStoredBrokerMessage(record: StoredBrokerMessageRecord): StoredBrokerMessageRecord {
  const idemKey = `${record.applicationId}:${record.senderUserId}:${record.clientRequestId}`;
  const existingId = idempotencyMap.get(idemKey);
  if (existingId && messagesById.has(existingId)) {
    return messagesById.get(existingId)!;
  }
  messagesById.set(record.messageId, record);
  idempotencyMap.set(idemKey, record.messageId);
  const appList = messageIdsByApp.get(record.applicationId) ?? [];
  if (!appList.includes(record.messageId)) {
    appList.push(record.messageId);
    messageIdsByApp.set(record.applicationId, appList);
  }
  return record;
}

export function getStoredMessageById(messageId: string): StoredBrokerMessageRecord | null {
  return messagesById.get(messageId) ?? null;
}

export function listStoredMessagesForApplication(
  applicationId: string,
  ownerUserId: string,
): StoredBrokerMessageRecord[] {
  const ids = messageIdsByApp.get(applicationId) ?? [];
  const results: StoredBrokerMessageRecord[] = [];
  for (const id of ids) {
    const rec = messagesById.get(id);
    if (rec && rec.ownerUserId === ownerUserId) {
      results.push(rec);
    }
  }
  return results;
}

export function listAllStoredMessagesForOwner(ownerUserId: string): StoredBrokerMessageRecord[] {
  const results: StoredBrokerMessageRecord[] = [];
  for (const rec of messagesById.values()) {
    if (rec.ownerUserId === ownerUserId) {
      results.push(rec);
    }
  }
  return results;
}

export function markStoredMessageRead(params: {
  messageId: string;
  readerUserId: string;
  nowIso: string;
}): StoredBrokerMessageRecord | null {
  const existing = messagesById.get(params.messageId);
  if (!existing) return null;
  if (!existing.recipientReadByUserIds[params.readerUserId]) {
    existing.recipientReadByUserIds[params.readerUserId] = params.nowIso;
  }
  existing.readState = 'read';
  existing.readAt = existing.readAt ?? params.nowIso;
  existing.deliveryState = 'read';
  return existing;
}

export function computeReplyContentHash(params: {
  applicationId: string;
  replyToMessageId: string | null;
  subject: string | null;
  body: string;
  messageType: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        applicationId: params.applicationId,
        replyToMessageId: params.replyToMessageId,
        subject: params.subject ?? null,
        body: params.body,
        messageType: params.messageType,
      }),
      'utf8',
    )
    .digest('hex');
}

export function savePreparedReply(prep: PreparedBrokerReply): PreparedBrokerReply {
  preparedReplies.set(prep.preparationId, prep);
  return prep;
}

export function getPreparedReply(preparationId: string): PreparedBrokerReply | null {
  return preparedReplies.get(preparationId) ?? null;
}

export function markPreparedReplyConsumed(preparationId: string, nowIso: string): void {
  const prep = preparedReplies.get(preparationId);
  if (prep) {
    prep.consumedAt = nowIso;
  }
}

export function appendBrokerEvent(event: BrokerEventRecord): BrokerEventRecord {
  if (brokerEvents.some((e) => e.eventId === event.eventId)) {
    return event;
  }
  brokerEvents.push(event);
  return event;
}

export function listBrokerEventsForApplication(
  applicationId: string,
  ownerUserId: string,
): BrokerEventRecord[] {
  return brokerEvents
    .filter((e) => e.applicationId === applicationId && e.ownerUserId === ownerUserId)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
}
