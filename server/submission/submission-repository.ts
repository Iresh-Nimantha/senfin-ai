import crypto from 'node:crypto';
import type {
  HandoverOutboxEvent,
  IdempotencyEntry,
  PreparedSubmissionAction,
  SubmissionAuditEvent,
  SubmissionRecord,
} from './types';

const submissionsByApp = new Map<string, SubmissionRecord>();
const submissionsById = new Map<string, SubmissionRecord>();
const usedReferences = new Set<string>();
const preparedById = new Map<string, PreparedSubmissionAction>();
const idempotencyByComposite = new Map<string, IdempotencyEntry>();
const outboxByApp = new Map<string, HandoverOutboxEvent[]>();
const auditByApp = new Map<string, SubmissionAuditEvent[]>();
const activeLocks = new Set<string>();
let globalSubmissionSeq = 0;

function makeIdemComposite(ownerUserId: string, applicationId: string, key: string): string {
  return `${ownerUserId}:${applicationId}:${key}`;
}

export function acquireAppSubmissionLock(applicationId: string): boolean {
  if (activeLocks.has(applicationId)) return false;
  activeLocks.add(applicationId);
  return true;
}

export function releaseAppSubmissionLock(applicationId: string): void {
  activeLocks.delete(applicationId);
}

export function getNextSubmissionSequence(): number {
  globalSubmissionSeq += 1;
  return globalSubmissionSeq;
}

export function getExistingReferences(): ReadonlySet<string> {
  return usedReferences;
}

export function getSubmissionForApplication(
  applicationId: string,
  ownerUserId: string,
): SubmissionRecord | null {
  const rec = submissionsByApp.get(applicationId);
  if (!rec || rec.ownerUserId !== ownerUserId) return null;
  return rec;
}

export function hasAnySubmissionForApplication(applicationId: string): boolean {
  return submissionsByApp.has(applicationId);
}

export function getSubmissionById(
  submissionId: string,
  ownerUserId: string,
): SubmissionRecord | null {
  const rec = submissionsById.get(submissionId);
  if (!rec || rec.ownerUserId !== ownerUserId) return null;
  return rec;
}

export function getIdempotencyEntry(
  ownerUserId: string,
  applicationId: string,
  idempotencyKey: string,
): IdempotencyEntry | null {
  return idempotencyByComposite.get(makeIdemComposite(ownerUserId, applicationId, idempotencyKey)) ?? null;
}

export function savePreparedSubmissionAction(action: PreparedSubmissionAction): void {
  preparedById.set(action.preparationId, action);
}

export function getPreparedSubmissionAction(preparationId: string): PreparedSubmissionAction | null {
  return preparedById.get(preparationId) ?? null;
}

export function invalidatePreparedSubmissionsForApplication(
  applicationId: string,
  ownerUserId: string,
  reason: string,
  nowIso: string,
): number {
  let count = 0;
  for (const [id, act] of preparedById.entries()) {
    if (
      act.applicationId === applicationId &&
      act.ownerUserId === ownerUserId &&
      !act.consumedAt &&
      !act.invalidatedAt
    ) {
      preparedById.set(id, { ...act, invalidatedAt: nowIso, invalidationReason: reason });
      count += 1;
    }
  }
  return count;
}

export function markPreparedSubmissionConsumed(preparationId: string, consumedAt: string): void {
  const existing = preparedById.get(preparationId);
  if (existing) {
    preparedById.set(preparationId, { ...existing, consumedAt });
  }
}

/**
 * Atomic in-memory commit helper with rollback guard if an injected failure hook fires.
 */
export function persistSubmissionAtomicBundle(params: {
  record: SubmissionRecord;
  outboxEvent: HandoverOutboxEvent;
  auditEvents: readonly SubmissionAuditEvent[];
  preparationId: string;
  idempotencyEntry: IdempotencyEntry;
  simulateRollbackAfterWrite?: boolean;
}): { committed: boolean } {
  const appId = params.record.applicationId;
  const prevSub = submissionsByApp.get(appId);
  const prevById = submissionsById.get(params.record.submissionId);
  const prevOutbox = [...(outboxByApp.get(appId) ?? [])];
  const prevAudit = [...(auditByApp.get(appId) ?? [])];
  const idemComposite = makeIdemComposite(
    params.idempotencyEntry.ownerUserId,
    appId,
    params.idempotencyEntry.idempotencyKey,
  );
  const prevIdem = idempotencyByComposite.get(idemComposite);
  const prevPrep = preparedById.get(params.preparationId);

  try {
    submissionsByApp.set(appId, params.record);
    submissionsById.set(params.record.submissionId, params.record);
    usedReferences.add(params.record.submissionReference);
    outboxByApp.set(appId, [...prevOutbox, params.outboxEvent]);
    auditByApp.set(appId, [...prevAudit, ...params.auditEvents]);
    idempotencyByComposite.set(idemComposite, params.idempotencyEntry);
    markPreparedSubmissionConsumed(params.preparationId, params.record.submittedAt);

    if (params.simulateRollbackAfterWrite) {
      throw new Error('SIMULATED_TRANSACTION_FAILURE');
    }

    return { committed: true };
  } catch {
    // Full rollback to pre-transaction state
    if (prevSub) submissionsByApp.set(appId, prevSub);
    else submissionsByApp.delete(appId);
    if (prevById) submissionsById.set(params.record.submissionId, prevById);
    else submissionsById.delete(params.record.submissionId);
    usedReferences.delete(params.record.submissionReference);
    outboxByApp.set(appId, prevOutbox);
    auditByApp.set(appId, prevAudit);
    if (prevIdem) idempotencyByComposite.set(idemComposite, prevIdem);
    else idempotencyByComposite.delete(idemComposite);
    if (prevPrep) preparedById.set(params.preparationId, prevPrep);
    return { committed: false };
  }
}

export function listOutboxEventsForApplication(applicationId: string): HandoverOutboxEvent[] {
  return [...(outboxByApp.get(applicationId) ?? [])];
}

export function updateOutboxEvent(applicationId: string, updated: HandoverOutboxEvent): void {
  const list = outboxByApp.get(applicationId) ?? [];
  outboxByApp.set(
    applicationId,
    list.map((ev) => (ev.eventId === updated.eventId ? updated : ev)),
  );
}

export function appendAuditEvent(
  event: Omit<SubmissionAuditEvent, 'eventId'>,
): SubmissionAuditEvent {
  const full: SubmissionAuditEvent = { eventId: crypto.randomUUID(), ...event };
  const list = auditByApp.get(event.applicationId) ?? [];
  auditByApp.set(event.applicationId, [...list, full]);
  return full;
}

export function listAuditEventsForApplication(
  applicationId: string,
  ownerUserId?: string,
): SubmissionAuditEvent[] {
  const list = auditByApp.get(applicationId) ?? [];
  if (!ownerUserId) return [...list];
  return list.filter((e) => e.actorUserId === ownerUserId);
}

export function resetSubmissionStoresForTests(): void {
  submissionsByApp.clear();
  submissionsById.clear();
  usedReferences.clear();
  preparedById.clear();
  idempotencyByComposite.clear();
  outboxByApp.clear();
  auditByApp.clear();
  activeLocks.clear();
  globalSubmissionSeq = 0;
}
