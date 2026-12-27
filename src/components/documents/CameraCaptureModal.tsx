import {assessFrame,frameHints} from '../../lib/documents/frame-quality';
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

  const session=useRef(0);
  const [hint,setHint]=useState<keyof typeof frameHints.en>('motion');
  const [automatic,setAutomatic]=useState(false);
  useEffect(()=>()=>{if(capturedBlobUrl) URL.revokeObjectURL(capturedBlobUrl)},[capturedBlobUrl]);
  const clearCapture = useCallback(() => {
    setCapturedBlobUrl(null);
    setCapturedFile(null);
    setHint('motion');
    setAutomatic(false);
  }, []);
  const startCamera = useCallback(async () => {
    const id=++session.current;
    stopStream();
    clearCapture();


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
      if(id!==session.current){stream.getTracks().forEach(track=>track.stop());return}
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      if(id===session.current)setCameraState('active');
    } catch {
      if(id!==session.current)return;
      stopStream();setCameraState('denied');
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
      session.current++;stopStream();
    };
  }, [open, startCamera, stopStream, clearCapture]);

  const handleTakeSnapshot = useCallback(() => {
    const id=session.current;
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
        if (!blob || session.current!==id) return;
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
  },[documentType,stopStream]);

  useEffect(()=>{
    const video=videoRef.current;
    if(cameraState==='active' && video && streamRef.current && !video.srcObject){
      video.srcObject=streamRef.current;
      void video.play().catch(()=>{if(video.srcObject){stopStream();setCameraState('denied')}});
    }
  },[cameraState,stopStream]);
  const nic=documentType==='nic_front'||documentType==='nic_back';
  useEffect(()=>{
    if(!nic||!open||capturedBlobUrl||cameraState!=='active')return;
    const canvas=document.createElement('canvas');
    canvas.width=160;canvas.height=100;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    if(!ctx)return;
    let previous:Uint8Array|undefined, stable=0;
    const timer=setInterval(()=>{
      const video=videoRef.current;
      if(!video || video.readyState<2 || !video.videoWidth || document.hidden){stable=0;return}
      ctx.drawImage(video,0,0,160,100);
      const result=assessFrame(ctx.getImageData(0,0,160,100).data,160,100,video.videoWidth,video.videoHeight,previous);
      previous=result.pixels;
      setHint(result.hint);
      stable=result.hint==='steady'?stable+1:0;
      if(automatic && stable>=7){stable=0;handleTakeSnapshot()}
    },250);
    return ()=>clearInterval(timer);
  },[open,nic,automatic,cameraState,capturedBlobUrl,handleTakeSnapshot]);

  const handleUsePhoto = () => {
    if (!capturedFile) return;
    onCaptureFile(capturedFile);
    onOpenChange(false);
  };

  const copy = {
    en: {capture:'Capture',local:'Photos are captured locally for review. Closing this window stops the camera.',preview:'Captured document preview',denied:'Camera permission was denied or no camera was found. Choose a photo below.',picker:'Open device camera / photo',auto:'Auto capture when steady',cancel:'Cancel',retake:'Retake',use:'Use photo',take:'Take photo'},
    si: {capture:'ඡායාරූපයක් ගන්න',local:'පරීක්ෂා කිරීමට ඡායාරූපය මෙම උපාංගයේ තබා ගනී. කවුළුව වැසූ විට කැමරාව නවතී.',preview:'ගත් ඡායාරූපය',denied:'කැමරාව භාවිත කළ නොහැක. පහතින් ඡායාරූපයක් තෝරන්න.',picker:'කැමරාව හෝ ඡායාරූපයක් තෝරන්න',auto:'නිශ්චල වූ විට ස්වයංක්‍රීයව ගන්න',cancel:'අවලංගු කරන්න',retake:'නැවත ගන්න',use:'මෙම ඡායාරූපය භාවිත කරන්න',take:'ඡායාරූපය ගන්න'},
    ta: {capture:'படம் எடுக்கவும்',local:'சரிபார்க்கப் படம் இந்தச் சாதனத்தில் வைக்கப்படும். சாளரத்தை மூடும்போது கேமரா நிறுத்தப்படும்.',preview:'எடுத்த படத்தின் முன்னோட்டம்',denied:'கேமராவை அணுக முடியவில்லை. கீழே படத்தைத் தேர்ந்தெடுக்கவும்.',picker:'கேமரா அல்லது படத்தைத் தேர்ந்தெடுக்கவும்',auto:'அசைவின்றி இருக்கும்போது தானாகப் படம் எடுக்கவும்',cancel:'ரத்து செய்',retake:'மீண்டும் எடு',use:'படத்தைப் பயன்படுத்து',take:'படம் எடு'}
  }[language];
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
      <DialogContent className="capture-sheet max-h-[94dvh] overflow-auto sm:max-w-xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4 text-primary" aria-hidden="true" />
            {copy.capture} · {nic && language !== 'en'
              ? (documentType === 'nic_front' ? {si:'හැඳුනුම්පතේ ඉදිරිපස',ta:'அடையாள அட்டை முன்பக்கம்'} : {si:'හැඳුනුම්පතේ පිටුපස',ta:'அடையாள அட்டை பின்பக்கம்'})[language]
              : displayTitleMap[documentType]}
          </DialogTitle>
          <DialogDescription>
            {copy.local}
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
              alt={copy.preview}
              className="h-full w-full object-contain"
            />
          ) : cameraState === 'active' || cameraState === 'starting' ? (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-contain"
              />
              <div
                aria-hidden="true"
                hidden={!nic} className="pointer-events-none absolute inset-x-[7%] top-1/2 -translate-y-1/2 aspect-[1.59] rounded-xl border-2 border-dashed border-white/80"
              />
            </>
          ) : (
            <div className="px-6 text-center text-xs text-white/85 space-y-3">
              <p>{copy.denied}</p>
              <label className="inline-flex h-9 items-center gap-2 rounded-lg bg-white px-3.5 text-xs font-medium text-neutral-900 cursor-pointer hover:bg-neutral-100">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {copy.picker}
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

        {nic && cameraState==='active' && !capturedBlobUrl && <>
          <p role="status" className="rounded-xl bg-muted p-3 text-center font-medium">{frameHints[language][hint]}</p>
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={automatic} onChange={e=>setAutomatic(e.target.checked)}/>{copy.auto}</label>
        </>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            {copy.cancel}
          </Button>
          {capturedBlobUrl ? (
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void startCamera()}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                {copy.retake}
              </Button>
              <Button size="sm" onClick={handleUsePhoto}>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {copy.use}
              </Button>
            </div>
          ) : cameraState === 'active' ? (
            <Button size="sm" onClick={handleTakeSnapshot}>
              <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              {copy.take}
            </Button>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
