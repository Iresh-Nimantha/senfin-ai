import { z } from 'zod';
import { APPLICATION_STATUSES } from '../../src/lib/supabase/types';

export const workflowUuidSchema = z.string().uuid('Invalid identifier format.');

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8, 'Idempotency key must be at least 8 characters.')
  .max(128, 'Idempotency key is too long.')
  .regex(/^[a-zA-Z0-9:_-]+$/, 'Idempotency key contains unsupported characters.');

/**
 * Request body for POST /api/applications.
 * Deliberately rejects any client-supplied status, stage, userId, or verification flags.
 */
export const initializeApplicationSchema = z
  .object({
    confirmInitialization: z.literal(true, {
      message: 'Explicit user confirmation is required to initialize a CDS application.',
    }),
    idempotencyKey: idempotencyKeySchema.optional(),
    preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
  })
  .strict();

export const resumeApplicationSchema = z
  .object({
    idempotencyKey: idempotencyKeySchema.optional(),
    expectedRevision: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();

export const workflowQueryLocaleSchema = z
  .object({
    lang: z.enum(['en', 'si', 'ta']).optional(),
  })
  .strict();

export const categoryReviewInputSchema = z
  .object({
    categoryKey: z.enum([
      'personal',
      'contact',
      'residential_address',
      'correspondence_address',
      'bank',
      'employment',
      'financial',
      'tax_tin',
      'compliance',
      'broker_adviser',
      'consent',
    ]),
  })
  .strict();

export const statusTransitionCheckSchema = z
  .object({
    fromStatus: z.enum(APPLICATION_STATUSES),
    toStatus: z.enum(APPLICATION_STATUSES),
    actorRole: z.enum(['applicant', 'authorized_staff', 'system']),
    expectedRevision: z.number().int().min(0),
    currentRevision: z.number().int().min(0),
  })
  .strict();
