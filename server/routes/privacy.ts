import { randomUUID, createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import type { Express } from 'express';
import { z } from 'zod';
import { scopes, phraseFor, type Scope } from '../../src/lib/privacy';
import { fields } from '../../src/lib/onboarding/intake';
import type { Draft } from '../../src/lib/documents/scan';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { requireAuthenticatedCaller, AuthorizationError } from '../auth/session';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { invalidateUserCaches } from '../memory/cache';
import { draftSchema } from './intake';

type Plan = {
  owner: string;
  session: string;
  scope: Scope;
  target?: string;
  version: string;
  expires: number;
};
const plans = new Map<string, Plan>();
export function issue(plan: Omit<Plan, 'expires'>, now = Date.now()) {
  for (const [key, p] of plans) if (p.expires <= now || p.session === plan.session) plans.delete(key);
  const id = randomUUID();
  plans.set(id, { ...plan, expires: now + 180000 });
  return id;
}
export function consume(id: string, owner: string, session: string, phrase: string, now = Date.now()) {
  const plan = plans.get(id);
  if (!plan || plan.owner !== owner || plan.session !== session) return;
  plans.delete(id);
  if (now < plan.expires && phrase === phraseFor(plan.scope)) return plan;
}
export function affected(payload: Draft, target?: string) {
  if (!target) return Object.keys(payload);
  const links: Record<string, string[]> = {
    full_legal_name: ['surname', 'first_name', 'middle_names', 'name_with_initials', 'initials'],
    nic_number: ['date_of_birth'],
    bank_name: ['bank_code', 'branch_code'],
    bank_branch: ['branch_code'],
    residential_address_line1: ['building_number', 'residential_postal_code'],
  };
  return [target, ...(links[target] ?? [])].filter((k) => Object.hasOwn(payload, k));
}
const input = z.union([
  z
    .object({
      scope: z.enum(Object.keys(scopes) as [Scope, ...Scope[]]),
      target: z.string().max(100).optional(),
    })
    .strict(),
  z.object({ id: z.string().uuid(), phrase: z.string().max(50) }).strict(),
]);
export function registerPrivacy(app: Express, client = createSupabaseExpressClient) {
  app.post('/api/privacy', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const parsed = input.safeParse(req.body);
    if (!parsed.success || !req.headers.origin || !isTrustedMutationOrigin(req.headers.origin))
      return void res.sendStatus(403);
    const done: string[] = [];
    const stream = req.headers.accept === 'application/x-ndjson';
    const event = (step: string) => {
      if (stream && !res.destroyed) res.write(JSON.stringify({ step }) + '\n');
    };
    const finish = (data: object) => {
      if (res.headersSent) res.end(JSON.stringify({ result: data }) + '\n');
      else res.json(data);
    };

    let attempted = false;
    try {
      const db = client(req, res);
      const caller = await requireAuthenticatedCaller(db);
      if (!db || !caller.emailVerified) return void res.sendStatus(403);
      const owner = caller.userId;
      const claims = (await db.auth.getClaims()).data?.claims;
      if (
        !claims?.session_id ||
        claims.sub !== owner ||
        !claims.amr?.some(
          (a) =>
            typeof a === 'object' &&
            ['oauth', 'password', 'otp', 'totp', 'webauthn'].includes(a.method) &&
            a.timestamp <= Date.now() / 1000 &&
            Date.now() / 1000 - a.timestamp < 600,
        )
      )
        return void res
          .status(401)
          .json({ message: 'Sign in again and review the plan within ten minutes.' });
      const session = claims.session_id;
      const body = parsed.data;
      const plan = 'id' in body ? consume(body.id, owner, session, body.phrase) : undefined;
      if ('id' in body && !plan) return void res.sendStatus(409);
      const { scope, target } =
        plan ?? ('scope' in body ? body : { scope: undefined, target: undefined });
      if (!scope || scope === 'account' || scope === 'document')
        return void res
          .status(409)
          .json({ message: 'This requires staff retention review. No deletion was authorized.' });
      const all = scope === 'eligible';
      const draft = db.from('senfin_applicant_drafts');
      const mem = db.from('senfin_memory_items');
      const prefs = db.from('senfin_user_preferences');
      const chats = db.from('senfin_conversations');
      const actions: string[] = [];
      const snapshot: unknown[] = [];
      const operations: Array<() => Promise<void>> = [];
      const add = (label: string, data: unknown, run: () => Promise<void>) => {
        actions.push(label);
        snapshot.push(data);
        operations.push(run);
      };
      const retained = [
        'Account and verified profile',
        'Official applications, evidence, audit and regulatory records',
        'Backups and external provider records',
      ];
      if (all || scope === 'draft' || scope === 'detail') {
        const { data, error } = await draft
          .select('revision,payload')
          .eq('user_id', owner)
          .maybeSingle();
        if (error) throw Error();
        if (
          scope === 'detail' &&
          (!target ||
            !fields.some((f) => f.key === target) ||
            !data ||
            !Object.hasOwn(data.payload, target))
        )
          return void res.sendStatus(409);
        if (data) {
          const payload = draftSchema.parse(data.payload);
          const keys = affected(payload, scope === 'detail' ? target : undefined);
          const next = { ...payload };
          keys.forEach((k) => delete next[k]);
          if (keys.length)
            add(
              scope === 'detail'
                ? 'Remove from draft · ' +
                    fields
                      .filter((f) => keys.includes(f.key))
                      .map((f) => f.label)
                      .join(', ')
                : 'Erase all preparation draft values and suggestions',
              data,
              async () => {
                const revision = data.revision + 1;
                const result = await draft
                  .update({ payload: next, revision, updated_at: new Date().toISOString() })
                  .eq('user_id', owner)
                  .eq('revision', data.revision)
                  .select('revision')
                  .single();
                if (result.error || !result.data) throw Error();
                event('Verifying saved draft');
                const check = await draft.select('revision,payload').eq('user_id', owner).single();
                if (
                  check.error ||
                  check.data?.revision !== revision ||
                  !isDeepStrictEqual(next, check.data.payload)
                )
                  throw Error();
              },
            );
        }
      }
      if (scope === 'history' || all) {
        retained.push('Chat messages and summaries remain stored');
        const list = () =>
          chats
            .select('id,updated_at', { count: 'exact' })
            .eq('user_id', owner)
            .is('deleted_at', null)
            .is('application_id', null)
            .order('id');
        const { data, error, count } = await list();
        if (error || !data || count !== data.length) throw Error();
        if (data.length)
          add('Hide ' + count + ' personal chats from history', data, async () => {
            for (const row of data) {
              const result = await chats
                .update({ deleted_at: new Date().toISOString() })
                .eq('user_id', owner)
                .eq('id', row.id)
                .eq('updated_at', row.updated_at)
                .is('application_id', null)
                .select('id')
                .single();
              if (result.error || !result.data) throw Error();
            }
            event('Verifying remaining records');
            if ((await list()).count !== 0) throw Error();
          });
      }
      if (all || scope === 'personalization' || scope === 'memory') {
        const pref = await prefs
          .select('updated_at,personalization_enabled,memory_extraction_enabled')
          .eq('user_id', owner)
          .maybeSingle();
        const unavailable = (code?: string) => code === '42P01' || code === 'PGRST205';
        if (pref.error && !unavailable(pref.error.code)) throw Error();
        if (pref.error) retained.push('Preferences unavailable for verification');
        else if (pref.data || scope === 'memory' || all) {
          const stamp = pref.data?.updated_at;
          const patch = {
            memory_extraction_enabled: false,
            personalization_enabled: false,
            updated_at: new Date().toISOString(),
            ...(scope === 'memory'
              ? {}
              : {
                  response_style: 'concise',
                  explanation_complexity: 'beginner',
                  preferred_language: 'en',
                  communication_channel_preference: null,
                }),
          };
          add(
            scope === 'memory'
              ? 'Turn off personalization and memory extraction'
              : 'Reset saved preferences and turn off personalization and memory extraction',
            pref.data,
            async () => {
              const query = stamp
                ? prefs.update(patch).eq('user_id', owner).eq('updated_at', stamp)
                : prefs.insert({ ...patch, user_id: owner });
              if ((await query.select('user_id').single()).error) throw Error();
              event('Verifying preferences');
              const check = await prefs.select('*').eq('user_id', owner).single();
              if (
                check.error ||
                !check.data ||
                Object.entries(patch).some(([k, v]) => k !== 'updated_at' && check.data[k] !== v)
              )
                throw Error();
            },
          );
        }
        if (scope !== 'personalization') {
          const list = () => {
            let q = mem.select('id,updated_at', { count: 'exact' }).eq('user_id', owner).order('id');
            if (target && scope === 'memory') q = q.eq('id', z.string().uuid().parse(target));
            return q;
          };
          const { data, error, count } = await list();
          if (error && !unavailable(error.code)) throw Error();
          if (error) retained.push('AI memory unavailable for verification');
          else if (data?.length) {
            if (data.length !== count || pref.error) throw Error();
            add('Delete ' + count + ' optional AI memory entries', data, async () => {
              for (const row of data) {
                const result = await mem
                  .delete()
                  .eq('user_id', owner)
                  .eq('id', row.id)
                  .eq('updated_at', row.updated_at)
                  .select('id')
                  .single();
                if (result.error || !result.data) throw Error();
              }
              event('Verifying remaining records');
              if ((await list()).count !== 0) throw Error();
            });
          }
        }
      }
      if (!actions.length)
        return void res.json({ message: 'No eligible changes found. ' + retained.join(' · ') });
      const version = createHash('sha256')
        .update(JSON.stringify({ actions, snapshot, retained }))
        .digest('hex');
      if (!plan)
        return void res.json({
          id: issue({ scope, target, owner, session, version }),
          actions,
          retained,
        });
      if (plan.version !== version) return void res.sendStatus(409);
      attempted = true;
      if (stream) {
        res.type('application/x-ndjson');
        event('Request and eligibility verified');
      }
      try {
        for (const [i, run] of operations.entries()) {
          event(actions[i]);
          await run();
          done.push(actions[i]);
        }
      } finally {
        event('Clearing cached information');
        await invalidateUserCaches(owner);
      }
      finish({ done });
    } catch (e) {
      if (!res.headersSent) res.status(e instanceof AuthorizationError ? e.statusCode : 503);
      finish({
        done,
        attempted,
        message: attempted
          ? 'Some changes may have applied. Reload and review remaining items before retrying.'
          : 'Unable to verify eligibility. Try again.',
      });
    }
  });
}
