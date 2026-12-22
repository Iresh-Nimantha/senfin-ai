import crypto from 'node:crypto';
import { getConsentStatusSummary } from '../consent/consent-service';
import { CONSENT_REGISTRY_VERSION } from '../consent/types';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../validation/confirmation-validator';
import type { ValidationContext } from '../validation/types';
import { resolveBrokerHandoverSummary, type ExistingBrokerAssignment } from './broker-handover-service';
import { authorizeApplicantMutation } from './submission-authorization';
import { evaluateSubmissionReadiness } from './submission-readiness-service';
import {
  appendAuditEvent,
  hasAnySubmissionForApplication,
  savePreparedSubmissionAction,
} from './submission-repository';
import { buildApplicationSubmissionSnapshot } from './submission-snapshot';
import { PREPARED_SUBMISSION_TTL_MS, type PreparedSubmissionAction } from './types';

/**
 * Prepares a short-lived, cryptographically bound submission action.
 * Does NOT transition the application to `submitted`.
 */
export function prepareApplicationSubmission(params: {
  context: ValidationContext;
  authenticatedUserId: string;
  expectedRevision: number;
  idempotencyKey: string;
  existingBrokerAssignment?: ExistingBrokerAssignment | null;
  liveProductionMode?: boolean;
  nowMs?: number;
}):
  | {
      ok: true;
      prepared: PreparedSubmissionAction;
      snapshotHash: string;
      readinessState: string;
    }
  | {
      ok: false;
      code:
        | 'FORBIDDEN'
        | 'APPLICATION_LOCKED_POST_SUBMISSION'
        | 'STALE_REVISION'
        | 'NOT_READY_FOR_SUBMISSION'
        | 'CONSENT_REQUIRED'
        | 'LEGAL_TEXT_PENDING_APPROVAL';
      message: string;
      details?: string[];
    } {
  const auth = authorizeApplicantMutation({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.context.ownerUserId,
    applicationStatus: params.context.applicationStatus,
    hasCommittedSubmission: hasAnySubmissionForApplication(params.context.applicationId),
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  if (params.expectedRevision !== params.context.applicationRevision) {
    return {
      ok: false,
      code: 'STALE_REVISION',
      message: 'Application revision changed. Refresh final review before preparing submission.',
    };
  }

  const categoryHashes: Record<string, string> = {};
  for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
    const rec = params.context.confirmations[cat];
    if (rec?.confirmed && !rec.isInvalidated && rec.snapshotHash) {
      categoryHashes[cat] = rec.snapshotHash;
    }
  }

  const provisionalId = crypto.randomUUID();
  const brokerSummary = resolveBrokerHandoverSummary({
    existingAssignment: params.existingBrokerAssignment,
    staffReviewFlags: [],
  });
  const now = params.nowMs ?? Date.now();
  const nowIso = new Date(now).toISOString();

  // Compute deterministic application snapshot hash first so consent bindings can be verified
  const provisionalSnap = buildApplicationSubmissionSnapshot({
    submissionId: provisionalId,
    submissionSequence: 0,
    context: params.context,
    categoryConfirmationHashes: categoryHashes,
    consentRecords: [],
    consentRegistryVersion: CONSENT_REGISTRY_VERSION,
    validationRunId: 'pending',
    brokerSummary,
    submittedAt: nowIso,
  });

  const { readiness, validationRun } = evaluateSubmissionReadiness({
    context: params.context,
    currentApplicationSnapshotHash: provisionalSnap.snapshotHash,
    liveProductionMode: params.liveProductionMode,
  });

  if (readiness.readinessState === 'ready_for_consent') {
    return {
      ok: false,
      code: 'CONSENT_REQUIRED',
      message: 'All mandatory agreements must be explicitly accepted before preparing submission.',
      details: readiness.requiredConsents,
    };
  }
  if (params.liveProductionMode && readiness.blockingIssues.length === 0) {
    const fieldValues: Record<string, string | boolean | null> = {};
    for (const [k, v] of Object.entries(params.context.fields)) {
      fieldValues[k] = Array.isArray(v.value) ? v.value.join(', ') : v.value;
    }
    const cs = getConsentStatusSummary({
      applicationId: params.context.applicationId,
      ownerUserId: params.context.ownerUserId,
      fieldValues,
      currentApplicationSnapshotHash: provisionalSnap.snapshotHash,
      liveProductionMode: true,
    });
    if (cs.hasPendingLegalApprovals) {
      return {
        ok: false,
        code: 'LEGAL_TEXT_PENDING_APPROVAL',
        message: 'Official approved legal text is pending compliance sign-off.',
      };
    }
  }
  if (readiness.readinessState !== 'ready_for_submission') {
    return {
      ok: false,
      code: 'NOT_READY_FOR_SUBMISSION',
      message: `Application cannot be prepared while in state '${readiness.readinessState}'.`,
      details: [
        ...readiness.blockingIssues.map((i) => i.technicalReasonCode),
        ...readiness.requiredConfirmations.map((c) => `unconfirmed:${c}`),
      ],
    };
  }

  const fieldValues: Record<string, string | boolean | null> = {};
  for (const [k, v] of Object.entries(params.context.fields)) {
    fieldValues[k] = Array.isArray(v.value) ? v.value.join(', ') : v.value;
  }
  const consentSummary = getConsentStatusSummary({
    applicationId: params.context.applicationId,
    ownerUserId: params.context.ownerUserId,
    fieldValues,
    currentApplicationSnapshotHash: provisionalSnap.snapshotHash,
    liveProductionMode: params.liveProductionMode,
  });

  const consentVersions: Record<string, string> = {};
  for (const req of consentSummary.requirements) {
    if (req.currentRecord?.status === 'active') {
      consentVersions[req.definition.consentKey] = req.currentRecord.textVersion;
    }
  }

  const documentVersions: Record<string, number> = {};
  for (const doc of params.context.documents) {
    if (!doc.isReplaced) {
      documentVersions[doc.documentId] = doc.version;
    }
  }

  const finalBrokerSummary = resolveBrokerHandoverSummary({
    existingAssignment: params.existingBrokerAssignment,
    staffReviewFlags: readiness.staffReviewRequirements,
  });

  const finalSnap = buildApplicationSubmissionSnapshot({
    submissionId: provisionalId,
    submissionSequence: 0,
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

  const prepared: PreparedSubmissionAction = {
    preparationId: crypto.randomUUID(),
    applicationId: params.context.applicationId,
    ownerUserId: params.context.ownerUserId,
    expectedRevision: params.context.applicationRevision,
    snapshotHash: finalSnap.snapshotHash,
    rulesVersion: params.context.rulesVersion,
    consentVersions,
    categoryHashes,
    documentVersions,
    idempotencyKey: params.idempotencyKey,
    expiresAt: new Date(now + PREPARED_SUBMISSION_TTL_MS).toISOString(),
    createdAt: nowIso,
    invalidatedAt: null,
    invalidationReason: null,
    consumedAt: null,
  };

  savePreparedSubmissionAction(prepared);

  appendAuditEvent({
    actorUserId: params.authenticatedUserId,
    applicationId: params.context.applicationId,
    eventType: 'submission_prepared',
    entityRef: prepared.preparationId,
    timestamp: nowIso,
    metadata: {
      expectedRevision: prepared.expectedRevision,
      rulesVersion: prepared.rulesVersion,
      snapshotHashPrefix: prepared.snapshotHash.slice(0, 12),
    },
  });

  return {
    ok: true,
    prepared,
    snapshotHash: finalSnap.snapshotHash,
    readinessState: readiness.readinessState,
  };
}
