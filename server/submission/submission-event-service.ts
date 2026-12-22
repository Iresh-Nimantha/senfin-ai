import crypto from 'node:crypto';
import type { BrokerSummary, HandoverOutboxEvent } from './types';

export function buildBrokerHandoverOutboxEvent(params: {
  submissionId: string;
  submissionReference: string;
  applicationId: string;
  ownerUserId: string;
  brokerSummary: BrokerSummary;
  nowIso: string;
}): HandoverOutboxEvent {
  return {
    eventId: crypto.randomUUID(),
    eventVersion: '1.0.0',
    eventType: 'broker.handover.requested',
    submissionId: params.submissionId,
    submissionReference: params.submissionReference,
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    reviewQueue: params.brokerSummary.reviewQueue,
    staffReviewFlags: [...params.brokerSummary.staffReviewFlags].sort(),
    deliveryStatus: 'pending',
    attempts: 0,
    maxAttempts: 5,
    lastErrorSanitized: null,
    createdAt: params.nowIso,
    updatedAt: params.nowIso,
  };
}

/**
 * Simulates safe post-commit outbox processing transitions without rolling back
 * a committed submission if downstream delivery temporarily fails.
 */
export function advanceOutboxDelivery(params: {
  event: HandoverOutboxEvent;
  succeeded: boolean;
  sanitizedError?: string;
  nowIso: string;
}): HandoverOutboxEvent {
  if (params.event.deliveryStatus === 'delivered') {
    return params.event;
  }
  const attempts = params.event.attempts + 1;
  if (params.succeeded) {
    return {
      ...params.event,
      attempts,
      deliveryStatus: 'delivered',
      lastErrorSanitized: null,
      updatedAt: params.nowIso,
    };
  }
  return {
    ...params.event,
    attempts,
    deliveryStatus: attempts >= params.event.maxAttempts ? 'dead_letter' : 'failed_retrying',
    lastErrorSanitized: params.sanitizedError ?? 'DOWNSTREAM_DELIVERY_FAILED',
    updatedAt: params.nowIso,
  };
}
