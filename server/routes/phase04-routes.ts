import { createUserConversation } from '../memory/conversation-repository';
import { redactPotentialPii } from '../../src/lib/security/sanitize';
import { createHash } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import {
  claimGuestSessionForUser,
  clearGuestSessionCookie,
  ensureGuestSessionForRequest,
  GUEST_COOKIE_NAME,
  readGuestSession,
  toGuestStatus,
} from '../auth/guest-session';
import { getCookieValue } from '../auth/cookies';
import {
  loadOrInitializeApplicantProfile,
  profileUpdateSchema,
  updateApplicantProfilePreferences,
} from '../auth/profile-service';
import { checkRateLimit } from '../auth/rate-limit';
import {
  getOAuthCallbackUrl,
  isTrustedMutationOrigin,
  validateSafeRedirectPath,
} from '../auth/redirect';
import {
  AuthorizationError,
  getOptionalAuthenticatedUser,
  requireAuthenticatedCaller,
} from '../auth/session';
import { getServerConfig } from '../config/env';
import { invalidateUserCaches } from '../memory/cache';
import { buildApplicantContext } from '../services/applicant-context-service';
import {
  clearSupabaseAuthCookies,
  createSupabaseExpressClient,
  hasSupabaseSessionCookies,
} from '../supabase/server-client';
import { mapProfileFromSources } from '../../src/lib/auth/types';

function getClientIpKey(req: Request): string {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0]?.trim();
  return forwarded || req.socket.remoteAddress || 'unknown';
}

// Short-lived PKCE authorization code deduplication cache so browser prefetches or
// double-clicks cannot exchange a single-use authorization code more than once.
const CODE_EXCHANGE_TTL_MS = 2 * 60 * 1000;
const recentCodeExchanges = new Map<
  string,
  {
    status: 'pending' | 'succeeded' | 'failed';
    errorMessage?: string;
    expiresAt: number;
    promise?: Promise<{ ok: boolean; errorMessage?: string }>;
  }
>();

function hashAuthCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function pruneExpiredCodeExchanges(now = Date.now()): void {
  for (const [key, entry] of recentCodeExchanges) {
    if (entry.expiresAt <= now) {
      recentCodeExchanges.delete(key);
    }
  }
}

function mapOAuthErrorToFriendlyMessage(raw?: string | null, errorCode?: string | null): string {
  const combined = `${errorCode ?? ''} ${raw ?? ''}`.toLowerCase();
  if (
    errorCode === 'access_denied' ||
    combined.includes('cancel') ||
    combined.includes('denied')
  ) {
    return 'Google sign-in was cancelled. Click Retry sign in whenever you are ready.';
  }
  if (combined.includes('code verifier') || combined.includes('pkce')) {
    return 'Missing sign-in verifier for this browser session. Please start sign-in again in the same standalone browser tab.';
  }
  if (combined.includes('expired') || combined.includes('invalid grant') || combined.includes('invalid')) {
    return 'Your sign-in link expired or was already used. Please retry sign in.';
  }
  if (combined.includes('network') || combined.includes('fetch') || combined.includes('timeout')) {
    return 'Network connection error while finishing sign-in. Please retry.';
  }
  return raw?.trim() || 'Authentication callback failed. Please retry sign in.';
}

export function registerPhase04Routes(app: Express): void {
  // 1. Real server-verified session check
  app.get('/api/auth/session', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = getServerConfig();
    const guest = ensureGuestSessionForRequest(req, res).status;
    const supabase = createSupabaseExpressClient(req, res);
    const oauthCallbackUrl = getOAuthCallbackUrl(req);

    if (!supabase) {
      res.json({
        status: 'unconfigured',
        authenticated: false,
        supabaseAuthConfigured: false,
        oauthCallbackUrl,
        profile: null,
        guest,
        configIssues: config.configIssues,
        notice: 'Supabase publishable key is not configured in this runtime.',
      });
      return;
    }

    try {
      const user = await getOptionalAuthenticatedUser(supabase);
      if (!user) {
        res.json({
          status: 'signed_out',
          authenticated: false,
          supabaseAuthConfigured: true,
          oauthCallbackUrl,
          profile: null,
          guest,
          configIssues: config.configIssues,
          notice: null,
        });
        return;
      }

      let profile = mapProfileFromSources({
        authUser: user,
        profileRow: null,
        confirmedLegalName: null,
        activeApplication: null,
      });
      let profileSyncStatus: 'synced' | 'partial' | 'fallback' = 'fallback';
      let profileRecordFound = false;
      let notice: string | null = null;

      try {
        const loaded = await loadOrInitializeApplicantProfile(supabase, user);
        profile = loaded.profile;
        profileSyncStatus = loaded.profileSyncStatus;
        profileRecordFound = loaded.profileRecordFound;
        if (loaded.profileSyncStatus === 'fallback') {
          notice =
            'Signed in with Google. Your account profile could not be synced right now — retry profile sync.';
        } else if (loaded.profileSyncStatus === 'partial') {
          notice =
            'Signed in with Google. Some profile preferences could not be refreshed right now.';
        }
      } catch (profileError) {
        const errCode =
          typeof (profileError as { code?: unknown } | null)?.code === 'string'
            ? (profileError as { code: string }).code
            : 'PROFILE_LOAD_ERROR';
        console.warn(`[auth-session] Profile sync fallback triggered (code=${errCode}).`);
        notice =
          'Signed in with Google. Your account profile could not be synced right now — retry profile sync.';
      }

      res.json({
        status: 'authenticated',
        authenticated: true,
        supabaseAuthConfigured: true,
        oauthCallbackUrl,
        profile,
        profileSyncStatus,
        profileRecordFound,
        guest,
        configIssues: config.configIssues,
        notice,
      });
    } catch (sessionError) {
      const errCode =
        typeof (sessionError as { code?: unknown } | null)?.code === 'string'
          ? (sessionError as { code: string }).code
          : 'SESSION_CHECK_ERROR';
      console.warn(`[auth-session] Failed to validate session (code=${errCode}).`);
      res.json({
        status: 'error',
        authenticated: false,
        supabaseAuthConfigured: true,
        oauthCallbackUrl,
        profile: null,
        profileSyncStatus: 'fallback',
        profileRecordFound: false,
        guest,
        configIssues: config.configIssues,
        notice: 'Unable to validate the current session right now. Please sign in again.',
      });
    }
  });

  // 2. Start real Supabase Google OAuth (PKCE)
  const startGoogleOAuthHandler = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rate = checkRateLimit(`oauth_start:${getClientIpKey(req)}`, 20, 60_000);
    if (!rate.allowed) {
      res.status(429).json({
        error: 'Too many sign-in attempts. Please wait a moment and try again.',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    if (!supabase) {
      res.status(503).json({
        error: 'Supabase authentication is not configured yet.',
        code: 'AUTH_NOT_CONFIGURED',
      });
      return;
    }

    const requestedNext =
      typeof req.query.next === 'string'
        ? req.query.next
        : typeof (req.body as { next?: unknown } | undefined)?.next === 'string'
          ? (req.body as { next: string }).next
          : '/';
    const safeNext = validateSafeRedirectPath(requestedNext);
    const callbackUrl = getOAuthCallbackUrl(req);
    const redirectTo =
      safeNext !== '/'
        ? `${callbackUrl}?next=${encodeURIComponent(safeNext)}`
        : callbackUrl;

    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });

      if (error || !data?.url) {
        res.status(400).json({
          error: error?.message || 'Google sign-in provider is not available or disabled in Supabase.',
          code: 'OAUTH_PROVIDER_ERROR',
          callbackUrl,
        });
        return;
      }

      res.json({ url: data.url, callbackUrl });
    } catch {
      res.status(500).json({
        error: 'Unable to initiate Google sign-in right now.',
        code: 'OAUTH_START_FAILED',
      });
    }
  };

  app.get('/api/auth/url', startGoogleOAuthHandler);
  app.post('/api/auth/google', (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    void startGoogleOAuthHandler(req, res);
  });

  // 3. Full-page PKCE OAuth Callback (register BOTH /auth/callback and /auth/callback/)
  const oauthCallbackHandler = async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const safeNext = validateSafeRedirectPath(req.query.next);
    const errorCode = typeof req.query.error === 'string' ? req.query.error : null;
    const errorDescription =
      typeof req.query.error_description === 'string' ? req.query.error_description : null;
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : null;

    const redirectWithError = (message: string) => {
      const target = new URL(safeNext, 'http://local.invalid');
      target.searchParams.set('auth_error', message);
      res.redirect(303, `${target.pathname}${target.search}${target.hash}`);
    };

    const redirectSuccess = () => {
      // Strip any OAuth query params and return cleanly to safeNext ('/' by default)
      res.redirect(303, safeNext);
    };

    if (errorCode) {
      redirectWithError(mapOAuthErrorToFriendlyMessage(errorDescription, errorCode));
      return;
    }

    if (!code) {
      redirectWithError('Missing authorization code from authentication callback. Please retry sign in.');
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    if (!supabase) {
      redirectWithError('Supabase authentication is not configured for this environment.');
      return;
    }

    pruneExpiredCodeExchanges();
    const codeKey = hashAuthCode(code);
    const existing = recentCodeExchanges.get(codeKey);

    if (existing) {
      if (existing.status === 'succeeded') {
        redirectSuccess();
        return;
      }
      if (existing.status === 'pending' && existing.promise) {
        const result = await existing.promise;
        if (result.ok) {
          redirectSuccess();
        } else {
          redirectWithError(
            result.errorMessage || 'Authentication callback failed. Please retry sign in.',
          );
        }
        return;
      }
      redirectWithError(
        existing.errorMessage || 'Authorization code has already been used. Please retry sign in.',
      );
      return;
    }

    const flowId =
      typeof req.query.sb_flow_id === 'string' ? req.query.sb_flow_id.trim() : '';

    const exchangePromise = (async (): Promise<{ ok: boolean; errorMessage?: string }> => {
      try {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(
          code,
          flowId ? { flowId } : undefined,
        );
        if (exchangeError) {
          console.warn(
            `[auth-callback] Code exchange failed (status=${exchangeError.status ?? 'n/a'}, code=${exchangeError.code ?? 'n/a'}).`,
          );
          return {
            ok: false,
            errorMessage: mapOAuthErrorToFriendlyMessage(exchangeError.message),
          };
        }

        const { data: userData, error: userError } = await supabase.auth.getUser();
        if (userError || !userData.user) {
          console.warn(
            `[auth-callback] Post-exchange user verification failed (status=${userError?.status ?? 'n/a'}, code=${userError?.code ?? 'n/a'}).`,
          );
          clearSupabaseAuthCookies(req, res);
          return {
            ok: false,
            errorMessage: 'Unable to verify your authenticated session. Please retry sign in.',
          };
        }

        // Best-effort idempotent profile + verified email sync — never trap the user on /auth/callback
        try {
          const synced = await loadOrInitializeApplicantProfile(supabase, userData.user);
          if (synced.profileSyncStatus === 'fallback') {
            console.warn('[auth-callback] Profile DB sync fell back to auth user metadata.');
          }
        } catch (profileErr) {
          const errCode =
            typeof (profileErr as { code?: unknown } | null)?.code === 'string'
              ? (profileErr as { code: string }).code
              : 'PROFILE_INIT_ERROR';
          console.warn(`[auth-callback] Profile init skipped (code=${errCode}).`);
        }
        return { ok: true };
      } catch (err) {
        const raw = err instanceof Error ? err.message : null;
        console.warn('[auth-callback] Unexpected exception during code exchange.');
        return {
          ok: false,
          errorMessage: mapOAuthErrorToFriendlyMessage(raw),
        };
      }
    })();

    recentCodeExchanges.set(codeKey, {
      status: 'pending',
      expiresAt: Date.now() + CODE_EXCHANGE_TTL_MS,
      promise: exchangePromise,
    });

    const outcome = await exchangePromise;
    recentCodeExchanges.set(codeKey, {
      status: outcome.ok ? 'succeeded' : 'failed',
      errorMessage: outcome.errorMessage,
      expiresAt: Date.now() + CODE_EXCHANGE_TTL_MS,
    });

    if (outcome.ok) {
      redirectSuccess();
    } else {
      redirectWithError(
        outcome.errorMessage || 'Authentication callback failed. Please retry sign in.',
      );
    }
  };

  app.get('/auth/callback', oauthCallbackHandler);
  app.get('/auth/callback/', oauthCallbackHandler);

  // 4. Logout (CSRF Origin check + Supabase signOut + cookie wipe)
  app.post('/api/auth/logout', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    if (supabase) {
      try {
        const user = await getOptionalAuthenticatedUser(supabase);
        if (user?.id) {
          await invalidateUserCaches(user.id);
        }
        await supabase.auth.signOut();
      } catch {
        // Proceed with clearing browser auth cookies even if upstream signOut timed out
      }
    }
    clearSupabaseAuthCookies(req, res);
    res.json({ ok: true });
  });

  // 5. Guest session info
  app.get('/api/guest/session', (req: Request, res: Response) => {
    const rate = checkRateLimit(`guest_status:${getClientIpKey(req)}`, 60, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const { status } = ensureGuestSessionForRequest(req, res);
    res.json({ guest: status });
  });

  // 6. Controlled, idempotent guest-to-authenticated conversation claiming
  app.post('/api/guest/claim', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      const rawGuestId = getCookieValue(req, GUEST_COOKIE_NAME);
      const claimResult = claimGuestSessionForUser(rawGuestId, caller.userId);

      if (!claimResult.ok) {
        if (claimResult.code === 'CLAIMED_BY_ANOTHER_USER') {
          res.status(409).json({
            error: 'This guest conversation has already been claimed by another account.',
            code: claimResult.code,
          });
          return;
        }
        clearGuestSessionCookie(req, res);
        res.json({
          claimed: false,
          reason: 'no_active_guest_session',
          importedCount: 0,
          persistenceStatus: 'none',
        });
        return;
      }

      clearGuestSessionCookie(req, res);

      if (claimResult.messages.length === 0) {
        res.json({
          claimed: true,
          alreadyClaimed: claimResult.alreadyClaimedByCaller,
          importedCount: 0,
          persistenceStatus: 'none',
        });
        return;
      }

      // Attempt controlled persistence to assistant_messages only if authorized & schema exists
      let persistenceStatus: 'persisted' | 'schema_pending' = 'schema_pending';
      let importedCount = 0;

      if (supabase && !claimResult.alreadyClaimedByCaller) {
        for (const id of new Set(claimResult.messages.map(m => m.conversationId))) {
          const messages = claimResult.messages.filter(m => m.conversationId === id);
          const { conversation } = await createUserConversation({
            supabase, userId: caller.userId, title: redactPotentialPii(messages[0].content).slice(0, 100),
          });
          if (!conversation) continue;
          const { error } = await supabase.from('assistant_messages').insert(messages.map(m => ({
            user_id: caller.userId, conversation_id: conversation.id, role: m.role,
            content: redactPotentialPii(m.content), client_message_id: m.id, created_at: m.createdAtIso,
          })));
          if (!error) importedCount += messages.length;
        }
        if (importedCount === claimResult.messages.length) persistenceStatus = 'persisted';
      }

      res.json({
        claimed: true,
        alreadyClaimed: claimResult.alreadyClaimedByCaller,
        importedCount,
        messageCountAvailable: claimResult.messages.length,
        persistenceStatus,
      });
    } catch (error) {
      if (error instanceof AuthorizationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to claim guest conversation.' });
    }
  });

  // 7. Applicant Profile GET / PATCH
  app.get('/api/profile', async (req: Request, res: Response) => {
    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      if (!supabase) {
        throw new AuthorizationError('Supabase client is not configured.', 503);
      }
      try {
        const { profile } = await loadOrInitializeApplicantProfile(supabase, caller.user);
        res.json({ profile });
      } catch {
        const fallbackProfile = mapProfileFromSources({
          authUser: caller.user,
          profileRow: null,
          confirmedLegalName: null,
          activeApplication: null,
        });
        res.json({ profile: fallbackProfile });
      }
    } catch (error) {
      if (error instanceof AuthorizationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to load applicant profile.' });
    }
  });

  app.patch('/api/profile', async (req: Request, res: Response) => {
    if (!isTrustedMutationOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const rate = checkRateLimit(`profile_patch:${getClientIpKey(req)}`, 30, 60_000);
    if (!rate.allowed) {
      res.status(429).json({ error: 'Too many profile updates. Please slow down.' });
      return;
    }

    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid or unauthorized profile update fields.',
        details: parsed.error.issues.map((i) => i.message),
      });
      return;
    }

    const supabase = createSupabaseExpressClient(req, res);
    try {
      const caller = await requireAuthenticatedCaller(supabase);
      if (!supabase) {
        throw new AuthorizationError('Supabase client is not configured.', 503);
      }
      const profile = await updateApplicantProfilePreferences(supabase, caller.user, parsed.data);
      await invalidateUserCaches(caller.userId);
      res.json({ profile });
    } catch (error) {
      if (error instanceof AuthorizationError) {
        res.status(error.statusCode).json({ error: error.message });
        return;
      }
      res.status(500).json({ error: 'Unable to update applicant profile.' });
    }
  });

  // Current application and workflow are served together by phase09-routes.
  // 9. Personalized ApplicantContextService endpoint
  app.get('/api/assistant/context', async (req: Request, res: Response) => {
    const config = getServerConfig();
    const supabase = createSupabaseExpressClient(req, res);
    const user = await getOptionalAuthenticatedUser(supabase);
    const guestRecord = readGuestSession(getCookieValue(req, GUEST_COOKIE_NAME));
    const context = await buildApplicantContext(supabase, user, {
      documentUploadsEnabled: config.documentUploadsEnabled,
      liveOnboardingEnabled: config.liveOnboardingEnabled,
    });
    res.json({
      context,
      guest: toGuestStatus(guestRecord),
    });
  });

  // 10. Development-only authentication diagnostics (strictly booleans; 404 in production)
  app.get('/api/dev/auth-diagnostics', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const config = getServerConfig();
    if (config.nodeEnv === 'production') {
      res.status(404).json({ error: 'Not found.' });
      return;
    }

    const sessionAvailable = hasSupabaseSessionCookies(req);
    const appOrigin = getOAuthCallbackUrl(req).replace(/\/auth\/callback\/?$/, '');
    const embeddedPreviewDetected = req.query.embedded === 'true';
    const callbackRouteAvailable = true;
    const supabase = createSupabaseExpressClient(req, res);

    if (!supabase) {
      res.json({
        appOrigin,
        embeddedPreviewDetected,
        callbackRouteAvailable,
        sessionAvailable,
        authenticatedUserAvailable: false,
        emailAvailable: false,
        emailVerified: false,
        profileRecordFound: false,
        avatarMetadataAvailable: false,
        backendAuthRecognized: false,
        authInitCompleted: true,
        profileSyncSuccessful: false,
      });
      return;
    }

    try {
      const user = await getOptionalAuthenticatedUser(supabase);
      if (!user) {
        res.json({
          appOrigin,
          embeddedPreviewDetected,
          callbackRouteAvailable,
          sessionAvailable,
          authenticatedUserAvailable: false,
          emailAvailable: false,
          emailVerified: false,
          profileRecordFound: false,
          avatarMetadataAvailable: false,
          backendAuthRecognized: false,
          authInitCompleted: true,
          profileSyncSuccessful: false,
        });
        return;
      }

      const emailAvailable = Boolean(typeof user.email === 'string' && user.email.trim());
      const emailVerified = Boolean(
        emailAvailable &&
          ((typeof user.email_confirmed_at === 'string' &&
            !Number.isNaN(Date.parse(user.email_confirmed_at))) ||
            (typeof user.confirmed_at === 'string' &&
              !Number.isNaN(Date.parse(user.confirmed_at)))),
      );
      const mapped = mapProfileFromSources({
        authUser: user,
        profileRow: null,
        confirmedLegalName: null,
        activeApplication: null,
      });
      const avatarMetadataAvailable = Boolean(mapped.avatarUrl);

      let profileRecordFound = false;
      let profileSyncSuccessful = false;
      try {
        const loaded = await loadOrInitializeApplicantProfile(supabase, user);
        profileRecordFound = loaded.profileRecordFound;
        profileSyncSuccessful =
          loaded.profileSyncStatus === 'synced' || loaded.profileSyncStatus === 'partial';
      } catch {
        profileRecordFound = false;
        profileSyncSuccessful = false;
      }

      res.json({
        appOrigin,
        embeddedPreviewDetected,
        callbackRouteAvailable,
        sessionAvailable,
        authenticatedUserAvailable: true,
        emailAvailable,
        emailVerified,
        profileRecordFound,
        avatarMetadataAvailable,
        backendAuthRecognized: true,
        authInitCompleted: true,
        profileSyncSuccessful,
      });
    } catch {
      res.json({
        appOrigin,
        embeddedPreviewDetected,
        callbackRouteAvailable,
        sessionAvailable,
        authenticatedUserAvailable: false,
        emailAvailable: false,
        emailVerified: false,
        profileRecordFound: false,
        avatarMetadataAvailable: false,
        backendAuthRecognized: false,
        authInitCompleted: true,
        profileSyncSuccessful: false,
      });
    }
  });
}
