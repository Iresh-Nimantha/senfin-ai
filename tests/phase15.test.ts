import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import { resetConfirmationStoresForTests } from '../server/confirmation/confirmation-repository';
import { buildCanonicalCategorySnapshot } from '../server/confirmation/confirmation-snapshot';
import { CONSENT_REGISTRY } from '../server/consent/consent-registry';
import {
  listConsentHistoryForApplication,
  resetConsentStoresForTests,
} from '../server/consent/consent-repository';
import {
  confirmConsentAcceptance,
  getConsentStatusSummary,
  invalidateSubmissionBoundConsents,
  prepareConsentAcceptance,
} from '../server/consent/consent-service';
import { CONSENT_REGISTRY_VERSION } from '../server/consent/types';
import { canTransitionApplicationStatus } from '../server/submission/application-status-service';
import {
  buildApplicationSummary,
  projectSummaryForModel,
} from '../server/submission/application-summary-service';
import { handleFinalReviewCategoryEdit } from '../server/submission/final-review-service';
import { advanceOutboxDelivery } from '../server/submission/submission-event-service';
import { prepareApplicationSubmission } from '../server/submission/submission-preparation';
import { evaluateSubmissionReadiness } from '../server/submission/submission-readiness-service';
import { resolveSubmissionRecoveryState } from '../server/submission/submission-recovery';
import {
  listOutboxEventsForApplication,
  resetSubmissionStoresForTests,
} from '../server/submission/submission-repository';
import {
  generateSubmissionReference,
  isValidSubmissionReferenceFormat,
} from '../server/submission/submission-reference-service';
import { computeProvisionalApplicationSnapshotHash } from '../server/submission/submission-service';
import { executeAtomicSubmissionTransaction } from '../server/submission/submission-transaction';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../server/validation/confirmation-validator';
import {
  VALIDATION_RULESET_VERSION,
  type ValidationContext,
  type ValidationContextFieldState,
} from '../server/validation/types';
import { runValidationEngine } from '../server/validation/validation-engine';

const APP_ID = '22222222-2222-4222-8222-222222222222';
const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function field(
  fieldKey: string,
  categoryKey: ValidationContextFieldState['categoryKey'],
  value: string | boolean | null,
  overrides: Partial<ValidationContextFieldState> = {},
): ValidationContextFieldState {
  return {
    fieldKey,
    categoryKey,
    value,
    maskedValue: typeof value === 'string' && value.length > 4 ? `••••${value.slice(-4)}` : null,
    origin: 'applicant_entered',
    isConfirmed: true,
    isUnconfirmedSuggestion: false,
    hasConflict: false,
    conflictIds: [],
    isInvalid: false,
    requiresStaffReview: false,
    sensitivity: 'internal',
    ...overrides,
  };
}

function makeReadyContext(overrides: Partial<ValidationContext> = {}): ValidationContext {
  const ctx: ValidationContext = {
    applicationId: APP_ID,
    ownerUserId: USER_A,
    applicationRevision: 5,
    applicationStatus: 'ready_for_review',
    dbStage: 'review',
    isEditable: true,
    authenticatedEmail: 'kasun@example.com',
    phoneNumber: '+94771234567',
    phoneVerified: true,
    fields: {
      full_legal_name: field('full_legal_name', 'personal', 'Kasun Perera'),
      nic_number: field('nic_number', 'personal', '199412345678', { sensitivity: 'restricted_identity' }),
      date_of_birth: field('date_of_birth', 'personal', '1994-05-02'),
      email_address: field('email_address', 'contact', 'kasun@example.com'),
      verified_phone_number: field('verified_phone_number', 'contact', '+94771234567', {
        origin: 'verified_contact',
        sensitivity: 'restricted_identity',
      }),
      residential_address_line1: field('residential_address_line1', 'residential_address', '12 Lake Road'),
      residential_city: field('residential_city', 'residential_address', 'Colombo'),
      correspondence_same_as_residential: field('correspondence_same_as_residential', 'correspondence_address', 'same'),
      dividend_bank_account: field('dividend_bank_account', 'bank', '00123456', { sensitivity: 'restricted_financial' }),
      bank_name: field('bank_name', 'bank', 'Sample Bank'),
      employment_status: field('employment_status', 'employment', 'employed'),
      employer_name: field('employer_name', 'employment', 'Senfin Holdings'),
      source_of_funds: field('source_of_funds', 'financial', 'Salary'),
      tax_residency_outside_sl: field('tax_residency_outside_sl', 'tax_tin', 'no'),
      pep_declaration: field('pep_declaration', 'compliance', 'no'),
      fatca_declaration: field('fatca_declaration', 'compliance', 'no'),
      crs_declaration: field('crs_declaration', 'compliance', 'no'),
    },
    documents: [
      {
        documentId: 'doc-1',
        documentType: 'nic_front',
        version: 1,
        status: 'completed',
        qualityVerdict: 'clear',
        isReplaced: false,
        uploadedAt: '2026-12-01T00:00:00Z',
      },
      {
        documentId: 'doc-2',
        documentType: 'nic_back',
        version: 1,
        status: 'completed',
        qualityVerdict: 'clear',
        isReplaced: false,
        uploadedAt: '2026-12-01T00:00:00Z',
      },
      {
        documentId: 'doc-3',
        documentType: 'bank_statement',
        version: 1,
        status: 'completed',
        qualityVerdict: 'clear',
        isReplaced: false,
        uploadedAt: '2026-12-01T00:00:00Z',
      },
      {
        documentId: 'doc-old',
        documentType: 'bank_statement',
        version: 0,
        status: 'completed',
        qualityVerdict: 'unreadable',
        isReplaced: true,
        uploadedAt: '2026-11-30T00:00:00Z',
      },
    ],
    confirmations: {},
    consentsAcceptedKeys: [],
    extractionJobsPendingCount: 0,
    extractionJobsFailedCount: 0,
    brokerCorrectionFieldKeys: [],
    rulesVersion: VALIDATION_RULESET_VERSION,
    referenceDataVersion: '2026.12.1-pending-seed',
    bankRegistryStatus: 'pending_approved_seed',
    validationServiceAvailable: true,
    liveSubmissionGateOpen: false,
    builtAt: '2026-12-22T00:00:00Z',
    ...overrides,
  };

  for (const cat of REQUIRED_CONFIRMATION_CATEGORIES) {
    const snap = buildCanonicalCategorySnapshot(ctx, cat);
    ctx.confirmations[cat] = {
      categoryKey: cat,
      confirmed: true,
      snapshotHash: snap.snapshotHash,
      confirmedAt: '2026-12-22T00:00:00Z',
      confirmedRevision: ctx.applicationRevision,
      isInvalidated: false,
      invalidationReason: null,
    };
  }
  return ctx;
}

function acceptAllMandatoryConsents(ctx: ValidationContext, appHash: string): void {
  const mandatory = CONSENT_REGISTRY.filter((d) => d.mandatoryState === 'mandatory');
  for (const def of mandatory) {
    const prep = prepareConsentAcceptance({
      applicationId: ctx.applicationId,
      ownerUserId: ctx.ownerUserId,
      consentKey: def.consentKey,
      language: 'en',
      expectedRevision: ctx.applicationRevision,
      applicationSnapshotHash: appHash,
      idempotencyKey: `consent-idem-${def.consentKey}`,
    });
    assert.equal(prep.ok, true);
    if (!prep.ok) continue;
    const ok = confirmConsentAcceptance({
      applicationId: ctx.applicationId,
      ownerUserId: ctx.ownerUserId,
      preparationId: prep.prepared.preparationId,
      consentKey: def.consentKey,
      accepted: true,
      explicitConfirmation: true,
      textVersion: def.textVersion,
      contentHash: def.contentHash,
      language: 'en',
      expectedRevision: ctx.applicationRevision,
      applicationSnapshotHash: appHash,
      idempotencyKey: `consent-idem-${def.consentKey}`,
      currentApplicationRevision: ctx.applicationRevision,
    });
    assert.equal(ok.ok, true);
  }
}

test('Application summary excludes superseded docs and masks sensitive identifiers for model projection', () => {
  resetConsentStoresForTests();
  resetSubmissionStoresForTests();
  const ctx = makeReadyContext();
  const run = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  const hash = computeProvisionalApplicationSnapshotHash(ctx);
  const summary = buildApplicationSummary({
    context: ctx,
    validationResults: run.results,
    applicantDisplayName: 'Kasun Perera',
    readinessState: 'ready_for_consent',
    currentApplicationSnapshotHash: hash,
  });

  // Replaced bank statement doc-old must NOT appear as active evidence
  assert.equal(summary.documentSummary.totalActive, 3);
  assert.ok(!summary.documentSummary.items.some((d) => d.documentId === 'doc-old'));
  assert.equal(summary.externalCdsApiConnected, false);

  const modelView = projectSummaryForModel(summary);
  assert.ok(!JSON.stringify(modelView).includes('199412345678'));
  assert.ok(!JSON.stringify(modelView).includes('00123456'));
});

test('Consent policy separates optional marketing, blocks pending legal copy in live mode, and rejects auto-consent', () => {
  resetConsentStoresForTests();
  const ctx = makeReadyContext();
  const appHash = computeProvisionalApplicationSnapshotHash(ctx);

  // Without any acceptances, live production mode flags mandatory legal approvals as blocking
  const liveSummary = getConsentStatusSummary({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    fieldValues: {},
    currentApplicationSnapshotHash: appHash,
    liveProductionMode: true,
  });
  assert.equal(liveSummary.hasPendingLegalApprovals, true);
  assert.equal(liveSummary.allMandatorySatisfied, false);
  assert.ok(
    liveSummary.requirements.some(
      (r) =>
        r.definition.consentKey === 'optional_market_updates' &&
        r.effectiveMandatoryState === 'optional' &&
        r.isSatisfied === true,
    ),
  );

  // Reject explicitConfirmation=false and mandatory decline
  const def = CONSENT_REGISTRY.find((d) => d.consentKey === 'information_accuracy_declaration')!;
  const prep = prepareConsentAcceptance({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    consentKey: def.consentKey,
    language: 'en',
    expectedRevision: ctx.applicationRevision,
    applicationSnapshotHash: appHash,
    idempotencyKey: 'consent-neg-001',
  });
  assert.equal(prep.ok, true);
  if (!prep.ok) return;

  const autoAttempt = confirmConsentAcceptance({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    preparationId: prep.prepared.preparationId,
    consentKey: def.consentKey,
    accepted: true,
    explicitConfirmation: false,
    textVersion: def.textVersion,
    contentHash: def.contentHash,
    language: 'en',
    expectedRevision: ctx.applicationRevision,
    applicationSnapshotHash: appHash,
    idempotencyKey: 'consent-neg-001',
    currentApplicationRevision: ctx.applicationRevision,
  });
  assert.equal(autoAttempt.ok, false);
  if (!autoAttempt.ok) assert.equal(autoAttempt.code, 'EXPLICIT_CONFIRMATION_REQUIRED');

  const declineMandatory = confirmConsentAcceptance({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    preparationId: prep.prepared.preparationId,
    consentKey: def.consentKey,
    accepted: false,
    explicitConfirmation: true,
    textVersion: def.textVersion,
    contentHash: def.contentHash,
    language: 'en',
    expectedRevision: ctx.applicationRevision,
    applicationSnapshotHash: appHash,
    idempotencyKey: 'consent-neg-002',
    currentApplicationRevision: ctx.applicationRevision,
  });
  assert.equal(declineMandatory.ok, false);
  if (!declineMandatory.ok) assert.equal(declineMandatory.code, 'MANDATORY_DECLINE_FORBIDDEN');
});

test('Targeted consent invalidation preserves unrelated optional marketing acceptance and history', () => {
  resetConsentStoresForTests();
  const ctx = makeReadyContext();
  const appHash = computeProvisionalApplicationSnapshotHash(ctx);
  acceptAllMandatoryConsents(ctx, appHash);

  const optDef = CONSENT_REGISTRY.find((d) => d.consentKey === 'optional_market_updates')!;
  const optPrep = prepareConsentAcceptance({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    consentKey: optDef.consentKey,
    language: 'en',
    expectedRevision: ctx.applicationRevision,
    applicationSnapshotHash: appHash,
    idempotencyKey: 'opt-mkt-001',
  });
  assert.equal(optPrep.ok, true);
  if (!optPrep.ok) return;
  confirmConsentAcceptance({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    preparationId: optPrep.prepared.preparationId,
    consentKey: optDef.consentKey,
    accepted: true,
    explicitConfirmation: true,
    textVersion: optDef.textVersion,
    contentHash: optDef.contentHash,
    language: 'en',
    expectedRevision: ctx.applicationRevision,
    applicationSnapshotHash: appHash,
    idempotencyKey: 'opt-mkt-001',
    currentApplicationRevision: ctx.applicationRevision,
  });

  const invalidated = invalidateSubmissionBoundConsents({
    applicationId: ctx.applicationId,
    ownerUserId: ctx.ownerUserId,
    reason: 'field_edit',
  });
  assert.ok(invalidated.includes('information_accuracy_declaration'));
  assert.ok(!invalidated.includes('optional_market_updates'));

  const history = listConsentHistoryForApplication(ctx.applicationId, ctx.ownerUserId);
  assert.ok(history.some((h) => h.consentKey === 'optional_market_updates' && h.status === 'active'));
  assert.ok(
    history.some(
      (h) => h.consentKey === 'information_accuracy_declaration' && h.status === 'invalidated',
    ),
  );
});

test('Atomic submission enforces explicit auth, expiry, idempotency, rollback, post-submission lock, handover outbox, and recovery', () => {
  resetConfirmationStoresForTests();
  resetConsentStoresForTests();
  resetSubmissionStoresForTests();

  const ctx = makeReadyContext();
  const appHash = computeProvisionalApplicationSnapshotHash(ctx);

  // Before consent acceptance -> readiness is ready_for_consent
  const beforeConsent = evaluateSubmissionReadiness({
    context: ctx,
    currentApplicationSnapshotHash: appHash,
    liveProductionMode: false,
  });
  assert.equal(beforeConsent.readiness.readinessState, 'ready_for_consent');

  // Accept all mandatory consents explicitly
  acceptAllMandatoryConsents(ctx, appHash);

  const afterConsent = evaluateSubmissionReadiness({
    context: ctx,
    currentApplicationSnapshotHash: appHash,
    liveProductionMode: false,
  });
  assert.equal(afterConsent.readiness.readinessState, 'ready_for_submission');

  const nowMs = Date.parse('2026-12-22T10:00:00Z');
  const prep = prepareApplicationSubmission({
    context: ctx,
    authenticatedUserId: USER_A,
    expectedRevision: ctx.applicationRevision,
    idempotencyKey: 'submit-idem-001',
    liveProductionMode: false,
    nowMs,
  });
  assert.equal(prep.ok, true);
  if (!prep.ok) return;

  // Cross-user submission rejected
  const cross = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_B,
    applicantDisplayName: 'Attacker',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prep.snapshotHash,
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs,
  });
  assert.equal(cross.ok, false);
  if (!cross.ok) assert.equal(cross.code, 'FORBIDDEN');

  // Expired preparation rejected
  const expired = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prep.snapshotHash,
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs: nowMs + 60 * 60 * 1000,
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.equal(expired.code, 'PREPARATION_EXPIRED');

  // Simulated DB failure rolls back cleanly without persisting submission or outbox
  const rolled = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prep.snapshotHash,
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs,
    simulateRollbackAfterWrite: true,
  });
  assert.equal(rolled.ok, false);
  if (!rolled.ok) assert.equal(rolled.code, 'TRANSACTION_ROLLED_BACK');
  assert.equal(listOutboxEventsForApplication(APP_ID).length, 0);

  // Real atomic commit succeeds
  const committed = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prep.snapshotHash,
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs,
  });
  assert.equal(committed.ok, true);
  if (!committed.ok) return;
  assert.equal(committed.idempotentReplay, false);
  assert.ok(isValidSubmissionReferenceFormat(committed.receipt.submissionReference));
  assert.equal(committed.receipt.externalCdsAccountOpened, false);
  assert.equal(committed.receipt.externalCdsStatus, 'not_submitted_external_api_unavailable');

  // Idempotent replay returns original receipt without duplicate submission
  const replay = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prep.snapshotHash,
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs,
  });
  assert.equal(replay.ok, true);
  if (replay.ok) {
    assert.equal(replay.idempotentReplay, true);
    assert.equal(replay.receipt.submissionReference, committed.receipt.submissionReference);
  }

  // Reusing idempotency key with different snapshot hash rejected
  const conflict = executeAtomicSubmissionTransaction({
    context: ctx,
    authenticatedUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
    preparationId: prep.prepared.preparationId,
    expectedRevision: ctx.applicationRevision,
    snapshotHash: 'f'.repeat(64),
    idempotencyKey: 'submit-idem-001',
    explicitSubmissionAuthorization: true,
    acknowledgedReviewTerms: true,
    liveProductionMode: false,
    nowMs,
  });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, 'IDEMPOTENCY_CONFLICT');

  // Post-submission edit is blocked
  const editAfter = handleFinalReviewCategoryEdit({
    context: ctx,
    authenticatedUserId: USER_A,
    edit: { categoryKey: 'bank', expectedRevision: ctx.applicationRevision, updates: { dividend_bank_account: '00999999' } },
  });
  assert.equal(editAfter.ok, false);
  if (!editAfter.ok) assert.equal(editAfter.code, 'APPLICATION_LOCKED_POST_SUBMISSION');

  // Recovery returns original committed receipt without creating another submission
  const rec = resolveSubmissionRecoveryState({
    applicationId: APP_ID,
    ownerUserId: USER_A,
    applicantDisplayName: 'Kasun Perera',
  });
  assert.equal(rec.status, 'committed');
  assert.equal(rec.canSafelyRetrySubmit, false);
  assert.equal(rec.receipt?.submissionReference, committed.receipt.submissionReference);

  // Outbox handover retry progression
  const ev = listOutboxEventsForApplication(APP_ID)[0]!;
  const failed = advanceOutboxDelivery({ event: ev, succeeded: false, sanitizedError: 'SMTP_TIMEOUT', nowIso: '2026-12-22T10:01:00Z' });
  assert.equal(failed.deliveryStatus, 'failed_retrying');
  const delivered = advanceOutboxDelivery({ event: failed, succeeded: true, nowIso: '2026-12-22T10:02:00Z' });
  assert.equal(delivered.deliveryStatus, 'delivered');
});

test('Status transition policy blocks applicant self-approval and generates unique references', () => {
  assert.equal(canTransitionApplicationStatus({ from: 'ready_for_review', to: 'submitted', actor: 'applicant' }), true);
  assert.equal(canTransitionApplicationStatus({ from: 'ready_for_review', to: 'approved', actor: 'applicant' }), false);
  assert.equal(canTransitionApplicationStatus({ from: 'submitted', to: 'approved', actor: 'applicant' }), false);
  assert.equal(canTransitionApplicationStatus({ from: 'submitted', to: 'under_review', actor: 'staff' }), true);

  const refs = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const r = generateSubmissionReference(refs);
    assert.ok(isValidSubmissionReferenceFormat(r));
    assert.ok(!refs.has(r));
    refs.add(r);
  }
  assert.equal(refs.size, 20);
  assert.ok(CONSENT_REGISTRY_VERSION.startsWith('2026.15'));
});

test('All 15 Phase 15 native agent tools are registered in AGENT_TOOL_CATALOG (144 unique total)', () => {
  const names = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  assert.equal(names.size, 144);
  const expected = [
    'get_application_summary',
    'get_final_review_status',
    'get_submission_readiness',
    'get_required_consents',
    'get_consent_details',
    'get_consent_status',
    'get_submission_status',
    'get_submission_receipt',
    'get_application_status',
    'get_broker_information',
    'get_assigned_adviser',
    'prepare_final_review',
    'prepare_category_edit',
    'prepare_consent_review',
    'prepare_application_submission',
  ];
  for (const name of expected) {
    assert.ok(names.has(name), `Missing Phase 15 tool: ${name}`);
  }
});
