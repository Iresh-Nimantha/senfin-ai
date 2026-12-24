import assert from 'node:assert/strict';
import test from 'node:test';
import { routeAgentIntent } from '../server/agent/intent-router';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import { evaluateRequirementApplicability } from '../server/workflow/condition-evaluator';
import { clearIdempotencyCacheForTest } from '../server/workflow/application-repository';
import { canSuggestDerivedDefault, WORKFLOW_FIELD_REGISTRY } from '../server/workflow/field-registry';
import { WORKFLOW_DOCUMENT_REGISTRY } from '../server/workflow/document-registry';
import {
  computeCategorySnapshotHash,
  findAffectedCategoriesForChange,
  resolveWorkflowRequirements,
} from '../server/workflow/requirement-resolver';
import { initializeApplicationSchema, resumeApplicationSchema } from '../server/workflow/schemas';
import { evaluateStatusTransition } from '../server/workflow/transition-policy';
import { evaluateRegistrationWorkflow } from '../server/workflow/workflow-engine';
import {
  clearWorkflowEventsForTest,
  emitWorkflowEvent,
  getRecentWorkflowEventsForTest,
} from '../server/workflow/workflow-events';
import type { WorkflowInputState } from '../server/workflow/types';
import { UI_DICTIONARIES } from '../src/lib/i18n/dictionaries';

function makeBaseState(overrides: Partial<WorkflowInputState> = {}): WorkflowInputState {
  return {
    isAuthenticated: true,
    userId: '11111111-1111-4111-8111-111111111111',
    phoneVerified: true,
    maskedPhoneNumber: '+94 77 ••• ••67',
    emailAvailable: true,
    application: {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      userId: '11111111-1111-4111-8111-111111111111',
      referenceCode: 'SEN-2026-001',
      status: 'draft',
      dbStage: 'verify',
      revision: 1,
      rulesVersion: '2026.09.1',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    },
    multipleApplicationsCount: 1,
    answers: {},
    documents: [],
    extractedFields: [],
    categoryConfirmations: [],
    complianceAnsweredKeys: [],
    acceptedConsentKeys: [],
    brokerCorrections: [],
    hasAssignedAdviser: false,
    featureGates: {
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
      extractionPipelineEnabled: false,
      adaptiveFormsEnabled: false,
      finalSubmissionEnabled: false,
      securityAuditVerified: false,
    },
    nowIso: '2026-12-22T00:00:00.000Z',
    ...overrides,
  };
}

test('Scenario 1-3: Guest general chat vs guest registration intent requests authentication', () => {
  const general = routeAgentIntent('What is a CDS account?', { onboardingActive: false, hasPendingTask: false });
  assert.equal(general.shouldActivateOnboarding, false);

  const regStart = routeAgentIntent('I want to open a CDS account', { onboardingActive: false, hasPendingTask: false });
  assert.equal(regStart.shouldActivateOnboarding, true);

  const guestSnap = evaluateRegistrationWorkflow(
    makeBaseState({ isAuthenticated: false, userId: null, phoneVerified: false, application: null }),
  );
  assert.equal(guestSnap.nextAction.recommendedTask?.taskType, 'authenticate');
  assert.equal(guestSnap.stageId, 'identity_contact');
  assert.equal(guestSnap.progress.percentage, 0);
});

test('Scenario 4-7: Unverified L1 user gets phone verification; verified user gets init or document requirements', () => {
  const l1 = evaluateRegistrationWorkflow(
    makeBaseState({ phoneVerified: false, application: null }),
  );
  assert.equal(l1.nextAction.recommendedTask?.taskType, 'verify_phone');

  const emailOnly = evaluateRegistrationWorkflow(makeBaseState({
    phoneVerified: false, phoneVerificationRequired: false, maskedPhoneNumber: null, application: null,
  }));
  assert.equal(emailOnly.nextAction.recommendedTask?.taskType, 'initialize_application');
  assert.ok(!emailOnly.tasks.some(task => task.taskType === 'verify_phone'));

  const l2NoApp = evaluateRegistrationWorkflow(makeBaseState({ application: null }));
  assert.equal(l2NoApp.nextAction.recommendedTask?.taskType, 'initialize_application');

  const l2WithApp = evaluateRegistrationWorkflow(makeBaseState());
  assert.equal(l2WithApp.nextAction.recommendedTask?.taskType, 'upload_document');
  assert.equal(l2WithApp.stageId, 'document_collection');
});

test('Scenario 8-10: Conditional documents (address proof, selfie, TIN) resolve deterministically without assuming mandatory', () => {
  const defaultSnap = evaluateRegistrationWorkflow(makeBaseState());
  const nicFront = defaultSnap.requirements.documents.find((d) => d.documentType === 'nic_front');
  const addressProof = defaultSnap.requirements.documents.find((d) => d.documentType === 'address_proof');
  const selfie = defaultSnap.requirements.documents.find((d) => d.documentType === 'selfie');
  const tin = defaultSnap.requirements.documents.find((d) => d.documentType === 'tin_evidence');

  assert.equal(nicFront?.applicability, 'required');
  assert.equal(addressProof?.applicability, 'unknown');
  assert.equal(selfie?.applicability, 'requires_review');
  assert.equal(tin?.applicability, 'requires_review');
  assert.equal(tin?.schemaCompatibility, 'requires_schema_verification');

  // When applicant answers address_differs_from_nic = true, address_proof becomes required
  const diffAddr = evaluateRegistrationWorkflow(
    makeBaseState({ answers: { address_differs_from_nic: true } }),
  );
  assert.equal(
    diffAddr.requirements.documents.find((d) => d.documentType === 'address_proof')?.applicability,
    'required',
  );

  // Unknown condition is never silently coerced to optional or completed
  const unknownEval = evaluateRequirementApplicability({
    applicabilityCondition: { op: 'always' },
    requiredCondition: { op: 'answer_equals', fieldKey: 'non_existent_answer', value: true },
    context: {
      answers: {},
      presentDocuments: new Set(),
      qualityIssueDocuments: new Set(),
      failedExtractionDocuments: new Set(),
      conflictingFieldKeys: new Set(),
      brokerRequestedDocuments: new Set(),
      hasAnyBrokerCorrection: false,
      approvedRuleFlags: new Set(),
    },
  });
  assert.equal(unknownEval.applicability, 'unknown');
});

test('Scenario 11-12: Extraction states come from actual jobs, failed jobs produce recovery, running jobs allow parallel tasks', () => {
  const failedSnap = evaluateRegistrationWorkflow(
    makeBaseState({
      documents: [
        {
          id: 'doc-1',
          documentType: 'nic_front',
          uploadedAt: '2026-12-22T00:00:00.000Z',
          revision: 1,
          qualityState: 'clear',
          extractionStatus: 'failed',
          lastError: 'timeout',
        },
        {
          id: 'doc-2',
          documentType: 'nic_back',
          uploadedAt: '2026-12-22T00:00:00.000Z',
          revision: 1,
          qualityState: 'clear',
          extractionStatus: 'completed',
        },
        {
          id: 'doc-3',
          documentType: 'bank_proof',
          uploadedAt: '2026-12-22T00:00:00.000Z',
          revision: 1,
          qualityState: 'clear',
          extractionStatus: 'processing',
        },
      ],
    }),
  );

  assert.ok(failedSnap.tasks.some((t) => t.taskType === 'replace_document' && t.documentType === 'nic_front'));
  assert.ok(failedSnap.tasks.some((t) => t.taskType === 'wait_for_extraction' && t.documentType === 'bank_proof'));
  assert.ok(failedSnap.nextAction.parallelPermittedTasks.length > 0);
  assert.equal(
    failedSnap.progress.stages.find((s) => s.stageId === 'extraction_comparison')?.state,
    'requires_attention',
  );
  assert.equal(failedSnap.capabilityBoundaries.extractionPipelineOperational, false);
});

test('Scenario 13-16: Missing fields, conflicts, confirmed categories, and SHA-256 snapshot invalidation', () => {
  const initialState = makeBaseState({
    answers: {
      full_legal_name: 'Nimal Perera',
      residential_address_line1: '10 Galle Road, Colombo 03',
    },
  });
  const firstReq = resolveWorkflowRequirements(initialState);
  const personalCat = firstReq.categories.find((c) => c.categoryKey === 'personal')!;
  const addressCat = firstReq.categories.find((c) => c.categoryKey === 'residential_address')!;
  assert.equal(personalCat.isComplete, true);
  assert.equal(personalCat.requiresConfirmation, true);

  // Persist confirmed personal & address category hashes
  const confirmedState = makeBaseState({
    ...initialState,
    categoryConfirmations: [
      {
        categoryKey: 'personal',
        confirmed: true,
        confirmedAt: '2026-12-22T00:00:00.000Z',
        snapshotHash: personalCat.currentSnapshotHash,
      },
      {
        categoryKey: 'residential_address',
        confirmed: true,
        confirmedAt: '2026-12-22T00:00:00.000Z',
        snapshotHash: addressCat.currentSnapshotHash,
      },
    ],
  });
  const afterConfirm = resolveWorkflowRequirements(confirmedState);
  assert.equal(afterConfirm.categories.find((c) => c.categoryKey === 'personal')?.confirmed, true);
  assert.equal(afterConfirm.categories.find((c) => c.categoryKey === 'residential_address')?.confirmed, true);

  // Conflict invalidates ONLY the affected category
  const conflicted = resolveWorkflowRequirements({
    ...confirmedState,
    extractedFields: [
      {
        fieldKey: 'full_legal_name',
        valueState: 'conflicting',
        provenance: 'nic_front',
        confidence: 0.7,
        hasConflict: true,
        candidateCount: 2,
        confirmed: false,
        hasValue: true,
      },
    ],
  });
  assert.equal(conflicted.categories.find((c) => c.categoryKey === 'personal')?.confirmed, false);
  assert.equal(conflicted.categories.find((c) => c.categoryKey === 'personal')?.confirmationInvalidated, true);
  assert.equal(conflicted.categories.find((c) => c.categoryKey === 'residential_address')?.confirmed, true);

  // Affected category helper maps changed document/field cleanly
  const affected = findAffectedCategoriesForChange({ changedDocumentTypes: ['bank_proof'] });
  assert.deepEqual(affected, ['bank']);

  // Hash is deterministic
  const h1 = computeCategorySnapshotHash({ categoryKey: 'personal', fields: [], relevantDocumentRevisions: { nic_front: 1 } });
  const h2 = computeCategorySnapshotHash({ categoryKey: 'personal', fields: [], relevantDocumentRevisions: { nic_front: 1 } });
  assert.equal(h1, h2);
  assert.notEqual(
    h1,
    computeCategorySnapshotHash({ categoryKey: 'personal', fields: [], relevantDocumentRevisions: { nic_front: 2 } }),
  );
});

test('Scenario 17-19: Intelligent defaults guardrails and authoritative progress calculation', () => {
  // Never invent financial/employment/tax/compliance/consent/bank account numbers
  assert.equal(canSuggestDerivedDefault('dividend_bank_account'), false);
  assert.equal(canSuggestDerivedDefault('employment_status'), false);
  assert.equal(canSuggestDerivedDefault('source_of_funds'), false);
  assert.equal(canSuggestDerivedDefault('pep_declaration'), false);
  assert.equal(canSuggestDerivedDefault('cds_terms_consent'), false);
  assert.equal(canSuggestDerivedDefault('full_legal_name'), true);

  const snap = evaluateRegistrationWorkflow(makeBaseState());
  assert.ok(snap.progress.requiredRequirementsTotal > 0);
  assert.ok(snap.progress.percentage > 0 && snap.progress.percentage < 100);
  assert.ok(snap.progress.modelNote.includes('never from message count'));
});

test('Scenario 20-25: State machine blocks invalid transitions, staff-only statuses, locked apps, and revision conflicts', () => {
  // Applicant cannot approve or reject
  assert.equal(
    evaluateStatusTransition({
      fromStatus: 'under_review',
      toStatus: 'approved',
      actor: 'applicant',
      expectedRevision: 3,
      currentRevision: 3,
    }).allowed,
    false,
  );
  // Terminal status cannot reopen
  assert.equal(
    evaluateStatusTransition({
      fromStatus: 'approved',
      toStatus: 'in_progress',
      actor: 'authorized_staff',
      expectedRevision: 5,
      currentRevision: 5,
    }).code,
    'TERMINAL_STATUS_LOCKED',
  );
  // Revision mismatch rejected
  assert.equal(
    evaluateStatusTransition({
      fromStatus: 'draft',
      toStatus: 'in_progress',
      actor: 'applicant',
      expectedRevision: 1,
      currentRevision: 2,
    }).code,
    'REVISION_CONFLICT',
  );
  // Broker return requires broker_decision_requests workflow
  assert.equal(
    evaluateStatusTransition({
      fromStatus: 'under_review',
      toStatus: 'in_progress',
      actor: 'authorized_staff',
      expectedRevision: 3,
      currentRevision: 3,
      hasBrokerDecisionRequest: false,
    }).code,
    'BROKER_WORKFLOW_REQUIRED',
  );
  // Phase 15 gates final submission transition
  assert.equal(
    evaluateStatusTransition({
      fromStatus: 'ready_for_review',
      toStatus: 'submitted',
      actor: 'applicant',
      expectedRevision: 3,
      currentRevision: 3,
      finalSubmissionEnabled: false,
    }).code,
    'SUBMISSION_PHASE_GATED',
  );

  // Strict init schema rejects client-supplied status/stage/userId
  const tampered = initializeApplicationSchema.safeParse({
    confirmInitialization: true,
    status: 'approved',
    stage: 'review',
  });
  assert.equal(tampered.success, false);
  assert.equal(resumeApplicationSchema.safeParse({ expectedRevision: 2 }).success, true);
});

test('Scenario 26-28: Submission readiness stays blocked for incomplete & Phase 15 gate; workflow events sanitize PII & deduplicate', async () => {
  const readyState = evaluateRegistrationWorkflow(makeBaseState());
  assert.equal(readyState.readiness.canSubmit, false);
  assert.ok(readyState.readiness.blockers.some((b) => b.code === 'PHASE_15_SUBMISSION_GATE'));

  const submitted = evaluateRegistrationWorkflow(
    makeBaseState({
      application: {
        ...makeBaseState().application!,
        status: 'submitted',
        dbStage: 'review',
      },
    }),
  );
  assert.equal(submitted.readiness.readinessStatus, 'locked_status');
  assert.equal(submitted.isEditableByApplicant, false);

  clearWorkflowEventsForTest();
  clearIdempotencyCacheForTest();
  const first = await emitWorkflowEvent({
    supabase: null,
    eventType: 'application_initialized',
    idempotencyKey: 'test-key-1',
    applicationId: 'app-1',
    actorUserId: 'user-1',
    actorRole: 'applicant',
    payload: { stageId: 'identity_contact', nicNumber: '951234567V', phoneRaw: '+94771234567' },
  });
  const second = await emitWorkflowEvent({
    supabase: null,
    eventType: 'application_initialized',
    idempotencyKey: 'test-key-1',
    applicationId: 'app-1',
    actorUserId: 'user-1',
    actorRole: 'applicant',
    payload: { stageId: 'identity_contact' },
  });
  assert.equal(first.recorded, true);
  assert.equal(second.duplicate, true);
  const events = getRecentWorkflowEventsForTest();
  assert.equal(events.length, 1);
  assert.equal('nicNumber' in events[0].payload, false);
  assert.equal('phoneRaw' in events[0].payload, false);
});

test('Scenario 29-30: Multilingual dictionaries, registries, and all Phase 09 native agent tools are registered', () => {
  for (const locale of ['en', 'si', 'ta'] as const) {
    assert.ok(UI_DICTIONARIES[locale].onboardingStages.barTitle.length > 0);
    assert.ok(UI_DICTIONARIES[locale].onboardingStages.shortLabels.identity_contact.length > 0);
    assert.ok(UI_DICTIONARIES[locale].onboardingStages.shortLabels.review_consent_submission.length > 0);
  }
  assert.ok(WORKFLOW_FIELD_REGISTRY.length >= 10);
  assert.ok(WORKFLOW_DOCUMENT_REGISTRY.length >= 6);

  const toolNames = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  for (const requiredTool of [
    'get_registration_state',
    'get_registration_progress',
    'get_registration_requirements',
    'get_required_documents',
    'get_missing_documents',
    'get_required_fields',
    'get_missing_fields',
    'get_unconfirmed_categories',
    'get_pending_registration_tasks',
    'get_next_action',
    'get_allowed_actions',
    'get_submission_readiness',
    'prepare_registration_start',
    'prepare_registration_resume',
    'prepare_category_review',
    'prepare_field_update',
    'prepare_document_upload',
    'prepare_application_review',
  ]) {
    assert.ok(toolNames.has(requiredTool), `Missing Phase 09 tool: ${requiredTool}`);
  }
});
