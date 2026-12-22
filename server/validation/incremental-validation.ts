import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { resolveImpactedRuleIds } from './validation-dependency-graph';
import { runValidationEngine } from './validation-engine';
import { saveValidationRun } from './validation-result-repository';
import type { ValidationContext, ValidationResultRecord, ValidationRunRecord } from './types';

/**
 * Runs targeted incremental revalidation using the reverse dependency graph.
 * Avoids re-running unrelated rules when a single field or document changes,
 * while propagating downstream cross-field, cross-document, and confirmation checks.
 */
export function runIncrementalValidation(params: {
  context: ValidationContext;
  trigger: string;
  changedFieldKeys?: readonly string[];
  changedDocumentTypes?: readonly string[];
  categoryKey?: FieldCategory | null;
}): {
  run: ValidationRunRecord;
  results: ValidationResultRecord[];
  impactedRuleIds: string[];
} {
  const impactedRuleIds = resolveImpactedRuleIds({
    changedFieldKeys: params.changedFieldKeys,
    changedDocumentTypes: params.changedDocumentTypes,
    categoryKey: params.categoryKey,
  });

  const executed = runValidationEngine({
    context: params.context,
    scope: params.categoryKey ? 'category' : 'incremental',
    trigger: params.trigger,
    targetCategoryKey: params.categoryKey ?? null,
    ruleIdsFilter: impactedRuleIds.length > 0 ? impactedRuleIds : undefined,
  });

  saveValidationRun({ run: executed.run, results: executed.results });

  return {
    run: executed.run,
    results: executed.results,
    impactedRuleIds,
  };
}
