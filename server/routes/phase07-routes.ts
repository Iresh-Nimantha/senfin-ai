import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getServerConfig } from '../config/env';
import {
  createUserConversation,
  getConversationMessages,
  getUserConversationById,
  listUserConversations,
  softDeleteUserConversation,
  updateUserConversation,
} from '../memory/conversation-repository';
import {
  clearAllOptionalMemories,
  deleteUserMemoryItemById,
  listUserMemoryItems,
  updateUserMemoryItemById,
} from '../memory/long-term-memory';
import {
  loadUserPreferences,
  MEMORY_PRIVACY_BOUNDARY_NOTICE,
  updateUserPreferences,
} from '../memory/memory-privacy';
import {
  clearMemorySchema,
  createConversationSchema,
  listConversationsQuerySchema,
  memoryListQuerySchema,
  patchConversationSchema,
  patchMemorySchema,
  patchPreferencesSchema,
  safeUuidSchema,
} from '../memory/schemas';
import { derivePendingTaskFromApplicantState } from '../memory/task-continuity';
import { buildApplicantContext } from '../services/applicant-context-service';
import { createSupabaseExpressClient } from '../supabase/server-client';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function handleAuthError(error: unknown, res: Response, fallbackMessage: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallbackMessage });
}

export function registerPhase07Routes(app: Express): void {
  // ── Conversations API ──
  app.get('/api/conversations', async (req: Request, res: Response) => {
    const rate = checkRateLimit(`conv_list:${getIpKey(req)}`, 60, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const parsedQuery = listConversationsQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({
        error: 'Invalid conversation list query.',
        details: parsedQuery.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await listUserConversations({
        supabase,
        userId: caller.userId,
        query: parsedQuery.data.q,
        archived: parsedQuery.data.archived,
        category: parsedQuery.data.category,
        limit: parsedQuery.data.limit,
        offset: parsedQuery.data.offset,
      });
      res.json({
        status: result.status,
        conversations: result.conversations,
        message: result.message ?? null,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to load conversations.');
    }
  });

  app.post('/api/conversations', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`conv_create:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const parsed = createConversationSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid conversation payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await createUserConversation({
        supabase,
        userId: caller.userId,
        title: parsed.data.title,
        category: parsed.data.category,
      });
      if (result.status === 'schema_pending') {
        res.status(200).json({
          status: 'schema_pending',
          conversation: null,
          message: result.message ?? 'Conversation table is pending migration deployment.',
        });
        return;
      }
      if (result.status !== 'ok') {
        res.status(500).json({ error: result.message ?? 'Unable to create conversation.' });
        return;
      }
      res.status(201).json({ status: 'ok', conversation: result.conversation });
    } catch (error) {
      handleAuthError(error, res, 'Unable to create conversation.');
    }
  });

  app.get('/api/conversations/:id', async (req: Request, res: Response) => {
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await getUserConversationById({
        supabase,
        userId: caller.userId,
        conversationId: idCheck.data,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ status: result.status, conversation: result.conversation });
    } catch (error) {
      handleAuthError(error, res, 'Unable to load conversation.');
    }
  });

  app.patch('/api/conversations/:id', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const parsed = patchConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid conversation update payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await updateUserConversation({
        supabase,
        userId: caller.userId,
        conversationId: idCheck.data,
        patch: parsed.data,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ status: result.status, conversation: result.conversation });
    } catch (error) {
      handleAuthError(error, res, 'Unable to update conversation.');
    }
  });

  app.delete('/api/conversations/:id', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await softDeleteUserConversation({
        supabase,
        userId: caller.userId,
        conversationId: idCheck.data,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ status: result.status, deleted: result.status === 'ok' });
    } catch (error) {
      handleAuthError(error, res, 'Unable to delete conversation.');
    }
  });

  app.get('/api/conversations/:id/messages', async (req: Request, res: Response) => {
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid conversation identifier.' });
      return;
    }
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50) || 50));
    const offset = Math.max(0, Number(req.query.offset ?? 0) || 0);

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await getConversationMessages({
        supabase,
        userId: caller.userId,
        conversationId: idCheck.data,
        limit,
        offset,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Conversation not found.' });
        return;
      }
      res.json({ status: result.status, messages: result.messages });
    } catch (error) {
      handleAuthError(error, res, 'Unable to load conversation messages.');
    }
  });

  // ── Memory API ──
  app.get('/api/memory', async (req: Request, res: Response) => {
    const parsedQuery = memoryListQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      res.status(400).json({ error: 'Invalid memory query.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const [memResult, prefResult] = await Promise.all([
        listUserMemoryItems({
          supabase,
          userId: caller.userId,
          category: parsedQuery.data.category,
          includeInactive: parsedQuery.data.includeInactive === 'true',
        }),
        loadUserPreferences(supabase, caller.userId),
      ]);
      res.json({
        status: memResult.status,
        items: memResult.items,
        preferences: prefResult.preferences,
        preferencesStatus: prefResult.status,
        privacyNotice: MEMORY_PRIVACY_BOUNDARY_NOTICE,
        message: memResult.message ?? null,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to load memory items.');
    }
  });

  app.patch('/api/memory/:id', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid memory item identifier.' });
      return;
    }
    const parsed = patchMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid memory update payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await updateUserMemoryItemById({
        supabase,
        userId: caller.userId,
        memoryId: idCheck.data,
        patch: parsed.data,
      });
      if (result.status === 'rejected_sensitive') {
        res.status(422).json({ error: result.message ?? 'Sensitive data is blocked from AI memory.' });
        return;
      }
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Memory item not found.' });
        return;
      }
      res.json({ status: result.status, item: result.item });
    } catch (error) {
      handleAuthError(error, res, 'Unable to update memory item.');
    }
  });

  app.delete('/api/memory/:id', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const idCheck = safeUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid memory item identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await deleteUserMemoryItemById({
        supabase,
        userId: caller.userId,
        memoryId: idCheck.data,
      });
      if (result.status === 'not_found') {
        res.status(404).json({ error: 'Memory item not found.' });
        return;
      }
      res.json({ status: result.status, deleted: result.status === 'ok' });
    } catch (error) {
      handleAuthError(error, res, 'Unable to delete memory item.');
    }
  });

  app.post('/api/memory/clear', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = clearMemorySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Explicit confirmation (confirm: true) is required to clear memory.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await clearAllOptionalMemories({
        supabase,
        userId: caller.userId,
        suppressKeys: parsed.data.suppressKeys,
      });
      res.json({
        status: result.status,
        deletedCount: result.deletedCount,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to clear memory items.');
    }
  });

  // ── Preferences API ──
  app.get('/api/preferences', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await loadUserPreferences(supabase, caller.userId);
      res.json({
        status: result.status,
        preferences: result.preferences,
        privacyNotice: MEMORY_PRIVACY_BOUNDARY_NOTICE,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to load preferences.');
    }
  });

  app.patch('/api/preferences', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = patchPreferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid preferences update payload.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const result = await updateUserPreferences(supabase, caller.userId, parsed.data);
      res.json({
        status: result.status,
        preferences: result.preferences,
        message: result.message ?? null,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to update preferences.');
    }
  });

  // ── Pending Task Continuity API ──
  app.get('/api/assistant/pending-task', async (req: Request, res: Response) => {
    const config = getServerConfig();
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const context = await buildApplicantContext(supabase, caller.user, {
        liveOnboardingEnabled: config.liveOnboardingEnabled,
        documentUploadsEnabled: config.documentUploadsEnabled,
      });
      const pendingTask = derivePendingTaskFromApplicantState(context);
      res.json({
        status: 'ok',
        pendingTask,
      });
    } catch (error) {
      handleAuthError(error, res, 'Unable to check pending task.');
    }
  });
}
