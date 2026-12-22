import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import {
  confirmConsentRequestSchema,
  prepareConsentRequestSchema,
} from '../consent/schemas';
import {
  confirmConsentAcceptance,
  getConsentStatusSummary,
  prepareConsentAcceptance,
} from '../consent/consent-service';
import { ExtractionRepository } from '../extraction/extraction-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { buildValidationContextForUser } from '../validation/validation-service';
import { getStatusDisplayLabel, mapDbStatusToUiStage } from '../submission/application-status-service';
import {
  commitSubmissionRequestSchema,
  prepareSubmissionRequestSchema,
  submissionUuidSchema,
} from '../submission/schemas';
import {
  buildApplicationSummary,
  buildSubmissionReceiptFromRecord,
  computeProvisionalApplicationSnapshotHash,
  evaluateSubmissionReadiness,
  executeAtomicSubmissionTransaction,
  getSubmissionForApplication,
  listOutboxEventsForApplication,
  prepareApplicationSubmission,
  resolveSubmissionRecoveryState,
} from '../submission/submission-service';
import { SUBMISSION_ENGINE_VERSION } from '../submission/types';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function handleErr(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

function buildContextFromCaller(params: {
  applicationId: string;
  caller: Awaited<ReturnType<typeof requireAuthenticatedCaller>>;
}) {
  const { caller, applicationId } = params;
  const config = getServerConfig();
  return buildValidationContextForUser({
    applicationId,
    userId: caller.user.id,
    email: caller.user.email,
    emailVerified: caller.emailVerified,
    displayName:
      typeof caller.user.user_metadata?.full_name === 'string'
        ? caller.user.user_metadata.full_name
        : null,
    phoneNumber: caller.user.phone ?? null,
    phoneVerified: Boolean(caller.user.phone_confirmed_at),
    liveSubmissionGateOpen: config.liveOnboardingEnabled,
  });
}

function getCallerDisplayName(caller: Awaited<ReturnType<typeof requireAuthenticatedCaller>>): string {
  return typeof caller.user.user_metadata?.full_name === 'string' &&
    caller.user.user_metadata.full_name.trim()
    ? caller.user.user_metadata.full_name.trim()
    : caller.user.email || 'Applicant';
}

export function registerPhase15Routes(app: Express): void {
  // GET /api/applications/:id/summary
  app.get('/api/applications/:id/summary', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const config = getServerConfig();
      const snapshotHash = computeProvisionalApplicationSnapshotHash(ctx);
      const evaluated = evaluateSubmissionReadiness({
        context: ctx,
        currentApplicationSnapshotHash: snapshotHash,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      const summary = buildApplicationSummary({
        context: ctx,
        validationResults: evaluated.validationResults,
        applicantDisplayName: getCallerDisplayName(caller),
        readinessState: evaluated.readiness.readinessState,
        currentApplicationSnapshotHash: snapshotHash,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        engineVersion: SUBMISSION_ENGINE_VERSION,
        summary,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load application summary.');
    }
  });

  // GET /api/applications/:id/final-review
  app.get('/api/applications/:id/final-review', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const config = getServerConfig();
      const snapshotHash = computeProvisionalApplicationSnapshotHash(ctx);
      const evaluated = evaluateSubmissionReadiness({
        context: ctx,
        currentApplicationSnapshotHash: snapshotHash,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      const summary = buildApplicationSummary({
        context: ctx,
        validationResults: evaluated.validationResults,
        applicantDisplayName: getCallerDisplayName(caller),
        readinessState: evaluated.readiness.readinessState,
        currentApplicationSnapshotHash: snapshotHash,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        engineVersion: SUBMISSION_ENGINE_VERSION,
        snapshotHash,
        readiness: evaluated.readiness,
        summary,
        recovery: resolveSubmissionRecoveryState({
          applicationId: idCheck.data,
          ownerUserId: caller.user.id,
          applicantDisplayName: getCallerDisplayName(caller),
        }),
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load final review.');
    }
  });

  // GET /api/applications/:id/consents
  app.get('/api/applications/:id/consents', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const config = getServerConfig();
      const fieldValues: Record<string, string | boolean | null> = {};
      for (const [k, v] of Object.entries(ctx.fields)) {
        fieldValues[k] = Array.isArray(v.value) ? v.value.join(', ') : v.value;
      }
      const snapshotHash = computeProvisionalApplicationSnapshotHash(ctx);
      const summary = getConsentStatusSummary({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        fieldValues,
        currentApplicationSnapshotHash: snapshotHash,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        applicationSnapshotHash: snapshotHash,
        ...summary,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load consent requirements.');
    }
  });

  // POST /api/applications/:id/consents/prepare
  app.post('/api/applications/:id/consents/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`consent-prep:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareConsentRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid consent preparation payload.' });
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const snapshotHash = computeProvisionalApplicationSnapshotHash(ctx);
      const prepared = prepareConsentAcceptance({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        consentKey: bodyCheck.data.consentKey,
        language: bodyCheck.data.language,
        expectedRevision: bodyCheck.data.expectedRevision,
        applicationSnapshotHash: snapshotHash,
        idempotencyKey: bodyCheck.data.idempotencyKey,
      });
      if (!prepared.ok) {
        res.status(400).json({ error: prepared.message, code: prepared.code });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json(prepared);
    } catch (error) {
      handleErr(error, res, 'Unable to prepare consent acceptance.');
    }
  });

  // POST /api/applications/:id/consents/confirm
  app.post('/api/applications/:id/consents/confirm', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`consent-confirm:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
    const bodyCheck = confirmConsentRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid consent confirmation payload.' });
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const snapshotHash = computeProvisionalApplicationSnapshotHash(ctx);
      const result = confirmConsentAcceptance({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        preparationId: bodyCheck.data.preparationId,
        consentKey: bodyCheck.data.consentKey,
        accepted: bodyCheck.data.accepted,
        explicitConfirmation: bodyCheck.data.explicitConfirmation,
        textVersion: bodyCheck.data.textVersion,
        contentHash: bodyCheck.data.contentHash,
        language: bodyCheck.data.language,
        expectedRevision: bodyCheck.data.expectedRevision,
        applicationSnapshotHash: bodyCheck.data.applicationSnapshotHash ?? snapshotHash,
        idempotencyKey: bodyCheck.data.idempotencyKey,
        currentApplicationRevision: ctx.applicationRevision,
      });
      if (!result.ok) {
        const status =
          result.code === 'FORBIDDEN'
            ? 403
            : result.code === 'STALE_REVISION' || result.code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to record consent acceptance.');
    }
  });

  // POST /api/applications/:id/submission/prepare
  app.post('/api/applications/:id/submission/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`sub-prep:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareSubmissionRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid submission preparation request.' });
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const config = getServerConfig();
      const result = prepareApplicationSubmission({
        context: ctx,
        authenticatedUserId: caller.user.id,
        expectedRevision: bodyCheck.data.expectedRevision,
        idempotencyKey: bodyCheck.data.idempotencyKey,
        liveProductionMode: config.liveOnboardingEnabled,
      });
      if (!result.ok) {
        const status =
          result.code === 'FORBIDDEN' || result.code === 'APPLICATION_LOCKED_POST_SUBMISSION'
            ? 403
            : result.code === 'STALE_REVISION'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code, details: result.details });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to prepare submission.');
    }
  });

  // POST /api/applications/:id/submit
  app.post('/api/applications/:id/submit', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`sub-commit:${getIpKey(req)}`, 10, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many submission attempts.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const config = getServerConfig();
    if (!config.liveOnboardingEnabled) {
      res.status(403).json({
        error: 'Live CDS submission is disabled pending Supabase RLS, legal agreement approval, and security verification.',
        code: 'LIVE_SUBMISSION_GATE_CLOSED',
        externalCdsApiConnected: false,
      });
      return;
    }
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
    const bodyCheck = commitSubmissionRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid submission commit payload.' });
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
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const result = executeAtomicSubmissionTransaction({
        context: ctx,
        authenticatedUserId: caller.user.id,
        applicantDisplayName: getCallerDisplayName(caller),
        preparationId: bodyCheck.data.preparationId,
        expectedRevision: bodyCheck.data.expectedRevision,
        snapshotHash: bodyCheck.data.snapshotHash,
        idempotencyKey: bodyCheck.data.idempotencyKey,
        explicitSubmissionAuthorization: bodyCheck.data.explicitSubmissionAuthorization,
        acknowledgedReviewTerms: bodyCheck.data.acknowledgedReviewTerms,
        liveProductionMode: true,
      });
      if (!result.ok) {
        const status =
          result.code === 'FORBIDDEN'
            ? 403
            : result.code === 'STALE_REVISION' ||
                result.code === 'DUPLICATE_SUBMISSION' ||
                result.code === 'CONCURRENT_SUBMISSION' ||
                result.code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        ok: true,
        idempotentReplay: result.idempotentReplay,
        receipt: result.receipt,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to submit application.');
    }
  });

  // GET /api/applications/:id/submission
  app.get('/api/applications/:id/submission', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const submission = getSubmissionForApplication(idCheck.data, caller.user.id);
      const recovery = resolveSubmissionRecoveryState({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        applicantDisplayName: getCallerDisplayName(caller),
      });
      const outboxEvents = listOutboxEventsForApplication(idCheck.data);
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        submitted: Boolean(submission),
        submissionReference: submission?.submissionReference ?? null,
        submissionStatus: submission?.submissionStatus ?? null,
        submittedAt: submission?.submittedAt ?? null,
        snapshotHash: submission?.snapshotHash ?? null,
        externalCdsStatus: submission?.externalCdsStatus ?? 'not_submitted_external_api_unavailable',
        handoverDeliveryStatus: outboxEvents[outboxEvents.length - 1]?.deliveryStatus ?? 'none',
        recovery,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load submission status.');
    }
  });

  // GET /api/applications/:id/submission/receipt
  app.get('/api/applications/:id/submission/receipt', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const submission = getSubmissionForApplication(idCheck.data, caller.user.id);
      if (!submission) {
        res.status(404).json({ error: 'No committed submission receipt exists for this application.' });
        return;
      }
      const receipt = buildSubmissionReceiptFromRecord({
        record: submission,
        applicantDisplayName: getCallerDisplayName(caller),
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ receipt });
    } catch (error) {
      handleErr(error, res, 'Unable to load submission receipt.');
    }
  });

  // GET /api/applications/:id/status
  app.get('/api/applications/:id/status', async (req: Request, res: Response) => {
    const idCheck = submissionUuidSchema.safeParse(req.params.id);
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
      const submission = getSubmissionForApplication(idCheck.data, caller.user.id);
      const ctx = buildContextFromCaller({ applicationId: idCheck.data, caller });
      if (ctx === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const status = submission ? submission.submissionStatus : ctx.applicationStatus;
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        status,
        uiStage: mapDbStatusToUiStage(status),
        displayLabel: getStatusDisplayLabel(status),
        submissionReference: submission?.submissionReference ?? null,
        submittedAt: submission?.submittedAt ?? null,
        brokerDisplayName: submission?.brokerSummary.brokerDisplayName ?? 'Senfin Securities Limited',
        assignedAdviserName: submission?.brokerSummary.assignedAdviserName ?? null,
        externalCdsStatus: 'not_submitted_external_api_unavailable',
        externalCdsAccountOpened: false,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load application status.');
    }
  });
}
