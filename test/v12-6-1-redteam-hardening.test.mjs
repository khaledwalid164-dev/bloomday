// BloomDay v12.6.1 — Red-Team Hardening & Multimodal/Privacy Closure Regression Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import worker from '../worker/src/index.mjs';
import { handleSyncPush } from '../worker/src/sync-routes.mjs';
import { normalizeStudySourcesWithMeta } from '../worker/src/study-engine.mjs';
import { sanitizeSearchQuery } from '../worker/src/live-web-search.mjs';
import { parseAiDeepLinks, searchAppKnowledge } from '../public/js/ai-app-index.js';
import { parseFinanceCsv } from '../public/js/ui-space-money.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createDb() {
  const raw = new DatabaseSync(':memory:');
  const migDir = path.join(ROOT, 'worker', 'migrations');
  for (const f of fs.readdirSync(migDir).filter(x => x.endsWith('.sql')).sort()) {
    raw.exec(fs.readFileSync(path.join(migDir, f), 'utf8'));
  }
  return {
    raw,
    prepare(sql) {
      const stmt = raw.prepare(sql);
      let vals = [];
      return {
        bind(...args) { vals = args; return this; },
        async first() { return stmt.get(...vals) ?? null; },
        async all() { return { success: true, results: stmt.all(...vals) }; },
        async run() {
          const results = stmt.all(...vals);
          const changes = raw.prepare('SELECT changes() AS c').get().c;
          return { success: true, results, meta: { changes } };
        },
      };
    },
    async batch(stmts) {
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
}

test('V-01: outfit-vision uses active gemini-3.1-flash-lite default (not deprecated 2.5-flash)', () => {
  const src = readText('worker/src/outfit-vision.mjs');
  assert.match(src, /GEMINI_VISION_MODEL\s*\|\|\s*'gemini-3\.1-flash-lite'/);
  assert.doesNotMatch(src, /'gemini-2\.5-flash'/);
});

test('V-02: worker/src/index.mjs passes userName into sanitizeSearchQuery', () => {
  const src = readText('worker/src/index.mjs');
  assert.match(src, /sanitizeSearchQuery\s*\(\s*rawPrompt\s*,\s*\{\s*userName:/);
  const scrubbed = sanitizeSearchQuery('latest weather news for Nadia Hassan in Cairo', { userName: 'Nadia Hassan' });
  assert.doesNotMatch(scrubbed, /Nadia|Hassan/i);
});

test('V-03: /api/outfit/vision rejects SVG disguised as image/png via magic-bytes check', async () => {
  const env = { BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true' };
  const svgB64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>').toString('base64');
  const res = await worker.fetch(new Request('https://bloomday.test/api/outfit/vision', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ imageBase64: svgB64, mimeType: 'image/png' }),
  }), env, {});
  assert.equal(res.status, 400);
  const j = await res.json();
  assert.equal(j.ok, false);
  assert.match(String(j.error || ''), /signature/i);
});

test('V-04: handleSyncPush rejects mismatched ownershipProof with 403 (blocks overwrite)', async () => {
  const db = createDb();
  const env = { DB: db, BLOOM_SYNC_REMOTE: 'true', BLOOM_LOCAL_ONLY: 'false' };
  const sid = 'BD-RT04-ABCD-1234';
  try {
    const r1 = await handleSyncPush(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: sid, ownershipProof: 'owner-secret-proof-1', state: { updatedAt: 1000, lang: 'ar', goals: [] } }),
    }), env);
    assert.equal(r1.status, 200);

    const r2 = await handleSyncPush(new Request('https://bloomday.test/api/sync/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: sid, ownershipProof: 'attacker-wrong-proof-2', state: { updatedAt: 2000, lang: 'en', goals: [] } }),
    }), env);
    assert.equal(r2.status, 403);
  } finally {
    db.raw.close();
  }
});

test('V-05: parseFinanceCsv maps negative unlabelled refunds to income (not expense)', () => {
  const csv = 'date,note,amount\n2027-01-02,Store refund,-50.00\n2027-01-02,Coffee,25.00';
  const parsed = parseFinanceCsv(csv, { defaultCurrency: 'EGP', defaultDate: '2027-01-02' });
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].type, 'income');
  assert.equal(parsed.rows[0].amount, 50);
  assert.equal(parsed.rows[1].type, 'expense');
  assert.equal(parsed.rows[1].amount, 25);
});

test('V-06/V-07/V-08: canonical bloom:// route list, dangerous link strip, accurate counts', () => {
  const ai = readText('worker/src/ai-engine.mjs');
  assert.match(ai, /bloom:\/\/play/);
  assert.match(ai, /NEVER emit bloom:\/\/entertainment/);
  assert.match(ai, /200 realistic EG\/DZ\/IN\/BD itineraries/);
  assert.match(ai, /84 tiered badges/);

  const parsed = parseAiDeepLinks('Check [Evil](javascript:alert(1)) and [Data](data:text/html,x) and [Play](bloom://play)');
  assert.doesNotMatch(parsed.cleanText, /javascript:|data:text/i);
  assert.deepEqual(parsed.links.map(l => l.route), ['bloom://play']);

  const idxSrc = readText('public/js/ai-app-index.js');
  assert.match(idxSrc, /530 recipes/);
  assert.match(idxSrc, /145/);
  assert.match(idxSrc, /84 badges/);
  assert.doesNotMatch(idxSrc, /470 recipes|180\)|64 badges/);
  assert.equal(typeof searchAppKnowledge, 'function');
});

test('V-09/V-10/V-11 + ReDoS: private IP guard, bounded transcribe, omittedSources, O(n) ArXiv XML', () => {
  const lws = readText('worker/src/live-web-search.mjs');
  assert.ok(lws.includes('/^172\\.(?:1[6-9]|2\\d|3[01])\\./'), '172.16-31 private range regex missing');
  assert.match(lws, /::ffff:/);
  assert.match(lws, /function extractXmlTag\(/);
  assert.doesNotMatch(lws, /<id\\b\[\^>\]\*>/);

  const idx = readText('worker/src/index.mjs');
  assert.doesNotMatch(idx, /raw\s*=\s*await\s+request\.text\(\)/);
  assert.ok(idx.split(/\r?\n/).length < 1000, 'worker/src/index.mjs must stay < 1000 lines');

  const twenty = Array.from({ length: 20 }, (_, i) => ({ kind: 'text', title: `S${i}`, text: `Note ${i} content` }));
  const norm = normalizeStudySourcesWithMeta(twenty);
  assert.equal(norm.sources.length, 12);
  assert.equal(norm.omittedSources, 8);
  assert.equal(norm.truncated, true);
});
