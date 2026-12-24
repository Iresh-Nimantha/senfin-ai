import {englishAnswer} from '../../src/lib/onboarding/intake';
import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import { ExtractionRepository } from '../extraction/extraction-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { interpretConversationalAnswer } from '../questionnaire/answer-interpreter';
import {
  confirmAndPersistPreparedAnswers,
  prepareQuestionnaireAnswerUpdates,
} from '../questionnaire/answer-persistence';
import { getDraftForUser, saveDraftEntriesForUser } from '../questionnaire/draft-service';
import {
  buildAuthoritativeQuestionnaireForUser,
  resolveMissingInformation,
} from '../questionnaire/questionnaire-service';
import {
  confirmAnswersRequestSchema,
  fieldCategorySchema,
  generateQuestionnaireRequestSchema,
  interpretAnswerRequestSchema,
  prepareAnswersRequestSchema,
  questionnaireUuidSchema,
  resumeQuestionnaireRequestSchema,
  saveDraftRequestSchema,
  supportedLocaleSchema,
} from '../questionnaire/schemas';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function handleAuthErr(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

function parseLocaleParam(raw: unknown): 'en' | 'si' | 'ta' {
  const checked = supportedLocaleSchema.safeParse(raw);
  return checked.success ? checked.data : 'en';
}

function parseCategoryParam(raw: unknown) {
  if (raw === 'all_active' || raw === undefined || raw === null || raw === '') {
    return 'all_active' as const;
  }
  const checked = fieldCategorySchema.safeParse(raw);
  return checked.success ? checked.data : 'all_active';
}

export function registerPhase13Routes(app: Express): void {
  // GET /api/applications/:id/questionnaire
  app.get('/api/applications/:id/questionnaire', async (req: Request, res: Response) => {
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        categoryKey: parseCategoryParam(req.query.categoryKey),
        language: parseLocaleParam(req.query.language),
        includeConfirmed: req.query.includeConfirmed === 'true',
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        questionnaire: bundle.definition,
        categories: bundle.categories,
        draftSavedAt: bundle.draft?.savedAt ?? null,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load adaptive questionnaire.');
    }
  });

  // GET /api/applications/:id/questionnaire/active
  app.get('/api/applications/:id/questionnaire/active', async (req: Request, res: Response) => {
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        language: parseLocaleParam(req.query.language),
        includeConfirmed: false,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const missing = resolveMissingInformation(bundle.definition);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        activeQuestionnaire: bundle.definition,
        missingSummary: {
          missingRequiredCount: missing.missingRequired.length,
          suggestedCount: missing.suggestedAwaitingConfirmation.length,
          conflictingCount: missing.conflicting.length,
          invalidCount: missing.invalid.length,
          unknownCount: missing.unknownApplicability.length,
          alreadyConfirmedSkippedCount: missing.alreadyConfirmedSkippedCount,
        },
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load active questionnaire.');
    }
  });

  // GET /api/applications/:id/questionnaire/categories
  app.get('/api/applications/:id/questionnaire/categories', async (req: Request, res: Response) => {
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        language: parseLocaleParam(req.query.language),
        includeConfirmed: true,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        revision: bundle.revision,
        rulesVersion: bundle.definition.rulesVersion,
        categories: bundle.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load questionnaire categories.');
    }
  });

  // GET /api/applications/:id/questionnaire/progress
  app.get('/api/applications/:id/questionnaire/progress', async (req: Request, res: Response) => {
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        includeConfirmed: true,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        questionnaireId: bundle.definition.questionnaireId,
        revision: bundle.revision,
        completion: bundle.definition.completionRequirements,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to calculate questionnaire progress.');
    }
  });

  // GET /api/applications/:id/questionnaire/draft
  app.get('/api/applications/:id/questionnaire/draft', async (req: Request, res: Response) => {
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const draft = getDraftForUser(idCheck.data, caller.user.id);
      if (draft === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        hasDraft: Boolean(draft),
        draft,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to retrieve questionnaire draft.');
    }
  });

  // POST /api/applications/:id/questionnaire/generate
  app.post('/api/applications/:id/questionnaire/generate', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`qn_gen:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many questionnaire generation requests.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = generateQuestionnaireRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid questionnaire generation payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        categoryKey: parsed.data.categoryKey ?? 'all_active',
        language: parsed.data.language ?? 'en',
        includeConfirmed: parsed.data.includeConfirmed ?? false,
        maxGroupSize: parsed.data.maxGroupSize,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        questionnaire: bundle.definition,
        categories: bundle.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to generate questionnaire.');
    }
  });

  // POST /api/applications/:id/questionnaire/draft
  app.post('/api/applications/:id/questionnaire/draft', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`qn_draft:${getIpKey(req)}`, 40, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many draft save requests.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = saveDraftRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid draft payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if(Object.values(parsed.data.entries).flat().some(v=>typeof v==='string'&&v.trim()&&!englishAnswer(v))){
        res.status(422).json({error:'Enter application answers in English.'});
        return;
      }
      const saved = saveDraftEntriesForUser({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        questionnaireId: parsed.data.questionnaireId,
        currentRevision: bundle.revision,
        expectedRevision: parsed.data.expectedRevision,
        entries: parsed.data.entries,
      });
      if (!saved.ok) {
        res.status(saved.code === 'FORBIDDEN' ? 403 : 409).json({
          code: saved.code,
          error: saved.message,
          currentRevision: saved.currentRevision,
        });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        status: 'draft_saved',
        autoConfirmed: false,
        savedAt: saved.draft.savedAt,
        revision: saved.draft.applicationRevision,
        rejectedKeys: saved.rejectedKeys,
        invalidatedKeys: saved.invalidatedKeys,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to save questionnaire draft.');
    }
  });

  // POST /api/applications/:id/questionnaire/prepare-answers
  app.post('/api/applications/:id/questionnaire/prepare-answers', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = prepareAnswersRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid answer preparation payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const result = prepareQuestionnaireAnswerUpdates({
        userId: caller.user.id,
        applicationId: idCheck.data,
        questionnaireId: parsed.data.questionnaireId,
        expectedRevision: parsed.data.expectedRevision,
        currentRevision: bundle.revision,
        idempotencyKey: parsed.data.idempotencyKey,
        sourceType: parsed.data.sourceType,
        sourceMessageId: parsed.data.sourceMessageId,
        answers: parsed.data.answers,
        existingValues: bundle.existingValues,
        confirmedFieldKeys: bundle.confirmedFieldKeys,
        verifiedPhoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (!result.ok) {
        res.status(result.code === 'REVISION_CONFLICT' ? 409 : 400).json({
          code: result.code,
          error: result.message,
          currentRevision: result.currentRevision,
          invalidFields: result.invalidFields?.map((f) => ({
            fieldKey: f.fieldKey,
            issues: f.validation.issues,
          })),
        });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        status: 'prepared',
        preparedAction: result.prepared,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to prepare questionnaire answers.');
    }
  });

  // POST /api/applications/:id/questionnaire/confirm-answers
  app.post('/api/applications/:id/questionnaire/confirm-answers', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = confirmAnswersRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Explicit confirmation, actionId, idempotencyKey, and expectedRevision are required.',
      });
      return;
    }
    const config = getServerConfig();
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = await confirmAndPersistPreparedAnswers({
        supabase,
        userId: caller.user.id,
        applicationId: idCheck.data,
        actionId: parsed.data.actionId,
        idempotencyKey: parsed.data.idempotencyKey,
        expectedRevision: parsed.data.expectedRevision,
        explicitConfirmation: parsed.data.explicitConfirmation,
        confirmSensitiveFields: parsed.data.confirmSensitiveFields,
        liveOnboardingEnabled: config.liveOnboardingEnabled,
      });
      if (!outcome.ok) {
        const status =
          outcome.code === 'FORBIDDEN'
            ? 403
            : outcome.code === 'ACTION_NOT_FOUND'
              ? 404
              : outcome.code === 'REVISION_CONFLICT'
                ? 409
                : 400;
        res.status(status).json({
          code: outcome.code,
          error: outcome.message,
          currentRevision: outcome.currentRevision,
        });
        return;
      }

      await repo.recordSanitizedAuditEvent({
        applicationId: idCheck.data,
        actorId: caller.user.id,
        eventType: 'questionnaire_answers_confirmed',
        payload: {
          confirmedCount: outcome.confirmedFieldKeys.length,
          invalidatedCount: outcome.invalidatedFieldKeys.length,
          persistenceMode: outcome.persistenceMode,
          revision: outcome.newRevision,
        },
      });

      const refreshed = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });

      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        status: 'confirmed',
        ...outcome,
        questionnaire: refreshed === 'forbidden' ? null : refreshed.definition,
        categories: refreshed === 'forbidden' ? [] : refreshed.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to confirm questionnaire answers.');
    }
  });

  // POST /api/applications/:id/questionnaire/resume
  app.post('/api/applications/:id/questionnaire/resume', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = resumeQuestionnaireRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid resume payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        categoryKey: parsed.data.categoryKey ?? 'all_active',
        language: parsed.data.language ?? 'en',
        includeConfirmed: false,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const revisionMismatch =
        typeof parsed.data.expectedRevision === 'number' &&
        parsed.data.expectedRevision !== bundle.revision;

      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        status: revisionMismatch ? 'revalidated_after_revision_change' : 'resumed',
        hasDraft: Boolean(bundle.draft),
        isStale: bundle.definition.isStale || revisionMismatch,
        stalenessReasons: bundle.definition.stalenessReasons,
        questionnaire: bundle.definition,
        categories: bundle.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to resume questionnaire.');
    }
  });

  // POST /api/applications/:id/questionnaire/interpret (conversational candidate answer extraction)
  app.post('/api/applications/:id/questionnaire/interpret', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`qn_interp:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many interpretation requests.' });
      return;
    }
    const idCheck = questionnaireUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = interpretAnswerRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid message payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const bundle = buildAuthoritativeQuestionnaireForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        emailVerified: caller.emailVerified,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        language: parsed.data.language ?? 'en',
        includeConfirmed: false,
      });
      if (bundle === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const interpreted = await interpretConversationalAnswer({
        questionnaireId: parsed.data.questionnaireId,
        messageId: parsed.data.messageId ?? `msg-${crypto.randomUUID()}`,
        messageText: parsed.data.messageText,
        activeQuestions: bundle.definition.questions,
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        interpretation: interpreted,
        autoPersisted: false,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to interpret conversational answer.');
    }
  });
}
