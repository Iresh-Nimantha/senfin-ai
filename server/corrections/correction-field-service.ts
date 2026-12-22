import { REGISTRATION_FIELD_REGISTRY } from '../../src/lib/onboarding/field-registry';
import { deriveFromSriLankanNic } from '../reconciliation/nic-derivation-service';
import { authorizeApplicantCorrectionAccess } from './correction-authorization';
import { resolveCorrectionDependencyImpact } from './correction-dependency-resolver';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import { updateCorrectionItemStatus } from './correction-item-service';
import {
  invalidatePreparedResubmissionsForApp,
  listCorrectionRequestsForApp,
} from './correction-repository';
import { buildCorrectionScopePolicy, isFieldEditableInScope } from './correction-scope-policy';
import { bumpWorkingRevision, ensureWorkingRevision } from './correction-working-revision';
import type { CorrectionWorkingRevisionRecord } from './types';

export interface TargetedFieldUpdateResult {
  ok: true;
  workingRevision: CorrectionWorkingRevisionRecord;
  updatedFields: string[];
  clearedDependentFields: string[];
  derivedFields: Record<string, string>;
  invalidatedCategories: string[];
  requiresStaffReview: boolean;
  warnings: string[];
}

/**
 * Applies targeted, server-scoped field updates into an isolated correction working revision.
 * - Rejects edits outside CorrectionScopePolicy (never trusts disabled UI inputs).
 * - Preserves original-language values and leading zeros in bank account numbers.
 * - Deterministically recalculates dependent fields and invalidates ONLY affected category confirmations.
 */
export function applyTargetedFieldCorrection(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmissionId: string;
  originalFieldValues: Record<string, string | boolean | null | undefined>;
  expectedWorkingRevision: number;
  updates: Record<string, string | boolean | null>;
  correctionItemId?: string;
  explicitApplicantConfirmation: boolean;
  nowIso?: string;
}):
  | TargetedFieldUpdateResult
  | { ok: false; code: string; message: string; lockedFields?: string[] } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  if (!params.explicitApplicantConfirmation) {
    return {
      ok: false,
      code: 'APPLICANT_CONFIRMATION_REQUIRED',
      message: 'Applicant confirmation is required before saving corrected field values.',
    };
  }

  const requests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const scope = buildCorrectionScopePolicy({
    applicationId: params.applicationId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
  });
  if (scope.activeRequestIds.length === 0) {
    return {
      ok: false,
      code: 'NO_ACTIVE_CORRECTION_REQUEST',
      message: 'No active formal broker correction request permits editing this submitted application.',
    };
  }

  const currentRev = ensureWorkingRevision({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    originalSubmissionId: params.originalSubmissionId,
    requests,
    nowIso: params.nowIso,
  });
  if (currentRev.workingRevisionNumber !== params.expectedWorkingRevision) {
    return {
      ok: false,
      code: 'STALE_WORKING_REVISION',
      message: 'Working revision is outdated. Please refresh the correction state and try again.',
    };
  }

  const fieldKeys = Object.keys(params.updates);
  if (fieldKeys.length === 0) {
    return { ok: false, code: 'EMPTY_UPDATE', message: 'Provide at least one authorized field to update.' };
  }

  // Strictly enforce server-side CorrectionScopePolicy
  const lockedFields: string[] = [];
  for (const fk of fieldKeys) {
    const perm = isFieldEditableInScope(scope, fk);
    if (!perm.allowed) {
      lockedFields.push(fk);
    }
  }
  if (lockedFields.length > 0) {
    return {
      ok: false,
      code: 'FIELD_EDIT_NOT_AUTHORIZED',
      message: `One or more fields are outside the active broker correction scope: ${lockedFields.join(', ')}.`,
      lockedFields,
    };
  }

  // Validate compliance/tax fields require explicit non-empty values
  const warnings: string[] = [];
  const nextValues = { ...currentRev.proposedFieldValues };
  const nextOrigins = { ...currentRev.proposedFieldOrigins };
  const previousEffective: Record<string, string | boolean | null | undefined> = {
    ...params.originalFieldValues,
    ...currentRev.proposedFieldValues,
  };

  for (const [fk, rawVal] of Object.entries(params.updates)) {
    const def = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === fk);
    if (typeof rawVal === 'string') {
      // Preserve leading zeros for bank_account_number and exact original-language text
      const trimmed = rawVal.trim();
      if (fk === 'bank_account_number' && trimmed && !/^\d{6,20}$/.test(trimmed)) {
        return {
          ok: false,
          code: 'INVALID_FIELD_FORMAT',
          message: 'Bank account number must contain 6 to 20 digits (leading zeros are preserved).',
        };
      }
      if (fk === 'nic_number' && trimmed) {
        const nic = deriveFromSriLankanNic({ nicValue: trimmed });
        if (!nic.parsed.validFormat) {
          return {
            ok: false,
            code: 'INVALID_FIELD_FORMAT',
            message: 'NIC number does not match an approved 9+V/X or 12-digit Sri Lankan format.',
          };
        }
      }
      if (
        (fk === 'pep_declaration' || fk === 'fatca_declaration' || fk === 'crs_declaration') &&
        trimmed.length === 0
      ) {
        return {
          ok: false,
          code: 'EXPLICIT_DECLARATION_REQUIRED',
          message: 'Compliance and tax declarations require an explicit applicant answer.',
        };
      }
      nextValues[fk] = trimmed;
    } else if (typeof rawVal === 'boolean' || rawVal === null) {
      if (def?.category === 'compliance' && rawVal === null) {
        return {
          ok: false,
          code: 'EXPLICIT_DECLARATION_REQUIRED',
          message: 'Compliance declarations cannot be cleared without an explicit applicant answer.',
        };
      }
      nextValues[fk] = rawVal;
    }
    nextOrigins[fk] = 'applicant_entered';
  }

  // Dependency recalculation
  const impact = resolveCorrectionDependencyImpact({
    changedFieldKeys: fieldKeys,
    previousValues: previousEffective,
    nextValues,
  });

  const clearedDependentFields: string[] = [];
  for (const dep of impact.clearsFields) {
    if (nextValues[dep] !== null && nextValues[dep] !== undefined) {
      nextValues[dep] = null;
      clearedDependentFields.push(dep);
      warnings.push(`Changing bank invalidated the previously selected branch ('${dep}'). Please re-select the matching branch.`);
    }
  }

  const derivedFields: Record<string, string> = {};
  if (fieldKeys.includes('nic_number') && typeof nextValues.nic_number === 'string') {
    const derived = deriveFromSriLankanNic({ nicValue: nextValues.nic_number });
    if (derived.parsed.validFormat && derived.derivedDateOfBirth) {
      derivedFields.date_of_birth = derived.derivedDateOfBirth;
      if (
        params.originalFieldValues.date_of_birth &&
        params.originalFieldValues.date_of_birth !== derived.derivedDateOfBirth
      ) {
        warnings.push('NIC-derived date of birth differs from the originally submitted value. Staff review will verify identity alignment.');
      }
    }
  }

  // Selective confirmation invalidation — ONLY impacted categories are invalidated
  const now = params.nowIso ?? new Date().toISOString();
  const nextReconfirmed = { ...currentRev.reconfirmedCategories };
  const nextInvalidated = { ...currentRev.invalidatedCategories };
  for (const cat of impact.impactedCategories) {
    delete nextReconfirmed[cat];
    nextInvalidated[cat] = 'correction_field_updated';
  }

  const updatedRev: CorrectionWorkingRevisionRecord = bumpWorkingRevision(
    {
      ...currentRev,
      proposedFieldValues: nextValues,
      proposedFieldOrigins: nextOrigins,
      confirmedProposedFields: [...new Set([...currentRev.confirmedProposedFields, ...fieldKeys])],
      reconfirmedCategories: nextReconfirmed,
      invalidatedCategories: nextInvalidated,
    },
    now,
  );

  if (params.correctionItemId) {
    updateCorrectionItemStatus({
      applicationId: params.applicationId,
      ownerUserId: params.authenticatedUserId,
      correctionItemId: params.correctionItemId,
      nextStatus: impact.requiresIdentityRecheck ? 'requires_review' : 'in_progress',
      nowIso: now,
    });
  }

  invalidatePreparedResubmissionsForApp(params.applicationId, 'working_revision_updated', now);

  recordCorrectionEventAndNotify({
    correctionRequestId: requests[0]?.correctionRequestId ?? null,
    applicationId: params.applicationId,
    recipientUserId: params.applicationOwnerUserId,
    actorUserId: params.authenticatedUserId,
    actorRole: 'applicant',
    eventType: 'correction.field_updated',
    sanitizedMetadata: {
      updatedFieldCount: fieldKeys.length,
      invalidatedCategoryCount: impact.impactedCategories.length,
      workingRevisionNumber: updatedRev.workingRevisionNumber,
      clearedDependentCount: clearedDependentFields.length,
    },
    nowIso: now,
  });

  return {
    ok: true,
    workingRevision: updatedRev,
    updatedFields: fieldKeys,
    clearedDependentFields,
    derivedFields,
    invalidatedCategories: impact.impactedCategories,
    requiresStaffReview: impact.requiresIdentityRecheck,
    warnings,
  };
}
