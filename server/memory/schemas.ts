import { z } from 'zod';
import { UI_STAGE_IDS } from '../../src/lib/validation/schemas';
import { SAFE_MEMORY_CATEGORIES } from './types';

export const conversationCategorySchema = z.enum([
  'general',
  'onboarding',
  'documents',
  'broker',
  'support',
]);

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  category: conversationCategorySchema.optional().default('general'),
});

export const patchConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    category: conversationCategorySchema.optional(),
    isArchived: z.boolean().optional(),
    restore: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.title !== undefined ||
      v.category !== undefined ||
      v.isArchived !== undefined ||
      v.restore !== undefined,
    { message: 'At least one update field is required.' },
  );

export const listConversationsQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  archived: z.enum(['true', 'false', 'all']).optional().default('false'),
  category: conversationCategorySchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30),
  offset: z.coerce.number().int().min(0).max(1000).optional().default(0),
});

export const memoryListQuerySchema = z.object({
  category: z.enum(SAFE_MEMORY_CATEGORIES).optional(),
  includeInactive: z.enum(['true', 'false']).optional().default('false'),
});

export const patchMemorySchema = z
  .object({
    content: z.string().trim().min(1).max(500).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((v) => v.content !== undefined || v.isActive !== undefined, {
    message: 'Provide content or isActive to update.',
  });

export const clearMemorySchema = z.object({
  confirm: z.literal(true),
  suppressKeys: z.boolean().optional().default(true),
});

export const patchPreferencesSchema = z
  .object({
    personalizationEnabled: z.boolean().optional(),
    memoryExtractionEnabled: z.boolean().optional(),
    preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
    responseStyle: z.enum(['concise', 'detailed']).optional(),
    explanationComplexity: z.enum(['beginner', 'standard']).optional(),
    communicationChannelPreference: z.enum(['in_app', 'email', 'phone']).nullable().optional(),
  })
  .refine(
    (v) =>
      v.personalizationEnabled !== undefined ||
      v.memoryExtractionEnabled !== undefined ||
      v.preferredLanguage !== undefined ||
      v.responseStyle !== undefined ||
      v.explanationComplexity !== undefined ||
      v.communicationChannelPreference !== undefined,
    { message: 'Provide at least one preference field to update.' },
  );

export const structuredSummarySchema = z.object({
  mainTopics: z.array(z.string().max(120)).max(6).default([]),
  userQuestions: z.array(z.string().max(200)).max(6).default([]),
  guidanceProvided: z.array(z.string().max(240)).max(6).default([]),
  resolvedItems: z.array(z.string().max(200)).max(6).default([]),
  unresolvedQuestions: z.array(z.string().max(200)).max(6).default([]),
  pendingTasks: z.array(z.string().max(200)).max(5).default([]),
  statedPreferences: z.array(z.string().max(160)).max(5).default([]),
  nextRecommendedSteps: z.array(z.string().max(200)).max(5).default([]),
  summaryText: z.string().trim().min(1).max(2000),
});

export const memoryCandidateSchema = z.object({
  memoryType: z.enum(SAFE_MEMORY_CATEGORIES),
  memoryKey: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9._-]+$/i, 'Memory key must be alphanumeric with . _ - characters.'),
  content: z.string().trim().min(1).max(500),
  sourceType: z
    .enum(['explicit_user', 'extracted_turn', 'conversation_summary', 'system_preference'])
    .default('extracted_turn'),
  sourceConversationId: z.string().max(120).nullable().optional(),
  sourceMessageId: z.string().max(120).nullable().optional(),
  sourceReference: z.string().max(200).nullable().optional(),
  confidence: z.number().min(0).max(1).optional(),
  ttlDays: z.number().int().min(1).max(365).nullable().optional(),
});

export const pendingTaskRecordSchema = z.object({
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
});

export const safeUuidSchema = z.string().uuid();
