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

## Phase 28 live guidance

The client samples a 160 × 100 luminance grid every 250 ms. It checks source resolution, exposure, white pixels, inter-frame motion, local contrast and edge activity near each side. Only the preceding grid is needed for comparison. The hints are advisory. A bright background may resemble glare and textured surroundings can resemble card edges.

The automated frame test covers low resolution, darkness, glare, movement, flat detail and a stable pattern. No card recognition, fraud detection or calibrated confidence score follows from these tests.

![Phase 28 live guidance](phase28/captured-front.png)

[Browser comparisons](phase-28-visual-verification.md) · [Verification report](phase-28-verification-report.md)
