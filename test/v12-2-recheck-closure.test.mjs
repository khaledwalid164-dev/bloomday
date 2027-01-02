// BloomDay v12.2.0 — Radical Closure Regression Suite for ChatGPT v11.1.1 Recheck & EV5000.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

import { mergeStates, mergeVaultStatesNonDestructive } from '../public/js/sync-merge.js';
import { buildSafeSyncPayload, generateSyncId } from '../public/js/sync-and-ai.js';
import { savePreUpdateBackupVerified } from '../public/js/ota-updater.js';
import { buildSafeDietPlan, isDietPlanStaleForExclusions } from '../public/js/ui-kitchen-nutrition.js';
import { searchUsdaFoods } from '../public/js/kitchen.js';
import { filterTrips, buildDayDirectionsUrls, buildMapsSearchUrl } from '../public/js/travel-planner.js';
import { handleVaultRoute } from '../worker/src/sync-routes.mjs';
import { developerOverview } from '../worker/src/push-admin-routes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(PUB, rel), 'utf8'));

test('1. P0 Ledger entries survive self-merge, cross-tab merge, and tombstone deletion', () => {
  const base = {
    v: 6,
    stateSeq: 3,
    updatedAt: 1000,
    ledgerState: {
      entries: [
        { entryId: 'entry-r1', receiptId: 'r1', amountMinor: 12500, currency: 'EGP', category: 'food', date: '2027-01-01', ts: 1000 },
        { entryId: 'entry-r2', receiptId: 'r2', amountMinor: 5000, currency: 'EGP', category: 'other', date: '2027-01-01', ts: 1100 }
      ],
      deletedIds: []
    },
    moneyState: { hideTotals: true },
    settings: { theme: 'auto' }
  };
  const selfMerged = mergeStates(base, base);
  assert.equal(selfMerged.ledgerState.entries.length, 2);
  assert.equal(selfMerged.ledgerState.entries.reduce((s, e) => s + e.amountMinor, 0), 17500);
  assert.equal(selfMerged.moneyState.hideTotals, true);
  assert.equal(selfMerged.settings.theme, 'auto');

  const vaultSelf = mergeVaultStatesNonDestructive(base, base);
  assert.equal(vaultSelf.ledgerState.entries.length, 2);

  // Two devices adding distinct entries + one deleting entry-r1
  const devA = {
    ...base,
    updatedAt: 1200,
    ledgerState: {
      entries: [base.ledgerState.entries[1], { entryId: 'entry-a', receiptId: 'ra', amountMinor: 3000, currency: 'EGP', date: '2027-01-01', ts: 1200 }],
      deletedIds: ['entry-r1']
    }
  };
  const devB = {
    ...base,
    updatedAt: 1150,
    ledgerState: {
      entries: [...base.ledgerState.entries, { entryId: 'entry-b', receiptId: 'rb', amountMinor: 2000, currency: 'EGP', date: '2027-01-01', ts: 1150 }],
      deletedIds: []
    }
  };
  const twoWay = mergeStates(devA, devB);
  const ids = twoWay.ledgerState.entries.map(e => e.entryId).sort();
  assert.deepEqual(ids, ['entry-a', 'entry-b', 'entry-r2']);
  assert.ok(twoWay.ledgerState.deletedIds.includes('entry-r1'));
});

test('2. P0 Ephemeral chat messages linked by sessionId never leak into sync payload', () => {
  const s = {
    v: 6,
    localOnly: false,
    syncId: generateSyncId(),
    consent: { sync: true, sensitiveSync: false },
    chatSessions: [{ id: 'sess-normal' }, { id: 'sess-temp', ephemeral: true }],
    aiChat: [
      { id: 'm1', sessionId: 'sess-normal', text: 'NORMAL_KEEP' },
      { id: 'm2', sessionId: 'sess-temp', text: 'TEMP_LEAK' },
      { id: 'm3', ephemeral: true, text: 'DIRECT_TEMP_LEAK' }
    ],
    days: { '2027-01-01': { goals: [{ id: 'g1', t: 'GOAL_KEEP' }] } }
  };
  const safe = buildSafeSyncPayload(s, { sensitiveSync: false });
  const raw = JSON.stringify(safe);
  assert.ok(raw.includes('NORMAL_KEEP'));
  assert.ok(raw.includes('GOAL_KEEP'));
  assert.ok(!raw.includes('TEMP_LEAK'));
  assert.ok(!raw.includes('DIRECT_TEMP_LEAK'));
});

test('3. P0 Partial cloud backup never reports verified=true when local-only data exists', async () => {
  const stateWithLocalOnly = {
    v: 6,
    syncId: generateSyncId(),
    consent: { sync: true, sensitiveSync: false },
    ledgerState: { entries: [{ entryId: 'e1', amountMinor: 12500 }] },
    faithFavorites: [{ id: 'f1', note: 'local-faith' }],
    days: { '2027-01-01': { goals: [{ id: 'g1', t: 'goal' }] } }
  };
  const partialRes = await savePreUpdateBackupVerified(stateWithLocalOnly, '12.2.0', {
    idbBackupFn: async () => false,
    syncPushFn: async () => ({ ok: true, revision: 1 })
  });
  assert.equal(partialRes.verified, false);
  assert.equal(partialRes.partialCloudOnly, true);
  assert.equal(partialRes.stores.cloud, true);

  // Cloud-only state with NO local-only excluded records may verify cleanly
  const purePublic = {
    v: 6,
    syncId: generateSyncId(),
    consent: { sync: true, sensitiveSync: false },
    days: { '2027-01-01': { goals: [{ id: 'g1', t: 'goal' }] } }
  };
  const pureRes = await savePreUpdateBackupVerified(purePublic, '12.2.0', {
    idbBackupFn: async () => false,
    syncPushFn: async () => ({ ok: true, revision: 2 })
  });
  assert.equal(pureRes.verified, true);
});

test('4. P0 New accounts default isAdult18Plus=false & startup storage.persist is non-blocking', () => {
  const appSrc = fs.readFileSync(path.join(PUB, 'js/app.js'), 'utf8');
  assert.ok(appSrc.includes('profile: { isAdult18Plus: false'));
  assert.ok(appSrc.includes('prevBoolOr(o.profile?.isAdult18Plus, false)'));
  assert.ok(!appSrc.includes('await continuity.requestPersistentStorage'));
  const modalSrc = fs.readFileSync(path.join(PUB, 'js/ui-habits-and-modals.js'), 'utf8');
  assert.ok(modalSrc.includes('const saved = await saveNow(true);'));
});

test('5. P0/P1 Diet stale detection, USDA fallback contract, FDC fixes, veg filter & bad videos purged', () => {
  const rb = readJson('data/recipes-bilingual.json');
  const usda = readJson('data/usda-index.json');
  const recipes = rb.recipes;

  // Saved plan built WITHOUT milk exclusion becomes stale immediately once milk is excluded
  const plan = buildSafeDietPlan({ goalId: 'clean', mealsPerDay: 4, activity: 'mid', recipes, excludeAllergens: [] });
  assert.equal(isDietPlanStaleForExclusions(plan, ['milk'], recipes), true);
  const safePlan = buildSafeDietPlan({ goalId: 'clean', mealsPerDay: 4, activity: 'mid', recipes, excludeAllergens: ['milk'] });
  assert.equal(isDietPlanStaleForExclusions(safePlan, ['milk'], recipes), false);

  // Broad catalog diversity check (BD-52): explore 4 meals/day across 7 days yields >= 20 distinct dishes
  const expPlan = buildSafeDietPlan({ goalId: 'explore', mealsPerDay: 4, activity: 'mid', recipes, excludeAllergens: [] });
  const uniqueIds = new Set(expPlan.days.flatMap(d => d.slots.map(s => s.recipeId)));
  assert.ok(uniqueIds.size >= 20, `expected >=20 unique recipes in explore 7d plan, got ${uniqueIds.size}`);

  // USDA fallback search returns .results (quail => 5 hits)
  const quail = searchUsdaFoods(usda, 'quail', { limit: 48, offset: 0 });
  assert.equal(quail.results.length, 5);
  const knSrc = fs.readFileSync(path.join(PUB, 'js/ui-kitchen-nutrition.js'), 'utf8');
  assert.ok(knSrc.includes('fallback.results'));

  // FDC IDs fixed for R69, R71, R82, R86
  const r69 = recipes.find(r => r.recipeId === 'R69');
  const r71 = recipes.find(r => r.recipeId === 'R71');
  const r82 = recipes.find(r => r.recipeId === 'R82');
  const r86 = recipes.find(r => r.recipeId === 'R86');
  assert.ok(r69.ingredients.some(i => i.fdcId === 170151));
  assert.ok(r69.ingredients.some(i => i.fdcId === 174277 && /soy sauce/i.test(i.name.en)));
  assert.ok(r69.ingredients.some(i => i.fdcId === 171016 && /sesame oil/i.test(i.name.en)));
  assert.ok(!r69.ingredients.some(i => i.fdcId === 171016 && /seeds|soy/i.test(i.name.en)));
  assert.ok(r71.ingredients.some(i => i.fdcId === 170886));
  assert.ok(r82.ingredients.some(i => i.fdcId === 171287) && r82.ingredients.some(i => i.fdcId === 171265));
  assert.ok(r82.perServing.kcal < 380);
  assert.ok(r86.ingredients.some(i => i.fdcId === 175039));

  // None of the 16 flagged mismatched YouTube IDs remain
  const badIds = ['0WIgudNC6qQ','wUMc7850yps','J71yfodUxTY','ivrFlRLDHy4','lUI4octRcCs','a8uewNShp2U','Il0WE0EtjHQ','BXUBhqMJrLs','ojkZE8mTSgo','LEnsd_9Xu6E','P_wB75M5iYo','2K_GE4dMRrM','xxTthduw5Ts','RgrKUKvyDJQ','sgQTIMlsoHg','96dxIl0IpsQ'];
  const rbText = JSON.stringify(recipes);
  for (const id of badIds) assert.ok(!rbText.includes(id), `bad YouTube ID ${id} still present`);
});

test('6. P1 Travel: 0 transfer gaps, 0 >150km/h legs, BD-KHLP2 link works, private home still redacted, filterTrips enforces span', () => {
  const tp = readJson('data/travel-pack.json');
  const p = tp.places;
  const rad = (x) => x * Math.PI / 180;
  const hav = (a, b) => 12742 * Math.asin(Math.min(1, Math.sqrt(Math.sin(rad(a.lat - b.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(a.lon - b.lon) / 2) ** 2)));

  // EG-MRMP3 fixed near Marsa Alam (~25.0N, 35.0E)
  assert.ok(Math.abs(p['EG-MRMP3'].lat - 24.9892) < 0.05 && Math.abs(p['EG-MRMP3'].lon - 34.9964) < 0.05);
  assert.ok(Boolean(buildMapsSearchUrl(p['BD-KHLP2'], tp.hubs)), 'BD-KHLP2 public heritage house must have Maps URL');
  assert.equal(buildMapsSearchUrl({ ar: 'منزلي الخاص', en: 'My home' }, tp.hubs), null, 'private home must stay blocked');
  assert.equal(buildMapsSearchUrl({ ar: 'بيت العائلة', en: 'Family house' }, tp.hubs), null, 'family house must stay blocked');

  let gaps = 0, above150 = 0, walk6 = 0, over1440 = 0, multiStopMissing = 0;
  for (const t of tp.trips) {
    for (const d of t.schedule) {
      if (d.stopIds.length >= 2 && !buildDayDirectionsUrls(d.stopIds.map(k => p[k]), tp.hubs).length) multiStopMissing++;
      for (let i = 0; i < d.stopIds.length; i++) {
        const s = d.stopSchedule[i];
        if (s.endMin >= 1440 || s.endMin <= s.startMin) over1440++;
        if (i === 0) continue;
        const dist = hav(p[d.stopIds[i - 1]], p[d.stopIds[i]]);
        const gap = s.startMin - d.stopSchedule[i - 1].endMin;
        const kmh = s.transitMinutes > 0 ? (60 * dist / s.transitMinutes) : Infinity;
        if (gap < s.transitMinutes) gaps++;
        if (kmh > 150) above150++;
        if (s.transitMode === 'walk' && kmh > 6) walk6++;
      }
    }
  }
  assert.deepEqual({ gaps, above150, walk6, over1440, multiStopMissing }, { gaps: 0, above150: 0, walk6: 0, over1440: 0, multiStopMissing: 0 });

  // Arrival/departure window enforcement
  for (const t of filterTrips(tp, { arrivalHour: 12, departureHour: 16 })) {
    if (t.feasible) {
      assert.ok(t.schedule[0].stopSchedule[0].startMin >= 720, `${t.id} starts before arrivalHour 12:00`);
      const lastDay = t.schedule[t.schedule.length - 1];
      assert.ok(lastDay.stopSchedule.at(-1).endMin <= 960, `${t.id} ends after departureHour 16:00`);
    }
  }
});

test('7. P1 Telemetry accumulates across sessions without overwriting study seconds & tracks money', async () => {
  const d = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(path.join(ROOT, 'worker/migrations')).filter(n => n.endsWith('.sql')).sort()) {
    d.exec(fs.readFileSync(path.join(ROOT, 'worker/migrations', f), 'utf8'));
  }
  const db = {
    prepare(sql) {
      const stmt = d.prepare(sql);
      let vals = [];
      return {
        bind(...args) { vals = args; return this; },
        async first() { return stmt.get(...vals) ?? null; },
        async all() { return { success: true, results: stmt.all(...vals) }; },
        async run() { const r = stmt.run(...vals); return { success: true, results: [], meta: { changes: r.changes } }; }
      };
    }
  };
  const env = { DB: db, BLOOMDAY_ADMIN_TOKEN: 'test-tok' };
  const sid = generateSyncId();
  const post = (payload) => handleVaultRoute(
    new Request('https://mock.invalid/api/telemetry/heartbeat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }),
    new URL('https://mock.invalid/api/telemetry/heartbeat'),
    env
  );
  let r1 = await post({ syncId: sid, sessionId: 's1', sectionSeconds: { study: 900, money: 120 }, lang: 'ar', platform: 'web', appVersion: '12.2.0', isOnline: true });
  assert.equal(r1.status, 200);
  let r2 = await post({ syncId: sid, sessionId: 's2', sectionSeconds: { travel: 9 }, lang: 'ar', platform: 'web', appVersion: '12.2.0', isOnline: true });
  assert.equal(r2.status, 200);
  const ovRes = await developerOverview(new Request('https://mock.invalid/api/admin/overview', { headers: { 'X-Admin-Token': 'test-tok' } }), env);
  const ov = await ovRes.json();
  assert.equal(ov.aggregateSectionSeconds.study, 900);
  assert.equal(ov.aggregateSectionSeconds.money, 120);
  assert.equal(ov.aggregateSectionSeconds.travel, 9);
  assert.equal(ov.onlineNow, 1);
  d.close();
});

test('8. P1 Weather hourly slice, Style rain fallback, Money privacy/RTL, Mushaf int clamp, Play timer & CI workflow', () => {
  const weatherSrc = fs.readFileSync(path.join(PUB, 'js/weather.js'), 'utf8');
  assert.ok(weatherSrc.includes('curHourPrefix') && weatherSrc.includes('findStartIdx'));
  const styleSrc = fs.readFileSync(path.join(PUB, 'js/ui-style-evaluator.js'), 'utf8');
  assert.ok(styleSrc.includes('rainFromCode'));
  const moneySrc = fs.readFileSync(path.join(PUB, 'js/ui-space-money.js'), 'utf8');
  assert.ok(moneySrc.includes("hidden ? ''") && moneySrc.includes('overflow-x:clip') && moneySrc.includes('Local preview only'));
  const mushafSrc = fs.readFileSync(path.join(PUB, 'js/ui-faith-mushaf.js'), 'utf8');
  assert.ok(mushafSrc.includes('Number.isInteger(n)') && mushafSrc.includes('await opts.saveNow(false)'));
  const playSrc = fs.readFileSync(path.join(PUB, 'js/ui-space-play.js'), 'utf8');
  assert.ok(playSrc.includes("panel.querySelector('#plTimerBtn')") && playSrc.includes("Start 5-min timer"));
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/architecture-guard.yml'), 'utf8');
  assert.ok(!wf.includes('w35-sync-split.test.mjs'));
  for (const m of wf.matchAll(/test\/[\w.-]+\.test\.mjs/g)) {
    assert.ok(fs.existsSync(path.join(ROOT, m[0])), `missing CI test file: ${m[0]}`);
  }
});
