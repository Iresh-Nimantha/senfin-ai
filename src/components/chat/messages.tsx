import { useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Copy,
  RefreshCw,
  RotateCcw,
  ThumbsDown,
  ThumbsUp,
  Wrench,
} from 'lucide-react';
import { SenfinMark } from '@/src/components/brand/SenfinMark';
import { MarkdownMessage } from '@/src/components/chat/MarkdownMessage';
import { Skeleton } from '@/src/components/ui/skeleton';
import { cn } from '@/src/lib/utils';

export function UserMessage({ content }: { content: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
      className="flex justify-end"
    >
      <div className="max-w-[85%] rounded-2xl border border-border bg-surface px-4 py-2.5 text-[15px] leading-relaxed text-foreground sm:max-w-[75%] whitespace-pre-wrap break-words">
        {content}
      </div>
    </motion.div>
  );
}

export function MarkdownResponse({ content }: { content: string }) {
  return <MarkdownMessage content={content} />;
}

export function StreamingMessage({ content, thinking }: { content: string; thinking?:boolean }) {
  return (
    <div aria-live="polite" aria-busy="true">
      {content ? (
        <MarkdownResponse content={content} />
      ) : (
        <span role="status" className="text-sm text-muted-foreground motion-safe:animate-pulse">{thinking?'Thinking…':'Preparing your response…'}</span>
      )}
      <span
        aria-hidden="true"
        className="mt-1 inline-block h-4 w-1.5 rounded-xs bg-primary align-middle animate-pulse"
      />
    </div>
  );
}

export interface SourceReferenceItem {
  id: string;
  title: string;
  section?: string;
}

export function SourceReferences({ items }: { items: SourceReferenceItem[] }) {
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1 font-medium text-foreground">
        <BookOpen className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        Sources
      </span>
      {items.map((item) => (
        <span key={item.id}>
          {item.title}
          {item.section ? ` (${item.section})` : ''}
        </span>
      ))}
    </div>
  );
}

export function SuggestedQuestions({
  items,
  onSelect,
}: {
  items: Array<{ id: string; title: string; prompt: string }>;
  onSelect: (prompt: string) => void;
}) {
  if (items.length === 0) {
    return null;
  }
  return (
    <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Follow-up suggestions">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => onSelect(item.prompt)}
          className="min-h-[36px] rounded-xl border border-border bg-background px-3 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-surface focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          {item.title}
        </button>
      ))}
    </div>
  );
}

export interface ToolActivityEvent {
  id: string;
  toolName: string;
  status: 'running' | 'completed' | 'failed';
  summary: string;
}

/**
 * Rendered ONLY when real backend execution events are provided.
 */
export function ToolActivityIndicator({ events }: { events: ToolActivityEvent[] }) {
  if (events.length === 0) {
    return null;
  }
  return (
    <div className="mb-2.5 flex flex-col gap-1 text-xs text-muted-foreground">
      {events.map((event) => (
        <div key={event.id} className="inline-flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
          <span className="font-medium text-foreground">{event.summary}</span>
          <span aria-hidden="true">·</span>
          <span>{event.status}</span>
        </div>
      ))}
    </div>
  );
}

export function MessageActions({
  content,
  originLabel,
  copyLabel = 'Copy',
  copiedLabel = 'Copied',
  regenerateLabel = 'Regenerate',
  feedback,
  onFeedback,
  onRegenerate,
}: {
  content: string;
  originLabel: string;
  copyLabel?: string;
  copiedLabel?: string;
  regenerateLabel?: string;
  feedback?: 'up' | 'down' | null;
  onFeedback?: (value: 'up' | 'down') => void;
  onRegenerate?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard may be unavailable inside restricted iframes
    }
  };

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
      <span>{originLabel}</span>
      <span aria-hidden="true">·</span>
      <button
        type="button"
        onClick={handleCopy}
        aria-label={copied ? copiedLabel : copyLabel}
        className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="h-3 w-3 text-primary" aria-hidden="true" />
            {copiedLabel}
          </>
        ) : (
          <>
            <Copy className="h-3 w-3" aria-hidden="true" />
            {copyLabel}
          </>
        )}
      </button>

      {onRegenerate && (
        <button
          type="button"
          onClick={onRegenerate}
          aria-label={regenerateLabel}
          className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          {regenerateLabel}
        </button>
      )}

      {onFeedback && (
        <>
          <button
            type="button"
            onClick={() => onFeedback('up')}
            aria-label="Helpful response"
            aria-pressed={feedback === 'up'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer',
              feedback === 'up' ? 'bg-accent text-primary' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <ThumbsUp className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onFeedback('down')}
            aria-label="Unhelpful response"
            aria-pressed={feedback === 'down'}
            className={cn(
              'inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer',
              feedback === 'down'
                ? 'bg-destructive/10 text-destructive'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <ThumbsDown className="h-3 w-3" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}

export function RetryResponse({
  label = 'Retry',
  onRetry,
}: {
  label?: string;
  onRetry: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRetry}
      className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
    >
      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
      {label}
    </button>
  );
}

export function MessageError({
  message,
  retryLabel = 'Retry',
  onRetry,
}: {
  message: string;
  retryLabel?: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-foreground"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">Unable to complete response</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{message}</p>
        <RetryResponse label={retryLabel} onRetry={onRetry} />
      </div>
    </div>
  );
}

export function AssistantMessage({
  content,
  isStreaming,
  originLabel,
  toolEvents,
  sources,
  feedback,
  copyLabel,
  copiedLabel,
  regenerateLabel,
  onFeedback,
  onRegenerate,
  thinking,
  children,
}: {
  content: string;
  isStreaming?: boolean;
  originLabel: string;
  toolEvents?: ToolActivityEvent[];
  sources?: SourceReferenceItem[];
  feedback?: 'up' | 'down' | null;
  copyLabel?: string;
  copiedLabel?: string;
  regenerateLabel?: string;
  onFeedback?: (value: 'up' | 'down') => void;
  onRegenerate?: () => void;
  thinking?:boolean;
  children?: React.ReactNode;
}) {
  return (
    <motion.article
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="flex items-start gap-3"
    >
      <SenfinMark className="mt-0.5 h-7 w-7 rounded-md" />
      <div className="min-w-0 flex-1">
        {toolEvents && toolEvents.length > 0 && <ToolActivityIndicator events={toolEvents} />}
        {isStreaming ? (
          <StreamingMessage thinking={thinking} content={content} />
        ) : (
          content && <MarkdownResponse content={content} />
        )}
        {children}
        {sources && sources.length > 0 && <SourceReferences items={sources} />}
        {!isStreaming && content && (
          <MessageActions
            content={content}
            originLabel={originLabel}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
            regenerateLabel={regenerateLabel}
            feedback={feedback}
            onFeedback={onFeedback}
            onRegenerate={onRegenerate}
          />
        )}
      </div>
    </motion.article>
  );
}

export function ConversationEmptyState({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-16 text-center">
      <SenfinMark className="h-10 w-10 rounded-xl" />
      <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function ConversationSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-[800px] space-y-6 px-4 py-8 sm:px-6"
      aria-label="Loading conversation"
    >
      <div className="flex justify-end">
        <Skeleton className="h-11 w-56 rounded-2xl" />
      </div>
      <div className="flex items-start gap-3">
        <Skeleton className="h-7 w-7 shrink-0 rounded-md" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      </div>
    </div>
  );
}
