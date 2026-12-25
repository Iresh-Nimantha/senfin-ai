import test from 'node:test';
import assert from 'node:assert/strict';
import type { SupabaseClient } from '@supabase/supabase-js';
import { candidate } from '../src/lib/onboarding/intake';
import { routeAgentIntent } from '../server/agent/intent-router';
import { loadPreparationProgress, preparationProgressReply } from '../server/agent/preparation-progress';
import { searchPublishedKnowledge } from '../server/rag/published-search';

test('saved preparation responds to completion and restart prompts without leaking answer values', async () => {
  const client = {
    from(table: string) {
      assert.equal(table, 'senfin_applicant_drafts');
      return {
        select: (columns: string) => {
          assert.equal(columns, 'revision,payload');
          return {
            eq: (column: string, id: string) => {
              assert.equal(column, 'user_id');
              assert.equal(id, 'signed-in-user');
              return {
                maybeSingle: async () => ({
                  data: { revision: 5, payload: { full_legal_name: candidate('Synthetic Private Name') } },
                }),
              };
            },
          };
        },
      };
    },
  } as unknown as SupabaseClient;
  const state = await loadPreparationProgress(client, 'signed-in-user');
  assert.equal(state.revision,5);
  for (const prompt of [
    'My application was done',
    'I already completed my application',
    'Start a new CDS registration',
  ]) {
    const { primaryIntent } = routeAgentIntent(prompt, {
      onboardingActive: false,
      hasPendingTask: false,
    });
    const reply = preparationProgressReply(primaryIntent, state, null, false);
    assert.match(reply ?? '', /Your saved preparation draft/);
    assert.doesNotMatch(reply ?? '', /Synthetic Private Name/);
  }
  assert.match(
    preparationProgressReply('registration_resume', { status: 'unavailable' }, null, false) ?? '',
    /retry loading/,
  );
  const complete = {
    status: 'loaded' as const,
    revision: 6,
    progress: {
      readyForReview: true,
      category: 'resident_individual',
      preparationAnswersComplete: true,
      pendingCount: 0,
      reviewCount: 0,
      stages: [],
      bank: { detailsOnFile: false, accountNumberOnFile: false },
      addresses: { residentialOnFile: false, bankOnFile: false },
    },
  };
  assert.match(
    preparationProgressReply('application_status', complete, null, false) ?? '',
    /ready to review/,
  );
});

test('published retrieval accepts only valid hits with positive relevance and tolerates a missing RPC', async () => {
  const hit = {
    chunk_id: '12345678-1234-4234-8234-123456789012',
    source_title: 'Test guidance',
    section_ref: 'Review',
    page_ref: 2,
    content: 'Review your details.',
    combined_score: 0.5,
  };
  let unavailable = false;
  const client = {
    rpc(name: string, args: Record<string, unknown>) {
      assert.equal(name, 'match_published_knowledge');
      assert.equal(args.p_query_embedding, null);
      return {
        abortSignal: async () =>
          unavailable
            ? { error: { code: 'PGRST202' } }
            : { data: [hit, { ...hit, combined_score: 0 }, { ...hit, chunk_id: 'invalid' }] },
      };
    },
  } as unknown as SupabaseClient;
  const results = await searchPublishedKnowledge(client, 'application review');
  assert.equal(results.length, 1);
  assert.equal(results[0].citation.section, 'Review · p. 2');
  unavailable = true;
  assert.deepEqual(await searchPublishedKnowledge(client, 'application review'), []);
});
