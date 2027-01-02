import { AlertTriangle, CheckCircle2, Info, LockKeyhole, ShieldAlert } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import type { SupportedLocale } from '@/src/lib/i18n/dictionaries';
import {
  evaluateClientCondition,
  type ClientAnswerValue,
  type ClientQuestionnaireGroup,
  type ClientQuestionnaireQuestion,
} from '@/src/lib/questionnaire/client-schema';
import { cn } from '@/src/lib/utils';

interface DynamicFormRendererProps {
  groups: readonly ClientQuestionnaireGroup[];
  questions: readonly ClientQuestionnaireQuestion[];
  values: Readonly<Record<string, ClientAnswerValue | undefined>>;
  confirmedKeys: ReadonlySet<string>;
  errors: Readonly<Record<string, string>>;
  language: SupportedLocale;
  invalidationNotice?: string | null;
  onFieldChange: (fieldKey: string, value: ClientAnswerValue) => void;
  onConfirmSuggestion: (fieldKey: string, value: ClientAnswerValue) => void;
}

const UI_COPY = {
  required: { en: 'Required', si: 'අවශ්‍යයි', ta: 'அவசியம்' },
  optional: { en: 'Optional', si: 'විකල්පයි', ta: 'விருப்பமானது' },
  pendingRule: { en: 'Rule pending approval', si: 'රීතිය අනුමැතිය බලාපොරොත්තුවෙන්', ta: 'விதி ஒப்புதல் நிலுவையில்' },
  selectOption: { en: 'Select an option', si: 'විකල්පයක් තෝරන්න', ta: 'விருப்பத்தைத் தேர்ந்தெடுக்கவும்' },
  confirmSuggestion: { en: 'Use & confirm suggestion', si: 'යෝජනාව තහවුරු කරන්න', ta: 'பரிந்துரையை உறுதிப்படுத்து' },
  confirmedByYou: { en: 'Confirmed by you', si: 'ඔබ විසින් තහවුරු කරන ලදී', ta: 'நீங்கள் உறுதிப்படுத்தியது' },
  otpProtected: { en: 'Change requires SMS OTP in Settings', si: 'වෙනස් කිරීමට SMS OTP අවශ්‍යයි', ta: 'மாற்ற SMS OTP தேவை' },
  leadingZerosNote: { en: 'Stored as text · leading zeros preserved', si: 'පෙළක් ලෙස සුරැකේ · මුල් බිංදු ආරක්ෂිතයි', ta: 'உரையாக சேமிக்கப்படும் · பூஜ்யங்கள் பாதுகாக்கப்படும்' },
  complianceDraft: { en: 'Draft awaiting legal sign-off · Never pre-selected', si: 'නීති අනුමැතිය බලාපොරොත්තුවෙන් · පෙර-තෝරා නොමැත', ta: 'சட்ட ஒப்புதல் நிலுவையில் · முன்கூட்டியே தேர்ந்தெடுக்கப்படாது' },
};

export function DynamicFormRenderer({
  groups,
  questions,
  values,
  confirmedKeys,
  errors,
  language,
  invalidationNotice,
  onFieldChange,
  onConfirmSuggestion,
}: DynamicFormRendererProps) {
  const questionById = new Map(questions.map((q) => [q.questionId, q]));

  const renderField = (q: ClientQuestionnaireQuestion) => {
    const evalOutcome = evaluateClientCondition(q.visibilityConditions, values);
    // Keep 'unknown' distinct in progress accounting, but only render conditional follow-ups once triggered
    if (evalOutcome !== 'true') {
      return null;
    }

    const inputId = `q-field-${q.fieldKey}`;
    const errorMsg = errors[q.fieldKey];
    const currentValue = values[q.fieldKey];
    const isConfirmed = confirmedKeys.has(q.fieldKey);
    const isRequired =
      q.requiredState === 'required' || q.requiredState === 'conditional_required';
    const isReadonly =
      q.editableState === 'readonly_verified' ||
      q.editableState === 'locked' ||
      q.editableState === 'requires_otp_flow';
    const stringVal = typeof currentValue === 'string' ? currentValue : '';
    const hasUnconfirmedSuggestion =
      q.suggestedValue !== null &&
      q.suggestedValue !== '' &&
      !isConfirmed &&
      !stringVal;
    const isSpanFull =
      q.inputType === 'textarea' ||
      q.inputType === 'radio' ||
      q.inputType === 'confirmation' ||
      q.isComplianceQuestion ||
      q.inputType === 'address' ||
      hasUnconfirmedSuggestion;

    const helpId = `${inputId}-help`;
    const errId = `${inputId}-err`;
    const describedBy = [q.helpText[language] ? helpId : '', errorMsg ? errId : '']
      .filter(Boolean)
      .join(' ') || undefined;

    return (
      <div
        key={q.questionId}
        data-field-key={q.fieldKey}
        className={cn(
          'space-y-1.5',
          isSpanFull && 'sm:col-span-2',
        )}
      >
        {q.inputType === 'confirmation' ? (
          <label
            htmlFor={inputId}
            className={cn(
              'flex min-h-[44px] items-start gap-3 rounded-lg border p-3 text-xs cursor-pointer transition-colors',
              currentValue === true
                ? 'border-primary/50 bg-accent/40'
                : 'border-border bg-background hover:bg-muted/30',
            )}
          >
            <input
              id={inputId}
              type="checkbox"
              checked={currentValue === true}
              disabled={isReadonly}
              aria-invalid={Boolean(errorMsg)}
              aria-describedby={describedBy}
              onChange={(e) => onFieldChange(q.fieldKey, e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
            />
            <span className="min-w-0 space-y-1">
              <span className="block font-medium leading-snug text-foreground">
                {q.label[language]}
                {isRequired && <span className="text-destructive"> *</span>}
              </span>
              <span className="block text-[11px] leading-relaxed text-muted-foreground">
                {q.description[language]}
              </span>
            </span>
          </label>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <label htmlFor={inputId} className="text-xs font-medium text-foreground">
                {q.label[language]}
                {isRequired && !q.validationRules.pendingOfficialRule && (
                  <span className="text-destructive"> *</span>
                )}
              </label>
              <span className="text-[11px] text-muted-foreground">
                {isConfirmed ? (
                  <span className="inline-flex items-center gap-1 text-primary font-medium">
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    {UI_COPY.confirmedByYou[language]}
                  </span>
                ) : q.validationRules.pendingOfficialRule ? (
                  UI_COPY.pendingRule[language]
                ) : isReadonly ? (
                  <span className="inline-flex items-center gap-1">
                    <LockKeyhole className="h-3 w-3" aria-hidden="true" />
                    {UI_COPY.otpProtected[language]}
                  </span>
                ) : isRequired ? (
                  UI_COPY.required[language]
                ) : (
                  UI_COPY.optional[language]
                )}
              </span>
            </div>

            {hasUnconfirmedSuggestion && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2 text-xs">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-[11px] text-muted-foreground">
                    {q.sourceReference?.label[language] ?? 'Suggested value (unconfirmed)'}
                  </p>
                  <p className="font-medium text-foreground break-words">
                    {q.maskedSuggestedValue ?? String(q.suggestedValue)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs shrink-0"
                  onClick={() => onConfirmSuggestion(q.fieldKey, q.suggestedValue)}
                >
                  {UI_COPY.confirmSuggestion[language]}
                </Button>
              </div>
            )}

            {q.inputType === 'radio' ? (
              <fieldset className="space-y-1.5" aria-describedby={describedBy}>
                <legend className="sr-only">{q.label[language]}</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {q.allowedOptions.map((opt) => {
                    const optId = `${inputId}-${opt.value}`;
                    const selected = stringVal === opt.value;
                    return (
                      <label
                        key={opt.value}
                        htmlFor={optId}
                        className={cn(
                          'flex min-h-[42px] items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors',
                          selected
                            ? 'border-primary/60 bg-accent/50 font-medium text-foreground'
                            : 'border-border bg-background text-foreground hover:bg-muted/30',
                        )}
                      >
                        <input
                          id={optId}
                          type="radio"
                          name={q.fieldKey}
                          value={opt.value}
                          checked={selected}
                          disabled={isReadonly}
                          onChange={() => onFieldChange(q.fieldKey, opt.value)}
                          className="h-4 w-4 shrink-0 accent-primary"
                        />
                        <span className="leading-snug">{opt.label[language]}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            ) : q.inputType === 'select' ? (
              <select
                id={inputId}
                value={stringVal}
                disabled={isReadonly}
                aria-invalid={Boolean(errorMsg)}
                aria-describedby={describedBy}
                onChange={(e) => onFieldChange(q.fieldKey, e.target.value)}
                className={cn(
                  'flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60',
                  errorMsg && 'border-destructive',
                )}
              >
                <option value="">{UI_COPY.selectOption[language]}</option>
                {q.allowedOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label[language]}
                  </option>
                ))}
              </select>
            ) : q.inputType === 'textarea' ? (
              <textarea
                id={inputId}
                rows={2}
                value={stringVal}
                disabled={isReadonly}
                placeholder={q.placeholder?.[language]}
                aria-invalid={Boolean(errorMsg)}
                aria-describedby={describedBy}
                onChange={(e) => onFieldChange(q.fieldKey, e.target.value)}
                className={cn(
                  'flex w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60',
                  errorMsg && 'border-destructive',
                )}
              />
            ) : (
              <Input
                id={inputId}
                type={
                  q.inputType === 'date'
                    ? 'date'
                    : q.inputType === 'email'
                      ? 'email'
                      : 'text'
                }
                inputMode={
                  q.fieldKey === 'dividend_bank_account' ||
                  q.fieldKey === 'residential_postal_code' ||
                  q.fieldKey === 'correspondence_postal_code'
                    ? 'numeric'
                    : undefined
                }
                value={
                  isReadonly && typeof q.currentValue === 'string'
                    ? q.currentValue
                    : stringVal
                }
                disabled={isReadonly}
                placeholder={q.placeholder?.[language]}
                aria-invalid={Boolean(errorMsg)}
                aria-describedby={describedBy}
                onChange={(e) => onFieldChange(q.fieldKey, e.target.value)}
                className={cn('h-10', errorMsg && 'border-destructive')}
              />
            )}

            <p id={helpId} className="text-[11px] leading-relaxed text-muted-foreground">
              {q.helpText[language]}
              {q.validationRules.preserveLeadingZeros && (
                <span> · {UI_COPY.leadingZerosNote[language]}</span>
              )}
            </p>
          </>
        )}

        {q.isComplianceQuestion && q.legalTextLocked && (
          <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{UI_COPY.complianceDraft[language]}</span>
          </p>
        )}

        {q.approvalNotice && (
          <p className="flex items-start gap-1.5 rounded-md bg-muted/40 px-2.5 py-1.5 text-[11px] leading-snug text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>{q.approvalNotice[language]}</span>
          </p>
        )}

        {errorMsg && (
          <p id={errId} role="alert" className="flex items-center gap-1 text-[11px] font-medium text-destructive">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{errorMsg}</span>
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {invalidationNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-border bg-warning-surface px-3 py-2 text-xs text-warning-foreground"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{invalidationNotice}</span>
        </div>
      )}

      {groups.map((group) => {
        const groupQuestions = group.questionIds
          .map((id) => questionById.get(id))
          .filter((q): q is ClientQuestionnaireQuestion => Boolean(q));

        const visibleQuestions = groupQuestions.filter(
          (q) => evaluateClientCondition(q.visibilityConditions, values) === 'true',
        );
        if (visibleQuestions.length === 0) {
          return null;
        }

        return (
          <section
            key={group.groupKey}
            aria-label={group.title[language]}
            className={cn(
              'rounded-xl border border-border bg-surface-elevated p-4 space-y-3',
              group.isComplexDeclaration && 'border-warning/30',
            )}
          >
            <div className="space-y-0.5">
              <h3 className="text-sm font-semibold text-foreground">
                {group.title[language]}
              </h3>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {group.description[language]}
              </p>
            </div>

            <div
              className={cn(
                'grid grid-cols-1 gap-3.5',
                !group.isComplexDeclaration && 'sm:grid-cols-2',
              )}
            >
              {groupQuestions.map(renderField)}
            </div>
          </section>
        );
      })}
    </div>
  );
}
