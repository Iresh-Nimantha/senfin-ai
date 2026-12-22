import { z } from 'zod';

export const supportedLocaleSchema = z.enum(['en', 'si', 'ta']);

export const consentUuidSchema = z.string().uuid();

export const consentKeySchema = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z][a-z0-9_]*$/);

export const sha256HexSchema = z
  .string()
  .length(64)
  .regex(/^[a-f0-9]{64}$/);

export const prepareConsentRequestSchema = z
  .object({
    consentKey: consentKeySchema,
    language: supportedLocaleSchema.default('en'),
    expectedRevision: z.number().int().min(0),
    applicationSnapshotHash: sha256HexSchema.optional(),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();

export const confirmConsentRequestSchema = z
  .object({
    preparationId: z.string().uuid(),
    consentKey: consentKeySchema,
    accepted: z.boolean(),
    explicitConfirmation: z.boolean(),
    textVersion: z.string().min(1).max(64),
    contentHash: sha256HexSchema,
    language: supportedLocaleSchema.default('en'),
    expectedRevision: z.number().int().min(0),
    applicationSnapshotHash: sha256HexSchema.optional(),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();
