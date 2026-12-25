import test from 'node:test';
import assert from 'node:assert/strict';
import { extractPage } from '../src/lib/documents/scan';

test('statement titles are never used as bank names', () => {
  const bank = (text: string) => extractPage('bank_statement', text, 1).bank_name?.value;
  assert.equal(bank('TEST BANK - SAMPLE STATEMENT'), 'TEST BANK');
  assert.equal(bank('Test Bank PLC – Account Statement'), 'Test Bank PLC');
  assert.equal(bank('Test Bank - Statement\nBank Name: Example Bank'), 'Example Bank');
  assert.equal(bank('Test Bank - Confidential'), undefined);
});
