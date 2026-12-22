import {
  REGISTRATION_FIELD_REGISTRY,
  type FieldCategory,
} from '../../src/lib/onboarding/field-registry';
import { resolveImpactedRuleIds } from '../validation/validation-dependency-graph';
import { getDependentFieldsForChange } from './correction-scope-policy';

export interface CorrectionDependencyImpact {
  changedFieldKeys: string[];
  changedDocumentTypes: string[];
  dependentFieldKeysToRecalculate: string[];
  impactedCategories: FieldCategory[];
  impactedRuleIds: string[];
  clearsFields: string[];
  requiresAddressProofReevaluation: boolean;
  requiresIdentityRecheck: boolean;
}

function inferCategoryForField(fieldKey: string): FieldCategory | null {
  if (fieldKey.startsWith('bank_') || fieldKey.startsWith('branch_') || fieldKey.includes('dividend_bank')) {
    return 'bank';
  }
  if (fieldKey.startsWith('residential_')) return 'residential_address';
  if (fieldKey.startsWith('correspondence_')) return 'correspondence_address';
  if (
    fieldKey.startsWith('tin_') ||
    fieldKey.startsWith('tax_') ||
    fieldKey.startsWith('fatca_') ||
    fieldKey.startsWith('crs_')
  ) {
    return 'tax_tin';
  }
  if (fieldKey.startsWith('pep_')) return 'compliance';
  if (
    ['full_legal_name', 'name_with_initials', 'surname', 'nic_number', 'date_of_birth'].includes(fieldKey)
  ) {
    return 'personal';
  }
  if (fieldKey.startsWith('employment_') || fieldKey === 'occupation') return 'employment';
  if (fieldKey.startsWith('source_of_') || fieldKey.startsWith('annual_income')) return 'financial';
  if (fieldKey.includes('phone') || fieldKey.includes('email')) return 'contact';
  return null;
}

/**
 * Deterministic correction dependency resolver built directly on top of the
 * Phase 14 validation dependency graph and registration field registry.
 */
export function resolveCorrectionDependencyImpact(params: {
  changedFieldKeys: readonly string[];
  changedDocumentTypes?: readonly string[];
  previousValues?: Record<string, string | boolean | null | undefined>;
  nextValues?: Record<string, string | boolean | null | undefined>;
}): CorrectionDependencyImpact {
  const changedFields = [...new Set(params.changedFieldKeys)];
  const changedDocs = [...new Set(params.changedDocumentTypes ?? [])];
  const dependentFieldKeysToRecalculate = getDependentFieldsForChange(changedFields);
  const impactedCategories = new Set<FieldCategory>();
  const clearsFields: string[] = [];

  for (const fk of [...changedFields, ...dependentFieldKeysToRecalculate]) {
    const def = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === fk);
    const cat = def?.category ?? inferCategoryForField(fk);
    if (cat) impactedCategories.add(cat);
  }

  for (const dt of changedDocs) {
    if (dt === 'nic_front' || dt === 'nic_back') impactedCategories.add('personal');
    if (dt === 'bank_statement') impactedCategories.add('bank');
    if (dt === 'address_proof') impactedCategories.add('residential_address');
    if (dt === 'tin_evidence') impactedCategories.add('tax_tin');
  }

  // Bank change invalidates previously selected branch
  if (
    changedFields.includes('bank_name') &&
    params.previousValues?.bank_name !== params.nextValues?.bank_name
  ) {
    clearsFields.push('branch_name');
  }

  const requiresAddressProofReevaluation =
    changedFields.some((f) => f.startsWith('residential_') || f.startsWith('correspondence_')) ||
    changedDocs.includes('address_proof');

  const requiresIdentityRecheck =
    changedFields.some((f) =>
      ['full_legal_name', 'name_with_initials', 'surname', 'nic_number', 'date_of_birth'].includes(f),
    ) ||
    changedDocs.includes('nic_front') ||
    changedDocs.includes('nic_back');

  const impactedRuleIds = resolveImpactedRuleIds({
    changedFieldKeys: [...changedFields, ...dependentFieldKeysToRecalculate],
    changedDocumentTypes: changedDocs,
  });

  return {
    changedFieldKeys: changedFields,
    changedDocumentTypes: changedDocs,
    dependentFieldKeysToRecalculate,
    impactedCategories: [...impactedCategories],
    impactedRuleIds,
    clearsFields,
    requiresAddressProofReevaluation,
    requiresIdentityRecheck,
  };
}
