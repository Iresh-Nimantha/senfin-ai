import type {
  ApplicationDetailsRecord,
  AssistantMessageRecord,
  BrokerBranchRecord,
  BrokerCompanyRecord,
  BrokerMessageRecord,
  CategoryConfirmationRecord,
  ComplianceAnswerRecord,
  ExtractionJobRecord,
  InvestmentAdviserRecord,
  OnboardingApplicationRecord,
  ProfileRecord,
  SenfinAuditEventRecord,
  SenfinConsentRecord,
  SenfinDocumentRecord,
  SenfinExtractedFieldRecord,
} from '@/src/lib/supabase/types';
import type { DatabaseOnboardingStage } from '@/src/lib/validation/schemas';

export interface ProfileRepository {
  getByUserId(userId: string): Promise<ProfileRecord | null>;
}

export interface OnboardingApplicationRepository {
  getLatestForUser(userId: string): Promise<OnboardingApplicationRecord | null>;
  getDetails(applicationId: string): Promise<ApplicationDetailsRecord | null>;
  updateStage(
    applicationId: string,
    stage: DatabaseOnboardingStage,
    expectedRevision: number,
  ): Promise<OnboardingApplicationRecord>;
}

export interface DocumentRepository {
  listByApplication(applicationId: string): Promise<SenfinDocumentRecord[]>;
  listExtractedFields(applicationId: string): Promise<SenfinExtractedFieldRecord[]>;
  listExtractionJobs(applicationId: string): Promise<ExtractionJobRecord[]>;
}

export interface ConversationRepository {
  listMessages(conversationId: string, userId: string): Promise<AssistantMessageRecord[]>;
  appendMessage(input: {
    conversationId: string;
    userId: string | null;
    applicationId: string | null;
    role: 'user' | 'assistant' | 'system';
    content: string;
  }): Promise<AssistantMessageRecord>;
}

export interface ComplianceRepository {
  listCategoryConfirmations(applicationId: string): Promise<CategoryConfirmationRecord[]>;
  listComplianceAnswers(applicationId: string): Promise<ComplianceAnswerRecord[]>;
  listConsents(applicationId: string): Promise<SenfinConsentRecord[]>;
  appendAuditEvent(event: Omit<SenfinAuditEventRecord, 'id' | 'created_at'>): Promise<void>;
}

export interface BrokerDirectoryRepository {
  listCompanies(): Promise<BrokerCompanyRecord[]>;
  listBranches(companyId: string): Promise<BrokerBranchRecord[]>;
  listAdvisers(branchId?: string): Promise<InvestmentAdviserRecord[]>;
  listMessages(applicationId: string): Promise<BrokerMessageRecord[]>;
}
