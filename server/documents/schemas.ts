import { z } from 'zod';
import {
  APPROVED_DB_DOCUMENT_TYPES,
  LOGICAL_DOCUMENT_CATEGORIES,
  MAX_DOCUMENT_FILE_BYTES,
  SUPPORTED_MIME_TYPES,
} from './types';

export const documentUuidSchema = z.string().uuid('Invalid identifier.');

export const approvedDbDocumentTypeSchema = z.enum(APPROVED_DB_DOCUMENT_TYPES);
export const supportedMimeTypeSchema = z.enum(SUPPORTED_MIME_TYPES);

/**
 * Accepts only approved DB document types or explicit bank sub-type aliases mapped server-side.
 * Rejects unapproved types (e.g. arbitrary strings or unapproved production extensions).
 */
export const requestedDocumentTypeSchema = z.enum([
  'nic_front',
  'nic_back',
  'bank_proof',
  'bank_statement',
  'bank_passbook',
  'bank_confirmation_letter',
  'address_proof',
  'selfie',
  'broker_requested',
]);

export const uploadIntentRequestSchema = z
  .object({
    applicationId: z.string().uuid(),
    documentType: requestedDocumentTypeSchema,
    originalFilename: z
      .string()
      .trim()
      .min(1, 'Filename is required.')
      .max(180, 'Filename is too long.'),
    mimeType: supportedMimeTypeSchema,
    byteSize: z
      .number()
      .int()
      .positive('File cannot be empty.')
      .max(MAX_DOCUMENT_FILE_BYTES, 'File exceeds maximum allowed size of 10 MiB.'),
    replacesDocumentId: z.string().uuid().optional(),
    idempotencyKey: z.string().trim().min(6).max(120).optional(),
  })
  .strict();

export const completeUploadRequestSchema = z
  .object({
    intentId: z.string().uuid(),
    ticket: z.string().max(2500).optional(),
    documentId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(6).max(120).optional(),
  })
  .strict();

export const confirmClassificationSchema = z
  .object({
    applicationId: documentUuidSchema.optional(),
    confirmedDocumentType: requestedDocumentTypeSchema,
    confirm: z.literal(true, {
      message: 'Explicit confirmation is required to set the document classification.',
    }),
  })
  .strict();

export const replaceDocumentRequestSchema = z
  .object({
    reason: z.string().trim().min(3).max(240).optional(),
    originalFilename: z.string().trim().min(1).max(180),
    mimeType: supportedMimeTypeSchema,
    byteSize: z.number().int().positive().max(MAX_DOCUMENT_FILE_BYTES),
    documentType: requestedDocumentTypeSchema.optional(),
  })
  .strict();

export const retryDocumentRequestSchema = z
  .object({
    idempotencyKey: z.string().trim().min(6).max(120).optional(),
  })
  .strict();

export const processDocumentJobSchema = z
  .object({
    jobId: z.string().uuid(),
    documentId: z.string().uuid(),
    applicationId: z.string().uuid(),
    nonce: z.string().trim().min(16).max(128),
    issuedAt: z.number().int().positive(),
    attempt: z.number().int().min(1).max(5).default(1),
  })
  .strict();

/**
 * Validated structured output schema for optional Groq Vision classification.
 * Never allows self-reported probabilities to be presented as calibrated accuracy
 * or legal authenticity verdicts.
 */
export const groqVisionClassificationOutputSchema = z
  .object({
    candidateDocumentType: z.enum(LOGICAL_DOCUMENT_CATEGORIES),
    alternativeDocumentTypes: z.array(z.enum(LOGICAL_DOCUMENT_CATEGORIES)).max(4).default([]),
    detectedDocumentSide: z
      .enum(['front', 'back', 'single_page', 'multi_page', 'unknown'])
      .default('unknown'),
    evidenceIndicators: z.array(z.string().trim().max(120)).max(8).default([]),
    classificationStatus: z.enum([
      'recognized',
      'ambiguous',
      'unknown',
      'mismatch',
      'requires_confirmation',
    ]),
    uncertaintyReasons: z.array(z.string().trim().max(180)).max(6).default([]),
    requiresUserConfirmation: z.boolean(),
    qualityObservations: z.array(z.string().trim().max(180)).max(6).default([]),
  })
  .strict();

export type GroqVisionClassificationOutput = z.infer<typeof groqVisionClassificationOutputSchema>;
