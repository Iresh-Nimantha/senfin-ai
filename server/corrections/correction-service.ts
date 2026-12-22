export {
  CORRECTION_ENGINE_VERSION,
  CORRECTION_RULESET_VERSION,
  CORRECTION_ITEM_TYPES,
  CORRECTION_REASON_CODES,
  CORRECTION_LIFECYCLE_STATES,
} from './types';
export {
  CORRECTION_TYPE_REGISTRY,
  CORRECTION_REASON_REGISTRY,
  canTransitionCorrectionState,
  isActiveCorrectionStatus,
  resolveApplicationStatusDuringCorrection,
} from './correction-lifecycle';
export {
  buildCorrectionScopePolicy,
  isFieldEditableInScope,
  isDocumentUploadPermittedInScope,
} from './correction-scope-policy';
export {
  authorizeStaffCorrectionAction,
  authorizeApplicantCorrectionAccess,
} from './correction-authorization';
export {
  issueFormalCorrectionRequest,
  getApplicantActiveCorrectionRequests,
  staffUpdateCorrectionLifecycle,
  getScopeForApplication,
} from './correction-request-service';
export {
  listCorrectionItemsForApp,
  prioritizeCorrectionItems,
  updateCorrectionItemStatus,
  evaluateItemApplicantCompletion,
} from './correction-item-service';
export { ensureWorkingRevision, bumpWorkingRevision } from './correction-working-revision';
export { applyTargetedFieldCorrection } from './correction-field-service';
export {
  registerReplacementDocumentVersion,
  applyReplacementExtractionResult,
  compareReplacementCandidates,
} from './correction-document-service';
export { submitApplicantClarificationResponse } from './correction-clarification-service';
export { computeCorrectionDiffReport } from './correction-diff-service';
export {
  reconfirmCorrectionCategory,
  evaluateConsentForResubmission,
} from './correction-confirmation-service';
export {
  runIncrementalCorrectionValidation,
  runFullCorrectionValidation,
  buildWorkingValidationContext,
} from './correction-validation-service';
export { evaluateCorrectionReadiness } from './correction-readiness-service';
export {
  prepareApplicationResubmission,
  executeAtomicResubmission,
} from './correction-resubmission-service';
export { resolveCorrectionRecoveryState } from './correction-recovery';
export {
  getWorkingRevisionForApp,
  getSubmissionVersionHistoryView,
  listSubmissionVersionsForApp,
  listCorrectionRequestsForApp,
  listCorrectionAuditEvents,
  resetCorrectionStoresForTests,
} from './correction-repository';
