import test from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';
import { compareAccountHolderName } from '../server/reconciliation/account-holder-matcher';
import { calculateAgeYears } from '../server/reconciliation/age-calculator';
import { compareSriLankanAddresses } from '../server/reconciliation/address-matcher';
import { normalizeSriLankanAddress } from '../server/reconciliation/address-normalizer';
import {
  listApprovedBanks,
  matchBankReference,
} from '../server/reconciliation/bank-reference-service';
import {
  listBranchesForBank,
  matchBranchWithinBank,
} from '../server/reconciliation/branch-reference-service';
import { resolveFieldCandidates } from '../server/reconciliation/candidate-resolver';
import {
  buildCategorySnapshot,
  evaluateCategoryInvalidations,
} from '../server/reconciliation/confirmation-invalidation';
import { applyConflictResolution } from '../server/reconciliation/conflict-resolution-service';
import { validateIsoOrRawDate } from '../server/reconciliation/date-validator';
import { evaluateReconciliationCases } from '../server/reconciliation/evaluation';
import { compareSriLankanNames } from '../server/reconciliation/name-matcher';
import { normalizeNameForComparison } from '../server/reconciliation/name-normalizer';
import { parseSriLankanName } from '../server/reconciliation/name-parser';
import { deriveFromSriLankanNic } from '../server/reconciliation/nic-derivation-service';
import { runReconciliationEngine } from '../server/reconciliation/reconciliation-service';
import {
  generateSafeSmartDefaults,
  isSmartDefaultProhibited,
  PROHIBITED_SMART_DEFAULT_FIELDS,
} from '../server/reconciliation/smart-defaults-engine';
import {
  getSourcePriorityRank,
  isOriginAllowedForField,
} from '../server/reconciliation/source-priority-policy';
import { validateAndReconcileTin } from '../server/reconciliation/tin-validator';
import type {
  BankReferenceRecord,
  BranchReferenceRecord,
  ReconciliationCandidate,
} from '../server/reconciliation/types';

function makeDocCandidate(overrides: Partial<ReconciliationCandidate>): ReconciliationCandidate {
  return {
    candidateId: overrides.candidateId ?? 'cand-1',
    fieldKey: overrides.fieldKey ?? 'full_legal_name',
    value: overrides.value ?? 'Kasun Amal Perera',
    normalizedValue: overrides.normalizedValue ?? overrides.value ?? 'Kasun Amal Perera',
    maskedValue: overrides.maskedValue ?? overrides.value ?? 'Kasun Amal Perera',
    origin: overrides.origin ?? 'document_extracted',
    sourceLabel: overrides.sourceLabel ?? 'NIC front',
    documentId: overrides.documentId ?? '11111111-1111-4111-8111-111111111111',
    documentType: overrides.documentType ?? 'nic_front',
    documentVersion: overrides.documentVersion ?? 1,
    sourcePage: overrides.sourcePage ?? 1,
    extractionMethod: overrides.extractionMethod ?? 'tesseract_ocr',
    dependencyGroup: overrides.dependencyGroup ?? 'ocr',
    isDerived: overrides.isDerived ?? false,
    derivedFromFieldKey: overrides.derivedFromFieldKey ?? null,
    isReferenceMatch: overrides.isReferenceMatch ?? false,
    referenceVersion: overrides.referenceVersion ?? null,
    validationStatus: overrides.validationStatus ?? 'valid',
    uncertaintyReasons: overrides.uncertaintyReasons ?? [],
    observedAt: overrides.observedAt ?? '2026-12-22T04:00:00.000Z',
    ruleVersion: overrides.ruleVersion ?? '2026.12.1',
  };
}

// ---------------------------------------------------------------------------
// 1. Name normalization, parsing & matching
// ---------------------------------------------------------------------------
test('Name normalizer preserves Sinhala/Tamil scripts while stripping ZWNJ/ZWJ only in comparison key', () => {
  const sinWithZwnj = 'කසුන්\u200C පෙරේරා';
  const norm = normalizeNameForComparison(sinWithZwnj);
  assert.equal(norm.displayPreserved, sinWithZwnj.normalize('NFC'));
  assert.equal(norm.comparisonKey.includes('\u200C'), false);
  assert.equal(norm.script, 'sinhala');

  const cmp = compareSriLankanNames('කසුන්\u200C පෙරේරා', 'කසුන් පෙරේරා');
  assert.equal(cmp.outcome, 'normalized_match');

  const tam = normalizeNameForComparison('கார்த்திக்\u200C நடராஜா');
  assert.equal(tam.script, 'tamil');
  assert.equal(tam.comparisonKey.includes('\u200C'), false);
});

test('Sri Lankan name parser handles single-word, multi-word, hyphenated, prefixes, suffixes, already-initialed, and non-Latin', () => {
  const basic = parseSriLankanName('Mr. Kasun Amal Perera');
  assert.equal(basic.suggestedNameWithInitials, 'K. A. Perera');
  assert.equal(basic.suggestedSurname, 'Perera');
  assert.equal(basic.requiresApplicantConfirmation, true);

  const single = parseSriLankanName('Nimal');
  assert.equal(single.isUncertain, true);
  assert.ok(single.uncertaintyReasons.includes('single_word_name_confirm_surname'));

  const multi = parseSriLankanName('Hewa Witharanalage Kasun Amal Perera');
  assert.equal(multi.isUncertain, true);
  assert.ok(multi.uncertaintyReasons.includes('multi_word_name_confirm_surname_boundary'));

  const hyphen = parseSriLankanName('Anne-Marie Silva-Perera Jr');
  assert.equal(hyphen.suggestedNameWithInitials, 'A.M. Silva-Perera Jr');
  assert.equal(hyphen.suggestedSurname, 'Silva-Perera Jr');
  assert.ok(hyphen.uncertaintyReasons.includes('hyphenated_surname_preserved'));

  const alreadyInitials = parseSriLankanName('K. A. Perera');
  assert.ok(alreadyInitials.uncertaintyReasons.includes('already_contains_initials_confirm_full_name'));

  const sinhala = parseSriLankanName('කසුන් පෙරේරා');
  assert.equal(sinhala.isUncertain, true);
  assert.equal(sinhala.suggestedNameWithInitials, null);
  assert.equal(sinhala.originalPreserved, 'කසුන් පෙරේරා');
});

test('Name matcher distinguishes exact, normalized, compatible initials, reordered, cross-script, and Google profile conflict', () => {
  assert.equal(compareSriLankanNames('Kasun Perera', 'Kasun Perera').outcome, 'exact_match');
  assert.equal(compareSriLankanNames('MR. KASUN  PERERA.', 'kasun perera').outcome, 'normalized_match');
  assert.equal(compareSriLankanNames('K. A. Perera', 'Kasun Amal Perera').outcome, 'compatible_format');
  assert.equal(compareSriLankanNames('Perera Kasun', 'Kasun Perera').outcome, 'compatible_format');
  assert.equal(compareSriLankanNames('කසුන් පෙරේරා', 'Kasun Perera').outcome, 'possible_match');
  assert.equal(
    compareSriLankanNames('Johnny Tech', 'Kasun Amal Perera', { isGoogleProfileComparison: true }).outcome,
    'conflicting',
  );
  assert.equal(compareSriLankanNames('', 'Kasun Perera').outcome, 'insufficient_information');
});

// ---------------------------------------------------------------------------
// 2. NIC derivation, date validation & age calculation
// ---------------------------------------------------------------------------
test('NIC derivation supports old 9+V/X, new 12-digit, leading zeros, separates derived vs visible DOB, detects mismatch', () => {
  const oldAligned = deriveFromSriLankanNic({
    nicValue: '001234567V',
    visibleDob: '1900-05-02',
  });
  assert.equal(oldAligned.parsed.normalizedValue, '001234567V');
  assert.equal(oldAligned.derivedDateOfBirth, '1900-05-02');
  assert.equal(oldAligned.dobComparisonStatus, 'aligned');

  const newMismatch = deriveFromSriLankanNic({
    nicValue: '199250100123',
    visibleDob: '1992-05-10',
  });
  assert.equal(newMismatch.parsed.format, 'new_12_digit');
  assert.equal(newMismatch.derivedDateOfBirth, '1992-01-01');
  assert.equal(newMismatch.dobComparisonStatus, 'mismatch');

  const invalidNic = deriveFromSriLankanNic({ nicValue: '12345' });
  assert.equal(invalidNic.parsed.validFormat, false);
});

test('Date validator & age calculator handle Asia/Colombo timezone, leap-day birthdays, and reject future dates', () => {
  const future = validateIsoOrRawDate('2099-01-01', { referenceDateIso: '2026-12-22' });
  assert.equal(future.status, 'future_date');
  assert.equal(future.valid, false);

  const leapBefore = calculateAgeYears({
    dateOfBirth: '2000-02-29',
    referenceDateIso: '2026-02-28T10:00:00.000Z',
    timeZone: 'Asia/Colombo',
  });
  assert.equal(leapBefore.ageYears, 25);
  assert.equal(leapBefore.isLeapDayBirthday, true);

  const leapAfter = calculateAgeYears({
    dateOfBirth: '2000-02-29',
    referenceDateIso: '2026-03-01T10:00:00.000Z',
    timeZone: 'Asia/Colombo',
  });
  assert.equal(leapAfter.ageYears, 26);

  const missingAge = calculateAgeYears({ dateOfBirth: '' });
  assert.equal(missingAge.status, 'missing_dob');
  assert.equal(missingAge.ageYears, null);
});

// ---------------------------------------------------------------------------
// 3. Address normalization & matching
// ---------------------------------------------------------------------------
test('Address normalizer and matcher handle abbreviations and catch differing house numbers / postal codes', () => {
  const norm = normalizeSriLankanAddress('No. 42, Galle Rd., Colombo 03, 00300');
  assert.equal(norm.postalCode, '00300');
  assert.equal(norm.streetNumber, '42');

  assert.equal(
    compareSriLankanAddresses('No. 42, Galle Rd., Colombo 00300', '42 Galle Road, Colombo 00300').outcome,
    'normalized_match',
  );
  assert.equal(
    compareSriLankanAddresses('42 Galle Road, Colombo 00300', '44 Galle Road, Colombo 00300').outcome,
    'conflicting',
  );
  assert.equal(
    compareSriLankanAddresses('42 Galle Road, Colombo 00300', '42 Galle Road, Kandy 20000').outcome,
    'conflicting',
  );
});

// ---------------------------------------------------------------------------
// 4. Bank & branch reference services (zero fabricated default codes)
// ---------------------------------------------------------------------------
test('Default bank/branch reference directories contain zero fabricated codes and report pending seed honestly', () => {
  const banks = listApprovedBanks();
  assert.equal(banks.approvalStatus, 'pending_approved_seed');
  assert.equal(banks.banks.length, 0);

  const branches = listBranchesForBank('any-bank');
  assert.equal(branches.approvalStatus, 'pending_approved_seed');
  assert.equal(branches.branches.length, 0);

  const bankMatch = matchBankReference('Sample Bank');
  assert.equal(bankMatch.status, 'registry_pending_seed');
  assert.equal(bankMatch.matched, null);
});

test('Bank and branch matching with synthetic approved fixtures enforces bank scoping and ambiguity handling', () => {
  const fixtureBanks: BankReferenceRecord[] = [
    {
      bankId: 'bank-a',
      bankCode: 'FIX01',
      officialName: 'Fixture Alpha Bank PLC',
      aliases: ['Alpha Bank'],
      approvalStatus: 'approved',
      sourceCitation: 'test_fixture_only',
      registryVersion: 'fixture.1',
    },
    {
      bankId: 'bank-b',
      bankCode: 'FIX02',
      officialName: 'Fixture Beta Bank PLC',
      aliases: ['Beta Bank'],
      approvalStatus: 'approved',
      sourceCitation: 'test_fixture_only',
      registryVersion: 'fixture.1',
    },
  ];
  const fixtureBranches: BranchReferenceRecord[] = [
    {
      branchId: 'br-a1',
      bankId: 'bank-a',
      branchCode: '001',
      officialName: 'Main Branch',
      aliases: ['Colombo Main'],
      approvalStatus: 'approved',
      sourceCitation: 'test_fixture_only',
      registryVersion: 'fixture.1',
    },
    {
      branchId: 'br-b1',
      bankId: 'bank-b',
      branchCode: '002',
      officialName: 'Harbor Branch',
      aliases: ['Harbor'],
      approvalStatus: 'approved',
      sourceCitation: 'test_fixture_only',
      registryVersion: 'fixture.1',
    },
  ];

  assert.equal(matchBankReference('Alpha Bank', fixtureBanks).status, 'alias_match');
  assert.equal(matchBranchWithinBank('bank-a', 'Main Branch', fixtureBranches).matched?.branchId, 'br-a1');
  // Cross-bank branch MUST NOT match!
  assert.equal(matchBranchWithinBank('bank-a', 'Harbor Branch', fixtureBranches).status, 'unknown_preserved');
  assert.equal(matchBankReference('Unknown Bank Name', fixtureBanks).status, 'unknown_preserved');
});

// ---------------------------------------------------------------------------
// 5. Account holder & TIN reconciliation
// ---------------------------------------------------------------------------
test('Account holder matcher flags joint accounts and mismatches; TIN never derives from NIC', () => {
  const joint = compareAccountHolderName({
    identityLegalName: 'Kasun Amal Perera',
    bankAccountHolderName: 'Kasun Amal Perera AND Nimal Silva',
  });
  assert.equal(joint.ownershipStatus, 'mismatch_review_required');
  assert.ok(joint.possibleJointOrThirdPartyNotice);

  const tin = validateAndReconcileTin({
    tinValue: 'TIN-123456',
    taxpayerName: 'Different Person',
    identityLegalName: 'Kasun Amal Perera',
  });
  assert.equal(tin.inferredFromNic, false);
  assert.equal(tin.validationStatus, 'valid_format_pending_rule');
  assert.ok(tin.warnings.some((w) => w.includes('pending approval')));
});

// ---------------------------------------------------------------------------
// 6. Source priority, confirmed value protection & prohibited smart defaults
// ---------------------------------------------------------------------------
test('Field-specific source priority rejects Google profile name as legal name and protects confirmed values', () => {
  assert.equal(isOriginAllowedForField('full_legal_name', 'authenticated_account'), false);
  assert.equal(isOriginAllowedForField('verified_phone_number', 'applicant_entered'), false);
  assert.equal(isOriginAllowedForField('tin_number', 'deterministic_derivation'), false);

  assert.ok(
    getSourcePriorityRank('full_legal_name', 'document_extracted') <
      getSourcePriorityRank('full_legal_name', 'applicant_entered'),
  );
  assert.ok(
    getSourcePriorityRank('verified_phone_number', 'verified_contact') <
      getSourcePriorityRank('verified_phone_number', 'authorized_staff_correction'),
  );

  const resolved = resolveFieldCandidates({
    fieldKey: 'full_legal_name',
    candidates: [
      makeDocCandidate({
        candidateId: 'conf-1',
        value: 'Kasun Amal Perera',
        origin: 'applicant_confirmed',
        sourceLabel: 'Confirmed by you',
      }),
      makeDocCandidate({
        candidateId: 'doc-new',
        value: 'Kasun A Perera',
        origin: 'document_extracted',
        sourceLabel: 'New NIC scan',
      }),
    ],
  });
  assert.equal(resolved.protectedConfirmed, true);
  assert.equal(resolved.selectedCandidate?.value, 'Kasun Amal Perera');
  assert.equal(resolved.hasConflict, true);
});

test('Prohibited compliance, financial, tax, and consent fields are NEVER suggested as smart defaults', () => {
  const defaults = generateSafeSmartDefaults({
    legalNameFromDocument: 'Kasun Amal Perera',
    nicNumber: '199212345678',
    visibleDob: null,
    verifiedPhone: '+94771234567',
    authenticatedEmail: 'applicant@example.com',
    residentialAddress: '42 Galle Road, Colombo 00300',
    correspondenceSameAsResidential: true,
    confirmedFieldKeys: new Set(),
  });

  assert.ok(defaults.length > 0);
  for (const def of defaults) {
    assert.equal(def.autoConfirmed, false);
    assert.equal(def.requiresApplicantConfirmation, true);
    assert.equal(isSmartDefaultProhibited(def.fieldKey), false);
    assert.equal(PROHIBITED_SMART_DEFAULT_FIELDS.has(def.fieldKey), false);
  }
  assert.equal(isSmartDefaultProhibited('pep_declaration'), true);
  assert.equal(isSmartDefaultProhibited('source_of_funds'), true);
  assert.equal(isSmartDefaultProhibited('cds_terms_consent'), true);
  assert.equal(isSmartDefaultProhibited('fatca_declaration'), true);
});

// ---------------------------------------------------------------------------
// 7. Full Reconciliation Engine, Conflicts, Category Invalidation & Evaluation
// ---------------------------------------------------------------------------
test('Reconciliation engine produces unified states, masked conflicts, snapshot invalidation, and Phase 13 collection plan', () => {
  const appId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const result = runReconciliationEngine({
    applicationId: appId,
    ownerUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    applicationRevision: 1,
    isApplicationEditable: true,
    authenticatedAccount: {
      email: 'test@example.com',
      googleProfileName: 'Tech Gamer',
    },
    verifiedContact: {
      phoneVerified: true,
      phoneNumber: '+94771234567',
    },
    documentCandidates: [
      makeDocCandidate({
        candidateId: 'nic-f-num',
        fieldKey: 'nic_number',
        value: '001234567V',
        documentType: 'nic_front',
      }),
      makeDocCandidate({
        candidateId: 'nic-b-num',
        fieldKey: 'nic_number',
        value: '009999999V',
        documentType: 'nic_back',
      }),
      makeDocCandidate({
        candidateId: 'nic-name',
        fieldKey: 'full_legal_name',
        value: 'Kasun Amal Perera',
        documentType: 'nic_front',
      }),
      makeDocCandidate({
        candidateId: 'bank-acct',
        fieldKey: 'dividend_bank_account',
        value: '000456789012',
        documentType: 'bank_proof',
      }),
    ],
    manualEntries: {
      correspondence_same_as_residential: false,
    },
    referenceDateIso: '2026-12-22T04:00:00.000Z',
  });

  // Google profile name never becomes full_legal_name
  const legalField = result.fields.find((f) => f.fieldKey === 'full_legal_name');
  assert.equal(legalField?.value, 'Kasun Amal Perera');

  // Bank account leading zeros preserved strictly as string
  const acctField = result.fields.find((f) => f.fieldKey === 'dividend_bank_account');
  assert.equal(acctField?.value, '000456789012');
  assert.ok(acctField?.maskedValue?.includes('*'));

  // NIC front vs back conflict generated with masked values only
  const nicConflict = result.conflicts.find((c) => c.conflictType === 'nic_number_mismatch');
  assert.ok(nicConflict);
  assert.equal(nicConflict.severity, 'blocking');
  assert.equal(JSON.stringify(nicConflict.safeMetadata).includes('001234567V'), false);

  // Optimistic concurrency & history on conflict resolution
  const staleRes = applyConflictResolution({
    conflict: nicConflict,
    candidates: result.fields.find((f) => f.fieldKey === 'nic_number')?.candidates ?? [],
    action: 'select_candidate',
    selectedCandidateId: 'nic-f-num',
    expectedRevision: 99,
    currentRevision: 1,
    actorUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    actorRole: 'applicant',
  });
  assert.equal(staleRes.ok, false);

  const okRes = applyConflictResolution({
    conflict: nicConflict,
    candidates: result.fields.find((f) => f.fieldKey === 'nic_number')?.candidates ?? [],
    action: 'select_candidate',
    selectedCandidateId: 'nic-f-num',
    expectedRevision: 1,
    currentRevision: 1,
    actorUserId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    actorRole: 'applicant',
  });
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.updatedConflict.resolutionStatus, 'resolved_by_applicant');
    assert.equal(okRes.historyEntry.previousStatus, 'unresolved');
    assert.equal(okRes.confirmedValueToSave, '001234567V');
  }

  // Category snapshot invalidation only invalidates changed category
  const contactSnap = buildCategorySnapshot({
    categoryKey: 'contact',
    fields: result.fields,
    confirmedByUserId: 'user-1',
    revision: 1,
  });
  const personalSnap = buildCategorySnapshot({
    categoryKey: 'personal',
    fields: result.fields,
    confirmedByUserId: 'user-1',
    revision: 1,
  });
  const mutatedFields = result.fields.map((f) =>
    f.fieldKey === 'full_legal_name' ? { ...f, value: 'Kasun B Perera' } : f,
  );
  const invalidations = evaluateCategoryInvalidations({
    existingSnapshots: [contactSnap, personalSnap],
    currentFields: mutatedFields,
  });
  assert.equal(invalidations.find((i) => i.categoryKey === 'contact')?.invalidated, false);
  assert.equal(invalidations.find((i) => i.categoryKey === 'personal')?.invalidated, true);

  // Phase 13 AdaptiveCollectionPlan populated
  assert.equal(result.collectionPlan.blockedByConflicts, true);
  assert.ok(result.collectionPlan.conflictingFieldKeys.includes('nic_number'));
  assert.equal(result.summary.bankRegistryStatus, 'pending_approved_seed');
});

test('Reconciliation evaluation metrics and all 144 unique agent tools validate cleanly', () => {
  const evalSummary = evaluateReconciliationCases([
    { caseId: 'n1', category: 'name_matching', expected: 'compatible_format', actual: 'compatible_format' },
    { caseId: 'd1', category: 'nic_derivation', expected: '1992-01-01', actual: '1992-01-01' },
    { caseId: 's1', category: 'smart_default_safety', expected: 'blocked', actual: 'blocked', falseAutoDefault: false },
  ]);
  assert.equal(evalSummary.totalCases, 3);
  assert.equal(evalSummary.accuracy, 1);
  assert.equal(evalSummary.falseAutoDefaultCount, 0);

  const toolNames = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  assert.equal(toolNames.size, 144);
  for (const name of [
    'get_reconciled_fields',
    'get_suggested_defaults',
    'get_field_provenance',
    'get_cross_document_checks',
    'get_unconfirmed_defaults',
    'prepare_default_confirmation',
    'prepare_conflict_resolution',
    'get_bank_reference_status',
    'get_field_conflicts',
    'get_missing_fields',
    'prepare_document_replacement',
  ]) {
    assert.ok(toolNames.has(name), `Missing expected tool: ${name}`);
  }
});
