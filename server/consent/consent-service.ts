import crypto from 'node:crypto';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import { evaluateConsentRequirements } from './consent-policy';
import { CONSENT_LEGAL_APPROVAL_NOTE, CONSENT_REGISTRY, getConsentDefinitionByKey } from './consent-registry';
import {
  getConsentByIdempotencyKey,
  getPreparedConsentAction,
  invalidateConsentRecordsByKeys,
  listConsentHistoryForApplication,
  listLatestConsentRecordsForApplication,
  markPreparedConsentConsumed,
  saveConsentRecord,
  savePreparedConsentAction,
} from './consent-repository';
import { buildConsentBundleSnapshot } from './consent-snapshot';
import {
  CONSENT_REGISTRY_VERSION,
  type ConsentAcceptanceRecord,
  type ConsentDefinition,
  type EvaluatedConsentRequirement,
  type PreparedConsentAction,
} from './types';

const PREPARATION_TTL_MS = 15 * 60 * 1000;

export function getConsentStatusSummary(params: {
  applicationId: string;
  ownerUserId: string;
  fieldValues: Record<string, string | boolean | null | undefined>;
  currentApplicationSnapshotHash: string | null;
  liveProductionMode?: boolean;
  registry?: readonly ConsentDefinition[];
}): {
  registryVersion: string;
  requirements: EvaluatedConsentRequirement[];
  history: ConsentAcceptanceRecord[];
  bundleHash: string;
  allMandatorySatisfied: boolean;
  hasPendingLegalApprovals: boolean;
  legalApprovalNote: typeof CONSENT_LEGAL_APPROVAL_NOTE;
} {
  const latest = listLatestConsentRecordsForApplication(params.applicationId, params.ownerUserId);
  const history = listConsentHistoryForApplication(params.applicationId, params.ownerUserId);
  const requirements = evaluateConsentRequirements({
    fieldValues: params.fieldValues,
    records: latest,
    currentApplicationSnapshotHash: params.currentApplicationSnapshotHash,
    liveProductionMode: params.liveProductionMode,
    registry: params.registry,
  });
  const bundle = buildConsentBundleSnapshot(latest);
  const allMandatorySatisfied = requirements.every(
    (req) => !req.isApplicable || req.effectiveMandatoryState === 'optional' || req.isSatisfied,
  );
  const hasPendingLegalApprovals = requirements.some(
    (req) =>
      req.isApplicable &&
      (req.effectiveMandatoryState === 'mandatory' ||
        req.effectiveMandatoryState === 'conditional') &&
      !req.isLegalTextApproved,
  );

  return {
    registryVersion: CONSENT_REGISTRY_VERSION,
    requirements,
    history,
    bundleHash: bundle.bundleHash,
    allMandatorySatisfied,
    hasPendingLegalApprovals,
    legalApprovalNote: CONSENT_LEGAL_APPROVAL_NOTE,
  };
}

export function prepareConsentAcceptance(params: {
  applicationId: string;
  ownerUserId: string;
  consentKey: string;
  language: SupportedLocale;
  expectedRevision: number;
  applicationSnapshotHash: string;
  idempotencyKey: string;
  nowMs?: number;
  registry?: readonly ConsentDefinition[];
}):
  | { ok: true; prepared: PreparedConsentAction; definition: ConsentDefinition }
  | { ok: false; code: 'UNKNOWN_CONSENT' | 'UNSUPPORTED_LOCALE'; message: string } {
  const def = getConsentDefinitionByKey(params.consentKey, params.registry ?? CONSENT_REGISTRY);
  if (!def) {
    return { ok: false, code: 'UNKNOWN_CONSENT', message: 'Agreement key is not in the registry.' };
  }
  if (!def.supportedLanguages.includes(params.language)) {
    return { ok: false, code: 'UNSUPPORTED_LOCALE', message: 'Agreement locale is not available.' };
  }
  const now = params.nowMs ?? Date.now();
  const prepared: PreparedConsentAction = {
    preparationId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    consentKey: def.consentKey,
    textVersion: def.textVersion,
    contentHash: def.contentHash,
    language: params.language,
    applicationSnapshotHash: params.applicationSnapshotHash,
    expectedRevision: params.expectedRevision,
    idempotencyKey: params.idempotencyKey,
    expiresAt: new Date(now + PREPARATION_TTL_MS).toISOString(),
    createdAt: new Date(now).toISOString(),
    consumedAt: null,
  };
  savePreparedConsentAction(prepared);
  return { ok: true, prepared, definition: def };
}

export function confirmConsentAcceptance(params: {
  applicationId: string;
  ownerUserId: string;
  preparationId: string;
  consentKey: string;
  accepted: boolean;
  explicitConfirmation: boolean;
  textVersion: string;
  contentHash: string;
  language: SupportedLocale;
  expectedRevision: number;
  applicationSnapshotHash: string;
  idempotencyKey: string;
  currentApplicationRevision: number;
  nowMs?: number;
  registry?: readonly ConsentDefinition[];
}):
  | { ok: true; record: ConsentAcceptanceRecord; idempotentReplay: boolean }
  | {
      ok: false;
      code:
        | 'FORBIDDEN'
        | 'EXPLICIT_CONFIRMATION_REQUIRED'
        | 'PREPARATION_NOT_FOUND'
        | 'PREPARATION_EXPIRED'
        | 'STALE_REVISION'
        | 'AGREEMENT_MISMATCH'
        | 'IDEMPOTENCY_CONFLICT'
        | 'MANDATORY_DECLINE_FORBIDDEN'
        | 'UNKNOWN_CONSENT';
      message: string;
    } {
  if (!params.explicitConfirmation) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      message: 'Explicit applicant action is required to record consent.',
    };
  }

  const def = getConsentDefinitionByKey(params.consentKey, params.registry ?? CONSENT_REGISTRY);
  if (!def) {
    return { ok: false, code: 'UNKNOWN_CONSENT', message: 'Agreement key not found.' };
  }

  if (
    (def.mandatoryState === 'mandatory' || def.mandatoryState === 'conditional') &&
    !params.accepted
  ) {
    return {
      ok: false,
      code: 'MANDATORY_DECLINE_FORBIDDEN',
      message: 'Mandatory registration agreements cannot be recorded as declined.',
    };
  }

  const replay = getConsentByIdempotencyKey(
    params.ownerUserId,
    params.applicationId,
    params.idempotencyKey,
  );
  if (replay) {
    if (
      replay.consentKey !== params.consentKey ||
      replay.accepted !== params.accepted ||
      replay.contentHash !== params.contentHash ||
      replay.textVersion !== params.textVersion
    ) {
      return {
        ok: false,
        code: 'IDEMPOTENCY_CONFLICT',
        message: 'Idempotency key already used with different consent parameters.',
      };
    }
    return { ok: true, record: replay, idempotentReplay: true };
  }

  const prep = getPreparedConsentAction(params.preparationId);
  if (!prep) {
    return {
      ok: false,
      code: 'PREPARATION_NOT_FOUND',
      message: 'Prepared consent action does not exist.',
    };
  }
  if (prep.ownerUserId !== params.ownerUserId || prep.applicationId !== params.applicationId) {
    return { ok: false, code: 'FORBIDDEN', message: 'Cross-user consent confirmation denied.' };
  }
  const now = params.nowMs ?? Date.now();
  if (now > Date.parse(prep.expiresAt)) {
    return {
      ok: false,
      code: 'PREPARATION_EXPIRED',
      message: 'Prepared consent action has expired. Please review and try again.',
    };
  }
  if (
    prep.expectedRevision !== params.expectedRevision ||
    params.expectedRevision !== params.currentApplicationRevision
  ) {
    return {
      ok: false,
      code: 'STALE_REVISION',
      message: 'Application revision changed before consent was confirmed.',
    };
  }
  if (
    prep.consentKey !== params.consentKey ||
    prep.textVersion !== params.textVersion ||
    prep.contentHash !== params.contentHash ||
    prep.contentHash !== def.contentHash ||
    prep.textVersion !== def.textVersion
  ) {
    return {
      ok: false,
      code: 'AGREEMENT_MISMATCH',
      message: 'Agreement version or content hash does not match the prepared approved version.',
    };
  }
  if (prep.applicationSnapshotHash !== params.applicationSnapshotHash) {
    return {
      ok: false,
      code: 'AGREEMENT_MISMATCH',
      message: 'Application snapshot changed after consent preparation.',
    };
  }

  const record: ConsentAcceptanceRecord = {
    recordId: crypto.randomUUID(),
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    consentKey: def.consentKey,
    accepted: params.accepted,
    textVersion: def.textVersion,
    language: params.language,
    contentHash: def.contentHash,
    applicationSnapshotHash: def.boundToApplicationSnapshot
      ? params.applicationSnapshotHash
      : null,
    applicationRevision: params.currentApplicationRevision,
    acceptedAt: new Date(now).toISOString(),
    acceptanceMethod: def.acceptanceMethod,
    status: 'active',
    invalidationReason: null,
    invalidatedAt: null,
  };

  saveConsentRecord(record, params.idempotencyKey);
  markPreparedConsentConsumed(prep.preparationId, record.acceptedAt);
  return { ok: true, record, idempotentReplay: false };
}

/**
 * Invalidates ONLY submission-bound consents when material application content changes.
 * Unrelated optional agreements (e.g., marketing updates) remain preserved.
 */
export function invalidateSubmissionBoundConsents(params: {
  applicationId: string;
  ownerUserId: string;
  reason: string;
  registry?: readonly ConsentDefinition[];
}): string[] {
  const registry = params.registry ?? CONSENT_REGISTRY;
  const boundKeys = registry
    .filter((d) => d.boundToApplicationSnapshot)
    .map((d) => d.consentKey);
  return invalidateConsentRecordsByKeys({
    applicationId: params.applicationId,
    ownerUserId: params.ownerUserId,
    consentKeys: boundKeys,
    reason: params.reason,
    nowIso: new Date().toISOString(),
  });
}
