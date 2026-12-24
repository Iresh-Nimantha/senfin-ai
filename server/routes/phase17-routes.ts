import crypto from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import {
  applyTargetedFieldCorrection,
  computeCorrectionDiffReport,
  ensureWorkingRevision,
  evaluateCorrectionReadiness,
  executeAtomicResubmission,
  getApplicantActiveCorrectionRequests,
  getScopeForApplication,
  getSubmissionVersionHistoryView,
  getWorkingRevisionForApp,
  listCorrectionItemsForApp,
  prepareApplicationResubmission,
  prioritizeCorrectionItems,
  reconfirmCorrectionCategory,
  registerReplacementDocumentVersion,
  resolveCorrectionRecoveryState,
  submitApplicantClarificationResponse,
} from '../corrections/correction-service';
import {
  commitResubmissionSchema,
  correctionLifecycleFilterSchema,
  correctionUuidSchema,
  prepareClarificationSchema,
  prepareReplacementDocumentSchema,
  prepareResubmissionSchema,
  reconfirmCorrectionCategorySchema,
  sendClarificationSchema,
  startCorrectionSessionSchema,
  targetedFieldUpdateSchema,
} from '../corrections/schemas';
import {
  CORRECTION_ENGINE_VERSION,
  CORRECTION_RULESET_VERSION,
} from '../corrections/types';
import { ExtractionRepository } from '../extraction/extraction-repository';
import { getSubmissionForApplication } from '../submission/submission-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { buildValidationContextForUser } from '../validation/validation-service';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';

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

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
}

function buildBaseValidationCtx(
  applicationId: string,
  caller: Awaited<ReturnType<typeof requireAuthenticatedCaller>>,
) {
  const config = getServerConfig();
  return buildValidationContextForUser({
    applicationId,
    userId: caller.user.id,
    email: caller.user.email,
    displayName:
      typeof caller.user.user_metadata?.full_name === 'string'
        ? caller.user.user_metadata.full_name
        : null,
    phoneNumber: caller.user.phone ?? null,
    emailVerified: caller.emailVerified,
    phoneVerified: Boolean(caller.user.phone_confirmed_at),
    liveSubmissionGateOpen: config.liveOnboardingEnabled,
  });
}

function callerDisplayName(caller: Awaited<ReturnType<typeof requireAuthenticatedCaller>>): string {
  return typeof caller.user.user_metadata?.full_name === 'string' &&
    caller.user.user_metadata.full_name.trim()
    ? caller.user.user_metadata.full_name.trim()
    : caller.user.email || 'Applicant';
}

export function registerPhase17Routes(app: Express): void {
  // GET /api/applications/:id/corrections
  app.get('/api/applications/:id/corrections', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const queryCheck = correctionLifecycleFilterSchema.safeParse(req.query);
    if (!idCheck.success || !queryCheck.success) {
      res.status(400).json({ error: 'Invalid application ID or filter parameters.' });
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
      const result = getApplicantActiveCorrectionRequests({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        includeResolved: queryCheck.data.includeResolved,
      });
      if (!result.ok) {
        res.status(403).json({ error: result.message, code: result.code });
        return;
      }
      const recovery = resolveCorrectionRecoveryState({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
      });
      noStore(res);
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        engineVersion: CORRECTION_ENGINE_VERSION,
        rulesetVersion: CORRECTION_RULESET_VERSION,
        requests: result.requests,
        activeCount: result.activeCount,
        recovery,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load correction requests.');
    }
  });

  // GET /api/applications/:id/corrections/scope
  app.get('/api/applications/:id/corrections/scope', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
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
        res.status(404).json({ error: 'No committed submission exists for this application.' });
        return;
      }
      const scope = getScopeForApplication({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
      });
      noStore(res);
      res.json({ scope });
    } catch (error) {
      handleErr(error, res, 'Unable to resolve correction scope.');
    }
  });

  // GET /api/applications/:id/corrections/differences
  app.get('/api/applications/:id/corrections/differences', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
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
      const workingRev = getWorkingRevisionForApp(idCheck.data, caller.user.id);
      if (!submission || !workingRev) {
        res.status(404).json({ error: 'No active correction working revision found.' });
        return;
      }
      const reqs = getApplicantActiveCorrectionRequests({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
      });
      const diff = computeCorrectionDiffReport({
        originalSubmission: submission,
        workingRevision: workingRev,
        requests: reqs.ok ? reqs.requests : [],
      });
      noStore(res);
      res.json({ diff });
    } catch (error) {
      handleErr(error, res, 'Unable to compute correction differences.');
    }
  });

  // GET /api/applications/:id/corrections/validation
  app.get('/api/applications/:id/corrections/validation', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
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
      const baseCtx = buildBaseValidationCtx(idCheck.data, caller);
      if (!submission || baseCtx === 'forbidden') {
        res.status(submission ? 403 : 404).json({
          error: submission ? 'Access denied.' : 'No committed submission found.',
        });
        return;
      }
      const readiness = evaluateCorrectionReadiness({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        originalSubmission: submission,
        baseValidationContext: baseCtx,
      });
      noStore(res);
      res.json({
        validationResults: readiness.validationResults,
        blockingItemIds: readiness.blockingItemIds,
        requiresStaffReview: readiness.requiresStaffReview,
        staffReviewReasons: readiness.staffReviewReasons,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to evaluate correction validation.');
    }
  });

  // GET /api/applications/:id/corrections/readiness
  app.get('/api/applications/:id/corrections/readiness', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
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
      const baseCtx = buildBaseValidationCtx(idCheck.data, caller);
      if (!submission || baseCtx === 'forbidden') {
        res.status(submission ? 403 : 404).json({
          error: submission ? 'Access denied.' : 'No committed submission found.',
        });
        return;
      }
      const readiness = evaluateCorrectionReadiness({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        originalSubmission: submission,
        baseValidationContext: baseCtx,
      });
      noStore(res);
      res.json({ readiness });
    } catch (error) {
      handleErr(error, res, 'Unable to evaluate correction readiness.');
    }
  });

  // GET /api/applications/:id/corrections/:requestId
  app.get('/api/applications/:id/corrections/:requestId', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const reqCheck = correctionUuidSchema.safeParse(req.params.requestId);
    if (!idCheck.success || !reqCheck.success) {
      res.status(400).json({ error: 'Invalid application or correction request ID.' });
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
      const result = getApplicantActiveCorrectionRequests({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        includeResolved: true,
      });
      const found = result.ok
        ? result.requests.find((r) => r.correctionRequestId === reqCheck.data)
        : null;
      if (!found) {
        res.status(404).json({ error: 'Correction request not found.' });
        return;
      }
      noStore(res);
      res.json({ request: found });
    } catch (error) {
      handleErr(error, res, 'Unable to load correction request details.');
    }
  });

  // GET /api/applications/:id/corrections/:requestId/items
  app.get('/api/applications/:id/corrections/:requestId/items', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const reqCheck = correctionUuidSchema.safeParse(req.params.requestId);
    if (!idCheck.success || !reqCheck.success) {
      res.status(400).json({ error: 'Invalid application or correction request ID.' });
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
      const items = prioritizeCorrectionItems(
        listCorrectionItemsForApp(idCheck.data, caller.user.id, false).filter(
          (i) => i.correctionRequestId === reqCheck.data,
        ),
      );
      noStore(res);
      res.json({ items });
    } catch (error) {
      handleErr(error, res, 'Unable to load correction items.');
    }
  });

  // POST /api/applications/:id/corrections/start
  app.post('/api/applications/:id/corrections/start', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = startCorrectionSessionSchema.safeParse(req.body ?? {});
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid correction session start payload.' });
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
        res.status(404).json({ error: 'No committed submission found.' });
        return;
      }
      const workingRevision = ensureWorkingRevision({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
      });
      const scope = getScopeForApplication({
        applicationId: idCheck.data,
        ownerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
      });
      noStore(res);
      res.json({ ok: true, workingRevision, scope });
    } catch (error) {
      handleErr(error, res, 'Unable to start correction session.');
    }
  });

  // PATCH /api/applications/:id/corrections/fields
  app.patch('/api/applications/:id/corrections/fields', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`corr-field:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = targetedFieldUpdateSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid targeted field correction payload.' });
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
        res.status(404).json({ error: 'No committed submission found.' });
        return;
      }
      const originalFieldValues: Record<string, string | boolean | null> = {};
      for (const [k, v] of Object.entries(submission.snapshot.confirmedAnswers)) {
        originalFieldValues[k] = v.value;
      }
      const result = applyTargetedFieldCorrection({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
        originalFieldValues,
        expectedWorkingRevision: bodyCheck.data.expectedWorkingRevision,
        updates: bodyCheck.data.updates,
        correctionItemId: bodyCheck.data.correctionItemId,
        explicitApplicantConfirmation: bodyCheck.data.explicitApplicantConfirmation,
      });
      if (!result.ok) {
        const status =
          result.code === 'FIELD_EDIT_NOT_AUTHORIZED' || result.code === 'CROSS_USER_FORBIDDEN'
            ? 403
            : result.code === 'STALE_WORKING_REVISION'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code, lockedFields: result.lockedFields });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to apply targeted field correction.');
    }
  });

  // POST /api/applications/:id/corrections/documents/prepare
  app.post('/api/applications/:id/corrections/documents/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareReplacementDocumentSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid replacement document preparation payload.' });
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
        res.status(404).json({ error: 'No committed submission found.' });
        return;
      }
      const origDoc = submission.snapshot.activeDocuments.find(
        (d) => d.documentType === bodyCheck.data.documentType,
      );
      const result = registerReplacementDocumentVersion({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
        correctionItemId: bodyCheck.data.correctionItemId,
        documentType: bodyCheck.data.documentType,
        mode: origDoc ? 'replace' : 'additional',
        originalDocumentId: origDoc?.documentId ?? null,
        originalChecksum: origDoc?.checksum ?? null,
        newChecksum: crypto
          .createHash('sha256')
          .update(`${bodyCheck.data.fileName}:${bodyCheck.data.fileSizeBytes}:${Date.now()}`)
          .digest('hex'),
        expectedWorkingRevision: bodyCheck.data.expectedWorkingRevision,
      });
      if (!result.ok) {
        const status =
          result.code === 'DOCUMENT_REPLACEMENT_NOT_AUTHORIZED'
            ? 403
            : result.code === 'STALE_WORKING_REVISION'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to prepare replacement document upload.');
    }
  });

  // POST /api/applications/:id/corrections/clarifications/prepare
  app.post('/api/applications/:id/corrections/clarifications/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareClarificationSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid clarification draft payload.' });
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
      noStore(res);
      res.json({
        ok: true,
        draft: {
          correctionItemId: bodyCheck.data.correctionItemId,
          body: bodyCheck.data.body.trim(),
          attachmentDocumentIds: bodyCheck.data.attachmentDocumentIds,
          aiDraftAssisted: bodyCheck.data.aiDraftAssisted,
          requiresExplicitApplicantSend: true,
        },
      });
    } catch (error) {
      handleErr(error, res, 'Unable to prepare clarification draft.');
    }
  });

  // POST /api/applications/:id/corrections/clarifications/send
  app.post('/api/applications/:id/corrections/clarifications/send', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = sendClarificationSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid clarification send payload.' });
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
        res.status(404).json({ error: 'No committed submission found.' });
        return;
      }
      const result = submitApplicantClarificationResponse({
        authenticatedUserId: caller.user.id,
        applicantDisplayName: callerDisplayName(caller),
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmissionId: submission.submissionId,
        correctionItemId: bodyCheck.data.correctionItemId,
        body: bodyCheck.data.body,
        attachmentDocumentIds: bodyCheck.data.attachmentDocumentIds,
        aiDraftAssisted: bodyCheck.data.aiDraftAssisted,
        explicitUserSendAction: bodyCheck.data.explicitUserSendAction,
        clientRequestId: bodyCheck.data.clientRequestId,
      });
      if (!result.ok) {
        res.status(result.code === 'CROSS_USER_FORBIDDEN' ? 403 : 400).json({
          error: result.message,
          code: result.code,
        });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to send clarification response.');
    }
  });

  // POST /api/applications/:id/corrections/reconfirm
  app.post('/api/applications/:id/corrections/reconfirm', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = reconfirmCorrectionCategorySchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid category reconfirmation payload.' });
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
        res.status(404).json({ error: 'No committed submission found.' });
        return;
      }
      const result = reconfirmCorrectionCategory({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmission: submission,
        categoryKey: bodyCheck.data.categoryKey as FieldCategory,
        expectedWorkingRevision: bodyCheck.data.expectedWorkingRevision,
        explicitConfirmation: bodyCheck.data.explicitConfirmation,
      });
      if (!result.ok) {
        res.status(result.code === 'STALE_WORKING_REVISION' ? 409 : 400).json({
          error: result.message,
          code: result.code,
        });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to reconfirm category.');
    }
  });

  // POST /api/applications/:id/resubmission/prepare
  app.post('/api/applications/:id/resubmission/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`resub-prep:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareResubmissionSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid resubmission preparation payload.' });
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
      const baseCtx = buildBaseValidationCtx(idCheck.data, caller);
      if (!submission || baseCtx === 'forbidden') {
        res.status(submission ? 403 : 404).json({
          error: submission ? 'Access denied.' : 'No committed submission found.',
        });
        return;
      }
      const result = prepareApplicationResubmission({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmission: submission,
        baseValidationContext: baseCtx,
        expectedWorkingRevision: bodyCheck.data.expectedWorkingRevision,
        idempotencyKey: bodyCheck.data.idempotencyKey,
      });
      if (!result.ok) {
        res.status(result.code === 'STALE_WORKING_REVISION' ? 409 : 400).json({
          error: result.message,
          code: result.code,
          blockingItemIds: result.blockingItemIds,
        });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to prepare resubmission.');
    }
  });

  // POST /api/applications/:id/resubmit
  app.post('/api/applications/:id/resubmit', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`resub-commit:${getIpKey(req)}`, 10, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many resubmission attempts.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const config = getServerConfig();
    if (!config.liveOnboardingEnabled) {
      res.status(403).json({
        error: 'Live CDS resubmission is disabled pending Supabase RLS, legal sign-off, and security verification.',
        code: 'LIVE_RESUBMISSION_GATE_CLOSED',
        externalCdsApiConnected: false,
      });
      return;
    }
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
    const bodyCheck = commitResubmissionSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid resubmission commit payload.' });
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
        res.status(404).json({ error: 'No original submission found.' });
        return;
      }
      const result = executeAtomicResubmission({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        originalSubmission: submission,
        preparationId: bodyCheck.data.preparationId,
        expectedWorkingRevision: bodyCheck.data.expectedWorkingRevision,
        snapshotHash: bodyCheck.data.snapshotHash,
        idempotencyKey: bodyCheck.data.idempotencyKey,
        explicitResubmissionAuthorization: bodyCheck.data.explicitResubmissionAuthorization,
        acknowledgedReviewReturn: bodyCheck.data.acknowledgedReviewReturn,
      });
      if (!result.ok) {
        const status =
          result.code === 'FORBIDDEN'
            ? 403
            : result.code === 'STALE_WORKING_REVISION' ||
                result.code === 'CONCURRENT_RESUBMISSION' ||
                result.code === 'CONCURRENT_STAFF_CHANGE' ||
                result.code === 'IDEMPOTENCY_CONFLICT'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to resubmit application.');
    }
  });

  // GET /api/applications/:id/submissions/history
  app.get('/api/applications/:id/submissions/history', async (req: Request, res: Response) => {
    const idCheck = correctionUuidSchema.safeParse(req.params.id);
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
      const history = getSubmissionVersionHistoryView(idCheck.data, caller.user.id);
      noStore(res);
      res.json({
        applicationId: idCheck.data,
        versionCount: history.length,
        history,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load submission version history.');
    }
  });
}
