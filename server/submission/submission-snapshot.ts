import crypto from 'node:crypto';
import type { ConsentAcceptanceRecord } from '../consent/types';
import type { ValidationContext } from '../validation/types';
import {
  SUBMISSION_SNAPSHOT_SCHEMA_VERSION,
  type ApplicationSubmissionSnapshot,
  type BrokerSummary,
} from './types';

function canonicalSort(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSort);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      out[k] = canonicalSort((value as Record<string, unknown>)[k]);
    }
    return out;
  }
  return value;
}

/**
 * Generates an immutable, deterministic, server-side ApplicationSubmissionSnapshot
 * and its SHA-256 integrity hash. Excludes volatile timestamps and raw file bytes.
 * Preserves exact string values (including leading zeros).
 */
export function buildApplicationSubmissionSnapshot(params: {
  submissionId: string;
  submissionSequence: number;
  context: ValidationContext;
  categoryConfirmationHashes: Record<string, string>;
  consentRecords: readonly ConsentAcceptanceRecord[];
  consentRegistryVersion: string;
  validationRunId: string;
  brokerSummary: BrokerSummary;
  submittedAt: string;
}): ApplicationSubmissionSnapshot {
  const confirmedAnswers: ApplicationSubmissionSnapshot['confirmedAnswers'] = {};
  const complianceAnswers: Record<string, string | boolean | null> = {};

  for (const key of Object.keys(params.context.fields).sort()) {
    const f = params.context.fields[key]!;
    const scalarVal = Array.isArray(f.value) ? f.value.join(', ') : f.value;
    if (f.categoryKey === 'compliance') {
      complianceAnswers[key] = scalarVal;
    }
    confirmedAnswers[key] = {
      categoryKey: f.categoryKey,
      value: scalarVal,
      origin: f.origin,
      isConfirmed: f.isConfirmed,
      questionVersion: params.context.rulesVersion,
    };
  }

  const activeDocuments = [...params.context.documents]
    .filter((d) => !d.isReplaced)
    .sort((a, b) => a.documentType.localeCompare(b.documentType) || a.version - b.version)
    .map((d) => ({
      documentId: d.documentId,
      documentType: d.documentType,
      version: d.version,
      checksum: crypto
        .createHash('sha256')
        .update(`${d.documentId}:${d.documentType}:v${d.version}`, 'utf8')
        .digest('hex'),
      qualityVerdict: d.qualityVerdict,
    }));

  const sortedConfirmations: Record<string, string> = {};
  for (const k of Object.keys(params.categoryConfirmationHashes).sort()) {
    sortedConfirmations[k] = params.categoryConfirmationHashes[k]!;
  }

  const consentRecords = [...params.consentRecords]
    .filter((r) => r.status === 'active')
    .sort((a, b) => a.consentKey.localeCompare(b.consentKey))
    .map((r) => ({
      consentKey: r.consentKey,
      accepted: r.accepted,
      textVersion: r.textVersion,
      contentHash: r.contentHash,
      language: r.language,
      acceptanceMethod: r.acceptanceMethod,
    }));

  const hashPayload = canonicalSort({
    schemaVersion: SUBMISSION_SNAPSHOT_SCHEMA_VERSION,
    applicationId: params.context.applicationId,
    applicationRevision: params.context.applicationRevision,
    rulesVersion: params.context.rulesVersion,
    consentRegistryVersion: params.consentRegistryVersion,
    confirmedAnswers,
    complianceAnswers,
    activeDocuments,
    categoryConfirmationHashes: sortedConfirmations,
    consentRecords,
    staffReviewRouting: {
      reviewQueue: params.brokerSummary.reviewQueue,
      staffReviewFlags: [...params.brokerSummary.staffReviewFlags].sort(),
    },
  });

  const snapshotHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(hashPayload), 'utf8')
    .digest('hex');

  return {
    schemaVersion: SUBMISSION_SNAPSHOT_SCHEMA_VERSION,
    submissionId: params.submissionId,
    submissionSequence: params.submissionSequence,
    applicationId: params.context.applicationId,
    ownerUserId: params.context.ownerUserId,
    applicationRevision: params.context.applicationRevision,
    rulesVersion: params.context.rulesVersion,
    consentRegistryVersion: params.consentRegistryVersion,
    confirmedAnswers,
    complianceAnswers,
    activeDocuments,
    categoryConfirmationHashes: sortedConfirmations,
    consentRecords,
    validationRunId: params.validationRunId,
    staffReviewRouting: {
      reviewQueue: params.brokerSummary.reviewQueue,
      staffReviewFlags: [...params.brokerSummary.staffReviewFlags].sort(),
    },
    snapshotHash,
    submittedAt: params.submittedAt,
  };
}
