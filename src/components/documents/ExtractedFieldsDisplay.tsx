import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  RefreshCw,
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
import { cn } from '@/src/lib/utils';
import type { SupportedLang } from '@/src/lib/documents/client-validator';

export interface ExtractedField {
  fieldKey: string;
  label: string;
  value: string;
  maskedDisplayValue?: string;
  requiresConfirmation: boolean;
  provenance: string;
  hasConflict: boolean;
  conflictReason?: string;
  state: 'matched' | 'conflict' | 'single_source' | 'missing' | 'locked_confirmed' | 'consistent';
  category: string;
  dataType: 'text' | 'date' | 'nic' | 'account_number' | 'address' | 'tin' | 'identifier';
  editable: boolean;
}

interface ExtractedFieldsDisplayProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentId: string;
  documentType: string;
  language: SupportedLang;
  onConfirmField: (fieldKey: string, value: string) => Promise<void>;
  onExtract: () => Promise<void>;
  isExtracting: boolean;
  extractedFields: ExtractedField[];
  extractionStatus: 'idle' | 'extracting' | 'completed' | 'failed';
  extractionError?: string;
}

const FIELD_LABELS: Record<string, Record<SupportedLang, string>> = {
  fullLegalName: { en: 'Full legal name', si: 'සම්පූර්ණ නීත්‍යානුකූල නම', ta: 'முழு சட்டபூர்வ பெயர்' },
  surname: { en: 'Surname', si: 'වාසගම', ta: 'குடும்பப் பெயர்' },
  givenNames: { en: 'Given names', si: 'මුල් නම්', ta: 'முதல் பெயர்கள்' },
  nicNumber: { en: 'NIC number', si: 'ජාතික හැඳුනුම්පත් අංකය', ta: 'தேசிய அடையாள அட்டை எண்' },
  dateOfBirth: { en: 'Date of birth', si: 'උපන් දිනය', ta: 'பிறந்த தேதி' },
  gender: { en: 'Gender / Sex', si: 'ස්ත්‍රී පුරුෂ භාවය', ta: 'பாலினம்' },
  placeOfBirth: { en: 'Place of birth', si: 'උපන් ස්ථානය', ta: 'பிறந்த இடம்' },
  nationality: { en: 'Nationality', si: 'ජාතිකත්වය', ta: 'தேசியம்' },
  occupation: { en: 'Occupation', si: 'රැකියාව', ta: 'தொழில்' },
  residentialAddress: { en: 'Residential address', si: 'පදිංචි ලිපිනය', ta: 'வசிப்பிட முகவரி' },
  bankMailingAddress: { en: 'Customer mailing address', si: 'ලිපි යැවීමේ ලිපිනය', ta: 'அஞ்சல் முகவரி' },
  taxRegisteredAddress: { en: 'Tax registered address', si: 'බදු ලියාපදිංචි ලිපිනය', ta: 'வரி பதிவு முகவரி' },
  bankName: { en: 'Bank name', si: 'බැංකු නම', ta: 'வங்கி பெயர்' },
  branchName: { en: 'Branch name', si: 'ශාඛාවේ නම', ta: 'கிளைப் பெயர்' },
  bankCode: { en: 'Bank code', si: 'බැංකු කේතය', ta: 'வங்கி குறியீடு' },
  branchCode: { en: 'Branch code', si: 'ශාඛා කේතය', ta: 'கிளை குறியீடு' },
  swiftCode: { en: 'SWIFT / BIC code', si: 'SWIFT / BIC කේතය', ta: 'SWIFT / BIC குறியீடு' },
  accountHolderName: { en: 'Account holder name', si: 'ගිණුම් හිමියාගේ නම', ta: 'கணக்கு வைத்திருப்பவரின் பெயர்' },
  accountNumber: { en: 'Account number', si: 'ගිණුම් අංකය', ta: 'கணக்கு எண்' },
  accountType: { en: 'Account type', si: 'ගිණුම් වර්ගය', ta: 'கணக்கு வகை' },
  accountCurrency: { en: 'Account currency', si: 'මුදල් වර්ගය', ta: 'நாணய வகை' },
  documentDate: { en: 'Document date', si: 'ලේඛන දිනය', ta: 'ஆவண தேதி' },
  statementStartDate: { en: 'Statement start date', si: 'ප්‍රකාශන ආරම්භක දිනය', ta: 'அறிக்கை தொடக்க தேதி' },
  statementEndDate: { en: 'Statement end date', si: 'ප්‍රකාශන අවසන් දිනය', ta: 'அறிக்கை முடிவு தேதி' },
  accountHolderOrResidentName: {
    en: 'Resident / account holder name',
    si: 'පදිංචිකරු / ගිණුම් හිමියාගේ නම',
    ta: 'வசிப்பாளர் / கணக்கு வைத்திருப்பவர் பெயர்',
  },
  town: { en: 'Town / City', si: 'නගරය', ta: 'நகரம்' },
  postalCode: { en: 'Postal code', si: 'තැපැල් කේතය', ta: 'அஞ்சல் குறியீடு' },
  issuer: { en: 'Issuer', si: 'නිකුත් කළ ආයතනය', ta: 'வழங்கிய நிறுவனம்' },
  tinNumber: { en: 'TIN number', si: 'බදු හඳුනාගැනීමේ අංකය', ta: 'வரி அடையாள எண்' },
  taxpayerName: { en: 'Taxpayer name', si: 'බදු ගෙවන්නාගේ නම', ta: 'வரி செலுத்துபவர் பெயர்' },
  passportNumber: { en: 'Passport number', si: 'ගමන් බලපත්‍ර අංකය', ta: 'கடவுச்சீட்டு எண்' },
  expiryDate: { en: 'Expiry date', si: 'කල් ඉකුත් වන දිනය', ta: 'காலாவதியாகும் தேதி' },
  issueDate: { en: 'Date of issue', si: 'නිකුත් කළ දිනය', ta: 'வழங்கப்பட்ட தேதி' },
  companyName: { en: 'Company name', si: 'සමාගම් නම', ta: 'நிறுவனப் பெயர்' },
  companyRegistrationNumber: { en: 'Registration number', si: 'ලියාපදිංචි අංකය', ta: 'பதிவு எண்' },
  incorporationDate: { en: 'Date of incorporation', si: 'සංස්ථාපන දිනය', ta: 'நிறுவப்பட்ட தேதி' },
  incorporationPlace: { en: 'Place of incorporation', si: 'සංස්ථාපන ස්ථානය', ta: 'நிறுவப்பட்ட இடம்' },
  documentSide: { en: 'Document side', si: 'ලේඛන පැත්ත', ta: 'ஆவணப் பக்கம்' },
};

const PROVENANCE_LABELS: Record<string, Record<SupportedLang, string>> = {
  groq_vision: { en: 'AI Vision', si: 'AI දෘෂ්ටි', ta: 'AI பார்வை' },
  tesseract_ocr: { en: 'Local OCR', si: 'OCR පාඨ', ta: 'உள்ளூர் OCR' },
  deterministic_from_ocr: { en: 'OCR rules', si: 'OCR නීති', ta: 'OCR விதிகள்' },
  deterministic_from_pdf: { en: 'PDF text', si: 'PDF පාඨ', ta: 'PDF உரை' },
  groq_text_from_ocr: { en: 'AI from OCR', si: 'OCR මත AI', ta: 'OCR மூலம் AI' },
  groq_text_from_pdf: { en: 'AI from PDF', si: 'PDF මත AI', ta: 'PDF மூலம் AI' },
  nic_derivation: { en: 'Derived from NIC', si: 'NIC අනුව ගණනය කළ', ta: 'NIC-இல் இருந்து கணக்கிடப்பட்டது' },
  native_pdf: { en: 'PDF text layer', si: 'මූල PDF පාඨ', ta: 'மூல PDF உரை' },
  applicant_entered: { en: 'Entered by you', si: 'ඔබ ඇතුළත් කළ', ta: 'நீங்கள் உள்ளிட்டது' },
};

function getProvenanceLabel(method: string, lang: SupportedLang): string {
  return PROVENANCE_LABELS[method]?.[lang] || method.replace(/_/g, ' ');
}

function getFieldLabel(key: string, fallback: string, lang: SupportedLang): string {
  return FIELD_LABELS[key]?.[lang] || fallback || key;
}

function getStateLabel(state: ExtractedField['state'], lang: SupportedLang): string {
  switch (state) {
    case 'matched':
    case 'consistent':
      return lang === 'si' ? 'සමාන' : lang === 'ta' ? 'பொருந்துகிறது' : 'Consistent';
    case 'locked_confirmed':
      return lang === 'si' ? 'තහවුරු කළ' : lang === 'ta' ? 'உறுதிப்படுத்தப்பட்டது' : 'Confirmed';
    case 'conflict':
      return lang === 'si' ? 'විරෝධතාව' : lang === 'ta' ? 'முரண்பாடு' : 'Conflict';
    case 'single_source':
      return lang === 'si' ? 'සමාලෝචනය අවශ්‍යයි' : lang === 'ta' ? 'சரிபார்க்கவும்' : 'Needs review';
    case 'missing':
      return lang === 'si' ? 'හමු නොවීය' : lang === 'ta' ? 'இல்லை' : 'Not found';
    default:
      return lang === 'si' ? 'නොදන්න' : lang === 'ta' ? 'தெரியாது' : 'Unknown';
  }
}

function deriveFromSriLankanNic(value: string | undefined): {
  formatted: string;
  derivedDob: string | null;
  derivedGender: string | null;
} {
  if (!value) return { formatted: '', derivedDob: null, derivedGender: null };
  const cleaned = value.replace(/[\s-]/g, '').toUpperCase();
  let year: number | null = null;
  let dayCode: number | null = null;
  let formatted = value;

  if (/^\d{9}[VX]$/.test(cleaned)) {
    year = 1900 + parseInt(cleaned.slice(0, 2), 10);
    dayCode = parseInt(cleaned.slice(2, 5), 10);
    formatted = `${cleaned.slice(0, 2)}-${cleaned.slice(2, 5)}-${cleaned.slice(5, 9)}${cleaned[9]}`;
  } else if (/^\d{12}$/.test(cleaned)) {
    year = parseInt(cleaned.slice(0, 4), 10);
    dayCode = parseInt(cleaned.slice(4, 7), 10);
    formatted = `${cleaned.slice(0, 4)}-${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }

  if (year === null || dayCode === null) return { formatted, derivedDob: null, derivedGender: null };
  const isFemale = dayCode > 500;
  const normalizedDay = isFemale ? dayCode - 500 : dayCode;
  if (normalizedDay < 1 || normalizedDay > 366) return { formatted, derivedDob: null, derivedGender: null };

  const monthDaysLeap = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let remaining = normalizedDay;
  let month = 1;
  let day = 1;
  for (let m = 0; m < 12; m += 1) {
    if (remaining <= monthDaysLeap[m]) {
      month = m + 1;
      day = remaining;
      break;
    }
    remaining -= monthDaysLeap[m];
  }
  const derivedDob = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { formatted, derivedDob, derivedGender: isFemale ? 'Female' : 'Male' };
}

function resolveCategoryGroup(field: ExtractedField): string {
  const k = field.fieldKey;
  if (/nic|name|birth|gender|sex|passport|nationality|occupation|surname|given/i.test(k)) return 'Identity';
  if (/address|town|city|postal/i.test(k)) return 'Address';
  if (/bank|branch|account|swift|currency|statement/i.test(k)) return 'Banking';
  if (/tin|tax|company|incorporation/i.test(k)) return 'Tax & Entity';
  return field.category ? field.category.replace(/_/g, ' ') : 'Other';
}

const MONO_KEYS = new Set([
  'nicNumber',
  'accountNumber',
  'bankCode',
  'branchCode',
  'swiftCode',
  'tinNumber',
  'passportNumber',
  'companyRegistrationNumber',
  'postalCode',
  'dateOfBirth',
  'issueDate',
  'expiryDate',
  'documentDate',
  'statementStartDate',
  'statementEndDate',
  'incorporationDate',
]);

export function ExtractedFieldsDisplay({
  open,
  onOpenChange,
  documentType,
  language,
  onConfirmField,
  onExtract,
  isExtracting,
  extractedFields,
  extractionStatus,
  extractionError,
}: ExtractedFieldsDisplayProps) {
  const [localFields, setLocalFields] = useState<Record<string, string>>({});
  const [confirmedFields, setConfirmedFields] = useState<Set<string>>(new Set());
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [confirmingAll, setConfirmingAll] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  useEffect(() => {
    if (open && extractedFields.length > 0) {
      const initial: Record<string, string> = {};
      const confirmed = new Set<string>();
      for (const f of extractedFields) {
        initial[f.fieldKey] = f.value || '';
        if (f.state === 'locked_confirmed') confirmed.add(f.fieldKey);
      }
      setLocalFields(initial);
      setConfirmedFields(confirmed);
    }
  }, [open, extractedFields]);

  const stats = useMemo(() => {
    let extracted = 0;
    let conflicts = 0;
    let confirmed = 0;
    let review = 0;
    for (const f of extractedFields) {
      if (f.state !== 'missing' && (localFields[f.fieldKey] ?? f.value)) extracted += 1;
      if (f.hasConflict && !confirmedFields.has(f.fieldKey)) conflicts += 1;
      if (confirmedFields.has(f.fieldKey)) confirmed += 1;
      else if (f.requiresConfirmation && f.state !== 'missing' && !f.hasConflict) review += 1;
    }
    return { extracted, conflicts, confirmed, review };
  }, [extractedFields, localFields, confirmedFields]);

  const grouped = useMemo(() => {
    const order = ['Identity', 'Address', 'Banking', 'Tax & Entity', 'Other'];
    const map = new Map<string, ExtractedField[]>();
    for (const f of extractedFields) {
      const group = resolveCategoryGroup(f);
      const list = map.get(group) ?? [];
      list.push(f);
      map.set(group, list);
    }
    return order
      .filter((k) => map.has(k))
      .map((k) => [k, map.get(k)!] as const)
      .concat(
        Array.from(map.entries()).filter(([k]) => !order.includes(k)),
      );
  }, [extractedFields]);

  const handleFieldChange = (fieldKey: string, value: string) => {
    setLocalFields((prev) => ({ ...prev, [fieldKey]: value }));
    setConfirmedFields((prev) => {
      if (!prev.has(fieldKey)) return prev;
      const next = new Set(prev);
      next.delete(fieldKey);
      return next;
    });
  };

  const handleConfirm = async (fieldKey: string) => {
    const value = (localFields[fieldKey] ?? '').trim();
    if (!value) return;
    setSavingKey(fieldKey);
    try {
      await onConfirmField(fieldKey, value);
      setConfirmedFields((prev) => {
        const next = new Set(prev);
        next.add(fieldKey);
        return next;
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleConfirmAllConsistent = async () => {
    const eligible = extractedFields.filter(
      (f) =>
        !confirmedFields.has(f.fieldKey) &&
        !f.hasConflict &&
        (f.state === 'consistent' || f.state === 'matched') &&
        (localFields[f.fieldKey] ?? f.value)?.trim(),
    );
    if (!eligible.length) return;
    setConfirmingAll(true);
    try {
      for (const f of eligible) {
        await handleConfirm(f.fieldKey);
      }
    } finally {
      setConfirmingAll(false);
    }
  };

  const handleCopySummary = async () => {
    const lines = extractedFields
      .filter((f) => (localFields[f.fieldKey] ?? f.value)?.trim())
      .map((f) => `${getFieldLabel(f.fieldKey, f.label, 'en')}: ${(localFields[f.fieldKey] ?? f.value).trim()}`);
    if (!lines.length) return;
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  if (!open) return null;

  const documentTitle = documentType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  const consistentUnconfirmedCount = extractedFields.filter(
    (f) =>
      !confirmedFields.has(f.fieldKey) &&
      !f.hasConflict &&
      (f.state === 'consistent' || f.state === 'matched') &&
      (localFields[f.fieldKey] ?? f.value)?.trim(),
  ).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto overscroll-contain p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Eye className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            <span>{documentTitle} · Extracted details</span>
          </DialogTitle>
          <DialogDescription>
            Review and edit every value before confirming. Details are never auto-confirmed.
          </DialogDescription>
        </DialogHeader>

        {extractedFields.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
              <span>
                <strong className="font-semibold text-foreground">{stats.extracted}</strong> extracted
              </span>
              {stats.review > 0 && (
                <span>
                  <strong className="font-semibold text-warning">{stats.review}</strong> needs review
                </span>
              )}
              {stats.conflicts > 0 && (
                <span>
                  <strong className="font-semibold text-destructive">{stats.conflicts}</strong> conflicts
                </span>
              )}
              <span>
                <strong className="font-semibold text-primary">{stats.confirmed}</strong> confirmed
              </span>
            </div>
            <div className="flex items-center gap-2">
              {stats.extracted > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void handleCopySummary()}
                  className="h-8 whitespace-nowrap"
                >
                  {copiedSummary ? (
                    <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {copiedSummary ? 'Copied' : 'Copy details'}
                </Button>
              )}
              {consistentUnconfirmedCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={confirmingAll}
                  onClick={() => void handleConfirmAllConsistent()}
                  className="h-8 whitespace-nowrap"
                >
                  <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirm {consistentUnconfirmedCount} consistent
                </Button>
              )}
            </div>
          </div>
        )}

        {extractionStatus === 'extracting' && (
          <div className="flex items-center gap-2.5 rounded-lg border border-border bg-surface p-3 text-sm">
            <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" aria-hidden="true" />
            <span className="text-foreground">
              {language === 'si'
                ? 'ලේඛනය විශ්ලේෂණය කරමින්...'
                : language === 'ta'
                  ? 'ஆவணத்தை பகுப்பாய்வு செய்கிறது...'
                  : 'Analyzing document image and extracting details…'}
            </span>
          </div>
        )}

        {extractionError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{extractionError}</span>
          </div>
        )}

        {extractionStatus === 'idle' && extractedFields.length === 0 && (
          <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              {language === 'si'
                ? 'ලේඛනයෙන් තොරතුරු ලබා ගැනීමට ස්කෑන් කරන්න.'
                : language === 'ta'
                  ? 'ஆவணத்திலிருந்து தகவல்களைப் பெற ஸ்கேன் செய்யவும்.'
                  : 'Scan this document to extract all visible identity, address, and banking details.'}
            </p>
            <Button onClick={() => void onExtract()} disabled={isExtracting}>
              {isExtracting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
              {language === 'si' ? 'ලේඛනය ස්කෑන් කරන්න' : language === 'ta' ? 'ஆவணத்தை ஸ்கேன் செய்' : 'Scan document'}
            </Button>
          </div>
        )}

        {extractedFields.length > 0 && (
          <div className="space-y-5">
            {grouped.map(([group, fields]) => (
              <section key={group} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group}
                </h3>
                <div className="divide-y divide-border rounded-xl border border-border bg-surface-elevated">
                  {fields.map((field) => {
                    const isConfirmed = confirmedFields.has(field.fieldKey);
                    const val = localFields[field.fieldKey] ?? field.value ?? '';
                    const isMono = MONO_KEYS.has(field.fieldKey) || field.dataType === 'nic' || field.dataType === 'account_number' || field.dataType === 'date';
                    const nicDerived =
                      field.fieldKey === 'nicNumber' || field.dataType === 'nic'
                        ? deriveFromSriLankanNic(val || field.value)
                        : null;
                    const provenanceLabel = getProvenanceLabel(field.provenance, language);
                    const stateLabel = getStateLabel(isConfirmed ? 'locked_confirmed' : field.state, language);

                    return (
                      <div key={field.fieldKey} className="p-3.5 sm:p-4 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label
                            htmlFor={`ext-${field.fieldKey}`}
                            className="flex items-center gap-1.5 text-sm font-medium text-foreground"
                          >
                            {isConfirmed || field.state === 'consistent' || field.state === 'matched' ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                            ) : field.hasConflict ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" aria-hidden="true" />
                            ) : field.state !== 'missing' ? (
                              <AlertTriangle className="h-3.5 w-3.5 text-warning shrink-0" aria-hidden="true" />
                            ) : null}
                            <span>{getFieldLabel(field.fieldKey, field.label, language)}</span>
                          </label>
                          <p className="text-[11px] text-muted-foreground">
                            <span
                              className={cn(
                                field.hasConflict && !isConfirmed && 'text-destructive font-medium',
                                isConfirmed && 'text-primary font-medium',
                              )}
                            >
                              {stateLabel}
                            </span>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{provenanceLabel}</span>
                          </p>
                        </div>

                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <Input
                            id={`ext-${field.fieldKey}`}
                            value={val}
                            onChange={(e) => handleFieldChange(field.fieldKey, e.target.value)}
                            disabled={isConfirmed && !field.editable}
                            placeholder={
                              field.state === 'missing'
                                ? language === 'si' ? 'හමු නොවීය — අතින් ඇතුළත් කරන්න' : language === 'ta' ? 'இல்லை — கையால் உள்ளிடவும்' : 'Not found — enter manually if applicable'
                                : ''
                            }
                            className={cn(
                              'flex-1 text-sm',
                              isMono && 'font-mono tabular-nums',
                              field.hasConflict && !isConfirmed && 'border-destructive/60',
                              isConfirmed && 'bg-muted/40',
                            )}
                          />
                          {!isConfirmed && val.trim().length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant={field.hasConflict ? 'default' : 'outline'}
                              disabled={savingKey === field.fieldKey}
                              onClick={() => void handleConfirm(field.fieldKey)}
                              className="shrink-0 whitespace-nowrap"
                            >
                              {savingKey === field.fieldKey ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              {language === 'si' ? 'තහවුරු කරන්න' : language === 'ta' ? 'உறுதிப்படுத்து' : 'Confirm'}
                            </Button>
                          )}
                        </div>

                        {nicDerived?.derivedDob && (
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {language === 'si'
                              ? 'NIC අංකයෙන් ගණනය කළ දත්ත:'
                              : language === 'ta'
                                ? 'NIC எண்ணிலிருந்து கணக்கிடப்பட்டவை:'
                                : 'Derived from NIC number:'}{' '}
                            <span className="font-mono text-foreground">{nicDerived.derivedDob}</span>
                            {nicDerived.derivedGender && (
                              <>
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                <span className="text-foreground">{nicDerived.derivedGender}</span>
                              </>
                            )}
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>
                              {language === 'si'
                                ? 'මුද්‍රිත අගය සමඟ සසඳන්න'
                                : language === 'ta'
                                  ? 'அச்சிடப்பட்ட மதிப்புடன் ஒப்பிடவும்'
                                  : 'Verify against printed card'}
                            </span>
                          </p>
                        )}

                        {field.hasConflict && field.conflictReason && !isConfirmed && (
                          <p className="text-[11px] text-destructive flex items-center gap-1.5">
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>{field.conflictReason}</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                {language === 'si' ? 'වසන්න' : language === 'ta' ? 'மூடு' : 'Close'}
              </Button>
              <Button onClick={() => void onExtract()} disabled={isExtracting}>
                {isExtracting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                )}
                {language === 'si' ? 'නැවත ස්කෑන් කරන්න' : language === 'ta' ? 'மீண்டும் ஸ்கேன் செய்' : 'Re-scan document'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}