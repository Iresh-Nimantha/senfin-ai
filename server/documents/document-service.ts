import { validReplacement } from '../../src/lib/documents/slots';
import crypto from 'node:crypto';
import { issueUploadTicket, readUploadTicket } from './upload-ticket';
import type { SupabaseClient } from '@supabase/supabase-js';
import { APPLICANT_EDITABLE_STATUSES } from '../../src/lib/supabase/types';
import {
  classifyDocumentLocally,
  classifyWithGroqVisionIfApproved,
} from './classifier';
import {
  DocumentRepository,
  getDocumentSidecar,
  getUploadIntent,
  sanitizeDocumentForResponse,
  saveDocumentSidecar,
  saveUploadIntent,
  updateUploadIntent,
} from './document-repository';
import {
  buildServerStoragePath,
  findApplicationDuplicateByChecksum,
  getExtensionForMime,
  sanitizeOriginalFilename,
  validateDocumentBuffer,
} from './file-validator';
import {
  buildExtractionJobIdempotencyKey,
  canApplicantDeleteDocument,
  mapLifecycleToDbStatus,
  resolveLifecycleAfterInspection,
} from './lifecycle';
import { inspectPdfDocument } from './pdf-processor';
import { generateImageDerivatives } from './preprocessor';
import { assessImageQuality, assessPdfQuality } from './quality-assessor';
import {
  AUTHORITATIVE_DOCUMENT_BUCKET,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_SELFIE_FILE_BYTES,
  SIGNED_UPLOAD_TTL_SECONDS,
  mapLogicalTypeToDbType,
  type ApprovedDbDocumentType,
  type DocumentClassificationResult,
  type DocumentMetadataRecord,
  type DocumentQualityAssessment,
  type DocumentServiceGates,
  type PdfInspectionSummary,
  type PreprocessingDerivative,
  type SanitizedDocumentSummary,
  type SupportedDocumentMimeType,
  type UploadIntentRecord,
} from './types';

export interface DocumentServiceOutcome<T> {
  ok: boolean;
  httpStatus: number;
  code: string;
  message: string;
  data?: T;
}

const finalizingSlots = new Set<string>();
const replacementRequired = {
  ok: false, httpStatus: 409, code: 'REPLACEMENT_REQUIRED',
  message: 'The active document changed. Reopen Documents and choose Replace for the current file.',
};

export class DocumentService {
  private readonly repo: DocumentRepository;

  constructor(
    supabase: SupabaseClient | null,
    private readonly gates: DocumentServiceGates,
    private readonly groqApiKey = '',
  ) {
    this.repo = new DocumentRepository(supabase);
  }

  private checkSecurityReadiness(params: {
    phoneVerified: boolean;
    emailVerified?: boolean;
    requireEditable?: boolean;
    applicationStatus?: string;
  }): DocumentServiceOutcome<never> | null {
    if (!(params.emailVerified ?? params.phoneVerified)) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'PHONE_VERIFICATION_REQUIRED',
        message: 'Sign in with a verified email before uploading or modifying documents.',
      };
    }
    if (!this.gates.documentUploadsEnabled) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'UPLOAD_SECURITY_GATE_ACTIVE',
        message: 'Document uploads remain disabled pending approved database and storage security verification.',
      };
    }
    if (
      params.requireEditable &&
      params.applicationStatus &&
      !APPLICANT_EDITABLE_STATUSES.includes(params.applicationStatus as typeof APPLICANT_EDITABLE_STATUSES[number])
    ) {
      return {
        ok: false,
        httpStatus: 403,
        code: 'APPLICATION_LOCKED',
        message: 'Documents on submitted or locked applications cannot be changed directly by the applicant.',
      };
    }
    return null;
  }

  async createUploadIntent(params: {
    userId: string;
    phoneVerified: boolean;
    emailVerified?: boolean;
    applicationId: string;
    requestedDocumentType: string;
    originalFilename: string;
    mimeType: SupportedDocumentMimeType;
    byteSize: number;
    replacesDocumentId?: string;
  }): Promise<DocumentServiceOutcome<{ intent: Omit<UploadIntentRecord, 'storagePath'> & { storageBucket: string } }>> {
    const dbDocType = mapLogicalTypeToDbType(params.requestedDocumentType);
    if (!dbDocType) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'UNSUPPORTED_DOCUMENT_TYPE',
        message: 'This document type is not approved for production uploads.',
      };
    }

    const maxBytes = dbDocType === 'selfie' ? MAX_SELFIE_FILE_BYTES : MAX_DOCUMENT_FILE_BYTES;
    if (params.byteSize <= 0 || params.byteSize > maxBytes) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'INVALID_FILE_SIZE',
        message: `File must be between 1 byte and ${Math.round(maxBytes / (1024 * 1024))} MiB.`,
      };
    }
    if (dbDocType === 'selfie' && params.mimeType === 'application/pdf') {
      return {
        ok: false,
        httpStatus: 400,
        code: 'INVALID_FILE_FORMAT',
        message: 'Selfie verification requires JPEG, PNG, or WebP image format.',
      };
    }

    const ownerCheck = await this.repo.verifyApplicationOwnership({
      userId: params.userId,
      applicationId: params.applicationId,
    });
    if (ownerCheck.status === 'forbidden') {
      return { ok: false, httpStatus: 403, code: 'FORBIDDEN', message: ownerCheck.message || 'Forbidden.' };
    }
    if (ownerCheck.status === 'not_found') {
      return { ok: false, httpStatus: 404, code: 'NOT_FOUND', message: 'Application not found.' };
    }
    if (ownerCheck.status === 'schema_pending' || ownerCheck.status === 'storage_unavailable') {
      return {
        ok: false,
        httpStatus: 503,
        code: 'SCHEMA_PENDING',
        message: ownerCheck.message || 'Database security and schema readiness must be verified before issuing upload intents.',
      };
    }

    const gateErr = this.checkSecurityReadiness({
      emailVerified: params.emailVerified, phoneVerified: params.phoneVerified,
      requireEditable: true,
      applicationStatus: ownerCheck.data?.status,
    });
    if (gateErr) return gateErr;

    const existing = await this.repo.listApplicationDocuments({
      applicationId: params.applicationId, ownerUserId: params.userId,
    });
    if (existing.status !== 'ok' || !existing.data)
      return { ok: false, httpStatus: 503, code: 'REGISTRY_UNAVAILABLE', message: 'Cannot check existing documents.' };
    if (!validReplacement(existing.data, dbDocType, params.replacesDocumentId)) return replacementRequired;

    const documentId = crypto.randomUUID();
    const intentId = crypto.randomUUID();
    const extension = getExtensionForMime(params.mimeType);
    const storagePath = buildServerStoragePath({
      userId: params.userId,
      applicationId: params.applicationId,
      documentId,
      extension,
    });

    const signed = await this.repo.createSignedUploadUrl({
      bucket: AUTHORITATIVE_DOCUMENT_BUCKET,
      storagePath,
    });
    if (signed.status !== 'ok' || !signed.data) {
      return {
        ok: false,
        httpStatus: 503,
        code: signed.status === 'schema_pending' ? 'STORAGE_RLS_PENDING' : 'STORAGE_UNAVAILABLE',
        message: signed.message || 'Private storage bucket is unavailable for signed uploads.',
      };
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + SIGNED_UPLOAD_TTL_SECONDS * 1000).toISOString();
    const intent: UploadIntentRecord = {
      intentId,
      documentId,
      applicationId: params.applicationId,
      ownerUserId: params.userId,
      requestedDocumentType: dbDocType,
      storageBucket: AUTHORITATIVE_DOCUMENT_BUCKET,
      storagePath,
      declaredMimeType: params.mimeType,
      declaredByteSize: params.byteSize,
      originalFilename: sanitizeOriginalFilename(params.originalFilename),
      replacesDocumentId: params.replacesDocumentId ?? null,
      expiresAt,
      status: 'issued',
      signedUploadUrl: signed.data.signedUrl,
      uploadToken: signed.data.token,
      createdAt: now.toISOString(),
    };
    const secret = process.env.DOCUMENT_JOB_SIGNING_SECRET?.trim();
    if (secret) intent.ticket = issueUploadTicket(intent, secret);
    saveUploadIntent(intent);

    await this.repo.recordSanitizedAuditEvent({
      applicationId: params.applicationId,
      actorId: params.userId,
      eventType: 'document_upload_intent_issued',
      payload: {
        documentId,
        documentType: dbDocType,
        declaredByteSize: params.byteSize,
        replacesExisting: Boolean(params.replacesDocumentId),
      },
    });

    const { storagePath: _omit, ...safeIntent } = intent;
    return {
      ok: true,
      httpStatus: 201,
      code: 'INTENT_ISSUED',
      message: 'Authorized private upload intent created.',
      data: { intent: safeIntent },
    };
  }

  /**
   * Real server-side inspection pipeline for an uploaded document buffer.
   * Reused both by `/api/documents/complete-upload` (real Storage bytes) and by
   * unit tests / non-persisting local synthetic inspection.
   */
  async inspectDocumentBuffer(params: {
    documentId: string;
    buffer: Buffer;
    declaredMimeType: SupportedDocumentMimeType;
    originalFilename: string;
    documentType: ApprovedDbDocumentType;
    userId?: string;
    applicationId?: string;
    generateDerivatives?: boolean;
  }): Promise<{
    ok: boolean;
    errors: string[];
    warnings: string[];
    sha256: string;
    detectedMime: SupportedDocumentMimeType | null;
    byteSize: number;
    widthPx: number | null;
    heightPx: number | null;
    pdfSummary: PdfInspectionSummary | null;
    quality: DocumentQualityAssessment | null;
    classification: DocumentClassificationResult | null;
    derivativeBundles: Awaited<ReturnType<typeof generateImageDerivatives>>;
  }> {
    const validation = await validateDocumentBuffer({
      buffer: params.buffer,
      declaredMimeType: params.declaredMimeType,
      originalFilename: params.originalFilename,
      documentType: params.documentType,
    });

    if (!validation.ok || !validation.detectedMime) {
      return {
        ok: false,
        errors: validation.errors,
        warnings: validation.warnings,
        sha256: validation.sha256,
        detectedMime: validation.detectedMime,
        byteSize: validation.byteSize,
        widthPx: validation.widthPx,
        heightPx: validation.heightPx,
        pdfSummary: null,
        quality: null,
        classification: null,
        derivativeBundles: [],
      };
    }

    let pdfSummary: PdfInspectionSummary | null = null;
    let quality: DocumentQualityAssessment | null = null;
    const warnings = [...validation.warnings];
    let derivativeBundles: Awaited<ReturnType<typeof generateImageDerivatives>> = [];

    if (validation.detectedMime === 'application/pdf') {
      pdfSummary = await inspectPdfDocument(params.buffer);
      warnings.push(...pdfSummary.warnings);
      if (pdfSummary.pageCount > 20) {
        return {
          ok: false,
          errors: [`PDF exceeds the 20-page processing limit (${pdfSummary.pageCount} pages detected).`],
          warnings,
          sha256: validation.sha256,
          detectedMime: validation.detectedMime,
          byteSize: validation.byteSize,
          widthPx: null,
          heightPx: null,
          pdfSummary,
          quality: null,
          classification: null,
          derivativeBundles: [],
        };
      }
      quality = assessPdfQuality({
        documentId: params.documentId,
        pdf: pdfSummary,
      });
    } else {
      quality = await assessImageQuality({
        documentId: params.documentId,
        buffer: params.buffer,
        documentType: params.documentType,
        exifOrientation: validation.exifOrientation,
      });
      if (
        params.generateDerivatives &&
        params.userId &&
        params.applicationId &&
        !quality.requiresReplacement
      ) {
        try {
          derivativeBundles = await generateImageDerivatives({
            sourceBuffer: params.buffer,
            userId: params.userId,
            applicationId: params.applicationId,
            documentId: params.documentId,
          });
        } catch {
          warnings.push('Derived preprocessing copies could not be generated; original evidence preserved.');
        }
      }
    }

    // Optional Groq Vision classification (strictly privacy-gated)
    let classification: DocumentClassificationResult | null = null;
    if (
      validation.detectedMime !== 'application/pdf' &&
      this.gates.groqVisionApproved &&
      this.groqApiKey
    ) {
      const visionAttempt = await classifyWithGroqVisionIfApproved({
        groqVisionApproved: this.gates.groqVisionApproved,
        groqApiKey: this.groqApiKey,
        groqVisionModel: this.gates.groqVisionModel,
        imageBase64: params.buffer.toString('base64'),
        mimeType: validation.detectedMime,
        selectedDocumentType: params.documentType,
      });
      if (visionAttempt.usedVision && visionAttempt.result) {
        classification = visionAttempt.result;
      } else {
        warnings.push(visionAttempt.reason);
      }
    }

    if (!classification) {
      classification = classifyDocumentLocally({
        selectedDocumentType: params.documentType,
        originalFilename: params.originalFilename,
        mimeType: validation.detectedMime,
        quality,
        pdf: pdfSummary,
      });
    }

    return {
      ok: true,
      errors: [],
      warnings,
      sha256: validation.sha256,
      detectedMime: validation.detectedMime,
      byteSize: validation.byteSize,
      widthPx: validation.widthPx,
      heightPx: validation.heightPx,
      pdfSummary,
      quality,
      classification,
      derivativeBundles,
    };
  }

  async completeUpload(params: {
    userId: string;
    phoneVerified: boolean;
    emailVerified?: boolean;
    intentId: string;
    documentId: string;
    ticket?: string;
  }): Promise<
    DocumentServiceOutcome<{
      document: SanitizedDocumentSummary;
      duplicateDetected: boolean;
      matchingDocumentId: string | null;
      extractionJobStatus: 'reserved' | 'duplicate' | 'schema_pending' | 'not_queued';
    }>
  > {
    const intent = getUploadIntent(params.intentId) ?? readUploadTicket(
      params.ticket ?? '', process.env.DOCUMENT_JOB_SIGNING_SECRET?.trim() ?? '', params.userId,
    );
    if (!intent || intent.intentId !== params.intentId || intent.documentId !== params.documentId) {
      return { ok: false, httpStatus: 404, code: 'INTENT_NOT_FOUND', message: 'Upload intent not found or mismatched.' };
    }
    if (intent.ownerUserId !== params.userId) {
      return { ok: false, httpStatus: 403, code: 'FORBIDDEN', message: 'Access denied: upload intent belongs to another user.' };
    }

    // Idempotent finalization
    if (intent.status === 'completed') {
      const existing = getDocumentSidecar(intent.documentId);
      if (existing && existing.ownerUserId === params.userId) {
        return {
          ok: true,
          httpStatus: 200,
          code: 'ALREADY_COMPLETED',
          message: 'Upload was already finalized.',
          data: {
            document: sanitizeDocumentForResponse(existing),
            duplicateDetected: false,
            matchingDocumentId: null,
            extractionJobStatus: existing.extractionJobId ? 'reserved' : 'not_queued',
          },
        };
      }
    }

    if (intent.status === 'expired') {
      return { ok: false, httpStatus: 410, code: 'INTENT_EXPIRED', message: 'Upload intent expired. Request a new upload link.' };
    }

    const gateErr = this.checkSecurityReadiness({ emailVerified: params.emailVerified, phoneVerified: params.phoneVerified });
    if (gateErr) return gateErr;

    const ownership = await this.repo.verifyApplicationOwnership({
      userId: params.userId, applicationId: intent.applicationId,
    });
    if (ownership.status !== 'ok' || !ownership.data || !APPLICANT_EDITABLE_STATUSES.includes(ownership.data.status))
      return {ok:false, httpStatus:403, code:'APPLICATION_LOCKED', message:'This application is unavailable for uploads.'};
    const downloaded = await this.repo.downloadObjectBytes({
      bucket: intent.storageBucket,
      storagePath: intent.storagePath,
    });
    if (downloaded.status !== 'ok' || !downloaded.data) {
      return {
        ok: false,
        httpStatus: 404,
        code: 'OBJECT_NOT_FOUND',
        message: 'Uploaded object was not found in private storage. Complete the upload before finalizing.',
      };
    }

    const inspection = await this.inspectDocumentBuffer({
      documentId: intent.documentId,
      buffer: downloaded.data,
      declaredMimeType: intent.declaredMimeType,
      originalFilename: intent.originalFilename,
      documentType: intent.requestedDocumentType,
      userId: params.userId,
      applicationId: intent.applicationId,
      generateDerivatives: true,
    });

    if (!inspection.ok || !inspection.detectedMime || !inspection.quality || !inspection.classification) {
      await this.repo.removeObjectIfTemporary({
        bucket: intent.storageBucket,
        storagePath: intent.storagePath,
      });
      return {
        ok: false,
        httpStatus: 422,
        code: 'FILE_VALIDATION_FAILED',
        message: inspection.errors.join(' ') || 'Uploaded file failed server-side validation.',
      };
    }

    const slot = intent.applicationId + ':' + intent.requestedDocumentType;
    if (finalizingSlots.has(slot)) return replacementRequired;
    finalizingSlots.add(slot);
    try {
      // Application-scoped duplicate check (never reveals cross-applicant duplicates)
      const existingDocsRes = await this.repo.listApplicationDocuments({
        applicationId: intent.applicationId,
        ownerUserId: params.userId,
      });
      if (existingDocsRes.status !== 'ok' || !existingDocsRes.data)
        return { ok: false, httpStatus: 503, code: 'REGISTRY_UNAVAILABLE', message: 'Cannot check existing documents.' };
      const persisted = existingDocsRes.data.find(row => row.id === intent.documentId);
      if (persisted) return {
        ok: true, httpStatus: 200, code: 'ALREADY_COMPLETED', message: 'File already saved.',
        data: {document: sanitizeDocumentForResponse(persisted), duplicateDetected: false,
          matchingDocumentId: null, extractionJobStatus: 'not_queued'},
      };
      if (!validReplacement(existingDocsRes.data, intent.requestedDocumentType, intent.replacesDocumentId))
        return replacementRequired;
      const prior = existingDocsRes.data.find(row => row.id === intent.replacesDocumentId);
      const dupCheck = findApplicationDuplicateByChecksum({
        checksumSha256: inspection.sha256,
        applicationDocuments: existingDocsRes.data ?? [],
        targetApplicationId: intent.applicationId,
        excludeDocumentId: intent.replacesDocumentId ?? undefined,
      });

      // Store non-destructive derived copies
      const storedDerivatives: PreprocessingDerivative[] = [];
      for (const bundle of inspection.derivativeBundles) {
        const up = await this.repo.uploadDerivedObject({
          bucket: intent.storageBucket,
          storagePath: bundle.metadata.storagePath,
          buffer: bundle.buffer,
          contentType: bundle.metadata.mimeType,
        });
        if (up.status === 'ok') {
          storedDerivatives.push(bundle.metadata);
        }
      }

      // The applicant has already selected a bank proof type. All three variants share one database slot.
      const bank = inspection.classification;
      if (intent.requestedDocumentType === 'bank_proof' && bank.provider === 'local_deterministic' &&
          bank.mappedDbDocumentType === 'bank_proof' && bank.candidateDocumentType.startsWith('bank_')) {
        bank.requiresUserConfirmation = false;
      }
      const lifecycleState = resolveLifecycleAfterInspection({
        qualityStatus: inspection.quality.overallStatus,
        requiresReplacement: inspection.quality.requiresReplacement,
        requiresConfirmation: inspection.classification.requiresUserConfirmation,
      });
      const nowIso = new Date().toISOString();

      if (prior && lifecycleState === 'needs_replacement') {
        return { ok: false, httpStatus: 422, code: 'UNREADABLE_REPLACEMENT',
          message: 'The replacement failed quality checks. Your previous file remains active.' };
      }
      const version = (prior?.version ?? 0) + 1;
      let extractionJobId: string | null = null;
      let extractionJobStatus: 'reserved' | 'duplicate' | 'schema_pending' | 'not_queued' = 'not_queued';
      if (lifecycleState === 'ready_for_extraction') {
        const idemKey = buildExtractionJobIdempotencyKey({
          applicationId: intent.applicationId,
          documentId: intent.documentId,
          documentVersion: version,
          checksumSha256: inspection.sha256,
        });
        const jobRes = await this.repo.reserveExtractionJob({
          applicationId: intent.applicationId,
          documentId: intent.documentId,
          idempotencyKey: idemKey,
        });
        extractionJobId = jobRes.jobId;
        extractionJobStatus = jobRes.status;
      }

      const record: DocumentMetadataRecord = {
        id: intent.documentId,
        applicationId: intent.applicationId,
        ownerUserId: params.userId,
        documentType: intent.requestedDocumentType,
        logicalCategory: inspection.classification.candidateDocumentType,
        storageBucket: intent.storageBucket,
        storagePath: intent.storagePath,
        originalFilename: intent.originalFilename,
        mimeType: inspection.detectedMime,
        verifiedMimeType: inspection.detectedMime,
        signatureVerified: true,
        byteSize: inspection.byteSize,
        checksumSha256: inspection.sha256,
        version,
        replacedDocumentId: intent.replacesDocumentId,
        isActive: true,
        lifecycleState,
        dbStatus: mapLifecycleToDbStatus(lifecycleState),
        rejectionReason: inspection.quality.requiresReplacement
          ? inspection.quality.recommendedActions[0]?.en ?? 'Document requires retake.'
          : null,
        pageCount: inspection.pdfSummary?.pageCount ?? 1,
        widthPx: inspection.widthPx,
        heightPx: inspection.heightPx,
        processingAttempts: 1,
        processingWarnings: inspection.warnings,
        qualityAssessment: inspection.quality,
        classification: inspection.classification,
        derivatives: storedDerivatives,
        extractionJobId,
        extractionEligible: lifecycleState === 'ready_for_extraction',
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const persistRes = await this.repo.upsertSenfinDocumentRow(record);
      if (persistRes.status !== 'ok') {
        return {ok:false, httpStatus:503, code:'SAVE_FAILED', message:'Could not save this file. Retry the upload.'};
      }
      if (prior) {
        const retired = await this.repo.upsertSenfinDocumentRow({
          ...prior, isActive: false, lifecycleState: 'superseded',
          dbStatus: mapLifecycleToDbStatus('superseded'), updatedAt: nowIso,
        });
        if (retired.status !== 'ok') {
          await this.repo.upsertSenfinDocumentRow({ ...record, isActive: false,
            lifecycleState: 'superseded', dbStatus: mapLifecycleToDbStatus('superseded') });
          return {ok:false, httpStatus:503, code:'REPLACE_FAILED', message:'Could not replace the previous document. Refresh the document list.'};
        }
        await this.repo.invalidateDownstreamForReplacement({
          applicationId: intent.applicationId, replacedDocumentId: prior.id,
        });
      }

      intent.status = 'completed';
      updateUploadIntent(intent);

      await this.repo.recordSanitizedAuditEvent({
        applicationId: intent.applicationId,
        actorId: params.userId,
        eventType: 'document_upload_finalized',
        payload: {
          documentId: record.id,
          documentType: record.documentType,
          lifecycleState: record.lifecycleState,
          qualityStatus: inspection.quality.overallStatus,
          duplicateWithinApp: dupCheck.isDuplicate,
          version: record.version,
          persistedInDb: persistRes.status === 'ok',
        },
      });

      return {
        ok: true,
        httpStatus: 201,
        code: persistRes.status === 'ok' ? 'UPLOAD_FINALIZED' : 'SCHEMA_PENDING',
        message:
          persistRes.status === 'ok'
            ? 'Document uploaded, verified, assessed, and prepared for Phase 11 extraction.'
            : 'Document verified, but database persistence awaits approved senfin_documents schema/RLS migration.',
        data: {
          document: sanitizeDocumentForResponse(record),
          duplicateDetected: dupCheck.isDuplicate,
          matchingDocumentId: dupCheck.matchingDocumentId,
          extractionJobStatus,
        },
      };
    } finally {
      finalizingSlots.delete(slot);
    }
  }

  async listDocumentsForApplication(params: {
    userId: string;
    applicationId: string;
  }): Promise<DocumentServiceOutcome<{ documents: SanitizedDocumentSummary[]; schemaStatus: string }>> {
    const ownerCheck = await this.repo.verifyApplicationOwnership({
      userId: params.userId,
      applicationId: params.applicationId,
    });
    if (ownerCheck.status === 'forbidden') {
      return { ok: false, httpStatus: 403, code: 'FORBIDDEN', message: ownerCheck.message || 'Forbidden.' };
    }
    if (ownerCheck.status === 'not_found') {
      return { ok: false, httpStatus: 404, code: 'NOT_FOUND', message: 'Application not found.' };
    }
    if (ownerCheck.status === 'schema_pending' || ownerCheck.status === 'storage_unavailable') {
      return {
        ok: true,
        httpStatus: 200,
        code: 'SCHEMA_PENDING',
        message: 'Document registry awaits approved Supabase schema/RLS verification.',
        data: { documents: [], schemaStatus: 'schema_pending' },
      };
    }

    const res = await this.repo.listApplicationDocuments({
      applicationId: params.applicationId,
      ownerUserId: params.userId,
    });
    return {
      ok: true,
      httpStatus: 200,
      code: res.status === 'ok' ? 'OK' : 'SCHEMA_PENDING',
      message: res.message || 'Documents loaded.',
      data: {
        documents: (res.data ?? []).map(sanitizeDocumentForResponse),
        schemaStatus: res.status,
      },
    };
  }

  async getOwnedDocument(params: {
    userId: string;
    documentId: string;
  }): Promise<DocumentServiceOutcome<DocumentMetadataRecord>> {
    const sidecar = getDocumentSidecar(params.documentId);
    if (sidecar) {
      if (sidecar.ownerUserId !== params.userId) {
        return { ok: false, httpStatus: 403, code: 'FORBIDDEN', message: 'Access denied.' };
      }
      return { ok: true, httpStatus: 200, code: 'OK', message: 'OK', data: sidecar };
    }
    return { ok: false, httpStatus: 404, code: 'NOT_FOUND', message: 'Document not found.' };
  }

  async getPreviewUrl(params: {
    userId: string;
    documentId: string;
    variant?: 'original' | 'thumbnail';
  }): Promise<DocumentServiceOutcome<{ url: string; expiresAt: string; mimeType: string }>> {
    const owned = await this.getOwnedDocument(params);
    if (!owned.ok || !owned.data) return owned as DocumentServiceOutcome<never>;

    const target =
      params.variant === 'thumbnail'
        ? owned.data.derivatives.find((d) => d.kind === 'thumbnail')
        : null;
    const storagePath = target?.storagePath ?? owned.data.storagePath;
    const mimeType = target?.mimeType ?? owned.data.verifiedMimeType;

    const signed = await this.repo.createShortLivedPreviewUrl({
      bucket: owned.data.storageBucket,
      storagePath,
    });
    if (signed.status !== 'ok' || !signed.data) {
      return {
        ok: false,
        httpStatus: 503,
        code: 'PREVIEW_UNAVAILABLE',
        message: signed.message || 'Authorized preview URL is unavailable.',
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      code: 'OK',
      message: 'Short-lived authorized preview URL generated.',
      data: { ...signed.data, mimeType },
    };
  }

  async confirmClassification(params: {
    userId: string;
    documentId: string;
    confirmedDocumentType: string;
    applicationId?: string;
  }): Promise<DocumentServiceOutcome<{ document: SanitizedDocumentSummary }>> {
    const dbType = mapLogicalTypeToDbType(params.confirmedDocumentType);
    if (!dbType) {
      return {
        ok: false,
        httpStatus: 400,
        code: 'UNSUPPORTED_DOCUMENT_TYPE',
        message: 'Selected document type is not approved.',
      };
    }

    const owned = await this.getOwnedDocument({ userId: params.userId, documentId: params.documentId });
    let doc = owned.data;
    if (!doc && params.applicationId) {
      const records = await this.repo.listApplicationDocuments({
        applicationId: params.applicationId, ownerUserId: params.userId,
      });
      doc = records.data?.find(row => row.id === params.documentId && row.lifecycleState === 'needs_confirmation');
    }
    if (!doc) return {ok:false, httpStatus:404, code:'NOT_FOUND', message:'Document unavailable.'};
    const ownership = await this.repo.verifyApplicationOwnership({userId: params.userId, applicationId: doc.applicationId});
    if (!ownership.data || !APPLICANT_EDITABLE_STATUSES.includes(ownership.data.status))
      return {ok:false, httpStatus:403, code:'APPLICATION_LOCKED', message:'Application locked.'};
    const nowIso = new Date().toISOString();
    if (!doc.isActive) return replacementRequired;
    if (doc.documentType !== dbType) {
      const existing = await this.repo.listApplicationDocuments({
        applicationId: doc.applicationId, ownerUserId: params.userId,
      });
      if (existing.status !== 'ok' || !existing.data || !validReplacement(existing.data, dbType))
        return replacementRequired;
    }
    // Preserve original classification candidate for authorized staff review
    if (doc.classification) {
      doc.classification = {
        ...doc.classification,
        confirmedByUser: true,
        confirmedAt: nowIso,
        confirmedDocumentType: dbType,
        requiresUserConfirmation: false,
      };
    }
    doc.documentType = dbType;
    doc.lifecycleState = doc.qualityAssessment?.requiresReplacement
      ? 'needs_replacement'
      : 'ready_for_extraction';
    doc.dbStatus = mapLifecycleToDbStatus(doc.lifecycleState);
    doc.extractionEligible = doc.lifecycleState === 'ready_for_extraction';
    doc.updatedAt = nowIso;

    const saved = await this.repo.upsertSenfinDocumentRow(doc);
    if (saved.status !== "ok") return {ok:false, httpStatus:503, code:"SAVE_FAILED", message:"Unable to save the document."};
    await this.repo.recordSanitizedAuditEvent({
      applicationId: doc.applicationId,
      actorId: params.userId,
      eventType: 'document_classification_confirmed',
      payload: {
        documentId: doc.id,
        confirmedDocumentType: dbType,
        originalCandidate: doc.classification?.candidateDocumentType ?? null,
      },
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'CLASSIFICATION_CONFIRMED',
      message: 'Document classification confirmed.',
      data: { document: sanitizeDocumentForResponse(doc) },
    };
  }

  async deleteDocument(params: {
    userId: string;
    documentId: string;
  }): Promise<DocumentServiceOutcome<{ deleted: boolean }>> {
    const owned = await this.getOwnedDocument(params);
    if (!owned.ok || !owned.data) return owned as DocumentServiceOutcome<never>;
    const doc = owned.data;

    const ownerCheck = await this.repo.verifyApplicationOwnership({
      userId: params.userId,
      applicationId: doc.applicationId,
    });
    const editable =
      ownerCheck.status === 'ok' &&
      ownerCheck.data !== null &&
      APPLICANT_EDITABLE_STATUSES.includes(ownerCheck.data.status);

    const policy = canApplicantDeleteDocument({
      applicationEditable: editable,
      lifecycleState: doc.lifecycleState,
      hasExtractionResult: Boolean(doc.extractionJobId),
    });
    if (!policy.allowed) {
      return { ok: false, httpStatus: 403, code: 'RETENTION_PROTECTED', message: policy.reason };
    }

    doc.isActive = false;
    doc.lifecycleState = 'superseded';
    doc.dbStatus = mapLifecycleToDbStatus('superseded');
    doc.updatedAt = new Date().toISOString();
    saveDocumentSidecar(doc);

    await this.repo.recordSanitizedAuditEvent({
      applicationId: doc.applicationId,
      actorId: params.userId,
      eventType: 'document_removed_by_applicant',
      payload: { documentId: doc.id, documentType: doc.documentType },
    });

    return {
      ok: true,
      httpStatus: 200,
      code: 'DELETED',
      message: 'Document removed from active collection; retention history preserved.',
      data: { deleted: true },
    };
  }
}
