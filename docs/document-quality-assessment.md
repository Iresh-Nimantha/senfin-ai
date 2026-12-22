# Document Quality Assessment (Phase 10)

Implemented in `/server/documents/quality-assessor.ts` (`QUALITY_ASSESSMENT_VERSION = '2026.10.1'`).

## Measured Image Indicators (Sharp)

Computed on a bounded `<=640px` EXIF-normalized grayscale raster:
- Resolution (`widthPx`, `heightPx`, `effectiveMegapixels`, `aspectRatio`)
- `exifOrientation`
- `sharpnessLaplacianVariance` (3×3 discrete Laplacian kernel)
- `meanBrightness` & `contrastStdDev`
- `underexposedPixelRatio` (`<=25`) & `overexposedPixelRatio` (`>=245` glare indicator)
- `edgeDensityBorderRatio` (possible cropping indicator)

## Honesty Policy

- Distinguishes measured indicators from subjective judgments.
- Never emits fabricated accuracy percentages.
- Avoids rejecting solely due to one soft heuristic unless severe blur/resolution/exposure failure is present.
- Actionable retake guidance is provided in English, Sinhala, and Tamil.
