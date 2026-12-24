import sharp from 'sharp';
import {
  MAX_DECODED_PIXELS,
  QUALITY_ASSESSMENT_VERSION,
  type ApprovedDbDocumentType,
  type DocumentQualityAssessment,
  type PdfInspectionSummary,
  type ProcessingEligibility,
  type QualityIssueCode,
  type QualityMeasuredIndicators,
  type QualityOverallStatus,
} from './types';

const ACTION_COPY: Readonly<Record<QualityIssueCode, { en: string; si: string; ta: string }>> = {
  low_resolution: {
    en: 'The image resolution is too low. Please upload a clearer photo or scan at higher resolution.',
    si: 'ඡායාරූපයේ විභේදනය ඉතා අඩුය. කරුණාකර වඩාත් පැහැදිලි ඡායාරූපයක් හෝ ඉහළ ගුණාත්මක ස්කෑන් එකක් උඩුගත කරන්න.',
    ta: 'படத்தின் தெளிவுத்திறன் மிகவும் குறைவு. தயவுசெய்து தெளிவான புகைப்படம் அல்லது உயர் தெளிவுத்திறன் ஸ்கேனைப் பதிவேற்றவும்.',
  },
  blur_detected: {
    en: 'The photograph appears blurry. Please hold the camera steady and capture it again.',
    si: 'ඡායාරූපය බොඳ වී ඇති බව පෙනේ. කරුණාකර කැමරාව ස්ථාවරව තබා නැවත ඡායාරූපගත කරන්න.',
    ta: 'புகைப்படம் மங்கலாக உள்ளது. தயவுசெய்து கேமராவை நிலையாகப் பிடித்து மீண்டும் எடுக்கவும்.',
  },
  underexposed: {
    en: 'The image appears too dark. Please move to a better-lit area and avoid shadows.',
    si: 'ඡායාරූපය ඉතා අඳුරු බව පෙනේ. කරුණාකර හොඳ ආලෝකයක් ඇති තැනක සිට නැවත ගන්න.',
    ta: 'படம் மிகவும் இருட்டாக உள்ளது. தயவுசெய்து நன்கு வெளிச்சம் உள்ள இடத்தில் மீண்டும் எடுக்கவும்.',
  },
  overexposed: {
    en: 'The image appears overly bright or washed out. Please turn off direct flash and try again.',
    si: 'ඡායාරූපය අධික ලෙස දීප්තිමත් බව පෙනේ. කරුණාකර සෘජු ෆ්ලෑෂ් ආලෝකය නිවා නැවත උත්සාහ කරන්න.',
    ta: 'படம் அதிக பிரகாசமாக உள்ளது. தயவுசெய்து நேரடி ஃப்ளாஷை அணைத்து மீண்டும் முயற்சிக்கவும்.',
  },
  glare_detected: {
    en: 'There is a bright reflection over part of the document. Try capturing it without direct lighting.',
    si: 'ලේඛනයේ කොටසක් මත දීප්තිමත් පරාවර්තනයක් ඇත. සෘජු ආලෝකය නොමැතිව නැවත ගන්න.',
    ta: 'ஆவணத்தின் ஒரு பகுதியில் பிரகாசமான ஒளி பிரதிபலிப்பு உள்ளது. நேரடி வெளிச்சம் இல்லாமல் மீண்டும் எடுக்கவும்.',
  },
  low_contrast: {
    en: 'Text may be hard to distinguish from the background. Place the document on a darker flat surface.',
    si: 'පසුබිමෙන් අකුරු වෙන් කර ගැනීමට අපහසු විය හැක. ලේඛනය අඳුරු පැතලි මතුපිටක් මත තබන්න.',
    ta: 'பின்னணியிலிருந்து எழுத்துக்களை வேறுபடுத்துவது கடினமாக இருக்கலாம். ஆவணத்தை கருமையான சமதளத்தில் வைக்கவும்.',
  },
  possible_cropping: {
    en: 'Part of the document may be close to or outside the frame edge. Please include all four corners.',
    si: 'ලේඛනයේ කොටසක් රාමුවෙන් පිටත තිබිය හැක. කරුණාකර කොන් හතරම ඇතුළත් කරන්න.',
    ta: 'ஆவணத்தின் ஒரு பகுதி சட்டத்திற்கு வெளியே இருக்கலாம். தயவுசெய்து நான்கு மூலைகளையும் சேர்க்கவும்.',
  },
  rotated_orientation: {
    en: 'The image orientation metadata suggests rotation. We will keep your original and align a derived copy.',
    si: 'ඡායාරූපය හැරවී ඇති බව පෙනේ. ඔබේ මුල් පිටපත සුරැකිව තබා සකස් කළ පිටපතක් නිවැරදි කරනු ලැබේ.',
    ta: 'படத்தின் திசை சுழற்றப்பட்டுள்ளதாகத் தெரிகிறது. அசலை பாதுகாத்து நகலைச் சரிசெய்வோம்.',
  },
  skew_detected: {
    en: 'The document appears tilted. Place it flat and align the camera directly above it.',
    si: 'ලේඛනය ඇල වී ඇති බව පෙනේ. එය පැතලිව තබා කැමරාව කෙලින්ම ඉහළින් තබන්න.',
    ta: 'ஆவணம் சாய்ந்துள்ளதாகத் தெரிகிறது. அதை சமமாக வைத்து கேமராவை நேராக மேலே பிடிக்கவும்.',
  },
  password_protected_pdf: {
    en: 'This PDF is password-protected. Please upload an unlocked copy so reviewers can inspect it.',
    si: 'මෙම PDF ලේඛනය මුරපදයකින් ආරක්ෂා කර ඇත. කරුණාකර අගුළු නොදැමූ පිටපතක් උඩුගත කරන්න.',
    ta: 'இந்த PDF கடவுச்சொல் மூலம் பாதுகாக்கப்பட்டுள்ளது. தயவுசெய்து பூட்டப்படாத நகலைப் பதிவேற்றவும்.',
  },
  scanned_pdf_low_text: {
    en: 'This PDF appears to be a scanned image without selectable text. It is eligible for OCR review in Phase 11.',
    si: 'මෙම PDF ස්කෑන් කළ රූපයක් බව පෙනේ. එය Phase 11 OCR සමාලෝචනය සඳහා සුදුසුය.',
    ta: 'இந்த PDF ஸ்கேன் செய்யப்பட்ட படமாகத் தெரிகிறது. இது Phase 11 OCR ஆய்வுக்குத் தகுதியானது.',
  },
  empty_document_content: {
    en: 'No readable image or page content was found. Please re-upload a clear file.',
    si: 'කියවිය හැකි අන්තර්ගතයක් හමු නොවීය. කරුණාකර පැහැදිලි ගොනුවක් නැවත උඩුගත කරන්න.',
    ta: 'படிக்கக்கூடிய உள்ளடக்கம் எதுவும் காணப்படவில்லை. தயவுசெய்து தெளிவான கோப்பை மீண்டும் பதிவேற்றவும்.',
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Deterministic grayscale computer-vision metrics computed on a bounded analysis buffer.
 * Uses real Laplacian 3x3 convolution variance, intensity histogram, saturation ratios,
 * and border edge density — never fabricated accuracy scores.
 */
export async function measureImageQualityIndicators(
  buffer: Buffer,
  exifOrientation: number | null,
): Promise<{ indicators: QualityMeasuredIndicators; notes: string[] }> {
  const meta = await sharp(buffer, { limitInputPixels: MAX_DECODED_PIXELS, failOn: 'error' }).metadata();
  const widthPx = meta.width ?? 0;
  const heightPx = meta.height ?? 0;
  const effectiveMegapixels = widthPx && heightPx ? round2((widthPx * heightPx) / 1_000_000) : null;
  const aspectRatio = widthPx && heightPx ? round2(widthPx / heightPx) : null;

  // Analyze EXIF-normalized grayscale raster capped to 640px max edge for consistent metrics
  const { data, info } = await sharp(buffer, {
    limitInputPixels: MAX_DECODED_PIXELS,
    failOn: 'error',
  })
    .rotate()
    .flatten({ background: '#fff' })
    .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const w = info.width;
  const h = info.height;
  const totalPixels = w * h;

  let sum = 0;
  let sumSq = 0;
  let darkCount = 0;
  let brightCount = 0;

  for (let i = 0; i < totalPixels; i += 1) {
    const v = data[i];
    sum += v;
    sumSq += v * v;
    if (v <= 25) darkCount += 1;
    if (v >= 253) brightCount += 1;
  }

  const meanBrightness = totalPixels > 0 ? sum / totalPixels : 0;
  const variance = totalPixels > 0 ? Math.max(0, sumSq / totalPixels - meanBrightness * meanBrightness) : 0;
  const contrastStdDev = Math.sqrt(variance);
  const underexposedPixelRatio = totalPixels > 0 ? darkCount / totalPixels : 0;
  const overexposedPixelRatio = totalPixels > 0 ? brightCount / totalPixels : 0;

  // 3x3 discrete Laplacian kernel: [0, 1, 0; 1, -4, 1; 0, 1, 0]
  let lapSum = 0;
  let lapSumSq = 0;
  let lapCount = 0;
  let borderEdgeHits = 0;
  let borderTotal = 0;
  const borderMargin = Math.max(2, Math.floor(Math.min(w, h) * 0.03));

  for (let y = 1; y < h - 1; y += 1) {
    const isNearYBorder = y < borderMargin || y >= h - borderMargin;
    for (let x = 1; x < w - 1; x += 1) {
      const idx = y * w + x;
      const center = data[idx];
      const lap =
        data[idx - 1] + data[idx + 1] + data[idx - w] + data[idx + w] - 4 * center;
      lapSum += lap;
      lapSumSq += lap * lap;
      lapCount += 1;

      if (isNearYBorder || x < borderMargin || x >= w - borderMargin) {
        borderTotal += 1;
        if (Math.abs(lap) > 40) {
          borderEdgeHits += 1;
        }
      }
    }
  }

  const lapMean = lapCount > 0 ? lapSum / lapCount : 0;
  const sharpnessLaplacianVariance =
    lapCount > 0 ? Math.max(0, lapSumSq / lapCount - lapMean * lapMean) : 0;
  const edgeDensityBorderRatio = borderTotal > 0 ? borderEdgeHits / borderTotal : 0;

  const notes = [
    ' Sharpness measured using 3×3 discrete Laplacian variance on a <=640px EXIF-normalized grayscale raster.'.trim(),
    'Single image heuristics guide retake advice and do not guarantee OCR field legibility.',
  ];

  return {
    indicators: {
      widthPx,
      heightPx,
      effectiveMegapixels,
      aspectRatio,
      exifOrientation: exifOrientation ?? meta.orientation ?? null,
      sharpnessLaplacianVariance: round2(sharpnessLaplacianVariance),
      meanBrightness: round2(meanBrightness),
      contrastStdDev: round2(contrastStdDev),
      underexposedPixelRatio: round2(underexposedPixelRatio),
      overexposedPixelRatio: round2(overexposedPixelRatio),
      edgeDensityBorderRatio: round2(edgeDensityBorderRatio),
      skewEstimateDegrees: null, // Reserved for full Hough/deskew calibration
      pageCount: 1,
      nativeTextChars: null,
      hasNativeText: null,
      isScannedPdf: null,
    },
    notes,
  };
}

export async function assessImageQuality(params: {
  documentId: string;
  buffer: Buffer;
  documentType: ApprovedDbDocumentType;
  exifOrientation: number | null;
}): Promise<DocumentQualityAssessment> {
  const { indicators, notes } = await measureImageQualityIndicators(
    params.buffer,
    params.exifOrientation,
  );
  const issues: QualityIssueCode[] = [];

  const minSide = Math.min(indicators.widthPx ?? 0, indicators.heightPx ?? 0);
  const maxSide = Math.max(indicators.widthPx ?? 0, indicators.heightPx ?? 0);
  if (minSide < 400 || maxSide < 600) {
    issues.push('low_resolution');
  }

  const sharpness = indicators.sharpnessLaplacianVariance ?? 0;
  if (sharpness < 35) {
    issues.push('blur_detected');
  }

  const meanB = indicators.meanBrightness ?? 128;
  const underRatio = indicators.underexposedPixelRatio ?? 0;
  const overRatio = indicators.overexposedPixelRatio ?? 0;
  const contrast = indicators.contrastStdDev ?? 50;

  if (meanB < 52 || underRatio > 0.55) {
    issues.push('underexposed');
  }
  if (meanB > 242 || overRatio > 0.85) {
    issues.push('overexposed');
  } else if (overRatio > 0.35 && contrast > 25 && meanB < 232) {
    issues.push('glare_detected');
  }

  if (contrast < 16) {
    issues.push('low_contrast');
  }

  if ((indicators.edgeDensityBorderRatio ?? 0) > 0.28) {
    issues.push('possible_cropping');
  }

  if (indicators.exifOrientation && indicators.exifOrientation !== 1) {
    issues.push('rotated_orientation');
  }

  const severeRetakeIssues = issues.filter(
    (code) =>
      code === 'blur_detected' ||
      code === 'low_resolution' ||
      code === 'underexposed' ||
      code === 'overexposed',
  );

  // Avoid rejecting solely because one soft heuristic tripped when resolution is fine.
  let overallStatus: QualityOverallStatus = 'acceptable';
  let requiresReplacement = false;
  let requiresHumanReview = false;
  let processingEligibility: ProcessingEligibility = 'eligible';

  if (severeRetakeIssues.length >= 2 || (issues.includes('low_resolution') && minSide < 240)) {
    overallStatus = 'requires_retake';
    requiresReplacement = true;
    processingEligibility = 'blocked_requires_retake';
  } else if (issues.includes('blur_detected') && sharpness < 12) {
    overallStatus = 'requires_retake';
    requiresReplacement = true;
    processingEligibility = 'blocked_requires_retake';
  } else if (
    issues.includes('glare_detected') ||
    issues.includes('possible_cropping') ||
    issues.includes('low_contrast')
  ) {
    overallStatus = 'warning';
    requiresHumanReview = issues.includes('possible_cropping');
    processingEligibility = 'eligible_with_warnings';
  } else if (issues.length > 0) {
    overallStatus = 'warning';
    processingEligibility = 'eligible_with_warnings';
  }

  return {
    documentId: params.documentId,
    assessmentVersion: QUALITY_ASSESSMENT_VERSION,
    overallStatus,
    measuredIndicators: indicators,
    detectedIssues: issues,
    recommendedActions: issues.map((issueCode) => ({
      issueCode,
      ...ACTION_COPY[issueCode],
    })),
    requiresReplacement,
    requiresHumanReview,
    processingEligibility,
    measurementNotes: notes,
    assessedAt: new Date().toISOString(),
  };
}

export function assessPdfQuality(params: {
  documentId: string;
  pdf: PdfInspectionSummary;
}): DocumentQualityAssessment {
  const issues: QualityIssueCode[] = [];
  if (params.pdf.isPasswordProtected) {
    issues.push('password_protected_pdf');
  } else if (params.pdf.isCorrupted || params.pdf.pageCount === 0) {
    issues.push('empty_document_content');
  } else if (params.pdf.isScannedLikely) {
    issues.push('scanned_pdf_low_text');
  }

  const firstPage = params.pdf.pagesSummary[0];
  let overallStatus: QualityOverallStatus = 'acceptable';
  let requiresReplacement = false;
  let requiresHumanReview = false;
  let processingEligibility: ProcessingEligibility = 'eligible';

  if (issues.includes('password_protected_pdf') || issues.includes('empty_document_content')) {
    overallStatus = 'requires_retake';
    requiresReplacement = true;
    processingEligibility = 'blocked_requires_retake';
  } else if (issues.includes('scanned_pdf_low_text')) {
    overallStatus = 'warning';
    requiresHumanReview = false;
    processingEligibility = 'eligible_with_warnings';
  }

  return {
    documentId: params.documentId,
    assessmentVersion: QUALITY_ASSESSMENT_VERSION,
    overallStatus,
    measuredIndicators: {
      widthPx: firstPage ? firstPage.widthPt : null,
      heightPx: firstPage ? firstPage.heightPt : null,
      effectiveMegapixels: null,
      aspectRatio: firstPage && firstPage.heightPt > 0 ? round2(firstPage.widthPt / firstPage.heightPt) : null,
      exifOrientation: null,
      sharpnessLaplacianVariance: null,
      meanBrightness: null,
      contrastStdDev: null,
      underexposedPixelRatio: null,
      overexposedPixelRatio: null,
      edgeDensityBorderRatio: null,
      skewEstimateDegrees: null,
      pageCount: params.pdf.pageCount,
      nativeTextChars: params.pdf.nativeTextCharCount,
      hasNativeText: params.pdf.hasNativeText,
      isScannedPdf: params.pdf.isScannedLikely,
    },
    detectedIssues: issues,
    recommendedActions: issues.map((issueCode) => ({
      issueCode,
      ...ACTION_COPY[issueCode],
    })),
    requiresReplacement,
    requiresHumanReview,
    processingEligibility,
    measurementNotes: [
      'PDF assessment evaluates structure, page count, and selectable text presence only.',
      'Scanned PDF pages are queued as eligible_with_warnings for Phase 11 OCR extraction.',
    ],
    assessedAt: new Date().toISOString(),
  };
}
