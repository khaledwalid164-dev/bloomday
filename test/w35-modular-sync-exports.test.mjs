import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as syncApi from '../public/js/sync-and-ai.js';

test('W35: sync-and-ai.js facade preserves all extracted exports and shrinks <= 2100L', () => {
  const required = [
    'stripUnsafeObjectKeys', 'canonicalString', 'generateSyncId', 'normalizeSyncId', 'isValidSyncId', 'getApiBase',
    'pruneTombstones', 'isFreshDefaultState', 'setClearedField', 'deleteReminder', 'clearReminders', 'restorePreferences', 'mergeStates',
    'getDoNotLearnCategories', 'setDoNotLearnCategory', 'hardDeleteTextEverywhere', 'deleteChatMessage', 'addAiMemory',
    'deleteAiMemory', 'clearAllAiData', 'buildAiContext', 'previewOutboundContext', 'classifyOutboundPayload',
    'saveLocalState', 'saveLocalStateDurable', 'sendDeveloperHeartbeat', 'pushEncryptedVault', 'pullEncryptedVault',
  ];
  for (const name of required) {
    assert.ok(name in syncApi, `Missing re-export: ${name}`);
  }
  const src = readFileSync(new URL('../public/js/sync-and-ai.js', import.meta.url), 'utf8');
  const lines = src.replace(/\r\n/g, '\n').split('\n').length;
  assert.ok(lines <= 2100, `sync-and-ai.js should be <=2100L, got ${lines}`);
});

test('W35: public/sw.js precaches all extracted sync modules alongside sync-and-ai.js', () => {
  const sw = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  for (const mod of ['./js/sync-utils.js', './js/sync-merge.js', './js/ai-memory-privacy.js', './js/sync-and-ai.js']) {
    assert.ok(sw.includes(`'${mod}'`), `sw.js missing ${mod}`);
  }
});
