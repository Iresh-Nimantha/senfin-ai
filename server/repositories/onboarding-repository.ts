import type { SupabaseClient } from '@supabase/supabase-js';
import {
  isApplicationStatusEditableByApplicant,
  mapUiStageToDbStage,
} from '../../src/lib/onboarding/stage-mapping';
import type {
  ApplicationDetailsRecord,
  OnboardingApplicationRecord,
  ProfileRecord,
} from '../../src/lib/supabase/types';
import {
  applicationRevisionPatchSchema,
  type UiOnboardingStageId,
} from '../../src/lib/validation/schemas';
import {
  assertResourceOwnership,
  AuthorizationError,
} from '../auth/session';

export class RevisionConflictError extends Error {
  public readonly statusCode = 409;

  constructor(expected: number, actual: number) {
    super(`Revision conflict: expected revision ${expected}, current revision is ${actual}.`);
    this.name = 'RevisionConflictError';
  }
}

export class DatabaseUnavailableError extends Error {
  public readonly statusCode = 503;

  constructor(message = 'Live database access is disabled pending Phase 02 security verification.') {
    super(message);
    this.name = 'DatabaseUnavailableError';
  }
}

/**
 * Server-only repository enforcing caller ownership, optimistic concurrency
 * (application_details.revision), supported DB stage values, and submitted-state lock.
 */
export class ServerOnboardingRepository {
  constructor(
    private readonly client: SupabaseClient | null,
    private readonly liveWritesEnabled: boolean,
  ) {}

  async getProfileForOwner(callerUserId: string): Promise<ProfileRecord | null> {
    if (!this.client) {
      throw new DatabaseUnavailableError();
    }
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', callerUserId)
      .maybeSingle();

    if (error) {
      throw new Error(`Unable to fetch profile: ${error.message}`);
    }
    return (data as ProfileRecord | null) ?? null;
  }

  async getApplicationForOwner(
    applicationId: string,
    callerUserId: string,
  ): Promise<OnboardingApplicationRecord> {
    if (!this.client) {
      throw new DatabaseUnavailableError();
    }
    const { data, error } = await this.client
      .from('onboarding_applications')
      .select('*')
      .eq('id', applicationId)
      .single();

    if (error || !data) {
      throw new AuthorizationError('Application not found or access denied.', 404);
    }

    const record = data as OnboardingApplicationRecord;
    assertResourceOwnership(record.user_id, callerUserId);
    return record;
  }

  async patchApplicationDetailsWithRevision(
    callerUserId: string,
    rawInput: {
      applicationId: string;
      expectedRevision: number;
      uiStage: UiOnboardingStageId;
      answers: Record<string, unknown>;
    },
  ): Promise<ApplicationDetailsRecord> {
    if (!this.liveWritesEnabled) {
      throw new DatabaseUnavailableError();
    }
    if (!this.client) {
      throw new DatabaseUnavailableError();
    }

    const dbStage = mapUiStageToDbStage(rawInput.uiStage);
    const parsed = applicationRevisionPatchSchema.safeParse({
      applicationId: rawInput.applicationId,
      expectedRevision: rawInput.expectedRevision,
      dbStage,
      answers: rawInput.answers,
    });
    if (!parsed.success) {
      throw new Error(`Invalid application patch: ${parsed.error.issues[0]?.message ?? 'unknown error'}`);
    }

    const application = await this.getApplicationForOwner(parsed.data.applicationId, callerUserId);
    if (!isApplicationStatusEditableByApplicant(application.status)) {
      throw new AuthorizationError(
        `Application in status '${application.status}' is locked and cannot be modified by applicant.`,
        409,
      );
    }

    const { data: currentDetails, error: fetchError } = await this.client
      .from('application_details')
      .select('*')
      .eq('application_id', parsed.data.applicationId)
      .single();

    if (fetchError || !currentDetails) {
      throw new Error('Unable to load current application details.');
    }

    const detailsRecord = currentDetails as ApplicationDetailsRecord;
    if (detailsRecord.revision !== parsed.data.expectedRevision) {
      throw new RevisionConflictError(parsed.data.expectedRevision, detailsRecord.revision);
    }

    const nextRevision = detailsRecord.revision + 1;
    const { data: updated, error: updateError } = await this.client
      .from('application_details')
      .update({
        answers: { ...detailsRecord.answers, ...parsed.data.answers },
        revision: nextRevision,
      })
      .eq('application_id', parsed.data.applicationId)
      .eq('revision', parsed.data.expectedRevision)
      .select('*')
      .single();

    if (updateError || !updated) {
      throw new RevisionConflictError(parsed.data.expectedRevision, nextRevision);
    }

    return updated as ApplicationDetailsRecord;
  }
}
