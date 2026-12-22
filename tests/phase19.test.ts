import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  CONSOLIDATED_FAMILIES,
  getConsolidationStats,
  LEGACY_TO_CONSOLIDATED_FAMILY,
  resolveConsolidatedFamily,
} from '../src/components/generative-ui/consolidated/mapping.ts';
import { decodeSriLankanNic } from '../server/identity/nic-decoder.ts';
import { evaluateSelfieScreeningPolicy } from '../server/identity/selfie-screening-policy.ts';
import {
  extractConversationalCandidates,
  RESTRICTED_DECLARATION_FIELDS,
} from '../server/onboarding/conversational-extractor.ts';
import {
  buildSenfinSystemPrompt,
  SENFIN_PERSONA_VERSION,
} from '../server/agent/persona.ts';

test('Phase 19 UI consolidation maps all 63 legacy fixture types to 12 families', () => {
  const fixturesPath = path.resolve(process.cwd(), 'src/lib/generative-ui/fixtures.ts');
  const source = fs.readFileSync(fixturesPath, 'utf8');
  const fixtureTypes = [
    ...new Set([...source.matchAll(/type:\s*'([A-Za-z0-9_]+)'/g)].map((m) => m[1])),
  ];

  assert.equal(fixtureTypes.length, 63, 'Expected exactly 63 legacy Generative UI component types');
  assert.equal(Object.keys(CONSOLIDATED_FAMILIES).length, 12, 'Expected exactly 12 consolidated families');

  const unmapped: string[] = [];
  for (const typeName of fixtureTypes) {
    const family = resolveConsolidatedFamily(typeName);
    if (!family || !(family in CONSOLIDATED_FAMILIES)) {
      unmapped.push(typeName);
    }
  }
  assert.deepEqual(unmapped, [], `Unmapped legacy component types: ${unmapped.join(', ')}`);

  const stats = getConsolidationStats();
  assert.equal(stats.legacyCount, 63);
  assert.equal(stats.familyCount, 12);
  assert.equal(stats.reductionPercent, 81);
  assert.equal(Object.keys(LEGACY_TO_CONSOLIDATED_FAMILY).length, 63);
});

test('Sri Lankan NIC decoder parses old (9+V/X) and new (12-digit) synthetic test formats accurately', () => {
  const refDate = new Date('2026-12-22T00:00:00Z');

  // Synthetic test old male NIC: 1990, day 032 = Feb 1 (DRP calendar)
  const oldMale = decodeSriLankanNic('900321234v', {
    referenceDate: refDate,
    expectedDateOfBirth: '1990-02-01',
  });
  assert.equal(oldMale.ok, true);
  if (oldMale.ok) {
    assert.equal(oldMale.format, 'old_9_vx');
    assert.equal(oldMale.birthYear, 1990);
    assert.equal(oldMale.encodedGender, 'male');
    assert.equal(oldMale.encodedDateOfBirth, '1990-02-01');
    assert.equal(oldMale.ageYears, 36);
    assert.equal(oldMale.isAdult18Plus, true);
    assert.equal(oldMale.legacySuffix, 'V');
    assert.equal(oldMale.verificationStatus, 'encoded_not_verified');
    assert.equal(oldMale.dobCrossCheck, 'matches');
  }

  // Synthetic test new female NIC: 2000 (leap year), day 560 -> 060 = Feb 29
  const newFemale = decodeSriLankanNic('2000 5600 1234', {
    referenceDate: refDate,
    expectedDateOfBirth: '2000-03-01',
  });
  assert.equal(newFemale.ok, true);
  if (newFemale.ok) {
    assert.equal(newFemale.format, 'new_12_digit');
    assert.equal(newFemale.birthYear, 2000);
    assert.equal(newFemale.encodedGender, 'female');
    assert.equal(newFemale.encodedDateOfBirth, '2000-02-29');
    assert.equal(newFemale.legacySuffix, null);
    assert.equal(newFemale.verificationStatus, 'encoded_not_verified');
    assert.equal(newFemale.dobCrossCheck, 'mismatch');
  }

  // Non-leap year Feb 29 (day 60 in 1999) must be rejected
  const invalidLeap = decodeSriLankanNic('990601234V', { referenceDate: refDate });
  assert.equal(invalidLeap.ok, false);
  if (!invalidLeap.ok) {
    assert.equal(invalidLeap.reason, 'invalid_calendar_date');
  }

  // Malformed and out-of-range day-of-year inputs rejected
  assert.equal(decodeSriLankanNic('12345').ok, false);
  assert.equal(decodeSriLankanNic('199540001234').ok, false);
  assert.equal(decodeSriLankanNic('').ok, false);

  // Under-18 detection
  const minor = decodeSriLankanNic('201000101234', { referenceDate: refDate });
  assert.equal(minor.ok, true);
  if (minor.ok) {
    assert.equal(minor.isAdult18Plus, false);
    assert.equal(minor.ageYears, 16);
    assert.equal(minor.dobCrossCheck, 'missing');
  }
});

test('Selfie screening policy never auto-rejects on uncertain AI scores and preserves WhatsApp video verification', () => {
  const blurry = evaluateSelfieScreeningPolicy({
    faceCount: 1,
    imageClear: false,
    lightingAdequate: true,
    faceFullyVisible: true,
    syntheticRiskScore: null,
  });
  assert.equal(blurry.outcome, 'retake_requested');
  assert.equal(blurry.autoRejected, false);
  assert.equal(blurry.livenessProven, false);
  assert.equal(blurry.whatsappVideoVerificationRequired, true);
  assert.ok(blurry.retakeReasons.length >= 1);

  const uncertainAi = evaluateSelfieScreeningPolicy({
    faceCount: 1,
    imageClear: true,
    lightingAdequate: true,
    faceFullyVisible: true,
    syntheticRiskScore: 0.72,
  });
  assert.equal(uncertainAi.outcome, 'escalated_human_review');
  assert.equal(uncertainAi.riskScreeningClassification, 'probabilistic_risk_screening');
  assert.equal(uncertainAi.autoRejected, false);
  assert.equal(uncertainAi.requiresHumanReview, true);
  assert.equal(uncertainAi.livenessProven, false);
  assert.equal(uncertainAi.authenticityProven, false);
  assert.equal(uncertainAi.whatsappVideoVerificationRequired, true);

  const clean = evaluateSelfieScreeningPolicy({
    faceCount: 1,
    imageClear: true,
    lightingAdequate: true,
    faceFullyVisible: true,
    syntheticRiskScore: 0.08,
  });
  assert.equal(clean.outcome, 'ready_for_human_review');
  assert.equal(clean.requiresHumanReview, true);
  assert.equal(clean.whatsappVideoVerificationRequired, true);
  assert.equal(clean.livenessProven, false);
});

test('Conversational profile interpreter extracts only safe explicit candidates and never infers regulated declarations', () => {
  const res = extractConversationalCandidates(
    'I am a software engineer at an IT company. I live in Kandy and want to start long-term investing using my monthly salary.',
  );

  const byField = Object.fromEntries(res.candidates.map((c) => [c.field, c]));
  assert.equal(byField.occupation?.value, 'Software Engineer');
  assert.equal(byField.occupation?.state, 'suggested');
  assert.equal(byField.occupation?.requiresConfirmation, true);
  assert.equal(byField.employmentSector?.value, 'Information Technology');
  assert.equal(byField.currentTown?.value, 'Kandy');
  assert.equal(byField.sourceOfFunds?.value, 'Salary / Employment Income');
  assert.equal(byField.investmentObjective?.value, 'Long-term wealth growth');

  // Ensure none of the restricted compliance fields are ever extracted into candidates
  const candidateFields = new Set<string>(res.candidates.map((c) => c.field));
  for (const restricted of RESTRICTED_DECLARATION_FIELDS) {
    assert.equal(candidateFields.has(restricted), false, `Restricted field ${restricted} must never be inferred`);
  }
  assert.equal(res.restrictedNeverInferred.length, RESTRICTED_DECLARATION_FIELDS.length);
  assert.ok(res.restrictedNeverInferred.every((item) => item.requiresExplicitDeclaration));

  // Restricted mention triggers flag without auto-filling
  const regulated = extractConversationalCandidates(
    'I am not a PEP and my tax residency is Sri Lanka, I agree to terms.',
  );
  assert.equal(regulated.mentionedRestrictedDeclaration, true);
  assert.equal(regulated.candidates.length, 0);

  // Generic words like "beginner" must not become occupations
  const generic = extractConversationalCandidates('I am a beginner and I live in Sri Lanka.');
  assert.equal(generic.candidates.length, 0);
});

test('Phase 19 persona v1.1.0 enforces plain language, WhatsApp verification, and zero fabricated data', () => {
  assert.equal(SENFIN_PERSONA_VERSION, '1.1.0');
  const prompt = buildSenfinSystemPrompt({
    displayName: null,
    preferredLanguage: 'en',
    detectedLanguage: 'en',
    shouldGreetByName: false,
  });

  assert.match(prompt, /Plain-Language Rule/i);
  assert.match(prompt, /WhatsApp video call/i);
  assert.match(prompt, /NEVER fabricate mock data/i);
  assert.match(prompt, /NEVER infer or assume PEP status/i);
});
