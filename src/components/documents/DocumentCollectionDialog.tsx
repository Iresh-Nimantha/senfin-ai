import { fusePage } from '../../lib/documents/fusion';
import { activeDocument, documentSlot, evidenceSources, scanReadiness, type DocumentSlotRecord } from '../../lib/documents/slots';
import { AgentActivity, type Step } from '../AgentActivity';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  RotateCcw,
  ShieldAlert,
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
import {
  formatBytes,
  normalizeUploadImage,
  runClientPreliminaryValidation,
  type ClientDocumentType,
  type PreliminaryValidationResult,
  type SupportedLang,
} from '@/src/lib/documents/client-validator';
import { cn } from '@/src/lib/utils';
import { CameraCaptureModal } from './CameraCaptureModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { EvidenceViewerModal } from './EvidenceViewerModal';
import { SmartDefaultsReviewCard } from '../reconciliation/SmartDefaultsReviewCard';
import { useIntake } from '../../contexts/Intake';
import { DraftStatus } from '../IntakePanel';
import { scanFile, type Draft } from '../../lib/documents/scan';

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
  passport_bio: { en: 'Passport information page', si: 'Passport information page', ta: 'Passport information page' },
  company_registration: { en: 'Company registration certificate', si: 'Company registration certificate', ta: 'Company registration certificate' },
  nic_front: {
    en: 'NIC (front)',
    si: 'ජාතික හැඳුනුම්පත (ඉදිරිපස)',
    ta: 'தேசிய அடையாள அட்டை (முன்பக்கம்)',
  },
  nic_back: {
    en: 'NIC (back)',
    si: 'ජාතික හැඳුනුම්පත (පිටුපස)',
    ta: 'தேசிய அடையாள அட்டை (பின்பக்கம்)',
  },
  bank_statement: { en: 'Bank statement', si: 'බැංකු ප්‍රකාශනය', ta: 'வங்கி அறிக்கை' },
  bank_passbook: { en: 'Bank passbook', si: 'බැංකු පොත', ta: 'வங்கி கணக்குப் புத்தகம்' },
  bank_proof: {
    en: 'Bank document',
    si: 'බැංකු ලේඛනය',
    ta: 'வங்கி ஆவணம்',
  },
  address_proof: {
    en: 'Proof of address',
    si: 'ලිපින සනාථ කිරීම',
    ta: 'முகவரி சான்று',
  },
  selfie: {
    en: 'Selfie (conditional)',
    si: 'සෙල්ෆි (කොන්දේසි සහිත)',
    ta: 'செல்ஃபி (நிபந்தனைக்குட்பட்ட)',
  },
  tin_evidence: { en: 'TIN evidence (if needed)', si: 'TIN', ta: 'TIN' },
  broker_requested: {
    en: 'Broker requested',
    si: 'තැරැව්කරු ඉල්ලා සිටි ලේඛනය',
    ta: 'தரகர் கோரிய ஆவணம்',
  },
};

function DocumentTarget({
  language,
  label,
  count,
  onFiles,
  onCamera,
  onReject,
}: {
  language: SupportedLang;
  label: string;
  count: number;
  onFiles: (files: File[]) => void;
  onCamera: () => void;
  onReject: () => void;
}) {
  const copy = {
    en: {replace:'Replace file',choose:'Upload file or drop here',drop:'Drop here',take:'Capture photo',retake:'Retake'},
    si: {replace:'ගොනුව මාරු කරන්න',choose:'ගොනුවක් තෝරන්න හෝ මෙතැනට අදින්න',drop:'මෙතැනට දමන්න',take:'ඡායාරූපයක් ගන්න',retake:'නැවත ගන්න'},
    ta: {replace:'கோப்பை மாற்றவும்',choose:'கோப்பைத் தேர்ந்தெடுக்கவும் அல்லது இங்கே இழுக்கவும்',drop:'இங்கே விடவும்',take:'படம் எடுக்கவும்',retake:'மீண்டும் எடுக்கவும்'}
  }[language];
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
  return (
    <div
      className={cn(
        'relative rounded-2xl border bg-surface transition-colors hover:border-primary',
        isDragActive || count ? 'border-primary bg-accent/50' : 'border-border',
      )}
    >
      <div
        {...getRootProps({ role: 'button', 'aria-label': language !== 'en' ? (count ? copy.replace : copy.choose) + ' ' + label : (count ? 'Replace ' : 'Choose ') + label })}
        className="cursor-pointer rounded-xl p-3 focus-visible:ring-2 focus-visible:ring-primary"
      >
        <input {...getInputProps()} aria-label={label} />
        <Upload className="mb-3 h-4 w-4 text-primary" aria-hidden="true" />
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          {isDragActive ? copy.drop : count ? copy.replace : copy.choose}
        </p>
      </div>
      <button
        type="button"
        aria-label={language !== 'en' ? (count ? copy.retake : copy.take) + ' ' + label : (count ? 'Replace with photo for ' : 'Take photo for ') + label}
        title={copy.take}
        onClick={onCamera}
        className="mb-3 ml-3 inline-flex min-h-11 items-center gap-2 rounded-xl border bg-surface-elevated px-3 text-sm font-medium text-primary hover:bg-accent"
      >
        <Camera className="h-4 w-4" aria-hidden="true" /> {count ? copy.retake : copy.take}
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
  const [selectedType, setSelectedType] = useState<ClientDocumentType>('nic_front');
  const [queue, setQueue] = useState<QueuedDocumentItem[]>([]);
  const [uploaded, setUploaded] = useState<DocumentSlotRecord[]>([]);
  const [dropError, setDropError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<QueuedDocumentItem | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [bankRegistryPending, setBankRegistryPending] = useState(true);
  const intake = useIntake();
  const readiness = scanReadiness(intake.draft, queue, uploaded, uploadsEnabled && !!applicationId);
  const [registry, setRegistry] = useState<'loading'|'ready'|'failed'>('loading');
  const [reload, setReload] = useState(0);
  const liveRegistry = uploadsEnabled && !!applicationId && authenticated && emailVerified;
  const restored = uploaded.filter(row => row.isActive && !queue.some(item => item.documentId === row.id));
  const unscanned = restored.filter(row => !queue.some(item => documentSlot(row.documentType) === documentSlot(item.documentType)) && !['selfie'].includes(row.documentType)
    && !row.requiresConfirmation && row.lifecycleState !== 'needs_replacement'
    && !evidenceSources(intake.draft, row.documentType).some(source => source.endsWith(' · ' + row.id.slice(-6))));
  const batch = { ...readiness, ready: readiness.ready && (!liveRegistry ||
    (registry === 'ready' && !unscanned.length && !restored.some(row => row.requiresConfirmation || row.lifecycleState === 'needs_replacement'))) };
  const [externalConsent, setExternalConsent] = useState(false);
  const [groqAvailable, setGroqAvailable] = useState(false);
  useEffect(() => {
    if (!open) return;
    fetch('/api/intake/analysis', {cache:'no-store'}).then(r => r.json())
      .then(data => setGroqAvailable(data.enabled === true)).catch(() => setGroqAvailable(false));
  }, [open]);
  const running = useRef<AbortController | null>(null);
  const urls = useRef(new Set<string>());
  const [progress, setProgress] = useState('');
  const [reports, setReports] = useState<
    Record<string, { keys: string[]; message: string; complete: boolean }>
  >({});
  useEffect(
    () => () => {
      running.current?.abort();
      urls.current.forEach((url) => URL.revokeObjectURL(url));
    },
    [],
  );
  const [steps, setSteps] = useState<Step[]>([]);
  const [reviewPending, finish] = useState('');
  const marker = 'senfin:local-scan:' + intake.owner;
  const [interrupted, flag] = useState(() => {
    try {
      return !!sessionStorage.getItem(marker);
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!progress) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [!!progress]);
  useEffect(() => {
    if (!reviewPending || intake.status !== 'Saved') return;
    finish('');
    try {
      sessionStorage.removeItem(marker);
    } catch {}
    intake.announceScan(reviewPending);
    intake.show('Application');
    onOpenChange(false);
  }, [reviewPending, intake.status, marker, intake.show, onOpenChange]);
  async function analyze(items: QueuedDocumentItem[]) {
    if (!batch.ready || intake.status !== 'Saved' || running.current || !authenticated) return;
    let success = false;
    const outcomes: string[] = [];
    const results:{incoming:Draft;sources:string[]}[]=[];
    let failed = false;
    flag(false);
    try {
      sessionStorage.setItem(marker, 'active');
    } catch {}
    const tasks = items.filter(
      (i) =>
        i.preliminary?.ok &&
        !reports[i.id]?.complete &&
        !['selfie'].includes(i.documentType),
    );
    setSteps(
      tasks.flatMap((i) => [
        {
          label: 'Reading ' + DOC_TYPE_LABELS[i.documentType][language],
          status: 'pending',
        },
        {
          label: 'Applying CDS guidelines to ' + DOC_TYPE_LABELS[i.documentType][language],
          status: 'pending',
        },
      ]),
    );
    const mark = (item: QueuedDocumentItem, status: Step['status'], stepOffset = 0) =>
      setSteps((prev) =>
        prev.map((step, index) => {
          const taskIndex = Math.floor(index / 2);
          const offset = index % 2;
          if (tasks[taskIndex] !== item || offset !== stepOffset) return step;
          return { ...step, status };
        }),
      );
    const ctl = new AbortController();
    running.current = ctl;
    const batchSignal = ctl.signal;
    try {
      const ordered = [...items].sort(
        (a, b) => Number(b.documentType === 'nic_front') - Number(a.documentType === 'nic_front'),
      );
      for (const item of ordered) {
        if (batchSignal.aborted) break;
        if (!item.preliminary?.ok || reports[item.id]?.complete || ['needs_confirmation','needs_replacement'].includes(item.state)) continue;
        started.current.add(item.id);
        const fileTimeout = AbortSignal.timeout(180000);
        const signal = AbortSignal.any([batchSignal, fileTimeout]);
        const found = new Set<string>();
        const replacement: Draft = {};
        const pages = new Map<number, string>();
        const checkWithGroq = groqAvailable && externalConsent;
        let analysisNote = 'Local scan · ';
        const report = (message: string, complete = false) =>
          setReports((prev) => ({ ...prev, [item.id]: { keys: [...found], message, complete } }));
        if (['selfie'].includes(item.documentType)) {
          report('Requires staff review. No automated identity check.', true);
          continue;
        }
        const update = (msg: string) => {
          if (!signal.aborted) setProgress(DOC_TYPE_LABELS[item.documentType].en + ' · ' + msg);
        };
        mark(item, 'running', 0);
        update('Checking file…');
        try {
          await Promise.race([
            scanFile(item.file, item.documentType, signal, update, (fields) => {
              if (signal.aborted) return;
              for (const [key, c] of Object.entries(fields)) {
                found.add(key);
                c.documentId = item.documentId ?? undefined;
                c.source += ' · ' + (item.documentId ?? item.id).slice(-6);
              }
              for (const [key,value] of Object.entries(fields)) fusePage(replacement,key,value);
              report('Reading…');
            }, checkWithGroq ? page => {

              if (page.text.length > (pages.get(page.pageNumber)?.length ?? 0))
                pages.set(page.pageNumber, page.text);
            } : undefined),
            new Promise<never>((_, reject) =>
              signal.addEventListener('abort', () => reject(Error()), { once: true }),
            ),
          ]);
          if (checkWithGroq && pages.size && !signal.aborted) {
            update('Checking extracted text with Groq…');
            try {
              const response = await fetch('/api/intake/analysis', {
                method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ owner: intake.owner, type: item.documentType, consent:true, documentId:item.documentId ?? undefined,
                  pages: Array.from(pages, ([pageNumber, text]) => ({ pageNumber, text })) }),
              });
              if (!response.ok) throw Error();
              const { suggestions } = await response.json() as {suggestions: Draft};
              for (const [key, candidate] of Object.entries(suggestions)) {
                fusePage(replacement,key,{ ...candidate, documentId: item.documentId ?? undefined, source: candidate.source + ' · ' + (item.documentId ?? item.id).slice(-6) });
                found.add(key);
              }
              analysisNote = 'Groq and local scan · ';
            } catch {
              signal.throwIfAborted();
              analysisNote = 'Groq unavailable. Local scan · ';
            }
          }
          if (found.size && !signal.aborted) {
            mark(item, 'running', 1);
            update('Processing with CDS guidelines…');
            mark(item, 'completed', 0);
            const existingSources = evidenceSources(intake.draft, item.documentType);
            results.push({incoming:replacement,sources:existingSources});
            setQueue((prev) =>
              prev.map(row => row.id === item.id && row.documentId ? { ...row, replacementFor: undefined } : row),
            );
          }
          if(!found.size&&item.replacementFor){
            results.push({incoming:{},sources:evidenceSources(intake.draft,item.documentType)});
          }
          if (found.size) success = true;
          else failed = true;
          mark(item, found.size ? 'completed' : 'failed', 0);
          if (found.size) mark(item, 'completed', 1);
          const incomplete =
            item.documentType === 'nic_front'
              ? !found.has('nic_number') || !found.has('full_legal_name')
              : ['bank_proof', 'bank_statement', 'bank_passbook'].includes(item.documentType) &&
                (!found.has('dividend_bank_account') || !found.has('bank_name'));
          if (found.size) outcomes.push(DOC_TYPE_LABELS[item.documentType].en + ' · ' + analysisNote +
            found.size + ' fields' + (incomplete ? ' (partial scan)' : ''));
          report(
            analysisNote + (incomplete && found.size
              ? 'Partial scan. Retake in good light with all edges visible or enter missing details in your draft.'
              : found.size
                ? found.size + ' fields found · Check each value'
                : 'No supported fields found. Check the document type or try a clearer copy.'),
            found.size > 0,
          );
        } catch {
          if(item.replacementFor&&item.documentId)results.push({incoming:{},sources:evidenceSources(intake.draft,item.documentType)});
          failed = true;
          mark(item, signal.aborted ? 'cancelled' : 'failed', 0);
          mark(item, signal.aborted ? 'cancelled' : 'failed', 1);
          report(
            fileTimeout.aborted ? 'This file took too long to read. Retry the scan or replace it with a clearer copy.' : signal.aborted
              ? item.replacementFor
                ? 'Scan stopped. Retry the saved replacement before confirming affected answers.'
                : 'Scan stopped. Review any partial results.'
              : 'Cannot read file. Try an unlocked PDF (up to 10 pages) or a clearer photo.',
          );
        }
      }
    } finally {
      if (batchSignal.aborted)
        setSteps((prev) =>
          prev.map((s) => (s.status === 'pending' ? { ...s, status: 'cancelled' } : s)),
        );
      intake.applyScanBatch(results);
      if (success && !failed && !batchSignal.aborted) finish('Scan complete. ' + outcomes.join(' • ') + '.');
      else
        try {
          sessionStorage.removeItem(marker);
        } catch {}
      running.current = null;
      setProgress('');
    }
  }
  const [extractionCaps, setExtractionCaps] = useState<{
    tesseractAvailable: boolean;
    availableOcrLanguages: string[];
    visionCapabilityStatus: string;
    pipelineVersion: string;
  } | null>(null);
  const activeXhrsRef = useRef<Map<string, XMLHttpRequest>>(new Map());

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
            pipelineVersion: String(data.pipelineVersion ?? ''),
          });
        }
      })
      .catch(() => {
        setExtractionCaps(null);
      });
    fetch('/api/reference/banks')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.approvalStatus === 'string') {
          setBankRegistryPending(data.approvalStatus !== 'approved_loaded');
        }
      })
      .catch(() => {
        setBankRegistryPending(true);
      });
  }, [open]);

  const canUploadLive = authenticated && emailVerified && Boolean(applicationId) && uploadsEnabled;

  useEffect(() => {
    if (!open || !canUploadLive || !applicationId) return;
    const controller = new AbortController();
    setRegistry('loading');
    fetch('/api/applications/' + encodeURIComponent(applicationId) + '/documents', {
      signal: controller.signal, cache: 'no-store',
    }).then(async response => {
      if (!response.ok) throw Error();
      const { documents, schemaStatus } = await response.json();
      if (!Array.isArray(documents) || (schemaStatus && schemaStatus !== 'ok')) throw Error();
      if (controller.signal.aborted) return;
      setUploaded(documents);
      setQueue(prev => prev.filter(item => !item.documentId ||
        documents.some((row: DocumentSlotRecord) => row.isActive && row.id === item.documentId)));
      setRegistry('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setRegistry('failed');
    });
    return () => controller.abort();
  }, [open, applicationId, canUploadLive, reload]);

  // Resume interrupted scans only after all required documents are present.
  const resumeIds = unscanned.map(row => row.id).join(',');
  const canResume = open && canUploadLive && intake.status === 'Saved' && registry === 'ready' &&
    !readiness.missing.length && !readiness.blocked && !running.current && !!resumeIds;
  useEffect(() => {
    if (!canResume) return;
    const controller = new AbortController();
    const options = { signal: controller.signal, cache: 'no-store' as const };
    void (async () => {
      const items: QueuedDocumentItem[] = [];
      for (const row of unscanned) {
        const response = await fetch('/api/documents/' + row.id + '/preview', options);
        if (!response.ok) throw Error();
        const { url, mimeType } = await response.json();
        if (!url || !mimeType) throw Error();
        const original = await fetch(url, { ...options, credentials: 'omit' });
        if (!original.ok) throw Error();
        const file = new File([await original.blob()], row.originalFilename || row.documentType, {type: mimeType});
        const documentType = row.documentType as ClientDocumentType;
        const preliminary = await runClientPreliminaryValidation(file, documentType);
        if (!preliminary.ok) throw Error();
        items.push({ id: row.id, documentId: row.id, file, documentType, preliminary,
          previewUrl: null, state: 'ready_for_extraction', requiresConfirmation: false,
          uploadProgress: null, message: 'Saved' });
      }
      if (!controller.signal.aborted) setQueue(prev => [...prev, ...items.filter(item =>
        !prev.some(other => documentSlot(other.documentType) === documentSlot(item.documentType)))]);
    })().catch(() => { if (!controller.signal.aborted) setRegistry('failed'); });
    return () => controller.abort();
  }, [canResume, resumeIds, applicationId]);
  const occupied = (type: string) => Number(!!activeDocument(uploaded, type) ||
    queue.some(item => documentSlot(item.documentType) === documentSlot(type)) ||
    (!canUploadLive && evidenceSources(intake.draft, type).length > 0));

  // Cleanup object URLs when dialog unmounts
  useEffect(() => {
    return () => {
      for (const xhr of activeXhrsRef.current.values()) {
        xhr.abort();
      }
      activeXhrsRef.current.clear();
    };
  }, []);

  const addFilesToQueue = useCallback(
    async (files: File[], explicitType: ClientDocumentType) => {
      if (files.length !== 1 || running.current) return;
      const slot = documentSlot(explicitType);
      const prior = queue.find(row => documentSlot(row.documentType) === slot);
      if (prior && ['uploading','finalizing','validating'].includes(prior.state)) return setDropError('Wait for this file to finish before replacing it.');
      const live = activeDocument(uploaded, explicitType);
      const replacementFor = prior?.documentId && prior.state !== 'needs_replacement' ? { id: prior.id, documentId: prior.documentId }
        : prior?.replacementFor ?? (live ? { id: live.id, documentId: live.id }
        : prior || (!canUploadLive && evidenceSources(intake.draft, explicitType).length) ? { id: prior?.id ?? slot, documentId: null } : undefined);
      const additions: QueuedDocumentItem[] = files.map((file) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const docType = explicitType;
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
        if (previewUrl) urls.current.add(previewUrl);
        return {
          id,
          file,
          documentType: docType,
          previewUrl,
          preliminary: null,
          state: 'validating',
          uploadProgress: null,
          message: 'Running preliminary checks...',
          documentId: null,
          replacementFor,
          requiresConfirmation: false,
        };
      });

      if (prior?.previewUrl) {
        URL.revokeObjectURL(prior.previewUrl);
        urls.current.delete(prior.previewUrl);
      }
      setQueue(prev => [...additions, ...prev.filter(row => documentSlot(row.documentType) !== slot)]);

      for (const item of additions) {
        const file = await normalizeUploadImage(item.file).catch(() => item.file);
        const check = await runClientPreliminaryValidation(file, item.documentType);
        setQueue((prev) =>
          prev.map((q) => {
            if (q.id !== item.id) return q;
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
              file, preliminary: check,
              state: canUploadLive && !['passport_bio', 'company_registration', 'tin_evidence'].includes(item.documentType) ? 'waiting' : 'blocked_gate',
              message: ['passport_bio', 'company_registration', 'tin_evidence'].includes(item.documentType) ? 'Ready to analyze locally.' : canUploadLive
                ? (check.warnings[0] ?? 'Ready to upload securely.')
                : !authenticated
                  ? 'Sign in with Google to upload securely.'
                  : !emailVerified
                    ? 'Use the private draft scanner. Live upload is unavailable.'
                    : !applicationId
                      ? 'Ready to analyze.'
                      : 'Private uploads paused.',
            };
          }),
        );
      }
    },
    [applicationId, authenticated, canUploadLive, emailVerified, queue, uploaded, intake.draft],
  );

  const uploadSingleItem = async (item: QueuedDocumentItem) => {
    if (!canUploadLive || !applicationId) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                state: 'blocked_gate',
                message:
                  'Live upload is currently gated until live access is enabled.',
              }
            : q,
        ),
      );
      return;
    }

    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id
          ? {
              ...q,
              state: 'uploading',
              uploadProgress: 0,
              message: 'Requesting authorized upload link...',
            }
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
          replacesDocumentId: item.replacementFor?.documentId ?? activeDocument(uploaded, item.documentType)?.id,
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
                  state: 'failed',
                  uploadProgress: null,
                  message: intentData.error || 'Private storage upload link unavailable.',
                }
              : q,
          ),
        );
        return;
      }

      const { intentId, documentId, signedUploadUrl, ticket } = intentData.intent;

      // Upload using XHR so progress reflects real transferred bytes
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
                q.id === item.id ? { ...q, uploadProgress: pct, message: `Uploading... ${pct}%` } : q,
              ),
            );
          }
        };
        xhr.onload = () => {
          activeXhrsRef.current.delete(item.id);
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Storage upload failed (${xhr.status}).`));
        };
        xhr.onerror = () => {
          activeXhrsRef.current.delete(item.id);
          reject(new Error('Network error during private storage upload.'));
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
            ? {
                ...q,
                state: 'finalizing',
                uploadProgress: null,
                message: 'Verifying file signature, quality, and classification...',
              }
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
        duplicateDetected?: boolean;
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
              ? {
                  ...q,
                  state: 'failed',
                  message: completeData.error || 'Server verification rejected this document.',
                }
              : q,
          ),
        );
        return;
      }

      const doc = completeData.document;
      setUploaded(prev => [{ ...doc, originalFilename: item.file.name, documentType: item.documentType, isActive: doc.lifecycleState !== 'needs_replacement' },
        ...prev.filter(row => documentSlot(row.documentType) !== documentSlot(item.documentType))]);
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
                message: completeData.duplicateDetected
                  ? 'Duplicate detected within your application — reusing safely.'
                  : doc.rejectionReason || completeData.message || 'Ready to scan.',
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
                state: msg === 'CANCELLED' ? 'cancelled' : 'failed',
                uploadProgress: null,
                message: msg === 'CANCELLED' ? 'Upload cancelled.' : msg,
              }
            : q,
        ),
      );
    }
  };

  // Scan each accepted batch once. Manual retry remains available for unreadable pages.
  const started = useRef(new Set<string>());
  useEffect(() => {
    if (!open || !batch.ready || intake.status !== 'Saved' || running.current || reviewPending || cameraOpen) return;
    const pending = queue.filter(row => row.preliminary?.ok && !started.current.has(row.id) &&
      !reports[row.id]?.complete && !['selfie'].includes(row.documentType) &&
      (row.state === 'ready_for_extraction' || row.state === 'blocked_gate'));
    if (!pending.length) {
      if (queue.some(row => row.documentType === 'selfie' && row.state === 'ready_for_extraction' && !started.current.has(row.id))) {
        queue.forEach(row => started.current.add(row.id));
        finish('Documents uploaded.');
      }
      return;
    }
    const timer = setTimeout(() => {
      pending.forEach(row => started.current.add(row.id));
      void analyze(pending);
    }, 700);
    return () => clearTimeout(timer);
  }, [batch.ready, cameraOpen, queue, open, intake.status, reviewPending, reports, progress, groqAvailable, externalConsent]);

  // Bounded concurrency (2 simultaneous uploads)
  const handleUploadAll = async () => {
    const pending = queue.filter((q) => q.state === 'waiting');
    for (let i = 0; i < pending.length; i += 2) {
      await Promise.all(pending.slice(i, i + 2).map((item) => uploadSingleItem(item)));
    }
  };

  async function confirmSavedType(id: string, documentType: string) {
    try {
      const response = await fetch('/api/documents/' + id + '/confirm-classification', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmedDocumentType: documentSlot(documentType), confirm: true, applicationId }),
      });
      const result = await response.json();
      if (!response.ok || !result.document) throw Error(result.error || 'Unable to confirm this document.');
      setUploaded(prev => prev.map(row => row.id === id ? result.document : row));
      setQueue(prev => prev.map(row => row.documentId === id ? { ...row, requiresConfirmation: false,
        state: result.document.lifecycleState, message: 'Saved' } : row));
      setDropError('');
      onDocumentsChanged?.();
    } catch (error) { setDropError(error instanceof Error ? error.message : 'Unable to confirm this document.'); }
  }

  const handleRemove = (id: string) => {
    const xhr = activeXhrsRef.current.get(id);
    if (xhr) xhr.abort();
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const waitingCount = queue.filter(q => q.state === 'waiting').length;
  const uploadReady = registry === 'ready' && canUploadLive && waitingCount > 0 && !queue.some(row =>
    ['validating','uploading','finalizing'].includes(row.state));
  const uploading = useRef(false);
  useEffect(() => {
    if (!open || !uploadReady || uploading.current || cameraOpen || !intake.ready) return;
    const timer = setTimeout(async () => {
      uploading.current = true;
      try { await handleUploadAll(); }
      finally { uploading.current = false; }
    }, 450);
    return () => clearTimeout(timer);
  }, [queue, open, uploadReady, cameraOpen, intake.ready]);

  const Title = inline ? 'h3' : DialogTitle;
  const Description = inline ? 'p' : DialogDescription;
  const content = (
    <>
      <DialogHeader>
        <Title className="flex items-center gap-2 text-base">
          <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
          {{en:'Add your documents',si:'ඔබගේ ලේඛන එක් කරන්න',ta:'உங்கள் ஆவணங்களைச் சேர்க்கவும்'}[language]}
        </Title>
        <Description>
          {canUploadLive
            ? 'Files upload automatically. Scanning starts once the full set is ready.'
            : 'Select one file per document. We’ll scan them together when the set is complete.'}
        </Description>
      </DialogHeader>

      {interrupted && (
        <p role="alert">
          A previous local scan was interrupted. Check your saved draft and choose any unfinished files
          again.
        </p>
      )}
      {uploadsEnabled && authenticated && emailVerified && !applicationId ? (
        <div className="grid gap-3">
          <p>Open your Senfin application to save documents and resume after refreshing.</p>
          <Button disabled={creating} onClick={async () => {
            setCreating(true);
            try { await startApplication(); }
            catch { setDropError('Could not open your application. Please try again.'); }
            finally { setCreating(false); }
          }}>{creating ? 'Opening…' : 'Open application'}</Button>
          {dropError && <p role="alert">{dropError}</p>}
        </div>
      ) : progress || reviewPending ? (
        <div className="grid gap-4 py-5 text-center">
          <div className="scan-sheet">
            {progress ? <span className="reading-page"><FileText size={60} /></span> : <CheckCircle2 size={60} className="activity-check" />}
          </div>
          <p role="status" className="text-sm font-medium">
            {progress ? 'Analyzing · ' + progress : 'Scan complete · Checking saved details'}
          </p>
          <progress aria-label="Document processing" className="mx-auto w-2/3 accent-primary" />
          <p className="text-xs text-muted-foreground">
            Please keep this page open while we prepare your information.
          </p>
          <div className="mx-auto text-left">
            <AgentActivity key={progress ? 'reading' : 'done'} steps={steps} />
          </div>
          <DraftStatus />
          <Button
            variant="outline"
            onClick={() => (progress ? running.current?.abort() : finish(''))}
          >
            {progress ? 'Cancel scan' : 'Return to files'}
          </Button>
        </div>
      ) : (
        <>
          {!canUploadLive && (
            <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                {!authenticated
                  ? 'Sign in to continue.'
                  : !emailVerified
                    ? 'Scan documents here to prepare your private draft.'
                    : !applicationId
                      ? 'Prepare your private draft here.'
                      : 'Uploads are currently paused.'}
              </span>
              {!authenticated ? (
                <Button size="sm" onClick={onOpenSignIn}>
                  Sign in
                </Button>
              ) : null}
            </div>
          )}

          <div role="status" className="rounded-xl bg-accent p-3 text-sm">
            <p className="font-medium">Documents ready · {batch.required.length - batch.missing.length} of {batch.required.length}</p>
            {batch.missing.length > 0
              ? <p>Waiting for {batch.missing.map(slot => DOC_TYPE_LABELS[slot as ClientDocumentType][language]).join(', ')}.</p>
              : batch.blocked ? <p>Finish uploading or replace flagged files before scanning.</p>
              : <p>All required documents are present.</p>}
            <p className="text-xs">A bank statement or passbook counts as bank proof. Scanning waits for every selected file.</p>
          </div>
          {groqAvailable && intake.ready && (
            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={externalConsent} onChange={e=>setExternalConsent(e.target.checked)} />
              {{en:'Allow Groq to check extracted text for this session, including identity, address and bank details. Leave unchecked for local scanning only.',
                si:'මෙම සැසියේදී හැඳුනුම්පත්, ලිපින සහ බැංකු තොරතුරු ඇතුළු ලබාගත් පෙළ Groq වෙත යවා පරීක්ෂා කිරීමට ඉඩ දෙන්න. මෙම උපාංගයේ පමණක් පරීක්ෂා කිරීමට මෙය තෝරා නොගන්න.',
                ta:'இந்த அமர்வில் அடையாளம், முகவரி மற்றும் வங்கி விவரங்கள் உட்பட பிரித்தெடுத்த உரையை Groq சேவைக்கு அனுப்பிச் சரிபார்க்க அனுமதிக்கவும். இந்தச் சாதனத்தில் மட்டும் சரிபார்க்க இதைத் தேர்ந்தெடுக்க வேண்டாம்.'}[language]}
            </label>
          )}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(
              [
                ...(intake.draft.applicant_category?.value === 'foreign_individual' || intake.draft.residency?.value === 'Non-resident'
                    ? ['passport_bio']
                    : intake.draft.applicant_category?.value === 'local_company'
                      ? ['company_registration']
                      : ['nic_front', 'nic_back']),

                'bank_statement',
                'bank_passbook',
                'selfie',
              ] as ClientDocumentType[]
            ).map((type,index) => (
              <Fragment key={type}>
              {(index===0||type==='bank_statement'||type==='selfie') && <h3 className="col-span-full mt-1 font-semibold">
                {index===0 ? {en:'Identity documents',si:'අනන්‍යතා ලේඛන',ta:'அடையாள ஆவணங்கள்'}[language] :
                type==='bank_statement' ? {en:'Bank evidence · Choose one',si:'බැංකු ලේඛනයක් තෝරන්න',ta:'ஒரு வங்கிச் சான்றைத் தேர்ந்தெடுக்கவும்'}[language] :
                batch.required.includes('selfie')?'Photograph':'Photograph · If requested'}
              </h3>}
              <DocumentTarget language={language}
                key={type}
                label={DOC_TYPE_LABELS[type][language]}
                count={occupied(type)}
                onCamera={() => {
                  setSelectedType(type);
                  setCameraOpen(true);
                }}
                onFiles={(files) => {
                  setDropError('');
                  setSelectedType(type);
                  void addFilesToQueue(files, type);
                }}
                onReject={() => setDropError('Choose one JPG, PNG, WebP or PDF per document. Use Replace to change it.')}
              />
              </Fragment>
            ))}
          </div>
          <details className="text-sm" open={batch.missing.some(slot => ['address_proof','tin_evidence'].includes(slot)) || undefined}>
            <summary className="cursor-pointer py-2">{{en:'Additional documents',si:'අමතර ලේඛන',ta:'கூடுதல் ஆவணங்கள்'}[language]}</summary>
            <p className="mb-3 text-xs text-muted-foreground">For a different residential address, prepare a utility bill or bank statement from the last three months. Broker letters, contract notes and dividend warrants cannot serve as billing proof.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(['address_proof', 'tin_evidence', 'broker_requested'] as ClientDocumentType[])
                .filter(
                  (t) =>
                    batch.required.includes(t) || t === 'broker_requested' ||
                    (t === 'tin_evidence'
                      ? intake.draft.tin_available?.value === 'Yes' || !!intake.draft.tin_number?.value
                      : intake.draft.matches_nic_address?.value === 'No' ||
                        !!intake.draft.residential_address_line1?.value),
                )
                .map((type) => (
                  <DocumentTarget language={language}
                    key={type}
                    label={DOC_TYPE_LABELS[type][language]}
                    count={occupied(type)}
                    onCamera={() => {
                      setSelectedType(type);
                      setCameraOpen(true);
                    }}
                    onFiles={(files) => {
                      setDropError('');
                      setSelectedType(type);
                      void addFilesToQueue(files, type);
                    }}
                    onReject={() =>
                      setDropError('Choose one JPG, PNG, WebP or PDF per document. Use Replace to change it.')
                    }
                  />
                ))}
            </div>
          </details>
          <p className="text-xs text-muted-foreground">
            JPG, PNG, WebP or PDF · 10 MB each · Selfies up to 5 MB
          </p>
          {dropError && (
            <p role="alert" className="text-xs text-destructive">
              {dropError}
            </p>
          )}

          {liveRegistry && registry === 'loading' && <p role="status">Checking saved documents…</p>}
          {liveRegistry && registry === 'failed' && <div role="alert">Could not restore the saved files.
            <Button variant="outline" onClick={() => setReload(n => n + 1)}>Retry</Button>
          </div>}
          {canResume && <p role="status">Restoring saved files for scanning…</p>}
          {restored.map(row => <div key={row.id} className="rounded-xl border p-3 text-sm break-words">
            <p className="font-medium">{DOC_TYPE_LABELS[row.documentType as ClientDocumentType]?.[language] ?? row.documentType}</p>
            <p>{row.originalFilename} · {row.lifecycleState === 'needs_replacement' ? 'Replace this file' : 'Saved'}</p>
            {row.requiresConfirmation && row.lifecycleState !== 'needs_replacement' &&
              <Button onClick={() => void confirmSavedType(row.id, row.documentType)}>Confirm selected type</Button>}
          </div>)}
          {queue.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">Selected files ({queue.length})</p>
                {waitingCount > 0 && canUploadLive && <span className="text-xs">Preparing uploads…</span>}
              </div>

              {authenticated && intake.ready && (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      disabled={
                        !batch.ready || intake.status !== 'Saved' ||
                        !queue.some(
                          (i) =>
                            !reports[i.id]?.complete &&
                            !['selfie'].includes(i.documentType),
                        )
                      }
                      onClick={() => void analyze(queue)}
                    >
                      Submit &amp; Analyze
                    </Button>
                    <span className="text-xs">
                      Draft only. This does not submit your CDS application.
                    </span>
                    {!progress && Object.values(reports).some((report) => report.keys.length > 0) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          intake.show('Review');
                          if (!inline) onOpenChange(false);
                        }}
                      >
                        Review prepared details
                      </Button>
                    )}
                    <DraftStatus />
                  </div>
                  <AgentActivity steps={steps} />
                </>
              )}
              <ul className="space-y-2">
                {queue.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-xl border border-border bg-surface-elevated p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-border bg-muted flex items-center justify-center">
                        {item.previewUrl ? (
                          <img
                            src={item.previewUrl}
                            alt={item.file.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <FileText className="h-5 w-5 text-primary" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="truncate font-semibold text-foreground">
                            {item.file.name}
                          </span>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {DOC_TYPE_LABELS[item.documentType][language]} ·{' '}
                            {formatBytes(item.file.size)}
                          </span>
                        </div>
                        <p
                          className={cn(
                            'flex items-center gap-1.5 text-[11px]',
                            item.state === 'failed' || item.state === 'needs_replacement'
                              ? 'text-destructive'
                              : item.state === 'ready_for_extraction'
                                ? 'text-primary'
                                : 'text-muted-foreground',
                          )}
                        >
                          {(item.state === 'validating' || item.state === 'finalizing') && (
                            <Loader2 className="h-3 w-3 animate-spin shrink-0" aria-hidden="true" />
                          )}
                          {item.state === 'ready_for_extraction' && (
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          {(item.state === 'needs_replacement' ||
                            item.state === 'blocked_gate' ||
                            item.state === 'failed') && (
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          <span role="status">
                            {item.state === 'uploading'
                              ? 'Uploading…'
                              : item.state === 'finalizing'
                                ? 'Verifying upload…'
                                : item.state === 'ready_for_extraction'
                                  ? 'Uploaded'
                                  : item.state === 'failed' && item.preliminary?.ok
                                    ? item.message || 'Upload failed. Try again.'
                                    : item.state==='needs_replacement'?item.message || 'Please replace this document.':item.state==='needs_confirmation'?'Confirm the document type.':item.message}
                          </span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {item.preliminary?.ok && (item.previewUrl || item.file.type === "application/pdf") && (
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            aria-label={`Preview ${item.file.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {(item.state === 'failed' || item.state === 'cancelled') &&
                          item.preliminary?.ok &&
                          canUploadLive && (
                            <button
                              type="button"
                              onClick={() => void uploadSingleItem(item)}
                              aria-label={`Retry ${item.file.name}`}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                            >
                              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          )}
                        <button
                          type="button"
                          disabled={!!progress}
                          hidden={!!item.documentId || !!reports[item.id]?.complete}
                          onClick={() => handleRemove(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {item.preliminary?.warnings.map((w) => (
                      <p key={w}>{w}</p>
                    ))}
                    {authenticated && intake.ready && item.preliminary?.ok && (
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer underline">
                          Replace
                          <input
                            type="file"
                            className="sr-only"
                            aria-label={'Replace ' + item.file.name}
                            disabled={!!progress || item.state === 'uploading' || item.state === 'finalizing'}
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file) {
                                void addFilesToQueue(
                                  [file],
                                  item.documentType,

                                );
                              }
                            }}
                          />
                        </label>
                        <span role="status">
                          {reports[item.id]?.message ??
                            (item.replacementFor && !item.documentId
                              ? 'Replacement selected.'
                              : '')}
                        </span>
                      </div>
                    )}
                    {item.state === 'uploading' && typeof item.uploadProgress === 'number' && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-[width] duration-150"
                          style={{ width: `${item.uploadProgress}%` }}
                        />
                      </div>
                    )}

                    {item.state === 'needs_confirmation' && item.documentId && (
                      <Button onClick={() => void confirmSavedType(item.documentId!, item.documentType)}>
                        Confirm {DOC_TYPE_LABELS[item.documentType][language]}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer py-1">Document privacy</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setDefaultsOpen(true)}>
                How suggestions work
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEvidenceOpen(true)}>
                Evidence policy
              </Button>
            </div>
          </details>
        </>
      )}
    </>
  );
  const panel = inline ? (
    <section className="grid gap-3 rounded-2xl border border-border bg-background p-3">
      {content}
    </section>
  ) : (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!progress && !reviewPending) onOpenChange(v);
      }}
    >
      <DialogContent className="collection-sheet sm:max-w-[744px] max-h-[90dvh] overflow-y-auto overscroll-contain break-words p-4 sm:p-6">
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
        pdf={previewItem?.file.type==="application/pdf"?previewItem.file:undefined}
        open={Boolean(previewItem)}
        onOpenChange={(v) => {
          if (!v) setPreviewItem(null);
        }}
        title={previewItem ? DOC_TYPE_LABELS[previewItem.documentType][language] : ''}
        fileName={previewItem?.file.name ?? ''}
        sizeLabel={previewItem ? formatBytes(previewItem.file.size) : ''}
        previewUrl={previewItem?.previewUrl ?? null}
        statusLabel={previewItem?.state==="uploading"?"Uploading…":undefined}
      />

      <EvidenceViewerModal
        open={evidenceOpen}
        onOpenChange={setEvidenceOpen}
        fieldLabel="Document evidence & provenance"
        stateLabel="Ready after upload"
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
                'External Groq Vision extraction is disabled by privacy policy. Local Tesseract OCR (eng/sin/tam) and native PDF text extraction remain active.',
              ]
            : []
        }
      />
      <Dialog open={defaultsOpen} onOpenChange={setDefaultsOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {language === 'si'
                ? 'ස්මාර්ට් පෙරනිමි සහ ගැටුම් සමාලෝචනය'
                : language === 'ta'
                  ? 'ஸ்மார்ட் இயல்புநிலைகள் மற்றும் முரண்பாடு ஆய்வு'
                  : 'Smart defaults & reconciliation'}
            </DialogTitle>
            <DialogDescription>
              {language === 'si'
                ? 'ඔබගේ ලේඛන සහ ගිණුම් දත්ත වලින් සකස් කළ යෝජනා සමාලෝචනය කරන්න.'
                : language === 'ta'
                  ? 'உங்கள் ஆவணங்கள் மற்றும் கணக்குத் தரவுகளிலிருந்து தயாரிக்கப்பட்ட பரிந்துரைகளை ஆய்வு செய்யவும்.'
                  : 'Review suggestions prepared from your account and uploaded documents before confirming.'}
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
