import { useMemo, useState } from 'react';
import { Bell, CheckCheck, MessageSquare, Settings2 } from 'lucide-react';
import { NotificationItem } from '@/src/components/notifications/NotificationItem';
import { Button } from '@/src/components/ui/button';
import {
  DEFAULT_CLIENT_NOTIFICATION_PREFERENCES,
  type ClientNotificationPreferences,
} from '@/src/lib/communication/client-communication';
import type { AppNotification } from '@/src/lib/notifications/types';
import { cn } from '@/src/lib/utils';

interface NotificationCenterLabels {
  title: string;
  unreadTab: string;
  allTab: string;
  preferencesTab: string;
  markAllRead: string;
  markRead: string;
  archive: string;
  openMessages: string;
  allCaughtUp: string;
  emptyTitle: string;
  emptyBody: string;
  inAppLockedLabel: string;
  externalDisabledNotice: string;
}

const DEFAULT_LABELS: NotificationCenterLabels = {
  title: 'Notifications',
  unreadTab: 'Unread',
  allTab: 'All',
  preferencesTab: 'Preferences',
  markAllRead: 'Mark all read',
  markRead: 'Mark read',
  archive: 'Archive',
  openMessages: 'Messages & adviser',
  allCaughtUp: 'All caught up',
  emptyTitle: 'No notifications',
  emptyBody: 'Security updates, status alerts, and Senfin broker messages will appear here.',
  inAppLockedLabel: 'In-app notifications stay enabled for security and application updates.',
  externalDisabledNotice: 'Disabled until an approved provider is configured.',
};

interface NotificationCenterProps {
  notifications: AppNotification[];
  preferences?: ClientNotificationPreferences;
  onUpdatePreferences?: (patch: Partial<Pick<
    ClientNotificationPreferences,
    'applicationUpdatesInApp' | 'brokerMessagesInApp' | 'correctionRequestsInApp'
  >>) => void;
  onMarkAllRead: () => void;
  onMarkRead: (id: string) => void;
  onArchive?: (id: string) => void;
  onOpenMessages?: () => void;
  labels?: Partial<NotificationCenterLabels>;
}

type CenterTab = 'unread' | 'all' | 'preferences';

export function NotificationCenter({
  notifications,
  preferences = DEFAULT_CLIENT_NOTIFICATION_PREFERENCES,
  onUpdatePreferences,
  onMarkAllRead,
  onMarkRead,
  onArchive,
  onOpenMessages,
  labels: partialLabels,
}: NotificationCenterProps) {
  const labels = { ...DEFAULT_LABELS, ...partialLabels };
  const [tab, setTab] = useState<CenterTab>('all');

  const activeNotifications = useMemo(
    () => notifications.filter((item) => !item.archived),
    [notifications],
  );
  const unreadNotifications = useMemo(
    () => activeNotifications.filter((item) => !item.read),
    [activeNotifications],
  );
  const displayed = tab === 'unread' ? unreadNotifications : activeNotifications;

  return (
    <div className="flex max-h-[min(36rem,85dvh)] w-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{labels.title}</h2>
          <p className="text-xs text-muted-foreground tabular-nums">
            {unreadNotifications.length > 0
              ? `${unreadNotifications.length} unread`
              : labels.allCaughtUp}
          </p>
        </div>
        {tab !== 'preferences' && unreadNotifications.length > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-primary transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring whitespace-nowrap cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
            {labels.markAllRead}
          </button>
        )}
      </div>

      <div
        role="tablist"
        aria-label="Notification filter"
        className="flex border-b border-border px-3 pt-1.5 text-xs"
      >
        {(
          [
            { id: 'all', label: `${labels.allTab} (${activeNotifications.length})` },
            { id: 'unread', label: `${labels.unreadTab} (${unreadNotifications.length})` },
            { id: 'preferences', label: labels.preferencesTab },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={cn(
              'inline-flex items-center gap-1 border-b-2 px-2.5 py-2 font-medium transition-colors whitespace-nowrap cursor-pointer',
              tab === item.id
                ? 'border-primary text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {item.id === 'preferences' && (
              <Settings2 className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{item.label}</span>
          </button>
        ))}
      </div>

      <div className="senfin-scroll flex-1 overflow-y-auto">
        {tab === 'preferences' ? (
          <div className="space-y-3 p-4 text-xs">
            <p className="rounded-lg bg-surface p-2.5 leading-relaxed text-muted-foreground">
              {labels.inAppLockedLabel}
            </p>

            <div className="space-y-2 border-b border-border pb-3">
              <p className="font-semibold text-foreground">In-app alerts</p>
              {(
                [
                  {
                    key: 'brokerMessagesInApp',
                    label: 'Broker & adviser messages',
                    checked: preferences.brokerMessagesInApp,
                  },
                  {
                    key: 'applicationUpdatesInApp',
                    label: 'Application status updates',
                    checked: preferences.applicationUpdatesInApp,
                  },
                  {
                    key: 'correctionRequestsInApp',
                    label: 'Correction requests',
                    checked: preferences.correctionRequestsInApp,
                  },
                ] as const
              ).map((pref) => (
                <label
                  key={pref.key}
                  className="flex items-center justify-between gap-2 text-foreground cursor-pointer"
                >
                  <span>{pref.label}</span>
                  <input
                    type="checkbox"
                    checked={pref.checked}
                    onChange={(e) =>
                      onUpdatePreferences?.({ [pref.key]: e.target.checked })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2">
              <p className="font-semibold text-foreground">External channels</p>
              {[
                { label: 'Email notifications', configured: preferences.externalChannelsConfigured.email },
                { label: 'Operational SMS alerts', configured: preferences.externalChannelsConfigured.sms },
                { label: 'Browser push alerts', configured: preferences.externalChannelsConfigured.browserPush },
              ].map((ch) => (
                <div
                  key={ch.label}
                  className="flex items-start justify-between gap-2 rounded-lg border border-border bg-muted/30 p-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{ch.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {labels.externalDisabledNotice}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={false}
                    disabled={!ch.configured}
                    readOnly
                    aria-label={`${ch.label} (disabled)`}
                    className="mt-0.5 h-4 w-4"
                  />
                </div>
              ))}
            </div>
          </div>
        ) : displayed.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <Bell className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-sm font-medium text-foreground">{labels.emptyTitle}</p>
            <p className="mt-1 text-xs text-muted-foreground">{labels.emptyBody}</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {displayed.map((item) => (
              <NotificationItem
                key={item.id}
                notification={item}
                onMarkRead={onMarkRead}
                onArchive={onArchive}
                onOpenMessages={onOpenMessages}
                markReadLabel={labels.markRead}
                archiveLabel={labels.archive}
              />
            ))}
          </div>
        )}
      </div>

      {onOpenMessages && (
        <div className="border-t border-border p-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onOpenMessages}
            className="w-full justify-center gap-1.5 text-xs"
          >
            <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
            {labels.openMessages}
          </Button>
        </div>
      )}
    </div>
  );
}
