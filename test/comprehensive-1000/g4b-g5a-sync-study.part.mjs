// BloomDay comprehensive-1000 split: Groups 4D-4E (syncPush/Pull, buildAiContext) & 5A (study.js, DOCX).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { generateSyncId, isValidSyncId, syncPush, syncPull, buildAiContext } from '../../public/js/sync-and-ai.js';
import {
  ALLOWED_STUDY_MIMES,
  MAX_STUDY_BYTES,
  MAX_STUDY_SOURCES,
  MAX_TEXT_CHARS_PER_SOURCE,
  MAX_NOTEBOOKS,
  extractDocxXmlText,
  normalizeStudySource,
  prepareStudySourceFromFile,
  stripBinaryFromSources,
  createStudyNotebook,
  sanitizeStudyNotebooks,
  buildNotebookLmExportMarkdown,
  renderMindMapHTML
} from '../../public/js/study.js';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Builds a minimal valid ZIP archive in memory containing the specified entries.
 * Supports method 0 (stored) and method 8 (deflate-raw), plus optional data-descriptor mode
 * (forces Central Directory lookup).
 */
function buildZipArchive(entries, { useDataDescriptor = false } = {}) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const method = entry.method === 8 ? 8 : 0;
    const compBuf = method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const crc = crc32(rawBuf);
    const flags = useDataDescriptor ? 0x08 : 0x00;

    // Local file header (30 bytes + name)
    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(useDataDescriptor ? 0 : crc, 14);
    lh.writeUInt32LE(useDataDescriptor ? 0 : compBuf.length, 18);
    lh.writeUInt32LE(useDataDescriptor ? 0 : rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBuf.copy(lh, 30);

    const dd = useDataDescriptor ? Buffer.alloc(16) : Buffer.alloc(0);
    if (useDataDescriptor) {
      dd.writeUInt32LE(0x08074b50, 0);
      dd.writeUInt32LE(crc, 4);
      dd.writeUInt32LE(compBuf.length, 8);
      dd.writeUInt32LE(rawBuf.length, 12);
    }

    localParts.push(lh, compBuf, dd);

    // Central directory header (46 bytes + name)
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);

    offset += lh.length + compBuf.length + dd.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeMockFile({ name, type = '', bytes = Buffer.alloc(0), text = null, size = null }) {
  const payload = text !== null ? Buffer.from(text, 'utf8') : Buffer.from(bytes);
  return {
    name,
    type,
    size: size !== null ? size : payload.byteLength,
    async arrayBuffer() {
      return payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength);
    },
    async text() {
      return payload.toString('utf8');
    }
  };
}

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

// 4D. 10 syncPush / syncPull client tests
test('G4 syncPush [1] strips syncId, weatherCache & dataBase64 from request body', async () => {
  const origFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, opts) => {
    capturedBody = JSON.parse(opts.body);
    return new Response(JSON.stringify({ ok: true, revision: 2, updatedAt: 1234 }), { status: 200 });
  };
  try {
    const syncId = generateSyncId();
    const state = makeBaseSyncState({
      syncId,
      weatherCache: { huge: true },
      studyNotebooks: [{
        id: 'nb1',
        title: 'Bio',
        updatedAt: 500,
        sources: [{ id: 's1', title: 'bio.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQK', sizeBytes: 100 }]
      }]
    });
    const res = await syncPush(state, 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.revision, 2);
    assert.equal(capturedBody.syncId, syncId);
    assert.equal('syncId' in capturedBody.state, false);
    assert.equal('weatherCache' in capturedBody.state, false);
    assert.equal(JSON.stringify(capturedBody.state).includes('JVBERi0xLjQK'), false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [2] rejects invalid syncId without calling fetch', async () => {
  const origFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response('{}'); };
  try {
    const res = await syncPush({ syncId: 'BAD' }, 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [3] handles HTTP 500 cleanly', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Boom' }), { status: 500 });
  try {
    const res = await syncPush(makeBaseSyncState(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(res.status, 500);
    assert.equal(res.error, 'Boom');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [4] handles network throw cleanly as offline', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED'); };
  try {
    const res = await syncPush(makeBaseSyncState(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.match(res.error, /ECONNREFUSED/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [5] normalizes lowercase syncId in envelope and verifies server revision on ignored ACK', async () => {
  const origFetch = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (_u, o) => { captured = JSON.parse(o.body); return new Response(JSON.stringify({ ok: true, ignored: true, revision: 2 }), { status: 200 }); };
  try {
    const id = generateSyncId();
    const res = await syncPush(makeBaseSyncState({ syncId: ` ${id.toLowerCase()} ` }), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.ignored, true);
    assert.equal(res.syncState, 'needs_review');
    assert.equal(captured.syncId, id);

    // Without integer revision >= 1, strict ACK guard must reject
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, ignored: true }), { status: 200 });
    const badAck = await syncPush(makeBaseSyncState({ syncId: id }), 'https://bloomday.test');
    assert.equal(badAck.ok, false);
    assert.equal(badAck.reason, 'invalid_server_revision');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [6] reattaches normalized syncId to pulled state', async () => {
  const origFetch = globalThis.fetch;
  const id = generateSyncId();
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, found: true, state: { name: 'Rana' }, revision: 4, updatedAt: 999 }), { status: 200 });
  try {
    const res = await syncPull(id.toLowerCase(), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.found, true);
    assert.equal(res.state.syncId, id);
    assert.equal(res.revision, 4);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [7] rejects invalid syncId without calling fetch', async () => {
  const res = await syncPull('NOPE', 'https://bloomday.test');
  assert.equal(res.ok, false);
  assert.equal(res.found, false);
});

test('G4 syncPull [8] reports found:false when server returns empty', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, found: false }), { status: 200 });
  try {
    const res = await syncPull(generateSyncId(), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.found, false);
    assert.equal(res.state, null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [9] handles HTTP 400 error', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Invalid Sync ID' }), { status: 400 });
  try {
    const res = await syncPull(generateSyncId(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncID [10] generateSyncId produces valid unique IDs', () => {
  const a = generateSyncId();
  const b = generateSyncId();
  assert.ok(isValidSyncId(a));
  assert.ok(isValidSyncId(b));
  assert.notEqual(a, b);
});

// 4E. 14 buildAiContext privacy & shape tests
test('G4 buildAiContext [1] includes male companionGender & voiceGender', () => {
  const s = makeBaseSyncState({ settings: { companionGender: 'male', voiceGender: 'male' } });
  const ctx = buildAiContext(s);
  assert.equal(ctx.companionGender, 'male');
  assert.equal(ctx.voiceGender, 'male');
});

test('G4 buildAiContext [2] defaults companionGender & voiceGender to female', () => {
  const s = makeBaseSyncState({ settings: {} });
  const ctx = buildAiContext(s);
  assert.equal(ctx.companionGender, 'female');
  assert.equal(ctx.voiceGender, 'female');
});

test('G4 buildAiContext [3] includes studySummary capped at 5 notebooks and 3 topics', () => {
  const nbs = Array.from({ length: 7 }, (_, i) => ({
    id: `nb${i}`,
    title: `Notebook ${i}`,
    goal: `Goal ${i}`,
    analysis: { topics: ['T1', 'T2', 'T3', 'T4'] }
  }));
  const ctx = buildAiContext(makeBaseSyncState({ studyNotebooks: nbs }));
  assert.equal(ctx.studySummary.length, 5);
  assert.deepEqual(ctx.studySummary[0].keyTopics, ['T1', 'T2', 'T3']);
});

test('G4 buildAiContext [4] studySummary falls back to keyPoints when topics absent', () => {
  const s = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Bio', analysis: { keyPoints: ['Cells', 'DNA', 'RNA', 'ATP'] } }] });
  assert.deepEqual(buildAiContext(s).studySummary[0].keyTopics, ['Cells', 'DNA', 'RNA']);
});

test('G4 buildAiContext [5] studySummary excludes deletedNotebookIds', () => {
  const s = makeBaseSyncState({
    studyNotebooks: [{ id: 'nb1', title: 'Hidden' }, { id: 'nb2', title: 'Visible' }],
    deletedNotebookIds: ['nb1']
  });
  const sum = buildAiContext(s).studySummary;
  assert.equal(sum.length, 1);
  assert.equal(sum[0].id, 'nb2');
});

test('G4 buildAiContext [6] omits studySummary when no active notebooks', () => {
  assert.equal('studySummary' in buildAiContext(makeBaseSyncState()), false);
});

test('G4 buildAiContext [7] STRICTLY OMITS cycle when cycleEnabled is false even with symptomLogs', () => {
  const s = makeBaseSyncState({
    wellness: { cycleEnabled: false, symptomLogs: { '2026-12-26': { flow: 'heavy', symptoms: ['cramps'] } } }
  });
  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', tip: 'Rest' } });
  assert.equal('cycle' in ctx, false);
  assert.ok(!JSON.stringify(ctx).includes('cramps'));
});

test('G4 buildAiContext [8] includes cycle with symptoms & flow ONLY when cycleEnabled and explicit AI consent are true', () => {
  const s = makeBaseSyncState({
    wellness: { cycleEnabled: true, symptomLogs: { '2026-12-26': { flow: 'medium', symptoms: ['fatigue'] } } }
  });
  const ctxNoConsent = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } });
  assert.equal('cycle' in ctxNoConsent, false);

  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } }, { shareCycle: true });
  assert.equal(ctx.cycle.day, 2);
  assert.equal(ctx.cycle.flow, 'medium');
  assert.deepEqual(ctx.cycle.symptoms, ['fatigue']);

  s.wellness.shareCycleWithAi = true;
  assert.equal(buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } }).cycle.day, 2);
});

test('G4 buildAiContext [9] printable.includeCycle omitted when cycleEnabled is false', () => {
  const s = makeBaseSyncState({ printable: { title: 'Plan', includeCycle: true } });
  const ctx = buildAiContext(s);
  assert.equal('includeCycle' in ctx.printable, false);
});

test('G4 buildAiContext [10] printable.includeCycle included ONLY when cycleEnabled and explicit AI consent are true', () => {
  const s = makeBaseSyncState({ wellness: { cycleEnabled: true }, printable: { title: 'Plan', includeCycle: true } });
  assert.equal('includeCycle' in buildAiContext(s).printable, false);
  assert.equal(buildAiContext(s, null, {}, { shareCycle: true }).printable.includeCycle, true);
});

test('G4 buildAiContext [11] excludes deleted goals & appointments', () => {
  const s = makeBaseSyncState({
    days: {
      '2026-12-26': {
        goals: [{ id: 'g1', t: 'DELETED_GOAL' }, { id: 'g2', t: 'LIVE_GOAL' }],
        appointments: [{ id: 'a1', title: 'DELETED_APPT' }, { id: 'a2', title: 'LIVE_APPT' }]
      }
    },
    deletedGoalIds: ['g1'],
    deletedApptIds: ['a1']
  });
  const str = JSON.stringify(buildAiContext(s, null, { todayKey: '2026-12-26' }));
  assert.ok(!str.includes('DELETED_GOAL') && !str.includes('DELETED_APPT'));
  assert.ok(str.includes('LIVE_GOAL') && str.includes('LIVE_APPT'));
});

test('G4 buildAiContext [12] caps recentChat to last 24 turns and digests earlier turns', () => {
  const chat = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, role: i % 2 === 0 ? 'user' : 'assistant', text: `msg_${i}`, ts: i }));
  const ctx = buildAiContext(makeBaseSyncState({ aiChat: chat }));
  assert.equal(ctx.recentChat.length, 24);
  assert.equal(ctx.recentChat[0].text, 'msg_6');
  assert.equal(ctx.recentChat[23].text, 'msg_29');
  assert.ok(typeof ctx.conversationDigest === 'string' && ctx.conversationDigest.includes('msg_0') && ctx.conversationDigest.includes('msg_5'));
});

test('G4 buildAiContext [13] caps memories to last 20 items', () => {
  const mems = Array.from({ length: 26 }, (_, i) => ({ id: `m${i}`, text: `mem_${i}`, ts: i }));
  const ctx = buildAiContext(makeBaseSyncState({ aiMemories: mems }));
  assert.equal(ctx.memories.length, 20);
  assert.equal(ctx.memories[0].id, 'm6');
});

test('G4 buildAiContext [14] formats tomorrow appointments from computed tomorrowKey', () => {
  const s = makeBaseSyncState({
    days: { '2026-12-27': { goals: [], appointments: [{ id: 'a1', title: 'Lab', startTime: '10:00' }] } }
  });
  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26' });
  assert.equal(ctx.appointments.tomorrow.length, 1);
  assert.equal(ctx.appointments.tomorrow[0].title, 'Lab');
});

/* ============================================================================
 * GROUP 5: 60 Study Engine, DOCX Extractor, NotebookLM Export, Mind Map, TTS & Actions
 * ========================================================================== */

// 5A. 24 public/js/study.js tests
test('G5 study.js [1] constants and ALLOWED_STUDY_MIMES match Tier 1 contract', () => {
  assert.equal(MAX_STUDY_BYTES, 25 * 1024 * 1024);
  assert.equal(MAX_STUDY_SOURCES, 20);
  assert.equal(MAX_TEXT_CHARS_PER_SOURCE, 250000);
  assert.equal(MAX_NOTEBOOKS, 200);
  for (const m of [
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'text/plain', 'text/markdown', 'text/csv', 'application/json',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]) {
    assert.ok(ALLOWED_STUDY_MIMES.includes(m), `Missing MIME ${m}`);
  }
});

test('G5 study.js [2] normalizeStudySource accepts valid PDF with data URL prefix', () => {
  const s = normalizeStudySource({ title: 'Lecture.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'data:application/pdf;base64,JVBERi0xLjQ=' });
  assert.equal(s?.kind, 'pdf');
  assert.equal(s?.dataBase64, 'JVBERi0xLjQ=');
});

test('G5 study.js [3] normalizeStudySource accepts valid PNG image', () => {
  const s = normalizeStudySource({ title: 'Slide.png', mimeType: 'image/png', dataBase64: 'iVBORw0KGgo=' });
  assert.equal(s?.kind, 'image');
  assert.equal(s?.mimeType, 'image/png');
});

test('G5 study.js [4] normalizeStudySource accepts text/markdown/csv/json', () => {
  for (const mime of ['text/plain', 'text/markdown', 'text/csv', 'application/json']) {
    const s = normalizeStudySource({ title: 'notes', mimeType: mime, text: 'hello world' });
    assert.equal(s?.kind, 'text');
    assert.equal(s?.mimeType, mime);
  }
});

test('G5 study.js [5] normalizeStudySource rejects unsupported MIME', () => {
  assert.equal(normalizeStudySource({ title: 'evil.exe', mimeType: 'application/x-msdownload', dataBase64: 'AAAA' }), null);
});

test('G5 study.js [6] normalizeStudySource rejects oversized binary (>6MB)', () => {
  assert.equal(normalizeStudySource({ title: 'huge.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'AAAA', sizeBytes: MAX_STUDY_BYTES + 1 }), null);
});

test('G5 study.js [7] normalizeStudySource rejects image missing dataBase64', () => {
  assert.equal(normalizeStudySource({ title: 'empty.png', kind: 'image', mimeType: 'image/png', dataBase64: '' }), null);
});

test('G5 study.js [8] normalizeStudySource rejects empty text source', () => {
  assert.equal(normalizeStudySource({ title: 'blank.txt', kind: 'text', mimeType: 'text/plain', text: '   ' }), null);
});

test('G5 study.js [9] normalizeStudySource rejects kind/MIME mismatch', () => {
  assert.equal(normalizeStudySource({ title: 'x.png', kind: 'pdf', mimeType: 'image/png', dataBase64: 'AAAA' }), null);
});

test('G5 study.js [10] prepareStudySourceFromFile handles TXT mock file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'notes.txt', type: 'text/plain', text: 'Mitochondria produces ATP' }));
  assert.equal(res.ok, true);
  assert.equal(res.source.kind, 'text');
  assert.equal(res.source.text, 'Mitochondria produces ATP');
});

test('G5 study.js [11] prepareStudySourceFromFile infers MIME from .md & .pdf extension', async () => {
  const md = await prepareStudySourceFromFile(makeMockFile({ name: 'ch1.md', type: '', text: '# Title' }));
  assert.equal(md.ok, true);
  assert.equal(md.source.mimeType, 'text/markdown');
  const pdf = await prepareStudySourceFromFile(makeMockFile({ name: 'ch1.pdf', type: '', bytes: Buffer.from('%PDF-1.4') }));
  assert.equal(pdf.ok, true);
  assert.equal(pdf.source.kind, 'pdf');
});

test('G5 study.js [12] prepareStudySourceFromFile rejects unsupported extension', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'archive.zip', type: 'application/zip', bytes: Buffer.from('PK') }));
  assert.equal(res.ok, false);
});

test('G5 study.js [13] prepareStudySourceFromFile rejects oversized file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'big.pdf', type: 'application/pdf', size: MAX_STUDY_BYTES + 10, bytes: Buffer.from('%PDF') }));
  assert.equal(res.ok, false);
  assert.match(res.error, /maximum size/i);
});

test('G5 study.js [14] prepareStudySourceFromFile rejects empty file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'empty.pdf', type: 'application/pdf', bytes: Buffer.alloc(0) }));
  assert.equal(res.ok, false);
});

test('G5 study.js [15] extractDocxXmlText extracts STORED (method 0) DOCX XML cleanly', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:tab/><w:r><w:t>BloomDay</w:t></w:r></w:p><w:tr><w:tc><w:r><w:t>Col1</w:t></w:r></w:tc><w:tc><w:r><w:t>Col2</w:t></w:r></w:tc></w:tr></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 0 }]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('Hello'));
  assert.ok(text.includes('BloomDay'));
  assert.ok(text.includes('Col1 | Col2'));
});

test('G5 study.js [16] extractDocxXmlText extracts DEFLATE-RAW (method 8) DOCX XML cleanly', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>ملخص الكيمياء العضوية</w:t></w:r></w:p><w:p><w:r><w:t>Alkanes &amp; Alkenes</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([
    { name: '[Content_Types].xml', data: '<Types/>', method: 0 },
    { name: 'word/document.xml', data: xml, method: 8 }
  ]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('ملخص الكيمياء العضوية'));
  assert.ok(text.includes('Alkanes & Alkenes'));
});

test('G5 study.js [17] extractDocxXmlText handles data-descriptor central directory fallback', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>CentralDirText</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 8 }], { useDataDescriptor: true });
  const text = await extractDocxXmlText(zip);
  assert.equal(text, 'CentralDirText');
});

test('G5 study.js [18] extractDocxXmlText decodes entities without double-unescaping &amp;lt;', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>&amp;lt;script&amp;gt; &quot;ok&quot; &apos;hi&apos; &#65; &#x2661;</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 0 }]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('&lt;script&gt;'), `Expected literal &lt;script&gt;, got: ${text}`);
  assert.ok(!text.includes('<script>'));
  assert.ok(text.includes('"ok"'));
  assert.ok(text.includes("'hi'"));
  assert.ok(text.includes('A'));
  assert.ok(text.includes('♡'));
});

test('G5 study.js [19] extractDocxXmlText rejects empty/missing word/document.xml', async () => {
  await assert.rejects(() => extractDocxXmlText(Buffer.from('not-a-zip')), /Invalid or empty DOCX/);
  const noDoc = buildZipArchive([{ name: 'other.xml', data: '<a/>', method: 0 }]);
  await assert.rejects(() => extractDocxXmlText(noDoc), /word\/document\.xml/);
});

test('G5 study.js [20] prepareStudySourceFromFile converts real DOCX zip into text source', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Thermodynamics laws</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 8 }]);
  const res = await prepareStudySourceFromFile(makeMockFile({
    name: 'thermo.docx',
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    bytes: zip
  }));
  assert.equal(res.ok, true);
  assert.equal(res.source.kind, 'text');
  assert.equal(res.source.text, 'Thermodynamics laws');
});

test('G5 study.js [21] stripBinaryFromSources drops dataBase64 and caps textPreview at 320', () => {
  const out = stripBinaryFromSources([
    { id: 's1', title: 'Big.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0=', text: 'a'.repeat(500), sizeBytes: 4096 }
  ]);
  assert.equal('dataBase64' in out[0], false);
  assert.equal(out[0].textPreview.length, 320);
});

test('G5 study.js [22] createStudyNotebook & sanitizeStudyNotebooks dedup and preserve all 16 notebooks', () => {
  const nb = createStudyNotebook({ title: 'Physics', sources: [{ id: 's1', title: 'ch1.pdf', kind: 'pdf', dataBase64: 'SECRET_B64' }] });
  assert.equal(JSON.stringify(nb).includes('SECRET_B64'), false);
  const many = Array.from({ length: 16 }, (_, i) => ({ id: `nb_${i}`, title: `N${i}`, updatedAt: 100 + i }));
  many.push({ id: 'nb_15', title: 'Newest Duplicate', updatedAt: 9999 });
  const san = sanitizeStudyNotebooks(many);
  assert.equal(san.length, 16);
  assert.equal(san[0].title, 'Newest Duplicate');
});

test('G5 study.js [23] buildNotebookLmExportMarkdown renders AR & EN sections and citations', () => {
  const nb = {
    id: 'nb1',
    title: 'Organic Chemistry',
    goal: 'Ace midterm',
    sources: [{ id: 's1', title: 'ch1.txt', kind: 'text', mimeType: 'text/plain', text: 'Alkanes are saturated hydrocarbons.' }],
    analysis: {
      summary: 'Summary grounded in [1].',
      citations: ['[1] ch1.txt'],
      keyPoints: ['Single bonds only'],
      mindMap: { root: 'Hydrocarbons', branches: [{ label: 'Alkanes', children: ['Methane'] }] },
      flashcards: [{ front: 'C|H ratio?', back: 'CnH2n+2' }],
      quiz: [{ question: 'Formula?', options: ['CnH2n+2', 'CnH2n'], answerIndex: 0, explanation: 'Saturated' }],
      audioScript: 'Welcome to this quick audio overview.',
      studyPlan: [{ title: 'Review alkanes', durationMin: 25, dayOffset: 0, tip: 'Active recall' }]
    }
  };
  const arMd = buildNotebookLmExportMarkdown(nb, 'ar');
  const enMd = buildNotebookLmExportMarkdown(nb, 'en');
  assert.ok(arMd.includes('Google NotebookLM') && arMd.includes('الملخّص الموثّق') && arMd.includes('[1]'));
  assert.ok(enMd.includes('Cited Summary') && enMd.includes('Practice Quiz & Answers') && enMd.includes('C\\|H ratio?'));
});

test('G5 study.js [24] renderMindMapHTML escapes XSS and honors RTL/LTR', () => {
  const htmlAr = renderMindMapHTML({
    root: '<img src=x onerror=alert(1)>',
    branches: [{ label: 'Branch "A"', children: ['<b>child</b>'] }]
  }, 'ar');
  assert.ok(htmlAr.includes('dir="rtl"'));
  assert.ok(!htmlAr.includes('<img') && !htmlAr.includes('<b>'));
  assert.ok(htmlAr.includes('&lt;img') && htmlAr.includes('&lt;b&gt;'));
  assert.equal(renderMindMapHTML(null, 'en'), '');
  assert.ok(renderMindMapHTML({ root: 'Core', branches: [] }, 'en').includes('dir="ltr"'));
});
