import { useEffect, useRef } from 'react';
import { FileText, Loader2 } from 'lucide-react';
import {
  AssistantMessage,
  ConversationSkeleton,
  MessageError,
  UserMessage,
} from '@/src/components/chat/messages';
import { GenerativeUiRenderer } from '@/src/components/generative-ui/registry';
import { ActionSuggestions } from '@/src/components/generative-ui/consolidated/ActionSuggestions';
import type { ChatMessage } from '@/src/lib/chat/types';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';

interface MessageListProps {
  renderTask: (intent: string) => React.ReactNode;
  messages: ChatMessage[];
  isLoadingConversation: boolean;
  t: UiDictionary;
  onRetryLastError: () => void;
  onRegenerateMessage: (assistantMessageId: string) => void;
  onFeedback: (messageId: string, value: 'up' | 'down') => void;
  onAskAiToExplain?: (text: string) => void;
  onSelectSuggestion?: (prompt: string) => void;
  onOpenQuestionnaire?: () => void;
  onOpenMessages?: () => void;
}

export function MessageList({
  renderTask,
  messages,
  isLoadingConversation,
  t,
  onRetryLastError,
  onRegenerateMessage,
  onFeedback,
  onAskAiToExplain,
  onSelectSuggestion,
  onOpenQuestionnaire,
  onOpenMessages,
}: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastCountRef = useRef(0);

  const lastMessage = messages[messages.length - 1];
  const lastMessageLength = lastMessage?.content?.length ?? 0;

  useEffect(() => {
    const el = bottomRef.current;
    if (!el) return;
    const scroller = el.closest('main');
    const isNewUserMessage =
      messages.length > lastCountRef.current && lastMessage?.role === 'user';
    lastCountRef.current = messages.length;
    if (!scroller || isNewUserMessage) {
      el.scrollIntoView({ behavior: 'smooth', block: 'end' });
      return;
    }
    const distanceFromBottom =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distanceFromBottom < 260) {
      el.scrollIntoView({ behavior: 'auto', block: 'end' });
    }
  }, [messages.length, lastMessageLength, lastMessage?.role]);

  if (isLoadingConversation) {
    return <ConversationSkeleton />;
  }

  const lastMessageId = messages[messages.length - 1]?.id;

  return (
    <div
      className="mx-auto w-full max-w-[800px] space-y-6 px-4 py-6 sm:px-6 sm:py-8"
      role="log"
      aria-live="polite"
      aria-relevant="additions text"
    >
      {messages.map((message) => {
        if (message.role === 'user') {
          return <UserMessage key={message.id} content={message.content} />;
        }

        if (message.errorMessage) {
          return (
            <MessageError
              key={message.id}
              message={message.errorMessage}
              retryLabel={t.retry}
              onRetry={onRetryLastError}
            />
          );
        }

        const isLatest = message.id === lastMessageId;
        const activities = message.toolActivities ?? [];
        const uiParts = (message.uiParts ?? []).filter(part =>
          !(isLatest && message.taskIntent === 'phone_verification' &&
            (part as { type?: string })?.type === 'PhoneVerificationCard'));
        const sources = message.sources ?? [];
        const suggestions = message.suggestions ?? [];

        return (
          <AssistantMessage
            key={message.id}
            content={message.content}
            isStreaming={message.isStreaming}
            originLabel={
              message.origin === 'groq_live'
                ? 'Senfin AI'
                : 'Reference guidance'
            }
            copyLabel={t.copy}
            copiedLabel={t.copied}
            regenerateLabel={t.regenerate}
            feedback={message.feedback ?? null}
            onFeedback={(value) => onFeedback(message.id, value)}
            onRegenerate={() => onRegenerateMessage(message.id)}
          >
            {activities.some((act) => act.status === 'running') && (
              <div className="mt-2 mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden="true" />
                <span>Checking your details...</span>
              </div>
            )}

            {message.uiBlock ? (
              <div className="mt-3">
                <GenerativeUiRenderer
                  block={message.uiBlock}
                  onAskAiToExplain={onAskAiToExplain}
                  onRetry={onRetryLastError}
                  onOpenQuestionnaire={onOpenQuestionnaire}
                  onOpenMessages={onOpenMessages}
                />
              </div>
            ) : null}

            {uiParts.length > 0 && (
              <div className="mt-3 space-y-3">
                {uiParts.map((part, idx) => (
                  <GenerativeUiRenderer
                    key={`${message.id}-part-${idx}`}
                    block={part}
                    onAskAiToExplain={onAskAiToExplain}
                    onRetry={onRetryLastError}
                    onOpenQuestionnaire={onOpenQuestionnaire}
                    onOpenMessages={onOpenMessages}
                  />
                ))}
              </div>
            )}

            {isLatest && message.taskIntent && renderTask(message.taskIntent)}
            {message.saveFailed && <p role="status" className="mt-2 text-xs text-warning">This reply was not saved. Keep this tab open and check your connection.</p>}

            {sources.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border/70 pt-2.5 text-[11px] text-muted-foreground">
                <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                {sources.map((src) => (
                  <span
                    key={src.sourceId}
                    className="font-medium text-foreground/80"
                    title={src.excerpt}
                  >
                    {src.title}
                    {src.section ? ` · ${src.section}` : ''}
                  </span>
                ))}
              </div>
            )}

            {isLatest && !message.isStreaming && suggestions.length > 0 && onSelectSuggestion && (
              <ActionSuggestions
                items={suggestions}
                maxItems={3}
                label="Suggested next steps"
                onSelect={(sug) => onSelectSuggestion(sug.prompt)}
              />
            )}
          </AssistantMessage>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
