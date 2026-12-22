import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { ValidationContext } from '../validation/types';
import {
  invalidateCategoryConfirmationRecord,
  listActiveConfirmationsForUser,
} from './confirmation-repository';
import { buildCanonicalCategorySnapshot } from './confirmation-snapshot';

export interface ConfirmationInvalidationReport {
  invalidatedCategories: FieldCategory[];
  preservedCategories: FieldCategory[];
  reasonsByCategory: Partial<Record<FieldCategory, string>>;
}

/**
 * Compares live canonical SHA-256 snapshot hashes against previously confirmed records.
 * - Changes to a category's fields, relevant document version, or rulesVersion invalidate ONLY that category.
 * - Unrelated categories keep their valid confirmations.
 * - Revision-only bumps without changing category snapshot content NEVER falsely invalidate a category.
 */
export function reconcileConfirmationInvalidations(
  context: ValidationContext,
): ConfirmationInvalidationReport {
  const records = listActiveConfirmationsForUser(context.applicationId, context.ownerUserId);
  if (records === 'forbidden') {
    return { invalidatedCategories: [], preservedCategories: [], reasonsByCategory: {} };
  }

  const invalidatedCategories: FieldCategory[] = [];
  const preservedCategories: FieldCategory[] = [];
  const reasonsByCategory: Partial<Record<FieldCategory, string>> = {};

  for (const record of records) {
    if (record.status !== 'confirmed') {
      continue;
    }

    const currentSnap = buildCanonicalCategorySnapshot(context, record.categoryKey);
    if (currentSnap.snapshotHash !== record.snapshotHash) {
      const reason =
        currentSnap.payload.rulesVersion !== record.rulesVersion
          ? 'rules_version_changed'
          : 'snapshot_content_changed';
      invalidateCategoryConfirmationRecord({
        applicationId: context.applicationId,
        ownerUserId: context.ownerUserId,
        categoryKey: record.categoryKey,
        reason,
      });
      invalidatedCategories.push(record.categoryKey);
      reasonsByCategory[record.categoryKey] = reason;
    } else {
      preservedCategories.push(record.categoryKey);
    }
  }

  return { invalidatedCategories, preservedCategories, reasonsByCategory };
}
