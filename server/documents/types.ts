import type { ApplicationStatus } from '../../src/lib/supabase/types';

export const DOCUMENT_PIPELINE_VERSION = '2026.10.1';
export const QUALITY_ASSESSMENT_VERSION = '2026.10.1';
export const CLASSIFICATION_VERSION = '2026.10.1';
export const PREPROCESSING_VERSION = '2026.10.1';

/**
 * Approved primary private storage bucket identified during Phase 02 audit.
 * Legacy/secondary bucket `cds-documents-private` is preserved read-only and never deleted or migrated automatically.
 */
export const AUTHORITATIVE_DOCUMENT_BUCKET = 'cds-private-documents' as const;
export const LEGACY_DOCUMENT_BUCKET = 'cds-documents-private' as const;
export type DocumentStorageBucket = typeof AUTHORITATIVE_DOCUMENT_BUCKET | typeof LEGACY_DOCUMENT_BUCKET;

export const MAX_DOCUMENT_FILE_BYTES = 10 * 1024 * 1024; // 10 MiB
export const MAX_SELFIE_FILE_BYTES = 5 * 1024 * 1024; // 5 MiB
export const MAX_IMAGE_DIMENSION = 8192;
export const MAX_DECODED_PIXELS = 40_000_000; // 40 MP decompression-bomb guard
export const MAX_PDF_PAGES = 20;
export const MAX_BATCH_FILES = 10;
export const SIGNED_UPLOAD_TTL_SECONDS = 300; // 5 minutes
export const SIGNED_PREVIEW_TTL_SECONDS = 120; // 2 minutes

export const SUPPORTED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export type SupportedDocumentMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

/**
 * Production DB-compatible document_type values matching existing senfin_documents schema.
 */
export const APPROVED_DB_DOCUMENT_TYPES = [
  'nic_front',
  'nic_back',
  'bank_proof',
  'selfie',
  'address_proof',
  'broker_requested',
] as const;

export type ApprovedDbDocumentType = (typeof APPROVED_DB_DOCUMENT_TYPES)[number];

/**
 * Logical document classification categories (includes future/sub-type concepts separated from DB constraint).
 */
export const LOGICAL_DOCUMENT_CATEGORIES = [
  'nic_front',
  'nic_back',
  'bank_passbook',
  'bank_statement',
  'bank_confirmation_letter',
  'bank_proof',
  'address_proof',
  'selfie',
  'broker_requested',
  'tin_proof',
  'passport',
  'driving_license',
  'other_identity_proof',
  'unknown',
] as const;

export type LogicalDocumentCategory = (typeof LOGICAL_DOCUMENT_CATEGORIES)[number];

export const DOCUMENT_TYPE_ALIASES: Readonly<Record<string, ApprovedDbDocumentType>> = {
  nic_front: 'nic_front',
  nic_back: 'nic_back',
  bank_proof: 'bank_proof',
  bank_statement: 'bank_proof',
  bank_passbook: 'bank_proof',
  bank_confirmation_letter: 'bank_proof',
  address_proof: 'address_proof',
  selfie: 'selfie',
  broker_requested: 'broker_requested',
};

export const FUTURE_UNAPPROVED_DOCUMENT_TYPES = [
  'tin_proof',
  'tin_evidence',
  'passport',
  'driving_license',
  'other_identity_proof',
] as const;

export function mapLogicalTypeToDbType(input: string): ApprovedDbDocumentType | null {
  return DOCUMENT_TYPE_ALIASES[input] ?? null;
}

/**
 * Logical document lifecycle states (14 states).
 */
export const DOCUMENT_LIFECYCLE_STATES = [
  'awaiting_upload',
  'uploading',
  'uploaded',
  'validating',
  'assessing_quality',
  'classifying',
  'needs_confirmation',
  'needs_replacement',
  'ready_for_extraction',
  'queued',
  'processing',
  'processed',
  'failed',
  'superseded',
] as const;

export type DocumentLifecycleState = (typeof DOCUMENT_LIFECYCLE_STATES)[number];

/**
 * Existing senfin_documents DB status constraint values (Admin Dashboard compatible).
 */
export const DB_DOCUMENT_STATUSES = [
  'uploaded',
  'queued',
  'processing',
  'processed',
  'needs_review',
  'rejected',
] as const;

export type DbDocumentStatus = (typeof DB_DOCUMENT_STATUSES)[number];

export type QualityOverallStatus =
  | 'acceptable'
  | 'warning'
  | 'requires_retake'
  | 'requires_review';

export type QualityIssueCode =
  | 'low_resolution'
  | 'blur_detected'
  | 'underexposed'
  | 'overexposed'
  | 'glare_detected'
  | 'low_contrast'
  | 'possible_cropping'
  | 'rotated_orientation'
  | 'skew_detected'
  | 'password_protected_pdf'
  | 'scanned_pdf_low_text'
  | 'empty_document_content';

export type ProcessingEligibility =
  | 'eligible'
  | 'eligible_with_warnings'
  | 'blocked_requires_retake'
  | 'blocked_requires_review';

export interface QualityMeasuredIndicators {
  widthPx: number | null;
  heightPx: number | null;
  effectiveMegapixels: number | null;
  aspectRatio: number | null;
  exifOrientation: number | null;
  sharpnessLaplacianVariance: number | null;
  meanBrightness: number | null;
  contrastStdDev: number | null;
  underexposedPixelRatio: number | null;
  overexposedPixelRatio: number | null;
  edgeDensityBorderRatio: number | null;
  skewEstimateDegrees: number | null;
  pageCount: number | null;
  nativeTextChars: number | null;
  hasNativeText: boolean | null;
  isScannedPdf: boolean | null;
}

export interface DocumentQualityAssessment {
  documentId: string;
  assessmentVersion: string;
  overallStatus: QualityOverallStatus;
  measuredIndicators: QualityMeasuredIndicators;
  detectedIssues: QualityIssueCode[];
  recommendedActions: Array<{
    issueCode: QualityIssueCode;
    en: string;
    si: string;
    ta: string;
  }>;
  requiresReplacement: boolean;
  requiresHumanReview: boolean;
  processingEligibility: ProcessingEligibility;
  measurementNotes: string[];
  assessedAt: string;
}

export type ClassificationStatus =
  | 'recognized'
  | 'ambiguous'
  | 'unknown'
  | 'mismatch'
  | 'requires_confirmation';

export interface DocumentClassificationResult {
  candidateDocumentType: LogicalDocumentCategory;
  mappedDbDocumentType: ApprovedDbDocumentType | null;
  alternativeDocumentTypes: LogicalDocumentCategory[];
  detectedDocumentSide: 'front' | 'back' | 'single_page' | 'multi_page' | 'unknown';
  evidenceIndicators: string[];
  classificationStatus: ClassificationStatus;
  uncertaintyReasons: string[];
  requiresUserConfirmation: boolean;
  provider: 'local_deterministic' | 'groq_vision';
  modelIdentifier: string | null;
  classificationVersion: string;
  confirmedByUser: boolean;
  confirmedAt: string | null;
  confirmedDocumentType: ApprovedDbDocumentType | null;
}

export interface PreprocessingDerivative {
  kind: 'orientation_corrected' | 'grayscale_enhanced' | 'thumbnail' | 'pdf_page_preview';
  storagePath: string;
  mimeType: SupportedDocumentMimeType;
  widthPx: number;
  heightPx: number;
  byteSize: number;
  transformations: string[];
  preprocessingVersion: string;
}

export interface PdfInspectionSummary {
  pageCount: number;
  hasNativeText: boolean;
  nativeTextCharCount: number;
  isScannedLikely: boolean;
  isPasswordProtected: boolean;
  isCorrupted: boolean;
  hasEmbeddedActiveContentWarning: boolean;
  pagesSummary: Array<{
    pageNumber: number;
    widthPt: number;
    heightPt: number;
    textCharCount: number;
    isScannedLikely: boolean;
  }>;
  warnings: string[];
}

export interface DocumentMetadataRecord {
  id: string;
  applicationId: string;
  ownerUserId: string;
  documentType: ApprovedDbDocumentType;
  logicalCategory: LogicalDocumentCategory;
  storageBucket: DocumentStorageBucket;
  storagePath: string;
  originalFilename: string;
  mimeType: SupportedDocumentMimeType;
  verifiedMimeType: SupportedDocumentMimeType;
  signatureVerified: boolean;
  byteSize: number;
  checksumSha256: string;
  version: number;
  replacedDocumentId: string | null;
  isActive: boolean;
  lifecycleState: DocumentLifecycleState;
  dbStatus: DbDocumentStatus;
  rejectionReason: string | null;
  pageCount: number | null;
  widthPx: number | null;
  heightPx: number | null;
  processingAttempts: number;
  processingWarnings: string[];
  qualityAssessment: DocumentQualityAssessment | null;
  classification: DocumentClassificationResult | null;
  derivatives: PreprocessingDerivative[];
  extractionJobId: string | null;
  extractionEligible: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SanitizedDocumentSummary {
  id: string;
  applicationId: string;
  documentType: ApprovedDbDocumentType;
  logicalCategory: LogicalDocumentCategory;
  originalFilename: string;
  mimeType: SupportedDocumentMimeType;
  byteSize: number;
  version: number;
  isActive: boolean;
  lifecycleState: DocumentLifecycleState;
  dbStatus: DbDocumentStatus;
  rejectionReason: string | null;
  pageCount: number | null;
  widthPx: number | null;
  heightPx: number | null;
  qualityStatus: QualityOverallStatus | null;
  detectedIssues: QualityIssueCode[];
  classificationStatus: ClassificationStatus | null;
  requiresConfirmation: boolean;
  extractionEligible: boolean;
  extractionReadyNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface UploadIntentRecord {
  intentId: string;
  documentId: string;
  applicationId: string;
  ownerUserId: string;
  requestedDocumentType: ApprovedDbDocumentType;
  storageBucket: DocumentStorageBucket;
  storagePath: string;
  declaredMimeType: SupportedDocumentMimeType;
  declaredByteSize: number;
  originalFilename: string;
  replacesDocumentId: string | null;
  expiresAt: string;
  status: 'issued' | 'completed' | 'expired' | 'cancelled';
  signedUploadUrl?: string | null;
  uploadToken?: string | null;
  ticket?: string;
  createdAt: string;
}

export interface DocumentServiceGates {
  documentUploadsEnabled: boolean;
  securityAuditVerified: boolean;
  groqVisionApproved: boolean;
  groqVisionModel: string | null;
  extractionPipelineEnabled: boolean;
}

export interface DocumentActorContext {
  userId: string;
  phoneVerified: boolean;
  applicationId: string;
  applicationOwnerId: string;
  applicationStatus: ApplicationStatus;
}
