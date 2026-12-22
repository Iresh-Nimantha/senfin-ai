import crypto from 'node:crypto';
import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';
import type { LocalizedText } from './types';

function canonicalSortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalSortValue);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = canonicalSortValue((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/**
 * Computes a deterministic SHA-256 content hash over agreement key, version,
 * effective date, and approved text variants.
 */
export function computeAgreementContentHash(params: {
  consentKey: string;
  textVersion: string;
  effectiveDate: string;
  approvedText: LocalizedText;
}): string {
  const payload = canonicalSortValue({
    consentKey: params.consentKey,
    textVersion: params.textVersion,
    effectiveDate: params.effectiveDate,
    approvedText: params.approvedText,
  });
  return crypto.createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}

export function isVersionMismatch(acceptedVersion: string, currentVersion: string): boolean {
  return acceptedVersion.trim() !== currentVersion.trim();
}

export function isContentHashMismatch(acceptedHash: string, currentHash: string): boolean {
  return acceptedHash.toLowerCase() !== currentHash.toLowerCase();
}

export function resolveAgreementTextForLocale(
  text: LocalizedText,
  locale: SupportedLocale,
): string {
  return text[locale] || text.en;
}
