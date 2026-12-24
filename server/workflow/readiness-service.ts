import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import type {
  ResolvedCategoryState,
  ResolvedDocumentRequirement,
  ResolvedFieldRequirement,
  SubmissionReadinessReport,
  WorkflowInputState,
} from './types';

/**
 * Evaluates submission readiness deterministically against all requirements,
 * conflicts, confirmations, consent, application status, and Phase 15 gating.
 */
export function evaluateSubmissionReadiness(params: {
  state: WorkflowInputState;
  documents: ResolvedDocumentRequirement[];
  fields: ResolvedFieldRequirement[];
  categories: ResolvedCategoryState[];
}): SubmissionReadinessReport {
  const { state, documents, fields, categories } = params;
  const readyItems: string[] = [];
  const blockers: SubmissionReadinessReport['blockers'] = [];

  if (state.isAuthenticated) {
    readyItems.push('Authenticated Google account session verified.');
  } else {
    blockers.push({
      code: 'AUTH_REQUIRED',
      category: 'auth',
      message: 'Sign in with Google to continue.',
      stageId: 'identity_contact',
    });
  }

  if (state.phoneVerified) {
    readyItems.push('Sri Lankan mobile number verified via SMS OTP.');
  } else if (state.phoneVerificationRequired !== false) {
    blockers.push({
      code: 'PHONE_VERIFICATION_REQUIRED',
      category: 'auth',
      message: 'Verify your Sri Lankan (+94) mobile number via SMS OTP.',
      stageId: 'identity_contact',
    });
  }

  if (!state.application) {
    blockers.push({
      code: 'APPLICATION_MISSING',
      category: 'status',
      message: 'No active CDS registration application has been initialized yet.',
      stageId: 'identity_contact',
    });
    return {
      canSubmit: false,
      readinessStatus: 'blocked_requirements',
      readyItems,
      blockers,
      expectedRevision: null,
      applicationStatus: null,
      note: 'Final broker submission does not equal official CDS account approval.',
    };
  }

  if (!isApplicationStatusEditableByApplicant(state.application.status)) {
    return {
      canSubmit: false,
      readinessStatus: 'locked_status',
      readyItems,
      blockers: [
        {
          code: 'STATUS_LOCKED',
          category: 'status',
          message: `Application is already in '${state.application.status}' status and cannot be resubmitted.`,
          stageId: 'review_consent_submission',
        },
      ],
      expectedRevision: state.application.revision,
      applicationStatus: state.application.status,
      note: 'Submitted, under review, and terminal applications remain locked for applicant modification.',
    };
  }

  const requiredDocs = documents.filter((d) => d.applicability === 'required');
  const missingDocs = requiredDocs.filter((d) => !d.uploaded);
  const qualityIssueDocs = requiredDocs.filter(
    (d) => d.qualityState === 'needs_retake' || d.qualityState === 'unreadable',
  );
  const failedExtractionDocs = documents.filter((d) => d.uploaded && d.extractionStatus === 'failed');
  const activeExtractionDocs = documents.filter(
    (d) => d.uploaded && (d.extractionStatus === 'queued' || d.extractionStatus === 'processing'),
  );

  if (requiredDocs.length > 0 && missingDocs.length === 0) {
    readyItems.push('All currently applicable required documents are uploaded.');
  }
  for (const doc of missingDocs) {
    blockers.push({
      code: `DOC_MISSING:${doc.documentType}`,
      category: 'documents',
      message: `Upload required document: ${doc.displayName.en}.`,
      stageId: 'document_collection',
    });
  }
  for (const doc of qualityIssueDocs) {
    blockers.push({
      code: `DOC_QUALITY:${doc.documentType}`,
      category: 'documents',
      message: `Replace unreadable document: ${doc.displayName.en}.`,
      stageId: 'document_collection',
    });
  }
  for (const doc of failedExtractionDocs) {
    blockers.push({
      code: `EXTRACTION_FAILED:${doc.documentType}`,
      category: 'extraction',
      message: `Extraction failed for ${doc.displayName.en}.`,
      stageId: 'extraction_comparison',
    });
  }
  for (const doc of activeExtractionDocs) {
    blockers.push({
      code: `EXTRACTION_IN_PROGRESS:${doc.documentType}`,
      category: 'extraction',
      message: `Wait for extraction to finish for ${doc.displayName.en}.`,
      stageId: 'extraction_comparison',
    });
  }

  const conflicts = fields.filter((f) => f.hasConflict);
  for (const field of conflicts) {
    blockers.push({
      code: `FIELD_CONFLICT:${field.fieldKey}`,
      category: 'conflicts',
      message: `Resolve conflicting evidence for ${field.labels.en}.`,
      stageId: 'missing_info_validation',
    });
  }

  const missingFields = fields.filter((f) => f.applicability === 'required' && !f.hasValue);
  if (missingFields.length === 0 && conflicts.length === 0) {
    readyItems.push('All applicable required fields are populated without conflicts.');
  }
  for (const field of missingFields) {
    if (field.fieldKey === 'cds_terms_consent') {
      continue;
    }
    blockers.push({
      code: `FIELD_MISSING:${field.fieldKey}`,
      category: field.categoryKey === 'compliance' ? 'compliance' : 'fields',
      message: `Provide required value: ${field.labels.en}.`,
      stageId: 'missing_info_validation',
    });
  }

  const unconfirmedCategories = categories.filter(
    (c) => c.categoryKey !== 'consent' && c.requiredFieldCount > 0 && !c.confirmed,
  );
  if (unconfirmedCategories.length === 0) {
    readyItems.push('All applicable information categories are confirmed.');
  }
  for (const cat of unconfirmedCategories) {
    blockers.push({
      code: `CATEGORY_UNCONFIRMED:${cat.categoryKey}`,
      category: 'confirmations',
      message: cat.confirmationInvalidated
        ? `Reconfirm ${cat.title.en} after recent changes.`
        : `Confirm ${cat.title.en}.`,
      stageId: 'missing_info_validation',
    });
  }

  if (state.acceptedConsentKeys.includes('cds_terms_consent')) {
    readyItems.push('Approved CDS terms and privacy consent recorded.');
  } else {
    blockers.push({
      code: 'CONSENT_REQUIRED',
      category: 'consent',
      message: 'Accept approved CDS registration terms and data privacy consent explicitly.',
      stageId: 'review_consent_submission',
    });
  }

  const hasRequirementBlockers = blockers.length > 0;
  if (!state.featureGates.finalSubmissionEnabled) {
    blockers.push({
      code: 'PHASE_15_SUBMISSION_GATE',
      category: 'phase_gate',
      message: 'Final submission is scheduled for Phase 15 and remains disabled until consent/submission verification completes.',
      stageId: 'review_consent_submission',
    });
  }

  return {
    canSubmit: blockers.length === 0,
    readinessStatus:
      blockers.length === 0
        ? 'ready'
        : hasRequirementBlockers
          ? 'blocked_requirements'
          : 'blocked_future_phase',
    readyItems,
    blockers,
    expectedRevision: state.application.revision,
    applicationStatus: state.application.status,
    note: 'Submission sends your application for Senfin broker review and does not constitute official CDS account approval.',
  };
}
