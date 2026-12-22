import type { SupportedOcrLang } from '../types';

export interface DocumentExtractorConfig {
  documentType: string;
  defaultLanguages: SupportedOcrLang[];
  psm: 'auto' | 'single_block' | 'sparse_text';
  includeThresholdVariant: boolean;
  preferNativePdfFirst: boolean;
  expectedFieldKeys: string[];
}

const REGISTRY: Record<string, DocumentExtractorConfig> = {
  nic_front: {
    documentType: 'nic_front',
    defaultLanguages: ['eng', 'sin', 'tam'],
    psm: 'sparse_text',
    includeThresholdVariant: false,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['fullLegalName', 'nicNumber', 'dateOfBirth', 'documentSide'],
  },
  nic_back: {
    documentType: 'nic_back',
    defaultLanguages: ['eng', 'sin', 'tam'],
    psm: 'sparse_text',
    includeThresholdVariant: false,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['residentialAddress', 'nicNumber', 'issueDate', 'documentSide'],
  },
  bank_proof: {
    documentType: 'bank_proof',
    defaultLanguages: ['eng'],
    psm: 'auto',
    includeThresholdVariant: true,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['bankName', 'branchName', 'accountHolderName', 'accountNumber', 'accountType', 'documentDate'],
  },
  address_proof: {
    documentType: 'address_proof',
    defaultLanguages: ['eng'],
    psm: 'auto',
    includeThresholdVariant: false,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['accountHolderOrResidentName', 'residentialAddress', 'town', 'postalCode', 'documentDate', 'issuer'],
  },
  tin_evidence: {
    documentType: 'tin_evidence',
    defaultLanguages: ['eng'],
    psm: 'auto',
    includeThresholdVariant: false,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['taxpayerName', 'tinNumber', 'documentDate'],
  },
  passport_bio: {
    documentType: 'passport_bio',
    defaultLanguages: ['eng'],
    psm: 'sparse_text',
    includeThresholdVariant: false,
    preferNativePdfFirst: true,
    expectedFieldKeys: ['fullLegalName', 'passportNumber', 'dateOfBirth', 'expiryDate'],
  },
};

export function getDocumentExtractorConfig(documentType: string): DocumentExtractorConfig {
  if (documentType === 'bank_statement' || documentType === 'bank_confirmation') {
    return REGISTRY.bank_proof;
  }
  if (documentType === 'proof_of_address' || documentType === 'utility_bill') {
    return REGISTRY.address_proof;
  }
  return (
    REGISTRY[documentType] ?? {
      documentType,
      defaultLanguages: ['eng'],
      psm: 'auto',
      includeThresholdVariant: false,
      preferNativePdfFirst: true,
      expectedFieldKeys: [],
    }
  );
}
