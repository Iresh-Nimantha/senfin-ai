import type { SupabaseClient } from '@supabase/supabase-js';
import { pickActiveApplication } from '../../src/lib/auth/types';
import type { ApplicationStatus } from '../../src/lib/supabase/types';
import { assertResourceOwnership, AuthorizationError } from '../auth/session';
import { isSchemaPendingError } from '../memory/memory-policy';
import {
  WORKFLOW_RULES_VERSION,
  type WorkflowApplicationSummary,
  type WorkflowCategoryConfirmationSnapshot,
  type WorkflowCorrectionRequestSnapshot,
  type WorkflowDocumentSnapshot,
  type WorkflowExtractedFieldSnapshot,
} from './types';

export interface LoadedApplicationAggregate {
  application: WorkflowApplicationSummary;
  answers: Record<string, unknown>;
  documents: WorkflowDocumentSnapshot[];
  extractedFields: WorkflowExtractedFieldSnapshot[];
  categoryConfirmations: WorkflowCategoryConfirmationSnapshot[];
  complianceAnsweredKeys: string[];
  acceptedConsentKeys: string[];
  brokerCorrections: WorkflowCorrectionRequestSnapshot[];
  hasAssignedAdviser: boolean;
}

export interface WorkflowRepositoryResult<T> {
  status: 'ok' | 'not_found' | 'schema_pending' | 'unavailable';
  data: T | null;
  message?: string;
}

const inFlightInitLocks = new Map<string, Promise<WorkflowRepositoryResult<{ application: WorkflowApplicationSummary; created: boolean }>>>();
const initIdempotencyCache = new Map<string, { application: WorkflowApplicationSummary; recordedAt: number }>();
const IDEMPOTENCY_TTL_MS = 10 * 60_000;

function mapDbAppRow(row: Record<string, unknown>, revision = 0): WorkflowApplicationSummary {
  const answersStage = row.current_stage ?? row.stage ?? 'verify';
  const stage =
    answersStage === 'complete' || answersStage === 'review' ? answersStage : 'verify';
  const statusRaw = String(row.status ?? 'draft') as ApplicationStatus;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    referenceCode: typeof row.reference_code === 'string' ? row.reference_code : null,
    status: statusRaw,
    dbStage: stage,
    revision,
    rulesVersion:
      typeof row.rules_version === 'string' ? row.rules_version : WORKFLOW_RULES_VERSION,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? row.created_at ?? new Date().toISOString()),
  };
}

/**
 * Shared-Supabase repository compatible with the existing Senfin CDS Admin Dashboard tables.
 * Never creates duplicate tables, never exposes private storage paths or raw sensitive KYC values.
 */
export async function listOwnedApplications(
  supabase: SupabaseClient | null,
  ownerUserId: string,
): Promise<WorkflowRepositoryResult<WorkflowApplicationSummary[]>> {
  if (!supabase) {
    return { status: 'unavailable', data: null, message: 'Supabase client is not configured.' };
  }
  const { data, error } = await supabase
    .from('onboarding_applications')
    .select('id, user_id, reference_code, status, stage, current_stage, created_at, updated_at')
    .eq('user_id', ownerUserId)
    .order('updated_at', { ascending: false })
    .limit(20);

  if (error) {
    if (isSchemaPendingError(error)) {
      return { status: 'schema_pending', data: [], message: 'Application table is unavailable under current schema/RLS.' };
    }
    return { status: 'schema_pending', data: [], message: 'Unable to query applications with current permissions.' };
  }

  const rows = Array.isArray(data) ? data : [];
  return {
    status: 'ok',
    data: rows.map((r) => mapDbAppRow(r as Record<string, unknown>, 0)),
  };
}

export async function loadCurrentApplicationAggregate(
  supabase: SupabaseClient | null,
  ownerUserId: string,
  explicitApplicationId?: string,
): Promise<WorkflowRepositoryResult<LoadedApplicationAggregate> & { multipleApplicationsCount: number }> {
  if (!supabase) {
    return {
      status: 'unavailable',
      data: null,
      multipleApplicationsCount: 0,
      message: 'Supabase client is not configured.',
    };
  }

  let targetRow: Record<string, unknown> | null = null;
  let multipleApplicationsCount = 0;

  if (explicitApplicationId) {
    const { data, error } = await supabase
      .from('onboarding_applications')
      .select('id, user_id, reference_code, status, stage, current_stage, created_at, updated_at')
      .eq('id', explicitApplicationId)
      .maybeSingle();

    if (error) {
      if (isSchemaPendingError(error)) {
        return { status: 'schema_pending', data: null, multipleApplicationsCount: 0 };
      }
      return { status: 'not_found', data: null, multipleApplicationsCount: 0 };
    }
    if (!data) {
      return { status: 'not_found', data: null, multipleApplicationsCount: 0 };
    }
    assertResourceOwnership(String((data as { user_id: string }).user_id), ownerUserId);
    targetRow = data as Record<string, unknown>;
    multipleApplicationsCount = 1;
  } else {
    const { data, error } = await supabase
      .from('onboarding_applications')
      .select('id, user_id, reference_code, status, stage, current_stage, created_at, updated_at')
      .eq('user_id', ownerUserId)
      .order('updated_at', { ascending: false })
      .limit(10);

    if (error) {
      if (isSchemaPendingError(error)) {
        return { status: 'schema_pending', data: null, multipleApplicationsCount: 0 };
      }
      return { status: 'schema_pending', data: null, multipleApplicationsCount: 0 };
    }
    const rows = Array.isArray(data) ? data : [];
    multipleApplicationsCount = rows.length;
    const picked = pickActiveApplication(rows as never[]);
    if (!picked) {
      return { status: 'not_found', data: null, multipleApplicationsCount };
    }
    targetRow = picked as unknown as Record<string, unknown>;
  }

  const appId = String(targetRow.id);

  const [detailsRes, docsRes, jobsRes, extractedRes, confirmRes, complianceRes, consentsRes, adviserRes, brokerReqRes] =
    await Promise.all([
      supabase
        .from('application_details')
        .select('answers, revision, updated_at')
        .eq('application_id', appId)
        .maybeSingle(),
      supabase
        .from('senfin_documents')
        .select('id, document_type, uploaded_at, document_revision')
        .eq('application_id', appId),
      supabase
        .from('extraction_jobs')
        .select('document_id, status, last_error, created_at')
        .eq('application_id', appId)
        .order('created_at', { ascending: false }),
      supabase
        .from('senfin_extracted_fields')
        .select('field_key, source, confidence, is_conflicting, confirmed, normalized_value, validation_status')
        .eq('application_id', appId),
      supabase
        .from('category_confirmations')
        .select('category_key, confirmed, confirmed_at')
        .eq('application_id', appId),
      supabase
        .from('compliance_answers')
        .select('question_key, confirmed_by_user')
        .eq('application_id', appId),
      supabase
        .from('senfin_consents')
        .select('consent_key, accepted')
        .eq('application_id', appId),
      supabase
        .from('broker_application_assignments')
        .select('id')
        .eq('application_id', appId)
        .limit(1),
      supabase
        .from('broker_decision_requests')
        .select('id, request_type, status, created_at')
        .eq('application_id', appId)
        .order('created_at', { ascending: false })
        .limit(10),
    ]);

  const detailsRow = detailsRes.data as { answers?: Record<string, unknown>; revision?: number } | null;
  const answers = detailsRow?.answers && typeof detailsRow.answers === 'object' ? detailsRow.answers : {};
  const revision = typeof detailsRow?.revision === 'number' ? detailsRow.revision : 0;

  const latestJobByDoc = new Map<string, { status: string; last_error?: string | null }>();
  if (Array.isArray(jobsRes.data)) {
    for (const j of jobsRes.data as Array<{ document_id?: string; status?: string; last_error?: string | null }>) {
      if (j.document_id && !latestJobByDoc.has(j.document_id)) {
        latestJobByDoc.set(j.document_id, { status: j.status ?? 'idle', last_error: j.last_error });
      }
    }
  }

  const documents: WorkflowDocumentSnapshot[] = Array.isArray(docsRes.data)
    ? (docsRes.data as Array<{ id: string; document_type: string; uploaded_at: string; document_revision?: number }>).map(
        (d) => {
          const job = latestJobByDoc.get(d.id);
          const rawStatus = job?.status;
          const extractionStatus: WorkflowDocumentSnapshot['extractionStatus'] =
            rawStatus === 'queued' ||
            rawStatus === 'processing' ||
            rawStatus === 'completed' ||
            rawStatus === 'failed' ||
            rawStatus === 'needs_review'
              ? rawStatus
              : 'idle';
          return {
            id: d.id,
            documentType: d.document_type,
            uploadedAt: d.uploaded_at,
            revision: typeof d.document_revision === 'number' ? d.document_revision : 1,
            qualityState: 'unknown',
            extractionStatus,
            lastError: job?.last_error ?? null,
          };
        },
      )
    : [];

  const extractedFields: WorkflowExtractedFieldSnapshot[] = Array.isArray(extractedRes.data)
    ? (
        extractedRes.data as Array<{
          field_key: string;
          source?: string;
          confidence?: number | null;
          is_conflicting?: boolean;
          confirmed?: boolean;
          normalized_value?: string | null;
          validation_status?: string | null;
        }>
      ).map((f) => {
        const hasVal = f.normalized_value !== null && f.normalized_value !== undefined && String(f.normalized_value).trim().length > 0;
        const hasConflict = Boolean(f.is_conflicting || f.validation_status === 'conflict');
        return {
          fieldKey: f.field_key,
          valueState: hasConflict
            ? 'conflicting'
            : f.confirmed
              ? 'applicant_confirmed'
              : hasVal
                ? 'extracted'
                : 'missing',
          provenance: 'nic_front',
          confidence: typeof f.confidence === 'number' ? f.confidence : null,
          hasConflict,
          candidateCount: hasConflict ? 2 : hasVal ? 1 : 0,
          confirmed: Boolean(f.confirmed),
          hasValue: hasVal,
          // Never return raw sensitive field text inside workflow snapshot
          safeDisplayHint: null,
        };
      })
    : [];

  const categoryConfirmations: WorkflowCategoryConfirmationSnapshot[] = Array.isArray(confirmRes.data)
    ? (confirmRes.data as Array<{ category_key: string; confirmed?: boolean; confirmed_at?: string | null }>).map((c) => ({
        categoryKey: c.category_key,
        confirmed: Boolean(c.confirmed),
        confirmedAt: c.confirmed_at ?? null,
        snapshotHash:
          answers._confirmationHashes &&
          typeof answers._confirmationHashes === 'object' &&
          typeof (answers._confirmationHashes as Record<string, unknown>)[c.category_key] === 'string'
            ? ((answers._confirmationHashes as Record<string, string>)[c.category_key])
            : null,
      }))
    : [];

  const complianceAnsweredKeys = Array.isArray(complianceRes.data)
    ? (complianceRes.data as Array<{ question_key: string; confirmed_by_user?: boolean }>)
        .filter((r) => Boolean(r.confirmed_by_user))
        .map((r) => r.question_key)
    : [];

  const acceptedConsentKeys = Array.isArray(consentsRes.data)
    ? (consentsRes.data as Array<{ consent_key: string; accepted?: boolean }>)
        .filter((r) => Boolean(r.accepted))
        .map((r) => r.consent_key)
    : [];

  const brokerCorrections: WorkflowCorrectionRequestSnapshot[] = Array.isArray(brokerReqRes.data)
    ? (brokerReqRes.data as Array<{ id: string; request_type: string; status: string; created_at: string }>).map((b) => ({
        id: b.id,
        requestType: b.request_type,
        status: b.status,
        createdAt: b.created_at,
      }))
    : [];

  return {
    status: 'ok',
    multipleApplicationsCount,
    data: {
      application: mapDbAppRow(targetRow, revision),
      answers,
      documents,
      extractedFields,
      categoryConfirmations,
      complianceAnsweredKeys,
      acceptedConsentKeys,
      brokerCorrections,
      hasAssignedAdviser: Array.isArray(adviserRes.data) && adviserRes.data.length > 0,
    },
  };
}

/**
 * Concurrency-safe, idempotent application initialization.
 * - Reuses an existing editable application (never duplicates active drafts).
 * - Deduplicates repeated requests sharing the same idempotencyKey within TTL.
 * - Serializes concurrent init calls per authenticated user ID.
 */
export async function initializeApplicationIdempotent(params: {
  supabase: SupabaseClient | null;
  ownerUserId: string;
  idempotencyKey?: string;
  liveOnboardingEnabled: boolean;
}): Promise<WorkflowRepositoryResult<{ application: WorkflowApplicationSummary; created: boolean }>> {
  if (!params.liveOnboardingEnabled) {
    return {
      status: 'unavailable',
      data: null,
      message: 'Live application initialization is gated until ENABLE_LIVE_ONBOARDING and database security verification complete.',
    };
  }
  if (!params.supabase) {
    return { status: 'unavailable', data: null, message: 'Supabase client is not configured.' };
  }

  const scopedKey = params.idempotencyKey ? `${params.ownerUserId}:${params.idempotencyKey}` : null;
  if (scopedKey) {
    const cached = initIdempotencyCache.get(scopedKey);
    if (cached && Date.now() - cached.recordedAt < IDEMPOTENCY_TTL_MS) {
      return { status: 'ok', data: { application: cached.application, created: false } };
    }
  }

  const existingLock = inFlightInitLocks.get(params.ownerUserId);
  if (existingLock) {
    return existingLock;
  }

  const task = (async (): Promise<WorkflowRepositoryResult<{ application: WorkflowApplicationSummary; created: boolean }>> => {
    const owned = await listOwnedApplications(params.supabase, params.ownerUserId);
    if (owned.status === 'schema_pending') {
      return { status: 'schema_pending', data: null, message: owned.message };
    }

    const activeExisting = (owned.data ?? []).find(
      (app) => app.status === 'draft' || app.status === 'in_progress' || app.status === 'ready_for_review',
    ) ?? (owned.data ?? []).find(
      (app) => app.status === 'submitted' || app.status === 'under_review' || app.status === 'approved',
    );
    if (activeExisting) {
      if (scopedKey) {
        initIdempotencyCache.set(scopedKey, { application: activeExisting, recordedAt: Date.now() });
      }
      return { status: 'ok', data: { application: activeExisting, created: false } };
    }

    const { data: inserted, error: insertError } = await params.supabase!
      .from('onboarding_applications')
      .insert({
        user_id: params.ownerUserId,
        status: 'draft',
        stage: 'verify',
      })
      .select('id, user_id, reference_code, status, stage, current_stage, created_at, updated_at')
      .single();

    if (insertError || !inserted) {
      if (isSchemaPendingError(insertError)) {
        return { status: 'schema_pending', data: null, message: 'Application creation requires approved database RLS/write permissions.' };
      }
      throw new AuthorizationError('Unable to initialize CDS application draft.', 500);
    }

    const appSummary = mapDbAppRow(inserted as Record<string, unknown>, 0);

    // Best-effort initial application_details row with revision = 0 (ignore if trigger already created one)
    try {
      await params.supabase!.from('application_details').insert({
        application_id: appSummary.id,
        answers: { _rulesVersion: WORKFLOW_RULES_VERSION },
        revision: 0,
      });
    } catch {
      // Trigger or existing row may already handle initial detail record
    }

    if (scopedKey) {
      initIdempotencyCache.set(scopedKey, { application: appSummary, recordedAt: Date.now() });
    }
    return { status: 'ok', data: { application: appSummary, created: true } };
  })();

  inFlightInitLocks.set(params.ownerUserId, task);
  try {
    return await task;
  } finally {
    inFlightInitLocks.delete(params.ownerUserId);
  }
}

export function clearIdempotencyCacheForTest(): void {
  initIdempotencyCache.clear();
  inFlightInitLocks.clear();
}
