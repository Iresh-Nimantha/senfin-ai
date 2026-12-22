import { z } from 'zod';
import type { ExtractionDocumentResult } from './types';

const resultHeaderSchema = z.object({
  extractionJobId: z.string().uuid(),
  documentId: z.string().uuid(),
  documentVersion: z.number().int().positive(),
  applicationId: z.string().uuid(),
  ownerUserId: z.string().min(1),
  pipelineVersion: z.string().min(1),
  durationMs: z.number().nonnegative(),
});

/**
 * Validates integrity invariants before persisting extraction results:
 * - No field may set canAutoConfirm=true.
 * - Existing confirmed fields may never be replaced with a conflicting unconfirmed value.
 * - All provenance records must match the target documentId and documentVersion.
 */
export function validateExtractionResultIntegrity(result: ExtractionDocumentResult): {
  ok: true;
} | {
  ok: false;
  errors: string[];
} {
  const errors: string[] = [];
  const headerCheck = resultHeaderSchema.safeParse(result);
  if (!headerCheck.success) {
    errors.push(...headerCheck.error.issues.map((i) => `header.${i.path.join('.')}: ${i.message}`));
  }

  for (const field of result.fields) {
    if ((field.canAutoConfirm as boolean) === true) {
      errors.push(`field.${field.fieldKey}: canAutoConfirm must always be false.`);
    }
    if (field.provenance) {
      if (field.provenance.documentId !== result.documentId) {
        errors.push(`field.${field.fieldKey}: provenance documentId mismatch.`);
      }
      if (field.provenance.documentVersion !== result.documentVersion) {
        errors.push(`field.${field.fieldKey}: provenance documentVersion mismatch.`);
      }
    }
    if (field.hasConflict && field.suggestedValue !== null) {
      errors.push(`field.${field.fieldKey}: conflicting field must not auto-select a suggestedValue.`);
    }
  }

  return errors.length === 0 ? { ok: true } : { ok: false, errors };
}
