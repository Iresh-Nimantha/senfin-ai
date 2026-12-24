import assert from 'node:assert/strict';
import test from 'node:test';
import { buildVerificationStatusForUser } from '../server/auth/phone-verification-service';
import {
  evaluateProtectedAction,
  type ProtectedActionName,
} from '../server/auth/verification-guard';
import { buildContextualSuggestions } from '../server/services/applicant-context-service';
import { UI_DICTIONARIES } from '../src/lib/i18n/dictionaries';
import { maskPhoneNumber, normalizePhoneNumber } from '../src/lib/phone/normalization';
import {
  deriveVerificationLevel,
  PHONE_VERIFICATION_STATES,
  VERIFICATION_LEVELS,
} from '../src/lib/phone/state-machine';

test('Sri Lankan mobile normalization accepts standard formats and returns strict E.164', () => {
  const inputs = [
    '0771234567',
    '771234567',
    '+94771234567',
    '0094771234567',
    '077-123 4567',
    '(077) 123-4567',
  ];

  for (const input of inputs) {
    const res = normalizePhoneNumber(input);
    assert.equal(res.ok, true, `Expected ${input} to normalize cleanly`);
    if (res.ok) {
      assert.equal(res.e164, '+94771234567');
      assert.equal(res.country, 'LK');
      assert.equal(res.masked, '+94 77 ••• ••67');
    }
  }
});

test('Phone normalization rejects empty, malformed, landline, and unsupported international numbers', () => {
  assert.equal(normalizePhoneNumber('   ').ok, false);
  const empty = normalizePhoneNumber('');
  assert.equal(!empty.ok && empty.code, 'EMPTY_PHONE');

  const malformed = normalizePhoneNumber('077abc4567');
  assert.equal(malformed.ok, false);
  assert.equal(!malformed.ok && malformed.code, 'INVALID_FORMAT');

  const landline = normalizePhoneNumber('0112345678');
  assert.equal(landline.ok, false);
  assert.equal(!landline.ok && landline.code, 'NOT_MOBILE');

  const foreign = normalizePhoneNumber('+14155552671');
  assert.equal(foreign.ok, false);
  assert.equal(!foreign.ok && foreign.code, 'UNSUPPORTED_COUNTRY');
});

test('maskPhoneNumber hides full digits safely across E.164 and short/missing values', () => {
  assert.equal(maskPhoneNumber('+94771234567'), '+94 77 ••• ••67');
  assert.equal(maskPhoneNumber(null), '••••');
  assert.equal(maskPhoneNumber('1234'), '••••');
  const masked = maskPhoneNumber('+94719876543');
  assert.ok(!masked.includes('98765'));
  assert.ok(masked.endsWith('43'));
});

test('Verification state machine exposes all 12 explicit states and derives Levels 0-5 accurately', () => {
  assert.equal(PHONE_VERIFICATION_STATES.length, 12);
  assert.ok(PHONE_VERIFICATION_STATES.includes('unverified'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('requesting_code'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('code_sent'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('verifying'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('verified'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('invalid_code'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('expired_code'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('rate_limited'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('delivery_failed'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('number_conflict'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('session_expired'));
  assert.ok(PHONE_VERIFICATION_STATES.includes('verification_failed'));

  assert.equal(
    deriveVerificationLevel({ isAuthenticated: false, phoneVerified: false }),
    VERIFICATION_LEVELS.GUEST,
  );
  assert.equal(
    deriveVerificationLevel({ isAuthenticated: true, phoneVerified: false }),
    VERIFICATION_LEVELS.AUTHENTICATED_GOOGLE,
  );
  assert.equal(
    deriveVerificationLevel({ isAuthenticated: true, phoneVerified: true }),
    VERIFICATION_LEVELS.VERIFIED_MOBILE,
  );
  assert.equal(
    deriveVerificationLevel({
      isAuthenticated: true,
      phoneVerified: true,
      hasValidatedDocuments: true,
    }),
    VERIFICATION_LEVELS.DOCUMENTS_VALIDATED,
  );
  assert.equal(
    deriveVerificationLevel({
      isAuthenticated: true,
      phoneVerified: true,
      hasConfirmedApplication: true,
    }),
    VERIFICATION_LEVELS.APPLICANT_CONFIRMED,
  );
  assert.equal(
    deriveVerificationLevel({
      isAuthenticated: true,
      phoneVerified: true,
      brokerIdentityVerified: true,
    }),
    VERIFICATION_LEVELS.BROKER_IDENTITY_VERIFIED,
  );
});

test('evaluateProtectedAction enforces guest, Level 1 phone gate, ownership, lock, and security gates', () => {
  const gatedActions: ProtectedActionName[] = [
    'start_registration',
    'upload_private_documents',
    'run_document_extraction',
    'confirm_registration_fields',
    'submit_application',
    'communicate_with_staff',
  ];

  // Guest can only ask public questions
  assert.equal(
    evaluateProtectedAction('ask_public_questions', {
      isAuthenticated: false,
      phoneVerified: false,
      ownsApplication: false,
      applicationEditable: false,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    }).allowed,
    true,
  );
  assert.equal(
    evaluateProtectedAction('access_profile', {
      isAuthenticated: false,
      phoneVerified: false,
      ownsApplication: false,
      applicationEditable: false,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    }).httpStatus,
    401,
  );

  // Level 1 Google-only user can access profile/conversations but is blocked from onboarding
  assert.equal(
    evaluateProtectedAction('access_own_conversations', {
      isAuthenticated: true,
      phoneVerified: false,
      ownsApplication: false,
      applicationEditable: false,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    }).allowed,
    true,
  );
  for (const action of gatedActions) {
    const decision = evaluateProtectedAction(action, {
      isAuthenticated: true,
      phoneVerified: false,
      ownsApplication: true,
      applicationEditable: true,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    });
    assert.equal(decision.allowed, false, `Expected ${action} to be blocked without phone OTP`);
    assert.equal(decision.httpStatus, 403);
    assert.equal(decision.reasonCode, 'PHONE_VERIFICATION_REQUIRED');
  }

  // Wrong owner is rejected even if phone verified
  const ownershipDecision = evaluateProtectedAction('upload_private_documents', {
    isAuthenticated: true,
    phoneVerified: true,
    ownsApplication: false,
    applicationEditable: true,
    liveOnboardingEnabled: true,
    documentUploadsEnabled: true,
  });
  assert.equal(ownershipDecision.httpStatus, 403);
  assert.equal(ownershipDecision.reasonCode, 'APPLICATION_OWNERSHIP_REQUIRED');

  // Submitted (non-editable) application blocks mutations with 409, permits staff chat
  assert.equal(
    evaluateProtectedAction('submit_application', {
      isAuthenticated: true,
      phoneVerified: true,
      ownsApplication: true,
      applicationEditable: false,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    }).httpStatus,
    409,
  );
  assert.equal(
    evaluateProtectedAction('communicate_with_staff', {
      isAuthenticated: true,
      phoneVerified: true,
      ownsApplication: true,
      applicationEditable: false,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: true,
    }).allowed,
    true,
  );

  // Security gates block live onboarding & uploads independently
  assert.equal(
    evaluateProtectedAction('start_registration', {
      isAuthenticated: true,
      phoneVerified: true,
      ownsApplication: true,
      applicationEditable: true,
      liveOnboardingEnabled: false,
      documentUploadsEnabled: false,
    }).reasonCode,
    'SECURITY_GATE_ACTIVE',
  );
  assert.equal(
    evaluateProtectedAction('upload_private_documents', {
      isAuthenticated: true,
      phoneVerified: true,
      ownsApplication: true,
      applicationEditable: true,
      liveOnboardingEnabled: true,
      documentUploadsEnabled: false,
    }).reasonCode,
    'UPLOAD_SECURITY_GATE_ACTIVE',
  );
});

test('buildVerificationStatusForUser masks phone numbers and keeps human-assisted contract disabled', () => {
  const guestStatus = buildVerificationStatusForUser({
    authUser: null,
    profilePhoneE164: null,
    profilePhoneVerifiedAt: null,
    hasActiveApplication: false,
  });
  assert.equal(guestStatus.isAuthenticated, false);
  assert.equal(guestStatus.verificationLevel, 0);
  assert.equal(guestStatus.humanAssistedVerificationEnabled, false);
  assert.equal(guestStatus.nextVerificationAction, 'sign_in_google');

  const unverifiedUser = {
    id: '00000000-0000-0000-0000-000000000001',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-12-01T00:00:00.000Z',
  } as const;

  const level1 = buildVerificationStatusForUser({
    authUser: unverifiedUser,
    profilePhoneE164: '+94771234567',
    profilePhoneVerifiedAt: null,
    hasActiveApplication: false,
  });
  assert.equal(level1.phoneVerified, false);
  assert.equal(level1.verificationLevel, 1);
  assert.equal(level1.phoneVerificationRequired, true);
  assert.equal(level1.maskedPhoneNumber, '+94 77 ••• ••67');
  assert.equal(level1.nextVerificationAction, 'verify_mobile_number');
  assert.ok(!JSON.stringify(level1).includes('+94771234567'));

  const stale = buildVerificationStatusForUser({
    authUser: unverifiedUser,
    profilePhoneE164: '+94771234567',
    profilePhoneVerifiedAt: '2026-12-20T00:00:00.000Z',
    hasActiveApplication: false,
  });
  assert.equal(stale.phoneVerified,false);
  const level2 = buildVerificationStatusForUser({
    authUser: {...unverifiedUser, phone:'94771234567',phone_confirmed_at:'2026-12-20T00:00:00.000Z'},
    profilePhoneE164: '+94771234567',
    profilePhoneVerifiedAt: '2026-12-20T00:00:00.000Z',
    hasActiveApplication: false,
  });
  assert.equal(level2.phoneVerified, true);
  assert.equal(level2.verificationLevel, 2);
  assert.equal(level2.verificationState, 'verified');
  assert.equal(level2.verificationMethod, 'supabase_phone_otp');
  assert.equal(level2.humanAssistedVerificationEnabled, false);
  assert.ok(!JSON.stringify(level2).includes('+94771234567'));
});

test('Level 1 Google user receives registration suggestions without upload or duplicate prompts', () => {
  const level1Suggestions = buildContextualSuggestions({
    authState: 'authenticated',
    isAuthenticated: true,
    userId: 'u-level1',
    displayName: 'Kavindi',
    preferredLanguage: 'en',
    phoneVerified: false,
    phoneVerificationRequired: true,
    maskedPhoneNumber: null,
    phoneVerifiedAt: null,
    verificationMethod: null,
    verificationState: 'unverified',
    nextVerificationAction: 'verify_mobile_number',
    hasApplication: false,
    applicationStatus: null,
    currentStage: null,
    uploadedDocumentTypes: [],
    extractionJobStatus: 'idle',
    confirmedFieldCategories: [],
    missingInformationCategories: [],
    hasAssignedAdviser: false,
    unreadNotificationCount: 0,
    allowedActions: ['ask_general_questions', 'verify_mobile_number'],
  });

  assert.ok(!level1Suggestions.some((s) => s.title.toLowerCase().includes('verify')));
  assert.ok(!level1Suggestions.some((s) => s.title.toLowerCase().includes('upload')));

  const level2Suggestions = buildContextualSuggestions({
    authState: 'authenticated',
    isAuthenticated: true,
    userId: 'u-level2',
    displayName: 'Kavindi',
    preferredLanguage: 'en',
    phoneVerified: true,
    phoneVerificationRequired: false,
    maskedPhoneNumber: '+94 77 ••• ••67',
    phoneVerifiedAt: '2026-12-20T00:00:00.000Z',
    verificationMethod: 'supabase_phone_otp',
    verificationState: 'verified',
    nextVerificationAction: 'proceed_to_onboarding',
    hasApplication: false,
    applicationStatus: null,
    currentStage: null,
    uploadedDocumentTypes: [],
    extractionJobStatus: 'idle',
    confirmedFieldCategories: [],
    missingInformationCategories: [],
    hasAssignedAdviser: false,
    unreadNotificationCount: 0,
    allowedActions: ['ask_general_questions', 'start_application'],
  });

  assert.ok(!level2Suggestions.some((s) => s.title.toLowerCase().includes('verify my mobile')));
  assert.ok(level2Suggestions.some((s) => s.title.toLowerCase().includes('start')));
});

test('EN, SI, and TA phoneVerification dictionaries contain identical non-empty keys', () => {
  const enKeys = Object.keys(UI_DICTIONARIES.en.phoneVerification).sort();
  for (const locale of ['en', 'si', 'ta'] as const) {
    const block = UI_DICTIONARIES[locale].phoneVerification;
    assert.deepEqual(Object.keys(block).sort(), enKeys);
    for (const key of enKeys) {
      const value = block[key as keyof typeof block];
      assert.ok(typeof value === 'string' && value.trim().length > 0, `Empty ${locale}.${key}`);
    }
  }
});

test('Supabase test OTP uses phone_change and only confirms the matching signed-in user and number', async () => {
  const { verifyPhoneVerificationOtp } = await import('../server/auth/phone-verification-service');
  type Input = Parameters<typeof verifyPhoneVerificationOtp>[0];
  const phone = '94771234567';
  const otpToken = '123456';
  for (const mode of ['success', 'invalid', 'expired', 'different-user', 'different-phone', 'unconfirmed']) {
    const user = {
      id: mode === 'different-user' ? 'other' : 'qa',
      phone: mode === 'different-phone' ? '94771234568' : phone,
      phone_confirmed_at: mode === 'unconfirmed' ? null : '2026-01-01T00:00:00Z',
    };
    let synced = false;
    let request: unknown;
    const client = {
      auth: {
        verifyOtp: async (input: unknown) => {
          request = input;
          return { data: { user }, error: ['expired', 'invalid'].includes(mode) ? { message: mode } : null };
        },
        getUser: async () => ({ data: { user }, error: null }),
      },
      from: () => ({
        insert: async () => ({}),
        update: () => ({ eq: async () => { synced = true; return {}; } }),
      }),
    } as unknown as Input['client'];
    const result = await verifyPhoneVerificationOtp({
      client, authUser: { id: 'qa' } as Input['authUser'], rawPhone: phone, otpToken,
    });
    assert.deepEqual(request, { type: 'phone_change', phone: '+' + phone, token: otpToken });
    assert.equal(result.ok, mode === 'success', mode);
    assert.equal(synced, mode === 'success', mode);
    if (mode === 'expired') assert.equal(result.state, 'expired_code');
  }
});

test('An already confirmed Supabase phone does not prompt for a nonexistent change OTP', async () => {
  const { requestPhoneVerificationOtp } = await import('../server/auth/phone-verification-service');
  type Input = Parameters<typeof requestPhoneVerificationOtp>[0];
  const result = await requestPhoneVerificationOtp({
    client: {} as Input['client'],
    authUser: { id: 'qa', phone: '94771234567', phone_confirmed_at: '2026-01-01T00:00:00Z' } as Input['authUser'],
    rawPhone: '0771234567', ipKey: 'test',
  });
  assert.equal(result.state, 'verified');
  assert.equal(result.ok, true);
});
