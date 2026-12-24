import type { Express } from 'express';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { applicationForm } from '../../src/lib/onboarding/application';
import { requireAuthenticatedCaller, AuthorizationError } from '../auth/session';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { getServerConfig } from '../config/env';
import { invalidateUserCaches } from '../memory/cache';
import { draftSchema } from './intake';

const request = z
  .object({
    application: z.string().uuid(),
    owner: z.string().uuid(),
    draftRevision: z.number().int().positive(),
    confirm: z.literal(true).optional(),
    revision: z.number().int().nonnegative().optional(),
  })
  .strict()
  .refine((v) => !!v.confirm === (v.revision !== undefined));

export function registerApplicationFill(
  app: Express,
  client = createSupabaseExpressClient,
  enabled = () => getServerConfig().liveOnboardingEnabled,
) {
  app.post('/api/intake/application', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const fail = (code: number, message: string) => {
      res.status(code).json({ message });
    };
    const input = request.safeParse(req.body);
    if (!input.success || !isTrustedMutationOrigin(req.headers.origin))
      return fail(400, 'Invalid review request.');
    let attempted = false;
    try {
      const db = client(req, res);
      const { user, userId } = await requireAuthenticatedCaller(db);
      const { application, owner, draftRevision, revision, confirm } = input.data;
      if (!db || owner !== userId || !user.email_confirmed_at)
        return fail(403, 'Verify your contact details first.');
      if (!enabled())
        return fail(409, 'Live application saving is paused. Your private draft remains available.');
      const appRow = await db
        .from('onboarding_applications')
        .select('id,status,current_stage')
        .eq('user_id', owner)
        .eq('id', application)
        .single();
      if (appRow.error || !appRow.data) return fail(403, 'Application unavailable.');
      if (
        !['in_progress', 'ready_for_review'].includes(appRow.data.status) ||
        !['complete', 'review'].includes(appRow.data.current_stage)
      )
        return fail(409, 'Complete document checks before saving. Submitted records cannot be edited.');
      const saved = await db
        .from('senfin_applicant_drafts')
        .select('revision,payload')
        .eq('user_id', owner)
        .single();
      if (saved.error || saved.data?.revision !== draftRevision)
        return fail(409, 'The draft changed. Reload and review again.');
      const form = applicationForm(draftSchema.parse(saved.data.payload));
      if (!form.ready) return fail(422, 'Resolve the outstanding questions and checks first.');
      if (!form.canSaveToBroker) return fail(422, 'This account type requires its dedicated CDS or broker channel.');
      const read = () =>
        db
          .from('application_details')
          .select('revision,answers')
          .eq('application_id', application)
          .eq('user_id', owner)
          .maybeSingle();
      const previous = await read();
      if (previous.error) throw Error();
      const current = previous.data?.revision ?? 0;
      const before = previous.data?.answers ?? {};
      // The deployed function replaces the full JSON object. Prevent silent loss.
      if (Object.keys(before).some((k) => k !== '_rulesVersion' && !Object.hasOwn(form.details, k)))
        return fail(
          409,
          'There are additional saved application fields. Reconcile them with staff before replacing any answers.',
        );
      const details = { ...before, ...form.details };
      const changed = form.rows
        .filter(
          (r) =>
            r.accepted &&
            Object.hasOwn(before, r.applicationKey) &&
            before[r.applicationKey] !== r.value,
        )
        .map((r) => r.label);
      if (!confirm) {
        res.json({ revision: current, changed, count: Object.keys(form.details).length });
        return;
      }
      if (current !== revision) return fail(409, 'The application changed. Review the latest version.');
      attempted = true;
      const result = await db.rpc('save_application_details', {
        application,
        details,
        expected_revision: revision,
        consent: false,
      });
      if (result.error)
        return fail(
          409,
          'Save rejected. Check the required documents, answers and application revision.',
        );
      const check = await read();
      if (
        check.error ||
        !check.data ||
        check.data.revision !== result.data ||
        !isDeepStrictEqual(details, check.data.answers)
      )
        throw Error();
      await invalidateUserCaches(owner);
      res.json({ verified: true, revision: check.data.revision });
    } catch (e) {
      fail(
        e instanceof AuthorizationError ? e.statusCode : 503,
        attempted
          ? 'The save could not be verified. Reload before retrying.'
          : 'The application could not be loaded.',
      );
    }
  });
}
