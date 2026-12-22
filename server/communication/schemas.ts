import { z } from 'zod';
import { BROKER_MESSAGE_TYPES, MESSAGE_LIMITS } from './types';

export const commUuidSchema = z.string().uuid();

export const messageTypeSchema = z.enum(BROKER_MESSAGE_TYPES);

export const applicantMessageTypeSchema = z.enum([
  'applicant_reply',
  'general_message',
  'support_message',
]);

export const prepareReplyRequestSchema = z
  .object({
    subject: z.string().trim().max(MESSAGE_LIMITS.maxSubjectLength).nullable().optional(),
    body: z.string().trim().min(1).max(MESSAGE_LIMITS.maxBodyLength),
    messageType: applicantMessageTypeSchema.default('applicant_reply'),
    replyToMessageId: z.string().uuid().nullable().optional(),
    attachmentDocumentIds: z
      .array(z.string().uuid())
      .max(MESSAGE_LIMITS.maxAttachmentsPerMessage)
      .optional(),
    idempotencyKey: z.string().trim().min(8).max(128).optional(),
  })
  .strict();

export const sendMessageRequestSchema = z
  .object({
    preparationId: z.string().uuid(),
    subject: z.string().trim().max(MESSAGE_LIMITS.maxSubjectLength).nullable().optional(),
    body: z.string().trim().min(1).max(MESSAGE_LIMITS.maxBodyLength),
    messageType: applicantMessageTypeSchema.default('applicant_reply'),
    replyToMessageId: z.string().uuid().nullable().optional(),
    attachmentDocumentIds: z
      .array(z.string().uuid())
      .max(MESSAGE_LIMITS.maxAttachmentsPerMessage)
      .optional(),
    clientRequestId: z.string().trim().min(8).max(128),
    explicitUserSendAction: z.literal(true),
  })
  .strict();

export const messageListQuerySchema = z
  .object({
    cursor: z.string().trim().max(256).optional(),
    limit: z.coerce.number().int().min(1).max(MESSAGE_LIMITS.maxPageSize).optional(),
    unreadOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
  })
  .strict();

export const staffSendMessageSchema = z
  .object({
    subject: z.string().trim().max(MESSAGE_LIMITS.maxSubjectLength).nullable().optional(),
    body: z.string().trim().min(1).max(MESSAGE_LIMITS.maxBodyLength),
    messageType: messageTypeSchema.default('general_message'),
    replyToMessageId: z.string().uuid().nullable().optional(),
    relatedEntityReference: z.string().trim().max(128).nullable().optional(),
    clientRequestId: z.string().trim().min(8).max(128),
    isFormalWorkflowOrigin: z.boolean().optional(),
  })
  .strict();
