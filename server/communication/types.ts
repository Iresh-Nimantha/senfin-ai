export const COMMUNICATION_ENGINE_VERSION = '2026.16.1';

/**
 * Approved logical message types reconciled against existing `public.broker_messages`.
 * Formal correction requests and decisions must originate from authorized workflow services —
 * a general message never automatically elevates into a formal correction request.
 */
export const BROKER_MESSAGE_TYPES = [
  'general_message',
  'applicant_reply',
  'application_update',
  'information_request',
  'document_request',
  'correction_request',
  'adviser_message',
  'support_message',
  'decision_notification',
] as const;

export type BrokerMessageType = (typeof BROKER_MESSAGE_TYPES)[number];

export const FORMAL_WORKFLOW_MESSAGE_TYPES: readonly BrokerMessageType[] = [
  'correction_request',
  'decision_notification',
];

export type MessageSenderKind = 'applicant' | 'broker_staff' | 'adviser' | 'system';

export type MessageReadState = 'unread' | 'read';

export type MessageDeliveryState = 'sent' | 'persisted' | 'delivered' | 'read';

export interface MessageAttachmentRef {
  documentId: string;
  documentType: string;
  fileName: string;
  accessMode: 'private_short_lived';
  countsAsKycEvidence: false;
}

export interface BrokerMessage {
  messageId: string;
  applicationId: string;
  senderKind: MessageSenderKind;
  senderDisplayName: string;
  senderRoleLabel: string;
  messageType: BrokerMessageType;
  subject: string | null;
  body: string;
  attachmentReferences: MessageAttachmentRef[];
  replyToMessageId: string | null;
  relatedEntityReference: string | null;
  clientRequestId: string;
  createdAt: string;
  sequence: number;
  readState: MessageReadState;
  readAt: string | null;
  deliveryState: MessageDeliveryState;
}

/**
 * Internal stored record includes owner/staff metadata that MUST NOT be leaked
 * wholesale to applicant clients.
 */
export interface StoredBrokerMessageRecord extends BrokerMessage {
  ownerUserId: string;
  senderUserId: string;
  brokerCompanyId: string | null;
  brokerBranchId: string | null;
  recipientReadByUserIds: Record<string, string>;
}

export interface PreparedBrokerReply {
  preparationId: string;
  applicationId: string;
  ownerUserId: string;
  replyToMessageId: string | null;
  subject: string | null;
  body: string;
  messageType: 'applicant_reply' | 'general_message' | 'support_message';
  attachmentDocumentIds: string[];
  recipientRouting: 'assigned_adviser' | 'broker_review_queue';
  idempotencyKey: string;
  contentHash: string;
  expiresAt: string;
  createdAt: string;
  consumedAt: string | null;
}

export interface MessagePageResult {
  messages: BrokerMessage[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
}

export interface UnreadMessageSummary {
  totalUnreadBrokerMessages: number;
  currentApplicationUnreadCount: number;
  latestUnreadAt: string | null;
}

export interface BrokerEventRecord {
  eventId: string;
  eventType:
    | 'broker.message_received'
    | 'applicant.message_sent'
    | 'broker.message_read'
    | 'broker.adviser_assigned'
    | 'broker.assignment_updated'
    | 'application.status_updated';
  applicationId: string;
  ownerUserId: string;
  entityRef: string;
  actorKind: MessageSenderKind;
  occurredAt: string;
  metadata: Record<string, string | number | boolean | null>;
}

export interface StaffMessageAuthorizationInput {
  staffUserId: string;
  isActiveStaff: boolean;
  hasSendPermission: boolean;
  brokerCompanyId: string | null;
  applicationBrokerCompanyId: string | null;
  brokerBranchId: string | null;
  applicationBrokerBranchId: string | null;
  assignedAdviserId: string | null;
  requiresAssignmentScope: boolean;
  authenticatedSessionAal?: 'aal1' | 'aal2';
  requireAal2?: boolean;
}

export interface MessageCursor {
  createdAt: string;
  sequence: number;
  messageId: string;
}

export const MESSAGE_LIMITS = {
  maxSubjectLength: 140,
  maxBodyLength: 4000,
  maxAttachmentsPerMessage: 5,
  defaultPageSize: 20,
  maxPageSize: 50,
  preparedReplyTtlMs: 10 * 60 * 1000,
} as const;
