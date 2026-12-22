import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  buildServerStoragePath,
  detectFileSignature,
  findApplicationDuplicateByChecksum,
  validateDocumentBuffer,
} from '../server/documents/file-validator';
import { assessImageQuality, assessPdfQuality } from '../server/documents/quality-assessor';
import {
  classifyDocumentLocally,
  classifyWithGroqVisionIfApproved,
} from '../server/documents/classifier';
import { generateImageDerivatives } from '../server/documents/preprocessor';
import { inspectPdfDocument } from '../server/documents/pdf-processor';
import {
  buildExtractionJobIdempotencyKey,
  canApplicantDeleteDocument,
  canTransitionDocumentLifecycle,
  mapLifecycleToDbStatus,
  resolveLifecycleAfterInspection,
} from '../server/documents/lifecycle';
import {
  signDocumentJobPayload,
  verifyDocumentJobSignature,
} from '../server/documents/job-signer';
import { AGENT_TOOL_CATALOG } from '../server/agent/tools/definitions';

const USER_A = '11111111-1111-4111-8111-111111111111';
const APP_A = '22222222-2222-4222-8222-222222222222';
const APP_B = '33333333-3333-4333-8333-333333333333';
const DOC_1 = '44444444-4444-4444-8444-444444444444';

async function makeSharpCardImage(): Promise<Buffer> {
  // High-contrast synthetic NIC-shaped card with crisp frame, photo placeholder & text bars
  const svg = `<svg width="1000" height="630" xmlns="http://www.w3.org/2000/svg">
    <rect width="1000" height="630" fill="#b8c2cc"/>
    <rect x="60" y="60" width="880" height="510" rx="18" fill="#e6ecf0" stroke="#1b4332" stroke-width="6"/>
    <rect x="100" y="120" width="220" height="270" fill="#343a40"/>
    <rect x="370" y="130" width="480" height="36" fill="#111111"/>
    <rect x="370" y="200" width="420" height="28" fill="#212529"/>
    <rect x="370" y="260" width="380" height="28" fill="#212529"/>
    <rect x="370" y="320" width="450" height="28" fill="#212529"/>
    <rect x="100" y="440" width="760" height="40" fill="#0d6efd"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 92 }).toBuffer();
}

async function makeBlurrySolidImage(): Promise<Buffer> {
  return sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 120, g: 120, b: 120 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
}

async function makeDarkImage(): Promise<Buffer> {
  return sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 10, g: 10, b: 10 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
}

function makeMinimalValidPdf(text: string): Buffer {
  const content = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${content.length} >> stream
${content}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000338 00000 n 
trailer << /Size 6 /Root 1 0 R >>
startxref
408
%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

test('File signature detector blocks executables, archives, and SVG/HTML scripts', () => {
  assert.equal(detectFileSignature(Buffer.from('MZ\x90\x00\x03')).detectedMime, null);
  assert.equal(detectFileSignature(Buffer.from('PK\x03\x04\x14\x00')).detectedMime, null);
  assert.equal(detectFileSignature(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).detectedMime, null);
  assert.equal(detectFileSignature(Buffer.from('<html><script>alert(1)</script></html>')).detectedMime, null);
});

test('Server validation rejects MIME spoofing and corrupted images', async () => {
  const pngBuf = await sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 240, g: 240, b: 240 } },
  })
    .png()
    .toBuffer();

  const spoofed = await validateDocumentBuffer({
    buffer: pngBuf,
    declaredMimeType: 'image/jpeg',
    originalFilename: 'fake-nic.jpg',
    documentType: 'nic_front',
  });
  assert.equal(spoofed.ok, false);
  assert.ok(spoofed.errors.some((e) => e.includes('does not match actual file signature')));

  const corrupt = await validateDocumentBuffer({
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]),
    declaredMimeType: 'image/jpeg',
    originalFilename: 'corrupt.jpg',
    documentType: 'nic_front',
  });
  assert.equal(corrupt.ok, false);
  assert.ok(corrupt.errors.length > 0);

  const validJpg = await makeSharpCardImage();
  const ok = await validateDocumentBuffer({
    buffer: validJpg,
    declaredMimeType: 'image/jpeg',
    originalFilename: 'nic_front.jpg',
    documentType: 'nic_front',
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.detectedMime, 'image/jpeg');
  assert.equal(ok.widthPx, 1000);
  assert.equal(ok.heightPx, 630);
});

test('Server storage path enforces UUID segments and contains zero PII', () => {
  const path = buildServerStoragePath({
    userId: USER_A,
    applicationId: APP_A,
    documentId: DOC_1,
    extension: 'jpg',
  });
  assert.equal(path, `applicants/${USER_A}/applications/${APP_A}/${DOC_1}/original.jpg`);
  assert.throws(() =>
    buildServerStoragePath({
      userId: '../admin',
      applicationId: APP_A,
      documentId: DOC_1,
      extension: 'jpg',
    }),
  );
});

test('Application-scoped duplicate detection never leaks cross-applicant duplicates', () => {
  const hash = crypto.createHash('sha256').update('sample').digest('hex');
  const docs = [
    { id: DOC_1, applicationId: APP_B, documentType: 'nic_front' as const, checksumSha256: hash, isActive: true },
  ];
  const crossCheck = findApplicationDuplicateByChecksum({
    checksumSha256: hash,
    applicationDocuments: docs,
    targetApplicationId: APP_A,
  });
  assert.equal(crossCheck.isDuplicate, false);

  const sameApp = findApplicationDuplicateByChecksum({
    checksumSha256: hash,
    applicationDocuments: docs,
    targetApplicationId: APP_B,
  });
  assert.equal(sameApp.isDuplicate, true);
  assert.equal(sameApp.matchingDocumentId, DOC_1);
});

test('Sharp quality assessment distinguishes crisp cards from blurry/dark captures', async () => {
  const crisp = await assessImageQuality({
    documentId: DOC_1,
    buffer: await makeSharpCardImage(),
    documentType: 'nic_front',
    exifOrientation: 1,
  });
  assert.equal(crisp.overallStatus, 'acceptable');
  assert.equal(crisp.requiresReplacement, false);
  assert.ok((crisp.measuredIndicators.sharpnessLaplacianVariance ?? 0) > 100);

  const blurry = await assessImageQuality({
    documentId: DOC_1,
    buffer: await makeBlurrySolidImage(),
    documentType: 'nic_front',
    exifOrientation: 1,
  });
  assert.ok(blurry.detectedIssues.includes('blur_detected'));
  assert.equal(blurry.requiresReplacement, true);
  assert.equal(blurry.recommendedActions.some((a) => a.si.length > 0 && a.ta.length > 0), true);

  const dark = await assessImageQuality({
    documentId: DOC_1,
    buffer: await makeDarkImage(),
    documentType: 'nic_front',
    exifOrientation: 1,
  });
  assert.ok(dark.detectedIssues.includes('underexposed'));
  assert.equal(dark.requiresReplacement, true);
});

test('PDF validation rejects active JavaScript and inspects valid PDF native text', async () => {
  const maliciousPdf = Buffer.from('%PDF-1.4\n1 0 obj << /JavaScript (app.alert(1)) >> endobj\n%%EOF', 'latin1');
  const rejected = await validateDocumentBuffer({
    buffer: maliciousPdf,
    declaredMimeType: 'application/pdf',
    originalFilename: 'evil.pdf',
    documentType: 'bank_proof',
  });
  assert.equal(rejected.ok, false);
  assert.ok(rejected.errors.some((e) => e.includes('JavaScript')));

  const cleanPdf = makeMinimalValidPdf('Senfin Securities Bank Account Confirmation Statement 2026');
  const inspected = await inspectPdfDocument(cleanPdf);
  assert.equal(inspected.isCorrupted, false);
  assert.equal(inspected.isPasswordProtected, false);
  assert.equal(inspected.pageCount, 1);
  assert.equal(inspected.hasNativeText, true);

  const pdfQuality = assessPdfQuality({ documentId: DOC_1, pdf: inspected });
  assert.equal(pdfQuality.overallStatus, 'acceptable');
});

test('Non-destructive Sharp preprocessing emits 3 derivatives with metadata stripped', async () => {
  const source = await makeSharpCardImage();
  const bundles = await generateImageDerivatives({
    sourceBuffer: source,
    userId: USER_A,
    applicationId: APP_A,
    documentId: DOC_1,
  });
  assert.equal(bundles.length, 3);
  assert.deepEqual(
    bundles.map((b) => b.metadata.kind),
    ['orientation_corrected', 'grayscale_enhanced', 'thumbnail'],
  );
  const thumbMeta = await sharp(bundles[2].buffer).metadata();
  assert.ok((thumbMeta.width ?? 0) <= 420);
  assert.equal(thumbMeta.exif, undefined);
});

test('Local classifier handles bank ambiguity, type mismatch, and unapproved future types', async () => {
  const quality = await assessImageQuality({
    documentId: DOC_1,
    buffer: await makeSharpCardImage(),
    documentType: 'nic_front',
    exifOrientation: 1,
  });

  const bank = classifyDocumentLocally({
    selectedDocumentType: 'bank_proof',
    originalFilename: 'scan001.jpg',
    mimeType: 'image/jpeg',
    quality,
  });
  assert.equal(bank.classificationStatus, 'ambiguous');
  assert.equal(bank.requiresUserConfirmation, true);

  const mismatch = classifyDocumentLocally({
    selectedDocumentType: 'nic_front',
    originalFilename: 'bank_statement_oct.jpg',
    mimeType: 'image/jpeg',
    quality,
  });
  assert.equal(mismatch.classificationStatus, 'mismatch');
  assert.equal(mismatch.requiresUserConfirmation, true);

  const tin = classifyDocumentLocally({
    selectedDocumentType: 'broker_requested',
    originalFilename: 'tin_certificate.pdf',
    mimeType: 'application/pdf',
    quality: null,
  });
  assert.equal(tin.candidateDocumentType, 'tin_proof');
  assert.equal(tin.mappedDbDocumentType, null);
  assert.equal(tin.requiresUserConfirmation, true);

  const visionBlocked = await classifyWithGroqVisionIfApproved({
    groqVisionApproved: false,
    groqApiKey: 'test-key',
    groqVisionModel: 'vision-model',
    selectedDocumentType: 'nic_front',
  });
  assert.equal(visionBlocked.usedVision, false);
});

test('Document lifecycle mapping, retention guards, and HMAC job replay protection work', () => {
  assert.equal(mapLifecycleToDbStatus('needs_confirmation'), 'needs_review');
  assert.equal(mapLifecycleToDbStatus('needs_replacement'), 'rejected');
  assert.equal(mapLifecycleToDbStatus('ready_for_extraction'), 'queued');
  assert.equal(canTransitionDocumentLifecycle('superseded', 'ready_for_extraction'), false);
  assert.equal(
    resolveLifecycleAfterInspection({
      qualityStatus: 'acceptable',
      requiresReplacement: false,
      requiresConfirmation: true,
    }),
    'needs_confirmation',
  );

  const key1 = buildExtractionJobIdempotencyKey({
    applicationId: APP_A,
    documentId: DOC_1,
    documentVersion: 1,
    checksumSha256: 'abcdef1234567890abcdef1234567890',
  });
  assert.equal(key1, `extract:${APP_A}:${DOC_1}:v1:abcdef1234567890`);

  assert.equal(
    canApplicantDeleteDocument({
      applicationEditable: false,
      lifecycleState: 'uploaded',
      hasExtractionResult: false,
    }).allowed,
    false,
  );
  assert.equal(
    canApplicantDeleteDocument({
      applicationEditable: true,
      lifecycleState: 'processed',
      hasExtractionResult: true,
    }).allowed,
    false,
  );

  const payload = {
    jobId: '55555555-5555-4555-8555-555555555555',
    documentId: DOC_1,
    applicationId: APP_A,
    nonce: 'unique-nonce-value-0001',
    issuedAt: Date.now(),
    attempt: 1,
  };
  const sig = signDocumentJobPayload(payload);
  assert.equal(verifyDocumentJobSignature({ payload, signatureHex: sig }).ok, true);
  // Replay must be rejected
  assert.equal(verifyDocumentJobSignature({ payload, signatureHex: sig }).ok, false);
  // Tampered payload rejected
  assert.equal(
    verifyDocumentJobSignature({
      payload: { ...payload, nonce: 'unique-nonce-value-0002', attempt: 2 },
      signatureHex: sig,
    }).ok,
    false,
  );
});

test('Agent tool catalog includes all 11 required Phase 10 document tools', () => {
  const names = new Set(AGENT_TOOL_CATALOG.map((t) => t.name));
  const required = [
    'get_required_documents',
    'get_uploaded_documents',
    'get_missing_documents',
    'get_document_status',
    'get_document_quality',
    'get_document_classification',
    'get_document_processing_status',
    'prepare_document_upload',
    'prepare_document_replacement',
    'prepare_document_classification_confirmation',
    'prepare_document_retry',
  ];
  for (const name of required) {
    assert.ok(names.has(name), `Missing expected tool: ${name}`);
  }
});
