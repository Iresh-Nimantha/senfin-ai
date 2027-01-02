import { CheckCircle2, Download, LockKeyhole } from 'lucide-react';
import { Button } from '@/src/components/ui/button';

export interface SubmissionSuccessCardProps {
  submissionReference: string;
  submittedAt: string;
  statusLabel: string;
  brokerDisplayName: string;
  assignedAdviserName?: string | null;
  externalCdsNotice: string;
  snapshotHashPrefix?: string;
  isPreview?: boolean;
  onDownloadReceipt?: () => void;
  onTrackStatus?: () => void;
}

export function SubmissionSuccessCard({
  submissionReference,
  submittedAt,
  statusLabel,
  brokerDisplayName,
  assignedAdviserName,
  externalCdsNotice,
  snapshotHashPrefix,
  isPreview = false,
  onDownloadReceipt,
  onTrackStatus,
}: SubmissionSuccessCardProps) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start gap-2.5">
        <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">
            {isPreview ? 'Preview submission recorded locally' : 'Application submitted to Senfin'}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            Ref: <span className="font-medium text-foreground">{submissionReference}</span>
          </p>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-background p-3 text-xs sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">Status</dt>
          <dd className="mt-0.5 font-medium text-foreground">{statusLabel}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Submitted</dt>
          <dd className="mt-0.5 font-medium text-foreground tabular-nums">{submittedAt}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Broker</dt>
          <dd className="mt-0.5 font-medium text-foreground">{brokerDisplayName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Assigned adviser</dt>
          <dd className="mt-0.5 font-medium text-foreground">
            {assignedAdviserName || 'Pending staff assignment'}
          </dd>
        </div>
        {snapshotHashPrefix && (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Snapshot SHA-256</dt>
            <dd className="mt-0.5 font-mono text-[11px] text-foreground">{snapshotHashPrefix}</dd>
          </div>
        )}
      </dl>

      <p className="flex items-start gap-2 rounded-lg border border-border bg-surface px-2.5 py-2 text-[11px] text-muted-foreground">
        <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
        <span>{externalCdsNotice}</span>
      </p>

      {(onDownloadReceipt || onTrackStatus) && (
        <div className="flex flex-wrap gap-2">
          {onDownloadReceipt && (
            <Button size="sm" variant="outline" onClick={onDownloadReceipt}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Download acknowledgment
            </Button>
          )}
          {onTrackStatus && (
            <Button size="sm" onClick={onTrackStatus}>
              Track application
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
