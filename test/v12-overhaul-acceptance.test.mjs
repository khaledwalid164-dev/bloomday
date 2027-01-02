import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

import { toWesternDigits, formatLocalizedNumber, formatLocalizedTime, t as trFn } from '../public/js/i18n.js';
import { loadCatalogCounts, formatSpaceCountSub } from '../public/js/catalog-counts.js';
import { buildPdfFromJpegBytes, toAsciiDigits, normalizeTemplateId, getTemplateSpec } from '../public/js/pdf-exporter.js';
import { evalAmountExpression, parseFinanceText, computeNormalizedCategoryTotals, formatMoneyDisplay, defaultDateForMonth } from '../public/js/ui-space-money.js';
import { REFRAME_LIBRARY, REFRAME_CATEGORIES, calmBreathingHTML } from '../public/js/wellness.js';
import { formatDurationArEn, formatRemainingTargetArEn, shouldPromptUniversalCompletion, buildUniversalCompletionModalHtml } from '../public/js/goal-timer-guard.js';
import { BADGES_V12, BADGE_TIERS, BADGE_CATEGORIES, computeBadgeCurrentV12 } from '../public/js/badges-catalog.js';
import { FIVE_MINUTE_HOBBIES } from '../public/js/play-hobbies.js';
import { formatStopTimeWindow } from '../public/js/travel-planner.js';
import { PRINT_TEMPLATES_V10 } from '../public/js/ui-printable-templates.js';

test('v12-1: Western ASCII digits 0123456789 ONLY across UI helpers & key modules', () => {
  assert.equal(toWesternDigits('٠١٢٣٤٥٦٧٨٩٫٥'), '0123456789.5');
  assert.equal(toWesternDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
  assert.doesNotMatch(formatLocalizedNumber(12345.67, 'ar'), /[٠-٩۰-۹]/);
  assert.doesNotMatch(formatLocalizedTime({ h: 14, mi: 5, s: 9 }, 'ar'), /[٠-٩۰-۹]/);
  assert.doesNotMatch(formatStopTimeWindow({ startMin: 540, endMin: 630 }, 'ar'), /[٠-٩۰-۹]/);
  assert.equal(formatStopTimeWindow({ startMin: 540, endMin: 630 }, 'ar'), '09:00–10:30');
  assert.doesNotMatch(formatMoneyDisplay(125050, 'EGP'), /[٠-٩۰-۹]/);
  assert.doesNotMatch(formatDurationArEn(330, 'ar'), /[٠-٩۰-۹]/);
  assert.doesNotMatch(toAsciiDigits('٣٠ دقيقة'), /[٠-٩۰-۹]/);

  // Zero literal Eastern Arabic digits in key UI render files
  for (const rel of [
    'public/js/app.js',
    'public/js/ui-faith-mushaf.js',
    'public/js/ui-space-style.js',
    'public/js/ui-space-play.js',
    'public/js/ui-space-kitchen.js',
    'public/js/ui-space-money.js',
    'public/js/ui-achievements.js',
    'public/js/wellness.js',
    'public/js/goal-timer-guard.js'
  ]) {
    const srcLines = read(rel).split(/\r?\n/).filter(l => !/toAsciiDigits|EASTERN_DIGITS|indexOf\(|replace\(\/\[/.test(l));
    assert.doesNotMatch(srcLines.join('\n'), /[٠-٩]/, `${rel} must not contain Eastern Arabic-Indic digits outside normalizers`);
  }
  assert.doesNotMatch(trFn('ar', 'hubKitchenSub'), /[٠-٩]/);
  assert.doesNotMatch(trFn('ar', 'hubOutfitSub'), /[٠-٩]/);
  assert.doesNotMatch(trFn('ar', 'hubPlaySub'), /[٠-٩]/);
  assert.match(trFn('ar', 'hubPlaySub'), /أفلام.*هوايات.*ألعاب/);
  assert.match(trFn('en', 'hubPlaySub'), /Movies.*Hobbies.*Games/);
});

test('v12-2: Dynamic live counts helper matches real datasets & app.js stayed <= 2077L', () => {
  const appLines = read('public/js/app.js').trimEnd().split(/\r?\n/).length;
  assert.ok(appLines <= 2077, `public/js/app.js grew beyond 2077L: ${appLines}`);
  assert.match(formatSpaceCountSub('kitchen', { recipes: 530 }, 'ar'), /530/);
  assert.match(formatSpaceCountSub('outfit', { outfits: 100 }, 'ar'), /100/);
  assert.match(formatSpaceCountSub('play', { movies: 300 }, 'ar'), /أفلام.*هوايات.*ألعاب/);
  assert.match(read('public/js/ui-space-style.js'), /looks\.length/, 'Style tab count must be dynamic');
  assert.match(read('public/js/ui-space-kitchen.js'), /list\.length/, 'Kitchen tab count must be dynamic');
  assert.equal(typeof loadCatalogCounts, 'function');
});

test('v12-3: Full-card clickability, active pill CSS, safe-area & carousel arrows', () => {
  const css = read('public/css/styles.css');
  assert.match(css, /\.pill\.btn-pill\[aria-pressed="true"\]/);
  assert.match(css, /\.sug-carousel-wrap/);
  assert.match(css, /details\.k-kcal-breakdown>summary/);
  assert.match(css, /env\(safe-area-inset-top/);
  const appJs = read('public/js/app.js');
  assert.match(appJs, /bindSpaceCardClicks/);
  assert.match(appJs, /ensureSugCarousel/);
  const cap = readJson('mobile/capacitor.config.json');
  assert.equal(cap?.android?.adjustMarginsForEdgeToEdge, 'force');
});

test('v12-4: Real %PDF-1.4 exporter across all 10 templates & zero bare S ReferenceError', () => {
  const studioSrc = read('public/js/ui-studio-and-sheets.js');
  assert.doesNotMatch(studioSrc, /\.\.\.S\b/, 'ui-studio-and-sheets.js must not reference bare S');
  assert.doesNotMatch(studioSrc, /(?<![.\w$])S\.days\b/, 'ui-studio-and-sheets.js must use _bdCtx.S.days');
  assert.doesNotMatch(studioSrc, /(?<![.\w$])S\.consent\b/, 'ui-studio-and-sheets.js must use _bdCtx.S.consent');

  // Minimal valid JPEG bytes for binary container test
  const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
  const pdfBytes = buildPdfFromJpegBytes(fakeJpeg, 1240, 1754);
  const pdfText = Buffer.from(pdfBytes).toString('latin1');
  assert.ok(pdfText.startsWith('%PDF-1.4'), 'PDF header missing');
  assert.ok(pdfText.includes('%%EOF'), 'PDF EOF trailer missing');
  assert.ok(pdfText.includes('/Subtype /Image'), 'Embedded JPEG image stream missing');

  for (const tpl of PRINT_TEMPLATES_V10) {
    const id = normalizeTemplateId(tpl.id);
    const spec = getTemplateSpec(id);
    assert.ok(spec && spec.kind, `Template ${tpl.id} should resolve to a PDF spec`);
  }
});

test('v12-5: Money Studio 150+ property-based integer-cent accounting invariants', () => {
  // Qty * unit, explicit total override, paid - refund
  assert.equal(parseFinanceText('3 قهوة الواحدة ب 20', { defaultCurrency: 'EGP' }).amountMinor, 6000);
  assert.equal(parseFinanceText('3 x 20 EGP', { defaultCurrency: 'EGP' }).amountMinor, 6000);
  assert.equal(parseFinanceText('اشتريت 2 قهوة بإجمالي 10 جنيه', { defaultCurrency: 'EGP' }).amountMinor, 1000);
  assert.equal(parseFinanceText('دفعت 120 وبعدين رجعولي 20', { defaultCurrency: 'EGP' }).amountMinor, 10000);
  assert.equal(parseFinanceText('paid 120 got 20 back', { defaultCurrency: 'USD' }).amountMinor, 10000);
  assert.equal(evalAmountExpression('50+30*2', 'EGP').amountMinor, 11000);
  assert.equal(evalAmountExpression('(120-20)/4', 'EGP').amountMinor, 2500);
  assert.equal(evalAmountExpression('200+50', 'JPY').amountMinor, 250);
  assert.equal(evalAmountExpression('1.250+0.750', 'KWD').amountMinor, 2000);
  assert.equal(evalAmountExpression('alert(1)', 'EGP').ok, false);
  assert.equal(defaultDateForMonth('2026-11', '2027-01-01'), '2026-11-30');

  // 150 deterministic randomized signed-ledger invariants: sum(Income) - sum(NetExpenses) === Net
  let seed = 421200;
  const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
  for (let i = 0; i < 150; i++) {
    const incs = Array.from({ length: 1 + Math.floor(rng() * 6) }, (_, j) => ({
      id: `i${j}`, currency: 'EGP', amountMinor: Math.floor(rng() * 500000) + 100, category: 'salary'
    }));
    const exps = Array.from({ length: 1 + Math.floor(rng() * 10) }, (_, j) => {
      const mag = Math.floor(rng() * 200000) + 50;
      const isRef = rng() < 0.25;
      return { id: `e${j}`, currency: 'EGP', ledgerImpactMinor: isRef ? -mag : mag, category: isRef ? 'food' : ['food', 'transport', 'shopping'][j % 3] };
    });
    const normI = computeNormalizedCategoryTotals(incs, { baseCurrency: 'EGP' });
    const normE = computeNormalizedCategoryTotals(exps, { baseCurrency: 'EGP' });
    const exactI = incs.reduce((s, x) => s + x.amountMinor, 0);
    const exactE = exps.reduce((s, x) => s + x.ledgerImpactMinor, 0);
    assert.equal(normI.totalMinor, exactI);
    assert.equal(normE.totalMinor, exactE);
    assert.equal(normI.totalMinor - normE.totalMinor, exactI - exactE);
  }
});

test('v12-6: Calmer Perspective 30 unique cards (no dup) & logical 5-4-3-2-1 Rest', () => {
  assert.equal(REFRAME_CATEGORIES.length, 6);
  assert.equal(REFRAME_LIBRARY.length, 30);
  assert.equal(new Set(REFRAME_LIBRARY.map(x => x.ar.t)).size, 30);
  assert.equal(new Set(REFRAME_LIBRARY.map(x => x.ar.b)).size, 30);
  assert.equal(new Set(REFRAME_LIBRARY.map(x => x.en.t)).size, 30);
  assert.equal(new Set(REFRAME_LIBRARY.map(x => x.en.b)).size, 30);
  const arHtml = calmBreathingHTML('ar');
  assert.ok(!arHtml.includes('id="calmReframeOut"'), 'Duplicate preview box must be removed');
  assert.match(arHtml, /5 أشياء ترينها/);
  assert.match(arHtml, /4 أشياء تشعرين بملامستها/);
  assert.match(arHtml, /3 أصوات هادئة تسمعينها/);
  assert.match(arHtml, /نفسان عميقان/);
});

test('v12-7: Goals & Habits >180m timer, universal completion prompt & 84 badges', () => {
  assert.equal(shouldPromptUniversalCompletion({ kind: 'time', target: 300 }), true);
  assert.equal(shouldPromptUniversalCompletion({ kind: 'count', target: 20 }), true);
  assert.equal(shouldPromptUniversalCompletion({ kind: 'check', target: 1 }), false);
  const remTime = formatRemainingTargetArEn({ kind: 'time', target: 300 }, 90, 'ar');
  assert.match(remTime.message, /3 س 30 د/);
  const remCount = formatRemainingTargetArEn({ kind: 'count', target: 20, unit: 'صفحة' }, 12, 'ar');
  assert.match(remCount.message, /8/);
  const modalHtml = buildUniversalCompletionModalHtml({ kind: 'time', target: 300, t: 'مذاكرة' }, 'ar');
  assert.match(modalHtml, /نعم/);
  assert.match(modalHtml, /لا/);
  assert.doesNotMatch(read('public/js/ui-goal-sheets.js'), /Math\.min\(180\b/);

  assert.equal(BADGES_V12.length, 84);
  assert.equal(new Set(BADGES_V12.map(b => b.id)).size, 84);
  assert.ok(BADGE_CATEGORIES.length >= 10);
  assert.ok(Object.keys(BADGE_TIERS).length === 4);
  assert.ok(BADGES_V12.some(b => b.target >= 365 && b.category === 'streaks'));
  assert.ok(BADGES_V12.some(b => b.target >= 1000 && b.category === 'habits'));
  assert.equal(computeBadgeCurrentV12({ id: 'd1000', category: 'habits' }, { done: 42 }, {}), 42);
});

test('v12-8: Kitchen 530 recipes, 60 new dishes (pizzas/crepes/sandwiches), USDA, >=5 steps & photos', () => {
  const recData = readJson('public/data/recipes-bilingual.json');
  const recipes = recData.recipes;
  assert.equal(recipes.length, 530);
  const cats = {};
  const arVids = new Set(), enVids = new Set();
  for (const r of recipes) {
    cats[r.mealCategory] = (cats[r.mealCategory] || 0) + 1;
    assert.ok(r.steps?.ar?.length >= 5, `${r.recipeId} AR steps < 5`);
    assert.ok(r.steps?.en?.length >= 5, `${r.recipeId} EN steps < 5`);
    assert.ok(Number(r.perServing?.kcal) > 0, `${r.recipeId} kcal <= 0`);
    const imgPath = path.join(ROOT, 'public', r.curatedImagePath);
    assert.ok(r.curatedImageAvailable && fs.existsSync(imgPath), `${r.recipeId} missing photo ${r.curatedImagePath}`);
    if (r.videoAr?.verified) {
      assert.ok(!arVids.has(r.videoAr.url), `Duplicate AR video ${r.videoAr.url}`);
      arVids.add(r.videoAr.url);
    }
    if (r.videoEn?.verified) {
      assert.ok(!enVids.has(r.videoEn.url), `Duplicate EN video ${r.videoEn.url}`);
      enVids.add(r.videoEn.url);
    }
  }
  assert.equal(cats.pizzas, 20);
  assert.equal(cats.crepes, 20);
  assert.equal(cats.sandwiches, 20);
  const menus = readJson('public/data/menu-drafts.json');
  assert.ok((menus.plans || menus).length >= 7);
});

test('v12-9: Outfits 100 full-body unique studio WebPs (no Flickr/selfies) & 4 valid swatches', () => {
  const data = readJson('public/data/outfits-v100.json');
  assert.equal(data.looks.length, 100);
  const shas = new Set();
  for (const lk of data.looks) {
    assert.ok(!/^https?:/i.test(lk.photo), `${lk.id} must be local`);
    assert.doesNotMatch(`${lk.ar} ${lk.en}`, /niqab|selfie|iranian beauty/i);
    const fp = path.join(ROOT, 'public', lk.photo);
    assert.ok(fs.existsSync(fp), `Missing ${lk.photo}`);
    const sha = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
    assert.ok(!shas.has(sha), `Duplicate outfit image ${lk.id}`);
    shas.add(sha);
    assert.equal(lk.swatches.length, 4, `${lk.id} must have 4 swatches`);
    for (const s of lk.swatches) {
      assert.match(s.hex, /^#[0-9A-F]{6}$/i);
      assert.ok(s.ar && s.en);
    }
  }
  const files = fs.readdirSync(path.join(ROOT, 'public/images/outfits')).filter(f => f.endsWith('.webp'));
  assert.equal(files.length, 100);
});

test('v12-10: Play hobbies 26 unique clean images (zero Vitruvian Man / museum case)', () => {
  assert.equal(FIVE_MINUTE_HOBBIES.length, 26);
  const shas = new Set();
  for (const h of FIVE_MINUTE_HOBBIES) {
    assert.equal(h.thumbnailAvailable, true, `${h.id} thumbnailAvailable must be true`);
    const fp = path.join(ROOT, 'public', h.thumbnail);
    assert.ok(fs.existsSync(fp), `Missing ${h.thumbnail}`);
    const sha = crypto.createHash('sha256').update(fs.readFileSync(fp)).digest('hex');
    assert.ok(!sha.startsWith('a1ede4dd68ab'), `${h.id} still has Vitruvian Man!`);
    assert.ok(!sha.startsWith('6519b2c35d4e'), `${h.id} still has museum case!`);
    assert.ok(!shas.has(sha), `Duplicate hobby image ${h.id}`);
    shas.add(sha);
  }
});

test('v12-11: Faith Bukhari & Muslim concise verbatim (aiModified: false, 4 fields, 0 stories)', () => {
  const data = readJson('public/data/faith-bukhari-muslim.json');
  assert.ok(data.items.length >= 100, `Expected >= 100 concise hadiths, got ${data.items.length}`);
  for (const it of data.items) {
    assert.equal(it.aiModified, false);
    assert.equal(it.source, 'hadeethenc.com');
    assert.ok(it.hadithAr?.trim() && it.explanationAr?.trim() && it.hadithEn?.trim() && it.explanationEn?.trim());
    assert.match(it.takhrij, /البخاري|مسلم|متفق عليه/);
    assert.ok(it.hadithAr.length <= 400, `${it.id} too long (${it.hadithAr.length})`);
  }
});

test('v12-12: Travel 4 countries (EG/DZ/IN/BD) deep integrity check', () => {
  for (const cc of ['EG', 'DZ', 'IN', 'BD']) {
    const t = readJson(`public/data/travel-${cc}.json`);
    const places = Array.isArray(t.places) ? t.places : Object.values(t.places || {});
    const trips = t.trips || [];
    const cities = new Set(places.map(p => p.cityEn || p.city || p.cityAr));
    assert.ok(cities.size >= 15, `${cc} has only ${cities.size} cities`);
    assert.ok(trips.length >= 50, `${cc} has only ${trips.length} trips`);
    for (const p of places) {
      const lat = Number(p.lat ?? p.coords?.lat ?? p.coordinates?.lat);
      const lon = Number(p.lon ?? p.lng ?? p.coords?.lon ?? p.coordinates?.lon);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        assert.ok(lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180, `${cc}/${p.id} out-of-range coords`);
      } else {
        assert.ok(Boolean(p.cityEn || p.cityAr) && Boolean(p.mapsUrl || p.nameEn || p.name_en || p.nameAr || p.name_ar || p.title_en), `${cc}/${p.id} missing location identity`);
      }
    }
  }
});

test('v12-13: Movies 300 real years, posters & zero Arabic boilerplate (verified post-2B)', () => {
  const ent = readJson('public/data/entertainment-v100.json').items;
  assert.equal(ent.length, 300);
  const toe = ent.find(x => /Theory of Everything/i.test(x.title?.en || ''));
  const imi = ent.find(x => /Imitation Game/i.test(x.title?.en || ''));
  assert.ok(toe && toe.year === 2014, `The Theory of Everything year should be 2014, got ${toe?.year}`);
  assert.ok(imi && imi.year === 2014, `The Imitation Game year should be 2014, got ${imi?.year}`);
  let missingPosters = 0, boilerplate = 0;
  for (const e of ent) {
    if (!e.posterAvailable || !fs.existsSync(path.join(ROOT, 'public', e.poster))) missingPosters++;
    if (/عمل ملهم|دون أي مبتذلات/.test(e.summary?.ar || '')) boilerplate++;
  }
  assert.equal(missingPosters, 0, `${missingPosters} movies still missing posters`);
  assert.equal(boilerplate, 0, `${boilerplate} movies still have Arabic boilerplate`);
});
