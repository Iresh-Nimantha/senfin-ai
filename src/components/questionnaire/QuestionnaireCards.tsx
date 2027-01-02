import { AlertTriangle, CheckCircle2, FileText, Info, RotateCcw, ShieldAlert } from 'lucide-react';
import { z } from 'zod';
import { Button } from '@/src/components/ui/button';
import type {
  addressFormCardPropsSchema,
  categoryInformationCardPropsSchema,
  categoryReviewCardPropsSchema,
  complianceQuestionCardPropsSchema,
  conditionalQuestionCardPropsSchema,
  draftRecoveryCardPropsSchema,
  dynamicQuestionnaireCardPropsSchema,
  employmentInformationCardPropsSchema,
  financialInformationCardPropsSchema,
  searchableReferenceSelectPropsSchema,
  taxInformationCardPropsSchema,
} from '@/src/lib/generative-ui/schemas';

export function DynamicQuestionnaireCard({
  title,
  description,
  rulesVersion,
  requiredTotal,
  requiredCompleted,
  missingCount,
  suggestedCount,
  percentage,
  isPreview,
  onOpenQuestionnaire,
}: z.infer<typeof dynamicQuestionnaireCardPropsSchema> & {
  onOpenQuestionnaire?: () => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>
        </div>
        <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
          v{rulesVersion}
          {isPreview ? ' · Preview' : ''}
        </span>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground tabular-nums">
          <span>
            {requiredCompleted}/{requiredTotal} required confirmed
          </span>
          <span className="font-medium text-foreground">{percentage}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary transition-all duration-200"
            style={{ width: `${Math.min(100, Math.max(0, percentage))}%` }}
          />
        </div>
        <p className="text-[11px] text-muted-foreground tabular-nums">
          {missingCount} missing · {suggestedCount} suggested awaiting confirmation
        </p>
      </div>

      {onOpenQuestionnaire && (
        <div className="flex justify-end">
          <Button type="button" size="sm" onClick={onOpenQuestionnaire}>
            Open questionnaire
          </Button>
        </div>
      )}
    </section>
  );
}

export function CategoryInformationCard({
  title,
  completedCount,
  requiredCount,
  missingCount,
  status,
  confirmationInvalidated,
}: z.infer<typeof categoryInformationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {completedCount}/{requiredCount} · {status.replace(/_/g, ' ')}
        </span>
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {missingCount > 0 ? `${missingCount} required field(s) remaining` : 'All required fields entered'}
      </p>
      {confirmationInvalidated && (
        <p className="flex items-center gap-1.5 text-[11px] text-warning-foreground">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          Previous confirmation was invalidated after a related change — please re-confirm.
        </p>
      )}
    </div>
  );
}

export function ConditionalQuestionCard({
  label,
  reason,
}: z.infer<typeof conditionalQuestionCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1">
      <p className="text-xs font-semibold text-foreground">{label}</p>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{reason}</p>
    </div>
  );
}

export function SearchableReferenceSelect({
  label,
  parentLabel,
  approvalStatus,
  selectedValue,
  notice,
}: z.infer<typeof searchableReferenceSelectPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground">{label}</span>
        <span className="text-[11px] text-muted-foreground">
          {approvalStatus === 'approved_loaded' ? 'Approved directory' : 'Pending official seed'}
        </span>
      </div>
      {parentLabel && (
        <p className="text-[11px] text-muted-foreground">Filtered by: {parentLabel}</p>
      )}
      {selectedValue && (
        <p className="text-xs font-medium text-foreground">{selectedValue}</p>
      )}
      {notice && (
        <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      )}
    </div>
  );
}

export function AddressFormCard({
  title,
  residentialSummary,
  sameAsResidential,
}: z.infer<typeof addressFormCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1.5">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      {residentialSummary && (
        <p className="text-xs text-muted-foreground">{residentialSummary}</p>
      )}
      <p className="text-[11px] text-muted-foreground">
        Correspondence address:{' '}
        {sameAsResidential === 'same'
          ? 'Same as residential'
          : sameAsResidential === 'different'
            ? 'Different address required'
            : 'Selection pending'}
      </p>
    </div>
  );
}

export function EmploymentInformationCard({
  title,
  selectedStatus,
  employerOrBusinessLabel,
}: z.infer<typeof employmentInformationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="text-xs text-muted-foreground">
        Status: {selectedStatus || 'Not yet selected'}
        {employerOrBusinessLabel ? ` · ${employerOrBusinessLabel}` : ''}
      </p>
    </div>
  );
}

export function FinancialInformationCard({
  title,
  sourceOfFunds,
  incomeBandsPending,
  notice,
}: z.infer<typeof financialInformationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1.5">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="text-xs text-muted-foreground">
        Source of funds: {sourceOfFunds || 'Not yet provided'}
      </p>
      {incomeBandsPending && (
        <p className="text-[11px] text-muted-foreground">
          {notice || 'Official broker income bands are pending confirmation and intentionally omitted.'}
        </p>
      )}
    </div>
  );
}

export function TaxInformationCard({
  title,
  tinRulePending,
  taxResidencyOutsideSl,
  notice,
}: z.infer<typeof taxInformationCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-1.5">
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <p className="text-xs text-muted-foreground">
        Foreign tax residency:{' '}
        {taxResidencyOutsideSl === 'yes'
          ? 'Yes (follow-up required)'
          : taxResidencyOutsideSl === 'no'
            ? 'No'
            : 'Explicit choice required'}
      </p>
      {tinRulePending && (
        <p className="text-[11px] text-muted-foreground">
          {notice || 'Official TIN applicability and format rules await confirmation.'}
        </p>
      )}
    </div>
  );
}

export function ComplianceQuestionCard({
  title,
  explanation,
  questionVersion,
  legalTextPendingSignoff,
}: z.infer<typeof complianceQuestionCardPropsSchema>) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          <p className="text-xs leading-relaxed text-muted-foreground">{explanation}</p>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground">
        v{questionVersion}
        {legalTextPendingSignoff ? ' · Draft awaiting final legal sign-off · Never pre-selected' : ''}
      </p>
    </div>
  );
}

export function DraftRecoveryCard({
  savedAtLabel,
  entryCount,
  rulesVersion,
  isStale,
  stalenessNote,
  onResumeDraft,
}: z.infer<typeof draftRecoveryCardPropsSchema> & {
  onResumeDraft?: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h4 className="text-xs font-semibold text-foreground">Saved questionnaire draft</h4>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {entryCount} answer(s) · Saved {savedAtLabel} · Rules v{rulesVersion}
          </p>
        </div>
        {onResumeDraft && (
          <Button type="button" size="sm" variant="outline" onClick={onResumeDraft}>
            <RotateCcw className="mr-1 h-3 w-3" aria-hidden="true" />
            Resume
          </Button>
        )}
      </div>
      {isStale && (
        <p className="text-[11px] text-warning-foreground">
          {stalenessNote || 'Draft was saved under an older application revision and should be re-validated.'}
        </p>
      )}
    </div>
  );
}

export function CategoryReviewCard({
  title,
  items,
  confirmed,
  needsReconfirmation,
}: z.infer<typeof categoryReviewCardPropsSchema>) {
  const displayTitle = typeof title === 'string' ? title : title.en;
  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-semibold text-foreground">{displayTitle}</h4>
        <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          {confirmed && !needsReconfirmation ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Confirmed
            </>
          ) : needsReconfirmation ? (
            'Re-confirmation needed'
          ) : (
            'Pending review'
          )}
        </span>
      </div>
      <dl className="divide-y divide-border text-xs">
        {items.map((item) => (
          <div key={item.label} className="flex flex-col gap-0.5 py-1.5 sm:flex-row sm:justify-between sm:gap-4">
            <dt className="text-muted-foreground">{item.label}</dt>
            <dd className="text-foreground sm:text-right break-words">
              <span className="font-medium">{item.value}</span>
              <span className="ml-1.5 text-[11px] text-muted-foreground">· {item.sourceLabel}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
