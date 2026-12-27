import {z} from 'zod';
import {fields} from '../../src/lib/onboarding/intake';
const keys = new Set(fields.map((f) => f.key));
const value = z.string().max(500);
export const draftSchema = z.record(
  z.string().refine((key) => keys.has(key)),
  z
    .object({
      value,
      original: value,
      corroboration: z.array(z.object({
        source: z.string().max(140), page: z.number().int().min(1).max(10),
        documentId: z.string().uuid().optional(),
      }).strict()).max(40).optional(),
      source: z.string().max(140),
      documentId: z.string().uuid().optional(),
      alternativeDocumentId: z.string().uuid().optional(),
      page: z.number().int().min(1).max(10).optional(),
      confidence: z.number().min(0).max(100).optional(),
      confirmed: z.boolean().optional(),
      conflict: value.optional(),
      alternativePage: z.number().int().min(1).max(10).optional(),
      alternativeOriginal: value.optional(),
      alternativeConfidence: z.number().min(0).max(100).optional(),
      previousSource: z.string().max(140).optional(),
      previousValue: value.optional(),
      supersededEvidence: z.boolean().optional(),
      alternativeSource: z.string().max(140).optional(),
      updated: z.string().datetime().optional(),
      confirmedAt: z.string().datetime().optional(),
      rejected: z.boolean().optional(),
    })
    .strict(),
);
