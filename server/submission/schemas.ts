import { z } from 'zod';

export const submissionUuidSchema = z.string().uuid();

export const sha256Schema = z
  .string()
  .length(64)
  .regex(/^[a-f0-9]{64}$/);

export const prepareSubmissionRequestSchema = z
  .object({
    expectedRevision: z.number().int().min(0),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();

export const commitSubmissionRequestSchema = z
  .object({
    preparationId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    snapshotHash: sha256Schema,
    idempotencyKey: z.string().min(8).max(128),
    explicitSubmissionAuthorization: z.boolean(),
    acknowledgedReviewTerms: z.boolean(),
  })
  .strict();

export const submissionReceiptSchema = z.object({
  submissionId: z.string().uuid(),
  submissionReference: z.string().min(6).max(64),
  applicationId: z.string().uuid(),
  submittedAt: z.string().datetime({ offset: true }).or(z.string().min(10)),
  submissionStatus: z.enum(['submitted', 'under_review', 'approved', 'rejected', 'withdrawn']),
  applicantDisplayName: z.string().min(1),
  brokerDisplayName: z.string().min(1),
  assignedAdviserName: z.string().nullable(),
  reviewQueue: z.enum(['assigned_adviser', 'unassigned_review_queue']),
  externalCdsStatus: z.literal('not_submitted_external_api_unavailable'),
  externalCdsAccountOpened: z.literal(false),
  nextSteps: z.array(
    z.object({
      en: z.string(),
      si: z.string(),
      ta: z.string(),
    }),
  ),
  permittedActions: z.array(z.string()),
  acknowledgmentNotice: z.object({
    en: z.string(),
    si: z.string(),
    ta: z.string(),
  }),
});

export const applicationSummaryFilterSchema = z
  .object({
    includeDocumentMeta: z.boolean().optional(),
  })
  .strict();
