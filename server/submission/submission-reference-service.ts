import crypto from 'node:crypto';
import { SUBMISSION_REFERENCE_PREFIX } from './types';

const SAFE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

/**
 * Generates an unpredictable, unique, human-safe internal submission reference.
 * Uses CSPRNG bytes to prevent enumeration. NEVER used as an authorization credential
 * and NEVER represents an external CDS account number.
 */
export function generateSubmissionReference(
  existingReferences: ReadonlySet<string>,
  prefix: string = SUBMISSION_REFERENCE_PREFIX,
): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    const bytes = crypto.randomBytes(8);
    let suffix = '';
    for (let i = 0; i < 8; i++) {
      suffix += SAFE_ALPHABET[bytes[i]! % SAFE_ALPHABET.length];
    }
    const candidate = `${prefix}-${suffix}`;
    if (!existingReferences.has(candidate)) {
      return candidate;
    }
  }
  throw new Error('Unable to generate unique submission reference.');
}

export function isValidSubmissionReferenceFormat(ref: string): boolean {
  return /^SEN-CDS-\d{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(ref);
}
