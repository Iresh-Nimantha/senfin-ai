import type { VisionExtractionOutput } from './schemas/document-schemas';

export interface VisionExtractRequest {
  imageBuffer: Buffer;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  documentType: string;
  pageNumber: number;
  timeoutMs?: number;
}

export interface VisionExtractResult {
  status: 'ok' | 'disabled_not_approved' | 'unavailable_no_model' | 'failed';
  output: VisionExtractionOutput | null;
  modelIdentifier: string | null;
  promptVersion: string | null;
  durationMs: number;
  errorCode?: string;
  message?: string;
}

export interface VisionExtractionProvider {
  readonly identifier: string;
  extractIndependent(request: VisionExtractRequest): Promise<VisionExtractResult>;
}
