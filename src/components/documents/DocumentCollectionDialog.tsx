import { useCallback, useEffect, useRef, useState } from 'react';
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
  requiresConfirmation: boolean;
}

interface DocumentCollectionDialogProps {
  inline?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  authenticated: boolean;
  phoneVerified: boolean;
  applicationId: string | null;
  uploadsEnabled: boolean;
  language: SupportedLang;
  onOpenSignIn: () => void;
  onOpenProfile: () => void;
  onOpenReadiness: () => void;
  onDocumentsChanged?: () => void;
}

const DOC_TYPE_LABELS: Readonly<Record<ClientDocumentType, Record<SupportedLang, string>>> = {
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
  broker_requested: {
    en: 'Broker requested',
    si: 'තැරැව්කරු ඉල්ලා සිටි ලේඛනය',
    ta: 'தரகர் கோரிய ஆவணம்',
  },
};

function DocumentTarget({ label, count, onFiles, onCamera, onReject }: {
  label: string; count: number; onFiles: (files: File[]) => void;
  onCamera: () => void; onReject: () => void;
}) {
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    multiple: true, maxFiles: 10,
    accept: { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'image/webp': ['.webp'], 'application/pdf': ['.pdf'] },
    onDrop: (files, rejected) => {
      if (files.length) onFiles(files);
      if (rejected.length) onReject();
    },
  });
  return (
    <div className={cn('relative rounded-xl border border-dashed bg-surface transition-colors hover:border-primary',
      isDragActive || count ? 'border-primary bg-accent/50' : 'border-border')}>
      <div {...getRootProps({ role: 'button', 'aria-label': 'Choose ' + label })} className="cursor-pointer rounded-xl p-3 focus-visible:ring-2 focus-visible:ring-primary">
        <input {...getInputProps()} aria-label={label} />
        <Upload className="mb-3 h-4 w-4 text-primary" aria-hidden="true" />
        <p className="text-sm font-medium">{label}</p>
        <p className="mt-1 text-xs text-muted-foreground">{isDragActive ? 'Drop here' : count ? count + ' selected · Add more' : 'Drop or choose files'}</p>
      </div>
      <button type="button" aria-label={'Take photo for ' + label} title="Take photo" onClick={onCamera}
        className="absolute right-1 top-1 grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground">
        <Camera className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

export function DocumentCollectionDialog({
  inline = false,
  open,
  onOpenChange,
  authenticated,
  phoneVerified,
  applicationId,
  uploadsEnabled,
  language,
  onOpenSignIn,
  onOpenProfile,
  onOpenReadiness,
  onDocumentsChanged,
}: DocumentCollectionDialogProps) {
  const [selectedType, setSelectedType] = useState<ClientDocumentType>('nic_front');
  const [queue, setQueue] = useState<QueuedDocumentItem[]>([]);
  const [dropError, setDropError] = useState('');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [previewItem, setPreviewItem] = useState<QueuedDocumentItem | null>(null);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [defaultsOpen, setDefaultsOpen] = useState(false);
  const [bankRegistryPending, setBankRegistryPending] = useState(true);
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

  const canUploadLive = authenticated && phoneVerified && Boolean(applicationId) && uploadsEnabled;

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
      const additions: QueuedDocumentItem[] = files.slice(0, 10).map((file) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const docType = explicitType;
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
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
          requiresConfirmation: false,
        };
      });

      setQueue((prev) => [...additions, ...prev]);

      for (const item of additions) {
        const check = await runClientPreliminaryValidation(item.file, item.documentType);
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
              preliminary: check,
              state: canUploadLive ? 'waiting' : 'blocked_gate',
              message: canUploadLive
                ? check.warnings[0] ?? 'Ready to upload securely.'
                : !authenticated
                  ? 'Sign in with Google to upload securely.'
                  : !phoneVerified
                    ? 'Verify your mobile number via OTP first.'
                    : !applicationId
                      ? 'Initialize your CDS draft application first.'
                      : 'Live storage upload remains gated pending security audit.',
            };
          }),
        );
      }
    },
    [applicationId, authenticated, canUploadLive, phoneVerified],
  );

  const uploadSingleItem = async (item: QueuedDocumentItem) => {
    if (!canUploadLive || !applicationId) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                state: 'blocked_gate',
                message: 'Live upload is currently gated until authentication, phone verification, and security checks clear.',
              }
            : q,
        ),
      );
      return;
    }

    setQueue((prev) =>
      prev.map((q) =>
        q.id === item.id
          ? { ...q, state: 'uploading', uploadProgress: 0, message: 'Requesting authorized upload link...' }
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
        }),
      });
      const intentData = (await intentResp.json()) as {
        error?: string;
        intent?: { intentId: string; documentId: string; signedUploadUrl?: string | null };
      };
      if (!intentResp.ok || !intentData.intent?.signedUploadUrl) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  state: intentResp.status === 503 ? 'blocked_gate' : 'failed',
                  uploadProgress: null,
                  message: intentData.error || 'Private storage upload link unavailable.',
                }
              : q,
          ),
        );
        return;
      }

      const { intentId, documentId, signedUploadUrl } = intentData.intent;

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
                q.id === item.id
                  ? { ...q, uploadProgress: pct, message: `Uploading... ${pct}%` }
                  : q,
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
            ? { ...q, state: 'finalizing', uploadProgress: null, message: 'Verifying file signature, quality, and classification...' }
            : q,
        ),
      );

      const completeResp = await fetch('/api/documents/complete-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ intentId, documentId }),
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
                  : doc.rejectionReason || completeData.message || 'Ready for Phase 11 extraction.',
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

  // Bounded concurrency (2 simultaneous uploads)
  const handleUploadAll = async () => {
    const pending = queue.filter((q) => q.state === 'waiting');
    for (let i = 0; i < pending.length; i += 2) {
      await Promise.all(pending.slice(i, i + 2).map((item) => uploadSingleItem(item)));
    }
  };

  const handleConfirmClassification = async (item: QueuedDocumentItem, confirmedType: ClientDocumentType) => {
    if (!item.documentId) return;
    const resp = await fetch(`/api/documents/${item.documentId}/confirm-classification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmedDocumentType: confirmedType, confirm: true }),
    });
    if (resp.ok) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? {
                ...q,
                documentType: confirmedType,
                requiresConfirmation: false,
                state: 'ready_for_extraction',
                message: 'Classification confirmed. Prepared for Phase 11 extraction.',
              }
            : q,
        ),
      );
      onDocumentsChanged?.();
    }
  };

  const handleRemove = (id: string) => {
    const xhr = activeXhrsRef.current.get(id);
    if (xhr) xhr.abort();
    setQueue((prev) => {
      const target = prev.find((q) => q.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((q) => q.id !== id);
    });
  };

  const waitingCount = queue.filter((q) => q.state === 'waiting').length;

  const Title = inline ? 'h3' : DialogTitle;
  const Description = inline ? 'p' : DialogDescription;
  const content = (
    <>
      <DialogHeader>
            <Title className="flex items-center gap-2 text-base">
              <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
              Add documents
            </Title>
            <Description>
              {canUploadLive ? 'Review your files before uploading them privately.' : 'Preview only. Files stay on this device.'}
            </Description>
          </DialogHeader>

          {!canUploadLive && (
            <div className="flex items-center gap-2 rounded-xl bg-muted px-3 py-2 text-xs">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1">
                {!authenticated ? 'Sign in to continue.' : !phoneVerified ? 'Verify your mobile number in Profile.'
                  : !applicationId ? 'Start a CDS application to attach files.' : 'Uploads are currently paused.'}
              </span>
              {!authenticated ? <Button size="sm" onClick={onOpenSignIn}>Sign in</Button>
                : !phoneVerified ? <Button size="sm" onClick={onOpenProfile}>Open profile</Button>
                : !uploadsEnabled && <Button size="sm" variant="ghost" onClick={onOpenReadiness}>Why?</Button>}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(DOC_TYPE_LABELS) as ClientDocumentType[]).map(type => (
              <DocumentTarget key={type} label={DOC_TYPE_LABELS[type][language]}
                count={queue.filter(item => item.documentType === type).length}
                onCamera={() => { setSelectedType(type); setCameraOpen(true); }}
                onFiles={files => { setDropError(''); setSelectedType(type); void addFilesToQueue(files, type); }}
                onReject={() => setDropError('Choose up to 10 JPG, PNG, WebP or PDF files at a time.')} />
            ))}
          </div>
          <p className="text-xs text-muted-foreground">JPG, PNG, WebP or PDF · 10 MB each · Selfies up to 5 MB</p>
          {dropError && <p role="alert" className="text-xs text-destructive">{dropError}</p>}

          {queue.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  Selected files ({queue.length})
                </p>
                {waitingCount > 0 && canUploadLive && (
                  <Button size="sm" onClick={() => void handleUploadAll()}>
                    Upload {waitingCount} file{waitingCount > 1 ? 's' : ''}
                  </Button>
                )}
              </div>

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
                          <span className="truncate font-semibold text-foreground">{item.file.name}</span>
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {DOC_TYPE_LABELS[item.documentType][language]} · {formatBytes(item.file.size)}
                          </span>
                        </div>
                        {item.preliminary?.widthPx && item.preliminary?.heightPx && (
                          <p className="text-[11px] text-muted-foreground tabular-nums">
                            {item.preliminary.widthPx}×{item.preliminary.heightPx}px · {item.preliminary.orientation}
                            {item.preliminary.blurHint === 'possible_blur' ? ' · Possible blur' : ''}
                          </p>
                        )}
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
                          {(item.state === 'needs_replacement' || item.state === 'blocked_gate' || item.state === 'failed') && (
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                          )}
                          <span>{item.message}</span>
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {item.previewUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            aria-label={`Preview ${item.file.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                        {(item.state === 'failed' || item.state === 'cancelled') && item.preliminary?.ok && canUploadLive && (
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
                          onClick={() => handleRemove(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {item.state === 'uploading' && typeof item.uploadProgress === 'number' && (
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full bg-primary transition-[width] duration-150"
                          style={{ width: `${item.uploadProgress}%` }}
                        />
                      </div>
                    )}

                    {item.state === 'needs_confirmation' && item.documentId && (
                      <div className="rounded-lg border border-border bg-surface p-2.5 space-y-2">
                        <p className="text-[11px] font-medium text-foreground">
                          Please confirm this document type:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {(['bank_proof', 'address_proof', 'nic_front', 'nic_back'] as ClientDocumentType[]).map(
                            (opt) => (
                              <Button
                                key={opt}
                                size="sm"
                                variant={opt === item.documentType ? 'default' : 'outline'}
                                onClick={() => void handleConfirmClassification(item, opt)}
                              >
                                {DOC_TYPE_LABELS[opt][language]}
                              </Button>
                            ),
                          )}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer py-1">Document settings and privacy</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setDefaultsOpen(true)}>Smart defaults</Button>
              <Button size="sm" variant="outline" onClick={() => setEvidenceOpen(true)}>Evidence policy</Button>
            </div>
          </details>
    </>
  );
  const panel = inline ? (
    <section className="grid gap-3 rounded-2xl border border-border bg-background p-3">{content}</section>
  ) : (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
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
        open={Boolean(previewItem)}
        onOpenChange={(v) => {
          if (!v) setPreviewItem(null);
        }}
        title={previewItem ? DOC_TYPE_LABELS[previewItem.documentType][language] : ''}
        fileName={previewItem?.file.name ?? ''}
        sizeLabel={previewItem ? formatBytes(previewItem.file.size) : ''}
        previewUrl={previewItem?.previewUrl ?? null}
        statusLabel={previewItem?.message ?? undefined}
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
            ? ['External Groq Vision extraction is disabled by privacy policy. Local Tesseract OCR (eng/sin/tam) and native PDF text extraction remain active.']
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
