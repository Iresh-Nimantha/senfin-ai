import { getServerConfig } from '../config/env';

export interface ExtractionPolicyConfig {
  extractionPipelineEnabled: boolean;
  externalAiEnabled: boolean;
  groqVisionApproved: boolean;
  groqApiKeyConfigured: boolean;
  groqExtractionModel: string | null;
  groqVisionModel: string | null;
  ocrTimeoutMs: number;
  maxOcrConcurrency: number;
  maxPdfPagesForOcr: number;
  securityAuditVerified: boolean;
}

export function loadExtractionPolicyConfig(): ExtractionPolicyConfig {
  const serverCfg = getServerConfig();
  const externalAiFlag =
    process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' ||
    process.env.GROQ_VISION_APPROVED === 'true';

  const rawExtractionModel = (
    process.env.GROQ_EXTRACTION_MODEL ||
    process.env.GROQ_MODEL ||
    ''
  ).trim();
  const rawVisionModel = (process.env.GROQ_VISION_MODEL || '').trim();

  const ocrTimeoutRaw = Number(process.env.OCR_TIMEOUT_MS);
  const ocrTimeoutMs =
    Number.isFinite(ocrTimeoutRaw) && ocrTimeoutRaw >= 5_000 && ocrTimeoutRaw <= 120_000
      ? ocrTimeoutRaw
      : 45_000;

  return {
    extractionPipelineEnabled: process.env.ENABLE_EXTRACTION_PIPELINE === 'true',
    externalAiEnabled: externalAiFlag,
    groqVisionApproved: serverCfg.groqVisionApproved && process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true',
    groqApiKeyConfigured: serverCfg.groqConfigured,
    groqExtractionModel:
      externalAiFlag && serverCfg.groqConfigured && rawExtractionModel ? rawExtractionModel : null,
    groqVisionModel:
      serverCfg.groqVisionApproved &&
      process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' &&
      serverCfg.groqConfigured &&
      rawVisionModel
        ? rawVisionModel
        : null,
    ocrTimeoutMs,
    maxOcrConcurrency: 2,
    maxPdfPagesForOcr: 10,
    securityAuditVerified: false,
  };
}

export type ExtractionFailureClass = {
  code: string;
  retryable: boolean;
  userMessage: string;
};

const NON_RETRYABLE_CODES = new Set([
  'UNSUPPORTED_DOCUMENT',
  'CORRUPTED_FILE',
  'PASSWORD_PROTECTED_PDF',
  'PAGE_LIMIT_EXCEEDED',
  'UNAUTHORIZED',
  'INVALID_DOCUMENT_REF',
  'EXTERNAL_AI_NOT_APPROVED',
  'SUPERSEDED_VERSION',
  'INVALID_MODEL_OUTPUT',
]);

export function classifyExtractionError(error: unknown): ExtractionFailureClass {
  const err = error as { code?: string; message?: string };
  const code = err?.code || '';
  const msg = String(err?.message || '').toLowerCase();

  if (code && NON_RETRYABLE_CODES.has(code)) {
    return {
      code,
      retryable: false,
      userMessage: err?.message || 'Document extraction could not proceed with this file.',
    };
  }
  if (msg.includes('password')) {
    return {
      code: 'PASSWORD_PROTECTED_PDF',
      retryable: false,
      userMessage: 'Password-protected PDFs cannot be extracted. Please upload an unlocked copy.',
    };
  }
  if (msg.includes('timeout') || msg.includes('timed out')) {
    return {
      code: 'TIMEOUT',
      retryable: true,
      userMessage: 'Extraction timed out and can be retried.',
    };
  }
  if (msg.includes('429') || msg.includes('rate limit')) {
    return {
      code: 'RATE_LIMIT',
      retryable: true,
      userMessage: 'AI provider rate limit reached; retry scheduled.',
    };
  }
  if (msg.includes('corrupt') || msg.includes('invalid pdf') || msg.includes('malformed')) {
    return {
      code: 'CORRUPTED_FILE',
      retryable: false,
      userMessage: 'Document appears corrupted or unreadable.',
    };
  }
  return {
    code: 'TRANSIENT_EXTRACTION_ERROR',
    retryable: true,
    userMessage: 'Temporary extraction failure occurred. You may retry safely.',
  };
}

/**
 * Redacts NIC numbers, bank account numbers, and TINs before writing logs or chat summaries.
 */
export function maskSensitiveValue(value: string | null | undefined, visibleTail = 4): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length <= visibleTail) return '*'.repeat(trimmed.length);
  return `${'*'.repeat(Math.max(4, trimmed.length - visibleTail))}${trimmed.slice(-visibleTail)}`;
}

export function sanitizeTextForLog(input: string): string {
  return input
    .replace(/\b\d{9}[VXvx]\b/g, '[REDACTED_NIC]')
    .replace(/\b\d{12}\b/g, '[REDACTED_ID]')
    .replace(/\b\d{8,18}\b/g, '[REDACTED_NUM]')
    .slice(0, 240);
}
