export const EXTRACTION_PIPELINE_VERSION = '2026.11.1';
export const EXTRACTION_PROMPT_VERSION = '2026.11.1';
export const NIC_RULES_VERSION = 'lk-nic-v2026.1';

export type SupportedOcrLang = 'eng' | 'sin' | 'tam';

export type ExtractionSourceMethod =
  | 'native_pdf'
  | 'tesseract_ocr'
  | 'groq_vision'
  | 'groq_text_from_ocr'
  | 'groq_text_from_pdf'
  | 'deterministic_from_ocr'
  | 'deterministic_from_pdf'
  | 'nic_derivation';

export type ExtractionDbSourceKind = 'ocr' | 'groq_vision' | 'groq_text' | 'native_pdf_text' | 'manual_entry';

export type EvidenceDependencyGroup =
  | 'pdf_text_layer'
  | 'ocr_tesseract'
  | 'vision_groq'
  | 'derived_nic_number';

export type FusionResultState =
  | 'consistent'
  | 'single_source'
  | 'conflicting'
  | 'missing'
  | 'unreadable'
  | 'invalid'
  | 'requires_review'
  | 'locked_confirmed';

export type ExtractionJobLogicalState =
  | 'queued'
  | 'claimed'
  | 'running'
  | 'completed'
  | 'needs_review'
  | 'failed_retryable'
  | 'failed_terminal'
  | 'cancelled';

export type ExtractionMilestone =
  | 'document_received'
  | 'preparing_document'
  | 'reading_document_text'
  | 'analyzing_document_layout'
  | 'extracting_information'
  | 'comparing_results'
  | 'preparing_applicant_review'
  | 'completed'
  | 'needs_review'
  | 'failed';

export type CandidateValidationStatus = 'valid' | 'invalid' | 'ambiguous' | 'unreadable' | 'pending';

export interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface NormalizedEvidenceRegion {
  pageNumber: number;
  bbox: BoundingBox;
  imageWidthPx?: number;
  imageHeightPx?: number;
  coordinateSpace: 'pixel' | 'pdf_pt';
}

export interface OcrWord {
  text: string;
  confidence: number | null;
  bbox: BoundingBox | null;
}

export interface OcrLine {
  text: string;
  confidence: number | null;
  bbox: BoundingBox | null;
  words: OcrWord[];
}

export interface OcrBlock {
  text: string;
  confidence: number | null;
  bbox: BoundingBox | null;
  lines: OcrLine[];
}

export interface OcrPageResult {
  pageNumber: number;
  text: string;
  blocks: OcrBlock[];
  lines: OcrLine[];
  words: OcrWord[];
  reportedConfidence: number | null;
  durationMs: number;
  languageConfig: string;
  engineIdentifier: string;
  engineVersion: string;
  preprocessingVariant: string;
  preprocessingVersion: string;
  imageWidthPx: number | null;
  imageHeightPx: number | null;
  warnings: string[];
}

export interface PdfTextItemPosition {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfTextPageResult {
  pageNumber: number;
  text: string;
  charCount: number;
  lines: string[];
  headings: string[];
  items: PdfTextItemPosition[];
  widthPt: number;
  heightPt: number;
  isScannedLikely: boolean;
  warnings: string[];
}

export interface PdfTextExtractionSummary {
  pageCount: number;
  isPasswordProtected: boolean;
  isCorrupted: boolean;
  exceedsPageLimit: boolean;
  mode: 'native_pdf' | 'scanned_pdf' | 'mixed_pdf' | 'failed';
  pages: PdfTextPageResult[];
  warnings: string[];
}

export interface ExtractionCandidate {
  candidateId: string;
  documentId: string;
  documentVersion: number;
  applicationId: string;
  extractionJobId: string;
  fieldKey: string;
  rawValue: string | null;
  normalizedValue: string | null;
  sourceMethod: ExtractionSourceMethod;
  dependencyGroup: EvidenceDependencyGroup;
  derivedFromCandidateId: string | null;
  sourcePage: number | null;
  sourceRegion: NormalizedEvidenceRegion | null;
  supportingText: string | null;
  engineIdentifier: string;
  modelIdentifier: string | null;
  promptVersion: string | null;
  preprocessingVersion: string | null;
  reportedConfidence: number | null;
  confidenceType: 'ocr_engine_score' | 'model_self_report' | 'deterministic_rule' | 'none';
  validationStatus: CandidateValidationStatus;
  uncertaintyReasons: string[];
  createdAt: string;
}

export interface FieldProvenanceRecord {
  documentId: string;
  documentVersion: number;
  pageNumber: number | null;
  sourceText: string | null;
  sourceRegion: NormalizedEvidenceRegion | null;
  extractionMethod: ExtractionSourceMethod;
  engineOrModel: string;
  extractedAt: string;
  transformations: string[];
  selectionReason: string;
}

export interface FieldFusionResult {
  fieldKey: string;
  registryFieldKey: string | null;
  state: FusionResultState;
  applicantLabel: string;
  suggestedValue: string | null;
  maskedDisplayValue: string | null;
  selectedCandidateId: string | null;
  independentSourceCount: number;
  hasConflict: boolean;
  conflictReason: string | null;
  validationIssues: string[];
  uncertaintyReasons: string[];
  requiresApplicantConfirmation: boolean;
  canAutoConfirm: false;
  candidates: ExtractionCandidate[];
  provenance: FieldProvenanceRecord | null;
  existingConfirmedProtected: boolean;
}

export interface MissingFieldItem {
  fieldKey: string;
  categoryKey: string;
  reason:
    | 'absent_from_document'
    | 'unreadable'
    | 'invalid'
    | 'conflicting'
    | 'requires_applicant_input'
    | 'requires_additional_evidence'
    | 'conditional_pending_review';
  required: boolean;
  isOcrFailure: boolean;
  message: string;
}

export interface ExtractionJobRecord {
  jobId: string;
  applicationId: string;
  documentId: string;
  documentVersion: number;
  ownerUserId: string;
  idempotencyKey: string;
  logicalState: ExtractionJobLogicalState;
  dbStatus: 'queued' | 'processing' | 'completed' | 'failed';
  milestone: ExtractionMilestone;
  attempt: number;
  maxAttempts: number;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  provider: string;
  extractionMethodsUsed: ExtractionSourceMethod[];
  externalAiUsed: boolean;
  errorCode: string | null;
  errorMessage: string | null;
  retryable: boolean;
  nextRetryAt: string | null;
  processingDurationMs: number | null;
  warnings: string[];
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface ExtractionDocumentResult {
  extractionJobId: string;
  documentId: string;
  documentVersion: number;
  applicationId: string;
  ownerUserId: string;
  documentType: string;
  pipelineVersion: string;
  methodsExecuted: ExtractionSourceMethod[];
  ocrResults: OcrPageResult[];
  pdfSummary: PdfTextExtractionSummary | null;
  visionStatus: 'executed' | 'disabled_not_approved' | 'unavailable_no_model' | 'skipped_native_pdf' | 'failed';
  visionNote: string | null;
  structuredTextStatus: 'executed_groq' | 'executed_deterministic_fallback' | 'skipped_no_text' | 'failed';
  fields: FieldFusionResult[];
  missingFields: MissingFieldItem[];
  unreadableFields: string[];
  conflictingFields: string[];
  warnings: string[];
  externalAiUsed: boolean;
  durationMs: number;
  completedAt: string;
}

export interface ExtractionCapabilitiesSummary {
  pipelineVersion: string;
  extractionPipelineEnabled: boolean;
  tesseractAvailable: boolean;
  availableOcrLanguages: SupportedOcrLang[];
  trainedDataSource: 'local_npm_packages' | 'missing';
  externalAiApproved: boolean;
  groqConfigured: boolean;
  groqExtractionModel: string | null;
  groqVisionModel: string | null;
  visionCapabilityStatus: 'ready' | 'disabled_policy' | 'missing_api_key' | 'missing_vision_model';
  directDatabaseAuditConnected: boolean;
  note: string;
}
