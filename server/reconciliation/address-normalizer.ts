/**
 * Deterministic Sri Lankan address normalizer.
 * Preserves the original address text verbatim while generating a comparison-normalized key
 * with standard abbreviations harmonized ONLY for cross-document matching.
 */
export interface NormalizedAddressResult {
  originalPreserved: string;
  comparisonKey: string;
  postalCode: string | null;
  tokens: string[];
  streetNumber: string | null;
}

const ABBREVIATION_MAP: Readonly<Record<string, string>> = {
  rd: 'road',
  'rd.': 'road',
  st: 'street',
  'st.': 'street',
  ave: 'avenue',
  'ave.': 'avenue',
  ln: 'lane',
  'ln.': 'lane',
  mw: 'mawatha',
  'mw.': 'mawatha',
  no: 'number',
  'no.': 'number',
  apt: 'apartment',
  fl: 'floor',
  pl: 'place',
};

export function normalizeSriLankanAddress(raw: string | null | undefined): NormalizedAddressResult {
  const originalPreserved = String(raw ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .trim();

  if (!originalPreserved) {
    return {
      originalPreserved: '',
      comparisonKey: '',
      postalCode: null,
      tokens: [],
      streetNumber: null,
    };
  }

  // Extract 5-digit Sri Lankan postal code if present
  const postalMatch = originalPreserved.match(/\b(\d{5})\b/);
  const postalCode = postalMatch ? postalMatch[1] : null;

  // Extract leading house/street number (e.g., "No. 42/1", "42B", "105")
  const streetNumMatch = originalPreserved.match(/^(?:no\.?\s*)?(\d+[a-zA-Z]?(?:\/\d+[a-zA-Z]?)?)\b/i);
  const streetNumber = streetNumMatch ? streetNumMatch[1].toLowerCase() : null;

  const cleaned = originalPreserved
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/[,.;:()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = cleaned
    .split(' ')
    .filter(Boolean)
    .map((tok) => ABBREVIATION_MAP[tok] ?? tok)
    .filter((tok) => tok !== 'number');

  return {
    originalPreserved,
    comparisonKey: tokens.join(' '),
    postalCode,
    tokens,
    streetNumber,
  };
}
