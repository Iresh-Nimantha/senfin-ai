import { z } from 'zod';
import { fieldCategorySchema, questionnaireUuidSchema, supportedLocaleSchema } from '../questionnaire/schemas';

export const validationUuidSchema = questionnaireUuidSchema;
export const validationLocaleSchema = supportedLocaleSchema;
export const validationCategorySchema = fieldCategorySchema;

export const validationSeveritySchema = z.enum([
  'informational',
  'warning',
  'blocking',
  'requires_staff_review',
  'pending',
  'system_unavailable',
]);

export const validationRunScopeSchema = z.enum([
  'full_application',
  'incremental',
  'category',
  'document_event',
  'manual_revalidation',
  'confirmation_gate',
]);

export const runValidationRequestSchema = z
  .object({
    scope: validationRunScopeSchema.default('full_application'),
    categoryKey: validationCategorySchema.optional(),
    changedFieldKeys: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
    changedDocumentTypes: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    expectedRevision: z.number().int().min(0).optional(),
    trigger: z.string().trim().min(1).max(60).optional(),
  })
  .strict();

export const prepareCategoryConfirmationRequestSchema = z
  .object({
    expectedRevision: z.number().int().min(0),
    idempotencyKey: z.string().trim().min(8).max(120),
    language: validationLocaleSchema.default('en'),
  })
  .strict();

export const confirmCategoryRequestSchema = z
  .object({
    preparationId: z.string().trim().min(8).max(120),
    idempotencyKey: z.string().trim().min(8).max(120),
    expectedRevision: z.number().int().min(0),
    snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
    explicitConfirmation: z.literal(true),
  })
  .strict();

export const validationIssuesFilterSchema = z
  .object({
    severity: validationSeveritySchema.optional(),
    categoryKey: validationCategorySchema.optional(),
    status: z.enum(['open', 'resolved', 'pending_external', 'superseded']).optional(),
  })
  .strict();
