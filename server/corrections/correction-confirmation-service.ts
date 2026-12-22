import crypto from 'node:crypto';
import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import { CONSENT_REGISTRY } from '../consent/consent-registry';
import type { SubmissionRecord } from '../submission/types';
import { authorizeApplicantCorrectionAccess } from './correction-authorization';
import { recordCorrectionEventAndNotify } from './correction-event-service';
import { evaluateItemApplicantCompletion, updateCorrectionItemStatus } from './correction-item-service';
import { listCorrectionRequestsForApp } from './correction-repository';
import { bumpWorkingRevision, ensureWorkingRevision } from './correction-working-revision';
import type {
  CorrectionConsentEvaluation,
  CorrectionWorkingRevisionRecord,
} from './types';

function computeCategoryWorkingHash(params: {
  categoryKey: FieldCategory;
  effectiveValues: Record<string, string | boolean | null | undefined>;
  replacementVersions: Record<string, number>;
  rulesVersion: string;
}): string {
  const canonical = JSON.stringify({
    categoryKey: params.categoryKey,
    rulesVersion: params.rulesVersion,
    values: Object.keys(params.effectiveValues)
      .sort()
      .reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = params.effectiveValues[k] ?? null;
        return acc;
      }, {}),
    replacementVersions: params.replacementVersions,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * Reconfirms ONLY an affected category snapshot inside the working revision.
 * Preserves all unrelated confirmations from the original submission intact.
 */
export function reconfirmCorrectionCategory(params: {
  authenticatedUserId: string;
  applicationId: string;
  applicationOwnerUserId: string;
  originalSubmission: SubmissionRecord;
  categoryKey: FieldCategory;
  expectedWorkingRevision: number;
  explicitConfirmation: boolean;
  rulesVersion?: string;
  nowIso?: string;
}):
  | { ok: true; workingRevision: CorrectionWorkingRevisionRecord; snapshotHash: string }
  | { ok: false; code: string; message: string } {
  const auth = authorizeApplicantCorrectionAccess({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.applicationOwnerUserId,
  });
  if (!auth.allowed) return { ok: false, code: auth.code, message: auth.message };
  if (!params.explicitConfirmation) {
    return {
      ok: false,
      code: 'EXPLICIT_CONFIRMATION_REQUIRED',
      message: 'Explicit applicant action is required to reconfirm the category.',
    };
  }

  const requests = listCorrectionRequestsForApp(params.applicationId, params.authenticatedUserId);
  const rev = ensureWorkingRevision({
    applicationId: params.applicationId,
    ownerUserId: params.authenticatedUserId,
    originalSubmissionId: params.originalSubmission.submissionId,
    requests,
    nowIso: params.nowIso,
  });
  if (rev.workingRevisionNumber !== params.expectedWorkingRevision) {
    return {
      ok: false,
      code: 'STALE_WORKING_REVISION',
      message: 'Working revision changed before category reconfirmation.',
    };
  }

  const originalValues: Record<string, string | boolean | null | undefined> = {};
  for (const [fk, entry] of Object.entries(params.originalSubmission.snapshot.confirmedAnswers)) {
    if (entry.categoryKey === params.categoryKey) {
      originalValues[fk] = entry.value;
    }
  }
  const mergedValues: Record<string, string | boolean | null | undefined> = { ...originalValues };
  for (const [fk, v] of Object.entries(rev.proposedFieldValues)) {
    mergedValues[fk] = v;
  }

  const docVersions: Record<string, number> = {};
  for (const [dt, list] of Object.entries(rev.replacementDocuments)) {
    const active = list.find((d) => d.isActive);
    if (active) docVersions[dt] = active.version;
  }

  const rulesVersion = params.rulesVersion ?? params.originalSubmission.rulesVersion;
  const snapshotHash = computeCategoryWorkingHash({
    categoryKey: params.categoryKey,
    effectiveValues: mergedValues,
    replacementVersions: docVersions,
    rulesVersion,
  });

  const now = params.nowIso ?? new Date().toISOString();
  const nextInvalidated = { ...rev.invalidatedCategories };
  delete nextInvalidated[params.categoryKey];

  const updatedRev = bumpWorkingRevision(
    {
      ...rev,
      reconfirmedCategories: {
        ...rev.reconfirmedCategories,
        [params.categoryKey]: {
          snapshotHash,
          confirmedAt: now,
          rulesVersion,
        },
      },
      invalidatedCategories: nextInvalidated,
    },
    now,
  );

  // Advance matching correction items if all applicant actions are now satisfied
  for (const req of requests) {
    for (const item of req.correctionItems) {
      if (item.categoryKey !== params.categoryKey) continue;
      const done = evaluateItemApplicantCompletion({
        item,
        workingRevision: updatedRev,
        originalFieldValues: originalValues,
      });
      if (done) {
        updateCorrectionItemStatus({
          applicationId: params.applicationId,
          ownerUserId: params.authenticatedUserId,
          correctionItemId: item.correctionItemId,
          nextStatus: 'ready_for_resubmission',
          nowIso: now,
        });
      }
    }
  }

  recordCorrectionEventAndNotify({
    correctionRequestId: requests[0]?.correctionRequestId ?? null,
    applicationId: params.applicationId,
    recipientUserId: params.applicationOwnerUserId,
    actorUserId: params.authenticatedUserId,
    actorRole: 'applicant',
    eventType: 'correction.category_reconfirmed',
    sanitizedMetadata: {
      categoryKey: params.categoryKey,
      snapshotHashPrefix: snapshotHash.slice(0, 12),
      workingRevisionNumber: updatedRev.workingRevisionNumber,
    },
    nowIso: now,
  });

  return { ok: true, workingRevision: updatedRev, snapshotHash };
}

/**
 * Evaluates whether existing digital consent records remain valid for resubmission.
 * - Renews submission-bound consents when material changes occur.
 * - Preserves non-bound/optional consents when unchanged.
 */
export function evaluateConsentForResubmission(params: {
  originalSubmission: SubmissionRecord;
  changedFieldKeys: readonly string[];
  changedDeclarationKeys: readonly string[];
  replacedDocumentTypes: readonly string[];
  renewedConsentVersions?: Record<string, string>;
}): CorrectionConsentEvaluation[] {
  const hasMaterialChange =
    params.changedFieldKeys.length > 0 || params.replacedDocumentTypes.length > 0;
  const hasDeclarationChange = params.changedDeclarationKeys.length > 0;

  return CONSENT_REGISTRY.map((def) => {
    const prev = params.originalSubmission.snapshot.consentRecords.find(
      (c) => c.consentKey === def.consentKey,
    );
    const isApplicable = def.mandatoryState === 'mandatory' || Boolean(prev?.accepted);

    if (!isApplicable) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: false,
        previousConsentValid: true,
        requiresRenewal: false,
        reason: 'unchanged_and_valid',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    const renewedVersion = params.renewedConsentVersions?.[def.consentKey];
    if (renewedVersion === def.textVersion) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: true,
        previousConsentValid: true,
        requiresRenewal: false,
        reason: 'unchanged_and_valid',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    if (!prev || !prev.accepted) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: true,
        previousConsentValid: false,
        requiresRenewal: true,
        reason: 'never_accepted',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    if (prev.textVersion !== def.textVersion) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: true,
        previousConsentValid: false,
        requiresRenewal: true,
        reason: 'agreement_version_changed',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    if (hasDeclarationChange && def.consentKey.includes('declaration')) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: true,
        previousConsentValid: false,
        requiresRenewal: true,
        reason: 'declaration_changed',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    if (def.boundToApplicationSnapshot && hasMaterialChange) {
      return {
        consentKey: def.consentKey,
        title: def.title,
        isApplicable: true,
        previousConsentValid: false,
        requiresRenewal: true,
        reason: 'submission_bound_snapshot_changed',
        textVersion: def.textVersion,
        legalTextApproved: def.approvalStatus === 'approved',
      };
    }

    return {
      consentKey: def.consentKey,
      title: def.title,
      isApplicable: true,
      previousConsentValid: true,
      requiresRenewal: false,
      reason: 'unchanged_and_valid',
      textVersion: def.textVersion,
      legalTextApproved: def.approvalStatus === 'approved',
    };
  });
}
