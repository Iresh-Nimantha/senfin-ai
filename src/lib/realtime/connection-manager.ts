import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseBrowserClient } from '@/src/lib/supabase/client';

export type RealtimeConnectionStatus =
  | 'disconnected_unconfigured'
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
  | 'disconnected';

export interface RealtimeIncomingEvent {
  eventId: string;
  channelName: string;
  eventType: string;
  payload: Record<string, unknown>;
  receivedAtIso: string;
}

export interface RealtimeSubscriptionOptions {
  channelName: string;
  eventTypes: string[];
  onEvent: (event: RealtimeIncomingEvent) => void;
  onRecoverMissedEvents?: (sinceIso: string | null) => void;
  onStatusChange?: (status: RealtimeConnectionStatus) => void;
}

interface ActiveSubscription {
  key: string;
  channel: RealtimeChannel;
  options: RealtimeSubscriptionOptions;
}

const MAX_SEEN_EVENT_IDS = 500;
const BASE_BACKOFF_MS = 1_500;
const MAX_BACKOFF_MS = 30_000;

/**
 * Shared client-side Supabase Realtime connection manager.
 *
 * Safeguards:
 * - Reuses a single Supabase browser client instance (no duplicate sockets per card).
 * - Reports `disconnected_unconfigured` honestly when public Supabase keys are unset.
 * - Deduplicates incoming events using a bounded seen-event-ID set.
 * - Uses exponential backoff on reconnect and triggers a missed-event recovery callback.
 * - Tears down all private channels, timers, and deduplication state on logout/account switch.
 * - Never fabricates Realtime updates with timers.
 */
class SenfinRealtimeConnectionManager {
  private client: SupabaseClient | null = null;
  private status: RealtimeConnectionStatus = 'idle';
  private activeSubscriptions = new Map<string, ActiveSubscription>();
  private seenEventIds = new Set<string>();
  private seenEventQueue: string[] = [];
  private lastConnectedAtIso: string | null = null;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private activeAccountKey: string | null = null;

  public getStatus(): RealtimeConnectionStatus {
    if (!this.client) {
      const candidate = getSupabaseBrowserClient();
      if (!candidate) {
        this.status = 'disconnected_unconfigured';
        return this.status;
      }
      this.client = candidate;
    }
    return this.status;
  }

  public getLastConnectedAtIso(): string | null {
    return this.lastConnectedAtIso;
  }

  public isConfigured(): boolean {
    return Boolean(getSupabaseBrowserClient());
  }

  private setStatus(next: RealtimeConnectionStatus) {
    if (this.status === next) return;
    this.status = next;
    for (const sub of this.activeSubscriptions.values()) {
      sub.options.onStatusChange?.(next);
    }
  }

  public hasSeenEvent(eventId: string): boolean {
    return this.seenEventIds.has(eventId);
  }

  public markEventSeen(eventId: string): boolean {
    if (this.seenEventIds.has(eventId)) {
      return false;
    }
    this.seenEventIds.add(eventId);
    this.seenEventQueue.push(eventId);
    if (this.seenEventQueue.length > MAX_SEEN_EVENT_IDS) {
      const oldest = this.seenEventQueue.shift();
      if (oldest) {
        this.seenEventIds.delete(oldest);
      }
    }
    return true;
  }

  public subscribe(
    accountKey: string,
    options: RealtimeSubscriptionOptions,
  ): () => void {
    const client = getSupabaseBrowserClient();
    if (!client) {
      this.status = 'disconnected_unconfigured';
      options.onStatusChange?.('disconnected_unconfigured');
      return () => undefined;
    }

    if (this.activeAccountKey && this.activeAccountKey !== accountKey) {
      this.resetAll();
    }
    this.client = client;
    this.activeAccountKey = accountKey;

    const subKey = `${accountKey}:${options.channelName}`;
    if (this.activeSubscriptions.has(subKey)) {
      this.unsubscribeByKey(subKey);
    }

    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

    const channel = client.channel(options.channelName, {
      config: { private: true },
    });

    for (const evType of options.eventTypes) {
      channel.on('broadcast', { event: evType }, (message) => {
        const rawPayload =
          message && typeof message.payload === 'object' && message.payload !== null
            ? (message.payload as Record<string, unknown>)
            : {};
        const eventId =
          typeof rawPayload.eventId === 'string' && rawPayload.eventId.length > 0
            ? rawPayload.eventId
            : `${options.channelName}:${evType}:${String(rawPayload.messageId ?? rawPayload.notificationId ?? '')}`;

        if (!eventId || !this.markEventSeen(eventId)) {
          return;
        }

        options.onEvent({
          eventId,
          channelName: options.channelName,
          eventType: evType,
          payload: rawPayload,
          receivedAtIso: new Date().toISOString(),
        });
      });
    }

    const active: ActiveSubscription = { key: subKey, channel, options };
    this.activeSubscriptions.set(subKey, active);

    channel.subscribe((channelStatus) => {
      if (channelStatus === 'SUBSCRIBED') {
        const recovering = this.reconnectAttempts > 0 || this.lastConnectedAtIso !== null;
        const sinceIso = this.lastConnectedAtIso;
        this.reconnectAttempts = 0;
        this.lastConnectedAtIso = new Date().toISOString();
        this.clearReconnectTimer();
        this.setStatus('connected');
        if (recovering) {
          options.onRecoverMissedEvents?.(sinceIso);
        }
      } else if (channelStatus === 'CHANNEL_ERROR' || channelStatus === 'TIMED_OUT') {
        this.setStatus('error');
        this.scheduleReconnect();
      } else if (channelStatus === 'CLOSED') {
        if (this.activeSubscriptions.has(subKey)) {
          this.setStatus('disconnected');
        }
      }
    });

    return () => {
      this.unsubscribeByKey(subKey);
    };
  }

  private unsubscribeByKey(subKey: string) {
    const existing = this.activeSubscriptions.get(subKey);
    if (!existing) return;
    this.activeSubscriptions.delete(subKey);
    if (this.client) {
      void this.client.removeChannel(existing.channel);
    }
    if (this.activeSubscriptions.size === 0) {
      this.clearReconnectTimer();
      this.setStatus(this.isConfigured() ? 'idle' : 'disconnected_unconfigured');
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer || this.activeSubscriptions.size === 0) return;
    const delayMs = Math.min(
      MAX_BACKOFF_MS,
      BASE_BACKOFF_MS * Math.pow(2, this.reconnectAttempts),
    );
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.reconnectActiveChannels();
    }, delayMs);
  }

  private async reconnectActiveChannels() {
    const client = getSupabaseBrowserClient();
    if (!client || this.activeSubscriptions.size === 0 || !this.activeAccountKey) {
      return;
    }
    this.setStatus('reconnecting');
    try {
      await client.auth.refreshSession();
    } catch {
      // Proceed; channel subscription will reflect auth failures safely.
    }

    const entries = [...this.activeSubscriptions.values()];
    for (const entry of entries) {
      this.subscribe(this.activeAccountKey, entry.options);
    }
  }

  private clearReconnectTimer() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  public resetAll() {
    this.clearReconnectTimer();
    const client = this.client;
    for (const sub of this.activeSubscriptions.values()) {
      if (client) {
        void client.removeChannel(sub.channel);
      }
    }
    this.activeSubscriptions.clear();
    this.seenEventIds.clear();
    this.seenEventQueue = [];
    this.lastConnectedAtIso = null;
    this.reconnectAttempts = 0;
    this.activeAccountKey = null;
    this.setStatus(this.isConfigured() ? 'idle' : 'disconnected_unconfigured');
  }
}

export const realtimeConnectionManager = new SenfinRealtimeConnectionManager();
