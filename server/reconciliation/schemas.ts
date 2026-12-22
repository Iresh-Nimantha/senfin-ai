import { z } from 'zod';

export const reconciliationUuidSchema = z.string().uuid();

export const reconcileRequestSchema = z.object({
  expectedRevision: z.number().int().min(0).optional(),
  manualEntries: z
    .record(z.string().min(1).max(80), z.union([z.string().max(500), z.boolean(), z.null()]))
    .optional(),
  referenceDateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional(),
});

export const confirmDefaultsRequestSchema = z.object({
  expectedRevision: z.number().int().min(0),
  confirmations: z
    .array(
      z.object({
        fieldKey: z.string().min(1).max(80).regex(/^[a-z0-9_]+$/),
        value: z.string().trim().min(1).max(500),
        explicitlyConfirmed: z.literal(true),
      }),
    )
    .min(1)
    .max(30),
});

export const resolveConflictRequestSchema = z.object({
  conflictId: z.string().min(1).max(160),
  expectedRevision: z.number().int().min(0),
  resolutionAction: z.enum([
    'select_candidate',
    'enter_corrected_value',
    'replace_document',
    'request_staff_review',
    'acknowledge_info',
  ]),
  selectedCandidateId: z.string().min(1).max(160).optional(),
  correctedValue: z.string().trim().min(1).max(500).optional(),
  reason: z.string().trim().min(3).max(400).optional(),
});

export const bankSearchQuerySchema = z.object({
  q: z.string().max(120).optional(),
});

export const branchSearchQuerySchema = z.object({
  q: z.string().max(120).optional(),
});
