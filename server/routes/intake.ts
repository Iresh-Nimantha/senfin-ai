import { checkRateLimit } from '../auth/rate-limit';
import { extractStructuredFieldsFromText } from '../extraction/structured-text-extractor';
import { loadExtractionPolicyConfig } from '../extraction/extraction-policy';
import { groundedSuggestions } from '../../src/lib/documents/scan';
import { bankHeader } from '../../src/lib/documents/observed-fields';

import type {Express} from 'express';
import {handleDraft} from './draft-store';
import {draftSchema} from './draft-schema';
export {draftSchema};
import { z } from 'zod';

import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { createSupabaseExpressClient } from '../supabase/server-client';

const scanRequest = z.object({
  owner: z.string().uuid(),
  consent: z.literal(true).optional(),
  type: z.enum(['nic_front','nic_back','bank_statement','bank_passbook','bank_proof','tin_evidence','address_proof','broker_requested','company_registration','passport_bio']),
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
        ? pages.map(page => ({ ...page, text: bankHeader(page.text,page.pageNumber) }))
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
  app.get('/api/intake',handleDraft);
  app.post('/api/intake/prepare',handleDraft);
  app.patch('/api/intake',handleDraft);
  app.put('/api/intake',handleDraft);
}
