import type { BankReferenceRecord, ReferenceMatchResult } from './types';

export const BANK_REFERENCE_REGISTRY_VERSION = '2026.12.1-pending-official-seed';

/**
 * Approved Sri Lankan bank reference dataset.
 * DELIBERATELY EMPTY until an official, version-approved CBSL / broker bank directory
 * is imported and signed off. NEVER fabricate official bank codes or branch codes.
 */
export const APPROVED_BANK_REFERENCES: readonly BankReferenceRecord[] = [];

function normalizeRefText(value: string): string {
  return value
    .normalize('NFC')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[.,()'"&/-]/g, ' ')
    .replace(/\b(plc|ltd|limited|bank|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function listApprovedBanks(
  query?: string,
  records: readonly BankReferenceRecord[] = APPROVED_BANK_REFERENCES,
): {
  registryVersion: string;
  approvalStatus: 'approved_loaded' | 'pending_approved_seed';
  banks: BankReferenceRecord[];
  note: string;
} {
  const approvedOnly = records.filter((b) => b.approvalStatus === 'approved');
  if (approvedOnly.length === 0) {
    return {
      registryVersion: BANK_REFERENCE_REGISTRY_VERSION,
      approvalStatus: 'pending_approved_seed',
      banks: [],
      note: 'No approved official Sri Lankan bank reference dataset is loaded yet. Extracted or entered bank names are preserved for applicant/staff confirmation without inventing bank codes.',
    };
  }

  const q = normalizeRefText(query ?? '');
  const filtered = q
    ? approvedOnly.filter(
        (b) =>
          b.bankCode.toLowerCase() === q ||
          normalizeRefText(b.officialName).includes(q) ||
          b.aliases.some((a) => normalizeRefText(a).includes(q)),
      )
    : approvedOnly;

  return {
    registryVersion: approvedOnly[0].registryVersion,
    approvalStatus: 'approved_loaded',
    banks: filtered,
    note: 'Loaded from approved version-controlled bank reference records.',
  };
}

export function matchBankReference(
  rawInput: string | null | undefined,
  records: readonly BankReferenceRecord[] = APPROVED_BANK_REFERENCES,
): ReferenceMatchResult<BankReferenceRecord> {
  const input = String(rawInput ?? '').trim();
  const approvedOnly = records.filter((b) => b.approvalStatus === 'approved');
  const registryVersion = approvedOnly[0]?.registryVersion ?? BANK_REFERENCE_REGISTRY_VERSION;

  if (approvedOnly.length === 0) {
    return {
      status: 'registry_pending_seed',
      matched: null,
      candidates: [],
      inputValue: input,
      registryVersion,
      note: 'Approved bank reference registry is pending official seed; entered value is preserved for review.',
    };
  }

  if (!input) {
    return {
      status: 'unknown_preserved',
      matched: null,
      candidates: [],
      inputValue: '',
      registryVersion,
      note: 'Bank name is missing.',
    };
  }

  // Exact official name or code match
  const exactMatches = approvedOnly.filter(
    (b) =>
      b.officialName.toLowerCase() === input.toLowerCase() ||
      b.bankCode.toLowerCase() === input.toLowerCase(),
  );
  if (exactMatches.length === 1) {
    return {
      status: 'exact_match',
      matched: exactMatches[0],
      candidates: exactMatches,
      inputValue: input,
      registryVersion,
      note: 'Exact match in approved bank reference registry.',
    };
  }

  // Alias match
  const aliasMatches = approvedOnly.filter((b) =>
    b.aliases.some((alias) => alias.toLowerCase() === input.toLowerCase()),
  );
  if (aliasMatches.length === 1) {
    return {
      status: 'alias_match',
      matched: aliasMatches[0],
      candidates: aliasMatches,
      inputValue: input,
      registryVersion,
      note: 'Matched bank alias in approved reference registry; please confirm official bank name.',
    };
  }

  // Normalized match
  const normInput = normalizeRefText(input);
  const normMatches = approvedOnly.filter(
    (b) =>
      normalizeRefText(b.officialName) === normInput ||
      b.aliases.some((alias) => normalizeRefText(alias) === normInput),
  );
  if (normMatches.length === 1) {
    return {
      status: 'normalized_match',
      matched: normMatches[0],
      candidates: normMatches,
      inputValue: input,
      registryVersion,
      note: 'Normalized match in approved reference registry; please confirm.',
    };
  }
  if (normMatches.length > 1) {
    return {
      status: 'ambiguous_multiple',
      matched: null,
      candidates: normMatches,
      inputValue: input,
      registryVersion,
      note: 'Multiple approved banks matched this text; please select explicitly.',
    };
  }

  return {
    status: 'unknown_preserved',
    matched: null,
    candidates: [],
    inputValue: input,
    registryVersion,
    note: 'Bank not found in approved reference records; original value preserved for review.',
  };
}
