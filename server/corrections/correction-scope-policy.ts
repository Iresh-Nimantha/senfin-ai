import { REGISTRATION_FIELD_REGISTRY } from '../../src/lib/onboarding/field-registry';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CORRECTION_TYPE_REGISTRY, isActiveCorrectionStatus } from './correction-lifecycle';
import type { CorrectionRequestRecord, CorrectionScopePolicy } from './types';

/**
 * Automatic derived/dependent fields recalculated deterministically when an upstream
 * authorized field changes. Does NOT unlock unrelated fields.
 */
const DEPENDENT_FIELD_MAP: Record<string, readonly string[]> = {
  bank_name: ['branch_name'],
  nic_number: ['date_of_birth'],
  residential_address_line1: ['correspondence_address_same'],
  residential_city: ['correspondence_address_same'],
  pep_declaration: ['pep_details'],
  tax_residency_outside_sl: ['tin_number', 'foreign_tax_country'],
};

const STAFF_AUTH_ESCALATION_FIELDS = new Set<string>([
  'nic_number',
  'full_legal_name',
  'date_of_birth',
]);

/**
 * Computes the server-enforced CorrectionScopePolicy from active formal correction requests.
 * Frontend disabled inputs are NEVER trusted as the security boundary.
 */
export function buildCorrectionScopePolicy(params: {
  applicationId: string;
  originalSubmissionId: string;
  requests: readonly CorrectionRequestRecord[];
}): CorrectionScopePolicy {
  const activeRequests = params.requests.filter((r) => isActiveCorrectionStatus(r.requestStatus));
  const outdatedRequestIds: string[] = [];
  const validActiveRequests: CorrectionRequestRecord[] = [];

  for (const req of activeRequests) {
    if (req.originalSubmissionId !== params.originalSubmissionId) {
      outdatedRequestIds.push(req.correctionRequestId);
    } else {
      validActiveRequests.push(req);
    }
  }

  const editableSet = new Set<string>();
  const dependentSet = new Set<string>();
  const replaceableDocs = new Set<string>();
  const additionalDocs = new Set<string>();
  const clarificationIds = new Set<string>();
  const reconfirmCategories = new Set<FieldCategory>();
  const fieldToRequests = new Map<string, Set<string>>();

  for (const req of validActiveRequests) {
    for (const item of req.correctionItems) {
      if (item.itemStatus === 'cancelled' || item.itemStatus === 'resolved') continue;
      const typeSpec = CORRECTION_TYPE_REGISTRY[item.itemType];

      if (typeSpec.allowsFieldEdit) {
        for (const fk of item.affectedFieldKeys) {
          editableSet.add(fk);
          const owners = fieldToRequests.get(fk) ?? new Set<string>();
          owners.add(req.correctionRequestId);
          fieldToRequests.set(fk, owners);

          for (const dep of DEPENDENT_FIELD_MAP[fk] ?? []) {
            dependentSet.add(dep);
          }
        }
      }

      if (typeSpec.allowsDocumentReplacement) {
        for (const dt of item.affectedDocumentTypes) replaceableDocs.add(dt);
      }
      if (typeSpec.allowsAdditionalDocument) {
        for (const dt of item.affectedDocumentTypes) additionalDocs.add(dt);
      }
      if (typeSpec.requiresClarificationMessage) {
        clarificationIds.add(item.correctionItemId);
      }
      if (typeSpec.requiresReconfirmation) {
        reconfirmCategories.add(item.categoryKey);
      }
    }
  }

  const allRegistryFields = REGISTRATION_FIELD_REGISTRY.map((f) => f.fieldKey);
  const readOnlyFieldKeys = allRegistryFields.filter(
    (fk) => !editableSet.has(fk) && !dependentSet.has(fk),
  );

  // Detect overlapping fields across multiple independent requests
  const overlappingFieldConflicts: CorrectionScopePolicy['overlappingFieldConflicts'] = [];
  for (const [fieldKey, reqIds] of fieldToRequests.entries()) {
    if (reqIds.size > 1) {
      overlappingFieldConflicts.push({
        fieldKey,
        requestIds: [...reqIds],
        resolutionRequired: true,
      });
    }
  }

  const requiresAdditionalStaffAuthFieldKeys = readOnlyFieldKeys.filter((fk) =>
    STAFF_AUTH_ESCALATION_FIELDS.has(fk),
  );

  return {
    applicationId: params.applicationId,
    activeRequestIds: validActiveRequests.map((r) => r.correctionRequestId),
    editableFieldKeys: [...editableSet],
    dependentCalculatedFieldKeys: [...dependentSet].filter((fk) => !editableSet.has(fk)),
    replaceableDocumentTypes: [...replaceableDocs],
    authorizedAdditionalDocumentTypes: [...additionalDocs],
    requiredClarificationItemIds: [...clarificationIds],
    requiredReconfirmationCategories: [...reconfirmCategories],
    requiresAdditionalStaffAuthFieldKeys,
    readOnlyFieldKeys,
    overlappingFieldConflicts,
    outdatedRequestIds,
  };
}

export function isFieldEditableInScope(
  scope: CorrectionScopePolicy,
  fieldKey: string,
): { allowed: boolean; isDependentOnly: boolean; requiresStaffExpansion: boolean; reason: string } {
  if (scope.editableFieldKeys.includes(fieldKey)) {
    const conflict = scope.overlappingFieldConflicts.find((c) => c.fieldKey === fieldKey);
    if (conflict) {
      return {
        allowed: false,
        isDependentOnly: false,
        requiresStaffExpansion: true,
        reason: `Field '${fieldKey}' has conflicting instructions across multiple correction requests and requires staff clarification before editing.`,
      };
    }
    return {
      allowed: true,
      isDependentOnly: false,
      requiresStaffExpansion: false,
      reason: 'Field is explicitly authorized for editing by active correction request.',
    };
  }
  if (scope.dependentCalculatedFieldKeys.includes(fieldKey)) {
    return {
      allowed: true,
      isDependentOnly: true,
      requiresStaffExpansion: false,
      reason: 'Field is a permitted dependent selection triggered by an authorized upstream change.',
    };
  }
  return {
    allowed: false,
    isDependentOnly: false,
    requiresStaffExpansion: scope.requiresAdditionalStaffAuthFieldKeys.includes(fieldKey),
    reason: `Field '${fieldKey}' is locked and outside the active broker correction scope.`,
  };
}

export function isDocumentUploadPermittedInScope(
  scope: CorrectionScopePolicy,
  documentType: string,
  mode: 'replace' | 'additional',
): { allowed: boolean; reason: string } {
  if (mode === 'replace') {
    if (scope.replaceableDocumentTypes.includes(documentType)) {
      return { allowed: true, reason: 'Document replacement is authorized by active correction request.' };
    }
    return {
      allowed: false,
      reason: `Replacing '${documentType}' is not permitted under the active correction scope.`,
    };
  }
  if (
    scope.authorizedAdditionalDocumentTypes.includes(documentType) ||
    scope.replaceableDocumentTypes.includes(documentType)
  ) {
    return { allowed: true, reason: 'Additional supporting document upload is authorized.' };
  }
  return {
    allowed: false,
    reason: `Uploading additional '${documentType}' evidence is not requested in the active correction scope.`,
  };
}

export function getDependentFieldsForChange(fieldKeys: readonly string[]): string[] {
  const out = new Set<string>();
  for (const fk of fieldKeys) {
    for (const dep of DEPENDENT_FIELD_MAP[fk] ?? []) out.add(dep);
  }
  return [...out];
}
