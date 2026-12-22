import type {
  LocalizedCopy,
  QuestionnaireCompletionRequirements,
  QuestionnaireQuestion,
} from './types';

function copy(en: string, si: string, ta: string): LocalizedCopy {
  return { en, si, ta };
}

/**
 * Authoritative questionnaire completion calculator.
 * - NEVER derives progress from chat message count.
 * - NEVER counts non-applicable fields as incomplete.
 * - NEVER counts unconfirmed suggestions as confirmed/completed.
 * - Blocks completion when unresolved conflicts, invalid fields, or unknown conditions exist.
 */
export function calculateQuestionnaireCompletion(
  questions: readonly QuestionnaireQuestion[],
): QuestionnaireCompletionRequirements {
  let totalApplicableQuestions = 0;
  let requiredTotal = 0;
  let requiredCompleted = 0;
  let requiredMissing = 0;
  let suggestedAwaitingConfirmation = 0;
  let invalidCount = 0;
  let blockingConflictCount = 0;
  let pendingSupportingEvidenceCount = 0;
  let unresolvedConditionalCount = 0;
  let requiresStaffReviewCount = 0;
  let alreadyConfirmedCount = 0;
  let skippedConfirmedCount = 0;
  let notApplicableCount = 0;
  let optionalCount = 0;

  for (const q of questions) {
    if (q.applicabilityState === 'not_applicable') {
      notApplicableCount += 1;
      continue;
    }

    if (q.applicabilityState === 'unknown') {
      unresolvedConditionalCount += 1;
      continue;
    }

    if (q.applicabilityState === 'requires_review') {
      requiresStaffReviewCount += 1;
      continue;
    }

    totalApplicableQuestions += 1;

    if (q.hasConflict) {
      blockingConflictCount += 1;
    }
    if (q.reconciliationStatus === 'invalid' || q.validationErrors.length > 0) {
      invalidCount += 1;
    }
    if (q.requiresDocumentReplacement || q.selectionReason === 'document_required') {
      pendingSupportingEvidenceCount += 1;
    }

    if (q.selectionReason === 'already_confirmed') {
      alreadyConfirmedCount += 1;
      skippedConfirmedCount += 1;
    }

    if (q.applicabilityState === 'optional') {
      optionalCount += 1;
      if (q.selectionReason === 'suggested_awaiting_confirmation') {
        suggestedAwaitingConfirmation += 1;
      }
      continue;
    }

    // Required field accounting
    requiredTotal += 1;
    if (q.selectionReason === 'already_confirmed' && !q.hasConflict && q.validationErrors.length === 0) {
      requiredCompleted += 1;
    } else if (q.selectionReason === 'suggested_awaiting_confirmation') {
      suggestedAwaitingConfirmation += 1;
    } else {
      requiredMissing += 1;
    }
  }

  const blockingReasons: LocalizedCopy[] = [];
  if (requiredMissing > 0) {
    blockingReasons.push(
      copy(
        `${requiredMissing} required field(s) still missing.`,
        `අනිවාර්ය ක්ෂේත්‍ර ${requiredMissing}ක් තවමත් අතුරුදහන්ය.`,
        `${requiredMissing} கட்டாயப் புலங்கள் இன்னும் விடுபட்டுள்ளன.`,
      ),
    );
  }
  if (suggestedAwaitingConfirmation > 0) {
    blockingReasons.push(
      copy(
        `${suggestedAwaitingConfirmation} suggested value(s) awaiting your explicit confirmation.`,
        `යෝජිත අගයන් ${suggestedAwaitingConfirmation}ක් ඔබගේ තහවුරු කිරීම බලාපොරොත්තුවෙන් පවතී.`,
        `${suggestedAwaitingConfirmation} பரிந்துரைக்கப்பட்ட மதிப்புகள் உங்கள் உறுதிப்படுத்தலுக்காகக் காத்திருக்கின்றன.`,
      ),
    );
  }
  if (invalidCount > 0) {
    blockingReasons.push(
      copy(
        `${invalidCount} field(s) require validation corrections.`,
        `ක්ෂේත්‍ර ${invalidCount}ක් නිවැරදි කළ යුතුය.`,
        `${invalidCount} புலங்களைத் திருத்த வேண்டும்.`,
      ),
    );
  }
  if (blockingConflictCount > 0) {
    blockingReasons.push(
      copy(
        `${blockingConflictCount} field conflict(s) require resolution.`,
        `ක්ෂේත්‍ර ගැටුම් ${blockingConflictCount}ක් විසඳිය යුතුය.`,
        `${blockingConflictCount} புல முரண்பாடுகளைத் தீர்க்க வேண்டும்.`,
      ),
    );
  }
  if (unresolvedConditionalCount > 0) {
    blockingReasons.push(
      copy(
        `${unresolvedConditionalCount} conditional question(s) depend on unanswered prerequisites.`,
        `කොන්දේසි සහිත ප්‍රශ්න ${unresolvedConditionalCount}ක් තවමත් පිළිතුරු නොදුන් තොරතුරු මත රඳා පවතී.`,
        `${unresolvedConditionalCount} நிபந்தனைக் கேள்விகள் பதிலளிக்கப்படாத முன்நிபந்தனைகளைச் சார்ந்துள்ளன.`,
      ),
    );
  }

  const percentage =
    requiredTotal === 0 ? 100 : Math.round((requiredCompleted / requiredTotal) * 100);

  const isComplete =
    requiredTotal > 0 &&
    requiredMissing === 0 &&
    suggestedAwaitingConfirmation === 0 &&
    invalidCount === 0 &&
    blockingConflictCount === 0 &&
    unresolvedConditionalCount === 0 &&
    pendingSupportingEvidenceCount === 0;

  return {
    totalApplicableQuestions,
    requiredTotal,
    requiredCompleted,
    requiredMissing,
    suggestedAwaitingConfirmation,
    invalidCount,
    blockingConflictCount,
    pendingSupportingEvidenceCount,
    unresolvedConditionalCount,
    requiresStaffReviewCount,
    alreadyConfirmedCount,
    skippedConfirmedCount,
    notApplicableCount,
    optionalCount,
    percentage,
    isComplete,
    blockingReasons,
  };
}
