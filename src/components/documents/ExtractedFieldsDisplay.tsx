import { useEffect, useState } from 'react';
import { Loader2, CheckCircle2, AlertTriangle, Eye, RefreshCw } from 'lucide-react';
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

interface ExtractedField {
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
  fullLegalName: {
    en: 'Full legal name',
    si: 'සම්පූර්ණ නීත්‍යානුකූල නම',
    ta: 'முழு சட்டபூர்வ பெயர்',
  },
  nicNumber: {
    en: 'NIC number',
    si: 'ජාතික හැඳුනුම්පත් අංකය',
    ta: 'தேசிய அடையாள அட்டை எண்',
  },
  dateOfBirth: {
    en: 'Date of birth',
    si: 'උපන් දිනය',
    ta: 'பிறந்த தேதி',
  },
  residentialAddress: {
    en: 'Residential address',
    si: 'පදිංචි ලිපිනය',
    ta: 'வசிப்பிட முகவரி',
  },
  bankName: {
    en: 'Bank name',
    si: 'බැංකු නම',
    ta: 'வங்கி பெயர்',
  },
  branchName: {
    en: 'Branch name',
    si: 'ශාඛාවේ නම',
    ta: 'கிளைப் பெயர்',
  },
  accountHolderName: {
    en: 'Account holder name',
    si: 'ගිණුම් හිමියාගේ නම',
    ta: 'கணக்கு வைத்திருப்பவரின் பெயர்',
  },
  accountNumber: {
    en: 'Account number',
    si: 'ගිණුම් අංකය',
    ta: 'கணக்கு எண்',
  },
  accountType: {
    en: 'Account type',
    si: 'ගිණුම් වර්ගය',
    ta: 'கணக்கு வகை',
  },
  documentDate: {
    en: 'Document date',
    si: 'ලේඛන දිනය',
    ta: 'ஆவண தேதி',
  },
  accountHolderOrResidentName: {
    en: 'Resident / account holder name',
    si: 'පදිංචිකරු / ගිණුම් හිමියාගේ නම',
    ta: 'வாசிப்பு карர் / கணக்கு வைத்திருப்பவர்',
  },
  town: {
    en: 'Town / City',
    si: 'නගරය / නගරසභාව',
    ta: 'நகரம் / மாநகரம்',
  },
  postalCode: {
    en: 'Postal code',
    si: 'තැපැල් කේතය',
    ta: 'அஞ்சல் குறியீடு',
  },
  issuer: {
    en: 'Issuer',
    si: 'නිකුත් කළ ආයතනය',
    ta: 'வழங்கிய المؤسسة',
  },
  tinNumber: {
    en: 'TIN number',
    si: 'බදු හඳුනාගැනීමේ අංකය',
    ta: 'வரி அடையாள எண்',
  },
  taxpayerName: {
    en: 'Taxpayer name',
    si: 'බදුකාරවරයාගේ නම',
    ta: 'வரி سطுகள் பெயர்',
  },
  passportNumber: {
    en: 'Passport number',
    si: 'ගමන් බලපත්‍ර අංකය',
    ta: 'கடவுச்சீட்டு எண்',
  },
  expiryDate: {
    en: 'Expiry date',
    si: 'කාලසීමා දිනය',
    ta: 'காலக்கெடுப்பு தேதி',
  },
  issueDate: {
    en: 'Date of issue',
    si: 'නිකුත් දිනය',
    ta: 'வழங்கப்பட்ட தேதி',
  },
  documentSide: {
    en: 'Document side',
    si: 'ලේඛන පැත්ත',
    ta: 'ஆவண பக்கம்',
  },
};

const PROVENANCE_LABELS: Record<string, Record<SupportedLang, string>> = {
  groq_vision: { en: 'Groq Vision', si: 'Groq දෘෂ්ටි', ta: 'Groq பார்வை' },
  tesseract_ocr: { en: 'Tesseract OCR', si: 'Tesseract OCR', ta: 'Tesseract OCR' },
  deterministic_from_ocr: { en: 'OCR text (deterministic)', si: 'OCR පාඨ (නිශ්චිත)', ta: 'OCR உரை (தீர்மானமான)' },
  deterministic_from_pdf: { en: 'PDF text (deterministic)', si: 'PDF පාඨ (නිශ්චිත)', ta: 'PDF உரை (தீர்மானமான)' },
  groq_text_from_ocr: { en: 'Groq from OCR', si: 'OCR සිට Groq', ta: 'OCR இருந்து Groq' },
  groq_text_from_pdf: { en: 'Groq from PDF', si: 'PDF සිට Groq', ta: 'PDF இருந்து Groq' },
  nic_derivation: { en: 'NIC derivation', si: 'NIC අනුව පැහැදිලි', ta: 'NIC ப chinois இரு உரிதல்' },
  native_pdf: { en: 'Native PDF text', si: 'මූල PDF පාඨ', ta: 'உடம்பு PDF உரை' },
  applicant_entered: { en: 'Entered by you', si: 'ඔබ ඇතුළත් කළ', ta: 'நீங்கள் உள்ளிட்டீர்கள்' },
};

function getProvenanceLabel(method: string, lang: SupportedLang): string {
  return PROVENANCE_LABELS[method]?.[lang] || method;
}

function getFieldLabel(key: string, lang: SupportedLang): string {
  return FIELD_LABELS[key]?.[lang] || key;
}

function getStateIcon(state: ExtractedField['state']) {
  switch (state) {
    case 'matched':
    case 'consistent':
    case 'locked_confirmed':
      return <CheckCircle2 className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
    case 'conflict':
      return <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />;
    case 'single_source':
    case 'missing':
    default:
      return <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-hidden="true" />;
  }
}

function getStateLabel(state: ExtractedField['state'], lang: SupportedLang): string {
  switch (state) {
    case 'matched':
    case 'consistent':
      return lang === 'si' ? 'සමාන' : lang === 'ta' ? 'ஒத்து' : 'Matched';
    case 'locked_confirmed':
      return lang === 'si' ? 'තහවුරු කළ' : lang === 'ta' ? 'உறுதிப்படுத்தப்பட்டது' : 'Confirmed';
    case 'conflict':
      return lang === 'si' ? 'විරෝධයි' : lang === 'ta' ? 'எதிர்மறை' : 'Conflict';
    case 'single_source':
      return lang === 'si' ? 'තුළ ඒක මූල' : lang === 'ta' ? 'ஒரே மூலம்' : 'Single source';
    case 'missing':
      return lang === 'si' ? 'හිස්' : lang === 'ta' ? 'இல்லை' : 'Missing';
    default:
      return lang === 'si' ? 'නොදන්න' : lang === 'ta' ? 'தெரியாது' : 'Unknown';
  }
}

function formatNICForDisplay(value: string | undefined): { formatted: string; derivedDob?: string } {
  if (!value) return { formatted: '' };
  const cleaned = value.replace(/\s+/g, '').toUpperCase();

  // Old NIC: 9 digits + V/X (e.g., 123456789V)
  if (/^\d{9}[VX]$/.test(cleaned)) {
    const year = 1900 + parseInt(cleaned.slice(0, 2), 10);
    const dayCode = parseInt(cleaned.slice(2, 5), 10);
    const isFemale = dayCode > 500;
    const normalizedDay = isFemale ? dayCode - 500 : dayCode;

    const monthDaysLeap = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let remaining = normalizedDay;
    let month = 1;
    let day = 1;
    for (let m = 0; m < 12; m++) {
      if (remaining <= monthDaysLeap[m]) {
        month = m + 1;
        day = remaining;
        break;
      }
      remaining -= monthDaysLeap[m];
    }
    const derivedDob = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { formatted: `${cleaned.slice(0, 2)}-${cleaned.slice(2, 5)}-${cleaned.slice(5, 9)}${cleaned[9]}`, derivedDob };
  }

  // New NIC: 12 digits (e.g., 199412345678)
  if (/^\d{12}$/.test(cleaned)) {
    const year = parseInt(cleaned.slice(0, 4), 10);
    const dayCode = parseInt(cleaned.slice(4, 7), 10);
    const isFemale = dayCode > 500;
    const normalizedDay = isFemale ? dayCode - 500 : dayCode;

    const monthDaysLeap = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    let remaining = normalizedDay;
    let month = 1;
    let day = 1;
    for (let m = 0; m < 12; m++) {
      if (remaining <= monthDaysLeap[m]) {
        month = m + 1;
        day = remaining;
        break;
      }
      remaining -= monthDaysLeap[m];
    }
    const derivedDob = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { formatted: `${cleaned.slice(0, 4)}-${cleaned.slice(4, 7)}-${cleaned.slice(7)}`, derivedDob };
  }

  return { formatted: value };
}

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

  useEffect(() => {
    if (open && extractedFields.length > 0) {
      const initial: Record<string, string> = {};
      const confirmed = new Set<string>();
      for (const f of extractedFields) {
        initial[f.fieldKey] = f.value || '';
        if (f.state === 'locked_confirmed') {
          confirmed.add(f.fieldKey);
        }
      }
      setLocalFields(initial);
      setConfirmedFields(confirmed);
    }
  }, [open, extractedFields]);

  const handleFieldChange = (fieldKey: string, value: string) => {
    setLocalFields((prev) => ({ ...prev, [fieldKey]: value }));
    setConfirmedFields((prev) => {
      const next = new Set(prev);
      next.delete(fieldKey);
      return next;
    });
  };

  const handleConfirm = async (fieldKey: string) => {
    const value = localFields[fieldKey];
    if (!value) return;
    await onConfirmField(fieldKey, value);
    setConfirmedFields((prev) => {
      const next = new Set(prev);
      next.add(fieldKey);
      return next;
    });
  };

  const getDisplayValue = (field: ExtractedField): string => {
    const localValue = localFields[field.fieldKey];
    if (localValue !== undefined) return localValue;
    if (field.fieldKey === 'nicNumber' || field.fieldKey === 'nic_number') {
      const { formatted } = formatNICForDisplay(field.value);
      return formatted || field.value || '';
    }
    return field.value || '';
  };

  const showDerivedDob = (field: ExtractedField): string | null => {
    if ((field.fieldKey === 'nicNumber' || field.fieldKey === 'nic_number') && field.value) {
      const { derivedDob } = formatNICForDisplay(field.value);
      return derivedDob || null;
    }
    return null;
  };

  if (!open) return null;

  const documentTitle = documentType
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Eye className="h-4 w-4 text-primary" aria-hidden="true" />
            Extracted Fields — {documentTitle}
          </DialogTitle>
          <DialogDescription>
            Review and confirm information extracted from your document. Values are never auto-confirmed.
          </DialogDescription>
        </DialogHeader>

        {extractionStatus === 'extracting' && (
          <div className="mb-4 flex items-center gap-2 p-3 rounded-lg bg-accent/50 border border-accent/30">
            <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden="true" />
            <span className="text-sm font-medium text-foreground">
              {language === 'si'
                ? 'ලේඛනය විශ්ලේෂණය කරමින්...'
                : language === 'ta'
                  ? 'ஆவணத்தை பகுப்பாய்வு செய்கிறது...'
                  : 'Analyzing document...'}
            </span>
          </div>
        )}

        {extractionError && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/30 text-destructive text-sm">
            {extractionError}
          </div>
        )}

        {extractionStatus === 'idle' && extractedFields.length === 0 && (
          <div className="mb-4 p-4 rounded-lg border border-dashed bg-muted/50 text-center">
            <p className="text-sm text-muted-foreground mb-3">
              {language === 'si'
                ? 'ලේඛනයෙන් තොරතුරු එළිදරවීමට පහසුවෙන් "Scan" යතුරු ඔබන් කරන්න.'
                : language === 'ta'
                  ? 'ஆவணத்திலிருந்து தகவல்களைப் பெற "Scan" பொதியை தட்டவும்.'
                  : 'Click "Scan" to extract information from your document.'}
            </p>
            <Button
              onClick={onExtract}
              disabled={isExtracting}
              className="w-full sm:w-auto"
            >
              {isExtracting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
                  {language === 'si' ? 'විශ්ලේෂණය කරමින්...' : language === 'ta' ? 'பகுப்பாய்வு செய்கிறது...' : 'Scanning...'}
                </>
              ) : (
                <>
                  <Eye className="h-4 w-4 mr-2" aria-hidden="true" />
                  {language === 'si' ? 'ලේඛනය ස්කෑන් කරන්න' : language === 'ta' ? 'ஆவணத்தை ஸ்கேன் செய்' : 'Scan Document'}
                </>
              )}
            </Button>
          </div>
        )}

        {extractedFields.length > 0 && (
          <div className="space-y-4">
            {extractedFields.map((field) => {
              const fieldKey = field.fieldKey;

              const displayValue = getDisplayValue(field);
              const isConfirmed = confirmedFields.has(fieldKey);
              const derivedDob = showDerivedDob(field);
              const provenanceLabel = getProvenanceLabel(field.provenance, language);
              const stateLabel = getStateLabel(field.state, language);

              return (
                <div
                  key={fieldKey}
                  className={cn(
                    'rounded-xl border bg-surface-elevated p-4 space-y-3',
                    field.hasConflict && 'border-destructive/50 bg-destructive/5',
                    field.state === 'locked_confirmed' && 'border-primary/50 bg-primary/5',
                    field.state === 'missing' && 'border-border/50'
                  )}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {getFieldLabel(fieldKey, language)}
                        {field.requiresConfirmation && !isConfirmed && (
                          <span className="ml-1.5 text-xs text-warning">*</span>
                        )}
                      </span>
                      {getStateIcon(field.state)}
                      <span className={cn(
                        'text-[11px] px-2 py-0.5 rounded-full',
                        field.hasConflict ? 'bg-destructive/10 text-destructive' :
                        field.state === 'locked_confirmed' ? 'bg-primary/10 text-primary' :
                        field.state === 'consistent' || field.state === 'matched' ? 'bg-accent/10 text-accent' :
                        'bg-muted text-muted-foreground'
                      )}>
                        {stateLabel}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">Source: {provenanceLabel}</span>
                  </div>

                  <div className="space-y-2">
                    {field.dataType === 'nic' && derivedDob && (
                      <div className="rounded-lg bg-accent/10 p-2 border border-accent/20">
                        <p className="text-xs font-medium text-accent">
                          {language === 'si'
                            ? 'NIC වලින් උපන් දිනය අනුව වැඩියුරුවීම:'
                            : language === 'ta'
                              ? 'NIC-இல் இருந்து பிறந்த தேதி izved:'
                              : 'Derived date of birth from NIC:'}
                        </p>
                        <p className="text-sm font-mono text-foreground">{derivedDob}</p>
                        <p className="text-[11px] text-muted-foreground mt-1">
                          {language === 'si'
                            ? 'මෙය NIC අංකයෙන් පැහැදිලි කළ අගයකි. සාක්ෂාත් උපන් දිනය සමඟ සමාන කර බලන්න.'
                            : language === 'ta'
                              ? 'இது NIC இலிருந்து வடிவமைக்கப்பட்ட மதிப்பாகும். காணப்படும் பிறந்த தேதியுடன் ஒப்பிடவும்.'
                              : 'This is derived from the NIC number. Please verify against the visible date of birth.'}
                        </p>
                      </div>
                    )}

                    <Input
                      value={displayValue}
                      onChange={(e) => handleFieldChange(fieldKey, e.target.value)}
                      disabled={isConfirmed || field.state === 'missing'}
                      placeholder={
                        field.state === 'missing'
                          ? language === 'si' ? 'තොරතුරු හිස්' : language === 'ta' ? 'தகவல் இல்லை' : 'Not found'
                          : ''
                      }
                      className={cn(
                        isConfirmed && 'bg-muted/50',
                        field.hasConflict && 'border-destructive/50'
                      )}
                    />

                    {field.hasConflict && field.conflictReason && (
                      <p className="text-[11px] text-destructive flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        {field.conflictReason}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Category: {field.category}</span>
                      <span>Type: {field.dataType}</span>
                      {isConfirmed && (
                        <span className="text-primary flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          {language === 'si' ? 'තහවුරු කළ' : language === 'ta' ? 'உறுதிப்படுத்தப்பட்டது' : 'Confirmed'}
                        </span>
                      )}
                    </div>

                    {!isConfirmed && field.requiresConfirmation && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleConfirm(fieldKey)}
                        disabled={!localFields[fieldKey]?.trim()}
                        className="mt-2"
                      >
                        {language === 'si' ? 'තහවුරු කරන්න' : language === 'ta' ? 'உறுதிப்படுத்து' : 'Confirm'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}

            <div className="pt-4 border-t border-border/50 flex flex-wrap gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                {language === 'si' ? 'සංස්කරණය නොකළ විට' : language === 'ta' ? 'பிறகு' : 'Close'}
              </Button>
              <Button
                onClick={onExtract}
                disabled={isExtracting}
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
                    {language === 'si' ? 'නැවත ස්කෑන් කරන්න' : language === 'ta' ? 'மீண்டும் ஸ்கேன் செய்' : 'Re-scan'}
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-4 w-4 mr-2" aria-hidden="true" />
                    {language === 'si' ? 'නැවත ස්කෑන් කරන්න' : language === 'ta' ? 'மீண்டும் ஸ்கேன் செய்' : 'Re-scan'}
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}