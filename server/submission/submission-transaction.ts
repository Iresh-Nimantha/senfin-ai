import crypto from 'node:crypto';
import { getConsentStatusSummary } from '../consent/consent-service';
import { CONSENT_REGISTRY_VERSION } from '../consent/types';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../validation/confirmation-validator';
import type { ValidationContext } from '../validation/types';
import { canTransitionApplicationStatus } from './application-status-service';
import { resolveBrokerHandoverSummary, type ExistingBrokerAssignment } from './broker-handover-service';
import { authorizeApplicantMutation } from './submission-authorization';
import { buildBrokerHandoverOutboxEvent } from './submission-event-service';
import { evaluateSubmissionIdempotency } from './submission-idempotency';
import { evaluateSubmissionReadiness } from './submission-readiness-service';
import { buildSubmissionReceiptFromRecord } from './submission-receipt-service';
import { generateSubmissionReference } from './submission-reference-service';
import {
  acquireAppSubmissionLock,
  appendAuditEvent,
  getExistingReferences,
  getIdempotencyEntry,
  getNextSubmissionSequence,
  getPreparedSubmissionAction,
  getSubmissionById,
  getSubmissionForApplication,
  persistSubmissionAtomicBundle,
  releaseAppSubmissionLock,
} from './submission-repository';
import { buildApplicationSubmissionSnapshot } from './submission-snapshot';
import type { SubmissionReceipt, SubmissionRecord } from './types';

export type CommitSubmissionErrorCode =
  | 'FORBIDDEN'
  | 'EXPLICIT_AUTHORIZATION_REQUIRED'
  | 'PREPARATION_NOT_FOUND'
  | 'PREPARATION_INVALIDATED'
  | 'PREPARATION_EXPIRED'
  | 'STALE_REVISION'
  | 'SNAPSHOT_MISMATCH'
  | 'RULES_VERSION_CHANGED'
  | 'IDEMPOTENCY_CONFLICT'
  | 'DUPLICATE_SUBMISSION'
  | 'CONCURRENT_SUBMISSION'
  | 'NOT_READY_FOR_SUBMISSION'
  | 'STATUS_TRANSITION_DENIED'
  | 'TRANSACTION_ROLLED_BACK';

/**
 * Executes the single authoritative atomic submission transaction.
 * Locks the application, re-verifies every prerequisite at commit time,
 * writes snapshot + receipt + status transition + audit + handover outbox atomically,
 * and rolls back cleanly on any failure.
 */
export function executeAtomicSubmissionTransaction(params: {
  context: ValidationContext;
  authenticatedUserId: string;
  applicantDisplayName: string;
  preparationId: string;
  expectedRevision: number;
  snapshotHash: string;
  idempotencyKey: string;
  explicitSubmissionAuthorization: boolean;
  acknowledgedReviewTerms: boolean;
  existingBrokerAssignment?: ExistingBrokerAssignment | null;
  liveProductionMode?: boolean;
  nowMs?: number;
  simulateRollbackAfterWrite?: boolean;
}):
  | {
      ok: true;
      record: SubmissionRecord;
      receipt: SubmissionReceipt;
      idempotentReplay: boolean;
    }
  | { ok: false; code: CommitSubmissionErrorCode; message: string } {
  const now = params.nowMs ?? Date.now();
  const nowIso = new Date(now).toISOString();

  if (!params.explicitSubmissionAuthorization || !params.acknowledgedReviewTerms) {
    return {
      ok: false,
      code: 'EXPLICIT_AUTHORIZATION_REQUIRED',
      message: 'Explicit applicant authorization and acknowledgment are required before submitting.',
    };
  }

  // Ownership check before acquiring lock
  if (params.authenticatedUserId !== params.context.ownerUserId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Cross-user submission attempt denied.',
    };
  }

  // Check idempotency BEFORE locking/rejecting duplicate so replays always return original receipt
  const existingIdem = getIdempotencyEntry(
    params.authenticatedUserId,
    params.context.applicationId,
    params.idempotencyKey,
  );
  const idemDecision = evaluateSubmissionIdempotency({
    existing: existingIdem,
    ownerUserId: params.authenticatedUserId,
    applicationId: params.context.applicationId,
    snapshotHash: params.snapshotHash,
  });
  if (idemDecision.action === 'conflict') {
    return { ok: false, code: 'IDEMPOTENCY_CONFLICT', message: idemDecision.message };
  }
  if (idemDecision.action === 'replay') {
    const original = getSubmissionById(idemDecision.submissionId, params.authenticatedUserId);
    if (original) {
      appendAuditEvent({
        actorUserId: params.authenticatedUserId,
        applicationId: params.context.applicationId,
        eventType: 'submission_duplicate_recovered',
        entityRef: original.submissionId,
        timestamp: nowIso,
        metadata: { submissionReference: original.submissionReference },
      });
      return {
        ok: true,
        record: original,
        receipt: buildSubmissionReceiptFromRecord({
          record: original,
          applicantDisplayName: params.applicantDisplayName,
        }),
        idempotentReplay: true,
      };
    }
  }

  if (!acquireAppSubmissionLock(params.context.applicationId)) {
    return {
      ok: false,
      code: 'CONCURRENT_SUBMISSION',
      message: 'Another submission attempt is currently in progress for this application.',
    };
  }

  try {
    const alreadySubmitted = getSubmissionForApplication(
      params.context.applicationId,
      params.authenticatedUserId,
    );
    if (alreadySubmitted) {
      return {
        ok: false,
        code: 'DUPLICATE_SUBMISSION',
        message: 'This application has already been submitted.',
      };
    }

    const auth = authorizeApplicantMutation({
      authenticatedUserId: params.authenticatedUserId,
      applicationOwnerUserId: params.context.ownerUserId,
      applicationStatus: params.context.applicationStatus,
      hasCommittedSubmission: false,
    });
    if (!auth.allowed) {
      return { ok: false, code: 'STATUS_TRANSITION_DENIED', message: auth.message };
    }

    const prep = getPreparedSubmissionAction(params.preparationId);
    if (!prep) {
      return {
        ok: false,
        code: 'PREPARATION_NOT_FOUND',
        message: 'Prepared submission action was not found.',
      };
    }
    if (
      prep.ownerUserId !== params.authenticatedUserId ||
      prep.applicationId !== params.context.applicationId
    ) {
      return {
        ok: false,
        code: 'FORBIDDEN',
        message: 'Prepared submission belongs to another user or application.',
      };
    }
    if (prep.invalidatedAt) {
      return {
        ok: false,
        code: 'PREPARATION_INVALIDATED',
        message: 'Prepared submission was invalidated by a subsequent change. Please review again.',
      };
    }
    if (now > Date.parse(prep.expiresAt)) {
      return {
        ok: false,
        code: 'PREPARATION_EXPIRED',
        message: 'Prepared submission action expired. Please re-confirm and prepare again.',
      };
    }
    if (
      prep.expectedRevision !== params.expectedRevision ||
      params.expectedRevision !== params.context.applicationRevision
    ) {
      return {
        ok: false,
        code: 'STALE_REVISION',
        message: 'Application revision changed since submission was prepared.',
      };
    }
    if (prep.rulesVersion !== params.context.rulesVersion) {
      return {
        ok: false,
        code: 'RULES_VERSION_CHANGED',
        message: 'Validation ruleset changed since submission was prepared.',
      };
    }
    if (prep.snapshotHash !== params.snapshotHash) {
      return {
        ok: false,
        code: 'SNAPSHOT_MISMATCH',
        message: 'Submitted snapshot hash does not match the prepared server snapshot.',
      };
    }

    // Re-verify active document versions match what was prepared
    const currentDocs = new Map<string, number>();
    for (const d of params.context.documents) {
      if (!d.isReplaced) currentDocs.set(d.documentId, d.version);
    }
    for (const [docId, ver] of Object.entries(prep.documentVersions)) {
      if (currentDocs.get(docId) !== ver) {
        return {
          ok: false,
          code: 'STALE_REVISION',
          message: 'Supporting document versions changed after submission preparation.',
        };
      }
    }

    // Re-verify category confirmation hashes
    const categoryHashes: Record<string, string> = {};
    for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
      const rec = params.context.confirmations[cat];
      if (!rec || !rec.confirmed || rec.isInvalidated || !rec.snapshotHash) {
        return {
          ok: false,
          code: 'NOT_READY_FOR_SUBMISSION',
          message: `Category '${cat}' confirmation is missing or invalidated.`,
        };
      }
      if (prep.categoryHashes[cat] && prep.categoryHashes[cat] !== rec.snapshotHash) {
        return {
          ok: false,
          code: 'SNAPSHOT_MISMATCH',
          message: `Category '${cat}' hash changed after submission preparation.`,
        };
      }
      categoryHashes[cat] = rec.snapshotHash;
    }

    // Verify readiness and consents fresh at commit time
    const fieldValues: Record<string, string | boolean | null> = {};
    for (const [k, v] of Object.entries(params.context.fields)) {
      fieldValues[k] = Array.isArray(v.value) ? v.value.join(', ') : v.value;
    }
    const brokerSummaryInit = resolveBrokerHandoverSummary({
      existingAssignment: params.existingBrokerAssignment,
      staffReviewFlags: [],
    });
    const provisional = buildApplicationSubmissionSnapshot({
      submissionId: 'provisional',
      submissionSequence: 0,
      context: params.context,
      categoryConfirmationHashes: categoryHashes,
      consentRecords: [],
      consentRegistryVersion: CONSENT_REGISTRY_VERSION,
      validationRunId: 'pending',
      brokerSummary: brokerSummaryInit,
      submittedAt: nowIso,
    });

    const { readiness, validationRun } = evaluateSubmissionReadiness({
      context: params.context,
      currentApplicationSnapshotHash: provisional.snapshotHash,
      liveProductionMode: params.liveProductionMode,
    });
    if (readiness.readinessState !== 'ready_for_submission') {
      return {
        ok: false,
        code: 'NOT_READY_FOR_SUBMISSION',
        message: `Final commit check failed with readiness state '${readiness.readinessState}'.`,
      };
    }

    // Transition status policy check (applicant can only go ready_for_review -> submitted)
    if (
      !canTransitionApplicationStatus({
        from: 'ready_for_review',
        to: 'submitted',
        actor: 'applicant',
      })
    ) {
      return {
        ok: false,
        code: 'STATUS_TRANSITION_DENIED',
        message: 'Status transition to submitted is not permitted.',
      };
    }

    const consentSummary = getConsentStatusSummary({
      applicationId: params.context.applicationId,
      ownerUserId: params.authenticatedUserId,
      fieldValues,
      currentApplicationSnapshotHash: provisional.snapshotHash,
      liveProductionMode: params.liveProductionMode,
    });

    const finalBrokerSummary = resolveBrokerHandoverSummary({
      existingAssignment: params.existingBrokerAssignment,
      staffReviewFlags: readiness.staffReviewRequirements,
    });

    const submissionId = crypto.randomUUID();
    const submissionSequence = getNextSubmissionSequence();
    const submissionReference = generateSubmissionReference(getExistingReferences());

    const snapshot = buildApplicationSubmissionSnapshot({
      submissionId,
      submissionSequence,
      context: params.context,
      categoryConfirmationHashes: categoryHashes,
      consentRecords: consentSummary.requirements
        .map((r) => r.currentRecord)
        .filter((r): r is NonNullable<typeof r> => r !== null),
      consentRegistryVersion: CONSENT_REGISTRY_VERSION,
      validationRunId: validationRun.runId,
      brokerSummary: finalBrokerSummary,
      submittedAt: nowIso,
    });

    if (snapshot.snapshotHash !== prep.snapshotHash) {
      return {
        ok: false,
        code: 'SNAPSHOT_MISMATCH',
        message: 'Final commit snapshot hash diverged from prepared snapshot.',
      };
    }

    const record: SubmissionRecord = {
      submissionId,
      submissionSequence,
      submissionReference,
      applicationId: params.context.applicationId,
      ownerUserId: params.authenticatedUserId,
      applicationRevision: params.context.applicationRevision,
      rulesVersion: params.context.rulesVersion,
      consentRegistryVersion: CONSENT_REGISTRY_VERSION,
      submissionStatus: 'submitted',
      snapshot,
      snapshotHash: snapshot.snapshotHash,
      idempotencyKey: params.idempotencyKey,
      brokerSummary: finalBrokerSummary,
      externalCdsStatus: 'not_submitted_external_api_unavailable',
      submittedAt: nowIso,
    };

    const outboxEvent = buildBrokerHandoverOutboxEvent({
      submissionId,
      submissionReference,
      applicationId: params.context.applicationId,
      ownerUserId: params.authenticatedUserId,
      brokerSummary: finalBrokerSummary,
      nowIso,
    });

    const commitRes = persistSubmissionAtomicBundle({
      record,
      outboxEvent,
      preparationId: prep.preparationId,
      idempotencyEntry: {
        ownerUserId: params.authenticatedUserId,
        applicationId: params.context.applicationId,
        idempotencyKey: params.idempotencyKey,
        snapshotHash: snapshot.snapshotHash,
        submissionId,
        createdAt: nowIso,
      },
      auditEvents: [
        {
          eventId: crypto.randomUUID(),
          actorUserId: params.authenticatedUserId,
          applicationId: params.context.applicationId,
          eventType: 'submission_committed',
          entityRef: submissionId,
          timestamp: nowIso,
          metadata: {
            submissionReference,
            applicationRevision: record.applicationRevision,
            snapshotHashPrefix: snapshot.snapshotHash.slice(0, 12),
          },
        },
        {
          eventId: crypto.randomUUID(),
          actorUserId: params.authenticatedUserId,
          applicationId: params.context.applicationId,
          eventType: 'application_status_transitioned',
          entityRef: params.context.applicationId,
          timestamp: nowIso,
          metadata: { fromStatus: params.context.applicationStatus, toStatus: 'submitted' },
        },
        {
          eventId: crypto.randomUUID(),
          actorUserId: params.authenticatedUserId,
          applicationId: params.context.applicationId,
          eventType: 'broker_handover_created',
          entityRef: outboxEvent.eventId,
          timestamp: nowIso,
          metadata: { reviewQueue: finalBrokerSummary.reviewQueue },
        },
      ],
      simulateRollbackAfterWrite: params.simulateRollbackAfterWrite,
    });

    if (!commitRes.committed) {
      appendAuditEvent({
        actorUserId: params.authenticatedUserId,
        applicationId: params.context.applicationId,
        eventType: 'submission_rejected',
        entityRef: params.preparationId,
        timestamp: nowIso,
        metadata: { reason: 'TRANSACTION_ROLLED_BACK' },
      });
      return {
        ok: false,
        code: 'TRANSACTION_ROLLED_BACK',
        message: 'Submission transaction failed and was rolled back cleanly. No record was committed.',
      };
    }

    return {
      ok: true,
      record,
      receipt: buildSubmissionReceiptFromRecord({
        record,
        applicantDisplayName: params.applicantDisplayName,
      }),
      idempotentReplay: false,
    };
  } finally {
    releaseAppSubmissionLock(params.context.applicationId);
  }
}
