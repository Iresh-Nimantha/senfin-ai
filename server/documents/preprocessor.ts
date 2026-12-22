import sharp from 'sharp';
import { buildDerivedStoragePath } from './file-validator';
import {
  MAX_DECODED_PIXELS,
  PREPROCESSING_VERSION,
  type PreprocessingDerivative,
} from './types';

export interface GeneratedDerivativeBundle {
  metadata: PreprocessingDerivative;
  buffer: Buffer;
}

/**
 * Non-destructive Sharp preprocessing pipeline for Phase 11 extraction preparation.
 * - Preserves the original uploaded object untouched.
 * - Strips EXIF/GPS metadata ONLY on derived copies.
 * - Never reconstructs or alters document text via generative AI.
 */
export async function generateImageDerivatives(params: {
  sourceBuffer: Buffer;
  userId: string;
  applicationId: string;
  documentId: string;
}): Promise<GeneratedDerivativeBundle[]> {
  const bundles: GeneratedDerivativeBundle[] = [];

  // 1. EXIF-orientation corrected, safely resized derivative (max 2400px, metadata stripped)
  const oriented = await sharp(params.sourceBuffer, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  })
    .rotate()
    .resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 90, chromaSubsampling: '4:4:4' })
    .toBuffer({ resolveWithObject: true });

  bundles.push({
    buffer: oriented.data,
    metadata: {
      kind: 'orientation_corrected',
      storagePath: buildDerivedStoragePath({
        userId: params.userId,
        applicationId: params.applicationId,
        documentId: params.documentId,
        derivativeName: 'oriented',
        extension: 'jpg',
      }),
      mimeType: 'image/jpeg',
      widthPx: oriented.info.width,
      heightPx: oriented.info.height,
      byteSize: oriented.info.size,
      transformations: ['exif_autorotate', 'bounded_resize_2400', 'strip_metadata'],
      preprocessingVersion: PREPROCESSING_VERSION,
    },
  });

  // 2. Grayscale contrast-normalized derivative for Phase 11 OCR readiness
  const gray = await sharp(oriented.data, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  })
    .grayscale()
    .normalize()
    .median(1)
    .png({ compressionLevel: 6 })
    .toBuffer({ resolveWithObject: true });

  bundles.push({
    buffer: gray.data,
    metadata: {
      kind: 'grayscale_enhanced',
      storagePath: buildDerivedStoragePath({
        userId: params.userId,
        applicationId: params.applicationId,
        documentId: params.documentId,
        derivativeName: 'ocr_gray',
        extension: 'png',
      }),
      mimeType: 'image/png',
      widthPx: gray.info.width,
      heightPx: gray.info.height,
      byteSize: gray.info.size,
      transformations: ['grayscale', 'contrast_normalize', 'mild_denoise', 'strip_metadata'],
      preprocessingVersion: PREPROCESSING_VERSION,
    },
  });

  // 3. Lightweight preview thumbnail (max 420px, metadata stripped)
  const thumb = await sharp(oriented.data, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  })
    .resize({ width: 420, height: 420, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer({ resolveWithObject: true });

  bundles.push({
    buffer: thumb.data,
    metadata: {
      kind: 'thumbnail',
      storagePath: buildDerivedStoragePath({
        userId: params.userId,
        applicationId: params.applicationId,
        documentId: params.documentId,
        derivativeName: 'thumb',
        extension: 'webp',
      }),
      mimeType: 'image/webp',
      widthPx: thumb.info.width,
      heightPx: thumb.info.height,
      byteSize: thumb.info.size,
      transformations: ['thumbnail_resize_420', 'strip_metadata'],
      preprocessingVersion: PREPROCESSING_VERSION,
    },
  });

  return bundles;
}
