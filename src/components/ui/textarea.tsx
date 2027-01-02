import * as React from 'react';
import { cn } from '@/src/lib/utils';

export type TextFieldAreaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement>;

/**
 * Multi-line text input styled for the Senfin conversational composer.
 */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextFieldAreaProps>(
  function SenfinTextarea({ className, rows = 1, ...restProps }, forwardedRef) {
    return (
      <textarea
        ref={forwardedRef}
        rows={rows}
        className={cn(
          'block w-full resize-none border-0 bg-transparent text-[15px] leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none disabled:cursor-not-allowed disabled:opacity-60',
          className,
        )}
        {...restProps}
      />
    );
  },
);
