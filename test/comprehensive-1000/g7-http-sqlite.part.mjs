// BloomDay comprehensive-1000 split: Group 7 (Live HTTP + SQLite integration) & G8 OTA [15] (/api/ota/manifest).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { generateSyncId, syncPush, syncPull } from '../../public/js/sync-and-ai.js';
import { hashSyncId } from '../../worker/src/classifier.mjs';
import { createBloomDayServer } from '../../server/dev-server.mjs';

const TMP_DIR = 'E:\\AI-Workspace\\tmp';
const createdTempFiles = [];
const mockWavBase64 = 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA=';

function removeSqliteWithSidecars(dbPath) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.rmSync(dbPath + suffix, { force: true }); } catch { /* ignore */ }
  }
}

/* ============================================================================
 * GROUP 7: 48 Live Local HTTP + SQLite Integration Tests (dev-server.mjs)
 * ========================================================================== */

const ADMIN_TOKEN = 'bloomday-comp-admin-token-v5';
const dbUnconf = path.join(TMP_DIR, `bloomday-comp-unconf-${Date.now()}.sqlite`);
const dbMock = path.join(TMP_DIR, `bloomday-comp-mock-${Date.now()}.sqlite`);
createdTempFiles.push(dbUnconf, dbMock);

const srvUnconf = await createBloomDayServer({
  dbPath: dbUnconf,
  adminToken: ADMIN_TOKEN,
  port: 0,
  host: '127.0.0.1',
  loadVaultKeys: false,
  startScheduler: false,
  envOverrides: {
    GEMINI_API_KEY: '',
    GROQ_API_KEY: '',
    OPENROUTER_API_KEY: '',
    ZAI_API_KEY: '',
    COHERE_API_KEY: '',
    FREELLMAPI_URL: '',
    TELEGRAM_BOT_TOKEN: '',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: ''
  }
});

const srvMock = await createBloomDayServer({
  dbPath: dbMock,
  adminToken: ADMIN_TOKEN,
  port: 0,
  host: '127.0.0.1',
  loadVaultKeys: false,
  startScheduler: false,
  envOverrides: {
    GEMINI_API_KEY: 'mock-gemini-key',
    GROQ_API_KEY: 'mock-groq-key',
    OPENROUTER_API_KEY: '',
    ZAI_API_KEY: '',
    COHERE_API_KEY: '',
    FREELLMAPI_URL: '',
    BLOOM_LOCAL_ONLY: 'false',
    BLOOM_AI_CLOUD: 'true',
    BLOOM_DATA_CLASS: 'public',
    BLOOM_AUDIENCE_AGE: 'adult_18_plus'
  }
});

async function withMockedExternalFetch(handler, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url);
    if (urlStr.startsWith('http://127.0.0.1:') || urlStr.startsWith('http://localhost:')) {
      return realFetch(input, init);
    }
    return handler(urlStr, init, realFetch);
  };
  try {
    return await fn(realFetch);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// 7A. Health & Unconfigured 503 Tests
test('G7 HTTP [1] /api/health unconfigured reports v5.0 flags accurately', async () => {
  const h = await fetch(`${srvUnconf.url}/api/health`).then(r => r.json());
  assert.equal(h.ok, true);
  assert.equal(h.version, '10.0');
  assert.equal(h.otaConfigured, true);
  assert.equal(h.ttsConfigured, false);
  assert.equal(h.studyConfigured, false);
  assert.equal(h.voiceConfigured, false);
  assert.equal(h.notebookLmBridge, true);
});

test('G7 HTTP [2] /api/health configured reports v5.0 true flags', async () => {
  const h = await fetch(`${srvMock.url}/api/health`).then(r => r.json());
  assert.equal(h.ok, true);
  assert.equal(h.version, '10.0');
  assert.equal(h.otaConfigured, true);
  assert.equal(h.ttsConfigured, true);
  assert.equal(h.studyConfigured, true);
  assert.equal(h.voiceConfigured, true);
  assert.equal(h.notebookLmBridge, true);
});

test('G7 HTTP [3] OPTIONS preflight returns 204 with CORS headers', async () => {
  const r = await fetch(`${srvUnconf.url}/api/health`, { method: 'OPTIONS' });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});

test('G7 HTTP [4] unknown /api/* route returns 404 JSON', async () => {
  const r = await fetch(`${srvUnconf.url}/api/does-not-exist`);
  assert.equal(r.status, 404);
  assert.equal((await r.json()).ok, false);
});

test('G7 HTTP [5] /api/tts returns 400 on empty text', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '   ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [6] /api/tts returns 400 on invalid JSON', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: '{broken'
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [7] /api/tts returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Hello BloomDay', gender: 'female', lang: 'en' })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [8] /api/study/analyze returns 400 on empty sources', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [9] /api/study/analyze returns 400 on >12 sources', async () => {
  const sources = Array.from({ length: 13 }, (_, i) => ({ kind: 'text', title: `s${i}`, text: 'hello' }));
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [10] /api/study/analyze returns 400 on unsupported binary MIME', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'bad', mimeType: 'application/x-evil', dataBase64: 'AAAA' }] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [11] /api/study/analyze returns 400 on missing dataBase64', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'image', title: 'x.png', mimeType: 'image/png', dataBase64: '' }] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [12] /api/study/analyze returns 413 on oversized >8MB binary source', async () => {
  const bigB64 = Buffer.alloc(8 * 1024 * 1024 + 100).toString('base64');
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'big.pdf', mimeType: 'application/pdf', dataBase64: bigB64 }] })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [13] /api/study/analyze returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }] })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [14] /api/study/ask returns 400 on missing question', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }], question: '  ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [15] /api/study/ask returns 400 on bad MIME', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'image', title: 'bad.svg', mimeType: 'image/svg+xml', dataBase64: 'AAAA' }], question: 'What?' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [16] /api/study/ask returns 413 on oversized >8MB binary source', async () => {
  const bigB64 = Buffer.alloc(8 * 1024 * 1024 + 50).toString('base64');
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'huge.pdf', mimeType: 'application/pdf', dataBase64: bigB64 }], question: 'What?' })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [17] /api/study/ask returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }], question: 'Summarize?' })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [18] /api/transcribe returns 400 on empty multipart audio', async () => {
  const form = new FormData();
  form.append('file', new Blob([], { type: 'audio/webm' }), 'empty.webm');
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, { method: 'POST', body: form });
  assert.equal(r.status, 400);
});

test('G7 HTTP [19] /api/transcribe returns 400 on missing audioBase64', async () => {
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [20] /api/transcribe returns 503 when unconfigured', async () => {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'v.webm');
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, { method: 'POST', body: form });
  assert.equal(r.status, 503);
});

// 7B. Mocked 200 AI Media Endpoints on srvMock
test('G7 HTTP [21] /api/tts returns 200 mocked Gemini WAV', async () => {
  const wavB64 = mockWavBase64;
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wavB64 } }] } }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', gender: 'female', voiceName: 'Kore', lang: 'en' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.audioBase64, wavB64);
    assert.equal(j.mimeType, 'audio/wav');
  });
});

test('G7 HTTP [22] /api/tts converts Gemini L16 PCM to WAV over HTTP', async () => {
  const pcmB64 = Buffer.alloc(96).toString('base64');
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcmB64 } }] } }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'أهلا', gender: 'male', voiceName: 'Puck', lang: 'ar' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.mimeType, 'audio/wav');
    const wav = Buffer.from(j.audioBase64, 'base64');
    assert.equal(wav.byteLength, 44 + 96);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  });
});

test('G7 HTTP [23] /api/tts falls back to Groq Orpheus when Gemini fails', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('generativelanguage')) return new Response('', { status: 500 });
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  }, async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Welcome', gender: 'male', lang: 'en' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source, 'groq-orpheus');
  });
});

test('G7 HTTP [24] /api/study/analyze returns 200 on mocked multimodal PDF + image + text', async () => {
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            title: 'Mixed Sources',
            summary: 'Grounded [1] [2] [3]',
            keyPoints: [{ point: 'Point A', citation: '[1]' }],
            mindMap: { root: 'Root', branches: [{ label: 'B1', children: ['C1'] }] },
            flashcards: [{ q: 'Q', a: 'A', citation: '[2]' }],
            quiz: [{ q: 'Test?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Because' }],
            audioOverviewScript: 'Audio recap',
            studyPlan: { advice: '20m sprints', actions: [] }
          })
        }]
      }
    }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/study/analyze`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang: 'en',
        sources: [
          { kind: 'pdf', title: 's1.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0x' },
          { kind: 'image', title: 's2.png', mimeType: 'image/png', dataBase64: 'iVBORw0K' },
          { kind: 'text', title: 's3.txt', text: 'Lecture notes' }
        ]
      })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.analysis.title, 'Mixed Sources');
    assert.equal(j.analysis.quiz[0].options.length, 4);
  });
});

test('G7 HTTP [25] /api/study/ask returns 200 on mocked multimodal PDF + image + text', async () => {
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            answer: 'Found in [1] and [2].',
            citations: ['[1]', '[2]'],
            actions: [{ type: 'add_goal', title: 'Review [1]', cat: 'study' }]
          })
        }]
      }
    }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/study/ask`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang: 'en',
        question: 'Explain this',
        sources: [
          { kind: 'pdf', title: 's1.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0x' },
          { kind: 'image', title: 's2.webp', mimeType: 'image/webp', dataBase64: 'UklGRg==' },
          { kind: 'text', title: 's3.txt', text: 'More notes' }
        ]
      })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.deepEqual(j.citations, ['[1]', '[2]']);
    assert.deepEqual(j.actions, []); // Explanation only, even with multimodal sources.
  });
});

test('G7 HTTP [26] /api/transcribe returns 200 mocked Groq Whisper', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('api.groq.com')) {
      return new Response(JSON.stringify({ text: 'صباح الخير يا بلوم' }), { status: 200 });
    }
    return new Response('', { status: 404 });
  }, async () => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }), 'voice.webm');
    const r = await fetch(`${srvMock.url}/api/transcribe`, { method: 'POST', body: form });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.text, 'صباح الخير يا بلوم');
    assert.equal(j.source, 'groq');
  });
});

test('G7 HTTP [27] /api/transcribe base64 falls back to Gemini when Groq fails', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('api.groq.com')) return new Response('', { status: 500 });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Fallback transcript' }] } }]
    }), { status: 200 });
  }, async () => {
    const r = await fetch(`${srvMock.url}/api/transcribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: Buffer.from([1, 2, 3, 4]).toString('base64'), mimeType: 'audio/wav' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source, 'gemini');
    assert.equal(j.text, 'Fallback transcript');
  });
});

// 7C. Sync Push/Pull & Privacy in SQLite
const syncUser1 = generateSyncId();
const syncUser2 = generateSyncId();
const syncUserHash1 = await hashSyncId(syncUser1);

test('G7 HTTP [28] syncPush -> /api/sync/push persists zero plaintext syncId & zero dataBase64', async () => {
  const state = {
    v: 2,
    syncId: syncUser1,
    updatedAt: Date.now(),
    name: 'Amira',
    lang: 'ar',
    voiceGender: 'female',
    profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
    weatherCache: { temp: 25 },
    aiChat: [{ id: 'c1', role: 'user', text: 'PRIVATE_CHAT_TOKEN_XYZ', ts: 100 }],
    wellness: { cycleEnabled: true, symptomLogs: { '2026-12-26': { symptoms: ['PRIVATE_CYCLE_SYMPTOM'], flow: 'heavy' } } },
    studyNotebooks: [{
      id: 'nb1',
      title: 'Chemistry',
      updatedAt: 500,
      sources: [{ id: 's1', title: 'chem.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ_LEAK', sizeBytes: 120 }]
    }],
    printable: { theme: 'sage', layout: 'study', updatedAt: 500 },
    days: {}
  };
  const push = await syncPush(state, srvMock.url);
  assert.equal(push.ok, true);
  assert.equal(push.revision, 1);

  const rows = srvMock.db.prepare('SELECT sync_id_hash, payload_json FROM user_states WHERE sync_id_hash = ?').all(syncUserHash1);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].sync_id_hash, syncUser1);
  assert.equal(rows[0].payload_json.includes(syncUser1), false);
  assert.equal(rows[0].payload_json.includes('JVBERi0xLjQ_LEAK'), false);
  assert.equal(rows[0].payload_json.includes('weatherCache'), false);
});

test('G7 HTTP [29] /api/sync/pull restores synced state with normalized syncId', async () => {
  const pulled = await syncPull(syncUser1, srvMock.url);
  assert.equal(pulled.ok, true);
  assert.equal(pulled.found, true);
  assert.equal(pulled.state.name, 'Amira');
  assert.equal(pulled.state.syncId, syncUser1);
  assert.equal(pulled.state.studyNotebooks.length, 1);
});

test('G7 HTTP [30] /api/sync/push ignores stale older updatedAt revision', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, state: { updatedAt: 1, name: 'Stale', lang: 'ar' } })
  }).then(res => res.json());
  assert.equal(r.ok, true);
  assert.equal(r.ignored, true);
});

test('G7 HTTP [31] second synced EN male user populates admin breakdown cleanly', async () => {
  const push = await syncPush({
    v: 2,
    syncId: syncUser2,
    updatedAt: Date.now(),
    name: 'Omar',
    lang: 'en',
    voiceGender: 'male',
    profile: { countryCode: 'MA', city: 'Rabat', tz: 'Africa/Casablanca' },
    days: {}
  }, srvMock.url);
  assert.equal(push.ok, true);
});

test('G7 HTTP [32] /api/sync/push rejects invalid syncId with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: 'BAD', state: {} })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [33] /api/sync/pull rejects invalid syncId with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/pull?id=BAD`);
  assert.equal(r.status, 400);
});

// 7D. Emotion & AI Usage Seeding for Admin Overview
test('G7 HTTP [34] /api/checkins/emotion seeds emotionPulse rows', async () => {
  const r1 = await fetch(`${srvMock.url}/api/checkins/emotion`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, emotion: 'calm', intensity: 4, energy: 3, consent: { moodSharing: true } })
  });
  const r2 = await fetch(`${srvMock.url}/api/checkins/emotion`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser2, emotion: 'happy', intensity: 5, energy: 5, consent: { moodSharing: true } })
  });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
});

test('G7 HTTP [35] /api/ai increments ai_usage_daily counter for today', async () => {
  const r = await fetch(`${srvMock.url}/api/ai`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, lang: 'en', prompt: 'I want to hurt myself', context: {} })
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.source, 'safety');
  assert.deepEqual(j.actions, []);
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: 'Take one calm step today ♡' }] } }]
  }), { status: 200 }), async () => {
    const r2 = await fetch(`${srvMock.url}/api/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: syncUser1, lang: 'en', prompt: 'Quick tip please', context: { name: 'Amira', lang: 'en' } })
    });
    assert.equal(r2.status, 200);
  });
});

// 7E. /api/feedback Validation & Sentiment Matrix
test('G7 HTTP [36] /api/feedback rejects empty message with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [37] /api/feedback rejects invalid JSON with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: 'not-json'
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [38] /api/feedback rejects message >2KB with 413', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'a'.repeat(2100) })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [39] /api/feedback stores rating 5 positive study surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, lang: 'en', rating: 5, surface: 'study', message: 'Love NotebookLM flashcards!' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.category, 'study');
  assert.equal(j.rating, 5);
  assert.equal(j.surface, 'study');
  assert.equal(j.sentiment, 'positive');
});

test('G7 HTTP [40] /api/feedback stores rating 3 neutral voice surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser2, lang: 'ar', rating: 3, surface: 'voice', message: 'ميزة الصوت والمايك' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, 3);
  assert.equal(j.surface, 'voice');
  assert.equal(j.sentiment, 'neutral');
});

test('G7 HTTP [41] /api/feedback stores rating 1 negative print surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 1, surface: 'print', message: 'Broken printable pdf layout' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, 1);
  assert.equal(j.surface, 'print');
  assert.equal(j.sentiment, 'negative');
});

test('G7 HTTP [42] /api/feedback clamps invalid rating to null & unknown surface to general', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 99, surface: 'unknown_tab', message: 'Great weather forecast' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, null);
  assert.equal(j.surface, 'general');
  assert.equal(j.sentiment, 'positive');
  assert.equal(j.category, 'weather');
});

test('G7 HTTP [43] /api/feedback rating 0 treated as null falling back to text sentiment', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 0, surface: 'chat', message: 'Slow crash bug' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, null);
  assert.equal(j.sentiment, 'negative');
});

// 7F. /api/admin/feedback-summary Fail-Closed & Privacy Verification
test('G7 HTTP [44] /api/admin/feedback-summary returns 401 without token', async () => {
  assert.equal((await fetch(`${srvMock.url}/api/admin/feedback-summary`)).status, 401);
});

test('G7 HTTP [45] /api/admin/feedback-summary returns 401 with wrong Bearer token', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, { headers: { Authorization: 'Bearer wrong' } });
  assert.equal(r.status, 401);
});

test('G7 HTTP [46] /api/admin/feedback-summary returns 401 with wrong x-admin-token', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, { headers: { 'x-admin-token': 'nope' } });
  assert.equal(r.status, 401);
});

test('G7 HTTP [47] /api/admin/feedback-summary 200 overview aggregates ratings, sentiment, users, emotions & AI usage', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` }
  });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.total, 5);

  const ov = d.overview;
  assert.equal(ov.ratedCount, 3);
  assert.equal(ov.avgRating, 3);
  assert.deepEqual(ov.sentimentBreakdown, { positive: 2, neutral: 1, negative: 2 });

  assert.equal(ov.users.totalSynced, 2);
  assert.equal(ov.users.byLang.ar, 1);
  assert.equal(ov.users.byLang.en, 1);
  // Wave 1A buildSafeSyncPayload strict allowlist strips non-allowlisted top-level voiceGender
  assert.deepEqual(ov.users.voiceGenderPref, { female: 0, male: 0, unset: 2 });
  assert.equal(ov.users.studyUsers, 1);
  assert.equal(ov.users.printableUsers, 1);

  assert.ok(ov.emotionPulse.calm >= 1);
  assert.ok(ov.emotionPulse.happy >= 1);
  assert.ok(ov.aiRequestsToday >= 1);
});

test('G7 HTTP [48] /api/admin/feedback-summary leaks ZERO syncId, sync_id_hash, chat text or cycle data', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, {
    headers: { 'x-admin-token': ADMIN_TOKEN }
  });
  assert.equal(r.status, 200);
  const raw = await r.text();
  assert.ok(!raw.includes(syncUser1), 'Raw syncId 1 leaked!');
  assert.ok(!raw.includes(syncUser2), 'Raw syncId 2 leaked!');
  assert.ok(!raw.includes(syncUserHash1), 'sync_id_hash leaked!');
  assert.ok(!raw.includes('sync_id_hash'), 'sync_id_hash column leaked!');
  assert.ok(!raw.includes('PRIVATE_CHAT_TOKEN_XYZ'), 'Chat text leaked!');
  assert.ok(!raw.includes('PRIVATE_CYCLE_SYMPTOM'), 'Cycle data leaked!');
});


test('G8 OTA [15] GET /api/ota/manifest returns 200 with Cache-Control: no-store', async () => {
  const r = await fetch(`${srvMock.url}/api/ota/manifest`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') || '', /no-store/i);
  const m = await r.json();
  assert.equal(m.schema, 1);
  assert.equal(typeof m.version, 'string');
  assert.ok(m.minNativeVersionCode >= 720);
});

// Register cleanup after all top-level awaits and test registrations.
after(async () => {
  await srvUnconf.close();
  await srvMock.close();
  for (const dbPath of createdTempFiles) removeSqliteWithSidecars(dbPath);
});

