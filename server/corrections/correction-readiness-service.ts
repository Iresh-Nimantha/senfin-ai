import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { SubmissionRecord } from '../submission/types';
import type { ValidationContext } from '../validation/types';
import { evaluateConsentForResubmission } from './correction-confirmation-service';
import { isActiveCorrectionStatus, isItemApplicantSatisfied } from './correction-lifecycle';
import { computeCorrectionDiffReport } from './correction-diff-service';
import {
  getWorkingRevisionForApp,
  listCorrectionRequestsForApp,
} from './correction-repository';
import { buildCorrectionScopePolicy } from './correction-scope-policy';
import { runFullCorrectionValidation } from './correction-validation-service';
import type {
  CorrectionProgressMetrics,
  CorrectionReadinessReport,
  CorrectionReadinessState,
} from './types';

/**
 * Authoritative CorrectionReadinessService.
 * Distinguishes applicant-side completion from broker acceptance:
 * applicantCompletionPercentage may reach 100%, while brokerResolutionPercentage
 * ONLY advances when authorized staff formally accepts items.
 */
export function evaluateCorrectionReadiness(params: {
  applicationId: string;
  ownerUserId: string;
  originalSubmission: SubmissionRecord;
  baseValidationContext: ValidationContext;
  renewedConsentVersions?: Record<string, string>;
  nowIso?: string;
}): CorrectionReadinessReport {
  const requests = listCorrectionRequestsForApp(params.applicationId, params.ownerUserId);
  const activeRequests = requests.filter((r) => isActiveCorrectionStatus(r.requestStatus));
  const workingRev = getWorkingRevisionForApp(params.applicationId, params.ownerUserId);
  const now = params.nowIso ?? new Date().toISOString();

  if (activeRequests.length === 0) {
    const anyResubmitted = requests.some((r) => r.requestStatus === 'resubmitted');
    return {
      applicationId: params.applicationId,
      workingRevisionId: workingRev?.workingRevisionId ?? null,
      workingRevisionNumber: workingRev?.workingRevisionNumber ?? 0,
      activeRequestIds: [],
      readinessState: anyResubmitted ? 'resubmitted' : 'unavailable',
      progress: {
        totalApplicableItems: 0,
        applicantCompletedItems: 0,
        pendingProcessingItems: 0,
        outstandingValidationIssues: 0,
        requiredReconfirmations: 0,
        completedReconfirmations: 0,
        outstandingConsents: 0,
        applicantCompletionPercentage: anyResubmitted ? 100 : 0,
        staffAcceptedItems: requests
          .flatMap((r) => r.correctionItems)
          .filter((i) => i.staffAccepted).length,
        brokerResolutionPercentage: 0,
      },
      blockingItemIds: [],
      processingItemIds: [],
      validationResults: [],
      requiredReconfirmationCategories: [],
      consentEvaluations: [],
      requiresStaffReview: false,
      staffReviewReasons: [],
      permittedActions: [],
      evaluatedAt: now,
    };
  }

  const scope = buildCorrectionScopePolicy({
    applicationId: params.applicationId,
    originalSubmissionId: params.originalSubmission.submissionId,
    requests: activeRequests,
  });

  const allActiveItems = activeRequests
    .flatMap((r) => r.correctionItems)
    .filter((i) => i.itemStatus !== 'cancelled');

  const processingItemIds = allActiveItems
    .filter((i) => i.itemStatus === 'processing')
    .map((i) => i.correctionItemId);

  const applicantCompletedItems = allActiveItems.filter((i) => isItemApplicantSatisfied(i)).length;
  const staffAcceptedItems = allActiveItems.filter((i) => i.staffAccepted).length;
  const blockingItemIds = allActiveItems
    .filter((i) => i.requiredState === 'required' && !isItemApplicantSatisfied(i))
    .map((i) => i.correctionItemId);

  const requiredReconfirmationCategories = scope.requiredReconfirmationCategories.filter(
    (cat) => !workingRev?.reconfirmedCategories[cat],
  ) as FieldCategory[];
  const completedReconfirmations =
    scope.requiredReconfirmationCategories.length - requiredReconfirmationCategories.length;

  const changedFieldKeys = workingRev ? Object.keys(workingRev.proposedFieldValues) : [];
  const replacedDocumentTypes = workingRev
    ? Object.keys(workingRev.replacementDocuments).filter((dt) =>
        workingRev.replacementDocuments[dt].some((v) => v.isActive),
      )
    : [];

  const diffReport = workingRev
    ? computeCorrectionDiffReport({
        originalSubmission: params.originalSubmission,
        workingRevision: workingRev,
        requests: activeRequests,
        nowIso: now,
      })
    : null;

  const consentEvaluations = evaluateConsentForResubmission({
    originalSubmission: params.originalSubmission,
    changedFieldKeys,
    changedDeclarationKeys: diffReport?.changedDeclarationKeys ?? [],
    replacedDocumentTypes,
    renewedConsentVersions: params.renewedConsentVersions,
  });
  const outstandingConsents = consentEvaluations.filter(
    (c) => c.isApplicable && c.requiresRenewal,
  ).length;

  const validationResults = workingRev
    ? runFullCorrectionValidation({
        baseContext: params.baseValidationContext,
        originalSubmission: params.originalSubmission,
        workingRevision: workingRev,
      })
    : [];

  const blockingValidationCount = validationResults.filter(
    (v) => v.severity === 'blocking' && v.status === 'failed',
  ).length;
  const staffReviewReasons: string[] = [];
  if (scope.overlappingFieldConflicts.length > 0) {
    staffReviewReasons.push('Conflicting broker correction instructions overlap on one or more fields.');
  }
  if (scope.outdatedRequestIds.length > 0) {
    staffReviewReasons.push('One or more correction requests reference an outdated submission version.');
  }

  let readinessState: CorrectionReadinessState = 'incomplete';
  if (processingItemIds.length > 0) {
    readinessState = 'processing';
  } else if (scope.overlappingFieldConflicts.length > 0 || blockingValidationCount > 0) {
    readinessState = 'blocked';
  } else if (staffReviewReasons.length > 0) {
    readinessState = 'requires_review';
  } else if (
    blockingItemIds.length === 0 &&
    requiredReconfirmationCategories.length === 0 &&
    outstandingConsents === 0
  ) {
    readinessState = 'ready_for_resubmission';
  }

  const totalItems = allActiveItems.length;
  const progress: CorrectionProgressMetrics = {
    totalApplicableItems: totalItems,
    applicantCompletedItems,
    pendingProcessingItems: processingItemIds.length,
    outstandingValidationIssues: blockingValidationCount,
    requiredReconfirmations: scope.requiredReconfirmationCategories.length,
    completedReconfirmations,
    outstandingConsents,
    applicantCompletionPercentage:
      totalItems > 0 ? Math.round((applicantCompletedItems / totalItems) * 100) : 0,
    staffAcceptedItems,
    brokerResolutionPercentage:
      totalItems > 0 ? Math.round((staffAcceptedItems / totalItems) * 100) : 0,
  };

  const permittedActions: string[] = [];
  if (scope.editableFieldKeys.length > 0) permittedActions.push('edit_authorized_fields');
  if (scope.replaceableDocumentTypes.length > 0) permittedActions.push('upload_replacement_documents');
  if (scope.requiredClarificationItemIds.length > 0) permittedActions.push('send_clarification_response');
  if (requiredReconfirmationCategories.length > 0) permittedActions.push('reconfirm_affected_categories');
  if (outstandingConsents > 0) permittedActions.push('renew_applicable_consents');
  if (readinessState === 'ready_for_resubmission') permittedActions.push('prepare_resubmission');

  return {
    applicationId: params.applicationId,
    workingRevisionId: workingRev?.workingRevisionId ?? null,
    workingRevisionNumber: workingRev?.workingRevisionNumber ?? 0,
    activeRequestIds: activeRequests.map((r) => r.correctionRequestId),
    readinessState,
    progress,
    blockingItemIds,
    processingItemIds,
    validationResults,
    requiredReconfirmationCategories,
    consentEvaluations,
    requiresStaffReview: staffReviewReasons.length > 0,
    staffReviewReasons,
    permittedActions,
    evaluatedAt: now,
  };
}
