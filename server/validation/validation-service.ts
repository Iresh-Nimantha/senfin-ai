import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CATEGORY_LABELS } from '../workflow/field-registry';
import { listActiveConfirmationsForUser } from '../confirmation/confirmation-repository';
import { reconcileConfirmationInvalidations } from '../confirmation/confirmation-invalidation';
import { evaluateCategoryConfirmationEligibility } from '../confirmation/confirmation-policy';
import { buildCanonicalCategorySnapshot } from '../confirmation/confirmation-snapshot';
import {
  listAllJobsInMemory,
  listExtractionResultsForApplication,
} from '../extraction/extraction-repository';
import { buildAuthoritativeQuestionnaireForUser } from '../questionnaire/questionnaire-service';
import { safeMaskForField } from '../reconciliation/conflict-detector';
import { listApprovedBanks } from '../reconciliation/bank-reference-service';
import { getOrInitReconciliationState } from '../reconciliation/repository';
import { runIncrementalValidation } from './incremental-validation';
import { assessApplicationReadiness } from './readiness-service';
import { runValidationEngine } from './validation-engine';
import { deduplicateValidationResults } from './validation-error-resolver';
import {
  getLatestValidationForUser,
  getValidationHistoryForUser,
  saveValidationRun,
} from './validation-result-repository';
import {
  VALIDATION_RULESET_VERSION,
  type ApplicationReadinessAssessment,
  type CategoryValidationSummary,
  type ValidationContext,
  type ValidationContextDocumentState,
  type ValidationContextFieldState,
  type ValidationResultRecord,
  type ValidationRunRecord,
  type ValidationRunScope,
} from './types';

export function buildValidationContextForUser(params: {
  applicationId: string;
  userId: string;
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  liveSubmissionGateOpen?: boolean;
  validationServiceAvailable?: boolean;
  brokerCorrectionFieldKeys?: readonly string[];
}): ValidationContext | 'forbidden' {
  const recState = getOrInitReconciliationState(params.applicationId, params.userId);
  if (recState === 'forbidden') return 'forbidden';

  const bundle = buildAuthoritativeQuestionnaireForUser({
    applicationId: params.applicationId,
    userId: params.userId,
    email: params.email,
    emailVerified: params.emailVerified,
    displayName: params.displayName,
    phoneNumber: params.phoneNumber,
    phoneVerified: params.phoneVerified,
    includeConfirmed: true,
    brokerCorrectionFieldKeys: params.brokerCorrectionFieldKeys,
  });
  if (bundle === 'forbidden') return 'forbidden';

  const fields: Record<string, ValidationContextFieldState> = {};
  for (const q of bundle.definition.questions) {
    const val = q.currentValue ?? bundle.existingValues[q.fieldKey] ?? null;
    const isConfirmed = bundle.confirmedFieldKeys.has(q.fieldKey);
    const strVal = typeof val === 'string' ? val : Array.isArray(val) ? val.join(', ') : '';
    const isUnconfirmedSuggestion =
      !isConfirmed &&
      q.suggestedValue !== null &&
      q.suggestedValue !== undefined &&
      q.suggestedValue !== '';

    fields[q.fieldKey] = {
      fieldKey: q.fieldKey,
      categoryKey: q.categoryKey,
      value: val,
      maskedValue: strVal ? safeMaskForField(q.fieldKey, strVal) : null,
      origin: q.sourceReference?.origin ?? 'applicant_entered',
      isConfirmed,
      isUnconfirmedSuggestion,
      hasConflict: q.hasConflict,
      conflictIds: q.conflictIds,
      isInvalid: q.validationErrors.length > 0,
      requiresStaffReview: q.selectionReason === 'staff_review_required',
      sensitivity: q.sensitivityClassification,
      documentId: q.sourceReference?.documentId ?? null,
      documentType: q.sourceReference?.documentType ?? null,
      documentVersion: q.sourceReference?.documentVersion ?? null,
      sourcePage: q.sourceReference?.sourcePage ?? null,
      isUncertain: q.sourceReference?.isUncertain,
    };
  }

  // Derive owner-scoped document states from Phase 11 extraction records when present
  const extResults = listExtractionResultsForApplication(params.applicationId, params.userId);
  const allJobs = listAllJobsInMemory().filter(
    (j) => j.applicationId === params.applicationId && j.ownerUserId === params.userId,
  );
  const docsById = new Map<string, ValidationContextDocumentState>();
  for (const r of extResults) {
    docsById.set(r.documentId, {
      documentId: r.documentId,
      documentType: r.documentType,
      version: r.documentVersion,
      status: 'completed',
      qualityVerdict: 'unknown',
      isReplaced: false,
      uploadedAt: r.completedAt,
    });
  }
  const documents: ValidationContextDocumentState[] = [...docsById.values()];

  const extractionJobsPendingCount = allJobs.filter(
    (j) => j.dbStatus === 'queued' || j.dbStatus === 'processing',
  ).length;
  const extractionJobsFailedCount = allJobs.filter((j) => j.dbStatus === 'failed').length;

  const confirmations: ValidationContext['confirmations'] = {};
  const activeConfirmations = listActiveConfirmationsForUser(params.applicationId, params.userId);
  if (Array.isArray(activeConfirmations)) {
    for (const c of activeConfirmations) {
      confirmations[c.categoryKey] = {
        categoryKey: c.categoryKey,
        confirmed: c.status === 'confirmed',
        snapshotHash: c.snapshotHash,
        confirmedAt: c.confirmedAt,
        confirmedRevision: c.confirmedRevision,
        isInvalidated: c.status === 'invalidated',
        invalidationReason: c.invalidationReason,
      };
    }
  }

  return {
    applicationId: params.applicationId,
    ownerUserId: params.userId,
    applicationRevision: bundle.revision,
    applicationStatus: 'in_progress',
    dbStage: 'complete',
    isEditable: true,
    authenticatedEmail: params.email ?? null,
    phoneNumber: params.phoneNumber ?? null,
    phoneVerified: Boolean(params.phoneVerified),
    phoneVerificationRequired: !params.emailVerified,
    fields,
    documents,
    confirmations,
    consentsAcceptedKeys: [],
    extractionJobsPendingCount,
    extractionJobsFailedCount,
    brokerCorrectionFieldKeys: [...(params.brokerCorrectionFieldKeys ?? [])],
    rulesVersion: VALIDATION_RULESET_VERSION,
    referenceDataVersion: bundle.definition.referenceDataVersion,
    bankRegistryStatus: listApprovedBanks().banks.length > 0 ? 'approved_loaded' : 'pending_approved_seed',
    validationServiceAvailable: params.validationServiceAvailable ?? true,
    liveSubmissionGateOpen: Boolean(params.liveSubmissionGateOpen),
    builtAt: new Date().toISOString(),
  };
}

export function buildCategoryValidationSummaries(
  context: ValidationContext,
  results: readonly ValidationResultRecord[],
): CategoryValidationSummary[] {
  const categories = Object.keys(CATEGORY_LABELS) as FieldCategory[];
  return categories.map((cat) => {
    const catResults = deduplicateValidationResults(
      results.filter((r) => r.categoryKey === cat),
    );
    const blockingCount = catResults.filter((r) => r.severity === 'blocking' && r.status === 'failed').length;
    const warningCount = catResults.filter((r) => r.severity === 'warning' && r.status !== 'passed').length;
    const pendingCount = catResults.filter((r) => r.severity === 'pending' && r.status === 'pending').length;
    const requiresStaffReviewCount = catResults.filter((r) => r.severity === 'requires_staff_review' && r.status === 'requires_review').length;
    const informationalCount = catResults.filter((r) => r.severity === 'informational' && r.status !== 'passed' && r.status !== 'not_applicable').length;

    const catFields = Object.values(context.fields).filter((f) => f.categoryKey === cat);
    const missingRequiredCount = catResults.filter((r) => r.technicalReasonCode.includes('MISSING')).length;
    const unconfirmedSuggestionsCount = catFields.filter((f) => f.isUnconfirmedSuggestion).length;

    const eligibility = evaluateCategoryConfirmationEligibility({
      context,
      categoryKey: cat,
      validationResults: results,
    });

    const conf = context.confirmations[cat];
    const snap = buildCanonicalCategorySnapshot(context, cat);

    let status: CategoryValidationSummary['status'] = 'valid';
    if (requiresStaffReviewCount > 0) status = 'requires_review';
    else if (eligibility.hasPendingProcessing) status = 'processing';
    else if (blockingCount > 0) status = missingRequiredCount > 0 ? 'incomplete' : 'blocked';
    else if (warningCount > 0) status = 'warning';
    else if (pendingCount > 0) status = 'pending_rules';

    return {
      categoryKey: cat,
      title: CATEGORY_LABELS[cat],
      status,
      blockingCount,
      warningCount,
      pendingCount,
      requiresStaffReviewCount,
      informationalCount,
      missingRequiredCount,
      unconfirmedSuggestionsCount,
      confirmationEligible: eligibility.eligible,
      confirmationBlockers: eligibility.blockers,
      confirmed: Boolean(conf?.confirmed && !conf.isInvalidated),
      confirmationInvalidated: Boolean(conf?.isInvalidated),
      invalidationReason: conf?.invalidationReason ?? null,
      snapshotHash: snap.snapshotHash,
      confirmedAt: conf?.confirmedAt ?? null,
    };
  });
}

export interface FullValidationSnapshot {
  context: ValidationContext;
  latestRun: ValidationRunRecord;
  results: ValidationResultRecord[];
  categories: CategoryValidationSummary[];
  readiness: ApplicationReadinessAssessment;
  invalidatedCategories: FieldCategory[];
}

export function evaluateAndPersistValidationForUser(params: {
  applicationId: string;
  userId: string;
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  emailVerified?: boolean;
  scope?: ValidationRunScope;
  trigger?: string;
  categoryKey?: FieldCategory;
  changedFieldKeys?: readonly string[];
  changedDocumentTypes?: readonly string[];
}): FullValidationSnapshot | 'forbidden' {
  const ctx = buildValidationContextForUser({
    applicationId: params.applicationId,
    userId: params.userId,
    email: params.email,
    emailVerified: params.emailVerified,
    displayName: params.displayName,
    phoneNumber: params.phoneNumber,
    phoneVerified: params.phoneVerified,
  });
  if (ctx === 'forbidden') return 'forbidden';

  // Targeted confirmation invalidation check before running validation rules
  const invReport = reconcileConfirmationInvalidations(ctx);
  for (const cat of invReport.invalidatedCategories) {
    if (ctx.confirmations[cat]) {
      ctx.confirmations[cat]!.confirmed = false;
      ctx.confirmations[cat]!.isInvalidated = true;
      ctx.confirmations[cat]!.invalidationReason = invReport.reasonsByCategory[cat] ?? 'snapshot_changed';
    }
  }

  let run: ValidationRunRecord;
  let results: ValidationResultRecord[];

  const scope = params.scope ?? 'full_application';
  if (
    scope === 'incremental' ||
    (params.changedFieldKeys && params.changedFieldKeys.length > 0) ||
    (params.changedDocumentTypes && params.changedDocumentTypes.length > 0)
  ) {
    const inc = runIncrementalValidation({
      context: ctx,
      trigger: params.trigger ?? 'incremental_update',
      changedFieldKeys: params.changedFieldKeys,
      changedDocumentTypes: params.changedDocumentTypes,
      categoryKey: params.categoryKey ?? null,
    });
    run = inc.run;
    const stored = getLatestValidationForUser(params.applicationId, params.userId);
    results = stored === 'forbidden' ? inc.results : stored.results;
  } else {
    const full = runValidationEngine({
      context: ctx,
      scope,
      trigger: params.trigger ?? 'manual_validation',
      targetCategoryKey: params.categoryKey ?? null,
    });
    saveValidationRun({ run: full.run, results: full.results });
    run = full.run;
    results = full.results;
  }

  const categories = buildCategoryValidationSummaries(ctx, results);
  const readiness = assessApplicationReadiness({ context: ctx, latestRun: run, results });

  return {
    context: ctx,
    latestRun: run,
    results,
    categories,
    readiness,
    invalidatedCategories: invReport.invalidatedCategories,
  };
}

export { getLatestValidationForUser, getValidationHistoryForUser };
