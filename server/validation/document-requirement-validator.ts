import type { ValidatorOutcome } from './field-validator';
import type { ValidationContext } from './types';

export function validateRequiredDocumentPresence(
  ctx: ValidationContext,
  requiredDocumentTypes: string[],
): ValidatorOutcome {
  const activeTypes = new Set(
    ctx.documents
      .filter((d) => !d.isReplaced && d.status !== 'failed')
      .map((d) => d.documentType),
  );
  const missing = requiredDocumentTypes.filter((t) => !activeTypes.has(t));
  if (missing.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `missing_docs:${missing.sort().join(',')}`,
      technicalReasonCode: 'REQUIRED_DOCUMENT_MISSING',
      message: {
        en: `Missing required document(s): ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}.`,
        si: `අවශ්‍ය ලේඛන අඩුයි: ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}.`,
        ta: `தேவையான ஆவணங்கள் இல்லை: ${missing.map((m) => m.replace(/_/g, ' ')).join(', ')}.`,
      },
    };
  }
  return {
    status: 'passed',
    technicalReasonCode: 'REQUIRED_DOCUMENTS_PRESENT',
    message: {
      en: 'Required KYC documents are uploaded.',
      si: 'අවශ්‍ය KYC ලේඛන උඩුගත කර ඇත.',
      ta: 'தேவையான KYC ஆவணங்கள் பதிவேற்றப்பட்டுள்ளன.',
    },
  };
}

export function validateDocumentQualityState(ctx: ValidationContext): ValidatorOutcome {
  const bad = ctx.documents.filter(
    (d) =>
      !d.isReplaced &&
      (d.qualityVerdict === 'needs_retake' || d.qualityVerdict === 'unreadable'),
  );
  if (bad.length > 0) {
    return {
      status: 'failed',
      rootCauseKey: `poor_quality:${bad.map((d) => d.documentType).sort().join(',')}`,
      documentIds: bad.map((d) => d.documentId),
      technicalReasonCode: 'DOCUMENT_QUALITY_UNREADABLE',
      message: {
        en: `Please replace unclear document(s): ${bad.map((d) => d.documentType.replace(/_/g, ' ')).join(', ')}.`,
        si: `අපැහැදිලි ලේඛන වෙනස් කරන්න: ${bad.map((d) => d.documentType.replace(/_/g, ' ')).join(', ')}.`,
        ta: `தெளிவற்ற ஆவணங்களை மாற்றவும்: ${bad.map((d) => d.documentType.replace(/_/g, ' ')).join(', ')}.`,
      },
    };
  }
  return {
    status: 'passed',
    technicalReasonCode: 'DOCUMENT_QUALITY_OK',
    message: {
      en: 'No active documents flagged unreadable.',
      si: 'අපැහැදිලි ලේඛන හමු නොවීය.',
      ta: 'தெளிவற்ற ஆவணங்கள் எதுவும் இல்லை.',
    },
  };
}
