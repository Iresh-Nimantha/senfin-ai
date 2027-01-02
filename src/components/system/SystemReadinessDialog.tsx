import { useQuery } from '@tanstack/react-query';
import { AlertCircle, LockKeyhole, RotateCcw } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Skeleton } from '@/src/components/ui/skeleton';

interface SystemStatusPayload {
  framework: string;
  phase?: string;
  nextJsSupportedInRuntime: boolean;
  supabaseUrl: string;
  supabasePublishableKeyConfigured: boolean;
  directDatabaseAuditConnected?: boolean;
  groqConfigured: boolean;
  groqModelConfigured: string | null;
  liveOnboardingEnabled: boolean;
  documentUploadsEnabled: boolean;
  adaptiveFormsEnabled?: boolean;
  questionnaireRulesVersion?: string;
  validationEngineEnabled?: boolean;
  validationRulesetVersion?: string;
  authoritativeTableCount: number;
  migrationDraftsCount?: number;
  registeredToolNames: string[];
}

interface SystemReadinessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

async function fetchSystemStatus(): Promise<SystemStatusPayload> {
  const response = await fetch('/api/system/status');
  if (!response.ok) {
    throw new Error('Unable to load server readiness status.');
  }
  return (await response.json()) as SystemStatusPayload;
}

export function SystemReadinessDialog({
  open,
  onOpenChange,
}: SystemReadinessDialogProps) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['system-readiness'],
    queryFn: fetchSystemStatus,
    enabled: open,
    staleTime: 30_000,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>System security &amp; readiness</DialogTitle>
          <DialogDescription>
            Live server capability flags. No API keys or privileged credentials are exposed to the browser.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 space-y-4">
          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : isError || !data ? (
            <div
              role="alert"
              className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-3.5 text-sm"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
              <div className="flex-1">
                <p className="font-medium text-foreground">Status check failed</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  The server did not return readiness information.
                </p>
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retry
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="divide-y divide-border rounded-xl border border-border">
                {[
                  {
                    label: 'Runtime framework',
                    value: 'Vite + React 19 + Express (Next.js App Router unavailable in this container)',
                  },
                  {
                    label: 'Shared Supabase project',
                    value: data.supabaseUrl,
                  },
                  {
                    label: 'Direct DB inspection access',
                    value: data.directDatabaseAuditConnected
                      ? 'Connected'
                      : 'Unavailable in sandbox (read-only SQL prepared)',
                  },
                  {
                    label: 'Authoritative schema contract',
                    value: `${data.authoritativeTableCount} existing tables preserved`,
                  },
                  {
                    label: 'Reviewed migration drafts',
                    value: `${data.migrationDraftsCount ?? 15} review drafts plus conversation history migration 0016`,
                  },
                  {
                    label: 'Server-side Groq AI',
                    value: data.groqConfigured
                      ? `Configured (${data.groqModelConfigured})`
                      : 'Awaiting GROQ_API_KEY secret',
                  },
                  {
                    label: 'Adaptive forms (Phase 13)',
                    value: data.adaptiveFormsEnabled
                      ? `Enabled (rules v${data.questionnaireRulesVersion ?? '2026.13.1'})`
                      : 'Disabled',
                  },
                  {
                    label: 'Validation engine (Phase 14)',
                    value: data.validationEngineEnabled
                      ? `Enabled (rules v${data.validationRulesetVersion ?? '2026.14.1-rules'})`
                      : 'Disabled',
                  },
                  {
                    label: 'Live onboarding & uploads',
                    value:
                      data.liveOnboardingEnabled || data.documentUploadsEnabled
                        ? 'Enabled'
                        : 'Disabled pending RLS remediation',
                  },
                ].map((row) => (
                  <div
                    key={row.label}
                    className="flex flex-col gap-0.5 px-3.5 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  >
                    <span className="font-medium text-foreground">{row.label}</span>
                    <span className="text-muted-foreground sm:text-right break-all sm:break-normal tabular-nums">
                      {row.value}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-border bg-warning-surface p-3 text-xs leading-relaxed text-warning-foreground">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <p>
                  No production migrations have been executed. Run{' '}
                  <code className="font-mono text-[11px]">supabase/inspection/00_readonly_audit.sql</code>{' '}
                  and review <code className="font-mono text-[11px]">docs/database-security-audit.md</code>{' '}
                  and <code className="font-mono text-[11px]">docs/production-readiness-report.md</code>{' '}
                  before enabling live production traffic.
                </p>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
