import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CATEGORY_LABELS } from '../workflow/field-registry';
import { findQuestionTemplateByFieldKey } from '../questionnaire/question-catalog';
import { safeMaskForField } from '../reconciliation/conflict-detector';
import type { ValidationContext, ValidationResultRecord } from '../validation/types';
import { evaluateCategoryConfirmationEligibility } from './confirmation-policy';
import {
  commitCategoryConfirmationRecord,
  getIdempotentConfirmation,
  getPreparedConfirmationForUser,
  savePreparedConfirmation,
} from './confirmation-repository';
import { buildCanonicalCategorySnapshot } from './confirmation-snapshot';
import type { CategoryConfirmationRecord, PreparedCategoryConfirmation } from './types';

const PREPARATION_TTL_MS = 10 * 60 * 1000;

export type PrepareConfirmationOutcome =
  | { ok: true; prepared: PreparedCategoryConfirmation }
  | {
      ok: false;
      code: 'FORBIDDEN' | 'REVISION_CONFLICT' | 'NOT_ELIGIBLE';
      message: string;
      blockers?: Array<{ en: string; si: string; ta: string }>;
      currentRevision?: number;
    };

export type CommitConfirmationOutcome =
  | { ok: true; confirmation: CategoryConfirmationRecord; idempotentReplay: boolean }
  | {
      ok: false;
      code:
        | 'FORBIDDEN'
        | 'NOT_FOUND'
        | 'EXPIRED'
        | 'REVISION_CONFLICT'
        | 'SNAPSHOT_MISMATCH'
        | 'EXPLICIT_CONFIRMATION_REQUIRED'
        | 'NOT_ELIGIBLE';
      message: string;
      currentRevision?: number;
    };

export function prepareCategoryConfirmation(params: {
  context: ValidationContext;
  categoryKey: FieldCategory;
  expectedRevision: number;
  idempotencyKey: string;
  validationResults: readonly ValidationResultRecord[];
}): PrepareConfirmationOutcome {
  const { context, categoryKey, expectedRevision, idempotencyKey, validationResults } = params;

  if (expectedRevision !== context.applicationRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: 'Application revision changed. Refresh validation before confirming this category.',
      currentRevision: context.applicationRevision,
    };
  }

  const eligibility = evaluateCategoryConfirmationEligibility({
    context,
    categoryKey,
    validationResults,
  });

  if (!eligibility.eligible) {
    return {
      ok: false,
      code: 'NOT_ELIGIBLE',
      message: `Category "${CATEGORY_LABELS[categoryKey].en}" has blocking issues that must be resolved before confirmation.`,
      blockers: eligibility.blockers,
    };
  }

  const snap = buildCanonicalCategorySnapshot(context, categoryKey);
  const now = new Date();
  const prepared: PreparedCategoryConfirmation = {
    preparationId: `catprep-${crypto.randomUUID()}`,
    applicationId: context.applicationId,
    ownerUserId: context.ownerUserId,
    categoryKey,
    expectedRevision: context.applicationRevision,
    snapshotHash: snap.snapshotHash,
    rulesVersion: snap.payload.rulesVersion,
    referenceDataVersion: snap.payload.referenceDataVersion,
    idempotencyKey,
    summaryItems: snap.payload.fields.map((f) => {
      const tpl = findQuestionTemplateByFieldKey(f.fieldKey);
      const valStr = Array.isArray(f.value) ? f.value.join(', ') : String(f.value ?? '');
      return {
        fieldKey: f.fieldKey,
        label: tpl?.label ?? { en: f.fieldKey, si: f.fieldKey, ta: f.fieldKey },
        maskedValue: valStr ? safeMaskForField(f.fieldKey, valStr) : '—',
        origin: f.origin,
      };
    }),
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + PREPARATION_TTL_MS).toISOString(),
    status: 'prepared',
  };

  const saved = savePreparedConfirmation(prepared);
  if (saved === 'forbidden') {
    return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
  }

  return { ok: true, prepared };
}

export function confirmCategoryWithSnapshot(params: {
  context: ValidationContext;
  categoryKey: FieldCategory;
  preparationId: string;
  idempotencyKey: string;
  expectedRevision: number;
  snapshotHash: string;
  explicitConfirmation: boolean;
  validationResults: readonly ValidationResultRecord[];
}): CommitConfirmationOutcome {
  if (params.explicitConfirmation !== true) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      message: 'Explicit applicant confirmation is required to confirm a category.',
    };
  }

  // Idempotent replay protection
  const replay = getIdempotentConfirmation(
    params.context.applicationId,
    params.context.ownerUserId,
    params.idempotencyKey,
  );
  if (replay === 'forbidden') {
    return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
  }
  if (replay) {
    if (
      replay.categoryKey !== params.categoryKey ||
      replay.snapshotHash !== params.snapshotHash
    ) {
      return {
        ok: false,
        code: 'SNAPSHOT_MISMATCH',
        message: 'Idempotency key was already used with a different confirmation snapshot.',
      };
    }
    return { ok: true, confirmation: replay, idempotentReplay: true };
  }

  const prep = getPreparedConfirmationForUser(
    params.context.applicationId,
    params.context.ownerUserId,
    params.preparationId,
  );
  if (prep === 'forbidden') {
    return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
  }
  if (!prep || prep.categoryKey !== params.categoryKey) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      message: 'Prepared category confirmation was not found.',
    };
  }
  if (new Date(prep.expiresAt).getTime() < Date.now()) {
    return {
      ok: false,
      code: 'EXPIRED',
      message: 'Prepared category confirmation expired. Please review and prepare again.',
    };
  }
  if (
    params.expectedRevision !== params.context.applicationRevision ||
    prep.expectedRevision !== params.context.applicationRevision
  ) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: 'Application changed since confirmation was prepared. Please revalidate.',
      currentRevision: params.context.applicationRevision,
    };
  }

  // Recompute live canonical hash to reject tampering or stale state
  const liveSnap = buildCanonicalCategorySnapshot(params.context, params.categoryKey);
  if (
    params.snapshotHash !== prep.snapshotHash ||
    liveSnap.snapshotHash !== prep.snapshotHash
  ) {
    return {
      ok: false,
      code: 'SNAPSHOT_MISMATCH',
      message: 'Category snapshot changed or does not match the prepared hash. Please review again.',
    };
  }

  // Re-verify eligibility at commit time (transactional gate)
  const eligibility = evaluateCategoryConfirmationEligibility({
    context: params.context,
    categoryKey: params.categoryKey,
    validationResults: params.validationResults,
  });
  if (!eligibility.eligible) {
    return {
      ok: false,
      code: 'NOT_ELIGIBLE',
      message: 'Category is no longer eligible for confirmation due to active validation blockers.',
    };
  }

  const record: CategoryConfirmationRecord = {
    confirmationId: `catconf-${crypto.randomUUID()}`,
    applicationId: params.context.applicationId,
    ownerUserId: params.context.ownerUserId,
    categoryKey: params.categoryKey,
    snapshotHash: liveSnap.snapshotHash,
    snapshotSchemaVersion: liveSnap.payload.schemaVersion,
    rulesVersion: liveSnap.payload.rulesVersion,
    referenceDataVersion: liveSnap.payload.referenceDataVersion,
    confirmedRevision: params.context.applicationRevision,
    confirmedAt: new Date().toISOString(),
    confirmedByUserId: params.context.ownerUserId,
    status: 'confirmed',
    invalidationReason: null,
    invalidatedAt: null,
    idempotencyKey: params.idempotencyKey,
  };

  const committed = commitCategoryConfirmationRecord({
    record,
    preparationId: params.preparationId,
  });
  if (committed === 'forbidden') {
    return { ok: false, code: 'FORBIDDEN', message: 'Access denied.' };
  }

  return { ok: true, confirmation: record, idempotentReplay: false };
}
