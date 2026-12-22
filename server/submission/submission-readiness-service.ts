import { getConsentStatusSummary } from '../consent/consent-service';
import { CONSENT_REGISTRY_VERSION } from '../consent/types';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../validation/confirmation-validator';
import { runValidationEngine } from '../validation/validation-engine';
import { deduplicateValidationResults } from '../validation/validation-error-resolver';
import type { ValidationContext, ValidationResultRecord, ValidationRunRecord } from '../validation/types';
import { mapReadinessStateToDbStatus } from './application-status-service';
import { getSubmissionForApplication } from './submission-repository';
import type { SubmissionReadinessResult, SubmissionReadinessState } from './types';

/**
 * Evaluates authoritative final submission readiness freshly from the validation engine,
 * confirmation snapshot hashes, and consent applicability rules — never trusting client flags.
 */
export function evaluateSubmissionReadiness(params: {
  context: ValidationContext;
  currentApplicationSnapshotHash: string | null;
  liveProductionMode?: boolean;
}): {
  readiness: SubmissionReadinessResult;
  validationRun: ValidationRunRecord;
  validationResults: ValidationResultRecord[];
} {
  const { context } = params;
  const committed = getSubmissionForApplication(context.applicationId, context.ownerUserId);

  const engineOut = runValidationEngine({
    context,
    scope: 'confirmation_gate',
    trigger: 'submission_readiness_check',
  });
  const deduped = deduplicateValidationResults(engineOut.results);

  const blockingIssues = deduped
    .filter((r) => r.status === 'failed' && r.severity === 'blocking' && r.blocksFinalReadiness)
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      technicalReasonCode: r.technicalReasonCode,
      message: r.userMessage,
    }));

  const pendingRequirements = deduped
    .filter((r) => r.status === 'pending')
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      technicalReasonCode: r.technicalReasonCode,
      message: r.userMessage,
    }));

  const warnings = deduped
    .filter((r) => r.severity === 'warning' && r.status !== 'passed')
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      technicalReasonCode: r.technicalReasonCode,
      message: r.userMessage,
    }));

  const staffReviewRequirements = deduped
    .filter((r) => r.status === 'requires_review' || r.severity === 'requires_staff_review')
    .map((r) => r.technicalReasonCode);

  const unconfirmedCategories = REQUIRED_CONFIRMATION_CATEGORIES.filter((cat) => {
    const rec = context.confirmations[cat];
    return !rec || !rec.confirmed || rec.isInvalidated || !rec.snapshotHash;
  });

  const fieldValues: Record<string, string | boolean | null> = {};
  for (const [k, v] of Object.entries(context.fields)) {
    fieldValues[k] = Array.isArray(v.value) ? v.value.join(', ') : v.value;
  }

  const consentSummary = getConsentStatusSummary({
    applicationId: context.applicationId,
    ownerUserId: context.ownerUserId,
    fieldValues,
    currentApplicationSnapshotHash: params.currentApplicationSnapshotHash,
    liveProductionMode: params.liveProductionMode,
  });

  const requiredConsents = consentSummary.requirements
    .filter((r) => r.isApplicable && (r.effectiveMandatoryState === 'mandatory' || r.effectiveMandatoryState === 'conditional'))
    .map((r) => r.definition.consentKey);

  const missingConsents = consentSummary.requirements
    .filter(
      (r) =>
        r.isApplicable &&
        (r.effectiveMandatoryState === 'mandatory' || r.effectiveMandatoryState === 'conditional') &&
        !r.isSatisfied,
    )
    .map((r) => r.definition.consentKey);

  const hasUnavailable = !context.validationServiceAvailable || deduped.some((r) => r.status === 'unavailable');

  let readinessState: SubmissionReadinessState;
  const permittedActions: string[] = ['view_summary'];

  if (committed) {
    readinessState = 'submitted';
    permittedActions.push('view_receipt', 'track_status');
  } else if (hasUnavailable) {
    readinessState = 'unavailable';
    permittedActions.push('retry_validation');
  } else if (context.extractionJobsPendingCount > 0) {
    readinessState = 'processing';
    permittedActions.push('wait_for_processing');
  } else if (blockingIssues.length > 0 || (Boolean(params.liveProductionMode) && consentSummary.hasPendingLegalApprovals)) {
    readinessState = 'blocked';
    permittedActions.push('resolve_blocking_issues', 'edit_category');
  } else if (unconfirmedCategories.length > 0) {
    readinessState = 'incomplete';
    permittedActions.push('confirm_categories', 'edit_category');
  } else if (staffReviewRequirements.length > 0) {
    readinessState = 'ready_for_final_review';
    permittedActions.push('review_application', 'accept_consents');
  } else if (missingConsents.length > 0) {
    readinessState = 'ready_for_consent';
    permittedActions.push('review_application', 'accept_consents');
  } else {
    readinessState = 'ready_for_submission';
    permittedActions.push('prepare_submission', 'submit_application');
  }

  const mapped = mapReadinessStateToDbStatus({
    readinessState,
    currentStatus: committed ? committed.submissionStatus : context.applicationStatus,
  });

  return {
    readiness: {
      applicationId: context.applicationId,
      applicationRevision: context.applicationRevision,
      rulesVersion: context.rulesVersion,
      consentRegistryVersion: CONSENT_REGISTRY_VERSION,
      readinessState,
      mappedDbStatus: mapped.status,
      mappedDbStage: mapped.stage,
      blockingIssues,
      pendingRequirements,
      warnings,
      requiredConfirmations: unconfirmedCategories,
      requiredConsents,
      staffReviewRequirements,
      permittedActions,
      liveSubmissionGateOpen: Boolean(context.liveSubmissionGateOpen),
      externalCdsApiConnected: false,
      evaluatedAt: new Date().toISOString(),
    },
    validationRun: engineOut.run,
    validationResults: engineOut.results,
  };
}
