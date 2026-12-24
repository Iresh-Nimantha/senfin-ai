import { useEffect, useState } from 'react';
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
  pdf?: File;
  statusLabel?: string;
}

export function DocumentPreviewModal({
  open,
  onOpenChange,
  title,
  fileName,
  sizeLabel,
  previewUrl, pdf,
  statusLabel,
}: DocumentPreviewModalProps) {
  const [page,setPage]=useState(1);
  const [total,count]=useState(0);
  const [rendered,preview]=useState('');
  const [error,fail]=useState(false);
  useEffect(()=>{
    if(!open||!pdf)return;
    let active=true;
    let dispose:(()=>void)|undefined;
    preview('');
    fail(false);
    async function render(file:File){
      const pdfjs=await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc=(await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      const data=await file.arrayBuffer();
      if(!active)return;
      const task=pdfjs.getDocument({data});
      dispose=()=>void task.destroy();
      const doc=await task.promise;
      if(!active)return;
      if(doc.numPages>10)throw Error();
      count(doc.numPages);
      const sheet=await doc.getPage(page);
      const base=sheet.getViewport({scale:1});
      const viewport=sheet.getViewport({scale:Math.min(2,1500/Math.max(base.width,base.height))});
      const canvas=document.createElement('canvas');
      canvas.width=viewport.width;
      canvas.height=viewport.height;
      await sheet.render({canvas,viewport}).promise;
      if(active)preview(canvas.toDataURL());
    }
    void render(pdf).catch(()=>{if(active)fail(true)});
    return ()=>{active=false;dispose?.()};
  },[open,pdf,page]);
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
          {previewUrl || rendered ? (
            <img
              src={previewUrl || rendered}
              alt={fileName}
              className="max-h-full max-w-full object-contain transition-transform duration-150"
              style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            />
          ) : (
            <p className="text-xs text-muted-foreground">{pdf&&!error?'Preparing preview…':'Preview unavailable for this file.'}</p>
          )}
        </div>
        {pdf&&total>1&&<div className="flex items-center justify-center gap-2">
          <Button variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button>
          <span aria-live="polite">{page} / {total}</span>
          <Button variant="outline" disabled={page>=total} onClick={()=>setPage(page+1)}>Next</Button>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
