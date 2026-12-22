import { getConsentStatusSummary } from '../consent/consent-service';
import { CONSENT_REGISTRY_VERSION } from '../consent/types';
import { buildValidationContextForUser } from '../validation/validation-service';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../validation/confirmation-validator';
import { buildApplicationSummary, projectSummaryForModel } from './application-summary-service';
import { resolveBrokerHandoverSummary } from './broker-handover-service';
import { handleFinalReviewCategoryEdit } from './final-review-service';
import { prepareApplicationSubmission } from './submission-preparation';
import { evaluateSubmissionReadiness } from './submission-readiness-service';
import { buildSubmissionReceiptFromRecord } from './submission-receipt-service';
import { resolveSubmissionRecoveryState } from './submission-recovery';
import {
  getSubmissionForApplication,
  listOutboxEventsForApplication,
} from './submission-repository';
import { buildApplicationSubmissionSnapshot } from './submission-snapshot';
import { executeAtomicSubmissionTransaction } from './submission-transaction';

export function computeProvisionalApplicationSnapshotHash(
  context: Exclude<ReturnType<typeof buildValidationContextForUser>, 'forbidden'>,
): string {
  const categoryHashes: Record<string, string> = {};
  for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
    const rec = context.confirmations[cat];
    if (rec?.confirmed && !rec.isInvalidated && rec.snapshotHash) {
      categoryHashes[cat] = rec.snapshotHash;
    }
  }
  const snap = buildApplicationSubmissionSnapshot({
    submissionId: 'provisional',
    submissionSequence: 0,
    context,
    categoryConfirmationHashes: categoryHashes,
    consentRecords: [],
    consentRegistryVersion: CONSENT_REGISTRY_VERSION,
    validationRunId: 'provisional',
    brokerSummary: resolveBrokerHandoverSummary({ staffReviewFlags: [] }),
    submittedAt: '1970-01-01T00:00:00.000Z',
  });
  return snap.snapshotHash;
}

export {
  buildApplicationSummary,
  projectSummaryForModel,
  handleFinalReviewCategoryEdit,
  evaluateSubmissionReadiness,
  prepareApplicationSubmission,
  executeAtomicSubmissionTransaction,
  buildSubmissionReceiptFromRecord,
  resolveSubmissionRecoveryState,
  getConsentStatusSummary,
  getSubmissionForApplication,
  listOutboxEventsForApplication,
};
