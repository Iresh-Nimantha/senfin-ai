import { englishAnswer } from '../../lib/onboarding/intake';
import { useIntake } from '../../contexts/Intake';
import { acceptedQuestionnaireValues } from '../../lib/onboarding/application';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  MessageSquareText,
  Save,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { DynamicFormRenderer } from '@/src/components/questionnaire/DynamicFormRenderer';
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
import {
  buildSyntheticPreviewQuestionnaire,
  computeLiveProgress,
  evaluateClientCondition,
  getClientInvalidatedFieldsOnChange,
  parsePreviewConversationalReply,
  validateClientQuestionValue,
  type ClientAnswerValue,
  type ClientQuestionnaireDefinition,
} from '@/src/lib/questionnaire/client-schema';
import { cn } from '@/src/lib/utils';

interface QuestionnaireDialogProps {
  inline?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language: SupportedLocale;
  authenticated: boolean;
  emailVerified: boolean;
  applicationId: string | null;
  onOpenSignIn: () => void;
}

const DIALOG_COPY = {
  previewBanner: {
    en: 'Preview mode — no sensitive answers are stored in browser localStorage. Use your private application draft to save your answers.',
    si: 'පෙරදසුන් ප්‍රකාරය — සංවේදී පිළිතුරු බ්‍රව්සරයේ localStorage හි සුරැකෙන්නේ නැත. සුරැකීමට පිවිස දුරකථන අංකය තහවුරු කරන්න.',
    ta: 'முன்னோட்ட பயன்முறை — உணர்திறன் கொண்ட பதில்கள் localStorage இல் சேமிக்கப்படாது. சேமிக்க உள்நுழைந்து எண்ணைச் சரிபார்க்கவும்.',
  },
  allCategories: { en: 'All sections', si: 'සියලු අංශ', ta: 'அனைத்துப் பிரிவுகள்' },
  saveDraft: { en: 'Save draft', si: 'කෙටුම්පත සුරකින්න', ta: 'வரைவைச் சேமி' },
  validateReview: { en: 'Review & validate', si: 'සමාලෝචනය සහ සත්‍යාපනය', ta: 'மதிப்பாய்வு மற்றும் சரிபார்ப்பு' },
  confirmPrepare: { en: 'Confirm & prepare updates', si: 'තහවුරු කර සූදානම් කරන්න', ta: 'உறுதிப்படுத்தித் தயாரிக்கவும்' },
  backToForm: { en: 'Back to form', si: 'පෝරමයට ආපසු', ta: 'படிவத்திற்குத் திரும்பு' },
  interpretPlaceholder: {
    en: 'Try: "I live in Kandy, work at Example Holdings as an Engineer"',
    si: 'උදා: "I live in Kandy, work at Example Holdings as an Engineer"',
    ta: 'உதா: "I live in Kandy, work at Example Holdings as an Engineer"',
  },
  applyProposed: { en: 'Apply as unconfirmed values', si: 'තහවුරු නොකළ අගයන් ලෙස යොදන්න', ta: 'உறுதிப்படுத்தாத மதிப்புகளாக இடு' },
  parseButton: { en: 'Interpret reply', si: 'පිළිතුර විශ්ලේෂණය', ta: 'பதிலைப் பகுப்பாய்வு' },
  draftSavedPreview: {
    en: 'Draft validated in session memory (sign in to persist on the server).',
    si: 'කෙටුම්පත සැසි මතකයේ සත්‍යාපනය විය (සේවාදායකයේ සුරැකීමට පිවිසෙන්න).',
    ta: 'வரைவு அமர்வு நினைவகத்தில் சரிபார்க்கப்பட்டது.',
  },
  draftSavedServer: {
    en: 'Draft saved securely to server.',
    si: 'කෙටුම්පත සේවාදායකයේ ආරක්ෂිතව සුරකින ලදී.',
    ta: 'வரைவு சேவையகத்தில் பாதுகாப்பாக சேமிக்கப்பட்டது.',
  },
  requiredConfirmed: {
    en: 'required confirmed',
    si: 'අවශ්‍ය තහවුරු කළ',
    ta: 'அவசியமானவை உறுதிப்படுத்தப்பட்டன',
  },
};

const CATEGORY_TAB_LABELS: Record<string, Record<SupportedLocale, string>> = {
  all_active: { en: 'All', si: 'සියල්ල', ta: 'அனைத்தும்' },
  personal: { en: 'Identity', si: 'අනන්‍යතාව', ta: 'அடையாளம்' },
  contact: { en: 'Contact', si: 'සම්බන්ධතා', ta: 'தொடர்பு' },
  residential_address: { en: 'Address', si: 'ලිපිනය', ta: 'முகவரி' },
  correspondence_address: { en: 'Mailing', si: 'තැපැල්', ta: 'தொடர்பு முகவரி' },
  bank: { en: 'Bank', si: 'බැංකු', ta: 'வங்கி' },
  employment: { en: 'Employment', si: 'රැකියා', ta: 'வேலை' },
  financial: { en: 'Financial', si: 'මූල්‍ය', ta: 'நிதி' },
  tax_tin: { en: 'Tax & TIN', si: 'බදු / TIN', ta: 'வரி / TIN' },
  compliance: { en: 'PEP', si: 'PEP', ta: 'PEP' },
  consent: { en: 'Consent', si: 'කැමැත්ත', ta: 'சம்மதம்' },
};

function englishPreview(language: SupportedLocale) {
  const preview = buildSyntheticPreviewQuestionnaire(language);
  return { ...preview, questions: preview.questions.filter(q => q.fieldKey !== 'verified_phone_number') };
}

export function QuestionnaireDialog({
  inline = false,
  open,
  onOpenChange,
  language,
  authenticated,
  emailVerified,
  applicationId,
  onOpenSignIn,
}: QuestionnaireDialogProps) {
  const intake=useIntake();
  const [definition, setDefinition] = useState<ClientQuestionnaireDefinition>(() =>
    englishPreview(language),
  );
  const [values, setValues] = useState<Record<string, ClientAnswerValue | undefined>>({});
  const [confirmedKeys, setConfirmedKeys] = useState<Set<string>>(() => new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [activeCategory, setActiveCategory] = useState<string>('all_active');
  const [invalidationNotice, setInvalidationNotice] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ text: string; tone: 'info' | 'warning' } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [unsavedChanges, setUnsavedChanges] = useState(false);

  const [chatReplyInput, setChatReplyInput] = useState('');
  const [chatInterpretation, setChatInterpretation] = useState<{
    status: 'proposed' | 'ambiguous' | 'unsupported';
    reason?: string;
    candidates: Array<{ fieldKey: string; value: string; label: string }>;
  } | null>(null);

  // Load authoritative questionnaire from server when authenticated + applicationId present;
  // otherwise keep clearly labeled synthetic preview seed (zero localStorage KYC persistence).
  useEffect(() => {
    if (!open) return;

    if (!authenticated || !applicationId) {
      setDefinition(englishPreview(language));
      return;
    }

    let cancelled = false;
    setIsLoading(true);
    fetch(`/api/applications/${encodeURIComponent(applicationId)}/questionnaire?language=${language}`, {
      credentials: 'include',
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Unable to load questionnaire.');
        const data = (await res.json()) as {
          questionnaire?: ClientQuestionnaireDefinition;
        };
        if (!cancelled && data.questionnaire) {
          setDefinition(data.questionnaire);
          const seedValues: Record<string, ClientAnswerValue | undefined> = {};
          const seedConfirmed = new Set<string>();
          for (const q of data.questionnaire.questions) {
            if (q.currentValue !== null && q.currentValue !== undefined) {
              seedValues[q.fieldKey] = q.currentValue;
            }
            if (q.selectionReason === 'already_confirmed') {
              seedConfirmed.add(q.fieldKey);
            }
          }
          setValues((prev) => ({ ...seedValues, ...Object.fromEntries(Object.entries(prev).filter(([key])=>touched.has(key)&&!seedConfirmed.has(key))) }));
          setConfirmedKeys((prev) => new Set([...seedConfirmed, ...prev]));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDefinition(englishPreview(language));
          setStatusMessage({
            text: 'Unable to fetch live questionnaire; showing preview template.',
            tone: 'warning',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, authenticated, applicationId, language]);

  const [touched,markTouched]=useState<Set<string>>(new Set());
  useEffect(()=>{
    if(!open||isLoading||definition.isPreviewMode||!authenticated||!emailVerified||intake.status!=='Saved')return;
    const accepted=acceptedQuestionnaireValues(intake.draft);
    setValues(prev=>{
      const next={...prev};
      for(const q of definition.questions){
        if(!touched.has(q.fieldKey)&&!confirmedKeys.has(q.fieldKey)&&!q.isComplianceQuestion&&q.editableState==='editable'&&
           !next[q.fieldKey]&&accepted[q.fieldKey])next[q.fieldKey]=accepted[q.fieldKey];
      }
      return next;
    });
  },[open,isLoading,authenticated,emailVerified,intake.status,intake.draft,definition.questions,touched,confirmedKeys]);
  // Keep preview title/copy synced with language switcher without erasing entered values!
  useEffect(() => {
    if (definition.isPreviewMode) {
      setDefinition((prev) => ({ ...prev, language }));
    }
  }, [language, definition.isPreviewMode]);

  const progress = useMemo(
    () => computeLiveProgress(definition.questions, values, confirmedKeys),
    [definition.questions, values, confirmedKeys],
  );

  const categoryTabs = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = ['all_active'];
    for (const g of definition.groups) {
      if (!seen.has(g.categoryKey)) {
        seen.add(g.categoryKey);
        list.push(g.categoryKey);
      }
    }
    return list;
  }, [definition.groups]);

  const filteredGroups = useMemo(() => {
    if (activeCategory === 'all_active') return definition.groups;
    return definition.groups.filter((g) => g.categoryKey === activeCategory);
  }, [activeCategory, definition.groups]);

  const handleFieldChange = useCallback(
    (fieldKey: string, nextValue: ClientAnswerValue) => {
      const invalidated = getClientInvalidatedFieldsOnChange(fieldKey, nextValue);
      markTouched(prev=>new Set([...prev,fieldKey,...invalidated]));
      setValues((prev) => {
        const updated: Record<string, ClientAnswerValue | undefined> = {
          ...prev,
          [fieldKey]: nextValue,
        };
        for (const depKey of invalidated) {
          if (prev[depKey] !== undefined && prev[depKey] !== '') {
            updated[depKey] = '';
          }
        }
        return updated;
      });
      setConfirmedKeys((prev) => {
        const next = new Set(prev);
        next.add(fieldKey);
        for (const depKey of invalidated) next.delete(depKey);
        return next;
      });
      setErrors((prev) => {
        const next = { ...prev };
        delete next[fieldKey];
        for (const depKey of invalidated) delete next[depKey];
        return next;
      });

      if (invalidated.length > 0) {
        const hadValue = invalidated.some((k) => Boolean(values[k]));
        if (hadValue) {
          setInvalidationNotice(
            fieldKey === 'bank_name'
              ? language === 'si'
                ? 'බැංකුව වෙනස් කළ නිසා පෙර තෝරාගත් ශාඛාව ඉවත් කරන ලදී. කරුණාකර නව බැංකුවට අයත් ශාඛාවක් ඇතුළත් කරන්න.'
                : language === 'ta'
                  ? 'வங்கி மாற்றப்பட்டதால் முந்தைய கிளை அழிக்கப்பட்டது. புதிய கிளையை உள்ளிடவும்.'
                  : 'Previous branch cleared because the selected bank changed. Please enter a branch for the new bank.'
              : language === 'si'
                ? 'අදාළ තේරීම වෙනස් වූ නිසා යැපෙන ක්ෂේත්‍ර හිස් කරන ලදී.'
                : language === 'ta'
                  ? 'தொடர்புடைய தேர்வு மாறியதால் சார்பு புலங்கள் அழிக்கப்பட்டன.'
                  : 'Dependent fields were cleared after your selection changed.',
          );
        }
      } else {
        setInvalidationNotice(null);
      }

      setUnsavedChanges(true);
      setStatusMessage(null);
    },
    [language, values],
  );

  const handleConfirmSuggestion = useCallback((fieldKey: string, value: ClientAnswerValue) => {
    markTouched(prev=>new Set([...prev,fieldKey]));
    setValues((prev) => ({ ...prev, [fieldKey]: value }));
    setConfirmedKeys((prev) => {
      const next = new Set(prev);
      next.add(fieldKey);
      return next;
    });
    setErrors((prev) => {
      const next = { ...prev };
      delete next[fieldKey];
      return next;
    });
    setUnsavedChanges(true);
    setStatusMessage(null);
  }, []);

  const handleSaveDraft = useCallback(async () => {
    if (!authenticated || !applicationId) {
      setUnsavedChanges(false);
      setStatusMessage({ text: DIALOG_COPY.draftSavedPreview[language], tone: 'info' });
      return;
    }

    const entries = Object.entries(values)
      .filter(([, val]) => val !== undefined && val !== '')
      .map(([fieldKey, value]) => ({ fieldKey, value: value ?? null }));

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/questionnaire/draft`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionnaireId: definition.questionnaireId,
            expectedRevision: definition.applicationRevision,
            entries,
          }),
        },
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Could not save draft.');
      }
      setUnsavedChanges(false);
      setStatusMessage({ text: DIALOG_COPY.draftSavedServer[language], tone: 'info' });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Unable to save draft.',
        tone: 'warning',
      });
    }
  }, [authenticated, applicationId, values, definition, language]);

  const handleInterpretReply = useCallback(async () => {
    const text = chatReplyInput.trim();
    if (!text) return;

    if (!authenticated || !applicationId) {
      setChatInterpretation(parsePreviewConversationalReply(text));
      return;
    }

    try {
      const res = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/questionnaire/interpret`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, messageId: `ui-${Date.now()}` }),
        },
      );
      if (!res.ok) {
        setChatInterpretation(parsePreviewConversationalReply(text));
        return;
      }
      const data = (await res.json()) as {
        candidates?: Array<{
          fieldKey: string;
          proposedValue: string | boolean | null;
          interpretationStatus: string;
          ambiguityReason: string | null;
        }>;
      };
      const items = data.candidates ?? [];
      const firstAmbiguous = items.find((c) => c.interpretationStatus === 'ambiguous');
      const proposed = items.filter(
        (c) => c.interpretationStatus === 'proposed' && typeof c.proposedValue === 'string',
      );
      if (proposed.length === 0) {
        setChatInterpretation({
          status: firstAmbiguous ? 'ambiguous' : 'unsupported',
          reason:
            firstAmbiguous?.ambiguityReason ||
            'Please mention the specific field clearly. Compliance and consent choices cannot be inferred from chat.',
          candidates: [],
        });
        return;
      }
      setChatInterpretation({
        status: 'proposed',
        candidates: proposed.map((c) => ({
          fieldKey: c.fieldKey,
          value: String(c.proposedValue),
          label:
            definition.questions.find((q) => q.fieldKey === c.fieldKey)?.label[language] ??
            c.fieldKey,
        })),
      });
    } catch {
      setChatInterpretation(parsePreviewConversationalReply(text));
    }
  }, [chatReplyInput, authenticated, applicationId, definition.questions, language]);

  const handleApplyProposedCandidates = useCallback(() => {
    if (!chatInterpretation || chatInterpretation.candidates.length === 0) return;
    setValues((prev) => {
      const updated = { ...prev };
      for (const item of chatInterpretation.candidates) {
        updated[item.fieldKey] = item.value;
      }
      return updated;
    });
    // Explicitly do NOT mark proposed conversational values as confirmed — applicant must review
    setConfirmedKeys((prev) => {
      const next = new Set(prev);
      for (const item of chatInterpretation.candidates) {
        next.delete(item.fieldKey);
      }
      return next;
    });
    setUnsavedChanges(true);
    setChatReplyInput('');
    setChatInterpretation(null);
    setStatusMessage({
      text: 'Proposed answers applied to form. Please review and confirm each field.',
      tone: 'info',
    });
  }, [chatInterpretation]);

  const handleValidateAndReview = useCallback(() => {
    const nextErrors: Record<string, string> = {};
    for (const q of definition.questions) {
      const outcome = evaluateClientCondition(q.visibilityConditions, values);
      if (outcome !== 'true') continue;
      const isRequired =
        q.requiredState === 'required' || q.requiredState === 'conditional_required';
      const value = values[q.fieldKey];
      const err = typeof value === 'string' && value.trim() && !englishAnswer(value)
        ? 'Enter the answer in English.'
        : validateClientQuestionValue(q, value, language, isRequired);
      if (err) {
        nextErrors[q.fieldKey] = err;
      }
    }
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      setActiveCategory('all_active');
      setReviewMode(false);
      setStatusMessage({
        text:
          language === 'si'
            ? `කරුණාකර දෝෂ ${Object.keys(nextErrors).length}ක් නිවැරදි කරන්න.`
            : language === 'ta'
              ? `${Object.keys(nextErrors).length} பிழைகளைச் சரிசெய்யவும்.`
              : `Please review ${Object.keys(nextErrors).length} field(s) before continuing.`,
        tone: 'warning',
      });
      return;
    }

    setStatusMessage(null);
    setReviewMode(true);
  }, [definition.questions, values, language]);

  const handleConfirmPreparedUpdates = useCallback(async () => {
    if (!authenticated || !applicationId) {
      setUnsavedChanges(false);
      setReviewMode(false);
      setStatusMessage({
        text: 'Validation passed in preview mode. Use your private application draft to save your answers.',
        tone: 'info',
      });
      return;
    }

    const updates = definition.questions
      .filter((q) => q.editableState === 'editable' && values[q.fieldKey] !== undefined && values[q.fieldKey] !== '')
      .map((q) => ({ fieldKey: q.fieldKey, value: values[q.fieldKey] ?? null }));

    try {
      const prepRes = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/questionnaire/prepare-answers`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionnaireId: definition.questionnaireId,
            expectedRevision: definition.applicationRevision,
            updates,
            idempotencyKey: `ui-${Date.now()}`,
          }),
        },
      );
      if (!prepRes.ok) {
        const errBody = (await prepRes.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Could not prepare answers.');
      }
      const prepJson = (await prepRes.json()) as {
        preparedAction?: { actionId: string };
      };
      const actionId = prepJson.preparedAction?.actionId;
      if (!actionId) throw new Error('Missing prepared action ID.');

      const confirmRes = await fetch(
        `/api/applications/${encodeURIComponent(applicationId)}/questionnaire/confirm-answers`,
        {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actionId,
            expectedRevision: definition.applicationRevision,
            explicitlyConfirmedSensitive: true,
            idempotencyKey: `confirm-${actionId}`,
          }),
        },
      );
      if (!confirmRes.ok) {
        const errBody = (await confirmRes.json().catch(() => null)) as { error?: string } | null;
        throw new Error(errBody?.error || 'Could not confirm answers.');
      }
      setUnsavedChanges(false);
      setReviewMode(false);
      setStatusMessage({
        text: 'Answers confirmed and prepared safely (final CDS submission stays Phase 15 gated).',
        tone: 'info',
      });
    } catch (err) {
      setStatusMessage({
        text: err instanceof Error ? err.message : 'Unable to save answers.',
        tone: 'warning',
      });
    }
  }, [authenticated, applicationId, definition, values]);

  const Title = inline ? 'h3' : DialogTitle;
  const Description = inline ? 'p' : DialogDescription;
  const content = (
    <>
      <DialogHeader className="shrink-0 border-b border-border px-4 py-3.5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-2 pr-8">
            <div className="min-w-0 space-y-0.5">
              <Title className="flex items-center gap-2 text-base font-semibold text-foreground">
                <ClipboardList className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {definition.title[language]}
              </Title>
              <Description className="text-xs leading-relaxed text-muted-foreground">
                {definition.description[language]}
              </Description>
            </div>

            <span className="text-xs">English</span>
          </div>

          {/* Authoritative required-field completion bar */}
          <div className="mt-3 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
              <span>
                {progress.requiredCompleted}/{progress.requiredTotal}{' '}
                {DIALOG_COPY.requiredConfirmed[language]}
                {unsavedChanges && <span> · Unsaved changes</span>}
              </span>
              <span className="font-medium text-foreground">{progress.percentage}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-200"
                style={{ width: `${progress.percentage}%` }}
              />
            </div>
          </div>
          {intake.ready && <p className="text-xs text-muted-foreground">Confirmed English answers fill blank fields automatically. Check existing answers before saving.</p>}
        </DialogHeader>

        <div className="senfin-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-4">
          {(!authenticated || !emailVerified) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-warning-surface px-3 py-2 text-xs text-warning-foreground">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <span>{DIALOG_COPY.previewBanner[language]}</span>
              </div>
              {!authenticated && (
                <Button type="button" size="sm" variant="outline" onClick={onOpenSignIn}>
                  Sign in
                </Button>
              )}
            </div>
          )}

          {/* Conversational answer extraction input */}
          {!reviewMode && (
            <div className="rounded-xl border border-border bg-surface p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                <MessageSquareText className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>Fill from a short message</span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <label htmlFor="q-conversational-input" className="sr-only">
                  Conversational answer input
                </label>
                <Input
                  id="q-conversational-input"
                  value={chatReplyInput}
                  onChange={(e) => setChatReplyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleInterpretReply();
                    }
                  }}
                  placeholder={DIALOG_COPY.interpretPlaceholder[language]}
                  className="h-9 text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 shrink-0"
                  onClick={() => void handleInterpretReply()}
                >
                  <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  {DIALOG_COPY.parseButton[language]}
                </Button>
              </div>
              {chatInterpretation && (
                <div className="rounded-lg border border-border bg-background p-2.5 text-xs space-y-2">
                  {chatInterpretation.candidates.length > 0 ? (
                    <>
                      <p className="text-[11px] text-muted-foreground">
                        Proposed updates (never auto-confirmed):
                      </p>
                      <ul className="space-y-1">
                        {chatInterpretation.candidates.map((c) => (
                          <li key={`${c.fieldKey}-${c.value}`} className="text-xs text-foreground">
                            <span className="font-medium">{c.label}:</span> {c.value}
                          </li>
                        ))}
                      </ul>
                      <Button type="button" size="sm" onClick={handleApplyProposedCandidates}>
                        {DIALOG_COPY.applyProposed[language]}
                      </Button>
                    </>
                  ) : (
                    <p className="flex items-start gap-1.5 text-[11px] text-warning-foreground">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                      <span>{chatInterpretation.reason}</span>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Category filter bar */}
          {!reviewMode && (
            <div className="senfin-scroll flex items-center gap-1 overflow-x-auto pb-1">
              {categoryTabs.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={cn(
                    'shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer',
                    activeCategory === cat
                      ? 'bg-accent text-accent-foreground'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {CATEGORY_TAB_LABELS[cat]?.[language] ?? cat}
                </button>
              ))}
            </div>
          )}

          {statusMessage && (
            <div
              role="status"
              className={cn(
                'flex items-start gap-2 rounded-lg border border-border px-3 py-2 text-xs',
                statusMessage.tone === 'warning'
                  ? 'bg-warning-surface text-warning-foreground'
                  : 'bg-muted/50 text-foreground',
              )}
            >
              {statusMessage.tone === 'warning' ? (
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {isLoading ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              Loading questionnaire...
            </p>
          ) : reviewMode ? (
            <section className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-foreground">
                  Review before confirming
                </h3>
                <p className="text-xs text-muted-foreground">
                  Please check every entered value below. Sensitive identifiers and compliance declarations require your explicit confirmation.
                </p>
              </div>
              <dl className="divide-y divide-border text-xs">
                {definition.questions
                  .filter((q) => evaluateClientCondition(q.visibilityConditions, values) === 'true')
                  .filter((q) => values[q.fieldKey] !== undefined && values[q.fieldKey] !== '')
                  .map((q) => (
                    <div
                      key={q.questionId}
                      className="flex flex-col gap-0.5 py-2 sm:flex-row sm:justify-between sm:gap-4"
                    >
                      <dt className="text-muted-foreground">{q.label[language]}</dt>
                      <dd className="font-medium text-foreground sm:text-right break-words">
                        {typeof values[q.fieldKey] === 'boolean'
                          ? values[q.fieldKey]
                            ? 'Confirmed (Yes)'
                            : 'No'
                          : String(values[q.fieldKey])}
                      </dd>
                    </div>
                  ))}
              </dl>
            </section>
          ) : (
            <DynamicFormRenderer
              groups={filteredGroups}
              questions={definition.questions}
              values={values}
              confirmedKeys={confirmedKeys}
              errors={errors}
              language={language}
              invalidationNotice={invalidationNotice}
              onFieldChange={handleFieldChange}
              onConfirmSuggestion={handleConfirmSuggestion}
            />
          )}
        </div>

        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border bg-surface/80 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2">
            {reviewMode ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setReviewMode(false)}
              >
                {DIALOG_COPY.backToForm[language]}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void handleSaveDraft()}
              >
                <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {DIALOG_COPY.saveDraft[language]}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden text-[11px] text-muted-foreground sm:inline tabular-nums">
              v{definition.rulesVersion}
            </span>
            {reviewMode ? (
              <Button type="button" size="sm" onClick={() => void handleConfirmPreparedUpdates()}>
                {DIALOG_COPY.confirmPrepare[language]}
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={handleValidateAndReview}>
                {DIALOG_COPY.validateReview[language]}
              </Button>
            )}
          </div>
        </footer>
    </>
  );
  const panel = inline ? (
    <section className="flex max-h-[75dvh] flex-col overflow-hidden rounded-xl border border-border bg-background">{content}</section>
  ) : (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[calc(100vw-1rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:w-full">
        {content}
      </DialogContent>
    </Dialog>
  );
  return panel;
}
