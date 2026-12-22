import { compareAccountHolderName } from './account-holder-matcher';
import { compareSriLankanAddresses } from './address-matcher';
import { buildFieldConflictRecord, safeMaskForField } from './conflict-detector';
import { compareSriLankanNames } from './name-matcher';
import { deriveFromSriLankanNic } from './nic-derivation-service';
import { validateAndReconcileTin } from './tin-validator';
import type {
  FieldConflictRecord,
  ReconciliationCandidate,
} from './types';

export interface CrossDocumentCheckSummary {
  checkId: string;
  status: 'aligned' | 'compatible_review' | 'conflict' | 'insufficient_data';
  leftLabel: string;
  rightLabel: string;
  leftMasked: string | null;
  rightMasked: string | null;
  note: string;
}

export interface CrossDocumentValidationOutput {
  checks: CrossDocumentCheckSummary[];
  conflicts: FieldConflictRecord[];
}

function makeSyntheticCandidate(params: {
  id: string;
  fieldKey: string;
  value: string;
  origin: ReconciliationCandidate['origin'];
  sourceLabel: string;
  documentId?: string | null;
  documentType?: string | null;
  isDerived?: boolean;
  derivedFromFieldKey?: string | null;
  nowIso: string;
}): ReconciliationCandidate {
  return {
    candidateId: params.id,
    fieldKey: params.fieldKey,
    value: params.value,
    normalizedValue: params.value,
    maskedValue: safeMaskForField(params.fieldKey, params.value),
    origin: params.origin,
    sourceLabel: params.sourceLabel,
    documentId: params.documentId ?? null,
    documentType: params.documentType ?? null,
    documentVersion: null,
    sourcePage: null,
    extractionMethod: null,
    dependencyGroup: null,
    isDerived: Boolean(params.isDerived),
    derivedFromFieldKey: params.derivedFromFieldKey ?? null,
    isReferenceMatch: false,
    referenceVersion: null,
    validationStatus: 'valid',
    uncertaintyReasons: [],
    observedAt: params.nowIso,
    ruleVersion: '2026.12.1',
  };
}

/**
 * Runs deterministic cross-document validations (NIC front vs back, NIC DOB vs derived,
 * NIC name vs bank account holder, Google profile name vs legal name, address proof vs NIC address,
 * and TIN taxpayer name vs identity name).
 */
export function runCrossDocumentValidation(params: {
  applicationId: string;
  revision: number;
  nowIso: string;
  nicFrontNumber?: ReconciliationCandidate | null;
  nicBackNumber?: ReconciliationCandidate | null;
  nicFullName?: ReconciliationCandidate | null;
  googleProfileName?: string | null;
  nicVisibleDob?: ReconciliationCandidate | null;
  bankAccountHolderName?: ReconciliationCandidate | null;
  nicAddress?: ReconciliationCandidate | null;
  addressProofAddress?: ReconciliationCandidate | null;
  tinNumber?: ReconciliationCandidate | null;
  tinTaxpayerName?: ReconciliationCandidate | null;
  otherTinNumbers?: ReconciliationCandidate[];
  bankBranchMatchStatus?: 'matched' | 'mismatch' | 'unknown';
  bankNameValue?: string | null;
  branchNameValue?: string | null;
}): CrossDocumentValidationOutput {
  const checks: CrossDocumentCheckSummary[] = [];
  const conflicts: FieldConflictRecord[] = [];

  // 1. NIC front vs back number
  const nf = params.nicFrontNumber?.normalizedValue ?? params.nicFrontNumber?.value ?? null;
  const nb = params.nicBackNumber?.normalizedValue ?? params.nicBackNumber?.value ?? null;
  if (nf && nb) {
    const cleanF = nf.replace(/[\s-]/g, '').toUpperCase();
    const cleanB = nb.replace(/[\s-]/g, '').toUpperCase();
    const aligned = cleanF === cleanB;
    checks.push({
      checkId: 'nic_front_vs_back',
      status: aligned ? 'aligned' : 'conflict',
      leftLabel: 'NIC front number',
      rightLabel: 'NIC back number',
      leftMasked: safeMaskForField('nic_number', nf),
      rightMasked: safeMaskForField('nic_number', nb),
      note: aligned
        ? 'Front and back NIC numbers agree.'
        : 'Front and back NIC numbers differ; please review both images.',
    });
    if (!aligned && params.nicFrontNumber && params.nicBackNumber) {
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'nic_number',
          categoryKey: 'personal',
          conflictType: 'nic_number_mismatch',
          candidates: [params.nicFrontNumber, params.nicBackNumber],
          explanation: {
            en: 'The NIC number read from the front differs from the back image. Please confirm or replace the unclear image.',
            si: 'NIC ඉදිරිපස සහ පිටුපස අංක වෙනස් වේ. කරුණාකර තහවුරු කරන්න හෝ නව රූපයක් උඩුගත කරන්න.',
            ta: 'NIC முன்பக்க மற்றும் பின்பக்க எண்கள் வேறுபடுகின்றன. தயவுசெய்து உறுதிப்படுத்தவும்.',
          },
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    }
  } else {
    checks.push({
      checkId: 'nic_front_vs_back',
      status: 'insufficient_data',
      leftLabel: 'NIC front number',
      rightLabel: 'NIC back number',
      leftMasked: nf ? safeMaskForField('nic_number', nf) : null,
      rightMasked: nb ? safeMaskForField('nic_number', nb) : null,
      note: 'Waiting for both NIC front and back values.',
    });
  }

  // 2. NIC visible DOB vs NIC-derived DOB
  const dobVisibleVal = params.nicVisibleDob?.normalizedValue ?? params.nicVisibleDob?.value ?? null;
  if (nf) {
    const derived = deriveFromSriLankanNic({
      nicValue: nf,
      visibleDob: dobVisibleVal,
    });
    if (derived.dobComparisonStatus === 'aligned') {
      checks.push({
        checkId: 'nic_dob_vs_derived',
        status: 'aligned',
        leftLabel: 'Visible date of birth',
        rightLabel: 'NIC-derived date of birth',
        leftMasked: safeMaskForField('date_of_birth', dobVisibleVal),
        rightMasked: safeMaskForField('date_of_birth', derived.derivedDateOfBirth),
        note: 'Visible date of birth matches the date encoded in the NIC number.',
      });
    } else if (derived.dobComparisonStatus === 'mismatch' && derived.derivedDateOfBirth && params.nicVisibleDob) {
      checks.push({
        checkId: 'nic_dob_vs_derived',
        status: 'conflict',
        leftLabel: 'Visible date of birth',
        rightLabel: 'NIC-derived date of birth',
        leftMasked: safeMaskForField('date_of_birth', dobVisibleVal),
        rightMasked: safeMaskForField('date_of_birth', derived.derivedDateOfBirth),
        note: 'Visible date of birth differs from NIC-encoded date; please verify directly against your physical NIC.',
      });
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'date_of_birth',
          categoryKey: 'personal',
          conflictType: 'nic_derived_dob_mismatch',
          candidates: [
            params.nicVisibleDob,
            makeSyntheticCandidate({
              id: `derived_dob_${params.applicationId}`,
              fieldKey: 'date_of_birth',
              value: derived.derivedDateOfBirth,
              origin: 'deterministic_derivation',
              sourceLabel: 'NIC-derived date of birth',
              isDerived: true,
              derivedFromFieldKey: 'nic_number',
              nowIso: params.nowIso,
            }),
          ],
          explanation: {
            en: 'The date of birth printed on your NIC does not match the date encoded in the NIC number. Please verify against your physical NIC.',
            si: 'NIC හි මුද්‍රිත උපන් දිනය NIC අංකයෙන් ගණනය කළ දිනයට නොගැලපේ.',
            ta: 'NIC இல் உள்ள பிறந்த தேதி எண்ணிலிருந்து கணக்கிடப்பட்ட தேதியுடன் பொருந்தவில்லை.',
          },
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    } else {
      checks.push({
        checkId: 'nic_dob_vs_derived',
        status: 'insufficient_data',
        leftLabel: 'Visible date of birth',
        rightLabel: 'NIC-derived date of birth',
        leftMasked: dobVisibleVal ? safeMaskForField('date_of_birth', dobVisibleVal) : null,
        rightMasked: derived.derivedDateOfBirth ? safeMaskForField('date_of_birth', derived.derivedDateOfBirth) : null,
        note:
          derived.dobComparisonStatus === 'derived_only'
            ? 'Derived date of birth prepared from NIC number; visible DOB not yet available.'
            : 'Insufficient data to compare visible and derived DOB.',
      });
    }
  }

  // 3. Google profile display name vs identity legal name (strict separation!)
  const legalNameVal = params.nicFullName?.normalizedValue ?? params.nicFullName?.value ?? null;
  if (params.googleProfileName && legalNameVal) {
    const cmp = compareSriLankanNames(params.googleProfileName, legalNameVal, {
      isGoogleProfileComparison: true,
    });
    checks.push({
      checkId: 'google_profile_vs_legal_name',
      status:
        cmp.outcome === 'exact_match' || cmp.outcome === 'normalized_match'
          ? 'aligned'
          : cmp.outcome === 'compatible_format' || cmp.outcome === 'possible_match'
            ? 'compatible_review'
            : 'conflict',
      leftLabel: 'Google profile name',
      rightLabel: 'Identity document legal name',
      leftMasked: params.googleProfileName,
      rightMasked: legalNameVal,
      note: 'Google profile name is never used as your verified legal name. Legal identity documents govern CDS registration.',
    });
  }

  // 4. Identity legal name vs bank account holder name
  const holderVal = params.bankAccountHolderName?.normalizedValue ?? params.bankAccountHolderName?.value ?? null;
  if (legalNameVal && holderVal && params.nicFullName && params.bankAccountHolderName) {
    const holderCmp = compareAccountHolderName({
      identityLegalName: legalNameVal,
      bankAccountHolderName: holderVal,
    });
    checks.push({
      checkId: 'nic_name_vs_bank_holder',
      status:
        holderCmp.ownershipStatus === 'aligned'
          ? 'aligned'
          : holderCmp.ownershipStatus === 'compatible_confirm_required'
            ? 'compatible_review'
            : 'conflict',
      leftLabel: 'Identity legal name',
      rightLabel: 'Bank account holder',
      leftMasked: legalNameVal,
      rightMasked: holderVal,
      note: holderCmp.possibleJointOrThirdPartyNotice ?? holderCmp.reason,
    });
    if (holderCmp.ownershipStatus === 'mismatch_review_required') {
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'bank_account_holder_name',
          categoryKey: 'bank',
          conflictType: 'account_holder_mismatch',
          candidates: [params.nicFullName, params.bankAccountHolderName],
          explanation: {
            en: holderCmp.possibleJointOrThirdPartyNotice ?? 'The bank account holder name differs from your identity document.',
            si: 'බැංකු ගිණුම් හිමියාගේ නම ඔබගේ හැඳුනුම්පතේ නමට වඩා වෙනස් වේ.',
            ta: 'வங்கி கணக்கு வைத்திருப்பவரின் பெயர் உங்கள் அடையாள அட்டையின் பெயரிலிருந்து வேறுபடுகிறது.',
          },
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    } else if (holderCmp.ownershipStatus === 'compatible_confirm_required') {
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'bank_account_holder_name',
          categoryKey: 'bank',
          conflictType: 'initials_mismatch',
          candidates: [params.nicFullName, params.bankAccountHolderName],
          explanation: {
            en: 'The account holder name appears compatible using initials or formatting. Please confirm both refer to you.',
            si: 'බැංකු ගිණුමේ නම මුලකුරු සමඟ ගැලපෙන බව පෙනේ. කරුණාකර තහවුරු කරන්න.',
            ta: 'வங்கி கணக்கு பெயர் முதலெழுத்துக்களுடன் பொருந்துகிறது. உறுதிப்படுத்தவும்.',
          },
          isCompatibleFormat: true,
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    }
  } else {
    checks.push({
      checkId: 'nic_name_vs_bank_holder',
      status: 'insufficient_data',
      leftLabel: 'Identity legal name',
      rightLabel: 'Bank account holder',
      leftMasked: legalNameVal,
      rightMasked: holderVal,
      note: 'Waiting for identity name and bank account holder name.',
    });
  }

  // 5. NIC address vs address proof
  const nicAddr = params.nicAddress?.normalizedValue ?? params.nicAddress?.value ?? null;
  const proofAddr = params.addressProofAddress?.normalizedValue ?? params.addressProofAddress?.value ?? null;
  if (nicAddr && proofAddr && params.nicAddress && params.addressProofAddress) {
    const addrCmp = compareSriLankanAddresses(nicAddr, proofAddr);
    checks.push({
      checkId: 'nic_address_vs_address_proof',
      status:
        addrCmp.outcome === 'exact_match' || addrCmp.outcome === 'normalized_match'
          ? 'aligned'
          : addrCmp.outcome === 'likely_same_location'
            ? 'compatible_review'
            : 'conflict',
      leftLabel: 'NIC address',
      rightLabel: 'Proof of address',
      leftMasked: nicAddr,
      rightMasked: proofAddr,
      note: addrCmp.reason,
    });
    if (addrCmp.outcome === 'conflicting') {
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'residential_address_line1',
          categoryKey: 'residential_address',
          conflictType: 'address_mismatch',
          candidates: [params.nicAddress, params.addressProofAddress],
          explanation: {
            en: 'The address on your NIC differs from your proof of address. Please confirm which current residential address applies.',
            si: 'NIC ලිපිනය සහ ලිපින සනාථ ලේඛනයේ ලිපිනය වෙනස් වේ.',
            ta: 'NIC முகவரியும் முகவரி சான்று ஆவணமும் வேறுபடுகின்றன.',
          },
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    }
  } else {
    checks.push({
      checkId: 'nic_address_vs_address_proof',
      status: 'insufficient_data',
      leftLabel: 'NIC address',
      rightLabel: 'Proof of address',
      leftMasked: nicAddr,
      rightMasked: proofAddr,
      note: 'Waiting for both NIC address and proof of address.',
    });
  }

  // 6. Bank / Branch mismatch flag
  if (params.bankBranchMatchStatus === 'mismatch' && params.bankNameValue && params.branchNameValue) {
    conflicts.push(
      buildFieldConflictRecord({
        applicationId: params.applicationId,
        fieldKey: 'bank_branch_name',
        categoryKey: 'bank',
        conflictType: 'bank_branch_mismatch',
        candidates: [
          makeSyntheticCandidate({
            id: `bank_branch_${params.applicationId}`,
            fieldKey: 'bank_branch_name',
            value: `${params.bankNameValue} / ${params.branchNameValue}`,
            origin: 'document_extracted',
            sourceLabel: 'Submitted bank & branch',
            nowIso: params.nowIso,
          }),
        ],
        explanation: {
          en: 'The selected branch does not appear to belong to the selected bank in approved reference records.',
          si: 'තෝරාගත් ශාඛාව අදාළ බැංකුවට අයත් නොවේ.',
          ta: 'தேர்ந்தெடுக்கப்பட்ட கிளை அந்த வங்கிக்குரியதல்ல.',
        },
        revision: params.revision,
        nowIso: params.nowIso,
      }),
    );
  }

  // 7. TIN evidence reconciliation
  const tinVal = params.tinNumber?.normalizedValue ?? params.tinNumber?.value ?? null;
  if (tinVal) {
    const tinCheck = validateAndReconcileTin({
      tinValue: tinVal,
      taxpayerName: params.tinTaxpayerName?.normalizedValue ?? params.tinTaxpayerName?.value ?? null,
      identityLegalName: legalNameVal,
      tinValuesFromOtherDocs: params.otherTinNumbers?.map((c) => c.normalizedValue ?? c.value),
    });
    const tinMismatch =
      (params.otherTinNumbers ?? []).some(
        (c) =>
          (c.normalizedValue ?? c.value) &&
          (c.normalizedValue ?? c.value) !== tinCheck.normalizedTin,
      ) || tinCheck.taxpayerNameMatch?.outcome === 'conflicting';
    checks.push({
      checkId: 'tin_reconciliation',
      status: tinMismatch ? 'conflict' : 'compatible_review',
      leftLabel: 'TIN document evidence',
      rightLabel: 'Identity record',
      leftMasked: safeMaskForField('tin_number', tinVal),
      rightMasked: legalNameVal,
      note: tinCheck.warnings.join(' '),
    });
    if (tinMismatch && params.tinNumber) {
      conflicts.push(
        buildFieldConflictRecord({
          applicationId: params.applicationId,
          fieldKey: 'tin_number',
          categoryKey: 'tax_tin',
          conflictType: 'tin_mismatch',
          candidates: [params.tinNumber, ...(params.otherTinNumbers ?? [])],
          explanation: {
            en: 'TIN details differ across documents or taxpayer name does not align with your identity document.',
            si: 'TIN විස්තර ලේඛන අතර නොගැලපේ.',
            ta: 'TIN விவரங்கள் ஆவணங்களுக்கு இடையே பொருந்தவில்லை.',
          },
          revision: params.revision,
          nowIso: params.nowIso,
        }),
      );
    }
  }

  return { checks, conflicts };
}
