import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSenfinSystemPrompt } from '../server/agent/persona';
import { preparationProgressReply } from '../server/agent/preparation-progress';
import { normalizeField, prepareApplicationUpdate } from '../src/lib/onboarding/application-tools';
import { fields } from '../src/lib/onboarding/intake';

test('selected UI language takes precedence over the message language', () => {
  for (const [preferredLanguage, name] of [['si', 'Sinhala'], ['ta', 'Tamil'], ['en', 'English']] as const) {
    const prompt = buildSenfinSystemPrompt({
      preferredLanguage, detectedLanguage: preferredLanguage === 'si' ? 'en' : 'si', shouldGreetByName: false,
    });
    assert.ok(prompt.includes('Respond in ' + name));
    assert.match(prompt, /Registration values must use English/);
    const reply = preparationProgressReply('application_status', {status:'unavailable'}, null, false, undefined, preferredLanguage);
    assert.match(reply!, preferredLanguage === 'si' ? /කෙටුම්පත/ : preferredLanguage === 'ta' ? /வரைவை/ : /draft/);
  }
});

test('one-word introductions propose English first names without filling the legal name', () => {
  for (const input of ['මගේ නම ඉරේෂ්', 'என் பெயர் இரேஷ்', 'Name: Iresh', 'මගේ නම Iresh']) {
    const result = prepareApplicationUpdate(input, {});
    assert.deepEqual(result.changes.map(c => [c.key, c.value]), [['first_name', 'Iresh']]);
  }
  const full = prepareApplicationUpdate('මගේ නම ඉරේෂ් සිල්වා', {});
  assert.equal(full.changes[0]?.key, 'full_legal_name');
  assert.equal(full.changes[0]?.value, 'Iresh Silva');
  assert.equal(normalizeField('occupation', 'ගුරුවරයා'), undefined);
});

test('translated option labels resolve to the same registration value', () => {
  const field = fields.find(f => f.key === 'employment_status')!;
  const choice = field.template!.allowedOptions.find(o => o.value === 'employed')!;
  for (const label of Object.values(choice.label)) assert.equal(normalizeField(field.key, label), 'employed');
});
