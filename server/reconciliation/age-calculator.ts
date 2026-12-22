import { DEFAULT_REFERENCE_TIMEZONE } from './types';
import { validateIsoOrRawDate } from './date-validator';

export interface AgeCalculationResult {
  valid: boolean;
  ageYears: number | null;
  referenceDateLocal: string;
  timezone: string;
  isLeapDayBirthday: boolean;
  status: 'calculated' | 'missing_dob' | 'invalid_dob' | 'future_dob';
  note: string;
}

function getLocalDateParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? '1970');
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? '1');
  return { year, month, day };
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Deterministic age calculator anchored to explicit reference date + timezone (`Asia/Colombo`).
 * - Properly handles leap-day (Feb 29) birthdays in non-leap years (turns older on Mar 1).
 * - Derived dynamically — should NOT be persisted permanently as stale static data.
 * - Rejects invalid/future/missing dates without guessing.
 */
export function calculateAgeYears(params: {
  dateOfBirth: string | null | undefined;
  referenceDateIso?: string;
  timeZone?: string;
}): AgeCalculationResult {
  const tz = params.timeZone ?? DEFAULT_REFERENCE_TIMEZONE;
  const refInstant = params.referenceDateIso ? new Date(params.referenceDateIso) : new Date();
  const safeRef = Number.isNaN(refInstant.getTime()) ? new Date() : refInstant;
  const refParts = getLocalDateParts(safeRef, tz);
  const referenceDateLocal = `${String(refParts.year).padStart(4, '0')}-${String(refParts.month).padStart(2, '0')}-${String(refParts.day).padStart(2, '0')}`;

  const checked = validateIsoOrRawDate(params.dateOfBirth, {
    allowFuture: false,
    referenceDateIso: referenceDateLocal,
  });

  if (checked.status === 'missing') {
    return {
      valid: false,
      ageYears: null,
      referenceDateLocal,
      timezone: tz,
      isLeapDayBirthday: false,
      status: 'missing_dob',
      note: 'Date of birth is not yet available to calculate age.',
    };
  }
  if (checked.status === 'future_date') {
    return {
      valid: false,
      ageYears: null,
      referenceDateLocal,
      timezone: tz,
      isLeapDayBirthday: false,
      status: 'future_dob',
      note: 'Date of birth cannot be in the future.',
    };
  }
  if (!checked.valid || !checked.normalizedIso) {
    return {
      valid: false,
      ageYears: null,
      referenceDateLocal,
      timezone: tz,
      isLeapDayBirthday: false,
      status: 'invalid_dob',
      note: 'Date of birth is invalid or ambiguous.',
    };
  }

  const [dobYear, dobMonth, dobDay] = checked.normalizedIso.split('-').map(Number);
  const isLeapDayBirthday = dobMonth === 2 && dobDay === 29;

  let age = refParts.year - dobYear;
  const hasReachedBirthdayThisYear = isLeapDayBirthday && !isLeapYear(refParts.year)
    ? refParts.month > 2 // March 1 or later in a non-leap year
    : refParts.month > dobMonth || (refParts.month === dobMonth && refParts.day >= dobDay);

  if (!hasReachedBirthdayThisYear) {
    age -= 1;
  }

  if (age < 0) {
    return {
      valid: false,
      ageYears: null,
      referenceDateLocal,
      timezone: tz,
      isLeapDayBirthday,
      status: 'future_dob',
      note: 'Date of birth cannot be in the future.',
    };
  }

  return {
    valid: true,
    ageYears: age,
    referenceDateLocal,
    timezone: tz,
    isLeapDayBirthday,
    status: 'calculated',
    note: `Calculated from date of birth as of ${referenceDateLocal} (${tz}).`,
  };
}
