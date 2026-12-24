import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { ExtractionRepository } from '../extraction/extraction-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import {
  confirmCategoryWithSnapshot,
  prepareCategoryConfirmation,
} from '../confirmation/category-confirmation-service';
import { evaluateCategoryConfirmationEligibility } from '../confirmation/confirmation-policy';
import { getActiveConfirmationForCategory } from '../confirmation/confirmation-repository';
import { buildCanonicalCategorySnapshot } from '../confirmation/confirmation-snapshot';
import {
  confirmCategoryRequestSchema,
  prepareCategoryConfirmationRequestSchema,
  runValidationRequestSchema,
  validationCategorySchema,
  validationIssuesFilterSchema,
  validationUuidSchema,
} from '../validation/schemas';
import {
  buildDeterministicResolutionPlan,
  deduplicateValidationResults,
} from '../validation/validation-error-resolver';
import {
  buildCategoryValidationSummaries,
  buildValidationContextForUser,
  evaluateAndPersistValidationForUser,
  getLatestValidationForUser,
  getValidationHistoryForUser,
} from '../validation/validation-service';
import { VALIDATION_ENGINE_VERSION, VALIDATION_RULESET_VERSION } from '../validation/types';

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

export function registerPhase14Routes(app: Express): void {
  // GET /api/applications/:id/validation
  app.get('/api/applications/:id/validation', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'full_application',
        trigger: 'read_validation',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        engineVersion: VALIDATION_ENGINE_VERSION,
        rulesVersion: VALIDATION_RULESET_VERSION,
        run: snapshot.latestRun,
        summary: snapshot.latestRun.summary,
        readiness: snapshot.readiness,
        categories: snapshot.categories,
        invalidatedCategories: snapshot.invalidatedCategories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load validation summary.');
    }
  });

  // GET /api/applications/:id/validation/issues
  app.get('/api/applications/:id/validation/issues', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const filterCheck = validationIssuesFilterSchema.safeParse({
      severity: req.query.severity || undefined,
      categoryKey: req.query.categoryKey || undefined,
      status: req.query.status || undefined,
    });
    if (!filterCheck.success) {
      res.status(400).json({ error: 'Invalid validation filter parameters.' });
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
      let stored = getLatestValidationForUser(idCheck.data, caller.user.id);
      if (stored === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!stored.run) {
        const evaluated = evaluateAndPersistValidationForUser({
          applicationId: idCheck.data,
          userId: caller.user.id,
          email: caller.user.email,
          phoneNumber: caller.user.phone ?? null,
          emailVerified: caller.emailVerified,
          phoneVerified: Boolean(caller.user.phone_confirmed_at),
          scope: 'full_application',
          trigger: 'read_issues',
        });
        if (evaluated === 'forbidden') {
          res.status(403).json({ error: 'Access denied.' });
          return;
        }
        stored = { run: evaluated.latestRun, results: evaluated.results };
      }

      const deduped = deduplicateValidationResults(stored.results).filter((r) => {
        if (r.status === 'passed' || r.status === 'not_applicable') return false;
        if (filterCheck.data.severity && r.severity !== filterCheck.data.severity) return false;
        if (filterCheck.data.categoryKey && r.categoryKey !== filterCheck.data.categoryKey) return false;
        if (filterCheck.data.status && r.resolutionStatus !== filterCheck.data.status) return false;
        return true;
      });

      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        runId: stored.run?.runId ?? null,
        isStale: Boolean(stored.run?.isStale),
        issues: deduped,
        resolutionPlan: buildDeterministicResolutionPlan(stored.results),
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load validation issues.');
    }
  });

  // GET /api/applications/:id/validation/history
  app.get('/api/applications/:id/validation/history', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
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
      const history = getValidationHistoryForUser(idCheck.data, caller.user.id);
      if (history === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ runs: history });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load validation history.');
    }
  });

  // POST /api/applications/:id/validate
  app.post('/api/applications/:id/validate', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`val_run:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many validation requests. Please pause briefly.' });
      return;
    }
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = runValidationRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid validation request payload.' });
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: parsed.data.scope,
        trigger: parsed.data.trigger ?? 'manual_revalidation',
        categoryKey: parsed.data.categoryKey,
        changedFieldKeys: parsed.data.changedFieldKeys,
        changedDocumentTypes: parsed.data.changedDocumentTypes,
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      await repo.recordSanitizedAuditEvent({
        applicationId: idCheck.data,
        actorId: caller.user.id,
        eventType: 'validation_run_completed',
        payload: {
          runId: snapshot.latestRun.runId,
          scope: snapshot.latestRun.scope,
          blockingCount: snapshot.latestRun.summary.blockingCount,
          readinessState: snapshot.readiness.readinessState,
          invalidatedCategoriesCount: snapshot.invalidatedCategories.length,
        },
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        run: snapshot.latestRun,
        summary: snapshot.latestRun.summary,
        readiness: snapshot.readiness,
        categories: snapshot.categories,
        invalidatedCategories: snapshot.invalidatedCategories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to run validation.');
    }
  });

  // GET /api/applications/:id/categories
  app.get('/api/applications/:id/categories', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'full_application',
        trigger: 'read_categories',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        revision: snapshot.context.applicationRevision,
        rulesVersion: VALIDATION_RULESET_VERSION,
        categories: snapshot.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load category summaries.');
    }
  });

  // GET /api/applications/:id/categories/:category/validation
  app.get('/api/applications/:id/categories/:category/validation', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    const catCheck = validationCategorySchema.safeParse(req.params.category);
    if (!idCheck.success || !catCheck.success) {
      res.status(400).json({ error: 'Invalid application or category identifier.' });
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'category',
        categoryKey: catCheck.data,
        trigger: 'category_validation',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const summary = snapshot.categories.find((c) => c.categoryKey === catCheck.data);
      const issues = deduplicateValidationResults(
        snapshot.results.filter((r) => r.categoryKey === catCheck.data),
      );
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ category: summary, issues });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to validate category.');
    }
  });

  // GET /api/applications/:id/categories/:category/confirmation
  app.get('/api/applications/:id/categories/:category/confirmation', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    const catCheck = validationCategorySchema.safeParse(req.params.category);
    if (!idCheck.success || !catCheck.success) {
      res.status(400).json({ error: 'Invalid application or category identifier.' });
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
      const ctx = buildValidationContextForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const stored = getLatestValidationForUser(idCheck.data, caller.user.id);
      const results = stored === 'forbidden' ? [] : stored.results;
      const eligibility = evaluateCategoryConfirmationEligibility({
        context: ctx,
        categoryKey: catCheck.data,
        validationResults: results,
      });
      const active = getActiveConfirmationForCategory(idCheck.data, caller.user.id, catCheck.data);
      const currentSnap = buildCanonicalCategorySnapshot(ctx, catCheck.data);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        confirmation: active === 'forbidden' ? null : active,
        currentSnapshotHash: currentSnap.snapshotHash,
        eligibility,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load category confirmation status.');
    }
  });

  // POST /api/applications/:id/categories/:category/prepare-confirmation
  app.post('/api/applications/:id/categories/:category/prepare-confirmation', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    const catCheck = validationCategorySchema.safeParse(req.params.category);
    if (!idCheck.success || !catCheck.success) {
      res.status(400).json({ error: 'Invalid application or category identifier.' });
      return;
    }
    const parsed = prepareCategoryConfirmationRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid confirmation preparation payload.' });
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'confirmation_gate',
        categoryKey: catCheck.data,
        trigger: 'prepare_confirmation',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const prepared = prepareCategoryConfirmation({
        context: snapshot.context,
        categoryKey: catCheck.data,
        expectedRevision: parsed.data.expectedRevision,
        idempotencyKey: parsed.data.idempotencyKey,
        validationResults: snapshot.results,
      });
      if (!prepared.ok) {
        const status =
          prepared.code === 'FORBIDDEN'
            ? 403
            : prepared.code === 'REVISION_CONFLICT'
              ? 409
              : 422;
        res.status(status).json({
          code: prepared.code,
          error: prepared.message,
          blockers: prepared.blockers ?? [],
          currentRevision: prepared.currentRevision,
        });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ status: 'prepared', preparedConfirmation: prepared.prepared });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to prepare category confirmation.');
    }
  });

  // POST /api/applications/:id/categories/:category/confirm
  app.post('/api/applications/:id/categories/:category/confirm', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`cat_conf:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many confirmation requests.' });
      return;
    }
    const idCheck = validationUuidSchema.safeParse(req.params.id);
    const catCheck = validationCategorySchema.safeParse(req.params.category);
    if (!idCheck.success || !catCheck.success) {
      res.status(400).json({ error: 'Invalid application or category identifier.' });
      return;
    }
    const parsed = confirmCategoryRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Explicit confirmation, preparationId, idempotencyKey, expectedRevision, and snapshotHash are required.',
      });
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'confirmation_gate',
        categoryKey: catCheck.data,
        trigger: 'commit_confirmation',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const committed = confirmCategoryWithSnapshot({
        context: snapshot.context,
        categoryKey: catCheck.data,
        preparationId: parsed.data.preparationId,
        idempotencyKey: parsed.data.idempotencyKey,
        expectedRevision: parsed.data.expectedRevision,
        snapshotHash: parsed.data.snapshotHash,
        explicitConfirmation: parsed.data.explicitConfirmation,
        validationResults: snapshot.results,
      });
      if (!committed.ok) {
        const status =
          committed.code === 'FORBIDDEN'
            ? 403
            : committed.code === 'NOT_FOUND'
              ? 404
              : committed.code === 'REVISION_CONFLICT' || committed.code === 'SNAPSHOT_MISMATCH'
                ? 409
                : committed.code === 'EXPIRED'
                  ? 410
                  : 422;
        res.status(status).json({
          code: committed.code,
          error: committed.message,
          currentRevision: committed.currentRevision,
        });
        return;
      }

      await repo.recordSanitizedAuditEvent({
        applicationId: idCheck.data,
        actorId: caller.user.id,
        eventType: 'category_confirmed',
        payload: {
          categoryKey: catCheck.data,
          snapshotHashPrefix: committed.confirmation.snapshotHash.slice(0, 12),
          revision: committed.confirmation.confirmedRevision,
          idempotentReplay: committed.idempotentReplay,
        },
      });

      const updatedCats = buildCategoryValidationSummaries(snapshot.context, snapshot.results);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        status: 'confirmed',
        confirmation: committed.confirmation,
        idempotentReplay: committed.idempotentReplay,
        categories: updatedCats,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to confirm category.');
    }
  });

  // GET /api/applications/:id/readiness
  app.get('/api/applications/:id/readiness', async (req: Request, res: Response) => {
    const idCheck = validationUuidSchema.safeParse(req.params.id);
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
      const snapshot = evaluateAndPersistValidationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        emailVerified: caller.emailVerified,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        scope: 'full_application',
        trigger: 'readiness_check',
      });
      if (snapshot === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        readiness: snapshot.readiness,
        categories: snapshot.categories,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to evaluate application readiness.');
    }
  });
}
