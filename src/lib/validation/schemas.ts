import { z } from 'zod';

/**
 * Authoritative database stages in onboarding_applications.
 * Do NOT write unsupported stage values to Supabase.
 */
export const DB_STAGES = ['verify', 'complete', 'review'] as const;
export type DatabaseOnboardingStage = (typeof DB_STAGES)[number];

/**
 * Five user-facing UI stages mapped safely onto the 3 authoritative DB stages.
 */
export const UI_STAGE_IDS = [
  'identity_contact',
  'document_collection',
  'extraction_comparison',
  'missing_info_validation',
  'review_consent_submission',
] as const;
export type UiOnboardingStageId = (typeof UI_STAGE_IDS)[number];

export const dbStageSchema = z.enum(DB_STAGES);

export const chatMessageRoleSchema = z.enum(['user', 'assistant', 'system']);

export const chatRequestSchema = z.object({
  conversationId: z.string().min(1).max(100),
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message before sending.')
    .max(4000, 'Messages are limited to 4,000 characters.'),
  onboardingActive: z.boolean().optional().default(false),
  currentUiStage: z.enum(UI_STAGE_IDS).nullable().optional().default(null),
  clientMessageId: z.string().min(1).max(120).optional(),
  preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
  pendingTask: z
    .object({
      taskType: z.enum([
        'registration_start',
        'phone_verification',
        'document_upload',
        'field_correction',
        'category_confirmation',
        'staff_reply',
        'application_review',
      ]),
      stage: z.enum(UI_STAGE_IDS).optional(),
      summary: z.string().max(240),
      createdAtIso: z.string().max(64),
    })
    .nullable()
    .optional()
    .default(null),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
});

export type ChatRequestPayload = z.infer<typeof chatRequestSchema>;

export const conversationSearchSchema = z.object({
  query: z.string().trim().max(120),
});

export const applicationRevisionPatchSchema = z.object({
  applicationId: z.string().uuid(),
  expectedRevision: z.number().int().min(0),
  dbStage: dbStageSchema,
  answers: z.record(z.string(), z.unknown()),
});

export const complianceConfirmationSchema = z.object({
  questionKey: z.string().min(1).max(120),
  userConfirmed: z.literal(true),
  confirmedAtIso: z.string().datetime(),
});
