import assert from 'node:assert/strict';
import test from 'node:test';
import { UI_DICTIONARIES, type SupportedLocale } from '../src/lib/i18n/dictionaries';
import { groupConversationsByDate } from '../src/lib/chat/grouping';
import {
  GENERATIVE_COMPONENT_TYPES,
  consentCardPropsSchema,
  authenticationCardPropsSchema,
  parseGenerativeUiBlock,
} from '../src/lib/generative-ui/schemas';
import { SYNTHETIC_UI_GALLERY_FIXTURES } from '../src/lib/generative-ui/fixtures';
import type { ConversationThread } from '../src/lib/chat/types';

function makeThread(id: string, updatedAtIso: string): ConversationThread {
  return {
    id,
    title: `Thread ${id}`,
    updatedAtLabel: 'Test',
    updatedAtIso,
    category: 'general',
    isPreviewSample: true,
    messages: [],
  };
}

test('EN, SI, and TA dictionaries have non-empty strings and matching key shapes', () => {
  const locales: SupportedLocale[] = ['en', 'si', 'ta'];
  const baseKeys = Object.keys(UI_DICTIONARIES.en).sort();
  const baseGroupKeys = Object.keys(UI_DICTIONARIES.en.groups).sort();

  for (const locale of locales) {
    const dict = UI_DICTIONARIES[locale];
    assert.deepEqual(Object.keys(dict).sort(), baseKeys, `${locale} top-level keys match EN`);
    assert.deepEqual(
      Object.keys(dict.groups).sort(),
      baseGroupKeys,
      `${locale} group keys match EN`,
    );
    assert.equal(dict.prompts.length, 4, `${locale} provides 4 starter prompts`);

    for (const [key, value] of Object.entries(dict)) {
      if (typeof value === 'string') {
        assert.ok(value.trim().length > 0, `${locale}.${key} must be non-empty`);
      }
    }
    for (const [groupKey, label] of Object.entries(dict.groups)) {
      assert.ok(label.trim().length > 0, `${locale}.groups.${groupKey} must be non-empty`);
    }
    for (const prompt of dict.prompts) {
      assert.ok(prompt.id.trim().length > 0, `${locale} prompt id non-empty`);
      assert.ok(prompt.title.trim().length > 0, `${locale} prompt title non-empty`);
      assert.ok(prompt.prompt.trim().length > 0, `${locale} prompt text non-empty`);
    }
  }
});

test('groupConversationsByDate places timestamps accurately including midnight boundaries', () => {
  const now = new Date(2026, 11, 22, 14, 0, 0); // Dec 22, 2026 14:00 local time
  const startOfToday = new Date(2026, 11, 22, 0, 0, 0).toISOString();
  const yesterdayMidnight = new Date(2026, 11, 21, 0, 0, 0).toISOString();
  const fourDaysAgo = new Date(2026, 11, 18, 12, 0, 0).toISOString();
  const thirtyDaysAgo = new Date(2026, 10, 20, 9, 0, 0).toISOString();

  const grouped = groupConversationsByDate(
    [
      makeThread('older', thirtyDaysAgo),
      makeThread('today', startOfToday),
      makeThread('prev7', fourDaysAgo),
      makeThread('yesterday', yesterdayMidnight),
      makeThread('bad-date', 'not-a-date'),
    ],
    now,
  );

  assert.deepEqual(
    grouped.map((g) => g.bucket),
    ['today', 'yesterday', 'previous7Days', 'older'],
  );
  assert.deepEqual(grouped[0]?.items.map((i) => i.id), ['today']);
  assert.deepEqual(grouped[1]?.items.map((i) => i.id), ['yesterday']);
  assert.deepEqual(grouped[2]?.items.map((i) => i.id), ['prev7']);
  assert.deepEqual(grouped[3]?.items.map((i) => i.id), ['older', 'bad-date']);
});

test('All 63 generative UI component fixtures pass strict Zod allowlist validation', () => {
  assert.equal(GENERATIVE_COMPONENT_TYPES.length, 63);
  assert.equal(SYNTHETIC_UI_GALLERY_FIXTURES.length, 63);

  const seenTypes = new Set<string>();
  for (const fixture of SYNTHETIC_UI_GALLERY_FIXTURES) {
    const parsed = parseGenerativeUiBlock(fixture.block);
    assert.ok(parsed !== null, `Fixture "${fixture.label}" must validate cleanly`);
    seenTypes.add(parsed.type);
  }

  for (const expectedType of GENERATIVE_COMPONENT_TYPES) {
    assert.ok(seenTypes.has(expectedType), `Missing fixture for ${expectedType}`);
  }
});

test('parseGenerativeUiBlock fails closed for unknown types and invalid props', () => {
  assert.equal(
    parseGenerativeUiBlock({ type: 'ArbitraryHtmlCard', props: { html: '<script>alert(1)</script>' } }),
    null,
  );
  assert.equal(
    parseGenerativeUiBlock({ type: 'DocumentUploadCard', props: { documentType: 'invalid_type' } }),
    null,
  );
  assert.equal(
    parseGenerativeUiBlock({
      type: 'AuthenticationCard',
      props: { state: 'guest', guestMessageCount: 5, guestLimit: 3 },
    }),
    null,
  );
  assert.equal(parseGenerativeUiBlock(null), null);
  assert.equal(parseGenerativeUiBlock('raw-string'), null);
});

test('ConsentCard and AuthenticationCard enforce safe security defaults', () => {
  const consent = consentCardPropsSchema.parse({
    items: [
      {
        consentKey: 'terms',
        title: 'Terms',
        description: 'Accept terms',
        required: true,
      },
    ],
  });
  assert.equal(consent.submissionAllowed, false);

  const auth = authenticationCardPropsSchema.parse({ state: 'guest' });
  assert.equal(auth.guestLimit, 3);
  assert.ok(auth.guestLimit <= 3);
});
