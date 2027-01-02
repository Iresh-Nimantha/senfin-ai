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
import crypto from 'node:crypto';
import { z } from 'zod';
import { prepareImageForExtraction } from '../extraction/document-preprocessor';
import { getDocumentExtractorConfig } from '../extraction/document-extractors/registry';
import { verifySupportingTextPresence } from '../extraction/evidence-validator';
import { fuseFieldCandidates } from '../extraction/extraction-fusion';
import { normalizeFieldByType, parseSriLankanNic } from '../extraction/field-normalizer';
import { GroqVisionExtractionProvider } from '../extraction/groq-vision-provider';
import { extractNativePdfText } from '../extraction/pdf-text-extractor';
import { extractStructuredFieldsFromText } from '../extraction/structured-text-extractor';
import {
  confirmExtractedFieldRequestSchema,
  extractJobPayloadSchema,
  extractionDocumentTypeSchema,
  extractionUuidSchema,
  findFieldSpecAcrossDocuments,
  normalizeCanonicalDocumentType,
  resolveFieldSpecsForDocument,
  retryExtractionJobRequestSchema,
  type ExtractionFieldSpec,
} from '../extraction/schemas/document-schemas';
import { getSharedTesseractProvider } from '../extraction/tesseract-provider';
import {
  EXTRACTION_PIPELINE_VERSION,
  type ExtractionCapabilitiesSummary,
  type ExtractionCandidate,
  type ExtractionDocumentResult,
  type ExtractionSourceMethod,
  type FieldFusionResult,
  type OcrPageResult,
} from '../extraction/types';
import { buildMissingFieldsSummary } from '../extraction/extraction-orchestrator';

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

  // Stateless server-side image/PDF extraction (zero disk or DB persistence).
  // Runs Sharp preprocessing + Tesseract OCR (with threshold fallback) or native PDF.js text,
  // plus privacy-gated Groq Vision / Groq Text when enabled by server policy, deterministic fallback,
  // NIC derivation (DOB & gender), and multi-source candidate fusion.
  app.post('/api/extraction/analyze-image', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    if (req.headers.origin && !isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`ext_analyze:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Too many document analysis requests. Please wait a moment and try again.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    const requestSchema = z.object({
      documentType: extractionDocumentTypeSchema,
      mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
      dataBase64: z.string().min(16).max(14_500_000),
      fileName: z.string().max(180).optional(),
      allowExternalAi: z.boolean().optional().default(true),
    }).strict();

    const parsed = requestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid document analysis payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const startedAt = Date.now();
    const { documentType, mimeType, allowExternalAi } = parsed.data;
    const rawBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
    let fileBuffer: Buffer;
    try {
      fileBuffer = Buffer.from(rawBase64, 'base64');
    } catch {
      res.status(400).json({ error: 'Document data is not valid base64.' });
      return;
    }
    if (fileBuffer.length === 0 || fileBuffer.length > 10 * 1024 * 1024) {
      res.status(400).json({ error: 'Document must be between 1 byte and 10 MB.' });
      return;
    }

    // Validate actual file magic bytes against declared MIME type
    const isJpeg = fileBuffer.length >= 3 && fileBuffer[0] === 0xff && fileBuffer[1] === 0xd8 && fileBuffer[2] === 0xff;
    const isPng =
      fileBuffer.length >= 8 &&
      fileBuffer[0] === 0x89 && fileBuffer[1] === 0x50 && fileBuffer[2] === 0x4e && fileBuffer[3] === 0x47;
    const isWebp =
      fileBuffer.length >= 12 &&
      fileBuffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      fileBuffer.subarray(8, 12).toString('ascii') === 'WEBP';
    const isPdf = fileBuffer.length >= 4 && fileBuffer.subarray(0, 4).toString('ascii') === '%PDF';

    const magicMatches =
      (mimeType === 'image/jpeg' && isJpeg) ||
      (mimeType === 'image/png' && isPng) ||
      (mimeType === 'image/webp' && isWebp) ||
      (mimeType === 'application/pdf' && isPdf);
    if (!magicMatches) {
      res.status(400).json({ error: 'File contents do not match the declared document format.' });
      return;
    }

    try {
      const policy = loadExtractionPolicyConfig();
      const canonicalType = normalizeCanonicalDocumentType(documentType);
      const config = getDocumentExtractorConfig(canonicalType);
      const specs = resolveFieldSpecsForDocument(canonicalType);
      const ocrProvider = getSharedTesseractProvider();
      const visionProvider = new GroqVisionExtractionProvider();

      const methodsExecuted = new Set<ExtractionSourceMethod>();
      const warnings: string[] = [];
      const ocrResults: OcrPageResult[] = [];
      const candidates: ExtractionCandidate[] = [];
      const textPages: Array<{ pageNumber: number; text: string; origin: 'pdf_native' | 'ocr' }> = [];
      const tempDocId = crypto.randomUUID();
      const tempAppId = crypto.randomUUID();
      const tempJobId = crypto.randomUUID();
      const nowIso = new Date().toISOString();

      let visionStatus: ExtractionDocumentResult['visionStatus'] = 'skipped_native_pdf';
      let visionNote: string | null = null;
      let structuredTextStatus: ExtractionDocumentResult['structuredTextStatus'] = 'skipped_no_text';
      let externalAiUsed = false;
      let detectedDocumentType: string = canonicalType;
      let transformations: string[] = [];
      let avgOcrConfidence: number | null = null;

      if (mimeType === 'application/pdf') {
        const pdfSummary = await extractNativePdfText(fileBuffer);
        warnings.push(...pdfSummary.warnings);
        if (pdfSummary.isPasswordProtected) {
          res.status(422).json({ error: 'Password-protected PDFs cannot be analyzed. Upload an unlocked copy.' });
          return;
        }
        if (pdfSummary.isCorrupted) {
          res.status(422).json({ error: 'PDF appears corrupted or unreadable.' });
          return;
        }
        if (pdfSummary.exceedsPageLimit) {
          res.status(422).json({ error: 'PDF exceeds the maximum supported page count.' });
          return;
        }
        const nativePages = pdfSummary.pages.filter((p) => !p.isScannedLikely && p.text.trim());
        if (nativePages.length > 0) {
          methodsExecuted.add('native_pdf');
          for (const p of nativePages) {
            textPages.push({ pageNumber: p.pageNumber, text: p.text, origin: 'pdf_native' });
          }
        } else {
          warnings.push('This PDF appears to be scanned without embedded text. Try uploading a clear photo or screenshot of the key page.');
        }
        visionStatus = 'skipped_native_pdf';
      } else {
        const variants = await prepareImageForExtraction(fileBuffer, { includeThresholdVariant: true });
        const colorVariant = variants.find((v) => v.variant === 'oriented_color') ?? variants[0];
        const ocrVariant = variants.find((v) => v.variant === 'grayscale_normalized') ?? variants[0];
        const thresholdVariant = variants.find((v) => v.variant === 'high_contrast_threshold') ?? null;
        transformations = ocrVariant.transformations;

        const targetLangs = config.defaultLanguages;
        const canRunVision = allowExternalAi && policy.groqVisionApproved && Boolean(policy.groqVisionModel);

        const [ocrOutcome, visionOutcome] = await Promise.allSettled([
          ocrProvider.isAvailable()
            ? ocrProvider.recognizePage({
                imageBuffer: ocrVariant.buffer,
                pageNumber: 1,
                languages: targetLangs,
                preprocessingVariant: ocrVariant.variant,
                preprocessingVersion: ocrVariant.preprocessingVersion,
                psm: config.psm,
                timeoutMs: policy.ocrTimeoutMs,
                imageWidthPx: ocrVariant.widthPx,
                imageHeightPx: ocrVariant.heightPx,
              })
            : Promise.reject(new Error('Local OCR engine is unavailable.')),
          canRunVision
            ? visionProvider.extractIndependent({
                imageBuffer: colorVariant.buffer,
                mimeType: 'image/png',
                documentType: canonicalType,
                pageNumber: 1,
                timeoutMs: 30_000,
              })
            : Promise.resolve(null),
        ]);

        let primaryOcr: OcrPageResult | null = null;
        if (ocrOutcome.status === 'fulfilled') {
          primaryOcr = ocrOutcome.value;
          ocrResults.push(primaryOcr);
          methodsExecuted.add('tesseract_ocr');
          warnings.push(...primaryOcr.warnings);
        } else {
          warnings.push('Server OCR could not read text from this image.');
        }

        // High-contrast threshold fallback when initial OCR is empty or low confidence
        if (
          thresholdVariant &&
          ocrProvider.isAvailable() &&
          (!primaryOcr ||
            primaryOcr.text.trim().length < 24 ||
            (typeof primaryOcr.reportedConfidence === 'number' && primaryOcr.reportedConfidence < 65))
        ) {
          try {
            const altOcr = await ocrProvider.recognizePage({
              imageBuffer: thresholdVariant.buffer,
              pageNumber: 1,
              languages: targetLangs,
              preprocessingVariant: thresholdVariant.variant,
              preprocessingVersion: thresholdVariant.preprocessingVersion,
              psm: config.psm,
              timeoutMs: policy.ocrTimeoutMs,
              imageWidthPx: thresholdVariant.widthPx,
              imageHeightPx: thresholdVariant.heightPx,
            });
            const altConf = altOcr.reportedConfidence ?? 0;
            const priConf = primaryOcr?.reportedConfidence ?? 0;
            if (
              altOcr.text.trim() &&
              (!primaryOcr ||
                primaryOcr.text.trim().length < 24 ||
                altConf > priConf + 5 ||
                (altOcr.text.trim().length > primaryOcr.text.trim().length * 1.15 && altConf >= priConf - 8))
            ) {
              ocrResults.length = 0;
              ocrResults.push(altOcr);
              primaryOcr = altOcr;
              transformations = thresholdVariant.transformations;
              warnings.push('Applied high-contrast threshold pass to improve OCR clarity.');
            }
          } catch {
            // Keep primary OCR result
          }
        }

        if (primaryOcr && primaryOcr.text.trim()) {
          textPages.push({ pageNumber: 1, text: primaryOcr.text, origin: 'ocr' });
          avgOcrConfidence = primaryOcr.reportedConfidence ?? null;
        }

        if (!canRunVision) {
          visionStatus = 'disabled_not_approved';
          visionNote = allowExternalAi
            ? 'Server Vision AI is not configured on this environment; used enhanced local OCR + structured parsing.'
            : 'External Vision AI was skipped by your selection; used enhanced local OCR only.';
        } else if (visionOutcome.status === 'fulfilled' && visionOutcome.value) {
          const vr = visionOutcome.value;
          if (vr.status === 'ok' && vr.output) {
            visionStatus = 'executed';
            externalAiUsed = true;
            methodsExecuted.add('groq_vision');
            detectedDocumentType = normalizeCanonicalDocumentType(vr.output.detectedDocumentType || canonicalType);
            warnings.push(...vr.output.warnings);
            for (const vf of vr.output.fields) {
              const spec =
                specs.find((s) => s.fieldKey === vf.fieldKey) ??
                findFieldSpecAcrossDocuments(vf.fieldKey);
              if (!spec) continue;
              const norm = normalizeFieldByType(spec.dataType, vf.value);
              candidates.push({
                candidateId: crypto.randomUUID(),
                documentId: tempDocId,
                documentVersion: 1,
                applicationId: tempAppId,
                extractionJobId: tempJobId,
                fieldKey: vf.fieldKey,
                rawValue: vf.value,
                normalizedValue: norm.normalizedValue,
                sourceMethod: 'groq_vision',
                dependencyGroup: 'vision_groq',
                derivedFromCandidateId: null,
                sourcePage: vf.sourcePage ?? 1,
                sourceRegion: null,
                supportingText: vf.supportingText ?? null,
                engineIdentifier: 'groq_vision',
                modelIdentifier: vr.modelIdentifier,
                promptVersion: vr.promptVersion,
                preprocessingVersion: colorVariant.preprocessingVersion,
                reportedConfidence: vf.modelReportedConfidence ?? null,
                confidenceType: typeof vf.modelReportedConfidence === 'number' ? 'model_self_report' : 'none',
                validationStatus: vf.unreadable ? 'unreadable' : norm.validationStatus,
                uncertaintyReasons: [...(vf.uncertaintyReasons ?? []), ...norm.uncertaintyReasons],
                createdAt: nowIso,
              });
            }
          } else {
            visionStatus = vr.status === 'unavailable_no_model' ? 'unavailable_no_model' : 'failed';
            visionNote = vr.message ?? null;
          }
        } else {
          visionStatus = 'failed';
          warnings.push('Independent vision extraction did not complete; kept OCR results.');
        }
      }

      if (textPages.length > 0) {
        const grpOrigin = textPages[0].origin;
        const textRes = await extractStructuredFieldsFromText({
          documentType: canonicalType,
          pages: textPages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
        });
        structuredTextStatus = textRes.status;
        externalAiUsed = externalAiUsed || textRes.externalAiUsed;
        warnings.push(...textRes.warnings);

        if (textRes.output) {
          const sourceMethod: ExtractionSourceMethod =
            grpOrigin === 'pdf_native'
              ? textRes.status === 'executed_groq' ? 'groq_text_from_pdf' : 'deterministic_from_pdf'
              : textRes.status === 'executed_groq' ? 'groq_text_from_ocr' : 'deterministic_from_ocr';
          methodsExecuted.add(sourceMethod);
          const sourceTexts = textPages.map((p) => p.text);

          for (const f of textRes.output.fields) {
            const spec =
              specs.find((s) => s.fieldKey === f.fieldKey) ??
              findFieldSpecAcrossDocuments(f.fieldKey);
            if (!spec) continue;
            const norm = normalizeFieldByType(spec.dataType, f.value);
            const verified = verifySupportingTextPresence(f.supportingText, sourceTexts);
            const uncertainty = [...(f.uncertaintyReasons ?? []), ...norm.uncertaintyReasons];
            if (f.supportingText && !verified && grpOrigin === 'ocr') {
              uncertainty.push('supporting_text_not_exact_match');
            }
            candidates.push({
              candidateId: crypto.randomUUID(),
              documentId: tempDocId,
              documentVersion: 1,
              applicationId: tempAppId,
              extractionJobId: tempJobId,
              fieldKey: f.fieldKey,
              rawValue: f.value,
              normalizedValue: norm.normalizedValue,
              sourceMethod,
              dependencyGroup: grpOrigin === 'pdf_native' ? 'pdf_text_layer' : 'ocr_tesseract',
              derivedFromCandidateId: null,
              sourcePage: f.sourcePage ?? textPages[0].pageNumber,
              sourceRegion: null,
              supportingText: f.supportingText ?? null,
              engineIdentifier: textRes.status === 'executed_groq' ? 'groq_text' : 'deterministic_text',
              modelIdentifier: textRes.modelIdentifier,
              promptVersion: textRes.promptVersion,
              preprocessingVersion: transformations.length > 0 ? EXTRACTION_PIPELINE_VERSION : null,
              reportedConfidence: grpOrigin === 'ocr' ? avgOcrConfidence : null,
              confidenceType: grpOrigin === 'ocr' && typeof avgOcrConfidence === 'number' ? 'ocr_engine_score' : 'none',
              validationStatus: f.unreadable ? 'unreadable' : norm.validationStatus,
              uncertaintyReasons: uncertainty,
              createdAt: nowIso,
            });
          }
        }
      }

      // Deterministic Sri Lankan NIC DOB & gender derivation kept clearly separate
      const nicCand = candidates.find(
        (c) => c.fieldKey === 'nicNumber' && c.validationStatus === 'valid' && c.normalizedValue,
      );
      if (nicCand && nicCand.normalizedValue) {
        const parsedNic = parseSriLankanNic(nicCand.normalizedValue);
        if (parsedNic.validFormat && parsedNic.derivedDateOfBirth) {
          candidates.push({
            candidateId: crypto.randomUUID(),
            documentId: tempDocId,
            documentVersion: 1,
            applicationId: tempAppId,
            extractionJobId: tempJobId,
            fieldKey: 'dateOfBirth',
            rawValue: parsedNic.derivedDateOfBirth,
            normalizedValue: parsedNic.derivedDateOfBirth,
            sourceMethod: 'nic_derivation',
            dependencyGroup: 'derived_nic_number',
            derivedFromCandidateId: nicCand.candidateId,
            sourcePage: nicCand.sourcePage,
            sourceRegion: null,
            supportingText: `Derived from NIC (${parsedNic.ruleVersion})`,
            engineIdentifier: parsedNic.ruleVersion,
            modelIdentifier: null,
            promptVersion: null,
            preprocessingVersion: null,
            reportedConfidence: null,
            confidenceType: 'deterministic_rule',
            validationStatus: 'valid',
            uncertaintyReasons: parsedNic.warnings,
            createdAt: nowIso,
          });
        }
        if (parsedNic.validFormat && parsedNic.derivedGender) {
          candidates.push({
            candidateId: crypto.randomUUID(),
            documentId: tempDocId,
            documentVersion: 1,
            applicationId: tempAppId,
            extractionJobId: tempJobId,
            fieldKey: 'gender',
            rawValue: parsedNic.derivedGender === 'female' ? 'Female' : 'Male',
            normalizedValue: parsedNic.derivedGender === 'female' ? 'Female' : 'Male',
            sourceMethod: 'nic_derivation',
            dependencyGroup: 'derived_nic_number',
            derivedFromCandidateId: nicCand.candidateId,
            sourcePage: nicCand.sourcePage,
            sourceRegion: null,
            supportingText: `Derived from NIC day-of-year (${parsedNic.ruleVersion})`,
            engineIdentifier: parsedNic.ruleVersion,
            modelIdentifier: null,
            promptVersion: null,
            preprocessingVersion: null,
            reportedConfidence: null,
            confidenceType: 'deterministic_rule',
            validationStatus: 'valid',
            uncertaintyReasons: parsedNic.warnings,
            createdAt: nowIso,
          });
        }
      }

      const allSpecs: ExtractionFieldSpec[] = [...specs];
      const seenKeys = new Set(specs.map((s) => s.fieldKey));
      for (const c of candidates) {
        if (seenKeys.has(c.fieldKey)) continue;
        const extraSpec = findFieldSpecAcrossDocuments(c.fieldKey);
        if (extraSpec) {
          seenKeys.add(c.fieldKey);
          allSpecs.push({ ...extraSpec, fieldKey: c.fieldKey, critical: false });
        }
      }

      const fusedFields: FieldFusionResult[] = allSpecs.map((spec) =>
        fuseFieldCandidates({
          fieldKey: spec.fieldKey,
          registryFieldKey: spec.registryFieldKey,
          sensitive: spec.sensitive,
          candidates: candidates.filter((c) => c.fieldKey === spec.fieldKey),
          transformations,
          existingConfirmed: null,
        }),
      );

      const missingFields = buildMissingFieldsSummary(canonicalType, fusedFields);

      res.status(200).json({
        documentType,
        detectedDocumentType,
        methodsExecuted: Array.from(methodsExecuted),
        visionStatus,
        visionNote,
        structuredTextStatus,
        externalAiUsed,
        avgOcrConfidence,
        transformations,
        fields: fusedFields.map((f) => {
          const spec = allSpecs.find((s) => s.fieldKey === f.fieldKey);
          return {
            fieldKey: f.fieldKey,
            registryFieldKey: f.registryFieldKey,
            label: spec?.label ?? f.applicantLabel,
            state: f.state,
            suggestedValue: f.suggestedValue,
            hasConflict: f.hasConflict,
            conflictReason: f.conflictReason,
            validationIssues: f.validationIssues,
            uncertaintyReasons: f.uncertaintyReasons,
            provenance: f.provenance,
            candidates: f.candidates.map((c) => ({
              candidateId: c.candidateId,
              sourceMethod: c.sourceMethod,
              rawValue: c.rawValue,
              normalizedValue: c.normalizedValue,
              sourcePage: c.sourcePage,
              supportingText: c.supportingText,
              reportedConfidence: c.reportedConfidence,
              validationStatus: c.validationStatus,
            })),
          };
        }),
        missingFields,
        warnings: Array.from(new Set(warnings)),
        durationMs: Date.now() - startedAt,
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to analyze document.';
      res.status(422).json({ error: msg });
    }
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
      if (own !== 'ok') {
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
        schemaStatus: 'ok',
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
      if (own !== 'ok') {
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
