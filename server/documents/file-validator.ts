import crypto from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import {
  MAX_DECODED_PIXELS,
  MAX_DOCUMENT_FILE_BYTES,
  MAX_IMAGE_DIMENSION,
  MAX_SELFIE_FILE_BYTES,
  type ApprovedDbDocumentType,
  type SupportedDocumentMimeType,
} from './types';

export interface SignatureDetectionResult {
  detectedMime: SupportedDocumentMimeType | null;
  extension: 'jpg' | 'png' | 'webp' | 'pdf' | null;
  suspiciousReason: string | null;
}

export interface ServerFileValidationResult {
  ok: boolean;
  detectedMime: SupportedDocumentMimeType | null;
  extension: 'jpg' | 'png' | 'webp' | 'pdf' | null;
  byteSize: number;
  sha256: string;
  widthPx: number | null;
  heightPx: number | null;
  exifOrientation: number | null;
  errors: string[];
  warnings: string[];
}

const MIME_TO_EXT: Readonly<Record<SupportedDocumentMimeType, 'jpg' | 'png' | 'webp' | 'pdf'>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

const EXT_TO_MIME: Readonly<Record<string, SupportedDocumentMimeType>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

const DANGEROUS_EXTENSIONS = new Set([
  '.exe', '.dll', '.bat', '.cmd', '.sh', '.js', '.mjs', '.cjs', '.ts',
  '.html', '.htm', '.svg', '.xml', '.php', '.py', '.rb', '.jar', '.zip',
  '.rar', '.7z', '.tar', '.gz', '.iso', '.msi', '.docm', '.xlsm',
]);

/**
 * Inspects binary magic bytes independently of client MIME type or file extension.
 */
export function detectFileSignature(buffer: Buffer): SignatureDetectionResult {
  if (buffer.length < 4) {
    return { detectedMime: null, extension: null, suspiciousReason: 'File is too small to contain a valid header.' };
  }

  // Reject executable/archive/script magic headers immediately
  if (buffer[0] === 0x4d && buffer[1] === 0x5a) {
    return { detectedMime: null, extension: null, suspiciousReason: 'Executable binary (MZ) rejected.' };
  }
  if (buffer[0] === 0x7f && buffer[1] === 0x45 && buffer[2] === 0x4c && buffer[3] === 0x46) {
    return { detectedMime: null, extension: null, suspiciousReason: 'ELF binary rejected.' };
  }
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05)) {
    return { detectedMime: null, extension: null, suspiciousReason: 'Compressed archive (ZIP/Office container) rejected.' };
  }
  if (buffer[0] === 0x1f && buffer[1] === 0x8b) {
    return { detectedMime: null, extension: null, suspiciousReason: 'GZIP archive rejected.' };
  }

  const headAscii = buffer.subarray(0, Math.min(buffer.length, 256)).toString('utf8').trimStart().toLowerCase();
  if (headAscii.startsWith('<svg') || headAscii.startsWith('<!doctype html') || headAscii.startsWith('<html') || headAscii.startsWith('<script')) {
    return { detectedMime: null, extension: null, suspiciousReason: 'Active markup/script file (SVG/HTML) rejected.' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { detectedMime: 'image/jpeg', extension: 'jpg', suspiciousReason: null };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { detectedMime: 'image/png', extension: 'png', suspiciousReason: null };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { detectedMime: 'image/webp', extension: 'webp', suspiciousReason: null };
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { detectedMime: 'application/pdf', extension: 'pdf', suspiciousReason: null };
  }

  return { detectedMime: null, extension: null, suspiciousReason: 'Unsupported or unrecognized file signature.' };
}

export function sanitizeOriginalFilename(rawName: string): string {
  const base = path.basename(rawName || 'document').replace(/[^\w.\- ()]/g, '_').trim();
  return base.slice(0, 120) || 'document';
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Deterministic PII-free server storage path convention compatible with Supabase RLS prefix checks.
 * Format: applicants/{userId}/applications/{applicationId}/{documentId}/original.{ext}
 */
export function buildServerStoragePath(params: {
  userId: string;
  applicationId: string;
  documentId: string;
  extension: 'jpg' | 'png' | 'webp' | 'pdf';
}): string {
  const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRe.test(params.userId) || !uuidRe.test(params.applicationId) || !uuidRe.test(params.documentId)) {
    throw new Error('Storage path segments must be valid UUIDs.');
  }
  return `applicants/${params.userId}/applications/${params.applicationId}/${params.documentId}/original.${params.extension}`;
}

export function buildDerivedStoragePath(params: {
  userId: string;
  applicationId: string;
  documentId: string;
  derivativeName: string;
  extension: 'jpg' | 'png' | 'webp';
}): string {
  const safeBase = params.derivativeName.replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'derived';
  return `applicants/${params.userId}/applications/${params.applicationId}/${params.documentId}/processed/${safeBase}.${params.extension}`;
}

/**
 * Validates file signature, declared MIME consistency, byte size limits, image integrity,
 * pixel/dimension caps (decompression-bomb protection), and suspicious PDF active content.
 */
export async function validateDocumentBuffer(params: {
  buffer: Buffer;
  declaredMimeType: SupportedDocumentMimeType;
  originalFilename: string;
  documentType: ApprovedDbDocumentType;
}): Promise<ServerFileValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byteSize = params.buffer.length;
  const sha256 = computeSha256(params.buffer);

  if (byteSize === 0) {
    return {
      ok: false,
      detectedMime: null,
      extension: null,
      byteSize,
      sha256,
      widthPx: null,
      heightPx: null,
      exifOrientation: null,
      errors: ['Uploaded file is empty.'],
      warnings,
    };
  }

  const maxAllowed =
    params.documentType === 'selfie' ? MAX_SELFIE_FILE_BYTES : MAX_DOCUMENT_FILE_BYTES;
  if (byteSize > maxAllowed) {
    errors.push(
      `File exceeds the maximum allowed size (${Math.round(maxAllowed / (1024 * 1024))} MiB).`,
    );
  }

  const ext = path.extname(params.originalFilename || '').toLowerCase();
  if (ext && DANGEROUS_EXTENSIONS.has(ext)) {
    errors.push(`File extension ${ext} is not permitted.`);
  }
  if (ext && EXT_TO_MIME[ext] && EXT_TO_MIME[ext] !== params.declaredMimeType) {
    errors.push('Declared file type does not match the filename extension.');
  }

  const sig = detectFileSignature(params.buffer);
  if (!sig.detectedMime || !sig.extension) {
    errors.push(sig.suspiciousReason || 'File signature does not match an approved document format.');
    return {
      ok: false,
      detectedMime: null,
      extension: null,
      byteSize,
      sha256,
      widthPx: null,
      heightPx: null,
      exifOrientation: null,
      errors,
      warnings,
    };
  }

  if (sig.detectedMime !== params.declaredMimeType) {
    errors.push(
      `Declared MIME type (${params.declaredMimeType}) does not match actual file signature (${sig.detectedMime}).`,
    );
  }

  if (params.documentType === 'selfie' && sig.detectedMime === 'application/pdf') {
    errors.push('Selfie verification requires a JPEG, PNG, or WebP image (PDF is not accepted).');
  }

  let widthPx: number | null = null;
  let heightPx: number | null = null;
  let exifOrientation: number | null = null;

  if (sig.detectedMime.startsWith('image/')) {
    try {
      const metadata = await sharp(params.buffer, {
        limitInputPixels: MAX_DECODED_PIXELS,
        failOn: 'error',
      }).metadata();

      widthPx = metadata.width ?? null;
      heightPx = metadata.height ?? null;
      exifOrientation = metadata.orientation ?? null;

      if (!widthPx || !heightPx) {
        errors.push('Image dimensions could not be verified.');
      } else {
        if (widthPx > MAX_IMAGE_DIMENSION || heightPx > MAX_IMAGE_DIMENSION) {
          errors.push(`Image dimensions (${widthPx}×${heightPx}) exceed the ${MAX_IMAGE_DIMENSION}px limit.`);
        }
        if (widthPx * heightPx > MAX_DECODED_PIXELS) {
          errors.push('Image pixel count exceeds safety limit.');
        }
      }

      // Attempt bounded decode to catch truncated or corrupted images
      await sharp(params.buffer, {
        limitInputPixels: MAX_DECODED_PIXELS,
        failOn: 'error',
      })
        .resize({ width: 64, height: 64, fit: 'inside' })
        .raw()
        .toBuffer();
    } catch {
      errors.push('Image appears corrupted or exceeds safe decoding limits.');
    }
  } else if (sig.detectedMime === 'application/pdf') {
    // Check raw PDF markers for active/embedded risk signals without executing anything
    const rawSample = params.buffer.toString('latin1');
    if (/\/JavaScript\b|\/JS\b/i.test(rawSample)) {
      errors.push('PDF contains embedded JavaScript and was rejected for security.');
    }
    if (/\/Launch\b/i.test(rawSample)) {
      errors.push('PDF contains embedded launch actions and was rejected for security.');
    }
    if (/\/EmbeddedFile\b/i.test(rawSample)) {
      warnings.push('PDF contains embedded attachments; attachments are ignored and never executed.');
    }
    if (!rawSample.includes('%%EOF')) {
      warnings.push('PDF EOF marker was not found near the end of file; verifying structure.');
    }
  }

  return {
    ok: errors.length === 0,
    detectedMime: sig.detectedMime,
    extension: sig.extension,
    byteSize,
    sha256,
    widthPx,
    heightPx,
    exifOrientation,
    errors,
    warnings,
  };
}

/**
 * Checks application-scoped duplicate uploads by exact SHA-256 checksum only.
 * Never reveals whether another applicant uploaded the same file.
 */
export function findApplicationDuplicateByChecksum(params: {
  checksumSha256: string;
  applicationDocuments: Array<{
    id: string;
    applicationId: string;
    documentType: ApprovedDbDocumentType;
    checksumSha256: string;
    isActive: boolean;
  }>;
  targetApplicationId: string;
  excludeDocumentId?: string;
}): {
  isDuplicate: boolean;
  matchingDocumentId: string | null;
  matchingDocumentType: ApprovedDbDocumentType | null;
} {
  const match = params.applicationDocuments.find(
    (doc) =>
      doc.applicationId === params.targetApplicationId &&
      doc.isActive &&
      doc.id !== params.excludeDocumentId &&
      doc.checksumSha256.toLowerCase() === params.checksumSha256.toLowerCase(),
  );
  return {
    isDuplicate: Boolean(match),
    matchingDocumentId: match?.id ?? null,
    matchingDocumentType: match?.documentType ?? null,
  };
}

export function getExtensionForMime(mime: SupportedDocumentMimeType): 'jpg' | 'png' | 'webp' | 'pdf' {
  return MIME_TO_EXT[mime];
}
