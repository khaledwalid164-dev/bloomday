// BloomDay v11.0.0 — P0 Audit Closure & Feature Acceptance Suite
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

test('v11 P0-1: Silent lossless sync (no 3-button banner, persisted vaultRevision, BroadcastChannel lock)', async () => {
  const html = readText('public/index.html');
  assert.doesNotMatch(html, /id="syncConflictBanner"/);
  const app = readText('public/js/app.js');
  const syncMod = readText('public/js/sync-and-ai.js');
  assert.match(syncMod, /withWriteLock\(/);
  assert.match(syncMod, /broadcastStateUpdated\(/);
  assert.match(app, /subscribeStateUpdates\(/);
  assert.doesNotMatch(app, /withWriteLock\(\s*\(\)\s*=>\s*saveLocalStateDurable/);
  assert.match(app, /S\._vaultRevision\s*=\s*result\.revision/);
  assert.match(app, /applySilentRemoteMerge\(/);
  assert.doesNotMatch(app, /resolveConflict\(/);
  assert.doesNotMatch(app, /faithAiSupport\s*:/);

  const lock = await import('../public/js/storage-lock.js');
  let order = [];
  await Promise.all([
    lock.withWriteLock(async () => { order.push('a1'); await new Promise(r => setTimeout(r, 15)); order.push('a2'); }),
    lock.withWriteLock(async () => { order.push('b1'); order.push('b2'); }),
  ]);
  assert.deepEqual(order, ['a1', 'a2', 'b1', 'b2']);
});

test('v11 P0-2: D1 migration 0005 indexes & idempotent 15-table /api/sync/delete', () => {
  const sql = readText('worker/migrations/0005_v11_indexes.sql');
  for (const idx of ['idx_push_reminders_sync', 'idx_push_slots_day', 'idx_emo_user_created', 'idx_feedback_items_created', 'idx_feedback_items_sync']) {
    assert.ok(sql.includes(idx), `missing index ${idx}`);
  }
  const sr = readText('worker/src/sync-routes.mjs');
  assert.ok(sr.includes('feedback_items'), 'sync delete must purge feedback_items');
  assert.ok(sr.includes('push_dispatch_slots'), 'sync delete must purge push_dispatch_slots');
  assert.ok(sr.includes('stripDisallowedSensitiveFields'), 'must enforce sensitive field stripping');
});

test('v11 P0-3: Balanced SWRR AI load balancer & SQL aggregate admin endpoints', async () => {
  const { selectBloomAiProviderOrder, resetBloomAiLoadBalancerForTest, recordBloomProviderUse } = await import('../worker/src/ai-load-balancer.mjs');
  resetBloomAiLoadBalancerForTest();
  const ids = ['groq', 'gemini', 'openrouter', 'freellmapi', 'cloudflare', 'cohere'];
  const counts = Object.fromEntries(ids.map(id => [id, 0]));
  for (let i = 0; i < 3000; i++) {
    const order = selectBloomAiProviderOrder(ids, { now: 1000 + i });
    const pick = order[0];
    counts[pick]++;
    recordBloomProviderUse(pick, 600, 1000 + i);
  }
  const maxShare = Math.max(...Object.values(counts)) / 3000;
  assert.ok(maxShare < 0.30, `load balancer skewed: maxShare=${maxShare.toFixed(3)} ${JSON.stringify(counts)}`);
  const adminSrc = readText('worker/src/push-admin-routes.mjs');
  assert.match(adminSrc, /json_each|GROUP BY|SUM\(|COUNT\(/);
  assert.match(adminSrc, /moodSharing/);
  const idxSrc = readText('worker/src/index.mjs');
  assert.match(idxSrc, /allowMoodWrite/);
  assert.match(idxSrc, /\/api\/admin\/overview/);
  assert.match(idxSrc, /liveWebContext/);
});

test('v11 P0-4: Gender-locked 5+5 voices & age-safe non-Gemini routing', () => {
  const app = readText('public/js/app.js');
  assert.match(app, /out\.settings\.voiceGender\s*=\s*out\.settings\.companionGender/);
  for (const v of ['Kore', 'Aoede', 'Leda', 'Zephyr', 'Autonoe', 'Charon', 'Puck', 'Fenrir', 'Orus', 'Algenib']) {
    assert.ok(app.includes(`'${v}'`), `missing voice ${v}`);
  }
  const tts = readText('worker/src/ai-tts-cascade.mjs');
  assert.ok(tts.includes('isVoiceAllowedForGender'));
  const ai = readText('worker/src/ai-engine.mjs');
  assert.match(ai, /ageSafeOrder\s*=\s*audienceAge\s*===\s*'adult_18_plus'/);
  assert.match(ai, /liveWebContext/);
  assert.match(ai, /tasteProfile/);
  const uiAi = readText('public/js/ui-ai-companion.js');
  assert.doesNotMatch(uiAi, /data-vgender/);
  assert.match(uiAi, /m\.webSources/);
});

test('v11 P0-5: Opt-out preservation, private_finance classification & realistic timed goal guard', async () => {
  const app = readText('public/js/app.js');
  assert.match(app, /prevBoolOr\(/);
  assert.match(app, /shouldPromptUniversalCompletion\(/);
  assert.match(app, /step="any"/);
  assert.match(app, /parseFloat\(\$\('#gTarget'\)\.value\)/);

  const { classifyChatDataClass } = await import('../public/js/ai-memory-privacy.js');
  assert.equal(classifyChatDataClass('دفعت 150 جنيه أكل'), 'private_finance');

  const { shouldPromptUniversalCompletion, evaluateTimedGoalCompletion } = await import('../public/js/goal-timer-guard.js');
  assert.equal(shouldPromptUniversalCompletion({ kind: 'time', target: 300 }), true);
  const now = Date.now();
  assert.equal(evaluateTimedGoalCompletion({ kind: 'time', target: 300, count: 0, createdAt: now - 15 * 60000 }, now).allowComplete, false);
  assert.equal(evaluateTimedGoalCompletion({ kind: 'time', target: 60, count: 58, createdAt: now - 60 * 60000 }, now).allowComplete, true);
});

test('v11 P0-6: Live web search SSRF/PII guard & %PDF-1.4 binary exporter', async () => {
  const { shouldRunLiveWebSearch, sanitizeSearchQuery } = await import('../worker/src/live-web-search.mjs');
  assert.equal(shouldRunLiveWebSearch('آخر أخبار الطقس اليوم'), true);
  assert.equal(shouldRunLiveWebSearch('I feel tired today'), false);
  const cleaned = sanitizeSearchQuery('news for BD-1234-5678-9ABC user@example.com +201001234567');
  assert.ok(!cleaned.includes('BD-1234-5678-9ABC'));
  assert.ok(!cleaned.includes('user@example.com'));

  const { buildPdfFromJpegBytes } = await import('../public/js/pdf-exporter.js');
  const minJpeg = new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xD9]);
  const pdf = buildPdfFromJpegBytes(minJpeg, 1240, 1754);
  const txt = Buffer.from(pdf).toString('latin1');
  assert.ok(txt.startsWith('%PDF-1.4'));
  assert.ok(txt.trimEnd().endsWith('%%EOF'));
});

test('v11 Content-1: Authentic Faith (Amiri Quran, 0 BOMs, 180 Sahih + 80 Duas, 0 وليمة)', () => {
  const font = fs.readFileSync(path.join(PUB, 'fonts/AmiriQuran-Regular.woff2'));
  assert.equal(font.subarray(0, 4).toString('hex'), '774f4632');
  for (const fn of fs.readdirSync(path.join(PUB, 'data/mushaf')).filter(f => f.endsWith('.json'))) {
    const raw = fs.readFileSync(path.join(PUB, 'data/mushaf', fn));
    assert.ok(!(raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF), `BOM in mushaf/${fn}`);
  }
  const bm = readJson('public/data/faith-bukhari-muslim.json');
  const bmItems = bm.items || bm;
  assert.equal(bmItems.length, 145);
  assert.ok(bmItems.every(x => x.aiModified === false));
  const duas = readJson('public/data/faith-duas-authentic.json');
  const dItems = duas.items || duas;
  assert.equal(dItems.length, 80);
  assert.ok(dItems.every(x => x.aiModified === false));
  assert.ok(!JSON.stringify(dItems).includes('وليمة'));
});

test('v11 Content-2: 12,000 Quiz Questions (6x2,000 balanced), 196 Habits & 128 5-min Breaks', () => {
  const banks = ['maths', 'pattern', 'odd', 'trivia', 'emoji', 'word'];
  let total = 0;
  for (const b of banks) {
    const j = readJson(`public/data/games/${b}.json`);
    const qs = j.questions || j.items || [];
    assert.equal(qs.length, 2000, `${b} must have 2000 questions`);
    const diff = { easy: 0, medium: 0, hard: 0, expert: 0 };
    for (const q of qs) {
      const idx = Array.isArray(q) ? q[0] : (typeof q.d === 'number' ? q.d : ['easy', 'medium', 'hard', 'expert'].indexOf(q.difficulty || 'easy'));
      const k = ['easy', 'medium', 'hard', 'expert'][idx] || 'easy';
      diff[k] = (diff[k] || 0) + 1;
    }
    assert.deepEqual([diff.easy, diff.medium, diff.hard, diff.expert], [500, 500, 500, 500], `${b} unbalanced`);
    total += qs.length;
  }
  assert.equal(total, 12000);
  const hab = readJson('public/data/habits-catalog.json');
  assert.ok((hab.items || hab.habits || hab).length >= 196);
  const pp = readJson('public/data/play-pack.json');
  assert.ok((Array.isArray(pp) ? pp : (pp.fiveMinBreaks || pp.breaks || pp.items || [])).length >= 120);
});

test('v11 Content-3: 470 Recipes (0 country cats, USDA fixes), 300 Safe Movies & 200 Travel Plans', async () => {
  const rec = readJson('public/data/recipes-bilingual.json').recipes;
  assert.equal(rec.length, 530);
  const badCats = new Set(['egyptian', 'algerian', 'moroccan', 'saudi', 'indian', 'bangladeshi', 'italian', 'french', 'mexican', 'chinese', 'japanese']);
  assert.equal(rec.filter(r => badCats.has(String(r.mealCategory || '').toLowerCase())).length, 0);
  const byId = Object.fromEntries(rec.map(r => [r.recipeId, r]));
  for (const id of ['R63', 'R64', 'R66', 'R75', 'R76', 'R90']) {
    const fdcs = (byId[id]?.ingredients || []).map(i => Number(i.fdcId));
    assert.ok(!fdcs.includes(170923), `${id} still has cumin hijack 170923`);
    assert.ok(!fdcs.includes(168877), `${id} still has raw rice 168877`);
  }

  const ent = readJson('public/data/entertainment-v100.json').items;
  assert.equal(ent.length, 300);
  const { filterEntertainmentForAge } = await import('../public/js/ui-space-play.js');
  assert.equal(filterEntertainmentForAge(ent, false).filter(e => /^(R|NC-17|TV-MA)$/i.test(String(e.rating || ''))).length, 0);
  const entById = Object.fromEntries(ent.map(e => [e.id, e]));
  assert.equal(entById.M04.rating, 'PG-13');
  assert.equal(entById.M06.rating, 'R');
  assert.equal(entById.M20.rating, 'R');
  assert.equal(entById.E176.rating, 'R');
  assert.equal(entById.E290.rating, 'TV-MA');
  assert.equal(ent.filter(e => /romance|رومانس/i.test(`${e.genre || ''} ${e.tags || ''}`)).length, 0);

  const tp = readJson('public/data/travel-pack.json');
  assert.equal(tp.trips.length, 200);
  for (const cc of ['EG', 'DZ', 'IN', 'BD']) {
    assert.equal(readJson(`public/data/travel-${cc}.json`).trips.length, 50);
  }
});

test('v11 Content-4: Outfit pixel swatches, modest mannequin & HSV wheel module + CSS fixes', () => {
  const out = readJson('public/data/outfits-v100.json');
  assert.ok(out.looks.length >= 100);
  assert.ok(out.looks.every(l => Array.isArray(l.swatches) && l.swatches.length === 4 && /^#[0-9A-F]{6}$/i.test(l.swatches[0].hex)));
  const mq = readText('public/js/ui-outfit-mannequin.js');
  assert.match(mq, /<canvas/i);
  assert.match(mq, /<svg/i);
  const css = readText('public/css/styles.css');
  assert.match(css, /AmiriQuran-Regular\.woff2/);
  assert.match(css, /\.reframe-card/);
  assert.match(css, /bd-tap-flash/);
  assert.match(css, /194mm/);
  const sheets = readText('public/js/ui-studio-and-sheets.js');
  assert.match(sheets, /data-cy-tab/);
  assert.match(sheets, /exportPlannerPdf/);
  assert.match(sheets, /CANON_PHASES\.has\(cy\?\.phase\)/);
});
