import type { QuestionnaireDefinition, QuestionnaireQuestion } from './types';

export interface MissingInformationSummary {
  applicationId: string;
  questionnaireId: string;
  rulesVersion: string;
  applicationRevision: number;
  missingRequired: QuestionnaireQuestion[];
  suggestedAwaitingConfirmation: QuestionnaireQuestion[];
  conflicting: QuestionnaireQuestion[];
  invalid: QuestionnaireQuestion[];
  unknownApplicability: QuestionnaireQuestion[];
  staffReviewRequired: QuestionnaireQuestion[];
  alreadyConfirmedSkippedCount: number;
  brokerCorrectionRequested: QuestionnaireQuestion[];
}

export function resolveMissingInformation(
  definition: QuestionnaireDefinition,
): MissingInformationSummary {
  const missingRequired: QuestionnaireQuestion[] = [];
  const suggestedAwaitingConfirmation: QuestionnaireQuestion[] = [];
  const conflicting: QuestionnaireQuestion[] = [];
  const invalid: QuestionnaireQuestion[] = [];
  const unknownApplicability: QuestionnaireQuestion[] = [];
  const staffReviewRequired: QuestionnaireQuestion[] = [];
  const brokerCorrectionRequested: QuestionnaireQuestion[] = [];

  for (const q of definition.questions) {
    if (q.applicabilityState === 'unknown') {
      unknownApplicability.push(q);
      continue;
    }
    if (q.applicabilityState === 'requires_review') {
      staffReviewRequired.push(q);
      continue;
    }
    if (q.selectionReason === 'broker_correction_requested') {
      brokerCorrectionRequested.push(q);
    }
    if (q.hasConflict || q.selectionReason === 'conflicting_evidence') {
      conflicting.push(q);
    }
    if (q.validationErrors.length > 0 || q.selectionReason === 'invalid_value') {
      invalid.push(q);
    }
    if (q.selectionReason === 'suggested_awaiting_confirmation') {
      suggestedAwaitingConfirmation.push(q);
    } else if (
      q.applicabilityState === 'required' &&
      (q.selectionReason === 'missing_required' || q.selectionReason === 'conditional_follow_up')
    ) {
      missingRequired.push(q);
    }
  }

  return {
    applicationId: definition.applicationId,
    questionnaireId: definition.questionnaireId,
    rulesVersion: definition.rulesVersion,
    applicationRevision: definition.applicationRevision,
    missingRequired,
    suggestedAwaitingConfirmation,
    conflicting,
    invalid,
    unknownApplicability,
    staffReviewRequired,
    alreadyConfirmedSkippedCount: definition.completionRequirements.skippedConfirmedCount,
    brokerCorrectionRequested,
  };
}
