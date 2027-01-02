import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  LockKeyhole,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { Input } from '@/src/components/ui/input';
import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';
import { cn } from '@/src/lib/utils';
import {
  computeCanonicalCategoryHash,
  createInitialPreviewCategories,
  evaluatePreviewReadiness,
  type PreviewCategoryData,
  type PreviewCategoryKey,
  type PreviewConfirmationState,
} from '@/src/lib/validation/client-readiness';

interface ReadinessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: SupportedLocale;
  onLanguageChange: (lang: SupportedLocale) => void;
  authenticated: boolean;
  applicationId: string | null;
  onOpenQuestionnaire?: () => void;
  onOpenFinalReview?: () => void;
}

const COPY: Record<
  SupportedLocale,
  {
    title: string;
    subtitle: string;
    previewBanner: string;
    revalidate: string;
    readyLabel: string;
    incompleteLabel: string;
    blockedLabel: string;
    reviewLabel: string;
    passed: string;
    blocking: string;
    pending: string;
    staffReview: string;
    confirmCheckbox: string;
    confirmBtn: string;
    confirmedLabel: string;
    invalidatedLabel: string;
    blockedBtn: string;
    submissionNote: string;
    openQuestionnaire: string;
    snapshotPrefix: string;
  }
> = {
  en: {
    title: 'Validation & Application Readiness',
    subtitle:
      'Review deterministic checks, resolve blocking errors, and confirm each category snapshot before final review.',
    previewBanner:
      'Interactive preview mode (guest session). Changes compute real SHA-256 category snapshots locally without sending sensitive KYC data to production.',
    revalidate: 'Revalidate',
    readyLabel: 'Ready for final review (Phase 15)',
    incompleteLabel: 'Incomplete — confirm remaining categories',
    blockedLabel: 'Blocked — resolve validation issues',
    reviewLabel: 'Manual compliance review required',
    passed: 'Confirmed',
    blocking: 'Blocking',
    pending: 'Pending rules',
    staffReview: 'Staff review',
    confirmCheckbox: 'I have reviewed these details and confirm they are accurate.',
    confirmBtn: 'Confirm category',
    confirmedLabel: 'Confirmed snapshot',
    invalidatedLabel: 'Confirmation invalidated — value changed',
    blockedBtn: 'Fix blockers first',
    submissionNote:
      'Final consent and external CDS submission remain gated for Phase 15. Nothing is auto-accepted or auto-submitted.',
    openQuestionnaire: 'Open questionnaire',
    snapshotPrefix: 'Snapshot',
  },
  si: {
    title: 'වලංගු කිරීම සහ අයදුම්පත් සූදානම',
    subtitle:
      'වලංගු කිරීමේ පරීක්ෂාවන් සමාලෝචනය කර, අවහිර කරන ගැටළු විසඳා, එක් එක් කාණ්ඩය තහවුරු කරන්න.',
    previewBanner:
      'පෙරදසුන් මාදිලිය (ආගන්තුක සැසිය). වෙනස්කම් දේශීයව SHA-256 ස්නැප්ෂොට් ගණනය කරයි.',
    revalidate: 'නැවත පරීක්ෂා කරන්න',
    readyLabel: 'අවසන් සමාලෝචනයට සූදානම් (අදියර 15)',
    incompleteLabel: 'අසම්පූර්ණයි — ඉතිරි කාණ්ඩ තහවුරු කරන්න',
    blockedLabel: 'අවහිරයි — ගැටළු විසඳන්න',
    reviewLabel: 'කාර්ය මණ්ඩල සමාලෝචනය අවශ්‍යයි',
    passed: 'තහවුරුයි',
    blocking: 'අවහිර',
    pending: 'පොරොත්තු',
    staffReview: 'සමාලෝචන',
    confirmCheckbox: 'මම මෙම විස්තර පරීක්ෂා කළ අතර ඒවා නිවැරදි බව තහවුරු කරමි.',
    confirmBtn: 'කාණ්ඩය තහවුරු කරන්න',
    confirmedLabel: 'තහවුරු කළ ස්නැප්ෂොට්',
    invalidatedLabel: 'තහවුරු කිරීම අවලංගු විය — අගය වෙනස් විය',
    blockedBtn: 'පළමුව ගැටළු විසඳන්න',
    submissionNote:
      'අවසන් කැමැත්ත සහ CDS ඉදිරිපත් කිරීම අදියර 15 දක්වා අක්‍රියයි.',
    openQuestionnaire: 'ප්‍රශ්නාවලිය විවෘත කරන්න',
    snapshotPrefix: 'ස්නැප්ෂොට්',
  },
  ta: {
    title: 'சரிபார்ப்பு மற்றும் விண்ணப்ப தயார்நிலை',
    subtitle:
      'சரிபார்ப்புகளை மதிப்பாய்வு செய்து, தடுப்புச் சிக்கல்களைத் தீர்த்து, ஒவ்வொரு பிரிவையும் உறுதிப்படுத்தவும்.',
    previewBanner:
      'முன்னோட்ட முறை (விருந்தினர் அமர்வு). மாற்றங்கள் உள்ளூரில் SHA-256 ஸ்னாப்ஷாட்களைக் கணக்கிடுகின்றன.',
    revalidate: 'மீண்டும் சரிபார்',
    readyLabel: 'இறுதி மதிப்பாய்வுக்குத் தயார் (நிலை 15)',
    incompleteLabel: 'முழுமையடையவில்லை — மீதமுள்ள பிரிவுகளை உறுதிப்படுத்தவும்',
    blockedLabel: 'தடுக்கப்பட்டது — சிக்கல்களைத் தீர்க்கவும்',
    reviewLabel: 'பணியாளர் மதிப்பாய்வு தேவை',
    passed: 'உறுதியானவை',
    blocking: 'தடுப்பு',
    pending: 'நிலுவை',
    staffReview: 'மதிப்பாய்வு',
    confirmCheckbox: 'இந்த விவரங்களைப் படித்து சரிபார்த்து துல்லியமானவை என்பதை உறுதிப்படுத்துகிறேன்.',
    confirmBtn: 'பிரிவை உறுதிப்படுத்து',
    confirmedLabel: 'உறுதிப்படுத்தப்பட்ட ஸ்னாப்ஷாட்',
    invalidatedLabel: 'உறுதிப்படுத்தல் ரத்தானது — மதிப்பு மாறியது',
    blockedBtn: 'முதலில் சிக்கல்களைத் தீர்க்கவும்',
    submissionNote:
      'இறுதி சம்மதம் மற்றும் CDS சமர்ப்பிப்பு நிலை 15 வரை முடக்கப்பட்டுள்ளது.',
    openQuestionnaire: 'கேள்வித்தாளைத் திற',
    snapshotPrefix: 'ஸ்னாப்ஷாட்',
  },
};

export function ReadinessDialog({
  open,
  onOpenChange,
  language,
  onLanguageChange,
  authenticated,
  applicationId,
  onOpenQuestionnaire,
  onOpenFinalReview,
}: ReadinessDialogProps) {
  const c = COPY[language];
  const [categories, setCategories] = useState<PreviewCategoryData[]>(() =>
    createInitialPreviewCategories(),
  );
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [confirmations, setConfirmations] = useState<
    Record<string, PreviewConfirmationState | null>
  >({});
  // Explicit per-category checkbox — NEVER pre-checked!
  const [checkboxes, setCheckboxes] = useState<Record<string, boolean>>({});
  const [lastRevalidatedAt, setLastRevalidatedAt] = useState<string>('Just now');
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'warning' } | null>(null);

  const recomputeHashes = useCallback(async (list: PreviewCategoryData[]) => {
    const next: Record<string, string> = {};
    for (const cat of list) {
      next[cat.categoryKey] = await computeCanonicalCategoryHash(cat);
    }
    setHashes(next);
  }, []);

  useEffect(() => {
    if (open) {
      void recomputeHashes(categories);
    }
  }, [open, categories, recomputeHashes]);

  const readiness = useMemo(
    () => evaluatePreviewReadiness(categories, hashes, confirmations),
    [categories, hashes, confirmations],
  );

  const handleFieldChange = (
    catKey: PreviewCategoryKey,
    fieldKey: string,
    value: string,
  ) => {
    setCategories((prev) =>
      prev.map((cat) =>
        cat.categoryKey !== catKey
          ? cat
          : {
              ...cat,
              fields: cat.fields.map((f) =>
                f.fieldKey === fieldKey ? { ...f, value } : f,
              ),
            },
      ),
    );
    // Editing a field clears that category's checkbox immediately; never touch unrelated categories
    setCheckboxes((prev) => ({ ...prev, [catKey]: false }));
    setNotice(null);
  };

  const handleConfirmCategory = async (catKey: PreviewCategoryKey) => {
    const catData = categories.find((x) => x.categoryKey === catKey);
    if (!catData) return;
    if (!checkboxes[catKey]) {
      setNotice({ text: c.confirmCheckbox, tone: 'warning' });
      return;
    }
    const catEval = readiness.categories.find((x) => x.categoryKey === catKey);
    if (!catEval || !catEval.eligibleForConfirmation) {
      setNotice({ text: c.blockedBtn, tone: 'warning' });
      return;
    }
    const freshHash = await computeCanonicalCategoryHash(catData);
    setHashes((prev) => ({ ...prev, [catKey]: freshHash }));
    setConfirmations((prev) => ({
      ...prev,
      [catKey]: {
        snapshotHash: freshHash,
        confirmedAt: new Date().toISOString(),
        status: 'confirmed',
      },
    }));
    setNotice({
      text: `${catData.title[language]} — ${c.confirmedLabel} (${freshHash.slice(0, 10)})`,
      tone: 'info',
    });
  };

  const handleRevalidate = async () => {
    await recomputeHashes(categories);
    setLastRevalidatedAt(new Date().toLocaleTimeString());
    if (authenticated && applicationId) {
      try {
        await fetch(`/api/applications/${encodeURIComponent(applicationId)}/validate`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scope: 'manual_revalidation' }),
        });
      } catch {
        // Preview state remains visibly intact if network is unavailable
      }
    }
    setNotice({ text: `${c.revalidate}: v${readiness.rulesVersion}`, tone: 'info' });
  };

  const readinessHeadline =
    readiness.readinessState === 'ready_for_final_review'
      ? c.readyLabel
      : readiness.readinessState === 'requires_review'
        ? c.reviewLabel
        : readiness.readinessState === 'blocked'
          ? c.blockedLabel
          : c.incompleteLabel;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88dvh] overflow-y-auto senfin-scroll p-4 sm:p-6">
        <DialogHeader>
          <div className="flex flex-wrap items-start justify-between gap-2 pr-6">
            <div>
              <DialogTitle>{c.title}</DialogTitle>
              <DialogDescription className="mt-1">{c.subtitle}</DialogDescription>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-0.5 text-[11px]">
              {(['en', 'si', 'ta'] as const).map((loc) => (
                <button
                  key={loc}
                  type="button"
                  onClick={() => onLanguageChange(loc)}
                  aria-pressed={language === loc}
                  className={cn(
                    'rounded-md px-2 py-1 font-medium uppercase cursor-pointer transition-colors',
                    language === loc
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {loc}
                </button>
              ))}
            </div>
          </div>
        </DialogHeader>

        <div className="mt-3 space-y-4">
          {!authenticated && (
            <div className="flex items-start gap-2 rounded-xl border border-border bg-warning-surface/70 px-3 py-2 text-xs text-warning-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              <span>{c.previewBanner}</span>
            </div>
          )}

          {/* Top readiness status & KPI strip */}
          <div className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {readiness.readinessState === 'ready_for_final_review' ? (
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                ) : readiness.readinessState === 'blocked' ? (
                  <AlertCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
                ) : readiness.readinessState === 'requires_review' ? (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                ) : (
                  <Clock className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <p className="text-sm font-semibold text-foreground">{readinessHeadline}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => void handleRevalidate()}>
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                {c.revalidate}
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 text-xs">
              <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2">
                <p className="truncate text-muted-foreground" title={c.passed}>{c.passed}</p>
                <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                  {readiness.confirmedCount}/{readiness.totalCategories}
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2">
                <p className="truncate text-muted-foreground" title={c.blocking}>{c.blocking}</p>
                <p
                  className={cn(
                    'mt-0.5 text-base font-semibold tabular-nums',
                    readiness.blockingCount > 0 ? 'text-destructive' : 'text-foreground',
                  )}
                >
                  {readiness.blockingCount}
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2">
                <p className="truncate text-muted-foreground" title={c.pending}>{c.pending}</p>
                <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                  {readiness.pendingCount}
                </p>
              </div>
              <div className="min-w-0 rounded-lg border border-border bg-background px-3 py-2">
                <p className="truncate text-muted-foreground" title={c.staffReview}>{c.staffReview}</p>
                <p className="mt-0.5 text-base font-semibold text-foreground tabular-nums">
                  {readiness.staffReviewCount}
                </p>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground tabular-nums">
              v{readiness.rulesVersion} · {lastRevalidatedAt}
            </p>
          </div>

          {notice && (
            <div
              role={notice.tone === 'warning' ? 'alert' : 'status'}
              className={cn(
                'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs',
                notice.tone === 'warning'
                  ? 'border-border bg-warning-surface text-warning-foreground'
                  : 'border-border bg-accent/50 text-foreground',
              )}
            >
              {notice.tone === 'warning' ? (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              )}
              <span>{notice.text}</span>
            </div>
          )}

          {/* Category validation & explicit snapshot confirmation cards */}
          <div className="space-y-3">
            {categories.map((cat) => {
              const ev = readiness.categories.find((x) => x.categoryKey === cat.categoryKey)!;
              const isConfirmed = ev.confirmation?.status === 'confirmed';
              const isInvalidated = ev.confirmation?.status === 'invalidated';
              const checked = Boolean(checkboxes[cat.categoryKey]);

              return (
                <section
                  key={cat.categoryKey}
                  data-category-key={cat.categoryKey}
                  className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      {cat.title[language]}
                    </h3>
                    <span
                      className={cn(
                        'text-[11px] font-medium tabular-nums',
                        isConfirmed
                          ? 'text-primary'
                          : isInvalidated
                            ? 'text-destructive'
                            : ev.blockingCount > 0
                              ? 'text-destructive'
                              : 'text-muted-foreground',
                      )}
                    >
                      {isConfirmed
                        ? `${c.confirmedLabel} · ${ev.snapshotHash.slice(0, 8)}`
                        : isInvalidated
                          ? c.invalidatedLabel
                          : `${c.snapshotPrefix}: ${ev.snapshotHash ? ev.snapshotHash.slice(0, 8) : '—'}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {cat.fields.map((field) => {
                      const inputId = `val-field-${cat.categoryKey}-${field.fieldKey}`;
                      return (
                        <div key={field.fieldKey} className="space-y-1">
                          <label
                            htmlFor={inputId}
                            className="block text-xs font-medium text-foreground"
                          >
                            {field.label[language]}
                            {field.required && <span className="text-destructive"> *</span>}
                          </label>
                          {field.inputType === 'select' ? (
                            <select
                              id={inputId}
                              value={field.value}
                              onChange={(e) =>
                                handleFieldChange(cat.categoryKey, field.fieldKey, e.target.value)
                              }
                              className="flex h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              {(field.options ?? []).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              id={inputId}
                              type="text"
                              value={field.value}
                              onChange={(e) =>
                                handleFieldChange(cat.categoryKey, field.fieldKey, e.target.value)
                              }
                              className="h-9 text-xs tabular-nums"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {ev.issues.length > 0 && (
                    <ul className="space-y-1.5 text-xs">
                      {ev.issues.map((issue) => (
                        <li
                          key={issue.id}
                          role={issue.severity === 'blocking' ? 'alert' : undefined}
                          className={cn(
                            'flex items-start gap-2 rounded-lg border px-2.5 py-1.5',
                            issue.severity === 'blocking'
                              ? 'border-destructive/30 bg-destructive/5 text-foreground'
                              : 'border-border bg-warning-surface/50 text-muted-foreground',
                          )}
                        >
                          {issue.severity === 'blocking' ? (
                            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
                          ) : issue.severity === 'requires_staff_review' ? (
                            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                          ) : (
                            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                          )}
                          <span>{issue.message[language]}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {!isConfirmed && (
                    <div className="flex flex-col gap-2.5 border-t border-border pt-2.5 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex items-start gap-2 text-xs text-muted-foreground cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!ev.eligibleForConfirmation}
                          onChange={(e) =>
                            setCheckboxes((prev) => ({
                              ...prev,
                              [cat.categoryKey]: e.target.checked,
                            }))
                          }
                          className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-primary"
                        />
                        <span>{c.confirmCheckbox}</span>
                      </label>
                      <Button
                        size="sm"
                        disabled={!ev.eligibleForConfirmation || !checked}
                        onClick={() => void handleConfirmCategory(cat.categoryKey)}
                        className="shrink-0"
                      >
                        {ev.eligibleForConfirmation ? c.confirmBtn : c.blockedBtn}
                      </Button>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          <div className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-3.5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-start gap-2">
              <LockKeyhole className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span>{c.submissionNote}</span>
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
              {onOpenQuestionnaire && (
                <Button size="sm" variant="outline" onClick={onOpenQuestionnaire}>
                  {c.openQuestionnaire}
                </Button>
              )}
              {onOpenFinalReview && (
                <Button size="sm" onClick={onOpenFinalReview}>
                  {language === 'si'
                    ? 'අවසන් සමාලෝචනය'
                    : language === 'ta'
                      ? 'இறுதி மதிப்பாய்வு'
                      : 'Final review & submit'}
                </Button>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
