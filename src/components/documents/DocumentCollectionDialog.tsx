import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCheck,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Loader2,
  RotateCcw,
  ScanText,
  Sparkles,
  Trash2,
  Upload,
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
import {
  formatBytes,
  normalizeUploadImage,
  runClientPreliminaryValidation,
  type ClientDocumentType,
  type PreliminaryValidationResult,
  type SupportedLang,
} from '@/src/lib/documents/client-validator';
import { fusePage } from '@/src/lib/documents/fusion';
import {
  activeDocument,
  documentSlot,
  evidenceSources,
  scanReadiness,
  type DocumentSlotRecord,
} from '@/src/lib/documents/slots';
import { scanFile, type Draft, type ScanMetadata } from '@/src/lib/documents/scan';
import { cn } from '@/src/lib/utils';
import { useIntake } from '@/src/contexts/Intake';
import { AgentActivity, type Step } from '../AgentActivity';
import { DraftStatus } from '../IntakePanel';
import { SmartDefaultsReviewCard } from '../reconciliation/SmartDefaultsReviewCard';
import { CameraCaptureModal } from './CameraCaptureModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { EvidenceViewerModal } from './EvidenceViewerModal';

type QueueItemState =
  | 'waiting'
  | 'validating'
  | 'uploading'
  | 'finalizing'
  | 'ready_for_extraction'
  | 'needs_confirmation'
  | 'needs_replacement'
  | 'blocked_gate'
  | 'failed'
  | 'cancelled';

interface QueuedDocumentItem {
  id: string;
  file: File;
  documentType: ClientDocumentType;
  previewUrl: string | null;
  preliminary: PreliminaryValidationResult | null;
  state: QueueItemState;
  uploadProgress: number | null;
  message: string | null;
  documentId: string | null;
  replacementFor?: { id: string; documentId: string | null };
  requiresConfirmation: boolean;
}

interface ExtractedRow {
  id: string;
  fieldKey: string;
  registryFieldKey: string | null;
  label: string;
  value: string;
  alternatives: Array<{ value: string; sourceMethod: string; supportingText?: string | null }>;
  sourceLabel: string;
  documentType: ClientDocumentType;
  documentId: string;
  hasConflict: boolean;
  conflictReason?: string | null;
  isDerived: boolean;
  confidence: number | null;
  confirmed: boolean;
  state: 'consistent' | 'single_source' | 'conflicting' | 'invalid' | 'unreadable' | 'missing';
}

interface ServerAnalyzeResponse {
  documentType: string;
  detectedDocumentType: string;
  methodsExecuted: string[];
  visionStatus: string;
  visionNote: string | null;
  structuredTextStatus: string;
  externalAiUsed: boolean;
  avgOcrConfidence: number | null;
  fields: Array<{
    fieldKey: string;
    registryFieldKey: string | null;
    label: string;
    state: string;
    suggestedValue: string | null;
    hasConflict: boolean;
    conflictReason: string | null;
    validationIssues: string[];
    uncertaintyReasons: string[];
    provenance: {
      extractionMethod?: string;
      engineOrModel?: string | null;
      sourceText?: string | null;
      selectionReason?: string | null;
    } | string[] | null;
    candidates: Array<{
      candidateId: string;
      sourceMethod: string;
      rawValue: string | null;
      normalizedValue: string | null;
      sourcePage: number | null;
      supportingText: string | null;
      reportedConfidence: number | null;
      validationStatus: string;
    }>;
  }>;
  missingFields: Array<{
    fieldKey: string;
    categoryKey: string;
    reason: string;
    required: boolean;
    isOcrFailure: boolean;
    message: string;
  }>;
  warnings: string[];
  durationMs: number;
}

interface DocumentCollectionDialogProps {
  startApplication: () => Promise<void>;
  inline?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  authenticated: boolean;
  emailVerified: boolean;
  applicationId: string | null;
  uploadsEnabled: boolean;
  language: SupportedLang;
  onOpenSignIn: () => void;
  onOpenProfile: () => void;
  onOpenReadiness: () => void;
  onDocumentsChanged?: () => void;
}

const DOC_TYPE_LABELS: Readonly<Record<ClientDocumentType, Record<SupportedLang, string>>> = {
  passport_bio: { en: 'Passport info page', si: 'ගමන් බලපත්‍ර තොරතුරු පිටුව', ta: 'கடவுச்சீட்டு தகவல் பக்கம்' },
  company_registration: { en: 'Company registration', si: 'සමාගම් ලියාපදිංචිය', ta: 'நிறுவனப் பதிவு' },
  nic_front: { en: 'NIC (front)', si: 'ජාතික හැඳුනුම්පත (ඉදිරිපස)', ta: 'தேசிய அடையாள அட்டை (முன்)' },
  nic_back: { en: 'NIC (back)', si: 'ජාතික හැඳුනුම්පත (පිටුපස)', ta: 'தேசிய அடையாள அட்டை (பின்)' },
  bank_statement: { en: 'Bank statement', si: 'බැංකු ප්‍රකාශනය', ta: 'வங்கி அறிக்கை' },
  bank_passbook: { en: 'Bank passbook', si: 'බැංකු පොත', ta: 'வங்கி கணக்குப் புத்தகம்' },
  bank_proof: { en: 'Bank document', si: 'බැංකු ලේඛනය', ta: 'வங்கி ஆவணம்' },
  address_proof: { en: 'Proof of address', si: 'ලිපින සනාථ කිරීම', ta: 'முகவரி சான்று' },
  selfie: { en: 'Selfie (conditional)', si: 'සෙල්ෆි (කොන්දේසි සහිත)', ta: 'செல்ஃபி (நிபந்தனை)' },
  tin_evidence: { en: 'TIN evidence', si: 'TIN සාක්ෂිය', ta: 'TIN சான்று' },
  broker_requested: { en: 'Broker requested', si: 'තැරැව්කරු ඉල්ලූ ලේඛනය', ta: 'தரகர் கோரிய ஆவணம்' },
};

const SOURCE_LABELS: Record<string, string> = {
  groq_vision: 'AI Vision',
  groq_text_from_ocr: 'AI + OCR',
  groq_text_from_pdf: 'AI + PDF',
  tesseract_ocr: 'OCR',
  deterministic_from_ocr: 'OCR rules',
  deterministic_from_pdf: 'PDF text',
  native_pdf: 'PDF text',
  nic_derivation: 'Derived from NIC',
};

const FRIENDLY_LABELS: Record<string, string> = {
  fullLegalName: 'Full legal name',
  full_legal_name: 'Full legal name',
  legal_name_en: 'Legal name (English)',
  legal_name_si: 'Legal name (Sinhala)',
  legal_name_ta: 'Legal name (Tamil)',
  surname: 'Surname',
  givenNames: 'Given names',
  names_denoted_by_initials: 'Given names',
  nicNumber: 'NIC number',
  nic_number: 'NIC number',
  dateOfBirth: 'Date of birth',
  date_of_birth: 'Date of birth',
  gender: 'Gender / Sex',
  nic_printed_sex: 'Sex / Gender',
  placeOfBirth: 'Place of birth',
  place_of_birth: 'Place of birth',
  occupation: 'Occupation',
  nic_printed_occupation: 'Occupation',
  issueDate: 'Date of issue',
  nic_issue_date: 'Date of issue',
  expiryDate: 'Expiry date',
  passport_expiry_date: 'Expiry date',
  passportNumber: 'Passport number',
  passport_number: 'Passport number',
  nationality: 'Nationality',
  residentialAddress: 'Residential address',
  residential_address_line1: 'Residential address',
  town: 'Town / City',
  residential_city: 'Town / City',
  postalCode: 'Postal code',
  residential_postal_code: 'Postal code',
  bankName: 'Bank name',
  bank_name: 'Bank name',
  branchName: 'Branch name',
  bank_branch: 'Branch name',
  bankCode: 'Bank code',
  bank_code: 'Bank code',
  branchCode: 'Branch code',
  branch_code: 'Branch code',
  swiftCode: 'SWIFT / BIC code',
  bank_swift: 'SWIFT / BIC code',
  accountHolderName: 'Account holder name',
  account_holder_name: 'Account holder name',
  accountNumber: 'Account number',
  dividend_bank_account: 'Account number',
  accountType: 'Account type',
  account_type: 'Account type',
  accountCurrency: 'Currency',
  account_currency: 'Currency',
  bankMailingAddress: 'Customer mailing address',
  bank_mailing_address: 'Customer mailing address',
  statementStartDate: 'Statement start date',
  statement_start_date: 'Statement start date',
  statementEndDate: 'Statement end date',
  statement_end_date: 'Statement end date',
  accountHolderOrResidentName: 'Resident / holder name',
  address_holder: 'Resident / holder name',
  documentDate: 'Document date',
  document_date: 'Document date',
  issuer: 'Issuer / provider',
  tinNumber: 'TIN number',
  tin_number: 'TIN number',
  taxpayerName: 'Taxpayer name',
  taxpayer_name: 'Taxpayer name',
  taxRegisteredAddress: 'Tax registered address',
  tax_registered_address: 'Tax registered address',
  companyName: 'Company name',
  company_name: 'Company name',
  companyRegistrationNumber: 'Registration number',
  company_registration_number: 'Registration number',
  incorporationDate: 'Incorporation date',
  incorporation_date: 'Incorporation date',
  incorporationPlace: 'Place of incorporation',
  incorporation_place: 'Place of incorporation',
};

const FIELD_TO_REGISTRY: Record<string, string> = {
  fullLegalName: 'full_legal_name',
  nicNumber: 'nic_number',
  dateOfBirth: 'date_of_birth',
  gender: 'gender',
  placeOfBirth: 'place_of_birth',
  issueDate: 'nic_issue_date',
  residentialAddress: 'residential_address_line1',
  town: 'residential_city',
  postalCode: 'residential_postal_code',
  bankName: 'bank_name',
  branchName: 'bank_branch',
  bankCode: 'bank_code',
  branchCode: 'branch_code',
  swiftCode: 'bank_swift',
  accountHolderName: 'account_holder_name',
  accountNumber: 'dividend_bank_account',
  accountType: 'account_type',
  accountCurrency: 'account_currency',
  bankMailingAddress: 'bank_mailing_address',
  statementStartDate: 'statement_start_date',
  statementEndDate: 'statement_end_date',
  accountHolderOrResidentName: 'address_holder',
  documentDate: 'document_date',
  issuer: 'issuer',
  tinNumber: 'tin_number',
  taxpayerName: 'taxpayer_name',
  taxRegisteredAddress: 'tax_registered_address',
  passportNumber: 'passport_number',
  expiryDate: 'passport_expiry_date',
  nationality: 'nationality',
  surname: 'surname',
  givenNames: 'names_denoted_by_initials',
  companyName: 'company_name',
  companyRegistrationNumber: 'company_registration_number',
  incorporationDate: 'incorporation_date',
  incorporationPlace: 'incorporation_place',
};

const MONO_FIELD_RE =
  /nic|account_?number|bank_?code|branch_?code|swift|tin|passport_?number|registration_?number|postal|date|birth|expiry/i;

function categoryOf(fieldKey: string): string {
  if (/nic|name|birth|gender|sex|passport|nationality|occupation|surname|given/i.test(fieldKey))
    return 'Identity';
  if (/address|town|city|postal/i.test(fieldKey)) return 'Address';
  if (/bank|branch|account|swift|currency|statement/i.test(fieldKey)) return 'Banking';
  if (/tin|tax|company|incorporation/i.test(fieldKey)) return 'Tax & Entity';
  return 'Other';
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Could not read file bytes.'));
    reader.readAsDataURL(file);
  });
}

function deriveHintFromNic(value: string): string | null {
  const clean = value.replace(/[\s-]/g, '').toUpperCase();
  let year: number | null = null;
  let dayCode: number | null = null;
  if (/^\d{9}[VX]$/.test(clean)) {
    year = 1900 + Number(clean.slice(0, 2));
    dayCode = Number(clean.slice(2, 5));
  } else if (/^\d{12}$/.test(clean)) {
    year = Number(clean.slice(0, 4));
    dayCode = Number(clean.slice(4, 7));
  }
  if (year === null || dayCode === null) return null;
  const isFemale = dayCode > 500;
  let rem = isFemale ? dayCode - 500 : dayCode;
  if (rem < 1 || rem > 366) return null;
  const dims = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let m = 1;
  for (let i = 0; i < 12; i += 1) {
    if (rem <= dims[i]) {
      m = i + 1;
      break;
    }
    rem -= dims[i];
  }
  return `${year}-${String(m).padStart(2, '0')}-${String(rem).padStart(2, '0')} · ${isFemale ? 'Female' : 'Male'}`;
}

function DocumentTarget({
  label,
  item,
  reportSummary,
  hasSaved,
  onFiles,
  onCamera,
  onReject,
}: {
  label: string;
  item?: QueuedDocumentItem;
  reportSummary?: string;
  hasSaved: boolean;
  onFiles: (files: File[]) => void;
  onCamera: () => void;
  onReject: () => void;
}) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: false,
    maxFiles: 1,
    accept: {
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/png': ['.png'],
      'image/webp': ['.webp'],
      'application/pdf': ['.pdf'],
    },
    onDrop: (files, rejected) => {
      if (files.length === 1 && !rejected.length) onFiles(files);
      if (rejected.length) onReject();
    },
  });

  const active = Boolean(item || hasSaved);

  return (
    <div
      className={cn(
        'relative flex items-center gap-3 rounded-xl border bg-surface p-3 transition-colors',
        isDragActive
          ? 'border-primary bg-accent/50 border-dashed'
          : active
            ? 'border-primary/40 bg-surface-elevated'
            : 'border-dashed border-border hover:border-primary/60',
      )}
    >
      <div
        {...getRootProps({
          role: 'button',
          'aria-label': `${active ? 'Replace' : 'Choose'} ${label}`,
        })}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
      >
        <input {...getInputProps()} aria-label={label} />
        <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/60">
          {item?.previewUrl ? (
            <img
              src={item.previewUrl}
              alt={label}
              className="h-full w-full object-cover"
            />
          ) : active ? (
            <FileText className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
          ) : (
            <Upload className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">{label}</p>
          <p className="truncate text-xs text-muted-foreground">
            {isDragActive
              ? 'Drop file here'
              : item
                ? reportSummary || `${formatBytes(item.file.size)} · Ready to analyze`
                : hasSaved
                  ? 'Saved · Click to replace'
                  : 'Drop file or click to browse'}
          </p>
        </div>
      </div>
      <button
        type="button"
        aria-label={`${active ? 'Retake photo for' : 'Take photo for'} ${label}`}
        title="Take photo"
        onClick={onCamera}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-muted hover:text-foreground cursor-pointer"
      >
        <Camera className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function DocumentCollectionDialog({
  startApplication,
  inline = false,
  open,
  onOpenChange,
  authenticated,
  emailVerified,
  applicationId,
  uploadsEnabled,
  language,
  onOpenSignIn,
  onDocumentsChanged,
}: DocumentCollectionDialogProps) {
  const [creating, setCreating] = useState(false);
  const [activeTab, setActiveTab] = useState<'documents' | 'extracted'>('documents');
  const [selectedType, setSelectedType] = useState<ClientDocumentType>('nic_front');
  const [queue, setQueue] = useState<QueuedDocumentItem[]>([]);
  const [uploaded, setUploaded] = useState<DocumentSlotRecord[]>([]);
  const [dropError, setDropError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<QueuedDocumentItem | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [bankRegistryPending, setBankRegistryPending] = useState(true);
  const [registry, setRegistry] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [reload, setReload] = useState(0);
  const [useServerAi, setUseServerAi] = useState(true);
  const [extractedRows, setExtractedRows] = useState<ExtractedRow[]>([]);
  const [missingByDoc, setMissingByDoc] = useState<Record<string, string[]>>({});
  const [docMeta, setDocMeta] = useState<
    Record<string, { engines: string[]; confidence: number | null; durationMs?: number; warnings: string[] }>
  >({});
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [appliedNotice, setAppliedNotice] = useState('');

  const intake = useIntake();
  const readiness = scanReadiness(intake.draft, queue, uploaded, uploadsEnabled && Boolean(applicationId));
  const liveRegistry = uploadsEnabled && Boolean(applicationId) && authenticated && emailVerified;
  const restored = uploaded.filter((row) => row.isActive && !queue.some((item) => item.documentId === row.id));
  const canUploadLive = authenticated && emailVerified && Boolean(applicationId) && uploadsEnabled;

  const [extractionCaps, setExtractionCaps] = useState<{
    tesseractAvailable: boolean;
    availableOcrLanguages: string[];
    visionCapabilityStatus: string;
    externalAiApproved: boolean;
    pipelineVersion: string;
  } | null>(null);

  const running = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  const activeXhrsRef = useRef<Map<string, XMLHttpRequest>>(new Map());
  const uploading = useRef(false);

  const [progress, setProgress] = useState('');
  const [steps, setSteps] = useState<Step[]>([]);
  const [reports, setReports] = useState<
    Record<string, { keys: string[]; message: string; complete: boolean; failed?: boolean }>
  >({});

  useEffect(
    () => () => {
      running.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      for (const xhr of activeXhrsRef.current.values()) xhr.abort();
      activeXhrsRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    if (!open) return;
    fetch('/api/extraction/capabilities')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.tesseractAvailable === 'boolean') {
          setExtractionCaps({
            tesseractAvailable: data.tesseractAvailable,
            availableOcrLanguages: Array.isArray(data.availableOcrLanguages)
              ? data.availableOcrLanguages
              : [],
            visionCapabilityStatus: String(data.visionCapabilityStatus ?? 'disabled_policy'),
            externalAiApproved: Boolean(data.externalAiApproved),
            pipelineVersion: String(data.pipelineVersion ?? ''),
          });
        }
      })
      .catch(() => setExtractionCaps(null));

    fetch('/api/reference/banks')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.approvalStatus === 'string') {
          setBankRegistryPending(data.approvalStatus !== 'approved_loaded');
        }
      })
      .catch(() => setBankRegistryPending(true));
  }, [open]);

  useEffect(() => {
    if (!open || !canUploadLive || !applicationId) return;
    const controller = new AbortController();
    setRegistry('loading');
    fetch('/api/applications/' + encodeURIComponent(applicationId) + '/documents', {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const { documents, schemaStatus } = await response.json();
        if (!Array.isArray(documents) || (schemaStatus && schemaStatus !== 'ok')) throw Error();
        if (controller.signal.aborted) return;
        setUploaded(documents);
        setQueue((prev) =>
          prev.filter(
            (item) =>
              !item.documentId ||
              documents.some((row: DocumentSlotRecord) => row.isActive && row.id === item.documentId),
          ),
        );
        setRegistry('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setRegistry('failed');
      });
    return () => controller.abort();
  }, [open, applicationId, canUploadLive, reload]);

  const mergeExtractedRows = useCallback((incoming: ExtractedRow[]) => {
    setExtractedRows((prev) => {
      const next = [...prev];
      for (const row of incoming) {
        const idx = next.findIndex(
          (r) => r.documentId === row.documentId && r.fieldKey === row.fieldKey,
        );
        if (idx >= 0) {
          // Never overwrite a value the user has already confirmed
          if (next[idx].confirmed) continue;
          next[idx] = row;
        } else {
          next.push(row);
        }
      }
      return next;
    });
  }, []);

  const analyzeItems = useCallback(
    async (items: QueuedDocumentItem[]) => {
      if (running.current) return;
      const targets = items.filter(
        (i) => i.preliminary?.ok && i.documentType !== 'selfie',
      );
      if (!targets.length) return;

      setAppliedNotice('');
      const ctl = new AbortController();
      running.current = ctl;
      const batchSignal = ctl.signal;

      setSteps(
        targets.map((i) => ({
          label: `Analyzing ${DOC_TYPE_LABELS[i.documentType][language]}`,
          status: 'pending' as Step['status'],
        })),
      );

      const mark = (item: QueuedDocumentItem, status: Step['status']) =>
        setSteps((prev) =>
          prev.map((step, idx) => (targets[idx]?.id === item.id ? { ...step, status } : step)),
        );

      const batchDrafts: Array<{ incoming: Draft; sources: string[] }> = [];
      let totalFound = 0;

      try {
        for (const item of targets) {
          if (batchSignal.aborted) break;
          mark(item, 'running');
          setProgress(`${DOC_TYPE_LABELS[item.documentType].en} · Preparing document…`);
          const foundKeys = new Set<string>();
          const itemRows: ExtractedRow[] = [];
          const draftMap: Draft = {};
          let usedServer = false;
          let serverWarnings: string[] = [];
          let enginesUsed: string[] = [];
          let avgConfidence: number | null = null;
          let durationMs: number | undefined;
          let missingLabels: string[] = [];

          // 1) Try stateless server-side hybrid extraction (Sharp + Tesseract + threshold fallback + optional Groq Vision/Text)
          if (useServerAi && item.file.size <= 10 * 1024 * 1024) {
            try {
              setProgress(`${DOC_TYPE_LABELS[item.documentType].en} · Analyzing image on server…`);
              const dataBase64 = await fileToBase64(item.file);
              const mimeType =
                item.file.type === 'application/pdf' ||
                item.file.type === 'image/png' ||
                item.file.type === 'image/webp'
                  ? item.file.type
                  : 'image/jpeg';

              const resp = await fetch('/api/extraction/analyze-image', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: batchSignal,
                body: JSON.stringify({
                  documentType: item.documentType,
                  mimeType,
                  dataBase64,
                  fileName: item.file.name,
                  allowExternalAi: true,
                }),
              });

              if (resp.ok) {
                const payload = (await resp.json()) as ServerAnalyzeResponse;
                usedServer = true;
                enginesUsed = payload.methodsExecuted.map((m) => SOURCE_LABELS[m] || m);
                avgConfidence = payload.avgOcrConfidence;
                durationMs = payload.durationMs;
                serverWarnings = payload.warnings ?? [];
                missingLabels = payload.missingFields
                  .filter((m) => m.required)
                  .map((m) => FRIENDLY_LABELS[m.fieldKey] || m.fieldKey);

                for (const f of payload.fields) {
                  if (!f.suggestedValue && f.state === 'missing') continue;
                  const value = f.suggestedValue ?? '';
                  if (!value) continue;
                  const regKey = f.registryFieldKey ?? FIELD_TO_REGISTRY[f.fieldKey] ?? f.fieldKey;
                  const alts = Array.from(
                    new Map(
                      f.candidates
                        .filter((c) => (c.normalizedValue || c.rawValue)?.trim())
                        .map((c) => {
                          const v = (c.normalizedValue || c.rawValue || '').trim();
                          return [
                            v.toLowerCase(),
                            {
                              value: v,
                              sourceMethod: SOURCE_LABELS[c.sourceMethod] || c.sourceMethod,
                              supportingText: c.supportingText,
                            },
                          ];
                        }),
                    ).values(),
                  );
                  const provMethods: string[] = Array.isArray(f.provenance)
                    ? f.provenance
                    : f.provenance?.extractionMethod
                      ? [f.provenance.extractionMethod]
                      : f.candidates.map((c) => c.sourceMethod);
                  const uniqueMethods = Array.from(new Set(provMethods.filter(Boolean)));
                  const isDerived =
                    uniqueMethods.length > 0 &&
                    uniqueMethods.every((p) => p === 'nic_derivation');
                  const sourceLabel = uniqueMethods
                    .map((p) => SOURCE_LABELS[p] || p)
                    .join(' + ');

                  itemRows.push({
                    id: `${item.id}:${f.fieldKey}`,
                    fieldKey: f.fieldKey,
                    registryFieldKey: regKey,
                    label: f.label || FRIENDLY_LABELS[f.fieldKey] || f.fieldKey,
                    value,
                    alternatives: alts.length > 1 ? alts : [],
                    sourceLabel: sourceLabel || 'Server extraction',
                    documentType: item.documentType,
                    documentId: item.documentId ?? item.id,
                    hasConflict: f.hasConflict,
                    conflictReason: f.conflictReason,
                    isDerived,
                    confidence: avgConfidence,
                    confirmed: false,
                    state: (f.state as ExtractedRow['state']) || 'single_source',
                  });
                  foundKeys.add(f.fieldKey);
                  draftMap[regKey] = {
                    value,
                    original: value,
                    source: `${item.documentType} · ${sourceLabel || 'Server'} · ${(item.documentId ?? item.id).slice(-6)}`,
                    documentId: item.documentId ?? undefined,
                    confidence: avgConfidence ?? undefined,
                  };
                }
              }
            } catch {
              batchSignal.throwIfAborted();
              serverWarnings.push('Server analysis unavailable; used enhanced browser OCR instead.');
            }
          }

          // 2) Fallback / supplement with enhanced in-browser OCR + PDF.js (4-way rotation + luminance stretch + Otsu threshold + English pass)
          if (!usedServer || itemRows.length === 0) {
            let localMeta: ScanMetadata | null = null;
            try {
              await scanFile(
                item.file,
                item.documentType,
                batchSignal,
                (msg) => {
                  if (!batchSignal.aborted) {
                    setProgress(`${DOC_TYPE_LABELS[item.documentType].en} · ${msg}`);
                  }
                },
                (fields) => {
                  for (const [k, v] of Object.entries(fields)) {
                    fusePage(draftMap, k, {
                      ...v,
                      documentId: item.documentId ?? undefined,
                      source: `${v.source} · ${(item.documentId ?? item.id).slice(-6)}`,
                    });
                  }
                },
                undefined,
                (meta) => {
                  localMeta = meta;
                },
              );
            } catch {
              batchSignal.throwIfAborted();
            }

            if (localMeta) {
              const meta = localMeta as ScanMetadata;
              enginesUsed = Array.from(
                new Set([
                  ...enginesUsed,
                  ...meta.engines.map((e) => SOURCE_LABELS[e] || e),
                  ...(meta.usedThresholdPass ? ['High-contrast pass'] : []),
                  ...(meta.orientationDegrees !== 0 ? [`Rotated ${meta.orientationDegrees}°`] : []),
                ]),
              );
              if (avgConfidence === null) avgConfidence = meta.avgConfidence;
            }

            for (const [regKey, cand] of Object.entries(draftMap)) {
              if (!cand.value?.trim()) continue;
              if (itemRows.some((r) => r.registryFieldKey === regKey)) continue;
              const isDerived = /derivation|derived/i.test(cand.source);
              const alts = cand.conflict
                ? [
                    { value: cand.value, sourceMethod: cand.source.split(' · ')[1] || 'OCR' },
                    {
                      value: cand.conflict,
                      sourceMethod: cand.alternativeSource?.split(' · ')[1] || 'OCR',
                    },
                  ]
                : [];
              itemRows.push({
                id: `${item.id}:${regKey}`,
                fieldKey: regKey,
                registryFieldKey: regKey,
                label: FRIENDLY_LABELS[regKey] || regKey.replace(/_/g, ' '),
                value: cand.value,
                alternatives: alts,
                sourceLabel: isDerived
                  ? 'Derived from NIC'
                  : cand.source.split(' · ')[1] || 'Browser OCR',
                documentType: item.documentType,
                documentId: item.documentId ?? item.id,
                hasConflict: Boolean(cand.conflict),
                conflictReason: cand.conflict ? 'Multiple conflicting readings detected.' : null,
                isDerived,
                confidence: typeof cand.confidence === 'number' ? Math.round(cand.confidence) : avgConfidence,
                confirmed: false,
                state: cand.conflict ? 'conflicting' : 'single_source',
              });
              foundKeys.add(regKey);
            }
          }

          if (itemRows.length > 0) {
            totalFound += itemRows.length;
            mergeExtractedRows(itemRows);
            batchDrafts.push({
              incoming: draftMap,
              sources: evidenceSources(intake.draft, item.documentType),
            });
          }

          setDocMeta((prev) => ({
            ...prev,
            [item.id]: {
              engines: enginesUsed.length ? enginesUsed : ['Local rules'],
              confidence: avgConfidence,
              durationMs,
              warnings: serverWarnings,
            },
          }));
          setMissingByDoc((prev) => ({ ...prev, [item.id]: missingLabels }));
          setReports((prev) => ({
            ...prev,
            [item.id]: {
              keys: Array.from(foundKeys),
              complete: itemRows.length > 0,
              failed: itemRows.length === 0,
              message:
                itemRows.length > 0
                  ? `${itemRows.length} detail${itemRows.length === 1 ? '' : 's'} extracted${
                      enginesUsed.length ? ` · ${enginesUsed.join(', ')}` : ''
                    }`
                  : 'No readable details found. Try a clearer, well-lit photo.',
            },
          }));
          mark(item, itemRows.length > 0 ? 'completed' : 'failed');
        }

        if (batchDrafts.length > 0 && intake.ready && intake.status === 'Saved') {
          intake.applyScanBatch(batchDrafts);
        }
        if (totalFound > 0) {
          setActiveTab('extracted');
        }
      } finally {
        running.current = null;
        setProgress('');
      }
    },
    [intake, language, mergeExtractedRows, useServerAi],
  );

  const occupied = (type: string) =>
    Boolean(
      activeDocument(uploaded, type) ||
        queue.some((item) => documentSlot(item.documentType) === documentSlot(type)),
    );

  const addFilesToQueue = useCallback(
    async (files: File[], explicitType: ClientDocumentType) => {
      if (files.length !== 1 || running.current) return;
      const slot = documentSlot(explicitType);
      const prior = queue.find((row) => documentSlot(row.documentType) === slot);
      if (prior && ['uploading', 'finalizing', 'validating'].includes(prior.state)) {
        setDropError('Wait for this file to finish before replacing it.');
        return;
      }
      const live = activeDocument(uploaded, explicitType);
      const replacementFor =
        prior?.documentId && prior.state !== 'needs_replacement'
          ? { id: prior.id, documentId: prior.documentId }
          : prior?.replacementFor ??
            (live ? { id: live.id, documentId: live.id } : undefined);

      const file = files[0];
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      if (previewUrl) urls.current.add(previewUrl);

      if (prior?.previewUrl) {
        URL.revokeObjectURL(prior.previewUrl);
        urls.current.delete(prior.previewUrl);
      }

      const item: QueuedDocumentItem = {
        id,
        file,
        documentType: explicitType,
        previewUrl,
        preliminary: null,
        state: 'validating',
        uploadProgress: null,
        message: 'Checking image quality…',
        documentId: null,
        replacementFor,
        requiresConfirmation: false,
      };
      setDropError('');
      setQueue((prev) => [item, ...prev.filter((row) => documentSlot(row.documentType) !== slot)]);

      const normalized = await normalizeUploadImage(file).catch(() => file);
      const check = await runClientPreliminaryValidation(normalized, explicitType);

      setQueue((prev) =>
        prev.map((q) => {
          if (q.id !== id) return q;
          if (!check.ok) {
            return {
              ...q,
              preliminary: check,
              state: 'failed',
              message: check.errors.join(' '),
            };
          }
          return {
            ...q,
            file: normalized,
            preliminary: check,
            state:
              canUploadLive &&
              !['passport_bio', 'company_registration', 'tin_evidence'].includes(explicitType)
                ? 'waiting'
                : 'ready_for_extraction',
            message:
              check.warnings[0] ??
              (explicitType === 'selfie'
                ? 'Saved for review'
                : 'Ready to analyze'),
          };
        }),
      );
    },
    [canUploadLive, queue, uploaded],
  );

  const uploadSingleItem = async (item: QueuedDocumentItem) => {
    if (!canUploadLive || !applicationId) return;
    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id
          ? { ...q, state: 'uploading', uploadProgress: 0, message: 'Requesting upload link…' }
          : q,
      ),
    );
    try {
      const intentResp = await fetch('/api/documents/upload-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          applicationId,
          documentType: item.documentType,
          originalFilename: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          byteSize: item.file.size,
          replacesDocumentId:
            item.replacementFor?.documentId ?? activeDocument(uploaded, item.documentType)?.id,
        }),
      });
      const intentData = (await intentResp.json()) as {
        error?: string;
        intent?: { intentId: string; documentId: string; signedUploadUrl?: string | null; ticket?: string };
      };
      if (!intentResp.ok || !intentData.intent?.signedUploadUrl) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  state: 'ready_for_extraction',
                  uploadProgress: null,
                  message: intentData.error || 'Ready for local analysis.',
                }
              : q,
          ),
        );
        return;
      }

      const { intentId, documentId, signedUploadUrl, ticket } = intentData.intent;
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        activeXhrsRef.current.set(item.id, xhr);
        xhr.open('PUT', signedUploadUrl, true);
        xhr.setRequestHeader('Content-Type', item.file.type || 'application/octet-stream');
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
            setQueue((prev) =>
              prev.map((q) =>
                q.id === item.id ? { ...q, uploadProgress: pct, message: `Uploading ${pct}%` } : q,
              ),
            );
          }
        };
        xhr.onload = () => {
          activeXhrsRef.current.delete(item.id);
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload failed (${xhr.status}).`));
        };
        xhr.onerror = () => {
          activeXhrsRef.current.delete(item.id);
          reject(new Error('Network error during upload.'));
        };
        xhr.onabort = () => {
          activeXhrsRef.current.delete(item.id);
          reject(new Error('CANCELLED'));
        };
        xhr.send(item.file);
      });

      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, state: 'finalizing', uploadProgress: null, message: 'Verifying upload…' }
            : q,
        ),
      );
      const completeResp = await fetch('/api/documents/complete-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intentId, documentId, ticket }),
      });
      const completeData = (await completeResp.json()) as {
        error?: string;
        message?: string;
        document?: {
          id: string;
          lifecycleState: string;
          requiresConfirmation: boolean;
          rejectionReason?: string | null;
        };
      };
      if (!completeResp.ok || !completeData.document) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? { ...q, state: 'failed', message: completeData.error || 'Verification failed.' }
              : q,
          ),
        );
        return;
      }
      const doc = completeData.document;
      setUploaded((prev) => [
        {
          ...doc,
          originalFilename: item.file.name,
          documentType: item.documentType,
          isActive: doc.lifecycleState !== 'needs_replacement',
        },
        ...prev.filter((row) => documentSlot(row.documentType) !== documentSlot(item.documentType)),
      ]);
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                documentId: doc.id,
                requiresConfirmation: doc.requiresConfirmation,
                state:
                  doc.lifecycleState === 'needs_replacement'
                    ? 'needs_replacement'
                    : doc.requiresConfirmation
                      ? 'needs_confirmation'
                      : 'ready_for_extraction',
                message: doc.rejectionReason || completeData.message || 'Uploaded · Ready to analyze',
              }
            : q,
        ),
      );
      onDocumentsChanged?.();
    } catch (error) {
      const msg = (error as Error)?.message || 'Upload failed.';
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                state: msg === 'CANCELLED' ? 'cancelled' : 'ready_for_extraction',
                uploadProgress: null,
                message: msg === 'CANCELLED' ? 'Upload cancelled.' : `${msg} You can still analyze locally.`,
              }
            : q,
        ),
      );
    }
  };

  const waitingCount = queue.filter((q) => q.state === 'waiting').length;
  useEffect(() => {
    if (!open || !canUploadLive || registry !== 'ready' || !waitingCount || uploading.current || cameraOpen) return;
    const timer = setTimeout(async () => {
      uploading.current = true;
      try {
        const pending = queue.filter((q) => q.state === 'waiting');
        for (let i = 0; i < pending.length; i += 2) {
          await Promise.all(pending.slice(i, i + 2).map((item) => uploadSingleItem(item)));
        }
      } finally {
        uploading.current = false;
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [queue, open, canUploadLive, registry, waitingCount, cameraOpen]);

  const handleRemove = (id: string) => {
    activeXhrsRef.current.get(id)?.abort();
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
        urls.current.delete(target.previewUrl);
      }
      return prev.filter((q) => q.id !== id);
    });
    setExtractedRows((prev) => prev.filter((r) => !r.id.startsWith(`${id}:`)));
    setReports((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDocMeta((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
  };

  const handleConfirmRow = (id: string) => {
    setExtractedRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, confirmed: true, hasConflict: false } : r)),
    );
  };

  const handleConfirmAllConsistent = () => {
    setExtractedRows((prev) =>
      prev.map((r) =>
        !r.hasConflict && r.value.trim() ? { ...r, confirmed: true } : r,
      ),
    );
  };

  const handleCopyAll = async () => {
    const lines = extractedRows
      .filter((r) => r.value.trim())
      .map((r) => `${r.label}: ${r.value.trim()}`);
    if (!lines.length) return;
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleApplyToDraft = () => {
    const draftMap: Draft = {};
    for (const r of extractedRows) {
      if (!r.value.trim()) continue;
      const key = r.registryFieldKey ?? FIELD_TO_REGISTRY[r.fieldKey] ?? r.fieldKey;
      draftMap[key] = {
        value: r.value.trim(),
        original: r.value.trim(),
        source: `${r.documentType} · ${r.sourceLabel}`,
        confirmed: r.confirmed,
        confidence: r.confidence ?? undefined,
      };
    }
    if (intake.ready) {
      intake.applyScanBatch([{ incoming: draftMap, sources: [] }]);
      setAppliedNotice('Applied extracted details to your application draft.');
      intake.show('Review');
      if (!inline) onOpenChange(false);
    } else {
      setAppliedNotice('Details confirmed locally. Sign in to save them to your application draft.');
    }
  };

  const analyzableItems = queue.filter(
    (q) => q.preliminary?.ok && q.documentType !== 'selfie',
  );

  const groupedExtracted = useMemo(() => {
    const order = ['Identity', 'Address', 'Banking', 'Tax & Entity', 'Other'];
    const map = new Map<string, ExtractedRow[]>();
    for (const row of extractedRows) {
      const g = categoryOf(row.fieldKey);
      const list = map.get(g) ?? [];
      list.push(row);
      map.set(g, list);
    }
    return order.filter((g) => map.has(g)).map((g) => [g, map.get(g)!] as const);
  }, [extractedRows]);

  const conflictCount = extractedRows.filter((r) => r.hasConflict && !r.confirmed).length;
  const confirmedCount = extractedRows.filter((r) => r.confirmed).length;
  const allMissing = Array.from(new Set(Object.values(missingByDoc).flat()));

  const primarySlots: ClientDocumentType[] =
    intake.draft.applicant_category?.value === 'foreign_individual' ||
    intake.draft.residency?.value === 'Non-resident'
      ? ['passport_bio', 'bank_statement', 'bank_passbook', 'selfie']
      : intake.draft.applicant_category?.value === 'local_company'
        ? ['company_registration', 'bank_statement', 'bank_passbook', 'selfie']
        : ['nic_front', 'nic_back', 'bank_statement', 'bank_passbook', 'selfie'];

  const Title = inline ? 'h3' : DialogTitle;
  const Description = inline ? 'p' : DialogDescription;

  const content = (
    <div className="space-y-4">
      <DialogHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <Title className="flex items-center gap-2 text-base font-semibold">
              <FileText className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              Documents &amp; AI Extraction
            </Title>
            <Description className="mt-1 text-xs">
              Add one or more documents and analyze any image or PDF immediately. Review and edit every extracted detail before confirming.
            </Description>
          </div>
        </div>
      </DialogHeader>

      {uploadsEnabled && authenticated && emailVerified && !applicationId ? (
        <div className="space-y-3 rounded-xl border border-border bg-surface p-4 text-sm">
          <p className="text-muted-foreground">
            Open your Senfin application to save uploaded documents securely and resume across devices.
          </p>
          <Button
            disabled={creating}
            onClick={async () => {
              setCreating(true);
              try {
                await startApplication();
              } catch {
                setDropError('Could not open your application. Please try again.');
              } finally {
                setCreating(false);
              }
            }}
          >
            {creating ? 'Opening…' : 'Open application'}
          </Button>
          {dropError && (
            <p role="alert" className="text-xs text-destructive">
              {dropError}
            </p>
          )}
        </div>
      ) : (
        <>
          {/* Clean underline tab navigation */}
          <div className="flex items-center justify-between gap-3 border-b border-border">
            <div className="flex items-center gap-5" role="tablist" aria-label="Document workspace views">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'documents'}
                onClick={() => setActiveTab('documents')}
                className={cn(
                  '-mb-px border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer',
                  activeTab === 'documents'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Documents{queue.length > 0 ? ` (${queue.length})` : ''}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'extracted'}
                onClick={() => setActiveTab('extracted')}
                className={cn(
                  '-mb-px border-b-2 pb-2.5 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer tabular-nums',
                  activeTab === 'extracted'
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                Extracted details ({extractedRows.length})
              </button>
            </div>
            <span className="hidden text-[11px] text-muted-foreground sm:inline whitespace-nowrap tabular-nums">
              {readiness.required.length - readiness.missing.length} of {readiness.required.length} required added
            </span>
          </div>

          {progress && (
            <div className="space-y-2.5 rounded-xl border border-border bg-surface p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" aria-hidden="true" />
                  <span role="status">{progress}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={() => running.current?.abort()}
                >
                  Cancel
                </Button>
              </div>
              <progress aria-label="Document analysis progress" className="h-1.5 w-full accent-primary" />
              {steps.length > 0 && <AgentActivity steps={steps} />}
            </div>
          )}

          {activeTab === 'documents' ? (
            <div className="space-y-4">
              {/* Server AI & OCR mode switch */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs">
                <label className="flex cursor-pointer items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={useServerAi}
                    onChange={(e) => setUseServerAi(e.target.checked)}
                    className="h-3.5 w-3.5 accent-primary"
                  />
                  <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                  <span>
                    Enhanced server analysis
                    <span className="ml-1 text-muted-foreground">
                      {extractionCaps?.visionCapabilityStatus === 'ready'
                        ? '(Image enhancement · OCR · Vision AI)'
                        : '(Image enhancement · Multilingual OCR · Smart rules)'}
                    </span>
                  </span>
                </label>
                {!authenticated && (
                  <button
                    type="button"
                    onClick={onOpenSignIn}
                    className="font-medium text-primary hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Sign in to save draft
                  </button>
                )}
              </div>

              {/* Primary upload slots */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {primarySlots.map((type) => {
                  const qItem = queue.find((i) => documentSlot(i.documentType) === documentSlot(type) && i.documentType === type)
                    ?? (type === 'bank_statement' || type === 'bank_passbook'
                      ? undefined
                      : queue.find((i) => documentSlot(i.documentType) === documentSlot(type)));
                  return (
                    <DocumentTarget
                      key={type}
                      label={DOC_TYPE_LABELS[type][language]}
                      item={qItem}
                      reportSummary={qItem ? reports[qItem.id]?.message : undefined}
                      hasSaved={!qItem && occupied(type)}
                      onCamera={() => {
                        setSelectedType(type);
                        setCameraOpen(true);
                      }}
                      onFiles={(files) => {
                        setSelectedType(type);
                        void addFilesToQueue(files, type);
                      }}
                      onReject={() =>
                        setDropError('Choose one JPG, PNG, WebP, or PDF (max 10 MB; selfies max 5 MB).')
                      }
                    />
                  );
                })}
              </div>

              {/* Additional slots */}
              <details className="text-sm">
                <summary className="cursor-pointer py-1 text-xs font-medium text-muted-foreground hover:text-foreground">
                  Additional documents (proof of address, TIN, broker-requested)
                </summary>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(['address_proof', 'tin_evidence', 'broker_requested'] as ClientDocumentType[]).map(
                    (type) => {
                      const qItem = queue.find((i) => i.documentType === type);
                      return (
                        <DocumentTarget
                          key={type}
                          label={DOC_TYPE_LABELS[type][language]}
                          item={qItem}
                          reportSummary={qItem ? reports[qItem.id]?.message : undefined}
                          hasSaved={!qItem && occupied(type)}
                          onCamera={() => {
                            setSelectedType(type);
                            setCameraOpen(true);
                          }}
                          onFiles={(files) => {
                            setSelectedType(type);
                            void addFilesToQueue(files, type);
                          }}
                          onReject={() =>
                            setDropError('Choose one JPG, PNG, WebP, or PDF (max 10 MB).')
                          }
                        />
                      );
                    },
                  )}
                </div>
              </details>

              <p className="text-[11px] text-muted-foreground">
                JPG, PNG, WebP, or PDF · Up to 10 MB each (selfies up to 5 MB) · Analyze any document right away
              </p>

              {dropError && (
                <p role="alert" className="text-xs text-destructive">
                  {dropError}
                </p>
              )}

              {liveRegistry && registry === 'failed' && (
                <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-border p-2.5 text-xs">
                  <span>Could not load saved documents.</span>
                  <Button size="sm" variant="outline" onClick={() => setReload((n) => n + 1)}>
                    Retry
                  </Button>
                </div>
              )}

              {restored.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Saved documents</p>
                  {restored.map((row) => (
                    <div
                      key={row.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-xs"
                    >
                      <span className="truncate">
                        <strong className="font-medium text-foreground">
                          {DOC_TYPE_LABELS[row.documentType as ClientDocumentType]?.[language] ??
                            row.documentType}
                        </strong>
                        <span className="mx-1.5 text-muted-foreground">·</span>
                        <span className="text-muted-foreground">{row.originalFilename}</span>
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {row.lifecycleState === 'needs_replacement' ? 'Replace' : 'Saved'}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Selected queue with instant per-file & batch analysis */}
              {queue.length > 0 && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-foreground">
                      Selected files ({queue.length})
                    </p>
                    <div className="flex items-center gap-2">
                      {analyzableItems.length > 0 && (
                        <Button
                          size="sm"
                          disabled={Boolean(progress)}
                          onClick={() => void analyzeItems(analyzableItems)}
                          className="h-8 whitespace-nowrap"
                        >
                          <ScanText className="h-3.5 w-3.5" aria-hidden="true" />
                          {analyzableItems.length === 1 ? 'Analyze document' : `Analyze all (${analyzableItems.length})`}
                        </Button>
                      )}
                      {extractedRows.length > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActiveTab('extracted')}
                          className="h-8 whitespace-nowrap"
                        >
                          View details ({extractedRows.length})
                        </Button>
                      )}
                    </div>
                  </div>

                  <ul className="divide-y divide-border rounded-xl border border-border bg-surface-elevated">
                    {queue.map((item) => {
                      const report = reports[item.id];
                      const meta = docMeta[item.id];
                      return (
                        <li key={item.id} className="p-3 space-y-2 text-xs">
                          <div className="flex items-start gap-3">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/60">
                              {item.previewUrl ? (
                                <img
                                  src={item.previewUrl}
                                  alt={item.file.name}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <FileText className="h-4.5 w-4.5 text-primary" aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="truncate font-medium text-foreground">{item.file.name}</p>
                              <p className="text-[11px] text-muted-foreground tabular-nums">
                                {DOC_TYPE_LABELS[item.documentType][language]}
                                <span className="mx-1.5" aria-hidden="true">·</span>
                                {formatBytes(item.file.size)}
                                {item.preliminary?.widthPx && item.preliminary?.heightPx && (
                                  <>
                                    <span className="mx-1.5" aria-hidden="true">·</span>
                                    {item.preliminary.widthPx}×{item.preliminary.heightPx}
                                  </>
                                )}
                                {meta?.confidence !== null && meta?.confidence !== undefined && (
                                  <>
                                    <span className="mx-1.5" aria-hidden="true">·</span>
                                    OCR {Math.round(meta.confidence)}%
                                  </>
                                )}
                              </p>
                              <p
                                className={cn(
                                  'flex items-center gap-1.5 text-[11px]',
                                  item.state === 'failed' || report?.failed
                                    ? 'text-destructive'
                                    : report?.complete
                                      ? 'text-primary'
                                      : 'text-muted-foreground',
                                )}
                              >
                                {(item.state === 'validating' || item.state === 'uploading' || item.state === 'finalizing') && (
                                  <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                                )}
                                {report?.complete && (
                                  <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                {(item.state === 'failed' || report?.failed) && (
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span role="status">{report?.message || item.message}</span>
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {item.preliminary?.ok && item.documentType !== 'selfie' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={report?.complete ? 'ghost' : 'outline'}
                                  disabled={Boolean(progress)}
                                  onClick={() => void analyzeItems([item])}
                                  className="h-7 px-2 text-[11px] whitespace-nowrap"
                                >
                                  {report?.complete ? (
                                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                                  ) : (
                                    <ScanText className="h-3 w-3" aria-hidden="true" />
                                  )}
                                  {report?.complete ? 'Re-scan' : 'Analyze'}
                                </Button>
                              )}
                              {item.preliminary?.ok && (item.previewUrl || item.file.type === 'application/pdf') && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewItem(item)}
                                  aria-label={`Preview ${item.file.name}`}
                                  className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={Boolean(progress)}
                                onClick={() => handleRemove(item.id)}
                                aria-label={`Remove ${item.file.name}`}
                                className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          {item.state === 'uploading' && typeof item.uploadProgress === 'number' && (
                            <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
                              <div
                                className="h-full bg-primary transition-[width] duration-150"
                                style={{ width: `${item.uploadProgress}%` }}
                              />
                            </div>
                          )}

                          {item.preliminary && item.preliminary.warnings.length > 0 && (
                            <div className="flex items-start gap-1.5 text-[11px] text-warning">
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                              <span>{item.preliminary.warnings.join(' ')}</span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setDefaultsOpen(true)}
                    className="hover:text-foreground hover:underline cursor-pointer"
                  >
                    How suggestions work
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvidenceOpen(true)}
                    className="hover:text-foreground hover:underline cursor-pointer"
                  >
                    Privacy &amp; evidence policy
                  </button>
                </div>
                <DraftStatus />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {extractedRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface p-8 text-center space-y-2">
                  <p className="text-sm font-medium text-foreground">No extracted details yet</p>
                  <p className="text-xs text-muted-foreground">
                    Upload an NIC, bank statement, passbook, utility bill, TIN certificate, or passport on the Documents tab and click Analyze.
                  </p>
                  <Button size="sm" variant="outline" onClick={() => setActiveTab('documents')}>
                    Go to Documents
                  </Button>
                </div>
              ) : (
                <>
                  {/* Summary & batch actions bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground tabular-nums">
                      <span>
                        <strong className="font-semibold text-foreground">{extractedRows.length}</strong> details
                      </span>
                      {conflictCount > 0 && (
                        <span>
                          <strong className="font-semibold text-destructive">{conflictCount}</strong> conflict{conflictCount === 1 ? '' : 's'}
                        </span>
                      )}
                      <span>
                        <strong className="font-semibold text-primary">{confirmedCount}</strong> confirmed
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => void handleCopyAll()}
                        className="h-8 whitespace-nowrap"
                      >
                        {copiedSummary ? (
                          <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        {copiedSummary ? 'Copied' : 'Copy summary'}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleConfirmAllConsistent}
                        className="h-8 whitespace-nowrap"
                      >
                        <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Confirm all consistent
                      </Button>
                    </div>
                  </div>

                  {groupedExtracted.map(([group, rows]) => (
                    <section key={group} className="space-y-2">
                      <h4 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                        {group}
                      </h4>
                      <div className="divide-y divide-border rounded-xl border border-border bg-surface-elevated">
                        {rows.map((row) => {
                          const isMono = MONO_FIELD_RE.test(row.fieldKey);
                          const nicHint =
                            /nic_?number/i.test(row.fieldKey) && row.value
                              ? deriveHintFromNic(row.value)
                              : null;
                          return (
                            <div key={row.id} className="p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label
                                  htmlFor={`row-${row.id}`}
                                  className="flex items-center gap-1.5 text-xs font-medium text-foreground"
                                >
                                  {row.confirmed ? (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                                  ) : row.hasConflict ? (
                                    <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0" aria-hidden="true" />
                                  ) : null}
                                  <span>{row.label}</span>
                                </label>
                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                  <span>{DOC_TYPE_LABELS[row.documentType]?.en ?? row.documentType}</span>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span className={cn(row.isDerived && 'text-primary font-medium')}>
                                    {row.sourceLabel}
                                  </span>
                                  {row.confidence !== null && (
                                    <>
                                      <span className="mx-1.5" aria-hidden="true">·</span>
                                      <span>{Math.round(row.confidence)}%</span>
                                    </>
                                  )}
                                </p>
                              </div>

                              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <Input
                                  id={`row-${row.id}`}
                                  value={row.value}
                                  onChange={(e) => {
                                    const nextVal = e.target.value;
                                    setExtractedRows((prev) =>
                                      prev.map((r) =>
                                        r.id === row.id ? { ...r, value: nextVal, confirmed: false } : r,
                                      ),
                                    );
                                  }}
                                  className={cn(
                                    'flex-1 h-9 text-sm',
                                    isMono && 'font-mono tabular-nums',
                                    row.hasConflict && !row.confirmed && 'border-destructive/60',
                                    row.confirmed && 'bg-muted/40',
                                  )}
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant={row.confirmed ? 'ghost' : 'outline'}
                                  onClick={() => handleConfirmRow(row.id)}
                                  className="h-9 shrink-0 whitespace-nowrap"
                                >
                                  <Check
                                    className={cn('h-3.5 w-3.5', row.confirmed && 'text-primary')}
                                    aria-hidden="true"
                                  />
                                  {row.confirmed ? 'Confirmed' : 'Confirm'}
                                </Button>
                              </div>

                              {nicHint && (
                                <p className="text-[11px] text-muted-foreground tabular-nums">
                                  Derived from NIC:{' '}
                                  <span className="font-mono text-foreground">{nicHint}</span>
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  Verify against printed card
                                </p>
                              )}

                              {row.alternatives.length > 1 && !row.confirmed && (
                                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                  <span className="text-destructive">Choose reading:</span>
                                  {row.alternatives.map((alt) => (
                                    <button
                                      key={`${alt.sourceMethod}-${alt.value}`}
                                      type="button"
                                      onClick={() =>
                                        setExtractedRows((prev) =>
                                          prev.map((r) =>
                                            r.id === row.id
                                              ? { ...r, value: alt.value, hasConflict: false, confirmed: false }
                                              : r,
                                          ),
                                        )
                                      }
                                      className={cn(
                                        'rounded-md border px-2 py-0.5 text-foreground transition-colors cursor-pointer hover:border-primary',
                                        row.value === alt.value ? 'border-primary bg-accent/60' : 'border-border bg-surface',
                                      )}
                                    >
                                      {alt.value} <span className="text-muted-foreground">· {alt.sourceMethod}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}

                  {allMissing.length > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      Not found in uploaded files:{' '}
                      <span className="text-foreground">{allMissing.join(', ')}</span>
                    </p>
                  )}

                  {appliedNotice && (
                    <p role="status" className="text-xs font-medium text-primary">
                      {appliedNotice}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                    <Button variant="outline" size="sm" onClick={() => setActiveTab('documents')}>
                      Back to documents
                    </Button>
                    <Button size="sm" onClick={handleApplyToDraft}>
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {intake.ready ? 'Apply to draft' : 'Keep confirmed details'}
                    </Button>
                  </div>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );

  const panel = inline ? (
    <section className="rounded-2xl border border-border bg-background p-4">
      {content}
    </section>
  ) : (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!progress) onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[90dvh] overflow-y-auto overscroll-contain break-words p-4 sm:p-6">
        {content}
      </DialogContent>
    </Dialog>
  );

  return (
    <>
      {panel}

      <CameraCaptureModal
        open={cameraOpen}
        onOpenChange={setCameraOpen}
        documentType={selectedType}
        language={language}
        onCaptureFile={(file) => void addFilesToQueue([file], selectedType)}
      />

      <DocumentPreviewModal
        key={previewItem?.id}
        pdf={previewItem?.file.type === 'application/pdf' ? previewItem.file : undefined}
        open={Boolean(previewItem)}
        onOpenChange={(v) => {
          if (!v) setPreviewItem(null);
        }}
        title={previewItem ? DOC_TYPE_LABELS[previewItem.documentType][language] : ''}
        fileName={previewItem?.file.name ?? ''}
        sizeLabel={previewItem ? formatBytes(previewItem.file.size) : ''}
        previewUrl={previewItem?.previewUrl ?? null}
        statusLabel={previewItem?.state === 'uploading' ? 'Uploading…' : undefined}
      />

      <EvidenceViewerModal
        open={evidenceOpen}
        onOpenChange={setEvidenceOpen}
        fieldLabel="Document evidence & provenance"
        stateLabel="Ready after analysis"
        documentType={selectedType}
        documentVersion={1}
        pageNumber={null}
        sourceText={null}
        sourceRegion={null}
        previewUrl={null}
        candidates={[]}
        warnings={
          extractionCaps?.visionCapabilityStatus !== 'ready'
            ? [
                'External Vision AI is disabled until configured on the server. Enhanced image preprocessing, multilingual Tesseract OCR (eng/sin/tam), PDF.js text extraction, and deterministic Sri Lankan parsers are active.',
              ]
            : []
        }
      />

      <Dialog open={defaultsOpen} onOpenChange={setDefaultsOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Smart defaults &amp; reconciliation</DialogTitle>
            <DialogDescription>
              Review suggestions prepared from your account and uploaded documents before confirming.
            </DialogDescription>
          </DialogHeader>
          <SmartDefaultsReviewCard
            items={[]}
            bankRegistryPending={bankRegistryPending}
            language={language}
            embedded
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
