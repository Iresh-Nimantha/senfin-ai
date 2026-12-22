import { MAX_PDF_PAGES } from '../documents/types';
import type { PdfTextExtractionSummary, PdfTextItemPosition, PdfTextPageResult } from './types';

interface RawPdfTextItem {
  str?: string;
  transform?: number[];
  width?: number;
  height?: number;
}

interface PdfJsPageLike {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  getTextContent: () => Promise<{ items: RawPdfTextItem[] }>;
}

interface PdfJsDocLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  destroy: () => Promise<void>;
}

const MIN_NATIVE_TEXT_CHARS_PER_PAGE = 25;

/**
 * Groups PDF.js text items into reading-order lines (top-to-bottom descending Y in PDF coordinates,
 * then left-to-right ascending X) while preserving item coordinates and heading hints.
 */
function buildOrderedLines(items: PdfTextItemPosition[]): { lines: string[]; headings: string[] } {
  const valid = items.filter((it) => it.text.trim().length > 0);
  if (valid.length === 0) return { lines: [], headings: [] };

  const avgHeight =
    valid.reduce((sum, item) => sum + (item.height > 0 ? item.height : 10), 0) / valid.length;
  const lineTolerance = Math.max(3, avgHeight * 0.45);

  const sorted = [...valid].sort((a, b) => {
    const dy = b.y - a.y;
    if (Math.abs(dy) > lineTolerance) return dy;
    return a.x - b.x;
  });

  const rows: Array<{ y: number; maxHeight: number; items: PdfTextItemPosition[] }> = [];
  for (const item of sorted) {
    const row = rows.find((r) => Math.abs(r.y - item.y) <= lineTolerance);
    if (row) {
      row.items.push(item);
      if (item.height > row.maxHeight) row.maxHeight = item.height;
    } else {
      rows.push({ y: item.y, maxHeight: item.height, items: [item] });
    }
  }

  const lines: string[] = [];
  const headings: string[] = [];
  for (const row of rows) {
    row.items.sort((a, b) => a.x - b.x);
    const lineText = row.items
      .map((i) => i.text.trim())
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!lineText) continue;
    lines.push(lineText);
    if (row.maxHeight > avgHeight * 1.2 && lineText.length <= 100) {
      headings.push(lineText);
    }
  }

  return { lines, headings };
}

/**
 * Extracts embedded native text from PDFs using pdfjs-dist legacy Node build.
 * Handles multi-page, scanned, mixed native/scanned, password-protected, and corrupted PDFs.
 * Never attempts to bypass document passwords or execute active PDF content.
 */
export async function extractNativePdfText(
  buffer: Buffer,
  options?: { maxPages?: number },
): Promise<PdfTextExtractionSummary> {
  const maxPages = options?.maxPages ?? MAX_PDF_PAGES;
  const warnings: string[] = [];

  const rawLatin1 = buffer.toString('latin1');
  if (/\/EmbeddedFile\b|\/JavaScript\b|\/JS\b|\/Launch\b/i.test(rawLatin1)) {
    warnings.push('Active or embedded PDF content detected; scripts and attachments are ignored.');
  }

  let doc: PdfJsDocLike | null = null;
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: false,
      disableFontFace: true,
      stopAtErrors: true,
      verbosity: 0,
    });

    doc = (await loadingTask.promise) as unknown as PdfJsDocLike;
    const totalPages = doc.numPages;

    if (!Number.isInteger(totalPages) || totalPages <= 0) {
      return {
        pageCount: 0,
        isPasswordProtected: false,
        isCorrupted: true,
        exceedsPageLimit: false,
        mode: 'failed',
        pages: [],
        warnings: [...warnings, 'PDF reported zero readable pages.'],
      };
    }

    if (totalPages > maxPages) {
      return {
        pageCount: totalPages,
        isPasswordProtected: false,
        isCorrupted: false,
        exceedsPageLimit: true,
        mode: 'failed',
        pages: [],
        warnings: [
          ...warnings,
          `PDF has ${totalPages} pages, exceeding the ${maxPages}-page extraction limit.`,
        ],
      };
    }

    const pages: PdfTextPageResult[] = [];
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();

      const items: PdfTextItemPosition[] = textContent.items
        .filter((it): it is RawPdfTextItem & { str: string } => typeof it.str === 'string')
        .map((it) => {
          const tx = Array.isArray(it.transform) ? it.transform : [1, 0, 0, 1, 0, 0];
          const height =
            typeof it.height === 'number' && it.height > 0
              ? it.height
              : Math.abs(Number(tx[3] ?? 10)) || 10;
          return {
            text: it.str,
            x: Math.max(0, Number(tx[4] ?? 0)),
            y: Math.max(0, Number(tx[5] ?? 0)),
            width: Math.max(0, Number(it.width ?? 0)),
            height,
          };
        });

      const { lines, headings } = buildOrderedLines(items);
      const fullText = lines.join('\n').trim();
      const charCount = fullText.replace(/\s+/g, '').length;
      const isScannedLikely = charCount < MIN_NATIVE_TEXT_CHARS_PER_PAGE;
      const pageWarnings: string[] = [];

      if (isScannedLikely) {
        pageWarnings.push(`Page ${pageNumber} contains insufficient native text and requires OCR.`);
      }

      pages.push({
        pageNumber,
        text: fullText,
        charCount,
        lines,
        headings,
        items,
        widthPt: Math.round(viewport.width),
        heightPt: Math.round(viewport.height),
        isScannedLikely,
        warnings: pageWarnings,
      });
    }

    const scannedCount = pages.filter((p) => p.isScannedLikely).length;
    const mode: PdfTextExtractionSummary['mode'] =
      scannedCount === 0
        ? 'native_pdf'
        : scannedCount === pages.length
          ? 'scanned_pdf'
          : 'mixed_pdf';

    if (mode === 'mixed_pdf') {
      warnings.push(
        `Mixed PDF detected: ${pages.length - scannedCount} native-text page(s) and ${scannedCount} scanned page(s) requiring OCR.`,
      );
    } else if (mode === 'scanned_pdf') {
      warnings.push('Scanned PDF detected with minimal native text; OCR is required on all pages.');
    }

    return {
      pageCount: totalPages,
      isPasswordProtected: false,
      isCorrupted: false,
      exceedsPageLimit: false,
      mode,
      pages,
      warnings,
    };
  } catch (error) {
    const err = error as { name?: string; message?: string };
    const isPassword =
      err?.name === 'PasswordException' ||
      String(err?.message || '').toLowerCase().includes('password');
    return {
      pageCount: 0,
      isPasswordProtected: isPassword,
      isCorrupted: !isPassword,
      exceedsPageLimit: false,
      mode: 'failed',
      pages: [],
      warnings: [
        ...warnings,
        isPassword
          ? 'PDF is password-protected. Please upload an unlocked copy.'
          : 'PDF could not be parsed safely and appears malformed or corrupted.',
      ],
    };
  } finally {
    if (doc) {
      try {
        await doc.destroy();
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}
