import { z } from 'zod';

export const notifUuidSchema = z.string().uuid();

export const notificationListQuerySchema = z
  .object({
    unreadOnly: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    includeArchived: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    limit: z.coerce.number().int().min(1).max(50).optional(),
  })
  .strict();

export const updateNotificationPreferencesSchema = z
  .object({
    emailEnabled: z.boolean().optional(),
    smsEnabled: z.boolean().optional(),
    browserPushEnabled: z.boolean().optional(),
    optionalAnnouncementsEnabled: z.boolean().optional(),
    preferredLanguage: z.enum(['en', 'si', 'ta']).optional(),
  })
  .strict();
