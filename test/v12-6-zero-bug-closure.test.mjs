// BloomDay v12.6.0 — Zero-Bug Technical Closure Regression Suite.
// Covers: BD-53 runtime crash, parseSmartTask string lang, parseFinanceText mAr guard,
// WCAG role="tab" aria-selected, BD-48 Firefox user-activation history guard,
// BD-58/BD-59 travel physics + Tiger Hill Sunrise + walking mode, createReceiptDraft isRefund,
// zero @ts-ignore/@ts-expect-error, and Diet Builder scale clamping.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseFinanceText } from '../public/js/ui-space-money.js';
import { parseSmartTask } from '../public/js/quantity-parser.js';
import { pushHistoryGuard } from '../public/js/ui-nav-stack.js';
import { buildDayDirectionsUrls } from '../public/js/travel-planner.js';
import { extractGarmentBandsFromPixels, mountStyleEvaluator } from '../public/js/ui-style-evaluator.js';
import { createReceiptDraft } from '../public/js/spending-ledger.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(lat2 - lat1);
  const dLon = toR(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

test('T1 (BD-53): ui-style-evaluator rejects uniform blank image cleanly via out/ask with zero ReferenceError', async () => {
  const src = readText('public/js/ui-style-evaluator.js');
  assert.doesNotMatch(src, /\bif\s*\(\s*result\s*\)/, 'undeclared `result` identifier must not exist');
  assert.match(src, /ask\.disabled\s*=\s*true/, 'ask button must be disabled on rejected extraction');

  // Verify pure extractor rejects blank uniform white pixels.
  const w = 32;
  const h = 32;
  const blank = new Uint8ClampedArray(w * h * 4).fill(255);
  const extracted = extractGarmentBandsFromPixels(blank, w, h);
  assert.equal(extracted.ok, false);

  // Runtime DOM test of mountStyleEvaluator file.onchange blank-image branch.
  const origDoc = globalThis.document;
  const origCib = globalThis.createImageBitmap;
  const origCanvas = globalThis.HTMLCanvasElement;

  const elements = new Map();
  const makeEl = (tag = 'div', id = '') => {
    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: '',
      dir: '',
      innerHTML: '',
      textContent: '',
      value: '',
      disabled: false,
      checked: true,
      hidden: false,
      files: [],
      children: [],
      dataset: {},
      style: {},
      width: 32,
      height: 32,
      listeners: new Map(),
      addEventListener(type, fn) {
        if (!this.listeners.has(type)) this.listeners.set(type, []);
        this.listeners.get(type).push(fn);
      },
      removeEventListener() {},
      dispatch(type, ev = {}) {
        for (const fn of this.listeners.get(type) || []) fn(ev);
      },
      append(...nodes) { this.children.push(...nodes); },
      appendChild(n) { this.children.push(n); return n; },
      contains() { return true; },
      replaceChildren(...nodes) { this.children = [...nodes]; },
      setAttribute() {},
      getAttribute() { return null; },
      classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
      querySelector(sel) {
        if (!elements.has(sel)) elements.set(sel, makeEl('div', sel.replace(/^[#[]|[\]]$/g, '')));
        return elements.get(sel);
      },
      querySelectorAll() { return []; },
      getContext() {
        return {
          filter: 'none',
          fillStyle: '',
          save() {},
          restore() {},
          resetTransform() {},
          beginPath() {},
          rect() {},
          clip() {},
          clearRect() {},
          drawImage() {},
          fillRect() {},
          getImageData(_x, _y, cw, ch) {
            return { data: new Uint8ClampedArray(cw * ch * 4).fill(255), width: cw, height: ch };
          },
          putImageData() {},
          createImageData(cw, ch) {
            return { data: new Uint8ClampedArray(cw * ch * 4).fill(255), width: cw, height: ch };
          },
        };
      },
      toDataURL() { return 'data:image/png;base64,'; },
    };
    return el;
  };

  try {
    globalThis.document = {
      createElement: (tag) => makeEl(tag),
    };
    globalThis.createImageBitmap = async () => ({ width: 64, height: 64, close() {} });
    if (typeof origCanvas === 'undefined') {
      globalThis.HTMLCanvasElement = class MockCanvas {};
    }

    const panel = makeEl('section', 'panel');
    mountStyleEvaluator(panel, {
      lang: 'ar',
      esc: (s) => String(s ?? ''),
      onOpenAi: () => {},
    });

    const fileInput = elements.get('[name="photo"]');
    const out = elements.get('#evOutput');
    const ask = elements.get('#stAskEval');
    assert.ok(fileInput && out && ask, 'style evaluator controls must mount');

    fileInput.files = [{ type: 'image/png', size: 128, name: 'blank.png' }];
    await fileInput.onchange();

    assert.equal(ask.disabled, true, 'ask must stay disabled for uniform blank image');
    assert.match(out.textContent, /لم يُكتشف وجود ملابس واضحة/, 'out.textContent must show rejection message');
    assert.doesNotMatch(out.textContent, /تعذّرت قراءة/, 'must not fall through into catch handler');
  } finally {
    globalThis.document = origDoc;
    globalThis.createImageBitmap = origCib;
    globalThis.HTMLCanvasElement = origCanvas;
  }
});

test('T2: ui-unified-composer passes string lang to parseSmartTask (AR & EN)', () => {
  const src = readText('public/js/ui-unified-composer.js');
  assert.doesNotMatch(src, /parseSmartTask\s*\([^,]+,\s*\{/, 'must not pass object { lang } to parseSmartTask');

  const arRes = parseSmartTask('اقرئي 20 صفحة', 'ar');
  const enRes = parseSmartTask('Read 20 pages', 'en');
  assert.ok(arRes && typeof arRes === 'object');
  assert.ok(enRes && typeof enRes === 'object');
  assert.equal(arRes.kind, 'count');
  assert.equal(enRes.kind, 'count');
  assert.equal(arRes.target, 20);
  assert.equal(enRes.target, 20);
});

test('T3: ui-space-money uses Boolean(mAr) guard and createReceiptDraft forwards isRefund', () => {
  const src = readText('public/js/ui-space-money.js');
  assert.doesNotMatch(src, /qtyMatch\s*===\s*QTY_AR_UNIT_RE/, 'RegExpExecArray === RegExp is always false');
  assert.match(src, /Boolean\s*\(\s*mAr\s*\)\s*&&\s*CUR_AFTER_RE\.test\s*\(\s*afterQty\s*\)/);

  // Genuine Arabic qty x unit multiplies properly.
  const qtyMul = parseFinanceText('3 حبات سعر الواحدة 10', { defaultCurrency: 'EGP' });
  assert.equal(qtyMul?.breakdown, 'qty_x_unit');
  assert.equal(qtyMul?.amount, 30);

  // Currency-followed Arabic amount must NOT be multiplied as quantity x unit (tests Boolean(mAr) fix!).
  const curAmt = parseFinanceText('10 جنيه سعر الواحدة 50', { defaultCurrency: 'EGP' });
  assert.notEqual(curAmt?.breakdown, 'qty_x_unit', 'currency-followed amount must not trigger qty_x_unit');
  const simpleCur = parseFinanceText('دفعت 250 جنيه', { defaultCurrency: 'EGP' });
  assert.equal(simpleCur?.amount, 250);
  assert.notEqual(simpleCur?.breakdown, 'qty_x_unit');

  // Direct createReceiptDraft caller with isRefund: true preserves negative ledgerImpactMinor.
  const refundDraft = createReceiptDraft({
    merchant: 'Store Refund',
    date: '2027-01-02',
    currency: 'EGP',
    lines: [{ description: 'Item', qty: 1, amount: 5000, category: 'shopping' }],
    total: 5000,
    isRefund: true,
    nonce: 'v126-refund',
  });
  assert.equal(refundDraft.reconciliation.isRefund, true);
  assert.equal(refundDraft.reconciliation.ledgerImpactMinor, -5000);
});

test('T4 (WCAG): zero role="tab" elements use aria-pressed across entire public/', () => {
  const violations = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (/\.(html|js)$/i.test(ent.name)) {
        const lines = fs.readFileSync(full, 'utf8').split(/\r?\n/);
        lines.forEach((line, idx) => {
          if (/role=["']tab["']/.test(line) && /aria-pressed/.test(line)) {
            violations.push(`${path.relative(ROOT, full)}:${idx + 1}: ${line.trim()}`);
          }
        });
      }
    }
  };
  walk(path.join(ROOT, 'public'));
  assert.deepEqual(violations, [], `Found role="tab" with aria-pressed: ${violations.join('\n')}`);

  const gamesSrc = readText('public/js/play-games-engine.js');
  assert.match(gamesSrc, /data-ge-tab="games"[^>]*aria-selected="true"/);
  assert.match(gamesSrc, /data-ge-tab="history"[^>]*aria-selected="false"/);
  assert.match(gamesSrc, /el\.setAttribute\('aria-selected',\s*String\(on\)\)/);
});

test('T5 (BD-48): pushHistoryGuard upgrades once on user activation, handles reload state, and cleans up', () => {
  const makeMockWin = ({ initialState = null, initialHasBeenActive = false, initialLength = 2 } = {}) => {
    const listeners = new Map();
    const calls = { push: [], replace: [], back: 0 };
    const win = {
      history: {
        state: initialState,
        length: initialLength,
        pushState(st) { calls.push.push(st); this.state = st; this.length++; },
        replaceState(st) { calls.replace.push(st); this.state = st; },
      },
      navigator: { userActivation: { hasBeenActive: initialHasBeenActive } },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) { listeners.get(type)?.delete(fn); },
      emit(type) { for (const fn of [...(listeners.get(type) || [])]) fn({}); },
      listenerCount(type) { return listeners.get(type)?.size || 0; },
      calls,
    };
    return win;
  };

  // Case A: fresh unactivated load -> 1 push on load, 1 upgrade on first pointerdown, 0 extra pushes on 20 more clicks.
  const w1 = makeMockWin({ initialState: null, initialHasBeenActive: false, initialLength: 2 });
  const dispose1 = pushHistoryGuard(w1, () => { w1.calls.back++; });
  assert.equal(w1.calls.push.length, 1);
  assert.equal(w1.calls.push[0].bloomUserActivated, false);
  assert.equal(w1.listenerCount('pointerdown'), 1);

  w1.navigator.userActivation.hasBeenActive = true;
  w1.emit('pointerdown');
  assert.equal(w1.calls.replace.length, 1);
  assert.equal(w1.calls.push.length, 2);
  assert.equal(w1.calls.push[1].bloomUserActivated, true);
  assert.equal(w1.listenerCount('pointerdown'), 0, 'activation listeners must detach after upgrade');

  for (let i = 0; i < 20; i++) w1.emit('pointerdown');
  assert.equal(w1.calls.push.length, 2, 'must not grow history stack on subsequent clicks');

  w1.history.state = null;
  w1.emit('popstate');
  assert.equal(w1.calls.back, 1);
  assert.equal(w1.calls.push.length, 3);

  dispose1();
  assert.equal(w1.listenerCount('popstate'), 0);
  assert.equal(w1.listenerCount('pointerdown'), 0);
  assert.equal(w1.listenerCount('keydown'), 0);

  // Case B: reload with stale persisted bloomUserActivated: true but fresh navigator.userActivation.hasBeenActive === false.
  const w2 = makeMockWin({
    initialState: { bloomBackGuard: true, bloomUserActivated: true },
    initialHasBeenActive: false,
    initialLength: 2,
  });
  const dispose2 = pushHistoryGuard(w2, () => { w2.calls.back++; });
  assert.equal(w2.listenerCount('pointerdown'), 1, 'must re-attach upgrade listener after reload');
  w2.emit('pointerdown');
  assert.equal(w2.calls.replace.length, 1);
  assert.equal(w2.calls.push.length, 1);
  assert.equal(w2.history.state.bloomUserActivated, true);
  dispose2();
});

test('T6 (BD-58/BD-59): all 200 travel trips obey physics, Tiger Hill 05:00 Stop 1, mode parity & directions URL', () => {
  const pack = readJson('public/data/travel-pack.json');
  const countryTrips = [];
  for (const cc of ['EG', 'DZ', 'IN', 'BD']) {
    const data = readJson(`public/data/travel-${cc}.json`);
    const places = data.places;
    for (const trip of data.trips) {
      countryTrips.push(trip);
      for (const day of trip.schedule) {
        const ss = day.stopSchedule || [];
        const actSum = ss.reduce((s, st) => s + Number(st.durationMin || 0), 0);
        assert.equal(day.activityMinutesOnly, actSum, `${trip.id} d${day.ordinal} activityMinutesOnly mismatch`);

        // Tiger Hill Sunrise must always be Stop 1 <= 06:00.
        const darp2Idx = ss.findIndex((st) => st.stopId === 'IN-DARP2');
        if (darp2Idx >= 0) {
          assert.equal(darp2Idx, 0, `${trip.id} d${day.ordinal} IN-DARP2 must be Stop 1`);
          assert.ok(ss[0].startMin <= 360, `${trip.id} d${day.ordinal} IN-DARP2 must start <= 06:00`);
        }

        for (let i = 1; i < ss.length; i++) {
          const prev = ss[i - 1];
          const cur = ss[i];
          assert.ok(cur.startMin >= prev.endMin, `${trip.id} d${day.ordinal} overlap at ${cur.stopId}`);
          const a = places[prev.stopId];
          const b = places[cur.stopId];
          const expectedRoadKm = Number((haversineKm(a.lat, a.lon, b.lat, b.lon) * 1.25).toFixed(1));
          assert.ok(Math.abs(cur.legKm - expectedRoadKm) <= 0.2, `${trip.id} d${day.ordinal} legKm=${cur.legKm} != ${expectedRoadKm}`);
          const speed = cur.transitMinutes > 0 ? cur.legKm / (cur.transitMinutes / 60) : 0;
          if (cur.transitMode === 'walk') {
            assert.ok(cur.legKm <= 3.5 && speed <= 7.5, `${trip.id} d${day.ordinal} invalid walk ${cur.legKm}km ${speed}km/h`);
          } else {
            assert.ok(speed <= 160, `${trip.id} d${day.ordinal} invalid drive speed ${speed}km/h`);
          }
        }

        const legs = ss.slice(1);
        if (legs.length) {
          const allWalk = legs.every((st) => st.transitMode === 'walk');
          if (allWalk) assert.equal(day.recommendedTravelMode, 'walking', `${trip.id} d${day.ordinal} walk-only must be walking`);
          else assert.notEqual(day.recommendedTravelMode, 'walking', `${trip.id} d${day.ordinal} non-walk day must not be walking`);
        }
      }
    }
  }
  assert.equal(countryTrips.length, 200);
  assert.equal(pack.trips.length, 200);
  assert.deepEqual(pack.trips, countryTrips, 'travel-pack.json must mirror country files 1:1');

  // Directions URL must force walking when every leg is walk even if caller passes stale 'driving'.
  const walkUrls = buildDayDirectionsUrls(
    [{ en: 'Stop A', transitMode: 'walk' }, { en: 'Stop B', transitMode: 'walk' }],
    {},
    'driving'
  );
  assert.ok(walkUrls.some((u) => u.includes('travelmode=walking')), `Expected walking URL, got ${JSON.stringify(walkUrls)}`);
});

test('T7: zero @ts-ignore/@ts-expect-error in public/js and worker/src; Diet Builder scale clamped', () => {
  for (const relDir of ['public/js', 'worker/src']) {
    const abs = path.join(ROOT, relDir);
    for (const f of fs.readdirSync(abs)) {
      if (!/\.(js|mjs)$/.test(f)) continue;
      const txt = fs.readFileSync(path.join(abs, f), 'utf8');
      assert.doesNotMatch(txt, /@ts-(?:ignore|expect-error)/, `Suppression found in ${relDir}/${f}`);
    }
  }
  const kitchenSrc = readText('public/js/ui-space-kitchen.js');
  assert.match(kitchenSrc, /Math\.max\(0\.5,\s*Math\.min\(50,\s*Math\.round\(scale\s*\*\s*100\)\s*\/\s*100\)\)/);
});
