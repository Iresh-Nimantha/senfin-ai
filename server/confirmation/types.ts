import type { FieldCategory } from '../../src/lib/onboarding/field-registry';
import type { LocalizedText } from '../validation/types';

export interface CanonicalSnapshotField {
  fieldKey: string;
  value: string | boolean | string[] | null;
  origin: string;
  isConfirmed: boolean;
}

export interface CategorySnapshotPayload {
  schemaVersion: string;
  categoryKey: FieldCategory;
  rulesVersion: string;
  referenceDataVersion: string;
  fields: CanonicalSnapshotField[];
  relevantDocumentRefs: Array<{
    documentId: string;
    documentType: string;
    version: number;
  }>;
}

export interface CategoryConfirmationRecord {
  confirmationId: string;
  applicationId: string;
  ownerUserId: string;
  categoryKey: FieldCategory;
  snapshotHash: string;
  snapshotSchemaVersion: string;
  rulesVersion: string;
  referenceDataVersion: string;
  confirmedRevision: number;
  confirmedAt: string;
  confirmedByUserId: string;
  status: 'confirmed' | 'invalidated' | 'superseded';
  invalidationReason: string | null;
  invalidatedAt: string | null;
  idempotencyKey: string;
}

export interface PreparedCategoryConfirmation {
  preparationId: string;
  applicationId: string;
  ownerUserId: string;
  categoryKey: FieldCategory;
  expectedRevision: number;
  snapshotHash: string;
  rulesVersion: string;
  referenceDataVersion: string;
  idempotencyKey: string;
  summaryItems: Array<{
    fieldKey: string;
    label: LocalizedText;
    maskedValue: string;
    origin: string;
  }>;
  expiresAt: string;
  createdAt: string;
  status: 'prepared' | 'confirmed' | 'expired' | 'rejected';
}

export interface CategoryConfirmationEligibility {
  categoryKey: FieldCategory;
  eligible: boolean;
  blockers: LocalizedText[];
  blockingResultIds: string[];
  hasPendingProcessing: boolean;
  hasUnconfirmedSuggestions: boolean;
  hasStaffReviewFlag: boolean;
}
