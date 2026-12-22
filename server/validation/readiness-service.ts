import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type { DatabaseOnboardingStage as DbStage } from '../../src/lib/validation/schemas';
import { REQUIRED_CONFIRMATION_CATEGORIES } from './confirmation-validator';
import { buildDeterministicResolutionPlan, deduplicateValidationResults } from './validation-error-resolver';
import { summarizeResults } from './validation-engine';
import {
  VALIDATION_ENGINE_VERSION,
  VALIDATION_RULESET_VERSION,
  type ApplicationReadinessAssessment,
  type ApplicationReadinessState,
  type LocalizedText,
  type ValidationContext,
  type ValidationResultRecord,
  type ValidationRunRecord,
} from './types';

function mapReadinessToDbStatus(
  readiness: ApplicationReadinessState,
  currentStatus: ApplicationStatus,
): { status: ApplicationStatus; stage: DbStage } {
  // Never regress already-submitted/reviewed/approved statuses
  if (
    currentStatus === 'submitted' ||
    currentStatus === 'under_review' ||
    currentStatus === 'approved' ||
    currentStatus === 'rejected' ||
    currentStatus === 'withdrawn'
  ) {
    return { status: currentStatus, stage: 'review' };
  }
  if (readiness === 'ready_for_final_review') {
    return { status: 'ready_for_review', stage: 'review' };
  }
  if (readiness === 'processing' || readiness === 'incomplete' || readiness === 'blocked') {
    return { status: 'in_progress', stage: 'complete' };
  }
  return { status: 'in_progress', stage: 'complete' };
}

/**
 * Computes authoritative application readiness deterministically from validation results,
 * confirmation snapshot states, and background extraction status.
 *
 * Guarantees:
 * - Never auto-accepts final consent.
 * - Never claims final submission is completed or CDS account is approved.
 * - Returns 'unavailable' when the validation engine cannot safely evaluate rules.
 */
export function assessApplicationReadiness(params: {
  context: ValidationContext;
  latestRun: ValidationRunRecord | null;
  results: readonly ValidationResultRecord[];
}): ApplicationReadinessAssessment {
  const { context, latestRun, results } = params;
  const deduped = deduplicateValidationResults(results);
  const summary = summarizeResults(results);

  const confirmedCategories: FieldCategory[] = [];
  const unconfirmedCategories: FieldCategory[] = [];
  const invalidatedCategories: FieldCategory[] = [];

  for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
    const rec = context.confirmations[cat];
    if (rec?.isInvalidated) {
      invalidatedCategories.push(cat);
      unconfirmedCategories.push(cat);
    } else if (rec?.confirmed && rec.snapshotHash) {
      confirmedCategories.push(cat);
    } else {
      unconfirmedCategories.push(cat);
    }
  }

  const openBlocking = deduped.filter(
    (r) =>
      r.status === 'failed' &&
      r.severity === 'blocking' &&
      r.blocksFinalReadiness,
  );
  const openStaffReview = deduped.filter(
    (r) => r.status === 'requires_review' || r.severity === 'requires_staff_review',
  );
  const openProcessing = deduped.filter(
    (r) => r.technicalReasonCode === 'DOCUMENT_EXTRACTION_IN_PROGRESS',
  );
  const openUnavailable = deduped.filter((r) => r.status === 'unavailable');

  const reasons: LocalizedText[] = [];
  let readinessState: ApplicationReadinessState;

  if (!context.validationServiceAvailable || openUnavailable.length > 0 || !latestRun) {
    readinessState = 'unavailable';
    reasons.push({
      en: 'Validation results are currently unavailable or not yet run.',
      si: 'වලංගු කිරීමේ ප්‍රතිඵල දැනට නොමැත හෝ තවමත් ධාවනය කර නොමැත.',
      ta: 'சரிபார்ப்பு முடிவுகள் தற்போது இல்லை அல்லது இன்னும் இயக்கப்படவில்லை.',
    });
  } else if (context.extractionJobsPendingCount > 0 || openProcessing.length > 0) {
    readinessState = 'processing';
    reasons.push({
      en: 'Background document extraction is still in progress.',
      si: 'පසුබිම් ලේඛන විශ්ලේෂණය තවමත් ක්‍රියාත්මක වේ.',
      ta: 'பின்னணி ஆவணப் பிரித்தெடுப்பு இன்னும் நடைபெறுகிறது.',
    });
  } else if (openStaffReview.length > 0) {
    readinessState = 'requires_review';
    reasons.push({
      en: `${openStaffReview.length} item(s) require Senfin compliance staff review.`,
      si: `කාර්ය මණ්ඩල සමාලෝචනය අවශ්‍ය අයිතම ${openStaffReview.length} ක් ඇත.`,
      ta: `${openStaffReview.length} உருப்படிகளுக்கு பணியாளர் மதிப்பாய்வு தேவை.`,
    });
  } else if (
    openBlocking.some((b) =>
      b.technicalReasonCode.includes('CONFLICT') ||
      b.technicalReasonCode.includes('INVALID') ||
      b.technicalReasonCode.includes('MISMATCH') ||
      b.technicalReasonCode.includes('PROHIBITED') ||
      b.technicalReasonCode.includes('UNREADABLE') ||
      b.technicalReasonCode.includes('INVALIDATED') ||
      b.technicalReasonCode.includes('OTP'),
    )
  ) {
    readinessState = 'blocked';
    reasons.push({
      en: `${openBlocking.length} blocking validation issue(s) must be resolved.`,
      si: `විසඳිය යුතු අවහිර කරන ගැටළු ${openBlocking.length} ක් ඇත.`,
      ta: `தீர்க்க வேண்டிய தடுப்புச் சிக்கல்கள் ${openBlocking.length} உள்ளன.`,
    });
  } else if (openBlocking.length > 0 || unconfirmedCategories.length > 0) {
    readinessState = 'incomplete';
    reasons.push({
      en: `Complete remaining details and confirm ${unconfirmedCategories.length} remaining category(s).`,
      si: `ඉතිරි විස්තර සම්පූර්ණ කර කාණ්ඩ ${unconfirmedCategories.length} ක් තහවුරු කරන්න.`,
      ta: `மீதமுள்ள விவரங்களை பூர்த்தி செய்து ${unconfirmedCategories.length} பிரிவுகளை உறுதிப்படுத்தவும்.`,
    });
  } else {
    readinessState = 'ready_for_final_review';
    reasons.push({
      en: 'All approved validation checks pass and required categories are confirmed. Final consent and submission happen in Phase 15.',
      si: 'සියලු අනුමත පරීක්ෂාවන් සමත් විය. අවසන් කැමැත්ත සහ ඉදිරිපත් කිරීම අදියර 15 හිදී සිදු වේ.',
      ta: 'அனைத்து அங்கீகரிக்கப்பட்ட சரிபார்ப்புகளும் தேர்ச்சி பெற்றன. இறுதி சம்மதம் மற்றும் சமர்ப்பிப்பு நிலை 15 இல் நடைபெறும்.',
    });
  }

  const mapped = mapReadinessToDbStatus(readinessState, context.applicationStatus);
  const plan = buildDeterministicResolutionPlan(results);
  const firstStep = plan[0] ?? null;

  return {
    applicationId: context.applicationId,
    readinessState,
    mappedDbStatus: mapped.status,
    mappedDbStage: mapped.stage,
    rulesVersion: VALIDATION_RULESET_VERSION,
    validationEngineVersion: VALIDATION_ENGINE_VERSION,
    referenceDataVersion: context.referenceDataVersion,
    applicationRevision: context.applicationRevision,
    lastValidationRunId: latestRun?.runId ?? null,
    lastValidatedAt: latestRun?.completedAt ?? null,
    isStale: Boolean(latestRun?.isStale),
    summary,
    unconfirmedCategories,
    confirmedCategories,
    invalidatedCategories,
    blockingIssuesCount: openBlocking.length,
    pendingProcessingCount: context.extractionJobsPendingCount + openProcessing.length,
    staffReviewCount: openStaffReview.length,
    canProceedToFinalReview: readinessState === 'ready_for_final_review',
    finalSubmissionEnabled: false,
    externalCdsSubmissionClaimed: false,
    autoConsentAccepted: false,
    reasons,
    nextAction: firstStep
      ? {
          actionType: firstStep.actionType,
          targetFieldKey: firstStep.targetFieldKey,
          targetCategoryKey:
            firstStep.categoryKey !== 'documents' && firstStep.categoryKey !== 'application'
              ? firstStep.categoryKey
              : null,
          targetDocumentType: firstStep.targetDocumentType,
          label: firstStep.label,
        }
      : null,
  };
}
