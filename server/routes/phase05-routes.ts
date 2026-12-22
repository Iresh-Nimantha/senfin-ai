import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import {
  buildVerificationStatusForUser,
  requestPhoneVerificationOtp,
  verifyPhoneVerificationOtp,
} from '../auth/phone-verification-service';
import {
  loadCurrentApplicationRowForOwner,
} from '../auth/profile-service';
import { isTrustedMutationOrigin } from '../auth/redirect';
import {
  AuthorizationError,
  getOptionalAuthenticatedUser,
  requireAuthenticatedCaller,
} from '../auth/session';
import { createSupabaseExpressClient } from '../supabase/server-client';

const sendPhoneSchema = z.object({
  phoneNumber: z.string().trim().min(1, 'Mobile number is required.').max(25),
});

const verifyPhoneSchema = z.object({
  phoneNumber: z.string().trim().max(25).optional(),
  otp: z.string().trim().regex(/^\d{4,8}$/, 'Verification code must contain digits only.'),
});

function getIpKey(req: Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
  return fwd || req.socket.remoteAddress || 'unknown';
}

export function registerPhase05Routes(app: Express): void {
  // 1. Read authoritative verification status (guest-safe, zero raw phone leakage)
  app.get('/api/auth/verification-status', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    const user = await getOptionalAuthenticatedUser(supabase);

    let profilePhoneE164: string | null = null;
    let profilePhoneVerifiedAt: string | null = null;
    let hasActiveApplication = false;

    if (supabase && user) {
      const [{ data: profileRow }, activeApp] = await Promise.all([
        supabase
          .from('profiles')
          .select('phone_e164, phone_verified_at')
          .eq('id', user.id)
          .maybeSingle(),
        loadCurrentApplicationRowForOwner(supabase, user.id),
      ]);
      const p = profileRow as { phone_e164?: string | null; phone_verified_at?: string | null } | null;
      profilePhoneE164 = p?.phone_e164 ?? null;
      profilePhoneVerifiedAt = p?.phone_verified_at ?? null;
      hasActiveApplication = Boolean(activeApp);
    }

    res.json({
      verification: buildVerificationStatusForUser({
        authUser: user,
        profilePhoneE164,
        profilePhoneVerifiedAt,
        hasActiveApplication,
      }),
    });
  });

  // 2. Request OTP for initial mobile verification
  const handleSend = (isChangeRequest: boolean) => async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = sendPhoneSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid mobile number.',
        state: 'unverified',
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      if (!supabase) {
        throw new AuthorizationError('Supabase client is not configured.', 503);
      }
      const result = await requestPhoneVerificationOtp({
        client: supabase,
        authUser: caller.user,
        rawPhone: parsed.data.phoneNumber,
        ipKey: getIpKey(req),
        isChangeRequest,
      });
      res.status(result.httpStatus).json(result);
    } catch (error) {
      if (error instanceof AuthorizationError) {
        res.status(error.statusCode).json({
          error: error.message,
          state: error.statusCode === 401 ? 'session_expired' : 'delivery_failed',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to process verification request.', state: 'delivery_failed' });
    }
  };

  app.post('/api/auth/phone/send', handleSend(false));
  app.post('/api/auth/phone/resend', handleSend(false));
  app.post('/api/auth/phone/change', handleSend(true));

  // 3. Verify OTP via Supabase Auth phone_change (preserves existing Google user UUID)
  app.post('/api/auth/phone/verify', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const parsed = verifyPhoneSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid verification code.',
        state: 'invalid_code',
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      if (!supabase) {
        throw new AuthorizationError('Supabase client is not configured.', 503);
      }
      const result = await verifyPhoneVerificationOtp({
        client: supabase,
        authUser: caller.user,
        rawPhone: parsed.data.phoneNumber,
        otpToken: parsed.data.otp,
      });
      res.status(result.httpStatus).json(result);
    } catch (error) {
      if (error instanceof AuthorizationError) {
        res.status(error.statusCode).json({
          error: error.message,
          state: error.statusCode === 401 ? 'session_expired' : 'verification_failed',
        });
        return;
      }
      res.status(500).json({ error: 'Unable to verify code.', state: 'verification_failed' });
    }
  });
}
