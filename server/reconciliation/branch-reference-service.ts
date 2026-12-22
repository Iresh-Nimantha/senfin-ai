import type { BranchReferenceRecord, ReferenceMatchResult } from './types';

export const BRANCH_REFERENCE_REGISTRY_VERSION = '2026.12.1-pending-official-seed';

/**
 * Approved Sri Lankan bank branch reference dataset.
 * DELIBERATELY EMPTY until an official, version-approved directory is imported.
 * NEVER fabricate official branch codes.
 */
export const APPROVED_BRANCH_REFERENCES: readonly BranchReferenceRecord[] = [];

function normalizeBranchText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[.,()'"&/-]/g, ' ')
    .replace(/\b(branch|br|sub|office|road|rd|street|st)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function listBranchesForBank(
  bankId: string,
  query?: string,
  records: readonly BranchReferenceRecord[] = APPROVED_BRANCH_REFERENCES,
): {
  bankId: string;
  registryVersion: string;
  approvalStatus: 'approved_loaded' | 'pending_approved_seed';
  branches: BranchReferenceRecord[];
  note: string;
} {
  // Strictly scoped to the requested bankId only — never mixes branches across banks
  const scopedApproved = records.filter(
    (br) => br.approvalStatus === 'approved' && br.bankId === bankId,
  );
  if (scopedApproved.length === 0) {
    const anyLoaded = records.some((br) => br.approvalStatus === 'approved');
    return {
      bankId,
      registryVersion: anyLoaded
        ? (records.find((br) => br.approvalStatus === 'approved')?.registryVersion ?? BRANCH_REFERENCE_REGISTRY_VERSION)
        : BRANCH_REFERENCE_REGISTRY_VERSION,
      approvalStatus: anyLoaded ? 'approved_loaded' : 'pending_approved_seed',
      branches: [],
      note: anyLoaded
        ? 'No approved branches found for the selected bank.'
        : 'Approved bank branch reference dataset is pending official import. Entered branch names are preserved for review.',
    };
  }

  const q = normalizeBranchText(query ?? '');
  const filtered = q
    ? scopedApproved.filter(
        (br) =>
          br.branchCode.toLowerCase() === q ||
          normalizeBranchText(br.officialName).includes(q) ||
          br.aliases.some((a) => normalizeBranchText(a).includes(q)),
      )
    : scopedApproved;

  return {
    bankId,
    registryVersion: scopedApproved[0].registryVersion,
    approvalStatus: 'approved_loaded',
    branches: filtered,
    note: 'Filtered strictly to approved branches for the selected bank.',
  };
}

export function matchBranchWithinBank(
  bankId: string | null | undefined,
  rawBranchInput: string | null | undefined,
  records: readonly BranchReferenceRecord[] = APPROVED_BRANCH_REFERENCES,
): ReferenceMatchResult<BranchReferenceRecord> {
  const input = String(rawBranchInput ?? '').trim();
  const approvedAny = records.filter((br) => br.approvalStatus === 'approved');
  const registryVersion = approvedAny[0]?.registryVersion ?? BRANCH_REFERENCE_REGISTRY_VERSION;

  if (approvedAny.length === 0) {
    return {
      status: 'registry_pending_seed',
      matched: null,
      candidates: [],
      inputValue: input,
      registryVersion,
      note: 'Approved branch reference registry is pending official seed; entered value is preserved for review.',
    };
  }

  if (!bankId) {
    return {
      status: 'unknown_preserved',
      matched: null,
      candidates: [],
      inputValue: input,
      registryVersion,
      note: 'Select a valid bank before matching branches.',
    };
  }

  // Strictly bank-scoped lookup — prevents attaching a branch from another bank
  const scoped = approvedAny.filter((br) => br.bankId === bankId);
  if (scoped.length === 0 || !input) {
    return {
      status: 'unknown_preserved',
      matched: null,
      candidates: [],
      inputValue: input,
      registryVersion,
      note: 'No approved branch matched within the selected bank.',
    };
  }

  const exact = scoped.filter(
    (br) =>
      br.officialName.toLowerCase() === input.toLowerCase() ||
      br.branchCode.toLowerCase() === input.toLowerCase(),
  );
  if (exact.length === 1) {
    return {
      status: 'exact_match',
      matched: exact[0],
      candidates: exact,
      inputValue: input,
      registryVersion,
      note: 'Exact branch match within the selected bank.',
    };
  }

  const alias = scoped.filter((br) =>
    br.aliases.some((a) => a.toLowerCase() === input.toLowerCase()),
  );
  if (alias.length === 1) {
    return {
      status: 'alias_match',
      matched: alias[0],
      candidates: alias,
      inputValue: input,
      registryVersion,
      note: 'Matched branch alias within the selected bank; please confirm.',
    };
  }

  const normInput = normalizeBranchText(input);
  const normMatches = scoped.filter(
    (br) =>
      normalizeBranchText(br.officialName) === normInput ||
      br.aliases.some((a) => normalizeBranchText(a) === normInput),
  );
  if (normMatches.length === 1) {
    return {
      status: 'normalized_match',
      matched: normMatches[0],
      candidates: normMatches,
      inputValue: input,
      registryVersion,
      note: 'Normalized branch match within the selected bank; please confirm.',
    };
  }
  if (normMatches.length > 1) {
    return {
      status: 'ambiguous_multiple',
      matched: null,
      candidates: normMatches,
      inputValue: input,
      registryVersion,
      note: 'Multiple branches matched within this bank; please choose explicitly.',
    };
  }

  return {
    status: 'unknown_preserved',
    matched: null,
    candidates: [],
    inputValue: input,
    registryVersion,
    note: 'Branch not found in approved records for this bank; value preserved for review.',
  };
}
