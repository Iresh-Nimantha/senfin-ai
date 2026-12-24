/**
 * Deterministic Sri Lankan National Identity Card (NIC) Decoder — Phase 19
 *
 * Parses old (9 digits + V/X) and new (12 digits) Sri Lankan NIC formats using the
 * official Department of Registration of Persons day-of-year calendar convention:
 * - Days 001..366 encode male birth dates; 501..866 encode female birth dates (+500 offset).
 * - Month lengths always count February as 29 days (366-day table).
 *
 * COMPLIANCE BOUNDARY:
 * - An encoded NIC value NEVER proves identity authenticity, document validity, or ownership.
 * - All decoded outputs carry `verificationStatus: 'encoded_not_verified'`.
 * - This module MUST NEVER derive occupation, income, address, tax status, or TIN.
 */

export type NicFormat = 'old_9_vx' | 'new_12_digit';
export type NicDobMatchStatus = 'matches' | 'mismatch' | 'missing';

export interface NicDecodeSuccess {
  ok: true;
  format: NicFormat;
  normalizedNic: string;
  birthYear: number;
  dayOfYearRaw: number;
  dayOfYearAdjusted: number;
  encodedGender: 'male' | 'female';
  /** ISO date string YYYY-MM-DD derived from the NIC encoding. */
  encodedDateOfBirth: string;
  /** Completed age in years relative to `referenceDate`. */
  ageYears: number;
  /** Whether the applicant meets the standard 18-year adult account threshold. */
  isAdult18Plus: boolean;
  /** Explicitly indicates this is an encoded derivation, NOT identity verification. */
  verificationStatus: 'encoded_not_verified';
  /** Cross-check status against an extracted or applicant-supplied DOB string (YYYY-MM-DD). */
  dobCrossCheck: NicDobMatchStatus;
  /** Plain-language summary safe to show an applicant without exposing internal rule IDs. */
  applicantNotice: string;
  /** Printed legacy suffix. This does not assert electoral eligibility. */
  legacySuffix: 'V' | 'X' | null;
  /** Equivalent printed number under the DRP legacy-to-12-digit conversion. */
  legacyAsTwelveDigits: string | null;
}

export interface NicDecodeFailure {
  ok: false;
  reason: 'empty' | 'invalid_format' | 'invalid_day_of_year' | 'invalid_calendar_date';
  applicantNotice: string;
}

export type NicDecodeResult = NicDecodeSuccess | NicDecodeFailure;

// Sri Lankan DRP NIC encoding table (February always uses 29 days, total 366).
const MONTH_DAYS_DRP = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

const OLD_NIC_PATTERN = /^(\d{2})(\d{3})(\d{3})(\d)([VX])$/;
const NEW_NIC_PATTERN = /^(\d{4})(\d{3})(\d{4})(\d)$/;

function isRealGregorianLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function resolveDrpDayToMonthDay(
  adjustedDay: number,
  birthYear: number,
): { month: number; day: number } | null {
  if (adjustedDay < 1 || adjustedDay > 366) {
    return null;
  }

  let remaining = adjustedDay;
  for (let i = 0; i < MONTH_DAYS_DRP.length; i += 1) {
    const dim = MONTH_DAYS_DRP[i];
    if (remaining <= dim) {
      const month = i + 1;
      const day = remaining;
      // Reject Feb 29 if birth year is not a real Gregorian leap year.
      if (month === 2 && day === 29 && !isRealGregorianLeapYear(birthYear)) {
        return null;
      }
      return { month, day };
    }
    remaining -= dim;
  }
  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function calculateCompletedAge(
  birthYear: number,
  birthMonth: number,
  birthDay: number,
  referenceDate: Date,
): number {
  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();
  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }
  return age;
}

function normalizeDobInput(dob?: string | null): string | null {
  if (!dob) return null;
  const trimmed = dob.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!isoMatch) return null;
  return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
}

export function decodeSriLankanNic(
  rawNic: string | null | undefined,
  options?: {
    referenceDate?: Date;
    /** Optional extracted or supplied date of birth (YYYY-MM-DD) to cross-check. */
    expectedDateOfBirth?: string | null;
  },
): NicDecodeResult {
  const cleaned = (rawNic ?? '').replace(/[\s-]+/g, '').toUpperCase();
  if (!cleaned) {
    return {
      ok: false,
      reason: 'empty',
      applicantNotice: 'Please share your Sri Lankan NIC number so we can read the basic format.',
    };
  }

  let format: NicFormat;
  let birthYear: number;
  let dayOfYearRaw: number;
  let legacySuffix: 'V' | 'X' | null = null;

  const oldMatch = OLD_NIC_PATTERN.exec(cleaned);
  const newMatch = NEW_NIC_PATTERN.exec(cleaned);

  if (oldMatch) {
    format = 'old_9_vx';
    const yy = Number(oldMatch[1]);
    // Old 9-digit NICs were issued prior to 2016 (1900s birth years).
    birthYear = 1900 + yy;
    dayOfYearRaw = Number(oldMatch[2]);
    legacySuffix = oldMatch[5] as 'V' | 'X';
  } else if (newMatch) {
    format = 'new_12_digit';
    birthYear = Number(newMatch[1]);
    dayOfYearRaw = Number(newMatch[2]);
    if (birthYear < 1900 || birthYear > 2100) {
      return {
        ok: false,
        reason: 'invalid_format',
        applicantNotice:
          'That NIC birth year looks unusual. Please double-check all 12 digits on your card.',
      };
    }
  } else {
    return {
      ok: false,
      reason: 'invalid_format',
      applicantNotice:
        'Please enter a valid Sri Lankan NIC — either 9 digits followed by V or X, or 12 digits.',
    };
  }

  let encodedGender: 'male' | 'female';
  let dayOfYearAdjusted: number;

  if (dayOfYearRaw >= 1 && dayOfYearRaw <= 366) {
    encodedGender = 'male';
    dayOfYearAdjusted = dayOfYearRaw;
  } else if (dayOfYearRaw >= 501 && dayOfYearRaw <= 866) {
    encodedGender = 'female';
    dayOfYearAdjusted = dayOfYearRaw - 500;
  } else {
    return {
      ok: false,
      reason: 'invalid_day_of_year',
      applicantNotice:
        'The digits inside this NIC do not match a valid calendar day. Please check the number carefully.',
    };
  }

  const resolved = resolveDrpDayToMonthDay(dayOfYearAdjusted, birthYear);
  if (!resolved) {
    return {
      ok: false,
      reason: 'invalid_calendar_date',
      applicantNotice:
        'The encoded date inside this NIC is not a valid calendar date. Please double-check your card.',
    };
  }

  const encodedDateOfBirth = `${birthYear}-${pad2(resolved.month)}-${pad2(resolved.day)}`;
  const refDate = options?.referenceDate ?? new Date();
  const ageYears = calculateCompletedAge(birthYear, resolved.month, resolved.day, refDate);
  const expectedDob = normalizeDobInput(options?.expectedDateOfBirth);

  const dobCrossCheck: NicDobMatchStatus = !expectedDob
    ? 'missing'
    : expectedDob === encodedDateOfBirth
      ? 'matches'
      : 'mismatch';

  const applicantNotice =
    dobCrossCheck === 'mismatch'
      ? 'The date of birth on your document differs from the date encoded in your NIC. Please confirm which date is correct.'
      : ageYears < 18
        ? 'The date encoded in this NIC shows an age under 18. A guardian or joint process may be required — please speak with our team.'
        : 'Read from the NIC number format. Identity authenticity will still be confirmed during Senfin review and your WhatsApp video call.';

  return {
    ok: true,
    format,
    normalizedNic: cleaned,
    birthYear,
    dayOfYearRaw,
    dayOfYearAdjusted,
    encodedGender,
    encodedDateOfBirth,
    ageYears,
    isAdult18Plus: ageYears >= 18,
    verificationStatus: 'encoded_not_verified',
    dobCrossCheck,
    applicantNotice,
    legacySuffix,
    legacyAsTwelveDigits: legacySuffix ? '19' + cleaned.slice(0,5) + '0' + cleaned.slice(5,9) : null,
  };
}
