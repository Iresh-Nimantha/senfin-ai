import type { ConversationThread } from '@/src/lib/chat/types';

export type DateBucket = 'today' | 'yesterday' | 'previous7Days' | 'older';

export interface GroupedConversations {
  bucket: DateBucket;
  items: ConversationThread[];
}

export function groupConversationsByDate(
  conversations: ConversationThread[],
  now: Date = new Date(),
): GroupedConversations[] {
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const oneDayMs = 86_400_000;

  const buckets: Record<DateBucket, ConversationThread[]> = {
    today: [],
    yesterday: [],
    previous7Days: [],
    older: [],
  };

  for (const thread of conversations) {
    const ts = Date.parse(thread.updatedAtIso);
    if (Number.isNaN(ts)) {
      buckets.older.push(thread);
      continue;
    }
    const startOfYesterday = startOfToday - oneDayMs;
    const startOfPrevious7Days = startOfToday - 7 * oneDayMs;
    if (ts >= startOfToday) {
      buckets.today.push(thread);
    } else if (ts >= startOfYesterday) {
      buckets.yesterday.push(thread);
    } else if (ts >= startOfPrevious7Days) {
      buckets.previous7Days.push(thread);
    } else {
      buckets.older.push(thread);
    }
  }

  const order: DateBucket[] = ['today', 'yesterday', 'previous7Days', 'older'];
  return order
    .filter((bucket) => buckets[bucket].length > 0)
    .map((bucket) => ({ bucket, items: buckets[bucket] }));
}
