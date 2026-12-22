export interface CrossDocumentComparisonItem {
  comparisonId:
    | 'nic_front_vs_back'
    | 'nic_dob_vs_derived'
    | 'nic_name_vs_bank_holder'
    | 'nic_address_vs_address_proof'
    | 'tin_name_vs_identity_name'
    | 'confirmed_vs_newly_extracted';
  leftLabel: string;
  leftValue: string | null;
  rightLabel: string;
  rightValue: string | null;
  status: 'aligned' | 'differs_review_required' | 'insufficient_data';
  note: string;
}

function looseNormalize(val: string | null | undefined): string {
  return String(val ?? '')
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Preparation service for Phase 12 cross-document reconciliation.
 * Never rejects legitimate transliteration/initial differences automatically and
 * never approves matching documents as legally authentic.
 */
export function prepareCrossDocumentComparisons(params: {
  nicFrontNumber?: string | null;
  nicBackNumber?: string | null;
  nicExtractedDob?: string | null;
  nicDerivedDob?: string | null;
  nicFullName?: string | null;
  bankHolderName?: string | null;
  nicAddress?: string | null;
  addressProofAddress?: string | null;
  tinName?: string | null;
}): CrossDocumentComparisonItem[] {
  const buildPair = (
    comparisonId: CrossDocumentComparisonItem['comparisonId'],
    leftLabel: string,
    leftValue: string | null | undefined,
    rightLabel: string,
    rightValue: string | null | undefined,
    noteAligned: string,
    noteDiff: string,
  ): CrossDocumentComparisonItem => {
    const l = looseNormalize(leftValue);
    const r = looseNormalize(rightValue);
    if (!l || !r) {
      return {
        comparisonId,
        leftLabel,
        leftValue: leftValue ?? null,
        rightLabel,
        rightValue: rightValue ?? null,
        status: 'insufficient_data',
        note: 'Waiting for both documents/values before comparison.',
      };
    }
    const aligned = l === r;
    return {
      comparisonId,
      leftLabel,
      leftValue: leftValue ?? null,
      rightLabel,
      rightValue: rightValue ?? null,
      status: aligned ? 'aligned' : 'differs_review_required',
      note: aligned ? noteAligned : noteDiff,
    };
  };

  return [
    buildPair(
      'nic_front_vs_back',
      'NIC front number',
      params.nicFrontNumber,
      'NIC back number',
      params.nicBackNumber,
      'Values match; does not by itself verify legal authenticity.',
      'Front and back NIC numbers differ; please review both images.',
    ),
    buildPair(
      'nic_dob_vs_derived',
      'Visible date of birth',
      params.nicExtractedDob,
      'NIC-derived date of birth',
      params.nicDerivedDob,
      'Visible date matches deterministic NIC rule derivation.',
      'Visible date differs from NIC-derived date; please verify directly against your physical NIC.',
    ),
    buildPair(
      'nic_name_vs_bank_holder',
      'NIC name',
      params.nicFullName,
      'Bank account holder',
      params.bankHolderName,
      'Names match; Phase 12 will prepare confirmation.',
      'Names differ in spelling, initials, or transliteration; applicant confirmation required in Phase 12.',
    ),
    buildPair(
      'nic_address_vs_address_proof',
      'NIC address',
      params.nicAddress,
      'Address proof',
      params.addressProofAddress,
      'Addresses match.',
      'Addresses differ; verify which current residential address applies.',
    ),
    buildPair(
      'tin_name_vs_identity_name',
      'TIN taxpayer name',
      params.tinName,
      'Identity name',
      params.nicFullName,
      'Taxpayer name matches identity name.',
      'Taxpayer name differs from identity name; please review.',
    ),
  ];
}
