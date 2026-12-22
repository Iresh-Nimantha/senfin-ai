import { evaluateCondition } from './conditional-visibility-engine';
import type { QuestionnaireFieldTemplate } from './question-catalog';
import type {
  AnswerValue,
  ApplicabilityState,
  QuestionSelectionReason,
} from './types';
import type { RegistrationFieldState } from '../reconciliation/types';

export interface SelectionEvaluationInput {
  template: QuestionnaireFieldTemplate;
  effectiveValues: Readonly<Record<string, AnswerValue | undefined>>;
  reconciledField?: RegistrationFieldState;
  hasConfirmedValue: boolean;
  hasSuggestedDefault: boolean;
  hasDraftValue: boolean;
  hasBrokerCorrectionRequest: boolean;
  missingRequiredDocument: boolean;
}

export interface SelectionEvaluationOutput {
  applicabilityState: ApplicabilityState;
  selectionReason: QuestionSelectionReason;
  shouldCollectNow: boolean;
}

function isNonEmptyAnswer(val: AnswerValue | undefined): boolean {
  if (val === undefined || val === null) return false;
  if (typeof val === 'boolean') return true;
  if (typeof val === 'string') return val.trim().length > 0;
  if (Array.isArray(val)) return val.length > 0;
  return false;
}

/**
 * Deterministic question selection engine.
 * - Never repeatedly requests already-confirmed fields unless conflicted or broker-requested.
 * - Never skips mandatory requirements silently.
 * - Never interprets `unknown` applicability as `optional`.
 */
export function evaluateQuestionSelection(
  input: SelectionEvaluationInput,
): SelectionEvaluationOutput {
  const { template, effectiveValues, reconciledField } = input;
  const conditionOutcome = evaluateCondition(template.visibilityConditions, effectiveValues);

  if (conditionOutcome === 'false') {
    return {
      applicabilityState: 'not_applicable',
      selectionReason: 'not_applicable',
      shouldCollectNow: false,
    };
  }

  if (conditionOutcome === 'requires_review' || template.requiredState === 'pending_rule_approval') {
    return {
      applicabilityState: 'requires_review',
      selectionReason: 'staff_review_required',
      shouldCollectNow: false,
    };
  }

  if (conditionOutcome === 'unknown') {
    // CRITICAL: unknown is NEVER treated as optional!
    return {
      applicabilityState: 'unknown',
      selectionReason: 'unknown_applicability',
      shouldCollectNow: false,
    };
  }

  // Condition evaluated to 'true' — determine applicability from requiredState
  const isRequired =
    template.requiredState === 'required' || template.requiredState === 'conditional_required';
  const applicabilityState: ApplicabilityState = isRequired ? 'required' : 'optional';

  if (input.hasBrokerCorrectionRequest) {
    return {
      applicabilityState,
      selectionReason: 'broker_correction_requested',
      shouldCollectNow: true,
    };
  }

  if (reconciledField?.hasConflict) {
    return {
      applicabilityState,
      selectionReason: 'conflicting_evidence',
      shouldCollectNow: true,
    };
  }

  if (reconciledField?.status === 'invalid') {
    return {
      applicabilityState,
      selectionReason: 'invalid_value',
      shouldCollectNow: true,
    };
  }

  if (input.missingRequiredDocument) {
    return {
      applicabilityState,
      selectionReason: 'document_required',
      shouldCollectNow: true,
    };
  }

  if (input.hasConfirmedValue && isNonEmptyAnswer(effectiveValues[template.fieldKey])) {
    return {
      applicabilityState,
      selectionReason: 'already_confirmed',
      shouldCollectNow: false,
    };
  }

  if (input.hasSuggestedDefault) {
    return {
      applicabilityState,
      selectionReason: 'suggested_awaiting_confirmation',
      shouldCollectNow: true,
    };
  }

  const hasCurrentVal = isNonEmptyAnswer(effectiveValues[template.fieldKey]);
  if (hasCurrentVal && input.hasDraftValue) {
    return {
      applicabilityState,
      selectionReason: isRequired ? 'suggested_awaiting_confirmation' : 'optional_unanswered',
      shouldCollectNow: true,
    };
  }

  if (!hasCurrentVal && template.requiredState === 'conditional_required') {
    return {
      applicabilityState,
      selectionReason: 'conditional_follow_up',
      shouldCollectNow: true,
    };
  }

  if (!hasCurrentVal && isRequired) {
    return {
      applicabilityState,
      selectionReason: 'missing_required',
      shouldCollectNow: true,
    };
  }

  return {
    applicabilityState,
    selectionReason: hasCurrentVal ? 'suggested_awaiting_confirmation' : 'optional_unanswered',
    shouldCollectNow: isRequired || !hasCurrentVal,
  };
}
