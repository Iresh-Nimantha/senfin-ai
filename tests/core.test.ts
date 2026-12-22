import test from 'node:test';
import assert from 'node:assert/strict';
import { detectUserIntent } from '../src/lib/agent/intent';
import {
  activateOnboardingState,
  createIdleOnboardingState,
  mapDbStageToDefaultUiStage,
  mapUiStageToDbStage,
  pauseOnboardingState,
  setOnboardingUiStage,
  UI_ONBOARDING_STAGES,
} from '../src/lib/onboarding/stage-mapping';
import { isForbiddenClientKey } from '../src/lib/config/env';
import {
  redactPotentialPii,
  sanitizeExternalUrl,
  sanitizeSearchInput,
} from '../src/lib/security/sanitize';
import { AUTHORITATIVE_TABLES } from '../src/lib/supabase/types';
import {
  chatRequestSchema,
  complianceConfirmationSchema,
  DB_STAGES,
} from '../src/lib/validation/schemas';

test('general CDS questions never accidentally activate onboarding', () => {
  const result = detectUserIntent(
    'What documents are required to open a CDS account?',
    false,
  );
  assert.equal(result.shouldActivateOnboarding, false);
  assert.equal(result.intent, 'documents_inquiry');
});

test('explicit registration intent activates onboarding', () => {
  const result = detectUserIntent('I want to start a new CDS account registration.', false);
  assert.equal(result.shouldActivateOnboarding, true);
  assert.equal(result.intent, 'start_registration');
});

test('general questions during active onboarding pause without losing state', () => {
  const result = detectUserIntent('How do investment advisers help?', true);
  assert.equal(result.intent, 'broker_adviser_inquiry');
  assert.equal(result.shouldPauseOnboarding, true);

  const initial = activateOnboardingState(createIdleOnboardingState(), '2026-12-22T00:00:00Z');
  const advanced = setOnboardingUiStage(initial, 'extraction_comparison', '2026-12-22T00:01:00Z');
  const paused = pauseOnboardingState(advanced, '2026-12-22T00:02:00Z');
  assert.equal(paused.status, 'paused');
  assert.equal(paused.currentUiStage, 'extraction_comparison');
  assert.equal(paused.mappedDbStage, 'complete');

  const resumed = activateOnboardingState(paused, '2026-12-22T00:03:00Z');
  assert.equal(resumed.status, 'active');
  assert.equal(resumed.currentUiStage, 'extraction_comparison');
});

test('all 5 UI stages map strictly to authoritative DB stages verify, complete, review', () => {
  assert.equal(UI_ONBOARDING_STAGES.length, 5);
  for (const stage of UI_ONBOARDING_STAGES) {
    const dbStage = mapUiStageToDbStage(stage.id);
    assert.ok(DB_STAGES.includes(dbStage), `Unsupported DB stage: ${dbStage}`);
  }
  assert.equal(mapUiStageToDbStage('identity_contact'), 'verify');
  assert.equal(mapUiStageToDbStage('document_collection'), 'verify');
  assert.equal(mapUiStageToDbStage('extraction_comparison'), 'complete');
  assert.equal(mapUiStageToDbStage('missing_info_validation'), 'complete');
  assert.equal(mapUiStageToDbStage('review_consent_submission'), 'review');
  assert.equal(mapDbStageToDefaultUiStage('review'), 'review_consent_submission');
});

test('authoritative table list preserves all 22 shared Supabase tables', () => {
  assert.equal(AUTHORITATIVE_TABLES.length, 22);
  assert.ok(AUTHORITATIVE_TABLES.includes('profiles'));
  assert.ok(AUTHORITATIVE_TABLES.includes('onboarding_applications'));
  assert.ok(AUTHORITATIVE_TABLES.includes('application_details'));
  assert.ok(AUTHORITATIVE_TABLES.includes('senfin_extracted_fields'));
  assert.ok(AUTHORITATIVE_TABLES.includes('broker_decision_requests'));
  assert.ok(AUTHORITATIVE_TABLES.includes('admin_profiles'));
  assert.ok(AUTHORITATIVE_TABLES.includes('admin_role_permissions'));
});

test('secret boundary rejects privileged keys in client code', () => {
  assert.equal(isForbiddenClientKey('GROQ_API_KEY'), true);
  assert.equal(isForbiddenClientKey('SUPABASE_SERVICE_ROLE_KEY'), true);
  assert.equal(isForbiddenClientKey('VITE_SUPABASE_URL'), false);
  assert.equal(isForbiddenClientKey('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), false);
});

test('URL sanitizer blocks unsafe protocols and allows https/http/mailto', () => {
  assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeExternalUrl('https://senfin.lk/guide'), 'https://senfin.lk/guide');
  assert.equal(sanitizeExternalUrl('mailto:info@senfin.lk'), 'mailto:info@senfin.lk');
  assert.equal(sanitizeExternalUrl('#section-1'), '#section-1');
});

test('PII redaction masks Sri Lankan NIC and email strings', () => {
  const sample = 'Applicant NIC 199512345678 and old 951234567V email test@example.com';
  const redacted = redactPotentialPii(sample);
  assert.equal(redacted.includes('199512345678'), false);
  assert.equal(redacted.includes('951234567V'), false);
  assert.equal(redacted.includes('test@example.com'), false);
  assert.equal(sanitizeSearchInput('cds\u0000query'), 'cdsquery');
});

test('Zod schemas enforce message bounds and explicit user consent', () => {
  assert.equal(
    chatRequestSchema.safeParse({ conversationId: 'c1', message: '   ' }).success,
    false,
  );
  assert.equal(
    chatRequestSchema.safeParse({ conversationId: 'c1', message: 'Hello Senfin' }).success,
    true,
  );
  assert.equal(
    complianceConfirmationSchema.safeParse({
      questionKey: 'pep_status',
      userConfirmed: false,
      confirmedAtIso: '2026-12-22T00:00:00.000Z',
    }).success,
    false,
  );
});
