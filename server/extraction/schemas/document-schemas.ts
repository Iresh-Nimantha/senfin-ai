import { z } from 'zod';

export const extractionUuidSchema = z.string().uuid();

export const supportedOcrLangSchema = z.enum(['eng', 'sin', 'tam']);

export const extractionDocumentTypeSchema = z.enum([
  'nic_front',
  'nic_back',
  'bank_proof',
  'bank_statement',
  'bank_passbook',
  'bank_confirmation',
  'address_proof',
  'proof_of_address',
  'utility_bill',
  'tin_evidence',
  'passport_bio',
  'company_registration',
  'broker_requested',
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
    unreadableFields: z.array(z.string().max(80)).max(25).optional().default([]),
    missingFields: z.array(z.string().max(80)).max(25).optional().default([]),
    warnings: z.array(z.string().max(240)).max(15).optional().default([]),
  })
  .strict();

export type StructuredTextExtractionOutput = z.infer<typeof structuredTextExtractionOutputSchema>;

export const visionExtractionOutputSchema = z
  .object({
    detectedDocumentType: z.string().min(1).max(60),
    detectedSide: z.enum(['front', 'back', 'single', 'unknown']).optional().default('unknown'),
    fields: z.array(modelExtractedFieldSchema).max(60),
    unreadableFields: z.array(z.string().max(80)).max(25).optional().default([]),
    missingFields: z.array(z.string().max(80)).max(25).optional().default([]),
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

export type ExtractionFieldSpec = {
  fieldKey: string;
  registryFieldKey: string | null;
  label: string;
  dataType: 'string' | 'date' | 'nic' | 'account_number' | 'address' | 'tin';
  critical: boolean;
  sensitive: boolean;
};

export const DOCUMENT_FIELD_SPECS: Readonly<Record<string, ExtractionFieldSpec[]>> = {
  nic_front: [
    { fieldKey: 'fullLegalName', registryFieldKey: 'full_legal_name', label: 'Full legal name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: true, sensitive: true },
    { fieldKey: 'dateOfBirth', registryFieldKey: 'date_of_birth', label: 'Date of birth', dataType: 'date', critical: true, sensitive: true },
    { fieldKey: 'gender', registryFieldKey: 'gender', label: 'Gender', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'placeOfBirth', registryFieldKey: 'place_of_birth', label: 'Place of birth', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'issueDate', registryFieldKey: 'nic_issue_date', label: 'Date of issue', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'documentSide', registryFieldKey: null, label: 'Document side', dataType: 'string', critical: false, sensitive: false },
  ],
  nic_back: [
    { fieldKey: 'residentialAddress', registryFieldKey: 'residential_address_line1', label: 'Residential address', dataType: 'address', critical: true, sensitive: true },
    { fieldKey: 'town', registryFieldKey: 'residential_city', label: 'Town / city', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'postalCode', registryFieldKey: 'residential_postal_code', label: 'Postal code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'issueDate', registryFieldKey: 'nic_issue_date', label: 'Date of issue', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'placeOfBirth', registryFieldKey: 'place_of_birth', label: 'Place of birth', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'occupation', registryFieldKey: 'nic_printed_occupation', label: 'Occupation', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'gender', registryFieldKey: 'nic_printed_sex', label: 'Gender / Sex', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'documentSide', registryFieldKey: null, label: 'Document side', dataType: 'string', critical: false, sensitive: false },
  ],
  bank_proof: [
    { fieldKey: 'bankName', registryFieldKey: 'dividend_bank_name', label: 'Bank name', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'branchName', registryFieldKey: 'dividend_bank_branch', label: 'Branch name', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'bankCode', registryFieldKey: 'bank_code', label: 'Bank code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'branchCode', registryFieldKey: 'branch_code', label: 'Branch code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'accountHolderName', registryFieldKey: 'account_holder_name', label: 'Account holder name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'accountNumber', registryFieldKey: 'dividend_bank_account', label: 'Account number', dataType: 'account_number', critical: true, sensitive: true },
    { fieldKey: 'accountType', registryFieldKey: 'account_type', label: 'Account type', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'accountCurrency', registryFieldKey: 'account_currency', label: 'Account currency', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'swiftCode', registryFieldKey: 'bank_swift', label: 'SWIFT / BIC code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'bankMailingAddress', registryFieldKey: 'bank_mailing_address', label: 'Customer mailing address', dataType: 'address', critical: false, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'documentDate', registryFieldKey: 'document_date', label: 'Document date', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'statementStartDate', registryFieldKey: 'statement_start_date', label: 'Statement start date', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'statementEndDate', registryFieldKey: 'statement_end_date', label: 'Statement end date', dataType: 'date', critical: false, sensitive: false },
  ],
  address_proof: [
    { fieldKey: 'accountHolderOrResidentName', registryFieldKey: 'address_holder', label: 'Resident / account holder name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'residentialAddress', registryFieldKey: 'residential_address_line1', label: 'Residential address', dataType: 'address', critical: true, sensitive: true },
    { fieldKey: 'town', registryFieldKey: 'residential_city', label: 'Town / city', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'postalCode', registryFieldKey: 'residential_postal_code', label: 'Postal code', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'documentDate', registryFieldKey: 'document_date', label: 'Document / billing date', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'issuer', registryFieldKey: 'issuer', label: 'Issuer / provider', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'accountNumber', registryFieldKey: 'utility_account_number', label: 'Customer / billing account no.', dataType: 'string', critical: false, sensitive: true },
  ],
  tin_evidence: [
    { fieldKey: 'taxpayerName', registryFieldKey: 'taxpayer_name', label: 'Taxpayer name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'tinNumber', registryFieldKey: 'tin_number', label: 'TIN number', dataType: 'tin', critical: true, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'taxRegisteredAddress', registryFieldKey: 'tax_registered_address', label: 'Tax registered address', dataType: 'address', critical: false, sensitive: true },
    { fieldKey: 'documentDate', registryFieldKey: 'document_date', label: 'Document date', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'issuer', registryFieldKey: 'issuer', label: 'Issuing authority', dataType: 'string', critical: false, sensitive: false },
  ],
  passport_bio: [
    { fieldKey: 'fullLegalName', registryFieldKey: 'full_legal_name', label: 'Full legal name', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'surname', registryFieldKey: 'surname', label: 'Surname', dataType: 'string', critical: false, sensitive: true },
    { fieldKey: 'givenNames', registryFieldKey: 'names_denoted_by_initials', label: 'Given names', dataType: 'string', critical: false, sensitive: true },
    { fieldKey: 'passportNumber', registryFieldKey: 'passport_number', label: 'Passport number', dataType: 'string', critical: true, sensitive: true },
    { fieldKey: 'nationality', registryFieldKey: 'nationality', label: 'Nationality', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'dateOfBirth', registryFieldKey: 'date_of_birth', label: 'Date of birth', dataType: 'date', critical: true, sensitive: true },
    { fieldKey: 'gender', registryFieldKey: 'gender', label: 'Sex / Gender', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'placeOfBirth', registryFieldKey: 'place_of_birth', label: 'Place of birth', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'issueDate', registryFieldKey: 'passport_issue_date', label: 'Date of issue', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'expiryDate', registryFieldKey: 'passport_expiry_date', label: 'Expiry date', dataType: 'date', critical: false, sensitive: false },
  ],
  company_registration: [
    { fieldKey: 'companyName', registryFieldKey: 'company_name', label: 'Company name', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'companyRegistrationNumber', registryFieldKey: 'company_registration_number', label: 'Registration number', dataType: 'string', critical: true, sensitive: false },
    { fieldKey: 'incorporationDate', registryFieldKey: 'incorporation_date', label: 'Date of incorporation', dataType: 'date', critical: false, sensitive: false },
    { fieldKey: 'incorporationPlace', registryFieldKey: 'incorporation_place', label: 'Place of incorporation', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'residentialAddress', registryFieldKey: 'registered_address', label: 'Registered office address', dataType: 'address', critical: false, sensitive: false },
    { fieldKey: 'tinNumber', registryFieldKey: 'tin_number', label: 'TIN number', dataType: 'tin', critical: false, sensitive: true },
  ],
};

export function normalizeCanonicalDocumentType(documentType: string): string {
  if (
    documentType === 'bank_statement' ||
    documentType === 'bank_passbook' ||
    documentType === 'bank_confirmation' ||
    documentType === 'bank_confirmation_letter'
  ) {
    return 'bank_proof';
  }
  if (documentType === 'proof_of_address' || documentType === 'utility_bill') {
    return 'address_proof';
  }
  return documentType;
}

export function resolveFieldSpecsForDocument(documentType: string): ExtractionFieldSpec[] {
  const canonical = normalizeCanonicalDocumentType(documentType);
  return DOCUMENT_FIELD_SPECS[canonical] ?? [
    { fieldKey: 'fullLegalName', registryFieldKey: 'full_legal_name', label: 'Full legal name', dataType: 'string', critical: false, sensitive: true },
    { fieldKey: 'nicNumber', registryFieldKey: 'nic_number', label: 'NIC number', dataType: 'nic', critical: false, sensitive: true },
    { fieldKey: 'residentialAddress', registryFieldKey: 'residential_address_line1', label: 'Residential address', dataType: 'address', critical: false, sensitive: true },
    { fieldKey: 'bankName', registryFieldKey: 'dividend_bank_name', label: 'Bank name', dataType: 'string', critical: false, sensitive: false },
    { fieldKey: 'accountNumber', registryFieldKey: 'dividend_bank_account', label: 'Account number', dataType: 'account_number', critical: false, sensitive: true },
    { fieldKey: 'tinNumber', registryFieldKey: 'tin_number', label: 'TIN number', dataType: 'tin', critical: false, sensitive: true },
    { fieldKey: 'documentDate', registryFieldKey: 'document_date', label: 'Document date', dataType: 'date', critical: false, sensitive: false },
  ];
}

export function findFieldSpecAcrossDocuments(fieldKey: string): ExtractionFieldSpec | undefined {
  for (const list of Object.values(DOCUMENT_FIELD_SPECS)) {
    const hit = list.find((s) => s.fieldKey === fieldKey || s.registryFieldKey === fieldKey);
    if (hit) return hit;
  }
  return undefined;
}
