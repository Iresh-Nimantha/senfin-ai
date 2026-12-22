import { useState } from 'react';
import { RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';

interface DocumentPreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  fileName: string;
  sizeLabel: string;
  previewUrl: string | null;
  statusLabel?: string;
}

export function DocumentPreviewModal({
  open,
  onOpenChange,
  title,
  fileName,
  sizeLabel,
  previewUrl,
  statusLabel,
}: DocumentPreviewModalProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setZoom(1);
          setRotation(0);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-2xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-base">{title}</DialogTitle>
          <DialogDescription>
            {fileName} · {sizeLabel}
            {statusLabel ? ` · ${statusLabel}` : ''}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <span className="min-w-[44px] text-center text-xs tabular-nums text-muted-foreground">
            {Math.round(zoom * 100)}%
          </span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100))}
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRotation((r) => (r + 90) % 360)}
            aria-label="Rotate preview"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            Rotate
          </Button>
        </div>

        <div className="relative flex min-h-[280px] max-h-[60vh] items-center justify-center overflow-auto rounded-xl border border-border bg-muted/40 p-4">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={fileName}
              className="max-h-full max-w-full object-contain transition-transform duration-150"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            />
          ) : (
            <p className="text-xs text-muted-foreground">Preview unavailable for this file format.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
