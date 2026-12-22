import type { SupabaseClient, User } from '@supabase/supabase-js';
import type {
  ApplicantContextSummary,
  ContextualSuggestion,
} from '../../src/lib/auth/types';
import { isApplicationStatusEditableByApplicant } from '../../src/lib/onboarding/stage-mapping';
import { maskPhoneNumber } from '../../src/lib/phone/normalization';
import { loadOrInitializeApplicantProfile } from '../auth/profile-service';

export interface ContextBuildOptions {
  documentUploadsEnabled: boolean;
  liveOnboardingEnabled: boolean;
}

/**
 * Generates state-aware prompt suggestions strictly from verified applicant state.
 * Never suggests document uploads when unauthorized and never suggests duplicate applications.
 */
export function buildContextualSuggestions(
  context: Omit<ApplicantContextSummary, 'suggestions'>,
): ContextualSuggestion[] {
  if (context.authState !== 'authenticated') {
    return [
      {
        id: 'guest-open-cds',
        title: 'How do I open a CDS account?',
        prompt: 'How do I open a CDS account in Sri Lanka?',
      },
      {
        id: 'guest-docs',
        title: 'What documents do I need?',
        prompt: 'What documents do I need for an individual CDS account?',
      },
      {
        id: 'guest-senfin',
        title: 'Tell me about Senfin.',
        prompt: 'Tell me about Senfin and how your team supports CDS onboarding.',
      },
      {
        id: 'guest-process',
        title: 'How does CDS registration work?',
        prompt: 'How does CDS registration work step by step?',
      },
    ];
  }

  // Level 1 authenticated user without verified mobile contact
  if (!context.phoneVerified && !context.hasApplication) {
    return [
      {
        id: 'verify-mobile',
        title: 'Verify my mobile number',
        prompt: 'I want to verify my mobile number for CDS registration.',
      },
      {
        id: 'verify-why',
        title: 'Why is verification required?',
        prompt: 'Why is mobile number verification required before opening a CDS account?',
      },
      {
        id: 'verify-docs',
        title: 'What documents will I need?',
        prompt: 'What documents will I need for an individual CDS account?',
      },
      {
        id: 'verify-senfin',
        title: 'How do investment advisers help?',
        prompt: 'How do broker companies and investment advisers support my CDS registration?',
      },
    ];
  }

  if (!context.hasApplication) {
    return [
      {
        id: 'auth-start',
        title: 'Start my CDS registration',
        prompt: 'I want to start a new CDS account registration.',
      },
      {
        id: 'auth-docs',
        title: 'Review required documents',
        prompt: 'What documents are required before I begin my CDS registration?',
      },
      {
        id: 'auth-advisers',
        title: 'How do investment advisers help?',
        prompt: 'How do broker companies and investment advisers support my CDS registration?',
      },
      {
        id: 'auth-timeline',
        title: 'How long does approval take?',
        prompt: 'How long does Sri Lankan CDS account registration typically take?',
      },
    ];
  }

  const status = context.applicationStatus;
  if (status && !isApplicationStatusEditableByApplicant(status)) {
    const list: ContextualSuggestion[] = [
      {
        id: 'submitted-status',
        title: 'Check my application status',
        prompt: 'What is the current status of my CDS application?',
      },
    ];
    if (context.hasAssignedAdviser) {
      list.push({
        id: 'submitted-adviser',
        title: 'Contact my investment adviser',
        prompt: 'How can I message my assigned investment adviser about my application?',
      });
    } else {
      list.push({
        id: 'submitted-next',
        title: 'What happens next?',
        prompt: 'What happens after a CDS application is submitted for review?',
      });
    }
    list.push({
      id: 'submitted-explain',
      title: 'Explain CDS settlement',
      prompt: 'How do CDS share settlement and dividends work after approval?',
    });
    return list;
  }

  // Incomplete / editable application
  const nextActions: ContextualSuggestion[] = [];
  if (
    context.phoneVerified &&
    context.allowedActions.includes('upload_documents') &&
    context.missingInformationCategories.includes('documents')
  ) {
    nextActions.push({
      id: 'inc-upload',
      title: 'Check which documents to upload',
      prompt: 'Which documents are still needed for my CDS application?',
    });
  } else if (!context.phoneVerified) {
    nextActions.push({
      id: 'inc-verify',
      title: 'Verify my mobile number',
      prompt: 'I need to verify my mobile number to continue my CDS application.',
    });
  } else {
    nextActions.push({
      id: 'inc-continue',
      title: 'Continue my application',
      prompt: 'Help me continue the remaining steps in my current CDS application.',
    });
  }
  nextActions.push({
    id: 'inc-missing',
    title: 'Show missing categories',
    prompt: 'Which sections of my CDS application still need attention?',
  });
  if (context.hasAssignedAdviser) {
    nextActions.push({
      id: 'inc-adviser',
      title: 'Ask about my adviser',
      prompt: 'Who is my assigned investment adviser?',
    });
  }
  nextActions.push({
    id: 'inc-review',
    title: 'Review readiness checklist',
    prompt: 'Is my CDS application ready for submission review?',
  });
  return nextActions;
}

/**
 * Planned Phase 06 agent capability registry descriptors for phone verification & context.
 * These tools explain requirements and show UI cards; they NEVER generate OTPs or bypass auth.
 */
export const PHASE05_AGENT_TOOL_DESCRIPTORS = [
  { name: 'get_verification_status', description: 'Reads masked verification level and allowed actions.' },
  { name: 'get_user_profile', description: 'Reads non-sensitive applicant profile preferences.' },
  { name: 'get_next_action', description: 'Determines the next authorized onboarding action.' },
  { name: 'prepare_phone_verification', description: 'Displays the contextual PhoneVerificationCard.' },
] as const;

/**
 * Server-only ApplicantContextService minimizing sensitive PII exposed to browser or AI prompts.
 * Never returns raw NIC numbers, raw phone numbers, bank account numbers, identity images, tokens, or OTPs.
 */
export async function buildApplicantContext(
  client: SupabaseClient | null,
  authUser: User | null,
  options: ContextBuildOptions,
): Promise<ApplicantContextSummary> {
  if (!client || !authUser) {
    const base: Omit<ApplicantContextSummary, 'suggestions'> = {
      authState: client ? 'signed_out' : 'unconfigured',
      isAuthenticated: false,
      userId: null,
      displayName: null,
      preferredLanguage: 'en',
      phoneVerificationRequired: false,
      phoneVerified: false,
      maskedPhoneNumber: null,
      phoneVerifiedAt: null,
      verificationMethod: null,
      verificationState: 'unverified',
      nextVerificationAction: 'sign_in_google',
      hasApplication: false,
      applicationStatus: null,
      currentStage: null,
      uploadedDocumentTypes: [],
      extractionJobStatus: 'idle',
      confirmedFieldCategories: [],
      missingInformationCategories: [],
      hasAssignedAdviser: false,
      unreadNotificationCount: 0,
      allowedActions: ['ask_general_questions', 'sign_in_google'],
    };
    return { ...base, suggestions: buildContextualSuggestions(base) };
  }

  const { profile, activeApplication } = await loadOrInitializeApplicantProfile(client, authUser);

  let uploadedDocumentTypes: string[] = [];
  let extractionJobStatus: ApplicantContextSummary['extractionJobStatus'] = 'idle';
  let confirmedFieldCategories: string[] = [];
  const missingInformationCategories: string[] = [];
  let hasAssignedAdviser = false;

  if (activeApplication) {
    const [docsRes, jobsRes, confirmRes, adviserRes] = await Promise.all([
      client
        .from('senfin_documents')
        .select('document_type')
        .eq('application_id', activeApplication.id),
      client
        .from('extraction_jobs')
        .select('status')
        .eq('application_id', activeApplication.id)
        .order('updated_at', { ascending: false })
        .limit(1),
      client
        .from('category_confirmations')
        .select('category_key, confirmed')
        .eq('application_id', activeApplication.id),
      client
        .from('broker_application_assignments')
        .select('id')
        .eq('application_id', activeApplication.id)
        .limit(1),
    ]);

    if (Array.isArray(docsRes.data)) {
      uploadedDocumentTypes = [
        ...new Set(
          docsRes.data
            .map((r) => (r as { document_type?: string }).document_type)
            .filter((v): v is string => typeof v === 'string' && v.length > 0),
        ),
      ];
    }

    const latestJob = (jobsRes.data?.[0] as { status?: string } | undefined)?.status;
    if (
      latestJob === 'queued' ||
      latestJob === 'processing' ||
      latestJob === 'completed' ||
      latestJob === 'failed'
    ) {
      extractionJobStatus = latestJob;
    }

    if (Array.isArray(confirmRes.data)) {
      confirmedFieldCategories = confirmRes.data
        .filter((r) => (r as { confirmed?: boolean }).confirmed === true)
        .map((r) => (r as { category_key?: string }).category_key)
        .filter((v): v is string => typeof v === 'string' && v.length > 0);
    }

    if (uploadedDocumentTypes.length === 0) {
      missingInformationCategories.push('documents');
    }
    if (!profile.phoneVerified) {
      missingInformationCategories.push('phone_verification');
    }

    hasAssignedAdviser = Array.isArray(adviserRes.data) && adviserRes.data.length > 0;
  }

  const allowedActions: string[] = ['ask_general_questions', 'manage_profile'];
  if (!profile.phoneVerified) {
    allowedActions.push('verify_mobile_number');
  }
  if (!activeApplication && profile.phoneVerified && options.liveOnboardingEnabled) {
    allowedActions.push('start_application');
  }
  if (
    activeApplication &&
    profile.phoneVerified &&
    isApplicationStatusEditableByApplicant(activeApplication.status) &&
    options.documentUploadsEnabled
  ) {
    allowedActions.push('upload_documents');
  }
  if (
    activeApplication &&
    profile.phoneVerified &&
    isApplicationStatusEditableByApplicant(activeApplication.status) &&
    options.liveOnboardingEnabled
  ) {
    allowedActions.push('edit_application');
  }
  if (activeApplication) {
    allowedActions.push('view_application_status');
  }

  const base: Omit<ApplicantContextSummary, 'suggestions'> = {
    authState: 'authenticated',
    isAuthenticated: true,
    userId: authUser.id,
    displayName: profile.displayName,
    preferredLanguage: profile.preferredLanguage,
    phoneVerificationRequired: !profile.phoneVerified,
    phoneVerified: profile.phoneVerified,
    maskedPhoneNumber: profile.phoneNumber ? maskPhoneNumber(profile.phoneNumber) : null,
    phoneVerifiedAt: profile.phoneVerifiedAt,
    verificationMethod: profile.phoneVerified ? 'supabase_phone_otp' : null,
    verificationState: profile.phoneVerified ? 'verified' : 'unverified',
    nextVerificationAction: profile.phoneVerified ? 'proceed_to_onboarding' : 'verify_mobile_number',
    hasApplication: Boolean(activeApplication),
    applicationStatus: activeApplication?.status ?? null,
    currentStage: activeApplication ? (activeApplication.current_stage ?? activeApplication.stage) : null,
    uploadedDocumentTypes,
    extractionJobStatus,
    confirmedFieldCategories,
    missingInformationCategories,
    hasAssignedAdviser,
    unreadNotificationCount: 0,
    allowedActions,
  };

  return {
    ...base,
    suggestions: buildContextualSuggestions(base),
  };
}
