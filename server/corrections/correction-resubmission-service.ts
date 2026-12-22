import crypto from 'node:crypto';
import type {
  ApplicationSubmissionSnapshot,
  SubmissionRecord,
} from '../submission/types';
import type { ValidationContext } from '../validation/types';
import { authorizeApplicantCorrectionAccess } from './correction-authorization';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import { isActiveCorrectionStatus } from './correction-lifecycle';
import { evaluateCorrectionReadiness } from './correction-readiness-service';
import {
  acquireResubmissionLock,
  appendSubmissionVersion,
  commitResubmissionAtomicBundle,
  getPreparedResubmission,
  getResubmissionIdempotency,
  getWorkingRevisionForApp,
  listCorrectionRequestsForApp,
  listSubmissionVersionsForApp,
  releaseResubmissionLock,
  savePreparedResubmission,
} from './correction-repository';
import {
  PREPARED_RESUBMISSION_TTL_MS,
  type CorrectionRequestRecord,
  type CorrectionResubmissionRecord,
  type PreparedResubmissionAction,
} from './types';

function computeResubmissionSnapshotHash(payload: Omit<ApplicationSubmissionSnapshot, 'snapshotHash'>): string {
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

function seedOriginalVersionIfAbsent(originalSubmission: SubmissionRecord): void {
  const existing = listSubmissionVersionsForApp(
    originalSubmission.applicationId,
    originalSubmission.ownerUserId,
  );
  if (existing.length === 0) {
    appendSubmissionVersion({
      ...originalSubmission,
      parentSubmissionId: null,
      correctionRequestIds: [],
      workingRevisionId: null,
      resubmissionSummary: `Submission version ${originalSubmission.submissionSequence} — Original application`,
    });
  }
}

/**
 * Prepares a short-lived, idempotency-bound resubmission action WITHOUT committing.
 * Verifies ownership, active correction scope, working revision, validation,
 * selective confirmations, and renewed consent eligibility.
 */
export function prepareApplicationResubmission(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmission: SubmissionRecord;
  baseValidationContext: ValidationContext;
  expectedWorkingRevision: number;
  idempotencyKey: string;
  renewedConsentVersions?: Record<string, string>;
  nowMs?: number;
}):
  | { ok: true; prepared: PreparedResubmissionAction; snapshotPreviewHash: string }
  | { ok: false; code: string; message: string; blockingItemIds?: string[] } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }

  seedOriginalVersionIfAbsent(params.originalSubmission);

  const requests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const activeRequests = requests.filter((r) => isActiveCorrectionStatus(r.requestStatus));
  if (activeRequests.length === 0) {
    return {
      ok: false,
      code: 'NO_ACTIVE_CORRECTION_REQUEST',
      message: 'There is no active correction request authorized for resubmission.',
    };
  }

  const workingRev = getWorkingRevisionForApp(params.applicationId, params.authenticatedUserId);
  if (!workingRev || workingRev.status !== 'active') {
    return {
      ok: false,
      code: 'NO_WORKING_REVISION',
      message: 'No active correction working revision found.',
    };
  }
  if (workingRev.workingRevisionNumber !== params.expectedWorkingRevision) {
    return {
      ok: false,
      code: 'STALE_WORKING_REVISION',
      message: 'Working revision has changed. Please review your updates before resubmitting.',
    };
  }

  const readiness = evaluateCorrectionReadiness({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    originalSubmission: params.originalSubmission,
    baseValidationContext: params.baseValidationContext,
    renewedConsentVersions: params.renewedConsentVersions,
  });

  if (readiness.readinessState !== 'ready_for_resubmission') {
    return {
      ok: false,
      code: 'CORRECTION_NOT_READY',
      message: `Application is not ready for resubmission (current state: ${readiness.readinessState}).`,
      blockingItemIds: readiness.blockingItemIds,
    };
  }

  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Compute deterministic snapshot hash over merged original + working revision
  const mergedConfirmed: ApplicationSubmissionSnapshot['confirmedAnswers'] = {
    ...params.originalSubmission.snapshot.confirmedAnswers,
  };
  for (const [fk, val] of Object.entries(workingRev.proposedFieldValues)) {
    mergedConfirmed[fk] = {
      categoryKey: mergedConfirmed[fk]?.categoryKey ?? 'personal',
      value: val,
      origin: workingRev.proposedFieldOrigins[fk] ?? 'applicant_entered',
      isConfirmed: true,
      questionVersion: mergedConfirmed[fk]?.questionVersion ?? '1.0',
    };
  }

  const mergedDocs = [...params.originalSubmission.snapshot.activeDocuments];
  for (const [dt, list] of Object.entries(workingRev.replacementDocuments)) {
    const active = list.find((d) => d.isActive);
    if (!active) continue;
    const idx = mergedDocs.findIndex((d) => d.documentType === dt);
    const entry = {
      documentId: active.documentId,
      documentType: active.documentType,
      version: active.version,
      checksum: active.checksum,
      qualityVerdict: active.qualityVerdict,
    };
    if (idx >= 0) mergedDocs[idx] = entry;
    else mergedDocs.push(entry);
  }

  const mergedCategoryHashes: Record<string, string> = {
    ...params.originalSubmission.snapshot.categoryConfirmationHashes,
  };
  for (const [cat, info] of Object.entries(workingRev.reconfirmedCategories)) {
    mergedCategoryHashes[cat] = info.snapshotHash;
  }

  const nextSeq =
    Math.max(
      params.originalSubmission.submissionSequence,
      ...listSubmissionVersionsForApp(params.applicationId, params.authenticatedUserId).map(
        (s) => s.submissionSequence,
      ),
    ) + 1;

  const snapshotPayload: Omit<ApplicationSubmissionSnapshot, 'snapshotHash'> = {
    schemaVersion: params.originalSubmission.snapshot.schemaVersion,
    submissionId: 'pending',
    submissionSequence: nextSeq,
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    applicationRevision:
      params.originalSubmission.applicationRevision + workingRev.workingRevisionNumber,
    rulesVersion: params.originalSubmission.rulesVersion,
    consentRegistryVersion: params.originalSubmission.consentRegistryVersion,
    confirmedAnswers: mergedConfirmed,
    complianceAnswers: {
      ...params.originalSubmission.snapshot.complianceAnswers,
      ...Object.fromEntries(
        Object.entries(workingRev.proposedFieldValues).filter(([k]) =>
          ['pep_declaration', 'pep_details', 'fatca_declaration', 'crs_declaration'].includes(k),
        ),
      ),
    },
    activeDocuments: mergedDocs,
    categoryConfirmationHashes: mergedCategoryHashes,
    consentRecords: params.originalSubmission.snapshot.consentRecords,
    validationRunId: `corr-val-rev-${workingRev.workingRevisionNumber}`,
    staffReviewRouting: params.originalSubmission.snapshot.staffReviewRouting,
    submittedAt: nowIso,
  };
  const snapshotHash = computeResubmissionSnapshotHash(snapshotPayload);

  const requestVersions: Record<string, number> = {};
  for (const r of activeRequests) {
    requestVersions[r.correctionRequestId] = r.requestVersion;
  }

  const prepared: PreparedResubmissionAction = {
    preparationId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    previousSubmissionId: params.originalSubmission.submissionId,
    previousSubmissionSequence: params.originalSubmission.submissionSequence,
    workingRevisionId: workingRev.workingRevisionId,
    workingRevisionNumber: workingRev.workingRevisionNumber,
    correctionRequestIds: activeRequests.map((r) => r.correctionRequestId),
    correctionRequestVersions: requestVersions,
    snapshotHash,
    rulesVersion: params.originalSubmission.rulesVersion,
    idempotencyKey: params.idempotencyKey,
    expiresAt: new Date(nowMs + PREPARED_RESUBMISSION_TTL_MS).toISOString(),
    createdAt: nowIso,
    invalidatedAt: null,
    invalidationReason: null,
    consumedAt: null,
  };
  savePreparedResubmission(prepared);

  recordCorrectionEventAndNotify({
    correctionRequestId: activeRequests[0].correctionRequestId,
    applicationId: params.applicationId,
    recipientUserId: params.applicationOwnerUserId,
    actorUserId: params.authenticatedUserId,
    actorRole: 'applicant',
    eventType: 'correction.resubmission_prepared',
    sanitizedMetadata: {
      workingRevisionNumber: workingRev.workingRevisionNumber,
      nextSubmissionSequence: nextSeq,
      requestCount: activeRequests.length,
    },
    nowIso,
  });

  return { ok: true, prepared, snapshotPreviewHash: snapshotHash };
}

/**
 * Executes the atomic resubmission transaction.
 * - Preserves the original submitted snapshot untouched.
 * - Appends a new immutable submission version referencing parentSubmissionId.
 * - Preserves valid broker & adviser assignments for review continuity.
 * - Prevents duplicate commits via idempotency + locking + expiry + version checks.
 */
export function executeAtomicResubmission(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmission: SubmissionRecord;
  preparationId: string;
  expectedWorkingRevision: number;
  snapshotHash: string;
  idempotencyKey: string;
  explicitResubmissionAuthorization: boolean;
  acknowledgedReviewReturn: boolean;
  nowMs?: number;
  simulateRollbackAfterWrite?: boolean;
}):
  | {
      ok: true;
      idempotentReplay: boolean;
      submission: CorrectionResubmissionRecord;
      preservedAssignment: true;
    }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) return { ok: false, code: auth.code, message: auth.message };

  if (!params.explicitResubmissionAuthorization || !params.acknowledgedReviewReturn) {
    return {
      ok: false,
      code: 'EXPLICIT_AUTHORIZATION_REQUIRED',
      message: 'Explicit applicant authorization and review-return acknowledgment are required to resubmit.',
    };
  }

  // Idempotency check BEFORE lock/mutation
  const replay = getResubmissionIdempotency(
    params.authenticatedUserId,
    params.applicationId,
    params.idempotencyKey,
  );
  if (replay) {
    if (replay.snapshotHash !== params.snapshotHash) {
      return {
        ok: false,
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'This idempotency key was already used for a different resubmission snapshot.',
      };
    }
    return {
      ok: true,
      idempotentReplay: true,
      submission: replay.record,
      preservedAssignment: true,
    };
  }

  if (!acquireResubmissionLock(params.applicationId)) {
    return {
      ok: false,
      code: 'CONCURRENT_RESUBMISSION',
      message: 'Another resubmission is currently in progress for this application.',
    };
  }

  try {
    const prep = getPreparedResubmission(params.preparationId);
    if (!prep) {
      return { ok: false, code: 'PREPARATION_NOT_FOUND', message: 'Prepared resubmission action not found.' };
    }
    if (prep.ownerUserId !== params.authenticatedUserId || prep.applicationId !== params.applicationId) {
      return { ok: false, code: 'FORBIDDEN', message: 'Cross-user resubmission attempt rejected.' };
    }
    if (prep.consumedAt) {
      return { ok: false, code: 'PREPARATION_ALREADY_USED', message: 'Prepared resubmission action was already consumed.' };
    }
    if (prep.invalidatedAt) {
      return {
        ok: false,
        code: 'PREPARATION_INVALIDATED',
        message: `Prepared resubmission action was invalidated (${prep.invalidationReason ?? 'stale_state'}).`,
      };
    }
    const nowMs = params.nowMs ?? Date.now();
    if (nowMs > Date.parse(prep.expiresAt)) {
      return { ok: false, code: 'PREPARATION_EXPIRED', message: 'Prepared resubmission action has expired. Please review again.' };
    }
    if (prep.snapshotHash !== params.snapshotHash || prep.idempotencyKey !== params.idempotencyKey) {
      return { ok: false, code: 'SNAPSHOT_MISMATCH', message: 'Resubmission snapshot hash does not match prepared review.' };
    }
    if (prep.workingRevisionNumber !== params.expectedWorkingRevision) {
      return { ok: false, code: 'STALE_WORKING_REVISION', message: 'Working revision mismatch.' };
    }

    const workingRev = getWorkingRevisionForApp(params.applicationId, params.authenticatedUserId);
    if (!workingRev || workingRev.workingRevisionNumber !== params.expectedWorkingRevision) {
      return { ok: false, code: 'STALE_WORKING_REVISION', message: 'Working revision changed before commit.' };
    }

    const allRequests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
    // Detect concurrent staff changes (version bump, cancellation, or added request)
    for (const [reqId, expectedVersion] of Object.entries(prep.correctionRequestVersions)) {
      const live = allRequests.find((r) => r.correctionRequestId === reqId);
      if (!live || live.requestVersion !== expectedVersion || !isActiveCorrectionStatus(live.requestStatus)) {
        return {
          ok: false,
          code: 'CONCURRENT_STAFF_CHANGE',
          message: 'Broker staff updated or cancelled a correction request. Please refresh and review again.',
        };
      }
    }

    seedOriginalVersionIfAbsent(params.originalSubmission);
    const history = listSubmissionVersionsForApp(params.applicationId, params.authenticatedUserId);
    const nextSeq = Math.max(...history.map((h) => h.submissionSequence)) + 1;
    const nowIso = new Date(nowMs).toISOString();
    const newSubmissionId = crypto.randomUUID();

    const updatedRequests: CorrectionRequestRecord[] = allRequests.map((r) =>
      prep.correctionRequestIds.includes(r.correctionRequestId)
        ? {
            ...r,
            requestStatus: 'resubmitted' as const,
            correctionItems: r.correctionItems.map((i) => ({
              ...i,
              itemStatus: i.itemStatus === 'cancelled' ? ('cancelled' as const) : ('resubmitted' as const),
              updatedAt: nowIso,
            })),
            updatedAt: nowIso,
          }
        : r,
    );

    const newSnapshot: ApplicationSubmissionSnapshot = {
      ...params.originalSubmission.snapshot,
      submissionId: newSubmissionId,
      submissionSequence: nextSeq,
      applicationRevision:
        params.originalSubmission.applicationRevision + workingRev.workingRevisionNumber,
      confirmedAnswers: {
        ...params.originalSubmission.snapshot.confirmedAnswers,
        ...Object.fromEntries(
          Object.entries(workingRev.proposedFieldValues).map(([fk, val]) => [
            fk,
            {
              categoryKey:
                params.originalSubmission.snapshot.confirmedAnswers[fk]?.categoryKey ?? 'personal',
              value: val,
              origin: workingRev.proposedFieldOrigins[fk] ?? 'applicant_entered',
              isConfirmed: true,
              questionVersion:
                params.originalSubmission.snapshot.confirmedAnswers[fk]?.questionVersion ?? '1.0',
            },
          ]),
        ),
      },
      activeDocuments: [
        ...params.originalSubmission.snapshot.activeDocuments.filter(
          (d) => !workingRev.replacementDocuments[d.documentType]?.some((v) => v.isActive),
        ),
        ...Object.values(workingRev.replacementDocuments)
          .map((list) => list.find((v) => v.isActive))
          .filter((v): v is NonNullable<typeof v> => Boolean(v))
          .map((v) => ({
            documentId: v.documentId,
            documentType: v.documentType,
            version: v.version,
            checksum: v.checksum,
            qualityVerdict: v.qualityVerdict,
          })),
      ],
      categoryConfirmationHashes: {
        ...params.originalSubmission.snapshot.categoryConfirmationHashes,
        ...Object.fromEntries(
          Object.entries(workingRev.reconfirmedCategories).map(([c, info]) => [c, info.snapshotHash]),
        ),
      },
      snapshotHash: params.snapshotHash,
      submittedAt: nowIso,
    };

    const changedKeys = Object.keys(workingRev.proposedFieldValues);
    const replacedTypes = Object.keys(workingRev.replacementDocuments);
    const summaryLabel = `Submission version ${nextSeq} — ${
      [
        changedKeys.length > 0 ? `${changedKeys.length} field update(s)` : null,
        replacedTypes.length > 0 ? `${replacedTypes.length} replacement document(s)` : null,
        workingRev.clarifications.length > 0
          ? `${workingRev.clarifications.length} clarification(s)`
          : null,
      ]
        .filter(Boolean)
        .join(', ') || 'Requested corrections'
    }`;

    const newSubmission: CorrectionResubmissionRecord = {
      submissionId: newSubmissionId,
      parentSubmissionId: params.originalSubmission.submissionId,
      submissionSequence: nextSeq,
      submissionReference: `${params.originalSubmission.submissionReference}-R${nextSeq}`,
      applicationId: params.applicationId,
      ownerUserId: params.authenticatedUserId,
      applicationRevision: newSnapshot.applicationRevision,
      rulesVersion: params.originalSubmission.rulesVersion,
      consentRegistryVersion: params.originalSubmission.consentRegistryVersion,
      submissionStatus: 'under_review',
      snapshot: newSnapshot,
      snapshotHash: params.snapshotHash,
      idempotencyKey: params.idempotencyKey,
      brokerSummary: params.originalSubmission.brokerSummary, // Review continuity preserved
      externalCdsStatus: 'not_submitted_external_api_unavailable',
      correctionRequestIds: prep.correctionRequestIds,
      workingRevisionId: workingRev.workingRevisionId,
      resubmissionSummary: summaryLabel,
      submittedAt: nowIso,
    };

    const commit = commitResubmissionAtomicBundle({
      newSubmission,
      updatedRequests,
      updatedWorkingRevision: {
        ...workingRev,
        status: 'resubmitted',
        updatedAt: nowIso,
      },
      preparationId: prep.preparationId,
      idempotencyKey: params.idempotencyKey,
      auditEvent: {
        correctionRequestId: prep.correctionRequestIds[0] ?? null,
        applicationId: params.applicationId,
        actorUserId: params.authenticatedUserId,
        actorRole: 'applicant',
        eventType: 'correction.resubmitted',
        sanitizedMetadata: {
          parentSubmissionId: params.originalSubmission.submissionId,
          newSubmissionSequence: nextSeq,
          changedFieldCount: changedKeys.length,
          replacedDocCount: replacedTypes.length,
          preservedAssignment: true,
        },
        timestamp: nowIso,
      },
      simulateFailureAfterWrite: params.simulateRollbackAfterWrite,
    });

    if (!commit.committed) {
      return {
        ok: false,
        code: 'ATOMIC_TRANSACTION_FAILED',
        message: 'Resubmission failed and was safely rolled back. Your saved working changes remain intact.',
      };
    }

    recordCorrectionEventAndNotify({
      correctionRequestId: prep.correctionRequestIds[0] ?? null,
      applicationId: params.applicationId,
      recipientUserId: params.applicationOwnerUserId,
      actorUserId: params.authenticatedUserId,
      actorRole: 'system',
      eventType: 'correction.resubmitted',
      notificationEventType: 'correction.resubmitted',
      sanitizedMetadata: {
        submissionSequence: nextSeq,
        submissionReference: newSubmission.submissionReference,
      },
      nowIso,
    });

    return {
      ok: true,
      idempotentReplay: false,
      submission: newSubmission,
      preservedAssignment: true,
    };
  } finally {
    releaseResubmissionLock(params.applicationId);
  }
}
