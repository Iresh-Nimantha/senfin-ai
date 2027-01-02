import type {
  DatabaseOnboardingStage,
  UiOnboardingStageId,
} from '@/src/lib/validation/schemas';

export interface UiStageDefinition {
  id: UiOnboardingStageId;
  order: number;
  label: string;
  shortLabel: string;
  description: string;
  mappedDbStage: DatabaseOnboardingStage;
  requiresSecurityClearance: boolean;
}

/**
 * Five-stage conversational UI workflow mapped strictly onto the three
 * authoritative database stages: verify, complete, review.
 */
export const UI_ONBOARDING_STAGES: readonly UiStageDefinition[] = [
  {
    id: 'identity_contact',
    order: 1,
    label: 'Verify identity and contact details',
    shortLabel: 'Verify',
    description: 'Confirm OAuth identity, legal name, email, and verified mobile number.',
    mappedDbStage: 'verify',
    requiresSecurityClearance: true,
  },
  {
    id: 'document_collection',
    order: 2,
    label: 'Upload required documents',
    shortLabel: 'Upload',
    description: 'Upload NIC/passport, proof of address, and bank confirmation privately.',
    mappedDbStage: 'verify',
    requiresSecurityClearance: true,
  },
  {
    id: 'extraction_comparison',
    order: 3,
    label: 'Analyze extracted evidence',
    shortLabel: 'Analyze',
    description: 'Compare independent OCR, Groq vision, and PDF readings without auto-overwriting.',
    mappedDbStage: 'complete',
    requiresSecurityClearance: true,
  },
  {
    id: 'missing_info_validation',
    order: 4,
    label: 'Complete missing details',
    shortLabel: 'Complete',
    description: 'Finish employment, financial, tax/TIN, and broker branch selections.',
    mappedDbStage: 'complete',
    requiresSecurityClearance: true,
  },
  {
    id: 'review_consent_submission',
    order: 5,
    label: 'Review and submit application',
    shortLabel: 'Review and submit',
    description: 'Confirm declarations, accept consents explicitly, and submit to Senfin staff.',
    mappedDbStage: 'review',
    requiresSecurityClearance: true,
  },
] as const;

export function isApplicationStatusEditableByApplicant(status: string): boolean {
  return status === 'draft' || status === 'in_progress' || status === 'ready_for_review';
}

export function mapUiStageToDbStage(uiStage: UiOnboardingStageId): DatabaseOnboardingStage {
  const match = UI_ONBOARDING_STAGES.find((stage) => stage.id === uiStage);
  if (!match) {
    return 'verify';
  }
  return match.mappedDbStage;
}

export function mapDbStageToDefaultUiStage(dbStage: DatabaseOnboardingStage): UiOnboardingStageId {
  switch (dbStage) {
    case 'verify':
      return 'identity_contact';
    case 'complete':
      return 'missing_info_validation';
    case 'review':
      return 'review_consent_submission';
  }
}

export function getStageDefinition(uiStage: UiOnboardingStageId): UiStageDefinition {
  return (
    UI_ONBOARDING_STAGES.find((stage) => stage.id === uiStage) ?? UI_ONBOARDING_STAGES[0]
  );
}

export interface OnboardingSessionState {
  status: 'idle' | 'active' | 'paused';
  currentUiStage: UiOnboardingStageId;
  mappedDbStage: DatabaseOnboardingStage;
  pausedAtIso: string | null;
  lastUpdatedIso: string | null;
}

export function createIdleOnboardingState(): OnboardingSessionState {
  return {
    status: 'idle',
    currentUiStage: 'identity_contact',
    mappedDbStage: 'verify',
    pausedAtIso: null,
    lastUpdatedIso: null,
  };
}

export function activateOnboardingState(
  existing: OnboardingSessionState,
  nowIso: string = new Date().toISOString(),
): OnboardingSessionState {
  const stage = existing.currentUiStage;
  return {
    status: 'active',
    currentUiStage: stage,
    mappedDbStage: mapUiStageToDbStage(stage),
    pausedAtIso: null,
    lastUpdatedIso: nowIso,
  };
}

export function pauseOnboardingState(
  existing: OnboardingSessionState,
  nowIso: string = new Date().toISOString(),
): OnboardingSessionState {
  if (existing.status !== 'active') {
    return existing;
  }
  return {
    ...existing,
    status: 'paused',
    pausedAtIso: nowIso,
    lastUpdatedIso: nowIso,
  };
}

export function setOnboardingUiStage(
  existing: OnboardingSessionState,
  nextStage: UiOnboardingStageId,
  nowIso: string = new Date().toISOString(),
): OnboardingSessionState {
  return {
    ...existing,
    currentUiStage: nextStage,
    mappedDbStage: mapUiStageToDbStage(nextStage),
    lastUpdatedIso: nowIso,
  };
}
