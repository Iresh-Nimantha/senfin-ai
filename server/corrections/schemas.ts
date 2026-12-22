import { z } from 'zod';
import {
  CORRECTION_ITEM_TYPES,
  CORRECTION_LIFECYCLE_STATES,
  CORRECTION_REASON_CODES,
} from './types';

export const correctionUuidSchema = z.string().uuid();

export const createCorrectionItemInputSchema = z.object({
  itemType: z.enum(CORRECTION_ITEM_TYPES),
  categoryKey: z.string().trim().min(1).max(60),
  affectedFieldKeys: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  affectedDocumentTypes: z.array(z.string().trim().min(1).max(60)).max(10).default([]),
  affectedDocumentReferences: z.array(z.string().uuid()).max(10).default([]),
  requiredAction: z.string().trim().min(3).max(300),
  reasonCode: z.enum(CORRECTION_REASON_CODES),
  applicantVisibleReason: z.string().trim().min(3).max(600),
  evidenceReferences: z.array(z.string().trim().min(1).max(160)).max(10).default([]),
  dependencyReferences: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  requiredState: z.enum(['required', 'conditional', 'optional']).default('required'),
});

export const createCorrectionRequestInputSchema = z.object({
  originalSubmissionId: z.string().uuid(),
  reasonCode: z.enum(CORRECTION_REASON_CODES),
  applicantVisibleExplanation: z.string().trim().min(5).max(1000),
  items: z.array(createCorrectionItemInputSchema).min(1).max(20),
  dueAt: z.string().datetime().nullable().optional(),
  expectedAssignmentRevision: z.number().int().min(0),
});

export const startCorrectionSessionSchema = z.object({
  correctionRequestId: z.string().uuid().optional(),
});

export const targetedFieldUpdateSchema = z.object({
  correctionItemId: z.string().uuid().optional(),
  expectedWorkingRevision: z.number().int().min(1),
  updates: z.record(z.string().trim().min(1).max(80), z.union([z.string().max(400), z.boolean(), z.null()])),
  explicitApplicantConfirmation: z.boolean().default(true),
});

export const prepareReplacementDocumentSchema = z.object({
  correctionItemId: z.string().uuid(),
  documentType: z.enum([
    'nic_front',
    'nic_back',
    'bank_statement',
    'address_proof',
    'tin_evidence',
    'selfie',
    'broker_requested',
  ]),
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  fileSizeBytes: z.number().int().min(100).max(10 * 1024 * 1024),
  expectedWorkingRevision: z.number().int().min(1),
});

export const prepareClarificationSchema = z.object({
  correctionItemId: z.string().uuid(),
  body: z.string().trim().min(5).max(2000),
  attachmentDocumentIds: z.array(z.string().uuid()).max(5).default([]),
  aiDraftAssisted: z.boolean().default(false),
});

export const sendClarificationSchema = prepareClarificationSchema.extend({
  explicitUserSendAction: z.literal(true),
  clientRequestId: z.string().trim().min(6).max(80),
});

export const reconfirmCorrectionCategorySchema = z.object({
  categoryKey: z.string().trim().min(1).max(60),
  expectedWorkingRevision: z.number().int().min(1),
  explicitConfirmation: z.literal(true),
});

export const prepareResubmissionSchema = z.object({
  expectedWorkingRevision: z.number().int().min(1),
  idempotencyKey: z.string().trim().min(8).max(120),
});

export const commitResubmissionSchema = z.object({
  preparationId: z.string().uuid(),
  expectedWorkingRevision: z.number().int().min(1),
  snapshotHash: z.string().trim().min(16).max(128),
  idempotencyKey: z.string().trim().min(8).max(120),
  explicitResubmissionAuthorization: z.literal(true),
  acknowledgedReviewReturn: z.literal(true),
});

export const correctionLifecycleFilterSchema = z.object({
  status: z.enum(CORRECTION_LIFECYCLE_STATES).optional(),
  includeResolved: z.coerce.boolean().optional(),
});
