import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type {
  CategoryInvalidationOutcome,
  CategorySnapshotRecord,
  RegistrationFieldState,
} from './types';

function hashString(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex').slice(0, 24);
}

export function buildCategorySnapshot(params: {
  categoryKey: FieldCategory;
  fields: RegistrationFieldState[];
  confirmedByUserId: string;
  revision: number;
  nowIso?: string;
}): CategorySnapshotRecord {
  const catFields = params.fields
    .filter((f) => f.categoryKey === params.categoryKey)
    .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey));

  const fieldHashes: Record<string, string> = {};
  for (const f of catFields) {
    fieldHashes[f.fieldKey] = hashString(
      JSON.stringify({
        k: f.fieldKey,
        v: f.value ?? '',
        o: f.origin ?? '',
      }),
    );
  }

  const snapshotHash = hashString(JSON.stringify(fieldHashes));
  return {
    categoryKey: params.categoryKey,
    revision: params.revision,
    snapshotHash,
    confirmedAt: params.nowIso ?? new Date().toISOString(),
    confirmedByUserId: params.confirmedByUserId,
    fieldHashes,
    invalidatedAt: null,
    invalidationReason: null,
  };
}

/**
 * Evaluates whether existing `category_confirmations` snapshots remain valid.
 * - Material field change invalidates ONLY the affected category (never unrelated categories).
 * - Unchanged snapshot hashes preserve valid confirmations.
 * - Never deletes confirmation history.
 */
export function evaluateCategoryInvalidations(params: {
  existingSnapshots: CategorySnapshotRecord[];
  currentFields: RegistrationFieldState[];
}): CategoryInvalidationOutcome[] {
  const outcomes: CategoryInvalidationOutcome[] = [];

  for (const snapshot of params.existingSnapshots) {
    const catFields = params.currentFields
      .filter((f) => f.categoryKey === snapshot.categoryKey)
      .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey));

    const currentFieldHashes: Record<string, string> = {};
    for (const f of catFields) {
      currentFieldHashes[f.fieldKey] = hashString(
        JSON.stringify({
          k: f.fieldKey,
          v: f.value ?? '',
          o: f.origin ?? '',
        }),
      );
    }

    const currentHash = hashString(JSON.stringify(currentFieldHashes));
    if (currentHash === snapshot.snapshotHash) {
      outcomes.push({
        categoryKey: snapshot.categoryKey,
        invalidated: false,
        previousHash: snapshot.snapshotHash,
        currentHash,
        changedMaterialFields: [],
        reason: null,
      });
      continue;
    }

    const changedMaterialFields: string[] = [];
    const allKeys = new Set([
      ...Object.keys(snapshot.fieldHashes),
      ...Object.keys(currentFieldHashes),
    ]);
    for (const key of allKeys) {
      if (snapshot.fieldHashes[key] !== currentFieldHashes[key]) {
        changedMaterialFields.push(key);
      }
    }

    outcomes.push({
      categoryKey: snapshot.categoryKey,
      invalidated: true,
      previousHash: snapshot.snapshotHash,
      currentHash,
      changedMaterialFields: changedMaterialFields.sort(),
      reason: `Material change detected in ${changedMaterialFields.join(', ')}; re-confirmation required for ${snapshot.categoryKey}.`,
    });
  }

  return outcomes;
}
