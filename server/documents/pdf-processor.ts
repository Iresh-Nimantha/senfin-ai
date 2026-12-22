import { MAX_PDF_PAGES, type PdfInspectionSummary } from './types';

interface PdfJsPageLike {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  getTextContent: () => Promise<{ items: Array<{ str?: string }> }>;
}

interface PdfJsDocLike {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageLike>;
  destroy: () => Promise<void>;
}

/**
 * Safely inspects a PDF buffer using pdfjs-dist legacy Node build.
 * - Never executes scripts or embedded attachments.
 * - Never attempts to bypass password protection.
 * - Enforces configurable page limits and returns Phase 11 extraction boundary signals.
 */
export async function inspectPdfDocument(
  buffer: Buffer,
  options?: { maxPages?: number },
): Promise<PdfInspectionSummary> {
  const maxPages = options?.maxPages ?? MAX_PDF_PAGES;
  const warnings: string[] = [];

  const rawLatin1 = buffer.toString('latin1');
  const hasEmbeddedActiveContentWarning = /\/EmbeddedFile\b|\/JavaScript\b|\/JS\b|\/Launch\b/i.test(
    rawLatin1,
  );
  if (hasEmbeddedActiveContentWarning) {
    warnings.push('Active or embedded PDF content detected; attachments and scripts are disabled.');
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
        hasNativeText: false,
        nativeTextCharCount: 0,
        isScannedLikely: false,
        isPasswordProtected: false,
        isCorrupted: true,
        hasEmbeddedActiveContentWarning,
        pagesSummary: [],
        warnings: [...warnings, 'PDF reported zero readable pages.'],
      };
    }

    if (totalPages > maxPages) {
      warnings.push(`PDF has ${totalPages} pages, exceeding the ${maxPages}-page processing limit.`);
      return {
        pageCount: totalPages,
        hasNativeText: false,
        nativeTextCharCount: 0,
        isScannedLikely: false,
        isPasswordProtected: false,
        isCorrupted: false,
        hasEmbeddedActiveContentWarning,
        pagesSummary: [],
        warnings,
      };
    }

    let nativeTextCharCount = 0;
    const pagesSummary: PdfInspectionSummary['pagesSummary'] = [];
    const pagesToInspect = Math.min(totalPages, maxPages);

    for (let pageNumber = 1; pageNumber <= pagesToInspect; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 1 });
      const textContent = await page.getTextContent();
      const pageText = textContent.items
        .map((item) => (typeof item.str === 'string' ? item.str : ''))
        .join('')
        .trim();
      const textCharCount = pageText.length;
      nativeTextCharCount += textCharCount;
      pagesSummary.push({
        pageNumber,
        widthPt: Math.round(viewport.width),
        heightPt: Math.round(viewport.height),
        textCharCount,
        isScannedLikely: textCharCount < 25,
      });
    }

    const hasNativeText = nativeTextCharCount >= 25;
    const isScannedLikely = pagesSummary.every((p) => p.isScannedLikely);

    if (isScannedLikely) {
      warnings.push('PDF appears to contain scanned images with minimal native text; OCR will be required in Phase 11.');
    }

    return {
      pageCount: totalPages,
      hasNativeText,
      nativeTextCharCount,
      isScannedLikely,
      isPasswordProtected: false,
      isCorrupted: false,
      hasEmbeddedActiveContentWarning,
      pagesSummary,
      warnings,
    };
  } catch (error) {
    const err = error as { name?: string; message?: string };
    const message = String(err?.message || '').toLowerCase();
    const isPassword = err?.name === 'PasswordException' || message.includes('password');
    return {
      pageCount: 0,
      hasNativeText: false,
      nativeTextCharCount: 0,
      isScannedLikely: false,
      isPasswordProtected: isPassword,
      isCorrupted: !isPassword,
      hasEmbeddedActiveContentWarning,
      pagesSummary: [],
      warnings: [
        ...warnings,
        isPassword
          ? 'PDF is password-protected. Please upload an unlocked copy without removing security safeguards.'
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
