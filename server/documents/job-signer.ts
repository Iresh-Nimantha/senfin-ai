import crypto from 'node:crypto';
import type { processDocumentJobSchema } from './schemas';
import type { z } from 'zod';

type ProcessJobPayload = z.infer<typeof processDocumentJobSchema>;

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000; // 5 minutes
const seenNonces = new Map<string, number>();

function getSigningSecret(): string {
  return (process.env.DOCUMENT_JOB_SIGNING_SECRET || '').trim() || EPHEMERAL_FALLBACK_SECRET;
}

function pruneExpiredNonces(nowMs: number): void {
  if (seenNonces.size < 256) {
    return;
  }
  for (const [nonce, expiresAt] of seenNonces.entries()) {
    if (expiresAt <= nowMs) {
      seenNonces.delete(nonce);
    }
  }
}

export function canonicalizeJobPayload(payload: ProcessJobPayload): string {
  return JSON.stringify({
    jobId: payload.jobId,
    documentId: payload.documentId,
    applicationId: payload.applicationId,
    nonce: payload.nonce,
    issuedAt: payload.issuedAt,
    attempt: payload.attempt,
  });
}

export function signDocumentJobPayload(payload: ProcessJobPayload): string {
  const hmac = crypto.createHmac('sha256', getSigningSecret());
  hmac.update(canonicalizeJobPayload(payload));
  return hmac.digest('hex');
}

export function verifyDocumentJobSignature(params: {
  payload: ProcessJobPayload;
  signatureHex: string | undefined;
  nowMs?: number;
}): { ok: true } | { ok: false; reason: string } {
  const nowMs = params.nowMs ?? Date.now();
  if (!params.signatureHex || !/^[a-f0-9]{64}$/i.test(params.signatureHex)) {
    return { ok: false, reason: 'Missing or malformed job signature.' };
  }
  if (Math.abs(nowMs - params.payload.issuedAt) > MAX_CLOCK_SKEW_MS) {
    return { ok: false, reason: 'Job signature has expired or clock skew exceeds limit.' };
  }

  const expected = signDocumentJobPayload(params.payload);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(params.signatureHex, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Invalid job signature.' };
  }

  pruneExpiredNonces(nowMs);
  if (seenNonces.has(params.payload.nonce)) {
    return { ok: false, reason: 'Replayed job request rejected.' };
  }
  seenNonces.set(params.payload.nonce, nowMs + MAX_CLOCK_SKEW_MS);

  return { ok: true };
}

export function computeRetryBackoffMs(attempt: number): number {
  const clamped = Math.max(1, Math.min(5, attempt));
  return Math.min(30_000, 1000 * 2 ** (clamped - 1));
}
