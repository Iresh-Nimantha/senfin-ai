import { getInvalidatedFieldsOnChange } from './dependency-resolver';
import { findQuestionTemplateByFieldKey } from './question-catalog';
import { getCurrentVersionStamp } from './questionnaire-versioning';
import type { AnswerValue, DraftAnswerRecord, QuestionnaireDraftState } from './types';

/**
 * Owner-scoped server-side draft store.
 * Sensitive KYC values are NEVER stored in browser localStorage.
 * Draft saves NEVER mark answers or compliance declarations as confirmed.
 */
const draftByApplication = new Map<string, QuestionnaireDraftState>();

export function getDraftForUser(
  applicationId: string,
  ownerUserId: string,
): QuestionnaireDraftState | null | 'forbidden' {
  const existing = draftByApplication.get(applicationId);
  if (!existing) return null;
  return existing.ownerUserId === ownerUserId ? existing : 'forbidden';
}

export function saveDraftEntriesForUser(params: {
  applicationId: string;
  ownerUserId: string;
  questionnaireId: string;
  currentRevision: number;
  expectedRevision: number;
  entries: Record<string, AnswerValue>;
}):
  | { ok: true; draft: QuestionnaireDraftState; rejectedKeys: string[]; invalidatedKeys: string[] }
  | { ok: false; code: 'FORBIDDEN' | 'REVISION_CONFLICT'; message: string; currentRevision: number } {
  const existing = draftByApplication.get(params.applicationId);
  if (existing && existing.ownerUserId !== params.ownerUserId) {
    return {
      ok: false,
      code: 'FORBIDDEN',
      message: 'Access denied: draft belongs to another applicant.',
      currentRevision: params.currentRevision,
    };
  }
  if (params.expectedRevision !== params.currentRevision) {
    return {
      ok: false,
      code: 'REVISION_CONFLICT',
      message: `Expected revision ${params.expectedRevision}, current revision is ${params.currentRevision}. Refresh before saving draft.`,
      currentRevision: params.currentRevision,
    };
  }

  const versionStamp = getCurrentVersionStamp(params.currentRevision);
  const now = new Date().toISOString();
  const nextEntries: Record<string, DraftAnswerRecord> = existing
    ? { ...existing.entries }
    : {};
  const rejectedKeys: string[] = [];
  const invalidatedKeys = new Set<string>();

  for (const [fieldKey, value] of Object.entries(params.entries)) {
    const template = findQuestionTemplateByFieldKey(fieldKey);
    if (!template) {
      rejectedKeys.push(fieldKey);
      continue;
    }
    // Verified phone numbers cannot be changed via draft save
    if (template.editableState === 'requires_otp_flow' || template.editableState === 'locked') {
      rejectedKeys.push(fieldKey);
      continue;
    }
    // If bank changed, invalidate any draft branch selection so cross-bank residue cannot survive
    if (existing?.entries[fieldKey] && existing.entries[fieldKey].value !== value) {
      for (const depKey of getInvalidatedFieldsOnChange(fieldKey, value)) {
        if (depKey in nextEntries) {
          delete nextEntries[depKey];
          invalidatedKeys.add(depKey);
        }
      }
    }
    nextEntries[fieldKey] = {
      fieldKey,
      value,
      savedAt: now,
      source: 'server_draft',
      questionVersion: template.questionVersion,
      applicationRevision: params.currentRevision,
      isCompliance: template.isComplianceQuestion,
    };
  }

  const draft: QuestionnaireDraftState = {
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    questionnaireId: params.questionnaireId,
    rulesVersion: versionStamp.rulesVersion,
    fieldRegistryVersion: versionStamp.fieldRegistryVersion,
    referenceDataVersion: versionStamp.referenceDataVersion,
    applicationRevision: params.currentRevision,
    savedAt: now,
    entries: nextEntries,
  };
  draftByApplication.set(params.applicationId, draft);
  return {
    ok: true,
    draft,
    rejectedKeys,
    invalidatedKeys: [...invalidatedKeys],
  };
}

export function clearConfirmedDraftKeys(
  applicationId: string,
  ownerUserId: string,
  fieldKeys: readonly string[],
): void {
  const existing = draftByApplication.get(applicationId);
  if (!existing || existing.ownerUserId !== ownerUserId) return;
  for (const key of fieldKeys) {
    delete existing.entries[key];
  }
}

export function resetDraftStoreForTests(): void {
  draftByApplication.clear();
}
