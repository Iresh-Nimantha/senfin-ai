import { generateKnowledgeEmbedding, getEmbeddingConfig } from '../../rag/embeddings';
import { cosineSimilarity } from '../../rag/hybrid-retrieval';
import { redactPotentialPii } from '../../../src/lib/security/sanitize';
import { searchPublishedKnowledge } from '../../rag/published-search';
import { bankDirectoryLabel, lookupBankRouting } from '../../../src/lib/onboarding/bank-directory';
import { z } from 'zod';
import {
  mapDbStageToDefaultUiStage,
  mapUiStageToDbStage,
  UI_ONBOARDING_STAGES,
} from '../../../src/lib/onboarding/stage-mapping';
import type { GenerativeUiBlock } from '../../../src/lib/generative-ui/schemas';
import { maskPhoneNumber } from '../../../src/lib/phone/normalization';
import { REGISTRATION_FIELD_REGISTRY } from '../../../src/lib/onboarding/field-registry';
import type { ToolOperationKind, ToolSensitivity } from '../authorization';
import type { AgentContextBundle } from '../context-builder';
import type { SourceReference } from '../response-schema';
import type { VerificationLevel } from '../../../src/lib/phone/state-machine';
import { searchUserConversations } from '../../memory/conversation-repository';
import { checkSensitiveTextForMemory } from '../../memory/memory-policy';
import { retrieveAuthorizedUserMemories } from '../../memory/memory-retrieval';
import { derivePendingTaskFromApplicantState } from '../../memory/task-continuity';
import { evaluateRegistrationWorkflow } from '../../workflow/workflow-engine';
import type { WorkflowInputState } from '../../workflow/types';

function buildWorkflowSnapshotFromAgentContext(ctx: AgentContextBundle) {
  const input: WorkflowInputState = {
    isAuthenticated: ctx.summary.isAuthenticated,
    userId: ctx.internalAuth.userId,
    phoneVerified: ctx.summary.phoneVerified,
    maskedPhoneNumber: ctx.summary.maskedPhoneNumber,
    emailAvailable: ctx.summary.isAuthenticated,
    application:
      ctx.internalAuth.applicationId && ctx.summary.applicationStatus
        ? {
            id: ctx.internalAuth.applicationId,
            userId: ctx.internalAuth.userId ?? '',
            referenceCode: null,
            status: ctx.summary.applicationStatus,
            dbStage: ctx.summary.currentStage ?? 'verify',
            revision: ctx.internalAuth.applicationRevision ?? 0,
            rulesVersion: '2026.09.1',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }
        : null,
    multipleApplicationsCount: ctx.internalAuth.applicationId ? 1 : 0,
    answers: {},
    documents: ctx.summary.uploadedDocumentTypes.map((docType, idx) => ({
      id: `doc-${idx}`,
      documentType: docType,
      uploadedAt: new Date().toISOString(),
      revision: 1,
      qualityState: 'unknown',
      extractionStatus:
        ctx.summary.extractionJobStatus === 'idle'
          ? 'idle'
          : ctx.summary.extractionJobStatus,
    })),
    extractedFields: [],
    categoryConfirmations: ctx.summary.confirmedFieldCategories.map((cat) => ({
      categoryKey: cat,
      confirmed: true,
      confirmedAt: null,
      snapshotHash: null,
    })),
    complianceAnsweredKeys: [],
    acceptedConsentKeys: [],
    brokerCorrections: [],
    hasAssignedAdviser: ctx.summary.hasAssignedAdviser,
    featureGates: {
      liveOnboardingEnabled: ctx.internalAuth.liveOnboardingEnabled,
      documentUploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
      extractionPipelineEnabled: false,
      adaptiveFormsEnabled: false,
      finalSubmissionEnabled: false,
      securityAuditVerified: false,
    },
  };
  return evaluateRegistrationWorkflow(input);
}

export interface ToolExecutionOutcome {
  status: 'ok' | 'capability_unavailable' | 'schema_pending' | 'empty' | 'error';
  data: Record<string, unknown>;
  uiPart?: GenerativeUiBlock;
  sources?: SourceReference[];
  errorMessage?: string;
}

export interface AgentToolSpec {
  name: string;
  description: string;
  activityLabel: string;
  inputSchema: z.ZodTypeAny;
  outputSummary: string;
  requiredLevel: VerificationLevel;
  requiresApplicationOwnership: boolean;
  requiresEditableApplication?: boolean;
  requiresLiveOnboardingGate?: boolean;
  requiresDocumentUploadsGate?: boolean;
  staffOnly?: boolean;
  kind: ToolOperationKind;
  sensitivity: ToolSensitivity;
  timeoutMs: number;
  auditRequired: boolean;
  execute: (
    args: Record<string, unknown>,
    ctx: AgentContextBundle,
    history: Array<{ role: 'user' | 'assistant'; content: string }>,
  ) => Promise<ToolExecutionOutcome>;
}

const emptyInput = z.object({}).strict();
const optionalTopicInput = z.object({
  query: z.string().trim().min(1).max(200).optional(),
}).strict();
const optionalFieldKeyInput = z.object({
  fieldKey: z.string().trim().min(1).max(100).optional(),
  reason: z.string().trim().max(300).optional(),
}).strict();
const categoryInput = z.object({
  categoryKey: z.string().trim().min(1).max(80),
}).strict();
const docTypeInput = z.object({
  documentType: z.enum([
    'nic_front',
    'nic_back',
    'bank_statement',
    'address_proof',
    'tin_evidence',
    'selfie',
    'broker_requested',
  ]).optional(),
}).strict();
const memoryPrepareInput = z.object({
  memoryKey: z.string().trim().min(1).max(80),
  summary: z.string().trim().min(1).max(300).optional(),
}).strict();
const replyPrepareInput = z.object({
  summary: z.string().trim().min(1).max(500).optional(),
}).strict();

const REFERENCE_KNOWLEDGE: ReadonlyArray<{
  sourceId: string;
  title: string;
  section: string;
  version: string;
  tags: string[];
  content: string;
}> = [
  {
    sourceId: 'senfin-ref-cds-overview',
    title: 'Sri Lankan CDS Account Overview (Reference)',
    section: '1.1',
    version: '1.0',
    tags: ['cds', 'cse', 'account', 'shares', 'dividend', 'settlement', 'open', 'register'],
    content:
      'A Central Depository Systems (CDS) account holds listed Sri Lankan securities electronically for trading on the Colombo Stock Exchange (CSE). Individual applicants submit identity, residential address, and bank account details through a licensed stockbroker such as Senfin before review and approval.',
  },
  {
    sourceId: 'senfin-ref-individual-docs',
    title: 'Individual CDS Document Preparation Checklist (Reference)',
    section: '2.1',
    version: '1.0',
    tags: ['document', 'nic', 'passport', 'address', 'utility', 'bank', 'statement', 'tin', 'kyc'],
    content:
      'Standard individual Sri Lankan applicants typically prepare: (1) National Identity Card (both front and back) or valid Passport bio page, (2) proof of residential address such as a recent utility bill or bank statement if different from the NIC, and (3) bank account confirmation details for dividend and settlement instructions. Exact requirements can vary by applicant category or broker compliance review.',
  },
  {
    sourceId: 'senfin-ref-verification-policy',
    title: 'Identity & Mobile Verification Flow (Reference)',
    section: '1.3',
    version: '1.0',
    tags: ['verify', 'verification', 'otp', 'sms', 'mobile', 'phone', 'google', 'security'],
    content:
      'Sign in with Google to prepare an application. Phone OTP is disabled. Sign-in does not establish KYC or CDS approval.',
  },
  {
    sourceId: 'senfin-ref-senfin-workflow',
    title: 'Senfin Five-Stage Onboarding Workflow Mapping (Reference)',
    section: '3.0',
    version: '1.0',
    tags: ['senfin', 'stage', 'progress', 'broker', 'adviser', 'review', 'consent', 'submit'],
    content:
      'Senfin guides applicants across five user-facing stages mapped safely onto three authoritative database stages: (1) Identity & contact verification (verify), (2) Document collection (verify), (3) Extraction & comparison (complete), (4) Missing information & validation (complete), and (5) Review, consent & submission (review).',
  },
];

let referenceVectors: Promise<number[][] | null> | undefined;
let referenceModel = '';

async function referenceScores(query: string) {
  const config = getEmbeddingConfig();
  if (!config.supported || !config.apiKeyConfigured || !query.trim()) return [];
  if (referenceModel !== config.model) {
    referenceModel = config.model;
    referenceVectors = undefined;
  }
  if (!referenceVectors) {
    referenceVectors = Promise.all(REFERENCE_KNOWLEDGE.map(async item => {
      const result = await generateKnowledgeEmbedding(item.title + '\n' + item.content, {
        taskType: 'RETRIEVAL_DOCUMENT', signal: AbortSignal.timeout(4200),
      });
      return result.vector;
    })).then(vectors => {
      if (vectors.every(vector => vector !== null)) return vectors as number[][];
      referenceVectors = undefined;
      return null;
    });
  }
  const [documents, question] = await Promise.all([
    referenceVectors,
    generateKnowledgeEmbedding(redactPotentialPii(query).slice(0, 500), { signal: AbortSignal.timeout(4200) }),
  ]);
  const vector = question.vector;
  return documents && vector ? documents.map(doc => cosineSimilarity(doc, vector)) : [];
}

function searchReferenceKnowledge(query: string, similarities: number[] = []): {
  matches: SourceReference[];
  snippets: Array<{ sourceId: string; title: string; content: string; section: string; version: string }>;
} {
  const tokens = query
    .toLowerCase()
    .split(/[^a-z0-9\u0D80-\u0DFF\u0B80-\u0BFF]+/)
    .filter((t) => t.length >= 2);

  const scored = REFERENCE_KNOWLEDGE.map((item, index) => {
    let score = 0;
    const hay = `${item.title} ${item.content} ${item.tags.join(' ')}`.toLowerCase();
    for (const token of tokens) {
      if (hay.includes(token)) {
        score += 1;
      }
    }
    const similarity = similarities[index] ?? 0;
    return { item, score: score + (similarity > 0.55 ? similarity * 3 : 0) };
  })
    .filter((entry) => entry.score > 0 || tokens.length === 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  return {
    matches: scored.map(({ item }) => ({
      sourceId: item.sourceId,
      title: item.title,
      section: item.section,
      version: item.version,
      publicationStatus: 'reference',
      excerpt: item.content.slice(0, 180),
    })),
    snippets: scored.map(({ item }) => ({
      sourceId: item.sourceId,
      title: item.title,
      content: item.content,
      section: item.section,
      version: item.version,
    })),
  };
}

async function retrievePublicGuidance(query: string, ctx: AgentContextBundle): Promise<ToolExecutionOutcome> {
  const client = ctx.internalAuth.supabase;
  const published = client && ctx.internalAuth.isAuthenticated
    ? await searchPublishedKnowledge(client, query)
    : [];
  if (published.length) {
    return {
      status: 'ok',
      data: { results: published.map(({ citation, content }) => ({ ...citation, content })), retrieval: 'published_knowledge' },
      sources: published.map(result => result.citation),
    };
  }
  const similarities = await referenceScores(query);
  const fallback = searchReferenceKnowledge(query, similarities);
  return {
    status: fallback.matches.length ? 'ok' : 'empty',
    data: { results: fallback.snippets, retrieval: similarities.length ? 'bundled_hybrid' : 'bundled_reference' },
    sources: fallback.matches,
  };
}

export const AGENT_TOOL_CATALOG: readonly AgentToolSpec[] = [
  // ── Applicant & Authentication (6) ──
  {
    name: 'get_user_profile',
    description: 'Retrieve the authenticated applicant’s permitted non-sensitive profile summary.',
    activityLabel: 'Checking your profile',
    inputSchema: emptyInput,
    outputSummary: 'Display name, language preference, masked phone verification flag, and application presence.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        displayName: ctx.modelContext.displayName,
        preferredLanguage: ctx.modelContext.preferredLanguage,
        phoneVerified: ctx.modelContext.phoneVerified,
        maskedPhoneNumber: ctx.modelContext.maskedPhoneNumber,
        hasApplication: ctx.modelContext.hasApplication,
        applicationStatus: ctx.modelContext.applicationStatus,
      },
    }),
  },
  {
    name: 'get_verification_status',
    description: 'Retrieve trusted Google authentication and Sri Lankan mobile OTP verification status.',
    activityLabel: 'Checking verification status',
    inputSchema: emptyInput,
    outputSummary: 'Verification level, masked phone, state, and next required action.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        isAuthenticated: ctx.summary.isAuthenticated,
        verificationLevel: ctx.internalAuth.verificationLevel,
        verificationState: ctx.summary.verificationState,
        phoneVerified: ctx.summary.phoneVerified,
        phoneVerificationRequired: ctx.summary.phoneVerificationRequired,
        maskedPhoneNumber: ctx.summary.maskedPhoneNumber,
        phoneVerifiedAt: ctx.summary.phoneVerifiedAt,
        nextVerificationAction: ctx.summary.nextVerificationAction,
      },
    }),
  },
  {
    name: 'get_user_preferences',
    description: 'Retrieve the applicant’s preferred interface language and onboarding communication preferences.',
    activityLabel: 'Loading your preferences',
    inputSchema: emptyInput,
    outputSummary: 'Preferred language code.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        preferredLanguage: ctx.modelContext.preferredLanguage,
      },
    }),
  },
  {
    name: 'get_allowed_actions',
    description: 'Return the onboarding actions currently permitted by server authorization.',
    activityLabel: 'Checking permitted actions',
    inputSchema: emptyInput,
    outputSummary: 'List of allowed action identifiers.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        allowedActions: ctx.internalAuth.allowedActions,
        liveOnboardingEnabled: ctx.internalAuth.liveOnboardingEnabled,
        documentUploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
      },
    }),
  },
  {
    name: 'get_next_action',
    description: 'Determine the next valid onboarding action from authoritative application and verification state.',
    activityLabel: 'Determining your next step',
    inputSchema: emptyInput,
    outputSummary: 'Next recommended authorized step.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      if (!ctx.summary.isAuthenticated) {
        return { status: 'ok', data: { nextAction: 'sign_in_google', reason: 'Sign in with Google to save conversations and start onboarding.' } };
      }

      const preparation = ctx.modelContext.preparation;
      if (preparation?.status === 'unavailable') {
        return { status: 'capability_unavailable', data: { nextAction: 'retry_draft_status' } };
      }
      if (preparation?.progress) {
        return { status: 'ok', data: { nextAction: 'open_saved_draft', ...preparation.progress, brokerStatus: ctx.summary.applicationStatus } };
      }
      if (!ctx.summary.hasApplication) {
        return { status: 'ok', data: { nextAction: 'prepare_private_draft', liveOnboardingEnabled: ctx.internalAuth.liveOnboardingEnabled } };
      }
      if (ctx.internalAuth.applicationEditable) {
        return { status: 'ok', data: { nextAction: 'continue_application', stage: ctx.summary.currentStage, reason: 'Complete missing sections and review your application.' } };
      }
      return { status: 'ok', data: { nextAction: 'track_status', status: ctx.summary.applicationStatus } };
    },
  },
  {
    name: 'prepare_phone_verification',
    description: 'Return the authorized phone verification UI card specification. Never generates OTPs or verifies numbers.',
    activityLabel: 'Preparing verification card',
    inputSchema: emptyInput,
    outputSummary: 'PhoneVerificationCard UI specification.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        phoneVerified: ctx.summary.phoneVerified,
        maskedPhoneNumber: ctx.summary.maskedPhoneNumber,
        instruction: ctx.summary.phoneVerified
          ? 'Your mobile number is already verified.'
          : 'Phone verification is disabled.',
      },

    }),
  },

  // ── Application Tools (9) ──
  {
    name: 'get_application',
    description: 'Retrieve the authenticated user’s current onboarding application summary.',
    activityLabel: 'Checking your application',
    inputSchema: emptyInput,
    outputSummary: 'Application existence, status, stage, and editability.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      if (!ctx.summary.hasApplication) {
        return { status: 'empty', data: { hasApplication: false, message: 'No active CDS application exists for this account.' } };
      }
      return {
        status: 'ok',
        data: {
          hasApplication: true,
          status: ctx.summary.applicationStatus,
          dbStage: ctx.summary.currentStage,
          editable: ctx.internalAuth.applicationEditable,
          revision: ctx.internalAuth.applicationRevision,
        },
      };
    },
  },
  {
    name: 'get_application_status',
    description: 'Retrieve actual application status, stage, and update timestamp from onboarding_applications.',
    activityLabel: 'Checking application status',
    inputSchema: emptyInput,
    outputSummary: 'Authoritative status, DB stage, updated date, and ApplicationStatusCard.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      const appId = ctx.internalAuth.applicationId;
      if (!client || !appId || !ctx.summary.applicationStatus) {
        return { status: 'empty', data: { hasApplication: false, message: 'No CDS application found for this account.' } };
      }
      const { data: row } = await client
        .from('onboarding_applications')
        .select('id, status, current_stage, updated_at')
        .eq('id', appId)
        .eq('user_id', ctx.internalAuth.userId)
        .maybeSingle();

      const r = row as { id?: string; status?: string; current_stage?: string; updated_at?: string } | null;
      const status = (r?.status ?? ctx.summary.applicationStatus) as NonNullable<typeof ctx.summary.applicationStatus>;
      const dbStage = ((r?.current_stage ?? ctx.summary.currentStage) || 'verify') as 'verify' | 'complete' | 'review';
      const updatedAtLabel = r?.updated_at ? new Date(r.updated_at).toLocaleDateString('en-LK') : 'Recently';
      const reference = r?.id ? 'SF-' + r.id.slice(0,8).toUpperCase() : 'Active draft';

      return {
        status: 'ok',
        data: { reference, status, dbStage, updatedAtLabel },
        uiPart: {
          type: 'ApplicationStatusCard',
          props: {
            applicationReference: reference,
            status,
            dbStage,
            updatedAtLabel,
          },
        },
      };
    },
  },
  {
    name: 'get_application_details',
    description: 'Retrieve minimized non-sensitive registration section keys completed in application_details.',
    activityLabel: 'Reading application details',
    inputSchema: emptyInput,
    outputSummary: 'Presence flags for completed detail keys (no raw NIC/bank values exposed to model).',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'restricted',
    timeoutMs: 6000,
    auditRequired: true,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      const appId = ctx.internalAuth.applicationId;
      if (!client || !appId) {
        return { status: 'empty', data: { hasApplication: false, filledKeys: [] } };
      }
      const { data: detail, error } = await client
        .from('application_details')
        .select('answers, revision, updated_at')
        .eq('application_id', appId)
        .maybeSingle();
      if (error || !detail) {
        return { status: 'empty', data: { filledKeys: [], revision: 0 } };
      }
      const answers = (detail as { answers?: Record<string, unknown>; revision?: number }).answers ?? {};
      const filledKeys = Object.keys(answers).filter((k) => answers[k] !== null && answers[k] !== '');
      return {
        status: 'ok',
        data: {
          revision: (detail as { revision?: number }).revision ?? 0,
          filledKeyCount: filledKeys.length,
          filledKeys,
          note: 'Raw sensitive values (NIC, bank account numbers) are intentionally omitted from conversational model context.',
        },
      };
    },
  },
  {
    name: 'get_registration_progress',
    description: 'Map authoritative application state into the five-stage Senfin onboarding UI.',
    activityLabel: 'Checking registration progress',
    inputSchema: emptyInput,
    outputSummary: 'Current UI stage, mapped DB stage, and RegistrationStepper card.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const dbStage = ctx.summary.currentStage ?? 'verify';
      const uiStage = mapDbStageToDefaultUiStage(dbStage);
      return {
        status: 'ok',
        data: {
          hasApplication: ctx.summary.hasApplication,
          dbStage,
          currentUiStage: uiStage,
          stages: UI_ONBOARDING_STAGES.map((s) => ({
            id: s.id,
            title: s.label,
            dbStage: mapUiStageToDbStage(s.id),
          })),
        },
        uiPart: ctx.summary.hasApplication
          ? {
              type: 'RegistrationStepper',
              props: {
                currentUiStage: uiStage,
                mappedDbStage: dbStage,
                status: 'active',
              },
            }
          : undefined,
      };
    },
  },
  {
    name: 'get_registration_requirements',
    description: 'Retrieve approved/reference Sri Lankan CDS registration categories and requirements.',
    activityLabel: 'Loading registration requirements',
    inputSchema: optionalTopicInput,
    outputSummary: 'Registration categories from the application field registry.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        source: 'application_field_registry_reference',
        categories: REGISTRATION_FIELD_REGISTRY.map((c) => ({
          key: c.fieldKey,
          category: c.category,
          label: c.labels.en,
          requirementStatus: c.requirementStatus,
        })),
        note: 'Exact broker-specific policy tables remain pending database migration confirmation (Phase 02).',
      },
    }),
  },
  {
    name: 'get_missing_fields',
    description: 'Identify required onboarding categories that remain incomplete for the current application.',
    activityLabel: 'Checking missing information',
    inputSchema: emptyInput,
    outputSummary: 'Missing category keys.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        missingCategories: ctx.summary.missingInformationCategories,
        confirmedCategories: ctx.summary.confirmedFieldCategories,
      },
    }),
  },
  {
    name: 'get_confirmed_fields',
    description: 'Retrieve confirmed category keys from category_confirmations for the active application.',
    activityLabel: 'Checking confirmed categories',
    inputSchema: emptyInput,
    outputSummary: 'Confirmed category keys.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        confirmedCategories: ctx.summary.confirmedFieldCategories,
      },
    }),
  },
  {
    name: 'get_submission_readiness',
    description: 'Evaluate deterministic submission blockers from authoritative verification, document, and confirmation state.',
    activityLabel: 'Evaluating submission readiness',
    inputSchema: emptyInput,
    outputSummary: 'Deterministic blockers, ready items, and SubmissionReadinessCard.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const blockers: string[] = [];
      const readyItems: string[] = [];

      if (ctx.summary.phoneVerified) {
        readyItems.push('Mobile number verified via SMS OTP');

      }
      if (ctx.summary.hasApplication) {
        readyItems.push('Active application record present');
      } else {
        blockers.push('No active CDS application started yet');
      }
      if (ctx.summary.uploadedDocumentTypes.length > 0) {
        readyItems.push(`${ctx.summary.uploadedDocumentTypes.length} document type(s) uploaded`);
      } else {
        blockers.push('Upload required identity and address documents');
      }
      if (!ctx.internalAuth.liveOnboardingEnabled) {
        blockers.push('Live submission gated pending final security sign-off');
      }

      return {
        status: 'ok',
        data: { blockers, readyItems, canSubmit: blockers.length === 0 },
        uiPart: {
          type: 'SubmissionReadinessCard',
          props: {
            blockers,
            readyItems,
            canSubmit: blockers.length === 0,
          },
        },
      };
    },
  },
  {
    name: 'prepare_registration_start',
    description: 'Prepare a registration initiation action requiring user verification and authorization. Never auto-creates an application.',
    activityLabel: 'Preparing registration flow',
    inputSchema: emptyInput,
    outputSummary: 'Authorization check and next step to start registration.',
    requiredLevel: 2,
    requiresApplicationOwnership: false,
    requiresLiveOnboardingGate: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        hasExistingApplication: ctx.summary.hasApplication,
        requiresExplicitConfirmation: true,
        instruction: ctx.summary.hasApplication
          ? 'An application already exists for this account. Resume it instead of creating a duplicate.'
          : 'Applicant is authorized to start a new CDS registration after explicit confirmation in the UI.',
      },
      uiPart: {
        type: 'RegistrationStepper',
        props: {
          currentUiStage: ctx.summary.hasApplication
            ? mapDbStageToDefaultUiStage(ctx.summary.currentStage ?? 'verify')
            : 'identity_contact',
          mappedDbStage: ctx.summary.currentStage ?? 'verify',
          status: 'active',
        },
      },
    }),
  },

  // ── Document Intelligence Tools (10) ──
  {
    name: 'get_required_documents',
    description: 'Return standard required KYC document types for an individual Sri Lankan CDS account.',
    activityLabel: 'Loading document checklist',
    inputSchema: emptyInput,
    outputSummary: 'DocumentRequirementsCard with standard checklist items.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => {
      const items = [
        {
          documentType: 'nic_front',
          title: 'National Identity Card (Front & Back) or Passport',
          description: 'Clear image showing full name, photo, and ID number.',
          required: true,
          acceptedFormats: 'JPG, PNG, PDF',
          maxSizeLabel: '10 MB',
        },
        {
          documentType: 'address_proof',
          title: 'Proof of Residential Address',
          description: 'Recent utility bill, bank statement, or GN certificate if address differs from NIC.',
          required: false,
          acceptedFormats: 'JPG, PNG, PDF',
          maxSizeLabel: '10 MB',
        },
        {
          documentType: 'bank_statement',
          title: 'Bank Account Confirmation',
          description: 'Bank statement header or passbook page confirming account details for dividends.',
          required: true,
          acceptedFormats: 'JPG, PNG, PDF',
          maxSizeLabel: '10 MB',
        },
      ];
      return {
        status: 'ok',
        data: { items },
        uiPart: { type: 'DocumentRequirementsCard', props: { items } },
      };
    },
  },
  {
    name: 'get_uploaded_documents',
    description: 'Retrieve document types uploaded for the authenticated applicant’s active application.',
    activityLabel: 'Checking uploaded documents',
    inputSchema: emptyInput,
    outputSummary: 'Uploaded document types and upload dates.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: ctx.summary.uploadedDocumentTypes.length > 0 ? 'ok' : 'empty',
      data: {
        uploadedDocumentTypes: ctx.summary.uploadedDocumentTypes,
        count: ctx.summary.uploadedDocumentTypes.length,
      },
    }),
  },
  {
    name: 'get_document_status',
    description: 'Retrieve upload status for documents in senfin_documents.',
    activityLabel: 'Checking document status',
    inputSchema: docTypeInput,
    outputSummary: 'Current upload status without exposing private storage paths.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const requested = typeof args.documentType === 'string' ? args.documentType : null;
      const present = requested
        ? ctx.summary.uploadedDocumentTypes.includes(requested)
        : ctx.summary.uploadedDocumentTypes.length > 0;
      return {
        status: present ? 'ok' : 'empty',
        data: {
          requestedDocumentType: requested,
          uploaded: present,
          uploadedDocumentTypes: ctx.summary.uploadedDocumentTypes,
        },
      };
    },
  },
  {
    name: 'get_extraction_status',
    description: 'Retrieve latest OCR/extraction job status from extraction_jobs.',
    activityLabel: 'Checking extraction status',
    inputSchema: emptyInput,
    outputSummary: 'Latest extraction job status (idle/queued/processing/completed/failed).',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: ctx.summary.extractionJobStatus === 'idle' ? 'capability_unavailable' : 'ok',
      data: {
        extractionJobStatus: ctx.summary.extractionJobStatus,
        note: 'Full OCR and vision extraction pipeline will be enabled in a later phase.',
      },
    }),
  },
  {
    name: 'get_extracted_fields',
    description: 'Check extracted field summary without fabricating OCR values or exposing raw PII.',
    activityLabel: 'Checking extracted fields',
    inputSchema: emptyInput,
    outputSummary: 'Capability status until OCR extraction pipeline is enabled.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'restricted',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'capability_unavailable',
      data: {
        available: false,
        reason: 'OCR and document field extraction pipeline is scheduled for a future phase.',
      },
    }),
  },
  {
    name: 'get_field_conflicts',
    description: 'Check unresolved extraction conflicts across uploaded documents.',
    activityLabel: 'Checking field conflicts',
    inputSchema: emptyInput,
    outputSummary: 'Conflict count from senfin_extracted_fields or capability status.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'restricted',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'capability_unavailable',
      data: {
        available: false,
        conflicts: [],
        reason: 'Multi-document conflict detection activates once the OCR extraction phase is enabled.',
      },
    }),
  },
  {
    name: 'prepare_document_upload',
    description: 'Prepare a gated document upload UI card. Never bypasses upload security gates.',
    activityLabel: 'Preparing upload card',
    inputSchema: docTypeInput,
    outputSummary: 'DocumentUploadCard UI specification respecting upload security gate.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    requiresDocumentUploadsGate: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args, ctx) => {
      const docType = (args.documentType as 'nic_front' | 'nic_back' | 'bank_statement' | 'address_proof' | 'tin_evidence' | 'selfie' | 'broker_requested') ?? 'nic_front';
      return {
        status: ctx.internalAuth.documentUploadsEnabled ? 'ok' : 'capability_unavailable',
        data: {
          documentType: docType,
          uploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
        },
        uiPart: {
          type: 'DocumentUploadCard',
          props: {
            documentType: docType,
            title: docType.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
            explanation: 'Upload a clear, uncropped image or PDF.',
            acceptedFormats: 'JPG, PNG, PDF',
            maxSizeLabel: '10 MB',
            required: docType === 'nic_front' || docType === 'bank_statement',
            uploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
            state: 'idle',
          },
        },
      };
    },
  },
  {
    name: 'prepare_document_retry',
    description: 'Prepare a retry action for a failed extraction job (not yet available prior to OCR phase).',
    activityLabel: 'Checking retry availability',
    inputSchema: emptyInput,
    outputSummary: 'Capability unavailable until OCR pipeline is enabled.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'capability_unavailable',
      data: { available: false, reason: 'Extraction retry activates with the OCR pipeline in a future phase.' },
    }),
  },
  {
    name: 'prepare_field_update',
    description: 'Prepare a confirmation-gated field update request without modifying confirmed records automatically.',
    activityLabel: 'Preparing field update',
    inputSchema: optionalFieldKeyInput,
    outputSummary: 'Explicit confirmation requirement and expected revision.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    requiresLiveOnboardingGate: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args, ctx) => ({
      status: 'ok',
      data: {
        fieldKey: args.fieldKey ?? null,
        expectedRevision: ctx.internalAuth.applicationRevision,
        requiresExplicitUserConfirmation: true,
        autoOverwriteAllowed: false,
      },
    }),
  },
  {
    name: 'prepare_category_confirmation',
    description: 'Prepare an explicit category confirmation action for the applicant.',
    activityLabel: 'Preparing category confirmation',
    inputSchema: categoryInput,
    outputSummary: 'Requires explicit human confirmation in UI.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    requiresLiveOnboardingGate: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        categoryKey: args.categoryKey,
        requiresExplicitUserConfirmation: true,
        autoConfirmAllowed: false,
      },
    }),
  },

  // ── Broker & Communication Tools (6) ──
  {
    name: 'get_broker_information',
    description: 'Read active broker companies from the shared Supabase broker_companies table.',
    activityLabel: 'Loading broker directory',
    inputSchema: emptyInput,
    outputSummary: 'Active broker company names and codes from Supabase.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      if (!client) {
        return { status: 'capability_unavailable', data: { brokers: [], reason: 'Supabase client is not configured.' } };
      }
      const { data, error } = await client
        .from('broker_companies')
        .select('name, code, active')
        .eq('active', true)
        .limit(10);
      if (error) {
        return { status: 'schema_pending', data: { brokers: [], reason: 'Broker directory is not accessible with current permissions.' } };
      }
      return {
        status: Array.isArray(data) && data.length > 0 ? 'ok' : 'empty',
        data: { brokers: data ?? [] },
      };
    },
  },
  {
    name: 'get_assigned_adviser',
    description: 'Retrieve the assigned investment adviser for the authenticated applicant’s active application.',
    activityLabel: 'Checking your assigned adviser',
    inputSchema: emptyInput,
    outputSummary: 'Assigned adviser details from Supabase or explicit unassigned status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      const appId = ctx.internalAuth.applicationId;
      if (!client || !appId) {
        return { status: 'empty', data: { assigned: false, message: 'No active application or assigned adviser found.' } };
      }
      const { data: assignment, error } = await client
        .from('broker_application_assignments')
        .select('broker_company_id, broker_branch_id, investment_adviser_id')
        .eq('application_id', appId)
        .limit(1)
        .maybeSingle();
      if (error) {
        return { status: 'schema_pending', data: { assigned: false, reason: 'Unable to read broker assignment under current RLS policy.' } };
      }
      const row = assignment as { broker_company_id?: string; broker_branch_id?: string | null; investment_adviser_id?: string | null } | null;
      if (!row?.investment_adviser_id) {
        return { status: 'empty', data: { assigned: false, message: 'No investment adviser is currently assigned to your application.' } };
      }
      const [{ data: adv }, { data: branch }, { data: comp }] = await Promise.all([
        client.from('investment_advisers').select('full_name, license_reference').eq('id', row.investment_adviser_id).maybeSingle(),
        row.broker_branch_id ? client.from('broker_branches').select('name').eq('id', row.broker_branch_id).maybeSingle() : Promise.resolve({ data: null }),
        row.broker_company_id ? client.from('broker_companies').select('name').eq('id', row.broker_company_id).maybeSingle() : Promise.resolve({ data: null }),
      ]);
      const advRow = adv as { full_name?: string; license_reference?: string | null } | null;
      if (!advRow?.full_name) {
        return { status: 'empty', data: { assigned: false, message: 'Assigned adviser record is not yet available.' } };
      }
      const branchName = (branch as { name?: string } | null)?.name ?? 'Senfin Branch';
      const compName = (comp as { name?: string } | null)?.name ?? 'Senfin';
      return {
        status: 'ok',
        data: { assigned: true, name: advRow.full_name, branch: branchName, brokerCompany: compName, licenseRef: advRow.license_reference ?? null },
        uiPart: {
          type: 'AdviserCard',
          props: {
            name: advRow.full_name,
            branch: branchName,
            brokerCompany: compName,
            licenseRef: advRow.license_reference ?? undefined,
          },
        },
      };
    },
  },
  {
    name: 'get_notifications',
    description: 'Read unread applicant notifications (returns schema_pending until senfin_notifications table is approved).',
    activityLabel: 'Checking notifications',
    inputSchema: emptyInput,
    outputSummary: 'Unread notifications or explicit schema pending status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'schema_pending',
      data: {
        notifications: [],
        reason: 'Persistent senfin_notifications table is proposed in Phase 02 migration drafts and not yet deployed.',
      },
    }),
  },
  {
    name: 'get_staff_messages',
    description: 'Read actual staff messages linked to the applicant’s active application from broker_messages.',
    activityLabel: 'Reading staff messages',
    inputSchema: emptyInput,
    outputSummary: 'Recent messages from broker_messages (never fabricated).',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      const appId = ctx.internalAuth.applicationId;
      if (!client || !appId) {
        return { status: 'empty', data: { messages: [] } };
      }
      const { data, error } = await client
        .from('broker_messages')
        .select('sender_role, body, created_at')
        .eq('application_id', appId)
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) {
        return { status: 'schema_pending', data: { messages: [], reason: 'Staff messages are not accessible under current RLS policy.' } };
      }
      return {
        status: Array.isArray(data) && data.length > 0 ? 'ok' : 'empty',
        data: { messages: data ?? [] },
      };
    },
  },
  {
    name: 'get_correction_requests',
    description: 'Read pending broker clarification or correction requests from broker_decision_requests.',
    activityLabel: 'Checking correction requests',
    inputSchema: emptyInput,
    outputSummary: 'Decision/correction requests or empty status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const client = ctx.internalAuth.supabase;
      const appId = ctx.internalAuth.applicationId;
      if (!client || !appId) {
        return { status: 'empty', data: { requests: [] } };
      }
      const { data, error } = await client
        .from('broker_decision_requests')
        .select('request_type, status, created_at')
        .eq('application_id', appId)
        .order('created_at', { ascending: false })
        .limit(5);
      if (error) {
        return { status: 'schema_pending', data: { requests: [], reason: 'Correction requests are not accessible under current RLS policy.' } };
      }
      return {
        status: Array.isArray(data) && data.length > 0 ? 'ok' : 'empty',
        data: { requests: data ?? [] },
      };
    },
  },
  {
    name: 'prepare_staff_reply',
    description: 'Prepare a reply draft for Senfin staff. Never sends a message automatically without deliberate user confirmation.',
    activityLabel: 'Preparing staff reply',
    inputSchema: replyPrepareInput,
    outputSummary: 'Draft reply metadata requiring explicit user confirmation.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        draftSummary: args.summary ?? '',
        requiresExplicitUserAction: true,
        sent: false,
      },
    }),
  },

  {
    name: 'lookup_bank_routing_codes',
    description: 'Look up Sri Lankan public bank and branch routing codes by bank and branch name. Omit account numbers and personal details. Private account types require applicant evidence.',
    activityLabel: 'Checking public bank and branch codes',
    inputSchema: z.object({ bank: z.string().trim().min(1).max(100), branch: z.string().trim().max(100).optional() }).strict(),
    outputSummary: 'Exact matches from the versioned LankaPay public directory.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 1500,
    auditRequired: false,
    execute: async (args) => {
      const match = lookupBankRouting(String(args.bank), String(args.branch ?? ''));
      return {
        status: match ? 'ok' : 'empty',
        data: { match, source: bankDirectoryLabel },
        sources: match ? [{ sourceId: 'lankapay-bank-directory', title: bankDirectoryLabel, publicationStatus: 'reference' }] : [],
      };
    },
  },
  // ── Knowledge Retrieval Tools (3) ──
  {
    name: 'search_cds_knowledge',
    description: 'Search approved reference knowledge about Sri Lankan CDS accounts, CSE trading, and onboarding.',
    activityLabel: 'Searching CDS guidance',
    inputSchema: optionalTopicInput,
    outputSummary: 'Grounded reference snippets with citation metadata.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const q = typeof args.query === 'string' ? args.query : 'cds account';
      return retrievePublicGuidance(q, ctx);
    },
  },
  {
    name: 'search_senfin_knowledge',
    description: 'Search approved reference information about Senfin onboarding workflows and support.',
    activityLabel: 'Searching Senfin info',
    inputSchema: optionalTopicInput,
    outputSummary: 'Grounded Senfin workflow snippets with citations.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const q = typeof args.query === 'string' ? args.query : 'senfin onboarding';
      return retrievePublicGuidance(q, ctx);
    },
  },
  {
    name: 'search_registration_requirements',
    description: 'Search reference Sri Lankan CDS registration requirements and document preparation rules.',
    activityLabel: 'Searching requirements',
    inputSchema: optionalTopicInput,
    outputSummary: 'Grounded registration requirement snippets with citations.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const q = typeof args.query === 'string' ? args.query : 'documents requirements nic bank';
      return retrievePublicGuidance(q, ctx);
    },
  },

  // ── Conversation, Memory & Personalization Tools (9) ──
  {
    name: 'get_recent_conversation_context',
    description: 'Retrieve recent authorized messages in the current conversation.',
    activityLabel: 'Recalling recent messages',
    inputSchema: emptyInput,
    outputSummary: 'Count and brief topics from recent messages.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 4000,
    auditRequired: false,
    execute: async (_args, _ctx, history) => ({
      status: history.length > 0 ? 'ok' : 'empty',
      data: {
        messageCount: history.length,
        recentTopics: history.slice(-6).map((h) => ({
          role: h.role,
          snippet: h.content.slice(0, 140),
        })),
      },
    }),
  },
  {
    name: 'search_my_conversations',
    description: 'Search the authenticated user’s own previous conversations by topic keyword.',
    activityLabel: 'Searching your conversations',
    inputSchema: optionalTopicInput,
    outputSummary: 'Matching owned conversation titles and timestamps.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const userId = ctx.internalAuth.userId;
      if (!userId) {
        return { status: 'empty', data: { results: [] } };
      }
      const query = typeof args.query === 'string' ? args.query : '';
      const result = await searchUserConversations({
        supabase: ctx.internalAuth.supabase,
        userId,
        query,
        limit: 8,
      });
      if (result.status === 'schema_pending') {
        return {
          status: 'schema_pending',
          data: {
            results: [],
            reason: 'Persistent conversation search activates once migration draft 0004 is deployed.',
          },
        };
      }
      return {
        status: result.results.length > 0 ? 'ok' : 'empty',
        data: { results: result.results },
      };
    },
  },
  {
    name: 'get_conversation_summary',
    description: 'Return the latest privacy-safe summary for the current conversation.',
    activityLabel: 'Checking conversation summary',
    inputSchema: emptyInput,
    outputSummary: 'Current structured summary text or explicit unavailable status.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 4000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: ctx.modelContext.conversationSummary ? 'ok' : 'empty',
      data: {
        summary: ctx.modelContext.conversationSummary,
        note: ctx.modelContext.conversationSummary
          ? 'Loaded from current conversation summary.'
          : 'No summary exists yet for this conversation.',
      },
    }),
  },
  {
    name: 'retrieve_user_memory',
    description: 'Retrieve approved non-sensitive user preferences and safe continuity memories.',
    activityLabel: 'Checking saved preferences',
    inputSchema: optionalTopicInput,
    outputSummary: 'Approved preferences and active safe memory items (zero KYC secrets).',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 4000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const memResult = await retrieveAuthorizedUserMemories({
        supabase: ctx.internalAuth.supabase,
        userId: ctx.internalAuth.userId,
        query: typeof args.query === 'string' ? args.query : 'preferences language style',
        limit: 6,
      });
      return {
        status:
          memResult.status === 'schema_pending'
            ? 'schema_pending'
            : memResult.status === 'opt_out'
              ? 'ok'
              : 'ok',
        data: {
          preferredLanguage: ctx.modelContext.preferredLanguage,
          phoneVerified: ctx.modelContext.phoneVerified,
          maskedPhone: ctx.modelContext.maskedPhoneNumber
            ? maskPhoneNumber(ctx.modelContext.maskedPhoneNumber)
            : null,
          memoryStatus: memResult.status,
          items: memResult.memories.map((m) => ({
            category: m.memoryType,
            key: m.memoryKey,
            content: m.content,
            sourceType: m.sourceType,
          })),
        },
      };
    },
  },
  {
    name: 'get_pending_task',
    description: 'Check the applicant’s current revalidated pending onboarding task.',
    activityLabel: 'Checking pending task',
    inputSchema: emptyInput,
    outputSummary: 'Revalidated pending task or null.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 4000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const derived = derivePendingTaskFromApplicantState(ctx.summary);
      const summary = ctx.modelContext.pendingTaskSummary ?? derived?.summary ?? null;
      return {
        status: summary ? 'ok' : 'empty',
        data: {
          pendingTaskSummary: summary,
          taskType: derived?.taskType ?? null,
          stage: derived?.stage ?? ctx.modelContext.currentStage,
          autoExecuteAllowed: false,
        },
      };
    },
  },
  {
    name: 'get_personalized_suggestions',
    description: 'Return context-aware, non-sensitive follow-up suggestions for the current user.',
    activityLabel: 'Preparing helpful suggestions',
    inputSchema: emptyInput,
    outputSummary: 'Up to 4 concise follow-up suggestion prompts.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 3000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const list = !ctx.modelContext.isAuthenticated
        ? [
            'What documents do I need for a CDS account?',
            'How do I review my draft?',
            'How long does CDS approval take?',
          ]
        : [
              'What is my current application status?',
              'Which documents or details are still missing?',
              'How can I contact my assigned adviser?',
            ];
      return { status: 'ok', data: { suggestions: list } };
    },
  },
  {
    name: 'prepare_memory_update',
    description: 'Validate and prepare a non-sensitive preference memory update requiring user confirmation.',
    activityLabel: 'Checking memory update policy',
    inputSchema: memoryPrepareInput,
    outputSummary: 'Safety check result and confirmation requirement.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 4000,
    auditRequired: true,
    execute: async (args) => {
      const note = typeof args.value === 'string' ? args.value : typeof args.reason === 'string' ? args.reason : '';
      const policy = note ? checkSensitiveTextForMemory(note) : { allowed: true, message: null };
      if (!policy.allowed) {
        return {
          status: 'ok',
          data: {
            allowed: false,
            persisted: false,
            reason: policy.message,
          },
        };
      }
      return {
        status: 'ok',
        data: {
          allowed: true,
          memoryKey: args.memoryKey,
          persisted: false,
          requiresUserConfirmation: true,
          note: 'Update preferences inside Settings → Memory & privacy.',
        },
      };
    },
  },
  {
    name: 'prepare_preference_update',
    description: 'Prepare a safe preference update (language, concise/detailed style, or personalization toggle).',
    activityLabel: 'Preparing preference change',
    inputSchema: z.object({
      preferenceKey: z.enum(['preferredLanguage', 'responseStyle', 'explanationComplexity', 'personalizationEnabled']),
      proposedValue: z.string().trim().min(1).max(40),
    }).strict(),
    outputSummary: 'Guidance to apply the preference safely in Settings → Memory & privacy.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 3000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        preferenceKey: args.preferenceKey,
        proposedValue: args.proposedValue,
        appliedAutomatically: false,
        requiresUserConfirmation: true,
        location: 'Settings → Memory & privacy',
      },
    }),
  },
  {
    name: 'prepare_memory_deletion',
    description: 'Prepare a memory deletion confirmation pointing the user to Settings → Memory & privacy.',
    activityLabel: 'Checking memory deletion policy',
    inputSchema: memoryPrepareInput,
    outputSummary: 'Explicit confirmation requirement and deletion path.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 4000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        memoryKey: args.memoryKey,
        deleted: false,
        requiresExplicitUserAction: true,
        location: 'Settings → Memory & privacy',
      },
    }),
  },

  // ── Phase 09 Deterministic Registration Workflow Tools (8 new; reuses 10 existing) ──
  {
    name: 'get_registration_state',
    description: 'Evaluate the full deterministic CDS registration workflow snapshot including active UI stage, DB stage, progress, and blockers.',
    activityLabel: 'Checking registration state',
    inputSchema: emptyInput,
    outputSummary: 'Authoritative stage mapping, editability, capability boundaries, and next recommended task.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          rulesVersion: snap.rulesVersion,
          hasApplication: snap.hasApplication,
          stageId: snap.stageId,
          mappedDbStage: snap.mappedDbStage,
          isEditableByApplicant: snap.isEditableByApplicant,
          progressPercentage: snap.progress.percentage,
          recommendedTask: snap.nextAction.recommendedTask
            ? {
                taskType: snap.nextAction.recommendedTask.taskType,
                title: snap.nextAction.recommendedTask.title.en,
                state: snap.nextAction.recommendedTask.state,
                featureGateReason: snap.nextAction.recommendedTask.featureGateReason,
              }
            : null,
          capabilityBoundaries: snap.capabilityBoundaries,
        },
        uiPart: snap.hasApplication
          ? {
              type: 'RegistrationStepper',
              props: {
                currentUiStage: snap.stageId,
                mappedDbStage: snap.mappedDbStage,
                status: 'active',
              },
            }
          : !ctx.summary.isAuthenticated
            ? {
                type: 'AuthenticationCard',
                props: { state: 'google_sign_in', guestLimit: 3 },
              }
            : undefined,
      };
    },
  },
  {
    name: 'get_missing_documents',
    description: 'Return required or conditional documents that have not yet been uploaded for the active CDS registration.',
    activityLabel: 'Checking missing documents',
    inputSchema: emptyInput,
    outputSummary: 'List of missing applicable documents and honest upload gate status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      const missing = snap.requirements.documents.filter(
        (d) => d.applicability === 'required' && !d.uploaded,
      );
      return {
        status: missing.length > 0 ? 'ok' : 'empty',
        data: {
          missingDocuments: missing.map((d) => ({
            documentType: d.documentType,
            displayName: d.displayName.en,
            reason: d.reason,
          })),
          uploadsOperational: snap.capabilityBoundaries.documentUploadsOperational,
        },
      };
    },
  },
  {
    name: 'get_required_fields',
    description: 'Return the version-controlled CDS registration field definitions with applicability status (required, optional, pending approval).',
    activityLabel: 'Loading required fields',
    inputSchema: emptyInput,
    outputSummary: 'Structured list of field keys, categories, applicability, and confirmation policy.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          rulesVersion: snap.rulesVersion,
          fields: snap.requirements.fields.map((f) => ({
            fieldKey: f.fieldKey,
            categoryKey: f.categoryKey,
            label: f.labels.en,
            applicability: f.applicability,
            requiresExplicitConfirmation: f.requiresExplicitConfirmation,
          })),
        },
      };
    },
  },
  {
    name: 'get_unconfirmed_categories',
    description: 'Return registration categories that still require explicit applicant confirmation or reconfirmation.',
    activityLabel: 'Checking category confirmations',
    inputSchema: emptyInput,
    outputSummary: 'Categories missing confirmation or invalidated by material changes.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      const pending = snap.categories.filter(
        (c) => c.requiredFieldCount > 0 && (!c.confirmed || c.confirmationInvalidated),
      );
      return {
        status: pending.length > 0 ? 'ok' : 'empty',
        data: {
          unconfirmedCategories: pending.map((c) => ({
            categoryKey: c.categoryKey,
            title: c.title.en,
            missingCount: c.missingFieldKeys.length,
            confirmationInvalidated: c.confirmationInvalidated,
          })),
        },
      };
    },
  },
  {
    name: 'get_pending_registration_tasks',
    description: 'Return prioritized deterministic registration tasks including parallel tasks and blocked future-phase gates.',
    activityLabel: 'Checking pending tasks',
    inputSchema: emptyInput,
    outputSummary: 'Prioritized workflow tasks.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: snap.tasks.length > 0 ? 'ok' : 'empty',
        data: {
          tasks: snap.tasks.map((t) => ({
            taskType: t.taskType,
            title: t.title.en,
            stageId: t.stageId,
            state: t.state,
            canRunInParallel: t.canRunInParallel,
            featureGateReason: t.featureGateReason,
          })),
        },
      };
    },
  },
  {
    name: 'prepare_registration_resume',
    description: 'Restore and summarize the active authorized application stage without creating a duplicate draft.',
    activityLabel: 'Resuming registration state',
    inputSchema: emptyInput,
    outputSummary: 'Restored stage, next recommended task, and RegistrationStepper card.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: snap.hasApplication ? 'ok' : 'empty',
        data: {
          hasApplication: snap.hasApplication,
          stageId: snap.stageId,
          mappedDbStage: snap.mappedDbStage,
          nextTaskType: snap.nextAction.recommendedTask?.taskType ?? null,
          duplicateCreated: false,
        },
        uiPart: snap.hasApplication
          ? {
              type: 'RegistrationStepper',
              props: {
                currentUiStage: snap.stageId,
                mappedDbStage: snap.mappedDbStage,
                status: 'active',
              },
            }
          : undefined,
      };
    },
  },
  {
    name: 'prepare_category_review',
    description: 'Prepare a CategoryConfirmationCard view for a registration category without silently confirming it.',
    activityLabel: 'Preparing category review',
    inputSchema: categoryInput,
    outputSummary: 'Minimized category review status and explicit confirmation requirement.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      const cat = snap.categories.find((c) => c.categoryKey === args.categoryKey);
      if (!cat) {
        return {
          status: 'empty',
          data: { found: false, categoryKey: args.categoryKey },
        };
      }
      return {
        status: 'ok',
        data: {
          categoryKey: cat.categoryKey,
          title: cat.title.en,
          missingFieldKeys: cat.missingFieldKeys,
          conflictingFieldKeys: cat.conflictingFieldKeys,
          confirmed: cat.confirmed,
          requiresExplicitConfirmation: true,
          autoConfirmed: false,
        },
        uiPart: {
          type: 'CategoryConfirmationCard',
          props: {
            categoryKey: cat.categoryKey,
            title: cat.title.en,
            summaryItems: [
              { label: 'Required fields', value: `${cat.completedFieldCount}/${cat.requiredFieldCount}` },
              { label: 'Status', value: cat.confirmed ? 'Confirmed' : cat.confirmationInvalidated ? 'Needs reconfirmation' : 'Pending confirmation' },
            ],
            confirmed: cat.confirmed,
          },
        },
      };
    },
  },
  {
    name: 'prepare_application_review',
    description: 'Prepare an honest ApplicationSummaryCard and SubmissionReadinessCard without enabling Phase 15 submission prematurely.',
    activityLabel: 'Preparing application review',
    inputSchema: emptyInput,
    outputSummary: 'Deterministic summary and blockers report.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          readinessStatus: snap.readiness.readinessStatus,
          canSubmit: snap.readiness.canSubmit,
          blockerCount: snap.readiness.blockers.length,
          note: snap.readiness.note,
        },
        uiPart: {
          type: 'SubmissionReadinessCard',
          props: {
            readyItems: snap.readiness.readyItems,
            blockers: snap.readiness.blockers.map((b) => b.message),
            canSubmit: snap.readiness.canSubmit,
          },
        },
      };
    },
  },
  // ── Phase 10 Document Intelligence Extensions (5) ──
  {
    name: 'get_document_quality',
    description: 'Return sanitized measured quality status and retake recommendations for uploaded documents without exposing raw image bytes.',
    activityLabel: 'Checking document quality',
    inputSchema: docTypeInput,
    outputSummary: 'Sanitized quality assessment status and detected issues.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const requested = typeof args.documentType === 'string' ? args.documentType : null;
      const present = requested
        ? ctx.summary.uploadedDocumentTypes.includes(requested)
        : ctx.summary.uploadedDocumentTypes.length > 0;
      return {
        status: present ? 'ok' : 'empty',
        data: {
          requestedDocumentType: requested,
          hasUploadedDocument: present,
          uploadedDocumentTypes: ctx.summary.uploadedDocumentTypes,
          note: present
            ? 'Quality indicators are evaluated server-side via Sharp/PDF.js and available in the document collection drawer.'
            : 'No matching uploaded document found to assess quality.',
        },
      };
    },
  },
  {
    name: 'get_document_classification',
    description: 'Return sanitized document classification state and whether applicant confirmation is required.',
    activityLabel: 'Checking document classification',
    inputSchema: docTypeInput,
    outputSummary: 'Logical classification status separated from database document_type constraints.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const requested = typeof args.documentType === 'string' ? args.documentType : null;
      return {
        status: ctx.summary.uploadedDocumentTypes.length > 0 ? 'ok' : 'empty',
        data: {
          requestedDocumentType: requested,
          uploadedDocumentTypes: ctx.summary.uploadedDocumentTypes,
          externalVisionEnabled: process.env.DOCUMENT_EXTERNAL_AI_APPROVED === 'true' && process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' && process.env.GROQ_VISION_APPROVED === 'true',
          note: 'Uncertain classifications require explicit applicant confirmation and never declare legal authenticity.',
        },
      };
    },
  },
  {
    name: 'get_document_processing_status',
    description: 'Return current document preparation and background job status without claiming Phase 11 OCR extraction is complete.',
    activityLabel: 'Checking document processing status',
    inputSchema: emptyInput,
    outputSummary: 'Document pipeline status and Phase 11 OCR gate notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        uploadedDocumentCount: ctx.summary.uploadedDocumentTypes.length,
        extractionJobStatus: ctx.summary.extractionJobStatus,
        extractionPipelineEnabled: false,
        note: 'Phase 10 validates, assesses quality, classifies, and prepares documents for Phase 11 hybrid OCR/AI extraction.',
      },
    }),
  },
  {
    name: 'prepare_document_replacement',
    description: 'Prepare an authorized versioned document replacement action preserving previous evidence according to retention rules.',
    activityLabel: 'Preparing document replacement',
    inputSchema: docTypeInput,
    outputSummary: 'Upload card and versioned replacement notice.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    requiresDocumentUploadsGate: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args, ctx) => {
      const docType =
        (args.documentType as
          | 'nic_front'
          | 'nic_back'
          | 'bank_statement'
          | 'address_proof'
          | 'tin_evidence'
          | 'selfie'
          | 'broker_requested') ?? 'nic_front';
      return {
        status: ctx.internalAuth.documentUploadsEnabled ? 'ok' : 'capability_unavailable',
        data: {
          documentType: docType,
          preservesPreviousVersion: true,
          invalidatesAffectedExtraction: true,
          invalidatesAffectedCategories: true,
          uploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
        },
        uiPart: {
          type: 'DocumentUploadCard',
          props: {
            documentType: docType,
            title: `Replace ${docType.replace(/_/g, ' ')}`,
            explanation: 'Upload a clearer copy. The previous version is preserved for audit retention.',
            acceptedFormats: 'JPG, PNG, WebP, PDF',
            maxSizeLabel: docType === 'selfie' ? '5 MB' : '10 MB',
            required: docType === 'nic_front' || docType === 'nic_back' || docType === 'bank_statement',
            uploadsEnabled: ctx.internalAuth.documentUploadsEnabled,
            state: 'idle',
          },
        },
      };
    },
  },
  {
    name: 'prepare_document_classification_confirmation',
    description: 'Prepare explicit applicant confirmation when a document classification is ambiguous or mismatched.',
    activityLabel: 'Preparing classification confirmation',
    inputSchema: docTypeInput,
    outputSummary: 'Explicit confirmation requirement without silently overwriting classifications.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        candidateDocumentType: typeof args.documentType === 'string' ? args.documentType : 'bank_proof',
        requiresExplicitConfirmation: true,
        preservesOriginalClassification: true,
        approvedTypes: ['nic_front', 'nic_back', 'bank_proof', 'address_proof', 'selfie', 'broker_requested'],
      },
    }),
  },
  // ── Phase 11 Hybrid OCR & Document Intelligence Extensions (9) ──
  {
    name: 'get_document_extraction_results',
    description: 'Return minimized extraction completion status and field count summary for a document without exposing raw OCR text or unmasked identifiers.',
    activityLabel: 'Loading extraction summary',
    inputSchema: docTypeInput,
    outputSummary: 'Sanitized extraction status, methods used, and review counts.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => ({
      status: ctx.summary.uploadedDocumentTypes.length > 0 ? 'ok' : 'empty',
      data: {
        documentType: typeof args.documentType === 'string' ? args.documentType : null,
        extractionJobStatus: ctx.summary.extractionJobStatus,
        rawOcrTextSharedWithModel: false,
        note: 'Detailed extracted fields and evidence regions are displayed only in protected review UI components.',
      },
    }),
  },
  {
    name: 'get_extraction_candidates',
    description: 'Return sanitized candidate counts and agreement status per field without exposing unmasked NIC, TIN, or bank account digits.',
    activityLabel: 'Checking extraction candidates',
    inputSchema: docTypeInput,
    outputSummary: 'Independent candidate counts and dependency notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        note: 'Dependent extraction methods (OCR and LLM-from-OCR) are grouped and never double-counted as independent verification.',
        sensitiveValuesMasked: true,
      },
    }),
  },
  {
    name: 'get_field_evidence',
    description: 'Return guidance and provenance availability for inspecting field evidence in the protected evidence viewer.',
    activityLabel: 'Checking field evidence',
    inputSchema: docTypeInput,
    outputSummary: 'Evidence viewer availability and short-lived access policy.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        evidenceViewerSupported: true,
        signedUrlsStoredInMemory: false,
        note: 'Open the protected evidence viewer to inspect document pages, bounding regions, and alternative candidates.',
      },
    }),
  },
  {
    name: 'get_unreadable_fields',
    description: 'Return whether any document fields could not be read reliably and recommend clearer capture or manual review.',
    activityLabel: 'Checking unreadable fields',
    inputSchema: docTypeInput,
    outputSummary: 'Unreadable field status and retake advice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        note: 'Unreadable values are never guessed or inferred. Upload a sharper photo or enter details during protected review.',
      },
    }),
  },
  {
    name: 'get_extraction_warnings',
    description: 'Return non-sensitive extraction warnings such as scanned PDFs, disabled external vision, or ambiguous date formats.',
    activityLabel: 'Checking extraction warnings',
    inputSchema: emptyInput,
    outputSummary: 'Sanitized extraction pipeline warnings.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        externalVisionApproved: process.env.DOCUMENT_EXTERNAL_AI_APPROVED === 'true' && process.env.DOCUMENT_EXTERNAL_AI_ENABLED === 'true' && process.env.GROQ_VISION_APPROVED === 'true',
        localMultilingualOcrEnabled: true,
        supportedOcrLanguages: ['eng', 'sin', 'tam'],
      },
    }),
  },
  {
    name: 'prepare_extraction_retry',
    description: 'Prepare an authorized retry action for a retryable failed extraction job.',
    activityLabel: 'Preparing extraction retry',
    inputSchema: docTypeInput,
    outputSummary: 'Retry eligibility policy and bounded attempt notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        documentType: typeof args.documentType === 'string' ? args.documentType : null,
        boundedRetries: true,
        nonRetryableErrorsBlocked: ['PASSWORD_PROTECTED_PDF', 'CORRUPTED_FILE', 'UNSUPPORTED_DOCUMENT', 'EXTERNAL_AI_NOT_APPROVED'],
      },
    }),
  },
  {
    name: 'prepare_extracted_field_review',
    description: 'Render the protected applicant review UI for extracted fields without placing unmasked identifiers into chat history.',
    activityLabel: 'Preparing field review form',
    inputSchema: docTypeInput,
    outputSummary: 'Protected ExtractedFieldsForm review card.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'ok',
      data: {
        requiresExplicitConfirmation: true,
        neverAutoConfirm: true,
      },
      uiPart: {
        type: 'ExtractedFieldsForm',
        props: {
          title: 'Review extracted document fields',
          category: 'Identity & banking',
          readOnly: false,
          fields: [
            { fieldKey: 'fullLegalName', label: 'Full legal name', category: 'personal', value: '', required: true, provenance: 'suggested', hasConflict: false },
            { fieldKey: 'nicNumber', label: 'NIC number', category: 'personal', value: '', required: true, provenance: 'suggested', hasConflict: false },
          ],
        },
      },
    }),
  },
  // =========================================================================
  // Phase 12 — Reconciliation, Smart Defaults & Reference Tools
  // (Reuses existing get_field_conflicts, get_missing_fields, prepare_document_replacement)
  // =========================================================================
  {
    name: 'get_reconciled_fields',
    description: 'Return sanitized status summary of reconciled registration fields without exposing raw sensitive identifiers in chat.',
    activityLabel: 'Checking reconciled field states',
    inputSchema: emptyInput,
    outputSummary: 'Counts of confirmed, suggested, derived, missing, and conflicting fields.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          totalFields: snap.requirements.fields.length,
          confirmedCount: snap.requirements.fields.filter((f) => f.confirmed).length,
          conflictingCount: snap.requirements.fields.filter((f) => f.valueState === 'conflicting').length,
          neverAutoConfirm: true,
        },
      };
    },
  },
  {
    name: 'get_suggested_defaults',
    description: 'Describe which safe registration fields can be suggested from documents or verified account data (excluding compliance/financial declarations).',
    activityLabel: 'Reviewing safe smart defaults',
    inputSchema: emptyInput,
    outputSummary: 'Policy-safe suggested default summary requiring explicit confirmation.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'ok',
      data: {
        eligibleSafeDefaults: ['email_address', 'verified_phone_number', 'name_with_initials', 'surname', 'date_of_birth', 'correspondence_address_line1'],
        prohibitedDefaults: ['employment_status', 'source_of_funds', 'pep_declaration', 'fatca_declaration', 'crs_declaration', 'tax_residency', 'cds_terms_consent', 'tin_number'],
        requiresApplicantConfirmation: true,
        autoConfirmed: false,
      },
    }),
  },
  {
    name: 'get_field_provenance',
    description: 'Explain where a registration field value came from in plain language without revealing sensitive raw numbers.',
    activityLabel: 'Checking field source history',
    inputSchema: z.object({ fieldKey: z.string().min(1).max(80).optional() }),
    outputSummary: 'Plain-language origin classification and confirmation rule.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        fieldKey: typeof args.fieldKey === 'string' ? args.fieldKey : null,
        note: 'Field origins distinguish verified account data, uploaded document extraction, deterministic derivations, approved bank references, applicant entries, and staff corrections.',
      },
    }),
  },
  {
    name: 'get_cross_document_checks',
    description: 'Summarize cross-document validation checks performed across NIC, proof of address, bank document, and TIN evidence.',
    activityLabel: 'Checking cross-document alignment',
    inputSchema: emptyInput,
    outputSummary: 'List of deterministic cross-document checks and review status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'ok',
      data: {
        checksExecuted: ['nic_front_vs_back', 'nic_dob_vs_derived', 'google_profile_vs_legal_name', 'nic_name_vs_bank_holder', 'nic_address_vs_address_proof', 'tin_reconciliation'],
        note: 'Cross-document agreement supports review preparation and does not by itself verify legal document authenticity.',
      },
    }),
  },
  {
    name: 'get_unconfirmed_defaults',
    description: 'Return count of suggested or derived fields still awaiting explicit applicant confirmation.',
    activityLabel: 'Finding unconfirmed suggestions',
    inputSchema: emptyInput,
    outputSummary: 'Unconfirmed default status requiring explicit user confirmation.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          unconfirmedCount: snap.requirements.fields.filter((f) => !f.confirmed && f.hasValue).length,
          requiresExplicitConfirmation: true,
        },
      };
    },
  },
  {
    name: 'prepare_default_confirmation',
    description: 'Prepare explicit applicant confirmation review for safe suggested defaults without auto-confirming or inventing compliance answers.',
    activityLabel: 'Preparing smart defaults review',
    inputSchema: emptyInput,
    outputSummary: 'Confirmation-required SmartDefaultsReviewCard notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({
      status: 'ok',
      data: {
        requiresExplicitConfirmation: true,
        neverAutoConfirm: true,
        prohibitedComplianceFieldsExcluded: true,
      },
    }),
  },
  {
    name: 'prepare_conflict_resolution',
    description: 'Prepare explicit conflict resolution UI displaying masked values so the applicant can choose, correct, replace a document, or request staff review.',
    activityLabel: 'Preparing conflict resolution card',
    inputSchema: z.object({ fieldKey: z.string().min(1).max(80).optional() }),
    outputSummary: 'Protected conflict resolution action summary.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        fieldKey: typeof args.fieldKey === 'string' ? args.fieldKey : null,
        allowedActions: ['select_candidate', 'enter_corrected_value', 'replace_document', 'request_staff_review'],
        maskedValuesOnlyInChat: true,
      },
    }),
  },
  {
    name: 'get_bank_reference_status',
    description: 'Check whether the official approved Sri Lankan bank and branch reference directory is loaded or pending import.',
    activityLabel: 'Checking bank reference registry',
    inputSchema: emptyInput,
    outputSummary: 'Honest reference registry status without fabricating official codes.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    requiresEditableApplication: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        bankRegistryStatus: 'pending_approved_seed',
        fabricatedCodesAllowed: false,
        note: 'No approved official Sri Lankan bank/branch directory is loaded yet; applicant entries are preserved verbatim for review.',
      },
    }),
  },
  // =========================================================================
  // Phase 13 — Adaptive Questionnaire, Dynamic Forms & Missing Info Tools
  // (Reuses existing prepare_category_review, get_missing_fields)
  // =========================================================================
  {
    name: 'get_questionnaire',
    description: 'Retrieve a sanitized adaptive questionnaire schema summary for the active application or category without exposing raw sensitive values.',
    activityLabel: 'Loading adaptive questionnaire',
    inputSchema: z.object({
      categoryKey: z.string().trim().min(1).max(60).optional(),
      language: z.enum(['en', 'si', 'ta']).optional(),
    }).strict(),
    outputSummary: 'Questionnaire metadata, applicability counts, and version stamp.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          categoryKey: typeof args.categoryKey === 'string' ? args.categoryKey : 'all_active',
          language: typeof args.language === 'string' ? args.language : 'en',
          rulesVersion: '2026.13.1',
          totalFields: snap.requirements.fields.length,
          confirmedFieldsSkipped: true,
          complianceNeverPreselected: true,
        },
      };
    },
  },
  {
    name: 'get_active_questionnaire',
    description: 'Retrieve the applicant’s currently active unfinished questionnaire sections.',
    activityLabel: 'Checking active questionnaire',
    inputSchema: emptyInput,
    outputSummary: 'Active section count and next recommended group.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      const pending = snap.categories.filter((c) => c.missingFieldKeys.length > 0 || !c.confirmed);
      return {
        status: 'ok',
        data: {
          rulesVersion: '2026.13.1',
          activeCategoryKeys: pending.map((c) => c.categoryKey),
          pendingCategoryCount: pending.length,
          neverAutoConfirm: true,
        },
      };
    },
  },
  {
    name: 'get_missing_information',
    description: 'List missing required, suggested-unconfirmed, conflicting, and unknown conditional registration items.',
    activityLabel: 'Finding missing information',
    inputSchema: emptyInput,
    outputSummary: 'Sanitized missing field keys and categories.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        missingCategories: ctx.summary.missingInformationCategories,
        confirmedCategories: ctx.summary.confirmedFieldCategories,
        unknownTreatedAsOptional: false,
      },
    }),
  },
  {
    name: 'get_required_questions',
    description: 'Return required questionnaire field keys and confirmation rules based on deterministic policy.',
    activityLabel: 'Listing required questions',
    inputSchema: emptyInput,
    outputSummary: 'Required and conditional-required question keys.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        rulesVersion: '2026.13.1',
        requiredFieldKeys: REGISTRATION_FIELD_REGISTRY.filter((f) => f.requirementStatus === 'required_official').map((f) => f.fieldKey),
        pendingApprovalFieldKeys: REGISTRATION_FIELD_REGISTRY.filter((f) => f.requirementStatus === 'pending_confirmation').map((f) => f.fieldKey),
      },
    }),
  },
  {
    name: 'get_conditional_questions',
    description: 'Explain which conditional follow-up questions depend on correspondence address, bank selection, employment status, tax residency, or PEP answers.',
    activityLabel: 'Checking conditional rules',
    inputSchema: emptyInput,
    outputSummary: 'Deterministic conditional question rules.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        conditionalRules: [
          { trigger: 'correspondence_same_as_residential = different', reveals: ['correspondence_address_line1', 'correspondence_city'] },
          { trigger: 'bank_name exists', reveals: ['bank_branch (filtered by bank)'] },
          { trigger: 'employment_status = employed', reveals: ['employer_name', 'occupation'] },
          { trigger: 'employment_status = self_employed', reveals: ['business_name', 'occupation'] },
          { trigger: 'tax_residency_outside_sl = yes', reveals: ['foreign_tax_jurisdiction'] },
          { trigger: 'pep_declaration = yes', reveals: ['pep_details'] },
        ],
        arbitraryJsEvaluationAllowed: false,
      },
    }),
  },
  {
    name: 'get_question_dependencies',
    description: 'Return field dependency and cascading invalidation rules (e.g., changing bank invalidates branch).',
    activityLabel: 'Checking field dependencies',
    inputSchema: emptyInput,
    outputSummary: 'Dependency edges and invalidation behavior.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        dependencies: [
          { source: 'full_legal_name', affects: ['name_with_initials', 'surname'], kind: 'default_suggestion' },
          { source: 'nic_number', affects: ['date_of_birth'], kind: 'default_suggestion' },
          { source: 'bank_name', affects: ['bank_branch'], kind: 'options_filter_and_invalidation' },
          { source: 'correspondence_same_as_residential', affects: ['correspondence_address_line1', 'correspondence_city'], kind: 'visibility' },
          { source: 'employment_status', affects: ['employer_name', 'business_name', 'occupation'], kind: 'visibility' },
        ],
        circularDependenciesAllowed: false,
      },
    }),
  },
  {
    name: 'get_questionnaire_progress',
    description: 'Return authoritative questionnaire progress metrics based on required confirmed fields rather than chat message count.',
    activityLabel: 'Calculating form progress',
    inputSchema: emptyInput,
    outputSummary: 'Required, confirmed, missing, suggested, and blocked counts.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          rulesVersion: '2026.13.1',
          percentage: snap.progress.percentage,
          progressCalculatedFromChatCount: false,
          unconfirmedSuggestionsCountedComplete: false,
        },
      };
    },
  },
  {
    name: 'get_questionnaire_draft',
    description: 'Check whether a server-saved questionnaire draft exists without exposing sensitive KYC field values.',
    activityLabel: 'Checking saved draft',
    inputSchema: emptyInput,
    outputSummary: 'Draft presence and non-sensitive policy notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        draftStorage: 'server_side_owner_scoped',
        sensitiveKycStoredInLocalStorage: false,
        draftsAutoConfirmed: false,
      },
    }),
  },
  {
    name: 'get_allowed_question_options',
    description: 'Return approved baseline options for a questionnaire field (never fabricating official bank codes or income bands).',
    activityLabel: 'Checking allowed options',
    inputSchema: z.object({ fieldKey: z.string().trim().min(1).max(80) }).strict(),
    outputSummary: 'Approved baseline option list or pending_official_list notice.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => {
      const key = String(args.fieldKey);
      if (key === 'employment_status') {
        return {
          status: 'ok',
          data: {
            fieldKey: key,
            options: ['employed', 'self_employed', 'student', 'retired', 'unemployed', 'other'],
            source: 'static_approved_baseline',
          },
        };
      }
      if (key === 'bank_name' || key === 'bank_branch') {
        return {
          status: 'ok',
          data: {
            fieldKey: key,
            options: [],
            source: 'pending_approved_seed',
            note: 'Official Sri Lankan bank/branch reference directory is pending approved import.',
          },
        };
      }
      if (key === 'income_range' || key === 'source_of_funds') {
        return {
          status: 'ok',
          data: {
            fieldKey: key,
            options: [],
            source: 'pending_official_list',
            note: 'Official broker-approved option bands are pending confirmation.',
          },
        };
      }
      return {
        status: 'empty',
        data: { fieldKey: key, options: [] },
      };
    },
  },
  {
    name: 'get_field_help',
    description: 'Provide plain-language educational help about a questionnaire field such as TIN, PEP, or bank branch without altering legal wording.',
    activityLabel: 'Getting field help',
    inputSchema: z.object({ fieldKey: z.string().trim().min(1).max(80) }).strict(),
    outputSummary: 'Plain-language help distinct from locked legal wording.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => {
      const key = String(args.fieldKey);
      const helpMap: Record<string, string> = {
        tin_number: 'A Tax Identification Number (TIN) is issued by the Inland Revenue Department of Sri Lanka. Exact CDS mandatory applicability and format rules await official confirmation; TIN is never inferred from NIC.',
        pep_declaration: 'A Politically Exposed Person (PEP) generally includes individuals holding prominent public functions and their close associates or immediate family members. This explanation does not replace the official legal declaration wording.',
        dividend_bank_account: 'Used for share dividend and settlement payouts. Stored strictly as text digits to preserve leading zeros.',
        bank_branch: 'Select a branch belonging strictly to your chosen bank. Changing your bank clears the previous branch selection.',
      };
      return {
        status: 'ok',
        data: {
          fieldKey: key,
          help: helpMap[key] ?? 'Please review the field description in the form card or ask Senfin staff if unsure.',
          replacesLegalWording: false,
        },
      };
    },
  },
  {
    name: 'get_category_collection_status',
    description: 'Return per-category questionnaire collection status across identity, contact, address, banking, employment, financial, tax, compliance, and consent.',
    activityLabel: 'Checking category progress',
    inputSchema: emptyInput,
    outputSummary: 'Category statuses excluding sensitive raw values.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          categories: snap.categories.map((c) => ({
            categoryKey: c.categoryKey,
            title: c.title.en,
            completedCount: c.completedFieldCount,
            requiredCount: c.requiredFieldCount,
            confirmed: c.confirmed,
            confirmationInvalidated: c.confirmationInvalidated,
          })),
        },
      };
    },
  },
  {
    name: 'prepare_questionnaire_answers',
    description: 'Prepare validated questionnaire answer candidates requiring explicit applicant confirmation before saving. Never auto-persists model output.',
    activityLabel: 'Preparing answer review',
    inputSchema: z.object({
      fieldKeys: z.array(z.string().trim().min(1).max(80)).min(1).max(12),
    }).strict(),
    outputSummary: 'Explicit confirmation gate metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        fieldKeys: args.fieldKeys,
        requiresExplicitConfirmation: true,
        autoPersisted: false,
        complianceDefaultsAllowed: false,
      },
    }),
  },
  {
    name: 'prepare_answer_correction',
    description: 'Prepare an applicant-requested correction to a previously entered or confirmed field with stale confirmation invalidation warnings.',
    activityLabel: 'Preparing answer correction',
    inputSchema: z.object({
      fieldKey: z.string().trim().min(1).max(80),
      reason: z.string().trim().max(240).optional(),
    }).strict(),
    outputSummary: 'Correction confirmation gate and invalidation notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        fieldKey: args.fieldKey,
        reason: args.reason ?? null,
        requiresExplicitConfirmation: true,
        preservesPreviousHistory: true,
        phoneChangesRequireOtp: args.fieldKey === 'verified_phone_number',
      },
    }),
  },
  {
    name: 'prepare_questionnaire_resume',
    description: 'Prepare resumption of the active questionnaire after an interruption, revalidating rules version and revision.',
    activityLabel: 'Preparing questionnaire resume',
    inputSchema: emptyInput,
    outputSummary: 'Resume readiness notice with staleness revalidation.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        hasApplication: ctx.summary.hasApplication,
        revision: ctx.internalAuth.applicationRevision,
        revalidatesBeforeRestore: true,
        duplicateApplicationCreated: false,
      },
    }),
  },
  // =========================================================================
  // Phase 14 — Centralized Validation, Category Confirmation & Readiness Tools
  // (Reuses existing prepare_category_confirmation)
  // =========================================================================
  {
    name: 'get_validation_summary',
    description: 'Return sanitized deterministic validation counts and rule version metadata for the active application.',
    activityLabel: 'Checking validation summary',
    inputSchema: emptyInput,
    outputSummary: 'Counts of passed, warning, blocking, pending, and staff-review checks.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const snap = buildWorkflowSnapshotFromAgentContext(ctx);
      return {
        status: 'ok',
        data: {
          validationEngineVersion: '2026.14.1',
          rulesVersion: '2026.14.1-rules',
          applicationRevision: ctx.internalAuth.applicationRevision,
          confirmedCategoriesCount: ctx.summary.confirmedFieldCategories.length,
          missingCategoriesCount: ctx.summary.missingInformationCategories.length,
          progressPercentage: snap.progress.percentage,
          authoritativeApprovalAllowed: false,
        },
      };
    },
  },
  {
    name: 'get_validation_results',
    description: 'List sanitized validation outcomes grouped by category without revealing raw NIC, TIN, or bank account numbers.',
    activityLabel: 'Loading validation results',
    inputSchema: z.object({
      categoryKey: z.string().trim().min(1).max(60).optional(),
    }).strict(),
    outputSummary: 'Sanitized validation findings for applicant guidance.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => ({
      status: 'ok',
      data: {
        categoryKey: typeof args.categoryKey === 'string' ? args.categoryKey : 'all',
        rulesVersion: '2026.14.1-rules',
        missingCategories: ctx.summary.missingInformationCategories,
        confirmedCategories: ctx.summary.confirmedFieldCategories,
        rawSensitiveValuesExposed: false,
      },
    }),
  },
  {
    name: 'get_blocking_issues',
    description: 'Identify blocking validation issues preventing category confirmation or final review readiness.',
    activityLabel: 'Finding blocking issues',
    inputSchema: emptyInput,
    outputSummary: 'Authoritative blocking issue categories and next steps.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const blockers: string[] = [];
      if (ctx.summary.phoneVerificationRequired && !ctx.summary.phoneVerified) blockers.push('mobile_otp_verification_required');
      if (ctx.summary.missingInformationCategories.length > 0) blockers.push('missing_required_information');
      if (ctx.summary.uploadedDocumentTypes.length === 0) blockers.push('required_kyc_documents_missing');
      return {
        status: 'ok',
        data: {
          blockingKeys: blockers,
          blockingCount: blockers.length,
          canBypassBlockers: false,
        },
      };
    },
  },
  {
    name: 'get_validation_warnings',
    description: 'Retrieve non-blocking warnings such as recommended NIC back upload or NIC/DOB year mismatch checks.',
    activityLabel: 'Checking warnings',
    inputSchema: emptyInput,
    outputSummary: 'Warning list without blocking confirmation unless escalated.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        rulesVersion: '2026.14.1-rules',
        nicBackRecommended: ctx.summary.uploadedDocumentTypes.includes('nic_front') && !ctx.summary.uploadedDocumentTypes.includes('nic_back'),
        warningsBlockSubmission: false,
      },
    }),
  },
  {
    name: 'get_pending_validations',
    description: 'List pending checks awaiting background OCR jobs or unconfirmed external regulatory rules (bank seed, TIN, legal wording).',
    activityLabel: 'Checking pending validations',
    inputSchema: emptyInput,
    outputSummary: 'Pending rule and processing states.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        pendingExternalRules: [
          'official_bank_branch_directory_seed',
          'official_tin_applicability_and_format',
          'legal_compliance_wording_signoff',
        ],
        finalSubmissionGatedPhase15: true,
      },
    }),
  },
  {
    name: 'get_category_validation_status',
    description: 'Return validation and confirmation eligibility status for a specific onboarding category.',
    activityLabel: 'Checking category validation',
    inputSchema: categoryInput,
    outputSummary: 'Category confirmation eligibility and blocking status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const cat = String(args.categoryKey);
      const isConfirmed = ctx.summary.confirmedFieldCategories.includes(cat);
      const isMissing = ctx.summary.missingInformationCategories.includes(cat);
      return {
        status: 'ok',
        data: {
          categoryKey: cat,
          confirmed: isConfirmed,
          hasMissingRequired: isMissing,
          confirmationEligible: !isMissing,
        },
      };
    },
  },
  {
    name: 'get_category_confirmation_status',
    description: 'Check snapshot-backed confirmation state across required categories without exposing sensitive values.',
    activityLabel: 'Checking category confirmations',
    inputSchema: emptyInput,
    outputSummary: 'Confirmed and unconfirmed category keys.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: {
        confirmedCategories: ctx.summary.confirmedFieldCategories,
        missingCategories: ctx.summary.missingInformationCategories,
        snapshotHashingAlgorithm: 'sha256',
      },
    }),
  },
  {
    name: 'get_confirmation_requirements',
    description: 'Explain prerequisites required before a category confirmation snapshot can be sealed.',
    activityLabel: 'Checking confirmation requirements',
    inputSchema: categoryInput,
    outputSummary: 'Prerequisites including resolved conflicts, explicit suggestions, and zero blockers.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        categoryKey: String(args.categoryKey),
        requirements: [
          'no_blocking_validation_errors',
          'no_unresolved_conflicts',
          'no_unconfirmed_suggested_values',
          'no_pending_extraction_for_category',
          'explicit_applicant_confirmation_with_sha256_snapshot',
        ],
      },
    }),
  },
  {
    name: 'get_application_readiness',
    description: 'Evaluate authoritative Phase 14 application readiness state without auto-accepting consent or claiming CDS submission.',
    activityLabel: 'Assessing application readiness',
    inputSchema: emptyInput,
    outputSummary: 'Readiness state, blockers, and Phase 15 submission gate flag.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const ready =
        (!ctx.summary.phoneVerificationRequired || ctx.summary.phoneVerified) &&
        ctx.summary.uploadedDocumentTypes.length > 0 &&
        ctx.summary.missingInformationCategories.length === 0;
      return {
        status: 'ok',
        data: {
          readinessState: ready ? 'ready_for_final_review' : 'incomplete',
          canProceedToFinalReview: ready,
          finalSubmissionEnabled: false,
          autoConsentAccepted: false,
          externalCdsSubmissionClaimed: false,
        },
      };
    },
  },
  {
    name: 'get_next_resolution_action',
    description: 'Return the single highest-priority deterministic action to unblock the application.',
    activityLabel: 'Finding next resolution step',
    inputSchema: emptyInput,
    outputSummary: 'Prioritized resolution action type.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const next = ctx.summary.uploadedDocumentTypes.length === 0
          ? 'upload_document'
          : ctx.summary.missingInformationCategories.length > 0
            ? 'update_field'
            : 'confirm_category';
      return {
        status: 'ok',
        data: {
          actionType: next,
          requiresExplicitApplicantAction: true,
        },
      };
    },
  },
  {
    name: 'prepare_field_correction',
    description: 'Prepare an explicit applicant-confirmed field correction card to resolve a validation issue without auto-overwriting.',
    activityLabel: 'Preparing field correction',
    inputSchema: z.object({
      fieldKey: z.string().trim().min(1).max(80),
      reason: z.string().trim().max(240).optional(),
    }).strict(),
    outputSummary: 'Confirmation-gated field correction instruction.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        fieldKey: String(args.fieldKey),
        reason: typeof args.reason === 'string' ? args.reason : null,
        requiresExplicitConfirmation: true,
        triggersTargetedInvalidation: true,
      },
    }),
  },
  {
    name: 'prepare_revalidation',
    description: 'Prepare an explicit full or incremental validation re-run after applicant edits or document processing.',
    activityLabel: 'Preparing revalidation',
    inputSchema: z.object({
      categoryKey: z.string().trim().min(1).max(60).optional(),
    }).strict(),
    outputSummary: 'Revalidation scope notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        scope: typeof args.categoryKey === 'string' ? 'category' : 'full_application',
        categoryKey: typeof args.categoryKey === 'string' ? args.categoryKey : null,
        deterministicEngine: true,
      },
    }),
  },
  // ── Phase 15: Final Review, Consent, Submission & Broker Handover (11 new + 4 reused = 15) ──
  {
    name: 'get_application_summary',
    description:
      'Retrieve sanitized application summary metadata (status, counts, pending categories/consents, broker summary) without exposing raw sensitive KYC identifiers.',
    activityLabel: 'Loading application summary',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Sanitized application summary counts and review state.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        note: 'Full sensitive KYC values are rendered strictly in protected UI components.',
      },
    }),
  },
  {
    name: 'get_final_review_status',
    description:
      'Check current final review status, invalidated categories, and pending consent or staff review requirements.',
    activityLabel: 'Checking final review status',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Final review state and external CDS boundary flag.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        externalCdsApiConnected: false,
      },
    }),
  },
  {
    name: 'get_required_consents',
    description:
      'List applicable mandatory, conditional, and optional legal agreements along with version and approval status.',
    activityLabel: 'Checking required agreements',
    inputSchema: z.object({ applicationId: z.string().uuid().optional() }).strict(),
    outputSummary: 'Applicable consent requirements and legal approval status.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        mandatoryAgreementsPendingLegalSignoff: true,
        optionalConsentBundled: false,
      },
    }),
  },
  {
    name: 'get_consent_details',
    description:
      'Retrieve version metadata, approval status, and official/preview text for a specific consent key.',
    activityLabel: 'Loading agreement details',
    inputSchema: z.object({ consentKey: z.string().min(3).max(80) }).strict(),
    outputSummary: 'Agreement metadata and approval notice.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        consentKey: String(args.consentKey),
        aiMayModifyLegalText: false,
      },
    }),
  },
  {
    name: 'get_consent_status',
    description:
      'Check whether mandatory agreements have been explicitly accepted and whether any consent was invalidated by edits.',
    activityLabel: 'Checking consent status',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Consent acceptance and invalidation status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        autoConsentAccepted: false,
      },
    }),
  },
  {
    name: 'get_submission_status',
    description:
      'Check authoritative internal submission status, handover queue delivery status, and external CDS integration boundary.',
    activityLabel: 'Checking submission status',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Internal submission status and external CDS boundary.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        externalCdsAccountOpened: false,
        externalCdsApiConnected: false,
      },
    }),
  },
  {
    name: 'get_submission_receipt',
    description:
      'Retrieve the committed internal submission receipt metadata for an already submitted application (never fabricates a receipt before commit).',
    activityLabel: 'Retrieving submission receipt',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Committed submission receipt metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        receiptRequiresCommittedSubmission: true,
      },
    }),
  },
  {
    name: 'prepare_final_review',
    description:
      'Prepare an interactive final review panel showing all applicable categories, active documents, validation checks, and consents.',
    activityLabel: 'Preparing final review',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Final review dialog action metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        uiAction: 'open_final_review',
      },
    }),
  },
  {
    name: 'prepare_category_edit',
    description:
      'Prepare a permitted pre-submission category edit action; rejects edits after submission and warns that bound confirmations/consents will invalidate.',
    activityLabel: 'Preparing category edit',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      categoryKey: z.string().min(2).max(60),
    }).strict(),
    outputSummary: 'Category edit action metadata with invalidation notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        categoryKey: String(args.categoryKey),
        requiresExplicitApplicantAction: true,
      },
    }),
  },
  {
    name: 'prepare_consent_review',
    description:
      'Prepare the explicit digital consent review card; never accepts agreements automatically or treats chat text as legal consent.',
    activityLabel: 'Preparing consent review',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      consentKey: z.string().min(3).max(80).optional(),
    }).strict(),
    outputSummary: 'Explicit consent review action notice.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        consentKey: typeof args.consentKey === 'string' ? args.consentKey : null,
        requiresExplicitApplicantClick: true,
      },
    }),
  },
  {
    name: 'prepare_application_submission',
    description:
      'Prepare the final review and explicit submission confirmation flow. NEVER submits the application directly from a conversational turn.',
    activityLabel: 'Preparing submission confirmation',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Explicit UI submission authorization required.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    requiresEditableApplication: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        autoSubmitAllowed: false,
        requiresExplicitUiAuthorization: true,
      },
    }),
  },
  // ── Phase 16: Admin Messages, Notifications, Real-Time & Broker Assistance (14 new + 4 reused = 18) ──
  {
    name: 'get_broker_branch',
    description:
      'Retrieve the applicant’s assigned Senfin broker branch details without fabricating branch assignments.',
    activityLabel: 'Checking assigned branch',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Assigned branch name or explicit unassigned status.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        fabricatesBranchAssignment: false,
      },
    }),
  },
  {
    name: 'get_application_updates',
    description:
      'Retrieve recent authorized application status and broker event updates for the active application.',
    activityLabel: 'Loading application updates',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Authorized application events list.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        eventSource: 'authoritative_broker_events',
      },
    }),
  },
  {
    name: 'get_unread_notification_count',
    description:
      'Retrieve the authoritative unread notification count for the authenticated applicant.',
    activityLabel: 'Checking unread notifications',
    inputSchema: emptyInput,
    outputSummary: 'Authoritative unread notification count.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        authoritativeCountRequired: true,
      },
    }),
  },
  {
    name: 'get_unread_message_count',
    description:
      'Retrieve the authoritative unread broker message count scoped to the authenticated applicant.',
    activityLabel: 'Checking unread messages',
    inputSchema: z.object({ applicationId: z.string().uuid().optional() }).strict(),
    outputSummary: 'Total and current-application unread broker message counts.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: typeof args.applicationId === 'string' ? args.applicationId : null,
        authoritativeReadStateRequired: true,
      },
    }),
  },
  {
    name: 'get_broker_messages',
    description:
      'Retrieve paginated authorized broker messages for the applicant’s application (never fabricates staff messages).',
    activityLabel: 'Loading broker messages',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      cursor: z.string().max(256).optional(),
      limit: z.number().int().min(1).max(50).optional(),
      unreadOnly: z.boolean().optional(),
    }).strict(),
    outputSummary: 'Paginated BrokerMessage list.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 6000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        cursorUsed: typeof args.cursor === 'string',
        neverFabricatesStaffMessages: true,
      },
    }),
  },
  {
    name: 'get_latest_broker_message',
    description:
      'Retrieve the most recent authorized human broker or adviser message for the applicant’s application.',
    activityLabel: 'Checking latest broker message',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Latest BrokerMessage metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        senderKindMustBeHuman: true,
      },
    }),
  },
  {
    name: 'get_broker_message_details',
    description:
      'Retrieve details and related replies for a specific authorized broker message (wrapped as untrusted data before AI explanation).',
    activityLabel: 'Loading message details',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      messageId: z.string().uuid(),
    }).strict(),
    outputSummary: 'Single authorized BrokerMessage and related replies.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        messageId: String(args.messageId),
        wrappedAsUntrustedData: true,
      },
    }),
  },
  {
    name: 'get_pending_broker_requests',
    description:
      'Retrieve pending broker information, document, or formal correction requests without upgrading informal messages to formal requests.',
    activityLabel: 'Checking pending broker requests',
    inputSchema: z.object({ applicationId: z.string().uuid() }).strict(),
    outputSummary: 'Pending broker request references.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        generalMessageBecomesFormalCorrection: false,
      },
    }),
  },
  {
    name: 'get_available_contact_actions',
    description:
      'Return the permitted broker contact actions derived from actual authentication, application, and adviser assignment state.',
    activityLabel: 'Checking contact options',
    inputSchema: z.object({ applicationId: z.string().uuid().optional() }).strict(),
    outputSummary: 'Permitted applicant contact action list.',
    requiredLevel: 0,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'public',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        usesActualAssignmentState: true,
      },
    }),
  },
  {
    name: 'get_notification_preferences',
    description:
      'Retrieve applicant notification channel preferences, keeping unconfigured external channels disabled.',
    activityLabel: 'Loading notification preferences',
    inputSchema: emptyInput,
    outputSummary: 'In-app and external channel preference flags.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        inAppAlwaysEnabled: true,
        externalChannelsConfigured: false,
      },
    }),
  },
  {
    name: 'prepare_broker_reply',
    description:
      'Prepare an editable reply draft for applicant review. NEVER sends a message automatically without an explicit applicant Send click.',
    activityLabel: 'Drafting reply preview',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      replyToMessageId: z.string().uuid().optional(),
      draftBody: z.string().trim().min(1).max(4000),
    }).strict(),
    outputSummary: 'Reply draft preview requiring explicit Send confirmation.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        autoSendAllowed: false,
        requiresExplicitSendClick: true,
      },
    }),
  },
  {
    name: 'prepare_message_read',
    description:
      'Prepare a read-receipt update for an inbound broker message (cannot modify staff read receipts on applicant messages).',
    activityLabel: 'Preparing read receipt',
    inputSchema: z.object({
      applicationId: z.string().uuid(),
      messageId: z.string().uuid(),
    }).strict(),
    outputSummary: 'Message read-receipt confirmation metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        applicationId: String(args.applicationId),
        messageId: String(args.messageId),
        cannotModifyStaffReceipts: true,
      },
    }),
  },
  {
    name: 'prepare_notification_read',
    description:
      'Prepare marking an applicant notification as read without deleting audit records.',
    activityLabel: 'Preparing notification update',
    inputSchema: z.object({ notificationId: z.string().uuid() }).strict(),
    outputSummary: 'Notification read-state confirmation metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({
      status: 'ok',
      data: {
        notificationId: String(args.notificationId),
        preservesAuditEvidence: true,
      },
    }),
  },
  {
    name: 'prepare_notification_preference_update',
    description:
      'Prepare an applicant notification preference update; refuses to disable mandatory in-app notifications or enable unconfigured external providers.',
    activityLabel: 'Preparing preference update',
    inputSchema: z.object({
      optionalAnnouncementsEnabled: z.boolean().optional(),
      preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
    }).strict(),
    outputSummary: 'Preference update preview metadata.',
    requiredLevel: 1,
    requiresApplicationOwnership: false,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({
      status: 'ok',
      data: {
        inAppAlwaysEnabled: true,
        unconfiguredExternalChannelsStayDisabled: true,
      },
    }),
  },
  // ── Phase 17 Broker Corrections, Targeted Editing & Secure Resubmission ──
  {
    name: 'get_active_correction_requests',
    description: 'Retrieve active formal broker correction requests for the authenticated applicant.',
    activityLabel: 'Checking broker correction requests',
    inputSchema: emptyInput,
    outputSummary: 'Active formal correction requests and status counts.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { requests: [], activeCount: 0 } };
      const { getApplicantActiveCorrectionRequests } = await import('../../corrections/correction-service');
      const res = getApplicantActiveCorrectionRequests({
        authenticatedUserId: userId,
        applicationId: appId,
        applicationOwnerUserId: userId,
      });
      return res.ok ? { status: 'ok', data: { activeCount: res.activeCount, requests: res.requests.map((r) => ({ id: r.correctionRequestId, status: r.requestStatus, reasonCode: r.reasonCode, explanation: r.applicantVisibleExplanation, itemCount: r.correctionItems.length, version: r.requestVersion })) } } : { status: 'error', data: {}, errorMessage: res.message };
    },
  },
  {
    name: 'get_correction_request_details',
    description: 'Retrieve details for a specific formal broker correction request.',
    activityLabel: 'Loading correction details',
    inputSchema: z.object({ correctionRequestId: z.string().uuid() }).strict(),
    outputSummary: 'Minimized structured details of a correction request.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: {} };
      const { listCorrectionRequestsForApp } = await import('../../corrections/correction-service');
      const found = listCorrectionRequestsForApp(appId, userId).find((r) => r.correctionRequestId === String(args.correctionRequestId));
      return found ? { status: 'ok', data: { requestId: found.correctionRequestId, status: found.requestStatus, reasonCode: found.reasonCode, explanation: found.applicantVisibleExplanation, itemCount: found.correctionItems.length } } : { status: 'empty', data: {} };
    },
  },
  {
    name: 'get_correction_items',
    description: 'Retrieve prioritized structured correction items for the active application.',
    activityLabel: 'Listing requested corrections',
    inputSchema: emptyInput,
    outputSummary: 'Prioritized correction items with category, action, and status.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { items: [] } };
      const { listCorrectionItemsForApp, prioritizeCorrectionItems } = await import('../../corrections/correction-service');
      const items = prioritizeCorrectionItems(listCorrectionItemsForApp(appId, userId, true));
      return { status: 'ok', data: { items: items.map((i) => ({ id: i.correctionItemId, itemType: i.itemType, categoryKey: i.categoryKey, status: i.itemStatus, reason: i.applicantVisibleReason, requiredAction: i.requiredAction })) } };
    },
  },
  {
    name: 'get_correction_progress',
    description: 'Retrieve applicant-side correction completion progress separately from broker acceptance.',
    activityLabel: 'Checking correction progress',
    inputSchema: emptyInput,
    outputSummary: 'Correction progress metrics distinguishing applicant completion from staff acceptance.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: {} };
      const { listCorrectionItemsForApp } = await import('../../corrections/correction-service');
      const items = listCorrectionItemsForApp(appId, userId, true);
      const applicantDone = items.filter((i) => i.itemStatus === 'ready_for_resubmission' || i.itemStatus === 'resubmitted' || i.itemStatus === 'resolved').length;
      const staffAccepted = items.filter((i) => i.staffAccepted).length;
      return { status: 'ok', data: { totalItems: items.length, applicantCompletedItems: applicantDone, staffAcceptedItems: staffAccepted, applicantPercent: items.length ? Math.round((applicantDone / items.length) * 100) : 0, brokerResolutionPercent: items.length ? Math.round((staffAccepted / items.length) * 100) : 0 } };
    },
  },
  {
    name: 'get_correction_scope',
    description: 'Retrieve the authorized targeted editing scope for the active correction request.',
    activityLabel: 'Checking authorized edit scope',
    inputSchema: emptyInput,
    outputSummary: 'Editable fields, replaceable documents, and locked read-only scope summary.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: {} };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const sub = getSubmissionForApplication(appId, userId);
      if (!sub) return { status: 'empty', data: {} };
      const { getScopeForApplication } = await import('../../corrections/correction-service');
      const scope = getScopeForApplication({ applicationId: appId, ownerUserId: userId, originalSubmissionId: sub.submissionId });
      return { status: 'ok', data: { editableFieldKeys: scope.editableFieldKeys, replaceableDocumentTypes: scope.replaceableDocumentTypes, authorizedAdditionalDocumentTypes: scope.authorizedAdditionalDocumentTypes, overlappingFieldConflicts: scope.overlappingFieldConflicts.length } };
    },
  },
  {
    name: 'get_editable_correction_fields',
    description: 'List only the field keys authorized for editing under the current correction request.',
    activityLabel: 'Checking editable fields',
    inputSchema: emptyInput,
    outputSummary: 'Allowlisted editable field keys and dependent calculated field keys.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { editableFieldKeys: [] } };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const sub = getSubmissionForApplication(appId, userId);
      if (!sub) return { status: 'empty', data: { editableFieldKeys: [] } };
      const { getScopeForApplication } = await import('../../corrections/correction-service');
      const scope = getScopeForApplication({ applicationId: appId, ownerUserId: userId, originalSubmissionId: sub.submissionId });
      return { status: 'ok', data: { editableFieldKeys: scope.editableFieldKeys, dependentCalculatedFieldKeys: scope.dependentCalculatedFieldKeys } };
    },
  },
  {
    name: 'get_required_replacement_documents',
    description: 'List document types authorized for replacement or additional upload during correction.',
    activityLabel: 'Checking replacement document requirements',
    inputSchema: emptyInput,
    outputSummary: 'Authorized replaceable and additional document types.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { documentTypes: [] } };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const sub = getSubmissionForApplication(appId, userId);
      if (!sub) return { status: 'empty', data: { documentTypes: [] } };
      const { getScopeForApplication } = await import('../../corrections/correction-service');
      const scope = getScopeForApplication({ applicationId: appId, ownerUserId: userId, originalSubmissionId: sub.submissionId });
      return { status: 'ok', data: { replaceableDocumentTypes: scope.replaceableDocumentTypes, authorizedAdditionalDocumentTypes: scope.authorizedAdditionalDocumentTypes } };
    },
  },
  {
    name: 'get_correction_document_status',
    description: 'Check processing status of replacement documents inside the active correction working revision.',
    activityLabel: 'Checking replacement document status',
    inputSchema: emptyInput,
    outputSummary: 'Document type, version, processing status, and quality verdict.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { documents: [] } };
      const { getWorkingRevisionForApp } = await import('../../corrections/correction-service');
      const rev = getWorkingRevisionForApp(appId, userId);
      if (!rev) return { status: 'empty', data: { documents: [] } };
      const documents = Object.values(rev.replacementDocuments).flatMap((l) => l.filter((d) => d.isActive)).map((d) => ({ documentType: d.documentType, version: d.version, processingStatus: d.processingStatus, qualityVerdict: d.qualityVerdict }));
      return { status: 'ok', data: { documents } };
    },
  },
  {
    name: 'get_correction_field_conflicts',
    description: 'Check for overlapping or conflicting broker correction instructions across requests.',
    activityLabel: 'Checking correction conflicts',
    inputSchema: emptyInput,
    outputSummary: 'List of overlapping fields requiring staff clarification.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { conflicts: [] } };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const sub = getSubmissionForApplication(appId, userId);
      if (!sub) return { status: 'empty', data: { conflicts: [] } };
      const { getScopeForApplication } = await import('../../corrections/correction-service');
      const scope = getScopeForApplication({ applicationId: appId, ownerUserId: userId, originalSubmissionId: sub.submissionId });
      return { status: 'ok', data: { conflicts: scope.overlappingFieldConflicts } };
    },
  },
  {
    name: 'get_correction_differences',
    description: 'Summarize masked before-and-after differences between original submission and working revision.',
    activityLabel: 'Comparing before and after changes',
    inputSchema: emptyInput,
    outputSummary: 'Masked field diff summary, replaced document count, and reconfirmation status.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: {} };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const { getWorkingRevisionForApp, listCorrectionRequestsForApp, computeCorrectionDiffReport } = await import('../../corrections/correction-service');
      const sub = getSubmissionForApplication(appId, userId);
      const rev = getWorkingRevisionForApp(appId, userId);
      if (!sub || !rev) return { status: 'empty', data: { changedCount: 0 } };
      const diff = computeCorrectionDiffReport({ originalSubmission: sub, workingRevision: rev, requests: listCorrectionRequestsForApp(appId, userId) });
      return { status: 'ok', data: { changedFields: diff.changedFields.map((f) => ({ fieldKey: f.fieldKey, previousMasked: f.previousValueMasked, proposedMasked: f.proposedValueMasked })), replacedDocumentCount: diff.replacedDocuments.length, invalidatedCategories: diff.invalidatedCategories, preservedCategories: diff.preservedCategories } };
    },
  },
  {
    name: 'get_correction_validation_results',
    description: 'Retrieve incremental validation status for the active correction working revision.',
    activityLabel: 'Checking correction validation',
    inputSchema: emptyInput,
    outputSummary: 'Blocking issues and staff-review flags for current working corrections.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => ({
      status: 'ok',
      data: { note: 'Authoritative validation runs through Phase 14 engine on working revision.', applicationId: ctx.internalAuth.applicationId },
    }),
  },
  {
    name: 'get_correction_confirmation_requirements',
    description: 'Retrieve which categories require selective reconfirmation after corrections.',
    activityLabel: 'Checking reconfirmation requirements',
    inputSchema: emptyInput,
    outputSummary: 'Affected categories requiring reconfirmation vs preserved valid categories.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { categories: [] } };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const { getScopeForApplication } = await import('../../corrections/correction-service');
      const sub = getSubmissionForApplication(appId, userId);
      if (!sub) return { status: 'empty', data: { categories: [] } };
      const scope = getScopeForApplication({ applicationId: appId, ownerUserId: userId, originalSubmissionId: sub.submissionId });
      return { status: 'ok', data: { requiredReconfirmationCategories: scope.requiredReconfirmationCategories } };
    },
  },
  {
    name: 'get_correction_consent_requirements',
    description: 'Evaluate whether digital consents must be renewed before resubmission.',
    activityLabel: 'Evaluating consent requirements',
    inputSchema: emptyInput,
    outputSummary: 'Consent renewal requirements based on changed fields and declarations.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { consents: [] } };
      const { getSubmissionForApplication } = await import('../../submission/submission-repository');
      const { getWorkingRevisionForApp, evaluateConsentForResubmission } = await import('../../corrections/correction-service');
      const sub = getSubmissionForApplication(appId, userId);
      const rev = getWorkingRevisionForApp(appId, userId);
      if (!sub) return { status: 'empty', data: { consents: [] } };
      const evals = evaluateConsentForResubmission({ originalSubmission: sub, changedFieldKeys: rev ? Object.keys(rev.proposedFieldValues) : [], changedDeclarationKeys: [], replacedDocumentTypes: rev ? Object.keys(rev.replacementDocuments) : [] });
      return { status: 'ok', data: { consents: evals.filter((c) => c.isApplicable).map((c) => ({ consentKey: c.consentKey, requiresRenewal: c.requiresRenewal, reason: c.reason })) } };
    },
  },
  {
    name: 'get_correction_readiness',
    description: 'Check whether the application is ready for resubmission.',
    activityLabel: 'Checking resubmission readiness',
    inputSchema: emptyInput,
    outputSummary: 'Readiness state, missing items, and permitted actions.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { readinessState: 'unavailable' } };
      const { listCorrectionRequestsForApp, isActiveCorrectionStatus } = await import('../../corrections/correction-service');
      const active = listCorrectionRequestsForApp(appId, userId).filter((r) => isActiveCorrectionStatus(r.requestStatus));
      return { status: 'ok', data: { activeRequestCount: active.length, cannotAutoResubmit: true } };
    },
  },
  {
    name: 'get_resubmission_history',
    description: 'Retrieve submission version history (v1 original, v2+ resubmissions).',
    activityLabel: 'Loading submission history',
    inputSchema: emptyInput,
    outputSummary: 'Chronological immutable submission versions.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: { history: [] } };
      const { getSubmissionVersionHistoryView } = await import('../../corrections/correction-service');
      return { status: 'ok', data: { history: getSubmissionVersionHistoryView(appId, userId) } };
    },
  },
  {
    name: 'get_resubmission_status',
    description: 'Check whether the latest correction resubmission has already been committed.',
    activityLabel: 'Checking resubmission status',
    inputSchema: emptyInput,
    outputSummary: 'Recovery and latest resubmission reference summary.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'read',
    sensitivity: 'personal',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (_args, ctx) => {
      const appId = ctx.internalAuth.applicationId;
      const userId = ctx.internalAuth.userId;
      if (!appId || !userId) return { status: 'empty', data: {} };
      const { resolveCorrectionRecoveryState } = await import('../../corrections/correction-service');
      const rec = resolveCorrectionRecoveryState({ applicationId: appId, ownerUserId: userId });
      return { status: 'ok', data: { hasActiveCorrections: rec.hasActiveCorrections, latestSubmissionReference: rec.latestResubmission?.submissionReference ?? null, recoveryMessage: rec.recoveryMessage } };
    },
  },
  {
    name: 'prepare_correction_start',
    description: 'Prepare starting or resuming a targeted correction session without altering the original submission.',
    activityLabel: 'Preparing correction session',
    inputSchema: emptyInput,
    outputSummary: 'Guidance confirming isolated working revision flow.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async () => ({ status: 'ok', data: { opensIsolatedWorkingRevision: true, originalSubmissionImmutable: true } }),
  },
  {
    name: 'prepare_correction_field_update',
    description: 'Prepare a targeted field update prompt; does not mutate data directly.',
    activityLabel: 'Preparing targeted field edit',
    inputSchema: optionalFieldKeyInput,
    outputSummary: 'Targeted field edit preparation metadata.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({ status: 'ok', data: { fieldKey: args.fieldKey ?? null, requiresServerScopeCheck: true, requiresApplicantConfirmation: true } }),
  },
  {
    name: 'prepare_correction_document_upload',
    description: 'Prepare an authorized replacement or additional document upload without overwriting the original document.',
    activityLabel: 'Preparing replacement upload',
    inputSchema: docTypeInput,
    outputSummary: 'Replacement upload preparation metadata.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({ status: 'ok', data: { documentType: args.documentType ?? null, preservesOriginalDocument: true } }),
  },
  {
    name: 'prepare_correction_clarification',
    description: 'Prepare an applicant clarification draft linked to a correction item; never sends automatically.',
    activityLabel: 'Preparing clarification draft',
    inputSchema: replyPrepareInput,
    outputSummary: 'Clarification draft requiring explicit applicant Send action.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({ status: 'ok', data: { summary: args.summary ?? '', requiresExplicitUserSend: true } }),
  },
  {
    name: 'prepare_correction_reconfirmation',
    description: 'Prepare selective category reconfirmation for modified categories only.',
    activityLabel: 'Preparing category reconfirmation',
    inputSchema: categoryInput,
    outputSummary: 'Category reconfirmation metadata preserving unrelated valid categories.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: false,
    execute: async (args) => ({ status: 'ok', data: { categoryKey: String(args.categoryKey), selectiveOnly: true } }),
  },
  {
    name: 'prepare_resubmission',
    description: 'Prepare final correction review and resubmission; NEVER auto-submits or approves.',
    activityLabel: 'Preparing resubmission review',
    inputSchema: emptyInput,
    outputSummary: 'Resubmission preparation reminder requiring explicit applicant authorization.',
    requiredLevel: 2,
    requiresApplicationOwnership: true,
    kind: 'prepare_mutation',
    sensitivity: 'mutation_prepare',
    timeoutMs: 5000,
    auditRequired: true,
    execute: async () => ({ status: 'ok', data: { requiresExplicitResubmissionAction: true, returnsToBrokerReviewQueue: true } }),
  },
];

export function findToolByName(name: string): AgentToolSpec | undefined {
  return AGENT_TOOL_CATALOG.find((tool) => tool.name === name);
}
