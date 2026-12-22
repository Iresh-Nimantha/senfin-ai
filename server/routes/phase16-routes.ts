import type { Express, Request, Response } from 'express';
import { checkRateLimit } from '../auth/rate-limit';
import { isTrustedMutationOrigin } from '../auth/redirect';
import { AuthorizationError, requireAuthenticatedCaller } from '../auth/session';
import { getAssignedAdviserInformation } from '../broker/adviser-information-service';
import { getAvailableBrokerContactActions } from '../broker/broker-contact-service';
import { getBrokerInformation } from '../broker/broker-information-service';
import {
  commUuidSchema,
  messageListQuerySchema,
  prepareReplyRequestSchema,
  sendMessageRequestSchema,
} from '../communication/schemas';
import {
  calculateUnreadMessageSummary,
  getAuthorizedMessageDetails,
  getAuthorizedMessagesPage,
  listBrokerEventsForApplication,
  prepareApplicantReply,
  recordMessageReadReceipt,
  sendApplicantBrokerMessage,
} from '../communication/message-service';
import { COMMUNICATION_ENGINE_VERSION } from '../communication/types';
import { getServerConfig } from '../config/env';
import { ExtractionRepository } from '../extraction/extraction-repository';
import {
  archiveNotification,
  getNotificationPreferencesForUser,
  getUnreadNotificationCount,
  listNotificationsForUser,
  markAllNotificationsRead,
  markNotificationRead,
  updateNotificationPreferencesForUser,
} from '../notifications/notification-service';
import {
  notificationListQuerySchema,
  notifUuidSchema,
  updateNotificationPreferencesSchema,
} from '../notifications/schemas';
import { createSupabaseExpressClient } from '../supabase/server-client';

function getIpKey(req: Request): string {
  return (
    String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function handleErr(error: unknown, res: Response, fallback: string): void {
  if (error instanceof AuthorizationError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  res.status(500).json({ error: fallback });
}

function callerDisplayName(caller: Awaited<ReturnType<typeof requireAuthenticatedCaller>>): string {
  return typeof caller.user.user_metadata?.full_name === 'string' &&
    caller.user.user_metadata.full_name.trim()
    ? caller.user.user_metadata.full_name.trim()
    : caller.user.email || 'Applicant';
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'private, no-store, max-age=0');
}

export function registerPhase16Routes(app: Express): void {
  // GET /api/applications/:id/messages
  app.get('/api/applications/:id/messages', async (req: Request, res: Response) => {
    const idCheck = commUuidSchema.safeParse(req.params.id);
    const queryCheck = messageListQuerySchema.safeParse(req.query);
    if (!idCheck.success || !queryCheck.success) {
      res.status(400).json({ error: 'Invalid application ID or pagination parameters.' });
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
      const pageRes = getAuthorizedMessagesPage({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        cursor: queryCheck.data.cursor,
        limit: queryCheck.data.limit,
        unreadOnly: queryCheck.data.unreadOnly,
      });
      if (!pageRes.ok) {
        res.status(403).json({ error: pageRes.message, code: pageRes.code });
        return;
      }
      const unread = calculateUnreadMessageSummary({
        ownerUserId: caller.user.id,
        applicationId: idCheck.data,
      });
      noStore(res);
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        engineVersion: COMMUNICATION_ENGINE_VERSION,
        ...pageRes.page,
        unread,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load broker messages.');
    }
  });

  // GET /api/applications/:id/messages/:messageId
  app.get('/api/applications/:id/messages/:messageId', async (req: Request, res: Response) => {
    const idCheck = commUuidSchema.safeParse(req.params.id);
    const msgCheck = commUuidSchema.safeParse(req.params.messageId);
    if (!idCheck.success || !msgCheck.success) {
      res.status(400).json({ error: 'Invalid application or message identifier.' });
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
      const detail = getAuthorizedMessageDetails({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        messageId: msgCheck.data,
      });
      if (!detail.ok) {
        const status = detail.code === 'NOT_FOUND' ? 404 : 403;
        res.status(status).json({ error: detail.message, code: detail.code });
        return;
      }
      noStore(res);
      res.json({
        message: detail.message,
        relatedReplies: detail.relatedReplies,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load message details.');
    }
  });

  // POST /api/applications/:id/messages/prepare
  app.post('/api/applications/:id/messages/prepare', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`msg-prep:${getIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = commUuidSchema.safeParse(req.params.id);
    const bodyCheck = prepareReplyRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid reply preparation payload.' });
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
      const adviserInfo = await getAssignedAdviserInformation({
        supabase,
        applicationId: idCheck.data,
      });
      const result = prepareApplicantReply({
        authenticatedUserId: caller.user.id,
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        hasAssignedAdviser: adviserInfo.adviser.assigned,
        subject: bodyCheck.data.subject,
        body: bodyCheck.data.body,
        messageType: bodyCheck.data.messageType,
        replyToMessageId: bodyCheck.data.replyToMessageId,
        attachmentDocumentIds: bodyCheck.data.attachmentDocumentIds,
        idempotencyKey: bodyCheck.data.idempotencyKey,
      });
      if (!result.ok) {
        res.status(400).json({ error: result.message, code: result.code });
        return;
      }
      noStore(res);
      res.json(result);
    } catch (error) {
      handleErr(error, res, 'Unable to prepare reply.');
    }
  });

  // POST /api/applications/:id/messages/send
  app.post('/api/applications/:id/messages/send', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const rate = checkRateLimit(`msg-send:${getIpKey(req)}`, 15, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many messages sent. Please wait before trying again.', retryAfterSeconds: rate.retryAfterSeconds });
      return;
    }
    const idCheck = commUuidSchema.safeParse(req.params.id);
    const bodyCheck = sendMessageRequestSchema.safeParse(req.body);
    if (!idCheck.success || !bodyCheck.success) {
      res.status(400).json({ error: 'Invalid send message payload. Explicit Send action is required.' });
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
      const config = getServerConfig();
      const result = sendApplicantBrokerMessage({
        authenticatedUserId: caller.user.id,
        applicantDisplayName: callerDisplayName(caller),
        applicationId: idCheck.data,
        applicationOwnerUserId: caller.user.id,
        preparationId: bodyCheck.data.preparationId,
        subject: bodyCheck.data.subject,
        body: bodyCheck.data.body,
        messageType: bodyCheck.data.messageType,
        replyToMessageId: bodyCheck.data.replyToMessageId,
        attachmentDocumentIds: bodyCheck.data.attachmentDocumentIds,
        clientRequestId: bodyCheck.data.clientRequestId,
        explicitUserSendAction: bodyCheck.data.explicitUserSendAction,
      });
      if (!result.ok) {
        const status =
          result.code === 'FORBIDDEN' || result.code === 'CROSS_USER_FORBIDDEN'
            ? 403
            : result.code === 'PREPARATION_ALREADY_USED'
              ? 409
              : 400;
        res.status(status).json({ error: result.message, code: result.code });
        return;
      }
      noStore(res);
      res.json({
        ok: true,
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        liveBrokerPersistenceConfigured: config.supabasePublishableKeyConfigured,
        idempotentReplay: result.idempotentReplay,
        message: result.message,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to send message.');
    }
  });

  // POST /api/applications/:id/messages/:messageId/read
  app.post('/api/applications/:id/messages/:messageId/read', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = commUuidSchema.safeParse(req.params.id);
    const msgCheck = commUuidSchema.safeParse(req.params.messageId);
    if (!idCheck.success || !msgCheck.success) {
      res.status(400).json({ error: 'Invalid application or message identifier.' });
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
      const resRead = recordMessageReadReceipt({
        messageId: msgCheck.data,
        applicationId: idCheck.data,
        actorUserId: caller.user.id,
        actorKind: 'applicant',
      });
      if (!resRead.ok) {
        const status = resRead.code === 'NOT_FOUND' ? 404 : 403;
        res.status(status).json({ error: resRead.message, code: resRead.code });
        return;
      }
      noStore(res);
      res.json(resRead);
    } catch (error) {
      handleErr(error, res, 'Unable to update read receipt.');
    }
  });

  // GET /api/applications/:id/broker
  app.get('/api/applications/:id/broker', async (req: Request, res: Response) => {
    const idCheck = commUuidSchema.safeParse(req.params.id);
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
      const [brokerInfo, adviserInfo] = await Promise.all([
        getBrokerInformation({ supabase }),
        getAssignedAdviserInformation({ supabase, applicationId: idCheck.data }),
      ]);
      const config = getServerConfig();
      noStore(res);
      res.json({
        status: brokerInfo.status,
        broker: brokerInfo.broker,
        contactActions: getAvailableBrokerContactActions({
          isAuthenticated: true,
          hasApplication: true,
          hasAssignedAdviser: adviserInfo.adviser.assigned,
          messagingEnabled: config.supabasePublishableKeyConfigured,
        }),
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load broker information.');
    }
  });

  // GET /api/applications/:id/adviser
  app.get('/api/applications/:id/adviser', async (req: Request, res: Response) => {
    const idCheck = commUuidSchema.safeParse(req.params.id);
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
      const info = await getAssignedAdviserInformation({
        supabase,
        applicationId: idCheck.data,
      });
      noStore(res);
      res.json(info);
    } catch (error) {
      handleErr(error, res, 'Unable to load investment adviser information.');
    }
  });

  // GET /api/applications/:id/events
  app.get('/api/applications/:id/events', async (req: Request, res: Response) => {
    const idCheck = commUuidSchema.safeParse(req.params.id);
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
      noStore(res);
      res.json({
        schemaStatus: own === 'schema_pending' ? 'schema_pending' : 'ok',
        events: listBrokerEventsForApplication(idCheck.data, caller.user.id),
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load application events.');
    }
  });

  // GET /api/notifications
  app.get('/api/notifications', async (req: Request, res: Response) => {
    const queryCheck = notificationListQuerySchema.safeParse(req.query);
    if (!queryCheck.success) {
      res.status(400).json({ error: 'Invalid notification query parameters.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const notifications = listNotificationsForUser({
        recipientUserId: caller.user.id,
        unreadOnly: queryCheck.data.unreadOnly,
        includeArchived: queryCheck.data.includeArchived,
        limit: queryCheck.data.limit,
      });
      noStore(res);
      res.json({
        schemaStatus: 'schema_pending',
        notifications,
        unreadCount: getUnreadNotificationCount(caller.user.id),
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load notifications.');
    }
  });

  // GET /api/notifications/unread-count
  app.get('/api/notifications/unread-count', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const unreadMessages = calculateUnreadMessageSummary({ ownerUserId: caller.user.id });
      noStore(res);
      res.json({
        unreadNotificationCount: getUnreadNotificationCount(caller.user.id),
        unreadMessageCount: unreadMessages.totalUnreadBrokerMessages,
        latestUnreadMessageAt: unreadMessages.latestUnreadAt,
      });
    } catch (error) {
      handleErr(error, res, 'Unable to calculate unread count.');
    }
  });

  // POST /api/notifications/:id/read
  app.post('/api/notifications/:id/read', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = notifUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid notification identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const updated = markNotificationRead({
        notificationId: idCheck.data,
        recipientUserId: caller.user.id,
      });
      if (!updated) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      noStore(res);
      res.json({ ok: true, notification: updated });
    } catch (error) {
      handleErr(error, res, 'Unable to mark notification as read.');
    }
  });

  // POST /api/notifications/read-all
  app.post('/api/notifications/read-all', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const updatedCount = markAllNotificationsRead({ recipientUserId: caller.user.id });
      noStore(res);
      res.json({ ok: true, updatedCount });
    } catch (error) {
      handleErr(error, res, 'Unable to mark all notifications as read.');
    }
  });

  // POST /api/notifications/:id/archive
  app.post('/api/notifications/:id/archive', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const idCheck = notifUuidSchema.safeParse(req.params.id);
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid notification identifier.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const archived = archiveNotification({
        notificationId: idCheck.data,
        recipientUserId: caller.user.id,
      });
      if (!archived) {
        res.status(404).json({ error: 'Notification not found.' });
        return;
      }
      noStore(res);
      res.json({ ok: true, notification: archived });
    } catch (error) {
      handleErr(error, res, 'Unable to archive notification.');
    }
  });

  // GET /api/preferences/notifications
  app.get('/api/preferences/notifications', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      noStore(res);
      res.json({
        preferences: getNotificationPreferencesForUser(caller.user.id),
      });
    } catch (error) {
      handleErr(error, res, 'Unable to load notification preferences.');
    }
  });

  // PATCH /api/preferences/notifications
  app.patch('/api/preferences/notifications', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Untrusted request origin.' });
      return;
    }
    const bodyCheck = updateNotificationPreferencesSchema.safeParse(req.body);
    if (!bodyCheck.success) {
      res.status(400).json({ error: 'Invalid notification preferences payload.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const preferences = updateNotificationPreferencesForUser({
        userId: caller.user.id,
        updates: bodyCheck.data,
      });
      noStore(res);
      res.json({ ok: true, preferences });
    } catch (error) {
      handleErr(error, res, 'Unable to update notification preferences.');
    }
  });
}
