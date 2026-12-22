import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { deduplicateValidationResults } from './validation-error-resolver';
import { executeAllowlistedRule } from './validation-rule-executor';
import { VALIDATION_RULE_REGISTRY } from './validation-rule-registry';
import { resolveEffectiveSeverity } from './validation-severity-policy';
import {
  VALIDATION_ENGINE_VERSION,
  VALIDATION_RULESET_VERSION,
  type ValidationContext,
  type ValidationResultRecord,
  type ValidationRunRecord,
  type ValidationRunScope,
  type ValidationSummaryCounts,
} from './types';

function summarizeResults(results: readonly ValidationResultRecord[]): ValidationSummaryCounts {
  const dedupedOpen = deduplicateValidationResults(results).filter(
    (r) => r.status !== 'passed' && r.status !== 'not_applicable',
  );
  return {
    totalRulesEvaluated: results.length,
    passedCount: results.filter((r) => r.status === 'passed').length,
    notApplicableCount: results.filter((r) => r.status === 'not_applicable').length,
    informationalCount: dedupedOpen.filter((r) => r.severity === 'informational').length,
    warningCount: dedupedOpen.filter((r) => r.severity === 'warning').length,
    blockingCount: dedupedOpen.filter((r) => r.severity === 'blocking').length,
    requiresStaffReviewCount: dedupedOpen.filter((r) => r.severity === 'requires_staff_review')
      .length,
    pendingCount: dedupedOpen.filter((r) => r.severity === 'pending').length,
    unavailableCount: dedupedOpen.filter((r) => r.severity === 'system_unavailable').length,
    deduplicatedOpenIssuesCount: dedupedOpen.length,
  };
}

/**
 * Core deterministic validation runner.
 * Evaluates either the full rule registry or a targeted subset of impacted rule IDs.
 */
export function runValidationEngine(params: {
  context: ValidationContext;
  scope: ValidationRunScope;
  trigger: string;
  targetCategoryKey?: FieldCategory | null;
  ruleIdsFilter?: readonly string[];
}): { run: ValidationRunRecord; results: ValidationResultRecord[]; summary: ValidationSummaryCounts } {
  const startedAt = new Date().toISOString();
  const runId = `valrun-${crypto.randomUUID()}`;
  const filterSet = params.ruleIdsFilter ? new Set(params.ruleIdsFilter) : null;

  const rulesToRun = VALIDATION_RULE_REGISTRY.filter((rule) => {
    if (filterSet && !filterSet.has(rule.ruleId)) return false;
    if (params.targetCategoryKey && params.scope === 'category') {
      return rule.categoryKey === params.targetCategoryKey;
    }
    return true;
  });

  const results: ValidationResultRecord[] = [];
  const affectedFieldSet = new Set<string>();

  for (const rule of rulesToRun) {
    const outcome = executeAllowlistedRule(rule, params.context);
    const sev = resolveEffectiveSeverity({
      authority: rule.authority,
      lifecycleStatus: rule.lifecycleStatus,
      defaultSeverity: rule.defaultSeverity,
      status: outcome.status,
      ruleBlocksConfirmation: rule.blocksConfirmation,
      ruleBlocksReadiness: rule.blocksSubmissionReadiness,
    });

    const fieldKeys = outcome.fieldKeys ?? rule.targetFieldKeys;
    for (const f of fieldKeys) affectedFieldSet.add(f);

    const primaryField = fieldKeys[0] ? params.context.fields[fieldKeys[0]] : undefined;
    const resolutionStatus: ValidationResultRecord['resolutionStatus'] =
      outcome.status === 'passed' || outcome.status === 'not_applicable'
        ? 'resolved'
        : outcome.status === 'pending'
          ? 'pending_external'
          : 'open';

    results.push({
      resultId: `valres-${crypto.randomUUID()}`,
      validationRunId: runId,
      applicationId: params.context.applicationId,
      ruleId: rule.ruleId,
      ruleVersion: rule.ruleVersion,
      ruleAuthority: rule.authority,
      categoryKey: rule.categoryKey,
      scope: rule.scope,
      rootCauseKey: outcome.rootCauseKey ?? `${rule.ruleId}:${outcome.status}`,
      fieldKeys,
      documentIds: outcome.documentIds ?? [],
      status: outcome.status,
      severity: sev.severity,
      blocksCategoryConfirmation: sev.blocksCategoryConfirmation,
      blocksFinalReadiness: sev.blocksFinalReadiness,
      userMessage: outcome.message,
      technicalReasonCode: outcome.technicalReasonCode,
      evidenceRefs: primaryField
        ? [
            {
              documentId: primaryField.documentId ?? null,
              documentType: primaryField.documentType ?? null,
              documentVersion: primaryField.documentVersion ?? null,
              sourcePage: primaryField.sourcePage ?? null,
              origin: primaryField.origin,
            },
          ]
        : [],
      recommendedAction: {
        actionType: rule.recommendedActionType,
        targetFieldKey: fieldKeys[0] ?? null,
        targetCategoryKey:
          rule.categoryKey !== 'documents' && rule.categoryKey !== 'application'
            ? rule.categoryKey
            : null,
        targetDocumentType: rule.requiredDocumentTypes[0] ?? null,
        requiresExplicitConfirmation: true,
        label: rule.title,
      },
      resolutionStatus,
      sensitivity: primaryField?.sensitivity ?? 'internal',
      maskedValueHint: outcome.maskedValueHint ?? primaryField?.maskedValue ?? null,
      applicationRevision: params.context.applicationRevision,
      createdAt: startedAt,
      isStale: false,
    });
  }

  const completedAt = new Date().toISOString();
  const summary = summarizeResults(results);
  const runStatus: ValidationRunRecord['status'] = !params.context.validationServiceAvailable
    ? 'unavailable'
    : summary.unavailableCount > 0
      ? 'partial'
      : 'completed';

  const run: ValidationRunRecord = {
    runId,
    applicationId: params.context.applicationId,
    ownerUserId: params.context.ownerUserId,
    trigger: params.trigger,
    scope: params.scope,
    targetCategoryKey: params.targetCategoryKey ?? null,
    affectedRuleIds: rulesToRun.map((r) => r.ruleId),
    affectedFieldKeys: [...affectedFieldSet],
    rulesVersion: VALIDATION_RULESET_VERSION,
    validationEngineVersion: VALIDATION_ENGINE_VERSION,
    referenceDataVersion: params.context.referenceDataVersion,
    applicationRevision: params.context.applicationRevision,
    startedAt,
    completedAt,
    status: runStatus,
    summary,
    isStale: false,
  };

  return { run, results, summary };
}

export { summarizeResults };
