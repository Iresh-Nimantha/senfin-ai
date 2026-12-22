import crypto from 'node:crypto';
import type {
  CorrectionAuditEvent,
  CorrectionRequestRecord,
  CorrectionResubmissionRecord,
  CorrectionWorkingRevisionRecord,
  PreparedResubmissionAction,
  SubmissionVersionHistoryEntry,
} from './types';

const requestsByApp = new Map<string, CorrectionRequestRecord[]>();
const workingRevisionByApp = new Map<string, CorrectionWorkingRevisionRecord>();
const preparedResubmissionsById = new Map<string, PreparedResubmissionAction>();
const resubmissionHistoryByApp = new Map<string, CorrectionResubmissionRecord[]>();
const resubmissionIdempotency = new Map<
  string,
  { snapshotHash: string; submissionId: string; record: CorrectionResubmissionRecord }
>();
const auditEventsByApp = new Map<string, CorrectionAuditEvent[]>();
const activeResubmissionLocks = new Set<string>();

function idemKey(ownerUserId: string, applicationId: string, key: string): string {
  return `${ownerUserId}:${applicationId}:${key}`;
}

export function acquireResubmissionLock(applicationId: string): boolean {
  if (activeResubmissionLocks.has(applicationId)) return false;
  activeResubmissionLocks.add(applicationId);
  return true;
}

export function releaseResubmissionLock(applicationId: string): void {
  activeResubmissionLocks.delete(applicationId);
}

export function saveCorrectionRequest(record: CorrectionRequestRecord): void {
  const existing = requestsByApp.get(record.applicationId) ?? [];
  const idx = existing.findIndex((r) => r.correctionRequestId === record.correctionRequestId);
  if (idx >= 0) {
    const next = [...existing];
    next[idx] = record;
    requestsByApp.set(record.applicationId, next);
  } else {
    requestsByApp.set(record.applicationId, [...existing, record]);
  }
}

export function listCorrectionRequestsForApp(
  applicationId: string,
  ownerUserId?: string,
): CorrectionRequestRecord[] {
  const list = requestsByApp.get(applicationId) ?? [];
  if (!ownerUserId) return list.map((r) => structuredClone(r));
  return list.filter((r) => r.ownerUserId === ownerUserId).map((r) => structuredClone(r));
}

export function getCorrectionRequestById(
  applicationId: string,
  correctionRequestId: string,
  ownerUserId?: string,
): CorrectionRequestRecord | null {
  const list = requestsByApp.get(applicationId) ?? [];
  const found = list.find((r) => r.correctionRequestId === correctionRequestId);
  if (!found) return null;
  if (ownerUserId && found.ownerUserId !== ownerUserId) return null;
  return structuredClone(found);
}

export function getWorkingRevisionForApp(
  applicationId: string,
  ownerUserId: string,
): CorrectionWorkingRevisionRecord | null {
  const rev = workingRevisionByApp.get(applicationId);
  if (!rev || rev.ownerUserId !== ownerUserId) return null;
  return structuredClone(rev);
}

export function saveWorkingRevision(rev: CorrectionWorkingRevisionRecord): void {
  workingRevisionByApp.set(rev.applicationId, structuredClone(rev));
}

export function savePreparedResubmission(action: PreparedResubmissionAction): void {
  preparedResubmissionsById.set(action.preparationId, structuredClone(action));
}

export function getPreparedResubmission(preparationId: string): PreparedResubmissionAction | null {
  const found = preparedResubmissionsById.get(preparationId);
  return found ? structuredClone(found) : null;
}

export function invalidatePreparedResubmissionsForApp(
  applicationId: string,
  reason: string,
  nowIso: string,
): number {
  let count = 0;
  for (const [id, act] of preparedResubmissionsById.entries()) {
    if (act.applicationId === applicationId && !act.consumedAt && !act.invalidatedAt) {
      preparedResubmissionsById.set(id, {
        ...act,
        invalidatedAt: nowIso,
        invalidationReason: reason,
      });
      count += 1;
    }
  }
  return count;
}

export function getResubmissionIdempotency(
  ownerUserId: string,
  applicationId: string,
  idempotencyKey: string,
): { snapshotHash: string; submissionId: string; record: CorrectionResubmissionRecord } | null {
  const hit = resubmissionIdempotency.get(idemKey(ownerUserId, applicationId, idempotencyKey));
  return hit ? structuredClone(hit) : null;
}

export function appendSubmissionVersion(record: CorrectionResubmissionRecord): void {
  const existing = resubmissionHistoryByApp.get(record.applicationId) ?? [];
  const filtered = existing.filter((s) => s.submissionId !== record.submissionId);
  resubmissionHistoryByApp.set(record.applicationId, [...filtered, structuredClone(record)]);
}

export function listSubmissionVersionsForApp(
  applicationId: string,
  ownerUserId: string,
): CorrectionResubmissionRecord[] {
  const list = resubmissionHistoryByApp.get(applicationId) ?? [];
  return list
    .filter((s) => s.ownerUserId === ownerUserId)
    .sort((a, b) => a.submissionSequence - b.submissionSequence)
    .map((s) => structuredClone(s));
}

export function getSubmissionVersionHistoryView(
  applicationId: string,
  ownerUserId: string,
): SubmissionVersionHistoryEntry[] {
  return listSubmissionVersionsForApp(applicationId, ownerUserId).map((rec) => {
    const documentVersions: Record<string, number> = {};
    for (const d of rec.snapshot.activeDocuments) {
      documentVersions[d.documentType] = d.version;
    }
    const consentVersions: Record<string, string> = {};
    for (const c of rec.snapshot.consentRecords) {
      consentVersions[c.consentKey] = c.textVersion;
    }
    return {
      submissionId: rec.submissionId,
      parentSubmissionId: rec.parentSubmissionId,
      submissionSequence: rec.submissionSequence,
      submissionReference: rec.submissionReference,
      applicationId: rec.applicationId,
      snapshotHash: rec.snapshotHash,
      applicationRevision: rec.applicationRevision,
      rulesVersion: rec.rulesVersion,
      consentRegistryVersion: rec.consentRegistryVersion,
      correctionRequestIds: rec.correctionRequestIds,
      documentVersions,
      consentVersions,
      submissionStatus: rec.submissionStatus,
      summaryLabel: rec.resubmissionSummary,
      submittedAt: rec.submittedAt,
    };
  });
}

/**
 * Atomic in-memory commit bundle for Phase 17 resubmission with rollback safety.
 * Mirrors the exact PostgreSQL transaction boundary defined in migration 0015.
 */
export function commitResubmissionAtomicBundle(params: {
  newSubmission: CorrectionResubmissionRecord;
  updatedRequests: CorrectionRequestRecord[];
  updatedWorkingRevision: CorrectionWorkingRevisionRecord;
  preparationId: string;
  idempotencyKey: string;
  auditEvent: Omit<CorrectionAuditEvent, 'eventId'>;
  simulateFailureAfterWrite?: boolean;
}): { committed: boolean } {
  const appId = params.newSubmission.applicationId;
  const ownerId = params.newSubmission.ownerUserId;
  const prevRequests = structuredClone(requestsByApp.get(appId) ?? []);
  const prevWorking = structuredClone(workingRevisionByApp.get(appId));
  const prevHistory = structuredClone(resubmissionHistoryByApp.get(appId) ?? []);
  const prevPrep = structuredClone(preparedResubmissionsById.get(params.preparationId));
  const prevAudit = structuredClone(auditEventsByApp.get(appId) ?? []);
  const compositeKey = idemKey(ownerId, appId, params.idempotencyKey);
  const prevIdem = resubmissionIdempotency.get(compositeKey);

  try {
    requestsByApp.set(appId, structuredClone(params.updatedRequests));
    workingRevisionByApp.set(appId, structuredClone(params.updatedWorkingRevision));
    appendSubmissionVersion(params.newSubmission);
    if (prevPrep) {
      preparedResubmissionsById.set(params.preparationId, {
        ...prevPrep,
        consumedAt: params.newSubmission.submittedAt,
      });
    }
    resubmissionIdempotency.set(compositeKey, {
      snapshotHash: params.newSubmission.snapshotHash,
      submissionId: params.newSubmission.submissionId,
      record: structuredClone(params.newSubmission),
    });
    appendCorrectionAuditEvent(params.auditEvent);

    if (params.simulateFailureAfterWrite) {
      throw new Error('SIMULATED_ATOMIC_RESUBMISSION_ROLLBACK');
    }

    return { committed: true };
  } catch {
    requestsByApp.set(appId, prevRequests);
    if (prevWorking) workingRevisionByApp.set(appId, prevWorking);
    else workingRevisionByApp.delete(appId);
    resubmissionHistoryByApp.set(appId, prevHistory);
    if (prevPrep) preparedResubmissionsById.set(params.preparationId, prevPrep);
    if (prevIdem) resubmissionIdempotency.set(compositeKey, prevIdem);
    else resubmissionIdempotency.delete(compositeKey);
    auditEventsByApp.set(appId, prevAudit);
    return { committed: false };
  }
}

export function appendCorrectionAuditEvent(
  event: Omit<CorrectionAuditEvent, 'eventId'>,
): CorrectionAuditEvent {
  const full: CorrectionAuditEvent = {
    eventId: crypto.randomUUID(),
    ...event,
  };
  const existing = auditEventsByApp.get(event.applicationId) ?? [];
  auditEventsByApp.set(event.applicationId, [...existing, full]);
  return full;
}

export function listCorrectionAuditEvents(
  applicationId: string,
  ownerUserId?: string,
): CorrectionAuditEvent[] {
  const list = auditEventsByApp.get(applicationId) ?? [];
  if (!ownerUserId) return structuredClone(list);
  return structuredClone(
    list.filter((e) => e.actorUserId === ownerUserId || e.actorRole === 'staff' || e.actorRole === 'system'),
  );
}

export function resetCorrectionStoresForTests(): void {
  requestsByApp.clear();
  workingRevisionByApp.clear();
  preparedResubmissionsById.clear();
  resubmissionHistoryByApp.clear();
  resubmissionIdempotency.clear();
  auditEventsByApp.clear();
  activeResubmissionLocks.clear();
}
