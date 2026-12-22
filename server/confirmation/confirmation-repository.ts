import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { CategoryConfirmationRecord, PreparedCategoryConfirmation } from './types';

interface AppConfirmationStore {
  ownerUserId: string;
  activeByCategory: Map<FieldCategory, CategoryConfirmationRecord>;
  history: CategoryConfirmationRecord[];
  preparations: Map<string, PreparedCategoryConfirmation>;
  idempotencyResults: Map<string, CategoryConfirmationRecord>;
}

const stores = new Map<string, AppConfirmationStore>();

function getStore(applicationId: string, ownerUserId: string): AppConfirmationStore | 'forbidden' {
  const existing = stores.get(applicationId);
  if (existing) {
    return existing.ownerUserId === ownerUserId ? existing : 'forbidden';
  }
  const created: AppConfirmationStore = {
    ownerUserId,
    activeByCategory: new Map(),
    history: [],
    preparations: new Map(),
    idempotencyResults: new Map(),
  };
  stores.set(applicationId, created);
  return created;
}

export function savePreparedConfirmation(
  prepared: PreparedCategoryConfirmation,
): 'ok' | 'forbidden' {
  const store = getStore(prepared.applicationId, prepared.ownerUserId);
  if (store === 'forbidden') return 'forbidden';
  store.preparations.set(prepared.preparationId, prepared);
  return 'ok';
}

export function getPreparedConfirmationForUser(
  applicationId: string,
  ownerUserId: string,
  preparationId: string,
): PreparedCategoryConfirmation | null | 'forbidden' {
  const store = getStore(applicationId, ownerUserId);
  if (store === 'forbidden') return 'forbidden';
  return store.preparations.get(preparationId) ?? null;
}

export function getIdempotentConfirmation(
  applicationId: string,
  ownerUserId: string,
  idempotencyKey: string,
): CategoryConfirmationRecord | null | 'forbidden' {
  const store = getStore(applicationId, ownerUserId);
  if (store === 'forbidden') return 'forbidden';
  return store.idempotencyResults.get(idempotencyKey) ?? null;
}

export function commitCategoryConfirmationRecord(params: {
  record: CategoryConfirmationRecord;
  preparationId: string;
}): 'ok' | 'forbidden' {
  const store = getStore(params.record.applicationId, params.record.ownerUserId);
  if (store === 'forbidden') return 'forbidden';

  const prior = store.activeByCategory.get(params.record.categoryKey);
  if (prior && prior.status === 'confirmed') {
    const superseded: CategoryConfirmationRecord = {
      ...prior,
      status: 'superseded',
    };
    store.history.push(superseded);
  }

  store.activeByCategory.set(params.record.categoryKey, params.record);
  store.history.push(params.record);
  store.idempotencyResults.set(params.record.idempotencyKey, params.record);

  const prep = store.preparations.get(params.preparationId);
  if (prep) {
    store.preparations.set(params.preparationId, { ...prep, status: 'confirmed' });
  }
  return 'ok';
}

export function listActiveConfirmationsForUser(
  applicationId: string,
  ownerUserId: string,
): CategoryConfirmationRecord[] | 'forbidden' {
  const store = stores.get(applicationId);
  if (!store) return [];
  if (store.ownerUserId !== ownerUserId) return 'forbidden';
  return [...store.activeByCategory.values()];
}

export function getActiveConfirmationForCategory(
  applicationId: string,
  ownerUserId: string,
  categoryKey: FieldCategory,
): CategoryConfirmationRecord | null | 'forbidden' {
  const store = stores.get(applicationId);
  if (!store) return null;
  if (store.ownerUserId !== ownerUserId) return 'forbidden';
  return store.activeByCategory.get(categoryKey) ?? null;
}

export function invalidateCategoryConfirmationRecord(params: {
  applicationId: string;
  ownerUserId: string;
  categoryKey: FieldCategory;
  reason: string;
}): CategoryConfirmationRecord | null | 'forbidden' {
  const store = stores.get(params.applicationId);
  if (!store) return null;
  if (store.ownerUserId !== params.ownerUserId) return 'forbidden';
  const existing = store.activeByCategory.get(params.categoryKey);
  if (!existing || existing.status !== 'confirmed') return existing ?? null;
  const updated: CategoryConfirmationRecord = {
    ...existing,
    status: 'invalidated',
    invalidationReason: params.reason,
    invalidatedAt: new Date().toISOString(),
  };
  store.activeByCategory.set(params.categoryKey, updated);
  store.history.push(updated);
  return updated;
}

export function resetConfirmationStoresForTests(): void {
  stores.clear();
}
