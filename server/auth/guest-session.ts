import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import {
  appendSetCookie,
  buildIframeSafeCookieOptions,
  getCookieValue,
  serializeCookie,
} from './cookies';

export const GUEST_COOKIE_NAME = 'senfin_guest_sid';
export const GUEST_MESSAGE_LIMIT = 3;
export const GUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const MAX_GUEST_SESSIONS = 10_000;

export interface GuestStoredMessage {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAtIso: string;
}

interface GuestSessionRecord {
  keyHash: string;
  createdAtMs: number;
  expiresAtMs: number;
  acceptedMessageIds: string[];
  messages: GuestStoredMessage[];
  claimedByUserId: string | null;
  claimedAtIso: string | null;
}

export interface GuestSessionStatus {
  sessionActive: boolean;
  acceptedCount: number;
  remainingMessages: number;
  limit: number;
  limitReached: boolean;
  expiresAtIso: string | null;
}

export type ConsumeGuestSlotResult =
  | { ok: true; duplicate: boolean; status: GuestSessionStatus }
  | { ok: false; code: 'GUEST_LIMIT_REACHED' | 'SESSION_CLAIMED'; status: GuestSessionStatus };

const GLOBAL_STORE_KEY = '__senfin_guest_sessions__';

function getGuestStore(): Map<string, GuestSessionRecord> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_STORE_KEY] instanceof Map)) {
    g[GLOBAL_STORE_KEY] = new Map<string, GuestSessionRecord>();
  }
  return g[GLOBAL_STORE_KEY] as Map<string, GuestSessionRecord>;
}

function hashSessionId(rawId: string): string {
  return crypto.createHash('sha256').update(rawId, 'utf8').digest('hex');
}

function pruneExpiredSessions(store: Map<string, GuestSessionRecord>, nowMs: number): void {
  if (store.size < MAX_GUEST_SESSIONS) {
    return;
  }
  for (const [key, record] of store.entries()) {
    if (record.expiresAtMs <= nowMs) {
      store.delete(key);
    }
  }
  // If still full, evict oldest entries
  while (store.size >= MAX_GUEST_SESSIONS) {
    const oldestKey = store.keys().next().value;
    if (!oldestKey) {
      break;
    }
    store.delete(oldestKey);
  }
}

export function toGuestStatus(record: GuestSessionRecord | null, nowMs = Date.now()): GuestSessionStatus {
  if (!record || record.expiresAtMs <= nowMs) {
    return {
      sessionActive: false,
      acceptedCount: 0,
      remainingMessages: GUEST_MESSAGE_LIMIT,
      limit: GUEST_MESSAGE_LIMIT,
      limitReached: false,
      expiresAtIso: null,
    };
  }
  const acceptedCount = record.acceptedMessageIds.length;
  const remainingMessages = Math.max(0, GUEST_MESSAGE_LIMIT - acceptedCount);
  return {
    sessionActive: true,
    acceptedCount,
    remainingMessages,
    limit: GUEST_MESSAGE_LIMIT,
    limitReached: acceptedCount >= GUEST_MESSAGE_LIMIT,
    expiresAtIso: new Date(record.expiresAtMs).toISOString(),
  };
}

export function createGuestSession(nowMs = Date.now()): { rawId: string; status: GuestSessionStatus } {
  const store = getGuestStore();
  pruneExpiredSessions(store, nowMs);
  const rawId = crypto.randomBytes(32).toString('base64url');
  const keyHash = hashSessionId(rawId);
  const record: GuestSessionRecord = {
    keyHash,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + GUEST_SESSION_TTL_MS,
    acceptedMessageIds: [],
    messages: [],
    claimedByUserId: null,
    claimedAtIso: null,
  };
  store.set(keyHash, record);
  return { rawId, status: toGuestStatus(record, nowMs) };
}

export function readGuestSession(rawId: string | null, nowMs = Date.now()): GuestSessionRecord | null {
  if (!rawId || rawId.length < 16) {
    return null;
  }
  const store = getGuestStore();
  const record = store.get(hashSessionId(rawId));
  if (!record) {
    return null;
  }
  if (record.expiresAtMs <= nowMs) {
    store.delete(record.keyHash);
    return null;
  }
  return record;
}

export function ensureGuestSessionForRequest(
  req: Request,
  res: Response,
): { rawId: string; status: GuestSessionStatus } {
  const existingRaw = getCookieValue(req, GUEST_COOKIE_NAME);
  const existing = readGuestSession(existingRaw);
  if (existing && existingRaw) {
    return { rawId: existingRaw, status: toGuestStatus(existing) };
  }
  const created = createGuestSession();
  const cookieOpts = buildIframeSafeCookieOptions(req, {
    path: '/',
    httpOnly: true,
    maxAge: Math.floor(GUEST_SESSION_TTL_MS / 1000),
  });
  appendSetCookie(res, serializeCookie(GUEST_COOKIE_NAME, created.rawId, cookieOpts));
  return created;
}

export function clearGuestSessionCookie(req: Request, res: Response): void {
  const cookieOpts = buildIframeSafeCookieOptions(req, {
    path: '/',
    httpOnly: true,
    maxAge: 0,
    expires: new Date(0),
  });
  appendSetCookie(res, serializeCookie(GUEST_COOKIE_NAME, '', cookieOpts));
}

/**
 * Atomically reserves one guest user message slot (Node single-threaded critical section).
 * Prevents duplicate double-counting and concurrent bypass past GUEST_MESSAGE_LIMIT (3).
 */
export function consumeGuestMessageSlot(
  rawId: string,
  messageId: string,
  conversationId: string,
  userContent: string,
  nowMs = Date.now(),
): ConsumeGuestSlotResult {
  const record = readGuestSession(rawId, nowMs);
  if (!record) {
    const fresh = createGuestSession(nowMs);
    return consumeGuestMessageSlot(fresh.rawId, messageId, conversationId, userContent, nowMs);
  }

  if (record.claimedByUserId) {
    return {
      ok: false,
      code: 'SESSION_CLAIMED',
      status: toGuestStatus(record, nowMs),
    };
  }

  if (record.acceptedMessageIds.includes(messageId)) {
    return {
      ok: true,
      duplicate: true,
      status: toGuestStatus(record, nowMs),
    };
  }

  if (record.acceptedMessageIds.length >= GUEST_MESSAGE_LIMIT) {
    return {
      ok: false,
      code: 'GUEST_LIMIT_REACHED',
      status: toGuestStatus(record, nowMs),
    };
  }

  record.acceptedMessageIds.push(messageId);
  record.messages.push({
    id: messageId,
    conversationId,
    role: 'user',
    content: userContent,
    createdAtIso: new Date(nowMs).toISOString(),
  });

  return {
    ok: true,
    duplicate: false,
    status: toGuestStatus(record, nowMs),
  };
}

/**
 * Appends an accepted assistant reply to the guest session for later claiming.
 * Does NOT consume a user message slot.
 */
export function recordGuestAssistantMessage(
  rawId: string,
  messageId: string,
  conversationId: string,
  content: string,
  nowMs = Date.now(),
): void {
  const record = readGuestSession(rawId, nowMs);
  if (!record || record.claimedByUserId) {
    return;
  }
  if (record.messages.some((m) => m.id === messageId)) {
    return;
  }
  record.messages.push({
    id: messageId,
    conversationId,
    role: 'assistant',
    content,
    createdAtIso: new Date(nowMs).toISOString(),
  });
}

/**
 * Rolls back a reserved user slot if the downstream AI request failed,
 * ensuring failed/rejected requests never permanently burn the 3-message allowance.
 */
export function rollbackGuestMessageSlot(
  rawId: string,
  messageId: string,
  nowMs = Date.now(),
): GuestSessionStatus {
  const record = readGuestSession(rawId, nowMs);
  if (!record) {
    return toGuestStatus(null, nowMs);
  }
  record.acceptedMessageIds = record.acceptedMessageIds.filter((id) => id !== messageId);
  record.messages = record.messages.filter((m) => m.id !== messageId);
  return toGuestStatus(record, nowMs);
}

export type ClaimGuestSessionResult =
  | {
      ok: true;
      alreadyClaimedByCaller: boolean;
      messages: GuestStoredMessage[];
      claimedAtIso: string;
    }
  | {
      ok: false;
      code: 'SESSION_NOT_FOUND' | 'CLAIMED_BY_ANOTHER_USER';
    };

/**
 * Atomically marks a guest session as claimed by the verified authenticated user UUID.
 * Blocks any second account from claiming the same anonymous session (409).
 */
export function claimGuestSessionForUser(
  rawId: string | null,
  callerUserId: string,
  nowMs = Date.now(),
): ClaimGuestSessionResult {
  const record = readGuestSession(rawId, nowMs);
  if (!record) {
    return { ok: false, code: 'SESSION_NOT_FOUND' };
  }

  if (record.claimedByUserId && record.claimedByUserId !== callerUserId) {
    return { ok: false, code: 'CLAIMED_BY_ANOTHER_USER' };
  }

  const alreadyClaimedByCaller = record.claimedByUserId === callerUserId;
  const claimedAtIso = record.claimedAtIso ?? new Date(nowMs).toISOString();
  record.claimedByUserId = callerUserId;
  record.claimedAtIso = claimedAtIso;

  return {
    ok: true,
    alreadyClaimedByCaller,
    messages: [...record.messages].sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso)),
    claimedAtIso,
  };
}
