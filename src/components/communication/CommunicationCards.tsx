import { useState } from 'react';
import {
  Building2,
  CheckCheck,
  Clock,
  Info,
  MailWarning,
  MessageSquare,
  Send,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { z } from 'zod';
import { Button } from '@/src/components/ui/button';
import type {
  applicationUpdateCardPropsSchema,
  brokerInformationCardPropsSchema,
  brokerMessageListPropsSchema,
  brokerReplyComposerPropsSchema,
  notificationPreferencesCardPropsSchema,
  realtimeConnectionIndicatorPropsSchema,
  replyPreviewCardPropsSchema,
  unreadMessagesCardPropsSchema,
} from '@/src/lib/generative-ui/schemas';
import { cn } from '@/src/lib/utils';

export function BrokerMessageList({
  messages,
  hasMore = false,
  emptyLabel = 'No authorized broker messages yet.',
  onAskAiToExplain,
  onReply,
  onLoadMore,
}: z.infer<typeof brokerMessageListPropsSchema> & {
  onAskAiToExplain?: (text: string) => void;
  onReply?: (messageId: string) => void;
  onLoadMore?: () => void;
}) {
  if (messages.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-surface/50 p-5 text-center">
        <MessageSquare className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-xs font-medium text-foreground">{emptyLabel}</p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          Authorized messages from Senfin broker staff appear here once recorded in the shared backend.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {messages.map((msg) => {
        const isApplicant = msg.senderRole === 'applicant';
        return (
          <article
            key={msg.id}
            className={cn(
              'rounded-xl border p-3.5 space-y-1.5 text-xs',
              isApplicant
                ? 'border-primary/30 bg-accent/30 ml-4'
                : 'border-border bg-surface mr-4',
            )}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <User className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                <span>{msg.senderName}</span>
                <span className="font-normal text-muted-foreground">
                  · {msg.senderRoleLabel}
                  {msg.isHumanStaff ? ' (Human staff)' : ''}
                </span>
              </span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {msg.sentAtLabel}
                {msg.read ? ' · Read' : ''}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
              {msg.body}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {msg.isHumanStaff && onAskAiToExplain && (
                <button
                  type="button"
                  onClick={() => onAskAiToExplain(msg.body)}
                  className="text-xs font-medium text-primary underline underline-offset-2 cursor-pointer"
                >
                  Explain with assistant
                </button>
              )}
              {msg.isHumanStaff && onReply && (
                <button
                  type="button"
                  onClick={() => onReply(msg.id)}
                  className="text-xs font-medium text-foreground underline underline-offset-2 cursor-pointer"
                >
                  Reply
                </button>
              )}
              {msg.deliveryState && isApplicant && (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <CheckCheck className="h-3 w-3" aria-hidden="true" />
                  {msg.deliveryState}
                </span>
              )}
            </div>
          </article>
        );
      })}
      {hasMore && (
        <div className="flex justify-center pt-1">
          <Button type="button" size="sm" variant="outline" onClick={onLoadMore}>
            Load earlier messages
          </Button>
        </div>
      )}
    </div>
  );
}

export function BrokerReplyComposer({
  recipientLabel,
  placeholder = 'Write a clear message to your Senfin broker team...',
  initialDraft = '',
  maxLength = 2000,
  disabled = false,
  onPreparePreview,
}: z.infer<typeof brokerReplyComposerPropsSchema> & {
  onPreparePreview?: (draft: string) => void;
}) {
  const [draft, setDraft] = useState(initialDraft);
  const trimmed = draft.trim();

  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <label htmlFor="broker-reply-composer" className="font-semibold text-foreground">
          Reply to {recipientLabel}
        </label>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {draft.length}/{maxLength}
        </span>
      </div>
      <textarea
        id="broker-reply-composer"
        value={draft}
        onChange={(e) => setDraft(e.target.value.slice(0, maxLength))}
        rows={3}
        disabled={disabled}
        placeholder={placeholder}
        className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          Review before sending. Messages are never auto-sent.
        </p>
        <Button
          type="button"
          size="sm"
          disabled={disabled || trimmed.length === 0}
          onClick={() => onPreparePreview?.(trimmed)}
        >
          Preview reply
        </Button>
      </div>
    </div>
  );
}

export function ReplyPreviewCard({
  recipientLabel,
  draftMessage,
  expiresAtLabel,
  sendingEnabled = false,
  disabledReason,
  onConfirmSend,
  onEdit,
}: z.infer<typeof replyPreviewCardPropsSchema> & {
  onConfirmSend?: () => void;
  onEdit?: () => void;
}) {
  const [confirmed, setConfirmed] = useState(false);

  return (
    <div className="rounded-xl border border-primary/40 bg-surface-elevated p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">
          Confirm message to {recipientLabel}
        </h4>
        {expiresAtLabel && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            Preview valid until {expiresAtLabel}
          </span>
        )}
      </div>
      <p className="rounded-lg border border-border bg-background p-3 text-sm leading-relaxed text-foreground whitespace-pre-wrap break-words">
        {draftMessage}
      </p>
      <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-0.5 h-4 w-4 accent-primary"
        />
        <span>I reviewed this message and want to send it to my authorized broker team.</span>
      </label>
      {!sendingEnabled && disabledReason && (
        <p className="text-[11px] text-muted-foreground">{disabledReason}</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        {onEdit && (
          <Button type="button" size="sm" variant="outline" onClick={onEdit}>
            Edit draft
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          disabled={!sendingEnabled || !confirmed}
          onClick={onConfirmSend}
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
          Send reply
        </Button>
      </div>
    </div>
  );
}

export function ApplicationUpdateCard({
  title,
  summary,
  statusLabel,
  updatedAtLabel,
  isFormalNotice = false,
}: z.infer<typeof applicationUpdateCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-1.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
          {isFormalNotice ? (
            <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
          ) : (
            <Info className="h-4 w-4 text-primary" aria-hidden="true" />
          )}
          {title}
        </span>
        <span className="text-[11px] font-medium text-primary">{statusLabel}</span>
      </div>
      <p className="leading-relaxed text-muted-foreground">{summary}</p>
      <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground tabular-nums pt-0.5">
        <Clock className="h-3 w-3" aria-hidden="true" />
        {updatedAtLabel}
      </p>
    </div>
  );
}

export function BrokerInformationCard({
  companyName,
  branchName,
  officialPhone,
  officialEmail,
  supportNote,
  configured = false,
}: z.infer<typeof brokerInformationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 flex items-start gap-3">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
        <Building2 className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 text-xs space-y-1">
        <p className="text-sm font-semibold text-foreground">
          {companyName || 'Broker company not yet assigned'}
        </p>
        {branchName && <p className="text-muted-foreground">Branch: {branchName}</p>}
        {(officialPhone || officialEmail) && (
          <p className="text-foreground break-all">
            {[officialPhone, officialEmail].filter(Boolean).join(' · ')}
          </p>
        )}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          {supportNote ||
            (configured
              ? 'Official contact details loaded from the shared broker directory.'
              : 'Live broker directory details load once the shared Supabase backend is connected.')}
        </p>
      </div>
    </div>
  );
}

export function UnreadMessagesCard({
  unreadMessagesCount,
  unreadNotificationsCount,
  latestSummary,
  onOpenMessages,
}: z.infer<typeof unreadMessagesCardPropsSchema> & {
  onOpenMessages?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MailWarning className="h-4 w-4 text-primary" aria-hidden="true" />
          <h4 className="text-sm font-semibold text-foreground">Broker inbox summary</h4>
        </div>
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          {unreadMessagesCount} messages · {unreadNotificationsCount} alerts
        </span>
      </div>
      {latestSummary && (
        <p className="text-xs leading-relaxed text-muted-foreground">{latestSummary}</p>
      )}
      {onOpenMessages && (
        <Button type="button" size="sm" variant="outline" onClick={onOpenMessages}>
          Open broker messages
        </Button>
      )}
    </div>
  );
}

export function NotificationPreferencesCard({
  inAppEnabled = true,
  brokerMessagesInApp = true,
  applicationUpdatesInApp = true,
  emailConfigured = false,
  smsConfigured = false,
  pushConfigured = false,
}: z.infer<typeof notificationPreferencesCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5 text-xs">
      <h4 className="text-sm font-semibold text-foreground">Notification channels</h4>
      <ul className="divide-y divide-border">
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-foreground">In-app security & status alerts</span>
          <span className="font-medium text-primary">{inAppEnabled ? 'Enabled' : 'Required'}</span>
        </li>
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-foreground">Broker messages (in-app)</span>
          <span className="text-muted-foreground">{brokerMessagesInApp ? 'On' : 'Muted'}</span>
        </li>
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-foreground">Application updates (in-app)</span>
          <span className="text-muted-foreground">{applicationUpdatesInApp ? 'On' : 'Muted'}</span>
        </li>
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-muted-foreground">Email notifications</span>
          <span className="text-muted-foreground">
            {emailConfigured ? 'Available' : 'Disabled (unconfigured)'}
          </span>
        </li>
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-muted-foreground">Operational SMS alerts</span>
          <span className="text-muted-foreground">
            {smsConfigured ? 'Available' : 'Disabled (unconfigured)'}
          </span>
        </li>
        <li className="flex items-center justify-between gap-2 py-1.5">
          <span className="text-muted-foreground">Browser push alerts</span>
          <span className="text-muted-foreground">
            {pushConfigured ? 'Available' : 'Disabled (unconfigured)'}
          </span>
        </li>
      </ul>
    </div>
  );
}

export function RealtimeConnectionIndicator({
  status,
  lastSyncedLabel,
}: z.infer<typeof realtimeConnectionIndicatorPropsSchema>) {
  const isOnline = status === 'connected';
  const label =
    status === 'connected'
      ? 'Live updates connected'
      : status === 'connecting'
        ? 'Connecting live updates...'
        : status === 'reconnecting'
          ? 'Reconnecting live updates...'
          : status === 'error'
            ? 'Live updates unavailable'
            : 'Live updates pending Supabase setup';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1.5 text-[11px] text-muted-foreground">
      {isOnline ? (
        <Wifi className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
      ) : (
        <WifiOff className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
      )}
      <span className={cn('font-medium', isOnline && 'text-foreground')}>{label}</span>
      {lastSyncedLabel && (
        <span className="tabular-nums">· {lastSyncedLabel}</span>
      )}
    </div>
  );
}
