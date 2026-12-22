import sharp from 'sharp';

/**
 * Computes Levenshtein character edit distance & Character Error Rate (CER).
 */
export function computeCharacterErrorRate(reference: string, hypothesis: string): number {
  const ref = reference.trim();
  const hyp = hypothesis.trim();
  if (ref.length === 0) return hyp.length === 0 ? 0 : 1;

  const m = ref.length;
  const n = hyp.length;
  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = ref[i - 1] === hyp[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }

  return Math.round((prev[n] / m) * 10000) / 10000;
}

/**
 * Computes Word Error Rate (WER) via token Levenshtein distance.
 */
export function computeWordErrorRate(reference: string, hypothesis: string): number {
  const refWords = reference.trim().split(/\s+/).filter(Boolean);
  const hypWords = hypothesis.trim().split(/\s+/).filter(Boolean);
  if (refWords.length === 0) return hypWords.length === 0 ? 0 : 1;

  const m = refWords.length;
  const n = hypWords.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i += 1) dp[i][0] = i;
  for (let j = 0; j <= n; j += 1) dp[0][j] = j;

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const cost = refWords[i - 1] === hypWords[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }

  return Math.round((dp[m][n] / m) * 10000) / 10000;
}

export function computeFieldEvaluationMetrics(
  cases: Array<{ fieldKey: string; expected: string | null; predicted: string | null }>,
): {
  totalFields: number;
  exactMatchRate: number;
  normalizedMatchRate: number;
  precision: number;
  recall: number;
  unsupportedGenerationRate: number;
} {
  let exact = 0;
  let normMatch = 0;
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let unsupported = 0;

  for (const c of cases) {
    const exp = (c.expected ?? '').trim();
    const pred = (c.predicted ?? '').trim();

    if (exp === pred) exact += 1;
    if (exp.toLowerCase().replace(/\s+/g, ' ') === pred.toLowerCase().replace(/\s+/g, ' ')) {
      normMatch += 1;
    }
    if (exp && pred) {
      if (exp.toLowerCase().replace(/\s+/g, ' ') === pred.toLowerCase().replace(/\s+/g, ' ')) {
        tp += 1;
      } else {
        fp += 1;
        fn += 1;
      }
    } else if (!exp && pred) {
      fp += 1;
      unsupported += 1;
    } else if (exp && !pred) {
      fn += 1;
    }
  }

  const total = cases.length || 1;
  return {
    totalFields: cases.length,
    exactMatchRate: Math.round((exact / total) * 10000) / 10000,
    normalizedMatchRate: Math.round((normMatch / total) * 10000) / 10000,
    precision: tp + fp > 0 ? Math.round((tp / (tp + fp)) * 10000) / 10000 : 1,
    recall: tp + fn > 0 ? Math.round((tp / (tp + fn)) * 10000) / 10000 : 1,
    unsupportedGenerationRate: Math.round((unsupported / total) * 10000) / 10000,
  };
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Renders a synthetic multilingual document PNG using system Noto Sans fonts via Sharp SVG.
 * Uses strictly synthetic test identities unrelated to real applicants.
 */
export async function renderSyntheticDocumentPng(params: {
  lines: string[];
  fontFamily?: string;
  width?: number;
  height?: number;
  fontSize?: number;
  rotateDegrees?: number;
  blurSigma?: number;
  background?: string;
}): Promise<Buffer> {
  const width = params.width ?? 1200;
  const height = params.height ?? 620;
  const fontSize = params.fontSize ?? 32;
  const fontFamily = params.fontFamily ?? 'Noto Sans';
  const bg = params.background ?? '#f4f6f8';
  const lineGap = Math.round(fontSize * 1.65);

  const textElements = params.lines
    .map(
      (line, idx) =>
        `<text x="64" y="${96 + idx * lineGap}" font-family="${escapeXml(fontFamily)}" font-size="${fontSize}" fill="#111827">${escapeXml(line)}</text>`,
    )
    .join('\n');

  const svg = `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
    <rect width="100%" height="100%" fill="${bg}" />
    <rect x="24" y="24" width="${width - 48}" height="${height - 48}" rx="12" fill="#eef2f6" stroke="#cbd5e1" stroke-width="2" />
    ${textElements}
  </svg>`;

  let pipeline = sharp(Buffer.from(svg));
  if (params.blurSigma && params.blurSigma > 0) {
    pipeline = pipeline.blur(params.blurSigma);
  }
  if (params.rotateDegrees && params.rotateDegrees !== 0) {
    pipeline = pipeline.rotate(params.rotateDegrees, { background: bg });
  }
  return pipeline.png().toBuffer();
}

/**
 * Builds a minimal valid PDF buffer containing specified page text lines (or empty scanned pages).
 * Used strictly for automated native/mixed/scanned PDF extraction tests.
 */
export function buildMinimalSyntheticPdf(pages: Array<{ lines: string[] }>): Buffer {
  const objects: string[] = [];
  const addObj = (body: string) => {
    objects.push(body);
    return objects.length;
  };

  const escapePdf = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const fontObjId = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];

  for (const page of pages) {
    const contentLines = page.lines
      .map((ln, idx) => `BT /F1 12 Tf 48 ${740 - idx * 20} Td (${escapePdf(ln)}) Tj ET`)
      .join('\n');
    const streamLen = Buffer.byteLength(contentLines, 'latin1');
    const contentId = addObj(`<< /Length ${streamLen} >>\nstream\n${contentLines}\nendstream`);
    const pageId = addObj(
      `<< /Type /Page /Parent __PAGES_ID__ 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontObjId} 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  const pagesId = addObj(
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`,
  );
  const catalogId = addObj(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  const finalizedObjects = objects.map((obj) => obj.replace(/__PAGES_ID__/g, String(pagesId)));

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (let i = 0; i < finalizedObjects.length; i += 1) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${finalizedObjects[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${finalizedObjects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= finalizedObjects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${finalizedObjects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;

  return Buffer.from(pdf, 'latin1');
}
