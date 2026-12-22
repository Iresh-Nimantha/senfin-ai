import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import {
  CONFIRMATION_SNAPSHOT_SCHEMA_VERSION,
  VALIDATION_RULESET_VERSION,
  type ValidationContext,
} from '../validation/types';
import type { CanonicalSnapshotField, CategorySnapshotPayload } from './types';

/**
 * Deterministically maps which document types participate in a category's confirmation snapshot.
 * Unrelated documents never invalidate an unrelated category confirmation.
 */
export const CATEGORY_RELEVANT_DOCUMENTS: Readonly<Partial<Record<FieldCategory, readonly string[]>>> = {
  personal: ['nic_front', 'nic_back', 'passport_bio'],
  residential_address: ['address_proof', 'nic_back'],
  bank: ['bank_statement', 'bank_confirmation'],
  tax_tin: ['tin_evidence'],
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj).sort();
  return `{${sortedKeys.map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`).join(',')}}`;
}

/**
 * Builds a canonical snapshot payload strictly scoped to a single category.
 * Excludes volatile timestamps, chat messages, and unrelated categories.
 * Preserves leading zeros on string identifiers (never casts to numbers).
 */
export function buildCanonicalCategorySnapshot(
  context: ValidationContext,
  categoryKey: FieldCategory,
): { payload: CategorySnapshotPayload; canonicalJson: string; snapshotHash: string } {
  const fields: CanonicalSnapshotField[] = Object.values(context.fields)
    .filter((f) => f.categoryKey === categoryKey)
    .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey))
    .map((f) => ({
      fieldKey: f.fieldKey,
      value: f.value,
      origin: f.origin,
      isConfirmed: f.isConfirmed,
    }));

  const relevantDocTypes = new Set(CATEGORY_RELEVANT_DOCUMENTS[categoryKey] ?? []);
  const relevantDocumentRefs = context.documents
    .filter((d) => !d.isReplaced && relevantDocTypes.has(d.documentType))
    .sort((a, b) => a.documentType.localeCompare(b.documentType) || a.version - b.version)
    .map((d) => ({
      documentId: d.documentId,
      documentType: d.documentType,
      version: d.version,
    }));

  const payload: CategorySnapshotPayload = {
    schemaVersion: CONFIRMATION_SNAPSHOT_SCHEMA_VERSION,
    categoryKey,
    rulesVersion: VALIDATION_RULESET_VERSION,
    referenceDataVersion: context.referenceDataVersion,
    fields,
    relevantDocumentRefs,
  };

  const canonicalJson = stableStringify(payload);
  const snapshotHash = crypto.createHash('sha256').update(canonicalJson, 'utf8').digest('hex');

  return { payload, canonicalJson, snapshotHash };
}
