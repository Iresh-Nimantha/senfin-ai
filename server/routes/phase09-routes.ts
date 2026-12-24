import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { RegistrationWorkflowService } from '../workflow/registration-service';
import {
  initializeApplicationSchema,
  resumeApplicationSchema,
  workflowUuidSchema,
} from '../workflow/schemas';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function createService(req: Request, res: Response) {
  const config = getServerConfig();
  const supabase = createSupabaseExpressClient(req, res);
  const service = new RegistrationWorkflowService(supabase, {
    liveOnboardingEnabled: config.liveOnboardingEnabled,
    documentUploadsEnabled: config.documentUploadsEnabled,
    extractionPipelineEnabled: false,
    adaptiveFormsEnabled: false,
    finalSubmissionEnabled: false,
    securityAuditVerified: false,
  });
  return { supabase, service };
}

function handleWorkflowError(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

export function registerPhase09Routes(app: Express): void {
  // POST /api/applications — Idempotent, confirmation-gated, server-owned draft initialization
  app.post('/api/applications', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`app_init:${getIpKey(req)}`, 15, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests. Please pause briefly.' });
      return;
    }
    const parsed = initializeApplicationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid application initialization request.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      if (!caller.emailVerified) return void res.sendStatus(403);
      const outcome = await service.initializeApplicationForUser({
        authUser: caller.user,
        idempotencyKey: parsed.data.idempotencyKey,
      });

      if (outcome.status === 'phone_verification_required') {
        res.status(403).json({
          status: outcome.status,
          error: outcome.message,
          workflow: outcome.snapshot,
        });
        return;
      }
      if (outcome.status === 'unavailable' || outcome.status === 'schema_pending') {
        res.status(outcome.status === 'schema_pending' ? 200 : 503).json({
          status: outcome.status,
          error: outcome.message,
          workflow: outcome.snapshot,
        });
        return;
      }

      res.status(outcome.status === 'created' ? 201 : 200).json({
        status: outcome.status,
        message: outcome.message,
        application: outcome.snapshot.application,
        workflow: outcome.snapshot,
      });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to initialize CDS application.');
    }
  });

  // GET /api/applications/current
  app.get('/api/applications/current', async (req: Request, res: Response) => {
    const rate = checkRateLimit(`app_read:${getIpKey(req)}`, 60, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user);
      res.json({
        status: result.status,
        application: result.snapshot.application,
        workflow: result.snapshot,
      });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load current application.');
    }
  });

  // GET /api/applications/:id/workflow
  app.get('/api/applications/:id/workflow', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, workflow: result.snapshot });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load application workflow.');
    }
  });

  // GET /api/applications/:id/progress
  app.get('/api/applications/:id/progress', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, progress: result.snapshot.progress });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load application progress.');
    }
  });

  // GET /api/applications/:id/requirements
  app.get('/api/applications/:id/requirements', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, requirements: result.snapshot.requirements });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load application requirements.');
    }
  });

  // GET /api/applications/:id/tasks
  app.get('/api/applications/:id/tasks', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, tasks: result.snapshot.tasks });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load registration tasks.');
    }
  });

  // GET /api/applications/:id/next-action
  app.get('/api/applications/:id/next-action', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, nextAction: result.snapshot.nextAction });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to resolve next action.');
    }
  });

  // GET /api/applications/:id/categories
  app.get('/api/applications/:id/categories', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, categories: result.snapshot.categories });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to load categories.');
    }
  });

  // GET /api/applications/:id/readiness
  app.get('/api/applications/:id/readiness', async (req: Request, res: Response) => {
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await service.evaluateCurrentWorkflowForUser(caller.user, idCheck.data);
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Application not found.' });
        return;
      }
      res.json({ status: result.status, readiness: result.snapshot.readiness });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to evaluate submission readiness.');
    }
  });

  // POST /api/applications/:id/resume
  app.post('/api/applications/:id/resume', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`app_resume:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const idCheck = workflowUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = resumeApplicationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid resume request payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = createService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.resumeApplicationForUser({
        authUser: caller.user,
        applicationId: idCheck.data,
        expectedRevision: parsed.data.expectedRevision,
        idempotencyKey: parsed.data.idempotencyKey,
      });

      if (outcome.status === 'not_found') {
        res.status(404).json({ error: outcome.message });
        return;
      }
      if (outcome.status === 'revision_conflict') {
        res.status(409).json({
          status: outcome.status,
          error: outcome.message,
          workflow: outcome.snapshot,
        });
        return;
      }
      if (outcome.status === 'schema_pending' || outcome.status === 'unavailable') {
        res.status(outcome.status === 'schema_pending' ? 200 : 503).json({
          status: outcome.status,
          error: outcome.message,
        });
        return;
      }

      res.json({
        status: 'ok',
        message: outcome.message,
        workflow: outcome.snapshot,
      });
    } catch (error) {
      handleWorkflowError(error, res, 'Unable to resume application.');
    }
  });
}
