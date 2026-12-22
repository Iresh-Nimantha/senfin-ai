import assert from 'node:assert/strict';
import test from 'node:test';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import {
  interpretAnswerDeterministically,
  sanitizeGroqExtractionCandidates,
} from '../server/questionnaire/answer-interpreter';
import {
  confirmAndPersistPreparedAnswers,
  prepareQuestionnaireAnswerUpdates,
  resetPreparedActionsForTests,
} from '../server/questionnaire/answer-persistence';
import { validateQuestionnaireAnswer } from '../server/questionnaire/answer-validator';
import { evaluateCondition } from '../server/questionnaire/conditional-visibility-engine';
import {
  analyzeDependencyGraph,
  getInvalidatedFieldsOnChange,
  QUESTION_DEPENDENCY_EDGES,
} from '../server/questionnaire/dependency-resolver';
import {
  getDraftForUser,
  resetDraftStoreForTests,
  saveDraftEntriesForUser,
} from '../server/questionnaire/draft-service';
import { shouldPreserveLeadingZeros } from '../server/questionnaire/field-component-resolver';
import { QUESTIONNAIRE_FIELD_TEMPLATES } from '../server/questionnaire/question-catalog';
import { generateAdaptiveQuestionnaire } from '../server/questionnaire/questionnaire-generator';
import { calculateQuestionnaireCompletion } from '../server/questionnaire/questionnaire-progress';
import { getOrInitReconciliationState, resetReconciliationStoresForTests } from '../server/reconciliation/repository';
import type { ReconciliationResult } from '../server/reconciliation/types';

function makeEmptyReconciliation(applicationId = 'app-p13-test', revision = 1): ReconciliationResult {
  return {
    applicationId,
    applicationRevision: revision,
    rulesVersion: '2026.12.1',
    referenceDataVersion: 'pending_approved_seed',
    fields: [],
    suggestedDefaults: [],
    conflicts: [],
    categoryInvalidations: [],
    summary: {
      totalFields: 0,
      confirmedCount: 0,
      suggestedCount: 0,
      missingCount: 0,
      conflictCount: 0,
      invalidCount: 0,
      requiresReviewCount: 0,
    },
    evaluatedAt: new Date().toISOString(),
  } as unknown as ReconciliationResult;
}

test('conditional visibility engine evaluates allowlisted operators safely and preserves unknown', () => {
  assert.equal(evaluateCondition({ op: 'always' }, {}), 'true');
  assert.equal(evaluateCondition({ op: 'never' }, {}), 'false');
  assert.equal(
    evaluateCondition({ op: 'pending_rule_approval', ruleRef: 'tax:tin' }, {}),
    'requires_review',
  );
  // Missing prerequisite MUST return 'unknown' (never false/optional)
  assert.equal(
    evaluateCondition({ op: 'equals', fieldKey: 'employment_status', value: 'employed' }, {}),
    'unknown',
  );
  assert.equal(
    evaluateCondition(
      { op: 'equals', fieldKey: 'employment_status', value: 'employed' },
      { employment_status: 'employed' },
    ),
    'true',
  );
  assert.equal(
    evaluateCondition(
      { op: 'in', fieldKey: 'employment_status', values: ['employed', 'self_employed'] },
      { employment_status: 'self_employed' },
    ),
    'true',
  );
  assert.equal(
    evaluateCondition(
      {
        op: 'all',
        conditions: [
          { op: 'equals', fieldKey: 'a', value: 'yes' },
          { op: 'equals', fieldKey: 'b', value: 'yes' },
        ],
      },
      { a: 'yes' },
    ),
    'unknown',
  );
  assert.equal(
    evaluateCondition(
      {
        op: 'any',
        conditions: [
          { op: 'equals', fieldKey: 'a', value: 'yes' },
          { op: 'equals', fieldKey: 'b', value: 'yes' },
        ],
      },
      { a: 'yes' },
    ),
    'true',
  );
});

test('dependency graph has no circular dependencies and detects synthetic cycles', () => {
  const real = analyzeDependencyGraph(QUESTION_DEPENDENCY_EDGES);
  assert.equal(real.hasCycles, false);
  assert.equal(real.cycles.length, 0);

  const synthetic = analyzeDependencyGraph([
    { sourceFieldKey: 'a', targetFieldKey: 'b', kind: 'visibility', reason: 'test' },
    { sourceFieldKey: 'b', targetFieldKey: 'c', kind: 'visibility', reason: 'test' },
    { sourceFieldKey: 'c', targetFieldKey: 'a', kind: 'visibility', reason: 'test' },
  ]);
  assert.equal(synthetic.hasCycles, true);
  assert.ok(synthetic.cycles.length >= 1);
});

test('bank change invalidates bank_branch and correspondence=same invalidates separate fields', () => {
  assert.ok(getInvalidatedFieldsOnChange('bank_name', 'Example Bank').includes('bank_branch'));
  const corrInv = getInvalidatedFieldsOnChange('correspondence_same_as_residential', 'same');
  assert.ok(corrInv.includes('correspondence_address_line1'));
  assert.ok(corrInv.includes('correspondence_city'));
  assert.ok(corrInv.includes('correspondence_postal_code'));
});

test('leading zeros are preserved strictly as strings for NIC, TIN, bank account, and postal code', () => {
  assert.equal(shouldPreserveLeadingZeros('nic_number'), true);
  assert.equal(shouldPreserveLeadingZeros('tin_number'), true);
  assert.equal(shouldPreserveLeadingZeros('dividend_bank_account'), true);
  assert.equal(shouldPreserveLeadingZeros('residential_postal_code'), true);

  const bankRes = validateQuestionnaireAnswer({
    fieldKey: 'dividend_bank_account',
    rawValue: '00123456',
    allValues: {},
    isApplicableRequired: true,
  });
  assert.equal(bankRes.valid, true);
  assert.equal(bankRes.normalizedValue, '00123456');

  const nicRes = validateQuestionnaireAnswer({
    fieldKey: 'nic_number',
    rawValue: '091234567v',
    allValues: {},
    isApplicableRequired: true,
  });
  assert.equal(nicRes.valid, true);
  assert.equal(nicRes.normalizedValue, '091234567V');

  const postalRes = validateQuestionnaireAnswer({
    fieldKey: 'residential_postal_code',
    rawValue: '00700',
    allValues: {},
    isApplicableRequired: false,
  });
  assert.equal(postalRes.valid, true);
  assert.equal(postalRes.normalizedValue, '00700');
});

test('TIN and income bands remain pending official rule approval without fabricated regexes', () => {
  const tinTmpl = QUESTIONNAIRE_FIELD_TEMPLATES.find((t) => t.fieldKey === 'tin_number');
  const incomeTmpl = QUESTIONNAIRE_FIELD_TEMPLATES.find((t) => t.fieldKey === 'income_range');
  assert.equal(tinTmpl?.requiredState, 'pending_rule_approval');
  assert.equal(tinTmpl?.validationRules.pattern, undefined);
  assert.equal(incomeTmpl?.requiredState, 'pending_rule_approval');
  assert.equal(incomeTmpl?.allowedOptions.length, 0);
});

test('compliance and consent declarations are never preselected and require explicit selection', () => {
  const qn = generateAdaptiveQuestionnaire({
    applicationId: 'app-comp-test',
    reconciliation: makeEmptyReconciliation('app-comp-test'),
    includeConfirmed: true,
  });
  const pep = qn.questions.find((q) => q.fieldKey === 'pep_declaration');
  const tax = qn.questions.find((q) => q.fieldKey === 'tax_residency_outside_sl');
  const consent = qn.questions.find((q) => q.fieldKey === 'cds_terms_consent');

  assert.equal(pep?.suggestedValue, null);
  assert.equal(pep?.currentValue, null);
  assert.equal(pep?.legalTextLocked, true);
  assert.equal(tax?.suggestedValue, null);
  assert.equal(tax?.currentValue, null);
  assert.equal(consent?.suggestedValue, null);
  assert.equal(consent?.currentValue, null);

  const consentCheck = validateQuestionnaireAnswer({
    fieldKey: 'cds_terms_consent',
    rawValue: false,
    allValues: {},
    isApplicableRequired: true,
  });
  assert.equal(consentCheck.valid, false);
  assert.equal(consentCheck.issues[0]?.code, 'EXPLICIT_CHOICE_REQUIRED');
});

test('questionnaire skips confirmed fields and translates labels across en, si, and ta', () => {
  const rec = makeEmptyReconciliation('app-skip-test');
  rec.fields.push({
    fieldKey: 'full_legal_name',
    category: 'personal',
    value: 'Nimali Silva',
    maskedValue: 'Nimali Silva',
    status: 'applicant_confirmed',
    origin: 'applicant_confirmed',
    isConfirmed: true,
    hasConflict: false,
    conflictIds: [],
    validationIssues: [],
    applicantPlainOriginLabel: { en: 'Confirmed', si: 'තහවුරු කළ', ta: 'உறுதிப்படுத்தப்பட்டது' },
    provenance: null,
  } as unknown as ReconciliationResult['fields'][number]);

  const qn = generateAdaptiveQuestionnaire({
    applicationId: 'app-skip-test',
    reconciliation: rec,
    includeConfirmed: false,
  });

  assert.equal(qn.questions.some((q) => q.fieldKey === 'full_legal_name'), false);
  assert.equal(qn.completionRequirements.skippedConfirmedCount, 1);

  for (const tmpl of QUESTIONNAIRE_FIELD_TEMPLATES) {
    assert.ok(tmpl.label.en.trim().length > 0, `${tmpl.fieldKey} missing en`);
    assert.ok(tmpl.label.si.trim().length > 0, `${tmpl.fieldKey} missing si`);
    assert.ok(tmpl.label.ta.trim().length > 0, `${tmpl.fieldKey} missing ta`);
  }
});

test('conversational interpreter blocks ambiguous replies and rejects unallowed/compliance injections', () => {
  const qn = generateAdaptiveQuestionnaire({
    applicationId: 'app-interp',
    reconciliation: makeEmptyReconciliation('app-interp'),
    includeConfirmed: true,
  });

  for (const phrase of ['Yes', 'The same one', 'I work privately', 'ඔව්', 'ஆம்']) {
    const res = interpretAnswerDeterministically({
      messageText: phrase,
      messageId: 'msg-1',
      activeQuestions: qn.questions,
    });
    assert.equal(res.clarificationNeeded, true, `Expected clarification for "${phrase}"`);
    assert.equal(res.requiresExplicitConfirmation, true);
  }

  const sanitized = sanitizeGroqExtractionCandidates(
    {
      candidates: [
        {
          fieldKey: 'admin_override_flag',
          proposedValue: true,
          sourceMessageId: 'msg-2',
          interpretationStatus: 'proposed',
          ambiguityReason: null,
          requiresConfirmation: true,
        },
        {
          fieldKey: 'pep_declaration',
          proposedValue: 'no',
          sourceMessageId: 'msg-2',
          interpretationStatus: 'proposed',
          ambiguityReason: null,
          requiresConfirmation: true,
        },
      ],
      clarificationNeeded: false,
      clarificationQuestion: null,
    },
    'msg-2',
    new Set(['employment_status', 'pep_declaration']),
  );
  assert.ok(sanitized);
  assert.equal(sanitized.candidates[0]?.interpretationStatus, 'rejected_unallowed_field');
  assert.equal(sanitized.candidates[0]?.proposedValue, null);
  assert.equal(sanitized.candidates[1]?.interpretationStatus, 'requires_clarification');
  assert.equal(sanitized.candidates[1]?.proposedValue, null);
});

test('draft store enforces ownership, stale revision check, OTP guard, and bank->branch clearing', () => {
  resetDraftStoreForTests();

  const saved = saveDraftEntriesForUser({
    applicationId: 'app-draft-1',
    ownerUserId: 'user-a',
    questionnaireId: 'qn-1',
    currentRevision: 2,
    expectedRevision: 2,
    entries: {
      bank_name: 'Bank Alpha',
      bank_branch: 'Colombo Main',
      verified_phone_number: '+94770000000',
      injected_evil_field: 'bad',
    },
  });
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.ok(saved.rejectedKeys.includes('verified_phone_number'));
    assert.ok(saved.rejectedKeys.includes('injected_evil_field'));
  }

  // Wrong owner denied
  assert.equal(getDraftForUser('app-draft-1', 'user-b'), 'forbidden');

  // Stale revision rejected
  const stale = saveDraftEntriesForUser({
    applicationId: 'app-draft-1',
    ownerUserId: 'user-a',
    questionnaireId: 'qn-1',
    currentRevision: 3,
    expectedRevision: 2,
    entries: { residential_city: 'Kandy' },
  });
  assert.equal(stale.ok, false);
  if (!stale.ok) assert.equal(stale.code, 'REVISION_CONFLICT');

  // Changing bank clears stale draft branch
  const changedBank = saveDraftEntriesForUser({
    applicationId: 'app-draft-1',
    ownerUserId: 'user-a',
    questionnaireId: 'qn-1',
    currentRevision: 2,
    expectedRevision: 2,
    entries: { bank_name: 'Bank Beta' },
  });
  assert.equal(changedBank.ok, true);
  if (changedBank.ok) {
    assert.ok(changedBank.invalidatedKeys.includes('bank_branch'));
    assert.equal(changedBank.draft.entries.bank_branch, undefined);
  }
});

test('prepare-and-confirm enforces idempotency, sensitive gate, revision conflict, and cascading clear', async () => {
  resetReconciliationStoresForTests();
  resetPreparedActionsForTests();
  resetDraftStoreForTests();

  const state = getOrInitReconciliationState('app-persist-1', 'user-1');
  assert.notEqual(state, 'forbidden');
  if (state === 'forbidden') return;

  const prep = prepareQuestionnaireAnswerUpdates({
    userId: 'user-1',
    applicationId: 'app-persist-1',
    questionnaireId: 'qn-1',
    expectedRevision: state.revision,
    currentRevision: state.revision,
    idempotencyKey: 'idem-p13-1',
    sourceType: 'applicant_entered',
    answers: {
      dividend_bank_account: '00998877',
      bank_name: 'Bank Alpha',
    },
    existingValues: { bank_branch: 'Old Branch' },
    confirmedFieldKeys: new Set(['bank_branch']),
  });
  assert.equal(prep.ok, true);
  if (!prep.ok) return;

  // Reject missing sensitive confirmation
  const blocked = await confirmAndPersistPreparedAnswers({
    supabase: null,
    userId: 'user-1',
    applicationId: 'app-persist-1',
    actionId: prep.prepared.actionId,
    idempotencyKey: 'idem-p13-1',
    expectedRevision: state.revision,
    explicitConfirmation: true,
    confirmSensitiveFields: false,
    liveOnboardingEnabled: false,
  });
  assert.equal(blocked.ok, false);
  if (!blocked.ok) assert.equal(blocked.code, 'SENSITIVE_CONFIRMATION_REQUIRED');

  // Confirm succeeds and invalidates bank_branch
  const okRes = await confirmAndPersistPreparedAnswers({
    supabase: null,
    userId: 'user-1',
    applicationId: 'app-persist-1',
    actionId: prep.prepared.actionId,
    idempotencyKey: 'idem-p13-1',
    expectedRevision: state.revision,
    explicitConfirmation: true,
    confirmSensitiveFields: true,
    liveOnboardingEnabled: false,
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.ok(okRes.confirmedFieldKeys.includes('dividend_bank_account'));
    assert.ok(okRes.invalidatedFieldKeys.includes('bank_branch'));
    assert.equal(okRes.duplicateReplay, false);
  }

  // Idempotent replay returns duplicateReplay: true
  const replay = await confirmAndPersistPreparedAnswers({
    supabase: null,
    userId: 'user-1',
    applicationId: 'app-persist-1',
    actionId: prep.prepared.actionId,
    idempotencyKey: 'idem-p13-1',
    expectedRevision: 999,
    explicitConfirmation: true,
    confirmSensitiveFields: true,
    liveOnboardingEnabled: false,
  });
  assert.equal(replay.ok, true);
  if (replay.ok) assert.equal(replay.duplicateReplay, true);
});

test('progress excludes non-applicable and unconfirmed suggestions from completed count', () => {
  const rec = makeEmptyReconciliation('app-prog-test');
  const qn = generateAdaptiveQuestionnaire({
    applicationId: 'app-prog-test',
    reconciliation: rec,
    includeConfirmed: true,
  });
  const prog = calculateQuestionnaireCompletion(qn.questions);
  assert.equal(prog.requiredCompleted, 0);
  assert.equal(prog.isComplete, false);
  assert.ok(prog.requiredTotal > 0);
});

test('all 14 Phase 13 native agent tools are registered in AGENT_TOOL_CATALOG', () => {
  const registered = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  const expected = [
    'get_questionnaire',
    'get_active_questionnaire',
    'get_missing_information',
    'get_required_questions',
    'get_conditional_questions',
    'get_question_dependencies',
    'get_questionnaire_progress',
    'get_questionnaire_draft',
    'get_allowed_question_options',
    'get_field_help',
    'get_category_collection_status',
    'prepare_questionnaire_answers',
    'prepare_answer_correction',
    'prepare_questionnaire_resume',
  ];
  for (const name of expected) {
    assert.ok(registered.has(name), `Missing registered Phase 13 tool: ${name}`);
  }
});
