import type { NormalizedEvidenceRegion } from './types';

/**
 * Validates that a bounding box region is geometrically real and within image/page dimensions.
 * Rejects invented or degenerate coordinates instead of storing fabricated boxes.
 */
export function sanitizeEvidenceRegion(
  region: NormalizedEvidenceRegion | null | undefined,
): NormalizedEvidenceRegion | null {
  if (!region) return null;
  const { x0, y0, x1, y1 } = region.bbox;
  if (
    !Number.isFinite(x0) ||
    !Number.isFinite(y0) ||
    !Number.isFinite(x1) ||
    !Number.isFinite(y1)
  ) {
    return null;
  }
  if (x1 <= x0 || y1 <= y0 || x0 < 0 || y0 < 0) {
    return null;
  }
  if (
    typeof region.imageWidthPx === 'number' &&
    region.coordinateSpace === 'pixel' &&
    x1 > region.imageWidthPx + 4
  ) {
    return null;
  }
  if (
    typeof region.imageHeightPx === 'number' &&
    region.coordinateSpace === 'pixel' &&
    y1 > region.imageHeightPx + 4
  ) {
    return null;
  }
  return region;
}

/**
 * Verifies whether a candidate's supporting snippet genuinely appears in the extracted source text.
 */
export function verifySupportingTextPresence(
  supportingText: string | null | undefined,
  pageTexts: string[],
): boolean {
  if (!supportingText || !supportingText.trim()) return false;
  const normNeedle = supportingText.toLowerCase().replace(/\s+/g, ' ').trim();
  if (normNeedle.length < 2) return false;
  return pageTexts.some((t) => t.toLowerCase().replace(/\s+/g, ' ').includes(normNeedle));
}

export function isSensitiveFieldKey(fieldKey: string): boolean {
  return /(nic|account|tin|passport|dob|dateofbirth|address|name)/i.test(fieldKey);
}
