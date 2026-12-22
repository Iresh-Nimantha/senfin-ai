import { invalidateSubmissionBoundConsents } from '../consent/consent-service';
import { reconcileConfirmationInvalidations } from '../confirmation/confirmation-invalidation';
import { runIncrementalValidation } from '../validation/incremental-validation';
import type { ValidationContext } from '../validation/types';
import { authorizeApplicantMutation } from './submission-authorization';
import {
  appendAuditEvent,
  hasAnySubmissionForApplication,
  invalidatePreparedSubmissionsForApplication,
} from './submission-repository';
import type { CategoryEditInput } from './types';

/**
 * Coordinates permitted category edits during final review:
 * - Enforces ownership and post-submission edit restrictions
 * - Enforces optimistic revision matching
 * - Revalidates impacted rules incrementally
 * - Invalidates ONLY affected category confirmations (preserving unrelated categories)
 * - Invalidates submission-bound consents and outdated prepared submission actions
 */
export function handleFinalReviewCategoryEdit(params: {
  context: ValidationContext;
  authenticatedUserId: string;
  edit: CategoryEditInput;
}):
  | {
      ok: true;
      updatedRevision: number;
      invalidatedCategories: string[];
      invalidatedConsents: string[];
      invalidatedPreparations: number;
      impactedRuleIds: string[];
    }
  | { ok: false; code: 'FORBIDDEN' | 'APPLICATION_LOCKED_POST_SUBMISSION' | 'STALE_REVISION'; message: string } {
  const auth = authorizeApplicantMutation({
    authenticatedUserId: params.authenticatedUserId,
    applicationOwnerUserId: params.context.ownerUserId,
    applicationStatus: params.context.applicationStatus,
    hasCommittedSubmission: hasAnySubmissionForApplication(params.context.applicationId),
  });
  if (!auth.allowed) {
    return { ok: false, code: auth.code, message: auth.message };
  }
  if (params.edit.expectedRevision !== params.context.applicationRevision) {
    return {
      ok: false,
      code: 'STALE_REVISION',
      message: 'Application revision changed. Refresh final review before editing.',
    };
  }

  const changedFieldKeys = Object.keys(params.edit.updates);
  const updatedFields = { ...params.context.fields };
  for (const [k, v] of Object.entries(params.edit.updates)) {
    const prev = updatedFields[k];
    if (prev) {
      updatedFields[k] = {
        ...prev,
        value: v,
        origin: 'applicant_entered',
        isConfirmed: false,
        isUnconfirmedSuggestion: false,
      };
    }
  }

  const nextRevision = params.context.applicationRevision + 1;
  const nextContext: ValidationContext = {
    ...params.context,
    applicationRevision: nextRevision,
    fields: updatedFields,
  };

  const incremental = runIncrementalValidation({
    context: nextContext,
    trigger: 'final_review_edit',
    changedFieldKeys,
  });

  const confInvalidation = reconcileConfirmationInvalidations(nextContext);
  const nowIso = new Date().toISOString();

  const invalidatedConsents = invalidateSubmissionBoundConsents({
    applicationId: nextContext.applicationId,
    ownerUserId: nextContext.ownerUserId,
    reason: `final_review_edit:${params.edit.categoryKey}`,
  });

  const invalidatedPreparations = invalidatePreparedSubmissionsForApplication(
    nextContext.applicationId,
    nextContext.ownerUserId,
    `final_review_edit:${params.edit.categoryKey}`,
    nowIso,
  );

  appendAuditEvent({
    actorUserId: params.authenticatedUserId,
    applicationId: nextContext.applicationId,
    eventType: 'consent_invalidated',
    entityRef: params.edit.categoryKey,
    timestamp: nowIso,
    metadata: {
      categoryKey: params.edit.categoryKey,
      changedFieldsCount: changedFieldKeys.length,
      invalidatedCategoriesCount: confInvalidation.invalidatedCategories.length,
      invalidatedConsentsCount: invalidatedConsents.length,
      invalidatedPreparations,
    },
  });

  return {
    ok: true,
    updatedRevision: nextRevision,
    invalidatedCategories: confInvalidation.invalidatedCategories,
    invalidatedConsents,
    invalidatedPreparations,
    impactedRuleIds: incremental.impactedRuleIds,
  };
}
