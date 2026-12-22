import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CATEGORY_LABELS } from '../workflow/field-registry';
import type { CategoryCollectionStatus, QuestionnaireQuestion } from './types';

const ORDERED_CATEGORIES: readonly FieldCategory[] = [
  'personal',
  'contact',
  'residential_address',
  'correspondence_address',
  'bank',
  'employment',
  'financial',
  'tax_tin',
  'compliance',
  'consent',
];

export function buildCategoryCollectionStatuses(params: {
  allQuestions: readonly QuestionnaireQuestion[];
  confirmedCategories?: ReadonlySet<string>;
  invalidatedCategories?: ReadonlySet<string>;
}): CategoryCollectionStatus[] {
  const confirmedSet = params.confirmedCategories ?? new Set<string>();
  const invalidatedSet = params.invalidatedCategories ?? new Set<string>();

  return ORDERED_CATEGORIES.map((categoryKey) => {
    const items = params.allQuestions.filter((q) => q.categoryKey === categoryKey);
    const applicable = items.filter((q) => q.applicabilityState !== 'not_applicable');
    const required = applicable.filter((q) => q.applicabilityState === 'required');
    const completed = required.filter((q) => q.selectionReason === 'already_confirmed');
    const missing = required.filter(
      (q) =>
        q.selectionReason === 'missing_required' ||
        q.selectionReason === 'conditional_follow_up' ||
        q.selectionReason === 'document_required',
    );
    const suggested = applicable.filter(
      (q) => q.selectionReason === 'suggested_awaiting_confirmation',
    );
    const conflicts = applicable.filter((q) => q.hasConflict);
    const invalid = applicable.filter((q) => q.validationErrors.length > 0);
    const unknown = applicable.filter((q) => q.applicabilityState === 'unknown');
    const pendingRulesOnly =
      applicable.length > 0 && applicable.every((q) => q.applicabilityState === 'requires_review');

    const confirmationInvalidated = invalidatedSet.has(categoryKey);
    const confirmed = confirmedSet.has(categoryKey) && !confirmationInvalidated;

    let status: CategoryCollectionStatus['status'] = 'in_progress';
    if (pendingRulesOnly) {
      status = 'pending_rules';
    } else if (conflicts.length > 0 || invalid.length > 0 || confirmationInvalidated) {
      status = 'needs_attention';
    } else if (required.length > 0 && completed.length === required.length && suggested.length === 0) {
      status = 'completed';
    } else if (missing.length === 0 && suggested.length > 0) {
      status = 'needs_confirmation';
    } else if (completed.length === 0 && suggested.length === 0) {
      status = 'not_started';
    }

    return {
      categoryKey,
      title: CATEGORY_LABELS[categoryKey] ?? {
        en: categoryKey,
        si: categoryKey,
        ta: categoryKey,
      },
      totalApplicable: applicable.length,
      requiredCount: required.length,
      completedCount: completed.length,
      missingCount: missing.length,
      suggestedCount: suggested.length,
      conflictCount: conflicts.length,
      invalidCount: invalid.length,
      unknownCount: unknown.length,
      confirmed,
      confirmationInvalidated,
      status,
    };
  });
}
