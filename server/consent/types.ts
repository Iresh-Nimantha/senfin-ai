import type { SupportedLocale } from '../../src/lib/i18n/dictionaries';

export const CONSENT_REGISTRY_VERSION = '2026.15.1-consent';
export const CONSENT_SNAPSHOT_SCHEMA_VERSION = '1.0.0';

export type LocalizedText = Record<SupportedLocale, string>;

export type ConsentApprovalStatus =
  | 'approved'
  | 'pending_approval'
  | 'superseded'
  | 'unavailable';

export type ConsentMandatoryState =
  | 'mandatory'
  | 'optional'
  | 'conditional'
  | 'not_applicable';

export type ConsentAcceptanceMethod =
  | 'explicit_checkbox_click'
  | 'signed_document_upload'
  | 'electronic_attestation';

export interface ConsentApplicabilityCondition {
  fieldKey: string;
  equals: string;
}

export interface ConsentDefinition {
  consentKey: string;
  category:
    | 'application_declaration'
    | 'information_accuracy'
    | 'privacy_notice'
    | 'data_processing'
    | 'broker_agreement'
    | 'cds_agreement'
    | 'marketing_optional';
  title: LocalizedText;
  /**
   * Approved legal wording only. For items pending Senfin/CDS legal sign-off,
   * this holds a transparent notice explaining that official text is pending.
   */
  approvedText: LocalizedText;
  textVersion: string;
  supportedLanguages: readonly SupportedLocale[];
  effectiveDate: string;
  sourceReference: string;
  approvalStatus: ConsentApprovalStatus;
  applicabilityConditions: readonly ConsentApplicabilityCondition[];
  mandatoryState: ConsentMandatoryState;
  acceptanceMethod: ConsentAcceptanceMethod;
  documentReference: string | null;
  boundToApplicationSnapshot: boolean;
  contentHash: string;
}

export interface EvaluatedConsentRequirement {
  definition: ConsentDefinition;
  effectiveMandatoryState: ConsentMandatoryState;
  isApplicable: boolean;
  isLegalTextApproved: boolean;
  blocksProductionSubmission: boolean;
  reasonCode: string;
  message: LocalizedText;
  currentRecord: ConsentAcceptanceRecord | null;
  isSatisfied: boolean;
  requiresReacceptance: boolean;
}

export interface ConsentAcceptanceRecord {
  recordId: string;
  applicationId: string;
  ownerUserId: string;
  consentKey: string;
  accepted: boolean;
  textVersion: string;
  language: SupportedLocale;
  contentHash: string;
  applicationSnapshotHash: string | null;
  applicationRevision: number;
  acceptedAt: string;
  acceptanceMethod: ConsentAcceptanceMethod;
  status: 'active' | 'invalidated' | 'superseded';
  invalidationReason: string | null;
  invalidatedAt: string | null;
}

export interface PreparedConsentAction {
  preparationId: string;
  applicationId: string;
  ownerUserId: string;
  consentKey: string;
  textVersion: string;
  contentHash: string;
  language: SupportedLocale;
  applicationSnapshotHash: string;
  expectedRevision: number;
  idempotencyKey: string;
  expiresAt: string;
  createdAt: string;
  consumedAt: string | null;
}
