import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import type { OcrBlock, OcrLine, OcrPageResult, OcrWord, SupportedOcrLang } from './types';
import { formatOcrLanguageCode, type OcrProvider, type OcrRecognizeRequest } from './ocr-provider';

const require = createRequire(import.meta.url);

interface TessDataPkg {
  code: SupportedOcrLang;
  gzip: boolean;
  langPath: string;
}

const VERIFIED_LANG_DIR = path.join(os.tmpdir(), 'senfin-verified-tessdata-v1');
const MAX_CONCURRENT_WORKERS = 2;
const DEFAULT_RECOGNIZE_TIMEOUT_MS = 45_000;

/**
 * Verifies local traineddata files shipped via versioned @tesseract.js-data/* npm packages
 * and exposes them from a single trusted local directory (zero untrusted runtime CDN fetches).
 */
export function resolveVerifiedLocalTessdataDir(): {
  dir: string | null;
  availableLanguages: SupportedOcrLang[];
  warnings: string[];
} {
  const warnings: string[] = [];
  const availableLanguages: SupportedOcrLang[] = [];
  const candidates: Array<{ code: SupportedOcrLang; pkg: string }> = [
    { code: 'eng', pkg: '@tesseract.js-data/eng' },
    { code: 'sin', pkg: '@tesseract.js-data/sin' },
    { code: 'tam', pkg: '@tesseract.js-data/tam' },
  ];

  try {
    fs.mkdirSync(VERIFIED_LANG_DIR, { recursive: true });
  } catch {
    return {
      dir: null,
      availableLanguages: [],
      warnings: ['Unable to create local verified tessdata directory.'],
    };
  }

  for (const item of candidates) {
    try {
      const meta = require(item.pkg) as TessDataPkg;
      const fileName = `${item.code}.traineddata${meta.gzip ? '.gz' : ''}`;
      const srcFile = path.join(meta.langPath, fileName);
      const dstFile = path.join(VERIFIED_LANG_DIR, fileName);

      if (!fs.existsSync(srcFile)) {
        warnings.push(`Missing traineddata file for ${item.code} inside ${item.pkg}.`);
        continue;
      }
      if (!fs.existsSync(dstFile)) {
        fs.copyFileSync(srcFile, dstFile);
      }
      availableLanguages.push(item.code);
    } catch {
      warnings.push(`OCR language package ${item.pkg} is not installed.`);
    }
  }

  return {
    dir: availableLanguages.length > 0 ? VERIFIED_LANG_DIR : null,
    availableLanguages,
    warnings,
  };
}

function mapPsm(psm?: OcrRecognizeRequest['psm']): PSM {
  if (psm === 'single_block') return PSM.SINGLE_BLOCK;
  if (psm === 'sparse_text') return PSM.SPARSE_TEXT;
  return PSM.AUTO;
}

function toSafeConfidence(val: unknown): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  if (val < 0 || val > 100) return null;
  return Math.round(val * 100) / 100;
}

function toSafeBbox(bbox: { x0?: number; y0?: number; x1?: number; y1?: number } | null | undefined) {
  if (!bbox) return null;
  if (
    typeof bbox.x0 !== 'number' ||
    typeof bbox.y0 !== 'number' ||
    typeof bbox.x1 !== 'number' ||
    typeof bbox.y1 !== 'number'
  ) {
    return null;
  }
  return {
    x0: Math.max(0, Math.round(bbox.x0)),
    y0: Math.max(0, Math.round(bbox.y0)),
    x1: Math.max(0, Math.round(bbox.x1)),
    y1: Math.max(0, Math.round(bbox.y1)),
  };
}

interface PooledWorkerEntry {
  langKey: string;
  worker: Worker;
  busy: boolean;
  lastUsedAt: number;
}

/**
 * Real Tesseract.js v7 OCR provider with:
 * - Trusted offline traineddata loading (eng, sin, tam, and mixed combinations)
 * - Bounded worker pool reuse (max 2 concurrent workers)
 * - Recognition timeout with automatic worker termination and recovery
 * - Full blocks/lines/words/bbox extraction without inventing unavailable values
 */
export class TesseractOcrProvider implements OcrProvider {
  readonly identifier = 'tesseract.js';
  readonly supportedLanguages: readonly SupportedOcrLang[];
  private readonly langDir: string | null;
  private readonly initWarnings: string[];
  private readonly pool: PooledWorkerEntry[] = [];
  private readonly waitQueue: Array<() => void> = [];
  private activeCount = 0;

  constructor() {
    const resolved = resolveVerifiedLocalTessdataDir();
    this.langDir = resolved.dir;
    this.supportedLanguages = resolved.availableLanguages;
    this.initWarnings = resolved.warnings;
  }

  isAvailable(): boolean {
    return Boolean(this.langDir && this.supportedLanguages.length > 0);
  }

  private async acquireSlot(): Promise<void> {
    if (this.activeCount < MAX_CONCURRENT_WORKERS) {
      this.activeCount += 1;
      return;
    }
    await new Promise<void>((resolve) => {
      this.waitQueue.push(resolve);
    });
    this.activeCount += 1;
  }

  private releaseSlot(): void {
    this.activeCount = Math.max(0, this.activeCount - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  private async getOrCreateWorker(langKey: string): Promise<PooledWorkerEntry> {
    if (!this.langDir) {
      throw new Error('Verified local Tesseract traineddata directory is unavailable.');
    }

    const reusable = this.pool.find((w) => w.langKey === langKey && !w.busy);
    if (reusable) {
      reusable.busy = true;
      reusable.lastUsedAt = Date.now();
      return reusable;
    }

    // Evict oldest idle worker if pool already holds 2 entries to bound memory
    if (this.pool.length >= MAX_CONCURRENT_WORKERS) {
      const idleIdx = this.pool.findIndex((w) => !w.busy);
      if (idleIdx >= 0) {
        const [evicted] = this.pool.splice(idleIdx, 1);
        await evicted.worker.terminate().catch(() => {});
      }
    }

    const worker = await createWorker(langKey, OEM.LSTM_ONLY, {
      langPath: this.langDir,
      gzip: true,
      cacheMethod: 'readOnly',
      cachePath: this.langDir,
      logger: () => {
        // Silence noisy per-percent stdout logs and never leak document info
      },
    });

    const entry: PooledWorkerEntry = {
      langKey,
      worker,
      busy: true,
      lastUsedAt: Date.now(),
    };
    this.pool.push(entry);
    return entry;
  }

  private async discardWorker(entry: PooledWorkerEntry): Promise<void> {
    const idx = this.pool.indexOf(entry);
    if (idx >= 0) {
      this.pool.splice(idx, 1);
    }
    await entry.worker.terminate().catch(() => {});
  }

  async recognizePage(request: OcrRecognizeRequest): Promise<OcrPageResult> {
    const startedAt = Date.now();
    const warnings = [...this.initWarnings];
    const requestedLangs = request.languages.filter((l) => this.supportedLanguages.includes(l));

    if (requestedLangs.length === 0) {
      throw Object.assign(
        new Error(`Requested OCR language(s) [${request.languages.join(', ')}] are unavailable.`),
        { code: 'UNSUPPORTED_DOCUMENT' },
      );
    }

    const langKey = formatOcrLanguageCode(requestedLangs);
    const timeoutMs = request.timeoutMs ?? DEFAULT_RECOGNIZE_TIMEOUT_MS;

    await this.acquireSlot();
    let entry: PooledWorkerEntry | null = null;
    let timedOut = false;

    try {
      entry = await this.getOrCreateWorker(langKey);
      await entry.worker.setParameters({
        tessedit_pageseg_mode: mapPsm(request.psm),
        preserve_interword_spaces: '1',
      });

      const resultPromise = entry.worker.recognize(
        request.imageBuffer,
        {},
        { blocks: true, text: true },
      );

      let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          timedOut = true;
          reject(Object.assign(new Error(`OCR recognition timed out after ${timeoutMs}ms.`), { code: 'TIMEOUT' }));
        }, timeoutMs);
      });

      const recognizeResult = await Promise.race([resultPromise, timeoutPromise]);
      if (timeoutHandle) clearTimeout(timeoutHandle);

      const page = recognizeResult.data;
      const blocks: OcrBlock[] = [];
      const allLines: OcrLine[] = [];
      const allWords: OcrWord[] = [];

      if (Array.isArray(page.blocks)) {
        for (const blk of page.blocks) {
          const blockLines: OcrLine[] = [];
          for (const para of blk.paragraphs ?? []) {
            for (const ln of para.lines ?? []) {
              const lineWords: OcrWord[] = (ln.words ?? []).map((w) => ({
                text: w.text,
                confidence: toSafeConfidence(w.confidence),
                bbox: toSafeBbox(w.bbox),
              }));
              allWords.push(...lineWords);
              const lineObj: OcrLine = {
                text: ln.text.trim(),
                confidence: toSafeConfidence(ln.confidence),
                bbox: toSafeBbox(ln.bbox),
                words: lineWords,
              };
              blockLines.push(lineObj);
              allLines.push(lineObj);
            }
          }
          blocks.push({
            text: blk.text.trim(),
            confidence: toSafeConfidence(blk.confidence),
            bbox: toSafeBbox(blk.bbox),
            lines: blockLines,
          });
        }
      } else {
        warnings.push('OCR block coordinates were not returned by the engine for this image.');
      }

      const cleanedText = (page.text || '').trim();
      if (cleanedText.length === 0) {
        warnings.push('No readable text detected by Tesseract OCR on this page.');
      }

      return {
        pageNumber: request.pageNumber,
        text: cleanedText,
        blocks,
        lines: allLines,
        words: allWords,
        reportedConfidence: toSafeConfidence(page.confidence),
        durationMs: Date.now() - startedAt,
        languageConfig: langKey,
        engineIdentifier: this.identifier,
        engineVersion: page.version || 'tesseract.js-7',
        preprocessingVariant: request.preprocessingVariant,
        preprocessingVersion: request.preprocessingVersion,
        imageWidthPx: request.imageWidthPx ?? null,
        imageHeightPx: request.imageHeightPx ?? null,
        warnings,
      };
    } catch (error) {
      if (entry && timedOut) {
        await this.discardWorker(entry);
        entry = null;
      } else if (entry) {
        // Recover from unexpected worker faults by discarding broken worker
        await this.discardWorker(entry);
        entry = null;
      }
      throw error;
    } finally {
      if (entry) {
        entry.busy = false;
        entry.lastUsedAt = Date.now();
      }
      this.releaseSlot();
    }
  }

  async terminateAll(): Promise<void> {
    const entries = [...this.pool];
    this.pool.length = 0;
    await Promise.all(entries.map((e) => e.worker.terminate().catch(() => {})));
  }
}

let sharedProvider: TesseractOcrProvider | null = null;

export function getSharedTesseractProvider(): TesseractOcrProvider {
  if (!sharedProvider) {
    sharedProvider = new TesseractOcrProvider();
  }
  return sharedProvider;
}
