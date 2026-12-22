import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import {
  authorizeApplicantCorrectionAccess,
  authorizeStaffCorrectionAction,
} from './correction-authorization';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import {
  CORRECTION_REASON_REGISTRY,
  CORRECTION_TYPE_REGISTRY,
  canTransitionCorrectionState,
  isActiveCorrectionStatus,
  resolveApplicationStatusDuringCorrection,
} from './correction-lifecycle';
import {
  getCorrectionRequestById,
  invalidatePreparedResubmissionsForApp,
  listCorrectionRequestsForApp,
  saveCorrectionRequest,
} from './correction-repository';
import { buildCorrectionScopePolicy } from './correction-scope-policy';
import type {
  CorrectionItemRecord,
  CorrectionItemType,
  CorrectionReasonCode,
  CorrectionRequestRecord,
  StaffCorrectionActorContext,
} from './types';

export interface CreateCorrectionRequestInput {
  applicationId: string;
  applicationOwnerUserId: string;
  applicationBrokerCompanyId: string | null;
  applicationBranchId: string | null;
  applicationAssignmentRevision: number;
  applicationStatus: ApplicationStatus;
  currentSubmissionId: string;
  currentSubmissionSequence: number;
  originalSubmissionId: string;
  reasonCode: CorrectionReasonCode;
  applicantVisibleExplanation: string;
  items: Array<{
    itemType: CorrectionItemType;
    categoryKey: FieldCategory;
    affectedFieldKeys: string[];
    affectedDocumentTypes: string[];
    affectedDocumentReferences: string[];
    requiredAction: string;
    reasonCode: CorrectionReasonCode;
    applicantVisibleReason: string;
    evidenceReferences: string[];
    dependencyReferences: string[];
    requiredState: 'required' | 'conditional' | 'optional';
  }>;
  dueAt?: string | null;
}

/**
 * Issues a formal broker correction request ONLY after strict staff RBAC,
 * broker/branch scope, assignment revision, and submission version verification.
 */
export function issueFormalCorrectionRequest(params: {
  actor: StaffCorrectionActorContext;
  input: CreateCorrectionRequestInput;
  nowIso?: string;
}):
  | { ok: true; request: CorrectionRequestRecord; duplicateDetected: boolean }
  | { ok: false; code: string; message: string } {
  const auth = authorizeStaffCorrectionAction({
    actor: params.actor,
    applicationId: params.input.applicationId,
    applicationOwnerUserId: params.input.applicationOwnerUserId,
    applicationBrokerCompanyId: params.input.applicationBrokerCompanyId,
    applicationBranchId: params.input.applicationBranchId,
    applicationAssignmentRevision: params.input.applicationAssignmentRevision,
    applicationStatus: params.input.applicationStatus,
    currentSubmissionId: params.input.currentSubmissionId,
    targetSubmissionId: params.input.originalSubmissionId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  if (!CORRECTION_REASON_REGISTRY[params.input.reasonCode]) {
    return { ok: false, code: 'INVALID_REASON_CODE', message: 'Correction reason code is not in the approved registry.' };
  }

  for (const item of params.input.items) {
    if (!CORRECTION_TYPE_REGISTRY[item.itemType]) {
      return { ok: false, code: 'INVALID_ITEM_TYPE', message: `Unsupported correction item type '${item.itemType}'.` };
    }
    if (!CORRECTION_REASON_REGISTRY[item.reasonCode]) {
      return { ok: false, code: 'INVALID_REASON_CODE', message: `Unsupported item reason code '${item.reasonCode}'.` };
    }
  }

  const now = params.nowIso ?? new Date().toISOString();
  const existingActive = listCorrectionRequestsForApp(params.input.applicationId).filter((r) =>
    isActiveCorrectionStatus(r.requestStatus),
  );

  // Detect duplicate active request with identical reason and overlapping fields
  const incomingSignature = params.input.items
    .map((i) => `${i.itemType}:${i.categoryKey}:${[...i.affectedFieldKeys].sort().join(',')}:${[...i.affectedDocumentTypes].sort().join(',')}`)
    .sort()
    .join('|');
  const duplicate = existingActive.find((r) => {
    const sig = r.correctionItems
      .map((i) => `${i.itemType}:${i.categoryKey}:${[...i.affectedFieldKeys].sort().join(',')}:${[...i.affectedDocumentTypes].sort().join(',')}`)
      .sort()
      .join('|');
    return r.reasonCode === params.input.reasonCode && sig === incomingSignature;
  });
  if (duplicate) {
    return { ok: true, request: duplicate, duplicateDetected: true };
  }

  const requestId = crypto.randomUUID();
  const correctionItems: CorrectionItemRecord[] = params.input.items.map((item) => ({
    correctionItemId: crypto.randomUUID(),
    correctionRequestId: requestId,
    applicationId: params.input.applicationId,
    itemType: item.itemType,
    categoryKey: item.categoryKey,
    affectedFieldKeys: [...new Set(item.affectedFieldKeys)],
    affectedDocumentTypes: [...new Set(item.affectedDocumentTypes)],
    affectedDocumentReferences: [...new Set(item.affectedDocumentReferences)],
    requiredAction: item.requiredAction,
    reasonCode: item.reasonCode,
    applicantVisibleReason: item.applicantVisibleReason,
    evidenceReferences: [...item.evidenceReferences],
    dependencyReferences: [...item.dependencyReferences],
    requiredState: item.requiredState,
    itemStatus: 'requested',
    staffAccepted: false,
    staffAcceptedAt: null,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
  }));

  const record: CorrectionRequestRecord = {
    correctionRequestId: requestId,
    applicationId: params.input.applicationId,
    ownerUserId: params.input.applicationOwnerUserId,
    originalSubmissionId: params.input.originalSubmissionId,
    originalSubmissionSequence: params.input.currentSubmissionSequence,
    requestedByStaffReference: params.actor.staffUserId,
    applicableBrokerScope: {
      companyId: params.input.applicationBrokerCompanyId,
      branchId: params.input.applicationBranchId,
      assignmentRevision: params.input.applicationAssignmentRevision,
    },
    requestVersion: 1,
    requestStatus: 'requested',
    reasonCode: params.input.reasonCode,
    applicantVisibleExplanation: params.input.applicantVisibleExplanation,
    correctionItems,
    supersedesRequestId: null,
    createdAt: now,
    updatedAt: now,
    dueAt: params.input.dueAt ?? null,
    resolvedAt: null,
    resolvedByStaffReference: null,
  };

  saveCorrectionRequest(record);
  invalidatePreparedResubmissionsForApp(params.input.applicationId, 'staff_new_correction_request', now);

  recordCorrectionEventAndNotify({
    correctionRequestId: record.correctionRequestId,
    applicationId: record.applicationId,
    recipientUserId: record.ownerUserId,
    actorUserId: params.actor.staffUserId,
    actorRole: 'staff',
    eventType: 'correction.requested',
    notificationEventType: 'correction.requested',
    sanitizedMetadata: {
      reasonCode: record.reasonCode,
      itemCount: record.correctionItems.length,
      requestVersion: record.requestVersion,
      originalSubmissionSequence: record.originalSubmissionSequence,
    },
    nowIso: now,
  });

  return { ok: true, request: record, duplicateDetected: false };
}

export function getApplicantActiveCorrectionRequests(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  includeResolved?: boolean;
}):
  | { ok: true; requests: CorrectionRequestRecord[]; activeCount: number }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  const all = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const filtered = params.includeResolved
    ? all
    : all.filter((r) => isActiveCorrectionStatus(r.requestStatus));
  const activeCount = all.filter((r) => isActiveCorrectionStatus(r.requestStatus)).length;
  return { ok: true, requests: filtered, activeCount };
}

export function staffUpdateCorrectionLifecycle(params: {
  actor: StaffCorrectionActorContext;
  applicationId: string;
  correctionRequestId: string;
  targetStatus: 'resolved' | 'reopened' | 'cancelled';
  applicationBrokerCompanyId: string | null;
  applicationBranchId: string | null;
  applicationAssignmentRevision: number;
  applicationStatus: ApplicationStatus;
  currentSubmissionId: string;
  note?: string;
  nowIso?: string;
}):
  | { ok: true; request: CorrectionRequestRecord }
  | { ok: false; code: string; message: string } {
  const existing = getCorrectionRequestById(params.applicationId, params.correctionRequestId);
  if (!existing) {
    return { ok: false, code: 'NOT_FOUND', message: 'Correction request not found.' };
  }

  const auth = authorizeStaffCorrectionAction({
    actor: params.actor,
    applicationId: params.applicationId,
    applicationOwnerUserId: existing.ownerUserId,
    applicationBrokerCompanyId: params.applicationBrokerCompanyId,
    applicationBranchId: params.applicationBranchId,
    applicationAssignmentRevision: params.applicationAssignmentRevision,
    applicationStatus: params.applicationStatus,
    currentSubmissionId: params.currentSubmissionId,
    targetSubmissionId: existing.originalSubmissionId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  if (!canTransitionCorrectionState(existing.requestStatus, params.targetStatus, 'staff')) {
    return {
      ok: false,
      code: 'INVALID_LIFECYCLE_TRANSITION',
      message: `Cannot transition correction request from '${existing.requestStatus}' to '${params.targetStatus}'.`,
    };
  }

  const now = params.nowIso ?? new Date().toISOString();
  const updatedItems = existing.correctionItems.map((item) => {
    if (params.targetStatus === 'resolved') {
      return {
        ...item,
        itemStatus: 'resolved' as const,
        staffAccepted: true,
        staffAcceptedAt: now,
        resolvedAt: now,
        updatedAt: now,
      };
    }
    if (params.targetStatus === 'cancelled') {
      return {
        ...item,
        itemStatus: 'cancelled' as const,
        updatedAt: now,
      };
    }
    return {
      ...item,
      itemStatus: 'reopened' as const,
      staffAccepted: false,
      staffAcceptedAt: null,
      resolvedAt: null,
      updatedAt: now,
    };
  });

  const updated: CorrectionRequestRecord = {
    ...existing,
    requestVersion: existing.requestVersion + 1,
    requestStatus: params.targetStatus,
    correctionItems: updatedItems,
    resolvedAt: params.targetStatus === 'resolved' ? now : null,
    resolvedByStaffReference: params.targetStatus === 'resolved' ? params.actor.staffUserId : null,
    updatedAt: now,
  };

  saveCorrectionRequest(updated);
  invalidatePreparedResubmissionsForApp(params.applicationId, `staff_${params.targetStatus}`, now);

  const eventMap = {
    resolved: { eventType: 'correction.item_accepted' as const, notif: 'correction.resolved' as const },
    reopened: { eventType: 'correction.reopened' as const, notif: 'correction.reopened' as const },
    cancelled: { eventType: 'correction.cancelled' as const, notif: 'correction.cancelled' as const },
  };

  recordCorrectionEventAndNotify({
    correctionRequestId: updated.correctionRequestId,
    applicationId: updated.applicationId,
    recipientUserId: updated.ownerUserId,
    actorUserId: params.actor.staffUserId,
    actorRole: 'staff',
    eventType: eventMap[params.targetStatus].eventType,
    notificationEventType: eventMap[params.targetStatus].notif,
    sanitizedMetadata: {
      targetStatus: params.targetStatus,
      requestVersion: updated.requestVersion,
      hasNote: Boolean(params.note),
    },
    nowIso: now,
  });

  return { ok: true, request: updated };
}

export function getScopeForApplication(params: {
  applicationId: string;
  ownerUserId: string;
  originalSubmissionId: string;
}) {
  const requests = listCorrectionRequestsForApp(params.applicationId, params.ownerUserId);
  return buildCorrectionScopePolicy({
    applicationId: params.applicationId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
  });
}

export { resolveApplicationStatusDuringCorrection };
