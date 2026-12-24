import { checkRateLimit } from '../auth/rate-limit';
import { extractStructuredFieldsFromText } from '../extraction/structured-text-extractor';
import { loadExtractionPolicyConfig } from '../extraction/extraction-policy';
import { groundedSuggestions } from '../../src/lib/documents/scan';
import { bankHeader } from '../../src/lib/documents/observed-fields';
import { isDeepStrictEqual } from 'node:util';
import type { Express, RequestHandler } from 'express';
import { z } from 'zod';
import { fields } from '../../src/lib/onboarding/intake';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { createSupabaseExpressClient } from '../supabase/server-client';

const keys = new Set(fields.map((f) => f.key));
const value = z.string().max(500);
export const draftSchema = z.record(
  z.string().refine((key) => keys.has(key)),
  z
    .object({
      value,
      original: value,
      source: z.string().max(140),
      page: z.number().int().min(1).max(10).optional(),
      confidence: z.number().min(0).max(100).optional(),
      confirmed: z.boolean().optional(),
      conflict: value.optional(),
      alternativePage: z.number().int().min(1).max(10).optional(),
      alternativeOriginal: value.optional(),
      alternativeConfidence: z.number().min(0).max(100).optional(),
      previousSource: z.string().max(140).optional(),
      previousValue: value.optional(),
      supersededEvidence: z.boolean().optional(),
      alternativeSource: z.string().max(140).optional(),
      updated: z.string().datetime().optional(),
      confirmedAt: z.string().datetime().optional(),
      rejected: z.boolean().optional(),
    })
    .strict(),
);
const request = z
  .object({ owner: z.string().uuid(), revision: z.number().int().nonnegative(), payload: draftSchema })
  .strict();
const scanRequest = z.object({
  owner: z.string().uuid(),
  consent: z.literal(true).optional(),
  type: z.enum(['nic_front','nic_back','bank_statement','bank_passbook','bank_proof','tin_evidence','address_proof']),
  pages: z.array(z.object({pageNumber: z.number().int().min(1).max(10), text: z.string().min(1).max(4000)}).strict()).min(1).max(10),
}).strict();

function groqEnabled() {
  return process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' && !!loadExtractionPolicyConfig().groqExtractionModel;
}

export function registerIntake(app: Express) {
  app.get('/api/intake/analysis', (_req, res) => {
    res.set('Cache-Control', 'no-store').json({ enabled: groqEnabled() });
  });
  app.post('/api/intake/analysis', async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    if (!isTrustedMutationOrigin(req.headers.origin) || !groqEnabled()) return void res.sendStatus(403);
    const parsed = scanRequest.safeParse(req.body);
    if (!parsed.success) return void res.sendStatus(400);
    try {
      const caller = await requireAuthenticatedCaller(createSupabaseExpressClient(req, res));
      const { owner, type, pages } = parsed.data;
      if (!caller.emailVerified || owner !== caller.userId) return void res.sendStatus(403);
      if (!checkRateLimit('draft-scan:' + owner, 12, 60000).allowed) return void res.sendStatus(429);
      const evidence = type.startsWith('bank_')
        ? pages.filter(page => page.pageNumber === 1).map(page => ({ ...page, text: bankHeader(page.text) }))
        : pages;
      const documentType = type.startsWith('bank_') ? 'bank_proof' : type;
      const result = await extractStructuredFieldsFromText({documentType, pages: evidence, timeoutMs: 12000});
      if (result.status !== 'executed_groq' || result.output?.documentType !== documentType)
        return void res.sendStatus(503);
      const suggestions = groundedSuggestions(type, evidence, result.output.fields);
      return void res.json({ suggestions: draftSchema.parse(suggestions) });
    } catch (error) {
      return void res.sendStatus(error instanceof AuthorizationError ? error.statusCode : 503);
    }
  });
  const handle: RequestHandler = async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
      const write = req.method === 'PUT';
      if (write && !isTrustedMutationOrigin(req.headers.origin)) return void res.sendStatus(403);
      const client = createSupabaseExpressClient(req, res);
      const caller = await requireAuthenticatedCaller(client);
      if (!client || !caller.emailVerified) return void res.sendStatus(403);
      const table = client.from('senfin_applicant_drafts');
      const user_id = caller.userId;
      if (!write) {
        const { data, error } = await table
          .select('revision,payload')
          .eq('user_id', user_id)
          .maybeSingle();
        if (error || (data && !draftSchema.safeParse(data.payload).success))
          return void res.sendStatus(503);
        return void res.json({
          owner: user_id,
          revision: data?.revision ?? 0,
          payload: data?.payload ?? {},
        });
      }
      const parsed = request.safeParse(req.body);
      if (!parsed.success) return void res.sendStatus(400);
      const { owner, revision, payload } = parsed.data;
      if (owner !== user_id) return void res.sendStatus(403);
      const patch = { revision: revision + 1, payload, updated_at: new Date().toISOString() };
      const query =
        revision === 0
          ? table.insert({ ...patch, user_id })
          : table.update(patch).eq('user_id', user_id).eq('revision', revision);
      const { data, error } = await query.select('revision,payload').maybeSingle();
      if (error || !data) return void res.sendStatus(!error || error.code === '23505' ? 409 : 503);
      if (!isDeepStrictEqual(data.payload,payload)) return void res.sendStatus(503);
      res.json({revision:data.revision});
    } catch (e) {
      res.sendStatus(e instanceof AuthorizationError ? e.statusCode : 503);
    }
  };
  app.get('/api/intake', handle);
  app.put('/api/intake', handle);
}
