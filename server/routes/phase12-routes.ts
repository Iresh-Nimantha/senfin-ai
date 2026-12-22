import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { ExtractionRepository } from '../extraction/extraction-repository';
import { createSupabaseExpressClient } from '../supabase/server-client';
import { listApprovedBanks } from '../reconciliation/bank-reference-service';
import { listBranchesForBank } from '../reconciliation/branch-reference-service';
import { applyConflictResolution } from '../reconciliation/conflict-resolution-service';
import { runReconciliationEngine } from '../reconciliation/reconciliation-service';
import {
  collectDocumentCandidatesFromPhase11,
  getOrInitReconciliationState,
  recordConflictResolutionInState,
  saveConfirmedDefaultToState,
} from '../reconciliation/repository';
import {
  bankSearchQuerySchema,
  branchSearchQuerySchema,
  confirmDefaultsRequestSchema,
  reconcileRequestSchema,
  reconciliationUuidSchema,
  resolveConflictRequestSchema,
} from '../reconciliation/schemas';
import { isSmartDefaultProhibited } from '../reconciliation/smart-defaults-engine';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function handleAuthErr(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

function buildReconciliationForUser(params: {
  applicationId: string;
  userId: string;
  email?: string | null;
  displayName?: string | null;
  phoneNumber?: string | null;
  phoneVerified?: boolean;
  referenceDateIso?: string;
}) {
  const state = getOrInitReconciliationState(params.applicationId, params.userId);
  if (state === 'forbidden') return 'forbidden' as const;

  const docCandidates = collectDocumentCandidatesFromPhase11(
    params.applicationId,
    params.userId,
  );
  const result = runReconciliationEngine({
    applicationId: params.applicationId,
    ownerUserId: params.userId,
    applicationRevision: state.revision,
    isApplicationEditable: true,
    authenticatedAccount: {
      email: params.email ?? null,
      displayName: params.displayName ?? null,
      googleProfileName: params.displayName ?? null,
    },
    verifiedContact: {
      phoneVerified: Boolean(params.phoneVerified),
      phoneNumber: params.phoneNumber ?? null,
    },
    manualEntries: state.manualEntries,
    confirmedFields: state.confirmedFields,
    documentCandidates: docCandidates,
    existingCategorySnapshots: state.categorySnapshots,
    referenceDateIso: params.referenceDateIso,
  });

  // Preserve resolved conflict status across recomputations
  const mergedConflicts = result.conflicts.map((c) => {
    const existing = state.resolvedConflicts.get(c.conflictId);
    return existing ?? c;
  });

  const merged = {
    ...result,
    conflicts: mergedConflicts,
    summary: {
      ...result.summary,
      conflictCount: mergedConflicts.filter((c) => c.resolutionStatus === 'unresolved').length,
      blockingConflictCount: mergedConflicts.filter(
        (c) => c.resolutionStatus === 'unresolved' && c.severity === 'blocking',
      ).length,
    },
  };
  state.lastResult = merged;
  return { state, result: merged };
}

export function registerPhase12Routes(app: Express): void {
  // Public versioned bank reference directory check (honestly reports pending seed — zero fabricated codes)
  app.get('/api/reference/banks', (req: Request, res: Response) => {
    const parsed = bankSearchQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bank search query.' });
      return;
    }
    res.json(listApprovedBanks(parsed.data.q));
  });

  // Public bank-scoped branch directory check (never mixes branches across banks)
  app.get('/api/reference/banks/:id/branches', (req: Request, res: Response) => {
    const bankId = String(req.params.id ?? '').trim();
    if (!bankId || bankId.length > 80 || !/^[a-zA-Z0-9\-_]+$/.test(bankId)) {
      res.status(400).json({ error: 'Invalid bank identifier.' });
      return;
    }
    const parsed = branchSearchQuerySchema.safeParse({
      q: typeof req.query.q === 'string' ? req.query.q : undefined,
    });
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid branch search query.' });
      return;
    }
    res.json(listBranchesForBank(bankId, parsed.data.q));
  });

  // GET /api/applications/:id/reconciliation
  app.get('/api/applications/:id/reconciliation', async (req: Request, res: Response) => {
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        reconciliation: outcome.result,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load reconciliation state.');
    }
  });

  // GET /api/applications/:id/suggested-defaults
  app.get('/api/applications/:id/suggested-defaults', async (req: Request, res: Response) => {
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        revision: outcome.result.applicationRevision,
        suggestedDefaults: outcome.result.suggestedDefaults,
        bankRegistryStatus: outcome.result.summary.bankRegistryStatus,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load suggested defaults.');
    }
  });

  // GET /api/applications/:id/field-conflicts (single authoritative handler superseding Phase 11)
  app.get('/api/applications/:id/field-conflicts', async (req: Request, res: Response) => {
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        revision: outcome.result.applicationRevision,
        conflicts: outcome.result.conflicts,
        history: outcome.state.conflictHistory,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load field conflicts.');
    }
  });

  // GET /api/applications/:id/field-provenance
  app.get('/api/applications/:id/field-provenance', async (req: Request, res: Response) => {
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        revision: outcome.result.applicationRevision,
        provenance: outcome.result.provenance,
        derivedDependencies: outcome.result.derivedDependencies,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load field provenance.');
    }
  });

  // GET /api/applications/:id/collection-plan (Phase 13 handoff contract)
  app.get('/api/applications/:id/collection-plan', async (req: Request, res: Response) => {
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({
        applicationId: idCheck.data,
        collectionPlan: outcome.result.collectionPlan,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to load adaptive collection plan.');
    }
  });

  // POST /api/applications/:id/reconcile
  app.post('/api/applications/:id/reconcile', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`reconcile:${getIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many reconciliation requests.' });
      return;
    }
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = reconcileRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reconciliation request payload.' });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const state = getOrInitReconciliationState(idCheck.data, caller.user.id);
      if (state === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (
        typeof parsed.data.expectedRevision === 'number' &&
        parsed.data.expectedRevision !== state.revision
      ) {
        res.status(409).json({
          code: 'REVISION_CONFLICT',
          error: 'Application revision mismatch. Please refresh and retry.',
          currentRevision: state.revision,
        });
        return;
      }
      if (parsed.data.manualEntries) {
        state.manualEntries = {
          ...state.manualEntries,
          ...parsed.data.manualEntries,
        };
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        displayName:
          typeof caller.user.user_metadata?.full_name === 'string'
            ? caller.user.user_metadata.full_name
            : null,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
        referenceDateIso: parsed.data.referenceDateIso,
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.json({ reconciliation: outcome.result });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to run reconciliation.');
    }
  });

  // POST /api/applications/:id/confirm-defaults
  app.post('/api/applications/:id/confirm-defaults', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = confirmDefaultsRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Explicit applicant confirmation and expected revision are required.',
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const state = getOrInitReconciliationState(idCheck.data, caller.user.id);
      if (state === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      if (parsed.data.expectedRevision !== state.revision) {
        res.status(409).json({
          code: 'REVISION_CONFLICT',
          error: 'Application revision mismatch. Please refresh and review again.',
          currentRevision: state.revision,
        });
        return;
      }

      const rejectedProhibited = parsed.data.confirmations
        .filter((item) => isSmartDefaultProhibited(item.fieldKey))
        .map((item) => item.fieldKey);
      if (rejectedProhibited.length > 0) {
        res.status(400).json({
          code: 'PROHIBITED_DEFAULT_CONFIRMATION',
          error: 'Compliance, financial, tax, and consent fields cannot be confirmed via smart defaults.',
          rejectedFields: rejectedProhibited,
        });
        return;
      }

      for (const item of parsed.data.confirmations) {
        saveConfirmedDefaultToState({
          state,
          applicationId: idCheck.data,
          fieldKey: item.fieldKey,
          value: item.value,
          confirmedByUserId: caller.user.id,
        });
      }

      await repo.recordSanitizedAuditEvent({
        applicationId: idCheck.data,
        actorId: caller.user.id,
        eventType: 'smart_defaults_confirmed',
        payload: {
          confirmedFieldCount: parsed.data.confirmations.length,
          revision: state.revision,
        },
      });

      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      res.json({
        status: 'confirmed',
        revision: state.revision,
        confirmedCount: parsed.data.confirmations.length,
        reconciliation: outcome === 'forbidden' ? null : outcome.result,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to confirm smart defaults.');
    }
  });

  // POST /api/applications/:id/resolve-conflict
  app.post('/api/applications/:id/resolve-conflict', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = reconciliationUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid application identifier.' });
      return;
    }
    const parsed = resolveConflictRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid conflict resolution payload.' });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const repo = new ExtractionRepository(supabase);
      const own = await repo.verifyApplicationOwnership(caller.user.id, idCheck.data);
      if (own === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }
      const outcome = buildReconciliationForUser({
        applicationId: idCheck.data,
        userId: caller.user.id,
        email: caller.user.email,
        phoneNumber: caller.user.phone ?? null,
        phoneVerified: Boolean(caller.user.phone_confirmed_at),
      });
      if (outcome === 'forbidden') {
        res.status(403).json({ error: 'Access denied.' });
        return;
      }

      const conflict = outcome.result.conflicts.find(
        (c) => c.conflictId === parsed.data.conflictId,
      );
      if (!conflict) {
        res.status(404).json({ error: 'Conflict record not found.' });
        return;
      }

      const fieldState = outcome.result.fields.find((f) => f.fieldKey === conflict.fieldKey);
      const resolved = applyConflictResolution({
        conflict,
        candidates: fieldState?.candidates ?? [],
        action: parsed.data.resolutionAction,
        expectedRevision: parsed.data.expectedRevision,
        currentRevision: outcome.state.revision,
        actorUserId: caller.user.id,
        actorRole: 'applicant',
        selectedCandidateId: parsed.data.selectedCandidateId,
        correctedValue: parsed.data.correctedValue,
        reason: parsed.data.reason,
      });

      if (!resolved.ok) {
        res.status(resolved.code === 'REVISION_CONFLICT' ? 409 : 400).json({
          code: resolved.code,
          error: resolved.message,
        });
        return;
      }

      recordConflictResolutionInState({
        state: outcome.state,
        applicationId: idCheck.data,
        updatedConflict: resolved.updatedConflict,
        historyEntry: resolved.historyEntry,
        confirmedValueToSave: resolved.confirmedValueToSave,
        actorUserId: caller.user.id,
      });

      await repo.recordSanitizedAuditEvent({
        applicationId: idCheck.data,
        actorId: caller.user.id,
        eventType: 'field_conflict_resolved',
        payload: {
          conflictId: conflict.conflictId,
          fieldKey: conflict.fieldKey,
          action: parsed.data.resolutionAction,
          newStatus: resolved.updatedConflict.resolutionStatus,
          revision: outcome.state.revision,
        },
      });

      res.json({
        status: 'updated',
        conflict: resolved.updatedConflict,
        historyEntry: resolved.historyEntry,
        requiresDocumentReplacement: resolved.requiresDocumentReplacement,
        requiresStaffReview: resolved.requiresStaffReview,
        revision: outcome.state.revision,
      });
    } catch (error) {
      handleAuthErr(error, res, 'Unable to resolve field conflict.');
    }
  });
}
