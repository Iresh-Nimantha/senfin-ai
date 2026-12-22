import {
  listExtractionResultsForApplication,
  recordConfirmedFieldInMemory,
} from '../extraction/extraction-repository';
import { safeMaskForField } from './conflict-detector';
import type {
  CategorySnapshotRecord,
  ConflictHistoryEntry,
  FieldConflictRecord,
  ReconciliationCandidate,
  ReconciliationResult,
} from './types';
import { RECONCILIATION_RULES_VERSION } from './types';

interface AppReconciliationState {
  ownerUserId: string;
  revision: number;
  manualEntries: Record<string, string | boolean | null>;
  confirmedFields: Array<{
    fieldKey: string;
    value: string;
    confirmedAt: string;
    confirmedByUserId: string;
    revision: number;
  }>;
  resolvedConflicts: Map<string, FieldConflictRecord>;
  conflictHistory: ConflictHistoryEntry[];
  categorySnapshots: CategorySnapshotRecord[];
  lastResult: ReconciliationResult | null;
}

/**
 * Ephemeral process-local reconciliation sidecar when DB schema migrations remain unapplied.
 * Strictly owner-scoped on every read/write. Never stores raw image bytes or signed URLs.
 */
const stateByApplication = new Map<string, AppReconciliationState>();

export function getOrInitReconciliationState(
  applicationId: string,
  ownerUserId: string,
): AppReconciliationState | 'forbidden' {
  const existing = stateByApplication.get(applicationId);
  if (existing) {
    return existing.ownerUserId === ownerUserId ? existing : 'forbidden';
  }
  const created: AppReconciliationState = {
    ownerUserId,
    revision: 1,
    manualEntries: {},
    confirmedFields: [],
    resolvedConflicts: new Map(),
    conflictHistory: [],
    categorySnapshots: [],
    lastResult: null,
  };
  stateByApplication.set(applicationId, created);
  return created;
}

export function getReconciliationStateIfOwned(
  applicationId: string,
  ownerUserId: string,
): AppReconciliationState | 'not_found' | 'forbidden' {
  const existing = stateByApplication.get(applicationId);
  if (!existing) return 'not_found';
  return existing.ownerUserId === ownerUserId ? existing : 'forbidden';
}

export function collectDocumentCandidatesFromPhase11(
  applicationId: string,
  ownerUserId: string,
): ReconciliationCandidate[] {
  const results = listExtractionResultsForApplication(applicationId, ownerUserId);
  const candidates: ReconciliationCandidate[] = [];

  for (const docResult of results) {
    for (const field of docResult.fields) {
      const targetKey = field.registryFieldKey || field.fieldKey;
      for (const c of field.candidates) {
        const val = c.normalizedValue ?? c.rawValue;
        if (!val) continue;
        const origin: ReconciliationCandidate['origin'] =
          c.sourceMethod === 'groq_vision'
            ? 'vision_candidate'
            : c.sourceMethod === 'groq_text_from_ocr' || c.sourceMethod === 'groq_text_from_pdf'
              ? 'structured_ai_candidate'
              : c.sourceMethod === 'tesseract_ocr'
                ? 'ocr_candidate'
                : 'document_extracted';
        candidates.push({
          candidateId: c.candidateId,
          fieldKey: targetKey,
          value: c.rawValue,
          normalizedValue: c.normalizedValue,
          maskedValue: safeMaskForField(targetKey, val),
          origin,
          sourceLabel: `${docResult.documentType.replace(/_/g, ' ')} (${c.sourceMethod})`,
          documentId: docResult.documentId,
          documentType: docResult.documentType,
          documentVersion: docResult.documentVersion,
          sourcePage: c.sourcePage,
          extractionMethod: c.sourceMethod,
          dependencyGroup: c.dependencyGroup,
          isDerived: false,
          derivedFromFieldKey: null,
          isReferenceMatch: false,
          referenceVersion: null,
          validationStatus:
            c.validationStatus === 'pending' ? 'ambiguous' : c.validationStatus,
          uncertaintyReasons: c.uncertaintyReasons,
          observedAt: docResult.completedAt,
          ruleVersion: RECONCILIATION_RULES_VERSION,
        });
      }
    }
  }

  return candidates;
}

export function saveConfirmedDefaultToState(params: {
  state: AppReconciliationState;
  applicationId: string;
  fieldKey: string;
  value: string;
  confirmedByUserId: string;
}): void {
  const now = new Date().toISOString();
  params.state.revision += 1;
  params.state.confirmedFields = [
    ...params.state.confirmedFields.filter((f) => f.fieldKey !== params.fieldKey),
    {
      fieldKey: params.fieldKey,
      value: params.value,
      confirmedAt: now,
      confirmedByUserId: params.confirmedByUserId,
      revision: params.state.revision,
    },
  ];
  // Sync with Phase 11 in-memory confirmation guard so re-extraction protects this value too
  recordConfirmedFieldInMemory({
    applicationId: params.applicationId,
    fieldKey: params.fieldKey,
    confirmedValue: params.value,
  });
}

export function recordConflictResolutionInState(params: {
  state: AppReconciliationState;
  applicationId: string;
  updatedConflict: FieldConflictRecord;
  historyEntry: ConflictHistoryEntry;
  confirmedValueToSave: string | null;
  actorUserId: string;
}): void {
  params.state.resolvedConflicts.set(params.updatedConflict.conflictId, params.updatedConflict);
  params.state.conflictHistory.push(params.historyEntry);
  if (params.confirmedValueToSave) {
    saveConfirmedDefaultToState({
      state: params.state,
      applicationId: params.applicationId,
      fieldKey: params.updatedConflict.fieldKey,
      value: params.confirmedValueToSave,
      confirmedByUserId: params.actorUserId,
    });
  } else {
    params.state.revision = params.historyEntry.revision;
  }
}

export function resetReconciliationStoresForTests(): void {
  stateByApplication.clear();
}
