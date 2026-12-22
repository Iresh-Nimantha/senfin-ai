import { useEffect, useRef, type FormEvent, type KeyboardEvent } from 'react';
import { ArrowUp, Paperclip, Square } from 'lucide-react';
import { Textarea } from '@/src/components/ui/textarea';
import type { UiDictionary } from '@/src/lib/i18n/dictionaries';
import { cn } from '@/src/lib/utils';

interface MessageComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  onAttachmentBlocked: () => void;
  showAttachmentControl?: boolean;
  isGenerating: boolean;
  disabled?: boolean;
  t: UiDictionary;
}

export function MessageComposer({
  value,
  onChange,
  onSubmit,
  onStop,
  onAttachmentBlocked,
  showAttachmentControl = true,
  isGenerating,
  disabled = false,
  t,
}: MessageComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) {
      return;
    }
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 180);
    el.style.height = `${nextHeight}px`;
  }, [value]);

  const canSend = value.trim().length > 0 && !isGenerating && !disabled;

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (canSend) {
      onSubmit();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        onSubmit();
      }
    }
  };

  return (
    <div className="shrink-0 bg-background px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-4">
      <form
        onSubmit={handleFormSubmit}
        className="mx-auto max-w-[800px]"
        aria-label={t.send}
      >
        <div
          className={cn(
            'rounded-[24px] border border-input bg-surface-elevated p-2 transition-colors focus-within:border-primary/70',
            disabled && 'opacity-70',
          )}
        >

          <div className="flex items-end gap-1.5">
            {showAttachmentControl && (
              <button
                type="button"
                aria-label="Add documents"
                title="Add documents"
                onClick={onAttachmentBlocked}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                <Paperclip className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            )}

            <label htmlFor="senfin-composer-input" className="sr-only">
              {t.composerPlaceholder}
            </label>
            <Textarea
              ref={textareaRef}
              id="senfin-composer-input"
              value={value}
              onChange={(event) => onChange(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.composerPlaceholder}
              disabled={disabled}
              rows={1}
              className={cn(
                'max-h-[180px] min-h-[40px] flex-1 overflow-y-auto py-2 text-[15px] placeholder:truncate',
                showAttachmentControl ? 'px-1' : 'pl-3 pr-1',
              )}
            />

            {isGenerating ? (
              <button
                type="button"
                onClick={onStop}
                aria-label={t.stop}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-foreground text-background transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                aria-label={t.send}
                className={cn(
                  'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring',
                  canSend
                    ? 'bg-primary text-primary-foreground hover:bg-primary-hover cursor-pointer'
                    : 'bg-muted text-muted-foreground cursor-not-allowed',
                )}
              >
                <ArrowUp className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <p className="mt-2 text-center text-[11px] leading-snug text-muted-foreground">
          {t.composerHint}
        </p>
      </form>
    </div>
  );
}
