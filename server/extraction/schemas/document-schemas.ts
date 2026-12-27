import { z } from 'zod';

export const extractionUuidSchema = z.string().uuid();

export const supportedOcrLangSchema = z.enum(['eng', 'sin', 'tam']);

export const extractionDocumentTypeSchema = z.enum([
  'nic_front',
  'nic_back',
  'bank_proof',
  'bank_statement',
  'bank_confirmation',
  'address_proof',
  'proof_of_address',
  'tin_evidence',
  'passport_bio',
]);

export type ExtractionDocumentType = z.infer<typeof extractionDocumentTypeSchema>;

export const extractionRegionSchema = z
  .object({
    pageNumber: z.number().int().min(1).max(100),
    bbox: z.object({
      x0: z.number().finite().min(0),
      y0: z.number().finite().min(0),
      x1: z.number().finite().min(0),
      y1: z.number().finite().min(0),
    }),
    imageWidthPx: z.number().positive().optional(),
    imageHeightPx: z.number().positive().optional(),
    coordinateSpace: z.enum(['pixel', 'pdf_pt']),
  })
  .strict();

export const modelExtractedFieldSchema = z
  .object({
    fieldKey: z.string().min(1).max(80),
    value: z.string().max(400).nullable(),
    sourcePage: z.number().int().min(1).max(100).nullable().optional(),
    supportingText: z.string().max(400).nullable().optional(),
    unreadable: z.boolean().optional(),
    uncertaintyReasons: z.array(z.string().max(160)).max(5).optional(),
    modelReportedConfidence: z.number().min(0).max(1).nullable().optional(),
  })
  .strict();

export const structuredTextExtractionOutputSchema = z
  .object({
    documentType: z.string().min(1).max(60),
    fields: z.array(modelExtractedFieldSchema).max(160),
    unreadableFields: z.array(z.string().max(80)).max(20).optional().default([]),
    missingFields: z.array(z.string().max(80)).max(20).optional().default([]),
    warnings: z.array(z.string().max(240)).max(15).optional().default([]),
  })
  .strict();

export type StructuredTextExtractionOutput = z.infer<typeof structuredTextExtractionOutputSchema>;

export const visionExtractionOutputSchema = z
  .object({
    detectedDocumentType: z.string().min(1).max(60),
    detectedSide: z.enum(['front', 'back', 'single', 'unknown']).optional().default('unknown'),
    fields: z.array(modelExtractedFieldSchema).max(30),
    unreadableFields: z.array(z.string().max(80)).max(20).optional().default([]),
    missingFields: z.array(z.string().max(80)).max(20).optional().default([]),
    ambiguousValues: z.array(z.string().max(160)).max(15).optional().default([]),
    warnings: z.array(z.string().max(240)).max(15).optional().default([]),
  })
  .strict();

export type VisionExtractionOutput = z.infer<typeof visionExtractionOutputSchema>;

export const extractJobPayloadSchema = z
  .object({
    jobId: z.string().uuid(),
    documentId: z.string().uuid(),
    applicationId: z.string().uuid(),
    nonce: z.string().min(12).max(128),
    issuedAt: z.number().int().positive(),
    attempt: z.number().int().min(1).max(5).default(1),
  })
  .strict();

export const confirmExtractedFieldRequestSchema = z
  .object({
    value: z.string().min(1).max(400),
    confirm: z.literal(true),
    resolutionNote: z.string().max(240).optional(),
  })
  .strict();

export const retryExtractionJobRequestSchema = z
  .object({
    reason: z.string().max(200).optional(),
  })
  .strict();

export const DOCUMENT_FIELD_SPECS: Readonly<
  Record<
    string,
    Array<{
      fieldKey: string;
      registryFieldKey: string | null;
      label: string;
      dataType: 'string' | 'date' | 'nic' | 'account_number' | 'address' | 'tin';
      critical: boolean;
      sensitive: boolean;
    }>
  >
> = {
  nic_front: [
    { fieldKey: 'fullLegalName', registryFieldKey: 'full_legal_name', label: 'Full legal name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: true, sensitive: true },
    { fieldKey: 'dateOfBirth', registryFieldKey: 'date_of_birth', label: 'Date of birth', dataType: 'date', critical: true, sensitive: true },
    { fieldKey: 'documentSide', registryFieldKey: null, label: 'Document side', dataType: 'string', critical: false, sensitive: false },
  ],
  nic_back: [
    { fieldKey: 'residentialAddress', registryFieldKey: 'residential_address_line1', label: 'Residential address', dataType: 'address', critical: true, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'issueDate', registryFieldKey: null, label: 'Date of issue', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'documentSide', registryFieldKey: null, label: 'Document side', dataType: 'string', critical: false, sensitive: false },
  ],
  bank_proof: [
    { fieldKey: 'bankName', registryFieldKey: 'dividend_bank_name', label: 'Bank name', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'branchName', registryFieldKey: 'dividend_bank_branch', label: 'Branch name', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'bankMailingAddress', registryFieldKey: null, label: 'Customer mailing address only, never the bank branch address', dataType: 'address', critical: false, sensitive: true },
    { fieldKey: 'accountHolderName', registryFieldKey: 'full_legal_name', label: 'Account holder name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'accountNumber', registryFieldKey: 'dividend_bank_account', label: 'Account number', dataType: 'account_number', critical: true, sensitive: true },
    { fieldKey: 'accountType', registryFieldKey: null, label: 'Account type', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'documentDate', registryFieldKey: null, label: 'Document date', dataType: 'date', critical: false, sensitive: false },
  ],
  address_proof: [
    { fieldKey: 'accountHolderOrResidentName', registryFieldKey: 'full_legal_name', label: 'Resident / account holder name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'residentialAddress', registryFieldKey: 'residential_address_line1', label: 'Residential address', dataType: 'address', critical: true, sensitive: true },
    { fieldKey: 'town', registryFieldKey: 'residential_city', label: 'Town / city', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'postalCode', registryFieldKey: null, label: 'Postal code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'documentDate', registryFieldKey: null, label: 'Document date', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'issuer', registryFieldKey: null, label: 'Issuer', dataType: 'string', critical: false, sensitive: false },
  ],
  tin_evidence: [
    { fieldKey: 'taxpayerName', registryFieldKey: 'full_legal_name', label: 'Taxpayer name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'tinNumber', registryFieldKey: 'tin_number', label: 'TIN number', dataType: 'tin', critical: true, sensitive: true },
    { fieldKey: 'documentDate', registryFieldKey: null, label: 'Document date', dataType: 'date', critical: false, sensitive: false },
  ],
  passport_bio: [
    { fieldKey: 'fullLegalName', registryFieldKey: 'full_legal_name', label: 'Full legal name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'passportNumber', registryFieldKey: null, label: 'Passport number', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'dateOfBirth', registryFieldKey: 'date_of_birth', label: 'Date of birth', dataType: 'date', critical: true, sensitive: true },
    { fieldKey: 'expiryDate', registryFieldKey: null, label: 'Expiry date', dataType: 'date', critical: false, sensitive: false },
  ],
};

export function resolveFieldSpecsForDocument(documentType: string) {
  if (documentType === 'bank_statement' || documentType === 'bank_passbook' || documentType === 'bank_confirmation') {
    return DOCUMENT_FIELD_SPECS.bank_proof;
  }
  if (documentType === 'proof_of_address' || documentType === 'utility_bill') {
    return DOCUMENT_FIELD_SPECS.address_proof;
  }
  return DOCUMENT_FIELD_SPECS[documentType] ?? [];
}
