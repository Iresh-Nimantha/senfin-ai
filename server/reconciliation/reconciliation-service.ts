import { REGISTRATION_FIELD_REGISTRY, type FieldCategory } from '../../src/lib/onboarding/field-registry';
import { calculateAgeYears } from './age-calculator';
import { matchBankReference } from './bank-reference-service';
import { matchBranchWithinBank } from './branch-reference-service';
import { resolveFieldCandidates } from './candidate-resolver';
import { evaluateCategoryInvalidations } from './confirmation-invalidation';
import { buildFieldConflictRecord, safeMaskForField } from './conflict-detector';
import { runCrossDocumentValidation } from './cross-document-validator';
import { validateIsoOrRawDate } from './date-validator';
import { buildFieldProvenanceRecord, getPlainOriginLabel } from './field-provenance-service';
import { normalizeBankAccountNumber } from '../extraction/field-normalizer';
import { deriveFromSriLankanNic } from './nic-derivation-service';
import {
  generateSafeSmartDefaults,
  isSmartDefaultProhibited,
} from './smart-defaults-engine';
import {
  RECONCILIATION_RULES_VERSION,
  type AdaptiveCollectionPlan,
  type DerivedFieldDependency,
  type FieldConflictRecord,
  type FieldProvenanceRecord,
  type ReconciliationCandidate,
  type ReconciliationInput,
  type ReconciliationResult,
  type RegistrationFieldState,
} from './types';

interface ExtraFieldSpec {
  fieldKey: string;
  categoryKey: FieldCategory;
  labels: { en: string; si: string; ta: string };
  sensitivity: RegistrationFieldState['sensitivity'];
  required: boolean;
  pendingRuleApproval?: boolean;
}

const SUPPLEMENTAL_RECONCILIATION_FIELDS: readonly ExtraFieldSpec[] = [
  {
    fieldKey: 'name_with_initials',
    categoryKey: 'personal',
    labels: {
      en: 'Name with initials',
      si: 'මුලකුරු සමඟ නම',
      ta: 'முதலெழுத்துக்களுடன் பெயர்',
    },
    sensitivity: 'restricted_identity',
    required: true,
  },
  {
    fieldKey: 'surname',
    categoryKey: 'personal',
    labels: { en: 'Surname', si: 'වාසගම', ta: 'குடும்பப் பெயர்' },
    sensitivity: 'restricted_identity',
    required: true,
  },
  {
    fieldKey: 'nic_number',
    categoryKey: 'personal',
    labels: { en: 'NIC number', si: 'ජාතික හැඳුනුම්පත් අංකය', ta: 'தேசிய அடையாள அட்டை எண்' },
    sensitivity: 'restricted_identity',
    required: true,
  },
  {
    fieldKey: 'date_of_birth',
    categoryKey: 'personal',
    labels: { en: 'Date of birth', si: 'උපන් දිනය', ta: 'பிறந்த தேதி' },
    sensitivity: 'restricted_identity',
    required: true,
  },
  {
    fieldKey: 'email_address',
    categoryKey: 'contact',
    labels: { en: 'Email address', si: 'විද්‍යුත් තැපැල් ලිපිනය', ta: 'மின்னஞ்சல் முகவரி' },
    sensitivity: 'pii',
    required: true,
  },
  {
    fieldKey: 'correspondence_address_line1',
    categoryKey: 'correspondence_address',
    labels: { en: 'Correspondence address', si: 'ලිපි හුවමාරු ලිපිනය', ta: 'தொடர்பு முகவரி' },
    sensitivity: 'pii',
    required: true,
  },
  {
    fieldKey: 'bank_name',
    categoryKey: 'bank',
    labels: { en: 'Bank name', si: 'බැංකුවේ නම', ta: 'வங்கிப் பெயர்' },
    sensitivity: 'restricted_financial',
    required: true,
  },
  {
    fieldKey: 'bank_branch_name',
    categoryKey: 'bank',
    labels: { en: 'Bank branch', si: 'බැංකු ශාඛාව', ta: 'வங்கி கிளை' },
    sensitivity: 'restricted_financial',
    required: true,
  },
  {
    fieldKey: 'bank_account_holder_name',
    categoryKey: 'bank',
    labels: { en: 'Bank account holder name', si: 'ගිණුම් හිමියාගේ නම', ta: 'கணக்கு வைத்திருப்பவர் பெயர்' },
    sensitivity: 'restricted_financial',
    required: true,
  },
];

function makeCandidate(params: {
  candidateId: string;
  fieldKey: string;
  value: string;
  origin: ReconciliationCandidate['origin'];
  sourceLabel: string;
  observedAt: string;
  isDerived?: boolean;
  derivedFromFieldKey?: string | null;
  isReferenceMatch?: boolean;
  referenceVersion?: string | null;
  validationStatus?: ReconciliationCandidate['validationStatus'];
}): ReconciliationCandidate {
  return {
    candidateId: params.candidateId,
    fieldKey: params.fieldKey,
    value: params.value,
    normalizedValue: params.value,
    maskedValue: safeMaskForField(params.fieldKey, params.value),
    origin: params.origin,
    sourceLabel: params.sourceLabel,
    documentId: null,
    documentType: null,
    documentVersion: null,
    sourcePage: null,
    extractionMethod: null,
    dependencyGroup: null,
    isDerived: Boolean(params.isDerived),
    derivedFromFieldKey: params.derivedFromFieldKey ?? null,
    isReferenceMatch: Boolean(params.isReferenceMatch),
    referenceVersion: params.referenceVersion ?? null,
    validationStatus: params.validationStatus ?? 'valid',
    uncertaintyReasons: [],
    observedAt: params.observedAt,
    ruleVersion: RECONCILIATION_RULES_VERSION,
  };
}

/**
 * Authoritative deterministic Phase 12 reconciliation engine.
 * Combines account info, OTP-verified mobile, extracted document candidates,
 * manual entries, confirmed values, staff corrections, safe derivations, and approved references
 * into unified `RegistrationFieldState[]` + Phase 13 `AdaptiveCollectionPlan`.
 */
export function runReconciliationEngine(input: ReconciliationInput): ReconciliationResult {
  const nowIso = input.referenceDateIso ?? new Date().toISOString();
  const candidatesByField = new Map<string, ReconciliationCandidate[]>();
  const addCandidate = (cand: ReconciliationCandidate) => {
    const existing = candidatesByField.get(cand.fieldKey) ?? [];
    existing.push(cand);
    candidatesByField.set(cand.fieldKey, existing);
  };

  // Seed document candidates from Phase 11 extraction
  for (const cand of input.documentCandidates ?? []) {
    addCandidate(cand);
  }

  // Seed authenticated account email (never Google profile name as legal name!)
  if (input.authenticatedAccount?.email) {
    addCandidate(
      makeCandidate({
        candidateId: `acct_email_${input.applicationId}`,
        fieldKey: 'email_address',
        value: input.authenticatedAccount.email.trim(),
        origin: 'authenticated_account',
        sourceLabel: 'Verified account email',
        observedAt: nowIso,
      }),
    );
  }

  // Seed OTP-verified mobile number strictly when verified
  if (input.verifiedContact?.phoneVerified && input.verifiedContact.phoneNumber) {
    addCandidate(
      makeCandidate({
        candidateId: `verified_phone_${input.applicationId}`,
        fieldKey: 'verified_phone_number',
        value: input.verifiedContact.phoneNumber.trim(),
        origin: 'verified_contact',
        sourceLabel: 'Verified mobile number',
        observedAt: input.verifiedContact.verifiedAt ?? nowIso,
      }),
    );
  }

  // Seed manual entries
  for (const [fieldKey, rawVal] of Object.entries(input.manualEntries ?? {})) {
    if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') continue;
    addCandidate(
      makeCandidate({
        candidateId: `manual_${fieldKey}`,
        fieldKey,
        value: String(rawVal).trim(),
        origin: 'applicant_entered',
        sourceLabel: 'Applicant entered',
        observedAt: nowIso,
      }),
    );
  }

  // Seed confirmed values (protected against silent overwrite)
  const confirmedFieldKeys = new Set<string>();
  for (const cf of input.confirmedFields ?? []) {
    confirmedFieldKeys.add(cf.fieldKey);
    addCandidate(
      makeCandidate({
        candidateId: `confirmed_${cf.fieldKey}`,
        fieldKey: cf.fieldKey,
        value: cf.value,
        origin: 'applicant_confirmed',
        sourceLabel: 'Confirmed by you',
        observedAt: cf.confirmedAt,
      }),
    );
  }

  // Seed authorized staff corrections
  for (const sc of input.staffCorrections ?? []) {
    addCandidate(
      makeCandidate({
        candidateId: `staff_${sc.fieldKey}`,
        fieldKey: sc.fieldKey,
        value: sc.value,
        origin: 'authorized_staff_correction',
        sourceLabel: 'Authorized staff correction',
        observedAt: sc.correctedAt,
      }),
    );
  }

  // Helper to locate document candidates for cross-document checks
  const pickDocCandidate = (fieldKey: string, docType?: string): ReconciliationCandidate | null => {
    const list = candidatesByField.get(fieldKey) ?? [];
    if (docType) {
      return list.find((c) => c.documentType === docType) ?? null;
    }
    return list.find((c) => c.documentId !== null) ?? list[0] ?? null;
  };

  // Bank & branch approved-reference checks
  const rawBankCand = candidatesByField.get('bank_name')?.[0] ?? null;
  const rawBranchCand = candidatesByField.get('bank_branch_name')?.[0] ?? null;
  const bankMatch = matchBankReference(
    rawBankCand?.normalizedValue ?? rawBankCand?.value,
    input.bankReferenceRecords,
  );
  const branchMatch = matchBranchWithinBank(
    bankMatch.matched?.bankId ?? null,
    rawBranchCand?.normalizedValue ?? rawBranchCand?.value,
    input.branchReferenceRecords,
  );

  if (bankMatch.matched) {
    addCandidate(
      makeCandidate({
        candidateId: `ref_bank_${bankMatch.matched.bankId}`,
        fieldKey: 'bank_name',
        value: bankMatch.matched.officialName,
        origin: 'approved_reference_data',
        sourceLabel: 'Approved bank reference',
        isReferenceMatch: true,
        referenceVersion: bankMatch.registryVersion,
        observedAt: nowIso,
      }),
    );
  }
  if (branchMatch.matched) {
    addCandidate(
      makeCandidate({
        candidateId: `ref_branch_${branchMatch.matched.branchId}`,
        fieldKey: 'bank_branch_name',
        value: branchMatch.matched.officialName,
        origin: 'approved_reference_data',
        sourceLabel: 'Approved branch reference',
        isReferenceMatch: true,
        referenceVersion: branchMatch.registryVersion,
        observedAt: nowIso,
      }),
    );
  }

  // Safe smart defaults generation (only for unconfirmed, non-prohibited fields)
  const nicFrontCand = pickDocCandidate('nic_number', 'nic_front') ?? pickDocCandidate('nic_number');
  const nicBackCand = pickDocCandidate('nic_number', 'nic_back');
  const nicNameCand = pickDocCandidate('full_legal_name', 'nic_front') ?? pickDocCandidate('full_legal_name');
  const nicVisibleDobCand = pickDocCandidate('date_of_birth', 'nic_front') ?? pickDocCandidate('date_of_birth');
  const bankHolderCand = pickDocCandidate('bank_account_holder_name', 'bank_proof') ?? pickDocCandidate('bank_account_holder_name');
  const nicAddressCand = pickDocCandidate('residential_address_line1', 'nic_back') ?? pickDocCandidate('residential_address_line1', 'nic_front');
  const proofAddressCand = pickDocCandidate('residential_address_line1', 'address_proof');
  const resAddrValue =
    (candidatesByField.get('residential_address_line1')?.[0]?.normalizedValue ??
      candidatesByField.get('residential_address_line1')?.[0]?.value) ??
    null;
  const corrSameRaw = input.manualEntries?.correspondence_same_as_residential;
  const corrSame = corrSameRaw === true || corrSameRaw === 'true';

  const suggestedDefaults = generateSafeSmartDefaults({
    legalNameFromDocument: nicNameCand?.normalizedValue ?? nicNameCand?.value ?? null,
    nicNumber: nicFrontCand?.normalizedValue ?? nicFrontCand?.value ?? null,
    visibleDob: nicVisibleDobCand?.normalizedValue ?? nicVisibleDobCand?.value ?? null,
    verifiedPhone: input.verifiedContact?.phoneVerified ? input.verifiedContact.phoneNumber : null,
    authenticatedEmail: input.authenticatedAccount?.email ?? null,
    residentialAddress: resAddrValue,
    correspondenceSameAsResidential: corrSame,
    confirmedFieldKeys,
  });

  // Track derived dependencies for recomputation invalidation
  const derivedDependencies: DerivedFieldDependency[] = [];
  for (const def of suggestedDefaults) {
    if (def.dependsOnFieldKeys.length > 0) {
      derivedDependencies.push({
        derivedFieldKey: def.fieldKey,
        dependsOnFieldKeys: def.dependsOnFieldKeys,
        ruleVersion: def.ruleVersion,
      });
    }
    // Add derived defaults as candidates ONLY if no higher-priority candidate exists for that key
    if (def.origin === 'deterministic_derivation') {
      addCandidate(
        makeCandidate({
          candidateId: `default_${def.fieldKey}`,
          fieldKey: def.fieldKey,
          value: def.suggestedValue,
          origin: 'deterministic_derivation',
          sourceLabel: def.evidenceSummary,
          isDerived: true,
          derivedFromFieldKey: def.dependsOnFieldKeys[0] ?? null,
          observedAt: nowIso,
        }),
      );
    }
  }

  // Run cross-document checks
  const crossDoc = runCrossDocumentValidation({
    applicationId: input.applicationId,
    revision: input.applicationRevision,
    nowIso,
    nicFrontNumber: nicFrontCand,
    nicBackNumber: nicBackCand,
    nicFullName: nicNameCand,
    googleProfileName: input.authenticatedAccount?.googleProfileName ?? input.authenticatedAccount?.displayName ?? null,
    nicVisibleDob: nicVisibleDobCand,
    bankAccountHolderName: bankHolderCand,
    nicAddress: nicAddressCand,
    addressProofAddress: proofAddressCand,
    tinNumber: pickDocCandidate('tin_number'),
    tinTaxpayerName: pickDocCandidate('tin_taxpayer_name'),
    otherTinNumbers: (candidatesByField.get('tin_number') ?? []).slice(1),
    bankBranchMatchStatus:
      bankMatch.matched && rawBranchCand && branchMatch.status === 'unknown_preserved'
        ? 'mismatch'
        : branchMatch.matched
          ? 'matched'
          : 'unknown',
    bankNameValue: rawBankCand?.normalizedValue ?? rawBankCand?.value ?? null,
    branchNameValue: rawBranchCand?.normalizedValue ?? rawBranchCand?.value ?? null,
  });

  const allConflicts: FieldConflictRecord[] = [...crossDoc.conflicts];

  // Unified field catalog (registry + supplemental Phase 12 reconciliation keys)
  const fieldDefs: Array<{
    fieldKey: string;
    categoryKey: FieldCategory;
    labels: { en: string; si: string; ta: string };
    sensitivity: RegistrationFieldState['sensitivity'];
    required: boolean;
    pendingRuleApproval: boolean;
  }> = [
    ...REGISTRATION_FIELD_REGISTRY.map((f) => ({
      fieldKey: f.fieldKey,
      categoryKey: f.category,
      labels: f.labels,
      sensitivity: f.sensitivity,
      required: f.requirementStatus === 'required_official',
      pendingRuleApproval: f.requirementStatus === 'pending_confirmation',
    })),
    ...SUPPLEMENTAL_RECONCILIATION_FIELDS.map((f) => ({
      fieldKey: f.fieldKey,
      categoryKey: f.categoryKey,
      labels: f.labels,
      sensitivity: f.sensitivity,
      required: f.required,
      pendingRuleApproval: Boolean(f.pendingRuleApproval),
    })),
  ];

  const fields: RegistrationFieldState[] = [];
  const provenance: FieldProvenanceRecord[] = [];
  let derivedDob: string | null = null;
  if (nicFrontCand) {
    derivedDob = deriveFromSriLankanNic({
      nicValue: nicFrontCand.normalizedValue ?? nicFrontCand.value,
    }).derivedDateOfBirth;
  }

  for (const def of fieldDefs) {
    const fieldCands = candidatesByField.get(def.fieldKey) ?? [];
    const resolution = resolveFieldCandidates({
      fieldKey: def.fieldKey,
      candidates: fieldCands,
    });

    // Field-level conflict detection (e.g., confirmed value vs newly extracted doc, or differing bank accounts)
    if (resolution.hasConflict && resolution.conflictingCandidates.length > 1) {
      const alreadyReported = allConflicts.some((c) => c.fieldKey === def.fieldKey);
      if (!alreadyReported) {
        const conflictType = resolution.protectedConfirmed
          ? 'confirmed_value_vs_new_document'
          : def.fieldKey === 'dividend_bank_account'
            ? 'bank_account_mismatch'
            : def.fieldKey === 'nic_number'
              ? 'nic_number_mismatch'
              : def.fieldKey === 'date_of_birth'
                ? 'date_of_birth_mismatch'
                : def.fieldKey === 'full_legal_name'
                  ? 'name_mismatch'
                  : 'source_reliability_conflict';
        allConflicts.push(
          buildFieldConflictRecord({
            applicationId: input.applicationId,
            fieldKey: def.fieldKey,
            categoryKey: def.categoryKey,
            conflictType,
            candidates: resolution.conflictingCandidates,
            involvesConfirmedValue: resolution.protectedConfirmed,
            explanation: {
              en: resolution.reason,
              si: 'මූලාශ්‍ර අතර වෙනස් අගයන් පවතී. කරුණාකර තහවුරු කරන්න.',
              ta: 'மூலங்களுக்கு இடையே வெவ்வேறு மதிப்புகள் உள்ளன. உறுதிப்படுத்தவும்.',
            },
            revision: input.applicationRevision,
            nowIso,
          }),
        );
      }
    }

    const fieldConflicts = allConflicts.filter((c) => c.fieldKey === def.fieldKey);
    const selected = resolution.selectedCandidate;
    const rawValue = selected ? (selected.normalizedValue ?? selected.value) : null;
    const validationIssues: string[] = [];
    let isInvalid = false;

    if (rawValue && def.fieldKey === 'dividend_bank_account') {
      const acct = normalizeBankAccountNumber(rawValue);
      if (acct.validationStatus !== 'valid') {
        isInvalid = true;
        validationIssues.push(...acct.uncertaintyReasons);
      }
    }
    if (rawValue && def.fieldKey === 'date_of_birth') {
      const dobCheck = validateIsoOrRawDate(rawValue, {
        allowFuture: false,
        referenceDateIso: nowIso.slice(0, 10),
      });
      if (!dobCheck.valid) {
        isInvalid = true;
        validationIssues.push(...dobCheck.issues);
      }
    }
    if (rawValue && def.fieldKey === 'nic_number') {
      const nicCheck = deriveFromSriLankanNic({ nicValue: rawValue });
      if (!nicCheck.parsed.validFormat) {
        isInvalid = true;
        validationIssues.push(...nicCheck.warnings);
      }
    }

    const isSuggestedDefault = suggestedDefaults.some((s) => s.fieldKey === def.fieldKey);
    const isConfirmed = selected?.origin === 'applicant_confirmed';
    const isStaff = selected?.origin === 'authorized_staff_correction';
    const isLocked = !input.isApplicationEditable || isConfirmed || isStaff;

    let status: RegistrationFieldState['status'] = 'missing';
    if (def.pendingRuleApproval && !rawValue) {
      status = 'pending_rule_approval';
    } else if (!rawValue) {
      status = 'missing';
    } else if (fieldConflicts.some((c) => c.severity !== 'informational' && c.resolutionStatus === 'unresolved')) {
      status = 'conflicting';
    } else if (isInvalid) {
      status = 'invalid';
    } else if (isStaff) {
      status = 'staff_corrected';
    } else if (isConfirmed) {
      status = 'applicant_confirmed';
    } else if (selected?.origin === 'approved_reference_data') {
      status = 'matched_reference';
    } else if (selected?.origin === 'deterministic_derivation') {
      status = 'derived';
    } else if (isSuggestedDefault) {
      status = 'suggested';
    } else if (selected?.validationStatus === 'ambiguous') {
      status = 'uncertain';
    } else {
      status = 'extracted';
    }

    const provRecord = selected
      ? buildFieldProvenanceRecord({
          fieldKey: def.fieldKey,
          origin: selected.origin,
          sourceDocumentId: selected.documentId,
          sourceDocumentType: selected.documentType,
          sourceDocumentVersion: selected.documentVersion,
          sourcePage: selected.sourcePage,
          extractionMethod: selected.extractionMethod,
          derivationRule: selected.isDerived ? selected.ruleVersion : null,
          derivedFromFieldKeys: selected.derivedFromFieldKey ? [selected.derivedFromFieldKey] : [],
          referenceRegistryVersion: selected.referenceVersion,
          actorUserId: isConfirmed || isStaff ? input.ownerUserId : null,
          actorRole: isStaff ? 'staff' : isConfirmed ? 'applicant' : 'system',
          confirmedAt: isConfirmed ? selected.observedAt : null,
          recordedAt: selected.observedAt,
          revision: input.applicationRevision,
        })
      : null;

    if (provRecord) {
      provenance.push(provRecord);
    }

    fields.push({
      fieldKey: def.fieldKey,
      categoryKey: def.categoryKey,
      labels: def.labels,
      sensitivity: def.sensitivity,
      status,
      value: rawValue,
      maskedValue: rawValue ? safeMaskForField(def.fieldKey, rawValue) : null,
      origin: selected?.origin ?? null,
      applicantPlainOriginLabel: getPlainOriginLabel(
        selected?.origin ?? null,
        selected?.documentType,
        def.fieldKey,
      ),
      isRequired: def.required,
      isDerived: Boolean(selected?.isDerived),
      isSuggestedDefault,
      isConfirmed,
      isLocked,
      requiresExplicitConfirmation: true,
      allowAutoConfirm: false,
      canEdit: input.isApplicationEditable && def.fieldKey !== 'verified_phone_number',
      hasConflict: fieldConflicts.length > 0,
      conflictIds: fieldConflicts.map((c) => c.conflictId),
      validationIssues,
      uncertaintyReasons: [
        ...(selected?.uncertaintyReasons ?? []),
        ...(def.fieldKey === 'bank_name' && bankMatch.status === 'registry_pending_seed'
          ? ['bank_reference_registry_pending_official_seed']
          : []),
        ...(def.fieldKey === 'bank_branch_name' && branchMatch.status === 'registry_pending_seed'
          ? ['branch_reference_registry_pending_official_seed']
          : []),
      ],
      pendingRuleApproval: def.pendingRuleApproval,
      provenance: provRecord,
      candidates: fieldCands,
      dependsOnFieldKeys:
        derivedDependencies.find((d) => d.derivedFieldKey === def.fieldKey)?.dependsOnFieldKeys ?? [],
      ruleVersion: RECONCILIATION_RULES_VERSION,
      revision: input.applicationRevision,
    });
  }

  // Evaluate category snapshot invalidations
  const categoryInvalidations = evaluateCategoryInvalidations({
    existingSnapshots: input.existingCategorySnapshots ?? [],
    currentFields: fields,
  });

  // Dynamic age calculation (never persisted permanently as stale static data)
  const effectiveDob =
    fields.find((f) => f.fieldKey === 'date_of_birth')?.value ?? derivedDob ?? null;
  const ageResult = calculateAgeYears({
    dateOfBirth: effectiveDob,
    referenceDateIso: nowIso,
    timeZone: input.referenceTimezone,
  });

  // Build Phase 13 Adaptive Collection Plan contract
  const collectionPlan = buildAdaptiveCollectionPlan({
    applicationId: input.applicationId,
    nowIso,
    fields,
    conflicts: allConflicts,
    categoryInvalidations,
  });

  // Guard: ensure no prohibited default ever leaked into suggestedDefaults
  const safeDefaults = suggestedDefaults.filter((d) => !isSmartDefaultProhibited(d.fieldKey));

  return {
    applicationId: input.applicationId,
    rulesVersion: RECONCILIATION_RULES_VERSION,
    evaluatedAt: nowIso,
    applicationRevision: input.applicationRevision,
    fields,
    suggestedDefaults: safeDefaults,
    conflicts: allConflicts,
    provenance,
    derivedDependencies,
    categoryInvalidations,
    crossDocumentChecks: crossDoc.checks,
    collectionPlan,
    summary: {
      totalFields: fields.length,
      confirmedCount: fields.filter((f) => f.isConfirmed || f.status === 'staff_corrected').length,
      suggestedDefaultCount: safeDefaults.length,
      conflictCount: allConflicts.filter((c) => c.resolutionStatus === 'unresolved').length,
      blockingConflictCount: allConflicts.filter(
        (c) => c.resolutionStatus === 'unresolved' && c.severity === 'blocking',
      ).length,
      missingRequiredCount: collectionPlan.missingRequiredFieldKeys.length,
      pendingRuleApprovalCount: fields.filter((f) => f.pendingRuleApproval).length,
      derivedAgeYears: ageResult.valid ? ageResult.ageYears : null,
      derivedDob,
      bankRegistryStatus:
        bankMatch.status === 'registry_pending_seed' ? 'pending_approved_seed' : 'approved_loaded',
    },
  };
}

function buildAdaptiveCollectionPlan(params: {
  applicationId: string;
  nowIso: string;
  fields: RegistrationFieldState[];
  conflicts: FieldConflictRecord[];
  categoryInvalidations: ReconciliationResult['categoryInvalidations'];
}): AdaptiveCollectionPlan {
  const alreadyConfirmed = params.fields
    .filter((f) => f.isConfirmed || f.status === 'staff_corrected')
    .map((f) => f.fieldKey);
  const prefilled = params.fields
    .filter(
      (f) =>
        !f.isConfirmed &&
        f.value !== null &&
        f.status !== 'conflicting' &&
        f.status !== 'invalid',
    )
    .map((f) => f.fieldKey);
  const missingRequired = params.fields
    .filter((f) => f.isRequired && !f.pendingRuleApproval && f.status === 'missing')
    .map((f) => f.fieldKey);
  const conflicting = params.fields
    .filter((f) => f.status === 'conflicting')
    .map((f) => f.fieldKey);
  const uncertain = params.fields
    .filter((f) => f.status === 'uncertain' || f.status === 'invalid')
    .map((f) => f.fieldKey);
  const pendingApproval = params.fields
    .filter((f) => f.pendingRuleApproval)
    .map((f) => f.fieldKey);

  const catsNeedingConfirmation = new Set<FieldCategory>();
  for (const f of params.fields) {
    if (!f.isConfirmed && !f.pendingRuleApproval) {
      catsNeedingConfirmation.add(f.categoryKey);
    }
  }
  for (const inv of params.categoryInvalidations) {
    if (inv.invalidated) catsNeedingConfirmation.add(inv.categoryKey);
  }

  const questions: AdaptiveCollectionPlan['recommendedNextQuestions'] = [];
  for (const f of params.fields) {
    if (f.status === 'conflicting') {
      questions.push({
        fieldKey: f.fieldKey,
        categoryKey: f.categoryKey,
        reason: 'conflict',
        priority: 10,
        promptLabel: f.labels.en,
      });
    } else if (f.status === 'invalid') {
      questions.push({
        fieldKey: f.fieldKey,
        categoryKey: f.categoryKey,
        reason: 'invalid',
        priority: 20,
        promptLabel: f.labels.en,
      });
    } else if (f.status === 'uncertain') {
      questions.push({
        fieldKey: f.fieldKey,
        categoryKey: f.categoryKey,
        reason: 'uncertain',
        priority: 30,
        promptLabel: f.labels.en,
      });
    } else if (f.isRequired && !f.pendingRuleApproval && f.status === 'missing') {
      questions.push({
        fieldKey: f.fieldKey,
        categoryKey: f.categoryKey,
        reason: 'missing',
        priority: 40,
        promptLabel: f.labels.en,
      });
    } else if (!f.isConfirmed && f.value !== null && !f.pendingRuleApproval) {
      questions.push({
        fieldKey: f.fieldKey,
        categoryKey: f.categoryKey,
        reason: 'unconfirmed_default',
        priority: 50,
        promptLabel: f.labels.en,
      });
    }
  }
  questions.sort((a, b) => a.priority - b.priority || a.fieldKey.localeCompare(b.fieldKey));

  return {
    applicationId: params.applicationId,
    generatedAt: params.nowIso,
    rulesVersion: RECONCILIATION_RULES_VERSION,
    alreadyConfirmedFieldKeys: alreadyConfirmed,
    prefilledForConfirmationFieldKeys: prefilled,
    missingRequiredFieldKeys: missingRequired,
    conflictingFieldKeys: conflicting,
    uncertainFieldKeys: uncertain,
    pendingRuleApprovalFieldKeys: pendingApproval,
    categoriesNeedingConfirmation: Array.from(catsNeedingConfirmation),
    blockedByConflicts: params.conflicts.some(
      (c) => c.resolutionStatus === 'unresolved' && c.severity === 'blocking',
    ),
    recommendedNextQuestions: questions,
  };
}
