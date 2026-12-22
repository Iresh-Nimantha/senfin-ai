import { NAME_PARSER_RULE_VERSION } from './types';
import {
  normalizeNameForComparison,
  stripHonorificsFromTokens,
} from './name-normalizer';

export interface ParsedSriLankanName {
  originalPreserved: string;
  script: 'latin' | 'sinhala' | 'tamil' | 'mixed' | 'other';
  suggestedNameWithInitials: string | null;
  suggestedSurname: string | null;
  givenTokens: string[];
  removedPrefixes: string[];
  preservedSuffixes: string[];
  isUncertain: boolean;
  uncertaintyReasons: string[];
  requiresApplicantConfirmation: true;
  ruleVersion: string;
}

/**
 * Configurable, versioned Sri Lankan name parser & suggestion generator.
 * - Preserves legal spelling, Unicode scripts (Sinhala/Tamil/Latin), and hyphenated surnames.
 * - Never assumes a fixed single surname position when cultural patterns/scripts make it ambiguous.
 * - Always marks suggestions as `requiresApplicantConfirmation: true`.
 */
export function parseSriLankanName(raw: string | null | undefined): ParsedSriLankanName {
  const normalized = normalizeNameForComparison(raw);
  if (!normalized.displayPreserved) {
    return {
      originalPreserved: '',
      script: 'other',
      suggestedNameWithInitials: null,
      suggestedSurname: null,
      givenTokens: [],
      removedPrefixes: [],
      preservedSuffixes: [],
      isUncertain: true,
      uncertaintyReasons: ['empty_name'],
      requiresApplicantConfirmation: true,
      ruleVersion: NAME_PARSER_RULE_VERSION,
    };
  }

  // Extract display tokens preserving exact capitalization & scripts
  const rawDisplayTokens = normalized.displayPreserved
    .replace(/[.,;:!?'"()[\]{}/\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  // Use normalized tokens for honorific stripping so indexing aligns with display tokens
  const stripped = stripHonorificsFromTokens(
    rawDisplayTokens.map((t) => t.replace(/[\u200B-\u200D\uFEFF]/g, '').toLowerCase()),
  );
  const startIdx = stripped.prefixes.length;
  const endIdx = rawDisplayTokens.length - stripped.suffixes.length;
  const displayCore = rawDisplayTokens.slice(startIdx, endIdx);
  const displaySuffixes = rawDisplayTokens.slice(endIdx);

  const uncertaintyReasons: string[] = [];

  if (displayCore.length === 0) {
    return {
      originalPreserved: normalized.displayPreserved,
      script: normalized.script,
      suggestedNameWithInitials: null,
      suggestedSurname: null,
      givenTokens: [],
      removedPrefixes: stripped.prefixes,
      preservedSuffixes: displaySuffixes,
      isUncertain: true,
      uncertaintyReasons: ['only_honorifics_present'],
      requiresApplicantConfirmation: true,
      ruleVersion: NAME_PARSER_RULE_VERSION,
    };
  }

  if (displayCore.length === 1) {
    // Single-word name: do not fabricate initials or split artificially
    return {
      originalPreserved: normalized.displayPreserved,
      script: normalized.script,
      suggestedNameWithInitials: displayCore[0],
      suggestedSurname: displayCore[0],
      givenTokens: [],
      removedPrefixes: stripped.prefixes,
      preservedSuffixes: displaySuffixes,
      isUncertain: true,
      uncertaintyReasons: ['single_word_name_confirm_surname'],
      requiresApplicantConfirmation: true,
      ruleVersion: NAME_PARSER_RULE_VERSION,
    };
  }

  // Non-Latin scripts (Sinhala / Tamil / mixed): preserve verbatim, flag uncertainty rather than mis-abbreviating graphemes
  if (normalized.script !== 'latin') {
    const surnameCandidate = displayCore[displayCore.length - 1];
    uncertaintyReasons.push('non_latin_script_confirm_initials_and_surname');
    return {
      originalPreserved: normalized.displayPreserved,
      script: normalized.script,
      suggestedNameWithInitials: null,
      suggestedSurname: surnameCandidate,
      givenTokens: displayCore.slice(0, -1),
      removedPrefixes: stripped.prefixes,
      preservedSuffixes: displaySuffixes,
      isUncertain: true,
      uncertaintyReasons,
      requiresApplicantConfirmation: true,
      ruleVersion: NAME_PARSER_RULE_VERSION,
    };
  }

  // Detect already-initialed names (e.g., "K. A. Perera" or "M N Fernando")
  const givenPart = displayCore.slice(0, -1);
  const surname = displayCore[displayCore.length - 1];
  const allInitials = givenPart.every((t) => /^[A-Za-z]$/.test(t));

  if (displayCore.length >= 4) {
    // Multi-word Sri Lankan names may include ge/clan names before surname
    uncertaintyReasons.push('multi_word_name_confirm_surname_boundary');
  }
  if (surname.includes('-')) {
    uncertaintyReasons.push('hyphenated_surname_preserved');
  }
  if (allInitials) {
    uncertaintyReasons.push('already_contains_initials_confirm_full_name');
  }

  const initials = givenPart
    .map((part) => {
      // Handle hyphenated given names safely (e.g., "Anne-Marie" -> "A.M.")
      if (part.includes('-')) {
        return part
          .split('-')
          .filter(Boolean)
          .map((seg) => `${seg.charAt(0).toUpperCase()}.`)
          .join('');
      }
      return `${part.charAt(0).toUpperCase()}.`;
    })
    .join(' ');

  const suffixPart = displaySuffixes.length > 0 ? ` ${displaySuffixes.join(' ')}` : '';
  const suggestedNameWithInitials = `${initials} ${surname}${suffixPart}`.trim();
  const suggestedSurname = `${surname}${suffixPart}`.trim();

  return {
    originalPreserved: normalized.displayPreserved,
    script: normalized.script,
    suggestedNameWithInitials,
    suggestedSurname,
    givenTokens: givenPart,
    removedPrefixes: stripped.prefixes,
    preservedSuffixes: displaySuffixes,
    isUncertain: uncertaintyReasons.length > 0,
    uncertaintyReasons,
    requiresApplicantConfirmation: true,
    ruleVersion: NAME_PARSER_RULE_VERSION,
  };
}
