import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import { listApprovedBanks } from '../reconciliation/bank-reference-service';
import { listBranchesForBank } from '../reconciliation/branch-reference-service';
import { safeMaskForField } from '../reconciliation/conflict-detector';
import { getPlainOriginLabel } from '../reconciliation/field-provenance-service';
import { isSmartDefaultProhibited } from '../reconciliation/smart-defaults-engine';
import type { ReconciliationResult } from '../reconciliation/types';
import { extractConditionFieldRefs } from './conditional-visibility-engine';
import {
  analyzeDependencyGraph,
  QUESTION_DEPENDENCY_EDGES,
} from './dependency-resolver';
import { buildQuestionnaireGroups } from './form-schema-builder';
import { QUESTIONNAIRE_FIELD_TEMPLATES } from './question-catalog';
import { evaluateQuestionSelection } from './question-selection-engine';
import { calculateQuestionnaireCompletion } from './questionnaire-progress';
import {
  detectQuestionnaireStaleness,
  getCurrentVersionStamp,
} from './questionnaire-versioning';
import type {
  AnswerValue,
  DraftAnswerRecord,
  LocalizedCopy,
  QuestionOption,
  QuestionnaireAction,
  QuestionnaireDefinition,
  QuestionnaireQuestion,
} from './types';

export interface GenerateQuestionnaireInput {
  applicationId: string;
  categoryKey?: FieldCategory | 'all_active';
  language?: SupportedLocale;
  includeConfirmed?: boolean;
  maxGroupSize?: number;
  reconciliation: ReconciliationResult;
  draftEntries?: Readonly<Record<string, DraftAnswerRecord>>;
  savedVersionStamp?: {
    rulesVersion?: string;
    fieldRegistryVersion?: string;
    referenceDataVersion?: string;
    applicationRevision?: number;
  };
  verifiedPhoneNumber?: string | null;
  authenticatedEmail?: string | null;
  authenticatedEmailVerified?: boolean;
  brokerCorrectionFieldKeys?: readonly string[];
  missingDocumentFieldKeys?: readonly string[];
}

const DEFAULT_TITLE: LocalizedCopy = {
  en: 'Adaptive CDS registration questionnaire',
  si: 'අනුවර්තී CDS ලියාපදිංචි ප්‍රශ්නාවලිය',
  ta: 'தகவமைப்பு CDS பதிவு கேள்வித்தாள்',
};

const DEFAULT_DESCRIPTION: LocalizedCopy = {
  en: 'Generated from your actual application state. Confirmed values are skipped, supported suggestions show their source, and legal declarations are never pre-selected.',
  si: 'ඔබගේ වත්මන් අයදුම්පත් තත්ත්වයෙන් ජනනය කරන ලදී. තහවුරු කළ අගයන් මඟ හරින අතර නීතිමය ප්‍රකාශ පෙර-තෝරා නොමැත.',
  ta: 'உங்கள் தற்போதைய விண்ணப்ப நிலையிலிருந்து உருவாக்கப்பட்டது. உறுதிப்படுத்தப்பட்டவை தவிர்க்கப்படும்; சட்ட அறிவிப்புகள் முன்கூட்டியே தேர்ந்தெடுக்கப்படாது.',
};

/**
 * Generates an authoritative, typed, versioned QuestionnaireDefinition
 * strictly from server application state and Phase 12 reconciliation results.
 */
export function generateAdaptiveQuestionnaire(
  input: GenerateQuestionnaireInput,
): QuestionnaireDefinition {
  const language: SupportedLocale = input.language ?? 'en';
  const categoryFilter = input.categoryKey ?? 'all_active';
  const versionStamp = getCurrentVersionStamp(input.reconciliation.applicationRevision);
  const staleness = input.savedVersionStamp
    ? detectQuestionnaireStaleness(input.savedVersionStamp, versionStamp)
    : { isStale: false, reasons: [] };

  const draftEntries = input.draftEntries ?? {};
  const reconciledByKey = new Map(input.reconciliation.fields.map((f) => [f.fieldKey, f]));
  const defaultsByKey = new Map(input.reconciliation.suggestedDefaults.map((d) => [d.fieldKey, d]));
  const brokerCorrections = new Set(input.brokerCorrectionFieldKeys ?? []);
  const missingDocFields = new Set(input.missingDocumentFieldKeys ?? []);

  // Build unified value snapshot for deterministic condition evaluation
  const effectiveValues: Record<string, AnswerValue | undefined> = {};
  for (const field of input.reconciliation.fields) {
    if (field.value !== null && field.value !== undefined && field.value !== '') {
      effectiveValues[field.fieldKey] = field.value;
    }
  }
  for (const def of input.reconciliation.suggestedDefaults) {
    if (
      !isSmartDefaultProhibited(def.fieldKey) &&
      effectiveValues[def.fieldKey] === undefined
    ) {
      effectiveValues[def.fieldKey] = def.suggestedValue;
    }
  }
  for (const [key, entry] of Object.entries(draftEntries)) {
    if (entry.value !== undefined) {
      effectiveValues[key] = entry.value;
    }
  }
  if (input.verifiedPhoneNumber && !effectiveValues.verified_phone_number) {
    effectiveValues.verified_phone_number = input.verifiedPhoneNumber;
  }
  if (input.authenticatedEmail && !effectiveValues.email_address) {
    effectiveValues.email_address = input.authenticatedEmail;
  }

  // Never pre-select compliance/consent/TIN defaults
  for (const template of QUESTIONNAIRE_FIELD_TEMPLATES) {
    if (template.fieldKey === 'verified_phone_number' && input.authenticatedEmailVerified) continue;
    if (template.isComplianceQuestion && !reconciledByKey.get(template.fieldKey)?.isConfirmed) {
      const draftVal = draftEntries[template.fieldKey]?.value;
      effectiveValues[template.fieldKey] = draftVal !== undefined ? draftVal : undefined;
    }
  }

  const selectedBank =
    typeof effectiveValues.bank_name === 'string' ? effectiveValues.bank_name : '';

  const allEvaluatedQuestions: QuestionnaireQuestion[] = [];
  for (const template of QUESTIONNAIRE_FIELD_TEMPLATES) {
    if (template.fieldKey === 'verified_phone_number' && input.authenticatedEmailVerified) continue;
    const recField = reconciledByKey.get(template.fieldKey);
    const smartDef = isSmartDefaultProhibited(template.fieldKey)
      ? undefined
      : defaultsByKey.get(template.fieldKey);
    const draftEntry = draftEntries[template.fieldKey];

    // Determine confirmed vs suggested state (server-verified Google email counts as confirmed)
    const isVerifiedAccountEmail =
      template.fieldKey === 'email_address' &&
      Boolean(input.authenticatedEmail && input.authenticatedEmailVerified);
    const isConfirmed = Boolean(recField?.isConfirmed || isVerifiedAccountEmail);
    const hasSuggestedDefault = Boolean(smartDef && !isConfirmed);
    const hasDraftValue = Boolean(draftEntry && draftEntry.value !== null && draftEntry.value !== '');

    const selection = evaluateQuestionSelection({
      template,
      effectiveValues,
      reconciledField: recField,
      hasConfirmedValue: isConfirmed,
      hasSuggestedDefault,
      hasDraftValue,
      hasBrokerCorrectionRequest: brokerCorrections.has(template.fieldKey),
      missingRequiredDocument: missingDocFields.has(template.fieldKey),
    });

    // Dynamic reference-backed options for bank / branch selectors (zero fabrication)
    let allowedOptions: QuestionOption[] = [...template.allowedOptions];
    let approvalNotice = template.approvalNotice;
    if (template.optionSource === 'bank_reference_registry') {
      const bankList = listApprovedBanks();
      if (bankList.approvalStatus === 'approved_loaded') {
        allowedOptions = bankList.banks.map((b) => ({
          value: b.officialName,
          label: { en: b.officialName, si: b.officialName, ta: b.officialName },
          approvalStatus: 'reference_registry',
        }));
        approvalNotice = undefined;
      }
    } else if (template.optionSource === 'branch_reference_registry' && selectedBank) {
      const branchList = listBranchesForBank(selectedBank);
      if (branchList.approvalStatus === 'approved_loaded') {
        allowedOptions = branchList.branches.map((br) => ({
          value: br.officialName,
          label: { en: br.officialName, si: br.officialName, ta: br.officialName },
          approvalStatus: 'reference_registry',
        }));
      }
    }

    // Build source reference & safe suggested value (never pre-fill compliance declarations!)
    let suggestedValue: AnswerValue = null;
    let maskedSuggestedValue: string | null = null;
    let sourceReference: QuestionnaireQuestion['sourceReference'] = null;

    if (!template.isComplianceQuestion) {
      if (recField?.isConfirmed && recField.value) {
        suggestedValue = recField.value;
        maskedSuggestedValue = recField.maskedValue;
        sourceReference = {
          origin: recField.origin ?? 'applicant_confirmed',
          label: getPlainOriginLabel(recField.origin ?? 'applicant_confirmed', null, template.fieldKey),
          documentId: recField.provenance?.sourceDocumentId ?? null,
          documentType: recField.provenance?.sourceDocumentType ?? null,
          documentVersion: recField.provenance?.sourceDocumentVersion ?? null,
          sourcePage: recField.provenance?.sourcePage ?? null,
          derivationRule: recField.provenance?.derivationRule ?? null,
          referenceRegistryVersion: recField.provenance?.referenceRegistryVersion ?? null,
          isConfirmed: true,
        };
      } else if (smartDef) {
        suggestedValue = smartDef.suggestedValue;
        maskedSuggestedValue = smartDef.maskedValue;
        sourceReference = {
          origin: smartDef.origin,
          label: smartDef.originLabel,
          isConfirmed: false,
          isUncertain: smartDef.isUncertain,
        };
      } else if (recField?.value && recField.origin) {
        suggestedValue = recField.value;
        maskedSuggestedValue = recField.maskedValue;
        sourceReference = {
          origin: recField.origin,
          label: recField.applicantPlainOriginLabel,
          documentId: recField.provenance?.sourceDocumentId ?? null,
          documentType: recField.provenance?.sourceDocumentType ?? null,
          isConfirmed: false,
        };
      } else if (template.fieldKey === 'verified_phone_number' && input.verifiedPhoneNumber) {
        suggestedValue = input.verifiedPhoneNumber;
        maskedSuggestedValue = safeMaskForField('verified_phone_number', input.verifiedPhoneNumber);
        sourceReference = {
          origin: 'verified_contact',
          label: getPlainOriginLabel('verified_contact'),
          isConfirmed: true,
        };
      } else if (template.fieldKey === 'email_address' && input.authenticatedEmail) {
        suggestedValue = input.authenticatedEmail;
        maskedSuggestedValue = input.authenticatedEmail;
        sourceReference = {
          origin: 'authenticated_account',
          label: getPlainOriginLabel('authenticated_account'),
          isConfirmed: Boolean(input.authenticatedEmailVerified),
        };
      }
    }

    const currentValue: AnswerValue =
      draftEntry !== undefined
        ? draftEntry.value
        : isConfirmed && recField?.value
          ? recField.value
          : template.isComplianceQuestion
            ? null
            : suggestedValue;

    const depRefs = new Set<string>(extractConditionFieldRefs(template.visibilityConditions));
    if (template.validationRules.parentFieldKey) {
      depRefs.add(template.validationRules.parentFieldKey);
    }

    const validationErrors: LocalizedCopy[] = (recField?.validationIssues ?? []).map((msg) => ({
      en: msg,
      si: msg,
      ta: msg,
    }));

    allEvaluatedQuestions.push({
      questionId: template.questionId,
      fieldKey: template.fieldKey,
      categoryKey: template.categoryKey,
      groupKey: template.groupKey,
      label: template.label,
      description: template.description,
      helpText: template.helpText,
      placeholder: template.placeholder,
      inputType: template.inputType,
      dataType: template.dataType,
      requiredState: template.requiredState,
      applicabilityState: selection.applicabilityState,
      selectionReason: selection.selectionReason,
      reconciliationStatus: recField?.status ?? (isConfirmed ? 'applicant_confirmed' : 'missing'),
      suggestedValue,
      maskedSuggestedValue,
      currentValue,
      sourceReference,
      validationRules: template.validationRules,
      allowedOptions,
      optionSource: template.optionSource,
      visibilityConditions: template.visibilityConditions,
      dependencyFields: [...depRefs],
      confirmationRequired: template.confirmationRequired,
      allowAutoConfirm: false,
      isComplianceQuestion: template.isComplianceQuestion,
      questionVersion: template.questionVersion,
      legalTextLocked: template.legalTextLocked,
      sensitivityClassification: template.sensitivityClassification,
      editableState: template.editableState,
      displayOrder: template.displayOrder,
      hasConflict: Boolean(recField?.hasConflict),
      conflictIds: recField?.conflictIds ?? [],
      validationErrors,
      requiresDocumentReplacement: missingDocFields.has(template.fieldKey),
      approvalNotice,
    });
  }

  const categoryScoped =
    categoryFilter === 'all_active'
      ? allEvaluatedQuestions
      : allEvaluatedQuestions.filter((q) => q.categoryKey === categoryFilter);

  const visibleQuestions = input.includeConfirmed
    ? categoryScoped
    : categoryScoped.filter((q) => q.selectionReason !== 'already_confirmed');

  const completionRequirements = calculateQuestionnaireCompletion(categoryScoped);
  const graphAnalysis = analyzeDependencyGraph(QUESTION_DEPENDENCY_EDGES);
  const groups = buildQuestionnaireGroups(visibleQuestions, input.maxGroupSize ?? 6);

  const availableActions: QuestionnaireAction[] = ['save_draft', 'prepare_answers', 'resume_later'];
  if (completionRequirements.blockingConflictCount > 0) {
    availableActions.push('resolve_conflict');
  }
  if (completionRequirements.suggestedAwaitingConfirmation > 0) {
    availableActions.push('confirm_answers');
  }
  if (completionRequirements.requiresStaffReviewCount > 0) {
    availableActions.push('request_staff_review');
  }
  if (categoryFilter !== 'all_active') {
    availableActions.push('review_category');
  }

  const questionnaireId = `qn-${crypto
    .createHash('sha256')
    .update(`${input.applicationId}:${categoryFilter}:${versionStamp.rulesVersion}:r${versionStamp.applicationRevision}`)
    .digest('hex')
    .slice(0, 12)}`;

  return {
    questionnaireId,
    applicationId: input.applicationId,
    categoryKey: categoryFilter,
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    language,
    rulesVersion: versionStamp.rulesVersion,
    fieldRegistryVersion: versionStamp.fieldRegistryVersion,
    questionnaireVersion: versionStamp.questionnaireVersion,
    referenceDataVersion: versionStamp.referenceDataVersion,
    applicationRevision: versionStamp.applicationRevision,
    isStale: staleness.isStale,
    stalenessReasons: staleness.reasons,
    questions: visibleQuestions,
    groups,
    dependencies: [...QUESTION_DEPENDENCY_EDGES],
    circularDependencyErrors: graphAnalysis.cycles,
    completionRequirements,
    availableActions,
    createdAt: new Date().toISOString(),
  };
}
