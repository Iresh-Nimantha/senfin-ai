import { compareSeverityDesc, SEVERITY_PRECEDENCE } from './validation-severity-policy';
import type { ResolutionPlanStep, ValidationResultRecord } from './types';

/**
 * Deduplicates validation results sharing the same underlying rootCauseKey,
 * keeping the highest-severity result so applicants never receive noisy duplicate alerts.
 */
export function deduplicateValidationResults(
  results: readonly ValidationResultRecord[],
): ValidationResultRecord[] {
  const bestByRootCause = new Map<string, ValidationResultRecord>();
  const passed: ValidationResultRecord[] = [];

  for (const r of results) {
    if (r.status === 'passed' || r.status === 'not_applicable') {
      passed.push(r);
      continue;
    }
    const existing = bestByRootCause.get(r.rootCauseKey);
    if (!existing || SEVERITY_PRECEDENCE[r.severity] > SEVERITY_PRECEDENCE[existing.severity]) {
      bestByRootCause.set(r.rootCauseKey, r);
    }
  }

  const openDeduped = [...bestByRootCause.values()].sort((a, b) => {
    const sevDiff = compareSeverityDesc(a.severity, b.severity);
    if (sevDiff !== 0) return sevDiff;
    return a.ruleId.localeCompare(b.ruleId);
  });

  return [...openDeduped, ...passed];
}

/**
 * Generates a deterministic, prioritized next-step resolution plan strictly from open validation issues.
 * LLM explanations may describe these steps in plain language, never override or reorder authorization.
 */
export function buildDeterministicResolutionPlan(
  results: readonly ValidationResultRecord[],
): ResolutionPlanStep[] {
  const dedupedOpen = deduplicateValidationResults(results).filter(
    (r) =>
      r.status !== 'passed' &&
      r.status !== 'not_applicable' &&
      r.resolutionStatus !== 'resolved' &&
      r.resolutionStatus !== 'superseded',
  );

  return dedupedOpen.map((r, idx) => ({
    priority: idx + 1,
    resultId: r.resultId,
    rootCauseKey: r.rootCauseKey,
    actionType: r.recommendedAction.actionType,
    severity: r.severity,
    categoryKey: r.categoryKey,
    targetFieldKey: r.recommendedAction.targetFieldKey ?? r.fieldKeys[0] ?? null,
    targetDocumentType: r.recommendedAction.targetDocumentType ?? null,
    requiresExplicitConfirmation: r.recommendedAction.requiresExplicitConfirmation,
    label: r.recommendedAction.label,
    explanation: r.userMessage,
  }));
}

/**
 * Produces a minimized, secret-free context payload safe for Groq conversational explanation.
 * Raw NIC, TIN, bank account numbers, and internal stack traces are never included.
 */
export function sanitizeValidationResultsForModel(
  results: readonly ValidationResultRecord[],
): Array<{
  ruleId: string;
  categoryKey: string;
  severity: string;
  status: string;
  reasonCode: string;
  actionType: string;
  messageEn: string;
}> {
  return deduplicateValidationResults(results)
    .filter((r) => r.status !== 'passed' && r.status !== 'not_applicable')
    .slice(0, 15)
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      severity: r.severity,
      status: r.status,
      reasonCode: r.technicalReasonCode,
      actionType: r.recommendedAction.actionType,
      messageEn: r.userMessage.en,
    }));
}
