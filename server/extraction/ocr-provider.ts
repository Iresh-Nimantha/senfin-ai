import type { OcrPageResult, SupportedOcrLang } from './types';

export interface OcrRecognizeRequest {
  imageBuffer: Buffer;
  pageNumber: number;
  languages: SupportedOcrLang[];
  preprocessingVariant: string;
  preprocessingVersion: string;
  psm?: 'auto' | 'single_block' | 'sparse_text';
  timeoutMs?: number;
  imageWidthPx?: number | null;
  imageHeightPx?: number | null;
}

export interface OcrProvider {
  readonly identifier: string;
  readonly supportedLanguages: readonly SupportedOcrLang[];
  isAvailable(): boolean;
  recognizePage(request: OcrRecognizeRequest): Promise<OcrPageResult>;
  terminateAll(): Promise<void>;
}

export function formatOcrLanguageCode(languages: SupportedOcrLang[]): string {
  const unique = Array.from(new Set(languages)).filter(Boolean);
  if (unique.length === 0) return 'eng';
  return unique.join('+');
}
