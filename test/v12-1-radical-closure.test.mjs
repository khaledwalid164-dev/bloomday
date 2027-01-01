import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSafeDietPlan, DIET_GOALS } from '../public/js/ui-kitchen-nutrition.js';
import { parseFreeTextExpense } from '../public/js/spending-ledger.js';
import { extractGarmentBandsFromPixels } from '../public/js/ui-style-evaluator.js';
import { clipStudySourcesForCloud } from '../public/js/ai-memory-privacy.js';
import { buildLocalBm25Index, searchNotebookLocal } from '../public/js/study-rag.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('v12.1 BUG-1: 1,890 diet days stay within ±10% of dailyKcal with 0 allergen leaks', () => {
  const rec = readJson('public/data/recipes-bilingual.json');
  const items = rec.recipes || rec;
  let totalDays = 0, out10 = 0, allergenLeaks = 0;
  const leakDetails = [];
  const missDetails = [];
  for (const goal of DIET_GOALS) {
    for (const activity of ['low', 'mid', 'high']) {
      for (const mealsPerDay of [3, 4]) {
        for (const excl of [[], ['milk'], ['dairy'], ['eggs'], ['nuts'], ['peanuts'], ['sesame'], ['oats'], ['gluten']]) {
          const plan = buildSafeDietPlan({ goalId: goal.id, mealsPerDay, activity, baseTdee: 1900, recipes: items, excludeAllergens: excl });
          assert.ok(plan.dailyKcal >= goal.minKcal, `medical floor respected for ${goal.id}`);
          for (const d of plan.days) {
            totalDays++;
            const pct = Math.abs(d.totalKcal - plan.dailyKcal) / plan.dailyKcal;
            if (pct > 0.10) {
              out10++;
              if (missDetails.length < 5) missDetails.push({ goal: goal.id, activity, mealsPerDay, excl, target: plan.dailyKcal, sum: d.totalKcal });
            }
            if (excl.length) {
              const recs = d.slots.map(s => items.find(r => r.recipeId === s.recipeId)).filter(Boolean);
              const txt = recs.map(r => `${r.title?.en || ''} ${r.title?.ar || ''} ${(r.ingredients || []).map(i => `${i.name?.en || ''} ${i.name?.ar || ''}`).join(' ')}`).join(' ').toLowerCase();
              for (const al of excl) {
                if ((al === 'dairy' || al === 'milk') && /\b(milk|yogurt|cheese|mozzarella|cheddar|parmesan|feta|labneh|ghee|ricotta|halloumi|cream)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
                if (al === 'nuts' && /\b(almond|walnut|pistachio|cashew|hazelnut|pecan|pine nut)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
                if (al === 'peanuts' && /\b(peanut|peanuts)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
                if (al === 'oats' && /\b(oat|oats)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
                if (al === 'sesame' && /\b(sesame|tahini)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
                if (al === 'eggs' && /\b(egg|eggs|omelette|mayonnaise)\b/.test(txt)) { allergenLeaks++; if (leakDetails.length < 5) leakDetails.push({ al, ids: recs.map(r => r.recipeId) }); }
              }
            }
          }
        }
      }
    }
  }
  assert.equal(totalDays, 1890);
  assert.equal(out10, 0, `kcal misses >10%: ${JSON.stringify(missDetails)}`);
  assert.equal(allergenLeaks, 0, `allergen leaks: ${JSON.stringify(leakDetails)}`);
});

test('v12.1 BUG-2: Arabic/EN finance NLP handles totals, dates, Arabic decimals, qty×unit & refunds (100+ cases)', () => {
  const exactCases = [
    ['اشتريت 2 قهوة بإجمالي 10 جنيه', 1000, 0, 1000],
    ['يوم 5 دفعت 10 جنيه', 1000, 0, 1000],
    ['دفعت ١٠٫٢٥ جنيه', 1025, 0, 1025],
    ['3 قهوة الواحدة ب 20', 6000, 0, 6000],
    ['3 coffee at 20 each', 6000, 0, 6000],
    ['2 × 15.50 EGP', 3100, 0, 3100],
    ['Paid 100 refunded 25', 10000, 2500, 7500],
    ['دفعت 120 وبعدين رجعولي 20 جنيه', 12000, 2000, 10000],
    ['2027-01-01 paid 45.75 USD', 4575, 0, 4575],
    ['دفعت ١٬٢٣٤٫٥٠ جنيه', 123450, 0, 123450],
    ['day 12 spent 88.50', 8850, 0, 8850],
    ['tenner at cafe', 1000, 0, 1000],
    ['fiver for bus', 500, 0, 500],
  ];
  for (const [text, gross, ref, net] of exactCases) {
    const out = parseFreeTextExpense(text, {});
    assert.equal(out.grossMinor, gross, `gross for: ${text}`);
    assert.equal(out.refundMinor, ref, `refund for: ${text}`);
    assert.equal(out.netMinor, net, `net for: ${text}`);
    assert.equal(out.currencyInferredFromDialect, false, `no dialect currency for: ${text}`);
    if (!/\b(egp|usd|eur|gbp|sar|aed)\b/i.test(text)) {
      assert.equal(out.currency, null, `currency stays null for: ${text}`);
      assert.equal(out.needsCurrencyConfirmation, true, `needs confirm for: ${text}`);
    }
  }
  // 100 generated Arabic decimal + date prefix invariants
  for (let i = 1; i <= 100; i++) {
    const day = (i % 28) + 1;
    const whole = 10 + i * 3;
    const dec = String(i % 100).padStart(2, '0');
    const txt = `يوم ${day} دفعت ${whole}٫${dec} جنيه`.replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    const out = parseFreeTextExpense(txt, {});
    assert.equal(out.grossMinor, whole * 100 + (i % 100), `generated case ${i}: ${txt}`);
    assert.equal(out.currencyInferredFromDialect, false);
  }
});

test('v12.1 BUG-3: Style evaluator 0°C handling and honest pixel extraction guards', () => {
  const src = readText('public/js/ui-style-evaluator.js');
  assert.ok(!/Number\([^)]*\)\s*\|\|\s*22/.test(src), '0C fallback bug removed');
  assert.match(src, /Number\.isFinite\(n\)/);

  const W = 40, H = 60;
  const makeBuf = (fn) => {
    const buf = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [r, g, b, a] = fn(x, y);
      const i = (y * W + x) * 4;
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = a;
    }
    return buf;
  };
  // 1. Transparent -> rejected honestly
  const trans = extractGarmentBandsFromPixels(makeBuf(() => [0, 0, 0, 0]), W, H);
  assert.equal(trans.ok, false);
  assert.equal(trans.reason, 'transparent');
  assert.equal(trans.bands.length, 0);

  // 2. Pure white -> rejected honestly
  const white = extractGarmentBandsFromPixels(makeBuf(() => [255, 255, 255, 255]), W, H);
  assert.equal(white.ok, false);
  assert.equal(white.reason, 'uniform_blank');
  assert.equal(white.bands.length, 0);

  // 3. Black garment centered on white studio background -> extracts dark/black (not gray!)
  const blkOnWhite = extractGarmentBandsFromPixels(makeBuf((x, y) => {
    const inside = x >= 12 && x <= 28 && y >= 8 && y <= 56;
    return inside ? [20, 20, 24, 255] : [250, 250, 250, 255];
  }), W, H);
  assert.equal(blkOnWhite.ok, true);
  assert.ok(blkOnWhite.bands.length === 4);
  for (const b of blkOnWhite.bands) {
    assert.equal(b.paletteKey, 'black', `expected black not gray, got ${b.hex} (${b.paletteKey})`);
  }

  // 4. Half-red / half-blue -> never hallucinates purple
  const redBlue = extractGarmentBandsFromPixels(makeBuf((x) => x < W / 2 ? [200, 30, 30, 255] : [30, 60, 200, 255]), W, H);
  assert.equal(redBlue.ok, true);
  for (const b of redBlue.bands) {
    assert.ok(!['purple', 'lavender'].includes(b.paletteKey), `hallucinated purple: ${b.hex} (${b.paletteKey})`);
  }
});

test('v12.1 BUG-4: 1,100 / 1,100 media-1100.json dimensions match actual WebP headers', () => {
  const webpDims = (buf) => {
    if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
    const c = buf.toString('ascii', 12, 16);
    if (c === 'VP8X') return { w: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)), h: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16)) };
    if (c === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (c === 'VP8L') { const bits = buf.readUInt32LE(21); return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 }; }
    return null;
  };
  const j = readJson('public/data/media-1100.json');
  const items = Object.values(j.items || {});
  assert.equal(items.length, 1100);
  let mismatch = 0;
  for (const it of items) {
    const d = webpDims(fs.readFileSync(path.join(PUB, it.p)));
    if (!d || it.w !== d.w || it.h !== d.h) mismatch++;
  }
  assert.equal(mismatch, 0);
});

test('v12.1 BUG-5: Study cloud clipping obeys 12 sources / 6 MiB / 200k chars & local BM25 finds 500p end-marker', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({
    kind: 'text',
    title: `S${i + 1}`,
    text: i === 0 ? 'A'.repeat(240_000) : `note ${i}`
  }));
  const clipped = clipStudySourcesForCloud(many);
  assert.ok(clipped.sources.length <= 12);
  assert.equal(clipped.sourceCountTotal, 20);
  assert.equal(clipped.sourcesIncludedCount, 20);
  assert.equal(clipped.clippedCount, 0);
  assert.equal(clipped.clippedTextCount, 1);
  assert.ok(clipped.sources[0].text.length <= 200_000);

  const bigB64 = Buffer.alloc(4 * 1024 * 1024, 1).toString('base64');
  const binClip = clipStudySourcesForCloud([
    { kind: 'pdf', title: 'p1.pdf', mimeType: 'application/pdf', dataBase64: bigB64 },
    { kind: 'pdf', title: 'p2.pdf', mimeType: 'application/pdf', dataBase64: bigB64 },
    { kind: 'text', title: 't1', text: 'kept' }
  ]);
  assert.equal(binClip.sources.length, 2);
  assert.equal(binClip.clippedCount, 1);
  assert.ok(binClip.totalBinaryBytes <= 6 * 1024 * 1024);

  // Local BM25 index preserves end-marker in 320k-char source
  const longText = 'intro text '.repeat(29000) + ' END_MARKER_UNIQUE_QUANTUM_7742 summary line.';
  const idx = buildLocalBm25Index([{ id: 's1', title: 'Big', text: longText }], { tier: 2 });
  const hits = searchNotebookLocal('END_MARKER_UNIQUE_QUANTUM_7742', idx, { limit: 3 });
  assert.ok(Array.isArray(hits) && hits.length >= 1, 'local BM25 retrieves end-marker');
});

test('v12.1 BUG-6: Play studio single-search card uses .pl-single modifier', () => {
  const playJs = readText('public/js/ui-space-play.js');
  assert.match(playJs, /\.pl-grid\.pl-single/);
  assert.match(playJs, /lastFiltered\.length === 1 \? ' pl-single' : ''/);
});
