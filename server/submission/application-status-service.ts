import type { ApplicationStatus } from '../../src/lib/supabase/types';
import type { DatabaseOnboardingStage, UI_STAGE_IDS } from '../../src/lib/validation/schemas';
type UiStageId = (typeof UI_STAGE_IDS)[number];
import type { LocalizedText, SubmissionReadinessState } from './types';

/**
 * Centralized application status transition policy matching existing DB statuses.
 * Applicants may ONLY transition editable applications into `submitted` via the
 * atomic submission transaction — never directly to `under_review` or `approved`.
 */
const PERMITTED_TRANSITIONS: Record<ApplicationStatus, readonly ApplicationStatus[]> = {
  draft: ['in_progress', 'ready_for_review', 'withdrawn'],
  in_progress: ['ready_for_review', 'withdrawn'],
  ready_for_review: ['in_progress', 'submitted', 'withdrawn'],
  submitted: ['under_review', 'withdrawn'],
  under_review: ['approved', 'rejected', 'withdrawn'],
  approved: [],
  rejected: [],
  withdrawn: [],
};

const APPLICANT_PERMITTED_TARGETS: readonly ApplicationStatus[] = [
  'in_progress',
  'ready_for_review',
  'submitted',
  'withdrawn',
];

export function canTransitionApplicationStatus(params: {
  from: ApplicationStatus;
  to: ApplicationStatus;
  actor: 'applicant' | 'staff' | 'system';
}): boolean {
  const allowed = PERMITTED_TRANSITIONS[params.from] ?? [];
  if (!allowed.includes(params.to)) return false;
  if (params.actor === 'applicant' && !APPLICANT_PERMITTED_TARGETS.includes(params.to)) {
    return false;
  }
  return true;
}

export function mapReadinessStateToDbStatus(params: {
  readinessState: SubmissionReadinessState;
  currentStatus: ApplicationStatus;
}): { status: ApplicationStatus; stage: DatabaseOnboardingStage } {
  const { readinessState, currentStatus } = params;
  if (
    currentStatus === 'submitted' ||
    currentStatus === 'under_review' ||
    currentStatus === 'approved' ||
    currentStatus === 'rejected' ||
    currentStatus === 'withdrawn'
  ) {
    return { status: currentStatus, stage: 'review' };
  }
  if (readinessState === 'submitted') {
    return { status: 'submitted', stage: 'review' };
  }
  if (
    readinessState === 'ready_for_final_review' ||
    readinessState === 'ready_for_consent' ||
    readinessState === 'ready_for_submission'
  ) {
    return { status: 'ready_for_review', stage: 'review' };
  }
  return { status: 'in_progress', stage: 'complete' };
}

export function mapDbStatusToUiStage(status: ApplicationStatus): UiStageId {
  switch (status) {
    case 'draft':
      return 'identity_contact';
    case 'in_progress':
      return 'missing_info_validation';
    case 'ready_for_review':
    case 'submitted':
    case 'under_review':
    case 'approved':
    case 'rejected':
    case 'withdrawn':
      return 'review_consent_submission';
  }
}

export function getStatusDisplayLabel(status: ApplicationStatus): LocalizedText {
  switch (status) {
    case 'draft':
      return {
        en: 'Application being prepared',
        si: 'අයදුම්පත සකස් වෙමින් පවතී',
        ta: 'விண்ணப்பம் தயாரிக்கப்படுகிறது',
      };
    case 'in_progress':
      return {
        en: 'In progress',
        si: 'සිදුවෙමින් පවතී',
        ta: 'செயல்பாட்டில் உள்ளது',
      };
    case 'ready_for_review':
      return {
        en: 'Ready for final review',
        si: 'අවසන් සමාලෝචනයට සූදානම්',
        ta: 'இறுதி மதிப்பாய்வுக்குத் தயார்',
      };
    case 'submitted':
      return {
        en: 'Submitted to Senfin',
        si: 'Senfin වෙත ඉදිරිපත් කරන ලදී',
        ta: 'Senfin க்கு சமர்ப்பிக்கப்பட்டது',
      };
    case 'under_review':
      return {
        en: 'Under broker review',
        si: 'තැරැව්කරු සමාලෝචනය යටතේ',
        ta: 'தரகர் மதிப்பாய்வில் உள்ளது',
      };
    case 'approved':
      return {
        en: 'Approved',
        si: 'අනුමතයි',
        ta: 'அங்கீகரிக்கப்பட்டது',
      };
    case 'rejected':
      return {
        en: 'Rejected',
        si: 'ප්‍රතික්ෂේප කරන ලදී',
        ta: 'நிராகரிக்கப்பட்டது',
      };
    case 'withdrawn':
      return {
        en: 'Withdrawn',
        si: 'ඉල්ලා අස්කර ගන්නා ලදී',
        ta: 'திரும்பப் பெறப்பட்டது',
      };
  }
}
