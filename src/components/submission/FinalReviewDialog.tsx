import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  LockKeyhole,
  Send,
  ShieldAlert,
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
  buildAcknowledgmentText,
  buildPreviewReference,
  computePreviewApplicationSnapshotHash,
  createInitialFinalReviewCategories,
  maskPreviewSensitive,
  PREVIEW_AGREEMENTS,
  PREVIEW_DOCUMENTS,
  type PreviewCommittedReceipt,
  type PreviewFinalCategory,
  type PreviewFinalCategoryKey,
} from '@/src/lib/submission/client-submission';
import { SubmissionSuccessCard } from './SubmissionSuccessCard';

interface FinalReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: SupportedLocale;
  onLanguageChange: (lang: SupportedLocale) => void;
  authenticated: boolean;
}

const COPY: Record<
  SupportedLocale,
  {
    title: string;
    subtitle: string;
    previewBanner: string;
    categoriesTitle: string;
    documentsTitle: string;
    consentsTitle: string;
    legalPending: string;
    mandatory: string;
    optional: string;
    readAgreement: string;
    acceptAgreement: string;
    finalAck: string;
    submitBtn: string;
    submittedLocked: string;
    invalidationNote: string;
    pepReviewNote: string;
    externalBoundary: string;
    editLabel: string;
    doneLabel: string;
    snapshotLabel: string;
    liveGateNote: string;
  }
> = {
  en: {
    title: 'Final Review, Consent & Submission',
    subtitle:
      'Review every category, verify supporting documents, accept required agreements explicitly, and submit to Senfin.',
    previewBanner:
      'Interactive preview mode. No real CDS submission occurs and mandatory legal wording remains marked pending approval.',
    categoriesTitle: 'Application summary',
    documentsTitle: 'Active supporting documents',
    consentsTitle: 'Digital consent & declarations',
    legalPending: 'Pending official legal sign-off',
    mandatory: 'Required',
    optional: 'Optional',
    readAgreement: 'Agreement text',
    acceptAgreement: 'I have read and explicitly accept this agreement.',
    finalAck:
      'I understand that submission enters the Senfin broker review queue, submitted details become read-only, approval is not guaranteed, and this does not automatically open an external CDS account.',
    submitBtn: 'Submit application to Senfin',
    submittedLocked: 'Application submitted — editing is now restricted.',
    invalidationNote:
      'Editing a category invalidated snapshot-bound agreements. Please review and accept them again.',
    pepReviewNote:
      'PEP = Yes flagged: this application will route to manual Senfin compliance review.',
    externalBoundary:
      'Internal handover receipt only. External CSE CDS API submission is unavailable in this environment.',
    editLabel: 'Edit',
    doneLabel: 'Done',
    snapshotLabel: 'Snapshot',
    liveGateNote:
      'Live production submission remains gated until Supabase security audit and legal agreement sign-off are complete.',
  },
  si: {
    title: 'අවසන් සමාලෝචනය, කැමැත්ත සහ ඉදිරිපත් කිරීම',
    subtitle:
      'සෑම කාණ්ඩයක්ම පරීක්ෂා කර, ලේඛන තහවුරු කර, ගිවිසුම් පැහැදිලිව පිළිගෙන Senfin වෙත ඉදිරිපත් කරන්න.',
    previewBanner:
      'පෙරදසුන් මාදිලිය. සැබෑ CDS ඉදිරිපත් කිරීමක් සිදු නොවන අතර නිල නීතිමය පාඨ අනුමැතිය අපේක්ෂිතයි.',
    categoriesTitle: 'අයදුම්පත් සාරාංශය',
    documentsTitle: 'සක්‍රිය උපකාරක ලේඛන',
    consentsTitle: 'ඩිජිටල් කැමැත්ත සහ ප්‍රකාශන',
    legalPending: 'නිල නීති අනුමැතිය අපේක්ෂිතයි',
    mandatory: 'අනිවාර්යයි',
    optional: 'විකල්පයි',
    readAgreement: 'ගිවිසුම් පාඨය',
    acceptAgreement: 'මම මෙම ගිවිසුම කියවා පැහැදිලිව පිළිගනිමි.',
    finalAck:
      'ඉදිරිපත් කිරීම Senfin තැරැව්කරු සමාලෝචන පෝලිමට යොමු කරන බවත්, මෙය ස්වයංක්‍රීය CDS ගිණුම් විවෘත කිරීමක් නොවන බවත් මම තේරුම් ගනිමි.',
    submitBtn: 'Senfin වෙත අයදුම්පත ඉදිරිපත් කරන්න',
    submittedLocked: 'අයදුම්පත ඉදිරිපත් කරන ලදී — සංස්කරණය සීමා කර ඇත.',
    invalidationNote: 'කාණ්ඩයක් වෙනස් කිරීම නිසා ගිවිසුම් නැවත පිළිගැනීම අවශ්‍යයි.',
    pepReviewNote: 'PEP = ඔව්: අනුකූලතා කාර්ය මණ්ඩල සමාලෝචනය සඳහා යොමු කෙරේ.',
    externalBoundary: 'අභ්‍යන්තර භාරදීමේ රිසිට්පතක් පමණි. බාහිර CDS API සම්බන්ධ නැත.',
    editLabel: 'සංස්කරණය',
    doneLabel: 'අවසන්',
    snapshotLabel: 'ස්නැප්ෂොට්',
    liveGateNote: 'සජීවී ඉදිරිපත් කිරීම ආරක්ෂක සහ නීතිමය අනුමැතිය ලැබෙන තුරු අක්‍රියයි.',
  },
  ta: {
    title: 'இறுதி மதிப்பாய்வு, சம்மதம் மற்றும் சமர்ப்பிப்பு',
    subtitle:
      'ஒவ்வொரு பிரிவையும் சரிபார்த்து, ஆவணங்களை உறுதிப்படுத்தி, ஒப்பந்தங்களை ஏற்று Senfin க்கு சமர்ப்பிக்கவும்.',
    previewBanner:
      'முன்னோட்ட முறை. உண்மையான CDS சமர்ப்பிப்பு நடைபெறாது; அதிகாரப்பூர்வ சட்ட வாசகங்கள் ஒப்புதலுக்குக் காத்திருக்கின்றன.',
    categoriesTitle: 'விண்ணப்ப சுருக்கம்',
    documentsTitle: 'செயலில் உள்ள ஆவணங்கள்',
    consentsTitle: 'டிஜிட்டல் சம்மதம் மற்றும் அறிவிப்புகள்',
    legalPending: 'அதிகாரப்பூர்வ சட்ட ஒப்புதல் நிலுவையில்',
    mandatory: 'கட்டாயம்',
    optional: 'விருப்பம்',
    readAgreement: 'ஒப்பந்த வாசகம்',
    acceptAgreement: 'இந்த ஒப்பந்தத்தைப் படித்து வெளிப்படையாக ஏற்கிறேன்.',
    finalAck:
      'சமர்ப்பித்தல் விண்ணப்பத்தை Senfin தரகர் மதிப்பாய்வு வரிசைக்கு அனுப்பும் என்பதையும், வெளிப்புற CDS கணக்கு தானாகத் திறக்கப்படாது என்பதையும் புரிந்துகொள்கிறேன்.',
    submitBtn: 'விண்ணப்பத்தை Senfin க்கு சமர்ப்பிக்கவும்',
    submittedLocked: 'விண்ணப்பம் சமர்ப்பிக்கப்பட்டது — திருத்தம் தடை செய்யப்பட்டுள்ளது.',
    invalidationNote:
      'பிரிவு மாற்றப்பட்டதால் இணைக்கப்பட்ட ஒப்பந்தங்களை மீண்டும் ஏற்க வேண்டும்.',
    pepReviewNote:
      'PEP = ஆம்: Senfin இணக்கப் பணியாளர் மதிப்பாய்வுக்கு அனுப்பப்படும்.',
    externalBoundary:
      'உள் ஒப்படைப்பு ரசீது மட்டுமே. வெளிப்புற CDS API இணைக்கப்படவில்லை.',
    editLabel: 'திருத்து',
    doneLabel: 'முடிந்தது',
    snapshotLabel: 'ஸ்னாப்ஷாட்',
    liveGateNote:
      'நேரடி சமர்ப்பிப்பு பாதுகாப்பு மற்றும் சட்ட ஒப்புதல் முடியும் வரை முடக்கப்பட்டுள்ளது.',
  },
};

export function FinalReviewDialog({
  open,
  onOpenChange,
  language,
  onLanguageChange,
  authenticated,
}: FinalReviewDialogProps) {
  const c = COPY[language];
  const [categories, setCategories] = useState<PreviewFinalCategory[]>(() =>
    createInitialFinalReviewCategories(),
  );
  const [editingCategory, setEditingCategory] = useState<PreviewFinalCategoryKey | null>(null);
  const [expandedConsentKey, setExpandedConsentKey] = useState<string | null>(
    PREVIEW_AGREEMENTS[0]!.consentKey,
  );
  // All consents start strictly UNCHECKED — never pre-checked!
  const [acceptedConsents, setAcceptedConsents] = useState<Record<string, boolean>>({});
  const [finalAckChecked, setFinalAckChecked] = useState(false);
  const [snapshotHash, setSnapshotHash] = useState('');
  const [invalidationNotice, setInvalidationNotice] = useState(false);
  const [committedReceipt, setCommittedReceipt] = useState<PreviewCommittedReceipt | null>(null);
  const [idempotencyLock, setIdempotencyLock] = useState(false);

  const recomputeSnapshot = useCallback(async (list: PreviewFinalCategory[]) => {
    const h = await computePreviewApplicationSnapshotHash(list);
    setSnapshotHash(h);
  }, []);

  useEffect(() => {
    if (open) {
      void recomputeSnapshot(categories);
    }
  }, [open, categories, recomputeSnapshot]);

  const pepValue = useMemo(() => {
    const comp = categories.find((cat) => cat.categoryKey === 'compliance');
    return comp?.fields.find((f) => f.fieldKey === 'pep_declaration')?.value ?? '';
  }, [categories]);

  const allMandatoryConsentsAccepted = useMemo(
    () =>
      PREVIEW_AGREEMENTS.filter((a) => a.mandatory).every(
        (a) => Boolean(acceptedConsents[a.consentKey]),
      ),
    [acceptedConsents],
  );

  const hasMissingRequired = useMemo(
    () => categories.some((cat) => cat.fields.some((f) => f.required && !f.value.trim())),
    [categories],
  );

  const canSubmit =
    !committedReceipt &&
    !hasMissingRequired &&
    allMandatoryConsentsAccepted &&
    finalAckChecked &&
    !idempotencyLock;

  const handleFieldEdit = (
    catKey: PreviewFinalCategoryKey,
    fieldKey: string,
    nextValue: string,
  ) => {
    if (committedReceipt) return;
    setCategories((prev) =>
      prev.map((cat) =>
        cat.categoryKey !== catKey
          ? cat
          : {
              ...cat,
              fields: cat.fields.map((f) =>
                f.fieldKey === fieldKey ? { ...f, value: nextValue } : f,
              ),
            },
      ),
    );
    // Invalidate ONLY snapshot-bound consents; preserve unrelated optional marketing consent!
    setAcceptedConsents((prev) => {
      const next = { ...prev };
      let invalidatedAny = false;
      for (const ag of PREVIEW_AGREEMENTS) {
        if (ag.boundToSnapshot && next[ag.consentKey]) {
          delete next[ag.consentKey];
          invalidatedAny = true;
        }
      }
      if (invalidatedAny) setInvalidationNotice(true);
      return next;
    });
    setFinalAckChecked(false);
  };

  const handleSubmit = async () => {
    if (!canSubmit || committedReceipt) return;
    setIdempotencyLock(true);
    try {
      const freshHash = await computePreviewApplicationSnapshotHash(categories);
      setSnapshotHash(freshHash);
      setCommittedReceipt({
        submissionReference: buildPreviewReference(),
        submittedAt: new Date().toLocaleString(),
        snapshotHash: freshHash,
        brokerDisplayName: 'Senfin Securities Limited',
        assignedAdviserName: null,
        reviewQueue: 'unassigned_review_queue',
        externalCdsStatus: 'not_submitted_external_api_unavailable',
      });
      setEditingCategory(null);
    } finally {
      setIdempotencyLock(false);
    }
  };

  const handleDownloadReceipt = () => {
    if (!committedReceipt) return;
    const blob = new Blob([buildAcknowledgmentText(committedReceipt)], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${committedReceipt.submissionReference}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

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

          {committedReceipt ? (
            <div className="space-y-3">
              <SubmissionSuccessCard
                submissionReference={committedReceipt.submissionReference}
                submittedAt={committedReceipt.submittedAt}
                statusLabel={language === 'en' ? 'Submitted to Senfin (Preview)' : c.submittedLocked}
                brokerDisplayName={committedReceipt.brokerDisplayName}
                assignedAdviserName={committedReceipt.assignedAdviserName}
                externalCdsNotice={c.externalBoundary}
                snapshotHashPrefix={committedReceipt.snapshotHash.slice(0, 16)}
                isPreview
                onDownloadReceipt={handleDownloadReceipt}
              />
              <p className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">
                <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span>{c.submittedLocked}</span>
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-xs">
                <span className="font-semibold text-foreground">{c.categoriesTitle}</span>
                <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                  {c.snapshotLabel}: {snapshotHash ? snapshotHash.slice(0, 12) : '—'}
                </span>
              </div>

              {invalidationNotice && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-foreground"
                >
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
                  <span>{c.invalidationNote}</span>
                </div>
              )}

              {pepValue === 'yes' && (
                <div className="flex items-start gap-2 rounded-lg border border-border bg-warning-surface/60 px-3 py-2 text-xs text-warning-foreground">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                  <span>{c.pepReviewNote}</span>
                </div>
              )}

              <div className="space-y-2.5">
                {categories.map((cat) => {
                  const isEditing = editingCategory === cat.categoryKey;
                  return (
                    <section
                      key={cat.categoryKey}
                      data-review-category={cat.categoryKey}
                      className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-semibold text-foreground">
                          {cat.title[language]}
                        </h3>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          onClick={() =>
                            setEditingCategory(isEditing ? null : cat.categoryKey)
                          }
                        >
                          {isEditing ? c.doneLabel : c.editLabel}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {cat.fields.map((field) => {
                          const inputId = `final-review-${cat.categoryKey}-${field.fieldKey}`;
                          return (
                            <div key={field.fieldKey} className="space-y-1 text-xs">
                              <label htmlFor={inputId} className="block text-muted-foreground">
                                {field.label[language]}
                                {field.required && <span className="text-destructive"> *</span>}
                              </label>
                              {isEditing ? (
                                field.inputType === 'select' ? (
                                  <select
                                    id={inputId}
                                    value={field.value}
                                    onChange={(e) =>
                                      handleFieldEdit(
                                        cat.categoryKey,
                                        field.fieldKey,
                                        e.target.value,
                                      )
                                    }
                                    className="flex h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-foreground"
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
                                      handleFieldEdit(
                                        cat.categoryKey,
                                        field.fieldKey,
                                        e.target.value,
                                      )
                                    }
                                    className="h-9 text-xs tabular-nums"
                                  />
                                )
                              ) : (
                                <p className="font-medium text-foreground tabular-nums">
                                  {field.inputType === 'select'
                                    ? field.value
                                      ? field.value === 'yes'
                                        ? 'Yes'
                                        : 'No'
                                      : 'Not selected'
                                    : maskPreviewSensitive(field.value, field.sensitive)}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  );
                })}
              </div>

              {/* Active supporting documents */}
              <section className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-2">
                <h3 className="text-xs font-semibold text-foreground">{c.documentsTitle}</h3>
                <ul className="divide-y divide-border text-xs">
                  {PREVIEW_DOCUMENTS.map((doc) => (
                    <li
                      key={doc.documentId}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <span className="flex items-center gap-2 min-w-0 text-foreground">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                        <span className="truncate">{doc.label[language]}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                        v{doc.version} · {doc.qualityVerdict}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* Versioned Digital Consents */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-foreground">{c.consentsTitle}</h3>
                {PREVIEW_AGREEMENTS.map((ag) => {
                  const isOpen = expandedConsentKey === ag.consentKey;
                  const checked = Boolean(acceptedConsents[ag.consentKey]);
                  return (
                    <div
                      key={ag.consentKey}
                      data-consent-key={ag.consentKey}
                      className="rounded-xl border border-border bg-surface-elevated p-3.5 space-y-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedConsentKey(isOpen ? null : ag.consentKey)
                        }
                        aria-expanded={isOpen}
                        className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-foreground">
                            {ag.title[language]}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {ag.mandatory ? c.mandatory : c.optional} · v{ag.textVersion}
                            {ag.approvalStatus === 'pending_approval'
                              ? ` · ${c.legalPending}`
                              : ''}
                          </p>
                        </div>
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        )}
                      </button>

                      {isOpen && (
                        <p className="rounded-lg border border-border bg-background p-2.5 text-xs text-muted-foreground leading-relaxed">
                          {ag.text[language]}
                        </p>
                      )}

                      <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            setAcceptedConsents((prev) => ({
                              ...prev,
                              [ag.consentKey]: e.target.checked,
                            }));
                            setInvalidationNotice(false);
                          }}
                          className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-primary"
                        />
                        <span>{c.acceptAgreement}</span>
                      </label>
                    </div>
                  );
                })}
              </section>

              {/* Explicit final authorization */}
              <div className="rounded-xl border border-border bg-surface p-3.5 space-y-3">
                <label className="flex items-start gap-2 text-xs text-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    data-final-ack="true"
                    checked={finalAckChecked}
                    onChange={(e) => setFinalAckChecked(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 rounded border-border accent-primary"
                  />
                  <span>{c.finalAck}</span>
                </label>

                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                    {canSubmit ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                    ) : (
                      <LockKeyhole className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                    )}
                    <span>{c.liveGateNote}</span>
                  </p>
                  <Button
                    size="sm"
                    disabled={!canSubmit}
                    onClick={() => void handleSubmit()}
                    className="shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    {c.submitBtn}
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
