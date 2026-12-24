import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Check, RotateCcw, Upload, X } from 'lucide-react';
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
  const [cameraState, setCameraState] = useState<'idle' | 'starting' | 'active' | 'denied' | 'unsupported'>('idle');
  const [capturedBlobUrl, setCapturedBlobUrl] = useState<string | null>(null);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
    if (capturedBlobUrl) {
      URL.revokeObjectURL(capturedBlobUrl);
    }
    setCapturedBlobUrl(null);
    setCapturedFile(null);
  }, [capturedBlobUrl]);

  const startCamera = useCallback(async () => {
    stopStream();
    clearCapture();
    setErrorMessage(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraState('unsupported');
      return;
    }

    setCameraState('starting');
    try {
      const facingMode = documentType === 'selfie' ? 'user' : 'environment';
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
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
        'Camera permission was denied or no camera was found. You can still take a photo using the standard file picker below.',
      );
    }
  }, [clearCapture, documentType, stopStream]);

  // Never access the camera without deliberate modal open; always release tracks on close.
  useEffect(() => {
    if (open) {
      void startCamera();
    } else {
      stopStream();
      clearCapture();
      setCameraState('idle');
    }
    return () => {
      stopStream();
    };
  }, [open, startCamera, stopStream, clearCapture]);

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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
            Capture {displayTitleMap[documentType]}
          </DialogTitle>
          <DialogDescription>
            Photos are captured locally for review and camera tracks stop immediately when you close this window.
          </DialogDescription>
        </DialogHeader>

        <ul className="space-y-1 rounded-lg border border-border bg-surface p-3 text-xs text-muted-foreground">
          {guidance.map((tip) => (
            <li key={tip} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
              <span>{tip}</span>
            </li>
          ))}
        </ul>

        <div className="relative overflow-hidden rounded-xl border border-border bg-black/90 aspect-[4/3] flex items-center justify-center">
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
                className="h-full w-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/70"
              />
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
                  capture={documentType === 'selfie' ? 'user' : 'environment'}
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
          {capturedBlobUrl ? (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void startCamera()}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Retake
              </Button>
              <Button size="sm" onClick={handleUsePhoto}>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Use photo
              </Button>
            </div>
          ) : cameraState === 'active' ? (
            <Button size="sm" onClick={handleTakeSnapshot}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              Take photo
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
