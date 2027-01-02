import { ArrowUpRight } from 'lucide-react';
import { cn } from '@/src/lib/utils';

export interface ActionSuggestionItem {
  id: string;
  title: string;
  prompt: string;
  /** Optional allowlisted action kind for non-prompt UI controls. */
  kind?: 'prompt' | 'upload_document' | 'open_messages' | 'review_details';
}

interface ActionSuggestionsProps {
  items: ActionSuggestionItem[];
  onSelect: (item: ActionSuggestionItem) => void;
  label?: string;
  maxItems?: number;
  variant?: 'inline' | 'grid';
  className?: string;
}

/**
 * Consolidated UI family 1/12: ActionSuggestions.
 * Renders up to `maxItems` (default 3) calm, contextual next-step controls
 * without chip/pill spam or technical workflow jargon.
 */
export function ActionSuggestions({
  items,
  onSelect,
  label = 'Suggested next steps',
  maxItems = 3,
  variant = 'inline',
  className,
}: ActionSuggestionsProps) {
  const visible = items.slice(0, maxItems);
  if (visible.length === 0) {
    return null;
  }

  return (
    <div className={cn('mt-3.5', className)} role="group" aria-label={label}>
      {label ? (
        <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">{label}</p>
      ) : null}
      <div
        className={
          variant === 'grid'
            ? 'grid w-full grid-cols-1 gap-2.5 sm:grid-cols-2'
            : 'flex flex-wrap gap-2'
        }
      >
        {visible.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item)}
            className={cn(
              'group inline-flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-border bg-surface/70 text-left font-medium text-foreground transition-colors duration-150 hover:border-primary/45 hover:bg-accent/60 focus-visible:outline-2 focus-visible:outline-ring',
              variant === 'grid'
                ? 'min-h-[52px] w-full px-4 py-3 text-[13.5px]'
                : 'min-h-[36px] px-3.5 py-1.5 text-xs',
            )}
          >
            <span className="leading-snug">{item.title}</span>
            {variant === 'grid' ? (
              <ArrowUpRight
                className="h-4 w-4 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
                aria-hidden="true"
              />
            ) : null}
          </button>
        ))}
      </div>
    </div>
  );
}
