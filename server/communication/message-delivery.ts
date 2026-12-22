import type { MessageDeliveryState } from './types';

export interface RealtimeBroadcastEnvelope {
  channel: string;
  event: 'message:created' | 'message:read' | 'notification:created' | 'assignment:updated' | 'status:updated';
  eventId: string;
  applicationId: string;
  occurredAt: string;
  /** Minimized metadata ONLY — never raw KYC records or secrets. */
  payload: Record<string, string | number | boolean | null>;
}

/**
 * Transitions delivery state strictly forward. Receiving a Realtime event alone
 * NEVER marks a message `read`.
 */
export function advanceMessageDeliveryState(
  current: MessageDeliveryState,
  target: MessageDeliveryState,
): MessageDeliveryState {
  const rank: Record<MessageDeliveryState, number> = {
    sent: 1,
    persisted: 2,
    delivered: 3,
    read: 4,
  };
  return rank[target] >= rank[current] ? target : current;
}

/**
 * Builds private, owner-scoped Realtime channel name.
 * Channel naming is only for scoping; server RLS / private channel auth enforces access.
 */
export function buildPrivateApplicationChannel(applicationId: string): string {
  return `private:application:${applicationId}`;
}

export function buildPrivateApplicantChannel(userId: string): string {
  return `private:applicant:${userId}`;
}
