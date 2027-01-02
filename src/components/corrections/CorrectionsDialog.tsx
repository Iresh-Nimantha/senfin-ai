import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  History,
  Lock,
  MessageSquare,
  Send,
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
import { Textarea } from '@/src/components/ui/textarea';
import {
  CORRECTION_COPY,
  CORRECTION_STATUS_LABELS,
  createSyntheticPreviewCorrectionItems,
  INITIAL_PREVIEW_SUBMISSION_HISTORY,
  maskCorrectionValue,
  type PreviewCorrectionItem,
  type PreviewSubmissionVersion,
} from '@/src/lib/corrections/client-corrections';
import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';
import { cn } from '@/src/lib/utils';
import { ResubmissionSuccessCard, SubmissionHistoryCard } from './CorrectionCards';

interface CorrectionsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: SupportedLocale;
  onLanguageChange: (lang: SupportedLocale) => void;
  authenticated: boolean;
  onOpenSignIn?: () => void;
}

type CorrectionsTab = 'overview' | 'edit_diff' | 'docs_clarify' | 'review' | 'history';

export function CorrectionsDialog({
  open,
  onOpenChange,
  language,
  onLanguageChange,
}: CorrectionsDialogProps) {
  const t = CORRECTION_COPY[language];
  const [activeTab, setActiveTab] = useState<CorrectionsTab>('overview');
  const [items, setItems] = useState<PreviewCorrectionItem[]>(createSyntheticPreviewCorrectionItems);
  const [bankAccountInput, setBankAccountInput] = useState('0004829173');
  const [bankFieldSaved, setBankFieldSaved] = useState(false);
  const [bankFieldError, setBankFieldError] = useState<string | null>(null);
  const [bankReconfirmed, setBankReconfirmed] = useState(false);
  const [replacementUploaded, setReplacementUploaded] = useState(false);
  const [clarificationText, setClarificationText] = useState('');
  const [clarificationSent, setClarificationSent] = useState(false);
  const [consentRenewed, setConsentRenewed] = useState(false);
  const [reviewAck, setReviewAck] = useState(false);
  const [resubmitted, setResubmitted] = useState(false);
  const [history, setHistory] = useState<PreviewSubmissionVersion[]>(
    INITIAL_PREVIEW_SUBMISSION_HISTORY,
  );

  const applicantDoneCount = useMemo(() => {
    let count = 0;
    if (bankFieldSaved && bankReconfirmed) count += 1;
    if (replacementUploaded) count += 1;
    if (clarificationSent) count += 1;
    return count;
  }, [bankFieldSaved, bankReconfirmed, replacementUploaded, clarificationSent]);

  const applicantPct = Math.round((applicantDoneCount / items.length) * 100);
  const canResubmit =
    bankFieldSaved &&
    bankReconfirmed &&
    replacementUploaded &&
    clarificationSent &&
    consentRenewed &&
    reviewAck &&
    !resubmitted;

  const handleSaveBankField = () => {
    const cleaned = bankAccountInput.trim();
    if (!/^\d{6,20}$/.test(cleaned)) {
      setBankFieldError(
        language === 'si'
          ? 'ගිණුම් අංකය ඉලක්කම් 6–20 අතර විය යුතුය.'
          : language === 'ta'
            ? 'கணக்கு எண் 6–20 இலக்கங்களாக இருக்க வேண்டும்.'
            : 'Bank account number must contain 6 to 20 digits (leading zeros are preserved).',
      );
      return;
    }
    setBankFieldError(null);
    setBankFieldSaved(true);
    setBankReconfirmed(false); // Selective invalidation on bank change
    setItems((prev) =>
      prev.map((item) =>
        item.id === 'corr-item-bank-acc'
          ? { ...item, proposedValue: cleaned, status: 'in_progress' }
          : item,
      ),
    );
  };

  const handleReconfirmBank = () => {
    if (!bankFieldSaved) return;
    setBankReconfirmed(true);
    setItems((prev) =>
      prev.map((item) =>
        item.id === 'corr-item-bank-acc'
          ? { ...item, status: 'ready_for_resubmission' }
          : item,
      ),
    );
  };

  const handleAttachReplacement = () => {
    setReplacementUploaded(true);
    setItems((prev) =>
      prev.map((item) =>
        item.id === 'corr-item-bank-doc'
          ? { ...item, status: 'ready_for_resubmission' }
          : item,
      ),
    );
  };

  const handleSendClarification = () => {
    if (clarificationText.trim().length < 5) return;
    setClarificationSent(true);
    setItems((prev) =>
      prev.map((item) =>
        item.id === 'corr-item-addr-clarify'
          ? { ...item, status: 'ready_for_resubmission' }
          : item,
      ),
    );
  };

  const handleResubmit = () => {
    if (!canResubmit) return;
    setResubmitted(true);
    setItems((prev) => prev.map((item) => ({ ...item, status: 'resubmitted' })));
    setHistory((prev) => [
      { ...prev[0], status: 'superseded_by_resubmission' },
      {
        version: 2,
        reference: 'PREVIEW-SEN-CDS-2026-000142-R2',
        parentReference: 'PREVIEW-SEN-CDS-2026-000142',
        status: 'under_review',
        summary: '1 field update (bank), 1 replacement doc v2, 1 clarification response',
        submittedAt: '2026-12-22 05:35',
        snapshotHashPrefix: 'c72b81f4e0',
      },
    ]);
    setActiveTab('history');
  };

  const tabs: Array<{ id: CorrectionsTab; label: string }> = [
    { id: 'overview', label: t.tabOverview },
    { id: 'edit_diff', label: t.tabEditDiff },
    { id: 'docs_clarify', label: t.tabDocsClarify },
    { id: 'review', label: t.tabReviewSubmit },
    { id: 'history', label: t.tabHistory },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-4 text-left">
          <div className="flex flex-col gap-2.5 pr-8 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <DialogTitle className="text-base font-semibold text-foreground">
                {t.dialogTitle}
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-muted-foreground">
                {t.dialogSubtitle}
              </DialogDescription>
            </div>
            <div className="flex shrink-0 self-start items-center gap-1 rounded-lg border border-border bg-surface p-0.5 text-[11px]">
              {(['en', 'si', 'ta'] as SupportedLocale[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onLanguageChange(code)}
                  className={cn(
                    'rounded px-2 py-1 font-medium uppercase transition-colors cursor-pointer',
                    language === code
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2.5 flex items-start gap-2 rounded-lg border border-warning/30 bg-warning-surface px-3 py-2 text-[11px] text-warning-foreground">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{t.previewBanner}</span>
          </p>
        </DialogHeader>

        <nav
          aria-label="Correction sections"
          className="flex flex-wrap items-center gap-1 border-b border-border bg-surface/60 px-4 py-2"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer sm:px-3',
                activeTab === tab.id
                  ? 'bg-background text-foreground shadow-xs ring-1 ring-border'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        <div className="senfin-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {activeTab === 'overview' && (
            <>
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface p-3.5 sm:grid-cols-2">
                <div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{t.applicantProgress}</span>
                    <span className="font-semibold text-foreground tabular-nums">{applicantPct}%</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full bg-primary transition-all"
                      style={{ width: `${applicantPct}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between text-xs text-muted-foreground">
                    <span>{t.brokerResolution}</span>
                    <span className="font-semibold text-foreground tabular-nums">0%</span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-foreground/50" style={{ width: '0%' }} />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground sm:col-span-2">
                  {t.staffPendingNote}
                </p>
              </div>

              <div className="space-y-2.5">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-border bg-surface-elevated p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-foreground">{item.title[language]}</p>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {item.categoryLabel[language]} · {item.reasonLabel[language]}
                        </p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 text-[11px] font-medium whitespace-nowrap',
                          item.status === 'ready_for_resubmission' || item.status === 'resubmitted'
                            ? 'text-primary'
                            : 'text-muted-foreground',
                        )}
                      >
                        {CORRECTION_STATUS_LABELS[item.status][language]}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                      {item.reason[language]}
                    </p>
                  </div>
                ))}
              </div>

              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t.lockedFieldsNote}
              </p>
            </>
          )}

          {activeTab === 'edit_diff' && (
            <>
              <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="corr-bank-account" className="text-sm font-medium text-foreground">
                    {items[0].affectedFieldLabel?.[language] ?? 'Bank account number'}
                  </label>
                  <span className="inline-flex items-center gap-1 text-[11px] text-primary">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.authorizedLabel}
                  </span>
                </div>
                <Input
                  id="corr-bank-account"
                  value={bankAccountInput}
                  onChange={(e) => {
                    setBankAccountInput(e.target.value);
                    setBankFieldSaved(false);
                  }}
                  disabled={resubmitted}
                  className="font-mono text-sm"
                  placeholder="0004829173"
                />
                {bankFieldError && (
                  <p role="alert" className="text-xs text-destructive">
                    {bankFieldError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSaveBankField}
                    disabled={resubmitted}
                  >
                    {t.saveField}
                  </Button>
                  {bankFieldSaved && (
                    <span className="inline-flex items-center gap-1 text-xs text-primary">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {t.fieldSaved}
                    </span>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
                <p className="text-sm font-medium text-foreground">{t.diffTitle}</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
                  <div className="rounded-lg bg-muted/60 p-3">
                    <p className="text-[11px] text-muted-foreground">{t.previousLabel}</p>
                    <p className="mt-1 font-mono text-foreground">
                      {maskCorrectionValue('bank_account_number', items[0].originalValue)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-accent/50 p-3">
                    <p className="text-[11px] text-accent-foreground">{t.proposedLabel}</p>
                    <p className="mt-1 font-mono text-accent-foreground">
                      {bankFieldSaved
                        ? maskCorrectionValue('bank_account_number', bankAccountInput)
                        : '—'}
                    </p>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">{t.preservedConfirmations}</p>
                <Button
                  type="button"
                  size="sm"
                  variant={bankReconfirmed ? 'outline' : 'default'}
                  onClick={handleReconfirmBank}
                  disabled={!bankFieldSaved || resubmitted}
                >
                  {bankReconfirmed ? (
                    <>
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      {t.categoryConfirmed}
                    </>
                  ) : (
                    t.reconfirmCategory
                  )}
                </Button>
              </div>
            </>
          )}

          {activeTab === 'docs_clarify' && (
            <>
              <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <FileUp className="h-4 w-4 text-primary" aria-hidden="true" />
                  {items[1].title[language]}
                </div>
                <p className="text-xs text-muted-foreground">{items[1].reason[language]}</p>
                <Button
                  type="button"
                  size="sm"
                  variant={replacementUploaded ? 'outline' : 'default'}
                  onClick={handleAttachReplacement}
                  disabled={resubmitted}
                >
                  {replacementUploaded ? (
                    <>
                      <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-primary" aria-hidden="true" />
                      bank_statement_v2.pdf (preview)
                    </>
                  ) : (
                    t.replaceDocBtn
                  )}
                </Button>
                {replacementUploaded && (
                  <p className="text-[11px] text-muted-foreground">{t.docReplacedNote}</p>
                )}
              </div>

              <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <MessageSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                  {items[2].title[language]}
                </div>
                <p className="text-xs text-muted-foreground">{items[2].reason[language]}</p>
                <Textarea
                  aria-label={items[2].title[language]}
                  value={clarificationText}
                  onChange={(e) => setClarificationText(e.target.value)}
                  disabled={clarificationSent || resubmitted}
                  placeholder={t.clarifyPlaceholder}
                  rows={3}
                  className="text-xs"
                />
                {clarificationSent ? (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-primary">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {t.clarifySentNote}
                  </p>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleSendClarification}
                    disabled={clarificationText.trim().length < 5 || resubmitted}
                  >
                    <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {t.sendClarifyBtn}
                  </Button>
                )}
              </div>
            </>
          )}

          {activeTab === 'review' && (
            <>
              {resubmitted ? (
                <ResubmissionSuccessCard
                  submissionReference="PREVIEW-SEN-CDS-2026-000142-R2"
                  version={2}
                  originalReference="PREVIEW-SEN-CDS-2026-000142"
                  brokerDisplayName="Senfin Securities Limited"
                />
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-border bg-surface p-3.5 text-xs space-y-1.5">
                    <p className="font-semibold text-foreground">{t.consentTitle}</p>
                    <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentRenewed}
                        onChange={(e) => setConsentRenewed(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                      />
                      <span className="text-foreground">{t.consentRenewCheck}</span>
                    </label>
                    <label className="flex items-start gap-2.5 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reviewAck}
                        onChange={(e) => setReviewAck(e.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-input accent-primary"
                      />
                      <span className="text-foreground">{t.reviewReturnAck}</span>
                    </label>
                  </div>

                  <p className="text-[11px] text-muted-foreground">{t.recoveryNotice}</p>

                  <Button
                    type="button"
                    onClick={handleResubmit}
                    disabled={!canResubmit}
                    className="w-full"
                  >
                    {t.resubmitBtn}
                  </Button>
                </div>
              )}
            </>
          )}

          {activeTab === 'history' && (
            <div className="space-y-3">
              {resubmitted && (
                <ResubmissionSuccessCard
                  submissionReference="PREVIEW-SEN-CDS-2026-000142-R2"
                  version={2}
                  originalReference="PREVIEW-SEN-CDS-2026-000142"
                  brokerDisplayName="Senfin Securities Limited"
                />
              )}
              <SubmissionHistoryCard versions={history} />
              <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t.originalPreserved}
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
