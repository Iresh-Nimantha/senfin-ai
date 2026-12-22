import { REGISTRATION_FIELD_REGISTRY, type FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CATEGORY_LABELS } from '../workflow/field-registry';
import { getConsentStatusSummary } from '../consent/consent-service';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../validation/confirmation-validator';
import { summarizeResults } from '../validation/validation-engine';
import { deduplicateValidationResults } from '../validation/validation-error-resolver';
import type { ValidationContext, ValidationResultRecord } from '../validation/types';
import { resolveBrokerHandoverSummary, type ExistingBrokerAssignment } from './broker-handover-service';
import { isApplicationEditableByApplicant } from './submission-authorization';
import { getSubmissionForApplication } from './submission-repository';
import { CONSENT_REGISTRY_VERSION } from '../consent/types';
import type {
  ApplicationSummary,
  ApplicationSummaryCategory,
  ApplicationSummaryDocumentItem,
  SubmissionReadinessState,
} from './types';

function normalizeScalar(value: string | boolean | string[] | null): string | boolean | null {
  if (Array.isArray(value)) return value.join(', ');
  return value;
}

function maskDisplayValue(value: string | boolean | string[] | null, sensitivity: string): string | null {
  const norm = normalizeScalar(value);
  if (norm === null || norm === undefined || norm === '') return null;
  if (typeof norm === 'boolean') return norm ? 'Yes' : 'No';
  if (sensitivity === 'restricted_identity' || sensitivity === 'restricted_financial') {
    return norm.length > 4 ? `••••${norm.slice(-4)}` : '••••';
  }
  return norm;
}

/**
 * Authoritative ApplicationSummary builder strictly from server-side ValidationContext,
 * consent repository, and submission records — NEVER from conversation memory.
 */
export function buildApplicationSummary(params: {
  context: ValidationContext;
  validationResults: readonly ValidationResultRecord[];
  applicantDisplayName: string;
  readinessState: SubmissionReadinessState;
  currentApplicationSnapshotHash: string | null;
  existingBrokerAssignment?: ExistingBrokerAssignment | null;
  liveProductionMode?: boolean;
}): ApplicationSummary {
  const { context } = params;
  const deduped = deduplicateValidationResults(params.validationResults);
  const validationSummary = summarizeResults(params.validationResults);
  const committed = getSubmissionForApplication(context.applicationId, context.ownerUserId);
  const editable = isApplicationEditableByApplicant({
    applicationStatus: committed ? committed.submissionStatus : context.applicationStatus,
    hasCommittedSubmission: Boolean(committed),
  });

  const fieldDefsByKey = new Map(REGISTRATION_FIELD_REGISTRY.map((d) => [d.fieldKey, d]));

  const categoryKeys = Object.keys(CATEGORY_LABELS) as FieldCategory[];
  const categories: ApplicationSummaryCategory[] = categoryKeys
    .map((cat) => {
      const catFields = Object.values(context.fields).filter((f) => f.categoryKey === cat);
      if (catFields.length === 0 && !REQUIRED_CONFIRMATION_CATEGORIES.includes(cat)) {
        return null;
      }
      const catResults = deduped.filter((r) => r.categoryKey === cat);
      const blockingCount = catResults.filter(
        (r) => r.severity === 'blocking' && r.status === 'failed',
      ).length;
      const warningCount = catResults.filter(
        (r) => r.severity === 'warning' && r.status !== 'passed',
      ).length;
      const reviewCount = catResults.filter(
        (r) => r.severity === 'requires_staff_review' && r.status === 'requires_review',
      ).length;
      const pendingCount = catResults.filter((r) => r.status === 'pending').length;

      let validationStatus: ApplicationSummaryCategory['validationStatus'] = 'valid';
      if (reviewCount > 0) validationStatus = 'requires_review';
      else if (context.extractionJobsPendingCount > 0 && cat === 'personal')
        validationStatus = 'processing';
      else if (blockingCount > 0) validationStatus = 'blocked';
      else if (warningCount > 0) validationStatus = 'warning';
      else if (pendingCount > 0) validationStatus = 'pending';

      const conf = context.confirmations[cat];
      const isRequired = REQUIRED_CONFIRMATION_CATEGORIES.includes(cat);
      const confirmationStatus: ApplicationSummaryCategory['confirmationStatus'] = !isRequired
        ? 'not_required'
        : conf?.isInvalidated
          ? 'invalidated'
          : conf?.confirmed
            ? 'confirmed'
            : 'unconfirmed';

      return {
        categoryKey: cat,
        title: CATEGORY_LABELS[cat],
        fields: catFields.map((f) => {
          const def = fieldDefsByKey.get(f.fieldKey);
          return {
            fieldKey: f.fieldKey,
            label: def?.labels ?? {
              en: f.fieldKey.replaceAll('_', ' '),
              si: f.fieldKey.replaceAll('_', ' '),
              ta: f.fieldKey.replaceAll('_', ' '),
            },
            maskedDisplayValue: maskDisplayValue(f.value, f.sensitivity),
            hasValue: f.value !== null && f.value !== undefined && f.value !== '',
            origin: f.origin,
            sensitivity: f.sensitivity,
            isConfirmed: f.isConfirmed,
            hasConflict: f.hasConflict,
          };
        }),
        confirmationStatus,
        snapshotHashPrefix: conf?.snapshotHash ? conf.snapshotHash.slice(0, 8) : null,
        validationStatus,
        blockingCount,
        warningCount,
        editable,
      } satisfies ApplicationSummaryCategory;
    })
    .filter((c): c is ApplicationSummaryCategory => c !== null);

  // Active (non-replaced) supporting documents only — never expose superseded docs as current
  const activeDocs: ApplicationSummaryDocumentItem[] = context.documents
    .filter((d) => !d.isReplaced)
    .map((d) => ({
      documentId: d.documentId,
      documentType: d.documentType,
      version: d.version,
      uploadStatus: 'uploaded',
      processingStatus: d.status,
      qualityVerdict: d.qualityVerdict,
      replacementRequired: d.qualityVerdict === 'unreadable' || d.qualityVerdict === 'needs_retake',
      legallyVerified: false,
      accessMode: 'private_short_lived',
    }));

  const confirmedCategories = REQUIRED_CONFIRMATION_CATEGORIES.filter(
    (c) => context.confirmations[c]?.confirmed && !context.confirmations[c]?.isInvalidated,
  );
  const invalidatedCategories = REQUIRED_CONFIRMATION_CATEGORIES.filter(
    (c) => context.confirmations[c]?.isInvalidated,
  );
  const unconfirmedCategories = REQUIRED_CONFIRMATION_CATEGORIES.filter(
    (c) => !confirmedCategories.includes(c),
  );

  const outstandingWarnings = deduped
    .filter((r) => r.severity === 'warning' && r.status !== 'passed')
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      message: r.userMessage,
      technicalReasonCode: r.technicalReasonCode,
    }));

  const staffReviewRequirements = deduped
    .filter((r) => r.status === 'requires_review' || r.severity === 'requires_staff_review')
    .map((r) => ({
      ruleId: r.ruleId,
      categoryKey: r.categoryKey,
      reasonCode: r.technicalReasonCode,
      message: r.userMessage,
    }));

  const brokerSummary = resolveBrokerHandoverSummary({
    existingAssignment: params.existingBrokerAssignment,
    staffReviewFlags: staffReviewRequirements.map((r) => r.reasonCode),
  });

  const fieldValues: Record<string, string | boolean | null> = {};
  for (const [k, v] of Object.entries(context.fields)) {
    fieldValues[k] = normalizeScalar(v.value);
  }

  const consentSummary = getConsentStatusSummary({
    applicationId: context.applicationId,
    ownerUserId: context.ownerUserId,
    fieldValues,
    currentApplicationSnapshotHash: params.currentApplicationSnapshotHash,
    liveProductionMode: params.liveProductionMode,
  });

  return {
    applicationId: context.applicationId,
    applicationReference: committed?.submissionReference ?? null,
    applicationStatus: committed ? committed.submissionStatus : context.applicationStatus,
    dbStage: committed ? 'review' : context.dbStage,
    applicationRevision: context.applicationRevision,
    rulesVersion: context.rulesVersion,
    consentRegistryVersion: CONSENT_REGISTRY_VERSION,
    applicantDisplayName: params.applicantDisplayName || 'Applicant',
    categories,
    documentSummary: {
      totalActive: activeDocs.length,
      pendingProcessingCount: context.extractionJobsPendingCount,
      replacementRequiredCount: activeDocs.filter((d) => d.replacementRequired).length,
      items: activeDocs,
    },
    confirmationSummary: {
      confirmedCount: confirmedCategories.length,
      requiredCount: REQUIRED_CONFIRMATION_CATEGORIES.length,
      invalidatedCategories,
      unconfirmedCategories,
    },
    validationSummary,
    outstandingWarnings,
    staffReviewRequirements,
    brokerSummary,
    consentRequirements: consentSummary.requirements,
    readinessState: committed ? 'submitted' : params.readinessState,
    externalCdsApiConnected: false,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Strips sensitive fields before passing summary metadata to conversational LLM prompts.
 */
export function projectSummaryForModel(summary: ApplicationSummary) {
  return {
    applicationId: summary.applicationId,
    applicationReference: summary.applicationReference,
    applicationStatus: summary.applicationStatus,
    readinessState: summary.readinessState,
    applicationRevision: summary.applicationRevision,
    confirmedCount: summary.confirmationSummary.confirmedCount,
    requiredConfirmationsCount: summary.confirmationSummary.requiredCount,
    unconfirmedCategories: summary.confirmationSummary.unconfirmedCategories,
    invalidatedCategories: summary.confirmationSummary.invalidatedCategories,
    blockingCount: summary.validationSummary.blockingCount,
    staffReviewFlags: summary.brokerSummary.staffReviewFlags,
    brokerDisplayName: summary.brokerSummary.brokerDisplayName,
    assignedAdviserName: summary.brokerSummary.assignedAdviserName,
    activeDocumentCount: summary.documentSummary.totalActive,
    pendingConsentKeys: summary.consentRequirements
      .filter((c) => c.isApplicable && !c.isSatisfied)
      .map((c) => c.definition.consentKey),
    externalCdsApiConnected: false,
  };
}
