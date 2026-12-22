import crypto from 'node:crypto';
import type {
  ConflictHistoryEntry,
  ConflictRecordAndValue,
} from './conflict-resolution-types';
import type { FieldConflictRecord, ReconciliationCandidate } from './types';
import { RECONCILIATION_RULES_VERSION } from './types';

export interface ResolveConflictOutcome {
  ok: true;
  updatedConflict: FieldConflictRecord;
  historyEntry: ConflictHistoryEntry;
  confirmedValueToSave: string | null;
  requiresDocumentReplacement: boolean;
  requiresStaffReview: boolean;
}

export interface ResolveConflictError {
  ok: false;
  code: 'ACTION_NOT_ALLOWED' | 'CANDIDATE_NOT_FOUND' | 'MISSING_CORRECTED_VALUE' | 'REVISION_CONFLICT';
  message: string;
}

/**
 * Deterministic conflict resolution transition helper.
 * Preserves full history, actor, timestamp, rule version, and revision; never deletes prior conflict records.
 */
export function applyConflictResolution(params: {
  conflict: FieldConflictRecord;
  candidates: ReconciliationCandidate[];
  action:
    | 'select_candidate'
    | 'enter_corrected_value'
    | 'replace_document'
    | 'request_staff_review'
    | 'acknowledge_info';
  expectedRevision: number;
  currentRevision: number;
  actorUserId: string;
  actorRole: 'applicant' | 'staff';
  selectedCandidateId?: string;
  correctedValue?: string;
  reason?: string;
  nowIso?: string;
}): ResolveConflictOutcome | ResolveConflictError {
  if (params.expectedRevision !== params.currentRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: 'This application was updated elsewhere. Please refresh and try again.',
    };
  }

  if (!params.conflict.allowedResolutionActions.includes(params.action)) {
    return {
      ok: false,
      code: 'ACTION_NOT_ALLOWED',
      message: 'Selected resolution action is not permitted for this conflict.',
    };
  }

  const now = params.nowIso ?? new Date().toISOString();
  let confirmedValueToSave: string | null = null;
  let newStatus: FieldConflictRecord['resolutionStatus'] = 'resolved_by_applicant';
  let note = params.reason ?? '';
  let requiresDocumentReplacement = false;
  let requiresStaffReview = false;

  if (params.action === 'select_candidate') {
    const match = params.candidates.find((c) => c.candidateId === params.selectedCandidateId);
    if (!match || !(match.normalizedValue ?? match.value)) {
      return {
        ok: false,
        code: 'CANDIDATE_NOT_FOUND',
        message: 'Selected candidate could not be found for this conflict.',
      };
    }
    confirmedValueToSave = (match.normalizedValue ?? match.value) as string;
    note = note || `Selected value from ${match.sourceLabel}.`;
    newStatus = params.actorRole === 'staff' ? 'resolved_by_staff' : 'resolved_by_applicant';
  } else if (params.action === 'enter_corrected_value') {
    const trimmed = String(params.correctedValue ?? '').trim();
    if (!trimmed) {
      return {
        ok: false,
        code: 'MISSING_CORRECTED_VALUE',
        message: 'Please enter the corrected value explicitly.',
      };
    }
    confirmedValueToSave = trimmed;
    note = note || 'Applicant provided an explicit corrected value.';
    newStatus = params.actorRole === 'staff' ? 'resolved_by_staff' : 'resolved_by_applicant';
  } else if (params.action === 'replace_document') {
    newStatus = 'resolved_by_document_replacement';
    requiresDocumentReplacement = true;
    note = note || 'Applicant chose to upload a replacement document.';
  } else if (params.action === 'request_staff_review') {
    newStatus = 'unresolved';
    requiresStaffReview = true;
    note = note || 'Applicant requested authorized broker staff review.';
  } else if (params.action === 'acknowledge_info') {
    newStatus = 'resolved_by_applicant';
    note = note || 'Applicant acknowledged compatible format variation.';
  }

  const nextRevision = params.currentRevision + 1;
  const updatedConflict: FieldConflictRecord = {
    ...params.conflict,
    resolutionStatus: newStatus,
    resolvedAt: newStatus === 'unresolved' ? null : now,
    resolvedByUserId: newStatus === 'unresolved' ? null : params.actorUserId,
    resolvedByRole: newStatus === 'unresolved' ? null : params.actorRole,
    resolutionNote: note,
    revision: nextRevision,
  };

  const historyEntry: ConflictHistoryEntry = {
    historyId: `ch_${crypto.randomUUID().slice(0, 16)}`,
    conflictId: params.conflict.conflictId,
    applicationId: params.conflict.applicationId,
    fieldKey: params.conflict.fieldKey,
    previousStatus: params.conflict.resolutionStatus,
    newStatus,
    actorUserId: params.actorUserId,
    actorRole: params.actorRole,
    reason: note,
    ruleVersion: RECONCILIATION_RULES_VERSION,
    revision: nextRevision,
    occurredAt: now,
  };

  return {
    ok: true,
    updatedConflict,
    historyEntry,
    confirmedValueToSave,
    requiresDocumentReplacement,
    requiresStaffReview,
  };
}

// Re-export type guard helper without unused import warning
export type { ConflictRecordAndValue };
