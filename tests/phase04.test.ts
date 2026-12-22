import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  claimGuestSessionForUser,
  consumeGuestMessageSlot,
  createGuestSession,
  GUEST_MESSAGE_LIMIT,
  readGuestSession,
  rollbackGuestMessageSlot,
  toGuestStatus,
} from '../server/auth/guest-session';
import {
  buildIframeSafeCookieOptions,
  serializeCookie,
  setOrReplaceSetCookie,
} from '../server/auth/cookies';
import {
  AUTHORITATIVE_PROFILES_SELECT,
  loadOrInitializeApplicantProfile,
  profileUpdateSchema,
} from '../server/auth/profile-service';
import { checkRateLimit } from '../server/auth/rate-limit';
import {
  getAllowedAppOrigins,
  isTrustedMutationOrigin,
  resolveTrustedAppOrigin,
  validateSafeRedirectPath,
} from '../server/auth/redirect';
import { assertResourceOwnership } from '../server/auth/session';
import { buildApplicantContext, buildContextualSuggestions } from '../server/services/applicant-context-service';
import { hasSupabaseSessionCookies } from '../server/supabase/server-client';
import {
  computeInitials,
  deriveAuthLifecycleState,
  mapProfileFromSources,
  pickActiveApplication,
  sanitizeAvatarUrl,
} from '../src/lib/auth/types';
import type { OnboardingApplicationRecord, ProfileRecord } from '../src/lib/supabase/types';

test('Guest session enforces atomic 3-message cap, duplicate idempotency, and failure rollback', () => {
  const { rawId, status } = createGuestSession(1_000);
  assert.equal(status.limit, GUEST_MESSAGE_LIMIT);
  assert.equal(status.acceptedCount, 0);
  assert.equal(status.remainingMessages, 3);

  // Reserve 1st message
  const r1 = consumeGuestMessageSlot(rawId, 'm1', 'c1', 'Question 1', 2_000);
  assert.equal(r1.ok, true);
  assert.equal(r1.ok && r1.status.acceptedCount, 1);

  // Duplicate retry with same messageId must NOT double-count
  const r1Dup = consumeGuestMessageSlot(rawId, 'm1', 'c1', 'Question 1', 2_500);
  assert.equal(r1Dup.ok, true);
  assert.equal(r1Dup.ok && r1Dup.duplicate, true);
  assert.equal(r1Dup.ok && r1Dup.status.acceptedCount, 1);

  // Failed AI call rollback releases slot
  const rolled = rollbackGuestMessageSlot(rawId, 'm1', 2_600);
  assert.equal(rolled.acceptedCount, 0);
  assert.equal(rolled.remainingMessages, 3);

  // Consume all 3 slots atomically
  assert.equal(consumeGuestMessageSlot(rawId, 'a1', 'c1', 'Q1', 3_000).ok, true);
  assert.equal(consumeGuestMessageSlot(rawId, 'a2', 'c1', 'Q2', 4_000).ok, true);
  const r3 = consumeGuestMessageSlot(rawId, 'a3', 'c1', 'Q3', 5_000);
  assert.equal(r3.ok, true);
  assert.equal(r3.ok && r3.status.limitReached, true);

  // 4th message strictly rejected
  const r4 = consumeGuestMessageSlot(rawId, 'a4', 'c1', 'Q4', 6_000);
  assert.equal(r4.ok, false);
  assert.equal(!r4.ok && r4.code, 'GUEST_LIMIT_REACHED');
});

test('Guest session expires after TTL and prevents cross-account claiming', () => {
  const { rawId } = createGuestSession(1_000);
  consumeGuestMessageSlot(rawId, 'g1', 'c1', 'Hello', 2_000);

  // First user claims cleanly
  const claimA = claimGuestSessionForUser(rawId, 'user-uuid-A', 3_000);
  assert.equal(claimA.ok, true);
  assert.equal(claimA.ok && claimA.alreadyClaimedByCaller, false);

  // Same user retrying claim is idempotent
  const claimARetry = claimGuestSessionForUser(rawId, 'user-uuid-A', 4_000);
  assert.equal(claimARetry.ok, true);
  assert.equal(claimARetry.ok && claimARetry.alreadyClaimedByCaller, true);

  // Different user blocked from claiming same guest session
  const claimB = claimGuestSessionForUser(rawId, 'user-uuid-B', 5_000);
  assert.equal(claimB.ok, false);
  assert.equal(!claimB.ok && claimB.code, 'CLAIMED_BY_ANOTHER_USER');

  // Expired session resolves to null/inactive
  const farFuture = 1_000 + 25 * 60 * 60 * 1000;
  assert.equal(readGuestSession(rawId, farFuture), null);
  assert.equal(toGuestStatus(null, farFuture).sessionActive, false);
});

test('Redirect validator blocks open redirects and Origin check enforces CSRF safety', () => {
  assert.equal(validateSafeRedirectPath('/'), '/');
  assert.equal(validateSafeRedirectPath('/settings?tab=profile'), '/settings?tab=profile');
  assert.equal(validateSafeRedirectPath('https://evil.example/steal'), '/');
  assert.equal(validateSafeRedirectPath('//evil.example/steal'), '/');
  assert.equal(validateSafeRedirectPath('/\\evil.example'), '/');
  assert.equal(validateSafeRedirectPath('javascript:alert(1)'), '/');

  assert.equal(
    isTrustedMutationOrigin('https://app.example.run.app', {
      allowedOrigin: 'https://app.example.run.app',
      nodeEnv: 'production',
      port: 3000,
    }),
    true,
  );
  assert.equal(
    isTrustedMutationOrigin('https://evil.example', {
      allowedOrigin: 'https://app.example.run.app',
      nodeEnv: 'production',
      port: 3000,
    }),
    false,
  );
  assert.equal(
    isTrustedMutationOrigin(undefined, {
      allowedOrigin: 'https://app.example.run.app',
      nodeEnv: 'production',
      port: 3000,
    }),
    false,
  );
});

test('mapProfileFromSources separates Google display metadata from verified KYC fields', () => {
  const profileRow: ProfileRecord = {
    id: 'u-1',
    full_name: 'Display Name Saved',
    email: 'applicant@example.invalid',
    phone: '+94771234567',
    phone_e164: '+94771234567',
    phone_verified_at: null,
    preferred_language: 'si',
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-02T00:00:00.000Z',
  };

  const mapped = mapProfileFromSources({
    authUser: {
      id: 'u-1',
      email: 'applicant@example.invalid',
      app_metadata: { provider: 'google' },
      user_metadata: {
        full_name: 'Google Nickname',
        avatar_url: 'https://lh3.googleusercontent.com/sample-avatar',
      },
    },
    profileRow,
    confirmedLegalName: 'Confirmed Legal Applicant Name',
    activeApplication: null,
  });

  // Google metadata NEVER overwrites confirmed legal name
  assert.equal(mapped.legalName, 'Confirmed Legal Applicant Name');
  assert.equal(mapped.displayName, 'Display Name Saved');
  // Phone is NEVER marked verified without phone_verified_at timestamp
  assert.equal(mapped.phoneVerified, false);
  assert.equal(mapped.preferredLanguage, 'si');
  assert.equal(mapped.avatarUrl, 'https://lh3.googleusercontent.com/sample-avatar');
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), null);
  assert.equal(computeInitials('Nimal Perera', null), 'NP');
  assert.equal(computeInitials(null, null), 'U');
});

test('Missing Google metadata degrades gracefully without fake names or avatars', () => {
  const mapped = mapProfileFromSources({
    authUser: { id: 'u-2', email: null, user_metadata: {} },
    profileRow: null,
    confirmedLegalName: null,
    activeApplication: null,
  });
  assert.equal(mapped.displayName, null);
  assert.equal(mapped.legalName, null);
  assert.equal(mapped.avatarUrl, null);
  assert.equal(mapped.phoneVerified, false);
  assert.equal(mapped.applicationStatus, null);
});

test('profileUpdateSchema strictly rejects verification flags and KYC field tampering', () => {
  const ok = profileUpdateSchema.safeParse({
    displayName: 'Updated Display',
    preferredLanguage: 'ta',
    appearancePreference: 'dark',
  });
  assert.equal(ok.success, true);

  assert.equal(
    profileUpdateSchema.safeParse({ phone_verified_at: '2026-12-22T00:00:00Z' }).success,
    false,
  );
  assert.equal(profileUpdateSchema.safeParse({ legalName: 'Spoofed Legal' }).success, false);
  assert.equal(profileUpdateSchema.safeParse({ role: 'admin' }).success, false);
});

test('pickActiveApplication prefers editable drafts and never restarts submitted/terminal apps', () => {
  const baseApp = (
    id: string,
    status: OnboardingApplicationRecord['status'],
    updatedAt: string,
  ): OnboardingApplicationRecord => ({
    id,
    user_id: 'u-1',
    status,
    stage: status === 'submitted' ? 'review' : 'verify',
    current_stage: status === 'submitted' ? 'review' : 'verify',
    reference_code: id.toUpperCase(),
    created_at: updatedAt,
    updated_at: updatedAt,
  });

  const picked = pickActiveApplication([
    baseApp('app-old-approved', 'approved', '2026-10-01T00:00:00Z'),
    baseApp('app-draft', 'in_progress', '2026-12-01T00:00:00Z'),
    baseApp('app-sub', 'submitted', '2026-12-10T00:00:00Z'),
  ]);
  assert.equal(picked?.id, 'app-draft');

  const submittedOnly = pickActiveApplication([
    baseApp('app-sub', 'submitted', '2026-12-10T00:00:00Z'),
    baseApp('app-rej', 'rejected', '2026-11-01T00:00:00Z'),
  ]);
  assert.equal(submittedOnly?.id, 'app-sub');
});

test('buildContextualSuggestions respects auth state, upload gates, and submitted immutability', () => {
  const guestSuggestions = buildContextualSuggestions({
    authState: 'signed_out',
    isAuthenticated: false,
    userId: null,
    displayName: null,
    preferredLanguage: 'en',
    phoneVerified: false,
    phoneVerificationRequired: false,
    maskedPhoneNumber: null,
    phoneVerifiedAt: null,
    verificationMethod: null,
    verificationState: 'unverified',
    nextVerificationAction: 'sign_in_google',
    hasApplication: false,
    applicationStatus: null,
    currentStage: null,
    uploadedDocumentTypes: [],
    extractionJobStatus: 'idle',
    confirmedFieldCategories: [],
    missingInformationCategories: [],
    hasAssignedAdviser: false,
    unreadNotificationCount: 0,
    allowedActions: ['ask_general_questions'],
  });
  assert.ok(guestSuggestions.some((s) => s.title.includes('CDS account')));

  const submittedSuggestions = buildContextualSuggestions({
    authState: 'authenticated',
    isAuthenticated: true,
    userId: 'u-1',
    displayName: 'Test',
    preferredLanguage: 'en',
    phoneVerified: true,
    phoneVerificationRequired: false,
    maskedPhoneNumber: '+94 77 ••• ••67',
    phoneVerifiedAt: '2026-12-20T00:00:00.000Z',
    verificationMethod: 'supabase_phone_otp',
    verificationState: 'verified',
    nextVerificationAction: 'proceed_to_onboarding',
    hasApplication: true,
    applicationStatus: 'submitted',
    currentStage: 'review',
    uploadedDocumentTypes: ['nic_front'],
    extractionJobStatus: 'completed',
    confirmedFieldCategories: ['personal'],
    missingInformationCategories: [],
    hasAssignedAdviser: true,
    unreadNotificationCount: 0,
    allowedActions: ['ask_general_questions', 'view_application_status'],
  });
  assert.ok(submittedSuggestions.some((s) => s.title.includes('status')));
  assert.ok(!submittedSuggestions.some((s) => s.title.toLowerCase().includes('start')));
  assert.ok(!submittedSuggestions.some((s) => s.title.toLowerCase().includes('upload')));
});

test('Ownership check and sliding-window rate limiter enforce strict boundaries', () => {
  assert.throws(() => assertResourceOwnership('user-A', 'user-B'));
  assert.doesNotThrow(() => assertResourceOwnership('user-A', 'user-A'));

  const key = `test-rl-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 10_000, 1_000).allowed, true);
  assert.equal(checkRateLimit(key, 2, 10_000, 2_000).allowed, true);
  const blocked = checkRateLimit(key, 2, 10_000, 3_000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 1);
});

test('Trusted app origin allows matching ais-dev/ais-pre sibling and rejects AI Studio editor or spoofed origins', () => {
  const devOrigin = 'https://ais-dev-bt4xdvyhemrvr4s76wxhul-242962170155.asia-southeast1.run.app';
  const preOrigin = 'https://ais-pre-bt4xdvyhemrvr4s76wxhul-242962170155.asia-southeast1.run.app';

  const allowed = getAllowedAppOrigins(devOrigin);
  assert.equal(allowed.has(devOrigin), true);
  assert.equal(allowed.has(preOrigin), true);
  assert.equal(allowed.has('https://aistudio.google.com'), false);
  assert.equal(
    allowed.has('https://ais-dev-other-999999999.asia-southeast1.run.app'),
    false,
  );

  assert.equal(
    isTrustedMutationOrigin(preOrigin, {
      allowedOrigin: devOrigin,
      nodeEnv: 'production',
      port: 3000,
    }),
    true,
  );
  assert.equal(
    isTrustedMutationOrigin('https://aistudio.google.com', {
      allowedOrigin: devOrigin,
      nodeEnv: 'production',
      port: 3000,
    }),
    false,
  );

  // resolveTrustedAppOrigin never adopts spoofed or editor origins
  const spoofed = resolveTrustedAppOrigin({
    headers: { origin: 'https://evil.example', referer: 'https://aistudio.google.com/apps' },
  });
  assert.notEqual(spoofed, 'https://evil.example');
  assert.notEqual(spoofed, 'https://aistudio.google.com');
});

test('mapProfileFromSources exposes emailVerified accurately and reads Google identity avatar fallback', () => {
  const verified = mapProfileFromSources({
    authUser: {
      id: 'u-google',
      email: 'verified@example.invalid',
      email_confirmed_at: '2026-12-20T00:00:00.000Z',
      app_metadata: { provider: 'google' },
      identities: [
        {
          provider: 'google',
          identity_data: {
            picture: 'https://lh3.googleusercontent.com/from-identity',
          },
        },
      ],
      user_metadata: {},
    },
    profileRow: null,
    confirmedLegalName: null,
    activeApplication: null,
  });
  assert.equal(verified.emailVerified, true);
  assert.equal(verified.avatarUrl, 'https://lh3.googleusercontent.com/from-identity');
  assert.equal(verified.phoneVerified, false);

  const unverified = mapProfileFromSources({
    authUser: {
      id: 'u-unv',
      email: 'pending@example.invalid',
      user_metadata: { email_verified: false },
    },
    profileRow: null,
    confirmedLegalName: null,
    activeApplication: null,
  });
  assert.equal(unverified.emailVerified, false);
});

test('OAuth implementation uses full-page PKCE redirect with zero popup polling or postMessage bridge', () => {
  const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const hookSource = stripComments(
    fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useAuthSession.ts'), 'utf8'),
  );
  const routeSource = stripComments(
    fs.readFileSync(path.resolve(process.cwd(), 'server/routes/phase04-routes.ts'), 'utf8'),
  );

  // Popup OAuth artifacts must remain completely absent from executable code
  assert.equal(/window\.open\s*\(/.test(hookSource), false, 'window.open must not exist in useAuthSession');
  assert.equal(/\.closed\b/.test(hookSource), false, 'popup.closed polling must not exist in useAuthSession');
  assert.equal(/OAUTH_AUTH_SUCCESS|OAUTH_AUTH_ERROR/.test(hookSource), false);
  assert.equal(/addEventListener\(\s*['"]message['"]/.test(hookSource), false);
  assert.equal(/window\.opener/.test(routeSource), false, 'window.opener must not exist in phase04-routes');
  assert.equal(/callback\.js/.test(routeSource), false, 'legacy popup /auth/callback.js must not exist');
  assert.equal(/window\.location\.assign/.test(hookSource), true, 'must use standard full-page redirect');
  assert.equal(/res\.redirect\(303,/.test(routeSource), true, 'callback must use 303 redirect');
});

function createMockProfileClient(options: {
  initialProfile: ProfileRecord | null;
  selectError?: { code: string; message: string } | null;
  upsertMissingColumns?: string[];
  updateError?: { code: string; message: string } | null;
}) {
  const upserts: Array<Record<string, unknown>> = [];
  const updates: Array<Record<string, unknown>> = [];
  let currentProfile = options.initialProfile ? { ...options.initialProfile } : null;

  const client = {
    from(table: string) {
      if (table === 'profiles') {
        return {
          select() {
            return {
              eq() {
                return {
                  async maybeSingle() {
                    if (options.selectError) {
                      return { data: null, error: options.selectError };
                    }
                    return { data: currentProfile, error: null };
                  },
                };
              },
            };
          },
          upsert(payload: Record<string, unknown>) {
            upserts.push({ ...payload });
            return {
              select() {
                return {
                  async maybeSingle() {
                    const missing = options.upsertMissingColumns?.find((col) => col in payload);
                    if (missing) {
                      return {
                        data: null,
                        error: {
                          code: 'PGRST204',
                          message: `Could not find the '${missing}' column of 'profiles' in the schema cache`,
                        },
                      };
                    }
                    currentProfile = {
                      id: String(payload.id),
                      full_name: (payload.full_name as string | null) ?? null,
                      email: (payload.email as string | null) ?? null,
                      phone: null,
                      preferred_language:
                        (payload.preferred_language as 'en' | 'si' | 'ta' | null) ?? 'en',
                      created_at: '2026-12-22T00:00:00.000Z',
                      updated_at: '2026-12-22T00:00:00.000Z',
                    };
                    return { data: currentProfile, error: null };
                  },
                };
              },
            };
          },
          update(patch: Record<string, unknown>) {
            updates.push({ ...patch });
            return {
              eq() {
                return {
                  select() {
                    return {
                      async maybeSingle() {
                        if (options.updateError) {
                          return { data: null, error: options.updateError };
                        }
                        currentProfile = currentProfile
                          ? { ...currentProfile, ...(patch as Partial<ProfileRecord>) }
                          : null;
                        return { data: currentProfile, error: null };
                      },
                    };
                  },
                };
              },
            };
          },
        };
      }
      return {
        select() {
          return {
            eq() {
              return {
                order() {
                  return {
                    async limit() {
                      return { data: [], error: null };
                    },
                  };
                },
                async maybeSingle() {
                  return { data: null, error: null };
                },
              };
            },
          };
        },
      };
    },
  };

  return { client: client as unknown as Parameters<typeof loadOrInitializeApplicantProfile>[0], upserts, updates };
}

test('loadOrInitializeApplicantProfile inserts only live public.profiles columns and keeps email/avatar from auth.users', async () => {
  const { client, upserts } = createMockProfileClient({
    initialProfile: null,
  });

  const authUser = {
    id: 'user-123',
    email: 'verified.applicant@example.invalid',
    email_confirmed_at: '2026-12-22T00:00:00.000Z',
    app_metadata: { provider: 'google' },
    user_metadata: {
      full_name: 'Nimal Perera',
      avatar_url: 'https://lh3.googleusercontent.com/photo',
    },
  } as unknown as Parameters<typeof loadOrInitializeApplicantProfile>[1];

  const result = await loadOrInitializeApplicantProfile(client, authUser);

  assert.equal(upserts.length, 1);
  assert.deepEqual(Object.keys(upserts[0] ?? {}).sort(), ['full_name', 'id', 'preferred_language']);
  assert.equal('email' in (upserts[0] ?? {}), false);
  assert.equal('avatar_url' in (upserts[0] ?? {}), false);
  assert.equal('oauth_display_name' in (upserts[0] ?? {}), false);
  assert.equal(result.profileRecordFound, true);
  assert.equal(result.profile.email, 'verified.applicant@example.invalid');
  assert.equal(result.profile.emailVerified, true);
  assert.equal(result.profile.avatarUrl, 'https://lh3.googleusercontent.com/photo');
  assert.ok(AUTHORITATIVE_PROFILES_SELECT.includes('phone_e164'));
  assert.equal(AUTHORITATIVE_PROFILES_SELECT.includes('email'), false);
  assert.equal(AUTHORITATIVE_PROFILES_SELECT.includes('avatar_url'), false);
});

test('loadOrInitializeApplicantProfile never writes nonexistent email column on existing profile and only backfills empty full_name', async () => {
  const { client, updates } = createMockProfileClient({
    initialProfile: {
      id: 'user-456',
      full_name: 'Saved Name',
      phone_e164: '+94771112222',
      phone_verified_at: null,
      preferred_language: 'en',
      created_at: '2026-12-20T00:00:00.000Z',
      updated_at: '2026-12-20T00:00:00.000Z',
    },
  });

  const authUser = {
    id: 'user-456',
    email: 'auth.only@example.invalid',
    email_confirmed_at: '2026-12-20T00:00:00.000Z',
    app_metadata: { provider: 'google' },
    user_metadata: {
      full_name: 'Google Name',
      avatar_url: 'https://lh3.googleusercontent.com/avatar-456',
    },
  } as unknown as Parameters<typeof loadOrInitializeApplicantProfile>[1];

  const result = await loadOrInitializeApplicantProfile(client, authUser);

  assert.equal(updates.length, 0);
  assert.equal(result.profileRecordFound, true);
  assert.equal(result.profile.email, 'auth.only@example.invalid');
  assert.equal(result.profile.displayName, 'Saved Name');
  assert.equal(result.profile.phoneNumber, '+94771112222');
  assert.equal(result.profile.phoneVerified, false);
  assert.equal(result.profile.avatarUrl, 'https://lh3.googleusercontent.com/avatar-456');

  const emptyNameMock = createMockProfileClient({
    initialProfile: {
      id: 'user-457',
      full_name: '   ',
      phone_e164: null,
      phone_verified_at: null,
      preferred_language: 'si',
      created_at: '2026-12-20T00:00:00.000Z',
      updated_at: '2026-12-20T00:00:00.000Z',
    },
  });
  const backfilled = await loadOrInitializeApplicantProfile(emptyNameMock.client, {
    ...authUser,
    id: 'user-457',
  });
  assert.equal(emptyNameMock.updates.length, 1);
  assert.deepEqual(emptyNameMock.updates[0], { full_name: 'Google Name' });
  assert.equal(backfilled.profile.displayName, 'Google Name');
  assert.equal(backfilled.profile.preferredLanguage, 'si');
});

test('loadOrInitializeApplicantProfile never hides verified auth user when profiles query fails', async () => {
  const { client } = createMockProfileClient({
    initialProfile: null,
    selectError: { code: '42501', message: 'permission denied for table profiles' },
  });

  const authUser = {
    id: 'user-789',
    email: 'rls.fallback@example.invalid',
    email_confirmed_at: '2026-12-21T00:00:00.000Z',
    app_metadata: { provider: 'google' },
    identities: [
      {
        provider: 'google',
        identity_data: { picture: 'https://lh3.googleusercontent.com/fallback-avatar' },
      },
    ],
    user_metadata: { full_name: 'Fallback User' },
  } as unknown as Parameters<typeof loadOrInitializeApplicantProfile>[1];

  const result = await loadOrInitializeApplicantProfile(client, authUser);

  assert.equal(result.profileSyncStatus, 'fallback');
  assert.equal(result.profile.userId, 'user-789');
  assert.equal(result.profile.email, 'rls.fallback@example.invalid');
  assert.equal(result.profile.emailVerified, true);
  assert.equal(result.profile.avatarUrl, 'https://lh3.googleusercontent.com/fallback-avatar');
  assert.equal(result.profile.displayName, 'Fallback User');
});

test('setOrReplaceSetCookie deduplicates same-name cookies and serializeCookie forwards expires', () => {
  const headers = new Map<string, string | string[]>();
  const mockRes = {
    getHeader: (k: string) => headers.get(k),
    setHeader: (k: string, v: string | string[]) => {
      headers.set(k, v);
    },
  } as unknown as Parameters<typeof setOrReplaceSetCookie>[0];

  const exp = new Date('2027-01-01T00:00:00.000Z');
  const first = serializeCookie('sb-test-auth-token.0', 'old-value', {
    path: '/',
    expires: exp,
    secure: true,
    sameSite: 'none',
    httpOnly: true,
  });
  const second = serializeCookie('sb-test-auth-token.0', 'new-value', {
    path: '/',
    maxAge: 3600,
    secure: true,
    sameSite: 'none',
    httpOnly: true,
  });
  const other = serializeCookie('sb-test-auth-token.1', 'chunk-1', {
    path: '/',
    maxAge: 3600,
    secure: true,
    sameSite: 'none',
    httpOnly: true,
  });

  assert.ok(first.includes(`Expires=${exp.toUTCString()}`));
  setOrReplaceSetCookie(mockRes, 'sb-test-auth-token.0', first);
  setOrReplaceSetCookie(mockRes, 'sb-test-auth-token.1', other);
  setOrReplaceSetCookie(mockRes, 'sb-test-auth-token.0', second);

  const list = headers.get('Set-Cookie') as string[];
  assert.equal(list.length, 2);
  assert.ok(list.some((entry) => entry.startsWith('sb-test-auth-token.0=new-value')));
  assert.ok(list.some((entry) => entry.startsWith('sb-test-auth-token.1=chunk-1')));
});

test('buildIframeSafeCookieOptions uses SameSite=Lax HttpOnly cookies across HTTP and HTTPS', () => {
  const httpsReq = {
    headers: { 'x-forwarded-proto': 'https' },
    protocol: 'http',
  } as unknown as Parameters<typeof buildIframeSafeCookieOptions>[0];
  const httpReq = {
    headers: { host: 'localhost:3000' },
    protocol: 'http',
  } as unknown as Parameters<typeof buildIframeSafeCookieOptions>[0];

  const httpsOpts = buildIframeSafeCookieOptions(httpsReq);
  assert.equal(httpsOpts.sameSite, 'lax');
  assert.equal(httpsOpts.httpOnly, true);
  assert.equal(httpsOpts.secure, true);
  assert.equal(httpsOpts.path, '/');

  const httpOpts = buildIframeSafeCookieOptions(httpReq);
  assert.equal(httpOpts.sameSite, 'lax');
  assert.equal(httpOpts.httpOnly, true);
  assert.equal(httpOpts.secure, false);
});

test('mapProfileFromSources ignores spoofed user_metadata.email_verified without authoritative confirmation timestamp', () => {
  const spoofed = mapProfileFromSources({
    authUser: {
      id: 'user-spoof',
      email: 'unverified@example.invalid',
      email_confirmed_at: null,
      confirmed_at: null,
      user_metadata: {
        email_verified: true,
        full_name: 'Unverified User',
      },
    },
    profileRow: null,
    confirmedLegalName: null,
    activeApplication: null,
  });
  assert.equal(spoofed.emailVerified, false);
  assert.equal(spoofed.email, 'unverified@example.invalid');
});

test('hasSupabaseSessionCookies distinguishes auth token cookies from PKCE code-verifier cookies', () => {
  const onlyVerifierReq = {
    headers: {
      cookie: 'sb-iuaezgsihmpenjtswzwa-auth-token-code-verifier=abc123; other=1',
    },
  } as unknown as Parameters<typeof hasSupabaseSessionCookies>[0];
  assert.equal(hasSupabaseSessionCookies(onlyVerifierReq), false);

  const sessionChunkReq = {
    headers: {
      cookie: 'sb-iuaezgsihmpenjtswzwa-auth-token.0=chunk0; other=1',
    },
  } as unknown as Parameters<typeof hasSupabaseSessionCookies>[0];
  assert.equal(hasSupabaseSessionCookies(sessionChunkReq), true);
});

test('deriveAuthLifecycleState distinguishes initializing, authenticated fallback, recoverable_error, and guest', () => {
  assert.equal(
    deriveAuthLifecycleState({ isLoading: true, isError: false, session: undefined }),
    'initializing',
  );
  assert.equal(
    deriveAuthLifecycleState({ isLoading: false, isError: true, session: undefined }),
    'recoverable_error',
  );
  assert.equal(
    deriveAuthLifecycleState({
      isLoading: false,
      isError: false,
      session: {
        status: 'authenticated',
        authenticated: true,
        supabaseAuthConfigured: true,
        oauthCallbackUrl: 'https://example.invalid/auth/callback',
        profile: {
          userId: 'u-1',
          displayName: 'Test User',
          legalName: null,
          email: 'user@example.invalid',
          emailVerified: true,
          avatarUrl: null,
          phoneNumber: null,
          phoneVerified: false,
          phoneVerifiedAt: null,
          preferredLanguage: 'en',
          appearancePreference: 'system',
          authenticationProvider: 'google',
          applicationStatus: null,
          currentApplicationId: null,
          createdAt: null,
          updatedAt: null,
        },
        profileSyncStatus: 'fallback',
        profileRecordFound: false,
        guest: {
          sessionActive: false,
          acceptedCount: 0,
          remainingMessages: 3,
          limit: 3,
          limitReached: false,
          expiresAtIso: null,
        },
        configIssues: [],
        notice: 'Sync failed',
      },
    }),
    'authenticated',
  );
  assert.equal(
    deriveAuthLifecycleState({
      isLoading: false,
      isError: false,
      session: {
        status: 'signed_out',
        authenticated: false,
        supabaseAuthConfigured: true,
        oauthCallbackUrl: 'https://example.invalid/auth/callback',
        profile: null,
        guest: {
          sessionActive: false,
          acceptedCount: 0,
          remainingMessages: 3,
          limit: 3,
          limitReached: false,
          expiresAtIso: null,
        },
        configIssues: [],
        notice: null,
      },
    }),
    'guest',
  );
});

test('Auth routes, server root callback redirect, and CSP img-src hardening contracts', () => {
  const routesSource = fs.readFileSync(
    path.resolve(process.cwd(), 'server/routes/phase04-routes.ts'),
    'utf8',
  );
  assert.ok(routesSource.includes("app.get('/api/dev/auth-diagnostics'"));
  assert.ok(routesSource.includes("config.nodeEnv === 'production'"));
  assert.ok(routesSource.includes('flowId ? { flowId } : undefined'));

  const serverSource = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
  assert.ok(serverSource.includes('/auth/callback'));
  assert.ok(serverSource.includes('sb_flow_id'));

  const headersSource = fs.readFileSync(
    path.resolve(process.cwd(), 'server/security/headers.ts'),
    'utf8',
  );
  assert.ok(headersSource.includes('https://lh3.googleusercontent.com'));
  assert.ok(headersSource.includes('https://*.googleusercontent.com'));
  assert.equal(/img-src[^"]*https:(?!\/\/)/.test(headersSource), false);

  const clientSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/lib/supabase/client.ts'),
    'utf8',
  );
  assert.ok(clientSource.includes('persistSession: false'));
  assert.ok(clientSource.includes('detectSessionInUrl: false'));
  assert.ok(typeof buildApplicantContext === 'function');
});
