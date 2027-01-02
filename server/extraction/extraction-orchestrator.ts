import crypto from 'node:crypto';
import { WORKFLOW_FIELD_REGISTRY } from '../workflow/field-registry';
import { getDocumentExtractorConfig } from './document-extractors/registry';
import { prepareImageForExtraction } from './document-preprocessor';
import { verifySupportingTextPresence } from './evidence-validator';
import { fuseFieldCandidates, type ExistingConfirmedFieldInfo } from './extraction-fusion';
import { ExtractionJobService } from './extraction-job-service';
import { loadExtractionPolicyConfig } from './extraction-policy';
import { ExtractionRepository } from './extraction-repository';
import { validateExtractionResultIntegrity } from './extraction-result-validator';
import { normalizeFieldByType, parseSriLankanNic } from './field-normalizer';
import { GroqVisionExtractionProvider } from './groq-vision-provider';
import type { OcrProvider } from './ocr-provider';
import { extractNativePdfText } from './pdf-text-extractor';
import {
  findFieldSpecAcrossDocuments,
  resolveFieldSpecsForDocument,
  type ExtractionFieldSpec,
} from './schemas/document-schemas';
import { extractStructuredFieldsFromText } from './structured-text-extractor';
import { getSharedTesseractProvider } from './tesseract-provider';
import {
  EXTRACTION_PIPELINE_VERSION,
  type ExtractionCandidate,
  type ExtractionDocumentResult,
  type ExtractionSourceMethod,
  type FieldFusionResult,
  type MissingFieldItem,
  type OcrPageResult,
  type PdfTextExtractionSummary,
  type SupportedOcrLang,
} from './types';
import type { VisionExtractionProvider } from './vision-provider';

export interface OrchestratorInput {
  jobId: string;
  applicationId: string;
  documentId: string;
  documentVersion: number;
  ownerUserId: string;
  documentType: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf';
  fileBuffer: Buffer;
  languagesOverride?: SupportedOcrLang[];
  renderedPdfPages?: Array<{ pageNumber: number; buffer: Buffer }>;
  existingConfirmedFields?: Map<string, ExistingConfirmedFieldInfo>;
  ocrProvider?: OcrProvider;
  visionProvider?: VisionExtractionProvider;
}

function findBestOcrRegion(
  value: string | null,
  ocrPages: OcrPageResult[],
  sourcePage: number | null,
) {
  if (!value) return null;
  const page = ocrPages.find((p) => p.pageNumber === (sourcePage ?? 1)) ?? ocrPages[0];
  if (!page) return null;
  const needle = value.toLowerCase().trim();
  const matchedLine = page.lines.find((l) => l.text.toLowerCase().includes(needle));
  if (!matchedLine?.bbox) return null;
  return {
    pageNumber: page.pageNumber,
    bbox: matchedLine.bbox,
    imageWidthPx: page.imageWidthPx ?? undefined,
    imageHeightPx: page.imageHeightPx ?? undefined,
    coordinateSpace: 'pixel' as const,
  };
}

/**
 * Classifies missing fields against the Phase 09 field registry so employment,
 * income, and compliance declarations are NEVER misreported as OCR failures.
 */
export function buildMissingFieldsSummary(
  documentType: string,
  fusedFields: FieldFusionResult[],
): MissingFieldItem[] {
  const items: MissingFieldItem[] = [];
  const specs = resolveFieldSpecsForDocument(documentType);

  for (const field of fusedFields) {
    if (field.state === 'consistent' || field.state === 'locked_confirmed' || field.state === 'single_source') {
      continue;
    }
    const spec = specs.find((s) => s.fieldKey === field.fieldKey);
    const registryDef = field.registryFieldKey
      ? WORKFLOW_FIELD_REGISTRY.find((r) => r.fieldKey === field.registryFieldKey)
      : undefined;

    if (field.state === 'conflicting') {
      items.push({
        fieldKey: field.fieldKey,
        categoryKey: registryDef?.categoryKey ?? 'personal',
        reason: 'conflicting',
        required: Boolean(spec?.critical),
        isOcrFailure: false,
        message: 'Conflicting values detected; please choose the accurate value explicitly.',
      });
    } else if (field.state === 'unreadable') {
      items.push({
        fieldKey: field.fieldKey,
        categoryKey: registryDef?.categoryKey ?? 'personal',
        reason: 'unreadable',
        required: Boolean(spec?.critical),
        isOcrFailure: true,
        message: 'Field could not be read reliably from this document; retake or enter manually.',
      });
    } else if (field.state === 'invalid') {
      items.push({
        fieldKey: field.fieldKey,
        categoryKey: registryDef?.categoryKey ?? 'personal',
        reason: 'invalid',
        required: Boolean(spec?.critical),
        isOcrFailure: false,
        message: 'Extracted value failed format validation and requires review.',
      });
    } else if (field.state === 'missing') {
      items.push({
        fieldKey: field.fieldKey,
        categoryKey: registryDef?.categoryKey ?? 'personal',
        reason: 'absent_from_document',
        required: Boolean(spec?.critical),
        isOcrFailure: false,
        message: 'Not found on this document; may come from another document or applicant input.',
      });
    }
  }

  return items;
}

/**
 * Full 19-step hybrid extraction orchestrator.
 * - Image docs: safe Sharp preprocessing -> parallel Tesseract OCR + privacy-gated independent Groq Vision -> structured text extraction -> normalization -> NIC derivation check -> fusion.
 * - Native PDFs: embedded PDF.js text first -> structured text extraction (skips unnecessary OCR).
 * - Scanned/mixed PDFs: native text on text pages + OCR on scanned rendered pages when provided.
 */
export class ExtractionOrchestrator {
  constructor(
    private readonly repo: ExtractionRepository,
    private readonly jobService: ExtractionJobService,
  ) {}

  async executeDocumentExtraction(input: OrchestratorInput): Promise<ExtractionDocumentResult> {
    const startedAt = Date.now();
    const policy = loadExtractionPolicyConfig();
    const config = getDocumentExtractorConfig(input.documentType);
    const specs = resolveFieldSpecsForDocument(input.documentType);
    const ocrProvider = input.ocrProvider ?? getSharedTesseractProvider();
    const visionProvider = input.visionProvider ?? new GroqVisionExtractionProvider();

    const methodsExecuted = new Set<ExtractionSourceMethod>();
    const warnings: string[] = [];
    const ocrResults: OcrPageResult[] = [];
    let pdfSummary: PdfTextExtractionSummary | null = null;
    let transformations: string[] = [];
    let visionStatus: ExtractionDocumentResult['visionStatus'] = 'skipped_native_pdf';
    let visionNote: string | null = null;
    let structuredTextStatus: ExtractionDocumentResult['structuredTextStatus'] = 'skipped_no_text';
    let externalAiUsed = false;

    const candidates: ExtractionCandidate[] = [];
    const nowIso = new Date().toISOString();

    await this.jobService.updateMilestone(input.jobId, 'preparing_document');

    const textPagesForExtraction: Array<{
      pageNumber: number;
      text: string;
      origin: 'pdf_native' | 'ocr';
    }> = [];

    // Branch A: PDF processing (native vs scanned vs mixed)
    if (input.mimeType === 'application/pdf') {
      await this.jobService.updateMilestone(input.jobId, 'reading_document_text');
      pdfSummary = await extractNativePdfText(input.fileBuffer);
      warnings.push(...pdfSummary.warnings);

      if (pdfSummary.isPasswordProtected) {
        throw Object.assign(new Error('PDF is password-protected.'), { code: 'PASSWORD_PROTECTED_PDF' });
      }
      if (pdfSummary.isCorrupted) {
        throw Object.assign(new Error('PDF appears malformed or corrupted.'), { code: 'CORRUPTED_FILE' });
      }
      if (pdfSummary.exceedsPageLimit) {
        throw Object.assign(new Error('PDF exceeds maximum allowed page count.'), { code: 'PAGE_LIMIT_EXCEEDED' });
      }

      const nativePages = pdfSummary.pages.filter((p) => !p.isScannedLikely);
      if (nativePages.length > 0) {
        methodsExecuted.add('native_pdf');
        for (const p of nativePages) {
          textPagesForExtraction.push({
            pageNumber: p.pageNumber,
            text: p.text,
            origin: 'pdf_native',
          });
        }
      }

      // Scanned or mixed PDF pages use OCR only when rendered page images are provided
      const scannedPages = pdfSummary.pages.filter((p) => p.isScannedLikely);
      if (scannedPages.length > 0) {
        if (input.renderedPdfPages && input.renderedPdfPages.length > 0 && ocrProvider.isAvailable()) {
          await this.jobService.updateMilestone(input.jobId, 'analyzing_document_layout');
          const targetLangs = input.languagesOverride ?? config.defaultLanguages;
          for (const sp of scannedPages) {
            const rendered = input.renderedPdfPages.find((r) => r.pageNumber === sp.pageNumber);
            if (!rendered) continue;
            const variants = await prepareImageForExtraction(rendered.buffer, {
              includeThresholdVariant: config.includeThresholdVariant,
            });
            const ocrImg = variants.find((v) => v.variant === 'grayscale_normalized') ?? variants[0];
            transformations = ocrImg.transformations;
            const pageOcr = await ocrProvider.recognizePage({
              imageBuffer: ocrImg.buffer,
              pageNumber: sp.pageNumber,
              languages: targetLangs,
              preprocessingVariant: ocrImg.variant,
              preprocessingVersion: ocrImg.preprocessingVersion,
              psm: config.psm,
              timeoutMs: policy.ocrTimeoutMs,
              imageWidthPx: ocrImg.widthPx,
              imageHeightPx: ocrImg.heightPx,
            });
            ocrResults.push(pageOcr);
            methodsExecuted.add('tesseract_ocr');
            if (pageOcr.text.trim()) {
              textPagesForExtraction.push({
                pageNumber: pageOcr.pageNumber,
                text: pageOcr.text,
                origin: 'ocr',
              });
            }
          }
        } else {
          warnings.push(
            'Scanned PDF page rasterization requires a PDF renderer worker; native text extraction completed on readable pages only.',
          );
        }
      }
      visionStatus = 'skipped_native_pdf';
    } else {
      // Branch B: Image document -> safe preprocessing -> parallel OCR + independent Vision
      const variants = await prepareImageForExtraction(input.fileBuffer, {
        includeThresholdVariant: true,
      });
      const colorVariant = variants.find((v) => v.variant === 'oriented_color') ?? variants[0];
      const ocrVariant = variants.find((v) => v.variant === 'grayscale_normalized') ?? variants[0];
      const thresholdVariant = variants.find((v) => v.variant === 'high_contrast_threshold') ?? null;
      transformations = ocrVariant.transformations;

      await this.jobService.updateMilestone(input.jobId, 'reading_document_text');
      const targetLangs = input.languagesOverride ?? config.defaultLanguages;

      // Run OCR and independent Vision in parallel (Vision receives ZERO OCR text!)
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
          : Promise.reject(new Error('Tesseract OCR provider is unavailable.')),
        visionProvider.extractIndependent({
          imageBuffer: colorVariant.buffer,
          mimeType: 'image/png',
          documentType: input.documentType,
          pageNumber: 1,
          timeoutMs: 30_000,
        }),
      ]);

      let primaryOcr: OcrPageResult | null = null;
      if (ocrOutcome.status === 'fulfilled') {
        primaryOcr = ocrOutcome.value;
        ocrResults.push(primaryOcr);
        methodsExecuted.add('tesseract_ocr');
        warnings.push(...primaryOcr.warnings);
      } else {
        warnings.push('OCR could not read text from this image.');
      }

      // Adaptive high-contrast threshold OCR fallback when initial pass is empty or low confidence
      const needsThresholdFallback =
        Boolean(thresholdVariant && ocrProvider.isAvailable()) &&
        (!primaryOcr ||
          primaryOcr.text.trim().length < 24 ||
          (typeof primaryOcr.reportedConfidence === 'number' && primaryOcr.reportedConfidence < 65));
      if (needsThresholdFallback && thresholdVariant) {
        try {
          const fallbackOcr = await ocrProvider.recognizePage({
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
          const fallbackConf = fallbackOcr.reportedConfidence ?? 0;
          const primaryConf = primaryOcr?.reportedConfidence ?? 0;
          const useFallback =
            !primaryOcr ||
            primaryOcr.text.trim().length < 24 ||
            (fallbackOcr.text.trim().length > primaryOcr.text.trim().length * 1.15 && fallbackConf >= primaryConf - 8) ||
            fallbackConf > primaryConf + 5;
          if (useFallback && fallbackOcr.text.trim()) {
            ocrResults.length = 0;
            ocrResults.push(fallbackOcr);
            methodsExecuted.add('tesseract_ocr');
            transformations = thresholdVariant.transformations;
            primaryOcr = fallbackOcr;
            warnings.push('Applied high-contrast threshold OCR pass to improve legibility.');
          }
        } catch {
          warnings.push('High-contrast OCR retry could not complete; kept initial OCR reading.');
        }
      }

      if (primaryOcr && primaryOcr.text.trim()) {
        textPagesForExtraction.push({
          pageNumber: 1,
          text: primaryOcr.text,
          origin: 'ocr',
        });
      }

      if (visionOutcome.status === 'fulfilled') {
        const vr = visionOutcome.value;
        if (vr.status === 'ok' && vr.output) {
          visionStatus = 'executed';
          externalAiUsed = true;
          methodsExecuted.add('groq_vision');
          warnings.push(...vr.output.warnings);
          for (const vf of vr.output.fields) {
            const spec =
              specs.find((s) => s.fieldKey === vf.fieldKey) ??
              findFieldSpecAcrossDocuments(vf.fieldKey);
            if (!spec) continue;
            const norm = normalizeFieldByType(spec.dataType, vf.value);
            candidates.push({
              candidateId: crypto.randomUUID(),
              documentId: input.documentId,
              documentVersion: input.documentVersion,
              applicationId: input.applicationId,
              extractionJobId: input.jobId,
              fieldKey: vf.fieldKey,
              rawValue: vf.value,
              normalizedValue: norm.normalizedValue,
              sourceMethod: 'groq_vision',
              dependencyGroup: 'vision_groq',
              derivedFromCandidateId: null,
              sourcePage: vf.sourcePage ?? 1,
              sourceRegion: null, // Do NOT fabricate coordinates when vision provider cannot guarantee them
              supportingText: vf.supportingText ?? null,
              engineIdentifier: 'groq_vision',
              modelIdentifier: vr.modelIdentifier,
              promptVersion: vr.promptVersion,
              preprocessingVersion: colorVariant.preprocessingVersion,
              reportedConfidence: vf.modelReportedConfidence ?? null,
              confidenceType: typeof vf.modelReportedConfidence === 'number' ? 'model_self_report' : 'none',
              validationStatus: vf.unreadable ? 'unreadable' : norm.validationStatus,
              uncertaintyReasons: [
                ...(vf.uncertaintyReasons ?? []),
                ...norm.uncertaintyReasons,
              ],
              createdAt: nowIso,
            });
          }
        } else if (vr.status === 'disabled_not_approved') {
          visionStatus = 'disabled_not_approved';
          visionNote = vr.message ?? null;
        } else if (vr.status === 'unavailable_no_model') {
          visionStatus = 'unavailable_no_model';
          visionNote = vr.message ?? null;
        } else {
          visionStatus = 'failed';
          visionNote = vr.message ?? null;
          warnings.push(vr.message ?? 'Independent vision extraction failed.');
        }
      } else {
        visionStatus = 'failed';
        warnings.push('Independent vision extraction failed unexpectedly.');
      }
    }

    // Step 10: Structured extraction from OCR / Native PDF text
    await this.jobService.updateMilestone(input.jobId, 'extracting_information');
    if (textPagesForExtraction.length > 0) {
      const pdfPages = textPagesForExtraction.filter((p) => p.origin === 'pdf_native');
      const ocrPages = textPagesForExtraction.filter((p) => p.origin === 'ocr');

      const groups: Array<{
        origin: 'pdf_native' | 'ocr';
        pages: Array<{ pageNumber: number; text: string }>;
      }> = [];
      if (pdfPages.length > 0) groups.push({ origin: 'pdf_native', pages: pdfPages });
      if (ocrPages.length > 0) groups.push({ origin: 'ocr', pages: ocrPages });

      for (const grp of groups) {
        const res = await extractStructuredFieldsFromText({
          documentType: input.documentType,
          pages: grp.pages,
        });
        structuredTextStatus = res.status;
        externalAiUsed = externalAiUsed || res.externalAiUsed;
        warnings.push(...res.warnings);

        if (res.output) {
          const sourceMethod: ExtractionSourceMethod =
            grp.origin === 'pdf_native'
              ? res.status === 'executed_groq'
                ? 'groq_text_from_pdf'
                : 'deterministic_from_pdf'
              : res.status === 'executed_groq'
                ? 'groq_text_from_ocr'
                : 'deterministic_from_ocr';

          methodsExecuted.add(sourceMethod);
          const dependencyGroup = grp.origin === 'pdf_native' ? 'pdf_text_layer' : 'ocr_tesseract';
          const sourceTexts = grp.pages.map((p) => p.text);

          for (const f of res.output.fields) {
            const spec =
              specs.find((s) => s.fieldKey === f.fieldKey) ??
              findFieldSpecAcrossDocuments(f.fieldKey);
            if (!spec) continue;
            const norm = normalizeFieldByType(spec.dataType, f.value);
            const ocrPageRef = grp.origin === 'ocr' ? ocrResults.find((o) => o.pageNumber === (f.sourcePage ?? 1)) : undefined;
            const verifiedSupport = verifySupportingTextPresence(f.supportingText, sourceTexts);
            const uncertainty = [...(f.uncertaintyReasons ?? []), ...norm.uncertaintyReasons];
            if (f.supportingText && !verifiedSupport && grp.origin === 'ocr') {
              uncertainty.push('supporting_text_not_exact_match');
            }

            candidates.push({
              candidateId: crypto.randomUUID(),
              documentId: input.documentId,
              documentVersion: input.documentVersion,
              applicationId: input.applicationId,
              extractionJobId: input.jobId,
              fieldKey: f.fieldKey,
              rawValue: f.value,
              normalizedValue: norm.normalizedValue,
              sourceMethod,
              dependencyGroup,
              derivedFromCandidateId: null,
              sourcePage: f.sourcePage ?? grp.pages[0]?.pageNumber ?? 1,
              sourceRegion:
                grp.origin === 'ocr'
                  ? findBestOcrRegion(f.value, ocrResults, f.sourcePage ?? null)
                  : null,
              supportingText: f.supportingText ?? null,
              engineIdentifier: res.status === 'executed_groq' ? 'groq_text' : 'deterministic_text',
              modelIdentifier: res.modelIdentifier,
              promptVersion: res.promptVersion,
              preprocessingVersion: transformations.length > 0 ? EXTRACTION_PIPELINE_VERSION : null,
              reportedConfidence:
                grp.origin === 'ocr'
                  ? (ocrPageRef?.reportedConfidence ?? null)
                  : null,
              confidenceType:
                grp.origin === 'ocr' && typeof ocrPageRef?.reportedConfidence === 'number'
                  ? 'ocr_engine_score'
                  : 'none',
              validationStatus: f.unreadable ? 'unreadable' : norm.validationStatus,
              uncertaintyReasons: uncertainty,
              createdAt: nowIso,
            });
          }
        }
      }
    }

    // Step 11: Deterministic Sri Lankan NIC DOB & gender derivation kept SEPARATE from directly extracted values
    const nicCandidate = candidates.find(
      (c) => c.fieldKey === 'nicNumber' && c.validationStatus === 'valid' && c.normalizedValue,
    );
    if (nicCandidate && nicCandidate.normalizedValue) {
      const parsedNic = parseSriLankanNic(nicCandidate.normalizedValue);
      if (parsedNic.validFormat && parsedNic.derivedDateOfBirth) {
        candidates.push({
          candidateId: crypto.randomUUID(),
          documentId: input.documentId,
          documentVersion: input.documentVersion,
          applicationId: input.applicationId,
          extractionJobId: input.jobId,
          fieldKey: 'dateOfBirth',
          rawValue: parsedNic.derivedDateOfBirth,
          normalizedValue: parsedNic.derivedDateOfBirth,
          sourceMethod: 'nic_derivation',
          dependencyGroup: 'derived_nic_number',
          derivedFromCandidateId: nicCandidate.candidateId,
          sourcePage: nicCandidate.sourcePage,
          sourceRegion: null,
          supportingText: `Derived via rule ${parsedNic.ruleVersion} from NIC number`,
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
          documentId: input.documentId,
          documentVersion: input.documentVersion,
          applicationId: input.applicationId,
          extractionJobId: input.jobId,
          fieldKey: 'gender',
          rawValue: parsedNic.derivedGender === 'female' ? 'Female' : 'Male',
          normalizedValue: parsedNic.derivedGender === 'female' ? 'Female' : 'Male',
          sourceMethod: 'nic_derivation',
          dependencyGroup: 'derived_nic_number',
          derivedFromCandidateId: nicCandidate.candidateId,
          sourcePage: nicCandidate.sourcePage,
          sourceRegion: null,
          supportingText: `Derived via rule ${parsedNic.ruleVersion} from NIC encoded day-of-year`,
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

    // Step 12–15: Deterministic hybrid candidate fusion (include extra cross-category specs found in candidates)
    await this.jobService.updateMilestone(input.jobId, 'comparing_results');
    const confirmedMap =
      input.existingConfirmedFields ??
      (await this.repo.getConfirmedFieldsMap(input.applicationId));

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

    const fusedFields: FieldFusionResult[] = allSpecs.map((spec) => {
      const fieldCandidates = candidates.filter((c) => c.fieldKey === spec.fieldKey);
      return fuseFieldCandidates({
        fieldKey: spec.fieldKey,
        registryFieldKey: spec.registryFieldKey,
        sensitive: spec.sensitive,
        candidates: fieldCandidates,
        transformations,
        existingConfirmed: confirmedMap.get(spec.fieldKey) ?? null,
      });
    });

    const missingFields = buildMissingFieldsSummary(input.documentType, fusedFields);
    const unreadableFields = fusedFields.filter((f) => f.state === 'unreadable').map((f) => f.fieldKey);
    const conflictingFields = fusedFields.filter((f) => f.hasConflict).map((f) => f.fieldKey);

    await this.jobService.updateMilestone(input.jobId, 'preparing_applicant_review');

    const result: ExtractionDocumentResult = {
      extractionJobId: input.jobId,
      documentId: input.documentId,
      documentVersion: input.documentVersion,
      applicationId: input.applicationId,
      ownerUserId: input.ownerUserId,
      documentType: input.documentType,
      pipelineVersion: EXTRACTION_PIPELINE_VERSION,
      methodsExecuted: Array.from(methodsExecuted),
      ocrResults,
      pdfSummary,
      visionStatus,
      visionNote,
      structuredTextStatus,
      fields: fusedFields,
      missingFields,
      unreadableFields,
      conflictingFields,
      warnings: Array.from(new Set(warnings)),
      externalAiUsed,
      durationMs: Date.now() - startedAt,
      completedAt: new Date().toISOString(),
    };

    const integrity = validateExtractionResultIntegrity(result);
    if (!integrity.ok) {
      throw Object.assign(
        new Error(`Extraction integrity check failed: ${integrity.errors.join('; ')}`),
        { code: 'INVALID_MODEL_OUTPUT' },
      );
    }

    await this.repo.persistExtractionResult(result);
    await this.jobService.completeJob({
      jobId: input.jobId,
      needsReview: conflictingFields.length > 0 || unreadableFields.length > 0 || fusedFields.some((f) => f.requiresApplicantConfirmation),
      durationMs: result.durationMs,
      methodsUsed: result.methodsExecuted,
      externalAiUsed: result.externalAiUsed,
      warnings: result.warnings,
    });

    await this.repo.recordSanitizedAuditEvent({
      applicationId: input.applicationId,
      actorId: input.ownerUserId,
      eventType: 'document_extraction_completed',
      payload: {
        documentId: input.documentId,
        documentVersion: input.documentVersion,
        extractionJobId: input.jobId,
        methodsCount: result.methodsExecuted.length,
        conflictCount: conflictingFields.length,
        unreadableCount: unreadableFields.length,
        externalAiUsed,
        durationMs: result.durationMs,
      },
    });

    return result;
  }
}
