import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import {
  confirmCategoryWithSnapshot,
  prepareCategoryConfirmation,
} from '../server/confirmation/category-confirmation-service';
import { reconcileConfirmationInvalidations } from '../server/confirmation/confirmation-invalidation';
import { resetConfirmationStoresForTests } from '../server/confirmation/confirmation-repository';
import { buildCanonicalCategorySnapshot } from '../server/confirmation/confirmation-snapshot';
import { runIncrementalValidation } from '../server/validation/incremental-validation';
import { assessApplicationReadiness } from '../server/validation/readiness-service';
import {
  VALIDATION_RULESET_VERSION,
  type ValidationContext,
  type ValidationContextFieldState,
} from '../server/validation/types';
import { buildValidationDependencyGraph } from '../server/validation/validation-dependency-graph';
import { runValidationEngine } from '../server/validation/validation-engine';
import {
  deduplicateValidationResults,
  sanitizeValidationResultsForModel,
} from '../server/validation/validation-error-resolver';
import { resetValidationStoresForTests } from '../server/validation/validation-result-repository';
import {
  canTransitionRuleLifecycle,
  VALIDATION_RULE_REGISTRY,
} from '../server/validation/validation-rule-registry';
import { resolveEffectiveSeverity } from '../server/validation/validation-severity-policy';
import { REQUIRED_CONFIRMATION_CATEGORIES } from '../server/validation/confirmation-validator';

const APP_ID = '11111111-1111-4111-8111-111111111111';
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

function makeCompleteContext(overrides: Partial<ValidationContext> = {}): ValidationContext {
  const fields: Record<string, ValidationContextFieldState> = {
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
  };

  return {
    applicationId: APP_ID,
    ownerUserId: USER_A,
    applicationRevision: 3,
    applicationStatus: 'in_progress',
    dbStage: 'complete',
    isEditable: true,
    authenticatedEmail: 'kasun@example.com',
    phoneNumber: '+94771234567',
    phoneVerified: true,
    fields,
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
}

test('Validation rule registry has zero circular dependencies and enforces lifecycle transitions', () => {
  const graph = buildValidationDependencyGraph();
  assert.deepEqual(graph.ruleCycles, []);
  assert.ok(VALIDATION_RULE_REGISTRY.length >= 20);

  assert.equal(canTransitionRuleLifecycle('draft', 'reviewed'), true);
  assert.equal(canTransitionRuleLifecycle('draft', 'active'), false);
  assert.equal(canTransitionRuleLifecycle('approved', 'active'), true);
  assert.equal(canTransitionRuleLifecycle('archived', 'active'), false);
});

test('Pending or draft rules never silently act as production blockers', () => {
  const outcome = resolveEffectiveSeverity({
    authority: 'pending_approval',
    lifecycleStatus: 'draft',
    defaultSeverity: 'blocking',
    status: 'failed',
    ruleBlocksConfirmation: true,
    ruleBlocksReadiness: true,
  });
  assert.equal(outcome.severity, 'pending');
  assert.equal(outcome.blocksCategoryConfirmation, false);
  assert.equal(outcome.blocksFinalReadiness, false);
});

test('Field validators preserve leading zeros and reject scientific notation and unverified phone', () => {
  const ctx = makeCompleteContext({ phoneVerified: false, phoneNumber: null });
  const runBad = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  assert.ok(runBad.results.some((r) => r.technicalReasonCode === 'PHONE_OTP_NOT_VERIFIED' && r.severity === 'blocking'));

  const sciCtx = makeCompleteContext();
  sciCtx.fields.dividend_bank_account = field('dividend_bank_account', 'bank', '1.23E+7');
  const sciRun = runValidationEngine({ context: sciCtx, scope: 'full_application', trigger: 'test' });
  assert.ok(sciRun.results.some((r) => r.technicalReasonCode === 'IDENTIFIER_INVALID_DIGITS'));

  const okCtx = makeCompleteContext();
  const okRun = runValidationEngine({ context: okCtx, scope: 'full_application', trigger: 'test' });
  const accCheck = okRun.results.find((r) => r.ruleId === 'VAL_BANK_ACCOUNT_IDENTIFIER');
  assert.equal(accCheck?.status, 'passed');
});

test('Cross-field rules catch NIC/DOB mismatch warning, missing employer, and PEP staff review', () => {
  const ctx = makeCompleteContext();
  ctx.fields.date_of_birth = field('date_of_birth', 'personal', '1990-05-02');
  ctx.fields.employer_name = field('employer_name', 'employment', '');
  ctx.fields.pep_declaration = field('pep_declaration', 'compliance', 'yes');

  const res = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  assert.ok(res.results.some((r) => r.technicalReasonCode === 'NIC_DOB_YEAR_MISMATCH' && r.severity === 'warning'));
  assert.ok(res.results.some((r) => r.technicalReasonCode === 'EMPLOYER_NAME_REQUIRED' && r.severity === 'blocking'));
  assert.ok(res.results.some((r) => r.severity === 'requires_staff_review' && r.ruleId === 'VAL_COMPLIANCE_PEP_DETAILS'));
});

test('TIN is never inferred from NIC and compliance cannot be auto-filled from OCR/AI', () => {
  const ctx = makeCompleteContext();
  ctx.fields.tin_number = field('tin_number', 'tax_tin', '199412345678', {
    origin: 'deterministic_derivation',
  });
  ctx.fields.pep_declaration = field('pep_declaration', 'compliance', 'no', {
    origin: 'ocr_candidate',
  });

  const res = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  assert.ok(res.results.some((r) => r.technicalReasonCode === 'TIN_INFERRED_FROM_DERIVATION_BLOCKED'));
  assert.ok(res.results.some((r) => r.technicalReasonCode === 'COMPLIANCE_DEFAULT_PROHIBITED'));
});

test('Validation unavailability returns unavailable rather than falsely passed', () => {
  const ctx = makeCompleteContext({ validationServiceAvailable: false });
  const res = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  assert.equal(res.run.status, 'unavailable');
  assert.equal(res.summary.passedCount, 0);

  const readiness = assessApplicationReadiness({ context: ctx, latestRun: res.run, results: res.results });
  assert.equal(readiness.readinessState, 'unavailable');
});

test('Deduplication removes duplicate root causes and sanitizer strips raw sensitive numbers', () => {
  const ctx = makeCompleteContext();
  ctx.fields.nic_number = field('nic_number', 'personal', '199412345678', {
    isConfirmed: false,
    hasConflict: true,
  });
  const res = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  const deduped = deduplicateValidationResults(res.results);
  const nicConflicts = deduped.filter((r) => r.rootCauseKey === 'conflict:nic_number');
  assert.equal(nicConflicts.length, 1);

  const sanitized = sanitizeValidationResultsForModel(res.results);
  assert.ok(!JSON.stringify(sanitized).includes('199412345678'));
  assert.ok(!JSON.stringify(sanitized).includes('00123456'));
});

test('Incremental validation targets only rules impacted by changed field', () => {
  resetValidationStoresForTests();
  const ctx = makeCompleteContext();
  const inc = runIncrementalValidation({
    context: ctx,
    trigger: 'field_edit',
    changedFieldKeys: ['dividend_bank_account'],
  });
  assert.ok(inc.impactedRuleIds.includes('VAL_BANK_ACCOUNT_IDENTIFIER'));
  assert.ok(inc.impactedRuleIds.includes('VAL_CONFIRM_INTEGRITY'));
  assert.ok(!inc.impactedRuleIds.includes('VAL_CONTACT_EMAIL'));
});

test('Canonical SHA-256 snapshot excludes volatile timestamps and unrelated categories', () => {
  const ctx1 = makeCompleteContext({ builtAt: '2026-01-01T00:00:00Z' });
  const ctx2 = makeCompleteContext({ builtAt: '2026-12-31T23:59:59Z' });
  ctx2.fields.email_address = field('email_address', 'contact', 'changed@example.com');

  const bank1 = buildCanonicalCategorySnapshot(ctx1, 'bank');
  const bank2 = buildCanonicalCategorySnapshot(ctx2, 'bank');
  assert.equal(bank1.snapshotHash, bank2.snapshotHash);
  assert.ok(bank1.canonicalJson.includes('"00123456"')); // leading zeros preserved as string!
});

test('Prepare-and-confirm enforces explicit confirmation, idempotency, tampering rejection, and targeted invalidation', () => {
  resetConfirmationStoresForTests();
  const ctx = makeCompleteContext();
  const full = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });

  // Prepare bank & personal
  const prepPersonal = prepareCategoryConfirmation({
    context: ctx,
    categoryKey: 'personal',
    expectedRevision: ctx.applicationRevision,
    idempotencyKey: 'idem-personal-001',
    validationResults: full.results,
  });
  assert.equal(prepPersonal.ok, true);

  const prepBank = prepareCategoryConfirmation({
    context: ctx,
    categoryKey: 'bank',
    expectedRevision: ctx.applicationRevision,
    idempotencyKey: 'idem-bank-001',
    validationResults: full.results,
  });
  assert.equal(prepBank.ok, true);

  if (!prepPersonal.ok || !prepBank.ok) return;

  // Reject missing explicit confirmation
  const noConsent = confirmCategoryWithSnapshot({
    context: ctx,
    categoryKey: 'bank',
    preparationId: prepBank.prepared.preparationId,
    idempotencyKey: 'idem-bank-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prepBank.prepared.snapshotHash,
    explicitConfirmation: false,
    validationResults: full.results,
  });
  assert.equal(noConsent.ok, false);

  // Reject tampered snapshot hash
  const tampered = confirmCategoryWithSnapshot({
    context: ctx,
    categoryKey: 'bank',
    preparationId: prepBank.prepared.preparationId,
    idempotencyKey: 'idem-bank-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: '0'.repeat(64),
    explicitConfirmation: true,
    validationResults: full.results,
  });
  assert.equal(tampered.ok, false);
  if (!tampered.ok) assert.equal(tampered.code, 'SNAPSHOT_MISMATCH');

  // Commit both cleanly
  const okPersonal = confirmCategoryWithSnapshot({
    context: ctx,
    categoryKey: 'personal',
    preparationId: prepPersonal.prepared.preparationId,
    idempotencyKey: 'idem-personal-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prepPersonal.prepared.snapshotHash,
    explicitConfirmation: true,
    validationResults: full.results,
  });
  assert.equal(okPersonal.ok, true);

  const okBank = confirmCategoryWithSnapshot({
    context: ctx,
    categoryKey: 'bank',
    preparationId: prepBank.prepared.preparationId,
    idempotencyKey: 'idem-bank-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prepBank.prepared.snapshotHash,
    explicitConfirmation: true,
    validationResults: full.results,
  });
  assert.equal(okBank.ok, true);

  // Idempotent replay succeeds safely without duplicating
  const replay = confirmCategoryWithSnapshot({
    context: ctx,
    categoryKey: 'bank',
    preparationId: prepBank.prepared.preparationId,
    idempotencyKey: 'idem-bank-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prepBank.prepared.snapshotHash,
    explicitConfirmation: true,
    validationResults: full.results,
  });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.idempotentReplay, true);

  // Cross-user access denied
  const crossUser = confirmCategoryWithSnapshot({
    context: { ...ctx, ownerUserId: USER_B },
    categoryKey: 'bank',
    preparationId: prepBank.prepared.preparationId,
    idempotencyKey: 'idem-bank-001',
    expectedRevision: ctx.applicationRevision,
    snapshotHash: prepBank.prepared.snapshotHash,
    explicitConfirmation: true,
    validationResults: full.results,
  });
  assert.equal(crossUser.ok, false);
  if (!crossUser.ok) assert.equal(crossUser.code, 'FORBIDDEN');

  // Revision-only bump with identical content preserves BOTH confirmations
  const bumped = reconcileConfirmationInvalidations({ ...ctx, applicationRevision: 99 });
  assert.deepEqual(bumped.invalidatedCategories, []);
  assert.ok(bumped.preservedCategories.includes('personal'));
  assert.ok(bumped.preservedCategories.includes('bank'));

  // Editing bank invalidates ONLY bank, preserving personal!
  const editedCtx = makeCompleteContext({ applicationRevision: 100 });
  editedCtx.fields.dividend_bank_account = field('dividend_bank_account', 'bank', '00999999');
  const inv = reconcileConfirmationInvalidations(editedCtx);
  assert.deepEqual(inv.invalidatedCategories, ['bank']);
  assert.deepEqual(inv.preservedCategories, ['personal']);
});

test('Readiness reaches ready_for_final_review only when all checks pass and never auto-submits or auto-consents', () => {
  const ctx = makeCompleteContext();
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
  const run = runValidationEngine({ context: ctx, scope: 'full_application', trigger: 'test' });
  const readiness = assessApplicationReadiness({ context: ctx, latestRun: run.run, results: run.results });
  assert.equal(readiness.readinessState, 'ready_for_final_review');
  assert.equal(readiness.mappedDbStatus, 'ready_for_review');
  assert.equal(readiness.finalSubmissionEnabled, false);
  assert.equal(readiness.externalCdsSubmissionClaimed, false);
  assert.equal(readiness.autoConsentAccepted, false);
});

test('All 15 Phase 14 native agent tools are registered in AGENT_TOOL_CATALOG', () => {
  const registered = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  const expected = [
    'get_validation_summary',
    'get_validation_results',
    'get_blocking_issues',
    'get_validation_warnings',
    'get_pending_validations',
    'get_category_validation_status',
    'get_category_confirmation_status',
    'get_unconfirmed_categories',
    'get_confirmation_requirements',
    'get_application_readiness',
    'get_next_resolution_action',
    'prepare_field_correction',
    'prepare_document_replacement',
    'prepare_category_confirmation',
    'prepare_revalidation',
  ];
  for (const name of expected) {
    assert.ok(registered.has(name), `Missing registered Phase 14 tool: ${name}`);
  }
});
