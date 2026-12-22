/**
 * Preserves original legal spelling and Sinhala/Tamil/English Unicode scripts verbatim
 * while generating clean normalized comparison keys.
 * Strips Zero-Width Non-Joiner (U+200C) and Zero-Width Joiner (U+200D) ONLY in comparison keys
 * (Phase 11 Tesseract `sin`/`tam` OCR emits U+200C characters).
 */
export interface NormalizedNameKeys {
  /** Preserved legal text (NFC normalized, single spaces, outer trimmed). */
  displayPreserved: string;
  /** Safe lowercase comparison key with punctuation and ZWNJ/ZWJ removed. */
  comparisonKey: string;
  /** Space-delimited normalized tokens for matching. */
  tokens: string[];
  /** Detected script profile. */
  script: 'latin' | 'sinhala' | 'tamil' | 'mixed' | 'other';
}

export function detectTextScript(text: string): NormalizedNameKeys['script'] {
  const hasLatin = /[A-Za-z]/.test(text);
  const hasSinhala = /[\u0D80-\u0DFF]/.test(text);
  const hasTamil = /[\u0B80-\u0BFF]/.test(text);
  const count = Number(hasLatin) + Number(hasSinhala) + Number(hasTamil);
  if (count > 1) return 'mixed';
  if (hasSinhala) return 'sinhala';
  if (hasTamil) return 'tamil';
  if (hasLatin) return 'latin';
  return 'other';
}

export function normalizeNameForComparison(raw: string | null | undefined): NormalizedNameKeys {
  const displayPreserved = String(raw ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();

  if (!displayPreserved) {
    return {
      displayPreserved: '',
      comparisonKey: '',
      tokens: [],
      script: 'other',
    };
  }

  // Strip zero-width joiners/non-joiners and punctuation strictly inside comparison key
  const comparisonKey = displayPreserved
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[.,;:!?'"()[\]{}/\\]/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = comparisonKey.split(' ').filter(Boolean);

  return {
    displayPreserved,
    comparisonKey,
    tokens,
    script: detectTextScript(displayPreserved),
  };
}

/**
 * Strips common Sri Lankan & international honorific prefixes ONLY for matching/parsing comparisons,
 * never mutating the preserved legal name.
 */
const HONORIFIC_PREFIXES = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'dr',
  'prof',
  'rev',
  'hon',
  'ven',
  'shri',
]);

const SUFFIX_MARKERS = new Set(['jr', 'sr', 'ii', 'iii', 'iv']);

export function stripHonorificsFromTokens(tokens: string[]): {
  prefixes: string[];
  coreTokens: string[];
  suffixes: string[];
} {
  const prefixes: string[] = [];
  const suffixes: string[] = [];
  let start = 0;
  let end = tokens.length;

  while (start < end && HONORIFIC_PREFIXES.has(tokens[start].replace(/\./g, ''))) {
    prefixes.push(tokens[start]);
    start += 1;
  }

  while (end > start && SUFFIX_MARKERS.has(tokens[end - 1].replace(/\./g, ''))) {
    suffixes.unshift(tokens[end - 1]);
    end -= 1;
  }

  return {
    prefixes,
    coreTokens: tokens.slice(start, end),
    suffixes,
  };
}
