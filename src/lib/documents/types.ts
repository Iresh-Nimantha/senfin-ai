export type SupportedDocumentCategory =
  | 'nic_front'
  | 'nic_back'
  | 'passport_bio'
  | 'proof_of_address'
  | 'bank_confirmation'
  | 'additional_kyc';

export interface ExtractionCandidate {
  source: 'ocr_engine' | 'groq_vision' | 'manual_entry';
  fieldKey: string;
  normalizedValue: string | null;
  confidence: number | null;
  capturedAtIso: string;
}

export interface FieldComparisonResult {
  fieldKey: string;
  ocrValue: string | null;
  visionValue: string | null;
  agreement: 'matched' | 'mismatch' | 'single_source' | 'missing';
  requiresApplicantConfirmation: true;
}

export interface DocumentProcessingPort {
  isUploadAllowed(): boolean;
  getBlockedReason(): string;
  compareExtractions(
    ocrFields: ExtractionCandidate[],
    visionFields: ExtractionCandidate[],
  ): FieldComparisonResult[];
}
