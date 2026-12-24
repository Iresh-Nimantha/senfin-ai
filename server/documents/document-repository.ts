import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import {
  AUTHORITATIVE_DOCUMENT_BUCKET,
  SIGNED_PREVIEW_TTL_SECONDS,
  SIGNED_UPLOAD_TTL_SECONDS,
  type ApprovedDbDocumentType,
  type DocumentMetadataRecord,
  type DocumentStorageBucket,
  type SanitizedDocumentSummary,
  type UploadIntentRecord,
} from './types';

export interface RepositoryResult<T> {
  status: 'ok' | 'not_found' | 'forbidden' | 'schema_pending' | 'storage_unavailable';
  data: T | null;
  message?: string;
}

export function sanitizeDocumentForResponse(doc: DocumentMetadataRecord): SanitizedDocumentSummary {
  return {
    id: doc.id,
    applicationId: doc.applicationId,
    documentType: doc.documentType,
    logicalCategory: doc.logicalCategory,
    originalFilename: doc.originalFilename,
    mimeType: doc.mimeType,
    byteSize: doc.byteSize,
    version: doc.version,
    isActive: doc.isActive,
    lifecycleState: doc.lifecycleState,
    dbStatus: doc.dbStatus,
    rejectionReason: doc.rejectionReason,
    pageCount: doc.pageCount,
    widthPx: doc.widthPx,
    heightPx: doc.heightPx,
    qualityStatus: doc.qualityAssessment?.overallStatus ?? null,
    detectedIssues: doc.qualityAssessment?.detectedIssues ?? [],
    classificationStatus: doc.classification?.classificationStatus ?? null,
    requiresConfirmation: doc.lifecycleState === 'needs_confirmation' || Boolean(doc.classification?.requiresUserConfirmation && !doc.classification?.confirmedByUser),
    extractionEligible: doc.extractionEligible,
    extractionReadyNote: doc.extractionEligible
      ? 'Prepared for Phase 11 hybrid OCR/AI extraction (not yet extracted).'
      : 'Complete quality check or classification confirmation before extraction.',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

/**
 * In-memory ephemeral intent & sidecar metadata cache for active server process.
 * Persistent authoritative storage remains Supabase Storage + public.senfin_documents.
 * Never persists signed preview URLs or raw KYC image bytes.
 */
const uploadIntentStore = new Map<string, UploadIntentRecord>();
const documentSidecarStore = new Map<string, DocumentMetadataRecord>();

export function saveUploadIntent(intent: UploadIntentRecord): void {
  uploadIntentStore.set(intent.intentId, intent);
}

export function getUploadIntent(intentId: string): UploadIntentRecord | null {
  const intent = uploadIntentStore.get(intentId) ?? null;
  if (!intent) return null;
  if (intent.status === 'issued' && Date.parse(intent.expiresAt) < Date.now()) {
    intent.status = 'expired';
    uploadIntentStore.set(intentId, intent);
  }
  return intent;
}

export function updateUploadIntent(intent: UploadIntentRecord): void {
  uploadIntentStore.set(intent.intentId, intent);
}

export function saveDocumentSidecar(record: DocumentMetadataRecord): void {
  documentSidecarStore.set(record.id, record);
}

export function getDocumentSidecar(documentId: string): DocumentMetadataRecord | null {
  return documentSidecarStore.get(documentId) ?? null;
}

export function listExpiredOrphanIntents(nowMs = Date.now()): UploadIntentRecord[] {
  const orphans: UploadIntentRecord[] = [];
  for (const intent of uploadIntentStore.values()) {
    if (intent.status === 'issued' && Date.parse(intent.expiresAt) < nowMs) {
      orphans.push(intent);
    }
  }
  return orphans;
}

function isMissingSchemaOrRlsError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === '42501' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  );
}

export class DocumentRepository {
  constructor(private readonly supabase: SupabaseClient | null) {}

  async verifyApplicationOwnership(params: {
    userId: string;
    applicationId: string;
  }): Promise<
    RepositoryResult<{ id: string; userId: string; status: ApplicationStatus }>
  > {
    if (!this.supabase) {
      return { status: 'schema_pending', data: null, message: 'Supabase client is not configured.' };
    }
    const { data, error } = await this.supabase
      .from('onboarding_applications')
      .select('id, user_id, status')
      .eq('id', params.applicationId)
      .maybeSingle();

    if (error) {
      return {
        status: isMissingSchemaOrRlsError(error) ? 'schema_pending' : 'storage_unavailable',
        data: null,
        message: 'Unable to verify application ownership under current database permissions.',
      };
    }
    if (!data) {
      return { status: 'not_found', data: null, message: 'Application not found.' };
    }
    const row = data as { id: string; user_id: string; status: ApplicationStatus };
    if (row.user_id !== params.userId) {
      return { status: 'forbidden', data: null, message: 'Access denied: caller does not own this application.' };
    }
    return { status: 'ok', data: { id: row.id, userId: row.user_id, status: row.status } };
  }

  async createSignedUploadUrl(params: {
    bucket: DocumentStorageBucket;
    storagePath: string;
  }): Promise<RepositoryResult<{ signedUrl: string; token: string }>> {
    if (!this.supabase) {
      return { status: 'storage_unavailable', data: null, message: 'Supabase Storage client is not configured.' };
    }
    const { data, error } = await this.supabase.storage
      .from(params.bucket)
      .createSignedUploadUrl(params.storagePath, { upsert: false });

    if (error || !data?.signedUrl) {
      return {
        status: isMissingSchemaOrRlsError(error as { code?: string; message?: string } | null)
          ? 'schema_pending'
          : 'storage_unavailable',
        data: null,
        message:
          'Unable to issue a private upload URL on cds-private-documents. Verify Supabase Storage RLS policies before enabling live uploads.',
      };
    }
    return {
      status: 'ok',
      data: {
        signedUrl: data.signedUrl,
        token: data.token,
      },
    };
  }

  async downloadObjectBytes(params: {
    bucket: DocumentStorageBucket;
    storagePath: string;
  }): Promise<RepositoryResult<Buffer>> {
    if (!this.supabase) {
      return { status: 'storage_unavailable', data: null, message: 'Supabase Storage client is not configured.' };
    }
    const { data, error } = await this.supabase.storage
      .from(params.bucket)
      .download(params.storagePath);

    if (error || !data) {
      return {
        status: 'not_found',
        data: null,
        message: 'Uploaded object could not be verified in private storage.',
      };
    }
    const arrayBuffer = await data.arrayBuffer();
    return { status: 'ok', data: Buffer.from(arrayBuffer) };
  }

  async uploadDerivedObject(params: {
    bucket: DocumentStorageBucket;
    storagePath: string;
    buffer: Buffer;
    contentType: string;
  }): Promise<RepositoryResult<{ storagePath: string }>> {
    if (!this.supabase) {
      return { status: 'storage_unavailable', data: null, message: 'Supabase Storage client is not configured.' };
    }
    const { error } = await this.supabase.storage
      .from(params.bucket)
      .upload(params.storagePath, params.buffer, {
        contentType: params.contentType,
        upsert: true,
        cacheControl: 'private, no-store, max-age=0',
      });

    if (error) {
      return {
        status: 'storage_unavailable',
        data: null,
        message: 'Unable to store derived document copy in private storage.',
      };
    }
    return { status: 'ok', data: { storagePath: params.storagePath } };
  }

  async createShortLivedPreviewUrl(params: {
    bucket: DocumentStorageBucket;
    storagePath: string;
    expiresInSeconds?: number;
  }): Promise<RepositoryResult<{ url: string; expiresAt: string }>> {
    if (!this.supabase) {
      return { status: 'storage_unavailable', data: null, message: 'Supabase Storage client is not configured.' };
    }
    const ttl = Math.min(300, Math.max(30, params.expiresInSeconds ?? SIGNED_PREVIEW_TTL_SECONDS));
    const { data, error } = await this.supabase.storage
      .from(params.bucket)
      .createSignedUrl(params.storagePath, ttl);

    if (error || !data?.signedUrl) {
      return {
        status: 'storage_unavailable',
        data: null,
        message: 'Unable to create authorized preview URL.',
      };
    }
    return {
      status: 'ok',
      data: {
        url: data.signedUrl,
        expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      },
    };
  }

  async removeObjectIfTemporary(params: {
    bucket: DocumentStorageBucket;
    storagePath: string;
  }): Promise<void> {
    if (!this.supabase) return;
    await this.supabase.storage.from(params.bucket).remove([params.storagePath]);
  }

  async upsertSenfinDocumentRow(record: DocumentMetadataRecord): Promise<RepositoryResult<string>> {
    if (!this.supabase) {
      return { status: 'schema_pending', data: null, message: 'Supabase client is not configured.' };
    }
    const payload = {
      id: record.id,
      application_id: record.applicationId,
      owner_user_id: record.ownerUserId,
      document_type: record.documentType,
      storage_bucket: record.storageBucket,
      storage_path: record.storagePath,
      original_filename: record.originalFilename,
      mime_type: record.verifiedMimeType,
      byte_size: record.byteSize,
      checksum_sha256: record.checksumSha256,
      status: record.dbStatus,
      rejection_reason: record.rejectionReason,
      updated_at: record.updatedAt,
    };

    const { error } = await this.supabase
      .from('senfin_documents')
      .upsert(payload, { onConflict: 'id' });

    if (error) {
      return {
        status: isMissingSchemaOrRlsError(error) ? 'schema_pending' : 'storage_unavailable',
        data: null,
        message: 'Database record could not be persisted under current senfin_documents schema/RLS.',
      };
    }
    saveDocumentSidecar(record);
    return { status: 'ok', data: record.id };
  }

  async findOwnedDocument(params: { userId: string; documentId: string }) {
    if (!this.supabase) return null;
    const { data, error } = await this.supabase.from('senfin_documents')
      .select('application_id').eq('id', params.documentId).eq('owner_user_id', params.userId).maybeSingle();
    if (error || !data) return null;
    const records = await this.listApplicationDocuments({
      applicationId: data.application_id, ownerUserId: params.userId,
    });
    return records.status === 'ok' ? records.data?.find(doc => doc.id === params.documentId && doc.isActive) : null;
  }

  async listApplicationDocuments(params: {
    applicationId: string;
    ownerUserId: string;
  }): Promise<RepositoryResult<DocumentMetadataRecord[]>> {
    if (!this.supabase) {
      return { status: 'schema_pending', data: [] };
    }
    const { data, error } = await this.supabase
      .from('senfin_documents')
      .select('id, application_id, document_type, storage_path, mime_type, created_at, updated_at, status, rejection_reason, byte_size, original_filename, checksum_sha256, storage_bucket')
      .eq('application_id', params.applicationId)
      .eq('owner_user_id', params.ownerUserId)
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingSchemaOrRlsError(error)) {
        // Fallback to any sidecar records strictly owned by this caller & application
        const local = Array.from(documentSidecarStore.values()).filter(
          (d) => d.applicationId === params.applicationId && d.ownerUserId === params.ownerUserId,
        );
        return { status: 'schema_pending', data: local, message: 'senfin_documents access awaits approved RLS/schema verification.' };
      }
      return { status: 'storage_unavailable', data: [] };
    }

    const rows = (data ?? []) as Array<Record<string, unknown>>;
    const mapped: DocumentMetadataRecord[] = rows.map((row) => {
      const id = String(row.id);
      const sidecar = documentSidecarStore.get(id);
      if (sidecar && sidecar.ownerUserId === params.ownerUserId && sidecar.applicationId === params.applicationId && row.status === sidecar.dbStatus && row.document_type === sidecar.documentType) {
        return {
          ...sidecar,
          dbStatus: (row.status as DocumentMetadataRecord['dbStatus']) ?? sidecar.dbStatus,
          rejectionReason: (row.rejection_reason as string | null) ?? sidecar.rejectionReason,
        };
      }
      const docType = String(row.document_type ?? 'broker_requested') as ApprovedDbDocumentType;
      const nowIso = new Date().toISOString();
      return {
        id,
        applicationId: String(row.application_id ?? params.applicationId),
        ownerUserId: params.ownerUserId,
        documentType: docType,
        logicalCategory: docType,
        storageBucket:
          row.storage_bucket === 'cds-documents-private'
            ? 'cds-documents-private'
            : AUTHORITATIVE_DOCUMENT_BUCKET,
        storagePath: String(row.storage_path ?? ''),
        originalFilename: String(row.original_filename ?? `${docType}`),
        mimeType: (String(row.mime_type ?? 'application/pdf') as DocumentMetadataRecord['mimeType']),
        verifiedMimeType: (String(row.mime_type ?? 'application/pdf') as DocumentMetadataRecord['verifiedMimeType']),
        signatureVerified: Boolean(sidecar?.signatureVerified),
        byteSize: Number(row.byte_size ?? 0),
        checksumSha256: String(row.checksum_sha256 ?? ''),
        version: sidecar?.version ?? 1,
        replacedDocumentId: sidecar?.replacedDocumentId ?? null,
        isActive: row.status !== 'rejected',
        lifecycleState:
          row.status === 'processed'
            ? 'processed'
            : row.status === 'queued'
              ? 'queued'
              : row.status === 'processing'
                ? 'processing'
                : row.status === 'needs_review'
                  ? 'needs_confirmation'
                  : row.status === 'rejected'
                    ? 'needs_replacement'
                    : 'uploaded',
        dbStatus: (row.status as DocumentMetadataRecord['dbStatus']) ?? 'uploaded',
        rejectionReason: (row.rejection_reason as string | null) ?? null,
        pageCount: sidecar?.pageCount ?? null,
        widthPx: sidecar?.widthPx ?? null,
        heightPx: sidecar?.heightPx ?? null,
        processingAttempts: sidecar?.processingAttempts ?? 0,
        processingWarnings: sidecar?.processingWarnings ?? [],
        qualityAssessment: sidecar?.qualityAssessment ?? null,
        classification: sidecar?.classification ?? null,
        derivatives: sidecar?.derivatives ?? [],
        extractionJobId: sidecar?.extractionJobId ?? null,
        extractionEligible: row.status === 'queued' || row.status === 'processed',
        createdAt: String(row.created_at ?? row.uploaded_at ?? nowIso),
        updatedAt: String(row.updated_at ?? row.uploaded_at ?? nowIso),
      };
    });

    return { status: 'ok', data: mapped };
  }

  async reserveExtractionJob(params: {
    applicationId: string;
    documentId: string;
    idempotencyKey: string;
    provider?: string;
  }): Promise<{ jobId: string | null; status: 'reserved' | 'duplicate' | 'schema_pending' }> {
    if (!this.supabase) {
      return { jobId: null, status: 'schema_pending' };
    }
    // Check existing queued/processing job to prevent duplicates from DB trigger + app code
    const { data: existing, error: selErr } = await this.supabase
      .from('extraction_jobs')
      .select('id, status')
      .eq('application_id', params.applicationId)
      .eq('document_id', params.documentId)
      .in('status', ['queued', 'processing'])
      .limit(1)
      .maybeSingle();

    if (selErr && isMissingSchemaOrRlsError(selErr)) {
      return { jobId: null, status: 'schema_pending' };
    }
    if (existing && (existing as { id?: string }).id) {
      return { jobId: String((existing as { id: string }).id), status: 'duplicate' };
    }

    const newJobId = crypto.randomUUID();
    const { error: insErr } = await this.supabase.from('extraction_jobs').insert({
      id: newJobId,
      application_id: params.applicationId,
      document_id: params.documentId,
      status: 'queued',
      provider: params.provider ?? 'phase11_pending',
      idempotency_key: params.idempotencyKey,
    });

    if (insErr) {
      if (isMissingSchemaOrRlsError(insErr)) {
        return { jobId: null, status: 'schema_pending' };
      }
      return { jobId: null, status: 'duplicate' };
    }
    return { jobId: newJobId, status: 'reserved' };
  }

  async invalidateDownstreamForReplacement(params: {
    applicationId: string;
    replacedDocumentId: string;
  }): Promise<{ invalidatedExtractedFields: number; invalidatedCategories: number }> {
    if (!this.supabase) {
      return { invalidatedExtractedFields: 0, invalidatedCategories: 0 };
    }
    let invalidatedExtractedFields = 0;
    let invalidatedCategories = 0;

    // Flag prior extracted fields from replaced document for review instead of silently deleting evidence
    const { data: fieldsData } = await this.supabase
      .from('senfin_extracted_fields')
      .update({ validation_status: 'needs_review', confirmed: false })
      .eq('application_id', params.applicationId)
      .eq('document_id', params.replacedDocumentId)
      .select('id');
    if (Array.isArray(fieldsData)) invalidatedExtractedFields = fieldsData.length;

    // Reset category confirmations so applicant re-confirms impacted categories
    const { data: catData } = await this.supabase
      .from('category_confirmations')
      .update({ confirmed: false, confirmed_at: null })
      .eq('application_id', params.applicationId)
      .select('id');
    if (Array.isArray(catData)) invalidatedCategories = catData.length;

    return { invalidatedExtractedFields, invalidatedCategories };
  }

  async recordSanitizedAuditEvent(params: {
    applicationId: string;
    actorId: string;
    eventType: string;
    payload: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    if (!this.supabase) return;
    // Never store raw filenames, NIC numbers, bank account numbers, signed URLs, or image bytes in audit events.
    await this.supabase.from('senfin_audit_events').insert({
      id: crypto.randomUUID(),
      application_id: params.applicationId,
      actor_id: params.actorId,
      event_type: params.eventType,
      payload: params.payload,
      created_at: new Date().toISOString(),
    });
  }

  getIntentTtlSeconds(): number {
    return SIGNED_UPLOAD_TTL_SECONDS;
  }
}
