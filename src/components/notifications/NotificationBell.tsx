import { useState } from 'react';
import { Bell } from 'lucide-react';
import { NotificationCenter } from '@/src/components/notifications/NotificationCenter';
import { Button } from '@/src/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover';
import type { ClientNotificationPreferences } from '@/src/lib/communication/client-communication';
import type { AppNotification } from '@/src/lib/notifications/types';

interface NotificationBellProps {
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
  labels?: Partial<{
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
  }>;
}

export function NotificationBell({
  notifications,
  preferences,
  onUpdatePreferences,
  onMarkAllRead,
  onMarkRead,
  onArchive,
  onOpenMessages,
  labels,
}: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const unreadCount = notifications.filter((item) => !item.archived && !item.read).length;
  const badgeText = unreadCount > 9 ? '9+' : String(unreadCount);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="iconSm"
          aria-label={
            unreadCount > 0
              ? `Notifications (${unreadCount} unread)`
              : 'Notifications'
          }
          className="relative"
        >
          <Bell className="h-[18px] w-[18px]" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold leading-none text-primary-foreground tabular-nums ring-2 ring-background"
            >
              {badgeText}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden p-0"
      >
        <NotificationCenter
          notifications={notifications}
          preferences={preferences}
          onUpdatePreferences={onUpdatePreferences}
          onMarkAllRead={onMarkAllRead}
          onMarkRead={onMarkRead}
          onArchive={onArchive}
          labels={labels}
          onOpenMessages={
            onOpenMessages
              ? () => {
                  setOpen(false);
                  onOpenMessages();
                }
              : undefined
          }
        />
      </PopoverContent>
    </Popover>
  );
}
