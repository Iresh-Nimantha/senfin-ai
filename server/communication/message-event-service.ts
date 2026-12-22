import crypto from 'node:crypto';
import { appendBrokerEvent } from './message-repository';
import type { BrokerEventRecord, MessageSenderKind } from './types';

export function emitBrokerCommunicationEvent(params: {
  eventType: BrokerEventRecord['eventType'];
  applicationId: string;
  ownerUserId: string;
  entityRef: string;
  actorKind: MessageSenderKind;
  occurredAt?: string;
  metadata?: Record<string, string | number | boolean | null>;
}): BrokerEventRecord {
  const event: BrokerEventRecord = {
    eventId: crypto.randomUUID(),
    eventType: params.eventType,
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    entityRef: params.entityRef,
    actorKind: params.actorKind,
    occurredAt: params.occurredAt ?? new Date().toISOString(),
    metadata: params.metadata ?? {},
  };
  return appendBrokerEvent(event);
}
