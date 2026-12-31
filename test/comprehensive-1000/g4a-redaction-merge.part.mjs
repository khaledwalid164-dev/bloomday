// BloomDay comprehensive-1000 split: Groups 4A-4C (Redaction, Batch Delete, mergeStates).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  generateSyncId,
  mergeStates,
  deleteChatMessage,
  redactChatMessagePart,
  deleteChatMessages,
  addAiMemory,
  deleteAiMemory,
  clearAllAiData,
  buildAiContext
} from '../../public/js/sync-and-ai.js';

/* ============================================================================
 * GROUP 4: 80 Redaction, Batch Delete, Sync Merge & Privacy Tests
 * ========================================================================== */

function makeBaseSyncState(overrides = {}) {
  return {
    v: 2,
    syncId: generateSyncId(),
    updatedAt: 1000,
    name: 'Mona',
    lang: 'en',
    profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
    settings: { voiceGender: 'female', voiceName: 'Kore', companionGender: 'female' },
    wellness: { cycleEnabled: false, cycleLength: 28, periodLength: 5, periodStarts: ['2026-12-01'], symptomLogs: {} },
    days: {},
    aiChat: [],
    aiMemories: [],
    studyNotebooks: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: [],
    deletedApptIds: [],
    deletedNotebookIds: [],
    forgottenTopics: [],
    ...overrides
  };
}

// 4A. 24 redactChatMessagePart tests
test('G4 redact [1] exact match on user message preserves rest', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello SECRET_NAME how are you', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'SECRET_NAME');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, false);
  assert.equal(s.aiChat[0].text, 'Hello how are you');
  assert.equal(s.aiChat[0].redacted, true);
  assert.ok(s.aiChat[0].editedAt > 100);
});

test('G4 redact [2] exact match on assistant message preserves rest', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'Noted PRIVATE_FACT for later.', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'PRIVATE_FACT');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, false);
  assert.equal(s.aiChat[0].text, 'Noted for later.');
  assert.equal(s.aiChat[0].redacted, true);
});

test('G4 redact [3] case-insensitive match on user message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Remember MySecretPhone please', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'mysecretphone');
  assert.equal(r.ok, true);
  assert.equal(r.removedSnippet, 'MySecretPhone');
  assert.equal(s.aiChat[0].text, 'Remember please');
});

test('G4 redact [4] case-insensitive match on assistant message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'Sure, CoffeeShopX is saved.', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'coffeeshopx');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Sure, is saved.');
});

test('G4 redact [5] normalized whitespace match across spaces & newlines', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Line one secret\n   multi   word done', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'secret multi word');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Line one done');
});

test('G4 redact [6] regex special characters escaped safely', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Code is (a+b)*[1]? keep me', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', '(a+b)*[1]?');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Code is keep me');
});

test('G4 redact [7] whole user message deleted when emptied', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'REMOVE_ALL', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'REMOVE_ALL');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [8] whole assistant message deleted when emptied', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'ONLY_SECRET', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'ONLY_SECRET');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
  assert.ok(s.deletedChatIds.includes('a1'));
});

test('G4 redact [9] punctuation-only remainder deletes whole message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: '«SECRET!»...؟', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', '«SECRET!»');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
});

test('G4 redact [10] forget: true adds snippet to forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'My ex Omar called', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'ex Omar', { forget: true });
  assert.ok(s.forgottenTopics.includes('ex Omar'));
});

test('G4 redact [11] forget: false does NOT add snippet to forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Remove typo word here', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'typo', { forget: false });
  assert.equal(s.forgottenTopics.length, 0);
  assert.equal(s.aiChat[0].text, 'Remove word here');
});

test('G4 redact [12] Arabic ؤ hamza normalization blocks learned memory', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'مسؤول المشروع أحمد', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'مسؤول المشروع', { forget: true });
  assert.equal(addAiMemory(s, 'مسوول المشروع', 'learned'), null);
});

test('G4 redact [13] Arabic ئ hamza normalization blocks learned memory', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'عائلة سعيدة في طنطا', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'عائلة سعيدة', { forget: true });
  assert.equal(addAiMemory(s, 'عايله سعيده', 'learned'), null);
});

test('G4 redact [14] forgotten ؤ/ئ topic omitted from buildAiContext chat & memories', () => {
  const s = makeBaseSyncState({
    aiChat: [
      { id: 'c1', role: 'user', text: 'ذكرني بـ مسوول القاعة', ts: 100 },
      { id: 'c2', role: 'user', text: 'سأدرس الرياضيات', ts: 200 }
    ],
    aiMemories: [
      { id: 'm1', text: 'عايله قريبة مني', ts: 100 },
      { id: 'm2', text: 'أحب الشاي بالنعناع', ts: 200 }
    ],
    forgottenTopics: ['مسؤول القاعة', 'عائلة قريبة']
  });
  const ctx = buildAiContext(s);
  const str = JSON.stringify(ctx);
  assert.ok(!str.includes('مسوول'));
  assert.ok(!str.includes('عايله'));
  assert.ok(str.includes('الرياضيات'));
  assert.ok(str.includes('الشاي بالنعناع'));
});

test('G4 redact [15] manual preference addAiMemory lifts forgotten block', () => {
  const s = makeBaseSyncState({ forgottenTopics: ['morning jogging'] });
  const item = addAiMemory(s, 'morning jogging', 'preference');
  assert.ok(item && item.text === 'morning jogging');
  assert.equal(s.forgottenTopics.includes('morning jogging'), false);
});

test('G4 redact [16] not-found snippet returns ok:false without mutation', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Clean message', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'MISSING_TEXT');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'not-found');
  assert.equal(s.aiChat[0].text, 'Clean message');
  assert.equal(s.aiChat[0].redacted, undefined);
});

test('G4 redact [17] missing msgId returns ok:false', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello', ts: 100 }] });
  assert.equal(redactChatMessagePart(s, 'nonexistent', 'Hello').ok, false);
});

test('G4 redact [18] empty snippet returns ok:false', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello', ts: 100 }] });
  assert.equal(redactChatMessagePart(s, 'u1', '   ').ok, false);
});

test('G4 redact [19] invalid state returns ok:false', () => {
  assert.equal(redactChatMessagePart(null, 'u1', 'abc').ok, false);
});

test('G4 redact [20] single-char snippet does not pollute forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello X world', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'X', { forget: true });
  assert.equal(r.ok, true);
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 redact [21] sequential redactions monotonically bump editedAt', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'One Two Three Four', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'Two');
  const first = s.aiChat[0].editedAt;
  redactChatMessagePart(s, 'u1', 'Three');
  assert.ok(s.aiChat[0].editedAt > first);
  assert.equal(s.aiChat[0].text, 'One Four');
});

test('G4 redact [22] whole-message delete with forget:true records forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'secret diary line', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'secret diary line', { forget: true });
  assert.ok(s.forgottenTopics.includes('secret diary line'));
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [23] whole-message delete with forget:false skips forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'temp note', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'temp note', { forget: false });
  assert.equal(s.forgottenTopics.length, 0);
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [24] redacted assistant snippet stays hidden when state updatedAt checked', () => {
  const s = makeBaseSyncState({ updatedAt: 500, aiChat: [{ id: 'a1', role: 'assistant', text: 'Hi secret Bob', ts: 100 }] });
  redactChatMessagePart(s, 'a1', 'secret Bob');
  assert.ok(s.updatedAt >= 500);
  assert.ok(!s.aiChat[0].text.includes('secret'));
});

// 4B. 10 deleteChatMessages batch & tombstone tests
test('G4 batch delete [1] removes multiple messages and records tombstones', () => {
  const s = makeBaseSyncState({
    aiChat: [
      { id: 'c1', role: 'user', text: 'One', ts: 1 },
      { id: 'c2', role: 'assistant', text: 'Two', ts: 2 },
      { id: 'c3', role: 'user', text: 'Three', ts: 3 }
    ]
  });
  const count = deleteChatMessages(s, ['c1', 'c3']);
  assert.equal(count, 2);
  assert.deepEqual(s.aiChat.map(m => m.id), ['c2']);
  assert.ok(s.deletedChatIds.includes('c1') && s.deletedChatIds.includes('c3'));
});

test('G4 batch delete [2] deduplicates duplicate IDs', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'One', ts: 1 }] });
  assert.equal(deleteChatMessages(s, ['c1', 'c1', ' c1 ']), 1);
  assert.equal(s.deletedChatIds.filter(x => x === 'c1').length, 1);
});

test('G4 batch delete [3] forgetSnippets:true records short messages', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Private topic', ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: true });
  assert.ok(s.forgottenTopics.includes('Private topic'));
});

test('G4 batch delete [4] forgetSnippets:false leaves forgottenTopics untouched', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Private topic', ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: false });
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 batch delete [5] forgetSnippets skips messages >120 chars', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'x'.repeat(125), ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: true });
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 batch delete [6] empty array returns 0', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'One', ts: 1 }] });
  assert.equal(deleteChatMessages(s, []), 0);
  assert.equal(s.aiChat.length, 1);
});

test('G4 batch delete [7] null state returns 0', () => {
  assert.equal(deleteChatMessages(null, ['c1']), 0);
});

test('G4 batch delete [8] unknown IDs still tombstone safely', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Keep', ts: 1 }] });
  const count = deleteChatMessages(s, ['c999']);
  assert.equal(count, 0);
  assert.ok(s.deletedChatIds.includes('c999'));
  assert.equal(s.aiChat.length, 1);
});

test('G4 batch delete [9] single deleteChatMessage + merge tombstone wins', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Bye', ts: 1 }] });
  const stale = structuredClone(local);
  deleteChatMessage(local, 'c1');
  const merged = mergeStates(local, stale);
  assert.equal(merged.aiChat.length, 0);
  assert.ok(merged.deletedChatIds.includes('c1'));
});

test('G4 batch delete [10] clearAllAiData tombstones chat and memories', () => {
  const s = makeBaseSyncState({
    aiChat: [{ id: 'c1', role: 'user', text: 'A', ts: 1 }],
    aiMemories: [{ id: 'm1', text: 'B', ts: 2 }]
  });
  clearAllAiData(s);
  assert.equal(s.aiChat.length, 0);
  assert.equal(s.aiMemories.length, 0);
  assert.ok(s.deletedChatIds.includes('c1'));
  assert.ok(s.deletedMemoryIds.includes('m1'));
});

// 4C. 22 mergeStates precedence & privacy tests
test('G4 merge [1] local redacted copy with higher editedAt beats remote unredacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean', ts: 100, editedAt: 500, redacted: true }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean SECRET', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Clean');
  assert.equal(merged.aiChat[0].redacted, true);
});

test('G4 merge [2] remote redacted copy with higher editedAt beats local unredacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean SECRET', ts: 100 }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean', ts: 100, editedAt: 500, redacted: true }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Clean');
  assert.equal(merged.aiChat[0].redacted, true);
});

test('G4 merge [3] equal timestamp tie-breaker prefers redacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'With leak', ts: 100 }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'Redacted', ts: 100, editedAt: 100, redacted: true }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Redacted');
});

test('G4 merge [4] equal timestamp preserves local redacted against remote unredacted', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'Redacted', ts: 100, editedAt: 100, redacted: true }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'With leak', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Redacted');
});

test('G4 merge [5] deletedNotebookIds tombstone excludes stale local notebook', () => {
  const local = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Bio', updatedAt: 100 }] });
  const remote = makeBaseSyncState({ deletedNotebookIds: ['nb1'], studyNotebooks: [] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 0);
  assert.ok(merged.deletedNotebookIds.includes('nb1'));
});

test('G4 merge [6] deletedNotebookIds tombstone excludes stale remote notebook', () => {
  const local = makeBaseSyncState({ deletedNotebookIds: ['nb2'], studyNotebooks: [] });
  const remote = makeBaseSyncState({ studyNotebooks: [{ id: 'nb2', title: 'Chem', updatedAt: 9999 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 0);
});

test('G4 merge [7] studyNotebooks preserves all 16 notebooks sorted by newest updatedAt (no silent drop at 12)', () => {
  const localNbs = Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, title: `L${i}`, updatedAt: 100 + i }));
  const remoteNbs = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, title: `R${i}`, updatedAt: 200 + i }));
  const merged = mergeStates(makeBaseSyncState({ studyNotebooks: localNbs }), makeBaseSyncState({ studyNotebooks: remoteNbs }));
  assert.equal(merged.studyNotebooks.length, 16);
  assert.equal(merged.studyNotebooks[0].id, 'r7');
  assert.ok(merged.studyNotebooks.some(nb => nb.id === 'l0'));
});

test('G4 merge [8] studyNotebooks strips accidental dataBase64 during merge', () => {
  const nb = {
    id: 'nb_bin',
    title: 'PDF notes',
    updatedAt: 500,
    sources: [{ id: 's1', title: 'doc.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ=', sizeBytes: 100 }]
  };
  const merged = mergeStates(makeBaseSyncState({ studyNotebooks: [nb] }), makeBaseSyncState());
  assert.equal(JSON.stringify(merged.studyNotebooks).includes('JVBERi0xLjQ='), false);
  assert.equal('dataBase64' in merged.studyNotebooks[0].sources[0], false);
});

test('G4 merge [9] studyNotebooks dedups same id keeping newer updatedAt', () => {
  const local = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Old', updatedAt: 100 }] });
  const remote = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'New', updatedAt: 300 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 1);
  assert.equal(merged.studyNotebooks[0].title, 'New');
});

test('G4 merge [10] settings.voiceGender / voiceName / companionGender keep newer device', () => {
  const local = makeBaseSyncState({ updatedAt: 100, settings: { voiceGender: 'female', voiceName: 'Kore', companionGender: 'female' } });
  const remote = makeBaseSyncState({ updatedAt: 500, settings: { voiceGender: 'male', voiceName: 'Charon', companionGender: 'male' } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.settings.voiceGender, 'male');
  assert.equal(merged.settings.voiceName, 'Charon');
  assert.equal(merged.settings.companionGender, 'male');
});

test('G4 merge [11] settings normalizes invalid voiceGender/companionGender to female', () => {
  const local = makeBaseSyncState({ settings: { voiceGender: 'robot', companionGender: 'alien', voiceName: 'V'.repeat(120) } });
  const merged = mergeStates(local, makeBaseSyncState({ updatedAt: 50 }));
  assert.equal(merged.settings.voiceGender, 'female');
  assert.equal(merged.settings.companionGender, 'female');
  assert.equal(merged.settings.voiceName.length, 80);
});

test('G4 merge [12] deletedGoalIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedGoalIds: ['g1'], days: { '2026-12-26': { goals: [] } } });
  const remote = makeBaseSyncState({ days: { '2026-12-26': { goals: [{ id: 'g1', t: 'Old', at: 100 }] } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.days['2026-12-26'].goals.length, 0);
});

test('G4 merge [13] deletedApptIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedApptIds: ['a1'], days: { '2026-12-26': { goals: [], appointments: [] } } });
  const remote = makeBaseSyncState({ days: { '2026-12-26': { goals: [], appointments: [{ id: 'a1', title: 'Old', createdAt: 100 }] } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.days['2026-12-26'].appointments.length, 0);
});

test('G4 merge [14] deletedMemoryIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedMemoryIds: ['m1'], aiMemories: [] });
  const remote = makeBaseSyncState({ aiMemories: [{ id: 'm1', text: 'Secret', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiMemories.length, 0);
});

test('G4 merge [15] wellness.symptomLogs picks newer per date', () => {
  const local = makeBaseSyncState({ wellness: { symptomLogs: { '2026-12-25': { flow: 'light', updatedAt: 200 }, '2026-12-26': { flow: 'heavy', updatedAt: 50 } } } });
  const remote = makeBaseSyncState({ wellness: { symptomLogs: { '2026-12-25': { flow: 'medium', updatedAt: 100 }, '2026-12-26': { flow: 'light', updatedAt: 300 } } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.wellness.symptomLogs['2026-12-25'].flow, 'light');
  assert.equal(merged.wellness.symptomLogs['2026-12-26'].flow, 'light');
});

test('G4 merge [16] printable picks newer updatedAt', () => {
  const local = makeBaseSyncState({ printable: { theme: 'rose', updatedAt: 100 } });
  const remote = makeBaseSyncState({ printable: { theme: 'sage', updatedAt: 500 } });
  assert.equal(mergeStates(local, remote).printable.theme, 'sage');
});

test('G4 merge [17] badges keeps earliest date earned', () => {
  const local = makeBaseSyncState({ badges: { b1: '2026-12-10', b2: '2026-12-20' } });
  const remote = makeBaseSyncState({ badges: { b1: '2026-12-05', b3: '2026-12-21' } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.badges.b1, '2026-12-05');
  assert.equal(merged.badges.b2, '2026-12-20');
  assert.equal(merged.badges.b3, '2026-12-21');
});

test('G4 merge [18] created keeps earliest ISO date', () => {
  const merged = mergeStates(makeBaseSyncState({ created: '2026-11-10' }), makeBaseSyncState({ created: '2026-10-01' }));
  assert.equal(merged.created, '2026-10-01');
});

test('G4 merge [19] forgottenTopics union capped at 120', () => {
  const f1 = Array.from({ length: 80 }, (_, i) => `topic_${i}`);
  const f2 = Array.from({ length: 80 }, (_, i) => `topic_${i + 50}`);
  const merged = mergeStates(makeBaseSyncState({ forgottenTopics: f1 }), makeBaseSyncState({ forgottenTopics: f2 }));
  assert.equal(merged.forgottenTopics.length, 120);
});

test('G4 merge [20] aiChat sorted ascending and capped at 200', () => {
  const c1 = Array.from({ length: 120 }, (_, i) => ({ id: `l${i}`, role: 'user', text: 'x', ts: i }));
  const c2 = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, role: 'user', text: 'y', ts: 200 + i }));
  const merged = mergeStates(makeBaseSyncState({ aiChat: c2 }), makeBaseSyncState({ aiChat: c1 }));
  assert.equal(merged.aiChat.length, 200);
  assert.ok(merged.aiChat[0].ts < merged.aiChat[199].ts);
});

test('G4 merge [21] deleteAiMemory adds topic to forgottenTopics and tombstone wins', () => {
  const s = makeBaseSyncState();
  const m = addAiMemory(s, 'Dislikes cold weather');
  const stale = structuredClone(s);
  deleteAiMemory(s, m.id);
  const merged = mergeStates(s, stale);
  assert.equal(merged.aiMemories.length, 0);
  assert.ok(merged.forgottenTopics.includes('Dislikes cold weather'));
});

test('G4 merge [22] handles null/empty remote gracefully', () => {
  const local = makeBaseSyncState({ name: 'Hana' });
  const merged = mergeStates(local, null);
  assert.equal(merged.name, 'Hana');
  assert.equal(merged.v, 2);
});
