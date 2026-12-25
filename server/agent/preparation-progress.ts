import type { SupabaseClient } from '@supabase/supabase-js';
import { applicationForm, applicationStages } from '../../src/lib/onboarding/application';
import { preparation } from '../../src/lib/onboarding/preparation';
import type { Draft } from '../../src/lib/documents/scan';
import { draftSchema } from '../routes/intake';
import type { AgentIntentV2 } from './intent-router';
import type { savedDetailsSection } from '../../src/lib/onboarding/conversation';

export function summarizePreparation(draft: Draft) {
  if (!Object.values(draft).some((value) => value.value.trim() && !value.rejected)) return null;
  const form = applicationForm(draft);
  const present = (key: string) => !!draft[key]?.value.trim() && !draft[key].rejected;
  return {
    readyForReview: form.ready,
    category: form.category ?? 'resident_preparation',
    preparationAnswersComplete: preparation(draft).answersComplete,
    pendingCount: form.pending.length,
    reviewCount: form.blockers.length,
    stages: applicationStages(draft, form),
    bank: {
      detailsOnFile: ['bank_name', 'bank_branch', 'account_holder_name', 'dividend_bank_account',
        'account_type', 'bank_mailing_address'].some(present),
      accountNumberOnFile: present('dividend_bank_account'),
    },
    addresses: { residentialOnFile: present('residential_address_line1'), bankOnFile: present('bank_mailing_address') },
  };
}

type PreparationProgress = ReturnType<typeof summarizePreparation>;

export async function loadPreparationProgress(client: SupabaseClient, userId: string) {
  try {
    const { data, error } = await client
      .from('senfin_applicant_drafts')
      .select('revision,payload')
      .eq('user_id', userId)
      .maybeSingle();
    if (error) return { status: 'unavailable' as const };
    const parsed = draftSchema.safeParse(data?.payload ?? {});
    return parsed.success
      ? { status: 'loaded' as const, revision:data?.revision??0, progress: summarizePreparation(parsed.data) }
      : { status: 'unavailable' as const };
  } catch {
    return { status: 'unavailable' as const };
  }
}

const progressIntents: ReadonlySet<AgentIntentV2> = new Set([
  'registration_start',
  'registration_resume',
  'application_status',
  'application_review',
  'missing_information',
  'application_submission',
]);

export function preparationProgressReply(
  intent: AgentIntentV2,
  state: Awaited<ReturnType<typeof loadPreparationProgress>> | null,
  brokerStatus: string | null,
  liveOnboardingEnabled: boolean,
  section?: ReturnType<typeof savedDetailsSection>,
) {
  if (!state || (!section && !progressIntents.has(intent))) return null;
  const broker = brokerStatus
    ? ' Broker application status: ' + brokerStatus.replaceAll('_', ' ') + '.'
    : '';
  if (!section && brokerStatus && ['submitted','under_review','approved','rejected'].includes(brokerStatus))
    return 'Your Senfin application is ' + brokerStatus.replaceAll('_',' ') + '. Open messages for review updates.';
  if (state.status === 'unavailable') {
    return (
      'I couldn’t verify your saved draft. Open your application and retry loading it.' +
      broker
    );
  }
  const progress: PreparationProgress = state.progress;
  if (section === 'bank') {
    if (progress?.bank.accountNumberOnFile) return 'Your saved application draft contains a bank account number. Open Bank details to review or edit the saved values.';
    if (progress?.bank.detailsOnFile) return 'Some bank details are saved in your application draft. Open Bank details to see what still needs to be added or confirmed.';
    return 'Your preparation draft has no saved bank details. Open Bank details to review the application fields.' + broker;
  }
  if (section === 'residential_address') {
    const saved = [progress?.addresses.residentialOnFile && 'residential address', progress?.addresses.bankOnFile && 'bank mailing address'].filter(Boolean);
    return saved.length ? 'Your application draft has a saved ' + saved.join(' and ') +
      '. Open Addresses to review the values and their sources.' :
      'No address was found in your saved preparation draft. Open Addresses to review the fields.' + broker;
  }
  if (!progress)
    return brokerStatus ? broker.trim() + ' Open your application to view its current status.' : null;
  const stages = progress.stages.map(stage => stage.label + ' (' + (stage.complete ? 'complete' : 'pending') + ')').join(', ');
  if (progress.readyForReview) {
    return (
      'Your saved preparation draft is ready to review. Open your application to see the completed answers.' +
      (stages ? ' Stages: ' + stages + '.' : '') +
      (broker || ' No linked broker application was found in the current workflow.') +
      (liveOnboardingEnabled ? '' : ' Live application saving is paused.')
    );
  }
  const remaining = [
    progress.pendingCount ? `${progress.pendingCount} answer(s) to enter or confirm` : '',
    progress.reviewCount ? `${progress.reviewCount} check(s) to resolve` : '',
  ]
    .filter(Boolean)
    .join(' and ');
  const prefix = progress.preparationAnswersComplete
    ? 'You completed the required preparation answers. The application review has '
    : 'Your saved preparation draft has ';
  return `${prefix}${remaining}. Stages: ${stages}. Open your application to continue.` + broker;
}
