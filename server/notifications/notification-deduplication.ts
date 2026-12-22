/**
 * Builds deterministic deduplication keys scoped to (eventId, recipientUserId)
 * so retried outbox workers and Realtime reconnects never generate duplicate notifications.
 */
export function buildNotificationDedupeKey(eventId: string, recipientUserId: string): string {
  return `${eventId}::${recipientUserId}`;
}

export function isDuplicateNotification(
  existingKeys: ReadonlySet<string>,
  eventId: string,
  recipientUserId: string,
): boolean {
  return existingKeys.has(buildNotificationDedupeKey(eventId, recipientUserId));
}
