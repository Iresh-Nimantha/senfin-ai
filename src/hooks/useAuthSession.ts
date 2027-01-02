import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deriveAuthLifecycleState,
  type ApplicantContextSummary,
  type ApplicantProfile,
  type AuthLifecycleState,
  type AuthSessionResponse,
  type GuestSessionInfo,
  type ProfileSyncStatus,
} from '@/src/lib/auth/types';

export const AUTH_QUERY_KEY = ['auth-session'] as const;
export const CONTEXT_QUERY_KEY = ['assistant-context'] as const;

export function getContextQueryKey(userId: string | null | undefined) {
  return [...CONTEXT_QUERY_KEY, userId ?? 'guest'] as const;
}

export interface GuestClaimOutcome {
  claimed: boolean;
  alreadyClaimed?: boolean;
  importedCount?: number;
  messageCountAvailable?: number;
  persistenceStatus?: 'persisted' | 'schema_pending' | 'none';
}

const DEFAULT_GUEST: GuestSessionInfo = {
  sessionActive: false,
  acceptedCount: 0,
  remainingMessages: 3,
  limit: 3,
  limitReached: false,
  expiresAtIso: null,
};

async function fetchAuthSession(): Promise<AuthSessionResponse> {
  const response = await fetch('/api/auth/session', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Unable to fetch authentication session.');
  }
  return (await response.json()) as AuthSessionResponse;
}

async function fetchAssistantContext(): Promise<{
  context: ApplicantContextSummary;
  guest: GuestSessionInfo;
}> {
  const response = await fetch('/api/assistant/context', {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error('Unable to load personalized assistant context.');
  }
  return (await response.json()) as {
    context: ApplicantContextSummary;
    guest: GuestSessionInfo;
  };
}

function detectEmbeddedIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function toFriendlyAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('cancel') || lower.includes('access_denied') || lower.includes('denied')) {
    return 'Google sign-in was cancelled. Click Retry sign in whenever you are ready.';
  }
  if (lower.includes('verifier') || lower.includes('pkce')) {
    return 'Sign-in could not be verified in this browser session. Please open Senfin directly and retry sign in in the same tab.';
  }
  if (lower.includes('expired') || lower.includes('code')) {
    return 'Your sign-in link expired before completing. Please retry sign in.';
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('connection')) {
    return 'Network connection is unavailable right now. Check your connection and retry sign in.';
  }
  return raw;
}

export interface UseAuthSessionOptions {
  onSignedOut?: () => void;
  onAuthenticated?: (profile: ApplicantProfile) => void;
  onAuthErrorFromRedirect?: (errorMessage: string) => void;
}

/**
 * Standard full-page Supabase PKCE OAuth session hook.
 * Uses server-managed HttpOnly session cookies — zero competing browser auth client,
 * zero popup windows, and monotonic epoch guards against stale async overwrites.
 */
export function useAuthSession(options?: UseAuthSessionOptions) {
  const queryClient = useQueryClient();
  const [isStartingOAuth, setIsStartingOAuth] = useState(false);
  const [isRetryingSync, setIsRetryingSync] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [lastClaimOutcome, setLastClaimOutcome] = useState<GuestClaimOutcome | null>(null);

  const optionsRef = useRef(options);
  optionsRef.current = options;

  const inFlightStartRef = useRef(false);
  const claimedForUserIdRef = useRef<string | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);
  const handledRedirectErrorRef = useRef(false);
  const authEpochRef = useRef(0);

  const isInIframe = useMemo(detectEmbeddedIframe, []);

  const sessionQuery = useQuery({
    queryKey: AUTH_QUERY_KEY,
    queryFn: fetchAuthSession,
    staleTime: 30_000,
    retry: 1,
  });

  const activeUserId =
    sessionQuery.data?.authenticated && sessionQuery.data.profile
      ? sessionQuery.data.profile.userId
      : null;

  // Gate context loading strictly after authoritative session check completes and key by user UUID
  const contextQuery = useQuery({
    queryKey: getContextQueryKey(activeUserId),
    queryFn: fetchAssistantContext,
    enabled: sessionQuery.isSuccess,
    staleTime: 30_000,
    retry: 1,
  });

  const claimGuestConversation = useCallback(
    async (userId: string, epoch: number) => {
      try {
        const res = await fetch('/api/guest/claim', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
        });
        if (authEpochRef.current !== epoch) {
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as GuestClaimOutcome;
          if (authEpochRef.current !== epoch) {
            return;
          }
          setLastClaimOutcome(data);
          await queryClient.invalidateQueries({ queryKey: getContextQueryKey(userId) });
        }
      } catch {
        // Guest claim failure must never block or downgrade an authenticated user
      }
    },
    [queryClient],
  );

  const hydrateAuthenticatedUser = useCallback(
    async (profile: ApplicantProfile, epoch: number) => {
      if (hydratedUserIdRef.current === profile.userId) {
        return;
      }
      const previousUserId = hydratedUserIdRef.current;
      hydratedUserIdRef.current = profile.userId;

      if (previousUserId && previousUserId !== profile.userId) {
        // Account switch detected — clear prior user's cached assistant context
        queryClient.removeQueries({ queryKey: getContextQueryKey(previousUserId) });
        claimedForUserIdRef.current = null;
      }

      if (claimedForUserIdRef.current !== profile.userId) {
        claimedForUserIdRef.current = profile.userId;
        await claimGuestConversation(profile.userId, epoch);
      }

      if (authEpochRef.current !== epoch) {
        return;
      }
      optionsRef.current?.onAuthenticated?.(profile);
    },
    [claimGuestConversation, queryClient],
  );

  // Hydrate authenticated sessions on initial load, after full-page OAuth callback, and on refresh
  useEffect(() => {
    const data = sessionQuery.data;
    if (!data) {
      return;
    }
    if (data.authenticated && data.profile) {
      const epoch = authEpochRef.current;
      void hydrateAuthenticatedUser(data.profile, epoch);
    } else if (!data.authenticated && data.status !== 'error') {
      hydratedUserIdRef.current = null;
      claimedForUserIdRef.current = null;
    }
  }, [sessionQuery.data, hydrateAuthenticatedUser]);

  // Read & strip redirect errors (?auth_error=...) exactly once to prevent loops
  useEffect(() => {
    if (handledRedirectErrorRef.current) {
      return;
    }
    handledRedirectErrorRef.current = true;
    try {
      const url = new URL(window.location.href);
      const errParam = url.searchParams.get('auth_error');
      if (errParam) {
        const friendly = toFriendlyAuthError(errParam);
        setAuthError(friendly);
        url.searchParams.delete('auth_error');
        window.history.replaceState({}, document.title, `${url.pathname}${url.search}${url.hash}`);
        optionsRef.current?.onAuthErrorFromRedirect?.(friendly);
      }
    } catch {
      // Ignore malformed URL edge cases
    }
  }, []);

  const refreshAuthState = useCallback(async () => {
    const epoch = ++authEpochRef.current;
    const fresh = await fetchAuthSession();
    if (authEpochRef.current !== epoch) {
      return fresh;
    }
    queryClient.setQueryData(AUTH_QUERY_KEY, fresh);
    const nextUserId =
      fresh.authenticated && fresh.profile ? fresh.profile.userId : null;
    await queryClient.invalidateQueries({ queryKey: getContextQueryKey(nextUserId) });
    if (fresh.authenticated && fresh.profile) {
      await hydrateAuthenticatedUser(fresh.profile, epoch);
    } else if (fresh.status === 'signed_out') {
      hydratedUserIdRef.current = null;
      claimedForUserIdRef.current = null;
    }
    return fresh;
  }, [hydrateAuthenticatedUser, queryClient]);

  const retryProfileSync = useCallback(async () => {
    setIsRetryingSync(true);
    try {
      return await refreshAuthState();
    } finally {
      setIsRetryingSync(false);
    }
  }, [refreshAuthState]);

  const startGoogleSignIn = useCallback(async () => {
    // Never initiate PKCE inside a cross-origin preview iframe to avoid split storage contexts
    if (isInIframe) {
      setAuthError(
        'Google sign-in must run in a standalone browser window. Use "Open in Browser" below, then click Continue with Google there.',
      );
      return;
    }

    if (inFlightStartRef.current) {
      return;
    }
    inFlightStartRef.current = true;
    setAuthError(null);
    setIsStartingOAuth(true);

    try {
      const response = await fetch('/api/auth/url?next=/', {
        credentials: 'include',
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => null)) as {
        url?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.url) {
        inFlightStartRef.current = false;
        setIsStartingOAuth(false);
        setAuthError(
          toFriendlyAuthError(
            payload?.error ||
              'Google sign-in is not available right now. Please check your configuration and retry.',
          ),
        );
        return;
      }

      // Standard full-page PKCE OAuth redirect within the same browser context
      window.location.assign(payload.url);
    } catch {
      inFlightStartRef.current = false;
      setIsStartingOAuth(false);
      setAuthError(
        'Network connection is unavailable right now. Please check your connection and retry sign in.',
      );
    }
  }, [isInIframe]);

  const updateProfile = useCallback(
    async (patch: {
      displayName?: string;
      preferredLanguage?: 'en' | 'si' | 'ta';
      appearancePreference?: 'light' | 'dark' | 'system';
      notificationEnabled?: boolean;
    }) => {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const payload = (await response.json().catch(() => null)) as {
        profile?: ApplicantProfile;
        error?: string;
      } | null;
      if (!response.ok || !payload?.profile) {
        throw new Error(payload?.error || 'Unable to save profile changes.');
      }
      queryClient.setQueryData<AuthSessionResponse | undefined>(AUTH_QUERY_KEY, (prev) =>
        prev
          ? {
              ...prev,
              profile: payload.profile ?? prev.profile,
              profileSyncStatus: 'synced',
              profileRecordFound: true,
              notice: null,
            }
          : prev,
      );
      await queryClient.invalidateQueries({
        queryKey: getContextQueryKey(payload.profile.userId),
      });
      return payload.profile;
    },
    [queryClient],
  );

  const logout = useCallback(async () => {
    const epoch = ++authEpochRef.current;
    claimedForUserIdRef.current = null;
    hydratedUserIdRef.current = null;
    inFlightStartRef.current = false;
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      if (authEpochRef.current !== epoch) {
        return;
      }
      queryClient.removeQueries();
      setLastClaimOutcome(null);
      setAuthError(null);
      setIsStartingOAuth(false);
      optionsRef.current?.onSignedOut?.();
      const freshSession = await queryClient.fetchQuery({
        queryKey: AUTH_QUERY_KEY,
        queryFn: fetchAuthSession,
      });
      if (authEpochRef.current !== epoch) {
        return;
      }
      const nextUserId =
        freshSession.authenticated && freshSession.profile
          ? freshSession.profile.userId
          : null;
      await queryClient.fetchQuery({
        queryKey: getContextQueryKey(nextUserId),
        queryFn: fetchAssistantContext,
      });
    }
  }, [queryClient]);

  const updateGuestStatusLocally = useCallback(
    (guest: GuestSessionInfo) => {
      queryClient.setQueryData<AuthSessionResponse | undefined>(AUTH_QUERY_KEY, (prev) =>
        prev ? { ...prev, guest } : prev,
      );
    },
    [queryClient],
  );

  const session = sessionQuery.data;
  const authState: AuthLifecycleState = deriveAuthLifecycleState({
    isLoading: sessionQuery.isLoading,
    isError: sessionQuery.isError,
    session,
  });
  const profile = authState === 'authenticated' ? (session?.profile ?? null) : null;
  const authenticated = authState === 'authenticated';
  const profileSyncStatus: ProfileSyncStatus | null = authenticated
    ? (session?.profileSyncStatus ?? 'synced')
    : null;
  const profileSyncNotice: string | null = session?.notice ?? null;
  const profileRecordFound = Boolean(session?.profileRecordFound);

  const guest = session?.guest ?? contextQuery.data?.guest ?? DEFAULT_GUEST;
  const context = contextQuery.data?.context ?? null;

  const oauthCallbackUrl =
    session?.oauthCallbackUrl ?? `${window.location.origin}/auth/callback`;
  const standaloneAppUrl = oauthCallbackUrl.replace(/\/auth\/callback\/?$/, '/');

  return {
    authState,
    status: session?.status ?? (sessionQuery.isLoading ? 'signed_out' : 'error'),
    isInitializing: authState === 'initializing',
    isLoading: sessionQuery.isLoading,
    isRetryingSync,
    authenticated,
    supabaseAuthConfigured: session?.supabaseAuthConfigured ?? false,
    oauthCallbackUrl,
    standaloneAppUrl,
    isInIframe,
    profile,
    profileSyncStatus,
    profileSyncNotice,
    profileRecordFound,
    guest,
    context,
    configIssues: session?.configIssues ?? [],
    authError,
    clearAuthError: () => setAuthError(null),
    isStartingOAuth,
    lastClaimOutcome,
    startGoogleSignIn,
    refreshAuthState,
    retryProfileSync,
    updateProfile,
    updateGuestStatusLocally,
    logout,
  };
}

export type AuthSessionValue = ReturnType<typeof useAuthSession>;
