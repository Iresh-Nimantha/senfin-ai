import {
  FIELD_REGISTRY_VERSION,
  QUESTIONNAIRE_RULES_VERSION,
  QUESTIONNAIRE_SCHEMA_VERSION,
} from './types';
import { BANK_REFERENCE_REGISTRY_VERSION } from '../reconciliation/bank-reference-service';

export interface QuestionnaireVersionStamp {
  rulesVersion: string;
  fieldRegistryVersion: string;
  questionnaireVersion: string;
  referenceDataVersion: string;
  applicationRevision: number;
}

export interface StalenessEvaluation {
  isStale: boolean;
  reasons: string[];
}

export function getCurrentVersionStamp(applicationRevision: number): QuestionnaireVersionStamp {
  return {
    rulesVersion: QUESTIONNAIRE_RULES_VERSION,
    fieldRegistryVersion: FIELD_REGISTRY_VERSION,
    questionnaireVersion: QUESTIONNAIRE_SCHEMA_VERSION,
    referenceDataVersion: BANK_REFERENCE_REGISTRY_VERSION,
    applicationRevision,
  };
}

export function detectQuestionnaireStaleness(
  saved: Partial<QuestionnaireVersionStamp>,
  current: QuestionnaireVersionStamp,
): StalenessEvaluation {
  const reasons: string[] = [];

  if (saved.rulesVersion && saved.rulesVersion !== current.rulesVersion) {
    reasons.push(
      `Registration rules updated from ${saved.rulesVersion} to ${current.rulesVersion}.`,
    );
  }
  if (saved.fieldRegistryVersion && saved.fieldRegistryVersion !== current.fieldRegistryVersion) {
    reasons.push(
      `Field registry updated from ${saved.fieldRegistryVersion} to ${current.fieldRegistryVersion}.`,
    );
  }
  if (
    saved.referenceDataVersion &&
    saved.referenceDataVersion !== current.referenceDataVersion
  ) {
    reasons.push(
      `Reference directory updated from ${saved.referenceDataVersion} to ${current.referenceDataVersion}.`,
    );
  }
  if (
    typeof saved.applicationRevision === 'number' &&
    saved.applicationRevision !== current.applicationRevision
  ) {
    reasons.push(
      `Application revision changed from ${saved.applicationRevision} to ${current.applicationRevision}.`,
    );
  }

  return {
    isStale: reasons.length > 0,
    reasons,
  };
}
