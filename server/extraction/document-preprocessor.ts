import sharp from 'sharp';
import { MAX_DECODED_PIXELS, PREPROCESSING_VERSION } from '../documents/types';

export interface OcrPreparedImage {
  variant: 'oriented_color' | 'grayscale_normalized' | 'high_contrast_threshold';
  buffer: Buffer;
  widthPx: number;
  heightPx: number;
  transformations: string[];
  preprocessingVersion: string;
}

/**
 * Prepares non-destructive Sharp image derivatives optimized for OCR and independent vision passes.
 * Original uploaded evidence is NEVER modified. No generative character reconstruction is used.
 */
export async function prepareImageForExtraction(
  sourceBuffer: Buffer,
  options?: { includeThresholdVariant?: boolean; rotationDegrees?: number },
): Promise<OcrPreparedImage[]> {
  const variants: OcrPreparedImage[] = [];
  const rotateDeg = options?.rotationDegrees;

  let orientedPipeline = sharp(sourceBuffer, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  }).rotate(rotateDeg);

  orientedPipeline = orientedPipeline.resize({
    width: 2400,
    height: 2400,
    fit: 'inside',
    withoutEnlargement: true,
  });

  const oriented = await orientedPipeline
    .png({ compressionLevel: 6 })
    .toBuffer({ resolveWithObject: true });

  variants.push({
    variant: 'oriented_color',
    buffer: oriented.data,
    widthPx: oriented.info.width,
    heightPx: oriented.info.height,
    transformations: [
      rotateDeg ? `manual_rotate_${rotateDeg}` : 'exif_autorotate',
      'bounded_resize_2400',
      'strip_metadata',
    ],
    preprocessingVersion: PREPROCESSING_VERSION,
  });

  const gray = await sharp(oriented.data, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  })
    .grayscale()
    .normalize()
    .sharpen({ sigma: 0.8 })
    .median(1)
    .png({ compressionLevel: 6 })
    .toBuffer({ resolveWithObject: true });

  variants.push({
    variant: 'grayscale_normalized',
    buffer: gray.data,
    widthPx: gray.info.width,
    heightPx: gray.info.height,
    transformations: ['grayscale', 'contrast_normalize', 'mild_sharpen', 'mild_denoise', 'strip_metadata'],
    preprocessingVersion: PREPROCESSING_VERSION,
  });

  if (options?.includeThresholdVariant) {
    const threshold = await sharp(gray.data, {
      limitInputPixels: MAX_DECODED_PIXELS,
      failOn: 'error',
    })
      .threshold(165)
      .png({ compressionLevel: 6 })
      .toBuffer({ resolveWithObject: true });

    variants.push({
      variant: 'high_contrast_threshold',
      buffer: threshold.data,
      widthPx: threshold.info.width,
      heightPx: threshold.info.height,
      transformations: ['grayscale', 'contrast_normalize', 'binary_threshold_165', 'strip_metadata'],
      preprocessingVersion: PREPROCESSING_VERSION,
    });
  }

  return variants;
}
