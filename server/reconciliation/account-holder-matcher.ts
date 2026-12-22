import { compareSriLankanNames, type NameMatchResult } from './name-matcher';

export interface AccountHolderComparisonResult extends NameMatchResult {
  ownershipStatus: 'aligned' | 'compatible_confirm_required' | 'mismatch_review_required' | 'insufficient_data';
  possibleJointOrThirdPartyNotice: string | null;
}

/**
 * Compares bank account holder name against legal identity name.
 * Never silently approves joint accounts, third-party accounts, or major mismatches.
 */
export function compareAccountHolderName(params: {
  identityLegalName: string | null | undefined;
  bankAccountHolderName: string | null | undefined;
}): AccountHolderComparisonResult {
  const rawHolder = String(params.bankAccountHolderName ?? '').trim();
  const jointSignal = /\b(and|&|\/|j\/a|joint)\b/i.test(rawHolder);

  const cmp = compareSriLankanNames(params.identityLegalName, params.bankAccountHolderName);

  if (jointSignal) {
    return {
      ...cmp,
      ownershipStatus: 'mismatch_review_required',
      possibleJointOrThirdPartyNotice:
        'The bank account holder line appears to reference multiple names or a joint account. Please confirm account ownership and whether staff review is needed.',
      requiresApplicantConfirmation: true,
    };
  }

  if (cmp.outcome === 'insufficient_information') {
    return {
      ...cmp,
      ownershipStatus: 'insufficient_data',
      possibleJointOrThirdPartyNotice: null,
    };
  }
  if (cmp.outcome === 'exact_match' || cmp.outcome === 'normalized_match') {
    return {
      ...cmp,
      ownershipStatus: 'aligned',
      possibleJointOrThirdPartyNotice: null,
    };
  }
  if (cmp.outcome === 'compatible_format' || cmp.outcome === 'possible_match') {
    return {
      ...cmp,
      ownershipStatus: 'compatible_confirm_required',
      possibleJointOrThirdPartyNotice: null,
    };
  }
  return {
    ...cmp,
    ownershipStatus: 'mismatch_review_required',
    possibleJointOrThirdPartyNotice:
      'The account holder name differs substantially from your identity document. Please confirm whether this is your personal account or provide updated evidence.',
  };
}
