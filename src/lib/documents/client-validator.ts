export type ClientDocumentType =
  | 'passport_bio'
  | 'company_registration'
  | 'nic_front'
  | 'nic_back'
  | 'bank_proof'
  | 'bank_statement'
  | 'bank_passbook'
  | 'address_proof'
  | 'selfie'
  | 'tin_evidence'
  | 'broker_requested';

export type SupportedLang = 'en' | 'si' | 'ta';

export const CLIENT_ALLOWED_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const CLIENT_MAX_BYTES = 10 * 1024 * 1024;
export const CLIENT_SELFIE_MAX_BYTES = 5 * 1024 * 1024;

export interface PreliminaryValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  widthPx: number | null;
  heightPx: number | null;
  orientation: 'landscape' | 'portrait' | 'square' | null;
  blurHint: 'ok' | 'possible_blur' | 'not_measured';
  glareHint?: 'ok' | 'possible_glare' | 'too_dark' | 'not_measured';
}

export const DOCUMENT_CAMERA_GUIDANCE: Readonly<
  Record<ClientDocumentType, Record<SupportedLang, string[]>>
> = {
  passport_bio: { en: ['Use a clear image of the passport information page.'], si: ['Use a clear passport image.'], ta: ['Use a clear passport image.'] },
  company_registration: { en: ['Use the certificate page with the company name and registration number.'], si: ['Use the company registration certificate.'], ta: ['Use the company registration certificate.'] },
  nic_front: {
    en: [
      'Place the NIC card flat on a plain, dark surface.',
      'Include all four corners inside the frame.',
      'Avoid flash reflections over text or photo.',
      'Capture both front and back sides when required.',
    ],
    si: [
      'ජාතික හැඳුනුම්පත තද පැහැති පැතලි මතුපිටක් මත තබන්න.',
      'කොන් හතරම රාමුව තුළට ඇතුළත් කරන්න.',
      'අකුරු හෝ ඡායාරූපය මත ආලෝක පරාවර්තන වළක්වන්න.',
      'අවශ්‍ය විට ඉදිරිපස සහ පිටුපස දෙපැත්තම ගන්න.',
    ],
    ta: [
      'NIC அட்டையை சமமான கருமையான மேற்பரப்பில் வைக்கவும்.',
      'நான்கு மூலைகளையும் சட்டத்திற்குள் சேர்க்கவும்.',
      'எழுத்து அல்லது புகைப்படத்தின் மீது ஒளி பிரதிபலிப்பைத் தவிர்க்கவும்.',
      'தேவைப்படும்போது முன் மற்றும் பின் இரண்டையும் எடுக்கவும்.',
    ],
  },
  nic_back: {
    en: [
      'Place the back side of your NIC on a flat surface.',
      'Keep the address text sharp and unobstructed.',
      'Avoid shadows across the lower edge.',
    ],
    si: [
      'ජාතික හැඳුනුම්පතේ පිටුපස පැත්ත පැතලි මතුපිටක් මත තබන්න.',
      'ලිපින අකුරු පැහැදිලිව සහ ආවරණය නොවන ලෙස තබන්න.',
      'පහළ කෙළවරට සෙවනැලි වැටීම වළක්වන්න.',
    ],
    ta: [
      'NIC அட்டையின் பின்புறத்தை சமதளத்தில் வைக்கவும்.',
      'முகவரி எழுத்துக்கள் தெளிவாகத் தெரியும் வகையில் வைக்கவும்.',
      'கீழ் விளிம்பில் நிழல்கள் விழுவதைத் தவிர்க்கவும்.',
    ],
  },
  bank_statement: { en: ['Choose the account header page.'], si: ['ගිණුම් විස්තර පිටුව තෝරන්න.'], ta: ['கணக்கு விவரப் பக்கத்தைத் தேர்ந்தெடுக்கவும்.'] },
  bank_passbook: { en: ['Choose the page with the bank, branch and account number.'], si: ['ගිණුම් අංකය ඇති පිටුව තෝරන්න.'], ta: ['கணக்கு எண் உள்ள பக்கத்தைத் தேர்ந்தெடுக்கவும்.'] },
  bank_proof: {
    en: [
      'Capture only the page showing your name, bank, branch, and account number.',
      'Do not crop account holder or bank header details.',
      'You do not need to upload unrelated transaction pages.',
    ],
    si: [
      'ඔබේ නම, බැංකුව, ශාඛාව සහ ගිණුම් අංකය පෙනෙන පිටුව පමණක් ගන්න.',
      'ගිණුම් හිමියාගේ හෝ බැංකු ශීර්ෂ විස්තර කපා නොදමන්න.',
      'අනවශ්‍ය ගනුදෙනු පිටු උඩුගත කිරීමට අවශ්‍ය නැත.',
    ],
    ta: [
      'உங்கள் பெயர், வங்கி, கிளை மற்றும் கணக்கு எண் தெரியும் பக்கத்தை மட்டும் எடுக்கவும்.',
      'கணக்கு வைத்திருப்பவர் அல்லது வங்கித் தலைப்பை வெட்ட வேண்டாம்.',
      'தொடர்பில்லாத பரிவர்த்தனைப் பக்கங்களைப் பதிவேற்றத் தேவையில்லை.',
    ],
  },
  address_proof: {
    en: [
      'Ensure your full name, residential address, and recent issue date are clearly visible.',
      'Avoid folding or covering the issuing authority logo.',
    ],
    si: [
      'ඔබේ සම්පූර්ණ නම, පදිංචි ලිපිනය සහ මෑත දිනය පැහැදිලිව පෙනෙන බව තහවුරු කරන්න.',
      'නිකුත් කළ ආයතනයේ ලාංඡනය නවා හෝ වසා නොදමන්න.',
    ],
    ta: [
      'உங்கள் முழு பெயர், வசிப்பிட முகவரி மற்றும் சமீபத்திய தேதி தெளிவாகத் தெரிவதை உறுதி செய்யவும்.',
      'வழங்கிய நிறுவனத்தின் சின்னத்தை மறைக்க வேண்டாம்.',
    ],
  },
  selfie: {
    en: [
      'Face the camera directly in balanced lighting.',
      'Keep your face centered with no sunglasses or glare.',
    ],
    si: [
      'සමබර ආලෝකයකින් කෙලින්ම කැමරාව දෙස බලන්න.',
      'අව් කණ්ණාඩි හෝ ආලෝක පරාවර්තන නොමැතිව මුහුණ මැද තබන්න.',
    ],
    ta: [
      'சீரான வெளிச்சத்தில் நேராக கேமராவைப் பார்க்கவும்.',
      'கருப்புக் கண்ணாடி இன்றி முகத்தை நடுவில் வைக்கவும்.',
    ],
  },
  tin_evidence: { en: ['Keep the taxpayer name and TIN visible.'], si: ['TIN'], ta: ['TIN'] },
  broker_requested: {
    en: [
      'Capture the full requested document clearly without glare or cropping.',
      'Keep reference numbers and dates readable.',
    ],
    si: [
      'ඉල්ලා සිටි සම්පූර්ණ ලේඛනය පරාවර්තන හෝ කපාදැමීම් නොමැතිව පැහැදිලිව ගන්න.',
      'යොමු අංක සහ දිනයන් කියවිය හැකිව තබන්න.',
    ],
    ta: [
      'கோரப்பட்ட முழு ஆவணத்தையும் பிரதிபலிப்பு இன்றி தெளிவாக எடுக்கவும்.',
      'குறிப்பு எண்கள் மற்றும் தேதிகள் தெளிவாகத் தெரிய வேண்டும்.',
    ],
  },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export async function runClientPreliminaryValidation(
  file: File,
  documentType: ClientDocumentType,
): Promise<PreliminaryValidationResult> {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (file.size === 0) {
    errors.push('File is empty.');
    return { ok: false, errors, warnings, widthPx: null, heightPx: null, orientation: null, blurHint: 'not_measured' };
  }

  const maxBytes = documentType === 'selfie' ? CLIENT_SELFIE_MAX_BYTES : CLIENT_MAX_BYTES;
  if (file.size > maxBytes) {
    errors.push(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
  }

  const lowerName = file.name.toLowerCase();
  const validExt = /\.(jpe?g|png|webp|pdf)$/.test(lowerName);
  const validMime = (CLIENT_ALLOWED_MIMES as readonly string[]).includes(file.type);
  if (!validExt && !validMime) {
    errors.push('Supported formats are JPEG, PNG, WebP, and PDF.');
  } else if (documentType === 'selfie' && file.type === 'application/pdf') {
    errors.push('Selfie verification accepts images only (JPEG, PNG, or WebP).');
  }

  let widthPx: number | null = null;
  let heightPx: number | null = null;
  let orientation: PreliminaryValidationResult['orientation'] = null;
  let blurHint: PreliminaryValidationResult['blurHint'] = 'not_measured';
  let glareHint: NonNullable<PreliminaryValidationResult['glareHint']> = 'not_measured';

  if (file.type.startsWith('image/')) {
    try {
      const objectUrl = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Image preview failed.'));
        el.src = objectUrl;
      });
      URL.revokeObjectURL(objectUrl);

      widthPx = img.naturalWidth;
      heightPx = img.naturalHeight;
      orientation =
        widthPx > heightPx ? 'landscape' : heightPx > widthPx ? 'portrait' : 'square';

      if (Math.min(widthPx, heightPx) < 400 || Math.max(widthPx, heightPx) < 600) {
        warnings.push('Image resolution looks low; retake closer for clearer text.');
      }

      // Lightweight client-side blur hint (never a security boundary)
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 240 / Math.max(widthPx, heightPx));
      const cw = Math.max(16, Math.round(widthPx * scale));
      const ch = Math.max(16, Math.round(heightPx * scale));
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, cw, ch);
        const pixels = ctx.getImageData(0, 0, cw, ch).data;
        const gray = new Float32Array(cw * ch);
        let sumLum = 0;
        let clippedBright = 0;
        for (let i = 0; i < cw * ch; i += 1) {
          const lum = 0.299 * pixels[i * 4] + 0.587 * pixels[i * 4 + 1] + 0.114 * pixels[i * 4 + 2];
          gray[i] = lum;
          sumLum += lum;
          if (lum >= 250) clippedBright += 1;
        }
        const avgLum = cw * ch ? sumLum / (cw * ch) : 128;
        const brightRatio = cw * ch ? clippedBright / (cw * ch) : 0;
        if (avgLum < 52) {
          glareHint = 'too_dark';
          warnings.push('Image looks dark; retake in brighter, even light.');
        } else if (brightRatio > 0.22 && avgLum > 195) {
          glareHint = 'possible_glare';
          warnings.push('Noticeable glare detected; tilt slightly away from flash or ceiling light.');
        } else {
          glareHint = 'ok';
        }
        let sum = 0;
        let sumSq = 0;
        let count = 0;
        for (let y = 1; y < ch - 1; y += 1) {
          for (let x = 1; x < cw - 1; x += 1) {
            const idx = y * cw + x;
            const lap = gray[idx - 1] + gray[idx + 1] + gray[idx - cw] + gray[idx + cw] - 4 * gray[idx];
            sum += lap;
            sumSq += lap * lap;
            count += 1;
          }
        }
        const mean = count ? sum / count : 0;
        const variance = count ? Math.max(0, sumSq / count - mean * mean) : 0;
        blurHint = variance < 30 ? 'possible_blur' : 'ok';
        if (blurHint === 'possible_blur') {
          warnings.push('Photo may appear slightly blurry; hold steady for sharper text.');
        }
      }
    } catch {
      warnings.push('Client preview could not decode image; server validation will check it.');
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    widthPx,
    heightPx,
    orientation,
    blurHint,
    glareHint,
  };
}

// Align camera image metadata with the actual bytes before requesting a signed upload.
export async function normalizeUploadImage(file: File) {
  if (!/\.(jpe?g|png|webp)$/i.test(file.name)) return file;
  const header = String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()));
  const ext = header.startsWith('\xff\xd8\xff') ? 'jpeg'
    : header.startsWith('\x89PNG\r\n\x1a\n') ? 'png'
    : /^RIFF[\s\S]{4}WEBP/.test(header) ? 'webp' : null;
  if (!ext) return file;
  const name = file.name.replace(/\.[^.]+$/, '.' + (ext === 'jpeg' ? 'jpg' : ext));
  return new File([file], name, {type: 'image/' + ext, lastModified: file.lastModified});
}
