import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, Check, ShieldAlert } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import type {
  consentCardPropsSchema,
  extractedFieldsFormPropsSchema,
  missingInformationFormPropsSchema,
} from '@/src/lib/generative-ui/schemas';

const PROVENANCE_LABEL: Record<string, string> = {
  extracted: 'Extracted from document',
  derived: 'Derived',
  suggested: 'Suggested (unconfirmed)',
  manual: 'Entered manually',
  confirmed: 'Confirmed by applicant',
};

export function ExtractedFieldsForm({
  title,
  category,
  fields,
  readOnly = false,
  onSave,
  onInspectEvidence,
}: z.infer<typeof extractedFieldsFormPropsSchema> & {
  onSave?: (values: Record<string, string>) => void;
  onInspectEvidence?: (fieldKey: string) => void;
}) {
  const defaultValues = Object.fromEntries(fields.map((f) => [f.fieldKey, f.value]));
  const shape = Object.fromEntries(
    fields.map((f) => [
      f.fieldKey,
      f.required ? z.string().trim().min(1, `${f.label} is required.`) : z.string(),
    ]),
  );
  const dynamicSchema = z.object(shape);
  const [savedNotice, setSavedNotice] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Record<string, string>>({
    resolver: zodResolver(dynamicSchema),
    defaultValues,
  });

  const handleValidSubmit = (values: Record<string, string>) => {
    setSavedNotice(true);
    onSave?.(values);
  };

  return (
    <form
      onSubmit={handleSubmit(handleValidSubmit)}
      className="rounded-xl border border-border bg-surface-elevated p-4 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground">{title}</h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {category} · Suggested values are never marked confirmed automatically
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {fields.map((field) => {
          const inputId = `ext-${field.fieldKey}`;
          const errorMessage = errors[field.fieldKey]?.message;
          return (
            <div key={field.fieldKey} className="space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-1">
                <label htmlFor={inputId} className="text-xs font-medium text-foreground">
                  {field.label}
                  {field.required && <span className="text-destructive"> *</span>}
                </label>
                <span className="text-[11px] text-muted-foreground">
                  {PROVENANCE_LABEL[field.provenance] ?? field.provenance}
                </span>
              </div>
              <Input
                id={inputId}
                disabled={readOnly}
                aria-invalid={Boolean(errorMessage)}
                {...register(field.fieldKey)}
              />
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                {field.sourceRef && <span>Source: {field.sourceRef}</span>}
                {field.hasConflict && (
                  <span className="inline-flex items-center gap-1 font-medium text-warning">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    Conflict requires review
                  </span>
                )}
                {onInspectEvidence && (
                  <button
                    type="button"
                    onClick={() => onInspectEvidence(field.fieldKey)}
                    className="font-medium text-primary hover:underline cursor-pointer"
                  >
                    View evidence
                  </button>
                )}
              </div>
              {errorMessage && (
                <p role="alert" className="text-[11px] text-destructive">
                  {String(errorMessage)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {savedNotice && (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Validation passed (preview only — backend writes remain gated)
        </p>
      )}

      {!readOnly && (
        <div className="flex justify-end">
          <Button type="submit" size="sm">
            Save and continue
          </Button>
        </div>
      )}
    </form>
  );
}

export function MissingInformationForm({
  title,
  fields,
  onSave,
}: z.infer<typeof missingInformationFormPropsSchema> & {
  onSave?: (values: Record<string, string | boolean>) => void;
}) {
  const [values, setValues] = useState<Record<string, string | boolean>>(() =>
    Object.fromEntries(fields.map((f) => [f.fieldKey, f.inputType === 'boolean' ? false : ''])),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors: Record<string, string> = {};
    for (const field of fields) {
      if (field.required) {
        const val = values[field.fieldKey];
        if (field.inputType !== 'boolean' && String(val).trim().length === 0) {
          nextErrors[field.fieldKey] = `${field.label} is required.`;
        }
      }
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      setSaved(true);
      onSave?.(values);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-xl border border-border bg-surface-elevated p-4 space-y-4"
    >
      <h4 className="text-sm font-semibold text-foreground">{title}</h4>
      <div className="space-y-3">
        {fields.map((field) => {
          const id = `miss-${field.fieldKey}`;
          return (
            <div key={field.fieldKey} className="space-y-1">
              {field.inputType === 'boolean' ? (
                <label
                  htmlFor={id}
                  className="flex min-h-[44px] items-start gap-2.5 rounded-lg border border-border bg-surface p-2.5 text-xs text-foreground cursor-pointer"
                >
                  <input
                    id={id}
                    type="checkbox"
                    checked={Boolean(values[field.fieldKey])}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.fieldKey]: e.target.checked }))
                    }
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  <span>
                    <span className="font-medium">{field.label}</span>
                    {field.helperText && (
                      <span className="mt-0.5 block text-muted-foreground">
                        {field.helperText}
                      </span>
                    )}
                  </span>
                </label>
              ) : field.inputType === 'select' ? (
                <>
                  <label htmlFor={id} className="block text-xs font-medium text-foreground">
                    {field.label}
                    {field.required && <span className="text-destructive"> *</span>}
                  </label>
                  <select
                    id={id}
                    value={String(values[field.fieldKey] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.fieldKey]: e.target.value }))
                    }
                    className="flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                  >
                    <option value="">Select an option</option>
                    {(field.options ?? []).map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </>
              ) : (
                <>
                  <label htmlFor={id} className="block text-xs font-medium text-foreground">
                    {field.label}
                    {field.required && <span className="text-destructive"> *</span>}
                  </label>
                  <Input
                    id={id}
                    type={field.inputType === 'date' ? 'date' : 'text'}
                    value={String(values[field.fieldKey] ?? '')}
                    onChange={(e) =>
                      setValues((prev) => ({ ...prev, [field.fieldKey]: e.target.value }))
                    }
                  />
                </>
              )}
              {errors[field.fieldKey] && (
                <p role="alert" className="text-[11px] text-destructive">
                  {errors[field.fieldKey]}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {saved && (
        <p className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
          Validated (preview only — no database write)
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" size="sm">
          Continue
        </Button>
      </div>
    </form>
  );
}

/**
 * ConsentCard: Checkboxes always start UNCHECKED — never auto-confirmed.
 */
export function ConsentCard({
  items,
  submissionAllowed = false,
}: z.infer<typeof consentCardPropsSchema>) {
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const allRequiredChecked = items
    .filter((item) => item.required)
    .every((item) => Boolean(checked[item.consentKey]));

  return (
    <div className="rounded-xl border border-border bg-surface-elevated p-4 space-y-3">
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
        <div>
          <h4 className="text-sm font-semibold text-foreground">Applicant declarations & consent</h4>
          <p className="text-xs text-muted-foreground">
            Please read carefully and tick each declaration explicitly. None are pre-selected.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {items.map((item) => {
          const id = `consent-${item.consentKey}`;
          return (
            <label
              key={item.consentKey}
              htmlFor={id}
              className="flex min-h-[44px] items-start gap-2.5 rounded-lg border border-border bg-surface p-3 text-xs cursor-pointer"
            >
              <input
                id={id}
                type="checkbox"
                checked={Boolean(checked[item.consentKey])}
                onChange={(e) =>
                  setChecked((prev) => ({ ...prev, [item.consentKey]: e.target.checked }))
                }
                className="mt-0.5 h-4 w-4 accent-primary shrink-0"
              />
              <span>
                <span className="font-semibold text-foreground">
                  {item.title}
                  {item.required && <span className="text-destructive"> *</span>}
                </span>
                <span className="mt-0.5 block leading-relaxed text-muted-foreground">
                  {item.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span className="text-[11px] text-muted-foreground">
          {submissionAllowed
            ? allRequiredChecked
              ? 'All required declarations checked'
              : 'Complete required declarations to submit'
            : 'Submission disabled pending Phase 02 security gate'}
        </span>
        <Button size="sm" disabled={!submissionAllowed || !allRequiredChecked}>
          Submit application
        </Button>
      </div>
    </div>
  );
}
