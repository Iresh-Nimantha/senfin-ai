import { calculateUnreadMessageSummary } from './message-read-receipts';
import { listBrokerEventsForApplication, listStoredMessagesForApplication } from './message-repository';
import { wrapUntrustedMessageForModel } from './message-validation';

export interface MinimizedCommunicationContext {
  currentApplicationStatus: string | null;
  latestSubmissionReference: string | null;
  assignedBroker: string | null;
  assignedBranch: string | null;
  assignedAdviser: string | null;
  unreadMessageCount: number;
  unreadNotificationCount: number;
  latestRelevantEventReference: string | null;
  pendingBrokerRequestReferences: string[];
  permittedCommunicationActions: string[];
}

/**
 * Builds minimized communication context safe to inject into AI assistant turns.
 * Never loads full message history or stores mutable counts as long-term memory.
 */
export function buildMinimizedCommunicationContext(params: {
  ownerUserId: string | null;
  applicationId: string | null;
  applicationStatus: string | null;
  latestSubmissionReference?: string | null;
  assignedBroker?: string | null;
  assignedBranch?: string | null;
  assignedAdviser?: string | null;
  unreadNotificationCount?: number;
  messagingEligible?: boolean;
}): MinimizedCommunicationContext {
  if (!params.ownerUserId) {
    return {
      currentApplicationStatus: null,
      latestSubmissionReference: null,
      assignedBroker: null,
      assignedBranch: null,
      assignedAdviser: null,
      unreadMessageCount: 0,
      unreadNotificationCount: 0,
      latestRelevantEventReference: null,
      pendingBrokerRequestReferences: [],
      permittedCommunicationActions: [],
    };
  }

  const unread = calculateUnreadMessageSummary({
    ownerUserId: params.ownerUserId,
    applicationId: params.applicationId,
  });

  const events = params.applicationId
    ? listBrokerEventsForApplication(params.applicationId, params.ownerUserId)
    : [];
  const messages = params.applicationId
    ? listStoredMessagesForApplication(params.applicationId, params.ownerUserId)
    : [];

  const pendingBrokerRequestReferences = messages
    .filter(
      (m) =>
        m.senderKind !== 'applicant' &&
        (m.messageType === 'information_request' ||
          m.messageType === 'document_request' ||
          m.messageType === 'correction_request'),
    )
    .slice(0, 5)
    .map((m) => m.messageId);

  const permittedCommunicationActions: string[] = ['view_notifications', 'update_notification_preferences'];
  if (params.applicationId) {
    permittedCommunicationActions.push('view_broker_messages', 'view_broker_information');
    if (params.messagingEligible !== false) {
      permittedCommunicationActions.push('prepare_broker_reply');
    }
  }

  return {
    currentApplicationStatus: params.applicationStatus,
    latestSubmissionReference: params.latestSubmissionReference ?? null,
    assignedBroker: params.assignedBroker ?? null,
    assignedBranch: params.assignedBranch ?? null,
    assignedAdviser: params.assignedAdviser ?? null,
    unreadMessageCount: unread.totalUnreadBrokerMessages,
    unreadNotificationCount: params.unreadNotificationCount ?? 0,
    latestRelevantEventReference: events[0]?.eventId ?? null,
    pendingBrokerRequestReferences,
    permittedCommunicationActions,
  };
}

/**
 * Wraps a single authorized broker message strictly as untrusted data for
 * AI explanation or translation requests without allowing prompt injection.
 */
export function buildSafeMessageExplanationPromptBlock(params: {
  messageId: string;
  senderRoleLabel: string;
  messageType: 'general_message' | 'applicant_reply' | 'application_update' | 'information_request' | 'document_request' | 'correction_request' | 'adviser_message' | 'support_message' | 'decision_notification';
  subject: string | null;
  body: string;
}): string {
  return wrapUntrustedMessageForModel(params);
}
