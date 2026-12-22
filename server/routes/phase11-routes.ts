import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { verifyDocumentJobSignature } from '../documents/job-signer';
import { getDocumentSidecar } from '../documents/document-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { ExtractionJobService } from '../extraction/extraction-job-service';
import { ExtractionOrchestrator } from '../extraction/extraction-orchestrator';
import { loadExtractionPolicyConfig, maskSensitiveValue } from '../extraction/extraction-policy';
import {
  ExtractionRepository,
  findFieldEvidenceByKey,
  getExtractionResultByDocument,
  getJobInMemory,
  listExtractionResultsForApplication,
} from '../extraction/extraction-repository';
import {
  confirmExtractedFieldRequestSchema,
  extractJobPayloadSchema,
  extractionUuidSchema,
  resolveFieldSpecsForDocument,
  retryExtractionJobRequestSchema,
} from '../extraction/schemas/document-schemas';
import { getSharedTesseractProvider } from '../extraction/tesseract-provider';
import {
  EXTRACTION_PIPELINE_VERSION,
  type ExtractionCapabilitiesSummary,
  type ExtractionDocumentResult,
} from '../extraction/types';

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

export function buildExtractionCapabilitiesSummary(): ExtractionCapabilitiesSummary {
  const policy = loadExtractionPolicyConfig();
  const tess = getSharedTesseractProvider();
  const tesseractAvailable = tess.isAvailable();

  let visionCapabilityStatus: ExtractionCapabilitiesSummary['visionCapabilityStatus'] = 'ready';
  if (!policy.groqVisionApproved) {
    visionCapabilityStatus = 'disabled_policy';
  } else if (!policy.groqApiKeyConfigured) {
    visionCapabilityStatus = 'missing_api_key';
  } else if (!policy.groqVisionModel) {
    visionCapabilityStatus = 'missing_vision_model';
  }

  return {
    pipelineVersion: EXTRACTION_PIPELINE_VERSION,
    extractionPipelineEnabled: tesseractAvailable,
    tesseractAvailable,
    availableOcrLanguages: [...tess.supportedLanguages],
    trainedDataSource: tesseractAvailable ? 'local_npm_packages' : 'missing',
    externalAiApproved: policy.externalAiEnabled,
    groqConfigured: policy.groqApiKeyConfigured,
    groqExtractionModel: policy.groqExtractionModel,
    groqVisionModel: policy.groqVisionModel,
    visionCapabilityStatus,
    directDatabaseAuditConnected: false,
    note: policy.groqVisionApproved
      ? 'Local multilingual Tesseract OCR and approved Groq Vision/Text extraction are available.'
      : 'Local multilingual Tesseract OCR (eng/sin/tam) and deterministic PDF/text extraction are active. External Groq Vision remains disabled until explicit privacy approval flags are set.',
  };
}

function sanitizeExtractionResultForResponse(result: ExtractionDocumentResult) {
  return {
    extractionJobId: result.extractionJobId,
    documentId: result.documentId,
    documentVersion: result.documentVersion,
    applicationId: result.applicationId,
    documentType: result.documentType,
    pipelineVersion: result.pipelineVersion,
    methodsExecuted: result.methodsExecuted,
    visionStatus: result.visionStatus,
    visionNote: result.visionNote,
    structuredTextStatus: result.structuredTextStatus,
    pdfMode: result.pdfSummary?.mode ?? null,
    ocrPages: result.ocrResults.map((p) => ({
      pageNumber: p.pageNumber,
      languageConfig: p.languageConfig,
      reportedConfidence: p.reportedConfidence,
      durationMs: p.durationMs,
      lineCount: p.lines.length,
      wordCount: p.words.length,
      preprocessingVariant: p.preprocessingVariant,
      warnings: p.warnings,
    })),
    fields: result.fields.map((f) => ({
      fieldKey: f.fieldKey,
      registryFieldKey: f.registryFieldKey,
      state: f.state,
      applicantLabel: f.applicantLabel,
      suggestedValue: f.suggestedValue,
      maskedDisplayValue: f.maskedDisplayValue,
      independentSourceCount: f.independentSourceCount,
      hasConflict: f.hasConflict,
      conflictReason: f.conflictReason,
      validationIssues: f.validationIssues,
      uncertaintyReasons: f.uncertaintyReasons,
      requiresApplicantConfirmation: f.requiresApplicantConfirmation,
      existingConfirmedProtected: f.existingConfirmedProtected,
      candidateCount: f.candidates.length,
      provenance: f.provenance,
      candidates: f.candidates.map((c) => ({
        candidateId: c.candidateId,
        sourceMethod: c.sourceMethod,
        dependencyGroup: c.dependencyGroup,
        rawValue: c.rawValue,
        normalizedValue: c.normalizedValue,
        sourcePage: c.sourcePage,
        sourceRegion: c.sourceRegion,
        supportingText: c.supportingText,
        engineIdentifier: c.engineIdentifier,
        modelIdentifier: c.modelIdentifier,
        reportedConfidence: c.reportedConfidence,
        confidenceType: c.confidenceType,
        validationStatus: c.validationStatus,
        uncertaintyReasons: c.uncertaintyReasons,
      })),
    })),
    missingFields: result.missingFields,
    unreadableFields: result.unreadableFields,
    conflictingFields: result.conflictingFields,
    warnings: result.warnings,
    externalAiUsed: result.externalAiUsed,
    durationMs: result.durationMs,
    completedAt: result.completedAt,
  };
}

export function registerPhase11Routes(app: Express): void {
  // Public sanitized capability check — zero secrets or PII
  app.get('/api/extraction/capabilities', (_req: Request, res: Response) => {
    res.json(buildExtractionCapabilitiesSummary());
  });

  // GET /api/documents/:id/extraction
  app.get('/api/documents/:id/extraction', async (req: Request, res: Response) => {
    const idCheck = extractionUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid document identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = getExtractionResultByDocument(idCheck.data);
      if (!result) {
        res.status(404).json({ error: 'No extraction result found for this document yet.' });
        return;
      }
      if (result.ownerUserId !== caller.user.id) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ extraction: sanitizeExtractionResultForResponse(result) });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load document extraction results.');
    }
  });

  // GET /api/extraction/jobs/:id
  app.get('/api/extraction/jobs/:id', async (req: Request, res: Response) => {
    const idCheck = extractionUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid extraction job identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const job = getJobInMemory(idCheck.data);
      if (!job) {
        res.status(404).json({ error: 'Extraction job not found.' });
        return;
      }
      if (job.ownerUserId !== caller.user.id) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ job });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load extraction job.');
    }
  });

  // POST /api/extraction/jobs/:id/retry
  app.post('/api/extraction/jobs/:id/retry', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`ext_retry:${getIpKey(req)}`, 15, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many extraction retry requests.' });
      return;
    }
    const idCheck = extractionUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid extraction job identifier.' });
      return;
    }
    const parsed = retryExtractionJobRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid retry request payload.' });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const job = getJobInMemory(idCheck.data);
      if (!job) {
        res.status(404).json({ error: 'Extraction job not found.' });
        return;
      }
      if (job.ownerUserId !== caller.user.id) {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (!job.retryable || job.attempt >= job.maxAttempts) {
        res.status(409).json({
          error: 'This extraction job is not eligible for retry.',
          code: job.errorCode ?? 'NOT_RETRYABLE',
        });
        return;
      }

      const repo = new ExtractionRepository(supabase);
      const jobService = new ExtractionJobService(repo);
      const claim = await jobService.claimJob({
        jobId: job.jobId,
        workerId: `retry-${caller.user.id.slice(0, 8)}`,
        activeDocumentVersion: job.documentVersion,
      });
      if (!claim.ok) {
        res.status(409).json({ error: claim.message, code: claim.code });
        return;
      }

      res.status(202).json({
        code: 'EXTRACTION_RETRY_SCHEDULED',
        job: claim.job,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to schedule extraction retry.');
    }
  });

  // GET /api/applications/:id/extracted-fields
  app.get('/api/applications/:id/extracted-fields', async (req: Request, res: Response) => {
    const idCheck = extractionUuidSchema.safeParse(req.params.id);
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
      const results = listExtractionResultsForApplication(idCheck.data, caller.user.id);
      const fields = results.flatMap((r) =>
        r.fields.map((f) => ({
          evidenceId: `${r.documentId}:${f.fieldKey}`,
          documentId: r.documentId,
          documentType: r.documentType,
          fieldKey: f.fieldKey,
          registryFieldKey: f.registryFieldKey,
          state: f.state,
          applicantLabel: f.applicantLabel,
          suggestedValue: f.suggestedValue,
          maskedDisplayValue: f.maskedDisplayValue,
          hasConflict: f.hasConflict,
          conflictReason: f.conflictReason,
          requiresApplicantConfirmation: f.requiresApplicantConfirmation,
          existingConfirmedProtected: f.existingConfirmedProtected,
          provenance: f.provenance,
          candidateCount: f.candidates.length,
        })),
      );
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        fields,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to list extracted fields.');
    }
  });

  // Note: GET /api/applications/:id/field-conflicts is authoritatively registered in phase12-routes.ts

  // GET /api/applications/:id/missing-fields
  app.get('/api/applications/:id/missing-fields', async (req: Request, res: Response) => {
    const idCheck = extractionUuidSchema.safeParse(req.params.id);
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
      const results = listExtractionResultsForApplication(idCheck.data, caller.user.id);
      const missingFields = results.flatMap((r) =>
        r.missingFields.map((m) => ({
          documentId: r.documentId,
          documentType: r.documentType,
          ...m,
        })),
      );
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ applicationId: idCheck.data, missingFields });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to list missing fields.');
    }
  });

  // GET /api/extracted-fields/:id/evidence (accepts `${docUuid}:${fieldKey}` or candidate UUID)
  app.get('/api/extracted-fields/:id/evidence', async (req: Request, res: Response) => {
    const rawId = String(req.params.id || '').trim();
    if (!rawId || rawId.length > 160 || !/^[a-zA-Z0-9:\-_]+$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid evidence identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const hit = findFieldEvidenceByKey(rawId, caller.user.id);
      if (!hit) {
        res.status(404).json({ error: 'Evidence record not found or access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        documentId: hit.result.documentId,
        documentVersion: hit.result.documentVersion,
        documentType: hit.result.documentType,
        fieldKey: hit.field.fieldKey,
        state: hit.field.state,
        applicantLabel: hit.field.applicantLabel,
        provenance: hit.field.provenance,
        candidates: hit.field.candidates,
        warnings: hit.result.warnings,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load field evidence.');
    }
  });

  // POST /api/extracted-fields/:id/confirm (explicit applicant confirmation — locks value)
  app.post('/api/extracted-fields/:id/confirm', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rawId = String(req.params.id || '').trim();
    if (!rawId || rawId.length > 160 || !/^[a-zA-Z0-9:\-_]+$/.test(rawId)) {
      res.status(400).json({ error: 'Invalid field identifier.' });
      return;
    }
    const parsed = confirmExtractedFieldRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Explicit confirmation and non-empty value are required.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const hit = findFieldEvidenceByKey(rawId, caller.user.id);
      if (!hit) {
        res.status(404).json({ error: 'Extracted field not found or access denied.' });
        return;
      }
      const spec = resolveFieldSpecsForDocument(hit.result.documentType).find(
        (s) => s.fieldKey === hit.field.fieldKey,
      );
      const repo = new ExtractionRepository(supabase);
      await repo.confirmExtractedField({
        applicationId: hit.result.applicationId,
        ownerUserId: caller.user.id,
        fieldKey: hit.field.fieldKey,
        value: parsed.data.value,
        documentId: hit.result.documentId,
        sensitive: Boolean(spec?.sensitive),
      });
      await repo.recordSanitizedAuditEvent({
        applicationId: hit.result.applicationId,
        actorId: caller.user.id,
        eventType: 'extracted_field_confirmed',
        payload: {
          documentId: hit.result.documentId,
          fieldKey: hit.field.fieldKey,
          hadConflict: hit.field.hasConflict,
        },
      });
      res.json({
        status: 'confirmed',
        fieldKey: hit.field.fieldKey,
        maskedDisplayValue: spec?.sensitive ? maskSensitiveValue(parsed.data.value) : parsed.data.value,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to confirm extracted field.');
    }
  });

  // POST /api/jobs/extract — Strictly HMAC-signed background worker execution endpoint
  app.post('/api/jobs/extract', async (req: Request, res: Response) => {
    const parsed = extractJobPayloadSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid extraction job payload.' });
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

    const docMeta = getDocumentSidecar(parsed.data.documentId);
    if (!docMeta) {
      res.status(404).json({
        code: 'DOCUMENT_NOT_FOUND',
        error: 'Referenced document metadata is unavailable for extraction.',
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    if (!supabase) {
      res.status(503).json({
        code: 'STORAGE_UNAVAILABLE',
        error: 'Supabase private storage client is unavailable in this runtime.',
      });
      return;
    }

    const { data: blob, error: dlErr } = await supabase.storage
      .from(docMeta.storageBucket)
      .download(docMeta.storagePath);
    if (dlErr || !blob) {
      res.status(503).json({
        code: 'DOCUMENT_DOWNLOAD_FAILED',
        error: 'Unable to retrieve private document from cds-private-documents.',
      });
      return;
    }

    const repo = new ExtractionRepository(supabase);
    const jobService = new ExtractionJobService(repo);
    const claim = await jobService.claimJob({
      jobId: parsed.data.jobId,
      workerId: `worker-${process.pid}`,
      activeDocumentVersion: docMeta.version,
    });
    if (!claim.ok) {
      res.status(409).json({ code: claim.code, error: claim.message });
      return;
    }

    try {
      const buffer = Buffer.from(await blob.arrayBuffer());
      const orchestrator = new ExtractionOrchestrator(repo, jobService);
      const result = await orchestrator.executeDocumentExtraction({
        jobId: claim.job.jobId,
        applicationId: parsed.data.applicationId,
        documentId: docMeta.id,
        documentVersion: docMeta.version,
        ownerUserId: docMeta.ownerUserId,
        documentType: docMeta.logicalCategory,
        mimeType: docMeta.verifiedMimeType,
        fileBuffer: buffer,
      });

      res.status(200).json({
        code: 'EXTRACTION_COMPLETED',
        extraction: sanitizeExtractionResultForResponse(result),
      });
    } catch (error) {
      const failed = await jobService.failJob(claim.job.jobId, error);
      res.status(failed?.retryable ? 503 : 422).json({
        code: failed?.errorCode ?? 'EXTRACTION_FAILED',
        error: failed?.errorMessage ?? 'Document extraction failed.',
        retryable: Boolean(failed?.retryable),
      });
    }
  });
}
