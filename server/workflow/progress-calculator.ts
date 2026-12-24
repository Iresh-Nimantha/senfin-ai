import {
  isApplicationStatusEditableByApplicant,
  mapUiStageToDbStage,
  UI_ONBOARDING_STAGES,
} from '../../src/lib/onboarding/stage-mapping';
import {
  resolveActiveUiStageFromProgress,
  STAGE_LOCALIZED_LABELS,
} from './stage-mapper';
import type {
  ResolvedCategoryState,
  ResolvedDocumentRequirement,
  ResolvedFieldRequirement,
  StageProgressItem,
  StageProgressState,
  WorkflowInputState,
  WorkflowProgressSummary,
} from './types';

/**
 * Calculates five-stage onboarding progress strictly from authoritative requirements
 * (never from chat message count or visited tabs).
 */
export function calculateWorkflowProgress(params: {
  state: WorkflowInputState;
  documents: ResolvedDocumentRequirement[];
  fields: ResolvedFieldRequirement[];
  categories: ResolvedCategoryState[];
}): WorkflowProgressSummary {
  const { state, documents, fields, categories } = params;
  const appSubmittedOrBeyond =
    Boolean(state.application) &&
    !isApplicationStatusEditableByApplicant(state.application!.status);

  // Stage 1: Authentication & contact verification
  const s1Required = state.phoneVerificationRequired === false ? 2 : 3; // Google auth + SMS OTP + Application initialized
  let s1Completed = 0;
  const s1Blockers: string[] = [];
  if (state.isAuthenticated) s1Completed += 1;
  else s1Blockers.push('Google authentication required.');
  if (state.phoneVerificationRequired !== false && state.phoneVerified) s1Completed += 1;
  else if (state.phoneVerificationRequired !== false) s1Blockers.push('Sri Lankan mobile OTP verification required.');
  if (state.application) s1Completed += 1;
  else if (!state.featureGates.liveOnboardingEnabled) s1Blockers.push('Application initialization is gated pending security verification.');
  else s1Blockers.push('Initialize CDS application to proceed.');

  const s1State: StageProgressState =
    s1Completed === s1Required
      ? 'completed'
      : s1Completed > 0
        ? 'in_progress'
        : 'not_started';

  // Stage 2: Required document collection
  const requiredDocs = documents.filter((d) => d.applicability === 'required');
  const uploadedRequiredDocs = requiredDocs.filter((d) => d.uploaded && d.qualityState !== 'needs_retake' && d.qualityState !== 'unreadable');
  const docQualityIssues = requiredDocs.filter((d) => d.qualityState === 'needs_retake' || d.qualityState === 'unreadable');
  const s2Blockers: string[] = [];
  if (!state.application) {
    s2Blockers.push('Complete Stage 1 first.');
  } else if (!state.featureGates.documentUploadsEnabled && uploadedRequiredDocs.length < requiredDocs.length) {
    s2Blockers.push('Secure document upload pipeline is scheduled for Phase 10.');
  }
  for (const issue of docQualityIssues) {
    s2Blockers.push(`Replace unreadable document: ${issue.displayName.en}`);
  }
  const s2State: StageProgressState = appSubmittedOrBeyond
    ? 'completed'
    : !state.application
      ? 'blocked'
      : docQualityIssues.length > 0
        ? 'requires_attention'
        : requiredDocs.length > 0 && uploadedRequiredDocs.length === requiredDocs.length
          ? 'completed'
          : uploadedRequiredDocs.length > 0
            ? 'in_progress'
            : !state.featureGates.documentUploadsEnabled
              ? 'blocked'
              : 'not_started';

  // Stage 3: Intelligent document extraction & analysis
  const uploadedDocs = documents.filter((d) => d.uploaded);
  const failedExtraction = uploadedDocs.filter((d) => d.extractionStatus === 'failed');
  const activeExtraction = uploadedDocs.filter(
    (d) => d.extractionStatus === 'queued' || d.extractionStatus === 'processing',
  );
  const completedExtraction = uploadedDocs.filter((d) => d.extractionStatus === 'completed');
  const s3Blockers: string[] = [];
  if (failedExtraction.length > 0) {
    s3Blockers.push(`${failedExtraction.length} document extraction job(s) failed.`);
  }
  if (!state.featureGates.extractionPipelineEnabled && uploadedDocs.length > 0 && completedExtraction.length < uploadedDocs.length) {
    s3Blockers.push('OCR and vision extraction pipeline is scheduled for Phase 11.');
  }
  const s3State: StageProgressState = appSubmittedOrBeyond
    ? 'completed'
    : !state.application || uploadedDocs.length === 0
      ? 'not_started'
      : failedExtraction.length > 0
        ? 'requires_attention'
        : activeExtraction.length > 0
          ? 'waiting'
          : completedExtraction.length === uploadedDocs.length
            ? 'completed'
            : !state.featureGates.extractionPipelineEnabled
              ? 'blocked'
              : 'in_progress';

  // Stage 4: Missing information, validation & category confirmations (excluding final consent)
  const infoCategories = categories.filter((c) => c.categoryKey !== 'consent');
  const stage4RequiredFields = fields.filter(
    (f) => f.categoryKey !== 'consent' && f.applicability === 'required',
  );
  const stage4CompletedFields = stage4RequiredFields.filter((f) => f.hasValue && !f.hasConflict);
  const stage4Conflicts = stage4RequiredFields.filter((f) => f.hasConflict);
  const unconfirmedCount = infoCategories.filter((c) => c.requiredFieldCount > 0 && !c.confirmed).length;
  const s4Blockers: string[] = [];
  if (stage4Conflicts.length > 0) {
    s4Blockers.push(`${stage4Conflicts.length} conflicting field(s) require explicit resolution.`);
  }
  if (unconfirmedCount > 0 && state.application) {
    s4Blockers.push(`${unconfirmedCount} category confirmation(s) pending.`);
  }
  const s4State: StageProgressState = appSubmittedOrBeyond
    ? 'completed'
    : !state.application
      ? 'blocked'
      : stage4Conflicts.length > 0
        ? 'requires_attention'
        : stage4RequiredFields.length > 0 &&
            stage4CompletedFields.length === stage4RequiredFields.length &&
            unconfirmedCount === 0
          ? 'completed'
          : stage4CompletedFields.length > 0
            ? 'in_progress'
            : 'not_started';

  // Stage 5: Final review, consent & submission
  const hasConsent = state.acceptedConsentKeys.includes('cds_terms_consent');
  const s5Blockers: string[] = [];
  if (!appSubmittedOrBeyond) {
    if (!hasConsent) s5Blockers.push('Explicit consent acceptance required.');
    if (!state.featureGates.finalSubmissionEnabled) {
      s5Blockers.push('Final submission is scheduled for Phase 15.');
    }
  }
  const s5State: StageProgressState = appSubmittedOrBeyond
    ? 'completed'
    : s4State === 'completed' && s2State === 'completed' && hasConsent && state.featureGates.finalSubmissionEnabled
      ? 'in_progress'
      : 'blocked';

  const rawStages: Array<{
    stageId: StageProgressItem['stageId'];
    requiredCount: number;
    completedCount: number;
    state: StageProgressState;
    blockingReasons: string[];
  }> = [
    { stageId: 'identity_contact', requiredCount: s1Required, completedCount: s1Completed, state: s1State, blockingReasons: s1Blockers },
    { stageId: 'document_collection', requiredCount: requiredDocs.length, completedCount: uploadedRequiredDocs.length, state: s2State, blockingReasons: s2Blockers },
    { stageId: 'extraction_comparison', requiredCount: Math.max(uploadedDocs.length, 0), completedCount: completedExtraction.length, state: s3State, blockingReasons: s3Blockers },
    { stageId: 'missing_info_validation', requiredCount: stage4RequiredFields.length, completedCount: stage4CompletedFields.length, state: s4State, blockingReasons: s4Blockers },
    { stageId: 'review_consent_submission', requiredCount: 2, completedCount: (hasConsent ? 1 : 0) + (appSubmittedOrBeyond ? 1 : 0), state: s5State, blockingReasons: s5Blockers },
  ];

  const stages: StageProgressItem[] = rawStages.map((entry, idx) => {
    const def = UI_ONBOARDING_STAGES[idx];
    const localized = STAGE_LOCALIZED_LABELS[entry.stageId];
    return {
      stageId: entry.stageId,
      order: def.order,
      mappedDbStage: mapUiStageToDbStage(entry.stageId),
      labels: localized.labels,
      shortLabels: localized.shortLabels,
      state: entry.state,
      requiredCount: entry.requiredCount,
      completedCount: entry.completedCount,
      blockingReasons: entry.blockingReasons,
    };
  });

  const requiredRequirementsTotal = stages.reduce((sum, s) => sum + s.requiredCount, 0);
  const requiredRequirementsCompleted = stages.reduce((sum, s) => sum + Math.min(s.completedCount, s.requiredCount), 0);
  const percentage =
    requiredRequirementsTotal > 0
      ? Math.round((requiredRequirementsCompleted / requiredRequirementsTotal) * 100)
      : 0;

  const active = resolveActiveUiStageFromProgress({
    stages,
    authoritativeDbStage: state.application?.dbStage ?? null,
  });

  return {
    stages,
    currentUiStage: active.uiStage,
    mappedDbStage: active.mappedDbStage,
    requiredRequirementsTotal,
    requiredRequirementsCompleted,
    percentage,
    modelNote:
      'Progress is calculated strictly from applicable approved requirements, uploaded documents, extraction jobs, and category confirmations — never from message count.',
  };
}
