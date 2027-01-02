import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileUp,
  History,
  Lock,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

export function CorrectionOverviewCard({
  activeCount,
  explanation,
  applicantPercent,
  brokerPercent,
  onOpenCorrections,
}: {
  activeCount: number;
  explanation: string;
  applicantPercent: number;
  brokerPercent: number;
  onOpenCorrections?: () => void;
}) {
  return (
    <div className="rounded-xl border border-warning/30 bg-warning-surface p-4 text-sm">
      <div className="flex items-start gap-3">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-semibold text-foreground">
            {activeCount} formal broker correction{activeCount === 1 ? '' : 's'} requested
          </p>
          <p className="text-xs leading-relaxed text-warning-foreground">{explanation}</p>
          <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
            <div>
              <div className="flex justify-between text-muted-foreground">
                <span>Your completion</span>
                <span className="font-semibold text-foreground tabular-nums">{applicantPercent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/70">
                <div className="h-full bg-primary transition-all" style={{ width: `${applicantPercent}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-muted-foreground">
                <span>Broker acceptance</span>
                <span className="font-semibold text-foreground tabular-nums">{brokerPercent}%</span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-background/70">
                <div className="h-full bg-foreground/60 transition-all" style={{ width: `${brokerPercent}%` }} />
              </div>
            </div>
          </div>
          {onOpenCorrections && (
            <Button size="sm" variant="outline" onClick={onOpenCorrections} className="mt-1 h-8 text-xs">
              Review requested corrections
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function CorrectionItemCard({
  title,
  itemTypeLabel,
  categoryLabel,
  reason,
  statusLabel,
  staffAccepted,
}: {
  title: string;
  itemTypeLabel: string;
  categoryLabel: string;
  reason: string;
  statusLabel: string;
  staffAccepted?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-medium text-foreground">{title}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {categoryLabel} · {itemTypeLabel}
          </p>
        </div>
        <span
          className={cn(
            'shrink-0 text-[11px] font-medium whitespace-nowrap',
            staffAccepted ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {staffAccepted ? 'Accepted by broker' : statusLabel}
        </span>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{reason}</p>
    </div>
  );
}

export function CorrectionProgressCard({
  applicantCompleted,
  totalItems,
  pendingProcessing,
  staffAccepted,
}: {
  applicantCompleted: number;
  totalItems: number;
  pendingProcessing: number;
  staffAccepted: number;
}) {
  const applicantPct = totalItems > 0 ? Math.round((applicantCompleted / totalItems) * 100) : 0;
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 text-xs">
      <div className="flex items-center justify-between font-medium text-foreground">
        <span>Correction progress</span>
        <span className="tabular-nums">
          {applicantCompleted}/{totalItems} ready ({applicantPct}%)
        </span>
      </div>
      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary transition-all" style={{ width: `${applicantPct}%` }} />
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <span>Processing: {pendingProcessing}</span>
        <span>Broker accepted: {staffAccepted}/{totalItems}</span>
      </div>
    </div>
  );
}

export function TargetedFieldCorrectionForm({
  fieldLabel,
  previousMaskedValue,
  proposedMaskedValue,
  reason,
  lockedNote,
  onOpenCorrections,
}: {
  fieldLabel: string;
  previousMaskedValue: string;
  proposedMaskedValue?: string;
  reason: string;
  lockedNote?: string;
  onOpenCorrections?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">{fieldLabel}</p>
        <span className="inline-flex items-center gap-1 text-[11px] text-primary">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Editable scope
        </span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{reason}</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-surface p-2.5 text-xs">
        <div>
          <p className="text-[11px] text-muted-foreground">Submitted</p>
          <p className="mt-0.5 font-mono text-foreground">{previousMaskedValue}</p>
        </div>
        <div>
          <p className="text-[11px] text-muted-foreground">Proposed</p>
          <p className="mt-0.5 font-mono text-foreground">{proposedMaskedValue || 'Pending'}</p>
        </div>
      </div>
      {lockedNote && (
        <p className="mt-2 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
          {lockedNote}
        </p>
      )}
      {onOpenCorrections && (
        <Button size="sm" variant="outline" onClick={onOpenCorrections} className="mt-2.5 h-8 text-xs">
          Open targeted editor
        </Button>
      )}
    </div>
  );
}

export function AdditionalInformationForm({
  title,
  explanation,
  missingFieldsCount,
  onOpenCorrections,
}: {
  title: string;
  explanation: string;
  missingFieldsCount: number;
  onOpenCorrections?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <p className="font-medium text-foreground">{title}</p>
      <p className="mt-1 text-xs text-muted-foreground">{explanation}</p>
      <p className="mt-2 text-xs text-foreground">
        {missingFieldsCount} targeted item{missingFieldsCount === 1 ? '' : 's'} requested
      </p>
      {onOpenCorrections && (
        <Button size="sm" variant="outline" onClick={onOpenCorrections} className="mt-2.5 h-8 text-xs">
          Provide requested information
        </Button>
      )}
    </div>
  );
}

export function ClarificationResponseCard({
  reason,
  draftPreview,
  sent,
}: {
  reason: string;
  draftPreview?: string;
  sent?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <div className="flex items-center gap-2 font-medium text-foreground">
        <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
        Clarification response
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{reason}</p>
      {draftPreview && (
        <p className="mt-2 rounded-lg bg-surface p-2.5 text-xs text-foreground">{draftPreview}</p>
      )}
      <p className="mt-2 text-[11px] text-muted-foreground">
        {sent
          ? 'Sent by applicant — awaiting broker acceptance.'
          : 'Explicit applicant Send action required. Never sent automatically.'}
      </p>
    </div>
  );
}

export function CorrectionDiffCard({
  entries,
}: {
  entries: Array<{
    fieldLabel: string;
    previousMasked: string;
    proposedMasked: string;
    reason?: string;
    needsReconfirmation?: boolean;
  }>;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <p className="font-medium text-foreground">Before-and-after changes</p>
      <div className="mt-2.5 divide-y divide-border">
        {entries.map((e) => (
          <div key={e.fieldLabel} className="py-2 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-foreground">
              <span>{e.fieldLabel}</span>
              {e.needsReconfirmation && (
                <span className="text-[11px] text-warning">Reconfirm required</span>
              )}
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded bg-muted/60 px-2 py-1 text-muted-foreground">
                <span className="block text-[10px]">Before</span>
                <span className="font-mono text-foreground">{e.previousMasked}</span>
              </div>
              <div className="rounded bg-accent/60 px-2 py-1 text-accent-foreground">
                <span className="block text-[10px]">After</span>
                <span className="font-mono">{e.proposedMasked}</span>
              </div>
            </div>
            {e.reason && <p className="mt-1 text-[11px] text-muted-foreground">{e.reason}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function CorrectionValidationCard({
  blockingCount,
  warningCount,
  preservedCategoriesCount,
}: {
  blockingCount: number;
  warningCount: number;
  preservedCategoriesCount: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 text-xs">
      <div className="flex items-center gap-2 font-medium text-foreground">
        {blockingCount > 0 ? (
          <AlertTriangle className="h-4 w-4 text-warning" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
        )}
        <span>Incremental validation</span>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
        <span>Blocking: {blockingCount}</span>
        <span>Warnings: {warningCount}</span>
        <span>Preserved confirmations: {preservedCategoriesCount}</span>
      </div>
    </div>
  );
}

export function CorrectionConsentCard({
  consentTitle,
  requiresRenewal,
  reason,
}: {
  consentTitle: string;
  requiresRenewal: boolean;
  reason: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-xs">
      <p className="font-medium text-foreground">{consentTitle}</p>
      <p className="mt-1 text-muted-foreground">{reason}</p>
      <p className={cn('mt-1.5 font-medium', requiresRenewal ? 'text-warning' : 'text-primary')}>
        {requiresRenewal ? 'Renewed explicit acceptance required' : 'Existing consent remains valid'}
      </p>
    </div>
  );
}

export function CorrectionReadinessCard({
  readinessState,
  blockingItemsCount,
  reconfirmCount,
  onOpenCorrections,
}: {
  readinessState: string;
  blockingItemsCount: number;
  reconfirmCount: number;
  onOpenCorrections?: () => void;
}) {
  const ready = readinessState === 'ready_for_resubmission';
  return (
    <div
      className={cn(
        'rounded-xl border p-3.5 text-sm',
        ready ? 'border-primary/30 bg-accent/40' : 'border-border bg-surface-elevated',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">
          {ready ? 'Ready for resubmission review' : `Correction state: ${readinessState.replace(/_/g, ' ')}`}
        </p>
        {ready ? (
          <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
        ) : (
          <Clock className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Outstanding items: {blockingItemsCount} · Categories to reconfirm: {reconfirmCount}
      </p>
      {onOpenCorrections && (
        <Button size="sm" variant={ready ? 'default' : 'outline'} onClick={onOpenCorrections} className="mt-2.5 h-8 text-xs">
          {ready ? 'Review and resubmit' : 'Continue corrections'}
        </Button>
      )}
    </div>
  );
}

export function ResubmissionReviewCard({
  changedFieldsCount,
  replacedDocsCount,
  clarificationsCount,
  onOpenCorrections,
}: {
  changedFieldsCount: number;
  replacedDocsCount: number;
  clarificationsCount: number;
  onOpenCorrections?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <p className="font-medium text-foreground">Resubmission summary</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {changedFieldsCount} field update(s) · {replacedDocsCount} replacement document(s) · {clarificationsCount} clarification(s)
      </p>
      <p className="mt-2 text-[11px] text-muted-foreground">
        Explicit applicant authorization required before returning to Senfin broker review.
      </p>
      {onOpenCorrections && (
        <Button size="sm" onClick={onOpenCorrections} className="mt-2.5 h-8 text-xs">
          Open final review
        </Button>
      )}
    </div>
  );
}

export function ResubmissionSuccessCard({
  submissionReference,
  version,
  originalReference,
  brokerDisplayName,
}: {
  submissionReference: string;
  version: number;
  originalReference: string;
  brokerDisplayName: string;
}) {
  return (
    <div className="rounded-xl border border-primary/30 bg-accent/40 p-4 text-sm">
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-foreground">
            Corrections resubmitted (v{version})
          </p>
          <p className="font-mono text-xs text-foreground">{submissionReference}</p>
          <p className="text-xs text-muted-foreground">
            Linked to original {originalReference} and routed to {brokerDisplayName} for broker review continuity.
          </p>
        </div>
      </div>
    </div>
  );
}

export function SubmissionHistoryCard({
  versions,
}: {
  versions: Array<{
    version: number;
    reference: string;
    summary: string;
    submittedAt: string;
  }>;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 text-sm">
      <div className="flex items-center gap-2 font-medium text-foreground">
        <History className="h-4 w-4 text-primary" aria-hidden="true" />
        Submission version history
      </div>
      <ol className="mt-2.5 space-y-2 border-l border-border pl-3">
        {versions.map((v) => (
          <li key={v.reference} className="text-xs">
            <p className="font-medium text-foreground">
              v{v.version} · <span className="font-mono">{v.reference}</span>
            </p>
            <p className="text-muted-foreground">
              {v.summary} ({v.submittedAt})
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function CorrectionRecoveryCard({
  message,
  savedItemsCount,
  onResume,
}: {
  message: string;
  savedItemsCount: number;
  onResume?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-3.5 text-xs">
      <div className="flex items-center gap-2 font-medium text-foreground">
        <RefreshCw className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        Session recovery available
      </div>
      <p className="mt-1 text-muted-foreground">{message}</p>
      <p className="mt-1 text-foreground">{savedItemsCount} saved working change(s) ready to resume.</p>
      {onResume && (
        <Button size="sm" variant="outline" onClick={onResume} className="mt-2 h-7 text-xs">
          <FileUp className="mr-1 h-3 w-3" aria-hidden="true" />
          Resume correction
        </Button>
      )}
    </div>
  );
}
