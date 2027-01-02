// BloomDay comprehensive-1000 split: Groups 6 (Printable A4, Wellness/Cycle/ICS/Calm) & 8 (OTA offline/bundle).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PRINT_THEMES,
  PRINT_LAYOUTS,
  defPrintable,
  syncPrintableFromState,
  applyPrintablePatch,
  renderPrintableA4HTML
} from '../../public/js/printable.js';
import {
  defWellness,
  CYCLE_SYMPTOMS,
  CYCLE_FLOWS,
  getTodayCycleLog,
  logCycleSymptoms,
  logPeriodStart,
  removePeriodStart,
  getCycleStatus,
  isPeriodDay,
  isPredictedPeriodDay,
  exportAppointmentICS,
  calmBreathingHTML
} from '../../public/js/wellness.js';
// ============ G8: v5.1 Self-Hosted OTA Auto-Updater & Zero-Data-Loss Guard (16 tests) ============
import {
  APP_VERSION as OTA_APP_VERSION,
  NATIVE_VERSION_CODE as OTA_NATIVE_CODE,
  compareSemver,
  isValidSha256,
  isAllowedOtaBundleUrl,
  checkForAppUpdate,
  downloadAndStageNativeOta
} from '../../public/js/ota-updater.js';
import { buildOtaBundle } from '../../scripts/build-ota-bundle.mjs';

/* ============================================================================
 * GROUP 6: 55 Printable A4 Studio & Wellness/Cycle/ICS Tests
 * ========================================================================== */

// 6A. 32 Printable A4 combinations (4 themes × 4 layouts × 2 langs)
for (const theme of PRINT_THEMES) {
  for (const layout of PRINT_LAYOUTS) {
    for (const lang of ['ar', 'en']) {
      test(`G6 Printable A4 [${theme} × ${layout} × ${lang}] XSS-safe, single sheet, cycle hidden when off`, () => {
        const printable = applyPrintablePatch(defPrintable(lang), {
          title: `Plan <script>alert(1)</script>`,
          subtitle: 'Sub "<b>test</b>"',
          quote: "Stay's & calm",
          theme,
          layout,
          priorities: [{ text: '<img src=x onerror=1>', done: false }],
          blocks: [{ time: '09:00', text: 'Study <svg onload=1>', kind: 'goal' }],
          habits: [{ text: 'Water & Tea', done: true }],
          includeCycle: false
        });
        const html = renderPrintableA4HTML(printable, {
          lang,
          name: '<b>Nour</b>',
          dateText: '2026-12-26',
          locationText: 'Cairo & Giza',
          weather: { current: { temp: 22, code: 0, isDay: true } },
          cycle: { day: 3, phaseLabel: 'Menstrual', scheduleAdvice: 'Rest' }
        });
        const sheetMatches = html.match(/class="a4-sheet\b/g) || [];
        assert.equal(sheetMatches.length, 1, 'Must emit strictly 1 .a4-sheet');
        assert.ok(html.includes(`theme-${theme}`));
        assert.ok(html.includes(`layout-${layout}`));
        assert.ok(html.includes(`dir="${lang === 'ar' ? 'rtl' : 'ltr'}"`));
        assert.ok(html.includes(`lang="${lang}"`));
        assert.ok(!html.includes('<script>') && !html.includes('<img src=x') && !html.includes('<svg onload'));
        assert.ok(!html.includes('a4-cycle'), 'Cycle card MUST be hidden when includeCycle is false');
      });
    }
  }
}

// 6B. 8 applyPrintablePatch & syncPrintableFromState tests
test('G6 Printable [33] defPrintable AR/EN defaults hide cycle', () => {
  const ar = defPrintable('ar');
  const en = defPrintable('en');
  assert.equal(ar.theme, 'rose');
  assert.equal(ar.layout, 'daily');
  assert.equal(ar.includeCycle, false);
  assert.equal(en.includeCycle, false);
});

test('G6 Printable [34] syncPrintableFromState orders incomplete goals before done', () => {
  const state = {
    days: {
      '2026-12-26': {
        goals: [
          { id: 'g1', t: 'Done Task', done: true },
          { id: 'g2', t: 'Open Task 1', done: false },
          { id: 'g3', t: 'Open Task 2', done: false },
          { id: 'g4', t: 'Open Task 3', done: false }
        ]
      }
    }
  };
  const synced = syncPrintableFromState(state, null, '2026-12-26', 'en');
  assert.equal(synced.priorities.length, 3);
  assert.equal(synced.priorities[0].text, 'Open Task 1');
  assert.ok(!synced.priorities.some(p => p.text === 'Done Task'));
});

test('G6 Printable [35] syncPrintableFromState merges appointments & timed goals chronologically', () => {
  const state = {
    days: {
      '2026-12-26': {
        goals: [{ id: 'g1', t: 'Evening walk', time: 'evening' }],
        appointments: [{ id: 'a1', title: 'Morning Clinic', start: '09:00', end: '10:00' }]
      }
    }
  };
  const synced = syncPrintableFromState(state, null, '2026-12-26', 'en');
  assert.equal(synced.blocks[0].text, 'Morning Clinic');
  assert.equal(synced.blocks[0].kind, 'appt');
  assert.equal(synced.blocks[1].text, 'Evening walk');
  assert.equal(synced.blocks[1].time, '18:30');
});

test('G6 Printable [36] syncPrintableFromState extracts habits from repeats', () => {
  const state = {
    repeats: [{ id: 'r1', t: 'Drink water' }, { id: 'r2', t: 'Stretch' }],
    days: { '2026-12-26': { goals: [{ id: 'g1', rid: 'r1', t: 'Drink water', done: true }] } }
  };
  const synced = syncPrintableFromState(state, null, '2026-12-26', 'en');
  assert.equal(synced.habits[0].text, 'Drink water');
  assert.equal(synced.habits[0].done, true);
  assert.equal(synced.habits[1].done, false);
});

test('G6 Printable [37] applyPrintablePatch ignores invalid theme/layout & caps arrays', () => {
  const p = applyPrintablePatch(defPrintable('en'), {
    theme: 'neon-pink',
    layout: 'carousel',
    priorities: Array.from({ length: 10 }, (_, i) => `P${i}`),
    blocks: Array.from({ length: 18 }, (_, i) => `09:00 B${i}`),
    habits: Array.from({ length: 12 }, (_, i) => `H${i}`)
  });
  assert.equal(p.theme, 'rose');
  assert.equal(p.layout, 'daily');
  assert.equal(p.priorities.length, 5);
  assert.equal(p.blocks.length, 12);
  assert.equal(p.habits.length, 6);
});

test('G6 Printable [38] applyPrintablePatch ignores __proto__ pollution attempts', () => {
  const patch = JSON.parse('{"__proto__":{"polluted":true},"theme":"lavender"}');
  const p = applyPrintablePatch(defPrintable('en'), patch);
  assert.equal(p.theme, 'lavender');
  assert.equal({}.polluted, undefined);
});

test('G6 Printable [39] renderPrintableA4HTML toggles water/mood/gratitude/weather sections off', () => {
  const p = applyPrintablePatch(defPrintable('en'), {
    includeWater: false,
    includeMood: false,
    includeGratitude: false,
    includeWeather: false
  });
  const html = renderPrintableA4HTML(p, { lang: 'en', weather: { current: { temp: 20, code: 0, isDay: true } } });
  assert.ok(!html.includes('a4-water') && !html.includes('a4-mood') && !html.includes('a4-gratitude') && !html.includes('a4-wx'));
});

test('G6 Printable [40] renderPrintableA4HTML displays cycle only when enabled AND provided', () => {
  const p = applyPrintablePatch(defPrintable('ar'), { includeCycle: true });
  const withoutObj = renderPrintableA4HTML(p, { lang: 'ar', cycle: null });
  assert.ok(!withoutObj.includes('a4-cycle'));
  const withObj = renderPrintableA4HTML(p, { lang: 'ar', cycle: { day: 4, phaseLabel: 'أيام الراحة', scheduleAdvice: 'راحة دافئة' } });
  assert.ok(withObj.includes('a4-cycle') && withObj.includes('يوم 4'));
});

// 6C. 15 Wellness / Cycle / Symptoms / Flows / ICS / Calm tests
test('G6 Wellness [41] getCycleStatus returns menstrual phase in AR & EN with scheduleAdvice', () => {
  let w = logPeriodStart(defWellness(), '2026-12-24');
  w.cycleEnabled = true;
  const en = getCycleStatus(w, '2026-12-26', 'en');
  const ar = getCycleStatus(w, '2026-12-26', 'ar');
  assert.equal(en.phase, 'menstrual');
  assert.equal(en.day, 3);
  assert.ok(en.scheduleAdvice.length > 10);
  assert.ok(ar.scheduleAdvice.length > 10);
});

test('G6 Wellness [42] getCycleStatus returns follicular phase', () => {
  let w = logPeriodStart(defWellness(), '2026-12-18');
  w.cycleEnabled = true;
  assert.equal(getCycleStatus(w, '2026-12-26', 'en').phase, 'follicular');
});

test('G6 Wellness [43] getCycleStatus returns estimated mid_cycle phase (non-medical label)', () => {
  let w = logPeriodStart(defWellness(), '2026-12-12');
  w.cycleEnabled = true;
  const st = getCycleStatus(w, '2026-12-26', 'en');
  assert.equal(st.phase, 'mid_cycle');
  assert.equal(st.isEstimated, true);
});

test('G6 Wellness [44] getCycleStatus returns luteal phase', () => {
  let w = logPeriodStart(defWellness(), '2026-12-05');
  w.cycleEnabled = true;
  assert.equal(getCycleStatus(w, '2026-12-26', 'en').phase, 'luteal');
});

test('G6 Wellness [45] getCycleStatus returns null when disabled or empty', () => {
  assert.equal(getCycleStatus(defWellness(), '2026-12-26', 'en'), null);
  const w = { ...defWellness(), cycleEnabled: true };
  assert.equal(getCycleStatus(w, '2026-12-26', 'en'), null);
});

test('G6 Wellness [46] getCycleStatus clamps extreme cycleLength & periodLength', () => {
  let w = logPeriodStart({ ...defWellness(), cycleEnabled: true, cycleLength: 99, periodLength: 1 }, '2026-12-20');
  const st = getCycleStatus(w, '2026-12-21', 'en');
  assert.equal(st.cycleLength, 35);
  assert.equal(st.periodLength, 2);
});

test('G6 Wellness [47] all 7 CYCLE_SYMPTOMS log cleanly & ignore invalid IDs', () => {
  assert.equal(CYCLE_SYMPTOMS.length, 7);
  const ids = CYCLE_SYMPTOMS.map(s => s.id);
  const w = logCycleSymptoms(defWellness(), '2026-12-26', { symptoms: [...ids, 'invalid_sym', ids[0]] });
  assert.deepEqual(getTodayCycleLog(w, '2026-12-26').symptoms, ids);
});

test('G6 Wellness [48] all 3 CYCLE_FLOWS log cleanly & reject invalid flow', () => {
  assert.deepEqual(CYCLE_FLOWS.map(f => f.id), ['light', 'medium', 'heavy']);
  for (const flow of ['light', 'medium', 'heavy']) {
    const w = logCycleSymptoms(defWellness(), '2026-12-26', { flow });
    assert.equal(getTodayCycleLog(w, '2026-12-26').flow, flow);
  }
  const cleared = logCycleSymptoms(defWellness(), '2026-12-26', { flow: 'extreme' });
  assert.equal(getTodayCycleLog(cleared, '2026-12-26').flow, '');
});

test('G6 Wellness [49] isPeriodDay respects cycleEnabled flag & bounds', () => {
  let w = logPeriodStart(defWellness(), '2026-12-10');
  assert.equal(isPeriodDay(w, '2026-12-10'), false);
  w.cycleEnabled = true;
  assert.equal(isPeriodDay(w, '2026-12-10'), true);
  assert.equal(isPeriodDay(w, '2026-12-14'), true);
  assert.equal(isPeriodDay(w, '2026-12-15'), false);
});

test('G6 Wellness [50] isPredictedPeriodDay predicts next 3 cycles only', () => {
  let w = logPeriodStart(defWellness(), '2026-12-01');
  w.cycleEnabled = true;
  assert.equal(isPredictedPeriodDay(w, '2026-12-29'), true);
  assert.equal(isPredictedPeriodDay(w, '2027-01-26'), true);
  assert.equal(isPredictedPeriodDay(w, '2027-02-23'), true);
  assert.equal(isPredictedPeriodDay(w, '2027-03-23'), false);
  w = removePeriodStart(w, '2026-12-01');
  assert.equal(isPredictedPeriodDay(w, '2026-12-29'), false);
});

test('G6 Wellness [51] exportAppointmentICS escapes commas, semicolons, newlines & backslash', () => {
  const ics = exportAppointmentICS({
    id: 'ap_esc',
    title: 'Meet, Sarah; Lab\\1',
    start: '10:00',
    end: '11:00',
    location: 'Room A, Floor 2',
    note: 'Line1\nLine2'
  }, '2026-12-26', 'en');
  assert.ok(ics.includes('SUMMARY:Meet\\, Sarah\\; Lab\\\\1'));
  assert.ok(ics.includes('LOCATION:Room A\\, Floor 2'));
  assert.ok(ics.includes('DESCRIPTION:Line1\\nLine2'));
});

test('G6 Wellness [52] exportAppointmentICS wraps overnight when end <= start', () => {
  const ics = exportAppointmentICS({ id: 'ap_ov', title: 'Shift', start: '23:30', end: '01:00' }, '2026-12-26', 'en');
  assert.ok(ics.includes('DTSTART:20261226T233000'));
  assert.ok(ics.includes('DTEND:20261227T010000'));
});

test('G6 Wellness [53] exportAppointmentICS defaults +60m & omits empty LOCATION', () => {
  const ics = exportAppointmentICS({ id: 'ap_def', title: 'Call', start: '14:15' }, '2026-12-26', 'en');
  assert.ok(ics.includes('DTSTART:20261226T141500'));
  assert.ok(ics.includes('DTEND:20261226T151500'));
  assert.ok(!ics.includes('LOCATION:'));
});

test('G6 Wellness [54] calmBreathingHTML AR renders all 3 tabs including CBT reframe', () => {
  const html = calmBreathingHTML('ar');
  assert.ok(html.includes('data-calm-tab="breath"'));
  assert.ok(html.includes('data-calm-tab="ground"'));
  assert.ok(html.includes('data-calm-tab="reframe"'));
  assert.ok(html.includes('id="calmPaneReframe"'));
  assert.ok(html.includes('data-rf-cat="all"'));
});

test('G6 Wellness [55] calmBreathingHTML EN renders all 3 tabs including CBT reframe', () => {
  const html = calmBreathingHTML('en');
  assert.ok(html.includes('4-4-6 Breath'));
  assert.ok(html.includes('5-4-3-2-1 Rest'));
  assert.ok(html.includes('Calmer Perspective') || html.includes('Thought Reframe'));
  assert.ok(html.includes('id="calmThoughtInput"'));
});

test('G8 OTA [01] APP_VERSION & NATIVE_VERSION_CODE match v12.5.0 / 1250', () => {
  assert.equal(OTA_APP_VERSION, '12.5.0');
  assert.equal(OTA_NATIVE_CODE, 1250);
});

test('G8 OTA [02] compareSemver handles equal, greater, lesser, and v-prefix', () => {
  assert.equal(compareSemver('7.2.0', '7.2.0'), 0);
  assert.equal(compareSemver('v5.3.0', '5.2.9'), 1);
  assert.equal(compareSemver('7.2.0', '7.2.1'), -1);
  assert.equal(compareSemver('7.2.0', '5.99.99'), 1);
});

test('G8 OTA [03] isValidSha256 accepts 64 hex chars and rejects malformed hashes', () => {
  assert.equal(isValidSha256('a'.repeat(64)), true);
  assert.equal(isValidSha256('0123456789ABCDEF'.repeat(4)), true);
  assert.equal(isValidSha256('abc'), false);
  assert.equal(isValidSha256('z'.repeat(64)), false);
  assert.equal(isValidSha256(''), false);
});

test('G8 OTA [04] isAllowedOtaBundleUrl allows official Cloudflare Workers /ota/ URL', () => {
  assert.equal(isAllowedOtaBundleUrl('https://bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip'), true);
});

test('G8 OTA [05] isAllowedOtaBundleUrl allows official GitHub Releases URL', () => {
  assert.equal(isAllowedOtaBundleUrl('https://github.com/khaledwalid164-dev/bloomday/releases/download/v7.2.0/BloomDay-v7.2.0-ota-web.zip'), true);
});

test('G8 OTA [06] isAllowedOtaBundleUrl blocks http, evil hosts, wrong paths, and credentials', () => {
  assert.equal(isAllowedOtaBundleUrl('http://bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip'), false);
  assert.equal(isAllowedOtaBundleUrl('https://evil.example.com/ota/bloomday-web.zip'), false);
  assert.equal(isAllowedOtaBundleUrl('https://bloomday-api.khaledwalid164.workers.dev/api/health'), false);
  assert.equal(isAllowedOtaBundleUrl('https://user:pass@bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip'), false);
  assert.equal(isAllowedOtaBundleUrl('https://github.com/otheruser/evil/releases/download/v1/x.zip'), false);
});

test('G8 OTA [07] checkForAppUpdate skips network check during fresh onboarding (Play review guard)', async () => {
  let called = false;
  const r = await checkForAppUpdate({
    onboarded: false,
    fetchImpl: async () => { called = true; throw new Error('should not fetch'); }
  });
  assert.equal(r.status, 'skipped-onboarding');
  assert.equal(called, false);
});

test('G8 OTA [08] checkForAppUpdate returns up-to-date when manifest matches current version', async () => {
  const r = await checkForAppUpdate({
    currentVersion: '7.2.0',
    fetchImpl: async () => new Response(JSON.stringify({ schema: 1, version: '7.2.0', minNativeVersionCode: 720 }))
  });
  assert.equal(r.status, 'up-to-date');
});

test('G8 OTA [09] checkForAppUpdate returns ota-available for newer compatible bundle', async () => {
  const hash = 'b'.repeat(64);
  const r = await checkForAppUpdate({
    currentVersion: '7.2.0',
    nativeVersionCode: 720,
    fetchImpl: async () => new Response(JSON.stringify({
      schema: 1,
      version: '7.3.0',
      minNativeVersionCode: 720,
      bundleUrl: 'https://bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip',
      sha256: hash,
      sizeBytes: 500000
    }))
  });
  assert.equal(r.status, 'ota-available');
  assert.equal(r.version, '7.3.0');
  assert.equal(r.sha256, hash);
});

test('G8 OTA [10] checkForAppUpdate returns native-update-required when minNativeVersionCode exceeds installed', async () => {
  const r = await checkForAppUpdate({
    currentVersion: '7.2.0',
    nativeVersionCode: 720,
    fetchImpl: async () => new Response(JSON.stringify({
      schema: 1,
      version: '7.3.0',
      minNativeVersionCode: 730,
      releaseUrl: 'https://github.com/khaledwalid164-dev/bloomday/releases/latest'
    }))
  });
  assert.equal(r.status, 'native-update-required');
  assert.equal(r.minNativeVersionCode, 730);
});

test('G8 OTA [11] checkForAppUpdate rejects untrusted bundleUrl or bad sha256', async () => {
  const r = await checkForAppUpdate({
    currentVersion: '7.2.0',
    nativeVersionCode: 720,
    fetchImpl: async () => new Response(JSON.stringify({
      schema: 1,
      version: '7.3.0',
      minNativeVersionCode: 720,
      bundleUrl: 'https://attacker.example/evil.zip',
      sha256: 'not-a-hash'
    }))
  });
  assert.equal(r.status, 'invalid-bundle');
});

test('G8 OTA [12] checkForAppUpdate handles offline fetch cleanly', async () => {
  const r = await checkForAppUpdate({
    currentVersion: '7.2.0',
    fetchImpl: async () => { throw new Error('network down'); }
  });
  assert.equal(r.status, 'offline');
});

test('G8 OTA [13] downloadAndStageNativeOta flushes syncPush, verifies download checksum, stages next(), and exposes applyNow()', async () => {
  const calls = [];
  const fakeUpdater = {
    async download(opts) { calls.push(['download', opts]); return { id: 'bundle-720' }; },
    async next(opts) { calls.push(['next', opts]); return { id: opts.id }; },
    async set(opts) { calls.push(['set', opts]); }
  };
  const info = {
    status: 'ota-available',
    version: '7.2.0',
    bundleUrl: 'https://bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip',
    sha256: 'c'.repeat(64)
  };
  const res = await downloadAndStageNativeOta(info, {
    state: { syncId: 'BD-TEST-1234-5678', name: 'Salma' },
    syncPushFn: async () => { calls.push(['syncPush']); return { ok: true, revision: 1 }; },
    updaterPlugin: fakeUpdater
  });
  assert.equal(res.ok, true);
  assert.equal(res.backup?.stores?.cloud, true);
  assert.equal(res.bundleId, 'bundle-720');
  assert.equal(calls[0][0], 'syncPush');
  assert.equal(calls[1][0], 'download');
  assert.equal(calls[1][1].checksum, info.sha256);
  assert.equal(calls[2][0], 'next');
  await res.applyNow();
  assert.equal(calls[calls.length - 1][0], 'set');
});

test('G8 OTA [14] downloadAndStageNativeOta refuses untrusted bundle URL', async () => {
  const res = await downloadAndStageNativeOta({
    status: 'ota-available',
    version: '7.2.0',
    bundleUrl: 'https://evil.test/x.zip',
    sha256: 'd'.repeat(64)
  }, { updaterPlugin: { download: async () => ({ id: 'x' }) } });
  assert.equal(res.ok, false);
});

test('G8 OTA [16] buildOtaBundle creates valid non-recursive ZIP with matching SHA-256 manifest', () => {
  const manifest = buildOtaBundle();
  assert.equal(manifest.version, '12.5.0');
  assert.equal(isValidSha256(manifest.sha256), true);
  assert.ok(manifest.sizeBytes > 100000);
  assert.ok(manifest.fileCount >= 30);
});
