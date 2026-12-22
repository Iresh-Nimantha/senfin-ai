import crypto from 'node:crypto';
import { computeRetryBackoffMs } from '../documents/job-signer';
import { buildExtractionIdempotencyKey } from '../../src/lib/documents/extraction';
import { classifyExtractionError } from './extraction-policy';
import {
  ExtractionRepository,
  findActiveJobByIdempotencyKey,
  getJobInMemory,
  listAllJobsInMemory,
  saveJobInMemory,
} from './extraction-repository';
import {
  EXTRACTION_PIPELINE_VERSION,
  type ExtractionJobLogicalState,
  type ExtractionJobRecord,
  type ExtractionMilestone,
} from './types';

const DEFAULT_LEASE_MS = 90_000;
const DEFAULT_MAX_ATTEMPTS = 3;

export function mapLogicalJobStateToDbStatus(
  state: ExtractionJobLogicalState,
): ExtractionJobRecord['dbStatus'] {
  switch (state) {
    case 'queued':
      return 'queued';
    case 'claimed':
    case 'running':
      return 'processing';
    case 'completed':
    case 'needs_review':
      return 'completed';
    case 'failed_retryable':
    case 'failed_terminal':
    case 'cancelled':
    default:
      return 'failed';
  }
}

export class ExtractionJobService {
  constructor(private readonly repo: ExtractionRepository) {}

  async enqueueJob(params: {
    applicationId: string;
    documentId: string;
    documentVersion: number;
    ownerUserId: string;
    provider?: string;
  }): Promise<{ job: ExtractionJobRecord; duplicate: boolean }> {
    const idempotencyKey = buildExtractionIdempotencyKey(
      params.documentId,
      params.documentVersion,
      'ocr',
      EXTRACTION_PIPELINE_VERSION,
    );

    const existing = findActiveJobByIdempotencyKey(idempotencyKey);
    if (existing) {
      return { job: existing, duplicate: true };
    }

    const now = new Date().toISOString();
    const job: ExtractionJobRecord = {
      jobId: crypto.randomUUID(),
      applicationId: params.applicationId,
      documentId: params.documentId,
      documentVersion: params.documentVersion,
      ownerUserId: params.ownerUserId,
      idempotencyKey,
      logicalState: 'queued',
      dbStatus: 'queued',
      milestone: 'document_received',
      attempt: 0,
      maxAttempts: DEFAULT_MAX_ATTEMPTS,
      leaseOwner: null,
      leaseExpiresAt: null,
      provider: params.provider ?? 'hybrid_phase11',
      extractionMethodsUsed: [],
      externalAiUsed: false,
      errorCode: null,
      errorMessage: null,
      retryable: true,
      nextRetryAt: null,
      processingDurationMs: null,
      warnings: [],
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    };

    await this.repo.persistJob(job);
    return { job, duplicate: false };
  }

  /**
   * Atomically claims a queued or retryable job with a bounded worker lease.
   * Prevents two workers from processing the same job simultaneously.
   */
  async claimJob(params: {
    jobId: string;
    workerId: string;
    activeDocumentVersion: number;
  }): Promise<{ ok: true; job: ExtractionJobRecord } | { ok: false; code: string; message: string }> {
    const job = getJobInMemory(params.jobId);
    if (!job) {
      return { ok: false, code: 'NOT_FOUND', message: 'Extraction job not found.' };
    }
    if (job.documentVersion !== params.activeDocumentVersion) {
      job.logicalState = 'cancelled';
      job.dbStatus = 'failed';
      job.errorCode = 'SUPERSEDED_VERSION';
      job.errorMessage = 'Document was replaced by a newer version.';
      job.retryable = false;
      job.updatedAt = new Date().toISOString();
      await this.repo.persistJob(job);
      return { ok: false, code: 'SUPERSEDED_VERSION', message: 'Superseded document versions are never processed.' };
    }
    if (job.logicalState === 'completed' || job.logicalState === 'needs_review') {
      return { ok: false, code: 'ALREADY_COMPLETED', message: 'Extraction job is already complete.' };
    }
    if (job.logicalState === 'cancelled' || job.logicalState === 'failed_terminal') {
      return { ok: false, code: 'TERMINAL_STATE', message: 'Job cannot be claimed in its current terminal state.' };
    }

    const nowMs = Date.now();
    const leaseExpired =
      !job.leaseExpiresAt || Date.parse(job.leaseExpiresAt) <= nowMs;
    if ((job.logicalState === 'claimed' || job.logicalState === 'running') && !leaseExpired) {
      return { ok: false, code: 'ALREADY_CLAIMED', message: 'Extraction job is actively leased by another worker.' };
    }

    if (job.attempt >= job.maxAttempts) {
      job.logicalState = 'failed_terminal';
      job.dbStatus = 'failed';
      job.retryable = false;
      job.errorCode = 'RETRY_LIMIT_EXCEEDED';
      job.errorMessage = 'Maximum extraction retry attempts reached.';
      job.updatedAt = new Date().toISOString();
      await this.repo.persistJob(job);
      return { ok: false, code: 'RETRY_LIMIT_EXCEEDED', message: job.errorMessage };
    }

    // Best-effort RPC claim if DB is connected
    await this.repo.tryClaimJobInDb(job.jobId, params.workerId);

    const updated: ExtractionJobRecord = {
      ...job,
      logicalState: 'claimed',
      dbStatus: 'processing',
      attempt: job.attempt + 1,
      leaseOwner: params.workerId,
      leaseExpiresAt: new Date(nowMs + DEFAULT_LEASE_MS).toISOString(),
      updatedAt: new Date(nowMs).toISOString(),
    };
    await this.repo.persistJob(updated);
    return { ok: true, job: updated };
  }

  async updateMilestone(jobId: string, milestone: ExtractionMilestone): Promise<void> {
    const job = getJobInMemory(jobId);
    if (!job) return;
    job.logicalState = 'running';
    job.dbStatus = 'processing';
    job.milestone = milestone;
    job.updatedAt = new Date().toISOString();
    saveJobInMemory(job);
  }

  async completeJob(params: {
    jobId: string;
    needsReview: boolean;
    durationMs: number;
    methodsUsed: ExtractionJobRecord['extractionMethodsUsed'];
    externalAiUsed: boolean;
    warnings: string[];
  }): Promise<ExtractionJobRecord | null> {
    const job = getJobInMemory(params.jobId);
    if (!job) return null;
    const now = new Date().toISOString();
    const state: ExtractionJobLogicalState = params.needsReview ? 'needs_review' : 'completed';
    const updated: ExtractionJobRecord = {
      ...job,
      logicalState: state,
      dbStatus: mapLogicalJobStateToDbStatus(state),
      milestone: params.needsReview ? 'needs_review' : 'completed',
      leaseOwner: null,
      leaseExpiresAt: null,
      extractionMethodsUsed: params.methodsUsed,
      externalAiUsed: params.externalAiUsed,
      processingDurationMs: params.durationMs,
      warnings: params.warnings,
      errorCode: null,
      errorMessage: null,
      updatedAt: now,
      completedAt: now,
    };
    await this.repo.persistJob(updated);
    await this.repo.tryFinishJobInDb({ jobId: updated.jobId, status: 'completed' });
    return updated;
  }

  async failJob(jobId: string, error: unknown): Promise<ExtractionJobRecord | null> {
    const job = getJobInMemory(jobId);
    if (!job) return null;
    const classified = classifyExtractionError(error);
    const canRetry = classified.retryable && job.attempt < job.maxAttempts;
    const state: ExtractionJobLogicalState = canRetry ? 'failed_retryable' : 'failed_terminal';
    const nowMs = Date.now();
    const updated: ExtractionJobRecord = {
      ...job,
      logicalState: state,
      dbStatus: mapLogicalJobStateToDbStatus(state),
      milestone: 'failed',
      leaseOwner: null,
      leaseExpiresAt: null,
      errorCode: classified.code,
      errorMessage: classified.userMessage,
      retryable: canRetry,
      nextRetryAt: canRetry
        ? new Date(nowMs + computeRetryBackoffMs(job.attempt)).toISOString()
        : null,
      updatedAt: new Date(nowMs).toISOString(),
    };
    await this.repo.persistJob(updated);
    await this.repo.tryFinishJobInDb({
      jobId: updated.jobId,
      status: 'failed',
      errorMessage: updated.errorMessage,
    });
    return updated;
  }

  async cancelJob(jobId: string, reason = 'Cancelled by user or superseded.'): Promise<boolean> {
    const job = getJobInMemory(jobId);
    if (!job) return false;
    job.logicalState = 'cancelled';
    job.dbStatus = 'failed';
    job.leaseOwner = null;
    job.leaseExpiresAt = null;
    job.retryable = false;
    job.errorCode = 'CANCELLED';
    job.errorMessage = reason;
    job.updatedAt = new Date().toISOString();
    await this.repo.persistJob(job);
    return true;
  }

  /**
   * Requeues jobs whose worker leases expired unexpectedly (e.g., process restart / timeout).
   */
  async recoverStaleJobs(nowMs = Date.now()): Promise<number> {
    let recovered = 0;
    for (const job of listAllJobsInMemory()) {
      if (
        (job.logicalState === 'claimed' || job.logicalState === 'running') &&
        job.leaseExpiresAt &&
        Date.parse(job.leaseExpiresAt) <= nowMs
      ) {
        if (job.attempt < job.maxAttempts) {
          job.logicalState = 'failed_retryable';
          job.dbStatus = 'queued';
          job.leaseOwner = null;
          job.leaseExpiresAt = null;
          job.errorCode = 'WORKER_LEASE_EXPIRED';
          job.errorMessage = 'Worker lease expired; job queued for safe recovery.';
          job.retryable = true;
          job.updatedAt = new Date(nowMs).toISOString();
          await this.repo.persistJob(job);
          recovered += 1;
        } else {
          job.logicalState = 'failed_terminal';
          job.dbStatus = 'failed';
          job.leaseOwner = null;
          job.leaseExpiresAt = null;
          job.retryable = false;
          job.updatedAt = new Date(nowMs).toISOString();
          await this.repo.persistJob(job);
        }
      }
    }
    return recovered;
  }
}
