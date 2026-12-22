import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deriveIdentityView,
  stripClientVerificationFlags,
} from '../src/lib/auth/identity';
import {
  buildExtractionIdempotencyKey,
  reconcileExtractionCandidates,
} from '../src/lib/documents/extraction';
import { validateMemoryContent } from '../src/lib/memory/policy';
import { REGISTRATION_FIELD_REGISTRY } from '../src/lib/onboarding/field-registry';
import {
  isApplicationStatusEditableByApplicant,
  mapUiStageToDbStage,
  UI_ONBOARDING_STAGES,
} from '../src/lib/onboarding/stage-mapping';
import {
  buildScopedStoragePath,
  detectSignatureMime,
  isPathOwnedByUser,
} from '../src/lib/storage/policy';
import {
  APPLICATION_STATUSES,
  PROTECTED_SUBMITTED_STATUSES,
} from '../src/lib/supabase/types';
import {
  assertResourceOwnership,
  AuthorizationError,
} from '../server/auth/session';

test('identity view separates Google display name, legal name, entered phone, and verified phone', () => {
  const view = deriveIdentityView(
    {
      id: 'user-1',
      full_name: 'Google User',
      confirmed_legal_name: 'Confirmed Legal Name',
      phone_e164: '+94779999999',
      phone_verified_at: '2026-12-22T00:00:00Z',
      entered_phone_number: '+94771234567',
      phone_verification_method: 'linked_google_phone_otp',
      identity_verification_status: 'phone_verified',
      preferred_language: 'si',
      created_at: '2026-12-22T00:00:00Z',
      updated_at: null,
    },
    {
      email: 'user@example.com',
      user_metadata: { full_name: 'Google User' },
    },
  );

  assert.equal(view.oauthDisplayName, 'Google User');
  assert.equal(view.confirmedLegalName, 'Confirmed Legal Name');
  assert.equal(view.authenticatedEmail, 'user@example.com');
  assert.equal(view.enteredPhoneNumber, '+94779999999');
  assert.equal(view.verifiedPhoneNumber, '+94779999999');
  assert.equal(view.identityVerificationStatus, 'phone_verified');
});

test('client payload stripping blocks self-verification and staff role escalation', () => {
  const cleaned = stripClientVerificationFlags({
    entered_phone_number: '+94771234567',
    preferred_language: 'ta',
    confirmed_legal_name: 'Spoofed Name',
    verified_phone_number: '+94771234567',
    identity_verification_status: 'verified',
    is_admin: true,
    role: 'superadmin',
  });

  assert.deepEqual(cleaned, {
    entered_phone_number: '+94771234567',
    preferred_language: 'ta',
  });
});

test('conversational memory rejects raw NIC, bank numbers, OTPs, and base64 images', () => {
  assert.equal(validateMemoryContent('Prefers Sinhala reminders').allowed, true);
  assert.equal(validateMemoryContent('NIC is 199512345678').allowed, false);
  assert.equal(validateMemoryContent('Old NIC 951234567V').allowed, false);
  assert.equal(validateMemoryContent('Account 001234567890').allowed, false);
  assert.equal(validateMemoryContent('OTP: 482910').allowed, false);
  assert.equal(validateMemoryContent('data:image/png;base64,iVBORw0KGgo=').allowed, false);
});

test('extraction reconciliation preserves conflicts and locks confirmed fields', () => {
  const conflict = reconcileExtractionCandidates('full_legal_name', [
    {
      fieldKey: 'full_legal_name',
      extractionMethod: 'ocr',
      rawValue: 'A. B. Perera',
      normalizedValue: 'A. B. Perera',
      confidence: 0.84,
    },
    {
      fieldKey: 'full_legal_name',
      extractionMethod: 'groq_vision',
      rawValue: 'A. D. Perera',
      normalizedValue: 'A. D. Perera',
      confidence: 0.91,
    },
  ]);
  assert.equal(conflict.status, 'conflict');
  assert.equal(conflict.canAutoApply, false);

  const locked = reconcileExtractionCandidates(
    'full_legal_name',
    [
      {
        fieldKey: 'full_legal_name',
        extractionMethod: 'groq_vision',
        rawValue: 'New Value',
        normalizedValue: 'New Value',
        confidence: 0.99,
      },
    ],
    {
      id: 'ext-1',
      application_id: 'app-1',
      document_id: 'doc-1',
      field_key: 'full_legal_name',
      normalized_value: 'Confirmed Name',
      confidence: 1,
      source: 'manual_entry',
      confirmed: true,
      confirmed_at: '2026-12-22T00:00:00Z',
    },
  );
  assert.equal(locked.status, 'locked_confirmed');
  assert.equal(locked.canAutoApply, false);

  const key = buildExtractionIdempotencyKey('doc-1', 2, 'groq_vision', 'v1.0');
  assert.equal(key, 'doc-1:r2:groq_vision:v1.0');
});

test('storage helpers validate magic bytes and prevent cross-user path access', () => {
  assert.equal(
    detectSignatureMime(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d])),
    'application/pdf',
  );
  assert.equal(detectSignatureMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(
    detectSignatureMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
    'image/png',
  );
  assert.equal(detectSignatureMime(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), null);

  const path = buildScopedStoragePath('user-a', 'app-1', 'doc-1', 'pdf');
  assert.equal(path, 'user-a/app-1/doc-1.pdf');
  assert.equal(isPathOwnedByUser(path, 'user-a'), true);
  assert.equal(isPathOwnedByUser(path, 'user-b'), false);
  assert.equal(isPathOwnedByUser('user-a/../user-b/doc.pdf', 'user-a'), false);
});

test('all 8 authoritative statuses respect submitted immutability and 5-stage labels match spec', () => {
  assert.equal(APPLICATION_STATUSES.length, 8);
  assert.deepEqual(
    UI_ONBOARDING_STAGES.map((s) => s.shortLabel),
    ['Verify', 'Upload', 'Analyze', 'Complete', 'Review and submit'],
  );
  assert.equal(mapUiStageToDbStage('identity_contact'), 'verify');
  assert.equal(mapUiStageToDbStage('document_collection'), 'verify');
  assert.equal(mapUiStageToDbStage('extraction_comparison'), 'complete');
  assert.equal(mapUiStageToDbStage('missing_info_validation'), 'complete');
  assert.equal(mapUiStageToDbStage('review_consent_submission'), 'review');

  for (const status of PROTECTED_SUBMITTED_STATUSES) {
    assert.equal(isApplicationStatusEditableByApplicant(status), false);
  }
  assert.equal(isApplicationStatusEditableByApplicant('draft'), true);
});

test('registration field registry covers all 11 categories with EN/SI/TA labels and no auto-confirm', () => {
  const categories = new Set(REGISTRATION_FIELD_REGISTRY.map((f) => f.category));
  assert.equal(categories.size, 11);
  for (const field of REGISTRATION_FIELD_REGISTRY) {
    assert.ok(field.labels.en && field.labels.si && field.labels.ta);
    assert.equal(field.allowAutoConfirm, false);
  }
  const tin = REGISTRATION_FIELD_REGISTRY.find((f) => f.fieldKey === 'tin_number');
  assert.equal(tin?.requirementStatus, 'pending_confirmation');
});

test('ownership assertion rejects Applicant B accessing Applicant A resource', () => {
  assert.doesNotThrow(() => assertResourceOwnership('applicant-a', 'applicant-a'));
  assert.throws(
    () => assertResourceOwnership('applicant-a', 'applicant-b'),
    (error: unknown) => error instanceof AuthorizationError && error.statusCode === 403,
  );
});
