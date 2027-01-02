import { fusePage, type EvidenceRef } from './fusion';
import {applicantText,extractionKeys,universalFields} from './universal';
import {normalizeField} from '../onboarding/application-tools';
import { applicationDate } from '../onboarding/dates';
import { bankHeader, recognizedLabels } from './observed-fields';
import { pdfRows } from './pdf-rows';
import type { Worker } from 'tesseract.js';
import { runDeterministicTextExtraction } from '../../../server/extraction/local-fields';
import { resolveFieldSpecsForDocument } from '../../../server/extraction/schemas/document-schemas';

export interface Candidate {
  corroboration?: EvidenceRef[];
  value: string;
  original: string;
  source: string;
  documentId?: string;
  alternativeDocumentId?: string;
  page?: number;
  confidence?: number;
  confirmed?: boolean;
  conflict?: string;
  alternativeSource?: string;
  previousSource?: string;
  previousValue?: string;
  supersededEvidence?: boolean;
  alternativePage?: number;
  alternativeOriginal?: string;
  alternativeConfidence?: number;
  updated?: string;
  confirmedAt?: string;
  rejected?: boolean;
}
export type Draft = Record<string, Candidate>;
const keys: Record<string, string> = {
  accountHolderName: 'account_holder_name',
  bankMailingAddress: 'bank_mailing_address',
  bankName: 'bank_name',
  branchName: 'bank_branch',
  accountHolderOrResidentName: 'address_holder',
  postalCode: 'residential_postal_code',
  accountType: 'account_type',
  issueDate: 'nic_issue_date',
  documentDate: 'document_date',
  issuer: 'issuer',
  tinNumber: 'tin_number',
  taxpayerName: 'taxpayer_name',
  passportNumber: 'passport_number',
  expiryDate: 'passport_expiry_date',
};

export function extractPage(type: string, text: string, page: number, confidence?: number): Draft {
  text = applicantText(text);
  const isBank = ['bank_proof', 'bank_statement', 'bank_passbook', 'bank_confirmation'].includes(type);
  if (isBank || /^(?:transaction history|date\s+(?:description|particulars)|opening balance)/im.test(text))
    text = bankHeader(text,page);
  const result = runDeterministicTextExtraction({
    documentType: type,
    pages: [{ pageNumber: page, text }],
  });
  const draft = mapFields(type, result.fields, page, confidence);
  const universal=universalFields(type,text,page,confidence);
  for(const [key,value] of Object.entries(universal)){
    if(key==='nic_number' && !draft.nic_number && (value.conflict || /^(nic_front|nic_back)$/.test(type)))continue;
    if(!draft[key]||value.conflict)draft[key]=value;
  }
  for (const field of recognizedLabels(type, text)) {
    draft[field.key] = {
      original: field.original,
      value: field.value,
      source: type + (confidence === undefined ? ' · PDF' : ' · OCR'),
      page,
      confidence,
    };
  }
  if(type.startsWith('bank_') && draft.account_holder_name && !draft.full_legal_name && /^[A-Za-z]{2,}(?: [A-Za-z]{2,})+$/.test(draft.account_holder_name.value) && !/^(mr|mrs|ms|miss|dr) /i.test(draft.account_holder_name.value)) draft.full_legal_name={...draft.account_holder_name,source:type+' · Holder suggestion'};
  const observedName = draft.legal_name_en ?? draft.legal_name_si ?? draft.legal_name_ta;
  if (
    (draft.legal_name_en || !draft.full_legal_name) &&
    observedName &&
    !/[\d<>]/.test(observedName.value)
  )
    draft.full_legal_name = observedName;
  if (type === 'passport_bio' && !draft.full_legal_name && draft.names_denoted_by_initials && draft.surname) {
    const value = `${draft.names_denoted_by_initials.value} ${draft.surname.value}`;
    draft.full_legal_name = { ...draft.names_denoted_by_initials, value, original: value };
  }
  return draft;
}

function mapFields(type: string, fields: {fieldKey: string; value: unknown}[], page: number, confidence?: number) {
  const specs = resolveFieldSpecsForDocument(type);
  const draft: Draft = {};
  for (const field of fields) {
    if (extractionKeys.has(field.fieldKey)) {
      const value=normalizeField(field.fieldKey,String(field.value??''));
      if(value)draft[field.fieldKey]={original:String(field.value),value,source:type+' · Groq',page,confidence};
      continue;
    }
    const key =
      keys[field.fieldKey] ?? specs.find((s) => s.fieldKey === field.fieldKey)?.registryFieldKey;
    if (!key || !field.value) continue;
    const original = String(field.value);
    let value = original.trim().replace(/\s+/g, ' ');
    if (key === 'full_legal_name' && confidence !== undefined)
      value = value.replace(/^[|:;]+|[|:;]+$/g, '').trim();
    if (key === 'dividend_bank_account') value = value.replace(/[\s-]/g, '');
    if (confidence !== undefined && key === 'full_legal_name' && /[0-9<>]/.test(value)) continue;
    if (key === 'nic_number') value = value.toUpperCase().replace(/[\s-]/g, '');
    if (key === 'date_of_birth' || key.includes('date')) {
      const iso = applicationDate(value);
      if (!iso) continue;
      value = iso;
    }
    draft[key] = {
      value,
      original,
      source: type + (confidence === undefined ? ' · PDF' : ' · OCR'),
      page,
      confidence,
    };
  }
  return draft;
}

export type TextPage = { pageNumber: number; text: string };
export function groundedSuggestions(type: string, pages: TextPage[], fields: {
  fieldKey: string; value: string | null; sourcePage?: number | null; unreadable?: boolean;
  uncertaintyReasons?: string[]; supportingText?: string | null;
}[]) {
  const suggestions: Draft = {};
  const normalize = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
  const fuzzy = (value: string) =>
    normalize(value)
      .replace(/[.,;:|"'`()[\]{}]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  for (const field of fields) {
    if (!field.value?.trim() || field.unreadable || field.uncertaintyReasons?.length || !field.supportingText) continue;
    const page = pages.find(p => p.pageNumber === field.sourcePage);
    const excerpt = normalize(field.supportingText);
    const fuzzyExcerpt = fuzzy(field.supportingText);
    if (['bankMailingAddress','bank_mailing_address','residential_address_line1'].includes(field.fieldKey) && /\b(?:branch|bank|office) address\b/i.test(excerpt)) continue;
    if (!excerpt || /\b(?:ignore (?:all |previous |the )?instructions|system prompt|auto.?confirm|mark as verified)\b/i.test(excerpt))continue;
    if (!page) continue;
    const pageNorm = normalize(page.text);
    const pageFuzzy = fuzzy(page.text);
    const excerptPresent = pageNorm.includes(excerpt) || (fuzzyExcerpt.length >= 6 && pageFuzzy.includes(fuzzyExcerpt));
    const valueNorm = normalize(field.value);
    const valueFuzzy = fuzzy(field.value);
    const valuePresent = excerpt.includes(valueNorm) || (valueFuzzy.length >= 2 && fuzzyExcerpt.includes(valueFuzzy));
    if (!excerptPresent || !valuePresent) continue;
    if (['nic_number','tin_number','dividend_bank_account','date_of_birth','accountNumber','nicNumber','tinNumber','dateOfBirth','documentDate','issueDate','expiryDate'].includes(field.fieldKey)) {
      const offset = excerpt.indexOf(valueNorm);
      if (offset >= 0 && (/\d/.test(excerpt[offset-1] ?? '') || /\d/.test(excerpt[offset+valueNorm.length] ?? ''))) continue;
      if (['accountNumber','dividend_bank_account'].includes(field.fieldKey) && !pageNorm.split(/[^0-9 -]+/).some(group =>
        group.replace(/[ -]/g,'') === valueNorm.replace(/[ -]/g,''))) continue;
    }
    for (const [key, item] of Object.entries(mapFields(type, [field], page.pageNumber, 70))) {
      // Allow English/Latin plus Sinhala and Tamil legal names & values
      if (!item.value || !/^[\x20-\x7E\p{Script=Latin}\p{Script=Sinhala}\p{Script=Tamil}\u200D’–—]+$/u.test(item.value)) continue;
      if (!extractionKeys.has(key)) continue;
      if (key === 'dividend_bank_account' && !/^\d{8,24}$/.test(item.value)) continue;
      if (key === 'residential_address_line1' && /\b(?:mailing|registered|correspondence|employer|office|branch|bank) address\b/i.test(excerpt)) continue;
      if (key === 'registered_address' && type === 'tin_evidence') continue;
      if (key === 'tin_number' && !/\b(?:tin|tax(?:payer)? identification)\b|බදු|வரி/i.test(excerpt)) continue;
      fusePage(suggestions, key, { ...item, source: type + ' · Groq' });
    }
  }
  return suggestions;
}

export function preferEnglishEvidence(fields: Draft, english: Draft) {
  for (const key of ['legal_name_en', 'full_legal_name', 'residential_address_line1', 'residential_city']) {
    const candidate = english[key];
    if (!candidate) continue;
    const isName = key === 'full_legal_name' || key === 'legal_name_en';
    const valid = (value: string) => isName
      ? /^[\p{Script=Latin} .'’\-]+$/u.test(value) && value.trim().split(/\s+/).length >= 2
      : /^[\p{Script=Latin}0-9 .,'’/()\-]+$/u.test(value) && /[a-z]/i.test(value);
    if (!valid(candidate.value)) continue;
    if (!fields[key] || !valid(fields[key].value)) fields[key] = candidate;
  }
}

export interface ScanMetadata {
  avgConfidence: number | null;
  usedThresholdPass: boolean;
  orientationDegrees: number;
  engines: string[];
  rawTextPreview: string;
}

function enhanceCanvasGrayscale(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const len = d.length;
  let min = 255;
  let max = 0;
  // Pass 1: compute luminance percentiles quickly using sampling
  const hist = new Uint32Array(256);
  for (let i = 0; i < len; i += 4) {
    const lum = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
    hist[lum] += 1;
  }
  const totalPixels = len / 4;
  const lowCut = totalPixels * 0.02;
  const highCut = totalPixels * 0.98;
  let acc = 0;
  for (let v = 0; v < 256; v += 1) {
    acc += hist[v];
    if (acc >= lowCut) { min = v; break; }
  }
  acc = 0;
  for (let v = 255; v >= 0; v -= 1) {
    acc += hist[v];
    if (acc >= totalPixels - highCut) { max = v; break; }
  }
  const range = Math.max(24, max - min);
  // Pass 2: contrast-stretched grayscale
  for (let i = 0; i < len; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const stretched = Math.max(0, Math.min(255, ((lum - min) / range) * 255));
    d[i] = stretched;
    d[i + 1] = stretched;
    d[i + 2] = stretched;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

function createThresholdCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d')!;
  ctx.drawImage(source, 0, 0);
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  // Adaptive Otsu-style global threshold
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[d[i]] += 1;
  const total = d.length / 4;
  let sum = 0;
  for (let t = 0; t < 256; t += 1) sum += t * hist[t];
  let sumB = 0;
  let wB = 0;
  let maxVar = 0;
  let threshold = 155;
  for (let t = 0; t < 256; t += 1) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > maxVar) { maxVar = between; threshold = t; }
  }
  for (let i = 0; i < d.length; i += 4) {
    const val = d[i] > threshold ? 255 : 0;
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function rotateCanvas(source: HTMLCanvasElement, degrees: number): HTMLCanvasElement {
  const norm = ((degrees % 360) + 360) % 360;
  if (norm === 0) return source;
  const rotated = document.createElement('canvas');
  const swap = norm === 90 || norm === 270;
  rotated.width = swap ? source.height : source.width;
  rotated.height = swap ? source.width : source.height;
  const ctx = rotated.getContext('2d')!;
  ctx.translate(rotated.width / 2, rotated.height / 2);
  ctx.rotate((norm * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return rotated;
}

export async function scanFile(
  file: File,
  type: string,
  signal: AbortSignal,
  progress: (message: string) => void,
  receive: (draft: Draft) => void,
  collectText?: (page: TextPage) => void,
  onMeta?: (meta: ScanMetadata) => void,
) {
  let usedThresholdPass = false;
  let orientationDegrees = 0;
  const engines = new Set<string>();
  const confSamples: number[] = [];
  let rawTextPreview = '';

  function remember(text: string, pageNumber: number) {
    if (!rawTextPreview && text.trim()) rawTextPreview = text.trim().slice(0, 1200);
    if (!collectText) return;
    const visible = applicantText(bankHeader(text, type.startsWith('bank_') ? pageNumber : 1));
    if (visible.trim()) collectText({pageNumber, text: visible.slice(0, 4000)});
  }
  const signature = Array.from(new Uint8Array(await file.slice(0, 12).arrayBuffer()))
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
  const pdf = signature.startsWith('25504446');
  if (!pdf && !/^(ffd8ff|89504e470d0a1a0a|52494646.{8}57454250)/.test(signature))
    throw Error('Unsupported file');
  let worker: Worker | undefined;
  const stop = () => {
    void worker?.terminate();
  };
  signal.addEventListener('abort', stop);
  async function recognize(canvas: HTMLCanvasElement, page: number) {
    signal.throwIfAborted();
    if (!worker) {
      const { createWorker, OEM } = await import('tesseract.js');
      worker = await createWorker(['eng', 'sin', 'tam'], OEM.LSTM_ONLY, {
        workerPath: '/ocr/worker.min.js',
        corePath: '/ocr/tesseract-core-lstm.wasm.js',
        langPath: '/ocr',
        workerBlobURL: false,
        cacheMethod: 'write', // Cache language models only, never application documents.
        logger: (event) => {
          if (event.status === 'recognizing text')
            progress('Reading page ' + page + ' · ' + Math.round(event.progress * 100) + '%');
        },
        errorHandler: () => progress('Reader failed. Cancel and retry.'),
      });
    }
    engines.add('tesseract_ocr');
    signal.throwIfAborted();
    const read = async (input: HTMLCanvasElement) => {
      signal.throwIfAborted();
      const { data } = await worker!.recognize(input);
      signal.throwIfAborted();
      remember(data.text, page);
      return {
        fields: extractPage(type, data.text, page, data.confidence),
        confidence: data.confidence,
        textLength: data.text.trim().length,
      };
    };
    let best = await read(canvas);
    let activeCanvas = canvas;

    // 4-way orientation check when first pass is empty or very low confidence
    if (Object.keys(best.fields).length === 0 || best.confidence < 45) {
      const angles = canvas.height > canvas.width ? [-90, 90, 180] : [180, -90, 90];
      for (const deg of angles) {
        progress(`Checking orientation (${deg > 0 ? '+' : ''}${deg}°)…`);
        const rotated = rotateCanvas(canvas, deg);
        const attempt = await read(rotated);
        const betterCount = Object.keys(attempt.fields).length > Object.keys(best.fields).length;
        const betterConf =
          Object.keys(attempt.fields).length === Object.keys(best.fields).length &&
          attempt.confidence > best.confidence + 8;
        if (betterCount || betterConf) {
          best = attempt;
          activeCanvas = rotated;
          orientationDegrees = deg;
          if (Object.keys(best.fields).length >= 2 && best.confidence >= 60) break;
        }
      }
    }

    // High-contrast binarized fallback when confidence is still weak or text is sparse
    if (best.confidence < 62 || best.textLength < 30 || Object.keys(best.fields).length === 0) {
      progress('Enhancing contrast and re-reading…');
      const thresh = createThresholdCanvas(activeCanvas);
      const attempt = await read(thresh);
      if (
        Object.keys(attempt.fields).length > Object.keys(best.fields).length ||
        (Object.keys(attempt.fields).length === Object.keys(best.fields).length && attempt.confidence > best.confidence + 4)
      ) {
        best = attempt;
        usedThresholdPass = true;
      }
    }

    const fields = best.fields;
    confSamples.push(best.confidence);

    const needsEnglishPass =
      (type === 'nic_front' && (!fields.full_legal_name || !/^[\p{Script=Latin} .'’\-]+$/u.test(fields.full_legal_name.value))) ||
      (type === 'nic_back' && (!fields.residential_address_line1 || !fields.residential_city)) ||
      (type.startsWith('bank_') && (!fields.dividend_bank_account || !fields.bank_name)) ||
      (type === 'address_proof' && (!fields.residential_address_line1 || !fields.issuer)) ||
      (type === 'tin_evidence' && !fields.tin_number) ||
      (type === 'passport_bio' && (!fields.passport_number || !fields.full_legal_name));

    if (needsEnglishPass) {
      progress('Reading English text and numbers…');
      const { PSM } = await import('tesseract.js');
      await worker.reinitialize('eng');
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
      const english = await read(activeCanvas);
      preferEnglishEvidence(fields, english.fields);
      for (const [k, v] of Object.entries(english.fields)) {
        if (!fields[k]) fields[k] = v;
      }
    }
    receive(fields);
  }
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    if (!pdf) {
      const image = await createImageBitmap(file);
      const scale = Math.min(2, 2400 / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      enhanceCanvasGrayscale(canvas);
      progress('Loading text reader…');
      await recognize(canvas, 1);
      onMeta?.({
        avgConfidence: confSamples.length ? Math.round(confSamples.reduce((a, b) => a + b, 0) / confSamples.length) : null,
        usedThresholdPass,
        orientationDegrees,
        engines: Array.from(engines),
        rawTextPreview,
      });
      return;
    }
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = (
      await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    ).default;
    const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
    try {
      const doc = await task.promise;
      if (doc.numPages > 10) throw Error('Use a PDF with up to ten pages');
      for (let i = 1; i <= doc.numPages; i++) {
        signal.throwIfAborted();
        progress('Reading PDF page ' + i + ' of ' + doc.numPages);
        const page = await doc.getPage(i);
        // Continue across pages, excluding transaction rows from external processing.
        const content = await page.getTextContent();
        const text = pdfRows(content.items);
        if (text.trim()) engines.add('native_pdf');
        remember(text, i);
        const fields = extractPage(type, text, i);
        if (Object.keys(fields).length) receive(fields);
        const mixedPage = text.trim() && Object.keys(fields).length > 0 &&
          ((type === 'nic_front' && (!fields.full_legal_name || !fields.nic_number)) ||
           (type === 'nic_back' && !fields.residential_address_line1) ||
           (type.startsWith('bank_') && !fields.dividend_bank_account));
        // A searchable header does not imply that embedded scans have a text layer.
        const operations = text.trim() && !mixedPage ? await page.getOperatorList() : null;
        const embeddedScan = operations?.fnArray.some(op => op === pdfjs.OPS.paintImageXObject ||
          op === pdfjs.OPS.paintInlineImageXObject);
        if (!Object.keys(fields).length || mixedPage || embeddedScan) {
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: Math.min(3, 2200 / Math.max(base.width, base.height)),
          });
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          await page.render({ canvas, viewport }).promise;
          enhanceCanvasGrayscale(canvas);
          await recognize(canvas, i);
        }
      }
      onMeta?.({
        avgConfidence: confSamples.length ? Math.round(confSamples.reduce((a, b) => a + b, 0) / confSamples.length) : null,
        usedThresholdPass,
        orientationDegrees,
        engines: Array.from(engines),
        rawTextPreview,
      });
    } finally {
      await task.destroy();
    }
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
