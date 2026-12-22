import { REGISTRATION_FIELD_REGISTRY, type FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { SubmissionRecord } from '../submission/types';
import { runValidationEngine } from '../validation/validation-engine';
import type {
  ValidationContext,
  ValidationContextDocumentState,
  ValidationResultRecord,
} from '../validation/types';
import { resolveCorrectionDependencyImpact } from './correction-dependency-resolver';
import type { CorrectionWorkingRevisionRecord } from './types';

function maskValueHint(fieldKey: string, value: string | null): string | null {
  if (!value) return null;
  if (fieldKey === 'bank_account_number' || fieldKey === 'nic_number' || fieldKey === 'tin_number') {
    if (value.length <= 4) return '••••';
    return `${'•'.repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
  }
  return value;
}

/**
 * Projects the original submission + isolated working revision into a ValidationContext
 * so the authoritative Phase 14 validation engine runs directly without duplicating rules.
 */
export function buildWorkingValidationContext(params: {
  baseContext: ValidationContext;
  originalSubmission: SubmissionRecord;
  workingRevision: CorrectionWorkingRevisionRecord;
}): ValidationContext {
  const nextFields: ValidationContext['fields'] = { ...params.baseContext.fields };

  for (const [fk, entry] of Object.entries(params.originalSubmission.snapshot.confirmedAnswers)) {
    const def = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === fk);
    const strVal = entry.value != null ? String(entry.value) : null;
    nextFields[fk] = {
      fieldKey: fk,
      categoryKey: entry.categoryKey as FieldCategory,
      value: strVal,
      maskedValue: maskValueHint(fk, strVal),
      origin: entry.origin,
      isConfirmed: entry.isConfirmed,
      isUnconfirmedSuggestion: false,
      hasConflict: false,
      conflictIds: [],
      isInvalid: false,
      requiresStaffReview: false,
      sensitivity: def?.sensitivity ?? 'pii',
    };
  }

  for (const [fk, val] of Object.entries(params.workingRevision.proposedFieldValues)) {
    const def = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === fk);
    const existing = nextFields[fk];
    const strVal = val != null ? String(val) : null;
    nextFields[fk] = {
      fieldKey: fk,
      categoryKey: def?.category ?? existing?.categoryKey ?? 'personal',
      value: strVal,
      maskedValue: maskValueHint(fk, strVal),
      origin: params.workingRevision.proposedFieldOrigins[fk] ?? 'applicant_entered',
      isConfirmed: params.workingRevision.confirmedProposedFields.includes(fk),
      isUnconfirmedSuggestion: false,
      hasConflict: false,
      conflictIds: [],
      isInvalid: false,
      requiresStaffReview: false,
      sensitivity: def?.sensitivity ?? existing?.sensitivity ?? 'pii',
    };
  }

  const nextDocs: ValidationContextDocumentState[] = [...params.baseContext.documents];
  for (const [docType, versions] of Object.entries(params.workingRevision.replacementDocuments)) {
    const active = versions.find((v) => v.isActive);
    if (!active) continue;
    const idx = nextDocs.findIndex((d) => d.documentType === docType);
    const mapped: ValidationContextDocumentState = {
      documentId: active.documentId,
      documentType: active.documentType,
      version: active.version,
      qualityVerdict: active.qualityVerdict,
      status:
        active.processingStatus === 'queued' || active.processingStatus === 'processing'
          ? 'processing'
          : active.processingStatus === 'completed'
            ? 'completed'
            : active.processingStatus === 'failed'
              ? 'failed'
              : 'needs_review',
      isReplaced: false,
      uploadedAt: active.uploadedAt,
    };
    if (idx >= 0) {
      nextDocs[idx] = { ...nextDocs[idx], isReplaced: true };
      nextDocs.push(mapped);
    } else {
      nextDocs.push(mapped);
    }
  }

  const nextConfirmations = { ...params.baseContext.confirmations };
  const workingRevNum =
    params.originalSubmission.applicationRevision + params.workingRevision.workingRevisionNumber;

  for (const [cat, reason] of Object.entries(params.workingRevision.invalidatedCategories)) {
    const key = cat as FieldCategory;
    if (nextConfirmations[key]) {
      nextConfirmations[key] = {
        ...nextConfirmations[key],
        confirmed: false,
        isInvalidated: true,
        invalidationReason: reason,
      };
    }
  }
  for (const [cat, info] of Object.entries(params.workingRevision.reconfirmedCategories)) {
    const key = cat as FieldCategory;
    nextConfirmations[key] = {
      categoryKey: key,
      confirmed: true,
      isInvalidated: false,
      invalidationReason: null,
      snapshotHash: info.snapshotHash,
      confirmedAt: info.confirmedAt,
      confirmedRevision: workingRevNum,
    };
  }

  return {
    ...params.baseContext,
    applicationRevision: workingRevNum,
    fields: nextFields,
    documents: nextDocs,
    confirmations: nextConfirmations,
  };
}

export function runIncrementalCorrectionValidation(params: {
  baseContext: ValidationContext;
  originalSubmission: SubmissionRecord;
  workingRevision: CorrectionWorkingRevisionRecord;
  changedFieldKeys: readonly string[];
  changedDocumentTypes?: readonly string[];
  previousResults?: readonly ValidationResultRecord[];
}): ValidationResultRecord[] {
  const ctx = buildWorkingValidationContext(params);
  const impact = resolveCorrectionDependencyImpact({
    changedFieldKeys: params.changedFieldKeys,
    changedDocumentTypes: params.changedDocumentTypes,
  });

  if (impact.impactedRuleIds.length === 0) {
    return [...(params.previousResults ?? [])];
  }

  const { results: updated } = runValidationEngine({
    context: ctx,
    scope: 'incremental',
    trigger: 'correction_update',
    ruleIdsFilter: impact.impactedRuleIds,
  });

  const updatedIds = new Set(updated.map((r) => r.ruleId));
  const preserved = (params.previousResults ?? []).filter((r) => !updatedIds.has(r.ruleId));
  return [...preserved, ...updated];
}

export function runFullCorrectionValidation(params: {
  baseContext: ValidationContext;
  originalSubmission: SubmissionRecord;
  workingRevision: CorrectionWorkingRevisionRecord;
}): ValidationResultRecord[] {
  const ctx = buildWorkingValidationContext(params);
  return runValidationEngine({
    context: ctx,
    scope: 'full_application',
    trigger: 'correction_readiness',
  }).results;
}
