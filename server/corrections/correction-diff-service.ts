import {
  REGISTRATION_FIELD_REGISTRY,
  type FieldCategory,
} from '../../src/lib/onboarding/field-registry';
import type { SubmissionRecord } from '../submission/types';
import type {
  CorrectionDiffReport,
  CorrectionRequestRecord,
  CorrectionWorkingRevisionRecord,
  DocumentDiffEntry,
  FieldDiffEntry,
} from './types';

function maskSensitiveDisplay(fieldKey: string, value: string | null): string | null {
  if (!value) return null;
  if (fieldKey === 'bank_account_number' || fieldKey === 'nic_number' || fieldKey === 'tin_number') {
    if (value.length <= 4) return '••••';
    return `${'•'.repeat(Math.max(4, value.length - 4))}${value.slice(-4)}`;
  }
  return value;
}

const DECLARATION_FIELD_KEYS = new Set<string>([
  'pep_declaration',
  'pep_details',
  'fatca_declaration',
  'crs_declaration',
  'tax_residency_outside_sl',
]);

/**
 * Deterministic before-and-after comparison engine between the last committed
 * submission snapshot and the active correction working revision.
 * Excludes irrelevant volatile timestamps and preserves original provenance.
 */
export function computeCorrectionDiffReport(params: {
  originalSubmission: SubmissionRecord;
  workingRevision: CorrectionWorkingRevisionRecord;
  requests: readonly CorrectionRequestRecord[];
  requiredRenewedConsentKeys?: readonly string[];
  nowIso?: string;
}): CorrectionDiffReport {
  const { originalSubmission, workingRevision } = params;
  const origFields = originalSubmission.snapshot.confirmedAnswers;
  const proposedFields = workingRevision.proposedFieldValues;

  const reasonByField = new Map<string, string>();
  for (const req of params.requests) {
    for (const item of req.correctionItems) {
      for (const fk of item.affectedFieldKeys) {
        reasonByField.set(fk, item.applicantVisibleReason);
      }
    }
  }

  const changedFields: FieldDiffEntry[] = [];
  const addedFields: FieldDiffEntry[] = [];
  const removedFields: FieldDiffEntry[] = [];
  const changedDeclarationKeys: string[] = [];

  for (const [fieldKey, rawProposed] of Object.entries(proposedFields)) {
    const def = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === fieldKey);
    const origEntry = origFields[fieldKey];
    const categoryKey: FieldCategory =
      def?.category ??
      (origEntry?.categoryKey as FieldCategory | undefined) ??
      (fieldKey.startsWith('bank_') || fieldKey.startsWith('branch_') ? 'bank' : 'personal');
    const sensitivity = def?.sensitivity ?? (fieldKey === 'bank_account_number' ? 'restricted_financial' : 'internal');
    const isSensitive =
      sensitivity === 'restricted_financial' ||
      sensitivity === 'restricted_identity' ||
      sensitivity === 'pii';

    const prevStr = origEntry?.value != null ? String(origEntry.value) : null;
    const nextStr = rawProposed != null ? String(rawProposed) : null;

    if (prevStr === nextStr) continue;

    const changeKind: FieldDiffEntry['changeKind'] =
      prevStr == null && nextStr != null
        ? 'added'
        : prevStr != null && nextStr == null
          ? 'removed'
          : 'changed';

    const entry: FieldDiffEntry = {
      fieldKey,
      label: def?.labels ?? { en: fieldKey, si: fieldKey, ta: fieldKey },
      categoryKey,
      sensitivity,
      changeKind,
      previousValueMasked: isSensitive ? maskSensitiveDisplay(fieldKey, prevStr) : prevStr,
      proposedValueMasked: isSensitive ? maskSensitiveDisplay(fieldKey, nextStr) : nextStr,
      previousValueProtected: prevStr,
      proposedValueProtected: nextStr,
      previousOrigin: origEntry?.origin ?? 'applicant_entered',
      proposedOrigin: workingRevision.proposedFieldOrigins[fieldKey] ?? 'applicant_entered',
      reason: reasonByField.get(fieldKey) ?? null,
      validationStatus: nextStr ? 'valid' : 'pending',
      requiresReconfirmation: !workingRevision.reconfirmedCategories[categoryKey],
      isSensitive,
    };

    if (changeKind === 'added') addedFields.push(entry);
    else if (changeKind === 'removed') removedFields.push(entry);
    else changedFields.push(entry);

    if (DECLARATION_FIELD_KEYS.has(fieldKey)) {
      changedDeclarationKeys.push(fieldKey);
    }
  }

  // Document diff (replaced / added)
  const replacedDocuments: DocumentDiffEntry[] = [];
  const addedDocuments: DocumentDiffEntry[] = [];
  const origDocMap = new Map(
    originalSubmission.snapshot.activeDocuments.map((d) => [d.documentType, d]),
  );

  for (const [docType, versions] of Object.entries(workingRevision.replacementDocuments)) {
    const active = versions.find((v) => v.isActive);
    if (!active) continue;
    const orig = origDocMap.get(docType);
    const diff: DocumentDiffEntry = {
      documentType: docType,
      changeKind: orig ? 'replaced' : 'added',
      originalDocumentId: orig?.documentId ?? null,
      originalVersion: orig?.version ?? null,
      originalChecksumPrefix: orig?.checksum?.slice(0, 10) ?? null,
      replacementDocumentId: active.documentId,
      replacementVersion: active.version,
      replacementChecksumPrefix: active.checksum.slice(0, 10),
      processingStatus: active.processingStatus,
      qualityVerdict: active.qualityVerdict,
    };
    if (orig) replacedDocuments.push(diff);
    else addedDocuments.push(diff);
  }

  const allConfirmedCats = Object.keys(
    originalSubmission.snapshot.categoryConfirmationHashes,
  ) as FieldCategory[];
  const invalidatedCategories = Object.keys(
    workingRevision.invalidatedCategories,
  ) as FieldCategory[];
  const reconfirmedCategories = Object.keys(
    workingRevision.reconfirmedCategories,
  ) as FieldCategory[];
  const preservedCategories = allConfirmedCats.filter(
    (c) => !invalidatedCategories.includes(c),
  );

  const requiredRenewedConsentKeys = [...(params.requiredRenewedConsentKeys ?? [])];

  return {
    applicationId: originalSubmission.applicationId,
    originalSubmissionId: originalSubmission.submissionId,
    workingRevisionId: workingRevision.workingRevisionId,
    workingRevisionNumber: workingRevision.workingRevisionNumber,
    changedFields,
    addedFields,
    removedFields,
    replacedDocuments,
    addedDocuments,
    changedDeclarationKeys,
    invalidatedCategories,
    preservedCategories,
    reconfirmedCategories,
    consentReevaluationRequired: requiredRenewedConsentKeys.length > 0,
    requiredRenewedConsentKeys,
    validationChanges: [],
    generatedAt: params.nowIso ?? new Date().toISOString(),
  };
}
