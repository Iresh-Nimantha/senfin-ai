import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { DocumentService } from '../documents/document-service';
import { sanitizeDocumentForResponse } from '../documents/document-repository';
import { verifyDocumentJobSignature } from '../documents/job-signer';
import {
  completeUploadRequestSchema,
  confirmClassificationSchema,
  documentUuidSchema,
  processDocumentJobSchema,
  replaceDocumentRequestSchema,
  retryDocumentRequestSchema,
  uploadIntentRequestSchema,
} from '../documents/schemas';
import {
  AUTHORITATIVE_DOCUMENT_BUCKET,
  DOCUMENT_PIPELINE_VERSION,
  MAX_DOCUMENT_FILE_BYTES,
  SUPPORTED_MIME_TYPES,
} from '../documents/types';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function buildDocumentService(req: Request, res: Response) {
  const config = getServerConfig();
  const supabase = createSupabaseExpressClient(req, res);
  const service = new DocumentService(
    supabase,
    {
      documentUploadsEnabled: config.documentUploadsEnabled,
      securityAuditVerified: false,
      groqVisionApproved: config.groqVisionApproved,
      groqVisionModel: config.groqVisionModel,
      extractionPipelineEnabled: false,
    },
    config.groqApiKey,
  );
  return { supabase, service, config };
}

async function isCallerPhoneVerified(
  supabase: ReturnType<typeof createSupabaseExpressClient>,
  userId: string,
  phoneConfirmedAt?: string | null,
): Promise<boolean> {
  if (phoneConfirmedAt) return true;
  if (!supabase) return false;
  const { data } = await supabase
    .from('profiles')
    .select('phone_verified_at')
    .eq('id', userId)
    .maybeSingle();
  return Boolean((data as { phone_verified_at?: string | null } | null)?.phone_verified_at);
}

function handleDocAuthError(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

export function registerPhase10Routes(app: Express): void {
  // Public capability summary (zero secrets, zero private paths)
  app.get('/api/documents/capabilities', (_req: Request, res: Response) => {
    const config = getServerConfig();
    res.json({
      pipelineVersion: DOCUMENT_PIPELINE_VERSION,
      authoritativeBucket: AUTHORITATIVE_DOCUMENT_BUCKET,
      supportedMimeTypes: SUPPORTED_MIME_TYPES,
      maxFileSizeBytes: MAX_DOCUMENT_FILE_BYTES,
      documentUploadsEnabled: config.documentUploadsEnabled,
      securityAuditVerified: false,
      groqVisionApproved: config.groqVisionApproved,
      extractionPipelineEnabled: false,
      note: 'Direct Supabase RLS/storage audit is not connected in this runtime. Unverified real uploads stay fail-closed.',
    });
  });

  // POST /api/documents/upload-intent
  app.post('/api/documents/upload-intent', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`doc_intent:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many upload requests. Please pause briefly.' });
      return;
    }
    const parsed = uploadIntentRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid upload intent request.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const phoneVerified = await isCallerPhoneVerified(
        supabase,
        caller.user.id,
        caller.user.phone_confirmed_at,
      );
      const outcome = await service.createUploadIntent({
        userId: caller.user.id,
        phoneVerified,
        applicationId: parsed.data.applicationId,
        requestedDocumentType: parsed.data.documentType,
        originalFilename: parsed.data.originalFilename,
        mimeType: parsed.data.mimeType,
        byteSize: parsed.data.byteSize,
        replacesDocumentId: parsed.data.replacesDocumentId,
      });
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        message: outcome.ok ? outcome.message : undefined,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to create document upload intent.');
    }
  });

  // POST /api/documents/complete-upload
  app.post('/api/documents/complete-upload', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`doc_complete:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many completion requests.' });
      return;
    }
    const parsed = completeUploadRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid upload completion payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const phoneVerified = await isCallerPhoneVerified(
        supabase,
        caller.user.id,
        caller.user.phone_confirmed_at,
      );
      const outcome = await service.completeUpload({
        userId: caller.user.id,
        phoneVerified,
        intentId: parsed.data.intentId,
        documentId: parsed.data.documentId,
      });
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        message: outcome.ok ? outcome.message : undefined,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to finalize document upload.');
    }
  });

  // GET /api/applications/:id/documents
  app.get('/api/applications/:id/documents', async (req: Request, res: Response) => {
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.listDocumentsForApplication({
        userId: caller.user.id,
        applicationId: idCheck.data,
      });
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        message: outcome.message,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to list application documents.');
    }
  });

  // GET /api/documents/:id
  app.get('/api/documents/:id', async (req: Request, res: Response) => {
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.getOwnedDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      if (!outcome.ok || !outcome.data) {
        res.status(outcome.httpStatus).json({ code: outcome.code, error: outcome.message });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ document: sanitizeDocumentForResponse(outcome.data) });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to load document.');
    }
  });

  // GET /api/documents/:id/status
  app.get('/api/documents/:id/status', async (req: Request, res: Response) => {
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.getOwnedDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      if (!outcome.ok || !outcome.data) {
        res.status(outcome.httpStatus).json({ code: outcome.code, error: outcome.message });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        documentId: outcome.data.id,
        lifecycleState: outcome.data.lifecycleState,
        dbStatus: outcome.data.dbStatus,
        processingAttempts: outcome.data.processingAttempts,
        processingWarnings: outcome.data.processingWarnings,
        extractionEligible: outcome.data.extractionEligible,
        updatedAt: outcome.data.updatedAt,
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to load document status.');
    }
  });

  // GET /api/documents/:id/preview
  app.get('/api/documents/:id/preview', async (req: Request, res: Response) => {
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const variant = req.query.variant === 'thumbnail' ? 'thumbnail' : 'original';
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.getPreviewUrl({
        userId: caller.user.id,
        documentId: idCheck.data,
        variant,
      });
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to create document preview.');
    }
  });

  // GET /api/documents/:id/quality
  app.get('/api/documents/:id/quality', async (req: Request, res: Response) => {
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.getOwnedDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      if (!outcome.ok || !outcome.data) {
        res.status(outcome.httpStatus).json({ code: outcome.code, error: outcome.message });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        documentId: outcome.data.id,
        qualityAssessment: outcome.data.qualityAssessment,
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to load quality assessment.');
    }
  });

  // POST /api/documents/:id/confirm-classification
  app.post('/api/documents/:id/confirm-classification', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const parsed = confirmClassificationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid classification confirmation request.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.confirmClassification({
        userId: caller.user.id,
        documentId: idCheck.data,
        confirmedDocumentType: parsed.data.confirmedDocumentType,
      });
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        message: outcome.ok ? outcome.message : undefined,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to confirm document classification.');
    }
  });

  // POST /api/documents/:id/replace
  app.post('/api/documents/:id/replace', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const parsed = replaceDocumentRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid document replacement request.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const existing = await service.getOwnedDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      if (!existing.ok || !existing.data) {
        res.status(existing.httpStatus).json({ code: existing.code, error: existing.message });
        return;
      }
      const phoneVerified = await isCallerPhoneVerified(
        supabase,
        caller.user.id,
        caller.user.phone_confirmed_at,
      );
      const intentRes = await service.createUploadIntent({
        userId: caller.user.id,
        phoneVerified,
        applicationId: existing.data.applicationId,
        requestedDocumentType: parsed.data.documentType ?? existing.data.documentType,
        originalFilename: parsed.data.originalFilename,
        mimeType: parsed.data.mimeType,
        byteSize: parsed.data.byteSize,
        replacesDocumentId: existing.data.id,
      });
      res.status(intentRes.httpStatus).json({
        code: intentRes.code,
        error: intentRes.ok ? undefined : intentRes.message,
        message: intentRes.ok ? intentRes.message : undefined,
        ...(intentRes.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to initiate document replacement.');
    }
  });

  // POST /api/documents/:id/retry
  app.post('/api/documents/:id/retry', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const parsed = retryDocumentRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid retry request.' });
      return;
    }

    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const existing = await service.getOwnedDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      if (!existing.ok || !existing.data) {
        res.status(existing.httpStatus).json({ code: existing.code, error: existing.message });
        return;
      }
      res.status(202).json({
        code: 'RETRY_SCHEDULED',
        documentId: existing.data.id,
        message: 'Document inspection retry prepared. Phase 11 OCR extraction remains pending.',
        extractionPipelineEnabled: false,
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to retry document processing.');
    }
  });

  // DELETE /api/documents/:id
  app.delete('/api/documents/:id', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = documentUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const { supabase, service } = buildDocumentService(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const outcome = await service.deleteDocument({
        userId: caller.user.id,
        documentId: idCheck.data,
      });
      res.status(outcome.httpStatus).json({
        code: outcome.code,
        error: outcome.ok ? undefined : outcome.message,
        message: outcome.ok ? outcome.message : undefined,
        ...(outcome.data ?? {}),
      });
    } catch (error) {
      handleDocAuthError(error, res, 'Unable to delete document.');
    }
  });

  // POST /api/jobs/process-document — Strictly HMAC-signed background worker endpoint
  app.post('/api/jobs/process-document', async (req: Request, res: Response) => {
    const parsed = processDocumentJobSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid background job payload.' });
      return;
    }
    const signatureHeader = String(req.headers['x-senfin-job-signature'] || '');
    const sigCheck = verifyDocumentJobSignature({
      payload: parsed.data,
      signatureHex: signatureHeader,
    });
    if (!sigCheck.ok) {
      res.status(401).json({ error: sigCheck.reason });
      return;
    }
    res.status(202).json({
      code: 'JOB_ACCEPTED',
      jobId: parsed.data.jobId,
      documentId: parsed.data.documentId,
      extractionPipelineEnabled: false,
      note: 'Signed document processing job validated. Phase 11 hybrid OCR/AI extraction is not yet enabled.',
    });
  });
}
