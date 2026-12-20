import { test } from 'node:test';
import assert from 'node:assert/strict';
import { editDistance, suggestKeys } from '../src/suggest.js';

test('editDistance computes Levenshtein distance', () => {
  assert.equal(editDistance('REDIS_URL', 'REDIS_URL'), 0);
  assert.equal(editDistance('REDIS_URL', 'REDIS_ULR'), 2);
  assert.equal(editDistance('PORT', 'PROT'), 2);
  assert.equal(editDistance('API_KEY', 'API_KEYS'), 1);
  assert.equal(editDistance('', 'ABC'), 3);
  assert.equal(editDistance('ABC', 'XYZ'), 3);
});

test('suggestKeys matches extra keys within distance 2', () => {
  assert.deepEqual(
    suggestKeys(['REDIS_URL', 'PORT'], ['REDIS_ULR', 'PROT']),
    { REDIS_URL: 'REDIS_ULR', PORT: 'PROT' },
  );
});

test('suggestKeys ignores extra keys with distance > 2', () => {
  assert.deepEqual(
    suggestKeys(['DATABASE_URL'], ['COMPLETELY_DIFFERENT']),
    {},
  );
});

test('suggestKeys picks the closest match when multiple candidates exist', () => {
  assert.deepEqual(
    suggestKeys(['API_KEY'], ['API_KY', 'API_KEYS']),
    { API_KEY: 'API_KY' },
  );
});
