import {
  mapDbStageToDefaultUiStage,
  mapUiStageToDbStage,
  UI_ONBOARDING_STAGES,
} from '../../src/lib/onboarding/stage-mapping';
import type {
  DatabaseOnboardingStage,
  UiOnboardingStageId,
} from '../../src/lib/validation/schemas';
import type { LocalizedText, StageProgressItem } from './types';

export const STAGE_LOCALIZED_LABELS: Record<
  UiOnboardingStageId,
  { labels: LocalizedText; shortLabels: LocalizedText }
> = {
  identity_contact: {
    labels: {
      en: 'Stage 1: Authentication and contact verification',
      si: 'අදියර 1: සත්‍යාපනය සහ සම්බන්ධතා තහවුරු කිරීම',
      ta: 'நிலை 1: அங்கீகாரம் மற்றும் தொடர்பு சரிபார்ப்பு',
    },
    shortLabels: {
      en: 'Verify',
      si: 'තහවුරු කරන්න',
      ta: 'சரிபார்',
    },
  },
  document_collection: {
    labels: {
      en: 'Stage 2: Required document collection',
      si: 'අදියර 2: අවශ්‍ය ලේඛන එකතු කිරීම',
      ta: 'நிலை 2: தேவையான ஆவண சேகரிப்பு',
    },
    shortLabels: {
      en: 'Documents',
      si: 'ලේඛන',
      ta: 'ஆவணங்கள்',
    },
  },
  extraction_comparison: {
    labels: {
      en: 'Stage 3: Intelligent document extraction and analysis',
      si: 'අදියර 3: ලේඛන දත්ත නිස්සාරණය සහ විශ්ලේෂණය',
      ta: 'நிலை 3: ஆவணத் தகவல் பிரித்தெடுத்தல் மற்றும் பகுப்பாய்வு',
    },
    shortLabels: {
      en: 'Analyze',
      si: 'විශ්ලේෂණය',
      ta: 'பகுப்பாய்வு',
    },
  },
  missing_info_validation: {
    labels: {
      en: 'Stage 4: Missing information, validation and category confirmation',
      si: 'අදියර 4: අඩු තොරතුරු, වලංගුකරණය සහ කාණ්ඩ තහවුරු කිරීම',
      ta: 'நிலை 4: விடுபட்ட விவரங்கள் மற்றும் வகை உறுதிப்படுத்தல்',
    },
    shortLabels: {
      en: 'Complete',
      si: 'සම්පූර්ණ කරන්න',
      ta: 'நிரப்பு',
    },
  },
  review_consent_submission: {
    labels: {
      en: 'Stage 5: Final review, consent and submission',
      si: 'අදියර 5: අවසාන සමාලෝචනය, කැමැත්ත සහ ඉදිරිපත් කිරීම',
      ta: 'நிலை 5: இறுதி மதிப்பாய்வு, சம்மதம் மற்றும் சமர்ப்பிப்பு',
    },
    shortLabels: {
      en: 'Review',
      si: 'සමාලෝචනය',
      ta: 'மதிப்பாய்வு',
    },
  },
};

/**
 * Deterministically selects the active applicant-facing UI stage from the
 * computed 5-stage progress states while remaining strictly mapped to DB stages.
 */
export function resolveActiveUiStageFromProgress(params: {
  stages: StageProgressItem[];
  authoritativeDbStage: DatabaseOnboardingStage | null;
}): { uiStage: UiOnboardingStageId; mappedDbStage: DatabaseOnboardingStage } {
  const firstAttention = params.stages.find((s) => s.state === 'requires_attention');
  if (firstAttention) {
    return {
      uiStage: firstAttention.stageId,
      mappedDbStage: mapUiStageToDbStage(firstAttention.stageId),
    };
  }

  const firstIncomplete = params.stages.find(
    (s) => s.state !== 'completed',
  );
  if (firstIncomplete) {
    return {
      uiStage: firstIncomplete.stageId,
      mappedDbStage: mapUiStageToDbStage(firstIncomplete.stageId),
    };
  }

  const fallbackUi = params.authoritativeDbStage
    ? mapDbStageToDefaultUiStage(params.authoritativeDbStage)
    : UI_ONBOARDING_STAGES[4].id;
  return {
    uiStage: fallbackUi,
    mappedDbStage: mapUiStageToDbStage(fallbackUi),
  };
}

export { mapDbStageToDefaultUiStage, mapUiStageToDbStage, UI_ONBOARDING_STAGES };
