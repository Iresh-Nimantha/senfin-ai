import {
  Archive,
  Check,
  Info,
  LockKeyhole,
  MessageSquare,
  ShieldAlert,
} from 'lucide-react';
import type { AppNotification } from '@/src/lib/notifications/types';
import { cn } from '@/src/lib/utils';

interface NotificationItemProps {
  notification: AppNotification;
  onMarkRead: (id: string) => void;
  onArchive?: (id: string) => void;
  onOpenMessages?: () => void;
  markReadLabel?: string;
  archiveLabel?: string;
}

function getNotificationIcon(kind: AppNotification['kind']) {
  switch (kind) {
    case 'security':
      return <ShieldAlert className="h-4 w-4 text-warning" aria-hidden="true" />;
    case 'onboarding':
    case 'status':
      return <LockKeyhole className="h-4 w-4 text-primary" aria-hidden="true" />;
    case 'staff':
      return <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />;
    default:
      return <Info className="h-4 w-4 text-muted-foreground" aria-hidden="true" />;
  }
}

export function NotificationItem({
  notification,
  onMarkRead,
  onArchive,
  onOpenMessages,
  markReadLabel = 'Mark read',
  archiveLabel = 'Archive',
}: NotificationItemProps) {
  return (
    <article
      className={cn(
        'flex items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface',
        !notification.read && 'bg-accent/40',
      )}
    >
      <span className="mt-0.5 shrink-0">{getNotificationIcon(notification.kind)}</span>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs font-semibold text-foreground leading-snug">
            {notification.title}
          </p>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {notification.timestampLabel}
          </span>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {notification.body}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!notification.read && (
            <button
              type="button"
              onClick={() => onMarkRead(notification.id)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <Check className="h-3 w-3" aria-hidden="true" />
              {markReadLabel}
            </button>
          )}
          {notification.kind === 'staff' && onOpenMessages && (
            <button
              type="button"
              onClick={onOpenMessages}
              className="rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              {notification.actionLabel || 'Open messages'}
            </button>
          )}
          {onArchive && !notification.archived && (
            <button
              type="button"
              onClick={() => onArchive(notification.id)}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
            >
              <Archive className="h-3 w-3" aria-hidden="true" />
              {archiveLabel}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
