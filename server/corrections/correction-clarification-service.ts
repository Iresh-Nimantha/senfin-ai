import crypto from 'node:crypto';
import { prepareApplicantReply, sendApplicantBrokerMessage } from '../communication/message-service';
import { authorizeApplicantCorrectionAccess } from './correction-authorization';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import { updateCorrectionItemStatus } from './correction-item-service';
import { listCorrectionRequestsForApp } from './correction-repository';
import { bumpWorkingRevision, ensureWorkingRevision } from './correction-working-revision';
import type { ClarificationSubmissionRecord } from './types';

/**
 * Sends an explicit applicant clarification response referencing a specific formal
 * correction item through the Phase 16 communication service.
 * Never treats AI-drafted text as automatically sent, and never marks broker acceptance.
 */
export function submitApplicantClarificationResponse(params: {
  authenticatedUserId: string;
  applicantDisplayName: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmissionId: string;
  correctionItemId: string;
  body: string;
  attachmentDocumentIds?: string[];
  aiDraftAssisted?: boolean;
  explicitUserSendAction: boolean;
  clientRequestId: string;
  nowIso?: string;
}):
  | { ok: true; clarification: ClarificationSubmissionRecord; messageId: string }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  if (!params.explicitUserSendAction) {
    return {
      ok: false,
      code: 'EXPLICIT_SEND_REQUIRED',
      message: 'Applicant must explicitly confirm sending the clarification response.',
    };
  }

  const requests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const parentReq = requests.find((r) =>
    r.correctionItems.some((i) => i.correctionItemId === params.correctionItemId),
  );
  if (!parentReq) {
    return {
      ok: false,
      code: 'CORRECTION_ITEM_NOT_FOUND',
      message: 'Correction item not found for this application.',
    };
  }

  const trimmedBody = params.body.trim();
  const subject = `Correction clarification (${parentReq.reasonCode})`;
  const prepResult = prepareApplicantReply({
    authenticatedUserId: params.authenticatedUserId,
    applicationId: params.applicationId,
    applicationOwnerUserId: params.applicationOwnerUserId,
    hasAssignedAdviser: true,
    subject,
    body: trimmedBody,
    messageType: 'applicant_reply',
    attachmentDocumentIds: params.attachmentDocumentIds ?? [],
    idempotencyKey: params.clientRequestId,
    nowMs: params.nowIso ? Date.parse(params.nowIso) : undefined,
  });
  if (!prepResult.ok) {
    return { ok: false, code: prepResult.code, message: prepResult.message };
  }

  const msgResult = sendApplicantBrokerMessage({
    authenticatedUserId: params.authenticatedUserId,
    applicantDisplayName: params.applicantDisplayName,
    applicationId: params.applicationId,
    applicationOwnerUserId: params.applicationOwnerUserId,
    preparationId: prepResult.prepared.preparationId,
    subject,
    body: trimmedBody,
    messageType: 'applicant_reply',
    attachmentDocumentIds: params.attachmentDocumentIds ?? [],
    clientRequestId: params.clientRequestId,
    explicitUserSendAction: true,
    nowIso: params.nowIso,
  });

  if (!msgResult.ok) {
    return { ok: false, code: msgResult.code, message: msgResult.message };
  }

  const now = params.nowIso ?? new Date().toISOString();
  const rev = ensureWorkingRevision({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
    nowIso: now,
  });

  const clarification: ClarificationSubmissionRecord = {
    clarificationId: crypto.randomUUID(),
    correctionItemId: params.correctionItemId,
    correctionRequestId: parentReq.correctionRequestId,
    messageId: msgResult.message.messageId,
    body: params.body.trim(),
    attachmentDocumentIds: [...(params.attachmentDocumentIds ?? [])],
    aiDraftAssisted: Boolean(params.aiDraftAssisted),
    sentByUserId: params.authenticatedUserId,
    sentAt: now,
    staffAccepted: false,
  };

  bumpWorkingRevision(
    {
      ...rev,
      clarifications: [...rev.clarifications, clarification],
    },
    now,
  );

  // Move item to ready_for_resubmission on applicant side; staffAccepted remains false
  updateCorrectionItemStatus({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    correctionItemId: params.correctionItemId,
    nextStatus: 'ready_for_resubmission',
    nowIso: now,
  });

  recordCorrectionEventAndNotify({
    correctionRequestId: parentReq.correctionRequestId,
    applicationId: params.applicationId,
    recipientUserId: params.applicationOwnerUserId,
    actorUserId: params.authenticatedUserId,
    actorRole: 'applicant',
    eventType: 'correction.clarification_sent',
    sanitizedMetadata: {
      correctionItemId: params.correctionItemId,
      aiDraftAssisted: Boolean(params.aiDraftAssisted),
      attachmentCount: (params.attachmentDocumentIds ?? []).length,
    },
    nowIso: now,
  });

  return { ok: true, clarification, messageId: msgResult.message.messageId };
}
