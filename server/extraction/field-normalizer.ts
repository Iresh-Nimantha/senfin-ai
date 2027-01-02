import { NIC_RULES_VERSION, type CandidateValidationStatus } from './types';

export interface NicParseResult {
  validFormat: boolean;
  format: 'old_9_plus_suffix' | 'new_12_digit' | 'invalid';
  rawValue: string;
  normalizedValue: string | null;
  derivedDateOfBirth: string | null;
  derivedGender: 'male' | 'female' | null;
  encodedDayOfYear: number | null;
  ruleVersion: string;
  warnings: string[];
}

const MONTH_DAYS_LEAP = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/**
 * Deterministic Sri Lankan NIC format & encoded day-of-year parser.
 * - Supports old 9-digit + V/X and new 12-digit formats.
 * - Preserves leading zeros (e.g., 001234567V, 000012345678).
 * - Uses Sri Lanka's standard encoded 366-day calendar table (Feb treated as 29 days in NIC encoding).
 * - NEVER invents an official NIC checksum algorithm.
 * - NEVER treats format validity as proof of document authenticity.
 * - Keeps derived DOB separate from directly extracted visible DOB.
 */
export function parseSriLankanNic(raw: string | null | undefined): NicParseResult {
  const original = String(raw ?? '');
  const compact = original.replace(/\s+/g, '').replace(/-/g, '').toUpperCase();

  if (!compact) {
    return {
      validFormat: false,
      format: 'invalid',
      rawValue: original,
      normalizedValue: null,
      derivedDateOfBirth: null,
      derivedGender: null,
      encodedDayOfYear: null,
      ruleVersion: NIC_RULES_VERSION,
      warnings: ['NIC value is empty.'],
    };
  }

  let year: number;
  let dayCode: number;
  let format: 'old_9_plus_suffix' | 'new_12_digit';

  if (/^\d{9}[VX]$/.test(compact)) {
    format = 'old_9_plus_suffix';
    year = 1900 + Number(compact.slice(0, 2));
    dayCode = Number(compact.slice(2, 5));
  } else if (/^\d{12}$/.test(compact)) {
    format = 'new_12_digit';
    year = Number(compact.slice(0, 4));
    dayCode = Number(compact.slice(4, 7));
  } else {
    return {
      validFormat: false,
      format: 'invalid',
      rawValue: original,
      normalizedValue: null,
      derivedDateOfBirth: null,
      derivedGender: null,
      encodedDayOfYear: null,
      ruleVersion: NIC_RULES_VERSION,
      warnings: ['NIC does not match supported Sri Lankan old (9 digits + V/X) or new (12 digits) format.'],
    };
  }

  const warnings: string[] = [];
  if (year < 1900 || year > new Date().getUTCFullYear()) {
    warnings.push(`Encoded birth year (${year}) is outside expected range.`);
    return {
      validFormat: false,
      format: 'invalid',
      rawValue: original,
      normalizedValue: compact,
      derivedDateOfBirth: null,
      derivedGender: null,
      encodedDayOfYear: dayCode,
      ruleVersion: NIC_RULES_VERSION,
      warnings,
    };
  }

  // Female applicants encode day-of-year + 500; we do NOT expose or infer unrelated compliance attributes.
  const normalizedDay = dayCode > 500 ? dayCode - 500 : dayCode;
  if (normalizedDay < 1 || normalizedDay > 366) {
    return {
      validFormat: false,
      format: 'invalid',
      rawValue: original,
      normalizedValue: compact,
      derivedDateOfBirth: null,
      derivedGender: null,
      encodedDayOfYear: dayCode,
      ruleVersion: NIC_RULES_VERSION,
      warnings: [`Encoded day-of-year (${dayCode}) is invalid.`],
    };
  }

  let remaining = normalizedDay;
  let month = 1;
  let day = 1;
  for (let m = 0; m < 12; m += 1) {
    const dim = MONTH_DAYS_LEAP[m];
    if (remaining <= dim) {
      month = m + 1;
      day = remaining;
      break;
    }
    remaining -= dim;
  }

  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (month === 2 && day === 29 && !isLeap) {
    warnings.push('NIC encodes Feb 29 on a non-leap year; please verify directly against the visible date of birth.');
  }

  const derivedDob = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return {
    validFormat: true,
    format,
    rawValue: original,
    normalizedValue: compact,
    derivedDateOfBirth: derivedDob,
    derivedGender: dayCode > 500 ? 'female' : 'male',
    encodedDayOfYear: dayCode,
    ruleVersion: NIC_RULES_VERSION,
    warnings,
  };
}

export interface NormalizedFieldResult {
  normalizedValue: string | null;
  validationStatus: CandidateValidationStatus;
  uncertaintyReasons: string[];
}

export function normalizeName(raw: string | null | undefined): NormalizedFieldResult {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['empty_value'] };
  }
  if (cleaned.length < 2) {
    return { normalizedValue: cleaned, validationStatus: 'invalid', uncertaintyReasons: ['name_too_short'] };
  }
  // Preserves original legal spelling, order, and Unicode Sinhala/Tamil/English scripts
  return { normalizedValue: cleaned, validationStatus: 'valid', uncertaintyReasons: [] };
}

export function normalizeBankAccountNumber(raw: string | null | undefined): NormalizedFieldResult {
  const original = String(raw ?? '').trim();
  if (!original) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['empty_value'] };
  }
  // Treat strictly as string — preserve all leading zeros, remove only approved visual separators
  const stripped = original.replace(/[\s\-]/g, '');
  if (!/^\d+$/.test(stripped)) {
    return {
      normalizedValue: stripped || original,
      validationStatus: 'invalid',
      uncertaintyReasons: ['non_digit_characters_in_account_number'],
    };
  }
  if (stripped.length < 6 || stripped.length > 20) {
    return {
      normalizedValue: stripped,
      validationStatus: 'invalid',
      uncertaintyReasons: ['account_number_length_out_of_range'],
    };
  }
  return { normalizedValue: stripped, validationStatus: 'valid', uncertaintyReasons: [] };
}

export function normalizeDate(raw: string | null | undefined): NormalizedFieldResult {
  const cleaned = String(raw ?? '').trim();
  if (!cleaned) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['empty_value'] };
  }

  // ISO format YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD
  const isoMatch = cleaned.match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (isValidCalendarDate(y, m, d)) {
      return {
        normalizedValue: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        validationStatus: 'valid',
        uncertaintyReasons: [],
      };
    }
    return { normalizedValue: null, validationStatus: 'invalid', uncertaintyReasons: ['invalid_calendar_date'] };
  }

  // Numeric slash/dash/dot format: detect ambiguous DD/MM/YYYY vs MM/DD/YYYY
  const dmyMatch = cleaned.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);

    if (a >= 1 && a <= 12 && b >= 1 && b <= 12 && a !== b) {
      return {
        normalizedValue: null,
        validationStatus: 'ambiguous',
        uncertaintyReasons: [`ambiguous_date_format:${cleaned}`],
      };
    }
    if (a > 12 && b >= 1 && b <= 12 && isValidCalendarDate(y, b, a)) {
      return {
        normalizedValue: `${String(y).padStart(4, '0')}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`,
        validationStatus: 'valid',
        uncertaintyReasons: [],
      };
    }
    if (b > 12 && a >= 1 && a <= 12 && isValidCalendarDate(y, a, b)) {
      return {
        normalizedValue: `${String(y).padStart(4, '0')}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`,
        validationStatus: 'valid',
        uncertaintyReasons: [],
      };
    }
    if (a === b && isValidCalendarDate(y, a, b)) {
      return {
        normalizedValue: `${String(y).padStart(4, '0')}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`,
        validationStatus: 'valid',
        uncertaintyReasons: [],
      };
    }
    return { normalizedValue: null, validationStatus: 'invalid', uncertaintyReasons: ['invalid_calendar_date'] };
  }

  // Month-name formats: "15 May 1992", "15th May 1992", "15-MAY-1992", "15/May/92", "May 15, 1992", "1992 May 15"
  const monthNames: Record<string, number> = {
    jan: 1, january: 1,
    feb: 2, february: 2,
    mar: 3, march: 3,
    apr: 4, april: 4,
    may: 5,
    jun: 6, june: 6,
    jul: 7, july: 7,
    aug: 8, august: 8,
    sep: 9, sept: 9, september: 9,
    oct: 10, october: 10,
    nov: 11, november: 11,
    dec: 12, december: 12,
  };
  const expandTwoDigitYear = (rawYear: string): number => {
    const n = Number(rawYear);
    if (rawYear.length === 4) return n;
    const currentTwoDigit = new Date().getUTCFullYear() % 100;
    return n <= currentTwoDigit + 10 ? 2000 + n : 1900 + n;
  };
  const formatIso = (y: number, m: number, d: number): NormalizedFieldResult =>
    isValidCalendarDate(y, m, d)
      ? {
          normalizedValue: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
          validationStatus: 'valid',
          uncertaintyReasons: [],
        }
      : { normalizedValue: null, validationStatus: 'invalid', uncertaintyReasons: ['invalid_calendar_date'] };

  const dMonY = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s\-\/.,]+([A-Za-z]{3,9})\.?[\s\-\/.,]+(\d{2}|\d{4})$/i);
  if (dMonY) {
    const m = monthNames[dMonY[2].toLowerCase()];
    if (m) return formatIso(expandTwoDigitYear(dMonY[3]), m, Number(dMonY[1]));
  }
  const monDY = cleaned.match(/^([A-Za-z]{3,9})\.?[\s\-\/.,]+(\d{1,2})(?:st|nd|rd|th)?,?[\s\-\/.,]+(\d{2}|\d{4})$/i);
  if (monDY) {
    const m = monthNames[monDY[1].toLowerCase()];
    if (m) return formatIso(expandTwoDigitYear(monDY[3]), m, Number(monDY[2]));
  }
  const yMonD = cleaned.match(/^(\d{4})[\s\-\/.,]+([A-Za-z]{3,9})\.?[\s\-\/.,]+(\d{1,2})(?:st|nd|rd|th)?$/i);
  if (yMonD) {
    const m = monthNames[yMonD[2].toLowerCase()];
    if (m) return formatIso(Number(yMonD[1]), m, Number(yMonD[3]));
  }

  return {
    normalizedValue: null,
    validationStatus: 'ambiguous',
    uncertaintyReasons: ['unrecognized_date_format'],
  };
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

export function normalizeAddress(raw: string | null | undefined): NormalizedFieldResult {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ').trim();
  if (!cleaned) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['empty_value'] };
  }
  if (cleaned.length < 5) {
    return { normalizedValue: cleaned, validationStatus: 'invalid', uncertaintyReasons: ['address_too_short'] };
  }
  return { normalizedValue: cleaned, validationStatus: 'valid', uncertaintyReasons: [] };
}

export function normalizeTin(raw: string | null | undefined): NormalizedFieldResult {
  const cleaned = String(raw ?? '').replace(/\s+/g, '').trim();
  if (!cleaned) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['empty_value'] };
  }
  if (!/^[0-9A-Za-z\-]{6,20}$/.test(cleaned)) {
    return { normalizedValue: cleaned, validationStatus: 'invalid', uncertaintyReasons: ['tin_format_unrecognized'] };
  }
  return { normalizedValue: cleaned, validationStatus: 'valid', uncertaintyReasons: [] };
}

export function normalizeFieldByType(
  dataType: 'string' | 'date' | 'nic' | 'account_number' | 'address' | 'tin',
  raw: string | null | undefined,
): NormalizedFieldResult {
  if (raw === null || raw === undefined) {
    return { normalizedValue: null, validationStatus: 'unreadable', uncertaintyReasons: ['absent_or_unreadable'] };
  }
  switch (dataType) {
    case 'nic': {
      const parsed = parseSriLankanNic(raw);
      return {
        normalizedValue: parsed.normalizedValue,
        validationStatus: parsed.validFormat ? 'valid' : 'invalid',
        uncertaintyReasons: parsed.warnings,
      };
    }
    case 'account_number':
      return normalizeBankAccountNumber(raw);
    case 'date':
      return normalizeDate(raw);
    case 'address':
      return normalizeAddress(raw);
    case 'tin':
      return normalizeTin(raw);
    case 'string':
    default:
      return normalizeName(raw);
  }
}
