import crypto from 'node:crypto';
import { isActiveCorrectionStatus } from './correction-lifecycle';
import {
  getWorkingRevisionForApp,
  listCorrectionRequestsForApp,
  saveWorkingRevision,
} from './correction-repository';
import type { CorrectionRequestRecord, CorrectionWorkingRevisionRecord } from './types';

/**
 * Retrieves or initializes the isolated correction working revision for an application.
 * Original submitted snapshots are NEVER mutated when creating or updating a working revision.
 */
export function ensureWorkingRevision(params: {
  applicationId: string;
  ownerUserId: string;
  originalSubmissionId: string;
  requests?: readonly CorrectionRequestRecord[];
  nowIso?: string;
}): CorrectionWorkingRevisionRecord {
  const existing = getWorkingRevisionForApp(params.applicationId, params.ownerUserId);
  const requests = (
    params.requests ?? listCorrectionRequestsForApp(params.applicationId, params.ownerUserId)
  ).filter((r) => isActiveCorrectionStatus(r.requestStatus));

  const requestIds = requests.map((r) => r.correctionRequestId);
  const requestVersions: Record<string, number> = {};
  for (const r of requests) {
    requestVersions[r.correctionRequestId] = r.requestVersion;
  }

  const now = params.nowIso ?? new Date().toISOString();

  if (existing && existing.status === 'active' && existing.originalSubmissionId === params.originalSubmissionId) {
    const mergedIds = [...new Set([...existing.correctionRequestIds, ...requestIds])];
    const updated: CorrectionWorkingRevisionRecord = {
      ...existing,
      correctionRequestIds: mergedIds,
      correctionRequestVersions: { ...existing.correctionRequestVersions, ...requestVersions },
      updatedAt: now,
    };
    saveWorkingRevision(updated);
    return updated;
  }

  const nextNumber = existing ? existing.workingRevisionNumber + 1 : 1;
  const fresh: CorrectionWorkingRevisionRecord = {
    workingRevisionId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    originalSubmissionId: params.originalSubmissionId,
    correctionRequestIds: requestIds,
    correctionRequestVersions: requestVersions,
    workingRevisionNumber: nextNumber,
    status: 'active',
    proposedFieldValues: {},
    proposedFieldOrigins: {},
    confirmedProposedFields: [],
    replacementDocuments: {},
    additionalDocumentIds: [],
    clarifications: [],
    reconfirmedCategories: {},
    invalidatedCategories: {},
    createdAt: now,
    updatedAt: now,
  };
  saveWorkingRevision(fresh);
  return fresh;
}

export function bumpWorkingRevision(
  rev: CorrectionWorkingRevisionRecord,
  nowIso?: string,
): CorrectionWorkingRevisionRecord {
  const next: CorrectionWorkingRevisionRecord = {
    ...rev,
    workingRevisionNumber: rev.workingRevisionNumber + 1,
    updatedAt: nowIso ?? new Date().toISOString(),
  };
  saveWorkingRevision(next);
  return next;
}
