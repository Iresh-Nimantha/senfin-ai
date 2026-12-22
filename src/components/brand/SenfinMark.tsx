import { useState } from 'react';
import { cn } from '@/src/lib/utils';

interface SenfinMarkProps {
  className?: string;
}

/**
 * Renders the official Senfin logo mark with a clean light surface frame
 * so contrast stays crisp in both light and dark themes.
 */
export function SenfinMark({ className }: SenfinMarkProps) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      className={cn(
        'inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white p-0.5',
        className,
      )}
    >
      {failed ? (
        <span className="text-[11px] font-bold tracking-tight text-[#087968]" aria-hidden="true">
          S
        </span>
      ) : (
        <img
          src="/senfin-logo.png"
          alt="Senfin"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-contain"
        />
      )}
    </span>
  );
}
