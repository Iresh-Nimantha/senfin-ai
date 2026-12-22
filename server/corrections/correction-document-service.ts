import crypto from 'node:crypto';
import { authorizeApplicantCorrectionAccess } from './correction-authorization';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import { updateCorrectionItemStatus } from './correction-item-service';
import {
  invalidatePreparedResubmissionsForApp,
  listCorrectionRequestsForApp,
} from './correction-repository';
import { buildCorrectionScopePolicy, isDocumentUploadPermittedInScope } from './correction-scope-policy';
import { bumpWorkingRevision, ensureWorkingRevision } from './correction-working-revision';
import type {
  ReplacementComparisonClass,
  ReplacementComparisonItem,
  ReplacementDocumentVersionRecord,
} from './types';

/**
 * Prepares and registers a replacement/additional document version inside the
 * active correction working revision.
 * - Preserves the original submitted document and its checksum.
 * - Marks any prior replacement draft version as superseded to prevent stale extraction overwrites.
 */
export function registerReplacementDocumentVersion(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmissionId: string;
  correctionItemId: string;
  documentType: string;
  mode: 'replace' | 'additional';
  originalDocumentId: string | null;
  originalChecksum: string | null;
  newChecksum: string;
  extractionConfigVersion?: string;
  fieldRegistryVersion?: string;
  expectedWorkingRevision: number;
  nowIso?: string;
}):
  | {
      ok: true;
      documentVersion: ReplacementDocumentVersionRecord;
      extractionJobId: string;
      workingRevisionNumber: number;
    }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  const requests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const scope = buildCorrectionScopePolicy({
    applicationId: params.applicationId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
  });
  const perm = isDocumentUploadPermittedInScope(scope, params.documentType, params.mode);
  if (!perm.allowed) {
    return { ok: false, code: 'DOCUMENT_REPLACEMENT_NOT_AUTHORIZED', message: perm.reason };
  }

  const rev = ensureWorkingRevision({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
    nowIso: params.nowIso,
  });
  if (rev.workingRevisionNumber !== params.expectedWorkingRevision) {
    return {
      ok: false,
      code: 'STALE_WORKING_REVISION',
      message: 'Working revision changed before uploading replacement document.',
    };
  }

  const now = params.nowIso ?? new Date().toISOString();
  const existingVersions = rev.replacementDocuments[params.documentType] ?? [];
  const nextVersionNumber =
    existingVersions.length > 0
      ? Math.max(...existingVersions.map((v) => v.version)) + 1
      : 2;

  // Mark prior active working versions superseded (NEVER delete history)
  const supersededList: ReplacementDocumentVersionRecord[] = existingVersions.map((v) =>
    v.isActive
      ? {
          ...v,
          isActive: false,
          processingStatus:
            v.processingStatus === 'queued' || v.processingStatus === 'processing'
              ? 'superseded'
              : v.processingStatus,
        }
      : v,
  );

  const extractionJobId = crypto.randomUUID();
  const newDoc: ReplacementDocumentVersionRecord = {
    documentId: crypto.randomUUID(),
    replacesDocumentId: params.originalDocumentId,
    documentType: params.documentType,
    version: nextVersionNumber,
    checksum: params.newChecksum,
    originalChecksum: params.originalChecksum,
    workingRevisionId: rev.workingRevisionId,
    extractionJobId,
    extractionConfigVersion: params.extractionConfigVersion ?? '2026.11.1',
    fieldRegistryVersion: params.fieldRegistryVersion ?? '2026.09.1',
    processingStatus: 'queued',
    qualityVerdict: 'unknown',
    extractedCandidates: {},
    uploadedAt: now,
    isActive: true,
  };

  const nextReplacementDocs = {
    ...rev.replacementDocuments,
    [params.documentType]: [...supersededList, newDoc],
  };
  const nextAdditionalIds =
    params.mode === 'additional'
      ? [...new Set([...rev.additionalDocumentIds, newDoc.documentId])]
      : rev.additionalDocumentIds;

  const updatedRev = bumpWorkingRevision(
    {
      ...rev,
      replacementDocuments: nextReplacementDocs,
      additionalDocumentIds: nextAdditionalIds,
    },
    now,
  );

  updateCorrectionItemStatus({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    correctionItemId: params.correctionItemId,
    nextStatus: 'processing',
    nowIso: now,
  });

  invalidatePreparedResubmissionsForApp(params.applicationId, 'replacement_document_uploaded', now);

  recordCorrectionEventAndNotify({
    correctionRequestId: requests[0]?.correctionRequestId ?? null,
    applicationId: params.applicationId,
    recipientUserId: params.applicationOwnerUserId,
    actorUserId: params.authenticatedUserId,
    actorRole: 'applicant',
    eventType: 'correction.document_replaced',
    sanitizedMetadata: {
      documentType: params.documentType,
      version: newDoc.version,
      mode: params.mode,
      preservesOriginalChecksum: Boolean(params.originalChecksum),
      workingRevisionNumber: updatedRev.workingRevisionNumber,
    },
    nowIso: now,
  });

  return {
    ok: true,
    documentVersion: newDoc,
    extractionJobId,
    workingRevisionNumber: updatedRev.workingRevisionNumber,
  };
}

/**
 * Applies extraction results ONLY if the extraction job matches the currently active
 * replacement document version and working revision. Stale results are recorded in history
 * without overwriting current evidence.
 */
export function applyReplacementExtractionResult(params: {
  applicationId: string;
  ownerUserId: string;
  originalSubmissionId: string;
  documentType: string;
  documentId: string;
  extractionJobId: string;
  qualityVerdict: ReplacementDocumentVersionRecord['qualityVerdict'];
  extractedCandidates: Record<string, string>;
  correctionItemId?: string;
  nowIso?: string;
}):
  | { ok: true; applied: boolean; staleIgnored: boolean; documentVersion: ReplacementDocumentVersionRecord }
  | { ok: false; code: string; message: string } {
  const rev = ensureWorkingRevision({
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    originalSubmissionId: params.originalSubmissionId,
    nowIso: params.nowIso,
  });
  const versions = rev.replacementDocuments[params.documentType] ?? [];
  const targetIdx = versions.findIndex((v) => v.documentId === params.documentId);
  if (targetIdx < 0) {
    return { ok: false, code: 'DOCUMENT_VERSION_NOT_FOUND', message: 'Replacement document version not found.' };
  }

  const target = versions[targetIdx];
  const now = params.nowIso ?? new Date().toISOString();

  // Stale extraction guard: ignore overwriting current active evidence if version superseded or job mismatch
  if (!target.isActive || target.extractionJobId !== params.extractionJobId) {
    const historicalCopy: ReplacementDocumentVersionRecord = {
      ...target,
      processingStatus: 'superseded',
      qualityVerdict: params.qualityVerdict,
      extractedCandidates: { ...params.extractedCandidates },
    };
    const nextList = [...versions];
    nextList[targetIdx] = historicalCopy;
    bumpWorkingRevision(
      {
        ...rev,
        replacementDocuments: { ...rev.replacementDocuments, [params.documentType]: nextList },
      },
      now,
    );
    recordCorrectionEventAndNotify({
      correctionRequestId: null,
      applicationId: params.applicationId,
      recipientUserId: params.ownerUserId,
      actorUserId: params.ownerUserId,
      actorRole: 'system',
      eventType: 'correction.extraction_stale_ignored',
      sanitizedMetadata: {
        documentType: params.documentType,
        version: target.version,
        reason: !target.isActive ? 'superseded_version' : 'job_id_mismatch',
      },
      nowIso: now,
    });
    return { ok: true, applied: false, staleIgnored: true, documentVersion: historicalCopy };
  }

  const updatedDoc: ReplacementDocumentVersionRecord = {
    ...target,
    processingStatus: params.qualityVerdict === 'unreadable' ? 'needs_review' : 'completed',
    qualityVerdict: params.qualityVerdict,
    extractedCandidates: { ...params.extractedCandidates },
  };
  const nextList = [...versions];
  nextList[targetIdx] = updatedDoc;
  bumpWorkingRevision(
    {
      ...rev,
      replacementDocuments: { ...rev.replacementDocuments, [params.documentType]: nextList },
    },
    now,
  );

  if (params.correctionItemId) {
    updateCorrectionItemStatus({
      applicationId: params.applicationId,
      ownerUserId: params.ownerUserId,
      correctionItemId: params.correctionItemId,
      nextStatus: params.qualityVerdict === 'unreadable' ? 'requires_review' : 'in_progress',
      nowIso: now,
    });
  }

  recordCorrectionEventAndNotify({
    correctionRequestId: null,
    applicationId: params.applicationId,
    recipientUserId: params.ownerUserId,
    actorUserId: params.ownerUserId,
    actorRole: 'system',
    eventType: 'correction.extraction_completed',
    notificationEventType: 'document.processing_completed',
    sanitizedMetadata: {
      documentType: params.documentType,
      version: updatedDoc.version,
      qualityVerdict: updatedDoc.qualityVerdict,
      candidateCount: Object.keys(params.extractedCandidates).length,
    },
    nowIso: now,
  });

  return { ok: true, applied: true, staleIgnored: false, documentVersion: updatedDoc };
}

/**
 * Classifies newly extracted replacement candidates against original submitted values
 * and current working values without auto-overwriting confirmed applicant data.
 */
export function compareReplacementCandidates(params: {
  originalValues: Record<string, string | boolean | null | undefined>;
  workingValues: Record<string, string | boolean | null | undefined>;
  extractedCandidates: Record<string, string>;
}): ReplacementComparisonItem[] {
  const results: ReplacementComparisonItem[] = [];
  const allKeys = new Set([
    ...Object.keys(params.extractedCandidates),
  ]);

  for (const fieldKey of allKeys) {
    const orig = params.originalValues[fieldKey] != null ? String(params.originalValues[fieldKey]).trim() : null;
    const work = params.workingValues[fieldKey] != null ? String(params.workingValues[fieldKey]).trim() : null;
    const ext = params.extractedCandidates[fieldKey]?.trim() || null;

    const norm = (v: string | null) => (v ? v.toLowerCase().replace(/\s+/g, ' ').replace(/[^a-z0-9]/g, '') : '');

    let classification: ReplacementComparisonClass = 'new_candidate';
    let requiresApplicantConfirmation = true;
    let requiresStaffReview = false;
    let note = 'Extracted candidate requires explicit applicant confirmation before applying.';

    if (!ext) {
      classification = 'missing';
      requiresApplicantConfirmation = false;
      requiresStaffReview = true;
      note = 'Value was not detected in the replacement document.';
    } else if (orig === ext || work === ext) {
      classification = 'unchanged';
      requiresApplicantConfirmation = false;
      note = 'Matches the current recorded value exactly.';
    } else if (orig && norm(orig) === norm(ext)) {
      classification = 'formatting_difference';
      note = 'Only spacing or punctuation differs from the submitted value.';
    } else if (!orig && !work) {
      classification = 'new_candidate';
    } else if (
      ['full_legal_name', 'nic_number', 'date_of_birth'].includes(fieldKey) &&
      orig &&
      norm(orig) !== norm(ext)
    ) {
      classification = 'material_conflict';
      requiresStaffReview = true;
      note = 'Material identity difference detected; requires applicant confirmation and broker review.';
    } else {
      classification = 'corrected';
      note = 'Replacement document provides an updated value for review.';
    }

    results.push({
      fieldKey,
      originalSubmittedValue: orig,
      currentWorkingValue: work,
      replacementExtractedValue: ext,
      classification,
      requiresApplicantConfirmation,
      requiresStaffReview,
      note,
    });
  }

  return results;
}
