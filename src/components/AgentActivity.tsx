import { useState } from 'react';
import { Check, Circle, Loader2, X, ChevronDown } from 'lucide-react';
import type { ToolActivityView } from '../lib/chat/types';

export type Step = {
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
};

export function toolStep(tool: ToolActivityView, streaming?: boolean): Step {
  const name = tool.toolName;
  const label = /profile|verification|preferences/.test(name)
    ? 'Checking your profile'
    : /missing|requirements|readiness/.test(name)
      ? 'Checking requirements'
      : /document|extraction/.test(name)
        ? 'Checking document status'
        : /application|registration|confirmed/.test(name)
          ? 'Checking your application'
          : /memory|conversation/.test(name)
            ? 'Checking saved context'
            : 'Checking your request';
  const status =
    tool.status === 'running'
      ? streaming
        ? 'running'
        : 'cancelled'
      : tool.status === 'completed'
        ? 'completed'
        : 'failed';
  return { label, status };
}

export function AgentActivity({ steps }: { steps: Step[] }) {
  const current = steps.find((s) => s.status === 'running');
  const [expanded, toggle] = useState<boolean>();
  if (!steps.length) return null;
  const open = expanded ?? !!current;
  const summary =
    current?.label ??
    (steps.some((s) => s.status === 'failed')
      ? 'Activity needs attention'
      : steps.some((s) => s.status === 'cancelled')
        ? 'Activity stopped'
        : steps.every((s) => s.status === 'completed')
          ? 'Completed'
          : 'Pending');
  return (
    <div className="my-2 text-xs text-muted-foreground">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => toggle(!open)}
        className="flex min-h-9 items-center gap-2 rounded-md hover:text-foreground"
      >
        <span role="status">
          {summary} · {steps.length}
        </span>
        <ChevronDown size={14} className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <ol className="activity-list">
          {steps.map(({ label, status }, i) => {
            const Icon =
              status === 'running'
                ? Loader2
                : status === 'pending'
                  ? Circle
                  : status === 'completed'
                    ? Check
                    : X;
            return (
              <li key={i} className="relative py-1.5 pl-5">
                <Icon
                  aria-hidden
                  size={14}
                  className={
                    'absolute -left-[7px] bg-background ' +
                    (status === 'running'
                      ? 'motion-safe:animate-spin'
                      : status === 'completed'
                        ? 'activity-check text-primary'
                        : status==='pending'?'text-muted-foreground':'text-destructive')
                  }
                />
                {label}
                <span className={['failed', 'cancelled'].includes(status) ? '' : 'sr-only'}>
                  {' '}
                  · {status}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
