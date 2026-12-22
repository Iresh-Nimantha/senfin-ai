import type { ValidationResultRecord, ValidationRunRecord } from './types';

interface ApplicationValidationStore {
  ownerUserId: string;
  runs: ValidationRunRecord[];
  latestResults: ValidationResultRecord[];
  resultsByRunId: Map<string, ValidationResultRecord[]>;
}

/**
 * Process-local owner-scoped validation history sidecar used when production
 * DB migrations for validation_runs/validation_results remain unapplied.
 * Stores sanitized reasons and masked hints only — never raw NIC/TIN/account numbers.
 */
const stores = new Map<string, ApplicationValidationStore>();

export function saveValidationRun(params: {
  run: ValidationRunRecord;
  results: ValidationResultRecord[];
}): void {
  const existing = stores.get(params.run.applicationId);
  if (existing && existing.ownerUserId !== params.run.ownerUserId) {
    throw new Error('FORBIDDEN_VALIDATION_STORE_ACCESS');
  }
  const store: ApplicationValidationStore = existing ?? {
    ownerUserId: params.run.ownerUserId,
    runs: [],
    latestResults: [],
    resultsByRunId: new Map(),
  };

  // Mark prior runs stale once superseded by a newer full run
  if (params.run.scope === 'full_application' || params.run.scope === 'manual_revalidation') {
    store.runs = store.runs.map((r) => ({ ...r, isStale: true }));
    store.latestResults = params.results;
  } else {
    // Incremental merge: replace only evaluated rule IDs
    const evaluatedIds = new Set(params.run.affectedRuleIds);
    const retained = store.latestResults.filter((r) => !evaluatedIds.has(r.ruleId));
    store.latestResults = [...retained, ...params.results];
  }

  store.runs.push(params.run);
  if (store.runs.length > 50) {
    store.runs = store.runs.slice(store.runs.length - 50);
  }
  store.resultsByRunId.set(params.run.runId, params.results);
  stores.set(params.run.applicationId, store);
}

export function getLatestValidationForUser(
  applicationId: string,
  ownerUserId: string,
): { run: ValidationRunRecord | null; results: ValidationResultRecord[] } | 'forbidden' {
  const store = stores.get(applicationId);
  if (!store) return { run: null, results: [] };
  if (store.ownerUserId !== ownerUserId) return 'forbidden';
  const latestRun = store.runs.length > 0 ? store.runs[store.runs.length - 1]! : null;
  return { run: latestRun, results: store.latestResults };
}

export function getValidationHistoryForUser(
  applicationId: string,
  ownerUserId: string,
): ValidationRunRecord[] | 'forbidden' {
  const store = stores.get(applicationId);
  if (!store) return [];
  if (store.ownerUserId !== ownerUserId) return 'forbidden';
  return [...store.runs].reverse();
}

export function markValidationStaleForUser(
  applicationId: string,
  ownerUserId: string,
): void {
  const store = stores.get(applicationId);
  if (!store || store.ownerUserId !== ownerUserId) return;
  store.runs = store.runs.map((r) => ({ ...r, isStale: true }));
  store.latestResults = store.latestResults.map((r) => ({ ...r, isStale: true }));
}

export function resetValidationStoresForTests(): void {
  stores.clear();
}
