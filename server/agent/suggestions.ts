import { buildContextualSuggestions } from '../services/applicant-context-service';
import type { AgentContextBundle } from './context-builder';
import type { IntentRoutingResult } from './intent-router';
import type { SuggestedQuestion } from './response-schema';
import { filterSuggestionsByAllowedActions } from './response-validator';

/**
 * Produces 2–4 context-aware follow-up suggestions grounded strictly in verified applicant state
 * and current allowed actions. Returns empty array for casual greetings/unrelated messages if unnecessary.
 */
export function generateTurnSuggestions(
  ctx: AgentContextBundle,
  routing: IntentRoutingResult,
): SuggestedQuestion[] {
  if (routing.primaryIntent === 'unrelated_question') {
    return [];
  }

  // Context-specific suggestions prioritized cleanly before general baseline
  if (!ctx.summary.isAuthenticated) {
    const options: SuggestedQuestion[] = [];
    if (routing.primaryIntent !== 'registration_start' && routing.primaryIntent !== 'cds_information') {
      options.push({
        id: 'sug-open-cds',
        title: 'How do I open a CDS account?',
        prompt: 'How do I open a CDS account in Sri Lanka?',
      });
    }
    if (routing.primaryIntent !== 'document_requirements') {
      options.push({
        id: 'sug-docs',
        title: 'What documents do I need?',
        prompt: 'What documents do I need for an individual CDS account?',
      });
    }
    if (routing.primaryIntent !== 'senfin_information') {
      options.push({
        id: 'sug-senfin',
        title: 'Tell me about Senfin',
        prompt: 'Tell me about Senfin and how your team supports CDS onboarding.',
      });
    }
    if (options.length < 2) {
      options.push({
        id: 'sug-process',
        title: 'How does registration work?',
        prompt: 'How does CDS registration work step by step?',
      });
    }
    return options.slice(0, 3);
  }

  if (ctx.summary.phoneVerificationRequired && !ctx.summary.phoneVerified) {
    return filterSuggestionsByAllowedActions(
      [
        {
          id: 'sug-verify',
          title: 'Verify my mobile number',
          prompt: 'I want to verify my mobile number for CDS registration.',
        },
        {
          id: 'sug-why-verify',
          title: 'Why is verification required?',
          prompt: 'Why is mobile number verification required before onboarding?',
        },
      ],
      ctx.internalAuth.allowedActions,
      ctx.summary.phoneVerified,
      ctx.summary.hasApplication,
    );
  }

  return filterSuggestionsByAllowedActions(
    buildContextualSuggestions(ctx.summary),
    ctx.internalAuth.allowedActions,
    ctx.summary.phoneVerified,
    ctx.summary.hasApplication,
  );
}
