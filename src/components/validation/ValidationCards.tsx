import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  FileWarning,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

export function ValidationSummaryCard({
  blockingCount,
  warningCount,
  pendingCount,
  staffReviewCount,
  passedCount,
  rulesVersion,
  onRunValidation,
}: {
  blockingCount: number;
  warningCount: number;
  pendingCount: number;
  staffReviewCount: number;
  passedCount: number;
  rulesVersion: string;
  onRunValidation?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">Validation summary</h4>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          Rules v{rulesVersion}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5 text-xs">
        <div className="rounded-lg border border-border bg-background p-2.5">
          <p className="text-muted-foreground">Passed</p>
          <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">{passedCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-background p-2.5">
          <p className="text-muted-foreground">Blocking</p>
          <p className={cn('mt-0.5 text-base font-semibold tabular-nums', blockingCount > 0 ? 'text-destructive' : 'text-foreground')}>
            {blockingCount}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-background p-2.5">
          <p className="text-muted-foreground">Warnings</p>
          <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">{warningCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-background p-2.5">
          <p className="text-muted-foreground">Pending</p>
          <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">{pendingCount}</p>
        </div>
        <div className="rounded-lg border border-border bg-background p-2.5 col-span-2 sm:col-span-1">
          <p className="text-muted-foreground">Staff review</p>
          <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">{staffReviewCount}</p>
        </div>
      </div>
      {onRunValidation && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={onRunValidation}>
            Revalidate application
          </Button>
        </div>
      )}
    </div>
  );
}

export function ValidationIssueCard({
  title,
  message,
  severity,
  categoryLabel,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  severity: 'informational' | 'warning' | 'blocking' | 'requires_staff_review' | 'pending' | 'system_unavailable';
  categoryLabel: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const isBlocking = severity === 'blocking' || severity === 'system_unavailable';
  const isReview = severity === 'requires_staff_review';
  const Icon = isBlocking
    ? AlertCircle
    : severity === 'pending'
      ? Clock
      : isReview
        ? ShieldAlert
        : AlertTriangle;

  return (
    <div
      role={isBlocking ? 'alert' : undefined}
      className={cn(
        'rounded-xl border p-3.5 space-y-2',
        isBlocking
          ? 'border-destructive/30 bg-destructive/5'
          : 'border-border bg-warning-surface/60',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <Icon
            className={cn('mt-0.5 h-4 w-4 shrink-0', isBlocking ? 'text-destructive' : 'text-warning')}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">{title}</p>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{message}</p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-muted-foreground shrink-0">
          {categoryLabel}
        </span>
      </div>
      {actionLabel && onAction && (
        <div className="flex justify-end">
          <Button size="sm" variant="outline" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

export function FieldCorrectionCard({
  fieldLabel,
  reason,
  currentMaskedValue,
  invalidationWarning,
  onOpenCorrection,
}: {
  fieldLabel: string;
  reason: string;
  currentMaskedValue?: string;
  invalidationWarning?: string;
  onOpenCorrection?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex items-start gap-2">
        <Edit3 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-foreground">Correction needed: {fieldLabel}</h4>
          <p className="mt-0.5 text-xs text-muted-foreground">{reason}</p>
          {currentMaskedValue && (
            <p className="mt-1 text-xs text-foreground tabular-nums">
              Current value: {currentMaskedValue}
            </p>
          )}
        </div>
      </div>
      {invalidationWarning && (
        <p className="text-[11px] text-warning-foreground">{invalidationWarning}</p>
      )}
      <div className="flex justify-end">
        <Button size="sm" variant="outline" onClick={onOpenCorrection}>
          Review & correct
        </Button>
      </div>
    </div>
  );
}

export function DocumentReplacementCard({
  documentTitle,
  reason,
  preservesHistory = true,
  uploadsEnabled = false,
  onReplace,
}: {
  documentTitle: string;
  reason: string;
  preservesHistory?: boolean;
  uploadsEnabled?: boolean;
  onReplace?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex items-start gap-2">
        <FileWarning className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <h4 className="text-sm font-semibold text-foreground">Replace document: {documentTitle}</h4>
          <p className="mt-0.5 text-xs text-muted-foreground">{reason}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>{preservesHistory ? 'Previous document version stays preserved.' : 'New upload replaces active version.'}</span>
        <Button size="sm" variant="outline" disabled={!uploadsEnabled} onClick={onReplace}>
          {uploadsEnabled ? 'Upload replacement' : 'Uploads gated'}
        </Button>
      </div>
    </div>
  );
}

export function PendingProcessingCard({
  title,
  note,
  pendingJobsCount,
}: {
  title: string;
  note: string;
  pendingJobsCount: number;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
          <Clock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          {title}
        </span>
        <span className="text-xs text-muted-foreground tabular-nums">
          {pendingJobsCount} pending
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{note}</p>
    </div>
  );
}

export function StaffReviewRequiredCard({
  title,
  reason,
  categoryLabel,
}: {
  title: string;
  reason: string;
  categoryLabel: string;
}) {
  return (
    <div className="rounded-xl border border-border bg-warning-surface/60 p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
          <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          {title}
        </span>
        <span className="text-[11px] text-muted-foreground shrink-0">{categoryLabel}</span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{reason}</p>
      <p className="text-[11px] text-foreground">
        An AI assistant cannot approve this item. Senfin compliance staff will review it.
      </p>
    </div>
  );
}

export function ApplicationReadinessCard({
  readinessState,
  blockingCount,
  unconfirmedCategoriesCount,
  staffReviewCount,
  finalSubmissionEnabled = false,
  onOpenReadiness,
}: {
  readinessState:
    | 'incomplete'
    | 'processing'
    | 'blocked'
    | 'requires_review'
    | 'ready_for_final_review'
    | 'unavailable';
  blockingCount: number;
  unconfirmedCategoriesCount: number;
  staffReviewCount: number;
  finalSubmissionEnabled?: boolean;
  onOpenReadiness?: () => void;
}) {
  const ready = readinessState === 'ready_for_final_review';
  const labelMap: Record<typeof readinessState, string> = {
    incomplete: 'Incomplete — remaining details needed',
    processing: 'Processing documents',
    blocked: 'Blocked — resolve required issues',
    requires_review: 'Manual staff review required',
    ready_for_final_review: 'Ready for final review (Phase 15)',
    unavailable: 'Validation status unavailable',
  };

  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          {ready ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          )}
          <div>
            <h4 className="text-sm font-semibold text-foreground">Application readiness</h4>
            <p className="mt-0.5 text-xs text-muted-foreground">{labelMap[readinessState]}</p>
          </div>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
          {blockingCount} blocking · {unconfirmedCategoriesCount} unconfirmed · {staffReviewCount} review
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-muted-foreground">
          {finalSubmissionEnabled
            ? 'Final submission enabled.'
            : 'Consent and external CDS submission remain gated for Phase 15.'}
        </p>
        {onOpenReadiness && (
          <Button size="sm" variant={ready ? 'default' : 'outline'} onClick={onOpenReadiness}>
            Open readiness check
          </Button>
        )}
      </div>
    </div>
  );
}
