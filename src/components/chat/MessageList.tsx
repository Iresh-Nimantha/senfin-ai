import { AgentActivity, toolStep } from '../AgentActivity';
import { useEffect, useRef } from 'react';
import { FileText } from 'lucide-react';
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


const cardsReplacedByTask: Record<string, readonly string[]> = {
  registration_start: ['RegistrationStepper', 'AuthenticationCard', 'PhoneVerificationCard'],
  registration_resume: ['RegistrationStepper', 'DraftRecoveryCard', 'PhoneVerificationCard'],
  phone_verification: ['PhoneVerificationCard'],
  document_upload: ['DocumentUploadCard', 'DocumentRequirementsCard'],
  extracted_information: ['ExtractedFieldsForm', 'SmartDefaultsReviewCard'],
  missing_information: ['MissingInformationForm', 'DynamicQuestionnaireCard'],
  application_review: ['ApplicationSummaryCard', 'ApplicationReadinessCard'],
};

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

  useEffect(() => {
    const end = bottomRef.current;
    const main = end?.closest('main');
    if (!main || !end?.parentElement) return;
    let follow = true;
    const track = () => { follow = main.scrollHeight - main.scrollTop - main.clientHeight < 110; };
    const observer = new ResizeObserver(() => {
      if (follow) main.scrollTop = main.scrollHeight;
    });
    observer.observe(end.parentElement);
    observer.observe(main);
    main.addEventListener('scroll', track, {passive:true});
    return () => { observer.disconnect(); main.removeEventListener('scroll',track); };
  }, [isLoadingConversation]);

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
        const replaced = isLatest && message.taskIntent ? cardsReplacedByTask[message.taskIntent] : undefined;
        const showPart = (part: unknown) => !replaced?.includes((part as { type?: string } | null)?.type ?? '');
        const uiParts = (message.uiParts ?? []).filter(showPart);
        const sources = message.sources ?? [];
        const suggestions = message.suggestions ?? [];

        return (
          <AssistantMessage
            key={message.id}
            content={message.content}
            isStreaming={message.isStreaming}
            thinking={message.thinking}
            originLabel={
              message.origin === 'groq_live'
                ? 'Senfin AI'
                : message.origin === 'application_state' ? 'Application status' : 'Reference guidance'
            }
            copyLabel={t.copy}
            copiedLabel={t.copied}
            regenerateLabel={t.regenerate}
            feedback={message.feedback ?? null}
            onFeedback={(value) => onFeedback(message.id, value)}
            onRegenerate={() => onRegenerateMessage(message.id)}
          >
            <AgentActivity key={activities.some(a=>a.status==='running') && message.isStreaming?'live':'done'}
              steps={activities.map(a=>toolStep(a,message.isStreaming))}/>

            {message.uiBlock && showPart(message.uiBlock) ? (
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
