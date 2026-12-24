import type { SupabaseClient, User } from '@supabase/supabase-js';
import { maskPhoneNumber } from '../../src/lib/phone/normalization';
import { loadOrInitializeApplicantProfile } from '../auth/profile-service';
import {
  initializeApplicationIdempotent,
  loadCurrentApplicationAggregate,
} from './application-repository';
import { findAffectedCategoriesForChange } from './requirement-resolver';
import { evaluateStatusTransition } from './transition-policy';
import { evaluateRegistrationWorkflow } from './workflow-engine';
import { emitWorkflowEvent } from './workflow-events';
import type {
  RegistrationWorkflowSnapshot,
  WorkflowInputState,
} from './types';

export interface WorkflowServiceGates {
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
  extractionPipelineEnabled?: boolean;
  adaptiveFormsEnabled?: boolean;
  finalSubmissionEnabled?: boolean;
  securityAuditVerified?: boolean;
}

/**
 * Reusable authoritative RegistrationWorkflowService.
 * Coordinates authentication, mobile verification, idempotent application creation,
 * existing application restoration, deterministic evaluation, and audit events.
 */
export class RegistrationWorkflowService {
  constructor(
    private readonly supabase: SupabaseClient | null,
    private readonly gates: WorkflowServiceGates,
  ) {}

  private buildFeatureGates(): WorkflowInputState['featureGates'] {
    return {
      liveOnboardingEnabled: this.gates.liveOnboardingEnabled,
      documentUploadsEnabled: this.gates.documentUploadsEnabled,
      // Phase 11 (OCR), Phase 12 (adaptive forms), Phase 15 (final submission) stay honestly gated
      extractionPipelineEnabled: this.gates.extractionPipelineEnabled ?? false,
      adaptiveFormsEnabled: this.gates.adaptiveFormsEnabled ?? false,
      finalSubmissionEnabled: this.gates.finalSubmissionEnabled ?? false,
      securityAuditVerified: this.gates.securityAuditVerified ?? false,
    };
  }

  async evaluateCurrentWorkflowForUser(
    authUser: User | null,
    explicitApplicationId?: string,
  ): Promise<{
    status: 'ok' | 'not_found' | 'schema_pending' | 'unavailable';
    snapshot: RegistrationWorkflowSnapshot;
    message?: string;
  }> {
    if (!authUser || !this.supabase) {
      const snapshot = evaluateRegistrationWorkflow({
        isAuthenticated: false,
        userId: null,
        phoneVerified: false,
        maskedPhoneNumber: null,
        emailAvailable: false,
        application: null,
        multipleApplicationsCount: 0,
        answers: {},
        documents: [],
        extractedFields: [],
        categoryConfirmations: [],
        complianceAnsweredKeys: [],
        acceptedConsentKeys: [],
        brokerCorrections: [],
        hasAssignedAdviser: false,
        featureGates: this.buildFeatureGates(),
      });
      return {
        status: authUser ? 'unavailable' : 'ok',
        snapshot,
      };
    }

    const [{ profile }, aggregate] = await Promise.all([
      loadOrInitializeApplicantProfile(this.supabase, authUser),
      loadCurrentApplicationAggregate(this.supabase, authUser.id, explicitApplicationId),
    ]);

    const input: WorkflowInputState = {
      isAuthenticated: true,
      userId: authUser.id,
      phoneVerified: profile.phoneVerified,
      phoneVerificationRequired: false,
      maskedPhoneNumber: profile.phoneNumber ? maskPhoneNumber(profile.phoneNumber) : null,
      emailAvailable: Boolean(authUser.email),
      application: aggregate.data?.application ?? null,
      multipleApplicationsCount: aggregate.multipleApplicationsCount,
      answers: aggregate.data?.answers ?? {},
      documents: aggregate.data?.documents ?? [],
      extractedFields: aggregate.data?.extractedFields ?? [],
      categoryConfirmations: aggregate.data?.categoryConfirmations ?? [],
      complianceAnsweredKeys: aggregate.data?.complianceAnsweredKeys ?? [],
      acceptedConsentKeys: aggregate.data?.acceptedConsentKeys ?? [],
      brokerCorrections: aggregate.data?.brokerCorrections ?? [],
      hasAssignedAdviser: aggregate.data?.hasAssignedAdviser ?? false,
      featureGates: this.buildFeatureGates(),
    };

    const snapshot = evaluateRegistrationWorkflow(input);
    return {
      status: aggregate.status,
      snapshot,
      message: aggregate.message,
    };
  }

  async initializeApplicationForUser(params: {
    authUser: User;
    idempotencyKey?: string;
  }): Promise<{
    status: 'created' | 'resumed_existing' | 'phone_verification_required' | 'schema_pending' | 'unavailable';
    snapshot: RegistrationWorkflowSnapshot;
    message: string;
  }> {
    const current = await this.evaluateCurrentWorkflowForUser(params.authUser);

    if (!current.snapshot.nextAction.allowedActions.includes('start_application') && !current.snapshot.hasApplication) {
      if (current.snapshot.tasks.some((t) => t.taskType === 'verify_phone')) {
        return {
          status: 'phone_verification_required',
          snapshot: current.snapshot,
          message: 'Verify your Sri Lankan (+94) mobile number via SMS OTP before starting a CDS application.',
        };
      }
      if (!this.gates.liveOnboardingEnabled) {
        return {
          status: 'unavailable',
          snapshot: current.snapshot,
          message: 'Live application initialization is currently gated pending security verification.',
        };
      }
    }

    if (current.snapshot.hasApplication && current.snapshot.isEditableByApplicant) {
      await emitWorkflowEvent({
        supabase: this.supabase,
        eventType: 'application_resumed',
        idempotencyKey: params.idempotencyKey ?? `resume:${current.snapshot.application!.id}:${current.snapshot.application!.revision}`,
        applicationId: current.snapshot.application!.id,
        actorUserId: params.authUser.id,
        actorRole: 'applicant',
        payload: {
          stageId: current.snapshot.stageId,
          status: current.snapshot.application!.status,
        },
      });
      return {
        status: 'resumed_existing',
        snapshot: current.snapshot,
        message: 'Existing active CDS application restored without creating a duplicate.',
      };
    }

    const initResult = await initializeApplicationIdempotent({
      supabase: this.supabase,
      ownerUserId: params.authUser.id,
      idempotencyKey: params.idempotencyKey,
      liveOnboardingEnabled: this.gates.liveOnboardingEnabled,
    });

    if (initResult.status !== 'ok' || !initResult.data) {
      return {
        status: initResult.status === 'schema_pending' ? 'schema_pending' : 'unavailable',
        snapshot: current.snapshot,
        message: initResult.message ?? 'Unable to initialize application right now.',
      };
    }

    await emitWorkflowEvent({
      supabase: this.supabase,
      eventType: initResult.data.created ? 'application_initialized' : 'application_resumed',
      idempotencyKey: params.idempotencyKey ?? `${initResult.data.application.id}:init`,
      applicationId: initResult.data.application.id,
      actorUserId: params.authUser.id,
      actorRole: 'applicant',
      payload: {
        created: initResult.data.created,
        applicationStatus: initResult.data.application.status,
      },
    });

    const refreshed = await this.evaluateCurrentWorkflowForUser(params.authUser, initResult.data.application.id);
    return {
      status: initResult.data.created ? 'created' : 'resumed_existing',
      snapshot: refreshed.snapshot,
      message: initResult.data.created
        ? 'CDS application draft initialized successfully.'
        : 'Existing active CDS application restored without creating a duplicate.',
    };
  }

  async resumeApplicationForUser(params: {
    authUser: User;
    applicationId: string;
    expectedRevision?: number;
    idempotencyKey?: string;
  }): Promise<{
    status: 'ok' | 'not_found' | 'revision_conflict' | 'schema_pending' | 'unavailable';
    snapshot: RegistrationWorkflowSnapshot | null;
    message: string;
  }> {
    const result = await this.evaluateCurrentWorkflowForUser(params.authUser, params.applicationId);
    if (result.status === 'not_found') {
      return {
        status: 'not_found',
        snapshot: null,
        message: 'Application not found for this account.',
      };
    }
    if (result.status === 'schema_pending' || result.status === 'unavailable') {
      return {
        status: result.status,
        snapshot: null,
        message: result.message ?? 'Application state is currently unavailable.',
      };
    }

    if (
      params.expectedRevision !== undefined &&
      result.snapshot.application &&
      params.expectedRevision !== result.snapshot.application.revision
    ) {
      return {
        status: 'revision_conflict',
        snapshot: result.snapshot,
        message: `Expected revision ${params.expectedRevision}, current revision is ${result.snapshot.application.revision}. Refresh and retry.`,
      };
    }

    await emitWorkflowEvent({
      supabase: this.supabase,
      eventType: 'application_resumed',
      idempotencyKey:
        params.idempotencyKey ??
        `resume:${params.applicationId}:${result.snapshot.application?.revision ?? 0}`,
      applicationId: params.applicationId,
      actorUserId: params.authUser.id,
      actorRole: 'applicant',
      payload: {
        stageId: result.snapshot.stageId,
        dbStage: result.snapshot.mappedDbStage,
      },
    });

    return {
      status: 'ok',
      snapshot: result.snapshot,
      message: 'Application state restored from authoritative backend records.',
    };
  }

  evaluateTransition = evaluateStatusTransition;
  getAffectedCategoriesForChange = findAffectedCategoriesForChange;
}
