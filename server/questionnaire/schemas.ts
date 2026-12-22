import { z } from 'zod';

export const questionnaireUuidSchema = z
  .string()
  .trim()
  .uuid('Invalid application identifier.');

export const supportedLocaleSchema = z.enum(['en', 'si', 'ta']);

export const fieldCategorySchema = z.enum([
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
]);

export const questionnaireInputTypeSchema = z.enum([
  'text',
  'textarea',
  'email',
  'phone',
  'numeric',
  'currency',
  'date',
  'select',
  'searchable_select',
  'radio',
  'checkbox',
  'multi_select',
  'address',
  'bank_selector',
  'branch_selector',
  'document_upload',
  'evidence_review',
  'conflict_resolution',
  'confirmation',
]);

export const answerValueSchema = z.union([
  z.string().max(1000),
  z.boolean(),
  z.array(z.string().max(200)).max(20),
  z.null(),
]);

export const conditionExpressionSchema: z.ZodType<unknown> = z.lazy(() =>
  z.discriminatedUnion('op', [
    z.object({ op: z.literal('always') }),
    z.object({ op: z.literal('never') }),
    z.object({
      op: z.literal('equals'),
      fieldKey: z.string().min(1).max(80),
      value: z.union([z.string(), z.number(), z.boolean()]),
    }),
    z.object({
      op: z.literal('not_equals'),
      fieldKey: z.string().min(1).max(80),
      value: z.union([z.string(), z.number(), z.boolean()]),
    }),
    z.object({
      op: z.literal('in'),
      fieldKey: z.string().min(1).max(80),
      values: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1).max(30),
    }),
    z.object({
      op: z.literal('not_in'),
      fieldKey: z.string().min(1).max(80),
      values: z.array(z.union([z.string(), z.number(), z.boolean()])).min(1).max(30),
    }),
    z.object({ op: z.literal('exists'), fieldKey: z.string().min(1).max(80) }),
    z.object({ op: z.literal('missing'), fieldKey: z.string().min(1).max(80) }),
    z.object({
      op: z.literal('greater_than'),
      fieldKey: z.string().min(1).max(80),
      value: z.number().finite(),
    }),
    z.object({
      op: z.literal('less_than'),
      fieldKey: z.string().min(1).max(80),
      value: z.number().finite(),
    }),
    z.object({
      op: z.literal('all'),
      conditions: z.array(conditionExpressionSchema).min(1).max(12),
    }),
    z.object({
      op: z.literal('any'),
      conditions: z.array(conditionExpressionSchema).min(1).max(12),
    }),
    z.object({
      op: z.literal('pending_rule_approval'),
      ruleRef: z.string().min(1).max(120),
    }),
  ]),
);

export const generateQuestionnaireRequestSchema = z
  .object({
    categoryKey: z.union([fieldCategorySchema, z.literal('all_active')]).optional(),
    language: supportedLocaleSchema.optional(),
    includeConfirmed: z.boolean().optional(),
    maxGroupSize: z.number().int().min(1).max(12).optional(),
  })
  .strict();

export const saveDraftRequestSchema = z
  .object({
    questionnaireId: z.string().trim().min(1).max(120),
    expectedRevision: z.number().int().min(0),
    entries: z
      .record(
        z.string().trim().min(1).max(80),
        answerValueSchema,
      )
      .refine((obj) => Object.keys(obj).length <= 40, 'Too many fields in draft save.'),
  })
  .strict();

export const prepareAnswersRequestSchema = z
  .object({
    questionnaireId: z.string().trim().min(1).max(120),
    expectedRevision: z.number().int().min(0),
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
    sourceType: z
      .enum(['applicant_entered', 'applicant_confirmed', 'structured_ai_candidate'])
      .default('applicant_entered'),
    sourceMessageId: z.string().trim().max(120).optional(),
    answers: z
      .record(z.string().trim().min(1).max(80), answerValueSchema)
      .refine((obj) => Object.keys(obj).length >= 1 && Object.keys(obj).length <= 40),
  })
  .strict();

export const confirmAnswersRequestSchema = z
  .object({
    actionId: z.string().trim().min(8).max(120),
    idempotencyKey: z.string().trim().min(8).max(120),
    expectedRevision: z.number().int().min(0),
    explicitConfirmation: z.literal(true),
    confirmSensitiveFields: z.boolean().optional(),
  })
  .strict();

export const resumeQuestionnaireRequestSchema = z
  .object({
    language: supportedLocaleSchema.optional(),
    categoryKey: z.union([fieldCategorySchema, z.literal('all_active')]).optional(),
    expectedRevision: z.number().int().min(0).optional(),
  })
  .strict();

export const interpretedAnswerCandidateSchema = z
  .object({
    fieldKey: z.string().trim().min(1).max(80),
    proposedValue: z.union([z.string().max(400), z.boolean(), z.null()]),
    sourceMessageId: z.string().trim().min(1).max(120),
    interpretationStatus: z.enum([
      'proposed',
      'ambiguous',
      'unsupported',
      'requires_clarification',
      'rejected_unallowed_field',
    ]),
    ambiguityReason: z.string().max(300).nullable(),
    requiresConfirmation: z.literal(true),
  })
  .strict();

export const groqAnswerExtractionOutputSchema = z
  .object({
    candidates: z.array(interpretedAnswerCandidateSchema).max(15),
    clarificationNeeded: z.boolean(),
    clarificationQuestion: z.string().max(400).nullable(),
  })
  .strict();

export const interpretAnswerRequestSchema = z
  .object({
    questionnaireId: z.string().trim().min(1).max(120),
    messageId: z.string().trim().min(1).max(120).optional(),
    messageText: z.string().trim().min(1).max(1000),
    language: supportedLocaleSchema.optional(),
  })
  .strict();
