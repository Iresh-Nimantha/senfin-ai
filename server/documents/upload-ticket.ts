import { createHmac, timingSafeEqual } from 'node:crypto';
import type { UploadIntentRecord } from './types';

// Carry the short-lived upload metadata across function instances without forwarding storage credentials.
export function issueUploadTicket(intent: UploadIntentRecord, secret: string) {
  const { signedUploadUrl, uploadToken, ...record } = intent;
  const payload = Buffer.from(JSON.stringify(record)).toString('base64url');
  const signature = createHmac('sha256', secret).update('upload-v1.' + payload).digest('base64url');
  return payload + '.' + signature;
}

export function readUploadTicket(ticket: string, secret: string, owner: string): UploadIntentRecord | null {
  if (!secret || !ticket || ticket.length > 2500) return null;
  const [payload, signature, extra] = ticket.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = createHmac('sha256', secret).update('upload-v1.' + payload).digest();
  const received = Buffer.from(signature, 'base64url');
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
  try {
    const record = JSON.parse(Buffer.from(payload, 'base64url').toString()) as UploadIntentRecord;
    if (record.ownerUserId !== owner || record.status !== 'issued' || !(Date.parse(record.expiresAt) > Date.now()))
      return null;
    return record;
  } catch { return null; }
}
