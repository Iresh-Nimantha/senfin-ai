/**
 * Validates URLs rendered inside Markdown links so javascript: or data: URIs
 * can never be emitted into anchor href attributes.
 */
export function sanitizeExternalUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('#')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strips control characters from user search input.
 */
export function sanitizeSearchInput(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 120);
}

/**
 * Masks sensitive-looking identifiers (such as Sri Lankan NIC formats)
 * when formatting logs or diagnostics.
 */
export function redactPotentialPii(text: string): string {
  return text
    .replace(/\b\d{9}[vVxX]\b/g, '[NIC-REDACTED]')
    .replace(/\b\d{12}\b/g, '[NIC-REDACTED]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL-REDACTED]');
}
