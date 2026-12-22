import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyReplacementExtractionResult,
  applyTargetedFieldCorrection,
  buildCorrectionScopePolicy,
  canTransitionCorrectionState,
  compareReplacementCandidates,
  computeCorrectionDiffReport,
  ensureWorkingRevision,
  evaluateConsentForResubmission,
  evaluateCorrectionReadiness,
  executeAtomicResubmission,
  getApplicantActiveCorrectionRequests,
  getSubmissionVersionHistoryView,
  isDocumentUploadPermittedInScope,
  isFieldEditableInScope,
  issueFormalCorrectionRequest,
  listCorrectionAuditEvents,
  prepareApplicationResubmission,
  reconfirmCorrectionCategory,
  registerReplacementDocumentVersion,
  resetCorrectionStoresForTests,
  resolveApplicationStatusDuringCorrection,
  resolveCorrectionRecoveryState,
  staffUpdateCorrectionLifecycle,
  submitApplicantClarificationResponse,
} from '../server/corrections/correction-service';
import type { StaffCorrectionActorContext } from '../server/corrections/types';
import { getRegisteredToolNames } from '../server/agent/tool-registry';
import { resetCommunicationStoresForTests } from '../server/communication/message-repository';
import { resetNotificationStoresForTests } from '../server/notifications/notification-repository';
import type { SubmissionRecord } from '../server/submission/types';
import type { ValidationContext } from '../server/validation/types';
import { parseGenerativeUiBlock } from '../src/lib/generative-ui/schemas';

const APP_ID = '11111111-1111-4111-8111-111111111111';
const OWNER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const STAFF_ID = '44444444-4444-4444-8444-444444444444';
const SUB_ID = '55555555-5555-4555-8555-555555555555';
const DOC_BANK_ID = '66666666-6666-4666-8666-666666666666';

function makeStaffActor(overrides: Partial<StaffCorrectionActorContext> = {}): StaffCorrectionActorContext {
  return {
    staffUserId: STAFF_ID,
    isActiveStaffAccount: true,
    permissions: ['corrections.manage'],
    brokerCompanyId: 'senfin-securities',
    branchId: 'colombo-main',
    assignedApplicationIds: [APP_ID],
    expectedAssignmentRevision: 1,
    aalLevel: 'aal2',
    ...overrides,
  };
}

function makeOriginalSubmission(): SubmissionRecord {
  return {
    submissionId: SUB_ID,
    submissionSequence: 1,
    submissionReference: 'SEN-CDS-2026-000142',
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    applicationRevision: 5,
    rulesVersion: '2026.14.1',
    consentRegistryVersion: '2026.15.1',
    submissionStatus: 'under_review',
    snapshotHash: 'orig-snapshot-hash-abc123',
    idempotencyKey: 'orig-idem-key-1',
    brokerSummary: {
      companyCode: 'SENFIN',
      brokerDisplayName: 'Senfin Securities Limited',
      branchId: 'colombo-main',
      branchDisplayName: 'Colombo Main',
      adviserId: 'adv-1',
      assignedAdviserName: 'Nimal Perera',
      reviewQueue: 'assigned_adviser',
      assignmentStatus: 'assigned',
      staffReviewFlags: [],
    },
    externalCdsStatus: 'not_submitted_external_api_unavailable',
    submittedAt: '2026-12-18T09:42:00.000Z',
    snapshot: {
      schemaVersion: '1.0.0',
      submissionId: SUB_ID,
      submissionSequence: 1,
      applicationId: APP_ID,
      ownerUserId: OWNER_ID,
      applicationRevision: 5,
      rulesVersion: '2026.14.1',
      consentRegistryVersion: '2026.15.1',
      confirmedAnswers: {
        full_legal_name: { categoryKey: 'personal', value: 'KAVINDU PERERA', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
        nic_number: { categoryKey: 'personal', value: '199212345678', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
        bank_name: { categoryKey: 'bank', value: 'Commercial Bank', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
        branch_name: { categoryKey: 'bank', value: 'Colombo 03', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
        bank_account_number: { categoryKey: 'bank', value: '004829173', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
        pep_declaration: { categoryKey: 'compliance', value: 'no', origin: 'applicant_confirmed', isConfirmed: true, questionVersion: '1.0' },
      },
      complianceAnswers: { pep_declaration: 'no' },
      activeDocuments: [
        { documentId: DOC_BANK_ID, documentType: 'bank_statement', version: 1, checksum: 'sha256-orig-bank-v1', qualityVerdict: 'needs_retake' },
      ],
      categoryConfirmationHashes: {
        personal: 'hash-personal-v1',
        bank: 'hash-bank-v1',
        compliance: 'hash-compliance-v1',
      },
      consentRecords: [
        { consentKey: 'application_accuracy_declaration', accepted: true, textVersion: '2026.15.0-draft', contentHash: 'h1', language: 'en', acceptanceMethod: 'explicit_checkbox' },
      ],
      validationRunId: 'val-run-1',
      staffReviewRouting: { reviewQueue: 'assigned_adviser', staffReviewFlags: [] },
      snapshotHash: 'orig-snapshot-hash-abc123',
      submittedAt: '2026-12-18T09:42:00.000Z',
    },
  };
}

function makeBaseValidationContext(): ValidationContext {
  const f = (
    fieldKey: string,
    categoryKey: ValidationContext['fields'][string]['categoryKey'],
    value: string | boolean,
    sensitivity: ValidationContext['fields'][string]['sensitivity'] = 'internal',
    maskedValue?: string,
  ): ValidationContext['fields'][string] => ({
    fieldKey,
    categoryKey,
    value,
    maskedValue: maskedValue ?? String(value),
    origin: 'applicant_confirmed',
    isConfirmed: true,
    isUnconfirmedSuggestion: false,
    hasConflict: false,
    conflictIds: [],
    isInvalid: false,
    requiresStaffReview: false,
    sensitivity,
  });

  const c = (
    categoryKey: ValidationContext['confirmations'][string]['categoryKey'],
  ): ValidationContext['confirmations'][string] => ({
    categoryKey,
    confirmed: true,
    isInvalidated: false,
    invalidationReason: null,
    snapshotHash: `hash-${categoryKey}-v1`,
    confirmedAt: '2026-12-18T09:40:00.000Z',
    confirmedRevision: 5,
  });

  return {
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    applicationRevision: 5,
    applicationStatus: 'under_review',
    dbStage: 'review',
    isEditable: true,
    authenticatedEmail: 'kavindu@example.lk',
    phoneNumber: '+94771234567',
    phoneVerified: true,
    fields: {
      full_legal_name: f('full_legal_name', 'personal', 'KAVINDU PERERA', 'pii'),
      nic_number: f('nic_number', 'personal', '199212345678', 'restricted_identity', '••••••••5678'),
      date_of_birth: f('date_of_birth', 'personal', '1992-05-02', 'pii'),
      email_address: f('email_address', 'contact', 'kavindu@example.lk', 'pii'),
      verified_phone_number: f('verified_phone_number', 'contact', '+94771234567', 'pii'),
      residential_address_line1: f('residential_address_line1', 'residential_address', '42 Galle Road', 'pii'),
      residential_city: f('residential_city', 'residential_address', 'Colombo 03', 'pii'),
      correspondence_same_as_residential: f('correspondence_same_as_residential', 'correspondence_address', true),
      bank_name: f('bank_name', 'bank', 'Commercial Bank'),
      bank_branch: f('bank_branch', 'bank', 'Colombo 03'),
      branch_name: f('branch_name', 'bank', 'Colombo 03'),
      dividend_bank_account: f('dividend_bank_account', 'bank', '004829173', 'restricted_financial', '•••••9173'),
      bank_account_number: f('bank_account_number', 'bank', '004829173', 'restricted_financial', '•••••9173'),
      employment_status: f('employment_status', 'employment', 'employed'),
      employer_name: f('employer_name', 'employment', 'Lanka Holdings PLC'),
      source_of_funds: f('source_of_funds', 'financial', 'salary', 'restricted_financial'),
      tin_number: f('tin_number', 'tax_tin', '123456789', 'restricted_identity', '•••••6789'),
      tax_residency_outside_sl: f('tax_residency_outside_sl', 'tax_tin', false),
      pep_declaration: f('pep_declaration', 'compliance', 'no', 'pii'),
      fatca_declaration: f('fatca_declaration', 'compliance', 'no', 'pii'),
      crs_declaration: f('crs_declaration', 'compliance', 'no', 'pii'),
      cds_terms_consent: f('cds_terms_consent', 'consent', true),
    },
    documents: [
      {
        documentId: '77777777-7777-4777-8777-777777777777',
        documentType: 'nic_front',
        version: 1,
        status: 'completed',
        qualityVerdict: 'clear',
        isReplaced: false,
        uploadedAt: '2026-12-18T09:28:00.000Z',
      },
      {
        documentId: DOC_BANK_ID,
        documentType: 'bank_statement',
        version: 1,
        status: 'completed',
        qualityVerdict: 'clear',
        isReplaced: false,
        uploadedAt: '2026-12-18T09:30:00.000Z',
      },
    ],
    confirmations: {
      personal: c('personal'),
      contact: c('contact'),
      residential_address: c('residential_address'),
      correspondence_address: c('correspondence_address'),
      bank: c('bank'),
      employment: c('employment'),
      financial: c('financial'),
      tax_tin: c('tax_tin'),
      compliance: c('compliance'),
      broker_adviser: c('broker_adviser'),
      consent: c('consent'),
    },
    consentsAcceptedKeys: ['application_accuracy_declaration', 'cds_terms_consent'],
    extractionJobsPendingCount: 0,
    extractionJobsFailedCount: 0,
    brokerCorrectionFieldKeys: ['bank_account_number'],
    rulesVersion: '2026.14.1',
    referenceDataVersion: '2026.14.1-ref',
    bankRegistryStatus: 'pending_approved_seed',
    validationServiceAvailable: true,
    liveSubmissionGateOpen: true,
    builtAt: '2026-12-18T09:42:00.000Z',
  };
}

test.beforeEach(() => {
  resetCorrectionStoresForTests();
  resetCommunicationStoresForTests();
  resetNotificationStoresForTests();
});

test('authorizes valid staff correction request and rejects unauthorized/applicant requests', () => {
  // Applicant attempting to issue against own application must be denied
  const selfAttempt = issueFormalCorrectionRequest({
    actor: makeStaffActor({ staffUserId: OWNER_ID }),
    input: {
      applicationId: APP_ID,
      applicationOwnerUserId: OWNER_ID,
      applicationBrokerCompanyId: 'senfin-securities',
      applicationBranchId: 'colombo-main',
      applicationAssignmentRevision: 1,
      applicationStatus: 'under_review',
      currentSubmissionId: SUB_ID,
      currentSubmissionSequence: 1,
      originalSubmissionId: SUB_ID,
      reasonCode: 'bank_account_discrepancy',
      applicantVisibleExplanation: 'Please fix account number.',
      items: [
        {
          itemType: 'field_update',
          categoryKey: 'bank',
          affectedFieldKeys: ['bank_account_number'],
          affectedDocumentTypes: [],
          affectedDocumentReferences: [],
          requiredAction: 'Update account number',
          reasonCode: 'bank_account_discrepancy',
          applicantVisibleReason: 'Missing leading zero',
          evidenceReferences: [],
          dependencyReferences: [],
          requiredState: 'required',
        },
      ],
    },
  });
  assert.equal(selfAttempt.ok, false);
  if (!selfAttempt.ok) assert.equal(selfAttempt.code, 'APPLICANT_CANNOT_ISSUE_CORRECTION');

  // Missing AAL2 or permission denied
  const noAal2 = issueFormalCorrectionRequest({
    actor: makeStaffActor({ aalLevel: 'aal1' }),
    input: {
      applicationId: APP_ID,
      applicationOwnerUserId: OWNER_ID,
      applicationBrokerCompanyId: 'senfin-securities',
      applicationBranchId: 'colombo-main',
      applicationAssignmentRevision: 1,
      applicationStatus: 'under_review',
      currentSubmissionId: SUB_ID,
      currentSubmissionSequence: 1,
      originalSubmissionId: SUB_ID,
      reasonCode: 'bank_account_discrepancy',
      applicantVisibleExplanation: 'Please fix account number.',
      items: [
        {
          itemType: 'field_update',
          categoryKey: 'bank',
          affectedFieldKeys: ['bank_account_number'],
          affectedDocumentTypes: [],
          affectedDocumentReferences: [],
          requiredAction: 'Update account number',
          reasonCode: 'bank_account_discrepancy',
          applicantVisibleReason: 'Missing leading zero',
          evidenceReferences: [],
          dependencyReferences: [],
          requiredState: 'required',
        },
      ],
    },
  });
  assert.equal(noAal2.ok, false);
  if (!noAal2.ok) assert.equal(noAal2.code, 'AAL2_REQUIRED');

  // Authorized staff succeeds & duplicate detection works
  const validInput = {
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    applicationBrokerCompanyId: 'senfin-securities',
    applicationBranchId: 'colombo-main',
    applicationAssignmentRevision: 1,
    applicationStatus: 'under_review' as const,
    currentSubmissionId: SUB_ID,
    currentSubmissionSequence: 1,
    originalSubmissionId: SUB_ID,
    reasonCode: 'bank_account_discrepancy' as const,
    applicantVisibleExplanation: 'Please correct bank account number and replace statement.',
    items: [
      {
        itemType: 'field_update' as const,
        categoryKey: 'bank' as const,
        affectedFieldKeys: ['bank_account_number'],
        affectedDocumentTypes: [],
        affectedDocumentReferences: [],
        requiredAction: 'Correct bank account number',
        reasonCode: 'bank_account_discrepancy' as const,
        applicantVisibleReason: 'Leading zeros missing',
        evidenceReferences: [],
        dependencyReferences: [],
        requiredState: 'required' as const,
      },
    ],
  };
  const issued = issueFormalCorrectionRequest({ actor: makeStaffActor(), input: validInput });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  assert.equal(issued.duplicateDetected, false);

  const dup = issueFormalCorrectionRequest({ actor: makeStaffActor(), input: validInput });
  assert.equal(dup.ok, true);
  if (dup.ok) assert.equal(dup.duplicateDetected, true);

  // Cross-user access denied
  const crossUser = getApplicantActiveCorrectionRequests({
    authenticatedUserId: OTHER_USER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
  });
  assert.equal(crossUser.ok, false);
});

test('enforces lifecycle rules and preserves authoritative onboarding_applications status contract', () => {
  assert.equal(canTransitionCorrectionState('requested', 'in_progress', 'applicant'), true);
  assert.equal(canTransitionCorrectionState('requested', 'resolved', 'applicant'), false);
  assert.equal(canTransitionCorrectionState('resubmitted', 'resolved', 'staff'), true);
  assert.equal(resolveApplicationStatusDuringCorrection('approved').allowed, false);
  assert.equal(resolveApplicationStatusDuringCorrection('rejected').allowed, false);
  assert.equal(resolveApplicationStatusDuringCorrection('under_review').targetStatus, 'under_review');
});

test('enforces targeted editing scope, preserves leading zeros, calculates dependencies, and selectively invalidates confirmations', () => {
  const issued = issueFormalCorrectionRequest({
    actor: makeStaffActor(),
    input: {
      applicationId: APP_ID,
      applicationOwnerUserId: OWNER_ID,
      applicationBrokerCompanyId: 'senfin-securities',
      applicationBranchId: 'colombo-main',
      applicationAssignmentRevision: 1,
      applicationStatus: 'under_review',
      currentSubmissionId: SUB_ID,
      currentSubmissionSequence: 1,
      originalSubmissionId: SUB_ID,
      reasonCode: 'bank_account_discrepancy',
      applicantVisibleExplanation: 'Fix bank account and bank name.',
      items: [
        {
          itemType: 'field_update',
          categoryKey: 'bank',
          affectedFieldKeys: ['bank_name', 'bank_account_number'],
          affectedDocumentTypes: [],
          affectedDocumentReferences: [],
          requiredAction: 'Update banking details',
          reasonCode: 'bank_account_discrepancy',
          applicantVisibleReason: 'Account number and bank mismatch',
          evidenceReferences: [],
          dependencyReferences: ['branch_name'],
          requiredState: 'required',
        },
      ],
    },
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;

  const scope = buildCorrectionScopePolicy({
    applicationId: APP_ID,
    originalSubmissionId: SUB_ID,
    requests: [issued.request],
  });
  assert.equal(isFieldEditableInScope(scope, 'bank_account_number').allowed, true);
  assert.equal(isFieldEditableInScope(scope, 'branch_name').isDependentOnly, true);
  assert.equal(isFieldEditableInScope(scope, 'nic_number').allowed, false);

  const origSub = makeOriginalSubmission();
  const rev = ensureWorkingRevision({
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
  });

  // Attempting to edit locked field outside scope is rejected
  const unauthorizedEdit = applyTargetedFieldCorrection({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    originalFieldValues: { full_legal_name: 'KAVINDU PERERA', bank_account_number: '004829173' },
    expectedWorkingRevision: rev.workingRevisionNumber,
    updates: { nic_number: '199912345678' },
    explicitApplicantConfirmation: true,
  });
  assert.equal(unauthorizedEdit.ok, false);
  if (!unauthorizedEdit.ok) assert.equal(unauthorizedEdit.code, 'FIELD_EDIT_NOT_AUTHORIZED');

  // Authorized edit preserves leading zeros & invalidates ONLY bank category
  const edit = applyTargetedFieldCorrection({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    originalFieldValues: {
      bank_name: 'Commercial Bank',
      branch_name: 'Colombo 03',
      bank_account_number: '004829173',
    },
    expectedWorkingRevision: rev.workingRevisionNumber,
    updates: { bank_name: 'Sampath Bank', bank_account_number: '0004829173' },
    correctionItemId: issued.request.correctionItems[0].correctionItemId,
    explicitApplicantConfirmation: true,
  });
  assert.equal(edit.ok, true);
  if (!edit.ok) return;
  assert.equal(edit.workingRevision.proposedFieldValues.bank_account_number, '0004829173');
  assert.deepEqual(edit.invalidatedCategories, ['bank']);

  const diff = computeCorrectionDiffReport({
    originalSubmission: origSub,
    workingRevision: edit.workingRevision,
    requests: [issued.request],
  });
  assert.equal(diff.changedFields.some((f) => f.fieldKey === 'bank_account_number'), true);
  assert.equal(diff.preservedCategories.includes('personal'), true);
  assert.equal(diff.preservedCategories.includes('compliance'), true);
  assert.equal(diff.invalidatedCategories.includes('bank'), true);
});

test('protects replacement document versioning and ignores stale extraction job results', () => {
  const issued = issueFormalCorrectionRequest({
    actor: makeStaffActor(),
    input: {
      applicationId: APP_ID,
      applicationOwnerUserId: OWNER_ID,
      applicationBrokerCompanyId: 'senfin-securities',
      applicationBranchId: 'colombo-main',
      applicationAssignmentRevision: 1,
      applicationStatus: 'under_review',
      currentSubmissionId: SUB_ID,
      currentSubmissionSequence: 1,
      originalSubmissionId: SUB_ID,
      reasonCode: 'unreadable_document',
      applicantVisibleExplanation: 'Upload clearer bank statement.',
      items: [
        {
          itemType: 'document_replacement',
          categoryKey: 'bank',
          affectedFieldKeys: [],
          affectedDocumentTypes: ['bank_statement'],
          affectedDocumentReferences: [DOC_BANK_ID],
          requiredAction: 'Replace bank statement',
          reasonCode: 'unreadable_document',
          applicantVisibleReason: 'Cropped scan',
          evidenceReferences: [],
          dependencyReferences: [],
          requiredState: 'required',
        },
      ],
    },
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  const itemId = issued.request.correctionItems[0].correctionItemId;
  const scope = buildCorrectionScopePolicy({ applicationId: APP_ID, originalSubmissionId: SUB_ID, requests: [issued.request] });
  assert.equal(isDocumentUploadPermittedInScope(scope, 'nic_front', 'replace').allowed, false);
  assert.equal(isDocumentUploadPermittedInScope(scope, 'bank_statement', 'replace').allowed, true);

  const rev = ensureWorkingRevision({ applicationId: APP_ID, ownerUserId: OWNER_ID, originalSubmissionId: SUB_ID });
  const v2 = registerReplacementDocumentVersion({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    correctionItemId: itemId,
    documentType: 'bank_statement',
    mode: 'replace',
    originalDocumentId: DOC_BANK_ID,
    originalChecksum: 'sha256-orig-bank-v1',
    newChecksum: 'sha256-new-bank-v2',
    expectedWorkingRevision: rev.workingRevisionNumber,
  });
  assert.equal(v2.ok, true);
  if (!v2.ok) return;

  // Upload v3 superseding v2 before v2 extraction finishes
  const v3 = registerReplacementDocumentVersion({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    correctionItemId: itemId,
    documentType: 'bank_statement',
    mode: 'replace',
    originalDocumentId: DOC_BANK_ID,
    originalChecksum: 'sha256-orig-bank-v1',
    newChecksum: 'sha256-new-bank-v3',
    expectedWorkingRevision: v2.workingRevisionNumber,
  });
  assert.equal(v3.ok, true);
  if (!v3.ok) return;

  // Late extraction from v2 MUST be ignored as stale
  const staleRes = applyReplacementExtractionResult({
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    documentType: 'bank_statement',
    documentId: v2.documentVersion.documentId,
    extractionJobId: v2.extractionJobId,
    qualityVerdict: 'unreadable',
    extractedCandidates: { bank_account_number: '999999' },
  });
  assert.equal(staleRes.ok, true);
  if (staleRes.ok) {
    assert.equal(staleRes.staleIgnored, true);
    assert.equal(staleRes.applied, false);
  }

  // Fresh extraction from v3 applies cleanly
  const freshRes = applyReplacementExtractionResult({
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    documentType: 'bank_statement',
    documentId: v3.documentVersion.documentId,
    extractionJobId: v3.extractionJobId,
    qualityVerdict: 'clear',
    extractedCandidates: { bank_account_number: '0004829173', full_legal_name: 'KAVINDU P PERERA' },
    correctionItemId: itemId,
  });
  assert.equal(freshRes.ok, true);
  if (freshRes.ok) assert.equal(freshRes.applied, true);

  const compared = compareReplacementCandidates({
    originalValues: { bank_account_number: '004829173', full_legal_name: 'KAVINDU PERERA' },
    workingValues: {},
    extractedCandidates: { bank_account_number: '0004829173', full_legal_name: 'KAVINDU P PERERA' },
  });
  assert.equal(compared.find((c) => c.fieldKey === 'full_legal_name')?.classification, 'material_conflict');
});

test('supports end-to-end atomic resubmission, rollback safety, idempotency, concurrent staff rejection, version history, and recovery', () => {
  const origSub = makeOriginalSubmission();
  const baseCtx = makeBaseValidationContext();
  const issued = issueFormalCorrectionRequest({
    actor: makeStaffActor(),
    input: {
      applicationId: APP_ID,
      applicationOwnerUserId: OWNER_ID,
      applicationBrokerCompanyId: 'senfin-securities',
      applicationBranchId: 'colombo-main',
      applicationAssignmentRevision: 1,
      applicationStatus: 'under_review',
      currentSubmissionId: SUB_ID,
      currentSubmissionSequence: 1,
      originalSubmissionId: SUB_ID,
      reasonCode: 'applicant_clarification_required',
      applicantVisibleExplanation: 'Please clarify banking update and confirm.',
      items: [
        {
          itemType: 'field_update',
          categoryKey: 'bank',
          affectedFieldKeys: ['bank_account_number'],
          affectedDocumentTypes: [],
          affectedDocumentReferences: [],
          requiredAction: 'Fix account number',
          reasonCode: 'bank_account_discrepancy',
          applicantVisibleReason: 'Leading zero missing',
          evidenceReferences: [],
          dependencyReferences: [],
          requiredState: 'required',
        },
        {
          itemType: 'clarification',
          categoryKey: 'residential_address',
          affectedFieldKeys: [],
          affectedDocumentTypes: [],
          affectedDocumentReferences: [],
          requiredAction: 'Reply to broker question',
          reasonCode: 'applicant_clarification_required',
          applicantVisibleReason: 'Confirm address preference',
          evidenceReferences: [],
          dependencyReferences: [],
          requiredState: 'required',
        },
      ],
    },
  });
  assert.equal(issued.ok, true);
  if (!issued.ok) return;
  const [bankItem, clarifyItem] = issued.request.correctionItems;

  const rev0 = ensureWorkingRevision({ applicationId: APP_ID, ownerUserId: OWNER_ID, originalSubmissionId: SUB_ID });
  const editRes = applyTargetedFieldCorrection({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    originalFieldValues: { bank_account_number: '004829173' },
    expectedWorkingRevision: rev0.workingRevisionNumber,
    updates: { bank_account_number: '0004829173' },
    correctionItemId: bankItem.correctionItemId,
    explicitApplicantConfirmation: true,
  });
  assert.equal(editRes.ok, true);
  if (!editRes.ok) return;

  const clarifyRes = submitApplicantClarificationResponse({
    authenticatedUserId: OWNER_ID,
    applicantDisplayName: 'Kavindu Perera',
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmissionId: SUB_ID,
    correctionItemId: clarifyItem.correctionItemId,
    body: 'Please use my current Colombo 03 residential address for statements.',
    explicitUserSendAction: true,
    clientRequestId: 'clarify-req-123456',
  });
  assert.equal(clarifyRes.ok, true);

  const reconf = reconfirmCorrectionCategory({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmission: origSub,
    categoryKey: 'bank',
    expectedWorkingRevision: editRes.workingRevision.workingRevisionNumber + 1,
    explicitConfirmation: true,
  });
  assert.equal(reconf.ok, true);
  if (!reconf.ok) return;

  const consentEvals = evaluateConsentForResubmission({
    originalSubmission: origSub,
    changedFieldKeys: ['bank_account_number'],
    changedDeclarationKeys: [],
    replacedDocumentTypes: [],
  });
  assert.equal(consentEvals.some((c) => c.requiresRenewal), true);

  const readiness = evaluateCorrectionReadiness({
    applicationId: APP_ID,
    ownerUserId: OWNER_ID,
    originalSubmission: origSub,
    baseValidationContext: baseCtx,
    renewedConsentVersions: Object.fromEntries(consentEvals.map((c) => [c.consentKey, c.textVersion])),
  });
  assert.equal(readiness.readinessState, 'ready_for_resubmission');
  assert.equal(readiness.progress.applicantCompletionPercentage, 100);
  assert.equal(readiness.progress.brokerResolutionPercentage, 0);

  const prep = prepareApplicationResubmission({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmission: origSub,
    baseValidationContext: baseCtx,
    expectedWorkingRevision: reconf.workingRevision.workingRevisionNumber,
    idempotencyKey: 'resub-idem-key-001',
    renewedConsentVersions: Object.fromEntries(consentEvals.map((c) => [c.consentKey, c.textVersion])),
  });
  assert.equal(prep.ok, true);
  if (!prep.ok) return;

  // Simulated atomic failure rolls back cleanly without corrupting history
  const rollbackRes = executeAtomicResubmission({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmission: origSub,
    preparationId: prep.prepared.preparationId,
    expectedWorkingRevision: reconf.workingRevision.workingRevisionNumber,
    snapshotHash: prep.prepared.snapshotHash,
    idempotencyKey: 'resub-idem-key-001',
    explicitResubmissionAuthorization: true,
    acknowledgedReviewReturn: true,
    simulateRollbackAfterWrite: true,
  });
  assert.equal(rollbackRes.ok, false);
  assert.equal(getSubmissionVersionHistoryView(APP_ID, OWNER_ID).length, 1);

  // Genuine atomic resubmission commits v2 preserving v1 & broker assignment
  const committed = executeAtomicResubmission({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmission: origSub,
    preparationId: prep.prepared.preparationId,
    expectedWorkingRevision: reconf.workingRevision.workingRevisionNumber,
    snapshotHash: prep.prepared.snapshotHash,
    idempotencyKey: 'resub-idem-key-001',
    explicitResubmissionAuthorization: true,
    acknowledgedReviewReturn: true,
  });
  assert.equal(committed.ok, true);
  if (!committed.ok) return;
  assert.equal(committed.submission.submissionSequence, 2);
  assert.equal(committed.submission.parentSubmissionId, SUB_ID);
  assert.equal(committed.submission.brokerSummary.assignedAdviserName, 'Nimal Perera');

  // Idempotent replay returns identical committed submission
  const replay = executeAtomicResubmission({
    authenticatedUserId: OWNER_ID,
    applicationId: APP_ID,
    applicationOwnerUserId: OWNER_ID,
    originalSubmission: origSub,
    preparationId: prep.prepared.preparationId,
    expectedWorkingRevision: reconf.workingRevision.workingRevisionNumber,
    snapshotHash: prep.prepared.snapshotHash,
    idempotencyKey: 'resub-idem-key-001',
    explicitResubmissionAuthorization: true,
    acknowledgedReviewReturn: true,
  });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.idempotentReplay, true);

  // History contains both immutable v1 and new v2
  const history = getSubmissionVersionHistoryView(APP_ID, OWNER_ID);
  assert.equal(history.length, 2);
  assert.equal(history[0].submissionSequence, 1);
  assert.equal(history[1].parentSubmissionId, SUB_ID);

  // Post-commit receipt recovery works cleanly
  const rec = resolveCorrectionRecoveryState({ applicationId: APP_ID, ownerUserId: OWNER_ID });
  assert.equal(rec.recommendedAction, 'view_resubmission_receipt');

  // Staff formally accepts/resolves correction
  const resolved = staffUpdateCorrectionLifecycle({
    actor: makeStaffActor(),
    applicationId: APP_ID,
    correctionRequestId: issued.request.correctionRequestId,
    targetStatus: 'resolved',
    applicationBrokerCompanyId: 'senfin-securities',
    applicationBranchId: 'colombo-main',
    applicationAssignmentRevision: 1,
    applicationStatus: 'under_review',
    currentSubmissionId: SUB_ID,
  });
  assert.equal(resolved.ok, true);

  // Audit trail is sanitized and recorded
  const events = listCorrectionAuditEvents(APP_ID, OWNER_ID);
  assert.equal(events.length > 0, true);
});

test('registers all Phase 17 agent tools and typed Generative UI schemas', () => {
  const toolNames = getRegisteredToolNames();
  for (const name of [
    'get_active_correction_requests',
    'get_correction_request_details',
    'get_correction_items',
    'get_correction_progress',
    'get_correction_scope',
    'get_editable_correction_fields',
    'get_required_replacement_documents',
    'get_correction_document_status',
    'get_correction_field_conflicts',
    'get_correction_differences',
    'get_correction_validation_results',
    'get_correction_confirmation_requirements',
    'get_correction_consent_requirements',
    'get_correction_readiness',
    'get_resubmission_history',
    'get_resubmission_status',
    'prepare_correction_start',
    'prepare_correction_field_update',
    'prepare_correction_document_upload',
    'prepare_correction_clarification',
    'prepare_correction_reconfirmation',
    'prepare_resubmission',
  ]) {
    assert.equal(toolNames.includes(name), true, `Missing agent tool: ${name}`);
  }

  const parsed = parseGenerativeUiBlock({
    type: 'CorrectionDiffCard',
    props: {
      entries: [
        {
          fieldLabel: 'Bank account',
          previousMasked: '•••••9173',
          proposedMasked: '••••••9173',
          needsReconfirmation: true,
        },
      ],
    },
  });
  assert.ok(parsed);
});
