import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { safeMaskForField } from '../reconciliation/conflict-detector';
import {
  getOrInitReconciliationState,
  saveConfirmedDefaultToState,
} from '../reconciliation/repository';
import type { FieldOriginType } from '../reconciliation/types';
import { evaluateCondition } from './conditional-visibility-engine';
import {
  getAffectedCategoriesForFields,
  getDownstreamAffectedFields,
  getInvalidatedFieldsOnChange,
} from './dependency-resolver';
import { clearConfirmedDraftKeys } from './draft-service';
import { findQuestionTemplateByFieldKey } from './question-catalog';
import { validateQuestionnaireAnswer } from './answer-validator';
import {
  QUESTIONNAIRE_RULES_VERSION,
  type AnswerValue,
  type PreparedActionRecord,
  type PreparedAnswerUpdate,
} from './types';

const PREPARED_ACTION_TTL_MS = 15 * 60 * 1000;
const preparedActions = new Map<string, PreparedActionRecord>();
const confirmedIdempotencyKeys = new Map<string, { actionId: string; revision: number }>();

/**
 * Prepares an authorized, revision-bound, expiring answer confirmation bundle.
 * Rejects arbitrary field injection, read-only mutations, and invalid field values.
 */
export function prepareQuestionnaireAnswerUpdates(params: {
  userId: string;
  applicationId: string;
  questionnaireId: string;
  expectedRevision: number;
  currentRevision: number;
  idempotencyKey?: string;
  sourceType: FieldOriginType;
  sourceMessageId?: string;
  answers: Record<string, AnswerValue>;
  existingValues: Record<string, AnswerValue | undefined>;
  confirmedFieldKeys: ReadonlySet<string>;
  verifiedPhoneNumber?: string | null;
  phoneVerified?: boolean;
}):
  | { ok: true; prepared: PreparedActionRecord }
  | {
      ok: false;
      code: 'REVISION_CONFLICT' | 'VALIDATION_FAILED' | 'FIELD_NOT_ALLOWED';
      message: string;
      currentRevision: number;
      invalidFields?: PreparedAnswerUpdate[];
    } {
  if (params.expectedRevision !== params.currentRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: `Application revision mismatch (expected ${params.expectedRevision}, current ${params.currentRevision}). Refresh before continuing.`,
      currentRevision: params.currentRevision,
    };
  }

  const mergedValues: Record<string, AnswerValue | undefined> = {
    ...params.existingValues,
    ...params.answers,
  };

  const updates: PreparedAnswerUpdate[] = [];
  for (const [fieldKey, rawVal] of Object.entries(params.answers)) {
    const template = findQuestionTemplateByFieldKey(fieldKey);
    if (!template) {
      return {
        ok: false,
        code: 'FIELD_NOT_ALLOWED',
        message: `Field "${fieldKey}" is not in the approved questionnaire registry.`,
        currentRevision: params.currentRevision,
      };
    }

    const condOutcome = evaluateCondition(template.visibilityConditions, mergedValues);
    const isApplicableRequired =
      condOutcome === 'true' &&
      (template.requiredState === 'required' || template.requiredState === 'conditional_required');

    const validation = validateQuestionnaireAnswer({
      fieldKey,
      rawValue: rawVal,
      allValues: mergedValues,
      isApplicableRequired,
      phoneVerified: params.phoneVerified,
      verifiedPhoneNumber: params.verifiedPhoneNumber,
    });

    const previousValue = params.existingValues[fieldKey] ?? null;
    const previousWasConfirmed = params.confirmedFieldKeys.has(fieldKey);
    const invalidated = getInvalidatedFieldsOnChange(fieldKey, validation.normalizedValue);
    const downstream = getDownstreamAffectedFields(fieldKey);
    const invalidatesCategories = getAffectedCategoriesForFields([fieldKey, ...downstream]);

    const isSensitive =
      template.sensitivityClassification === 'restricted_identity' ||
      template.sensitivityClassification === 'restricted_financial' ||
      template.isComplianceQuestion;

    const strVal =
      typeof validation.normalizedValue === 'string'
        ? validation.normalizedValue
        : validation.normalizedValue === null
          ? null
          : JSON.stringify(validation.normalizedValue);

    updates.push({
      fieldKey,
      proposedValue: validation.normalizedValue,
      maskedValue: strVal ? safeMaskForField(fieldKey, strVal) : null,
      previousValue,
      previousWasConfirmed,
      sourceType: params.sourceType,
      sourceReference: params.sourceMessageId ?? `questionnaire:${params.questionnaireId}`,
      questionVersion: template.questionVersion,
      isCompliance: template.isComplianceQuestion,
      isSensitive,
      requiresExplicitConfirmation:
        template.confirmationRequired || isSensitive || previousWasConfirmed || params.sourceType === 'structured_ai_candidate',
      invalidatesFields: invalidated,
      invalidatesCategories,
      validation,
    });
  }

  const invalidFields = updates.filter((u) => !u.validation.valid);
  if (invalidFields.length > 0) {
    return {
      ok: false,
      code: 'VALIDATION_FAILED',
      message: 'One or more answers failed validation. Please review highlighted fields.',
      currentRevision: params.currentRevision,
      invalidFields,
    };
  }

  const nowMs = Date.now();
  const actionId = `act-${crypto.randomUUID()}`;
  const idempotencyKey = params.idempotencyKey ?? `idem-${crypto.randomUUID()}`;
  const prepared: PreparedActionRecord = {
    actionId,
    idempotencyKey,
    userId: params.userId,
    applicationId: params.applicationId,
    questionnaireId: params.questionnaireId,
    expectedRevision: params.expectedRevision,
    rulesVersion: QUESTIONNAIRE_RULES_VERSION,
    updates,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(nowMs + PREPARED_ACTION_TTL_MS).toISOString(),
    status: 'prepared',
  };

  preparedActions.set(actionId, prepared);
  return { ok: true, prepared };
}

export interface PersistConfirmedAnswersResult {
  ok: true;
  persistenceMode: 'supabase_rpc' | 'sidecar_schema_pending';
  newRevision: number;
  confirmedFieldKeys: string[];
  invalidatedFieldKeys: string[];
  invalidatedCategories: string[];
  duplicateReplay: boolean;
  notice?: string;
}

/**
 * Confirms and persists a previously prepared action bundle.
 * - Re-verifies user ownership, application ID, expiry, idempotency, and expected revision.
 * - Attempts authoritative Supabase `save_application_details` / `compliance_answers` only when live schema is confirmed.
 * - Otherwise syncs safely with the owner-scoped process-local sidecar (Phase 12 reconciliation state).
 */
export async function confirmAndPersistPreparedAnswers(params: {
  supabase: SupabaseClient | null;
  userId: string;
  applicationId: string;
  actionId: string;
  idempotencyKey: string;
  expectedRevision: number;
  explicitConfirmation: true;
  confirmSensitiveFields?: boolean;
  liveOnboardingEnabled: boolean;
}): Promise<
  | PersistConfirmedAnswersResult
  | {
      ok: false;
      code:
        | 'ACTION_NOT_FOUND'
        | 'FORBIDDEN'
        | 'EXPIRED'
        | 'REVISION_CONFLICT'
        | 'SENSITIVE_CONFIRMATION_REQUIRED'
        | 'IDEMPOTENCY_MISMATCH';
      message: string;
      currentRevision?: number;
    }
> {
  const prepared = preparedActions.get(params.actionId);
  if (!prepared) {
    return {
      ok: false,
      code: 'ACTION_NOT_FOUND',
      message: 'Prepared confirmation request not found. Please review and prepare again.',
    };
  }
  if (prepared.userId !== params.userId || prepared.applicationId !== params.applicationId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Access denied: confirmation does not match this account or application.',
    };
  }
  if (prepared.idempotencyKey !== params.idempotencyKey) {
    return {
      ok: false,
      code: 'IDEMPOTENCY_MISMATCH',
      message: 'Confirmation key mismatch.',
    };
  }

  // Idempotent replay protection
  const prior = confirmedIdempotencyKeys.get(params.idempotencyKey);
  if (prior && prior.actionId === params.actionId) {
    return {
      ok: true,
      persistenceMode: 'sidecar_schema_pending',
      newRevision: prior.revision,
      confirmedFieldKeys: prepared.updates.map((u) => u.fieldKey),
      invalidatedFieldKeys: [],
      invalidatedCategories: [],
      duplicateReplay: true,
      notice: 'Already confirmed earlier; duplicate write skipped.',
    };
  }

  if (Date.now() > Date.parse(prepared.expiresAt)) {
    prepared.status = 'expired';
    return {
      ok: false,
      code: 'EXPIRED',
      message: 'This prepared confirmation has expired. Please review your answers again.',
    };
  }

  const hasSensitiveOrCompliance = prepared.updates.some((u) => u.isCompliance || u.isSensitive);
  if (hasSensitiveOrCompliance && params.confirmSensitiveFields === false) {
    return {
      ok: false,
      code: 'SENSITIVE_CONFIRMATION_REQUIRED',
      message: 'Explicit confirmation is required for sensitive identity, banking, or compliance answers.',
    };
  }

  const state = getOrInitReconciliationState(params.applicationId, params.userId);
  if (state === 'forbidden') {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Access denied.',
    };
  }

  if (params.expectedRevision !== state.revision || prepared.expectedRevision !== state.revision) {
    prepared.status = 'conflict';
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: `Application changed (current revision ${state.revision}). Please refresh and review again.`,
      currentRevision: state.revision,
    };
  }

  const invalidatedFields = new Set<string>();
  const invalidatedCategories = new Set<string>();
  const confirmedFieldKeys: string[] = [];
  const answerPatch: Record<string, AnswerValue> = {};
  const complianceUpdates: Array<{ fieldKey: string; value: AnswerValue; questionVersion: string }> = [];

  for (const update of prepared.updates) {
    if (update.isCompliance) {
      complianceUpdates.push({
        fieldKey: update.fieldKey,
        value: update.proposedValue,
        questionVersion: update.questionVersion,
      });
    } else {
      answerPatch[update.fieldKey] = update.proposedValue;
    }

    for (const invField of update.invalidatesFields) {
      invalidatedFields.add(invField);
      delete state.manualEntries[invField];
      state.confirmedFields = state.confirmedFields.filter((f) => f.fieldKey !== invField);
    }
    for (const cat of update.invalidatesCategories) {
      invalidatedCategories.add(cat);
    }

    const storedVal =
      typeof update.proposedValue === 'string'
        ? update.proposedValue
        : typeof update.proposedValue === 'boolean'
          ? String(update.proposedValue)
          : '';

    state.manualEntries[update.fieldKey] =
      typeof update.proposedValue === 'string' || typeof update.proposedValue === 'boolean'
        ? update.proposedValue
        : null;

    if (storedVal) {
      saveConfirmedDefaultToState({
        state,
        applicationId: params.applicationId,
        fieldKey: update.fieldKey,
        value: storedVal,
        confirmedByUserId: params.userId,
      });
    } else {
      state.revision += 1;
    }
    confirmedFieldKeys.push(update.fieldKey);
  }

  // Clear saved draft entries for fields just confirmed
  clearConfirmedDraftKeys(params.applicationId, params.userId, confirmedFieldKeys);

  // Attempt live Supabase persistence ONLY when enabled and configured
  let persistenceMode: 'supabase_rpc' | 'sidecar_schema_pending' = 'sidecar_schema_pending';
  let notice =
    'Saved in owner-scoped session state (live Supabase write gated pending Phase 02 DB audit verification and ENABLE_LIVE_ONBOARDING=true).';

  if (params.supabase && params.liveOnboardingEnabled) {
    try {
      const { error: rpcError } = await params.supabase.rpc('save_application_details', {
        p_application_id: params.applicationId,
        p_answers_patch: answerPatch,
        p_expected_revision: params.expectedRevision,
      });
      if (!rpcError) {
        for (const comp of complianceUpdates) {
          await params.supabase.from('compliance_answers').upsert(
            {
              application_id: params.applicationId,
              question_key: comp.fieldKey,
              question_version: comp.questionVersion,
              answer_value: comp.value,
              answered_by: params.userId,
              answered_at: new Date().toISOString(),
            },
            { onConflict: 'application_id,question_key,question_version' },
          );
        }
        persistenceMode = 'supabase_rpc';
        notice = 'Persisted via authoritative Supabase save_application_details RPC.';
      } else {
        notice =
          'Supabase save_application_details RPC unavailable or schema pending; preserved safely in session state.';
      }
    } catch {
      notice =
        'Supabase persistence unavailable in current environment; preserved safely in session state.';
    }
  }

  prepared.status = 'confirmed';
  confirmedIdempotencyKeys.set(params.idempotencyKey, {
    actionId: prepared.actionId,
    revision: state.revision,
  });

  return {
    ok: true,
    persistenceMode,
    newRevision: state.revision,
    confirmedFieldKeys,
    invalidatedFieldKeys: [...invalidatedFields],
    invalidatedCategories: [...invalidatedCategories],
    duplicateReplay: false,
    notice,
  };
}

export function resetPreparedActionsForTests(): void {
  preparedActions.clear();
  confirmedIdempotencyKeys.clear();
}
