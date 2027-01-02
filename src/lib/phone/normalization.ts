import { parsePhoneNumberFromString } from 'libphonenumber-js';

export type SupportedPhoneCountry = 'LK';

export const DEFAULT_PHONE_COUNTRY: SupportedPhoneCountry = 'LK';
export const DEFAULT_COUNTRY_CALLING_CODE = '+94';

export type PhoneNormalizationResult =
  | {
      ok: true;
      e164: string;
      nationalNumber: string;
      country: string;
      masked: string;
    }
  | {
      ok: false;
      code: 'EMPTY_PHONE' | 'INVALID_FORMAT' | 'UNSUPPORTED_COUNTRY' | 'NOT_MOBILE';
      message: string;
    };

/**
 * Normalizes and validates Sri Lankan phone numbers to strict E.164 format (+94XXXXXXXXX)
 * using libphonenumber-js. Never infers phone ownership from valid formatting.
 */
export function normalizePhoneNumber(
  rawInput: string,
  options?: { allowInternational?: boolean },
): PhoneNormalizationResult {
  const allowInternational = Boolean(options?.allowInternational);
  const cleaned = rawInput.trim().replace(/[\s\-()]/g, '');

  if (!cleaned) {
    return {
      ok: false,
      code: 'EMPTY_PHONE',
      message: 'Please enter a mobile number.',
    };
  }

  // Convert common international dial prefix 0094... -> +94...
  const candidate = cleaned.startsWith('00') ? `+${cleaned.slice(2)}` : cleaned;

  // Reject characters other than optional leading + and digits
  if (!/^\+?\d{7,15}$/.test(candidate)) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'Enter a valid Sri Lankan mobile number (e.g., 077 123 4567).',
    };
  }

  const parsed = parsePhoneNumberFromString(candidate, DEFAULT_PHONE_COUNTRY);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      code: 'INVALID_FORMAT',
      message: 'Enter a valid Sri Lankan mobile number (e.g., 077 123 4567).',
    };
  }

  if (!allowInternational && parsed.country !== 'LK') {
    return {
      ok: false,
      code: 'UNSUPPORTED_COUNTRY',
      message: 'Currently only Sri Lankan (+94) mobile numbers are supported.',
    };
  }

  // Sri Lankan mobile prefixes start with 7 (9 national digits: 7XXXXXXXX)
  if (parsed.country === 'LK' && !/^7\d{8}$/.test(parsed.nationalNumber)) {
    return {
      ok: false,
      code: 'NOT_MOBILE',
      message: 'Please provide a Sri Lankan mobile number starting with 07.',
    };
  }

  const e164 = parsed.number;
  return {
    ok: true,
    e164,
    nationalNumber: parsed.nationalNumber,
    country: parsed.country ?? 'LK',
    masked: maskPhoneNumber(e164),
  };
}

/**
 * Masks an E.164 phone number safely for logs and UI summaries (+94 77 ••• ••67).
 */
export function maskPhoneNumber(e164: string | null | undefined): string {
  if (!e164 || e164.length < 7) {
    return '••••';
  }
  const digits = e164.replace(/\D/g, '');
  if (digits.startsWith('94') && digits.length === 11) {
    return `+94 ${digits.slice(2, 4)} ••• ••${digits.slice(-2)}`;
  }
  const tail = digits.slice(-2);
  const head = e164.startsWith('+') ? e164.slice(0, 4) : digits.slice(0, 2);
  return `${head} ••• ••${tail}`;
}
