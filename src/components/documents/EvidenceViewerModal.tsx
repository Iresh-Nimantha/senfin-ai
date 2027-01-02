import { AlertTriangle, CheckCircle2, FileText, Info, Layers, ShieldCheck } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import { cn } from '@/src/lib/utils';

export interface EvidenceCandidateView {
  candidateId: string;
  sourceMethod: string;
  dependencyGroup: string;
  rawValue: string | null;
  normalizedValue: string | null;
  sourcePage: number | null;
  supportingText: string | null;
  engineIdentifier: string;
  modelIdentifier: string | null;
  reportedConfidence: number | null;
  confidenceType: string;
  validationStatus: string;
  uncertaintyReasons: string[];
}

export interface EvidenceRegionView {
  pageNumber: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  imageWidthPx?: number;
  imageHeightPx?: number;
  coordinateSpace: 'pixel' | 'pdf_pt';
}

interface EvidenceViewerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fieldLabel: string;
  stateLabel: string;
  documentType: string;
  documentVersion: number;
  pageNumber: number | null;
  sourceText: string | null;
  sourceRegion: EvidenceRegionView | null;
  previewUrl: string | null;
  candidates: EvidenceCandidateView[];
  warnings: string[];
  selectionReason?: string | null;
}

const METHOD_LABEL: Record<string, string> = {
  native_pdf: 'Native PDF text layer',
  tesseract_ocr: 'Tesseract multilingual OCR',
  groq_vision: 'Groq Vision (independent pass)',
  groq_text_from_ocr: 'Groq structured text (from OCR)',
  groq_text_from_pdf: 'Groq structured text (from PDF)',
  deterministic_from_ocr: 'Deterministic parser (from OCR)',
  deterministic_from_pdf: 'Deterministic parser (from PDF)',
  nic_derivation: 'NIC deterministic rule derivation',
};

/**
 * Authorized protected evidence viewer.
 * Shows short-lived preview images (never persisted in chat history), page reference,
 * supporting text snippet, real bounding box overlay when coordinates exist,
 * all alternative extraction candidates with dependency group disclosure, and warnings.
 */
const DOC_LABEL_MAP: Record<string, string> = {
  nic_front: 'NIC (front)',
  nic_back: 'NIC (back)',
  bank_proof: 'Bank document',
  bank_statement: 'Bank statement',
  bank_confirmation: 'Bank confirmation',
  address_proof: 'Proof of address',
  proof_of_address: 'Proof of address',
  tin_evidence: 'TIN evidence',
  passport_bio: 'Passport bio page',
  selfie: 'Selfie',
  broker_requested: 'Broker requested document',
};

function formatDocTypeLabel(docType: string): string {
  return DOC_LABEL_MAP[docType] ?? docType.replace(/_/g, ' ');
}

export function EvidenceViewerModal({
  open,
  onOpenChange,
  fieldLabel,
  stateLabel,
  documentType,
  documentVersion,
  pageNumber,
  sourceText,
  sourceRegion,
  previewUrl,
  candidates,
  warnings,
  selectionReason,
}: EvidenceViewerModalProps) {
  const hasNormalizedBox =
    Boolean(sourceRegion) &&
    sourceRegion?.coordinateSpace === 'pixel' &&
    typeof sourceRegion.imageWidthPx === 'number' &&
    typeof sourceRegion.imageHeightPx === 'number' &&
    sourceRegion.imageWidthPx > 0 &&
    sourceRegion.imageHeightPx > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 bg-surface-elevated">
        <DialogHeader>
          <DialogTitle className="flex items-start gap-2 text-base leading-snug">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <span>Protected evidence: {fieldLabel}</span>
          </DialogTitle>
          <DialogDescription>
            {formatDocTypeLabel(documentType)} · Version {documentVersion}
            {pageNumber ? ` · Page ${pageNumber}` : ''} · {stateLabel}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-xs">
          {previewUrl ? (
            <div className="relative overflow-hidden rounded-xl border border-border bg-muted">
              <img
                src={previewUrl}
                alt={`Evidence preview for ${fieldLabel}`}
                className="w-full h-auto max-h-72 object-contain mx-auto block"
              />
              {hasNormalizedBox && sourceRegion && sourceRegion.imageWidthPx && sourceRegion.imageHeightPx && (
                <div
                  aria-label="Highlighted source region"
                  className="pointer-events-none absolute border-2 border-primary bg-primary/15 rounded-sm"
                  style={{
                    left: `${Math.max(0, (sourceRegion.bbox.x0 / sourceRegion.imageWidthPx) * 100)}%`,
                    top: `${Math.max(0, (sourceRegion.bbox.y0 / sourceRegion.imageHeightPx) * 100)}%`,
                    width: `${Math.min(100, ((sourceRegion.bbox.x1 - sourceRegion.bbox.x0) / sourceRegion.imageWidthPx) * 100)}%`,
                    height: `${Math.min(100, ((sourceRegion.bbox.y1 - sourceRegion.bbox.y0) / sourceRegion.imageHeightPx) * 100)}%`,
                  }}
                />
              )}
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-border bg-surface p-3 text-muted-foreground">
              <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Short-lived document preview is unavailable in this view. Page-level supporting text and candidate provenance are shown below.
              </span>
            </div>
          )}

          {sourceText && (
            <div className="rounded-xl border border-border bg-surface p-3 space-y-1">
              <p className="font-semibold text-foreground">Extracted source text</p>
              <p className="font-mono text-[11px] leading-relaxed text-foreground break-words">
                {sourceText}
              </p>
              {selectionReason && (
                <p className="text-[11px] text-muted-foreground pt-1">{selectionReason}</p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className="flex items-center gap-1.5 font-semibold text-foreground">
              <Layers className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
              Extraction candidates ({candidates.length})
            </p>
            {candidates.length === 0 ? (
              <p className="text-muted-foreground">No extraction candidates recorded for this field.</p>
            ) : (
              <ul className="space-y-2">
                {candidates.map((cand) => (
                  <li
                    key={cand.candidateId}
                    className="rounded-lg border border-border bg-background p-3 space-y-1"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {METHOD_LABEL[cand.sourceMethod] ?? cand.sourceMethod}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-medium',
                          cand.validationStatus === 'valid'
                            ? 'text-primary'
                            : cand.validationStatus === 'invalid'
                              ? 'text-destructive'
                              : 'text-warning',
                        )}
                      >
                        {cand.validationStatus}
                      </span>
                    </div>
                    <p className="text-foreground font-mono text-[11px] break-all">
                      {cand.normalizedValue ?? cand.rawValue ?? 'Unable to read / empty'}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Evidence group: {cand.dependencyGroup}
                      {cand.sourcePage ? ` · Page ${cand.sourcePage}` : ''}
                      {cand.modelIdentifier ? ` · ${cand.modelIdentifier}` : ` · ${cand.engineIdentifier}`}
                      {typeof cand.reportedConfidence === 'number'
                        ? ` · Engine score: ${cand.reportedConfidence}`
                        : ''}
                    </p>
                    {cand.uncertaintyReasons.length > 0 && (
                      <p className="flex items-start gap-1 text-[11px] text-warning">
                        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>{cand.uncertaintyReasons.join(', ')}</span>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning-surface p-3 space-y-1">
              <p className="flex items-center gap-1.5 font-semibold text-foreground">
                <Info className="h-3.5 w-3.5 text-warning" aria-hidden="true" />
                Processing warnings
              </p>
              <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-foreground">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
            OCR and vision outputs assist form entry only; they never declare legal identity authenticity.
          </p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
