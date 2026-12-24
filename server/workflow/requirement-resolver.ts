import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { evaluateRequirementApplicability } from './condition-evaluator';
import { WORKFLOW_DOCUMENT_REGISTRY } from './document-registry';
import {
  CATEGORY_LABELS,
  getOrderedFieldCategories,
  WORKFLOW_FIELD_REGISTRY,
} from './field-registry';
import {
  DB_DOCUMENT_TYPE_ALIAS_MAP,
  type ConditionEvaluationContext,
  type FieldProvenanceSource,
  type FieldValueState,
  type RegistrationDocumentType,
  type ResolvedCategoryState,
  type ResolvedDocumentRequirement,
  type ResolvedFieldRequirement,
  type StageProgressState,
  type WorkflowDocumentSnapshot,
  type WorkflowInputState,
} from './types';

function matchesDocumentType(
  uploadedType: string,
  canonical: RegistrationDocumentType,
): boolean {
  const aliases = DB_DOCUMENT_TYPE_ALIAS_MAP[canonical] ?? [canonical];
  return aliases.includes(uploadedType);
}

function findLatestMatchingDocument(
  docs: WorkflowDocumentSnapshot[],
  canonical: RegistrationDocumentType,
): WorkflowDocumentSnapshot | undefined {
  const matching = docs
    .filter((d) => matchesDocumentType(d.documentType, canonical))
    .sort((a, b) => b.revision - a.revision || b.uploadedAt.localeCompare(a.uploadedAt));
  return matching[0];
}

export function buildConditionContext(state: WorkflowInputState): ConditionEvaluationContext {
  const presentDocuments = new Set<string>();
  const qualityIssueDocuments = new Set<string>();
  const failedExtractionDocuments = new Set<string>();

  for (const def of WORKFLOW_DOCUMENT_REGISTRY) {
    const doc = findLatestMatchingDocument(state.documents, def.documentType);
    if (doc) {
      presentDocuments.add(def.documentType);
      if (doc.qualityState === 'needs_retake' || doc.qualityState === 'unreadable') {
        qualityIssueDocuments.add(def.documentType);
      }
      if (doc.extractionStatus === 'failed') {
        failedExtractionDocuments.add(def.documentType);
      }
    }
  }

  const conflictingFieldKeys = new Set<string>(
    state.extractedFields.filter((f) => f.hasConflict || f.valueState === 'conflicting').map((f) => f.fieldKey),
  );

  const brokerRequestedDocuments = new Set<string>();
  let hasAnyBrokerCorrection = false;
  for (const req of state.brokerCorrections) {
    if (req.status === 'pending' || req.status === 'open' || req.status === 'action_required') {
      hasAnyBrokerCorrection = true;
      if (req.targetDocumentType) {
        brokerRequestedDocuments.add(req.targetDocumentType);
      } else {
        brokerRequestedDocuments.add('broker_requested');
      }
    }
  }

  const mergedAnswers: Record<string, unknown> = { ...state.answers };
  if (state.phoneVerified && mergedAnswers.verified_phone_number === undefined) {
    mergedAnswers.verified_phone_number = state.maskedPhoneNumber ?? 'verified';
  }
  if (state.acceptedConsentKeys.includes('cds_terms_consent')) {
    mergedAnswers.cds_terms_consent = true;
  }

  return {
    answers: mergedAnswers,
    presentDocuments,
    qualityIssueDocuments,
    failedExtractionDocuments,
    conflictingFieldKeys,
    brokerRequestedDocuments,
    hasAnyBrokerCorrection,
    approvedRuleFlags: new Set(state.approvedRuleFlags ?? []),
  };
}

/**
 * Deterministic SHA-256 snapshot hash for a category's authoritative field states & sources.
 * Changing a material value or supporting document invalidates ONLY the affected category.
 */
export function computeCategorySnapshotHash(params: {
  categoryKey: FieldCategory;
  fields: ResolvedFieldRequirement[];
  relevantDocumentRevisions: Record<string, number>;
}): string {
  const canonical = {
    categoryKey: params.categoryKey,
    fields: [...params.fields]
      .sort((a, b) => a.fieldKey.localeCompare(b.fieldKey))
      .map((f) => ({
        k: f.fieldKey,
        a: f.applicability,
        v: f.hasValue,
        s: f.valueState,
        p: f.provenance,
        c: f.hasConflict,
      })),
    docs: Object.keys(params.relevantDocumentRevisions)
      .sort()
      .map((docType) => ({ docType, rev: params.relevantDocumentRevisions[docType] })),
  };
  return crypto.createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex').slice(0, 24);
}

/**
 * Computes which category keys are invalidated when a specific field or document changes.
 */
export function findAffectedCategoriesForChange(params: {
  changedFieldKeys?: string[];
  changedDocumentTypes?: string[];
}): FieldCategory[] {
  const affected = new Set<FieldCategory>();
  const fieldSet = new Set(params.changedFieldKeys ?? []);
  const docSet = new Set(params.changedDocumentTypes ?? []);

  for (const field of WORKFLOW_FIELD_REGISTRY) {
    if (fieldSet.has(field.fieldKey)) {
      affected.add(field.categoryKey);
    }
    if (field.acceptedEvidenceSources.some((src) => docSet.has(src))) {
      affected.add(field.categoryKey);
    }
  }
  return [...affected];
}

export function resolveWorkflowRequirements(state: WorkflowInputState): {
  documents: ResolvedDocumentRequirement[];
  fields: ResolvedFieldRequirement[];
  categories: ResolvedCategoryState[];
  unknownRuleCount: number;
  pendingApprovalCount: number;
} {
  const condCtx = buildConditionContext(state);

  const documents: ResolvedDocumentRequirement[] = WORKFLOW_DOCUMENT_REGISTRY.map((def) => {
    const evalRes = evaluateRequirementApplicability({
      applicabilityCondition: def.applicabilityCondition,
      requiredCondition: def.requiredCondition,
      context: condCtx,
    });
    const matched = findLatestMatchingDocument(state.documents, def.documentType);
    const needsReplacement =
      Boolean(matched) &&
      (matched?.qualityState === 'needs_retake' ||
        matched?.qualityState === 'unreadable' ||
        matched?.extractionStatus === 'failed');

    return {
      documentType: def.documentType,
      displayName: def.displayName,
      description: def.description,
      category: def.category,
      applicability: evalRes.applicability,
      reason: evalRes.reason,
      acceptedFormats: [...def.acceptedFormats],
      maxFileSizeBytes: def.maxFileSizeBytes,
      uploaded: Boolean(matched),
      qualityState: matched?.qualityState ?? 'unknown',
      extractionStatus: matched?.extractionStatus ?? 'idle',
      needsReplacement,
      schemaCompatibility: def.schemaCompatibility,
      approvalRequirement: def.approvalRequirement,
      rulesVersion: def.rulesVersion,
    };
  });

  const extractedByKey = new Map(state.extractedFields.map((f) => [f.fieldKey, f]));

  const fields: ResolvedFieldRequirement[] = WORKFLOW_FIELD_REGISTRY.filter(def => state.phoneVerificationRequired !== false || def.fieldKey !== 'verified_phone_number').map((def) => {
    const evalRes = evaluateRequirementApplicability({
      applicabilityCondition: def.applicabilityCondition,
      requiredCondition: def.requiredCondition,
      context: condCtx,
    });

    const extracted = extractedByKey.get(def.fieldKey);
    const rawAnswer = state.answers[def.fieldKey];
    const hasAnswerValue = rawAnswer !== undefined && rawAnswer !== null && String(rawAnswer).trim().length > 0;

    let hasValue = hasAnswerValue || Boolean(extracted?.hasValue);
    let valueState: FieldValueState = 'missing';
    let provenance: FieldProvenanceSource | null = null;
    let hasConflict = Boolean(extracted?.hasConflict);
    let confirmed = Boolean(extracted?.confirmed);

    if (def.fieldKey === 'verified_phone_number' && state.phoneVerified) {
      hasValue = true;
      valueState = 'applicant_confirmed';
      provenance = 'verified_mobile';
      confirmed = true;
    } else if (def.fieldKey === 'cds_terms_consent' && state.acceptedConsentKeys.includes('cds_terms_consent')) {
      hasValue = true;
      valueState = 'applicant_confirmed';
      provenance = 'applicant_entered';
      confirmed = true;
    } else if (def.fieldKey === 'pep_declaration' && state.complianceAnsweredKeys.includes('pep_declaration')) {
      hasValue = true;
      valueState = 'applicant_confirmed';
      provenance = 'applicant_entered';
      confirmed = true;
    } else if (hasConflict) {
      valueState = 'conflicting';
      provenance = extracted?.provenance ?? 'applicant_entered';
      confirmed = false;
    } else if (extracted) {
      valueState = extracted.valueState;
      provenance = extracted.provenance;
      if (hasAnswerValue && valueState === 'missing') {
        valueState = 'applicant_entered' as FieldValueState;
      }
    } else if (hasAnswerValue) {
      valueState = 'suggested';
      provenance = 'applicant_entered';
    }

    if (def.baseRequirementStatus === 'required_official' && hasAnswerValue && !hasConflict && def.fieldKey !== 'pep_declaration' && def.fieldKey !== 'cds_terms_consent' && def.fieldKey !== 'verified_phone_number') {
      if (valueState === 'suggested') {
        valueState = extracted?.confirmed ? 'applicant_confirmed' : 'suggested';
      }
    }

    return {
      fieldKey: def.fieldKey,
      categoryKey: def.categoryKey,
      labels: def.labels,
      dataType: def.dataType,
      applicability: evalRes.applicability,
      reason: evalRes.reason,
      baseRequirementStatus: def.baseRequirementStatus,
      valueState,
      provenance,
      hasValue,
      hasConflict,
      confirmed,
      requiresExplicitConfirmation: def.requiresExplicitConfirmation,
      sensitivity: def.sensitivity,
      editable: def.editable,
      displayOrder: def.displayOrder,
      rulesVersion: def.rulesVersion,
    };
  });

  const confirmationByCategory = new Map(
    state.categoryConfirmations.map((c) => [c.categoryKey, c]),
  );

  const categories: ResolvedCategoryState[] = getOrderedFieldCategories().map((categoryKey) => {
    const catFields = fields.filter((f) => f.categoryKey === categoryKey);
    const requiredFields = catFields.filter((f) => f.applicability === 'required');
    const pendingRuleFields = catFields.filter((f) => f.applicability === 'requires_review');
    const missingFieldKeys = requiredFields.filter((f) => !f.hasValue).map((f) => f.fieldKey);
    const conflictingFieldKeys = catFields.filter((f) => f.hasConflict).map((f) => f.fieldKey);
    const completedFieldCount = requiredFields.filter((f) => f.hasValue && !f.hasConflict).length;

    const relevantDocRevisions: Record<string, number> = {};
    for (const field of catFields) {
      const def = WORKFLOW_FIELD_REGISTRY.find((d) => d.fieldKey === field.fieldKey);
      for (const src of def?.acceptedEvidenceSources ?? []) {
        const doc = state.documents.find((d) => d.documentType === src);
        if (doc) {
          relevantDocRevisions[src] = doc.revision;
        }
      }
    }

    const currentSnapshotHash = computeCategorySnapshotHash({
      categoryKey,
      fields: catFields,
      relevantDocumentRevisions: relevantDocRevisions,
    });

    const confirmation = confirmationByCategory.get(categoryKey);
    const wasConfirmed = confirmation?.confirmed === true;
    const hashMismatch =
      Boolean(wasConfirmed) &&
      Boolean(confirmation?.snapshotHash) &&
      confirmation?.snapshotHash !== currentSnapshotHash;
    const confirmationInvalidated = hashMismatch || (wasConfirmed && (missingFieldKeys.length > 0 || conflictingFieldKeys.length > 0));
    const confirmed = wasConfirmed && !confirmationInvalidated;

    const isComplete =
      missingFieldKeys.length === 0 &&
      conflictingFieldKeys.length === 0;

    const requiresConfirmation =
      requiredFields.length > 0 && isComplete && !confirmed;

    let categoryState: StageProgressState;
    if (conflictingFieldKeys.length > 0) {
      categoryState = 'requires_attention';
    } else if (requiredFields.length === 0 && pendingRuleFields.length > 0) {
      categoryState = 'waiting';
    } else if (isComplete && confirmed) {
      categoryState = 'completed';
    } else if (isComplete && !confirmed) {
      categoryState = 'in_progress';
    } else if (completedFieldCount > 0) {
      categoryState = 'in_progress';
    } else {
      categoryState = 'not_started';
    }

    return {
      categoryKey,
      title: CATEGORY_LABELS[categoryKey],
      requiredFieldCount: requiredFields.length,
      completedFieldCount,
      missingFieldKeys,
      conflictingFieldKeys,
      pendingRuleFieldKeys: pendingRuleFields.map((f) => f.fieldKey),
      isComplete,
      confirmed,
      confirmationInvalidated,
      currentSnapshotHash,
      confirmedAt: confirmed ? confirmation?.confirmedAt ?? null : null,
      requiresConfirmation,
      state: categoryState,
    };
  });

  const unknownRuleCount =
    documents.filter((d) => d.applicability === 'unknown').length +
    fields.filter((f) => f.applicability === 'unknown').length;

  const pendingApprovalCount =
    documents.filter((d) => d.applicability === 'requires_review').length +
    fields.filter((f) => f.applicability === 'requires_review').length;

  return {
    documents,
    fields,
    categories,
    unknownRuleCount,
    pendingApprovalCount,
  };
}
