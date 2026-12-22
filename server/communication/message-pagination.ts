import { MESSAGE_LIMITS, type MessageCursor, type StoredBrokerMessageRecord } from './types';

/**
 * Encodes a stable keyset cursor `(createdAt, sequence, messageId)` so concurrent
 * messages sharing identical timestamps never skip or duplicate across pages.
 */
export function encodeMessageCursor(cursor: MessageCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

export function decodeMessageCursor(raw: string | undefined | null): MessageCursor | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as Partial<MessageCursor>;
    if (
      typeof parsed.createdAt === 'string' &&
      typeof parsed.sequence === 'number' &&
      Number.isInteger(parsed.sequence) &&
      typeof parsed.messageId === 'string' &&
      parsed.messageId.length > 0
    ) {
      return {
        createdAt: parsed.createdAt,
        sequence: parsed.sequence,
        messageId: parsed.messageId,
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Deterministic descending comparator: newest timestamp first, then higher sequence,
 * then lexicographical messageId.
 */
export function compareMessagesNewestFirst(
  a: Pick<StoredBrokerMessageRecord, 'createdAt' | 'sequence' | 'messageId'>,
  b: Pick<StoredBrokerMessageRecord, 'createdAt' | 'sequence' | 'messageId'>,
): number {
  const timeCmp = b.createdAt.localeCompare(a.createdAt);
  if (timeCmp !== 0) return timeCmp;
  const seqCmp = b.sequence - a.sequence;
  if (seqCmp !== 0) return seqCmp;
  return b.messageId.localeCompare(a.messageId);
}

/**
 * Slices a keyset page deterministically from sorted messages.
 */
export function paginateBrokerMessages(params: {
  allMessages: readonly StoredBrokerMessageRecord[];
  cursor?: string | null;
  limit?: number;
  unreadOnly?: boolean;
}): {
  items: StoredBrokerMessageRecord[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
} {
  const limit = Math.min(
    Math.max(1, params.limit ?? MESSAGE_LIMITS.defaultPageSize),
    MESSAGE_LIMITS.maxPageSize,
  );
  const filtered = params.unreadOnly
    ? params.allMessages.filter((m) => m.senderKind !== 'applicant' && m.readState === 'unread')
    : [...params.allMessages];
  filtered.sort(compareMessagesNewestFirst);

  const decoded = decodeMessageCursor(params.cursor);
  let startIndex = 0;
  if (decoded) {
    startIndex = filtered.findIndex(
      (m) => compareMessagesNewestFirst(decoded, m) < 0,
    );
    if (startIndex === -1) {
      return { items: [], nextCursor: null, hasMore: false, totalCount: filtered.length };
    }
  }

  const slice = filtered.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < filtered.length;
  const last = slice[slice.length - 1];
  const nextCursor =
    hasMore && last
      ? encodeMessageCursor({
          createdAt: last.createdAt,
          sequence: last.sequence,
          messageId: last.messageId,
        })
      : null;

  return {
    items: slice,
    nextCursor,
    hasMore,
    totalCount: filtered.length,
  };
}
