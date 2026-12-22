import crypto from 'node:crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { maskPhoneNumber, normalizePhoneNumber } from '../../src/lib/phone/normalization';
import {
  DEFAULT_OTP_POLICY,
  deriveVerificationLevel,
  type PhoneVerificationState,
  type VerificationStatusPayload,
} from '../../src/lib/phone/state-machine';
import { checkRateLimit } from './rate-limit';

export type VerificationAuditEventType =
  | 'phone_verification_requested'
  | 'phone_otp_delivery_requested'
  | 'phone_verification_failed'
  | 'phone_verification_completed'
  | 'phone_rate_limit_triggered'
  | 'phone_change_requested'
  | 'phone_change_completed'
  | 'phone_profile_sync_failed';

interface PendingPhoneRecord {
  pendingPhoneE164: string;
  maskedPhone: string;
  requestedAtMs: number;
  lastSentAtMs: number;
  expiresAtMs: number;
  failedAttempts: number;
  inFlightVerify: boolean;
  isChangeRequest: boolean;
}

const GLOBAL_PENDING_KEY = '__senfin_pending_phone_verifications__';

function getPendingMap(): Map<string, PendingPhoneRecord> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_PENDING_KEY] instanceof Map)) {
    g[GLOBAL_PENDING_KEY] = new Map<string, PendingPhoneRecord>();
  }
  return g[GLOBAL_PENDING_KEY] as Map<string, PendingPhoneRecord>;
}

function hashPhone(e164: string): string {
  return crypto.createHash('sha256').update(e164, 'utf8').digest('hex').slice(0, 24);
}

export function getOtpPolicy() {
  const envLen = Number(process.env.SUPABASE_PHONE_OTP_LENGTH);
  const envCooldown = Number(process.env.SUPABASE_PHONE_RESEND_COOLDOWN_SECONDS);
  const envExpiry = Number(process.env.SUPABASE_PHONE_OTP_EXPIRY_SECONDS);
  return {
    otpLength: Number.isInteger(envLen) && envLen >= 4 && envLen <= 8 ? envLen : DEFAULT_OTP_POLICY.otpLength,
    resendCooldownSeconds:
      Number.isInteger(envCooldown) && envCooldown >= 30 && envCooldown <= 300
        ? envCooldown
        : DEFAULT_OTP_POLICY.resendCooldownSeconds,
    codeExpirySeconds:
      Number.isInteger(envExpiry) && envExpiry >= 60 && envExpiry <= 900
        ? envExpiry
        : DEFAULT_OTP_POLICY.codeExpirySeconds,
    maxVerifyAttemptsPerWindow: DEFAULT_OTP_POLICY.maxVerifyAttemptsPerWindow,
    maxSendRequestsPerHour: DEFAULT_OTP_POLICY.maxSendRequestsPerHour,
  };
}

/**
 * Records sanitized verification audit events into senfin_audit_events if permitted.
 * NEVER records OTP codes, access tokens, or complete phone numbers.
 */
export async function recordSanitizedVerificationAudit(
  client: SupabaseClient | null,
  actorId: string,
  eventType: VerificationAuditEventType,
  meta: {
    maskedPhone?: string | null;
    reasonCode?: string | null;
    method?: string;
  },
): Promise<void> {
  if (!client) {
    return;
  }
  try {
    await client.from('senfin_audit_events').insert({
      actor_id: actorId,
      event_type: eventType,
      payload: {
        masked_phone: meta.maskedPhone ?? null,
        reason_code: meta.reasonCode ?? null,
        method: meta.method ?? 'supabase_phone_otp',
      },
    });
  } catch {
    // Non-blocking audit write — never leak provider internals or OTPs
  }
}

export function getPendingPhoneForUser(userId: string, nowMs = Date.now()): PendingPhoneRecord | null {
  const map = getPendingMap();
  const entry = map.get(userId);
  if (!entry) {
    return null;
  }
  if (entry.expiresAtMs <= nowMs) {
    map.delete(userId);
    return null;
  }
  return entry;
}

export function buildVerificationStatusForUser(params: {
  authUser: User | null;
  profilePhoneE164: string | null;
  profilePhoneVerifiedAt: string | null;
  hasActiveApplication: boolean;
}): VerificationStatusPayload {
  const policy = getOtpPolicy();
  const isAuthenticated = Boolean(params.authUser);

  if (!isAuthenticated || !params.authUser) {
    return {
      isAuthenticated: false,
      verificationLevel: 0,
      verificationState: 'unverified',
      phoneVerificationRequired: false,
      phoneVerified: false,
      maskedPhoneNumber: null,
      pendingMaskedPhoneNumber: null,
      phoneVerifiedAt: null,
      verificationMethod: null,
      smsProviderConfigured: true, // Checked dynamically during real send attempt
      resendCooldownSeconds: 0,
      otpPolicy: {
        otpLength: policy.otpLength,
        resendCooldownSeconds: policy.resendCooldownSeconds,
        codeExpirySeconds: policy.codeExpirySeconds,
      },
      nextVerificationAction: 'sign_in_google',
      humanAssistedVerificationEnabled: false,
    };
  }

  const verifiedAt =
    params.profilePhoneVerifiedAt && !Number.isNaN(Date.parse(params.profilePhoneVerifiedAt))
      ? params.profilePhoneVerifiedAt
      : params.authUser.phone_confirmed_at && !Number.isNaN(Date.parse(params.authUser.phone_confirmed_at))
        ? params.authUser.phone_confirmed_at
        : null;

  const confirmedPhone = params.profilePhoneE164 || params.authUser.phone || null;
  const phoneVerified = Boolean(verifiedAt && confirmedPhone);
  const pending = getPendingPhoneForUser(params.authUser.id);
  const nowMs = Date.now();
  const remainingCooldown = pending
    ? Math.max(0, Math.ceil((pending.lastSentAtMs + policy.resendCooldownSeconds * 1000 - nowMs) / 1000))
    : 0;

  let state: PhoneVerificationState = 'unverified';
  if (phoneVerified && !pending) {
    state = 'verified';
  } else if (pending) {
    state = 'code_sent';
  }

  return {
    isAuthenticated: true,
    verificationLevel: deriveVerificationLevel({
      isAuthenticated: true,
      phoneVerified,
    }),
    verificationState: state,
    phoneVerificationRequired: !phoneVerified,
    phoneVerified,
    maskedPhoneNumber: confirmedPhone ? maskPhoneNumber(confirmedPhone) : null,
    pendingMaskedPhoneNumber: pending ? pending.maskedPhone : null,
    phoneVerifiedAt: verifiedAt,
    verificationMethod: phoneVerified ? 'supabase_phone_otp' : null,
    smsProviderConfigured: true,
    resendCooldownSeconds: remainingCooldown,
    otpPolicy: {
      otpLength: policy.otpLength,
      resendCooldownSeconds: policy.resendCooldownSeconds,
      codeExpirySeconds: policy.codeExpirySeconds,
    },
    nextVerificationAction: phoneVerified
      ? params.hasActiveApplication
        ? 'proceed_to_onboarding'
        : 'proceed_to_onboarding'
      : 'verify_mobile_number',
    humanAssistedVerificationEnabled: false,
  };
}

function classifySupabaseSmsError(message: string): {
  state: PhoneVerificationState;
  httpStatus: number;
  userMessage: string;
} {
  const lower = message.toLowerCase();
  if (
    lower.includes('already registered') ||
    lower.includes('phone_exists') ||
    lower.includes('already exists') ||
    lower.includes('duplicate')
  ) {
    return {
      state: 'number_conflict',
      httpStatus: 409,
      userMessage:
        'This mobile number cannot be linked right now. If you already registered with another account, contact Senfin support for recovery.',
    };
  }
  if (lower.includes('rate limit') || lower.includes('too many') || lower.includes('over_sms_send')) {
    return {
      state: 'rate_limited',
      httpStatus: 429,
      userMessage: 'Too many verification code requests. Please wait before trying again.',
    };
  }
  if (
    lower.includes('sms provider') ||
    lower.includes('twilio') ||
    lower.includes('not enabled') ||
    lower.includes('unsupported phone provider') ||
    lower.includes('phone logins are disabled')
  ) {
    return {
      state: 'delivery_failed',
      httpStatus: 503,
      userMessage:
        'SMS verification is not enabled in Supabase Auth yet. An administrator must configure the Phone provider and SMS gateway.',
    };
  }
  return {
    state: 'delivery_failed',
    httpStatus: 502,
    userMessage: 'Unable to send a verification code right now. Please try again later.',
  };
}

export interface SendPhoneOtpResult {
  ok: boolean;
  httpStatus: number;
  state: PhoneVerificationState;
  maskedPhone?: string;
  resendCooldownSeconds?: number;
  message?: string;
}

/**
 * Initiates REAL authenticated phone verification via supabase.auth.updateUser({ phone }).
 * Preserves existing Google auth.users.id — NEVER calls signInWithOtp().
 */
export async function requestPhoneVerificationOtp(params: {
  client: SupabaseClient;
  authUser: User;
  rawPhone: string;
  ipKey: string;
  isChangeRequest?: boolean;
}): Promise<SendPhoneOtpResult> {
  const { client, authUser, rawPhone, ipKey, isChangeRequest = false } = params;
  const normalized = normalizePhoneNumber(rawPhone);
  if (!normalized.ok) {
    return {
      ok: false,
      httpStatus: 400,
      state: 'unverified',
      message: normalized.message,
    };
  }

  const current = normalizePhoneNumber(authUser.phone ?? '');
  if (authUser.phone_confirmed_at && Number.isFinite(Date.parse(authUser.phone_confirmed_at)) &&
      current.ok && current.e164 === normalized.e164) {
    getPendingMap().delete(authUser.id);
    return { ok: true, httpStatus: 200, state: 'verified', maskedPhone: current.masked,
      message: 'This mobile number is already verified.' };
  }

  const policy = getOtpPolicy();
  const nowMs = Date.now();
  const existingPending = getPendingPhoneForUser(authUser.id, nowMs);

  // Enforce resend cooldown atomically
  if (existingPending && existingPending.pendingPhoneE164 === normalized.e164) {
    const elapsedSec = Math.floor((nowMs - existingPending.lastSentAtMs) / 1000);
    if (elapsedSec < policy.resendCooldownSeconds) {
      const wait = policy.resendCooldownSeconds - elapsedSec;
      return {
        ok: false,
        httpStatus: 429,
        state: 'rate_limited',
        maskedPhone: normalized.masked,
        resendCooldownSeconds: wait,
        message: `Please wait ${wait}s before requesting another verification code.`,
      };
    }
  }

  // Per-user, per-destination-phone (hashed), and per-IP rate limits
  const userRate = checkRateLimit(`otp_send_u:${authUser.id}`, policy.maxSendRequestsPerHour, 3_600_000, nowMs);
  const phoneRate = checkRateLimit(`otp_send_p:${hashPhone(normalized.e164)}`, 4, 3_600_000, nowMs);
  const ipRate = checkRateLimit(`otp_send_ip:${ipKey}`, 12, 3_600_000, nowMs);

  if (!userRate.allowed || !phoneRate.allowed || !ipRate.allowed) {
    await recordSanitizedVerificationAudit(client, authUser.id, 'phone_rate_limit_triggered', {
      maskedPhone: normalized.masked,
      reasonCode: 'otp_send_rate_limit',
    });
    return {
      ok: false,
      httpStatus: 429,
      state: 'rate_limited',
      maskedPhone: normalized.masked,
      resendCooldownSeconds: Math.max(
        userRate.retryAfterSeconds,
        phoneRate.retryAfterSeconds,
        ipRate.retryAfterSeconds,
      ),
      message: 'OTP request limit reached. Please try again later.',
    };
  }

  await recordSanitizedVerificationAudit(
    client,
    authUser.id,
    isChangeRequest ? 'phone_change_requested' : 'phone_verification_requested',
    { maskedPhone: normalized.masked },
  );

  try {
    // CRITICAL: use authenticated phone_change flow — never signInWithOtp
    const { error } = await client.auth.updateUser({
      phone: normalized.e164,
    });

    if (error) {
      const classified = classifySupabaseSmsError(error.message || '');
      await recordSanitizedVerificationAudit(client, authUser.id, 'phone_verification_failed', {
        maskedPhone: normalized.masked,
        reasonCode: classified.state,
      });
      return {
        ok: false,
        httpStatus: classified.httpStatus,
        state: classified.state,
        maskedPhone: normalized.masked,
        message: classified.userMessage,
      };
    }

    getPendingMap().set(authUser.id, {
      pendingPhoneE164: normalized.e164,
      maskedPhone: normalized.masked,
      requestedAtMs: nowMs,
      lastSentAtMs: nowMs,
      expiresAtMs: nowMs + policy.codeExpirySeconds * 1000,
      failedAttempts: 0,
      inFlightVerify: false,
      isChangeRequest,
    });

    await recordSanitizedVerificationAudit(client, authUser.id, 'phone_otp_delivery_requested', {
      maskedPhone: normalized.masked,
    });

    return {
      ok: true,
      httpStatus: 200,
      state: 'code_sent',
      maskedPhone: normalized.masked,
      resendCooldownSeconds: policy.resendCooldownSeconds,
      message: `Verification code sent to ${normalized.masked}.`,
    };
  } catch {
    await recordSanitizedVerificationAudit(client, authUser.id, 'phone_verification_failed', {
      maskedPhone: normalized.masked,
      reasonCode: 'network_error',
    });
    return {
      ok: false,
      httpStatus: 502,
      state: 'delivery_failed',
      maskedPhone: normalized.masked,
      message: 'Unable to reach Supabase SMS verification service.',
    };
  }
}

export interface VerifyPhoneOtpResult {
  ok: boolean;
  httpStatus: number;
  state: PhoneVerificationState;
  maskedPhone?: string;
  verifiedAt?: string | null;
  profileSyncStatus?: 'synced' | 'pending_reconciliation';
  message?: string;
}

/**
 * Verifies an OTP via supabase.auth.verifyOtp({ type: 'phone_change' }), confirms
 * UUID continuity, and idempotently synchronizes profiles.phone_e164 & phone_verified_at.
 */
export async function verifyPhoneVerificationOtp(params: {
  client: SupabaseClient;
  authUser: User;
  rawPhone?: string;
  otpToken: string;
}): Promise<VerifyPhoneOtpResult> {
  const { client, authUser, otpToken } = params;
  const policy = getOtpPolicy();
  const cleanToken = otpToken.trim();

  if (!/^\d{4,8}$/.test(cleanToken) || cleanToken.length !== policy.otpLength) {
    return {
      ok: false,
      httpStatus: 400,
      state: 'invalid_code',
      message: `Enter the ${policy.otpLength}-digit verification code.`,
    };
  }

  const pending = getPendingPhoneForUser(authUser.id);
  const candidatePhone = params.rawPhone ? normalizePhoneNumber(params.rawPhone) : null;
  const targetE164 = pending?.pendingPhoneE164 ?? (candidatePhone?.ok ? candidatePhone.e164 : null);

  if (!targetE164) {
    return {
      ok: false,
      httpStatus: 400,
      state: 'expired_code',
      message: 'No active verification code found or the code has expired. Please request a new code.',
    };
  }

  const masked = maskPhoneNumber(targetE164);

  // Brute-force lockout & concurrent verification mutex
  if (pending?.inFlightVerify) {
    return {
      ok: false,
      httpStatus: 409,
      state: 'verifying',
      maskedPhone: masked,
      message: 'Verification is already in progress. Please wait.',
    };
  }

  if (pending && pending.failedAttempts >= policy.maxVerifyAttemptsPerWindow) {
    return {
      ok: false,
      httpStatus: 429,
      state: 'rate_limited',
      maskedPhone: masked,
      message: 'Too many incorrect attempts. Please request a new verification code.',
    };
  }

  const attemptRate = checkRateLimit(`otp_verify_u:${authUser.id}`, 10, 600_000);
  if (!attemptRate.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      state: 'rate_limited',
      maskedPhone: masked,
      message: 'Too many verification attempts. Please wait before retrying.',
    };
  }

  if (pending) {
    pending.inFlightVerify = true;
  }

  try {
    const { data, error } = await client.auth.verifyOtp({
      phone: targetE164,
      token: cleanToken,
      type: 'phone_change',
    });

    if (error || !data.user) {
      if (pending) {
        pending.failedAttempts += 1;
      }
      const lower = (error?.message || '').toLowerCase();
      const isExpired = error?.code === 'otp_expired' || lower.includes('expired');
      const nextState: PhoneVerificationState = isExpired ? 'expired_code' : 'invalid_code';
      await recordSanitizedVerificationAudit(client, authUser.id, 'phone_verification_failed', {
        maskedPhone: masked,
        reasonCode: nextState,
      });
      return {
        ok: false,
        httpStatus: 400,
        state: nextState,
        maskedPhone: masked,
        message: isExpired
          ? 'This code is invalid or expired. Check the number and request another code.'
          : 'Incorrect verification code. Please check and try again.',
      };
    }

    // Re-fetch authoritative user from Supabase Auth and guarantee UUID continuity
    const { data: freshData, error: freshErr } = await client.auth.getUser();
    const verifiedUser = freshErr || !freshData.user ? data.user : freshData.user;
    if (verifiedUser.id !== authUser.id) {
      await recordSanitizedVerificationAudit(client, authUser.id, 'phone_verification_failed', {
        maskedPhone: masked,
        reasonCode: 'uuid_mismatch',
      });
      return {
        ok: false,
        httpStatus: 409,
        state: 'verification_failed',
        maskedPhone: masked,
        message: 'Account identity mismatch detected. Verification halted for security.',
      };
    }

    const confirmedAt = verifiedUser.phone_confirmed_at;
    const confirmedPhone = normalizePhoneNumber(verifiedUser.phone ?? '');
    if (!confirmedAt || !confirmedPhone.ok || confirmedPhone.e164 !== targetE164) {
      return {
        ok: false,
        httpStatus: 409,
        state: 'verification_failed',
        maskedPhone: masked,
        message: 'The requested number is not confirmed yet. Please request a new code.',
      };
    }
    const verifiedE164 = confirmedPhone.e164;

    // Idempotently synchronize profiles.phone_e164 & phone_verified_at (never trusts client timestamp)
    let profileSyncStatus: 'synced' | 'pending_reconciliation' = 'synced';
    const { error: syncError } = await client
      .from('profiles')
      .update({
        phone_e164: verifiedE164,
        phone_verified_at: confirmedAt,
      })
      .eq('id', authUser.id);

    if (syncError) {
      profileSyncStatus = 'pending_reconciliation';
      await recordSanitizedVerificationAudit(client, authUser.id, 'phone_profile_sync_failed', {
        maskedPhone: maskPhoneNumber(verifiedE164),
        reasonCode: 'profile_update_error',
      });
    }

    getPendingMap().delete(authUser.id);

    await recordSanitizedVerificationAudit(
      client,
      authUser.id,
      pending?.isChangeRequest ? 'phone_change_completed' : 'phone_verification_completed',
      { maskedPhone: maskPhoneNumber(verifiedE164) },
    );

    return {
      ok: true,
      httpStatus: 200,
      state: 'verified',
      maskedPhone: maskPhoneNumber(verifiedE164),
      verifiedAt: confirmedAt,
      profileSyncStatus,
      message: 'Mobile number verified successfully.',
    };
  } catch {
    return {
      ok: false,
      httpStatus: 502,
      state: 'verification_failed',
      maskedPhone: masked,
      message: 'Unable to complete verification right now. Please try again.',
    };
  } finally {
    if (pending) {
      pending.inFlightVerify = false;
    }
  }
}
