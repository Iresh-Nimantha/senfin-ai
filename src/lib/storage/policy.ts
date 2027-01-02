export const PRIVATE_STORAGE_BUCKETS = [
  'cds-documents-private',
  'cds-private-documents',
] as const;

export type PrivateStorageBucket = (typeof PRIVATE_STORAGE_BUCKETS)[number];

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
] as const;

export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024; // 10 MiB

/**
 * Validates file signature (magic bytes) rather than trusting client MIME headers alone.
 */
export function detectSignatureMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  return null;
}

export function buildScopedStoragePath(
  userId: string,
  applicationId: string,
  documentId: string,
  extension: 'pdf' | 'jpg' | 'png',
): string {
  const safeUser = userId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeApp = applicationId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeDoc = documentId.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeUser || !safeApp || !safeDoc) {
    throw new Error('Invalid ownership identifiers for storage path.');
  }
  return `${safeUser}/${safeApp}/${safeDoc}.${extension}`;
}

export function isPathOwnedByUser(storagePath: string, userId: string): boolean {
  const normalized = storagePath.replace(/^\/+/, '');
  if (normalized.includes('..') || !userId) {
    return false;
  }
  return normalized.startsWith(`${userId}/`);
}
