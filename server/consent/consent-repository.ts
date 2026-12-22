import type { ConsentAcceptanceRecord, PreparedConsentAction } from './types';

const consentRecordsByApp = new Map<string, ConsentAcceptanceRecord[]>();
const preparedConsentsById = new Map<string, PreparedConsentAction>();
const idempotencyResultsByKey = new Map<string, ConsentAcceptanceRecord>();

function idemKey(ownerUserId: string, applicationId: string, key: string): string {
  return `${ownerUserId}:${applicationId}:${key}`;
}

export function listConsentHistoryForApplication(
  applicationId: string,
  ownerUserId: string,
): ConsentAcceptanceRecord[] {
  return (consentRecordsByApp.get(applicationId) ?? []).filter(
    (r) => r.ownerUserId === ownerUserId,
  );
}

export function listLatestConsentRecordsForApplication(
  applicationId: string,
  ownerUserId: string,
): ConsentAcceptanceRecord[] {
  const history = listConsentHistoryForApplication(applicationId, ownerUserId);
  const byKey = new Map<string, ConsentAcceptanceRecord>();
  for (const rec of history) {
    const prev = byKey.get(rec.consentKey);
    if (!prev || rec.acceptedAt >= prev.acceptedAt) {
      byKey.set(rec.consentKey, rec);
    }
  }
  return [...byKey.values()];
}

export function saveConsentRecord(record: ConsentAcceptanceRecord, idempotencyKey?: string): void {
  const existing = consentRecordsByApp.get(record.applicationId) ?? [];
  // Supersede previous active record for same key while preserving full history.
  const updated = existing.map((r) =>
    r.ownerUserId === record.ownerUserId &&
    r.consentKey === record.consentKey &&
    r.status === 'active'
      ? { ...r, status: 'superseded' as const }
      : r,
  );
  updated.push(record);
  consentRecordsByApp.set(record.applicationId, updated);
  if (idempotencyKey) {
    idempotencyResultsByKey.set(
      idemKey(record.ownerUserId, record.applicationId, idempotencyKey),
      record,
    );
  }
}

export function invalidateConsentRecordsByKeys(params: {
  applicationId: string;
  ownerUserId: string;
  consentKeys: readonly string[];
  reason: string;
  nowIso: string;
}): string[] {
  const existing = consentRecordsByApp.get(params.applicationId) ?? [];
  const keySet = new Set(params.consentKeys);
  const invalidated: string[] = [];
  const next = existing.map((r) => {
    if (
      r.ownerUserId === params.ownerUserId &&
      r.status === 'active' &&
      keySet.has(r.consentKey)
    ) {
      invalidated.push(r.consentKey);
      return {
        ...r,
        status: 'invalidated' as const,
        invalidationReason: params.reason,
        invalidatedAt: params.nowIso,
      };
    }
    return r;
  });
  consentRecordsByApp.set(params.applicationId, next);
  return [...new Set(invalidated)];
}

export function getConsentByIdempotencyKey(
  ownerUserId: string,
  applicationId: string,
  key: string,
): ConsentAcceptanceRecord | null {
  return idempotencyResultsByKey.get(idemKey(ownerUserId, applicationId, key)) ?? null;
}

export function savePreparedConsentAction(action: PreparedConsentAction): void {
  preparedConsentsById.set(action.preparationId, action);
}

export function getPreparedConsentAction(preparationId: string): PreparedConsentAction | null {
  return preparedConsentsById.get(preparationId) ?? null;
}

export function markPreparedConsentConsumed(preparationId: string, consumedAt: string): void {
  const existing = preparedConsentsById.get(preparationId);
  if (existing) {
    preparedConsentsById.set(preparationId, { ...existing, consumedAt });
  }
}

export function resetConsentStoresForTests(): void {
  consentRecordsByApp.clear();
  preparedConsentsById.clear();
  idempotencyResultsByKey.clear();
}
