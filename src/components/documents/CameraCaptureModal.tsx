import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RefreshCw, RotateCcw, Upload, X } from 'lucide-react';
import { Button } from '@/src/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog';
import {
  DOCUMENT_CAMERA_GUIDANCE,
  type ClientDocumentType,
  type SupportedLang,
} from '@/src/lib/documents/client-validator';
import { cn } from '@/src/lib/utils';

interface CameraCaptureModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  documentType: ClientDocumentType;
  language: SupportedLang;
  onCaptureFile: (file: File) => void;
}

export function CameraCaptureModal({
  open,
  onOpenChange,
  documentType,
  language,
  onCaptureFile,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>(
    documentType === 'selfie' ? 'user' : 'environment',
  );
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'denied' | 'unsupported'>('idle');
  const [capturedBlobUrl, setCapturedBlobUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setFacing(documentType === 'selfie' ? 'user' : 'environment');
  }, [documentType]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearCapture = useCallback(() => {
    setCapturedBlobUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCapturedFile(null);
  }, []);

  const startCamera = useCallback(
    async (mode: 'user' | 'environment') => {
      stopStream();
      clearCapture();
      setErrorMessage(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraState('unsupported');
        return;
      }

      setCameraState('starting');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraState('active');
      } catch {
        setCameraState('denied');
        setErrorMessage(
          'Camera permission was denied or no camera was found. You can still pick a photo or take one using your device camera below.',
        );
      }
    },
    [clearCapture, stopStream],
  );

  useEffect(() => {
    if (open) {
      void startCamera(facing);
    } else {
      stopStream();
      clearCapture();
      setCameraState('idle');
    }
    return () => {
      stopStream();
    };
  }, [open, facing, startCamera, stopStream, clearCapture]);

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `${documentType}-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        const url = URL.createObjectURL(blob);
        setCapturedBlobUrl(url);
        setCapturedFile(file);
        stopStream();
      },
      'image/jpeg',
      0.92,
    );
  };

  const handleUsePhoto = () => {
    if (!capturedFile) return;
    onCaptureFile(capturedFile);
    onOpenChange(false);
  };

  const guidance = DOCUMENT_CAMERA_GUIDANCE[documentType][language];
  const displayTitleMap: Record<ClientDocumentType, string> = {
    passport_bio: 'Passport information page',
    company_registration: 'Company registration certificate',
    nic_front: 'NIC (front)',
    nic_back: 'NIC (back)',
    bank_statement: 'bank statement',
    bank_passbook: 'bank passbook',
    bank_proof: 'bank document',
    address_proof: 'proof of address',
    selfie: 'selfie photo',
    tin_evidence: 'TIN evidence',
    broker_requested: 'broker-requested document',
  };

  const isCard = documentType === 'nic_front' || documentType === 'nic_back' || documentType === 'passport_bio';
  const isSelfie = documentType === 'selfie';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
            Capture {displayTitleMap[documentType]}
          </DialogTitle>
          <DialogDescription>
            Align your document inside the guide frame in even lighting. The camera turns off when this window closes.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-1 rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">
          {guidance.slice(0, 3).map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>

        <div
          className={cn(
            'relative overflow-hidden rounded-xl border border-border bg-neutral-950 flex items-center justify-center',
            isCard ? 'aspect-[1.586/1]' : isSelfie ? 'aspect-square max-h-[360px] mx-auto w-full' : 'aspect-[3/4] max-h-[420px] mx-auto w-full',
          )}
        >
          {capturedBlobUrl ? (
            <img
              src={capturedBlobUrl}
              alt="Captured document preview"
              className="h-full w-full object-contain"
            />
          ) : cameraState === 'active' || cameraState === 'starting' ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className={cn(
                  'h-full w-full object-cover',
                  facing === 'user' && 'scale-x-[-1]',
                )}
              />
              {isSelfie ? (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[12%] rounded-[50%] border-2 border-dashed border-white/80"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-4 sm:inset-5 rounded-lg border-2 border-dashed border-white/75"
                />
              )}
              <span className="pointer-events-none absolute bottom-2.5 left-1/2 -translate-x-1/2 rounded-md bg-black/60 px-2.5 py-1 text-[11px] text-white/95 whitespace-nowrap">
                {isCard
                  ? 'Fit all four card corners inside frame'
                  : isSelfie
                    ? 'Center your face inside the oval'
                    : 'Keep header and account details sharp'}
              </span>
            </>
          ) : (
            <div className="px-6 text-center text-xs text-white/85 space-y-3">
              <p>{errorMessage || 'Use your device camera or choose a photo below.'}</p>
              <label className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-xs font-medium text-neutral-900 cursor-pointer hover:bg-neutral-100">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Open device camera / photo
                <input
                  type="file"
                  accept="image/*"
                  capture={isSelfie ? 'user' : 'environment'}
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onCaptureFile(f);
                      onOpenChange(false);
                    }
                  }}
                />
              </label>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            {!capturedBlobUrl && cameraState === 'active' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFacing((prev) => (prev === 'user' ? 'environment' : 'user'))}
                className="whitespace-nowrap"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Flip camera
              </Button>
            )}
            {capturedBlobUrl ? (
              <>
                <Button variant="outline" size="sm" onClick={() => void startCamera(facing)}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Retake
                </Button>
                <Button size="sm" onClick={handleUsePhoto}>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Use photo
                </Button>
              </>
            ) : cameraState === 'active' ? (
              <Button size="sm" onClick={handleTakeSnapshot}>
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                Take photo
              </Button>
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
