import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  LockKeyhole,
  Phone,
  RotateCcw,
  ShieldCheck,
  Upload,
  User,
  UserCheck,
} from 'lucide-react';
import type { z } from 'zod';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { UI_ONBOARDING_STAGES } from '@/src/lib/onboarding/stage-mapping';
import type {
  adviserCardPropsSchema,
  applicationStatusCardPropsSchema,
  applicationSummaryCardPropsSchema,
  authenticationCardPropsSchema,
  categoryConfirmationCardPropsSchema,
  correctionRequestCardPropsSchema,
  documentPreviewCardPropsSchema,
  documentQualityCardPropsSchema,
  documentRequirementsCardPropsSchema,
  documentUploadCardPropsSchema,
  errorRecoveryCardPropsSchema,
  extractionProgressCardPropsSchema,
  fieldConflictCardPropsSchema,
  humanMessageCardPropsSchema,
  notificationCardPropsSchema,
  phoneVerificationCardPropsSchema,
  registrationStepperPropsSchema,
  submissionReadinessCardPropsSchema,
} from '@/src/lib/generative-ui/schemas';
import { cn } from '@/src/lib/utils';

export function AuthenticationCard({
  state,
  displayName,
  email,
  errorMessage,
  guestMessageCount = 0,
  guestLimit = 3,
}: z.infer<typeof authenticationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            {state === 'authenticated'
              ? `Signed in as ${displayName || 'Applicant'}`
              : state === 'session_expired'
                ? 'Session expired'
                : 'Sign in with Google'}
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state === 'guest' &&
              `Guest preview (${guestMessageCount}/${guestLimit} messages — enforced server-side when backend auth connects).`}
            {state === 'google_sign_in' &&
              'Continue securely with Supabase Auth Google OAuth. Your current chat can be preserved.'}
            {state === 'loading' && 'Verifying authentication session...'}
            {state === 'failure' && (errorMessage || 'Authentication failed. Please try again.')}
            {state === 'authenticated' && (email || 'Authenticated via Supabase Auth')}
            {state === 'session_expired' && 'Please sign in again to continue securely.'}
          </p>
        </div>
        <LockKeyhole className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      </div>
      {state !== 'authenticated' && (
        <Button size="sm" disabled={state === 'loading'} variant="outline" className="w-full sm:w-auto">
          {state === 'loading' ? 'Connecting...' : 'Continue with Google'}
        </Button>
      )}
    </div>
  );
}

export function PhoneVerificationCard({
  state,
  enteredPhone,
  verifiedPhone,
  resendCooldownSeconds = 0,
  errorMessage,
}: z.infer<typeof phoneVerificationCardPropsSchema>) {
  const [otp, setOtp] = useState('');
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start gap-2">
        <Phone className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <h4 className="text-sm font-semibold text-foreground">
            {state === 'verified' ? 'Phone number verified' : 'Verify mobile ownership'}
          </h4>
          <p className="text-xs text-muted-foreground">
            {state === 'verified' && `Verified: ${verifiedPhone || 'Confirmed via OTP'}`}
            {state === 'required' && 'Link a Sri Lankan mobile number via OTP before submission.'}
            {state === 'otp_entry' && `Enter the 6-digit code sent to ${enteredPhone || 'your number'}.`}
            {state === 'cooldown' &&
              `Resend available in ${resendCooldownSeconds}s.`}
            {state === 'invalid_otp' && (errorMessage || 'Incorrect OTP code. Please retry.')}
          </p>
        </div>
      </div>

      {(state === 'otp_entry' || state === 'invalid_otp') && (
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            aria-label="One-time verification code"
            inputMode="numeric"
            maxLength={6}
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            placeholder="000000"
            className="tabular-nums sm:w-40"
          />
          <Button size="sm" disabled={otp.length < 6}>
            Verify code (gated)
          </Button>
        </div>
      )}
    </div>
  );
}

export function RegistrationStepper({
  currentUiStage,
  mappedDbStage,
  status,
}: z.infer<typeof registrationStepperPropsSchema>) {
  const activeIdx = UI_ONBOARDING_STAGES.findIndex((s) => s.id === currentUiStage);
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-foreground">
          {status === 'paused' ? 'Registration paused' : 'Registration progress'}
        </span>
        <span className="text-muted-foreground tabular-nums">DB stage: {mappedDbStage}</span>
      </div>
      <ol className="senfin-scroll mt-2.5 flex items-center gap-1.5 overflow-x-auto">
        {UI_ONBOARDING_STAGES.map((stage, i) => (
          <li
            key={stage.id}
            className={cn(
              'shrink-0 rounded-md px-2.5 py-1 text-[11px] font-medium whitespace-nowrap',
              i === activeIdx
                ? 'bg-accent text-accent-foreground'
                : 'text-muted-foreground bg-muted/50',
            )}
          >
            {stage.order}. {stage.shortLabel === 'Review and submit' ? 'Review' : stage.shortLabel}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function DocumentRequirementsCard({
  items,
}: z.infer<typeof documentRequirementsCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <h4 className="text-sm font-semibold text-foreground">Required documents</h4>
      <div className="divide-y divide-border">
        {items.map((item) => (
          <div key={item.documentType} className="py-2.5 first:pt-1 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">{item.title}</span>
              <span className="text-[11px] text-muted-foreground">
                {item.required ? 'Required' : 'Conditional'} · {item.acceptedFormats} · {item.maxSizeLabel}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">{item.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DocumentUploadCard({
  title,
  explanation,
  acceptedFormats,
  maxSizeLabel,
  required,
  uploadsEnabled = false,
  disabledReason,
  uploadProgress,
  state = 'idle',
  errorMessage,
}: z.infer<typeof documentUploadCardPropsSchema>) {
  const [selectedName, setSelectedName] = useState<string | null>(null);
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {required ? 'Required' : 'Conditional'} · {acceptedFormats} · Max {maxSizeLabel}
          </p>
        </div>
        <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">{explanation}</p>

      <div className="rounded-lg border border-dashed border-border bg-surface p-3.5 text-center space-y-2">
        <p className="text-xs text-muted-foreground">
          {uploadsEnabled
            ? selectedName
              ? `Selected: ${selectedName}`
              : 'Drag and drop file here, browse, or capture using camera'
            : disabledReason || 'Uploads stay disabled until database security verification completes.'}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Browse
            <input
              type="file"
              disabled={!uploadsEnabled}
              onChange={(e) => setSelectedName(e.target.files?.[0]?.name ?? null)}
              className="sr-only"
            />
          </label>
          <label className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer">
            <Camera className="h-3.5 w-3.5" aria-hidden="true" />
            Camera
            <input
              type="file"
              accept="image/*"
              capture="environment"
              disabled={!uploadsEnabled}
              onChange={(e) => setSelectedName(e.target.files?.[0]?.name ?? null)}
              className="sr-only"
            />
          </label>
        </div>
        {state === 'uploading' && typeof uploadProgress === 'number' && (
          <div className="mx-auto mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-[width] duration-150"
              style={{ width: `${Math.min(100, Math.max(0, uploadProgress))}%` }}
            />
          </div>
        )}
        {state === 'error' && errorMessage && (
          <p role="alert" className="text-xs text-destructive">
            {errorMessage}
          </p>
        )}
      </div>
    </div>
  );
}

export function DocumentPreviewCard({
  title,
  fileName,
  sizeLabel,
  uploadedAtLabel,
}: z.infer<typeof documentPreviewCardPropsSchema>) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-elevated p-3.5">
      <div className="flex min-w-0 items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
          <FileText className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{title}</p>
          <p className="truncate text-[11px] text-muted-foreground tabular-nums">
            {fileName} · {sizeLabel} · {uploadedAtLabel}
          </p>
        </div>
      </div>
    </div>
  );
}

export function DocumentQualityCard({
  documentTitle,
  verdict,
  checks,
}: z.infer<typeof documentQualityCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{documentTitle}</h4>
        <span className="text-xs font-medium text-muted-foreground">
          {verdict === 'clear' ? 'Clear' : verdict === 'needs_retake' ? 'Needs retake' : 'Unreadable'}
        </span>
      </div>
      <ul className="space-y-1.5 text-xs">
        {checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2">
            {c.passed ? (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            ) : (
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            )}
            <span>
              <strong className="text-foreground">{c.label}:</strong>{' '}
              <span className="text-muted-foreground">{c.note}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const PROCESSING_STAGE_LABEL: Record<string, string> = {
  uploading: 'Document received',
  queued: 'Queued for processing',
  checking_quality: 'Preparing document',
  extracting_text: 'Reading document text',
  analyzing_ai: 'Analyzing document layout',
  comparing_evidence: 'Comparing results',
  validating_fields: 'Extracting information',
  saving_results: 'Preparing applicant review',
  completed: 'Completed',
  partially_completed: 'Partially completed',
  needs_review: 'Needs applicant review',
  failed: 'Processing failed',
};

const EXTRACTION_MILESTONE_ORDER = [
  { key: 'uploading', label: 'Document received' },
  { key: 'checking_quality', label: 'Preparing document' },
  { key: 'extracting_text', label: 'Reading document text' },
  { key: 'analyzing_ai', label: 'Analyzing document layout' },
  { key: 'validating_fields', label: 'Extracting information' },
  { key: 'comparing_evidence', label: 'Comparing results' },
  { key: 'saving_results', label: 'Preparing applicant review' },
] as const;

export function ExtractionProgressCard({
  documentTitle,
  stage,
  note,
  isSyntheticPreview,
}: z.infer<typeof extractionProgressCardPropsSchema>) {
  const activeIdx = EXTRACTION_MILESTONE_ORDER.findIndex((m) => m.key === stage);
  const isTerminalDone = stage === 'completed' || stage === 'needs_review' || stage === 'partially_completed';
  const isFailed = stage === 'failed';

  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
          <Clock className={cn('h-4 w-4 shrink-0', isFailed ? 'text-destructive' : 'text-primary')} aria-hidden="true" />
          {documentTitle}
        </span>
        <span className="text-xs font-medium text-muted-foreground">
          {PROCESSING_STAGE_LABEL[stage] ?? stage}
        </span>
      </div>

      {!isTerminalDone && !isFailed && (
        <div
          role="progressbar"
          aria-valuetext={PROCESSING_STAGE_LABEL[stage] ?? stage}
          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
        >
          <div className="h-full w-2/5 rounded-full bg-primary animate-pulse" />
        </div>
      )}

      <ol className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-[11px]">
        {EXTRACTION_MILESTONE_ORDER.map((step, idx) => {
          const completed = isTerminalDone || (activeIdx >= 0 && idx < activeIdx);
          const current = !isTerminalDone && !isFailed && idx === activeIdx;
          return (
            <li
              key={step.key}
              className={cn(
                'flex items-center gap-1.5',
                completed
                  ? 'text-foreground'
                  : current
                    ? 'font-medium text-primary'
                    : 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'inline-block h-1.5 w-1.5 rounded-full shrink-0',
                  completed ? 'bg-primary' : current ? 'bg-primary animate-pulse' : 'bg-border',
                )}
              />
              <span>{step.label}</span>
            </li>
          );
        })}
      </ol>

      <p className="text-xs text-muted-foreground">
        {note || 'You can keep asking questions while processing runs.'}
        {isSyntheticPreview ? ' · Synthetic UI state' : ''}
      </p>
    </div>
  );
}

export function FieldConflictCard({
  label,
  candidates,
  severity,
  onResolve,
  onInspectEvidence,
  onReplaceDocument,
  onRequestStaffHelp,
}: z.infer<typeof fieldConflictCardPropsSchema> & {
  severity?: 'informational' | 'warning' | 'blocking' | 'requires_staff_review';
  onResolve?: (value: string) => void;
  onInspectEvidence?: (evidenceRef: string) => void;
  onReplaceDocument?: () => void;
  onRequestStaffHelp?: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualValue, setManualValue] = useState('');

  const severityLabel =
    severity === 'blocking'
      ? 'Action required'
      : severity === 'requires_staff_review'
        ? 'Staff review recommended'
        : severity === 'informational'
          ? 'Please confirm format'
          : 'Review difference';

  return (
    <div className="rounded-xl border border-border bg-warning-surface/70 p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-foreground">Resolve conflict: {label}</h4>
            <p className="text-xs text-muted-foreground">
              Different sources reported different values. Select or enter the accurate one explicitly.
            </p>
          </div>
        </div>
        <span className="text-[11px] font-medium text-muted-foreground shrink-0">
          {severityLabel}
        </span>
      </div>

      <div className="space-y-1.5">
        {candidates.map((cand) => (
          <div
            key={`${cand.source}-${cand.value}`}
            className={cn(
              'flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs transition-colors',
              selected === cand.value
                ? 'border-primary bg-accent text-accent-foreground'
                : 'border-border bg-background text-foreground',
            )}
          >
            <button
              type="button"
              onClick={() => {
                setSelected(cand.value);
                onResolve?.(cand.value);
              }}
              aria-pressed={selected === cand.value}
              className="flex flex-1 items-center justify-between gap-2 text-left cursor-pointer min-w-0"
            >
              <span className="font-medium break-words">{cand.value}</span>
              <span className="text-[11px] text-muted-foreground shrink-0">{cand.source}</span>
            </button>
            {cand.evidenceRef && onInspectEvidence && (
              <button
                type="button"
                onClick={() => onInspectEvidence(cand.evidenceRef!)}
                className="text-[11px] font-medium text-primary hover:underline cursor-pointer shrink-0"
              >
                View evidence
              </button>
            )}
          </div>
        ))}
      </div>

      {manualOpen ? (
        <div className="space-y-2 rounded-lg border border-border bg-background p-2.5">
          <label htmlFor={`conflict-manual-${label}`} className="text-[11px] font-medium text-foreground">
            Enter corrected value
          </label>
          <input
            id={`conflict-manual-${label}`}
            type="text"
            value={manualValue}
            onChange={(e) => setManualValue(e.target.value)}
            className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setManualOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={!manualValue.trim()}
              onClick={() => {
                const v = manualValue.trim();
                if (!v) return;
                setSelected(v);
                setManualOpen(false);
                onResolve?.(v);
              }}
            >
              Save value
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <Button size="sm" variant="outline" onClick={() => setManualOpen(true)}>
            Enter correction
          </Button>
          {onReplaceDocument && (
            <Button size="sm" variant="outline" onClick={onReplaceDocument}>
              Replace document
            </Button>
          )}
          {onRequestStaffHelp && (
            <Button size="sm" variant="ghost" onClick={onRequestStaffHelp}>
              Ask broker staff
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function CategoryConfirmationCard({
  title,
  summaryItems,
  confirmed: initialConfirmed,
  snapshotHashPrefix,
  invalidatedReason,
}: z.infer<typeof categoryConfirmationCardPropsSchema>) {
  const [confirmed, setConfirmed] = useState(initialConfirmed);
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        {snapshotHashPrefix && (
          <span className="text-[11px] text-muted-foreground tabular-nums">
            Snapshot {snapshotHashPrefix}
          </span>
        )}
      </div>
      {invalidatedReason && (
        <p role="alert" className="text-xs text-destructive">
          {invalidatedReason}
        </p>
      )}
      <dl className="divide-y divide-border text-xs">
        {summaryItems.map((item) => (
          <div key={item.label} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">{item.label}</dt>
            <dd className="font-medium text-foreground text-right">{item.value}</dd>
          </div>
        ))}
      </dl>
      <div className="flex justify-end">
        <Button
          size="sm"
          variant={confirmed ? 'accent' : 'default'}
          onClick={() => setConfirmed((prev) => !prev)}
        >
          {confirmed ? 'Confirmed (preview)' : 'Confirm category'}
        </Button>
      </div>
    </div>
  );
}

export function ApplicationSummaryCard({
  referenceLabel,
  statusLabel,
  sections,
}: z.infer<typeof applicationSummaryCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{referenceLabel}</h4>
        <span className="text-xs text-muted-foreground">{statusLabel}</span>
      </div>
      <div className="divide-y divide-border text-xs">
        {sections.map((section) => (
          <div key={section.title} className="flex items-start justify-between gap-3 py-2">
            <div>
              <p className="font-medium text-foreground">{section.title}</p>
              <p className="text-muted-foreground">{section.note}</p>
            </div>
            <span className={cn('shrink-0 font-medium', section.complete ? 'text-primary' : 'text-muted-foreground')}>
              {section.complete ? 'Ready' : 'Pending'}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SubmissionReadinessCard({
  blockers,
  readyItems,
  canSubmit,
}: z.infer<typeof submissionReadinessCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <h4 className="text-sm font-semibold text-foreground">Submission readiness</h4>
      {readyItems.length > 0 && (
        <ul className="space-y-1 text-xs text-foreground">
          {readyItems.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      )}
      {blockers.length > 0 && (
        <ul className="space-y-1 text-xs text-warning-foreground">
          {blockers.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0" aria-hidden="true" />
              {item}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p className="text-[11px] text-muted-foreground">
          Broker submission does not equal official CDS account approval.
        </p>
        <Button size="sm" disabled={!canSubmit}>
          {canSubmit ? 'Submit application' : 'Resolve blockers first'}
        </Button>
      </div>
    </div>
  );
}

export function ApplicationStatusCard({
  applicationReference,
  status,
  dbStage,
  updatedAtLabel,
  note,
}: z.infer<typeof applicationStatusCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground tabular-nums">{applicationReference}</h4>
        <span className="text-xs font-medium text-primary">{status.replace(/_/g, ' ')}</span>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        Stage: {dbStage} · Updated {updatedAtLabel}
      </p>
      {note && <p className="text-xs text-foreground pt-1">{note}</p>}
    </div>
  );
}

export function AdviserCard({
  name,
  branch,
  brokerCompany,
  licenseRef,
  email,
  phone,
}: z.infer<typeof adviserCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 flex items-start gap-3">
      <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
        <UserCheck className="h-5 w-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1 text-xs space-y-0.5">
        <p className="text-sm font-semibold text-foreground">{name}</p>
        <p className="text-muted-foreground">
          {brokerCompany} · {branch}
        </p>
        {licenseRef && <p className="text-muted-foreground tabular-nums">License: {licenseRef}</p>}
        {(email || phone) && (
          <p className="text-foreground pt-1">
            {[email, phone].filter(Boolean).join(' · ')}
          </p>
        )}
      </div>
    </div>
  );
}

export function NotificationCard({
  title,
  body,
  timestampLabel,
}: z.infer<typeof notificationCardPropsSchema>) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-elevated p-3.5 text-xs">
      <Bell className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="font-semibold text-foreground">{title}</p>
          <span className="shrink-0 text-[11px] text-muted-foreground">{timestampLabel}</span>
        </div>
        <p className="mt-1 leading-relaxed text-muted-foreground">{body}</p>
      </div>
    </div>
  );
}

/**
 * Clearly separates human Senfin staff messages from AI-generated replies.
 */
export function HumanMessageCard({
  senderName,
  senderRole,
  originalMessage,
  sentAtLabel,
  onAskAiToExplain,
}: z.infer<typeof humanMessageCardPropsSchema> & {
  onAskAiToExplain?: (text: string) => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <User className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          {senderName} · <span className="font-normal text-muted-foreground">{senderRole} (Human staff)</span>
        </span>
        <span className="text-[11px] text-muted-foreground shrink-0">{sentAtLabel}</span>
      </div>
      <p className="text-sm leading-relaxed text-foreground">{originalMessage}</p>
      {onAskAiToExplain && (
        <button
          type="button"
          onClick={() => onAskAiToExplain(originalMessage)}
          className="text-xs font-medium text-primary underline underline-offset-2 cursor-pointer"
        >
          Ask assistant to explain this message
        </button>
      )}
    </div>
  );
}

export function CorrectionRequestCard({
  title,
  requestedBy,
  reason,
  targetFieldLabel,
  statusLabel,
}: z.infer<typeof correctionRequestCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-warning-surface/60 p-4 space-y-1.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
          <ShieldCheck className="h-4 w-4 text-warning" aria-hidden="true" />
          {title}
        </span>
        <span className="text-muted-foreground">{statusLabel}</span>
      </div>
      <p className="text-muted-foreground">
        Requested by {requestedBy} · Field: <strong className="text-foreground">{targetFieldLabel}</strong>
      </p>
      <p className="text-foreground leading-relaxed pt-0.5">{reason}</p>
    </div>
  );
}

export function ErrorRecoveryCard({
  title,
  message,
  retryLabel = 'Retry',
  canRetry = true,
  onRetry,
}: z.infer<typeof errorRecoveryCardPropsSchema> & {
  onRetry?: () => void;
}) {
  return (
    <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-2">
      <div className="flex items-start gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
        <div>
          <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{message}</p>
        </div>
      </div>
      {canRetry && (
        <Button size="sm" variant="outline" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
