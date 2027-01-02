import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Edit3, ShieldAlert } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import { cn } from '@/src/lib/utils';

export type SmartDefaultOrigin =
  | 'extracted_nic'
  | 'verified_account'
  | 'calculated_dob'
  | 'bank_reference'
  | 'confirm_required';

export interface SmartDefaultItemProps {
  fieldKey: string;
  label: string;
  value: string;
  origin: SmartDefaultOrigin;
  isUncertain?: boolean;
  confirmed?: boolean;
}

const ORIGIN_COPY: Readonly<Record<SmartDefaultOrigin, Record<'en' | 'si' | 'ta', string>>> = {
  extracted_nic: {
    en: 'Extracted from your NIC',
    si: 'ඔබගේ ජාතික හැඳුනුම්පතෙන් ලබාගත්තා',
    ta: 'உங்கள் தேசிய அடையாள அட்டையிலிருந்து பெறப்பட்டது',
  },
  verified_account: {
    en: 'Retrieved from your verified account',
    si: 'ඔබගේ තහවුරු කළ ගිණුමෙන් ලබාගත්තා',
    ta: 'உங்கள் சரிபார்க்கப்பட்ட கணக்கிலிருந்து பெறப்பட்டது',
  },
  calculated_dob: {
    en: 'Calculated from your date of birth',
    si: 'ඔබගේ උපන් දිනය අනුව ගණනය කරන ලදී',
    ta: 'உங்கள் பிறந்த தேதியிலிருந்து கணக்கிடப்பட்டது',
  },
  bank_reference: {
    en: 'Matched using bank reference data',
    si: 'බැංකු යොමු දත්ත භාවිතයෙන් ගලපන ලදී',
    ta: 'வங்கி குறிப்புத் தரவைப் பயன்படுத்திப் பொருத்தப்பட்டது',
  },
  confirm_required: {
    en: 'Please confirm this information',
    si: 'කරුණාකර මෙම තොරතුරු තහවුරු කරන්න',
    ta: 'தயவுசெய்து இந்தத் தகவலை உறுதிப்படுத்தவும்',
  },
};

const CARD_COPY = {
  title: {
    en: 'Smart defaults & data review',
    si: 'ස්මාර්ට් පෙරනිමි සහ දත්ත සමාලෝචනය',
    ta: 'ஸ்மார்ட் இயல்புநிலைகள் மற்றும் தரவு ஆய்வு',
  },
  subtitle: {
    en: 'Suggestions below are never treated as verified until you confirm them explicitly.',
    si: 'ඔබ පැහැදිලිව තහවුරු කරන තෙක් පහත යෝජනා සත්‍යාපිත ලෙස නොසැලකේ.',
    ta: 'நீங்கள் வெளிப்படையாக உறுதிப்படுத்தும் வரை கீழே உள்ள பரிந்துரைகள் சரிபார்க்கப்பட்டதாகக் கருதப்படாது.',
  },
  empty: {
    en: 'No suggested defaults are ready yet. Upload your NIC or bank document to prepare suggestions automatically.',
    si: 'තවමත් යෝජනා සූදානම් නැත. ස්වයංක්‍රීය යෝජනා සඳහා ඔබගේ NIC හෝ බැංකු ලේඛනය උඩුගත කරන්න.',
    ta: 'இன்னும் பரிந்துரைகள் தயாராக இல்லை. தானியங்கி பரிந்துரைகளுக்கு உங்கள் NIC அல்லது வங்கி ஆவணத்தைப் பதிவேற்றவும்.',
  },
  bankNotice: {
    en: 'Official bank reference list is pending import. Entered bank names are kept verbatim for review.',
    si: 'නිල බැංකු යොමු ලැයිස්තුව තවමත් ආනයනය කර නොමැත. ඇතුළත් කළ බැංකු නම් එලෙසම තබා ඇත.',
    ta: 'அதிகாரப்பூர்வ வங்கி குறிப்புப் பட்டியல் இன்னும் சேர்க்கப்படவில்லை. உள்ளிட்ட பெயர்கள் அப்படியே பாதுகாக்கப்படுகின்றன.',
  },
  confirm: {
    en: 'Confirm',
    si: 'තහවුරු කරන්න',
    ta: 'உறுதிப்படுத்து',
  },
  confirmed: {
    en: 'Confirmed by you',
    si: 'ඔබ විසින් තහවුරු කරන ලදී',
    ta: 'நீங்கள் உறுதிப்படுத்தியது',
  },
  edit: {
    en: 'Edit',
    si: 'සංස්කරණය',
    ta: 'திருத்து',
  },
  save: {
    en: 'Save & confirm',
    si: 'සුරකින්න සහ තහවුරු කරන්න',
    ta: 'சேமித்து உறுதிப்படுத்து',
  },
  cancel: {
    en: 'Cancel',
    si: 'අවලංගු කරන්න',
    ta: 'ரத்து செய்',
  },
  uncertainHint: {
    en: 'Please check carefully before confirming.',
    si: 'තහවුරු කිරීමට පෙර හොඳින් පරීක්ෂා කරන්න.',
    ta: 'உறுதிப்படுத்தும் முன் கவனமாக சரிபார்க்கவும்.',
  },
};

export interface SmartDefaultsReviewCardProps {
  items: SmartDefaultItemProps[];
  bankRegistryPending?: boolean;
  language?: 'en' | 'si' | 'ta';
  embedded?: boolean;
  onConfirmItem?: (fieldKey: string, value: string) => void;
}

export function SmartDefaultsReviewCard({
  items,
  bankRegistryPending = true,
  language = 'en',
  embedded = false,
  onConfirmItem,
}: SmartDefaultsReviewCardProps) {
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState('');
  const [localConfirmed, setLocalConfirmed] = useState<Record<string, string>>({});

  return (
    <section
      aria-label={CARD_COPY.title[language]}
      className={
        embedded
          ? 'space-y-3'
          : 'rounded-xl border border-border bg-surface-elevated p-4 space-y-3'
      }
    >
      {!embedded && (
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">
            {CARD_COPY.title[language]}
          </h3>
          <p className="text-xs text-muted-foreground leading-relaxed">
            {CARD_COPY.subtitle[language]}
          </p>
        </div>
      )}
      {embedded && (
        <p className="text-xs text-muted-foreground leading-relaxed">
          {CARD_COPY.subtitle[language]}
        </p>
      )}

      {bankRegistryPending && (
        <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>{CARD_COPY.bankNotice[language]}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-background/60 px-3 py-4 text-xs text-muted-foreground">
          {CARD_COPY.empty[language]}
        </div>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => {
            const confirmedValue = localConfirmed[item.fieldKey];
            const isConfirmed = Boolean(item.confirmed || confirmedValue);
            const displayVal = confirmedValue ?? item.value;
            const isEditing = editingKey === item.fieldKey;

            return (
              <li
                key={item.fieldKey}
                className={cn(
                  'rounded-lg border px-3 py-2.5 space-y-2',
                  isConfirmed
                    ? 'border-border bg-background'
                    : item.isUncertain
                      ? 'border-warning/40 bg-warning-surface/40'
                      : 'border-border bg-background',
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-xs font-medium text-foreground">{item.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {isConfirmed ? CARD_COPY.confirmed[language] : ORIGIN_COPY[item.origin][language]}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isConfirmed ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {CARD_COPY.confirmed[language]}
                      </span>
                    ) : !isEditing ? (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingKey(item.fieldKey);
                            setDraftValue(displayVal);
                          }}
                        >
                          <Edit3 className="h-3 w-3 mr-1" aria-hidden="true" />
                          {CARD_COPY.edit[language]}
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setLocalConfirmed((prev) => ({ ...prev, [item.fieldKey]: displayVal }));
                            onConfirmItem?.(item.fieldKey, displayVal);
                          }}
                        >
                          {CARD_COPY.confirm[language]}
                        </Button>
                      </>
                    ) : null}
                  </div>
                </div>

                {isEditing ? (
                  <div className="space-y-2 pt-1">
                    <label htmlFor={`default-edit-${item.fieldKey}`} className="sr-only">
                      {item.label}
                    </label>
                    <input
                      id={`default-edit-${item.fieldKey}`}
                      type="text"
                      value={draftValue}
                      onChange={(e) => setDraftValue(e.target.value)}
                      className="w-full rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div className="flex items-center gap-2 justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setEditingKey(null)}
                      >
                        {CARD_COPY.cancel[language]}
                      </Button>
                      <Button
                        size="sm"
                        disabled={!draftValue.trim()}
                        onClick={() => {
                          const trimmed = draftValue.trim();
                          if (!trimmed) return;
                          setLocalConfirmed((prev) => ({ ...prev, [item.fieldKey]: trimmed }));
                          setEditingKey(null);
                          onConfirmItem?.(item.fieldKey, trimmed);
                        }}
                      >
                        {CARD_COPY.save[language]}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-foreground break-words">
                    {displayVal}
                  </p>
                )}

                {item.isUncertain && !isConfirmed && (
                  <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <AlertTriangle className="h-3 w-3 text-warning shrink-0" aria-hidden="true" />
                    <span>{CARD_COPY.uncertainHint[language]}</span>
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
