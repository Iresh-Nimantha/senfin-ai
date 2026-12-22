import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import { runReconciliationEngine } from '../reconciliation/reconciliation-service';
import {
  collectDocumentCandidatesFromPhase11,
  getOrInitReconciliationState,
} from '../reconciliation/repository';
import { buildCategoryCollectionStatuses } from './category-collection-service';
import { getDraftForUser } from './draft-service';
import { resolveMissingInformation } from './missing-information-resolver';
import { generateAdaptiveQuestionnaire } from './questionnaire-generator';
import type {
  AnswerValue,
  CategoryCollectionStatus,
  QuestionnaireDefinition,
  QuestionnaireDraftState,
} from './types';

export interface QuestionnaireBundle {
  definition: QuestionnaireDefinition;
  categories: CategoryCollectionStatus[];
  draft: QuestionnaireDraftState | null;
  revision: number;
  existingValues: Record<string, AnswerValue | undefined>;
  confirmedFieldKeys: Set<string>;
}

/**
 * Authoritative server facade unifying Phase 11 extraction candidates,
 * Phase 12 reconciliation/smart defaults, Phase 13 drafts, and deterministic
 * adaptive questionnaire generation.
 */
export function buildAuthoritativeQuestionnaireForUser(params: {
  applicationId: string;
  userId: string;
  email?: string | null;
  emailVerified?: boolean;
  displayName?: string | null;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  categoryKey?: FieldCategory | 'all_active';
  language?: SupportedLocale;
  includeConfirmed?: boolean;
  maxGroupSize?: number;
  brokerCorrectionFieldKeys?: readonly string[];
  missingDocumentFieldKeys?: readonly string[];
}): QuestionnaireBundle | 'forbidden' {
  const recState = getOrInitReconciliationState(params.applicationId, params.userId);
  if (recState === 'forbidden') return 'forbidden';

  const draftOutcome = getDraftForUser(params.applicationId, params.userId);
  if (draftOutcome === 'forbidden') return 'forbidden';

  const docCandidates = collectDocumentCandidatesFromPhase11(
    params.applicationId,
    params.userId,
  );

  const reconciliation = runReconciliationEngine({
    applicationId: params.applicationId,
    ownerUserId: params.userId,
    applicationRevision: recState.revision,
    isApplicationEditable: true,
    authenticatedAccount: {
      email: params.email ?? null,
      displayName: params.displayName ?? null,
      googleProfileName: params.displayName ?? null,
    },
    verifiedContact: {
      phoneVerified: Boolean(params.phoneVerified),
      phoneNumber: params.phoneNumber ?? null,
    },
    manualEntries: recState.manualEntries,
    confirmedFields: recState.confirmedFields,
    documentCandidates: docCandidates,
    existingCategorySnapshots: recState.categorySnapshots,
  });

  const fullDefinition = generateAdaptiveQuestionnaire({
    applicationId: params.applicationId,
    categoryKey: 'all_active',
    language: params.language ?? 'en',
    includeConfirmed: true,
    maxGroupSize: params.maxGroupSize,
    reconciliation,
    draftEntries: draftOutcome?.entries,
    savedVersionStamp: draftOutcome
      ? {
          rulesVersion: draftOutcome.rulesVersion,
          fieldRegistryVersion: draftOutcome.fieldRegistryVersion,
          referenceDataVersion: draftOutcome.referenceDataVersion,
          applicationRevision: draftOutcome.applicationRevision,
        }
      : undefined,
    verifiedPhoneNumber: params.phoneVerified ? params.phoneNumber ?? null : null,
    authenticatedEmail: params.email ?? null,
    authenticatedEmailVerified: Boolean(params.email && params.emailVerified),
    brokerCorrectionFieldKeys: params.brokerCorrectionFieldKeys,
    missingDocumentFieldKeys: params.missingDocumentFieldKeys,
  });

  const definition =
    params.categoryKey && params.categoryKey !== 'all_active'
      ? generateAdaptiveQuestionnaire({
          applicationId: params.applicationId,
          categoryKey: params.categoryKey,
          language: params.language ?? 'en',
          includeConfirmed: params.includeConfirmed ?? true,
          maxGroupSize: params.maxGroupSize,
          reconciliation,
          draftEntries: draftOutcome?.entries,
          savedVersionStamp: draftOutcome
            ? {
                rulesVersion: draftOutcome.rulesVersion,
                fieldRegistryVersion: draftOutcome.fieldRegistryVersion,
                referenceDataVersion: draftOutcome.referenceDataVersion,
                applicationRevision: draftOutcome.applicationRevision,
              }
            : undefined,
          verifiedPhoneNumber: params.phoneVerified ? params.phoneNumber ?? null : null,
          authenticatedEmail: params.email ?? null,
          authenticatedEmailVerified: Boolean(params.email && params.emailVerified),
          brokerCorrectionFieldKeys: params.brokerCorrectionFieldKeys,
          missingDocumentFieldKeys: params.missingDocumentFieldKeys,
        })
      : {
          ...fullDefinition,
          questions: params.includeConfirmed === false
            ? fullDefinition.questions.filter((q) => q.selectionReason !== 'already_confirmed')
            : fullDefinition.questions,
        };

  const categories = buildCategoryCollectionStatuses({
    allQuestions: fullDefinition.questions,
    invalidatedCategories: new Set(
      reconciliation.categoryInvalidations.filter((c) => c.invalidated).map((c) => c.categoryKey),
    ),
  });

  const existingValues: Record<string, AnswerValue | undefined> = {};
  const confirmedFieldKeys = new Set<string>();
  for (const field of reconciliation.fields) {
    if (field.value !== null && field.value !== undefined) {
      existingValues[field.fieldKey] = field.value;
    }
    if (field.isConfirmed) {
      confirmedFieldKeys.add(field.fieldKey);
    }
  }
  for (const [k, v] of Object.entries(recState.manualEntries)) {
    if (v !== undefined) existingValues[k] = v;
  }
  if (draftOutcome) {
    for (const [k, entry] of Object.entries(draftOutcome.entries)) {
      existingValues[k] = entry.value;
    }
  }

  return {
    definition,
    categories,
    draft: draftOutcome,
    revision: recState.revision,
    existingValues,
    confirmedFieldKeys,
  };
}

export { resolveMissingInformation };
