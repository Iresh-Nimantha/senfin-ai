import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ExtractionDbSourceKind,
  ExtractionDocumentResult,
  ExtractionJobRecord,
  FieldFusionResult,
} from './types';
import { maskSensitiveValue } from './extraction-policy';
import type { ExistingConfirmedFieldInfo } from './extraction-fusion';

function mapMethodToDbSourceKind(method: string): ExtractionDbSourceKind {
  switch (method) {
    case 'groq_vision':
      return 'groq_vision';
    case 'groq_text_from_ocr':
    case 'groq_text_from_pdf':
    case 'deterministic_from_ocr':
    case 'deterministic_from_pdf':
      return 'groq_text';
    case 'native_pdf':
      return 'native_pdf_text';
    default:
      return 'ocr';
  }
}

function isSchemaOrRlsError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code ?? '';
  const msg = (error.message ?? '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === '42501' ||
    code === 'PGRST202' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('does not exist') ||
    msg.includes('row-level security') ||
    msg.includes('permission denied')
  );
}

/**
 * Process-local ephemeral sidecar stores for extraction jobs, full candidate lists,
 * evidence records, and extraction results when Supabase schema/RLS audit is not yet applied.
 * Authoritative persistence remains Supabase `extraction_jobs` & `senfin_extracted_fields`.
 * Never persists raw document image bytes or signed URLs in this store.
 */
const jobStore = new Map<string, ExtractionJobRecord>();
const resultByDocStore = new Map<string, ExtractionDocumentResult>();
const resultByJobStore = new Map<string, ExtractionDocumentResult>();
const confirmedFieldsStore = new Map<string, ExistingConfirmedFieldInfo>(); // key: `${applicationId}:${fieldKey}`
const fieldRecordIdMap = new Map<string, { applicationId: string; documentId: string; fieldKey: string; ownerUserId: string }>();

export function saveJobInMemory(job: ExtractionJobRecord): void {
  jobStore.set(job.jobId, job);
}

export function getJobInMemory(jobId: string): ExtractionJobRecord | null {
  return jobStore.get(jobId) ?? null;
}

export function findActiveJobByIdempotencyKey(key: string): ExtractionJobRecord | null {
  for (const job of jobStore.values()) {
    if (job.idempotencyKey === key && job.logicalState !== 'cancelled') {
      return job;
    }
  }
  return null;
}

export function listAllJobsInMemory(): ExtractionJobRecord[] {
  return Array.from(jobStore.values());
}

export function saveExtractionResultInMemory(result: ExtractionDocumentResult): void {
  resultByDocStore.set(result.documentId, result);
  resultByJobStore.set(result.extractionJobId, result);
  for (const f of result.fields) {
    const key = `${result.documentId}:${f.fieldKey}`;
    fieldRecordIdMap.set(key, {
      applicationId: result.applicationId,
      documentId: result.documentId,
      fieldKey: f.fieldKey,
      ownerUserId: result.ownerUserId,
    });
  }
}

export function getExtractionResultByDocument(documentId: string): ExtractionDocumentResult | null {
  return resultByDocStore.get(documentId) ?? null;
}

export function listExtractionResultsForApplication(
  applicationId: string,
  ownerUserId: string,
): ExtractionDocumentResult[] {
  return Array.from(resultByDocStore.values()).filter(
    (r) => r.applicationId === applicationId && r.ownerUserId === ownerUserId,
  );
}

export function findFieldEvidenceByKey(
  evidenceIdOrComposite: string,
  ownerUserId: string,
): { result: ExtractionDocumentResult; field: FieldFusionResult } | null {
  for (const result of resultByDocStore.values()) {
    if (result.ownerUserId !== ownerUserId) continue;
    for (const field of result.fields) {
      if (
        `${result.documentId}:${field.fieldKey}` === evidenceIdOrComposite ||
        field.selectedCandidateId === evidenceIdOrComposite ||
        field.candidates.some((c) => c.candidateId === evidenceIdOrComposite)
      ) {
        return { result, field };
      }
    }
  }
  return null;
}

export function recordConfirmedFieldInMemory(params: {
  applicationId: string;
  fieldKey: string;
  confirmedValue: string;
}): ExistingConfirmedFieldInfo {
  const info: ExistingConfirmedFieldInfo = {
    fieldKey: params.fieldKey,
    confirmedValue: params.confirmedValue,
    confirmedAt: new Date().toISOString(),
  };
  confirmedFieldsStore.set(`${params.applicationId}:${params.fieldKey}`, info);
  return info;
}

export function getConfirmedFieldInMemory(
  applicationId: string,
  fieldKey: string,
): ExistingConfirmedFieldInfo | null {
  return confirmedFieldsStore.get(`${applicationId}:${fieldKey}`) ?? null;
}

export function invalidateConfirmedFieldsForDocument(
  applicationId: string,
  documentId: string,
): number {
  const result = resultByDocStore.get(documentId);
  if (!result || result.applicationId !== applicationId) return 0;
  let count = 0;
  for (const field of result.fields) {
    const key = `${applicationId}:${field.fieldKey}`;
    if (confirmedFieldsStore.delete(key)) {
      count += 1;
    }
  }
  // Mark old document result as superseded in sidecar metadata
  resultByDocStore.delete(documentId);
  return count;
}

export function resetExtractionStoresForTests(): void {
  jobStore.clear();
  resultByDocStore.clear();
  resultByJobStore.clear();
  confirmedFieldsStore.clear();
  fieldRecordIdMap.clear();
}

export class ExtractionRepository {
  constructor(private readonly supabase: SupabaseClient | null) {}

  async verifyApplicationOwnership(userId: string, applicationId: string): Promise<'ok' | 'forbidden' | 'not_found' | 'schema_pending'> {
    if (!this.supabase) return 'schema_pending';
    const { data, error } = await this.supabase
      .from('onboarding_applications')
      .select('id, user_id')
      .eq('id', applicationId)
      .maybeSingle();
    if (error) return isSchemaOrRlsError(error) ? 'schema_pending' : 'not_found';
    if (!data) return 'not_found';
    return (data as { user_id?: string }).user_id === userId ? 'ok' : 'forbidden';
  }

  /**
   * Attempts to invoke existing Supabase RPC `claim_extraction_job` when available;
   * safely falls back to process-local atomic state transition when schema/RPC is pending.
   */
  async tryClaimJobInDb(jobId: string, workerId: string): Promise<'claimed' | 'unavailable' | 'conflict'> {
    if (!this.supabase) return 'unavailable';
    const { data, error } = await this.supabase.rpc('claim_extraction_job', {
      p_job_id: jobId,
      p_worker_id: workerId,
    });
    if (error) {
      return isSchemaOrRlsError(error) ? 'unavailable' : 'conflict';
    }
    return data ? 'claimed' : 'conflict';
  }

  /**
   * Attempts to invoke existing Supabase RPC `finish_extraction_job` when available.
   */
  async tryFinishJobInDb(params: {
    jobId: string;
    status: 'completed' | 'failed';
    errorMessage?: string | null;
  }): Promise<'ok' | 'unavailable'> {
    if (!this.supabase) return 'unavailable';
    const { error } = await this.supabase.rpc('finish_extraction_job', {
      p_job_id: params.jobId,
      p_status: params.status,
      p_error: params.errorMessage ?? null,
    });
    if (error) {
      return isSchemaOrRlsError(error) ? 'unavailable' : 'unavailable';
    }
    return 'ok';
  }

  async persistJob(job: ExtractionJobRecord): Promise<'ok' | 'schema_pending'> {
    saveJobInMemory(job);
    if (!this.supabase) return 'schema_pending';
    const { error } = await this.supabase.from('extraction_jobs').upsert(
      {
        id: job.jobId,
        application_id: job.applicationId,
        document_id: job.documentId,
        status: job.dbStatus,
        provider: job.provider,
        idempotency_key: job.idempotencyKey,
        attempt_number: job.attempt,
        last_error: job.errorMessage,
        updated_at: job.updatedAt,
      },
      { onConflict: 'id' },
    );
    if (error) return 'schema_pending';
    return 'ok';
  }

  async getConfirmedFieldsMap(applicationId: string): Promise<Map<string, ExistingConfirmedFieldInfo>> {
    const map = new Map<string, ExistingConfirmedFieldInfo>();
    // Include process-local confirmed records
    for (const [k, v] of confirmedFieldsStore.entries()) {
      if (k.startsWith(`${applicationId}:`)) {
        map.set(v.fieldKey, v);
      }
    }
    if (!this.supabase) return map;
    const { data, error } = await this.supabase
      .from('senfin_extracted_fields')
      .select('field_key, normalized_value, confirmed, confirmed_at')
      .eq('application_id', applicationId)
      .eq('confirmed', true);
    if (error || !Array.isArray(data)) return map;
    for (const row of data as Array<Record<string, unknown>>) {
      const fk = String(row.field_key ?? '');
      if (!fk) continue;
      map.set(fk, {
        fieldKey: fk,
        confirmedValue: String(row.normalized_value ?? ''),
        confirmedAt: String(row.confirmed_at ?? new Date().toISOString()),
      });
    }
    return map;
  }

  /**
   * Persists extracted fields into `senfin_extracted_fields` while strictly protecting confirmed values.
   * Never silently overwrites an applicant-confirmed field.
   */
  async persistExtractionResult(result: ExtractionDocumentResult): Promise<'ok' | 'schema_pending'> {
    saveExtractionResultInMemory(result);
    if (!this.supabase) return 'schema_pending';

    const confirmedMap = await this.getConfirmedFieldsMap(result.applicationId);
    const rowsToPersist = result.fields
      .filter((f) => !f.existingConfirmedProtected && !confirmedMap.has(f.fieldKey))
      .map((f) => ({
        id: crypto.randomUUID(),
        application_id: result.applicationId,
        document_id: result.documentId,
        extraction_job_id: result.extractionJobId,
        field_key: f.fieldKey,
        normalized_value: f.suggestedValue,
        masked_display_value: f.maskedDisplayValue,
        confidence: f.provenance?.extractionMethod === 'tesseract_ocr'
          ? (f.candidates.find((c) => c.sourceMethod === 'tesseract_ocr')?.reportedConfidence ?? null)
          : null,
        source_kind: f.provenance ? mapMethodToDbSourceKind(f.provenance.extractionMethod) : 'ocr',
        source_page: f.provenance?.pageNumber ?? null,
        source_region: f.provenance?.sourceRegion ? JSON.stringify(f.provenance.sourceRegion) : null,
        validation_status:
          f.state === 'conflicting'
            ? 'conflict'
            : f.state === 'invalid'
              ? 'invalid'
              : f.state === 'consistent'
                ? 'valid'
                : 'needs_review',
        requires_confirmation: true,
        confirmed: false,
        is_conflicting: f.hasConflict,
        updated_at: new Date().toISOString(),
      }));

    if (rowsToPersist.length === 0) return 'ok';
    const { error } = await this.supabase.from('senfin_extracted_fields').insert(rowsToPersist);
    if (error) return 'schema_pending';
    return 'ok';
  }

  async confirmExtractedField(params: {
    applicationId: string;
    ownerUserId: string;
    fieldKey: string;
    value: string;
    documentId?: string;
    sensitive?: boolean;
  }): Promise<'ok' | 'schema_pending'> {
    recordConfirmedFieldInMemory({
      applicationId: params.applicationId,
      fieldKey: params.fieldKey,
      confirmedValue: params.value,
    });

    // Update sidecar fusion result so UI immediately reflects locked confirmation
    if (params.documentId) {
      const existingResult = resultByDocStore.get(params.documentId);
      if (existingResult && existingResult.ownerUserId === params.ownerUserId) {
        const updatedFields = existingResult.fields.map((f) =>
          f.fieldKey === params.fieldKey
            ? {
                ...f,
                state: 'locked_confirmed' as const,
                applicantLabel: 'Confirmed by you',
                suggestedValue: params.value,
                maskedDisplayValue: params.sensitive ? maskSensitiveValue(params.value) : params.value,
                hasConflict: false,
                conflictReason: null,
                requiresApplicantConfirmation: false,
                existingConfirmedProtected: true,
              }
            : f,
        );
        resultByDocStore.set(params.documentId, {
          ...existingResult,
          fields: updatedFields,
          conflictingFields: updatedFields.filter((f) => f.hasConflict).map((f) => f.fieldKey),
        });
      }
    }

    if (!this.supabase) return 'schema_pending';
    const { error } = await this.supabase
      .from('senfin_extracted_fields')
      .update({
        normalized_value: params.value,
        masked_display_value: params.sensitive ? maskSensitiveValue(params.value) : params.value,
        confirmed: true,
        confirmed_by_user_id: params.ownerUserId,
        confirmed_at: new Date().toISOString(),
        validation_status: 'valid',
        is_conflicting: false,
        requires_confirmation: false,
      })
      .eq('application_id', params.applicationId)
      .eq('field_key', params.fieldKey);
    if (error) return 'schema_pending';
    return 'ok';
  }

  async recordSanitizedAuditEvent(params: {
    applicationId: string;
    actorId: string;
    eventType: string;
    payload: Record<string, string | number | boolean | null>;
  }): Promise<void> {
    if (!this.supabase) return;
    await this.supabase.from('senfin_audit_events').insert({
      id: crypto.randomUUID(),
      application_id: params.applicationId,
      actor_id: params.actorId,
      event_type: params.eventType,
      payload: params.payload,
      created_at: new Date().toISOString(),
    });
  }
}
