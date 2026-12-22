import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { LocalizedText, ValidationContext, ValidationResultRecord } from '../validation/types';
import type { CategoryConfirmationEligibility } from './types';

/**
 * Evaluates whether a category is eligible for explicit applicant confirmation.
 * A category CANNOT be confirmed while:
 * - Validation service is unavailable
 * - Relevant blocking rules fail
 * - Unresolved conflicts exist in that category
 * - Unconfirmed suggested/extracted values remain inside that category
 * - Background document extraction is still processing for that category
 */
export function evaluateCategoryConfirmationEligibility(params: {
  context: ValidationContext;
  categoryKey: FieldCategory;
  validationResults: readonly ValidationResultRecord[];
}): CategoryConfirmationEligibility {
  const { context, categoryKey, validationResults } = params;
  const blockers: LocalizedText[] = [];
  const blockingResultIds: string[] = [];

  if (!context.validationServiceAvailable) {
    blockers.push({
      en: 'Validation service is temporarily unavailable; confirmation is blocked.',
      si: 'වලංගු කිරීමේ සේවාව තාවකාලිකව නොමැත; තහවුරු කිරීම අවහිර කර ඇත.',
      ta: 'சரிபார்ப்புச் சேவை இல்லை; உறுதிப்படுத்தல் தடுக்கப்பட்டுள்ளது.',
    });
  }

  const catResults = validationResults.filter((r) => r.categoryKey === categoryKey);
  for (const r of catResults) {
    if (
      r.blocksCategoryConfirmation &&
      (r.status === 'failed' || r.status === 'unavailable' || r.status === 'requires_review')
    ) {
      blockers.push(r.userMessage);
      blockingResultIds.push(r.resultId);
    }
  }

  const catFields = Object.values(context.fields).filter((f) => f.categoryKey === categoryKey);
  const hasUnconfirmedSuggestions = catFields.some((f) => f.isUnconfirmedSuggestion);
  if (hasUnconfirmedSuggestions) {
    blockers.push({
      en: 'Review and confirm suggested or extracted values in this category first.',
      si: 'මෙම කාණ්ඩයේ යෝජිත අගයන් පළමුව සමාලෝචනය කර තහවුරු කරන්න.',
      ta: 'இந்தப் பிரிவில் உள்ள பரிந்துரைக்கப்பட்ட மதிப்புகளை முதலில் உறுதிப்படுத்தவும்.',
    });
  }

  const hasPendingProcessing =
    context.extractionJobsPendingCount > 0 &&
    (categoryKey === 'personal' || categoryKey === 'residential_address' || categoryKey === 'bank');
  if (hasPendingProcessing) {
    blockers.push({
      en: 'Wait for document analysis to complete before confirming this category.',
      si: 'මෙම කාණ්ඩය තහවුරු කිරීමට පෙර ලේඛන විශ්ලේෂණය අවසන් වන තෙක් රැඳී සිටින්න.',
      ta: 'உறுதிப்படுத்தும் முன் ஆவணப் பகுப்பாய்வு முடியும் வரை காத்திருக்கவும்.',
    });
  }

  const hasStaffReviewFlag = catResults.some(
    (r) => r.status === 'requires_review' || r.severity === 'requires_staff_review',
  );

  return {
    categoryKey,
    eligible: blockers.length === 0,
    blockers,
    blockingResultIds,
    hasPendingProcessing,
    hasUnconfirmedSuggestions,
    hasStaffReviewFlag,
  };
}
