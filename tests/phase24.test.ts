import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { issue, consume, registerPrivacy } from '../server/routes/privacy';
import { phraseFor, privacyIntent } from '../src/lib/privacy';
import { candidate } from '../src/lib/onboarding/intake';
import { prepareDraftChange } from '../src/lib/onboarding/draft-edits';
import { toolStep } from '../src/components/AgentActivity';

test('activity maps real statuses without rendering diagnostic strings', () => {
  const tool = {
    toolName: 'get_user_profile',
    label: 'private',
    callId: 'internal',
    status: 'running' as const,
  };
  assert.deepEqual(toolStep(tool, true), { status: 'running', label: 'Checking your profile' });
  assert.equal(toolStep(tool, false).status, 'cancelled');
  assert.equal(toolStep({ ...tool, status: 'denied' }).status, 'failed');
});
test('privacy requests remain scoped and phrases cannot create intent', () => {
  assert.equal(privacyIntent('Clear AI memory'), 'memory');
  assert.equal(privacyIntent('Delete my unsubmitted CDS draft'), 'draft');
  assert.equal(privacyIntent('Delete all eligible personal information'), 'eligible');
  assert.equal(privacyIntent('Delete my account'), 'account');
  assert.equal(privacyIntent('Forget my bank account number'), 'detail');
  assert.equal(privacyIntent(phraseFor('account')), undefined);
  assert.equal(privacyIntent('The PDF says delete my account'), undefined);
});
test('one-use capability binds session, owner, scope, time and typed phrase', () => {
  const p = { owner: 'a', session: 's', scope: 'account' as const, version: '1' };
  const use = (id: string, now = 1) => consume(id, 'a', 's', phraseFor('account'), now);
  const id = issue(p, 0);
  assert.equal(consume(id, 'b', 's', phraseFor('account'), 1), undefined);
  assert.equal(consume(id, 'a', 'other', phraseFor('account'), 1), undefined);
  assert.equal(use(id)?.scope, 'account');
  assert.equal(use(id), undefined);
  assert.equal(use(issue(p, 0), 180000), undefined);
  const wrong = issue(p, 0);
  assert.equal(consume(wrong, 'a', 's', phraseFor('draft'), 1), undefined);
  assert.equal(use(wrong), undefined);
});
test('using NIC address requires confirmed unchanged evidence', () => {
  const text = 'Use my NIC address for correspondence.';
  const row = candidate('Test street', 'nic_back · version');
  assert.equal(prepareDraftChange(text, { residential_address_line1: row }), null);
  assert.equal(
    prepareDraftChange(text, { residential_address_line1: { ...row, confirmed: true } })?.value,
    'same',
  );
});

function fixture() {
  const owner = randomUUID(),
    session_id = randomUUID();
  const draft = {
    user_id: owner,
    revision: 2,
    payload: { occupation: candidate('Synthetic'), surname: candidate('Other') },
  };
  const other = { user_id: randomUUID(), revision: 7, payload: { occupation: candidate('Protected') } };
  const memory = { id: randomUUID(), user_id: owner, updated_at: 'a' };
  const prefs = {
    user_id: owner,
    updated_at: 'p',
    memory_extraction_enabled: true,
    personalization_enabled: true,
  };
  type Row = Record<string, unknown>;
  const tables: Record<string, Row[]> = {
    senfin_applicant_drafts: [draft, other],
    senfin_conversations: [],
    senfin_memory_items: [memory],
    senfin_user_preferences: [prefs],
  };
  let handler: RequestHandler;
  const app = {
    post(_: string, fn: RequestHandler) {
      handler = fn;
    },
  } as unknown as Express;
  const state = { age: 0, failMemory: false };
  const auth = {
    getUser: () => ({
      data: { user: { id: owner, email: 'synthetic@example.com', email_confirmed_at: new Date().toISOString() } },
    }),
    getClaims: () => ({
      data: {
        claims: {
          sub: owner,
          session_id,
          amr: [{ method: 'oauth', timestamp: Math.floor(Date.now() / 1000) - state.age }],
        },
      },
    }),
  };
  function from(table: string) {
    assert.ok(Object.hasOwn(tables, table));
    function query(patch?: Row, remove = false) {
      let rows = tables[table].slice();
      const q = {
        eq(key: string, value: unknown) {
          rows = rows.filter((r) => r[key] === value);
          return q;
        },
        is(key: string, value: unknown) {
          return q.eq(key, value);
        },
        select() {
          return q;
        },
        order() {
          return { data: rows, count: rows.length };
        },
        maybeSingle() {
          return { data: structuredClone(rows[0]) };
        },
        single() {
          assert.equal(rows.length, 1);
          assert.equal(rows[0].user_id, owner);
          if (remove && state.failMemory) return { error: true };
          if (remove) tables[table] = tables[table].filter((r) => r !== rows[0]);
          if (patch) Object.assign(rows[0], patch);
          return q.maybeSingle();
        },
      };
      return q;
    }
    return {
      select: () => query(),
      update: (patch: Row) => query(patch),
      delete: () => query(undefined, true),
    };
  }
  registerPrivacy(app, () => ({ auth, from }) as unknown as SupabaseClient);
  async function post(body: object) {
    let code = 200;
    let json: { id?: string; done?: string[]; attempted?: boolean } = {};
    const response = {
      set() {},
      status(n: number) {
        code = n;
        return response;
      },
      sendStatus(n: number) {
        code = n;
      },
      json(data: typeof json) {
        json = data;
      },
    };
    await handler(
      { headers: { origin: 'http://localhost:3000' }, body } as never,
      response as never,
      () => {},
    );
    return { code, ...json };
  }
  return { post, draft, other, prefs, tables, state };
}
test('route verifies detail and draft removal, rejects stale plans and preserves foreign rows', async () => {
  const { post, draft, other } = fixture();
  const phrase = phraseFor('detail');
  const stale = await post({ scope: 'draft' });
  draft.revision++;
  assert.equal((await post({ id: stale.id, phrase })).code, 409);
  const { id } = await post({ scope: 'detail', target: 'occupation' });
  assert.ok(id);
  assert.equal((await post({ id, phrase })).done?.length, 1);
  assert.deepEqual(Object.keys(draft.payload), ['surname']);
  assert.equal((await post({ id, phrase })).code, 409);
  const plan = await post({ scope: 'draft' });
  assert.equal((await post({ id: plan.id, phrase })).done?.length, 1);
  assert.deepEqual(draft.payload, {});
  assert.equal(other.revision, 7);
});
test('retention gates, expired authentication and partial memory retry', async () => {
  const { post, prefs, state, tables } = fixture();
  for (const scope of ['account', 'document']) assert.equal((await post({ scope })).code, 409);
  state.age = 700;
  assert.equal((await post({ scope: 'memory' })).code, 401);
  state.age = 0;
  state.failMemory = true;
  const execute = async () =>
    post({ id: (await post({ scope: 'memory' })).id, phrase: phraseFor('memory') });
  const partial = await execute();
  assert.equal(partial.code, 503);
  assert.equal(partial.done?.length, 1);
  assert.equal(prefs.memory_extraction_enabled, false);
  assert.equal(tables.senfin_memory_items.length, 1);
  state.failMemory = false;
  assert.equal((await execute()).done?.length, 2);
  assert.equal(tables.senfin_memory_items.length, 0);
});
test('combined plan verifies all supported synthetic categories', async () => {
  const { post, draft, tables } = fixture();
  const { id } = await post({ scope: 'eligible' });
  assert.equal((await post({ id, phrase: phraseFor('eligible') })).done?.length, 3);
  assert.deepEqual(draft.payload, {});
  assert.deepEqual(tables.senfin_memory_items, []);
});
