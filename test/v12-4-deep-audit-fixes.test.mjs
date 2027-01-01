// BloomDay v12.4.0 — Comprehensive 15-Area Deep Audit Regression Suite.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

import {
  readLatestAuthoritativeState,
  loadLocalState,
  commitLocalState,
  saveLocalState,
  eraseLocalDevice,
  buildSafeSyncPayload,
  buildScrubbedExport,
  createDefaultLocalState,
  getWipeEpoch,
  getLoadedWipeEpoch,
  setLoadedWipeEpoch,
  bumpWipeEpoch,
  broadcastWipe,
  closeSyncChannel,
} from '../public/js/sync-and-ai.js';
import {
  LS_KEY,
  IDB_STATE_KEY,
  IDB_PRE_UPDATE_KEY,
} from '../public/js/sync-utils.js';
import {
  IDB_META_KEY,
  IDB_WIPE_EPOCH_KEY,
  LS_META_KEY,
  WIPE_EPOCH_LS_KEY,
  buildLocalStateMeta,
} from '../public/js/storage-lock.js';
import { mergeStates, mergeVaultStatesNonDestructive } from '../public/js/sync-merge.js';
import {
  filterRecipes,
  scaleStepText,
  checkAllergenSafety,
} from '../public/js/kitchen.js';
import { buildSafeDietPlan, DIET_GOALS } from '../public/js/ui-kitchen-nutrition.js';
import {
  createLedgerState,
  createReceiptDraft,
  approveDraftEntries,
  undoLastApproval,
} from '../public/js/spending-ledger.js';
import {
  parseFinanceCsv,
  isValidStrictIsoDate,
  normalizeCsvDate,
} from '../public/js/ui-space-money.js';
import { mountUnifiedComposer } from '../public/js/ui-unified-composer.js';
import { createGoalSheetsController } from '../public/js/ui-goal-sheets.js';
import { logPeriodStart, computeCycleStats } from '../public/js/wellness.js';
import { extractDominantGarmentColors } from '../public/js/outfit-style.js';
import { extractGarmentBandsFromPixels } from '../public/js/ui-style-evaluator.js';
import { clipStudySourcesForCloud } from '../public/js/ai-memory-privacy.js';
import { buildZipBuffer } from '../scripts/build-ota-bundle.mjs';
import { runDueNudges, syncRemindersQueueForUser } from '../worker/src/push-scheduler.mjs';
import { developerOverview } from '../worker/src/push-admin-routes.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(readText(rel));

function makeDaysMap(count, startIso = '2021-01-01') {
  const days = {};
  const start = Date.parse(`${startIso}T12:00:00Z`);
  for (let i = 0; i < count; i++) {
    const dk = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    days[dk] = { goals: [{ id: `g_${i}`, t: `Goal ${i}`, cat: 'general', kind: 'check', target: 1, done: i % 2 === 0, updatedAt: 1000 + i }] };
  }
  return days;
}

function createFakeIdb({ store = new Map(), delayMs = 0, failWrite = false } = {}) {
  return {
    store,
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => {},
          close: () => {},
          transaction(_storeName, _mode) {
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              _pending: 0,
              _doneCalled: false,
              _finish() {
                if (this._doneCalled || this._pending > 0) return;
                this._doneCalled = true;
                queueMicrotask(() => (failWrite && _mode === 'readwrite' ? tx.onerror?.() : tx.oncomplete?.()));
              },
              objectStore() {
                return {
                  get(key) {
                    tx._pending++;
                    const q = { result: undefined, onsuccess: null, onerror: null };
                    const resolve = () => {
                      q.result = store.has(key) ? store.get(key) : undefined;
                      q.onsuccess?.();
                      tx._pending--;
                      tx._finish();
                    };
                    if (delayMs > 0) {
                      const t = setTimeout(resolve, delayMs);
                      t.unref?.();
                    } else {
                      queueMicrotask(resolve);
                    }
                    return q;
                  },
                  put(val, key) {
                    tx._pending++;
                    const q = { result: key, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      if (failWrite) {
                        q.onerror?.();
                        tx._pending--;
                        tx._finish();
                        return;
                      }
                      store.set(key, val);
                      q.onsuccess?.();
                      tx._pending--;
                      tx._finish();
                    });
                    return q;
                  },
                  delete(key) {
                    tx._pending++;
                    const q = { result: undefined, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      store.delete(key);
                      q.onsuccess?.();
                      tx._pending--;
                      tx._finish();
                    });
                    return q;
                  },
                  clear() {
                    tx._pending++;
                    const q = { result: undefined, onsuccess: null, onerror: null };
                    queueMicrotask(() => {
                      store.clear();
                      q.onsuccess?.();
                      tx._pending--;
                      tx._finish();
                    });
                    return q;
                  },
                };
              },
            };
            return tx;
          },
        };
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function createFakeLocalStorage({ maxBytes = Infinity } = {}) {
  const map = new Map();
  const byteSize = () => {
    let total = 0;
    for (const [k, v] of map.entries()) total += k.length + String(v).length;
    return total;
  };
  return {
    map,
    get length() { return map.size; },
    key(i) { return Array.from(map.keys())[i] ?? null; },
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) {
      const s = String(v);
      const prev = map.has(k) ? map.get(k).length : 0;
      const nextTotal = byteSize() - prev + (map.has(k) ? 0 : k.length) + s.length;
      if (nextTotal > maxBytes) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      map.set(k, s);
    },
    removeItem(k) { map.delete(k); },
  };
}

async function withMockWindow({ ls, idb }, fn) {
  const prevWindow = globalThis.window;
  const prevNav = globalThis.navigator;
  globalThis.window = {
    localStorage: ls,
    ...(idb ? { indexedDB: idb } : {}),
  };
  if (prevNav === undefined) {
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
  }
  try {
    return await fn();
  } finally {
    closeSyncChannel();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
    if (prevNav === undefined) delete globalThis.navigator;
  }
}

function createMigratedSqlite() {
  const db = new DatabaseSync(':memory:');
  const dir = path.join(ROOT, 'worker/migrations');
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    db.exec(fs.readFileSync(path.join(dir, name), 'utf8'));
  }
  return db;
}

function createAsyncD1(sqlite) {
  const wrap = (sql, params = []) => ({
    bind: (...p) => wrap(sql, p),
    first: async () => {
      await Promise.resolve();
      return sqlite.prepare(sql).get(...params) ?? null;
    },
    all: async () => {
      await Promise.resolve();
      return { results: sqlite.prepare(sql).all(...params) };
    },
    run: async () => {
      await Promise.resolve();
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
    _execRaw: () => {
      const trimmed = sql.trim().toUpperCase();
      if (trimmed.startsWith('SELECT')) {
        return { results: sqlite.prepare(sql).all(...params) };
      }
      const info = sqlite.prepare(sql).run(...params);
      return { meta: { changes: Number(info?.changes || 0) } };
    },
  });
  return {
    prepare: (sql) => wrap(sql),
    batch: async (stmts) => {
      await Promise.resolve();
      sqlite.exec('BEGIN');
      try {
        const out = stmts.map((st) => st._execRaw());
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    },
  };
}

function makeMiniEl(tag = 'div', id = '') {
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    id,
    value: '',
    textContent: '',
    innerHTML: '',
    disabled: false,
    hidden: false,
    dataset: {},
    style: {},
    className: '',
    children: [],
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'id') this.id = String(v);
      if (k === 'disabled') this.disabled = true;
      if (k === 'hidden') this.hidden = true;
    },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) {
      attrs.delete(k);
      if (k === 'disabled') this.disabled = false;
      if (k === 'hidden') this.hidden = false;
    },
    hasAttribute(k) { return attrs.has(k); },
    addEventListener(type, fn) {
      const list = listeners.get(type) || [];
      list.push(fn);
      listeners.set(type, list);
    },
    dispatchEvent(type, extra = {}) {
      const ev = { type, target: el, preventDefault() {}, ...extra };
      for (const fn of (listeners.get(type) || [])) fn(ev);
    },
    click() {
      if (this.disabled) return;
      this.dispatchEvent('click');
      this.onclick?.({ target: el, preventDefault() {} });
    },
    focus() {},
    scrollIntoView() {},
    querySelector() { return null; },
    querySelectorAll() { return []; },
    replaceChildren(...nodes) { this.children = nodes; },
    appendChild(n) { this.children.push(n); return n; },
  };
  return el;
}

function listFilesRecursive(dir, base = dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFilesRecursive(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, '/'));
  }
  return out;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function relLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(fg, bg) {
  const l1 = relLuminance(fg);
  const l2 = relLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/* ========================================================================== */
/* [1] P0-01: Slow IDB timeout + trimmed LS mirror + rest-day toggle          */
/* ========================================================================== */
test('[1] P0-01: Slow IDB timeout + 365-day _lsTrimmed mirror + rest-day toggle preserves all 1,825+ days', async () => {
  const fullDays = makeDaysMap(1825, '2021-01-01');
  const fullState = {
    ...createDefaultLocalState(),
    days: fullDays,
    restDays: [],
    dayModeMeta: {},
    stateSeq: 12,
    updatedAt: 50_000,
  };
  const trimmedDays = Object.fromEntries(Object.entries(fullDays).slice(-365));
  const trimmedMirror = {
    ...fullState,
    days: trimmedDays,
    _lsTrimmed: true,
    mirrorDaysCount: 365,
    updatedAt: 49_000,
  };

  const idbStore = new Map([
    [IDB_STATE_KEY, JSON.stringify(fullState)],
    [IDB_META_KEY, buildLocalStateMeta(fullState, { stateSeq: 12, tabId: 'tab-prev' })],
    [IDB_WIPE_EPOCH_KEY, 0],
  ]);
  const ls = createFakeLocalStorage();
  ls.setItem(LS_KEY, JSON.stringify(trimmedMirror));
  ls.setItem(LS_META_KEY, JSON.stringify(buildLocalStateMeta(trimmedMirror, { stateSeq: 12, tabId: 'tab-prev', trimmed: true })));

  // Delay IDB past the timeout (simulates >2.5s stalled IDB open/read without sleeping 2.5s).
  let idbDelay = 120;
  const slowIdb = createFakeIdb({ store: idbStore, delayMs: idbDelay });
  await withMockWindow({ ls, idb: slowIdb }, async () => {
    setLoadedWipeEpoch(getWipeEpoch());
    const primary = await readLatestAuthoritativeState({ migrateFn: (s) => s, idbTimeoutMs: 35 });
    assert.equal(primary.idbTimedOut, true, 'should detect slow IDB timeout');
    assert.equal(primary.degradedPreview, true, 'should surface degradedPreview flag');
    assert.equal(primary.snapshot.source, 'ls', 'should fall back temporarily to LS preview');
    assert.equal(primary.snapshot.daysCount, 365);
    assert.ok(primary.pendingIdbHydration, 'should return pendingIdbHydration promise');

    // Background hydration resolves with the complete 1,825-day authoritative state.
    const hydrated = await primary.pendingIdbHydration;
    assert.ok(hydrated && hydrated.daysCount === 1825, 'hydrated state must contain all 1,825 days');

    // Toggle a rest day on the trimmed preview BEFORE saving; commitLocalState must merge IDB and preserve 1,825 days.
    const toggleDate = '2025-12-30';
    const localAfterToggle = {
      ...primary.snapshot.state,
      restDays: [toggleDate],
      dayModeMeta: { [toggleDate]: { rest: true, restTs: 99_000 } },
      updatedAt: 99_000,
    };
    const commitRes = await commitLocalState(localAfterToggle);
    assert.equal(commitRes.ok, true);
    assert.equal(commitRes.merged, true, 'commitLocalState must merge full IDB state');
    assert.equal(commitRes.daysCount, 1825, 'all 1,825 days must survive rest-day toggle');
    assert.equal(commitRes.state._lsTrimmed, undefined, '_lsTrimmed marker must be cleared after durable merge');
    assert.ok(commitRes.state.restDays.includes(toggleDate), 'rest-day toggle must be preserved');
    assert.equal(commitRes.state.dayModeMeta[toggleDate].rest, true);

    const savedIdb = JSON.parse(idbStore.get(IDB_STATE_KEY));
    assert.equal(Object.keys(savedIdb.days).length, 1825, 'persisted IDB record must still have 1,825 days');
    assert.equal(idbStore.has(IDB_PRE_UPDATE_KEY), false, 'no shrink backup needed when zero days lost');
  });

  // Confirm app.js writeDevice adopts merged state and init reconciles pendingIdbHydration.
  const appSrc = readText('public/js/app.js');
  assert.match(appSrc, /if\s*\(\s*res\.merged\s*&&\s*res\.state\s*\)\s*S\s*=\s*migrate\(/, 'writeDevice must adopt merged state');
  assert.match(appSrc, /loaded\.degradedPreview\s*&&\s*loaded\.pendingIdbHydration/, 'init must hydrate slow IDB in background');
});

/* ========================================================================== */
/* [2] P0-02: IDB unavailable + trimmed LS mirror returns ok:false partial    */
/* ========================================================================== */
test('[2] P0-02: IDB unavailable + trimmed LS mirror returns ok:false (partial:true); untrimmed small LS returns ok:true', async () => {
  const bigState = {
    ...createDefaultLocalState(),
    days: makeDaysMap(420, '2024-01-01'),
    updatedAt: 10_000,
  };
  const smallState = {
    ...createDefaultLocalState(),
    days: makeDaysMap(3, '2026-01-01'),
    updatedAt: 20_000,
  };

  // Case A: Constrained LS forces trimming -> must NOT falsely claim ok:true.
  const fullBigLen = JSON.stringify(bigState).length;
  const tightLs = createFakeLocalStorage({ maxBytes: Math.floor(fullBigLen * 0.65) });
  await withMockWindow({ ls: tightLs, idb: null }, async () => {
    setLoadedWipeEpoch(getWipeEpoch());
    const res = await commitLocalState(bigState);
    assert.equal(res.lsTrimmed, true, 'tight LS quota must trigger trimming');
    assert.equal(res.ok, false, 'trimmed LS-only commit must return ok:false');
    assert.equal(res.partial, true, 'trimmed LS-only commit must flag partial:true');
    assert.equal(res.durability, 'partial_mirror');
    assert.equal(saveLocalState(bigState), false, 'sync saveLocalState must return false when trimmed');
  });

  // Case B: Small untrimmed LS state with no IDB -> returns ok:true.
  const roomyLs = createFakeLocalStorage({ maxBytes: 5_000_000 });
  await withMockWindow({ ls: roomyLs, idb: null }, async () => {
    setLoadedWipeEpoch(getWipeEpoch());
    const res = await commitLocalState(smallState);
    assert.equal(res.lsTrimmed, false);
    assert.equal(res.ok, true);
    assert.equal(res.partial, undefined);
    assert.equal(saveLocalState(smallState), true);
  });
});

/* ========================================================================== */
/* [3] P0-03: app.js doSyncPush attemptVersion snapshot & follow-up push      */
/* ========================================================================== */
test('[3] P0-03: app.js doSyncPush snapshots attemptVersion, drops || attempt > 0, and reschedules on mid-flight edit', async () => {
  const appSrc = readText('public/js/app.js');
  const start = appSrc.indexOf('async function doSyncPush(');
  const end = appSrc.indexOf('\nasync function doSyncPull(', start);
  assert.ok(start > 0 && end > start, 'doSyncPush block must exist');
  const body = appSrc.slice(start, end);

  assert.match(body, /const\s+attemptVersion\s*=\s*editVersion\s*;/, 'must snapshot attemptVersion per attempt');
  assert.ok(!/\|\|\s*attempt\s*>\s*0/.test(body), 'must remove || attempt > 0 shortcut');
  assert.match(body, /if\s*\(\s*attemptVersion\s*===\s*editVersion\s*\)/, 'must compare attemptVersion against editVersion');
  assert.match(body, /needsFollowUpPush\s*=\s*true/, 'must set needsFollowUpPush when edited mid-flight');
  assert.match(body, /if\s*\(\s*needsFollowUpPush\s*&&\s*syncReady\(\)\s*\)\s*scheduleSyncPush\(\)/, 'must reschedule push after pendingPush clears');

  // Execute the actual doSyncPush function body in an isolated VM to prove behavior across conflict retry + mid-flight edit.
  let calls = 0;
  let scheduled = 0;
  const ctx = {
    editVersion: 5,
    syncedEditVersion: 0,
    lastSynced: 0,
    syncTimer: null,
    pendingPush: null,
    vaultOwner: 'SYNC1',
    vaultRevision: 1,
    S: { syncId: 'SYNC1', syncState: 'waiting', consent: { sync: true }, _vaultOwner: 'SYNC1', _vaultRevision: 1 },
    syncReady: () => true,
    updateSyncPill: () => {},
    getApiBase: () => 'https://example.test',
    writeDevice: async () => true,
    scheduleSyncPush: () => { scheduled++; },
    clearTimeout: () => {},
    pullProfile: async () => ({ ok: true, revision: 2, state: { updatedAt: 1 } }),
    applySilentRemoteMerge: (_state, _id, rev) => { ctx.vaultRevision = rev; },
    continuity: {
      pushEncryptedVault: async () => {
        calls++;
        if (calls === 1) {
          // Simulate 409 conflict on attempt 0; user edits before attempt 1 starts.
          ctx.editVersion = 6;
          return { ok: false, status: 409, conflict: true, serverRevision: 2 };
        }
        // On attempt 1 (attemptVersion=6), simulate another edit mid-flight (editVersion -> 7)!
        ctx.editVersion = 7;
        return { ok: true, revision: 3 };
      },
    },
    Date, Number, Math, Promise,
    console,
  };
  ctx.run = runInNewContext(`(async () => { ${body}\n return doSyncPush(false); })()`, ctx);
  const res = await ctx.run;
  assert.equal(res.ok, true);
  assert.equal(calls, 2);
  assert.equal(ctx.syncedEditVersion, 6, 'must only acknowledge attemptVersion=6, never mid-flight editVersion=7');
  assert.equal(ctx.S.syncState, 'waiting', 'syncState must stay waiting after mid-flight edit');
  assert.equal(scheduled, 1, 'must reschedule follow-up push once pendingPush resolves');
});

/* ========================================================================== */
/* [4] P0-04: Monotonic wipeEpoch + undone financial tombstone                */
/* ========================================================================== */
test('[4] P0-04: Monotonic wipeEpoch blocks stale tab writes; undone financial tombstone prevents resurrection', async () => {
  const idbStore = new Map();
  const ls = createFakeLocalStorage();
  const idb = createFakeIdb({ store: idbStore });
  const initialEpoch = getWipeEpoch();

  await withMockWindow({ ls, idb }, async () => {
    setLoadedWipeEpoch(initialEpoch);
    const seed = { ...createDefaultLocalState(), days: makeDaysMap(2, '2026-01-01'), updatedAt: 100 };
    const w0 = await commitLocalState(seed);
    assert.equal(w0.ok, true);

    // Tab A loads state at epoch E0.
    const tabALoad = await loadLocalState(createDefaultLocalState, (s) => s);
    assert.equal(tabALoad.daysCount, 2);
    const epochBefore = getLoadedWipeEpoch();

    // Another tab erases the device (advances wipeEpoch monotonically).
    const eraseReceipt = await eraseLocalDevice({ unsubscribePush: false });
    assert.equal(eraseReceipt.ok, true);
    assert.ok(eraseReceipt.wipeEpoch > epochBefore, 'eraseLocalDevice must increment wipeEpoch');
    assert.equal(getWipeEpoch(), eraseReceipt.wipeEpoch);
    assert.equal(idbStore.get(IDB_WIPE_EPOCH_KEY), eraseReceipt.wipeEpoch);
    assert.equal(Number(ls.getItem(WIPE_EPOCH_LS_KEY)), eraseReceipt.wipeEpoch);

    // Simulate Tab A still holding stale loadedWipeEpoch < current wipeEpoch.
    setLoadedWipeEpoch(epochBefore);
    const staleWrite = await commitLocalState({ ...seed, updatedAt: 999_999 });
    assert.equal(staleWrite.ok, false, 'stale tab commit must be rejected');
    assert.equal(staleWrite.staleWipeEpoch, true, 'must flag staleWipeEpoch');
    assert.equal(idbStore.has(IDB_STATE_KEY), false, 'erased IDB must remain empty');
    assert.equal(saveLocalState(seed), false, 'stale sync saveLocalState must return false');

    // Broadcast wipe payload carries monotonic epoch.
    const msg = broadcastWipe({ wipeEpoch: eraseReceipt.wipeEpoch });
    assert.equal(msg.type, 'wipe');
    assert.equal(msg.wipeEpoch, eraseReceipt.wipeEpoch);

    // Restore loaded epoch so subsequent tests run cleanly.
    setLoadedWipeEpoch(getWipeEpoch());
    // Ensure wipeEpoch stays strictly monotonic on repeated bump.
    const nextEp = bumpWipeEpoch(eraseReceipt.wipeEpoch);
    assert.equal(nextEp, eraseReceipt.wipeEpoch + 1);
    setLoadedWipeEpoch(nextEp);
  });

  // Undone financial entry tombstone (ledgerState.deletedIds AND moneyRedoStack).
  const draft = createReceiptDraft({
    merchant: 'Coffee Shop',
    date: '2026-05-01',
    currency: 'EGP',
    total: 4500,
    lines: [{ amount: 4500, category: 'food' }],
  });
  const approved = approveDraftEntries(createLedgerState(), draft, { approved: true, approvalId: 'ap1' });
  assert.equal(approved.saved, true);
  const postedEntry = approved.ledger.entries[0];
  const undone = undoLastApproval(approved.ledger);
  assert.equal(undone.undone, true);
  assert.ok(undone.ledger.deletedIds.includes(postedEntry.entryId));
  assert.ok(undone.ledger.deletedIds.includes(postedEntry.receiptId));

  const staleRemote = {
    updatedAt: 500,
    ledgerState: {
      entries: [postedEntry],
      postedKeys: [draft.idempotencyKey],
      deletedIds: [],
    },
  };
  const localWithDeleted = {
    updatedAt: 600,
    ledgerState: {
      entries: [],
      postedKeys: [draft.idempotencyKey],
      deletedIds: undone.ledger.deletedIds,
    },
  };
  const localRedoOnly = {
    updatedAt: 600,
    moneyRedoStack: [{ op: 'add', kind: 'expense', id: postedEntry.entryId, updatedAt: 600, next: postedEntry }],
    ledgerState: {
      entries: [],
      postedKeys: [draft.idempotencyKey],
      deletedIds: [],
    },
  };

  for (const [label, local] of [['deletedIds', localWithDeleted], ['moneyRedoStack', localRedoOnly]]) {
    const m1 = mergeStates(local, staleRemote);
    assert.equal((m1.ledgerState?.entries || []).length, 0, `mergeStates(${label}) must block resurrection`);
    assert.ok(!(m1.ledgerState?.postedKeys || []).includes(draft.idempotencyKey), `mergeStates(${label}) must strip deleted postedKey`);
    const m2 = mergeVaultStatesNonDestructive(local, staleRemote);
    assert.equal((m2.ledgerState?.entries || []).length, 0, `mergeVaultStatesNonDestructive(${label}) must block resurrection`);
    assert.ok(!(m2.ledgerState?.postedKeys || []).includes(draft.idempotencyKey), `mergeVaultStatesNonDestructive(${label}) must strip deleted postedKey`);
  }
});

/* ========================================================================== */
/* [5] P0-05: 2-device merge invariants                                       */
/* ========================================================================== */
test('[5] P0-05: 2-device merge preserves disableBoth, cancelDaily, editedAndProgress, and newDailyTwoDevices', () => {
  // 1. disableBoth (restDays with dayModeMeta + removedRestDays)
  const restA = { updatedAt: 200, restDays: [], removedRestDays: ['2026-06-01'], dayModeMeta: { '2026-06-01': { rest: false, restTs: 200 } } };
  const restB = { updatedAt: 100, restDays: ['2026-06-01'], dayModeMeta: { '2026-06-01': { rest: true, restTs: 100 } } };
  for (const m of [mergeStates(restA, restB), mergeStates(restB, restA), mergeVaultStatesNonDestructive(restA, restB)]) {
    assert.ok(!(m.restDays || []).includes('2026-06-01'), 'disableBoth must keep rest day disabled');
    assert.equal(m.dayModeMeta?.['2026-06-01']?.rest, false);
  }

  // 2. cancelDaily (repeat cancelled stays cancelled)
  const canA = {
    updatedAt: 200,
    repeats: [],
    deletedRepeatIds: [],
    days: { '2026-06-02': { goals: [{ id: 'g_walk', t: 'Walk', rep: false, rid: null, updatedAt: 200 }] } },
  };
  const canB = {
    updatedAt: 100,
    repeats: [{ id: 'r_walk', t: 'Walk', updatedAt: 100 }],
    deletedRepeatIds: [],
    days: { '2026-06-02': { goals: [{ id: 'g_walk', t: 'Walk', rep: true, rid: 'r_walk', updatedAt: 100 }] } },
  };
  for (const m of [mergeStates(canA, canB), mergeStates(canB, canA), mergeVaultStatesNonDestructive(canA, canB)]) {
    assert.equal((m.repeats || []).length, 0, 'cancelled repeat must stay removed');
    assert.ok((m.deletedRepeatIds || []).includes('r_walk'), 'deletedRepeatIds must record cancelled repeat');
  }

  // 3. editedAndProgress (5/8 + target: 10 -> 5/10, not done)
  const progA = {
    updatedAt: 200,
    days: { '2026-06-03': { goals: [{ id: 'g_water', t: 'Water', kind: 'count', count: 5, target: 8, done: false, progressUpdatedAt: 200, updatedAt: 200 }] } },
  };
  const editB = {
    updatedAt: 250,
    days: { '2026-06-03': { goals: [{ id: 'g_water', t: 'Water', kind: 'count', count: 2, target: 10, done: false, defUpdatedAt: 250, updatedAt: 250 }] } },
  };
  for (const m of [mergeStates(progA, editB), mergeStates(editB, progA), mergeVaultStatesNonDestructive(progA, editB)]) {
    const g = m.days['2026-06-03'].goals.find((x) => x.id === 'g_water');
    assert.equal(g.count, 5, 'must preserve newer progress 5');
    assert.equal(g.target, 10, 'must preserve newer target 10');
    assert.equal(g.done, false, '5/10 must not be marked done');
  }

  // 4. newDailyTwoDevices (8/8 done + 0/8 -> 8/8 done with (rid, dayKey) dedup)
  const devA = {
    updatedAt: 200,
    days: { '2026-06-04': { goals: [{ id: 'occ_r1_2026-06-04', rid: 'r1', dayKey: '2026-06-04', t: 'Read', kind: 'count', count: 8, target: 8, done: true, doneAt: 200, progressUpdatedAt: 200, updatedAt: 200 }] } },
  };
  const devB = {
    updatedAt: 150,
    days: { '2026-06-04': { goals: [{ id: 'rnd_b', rid: 'r1', dayKey: '2026-06-04', t: 'Read', kind: 'count', count: 0, target: 8, done: false, progressUpdatedAt: 100, updatedAt: 150 }] } },
  };
  for (const m of [mergeStates(devA, devB), mergeStates(devB, devA), mergeVaultStatesNonDestructive(devA, devB)]) {
    const goals = m.days['2026-06-04'].goals;
    assert.equal(goals.length, 1, 'same (rid, dayKey) must deduplicate to 1 goal');
    assert.equal(goals[0].count, 8);
    assert.equal(goals[0].target, 8);
    assert.equal(goals[0].done, true);
  }
});

/* ========================================================================== */
/* [6] P1-01: Privacy exclusions in sync vault & scrubbed export              */
/* ========================================================================== */
test('[6] P1-01: cycleEnabled:false excludes cycle/symptoms; private/isPrivate chats excluded; scrubbed export strips chat', () => {
  const state = {
    ...createDefaultLocalState(),
    consent: { sync: true, sensitiveSync: true },
    wellness: {
      cycleEnabled: false,
      periodStarts: ['2026-04-01', '2026-04-29'],
      symptoms: { '2026-05-01': ['cramps'] },
    },
    chatSessions: [
      { id: 'pub_1', title: 'Public Study' },
      { id: 'priv_1', title: 'Private Diary', private: true },
      { id: 'priv_2', title: 'Private Health', isPrivate: true },
      { id: 'eph_1', title: 'Temp', ephemeral: true },
    ],
    aiChat: [
      { id: 'm1', sessionId: 'pub_1', role: 'user', text: 'Plan my week' },
      { id: 'm2', sessionId: 'priv_1', role: 'user', text: 'Secret note 1' },
      { id: 'm3', sessionId: 'priv_2', role: 'assistant', text: 'Secret note 2' },
      { id: 'm4', sessionId: 'eph_1', role: 'user', text: 'Secret note 3' },
      { id: 'm5', sessionId: 'pub_1', role: 'user', text: 'Direct private', private: true },
      { id: 'm6', sessionId: 'pub_1', role: 'user', text: 'Direct isPrivate', isPrivate: true },
    ],
    chat: [
      { id: 'c1', sessionId: 'pub_1', text: 'Public chat' },
      { id: 'c2', sessionId: 'priv_1', text: 'Private chat msg' },
    ],
    aiMemories: [{ id: 'mem1', text: 'Likes morning tea' }],
  };

  // Even with stale sensitiveSync:true, cycleEnabled:false MUST exclude wellness.
  const payload = buildSafeSyncPayload(state, { sensitiveSync: true });
  assert.equal(payload.wellness, undefined, 'cycle/symptoms must be excluded when cycleEnabled is false');
  assert.deepEqual(payload.chatSessions.map((s) => s.id), ['pub_1']);
  assert.deepEqual(payload.aiChat.map((m) => m.id), ['m1']);
  assert.equal(payload.chat, undefined, 'legacy chat array is not in safe sync allowlist');

  // Confirm buildEncryptedVaultSnapshot also enforces cycleEnabled === true.
  const saiSrc = readText('public/js/sync-and-ai.js');
  assert.match(saiSrc, /includeSensitive\s*=\s*consent\?\.sensitiveSync\s*===\s*true\s*&&\s*state\?\.consent\?\.sensitiveSync\s*!==\s*false\s*&&\s*state\?\.wellness\?\.cycleEnabled\s*===\s*true/);

  // Scrubbed export strips chatSessions & chat (as well as aiChat & aiMemories) by default.
  const exp = buildScrubbedExport(state);
  assert.equal(exp.data.chatSessions, undefined, 'scrubbed export must strip chatSessions');
  assert.equal(exp.data.chat, undefined, 'scrubbed export must strip chat');
  assert.equal(exp.data.aiChat, undefined, 'scrubbed export must strip aiChat');
  assert.equal(exp.data.aiMemories, undefined, 'scrubbed export must strip aiMemories');
});

/* ========================================================================== */
/* [7] P0-06 + P1-07 + P1-08: Allergens, USDA FDC IDs, macro match, scaling   */
/* ========================================================================== */
test('[7] P0-06/P1-07/P1-08: R84 & 15 oat recipes excluded, 0 bad FDC IDs, <=0.5 kcal match, R01 scaleStepText', () => {
  const recipes = readJson('public/data/recipes-bilingual.json').recipes;
  const usda = readJson('public/data/usda-index.json');
  assert.equal(recipes.length, 530);

  // R84 excluded under tree_nuts
  const noNuts = filterRecipes(recipes, { allergensExclude: ['tree_nuts'] });
  assert.equal(noNuts.matched.some((m) => m.recipe.recipeId === 'R84'), false, 'R84 must be excluded under tree_nuts');
  const r84 = recipes.find((r) => r.recipeId === 'R84');
  assert.equal(checkAllergenSafety(r84, ['tree_nuts']).safe, false);

  // All 15 oat recipes excluded under oats in BOTH filterRecipes & buildSafeDietPlan
  const oatIds = ['R11', 'R12', 'R43', 'R81', 'R84', 'R89', 'R162', 'R200', 'R202', 'R254', 'R263', 'R332', 'R341', 'R410', 'R419'];
  const noOats = filterRecipes(recipes, { allergensExclude: ['oats'] });
  const noOatSet = new Set(noOats.matched.map((m) => m.recipe.recipeId));
  for (const id of oatIds) {
    assert.equal(noOatSet.has(id), false, `${id} must be excluded under oats in filterRecipes`);
  }
  const oatIdSet = new Set(oatIds);
  for (const goal of DIET_GOALS) {
    for (const mealsPerDay of [3, 4]) {
      const plan = buildSafeDietPlan({ goalId: goal.id, mealsPerDay, activity: 'mid', baseTdee: 1900, recipes, excludeAllergens: ['oats'] });
      for (const day of plan.days) {
        for (const slot of day.slots) {
          assert.equal(oatIdSet.has(slot.recipeId), false, `${slot.recipeId} leaked into oats-excluded diet plan (${goal.id})`);
        }
      }
      const nutPlan = buildSafeDietPlan({ goalId: goal.id, mealsPerDay, activity: 'mid', baseTdee: 1900, recipes, excludeAllergens: ['tree_nuts'] });
      for (const day of nutPlan.days) {
        for (const slot of day.slots) {
          assert.notEqual(slot.recipeId, 'R84', `R84 leaked into tree_nuts-excluded diet plan (${goal.id})`);
        }
      }
    }
  }

  // 0 wrong cheddar/honey/oats FDC IDs + macros match usda-index.json within 0.5 kcal
  const badFdcs = new Set([167964, 167546, 170685]);
  const colIdx = Object.fromEntries(usda.columns.map((c, i) => [c, i]));
  const byFdc = new Map(usda.rows.map((r) => [r[colIdx.fdcId], r]));
  let wrongFdcCount = 0;
  let maxKcalDiff = 0;
  for (const r of recipes) {
    let sumKcal = 0;
    for (const ing of r.ingredients) {
      if (badFdcs.has(ing.fdcId)) wrongFdcCount++;
      const row = byFdc.get(ing.fdcId);
      assert.ok(row, `FDC ${ing.fdcId} in ${r.recipeId} must exist in usda-index.json`);
      if (row[colIdx.kcal] != null) sumKcal += (row[colIdx.kcal] * ing.grams) / 100;
    }
    const diff = Math.abs(r.perServing.kcal * r.servings - sumKcal);
    if (diff > maxKcalDiff) maxKcalDiff = diff;
    assert.ok(diff <= 0.5, `${r.recipeId} kcal mismatch ${diff.toFixed(3)} > 0.5`);
  }
  assert.equal(wrongFdcCount, 0, '0 wrong cheddar/honey/oats FDC IDs allowed');
  assert.ok(maxKcalDiff <= 0.5);

  // scaleStepText on R01 at 1.2 servings (base 2 -> ratio 0.6) without altering cook minutes or temps
  const r01 = recipes.find((r) => r.recipeId === 'R01');
  const step0En = scaleStepText(r01.steps.en[0], r01, 1.2);
  assert.match(step0En, /\(72g\)/);
  assert.match(step0En, /\(4\.8g\)/);
  const step1En = scaleStepText(r01.steps.en[1], r01, 1.2);
  assert.match(step1En, /\(6g\)/);
  assert.match(step1En, /for 1 minute/);
  const tempCheck = scaleStepText('Bake 120g dough at 180°C (350°F) for 25 minutes and rest 10 min.', r01, 1.2);
  assert.equal(tempCheck, 'Bake 72g dough at 180°C (350°F) for 25 minutes and rest 10 min.');
});

/* ========================================================================== */
/* [8] P1-02 + P1-03: Strict CSV dates, dedup hash contract & hidden masking  */
/* ========================================================================== */
test('[8] P1-02/P1-03: parseFinanceCsv strict calendar dates, hashCsvText64 dedup contract & UI masking', () => {
  const badCsv = [
    'date,amount,currency,note',
    '2026-02-29,10,EGP,non-leap',
    '2026-02-30,10,EGP,feb-30',
    '31/02/2026,10,EGP,dmy-bad',
    '2026-13-01,10,EGP,month-13',
    'invalid,10,EGP,text-date',
    '2028-02-29,25.50,EGP,leap-ok',
  ].join('\n');

  const parsed = parseFinanceCsv(badCsv, { defaultCurrency: 'EGP', defaultDate: '2026-05-01' });
  assert.equal(parsed.rows.length, 1, 'only 2028-02-29 should be accepted');
  assert.equal(parsed.rows[0].date, '2028-02-29');
  assert.equal(parsed.skipped, 5);
  assert.equal(parsed.warnings.filter((w) => w.startsWith('invalid_date_row_')).length, 5);
  assert.equal(isValidStrictIsoDate(2026, 2, 29), false);
  assert.equal(isValidStrictIsoDate(2028, 2, 29), true);
  assert.equal(normalizeCsvDate('31/02/2026', '2026-05-01'), null);

  // hashCsvText64 / importedCsvKeys dedup contract
  const moneySrc = readText('public/js/ui-space-money.js');
  assert.match(moneySrc, /function\s+hashCsvText64\s*\(/, 'hashCsvText64 must be defined');
  assert.match(moneySrc, /moneyState\.importedCsvKeys/, 'importedCsvKeys must persist on moneyState');
  assert.match(moneySrc, /const\s+importKey\s*=\s*`csv:\$\{csvFileHash\}:\$\{rowIdx\}`/, 'row importKey must bind file hash + row index');
  assert.match(moneySrc, /if\s*\(\s*existingKeys\.has\(importKey\)\s*\)\s*\{\s*duplicates\+\+;\s*continue;/, 're-import of same CSV must skip duplicates');

  // Verify the hashCsvText64 function deterministically in VM (same hash for CRLF vs LF & BOM).
  const hStart = moneySrc.indexOf('function hashCsvText64(');
  const hEnd = moneySrc.indexOf('\nfunction normalizeCsvCategory', hStart);
  const hashFn = runInNewContext(`${moneySrc.slice(hStart, hEnd)}; hashCsvText64;`, { BigInt, String });
  const h1 = hashFn('date,amount\n2028-02-29,25');
  const h2 = hashFn('\uFEFFdate,amount\r\n2028-02-29,25\r\n');
  assert.equal(h1.length, 16);
  assert.equal(h1, h2, 'hashCsvText64 must normalize BOM & CRLF');

  // Masking of #mAmountIn, #mNoteIn, #mAmtPreview when settings.hideAmounts is true.
  assert.match(moneySrc, /id="mAmountIn"[^>]*value="\$\{hidden\s*\?\s*''\s*:\s*esc\(draftAmount\)\}"/, '#mAmountIn value must mask when hidden');
  assert.match(moneySrc, /id="mAmountIn"[^>]*\$\{hidden\s*\?\s*'disabled\s+aria-label=/, '#mAmountIn must be disabled when hidden');
  assert.match(moneySrc, /id="mNoteIn"[^>]*value="\$\{hidden\s*\?\s*''\s*:\s*esc\(draftNote\)\}"/, '#mNoteIn value must mask when hidden');
  assert.match(moneySrc, /id="mNoteIn"[^>]*\$\{hidden\s*\?\s*'disabled\s+aria-label=/, '#mNoteIn must be disabled when hidden');
  assert.match(moneySrc, /id="mAmtPreview"[^>]*\$\{hidden\s*\?\s*' hidden'\s*:\s*''\}/, '#mAmtPreview must be hidden when amounts hidden');
  assert.match(moneySrc, /if\s*\(\s*settings\.hideAmounts\s*\)\s*\{\s*el\.textContent\s*=\s*'';\s*el\.hidden\s*=\s*true;\s*return;\s*\}/, 'renderAmtPreview must clear & hide when masked');
  assert.match(moneySrc, /async function handleAdd\(\)\s*\{\s*if\s*\(\s*settings\.hideAmounts\s*\)\s*return;/, 'handleAdd must reject submissions while hidden');
});

/* ========================================================================== */
/* [9] P1-04 + P1-05 + P1-06: Composer, goal sheets, and 60-start cycle stats */
/* ========================================================================== */
test('[9] P1-04/P1-05/P1-06: Composer autoFill reset/90m/validation, goal sheet cancel/weekday skip, 60 period starts vs 24 stats', () => {
  // --- P1-04: mountUnifiedComposer behavioral test via lightweight DOM shim ---
  const els = new Map();
  const getOrMake = (id, tag = 'input') => {
    if (!els.has(id)) els.set(id, makeMiniEl(tag, id));
    return els.get(id);
  };
  const titleEl = getOrMake('ucTitle', 'input');
  const hoursEl = getOrMake('ucHours', 'input'); hoursEl.value = '0';
  const minsEl = getOrMake('ucMins', 'input'); minsEl.value = '30';
  const timeSumEl = getOrMake('ucTimeSummary', 'div');
  const countValEl = getOrMake('ucCountVal', 'input'); countValEl.value = '10';
  const countUnitEl = getOrMake('ucCountUnit', 'input');
  const countErrEl = getOrMake('ucCountErr', 'div');
  const prevEl = getOrMake('ucPrev', 'div');
  const submitBtn = getOrMake('ucSubmit', 'button');
  const kindBtns = ['check', 'time', 'count'].map((k) => {
    const b = makeMiniEl('button');
    b.dataset.ucKind = k;
    return b;
  });
  const host = makeMiniEl('div');
  const rootEl = getOrMake('ucRoot', 'div');
  rootEl.querySelectorAll = (sel) => (sel === '[data-uc-kind]' ? kindBtns : []);
  host.querySelector = (sel) => (sel.startsWith('#') ? els.get(sel.slice(1)) || null : null);
  host.querySelectorAll = (sel) => (sel === '[data-uc-kind]' ? kindBtns : []);

  const submitted = [];
  mountUnifiedComposer(host, { idPrefix: 'uc', submitBtnId: 'ucSubmit', lang: 'en', esc: (s) => String(s ?? ''), onSubmit: (p) => submitted.push(p) });

  // Auto-fill count -> clear -> plain title resets back to check!
  titleEl.value = 'Read 25 pages';
  titleEl.dispatchEvent('input');
  assert.equal(kindBtns.find((b) => b.dataset.ucKind === 'count').getAttribute('aria-pressed'), 'true');
  assert.equal(countValEl.value, '25');
  titleEl.value = 'Call mom';
  titleEl.dispatchEvent('input');
  assert.equal(kindBtns.find((b) => b.dataset.ucKind === 'check').getAttribute('aria-pressed'), 'true', 'autoFilledKind/Count must reset to check');
  assert.equal(countValEl.value, '10');

  // Switch to time, enter 90m -> change normalizes to 1h 30m.
  kindBtns.find((b) => b.dataset.ucKind === 'time').click();
  hoursEl.value = '0';
  minsEl.value = '90';
  minsEl.dispatchEvent('change');
  assert.equal(hoursEl.value, '1');
  assert.equal(minsEl.value, '30');
  assert.match(timeSumEl.textContent, /1h 30m/);

  // 0h 0m blocks submit.
  hoursEl.value = '0';
  minsEl.value = '0';
  minsEl.dispatchEvent('input');
  assert.equal(submitBtn.disabled, true, '0m must disable submit');
  submitBtn.click();
  assert.equal(submitted.length, 0);

  // Negative count blocks submit.
  kindBtns.find((b) => b.dataset.ucKind === 'count').click();
  countValEl.value = '-5';
  countValEl.dispatchEvent('input');
  assert.equal(submitBtn.disabled, true, 'negative count must disable submit');
  assert.equal(countErrEl.hidden, false);
  submitBtn.click();
  assert.equal(submitted.length, 0);

  // Valid count submits cleanly.
  countValEl.value = '12';
  countValEl.dispatchEvent('input');
  assert.equal(submitBtn.disabled, false);
  submitBtn.click();
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].target, 12);

  // --- P1-05: ui-goal-sheets.js removes habitRules on cancel recurrence & skips Friday goal for Saturday-only ---
  const gsSrc = readText('public/js/ui-goal-sheets.js');
  assert.match(gsSrc, /const\s+dueToday\s*=\s*!isWeekdays\s*\|\|\s*payload\.recurrence\.days\.includes\(todayDow\)/, 'must gate goal creation on weekday match');
  assert.match(gsSrc, /_appCtx\.S\.habitRules\s*=\s*rules\.filter\(/, 'must remove matching habitRules when cancelling recurrence');
  assert.match(gsSrc, /delRules\.push\(rm\.id\)/, 'must record deletedHabitRuleIds tombstone');
  assert.match(gsSrc, /tombLog\.push\(\{\s*entity:\s*'habit',\s*id:\s*rm\.id/, 'must push habit tombstoneLog entry');

  // Behavioral check of cancel-recurrence & Saturday-only rule on Friday 2026-01-02 (UTC day 5).
  const S = {
    created: '2026-01-02',
    settings: { weekStart: 6 },
    days: {
      '2026-01-02': {
        goals: [{ id: 'g1', t: 'Arabic Class', cat: 'study', kind: 'check', target: 1, unit: '', time: 'morning', rep: true, rid: 'r1', ruleId: 'hr1', note: '', updatedAt: 10 }],
      },
    },
    repeats: [{ id: 'r1', t: 'Arabic Class' }],
    habitRules: [{ id: 'hr1', title: 'Arabic Class', t: 'Arabic Class', recurrence: { type: 'weekdays', days: [6] } }],
    deletedGoalIds: [],
    deletedRepeatIds: [],
    deletedHabitRuleIds: [],
    tombstoneLog: [],
  };
  const sheetEls = new Map();
  const sGet = (id) => {
    if (!sheetEls.has(id)) sheetEls.set(id, makeMiniEl('div', id));
    return sheetEls.get(id);
  };
  // Pre-create controls expected by openGoalMenu.
  for (const id of ['gRep', 'gSave', 'gTomorrow', 'gFocus', 'gDel', 'gTitle', 'gCat', 'gKind', 'gTarget', 'gUnit', 'gTime', 'gAtTime', 'gNote', 'gKindH']) {
    sGet(id);
  }
  sGet('gTitle').value = 'Arabic Class';
  sGet('gCat').value = 'study';
  sGet('gKind').value = 'check';
  sGet('gTarget').value = '1';
  sGet('gTime').value = 'morning';
  sGet('gRep').setAttribute('aria-checked', 'false');

  const ctrl = createGoalSheetsController({
    S,
    getDay: (k, create) => (S.days[k] || (create ? (S.days[k] = { goals: [] }) : null)),
    newGoalFrom: (tpl, fromRep) => ({ id: 'g_new', ...tpl, rep: Boolean(fromRep || tpl.rep) }),
    uid: () => 'u1',
    tKey: () => '2026-01-02',
    save: () => {}, renderRing: () => {}, renderGoals: () => {}, renderSuggestions: () => {},
    renderMsg: () => {}, renderFinish: () => {}, renderHero: () => {}, renderEnergy: () => {},
    setSheetBody: () => {}, daySheetHTML: () => '',
    $: (sel) => (sel.startsWith('#') ? sGet(sel.slice(1)) : null),
    $$: () => [],
    goalListHTML: () => '', ui: { tab: 'today' }, renderTab: () => {},
    dayStats: () => ({ n: 0, done: 0 }), showerFx: () => {}, toast: () => {},
    L: () => 'en', checkBadges: () => {}, ico: () => '', esc: (s) => String(s ?? ''),
    tr: (k) => k, catIcon: () => '', catName: (c) => c, titleKey: (g) => g.t,
    openSheet: () => {}, closeSheet: () => {}, sparkFx: () => {}, markDone: () => {},
    getAppointments: () => [], upsertAppointment: () => {}, saveNow: () => {},
    removeAppointment: () => {}, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)),
  });

  ctrl.openGoalMenu('2026-01-02', 'g1');
  sGet('gRep').setAttribute('aria-checked', 'false');
  sGet('gSave').click();
  assert.equal(S.repeats.length, 0, 'repeat must be removed on cancel');
  assert.equal(S.habitRules.length, 0, 'habitRules entry must be removed on cancel');
  assert.ok(S.deletedRepeatIds.includes('r1'));
  assert.ok(S.deletedHabitRuleIds.includes('hr1'));
  assert.equal(S.days['2026-01-02'].goals[0].rep, false);
  assert.equal(S.days['2026-01-02'].goals[0].ruleId, null);

  // Verify openAddSheet skips creating Friday goal for Saturday-only rule via exact handler check.
  const startAdd = gsSrc.indexOf('onSubmit: payload => {');
  const endAdd = gsSrc.indexOf("  $('#libTabs').onclick", startAdd);
  assert.ok(startAdd > 0 && endAdd > startAdd);
  const blockEnd = gsSrc.lastIndexOf('});', endAdd);
  const addCalls = [];
  const addCtx = {
    k: '2026-01-02', // Friday (UTC day 5)
    isAr: false,
    _appCtx: { S: { settings: { weekStart: 6 }, habitRules: [], repeats: [], days: {} } },
    addGoalTo: (...args) => addCalls.push(args),
    addDays: (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10),
    uid: () => 'sat1',
    closeSheet: () => {},
    afterChange: () => {},
    toast: () => {},
  };
  const onSubmitFn = runInNewContext(`({ ${gsSrc.slice(startAdd, blockEnd)} }).onSubmit`, addCtx);
  onSubmitFn({ title: 'Saturday Hike', cat: 'health', kind: 'check', target: 1, unit: '', recurrence: { type: 'weekdays', days: [6] } });
  assert.equal(addCtx._appCtx.S.habitRules.length, 1, 'Saturday-only habit rule must be created');
  assert.equal(addCtx._appCtx.S.habitRules[0].startDate, '2026-01-02');
  assert.equal(addCalls.length, 0, 'must NOT create a Friday goal for Saturday-only rule');

  // --- P1-06: logPeriodStart retains 60 starts while computeCycleStats bounds eligibleStarts to 24 ---
  let w = { cycleEnabled: true, cycleLength: 28, periodLength: 5, periodStarts: [] };
  const baseMs = Date.parse('2021-01-01T12:00:00Z');
  for (let i = 0; i < 60; i++) {
    const dk = new Date(baseMs + i * 28 * 86_400_000).toISOString().slice(0, 10);
    w = logPeriodStart(w, dk);
  }
  assert.equal(w.periodStarts.length, 60, 'logPeriodStart must retain all 60 distinct starts');
  const stats = computeCycleStats(w, '2030-01-01');
  assert.equal(stats.eligibleStarts.length, 24, 'computeCycleStats must bound eligibleStarts to 24');
  assert.equal(stats.allIntervals.length, 23);
  assert.equal(stats.eligibleStarts[0], w.periodStarts[36], 'eligibleStarts must take the most recent 24');
});

/* ========================================================================== */
/* [10] P1-09: Garment color extraction >=280/288 + pure bg hijab undetected  */
/* ========================================================================== */
test('[10] P1-09: extractDominantGarmentColors passes >=280/288 synthetic matrix (incl. w=0.7, offset=-0.12) and leaves hijab undetected on pure bg', () => {
  const bgs = [
    [248, 248, 248], // studio white
    [232, 224, 210], // warm cream
    [214, 218, 224], // cool light gray
    [186, 178, 168], // taupe wall
  ];
  const garments = [
    { name: 'black', rgb: [22, 22, 26], expect: new Set(['black', 'charcoal', 'dark']) },
    { name: 'navy', rgb: [24, 38, 78], expect: new Set(['navy', 'blue', 'indigo', 'charcoal']) },
    { name: 'burgundy', rgb: [122, 28, 46], expect: new Set(['burgundy', 'maroon', 'red', 'wine', 'rose', 'plum']) },
    { name: 'olive', rgb: [92, 102, 56], expect: new Set(['olive', 'green', 'sage', 'khaki', 'brown']) },
    { name: 'emerald', rgb: [26, 112, 82], expect: new Set(['emerald', 'green', 'teal', 'forest']) },
    { name: 'pink', rgb: [204, 118, 138], expect: new Set(['blush', 'pink', 'rose', 'mauve', 'coral']) },
  ];
  const widths = [0.35, 0.5, 0.7];
  const offsets = [-0.12, -0.04, 0, 0.08];
  // 4 * 6 * 3 * 4 = 288 cases
  const W = 80;
  const H = 120;
  let total = 0;
  let passed = 0;
  let sawWideOffCenter = false;
  const failures = [];

  for (const bg of bgs) {
    for (const g of garments) {
      for (const wf of widths) {
        for (const off of offsets) {
          total++;
          const buf = new Uint8ClampedArray(W * H * 4);
          const x0 = Math.max(0, Math.round(W * (0.5 + off - wf / 2)));
          const x1 = Math.min(W - 1, Math.round(W * (0.5 + off + wf / 2)));
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const inside = y >= Math.round(H * 0.24) && y <= Math.round(H * 0.60) && x >= x0 && x <= x1;
              const rgb = inside ? g.rgb : bg;
              const i = (y * W + x) * 4;
              buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2]; buf[i + 3] = 255;
            }
          }
          const res = extractDominantGarmentColors(buf, W, H, { channels: 4 });
          const top = res?.swatches?.find((s) => s.part === 'top');
          const ok = Boolean(res?.ok && top?.detected && top.hex && (
            g.expect.has(String(top.paletteKey || '').toLowerCase()) ||
            g.expect.has(String(top.family || '').toLowerCase()) ||
            g.expect.has(String(top.colorKey || '').toLowerCase())
          ));
          if (wf === 0.7 && off === -0.12 && ok) sawWideOffCenter = true;
          if (ok) passed++;
          else if (failures.length < 6) {
            failures.push({ g: g.name, bg, wf, off, got: top ? { detected: top.detected, hex: top.hex, pal: top.paletteKey, fam: top.family } : null });
          }
        }
      }
    }
  }
  assert.equal(total, 288);
  assert.equal(sawWideOffCenter, true, 'must pass wide off-center garment (w=0.7, offset=-0.12)');
  assert.ok(passed >= 280, `expected >= 280/288, got ${passed}/288. Sample failures: ${JSON.stringify(failures)}`);

  // Pure background band for hijab (only a top-free skirt in bottom band so extract returns ok:true, hijab empty!)
  const buf2 = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const inBottom = y >= Math.round(H * 0.65) && y <= Math.round(H * 0.88) && x >= 24 && x <= 56;
      const rgb = inBottom ? [30, 46, 86] : [248, 248, 248];
      const i = (y * W + x) * 4;
      buf2[i] = rgb[0]; buf2[i + 1] = rgb[1]; buf2[i + 2] = rgb[2]; buf2[i + 3] = 255;
    }
  }
  const exPure = extractDominantGarmentColors(buf2, W, H, { channels: 4 });
  assert.equal(exPure.ok, true);
  const hijab = exPure.swatches.find((s) => s.part === 'hijab');
  assert.equal(hijab.detected, false, 'pure background hijab must have detected === false');
  assert.equal(hijab.hex, null, 'pure background hijab must have hex === null');

  const uiBands = extractGarmentBandsFromPixels(buf2, W, H);
  assert.equal(uiBands.ok, true);
  const uiHijab = uiBands.bands.find((b) => b.cat === 'hijab');
  assert.equal(uiHijab.detected, false);
  assert.equal(uiHijab.hex, null);
});

/* ========================================================================== */
/* [11] P1-10: 200 travel programs text-vs-minutes & IN-DELP1 opening hours   */
/* ========================================================================== */
test('[11] P1-10: 0 text-vs-minute discrepancies across 200 travel programs & 0 IN-DELP1 opening-hour mismatches', () => {
  const toMin = (hhmm) => {
    const [h, m] = String(hhmm).split(':').map(Number);
    return h * 60 + m;
  };
  let programCount = 0;
  let stopCount = 0;
  let textMinMismatch = 0;
  let timeRangeMismatch = 0;
  let activitySumMismatch = 0;
  let delp1Checked = 0;
  let delp1Mismatch = 0;

  for (const cc of ['EG', 'DZ', 'IN', 'BD']) {
    const data = readJson(`public/data/travel-${cc}.json`);
    for (const trip of data.trips) {
      programCount++;
      for (const day of (trip.schedule || [])) {
        let durSum = 0;
        for (const st of (day.stopSchedule || [])) {
          stopCount++;
          durSum += st.durationMin;
          const sMin = toMin(st.start);
          const eMin = toMin(st.end);
          if (sMin !== st.startMin || eMin !== st.endMin || (eMin - sMin) !== st.durationMin) {
            timeRangeMismatch++;
          }
          const mEn = st.transitNoteEn?.match(/~(\d+)\s*min/);
          if (mEn && Number(mEn[1]) !== st.transitMinutes) textMinMismatch++;
          const mAr = st.transitNoteAr?.match(/~(\d+)\s*د/);
          if (mAr && Number(mAr[1]) !== st.transitMinutes) textMinMismatch++;
          if (st.stopId === 'IN-DELP1') {
            delp1Checked++;
            const place = data.places['IN-DELP1'];
            const openStart = toMin(place.openingWindow.start);
            const openEnd = toMin(place.openingWindow.end);
            if (st.startMin < openStart || st.endMin > openEnd) delp1Mismatch++;
          }
        }
        if (day.activityMinutesOnly !== undefined && day.activityMinutesOnly !== durSum) {
          activitySumMismatch++;
        }
      }
    }
  }
  assert.equal(programCount, 200);
  assert.ok(stopCount > 1000);
  assert.equal(textMinMismatch, 0);
  assert.equal(timeRangeMismatch, 0);
  assert.equal(activitySumMismatch, 0);
  assert.ok(delp1Checked > 0, 'must check at least one IN-DELP1 stop');
  assert.equal(delp1Mismatch, 0, 'all IN-DELP1 visits must fit within 09:30–16:30 openingWindow');

  // Also verify all travel-pack.json IN-DELP1 stops fit inside travel-IN.json openingWindow (09:30–16:30).
  const pack = readJson('public/data/travel-pack.json');
  const inPlace = readJson('public/data/travel-IN.json').places['IN-DELP1'];
  assert.equal(inPlace.openingWindow.start, '09:30');
  assert.equal(inPlace.openingWindow.end, '16:30');
  for (const trip of (pack.trips || []).filter((t) => t.country === 'IN')) {
    for (const day of (trip.schedule || [])) {
      for (const st of (day.stopSchedule || [])) {
        if (st.stopId === 'IN-DELP1') {
          assert.ok(st.startMin >= toMin('09:30') && st.endMin <= toMin('16:30'), `travel-pack IN-DELP1 out of window: ${trip.id} ${st.timeRange}`);
        }
      }
    }
  }
});

/* ========================================================================== */
/* [12] P1-11: 0 duplicate choices across 12,000 game questions (AR & EN)     */
/* ========================================================================== */
test('[12] P1-11: 0 duplicate choices across all 12,000 questions in all 6 game banks (AR & EN)', () => {
  const banks = fs.readdirSync(path.join(PUB, 'data/games')).filter((f) => f.endsWith('.json')).sort();
  assert.equal(banks.length, 6);
  let totalQ = 0;
  let dupAr = 0;
  let dupEn = 0;
  let badAns = 0;

  for (const name of banks) {
    const bank = readJson(`public/data/games/${name}`);
    assert.equal(bank.items.length, 2000, `${name} should contain 2,000 items`);
    for (const row of bank.items) {
      totalQ++;
      const oAr = row[3].map((s) => String(s).trim().toLowerCase());
      const oEn = row[4].map((s) => String(s).trim().toLowerCase());
      const ans = Number(row[5]);
      if (new Set(oAr).size !== oAr.length) dupAr++;
      if (new Set(oEn).size !== oEn.length) dupEn++;
      if (!Number.isInteger(ans) || ans < 0 || ans >= oAr.length || ans >= oEn.length) badAns++;
    }
  }
  assert.equal(totalQ, 12000);
  assert.equal(dupAr, 0);
  assert.equal(dupEn, 0);
  assert.equal(badAns, 0);
});

/* ========================================================================== */
/* [13] P1-12: 20 short study sources packed inside <=12 chunks               */
/* ========================================================================== */
test('[13] P1-12: All 20 short study sources survive inside <=12 chunks in clipStudySourcesForCloud', () => {
  const sources = Array.from({ length: 20 }, (_, i) => ({
    id: `src_${i + 1}`,
    kind: 'text',
    title: `Chapter ${i + 1}`,
    text: `Unique fact marker FACT_${String(i + 1).padStart(2, '0')} for study pack.`,
  }));
  const clipped = clipStudySourcesForCloud(sources);
  assert.ok(clipped.sources.length <= 12, `expected <= 12 chunks, got ${clipped.sources.length}`);
  assert.equal(clipped.sourceCountTotal, 20);
  assert.equal(clipped.sourcesIncludedCount, 20);
  assert.equal(clipped.clippedCount, 0);
  assert.equal(clipped.clippedTextCount, 0);

  const combined = clipped.sources.map((s) => s.text).join('\n');
  for (let i = 1; i <= 20; i++) {
    const marker = `FACT_${String(i).padStart(2, '0')}`;
    assert.ok(combined.includes(marker), `packed chunks must contain ${marker}`);
  }
});

/* ========================================================================== */
/* [14] P1-13: runDueNudges drains 250 simultaneous 12:00 reminders cleanly   */
/* ========================================================================== */
test('[14] P1-13: runDueNudges drains 250/250 simultaneous 12:00 reminders across ticks (0 missed, 0 duplicates)', async () => {
  const sqlite = createMigratedSqlite();
  const db = createAsyncD1(sqlite);
  const env = { DB: db, TELEGRAM_BOT_TOKEN: 'fake-bot-token-for-unit-test' };

  const ins = sqlite.prepare(
    `INSERT INTO push_subscriptions
       (id, sync_id_hash, channel, telegram_chat_id, tz, lang, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at)
     VALUES (?, ?, 'telegram', ?, 'UTC', 'en', '[]', 0, '23:00', '07:00', ?)`
  );
  for (let i = 0; i < 250; i++) {
    const subId = `sub_${String(i).padStart(3, '0')}`;
    const hash = `hash_${String(i).padStart(3, '0')}`;
    const chatId = String(1000000 + i);
    ins.run(subId, hash, chatId, 1000 + i);
    await syncRemindersQueueForUser(
      db,
      hash,
      [{ id: 'rem_noon', time: '12:00', enabled: true, title: 'Hydrate' }],
      1000 + i,
    );
  }

  const deliveredChats = [];
  const fetchImpl = async (_url, init) => {
    const body = JSON.parse(String(init?.body || '{}'));
    deliveredChats.push(body.chat_id);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  const tickTime = new Date('2026-06-10T12:00:00Z');
  let ticks = 0;
  let totalSent = 0;
  while (ticks < 12) {
    ticks++;
    const r = await runDueNudges(env, { now: tickTime, fetchImpl, graceWindowMin: 15, maxSubrequests: 40 });
    totalSent += r.sent;
    if (!r.subrequestCapHit && !r.pending) break;
  }

  assert.equal(totalSent, 250, `expected 250 sent across ticks, got ${totalSent}`);
  assert.equal(deliveredChats.length, 250);
  assert.equal(new Set(deliveredChats).size, 250, '0 duplicate deliveries allowed');
  const pending = sqlite.prepare(`SELECT COUNT(*) AS n FROM push_due_outbox WHERE status = 'pending'`).get();
  assert.equal(Number(pending.n), 0, 'all outbox entries must be drained');
  const extraTick = await runDueNudges(env, { now: tickTime, fetchImpl, graceWindowMin: 15, maxSubrequests: 40 });
  assert.equal(extraTick.sent, 0, 'subsequent tick must send 0 duplicates');
});

/* ========================================================================== */
/* [15] P1-15 + OTA + Admin + WCAG                                            */
/* ========================================================================== */
test('[15] P1-15/OTA/Admin/WCAG: sw.js covers all public/data/*.json, OTA CRLF==LF SHA-256, admin excludes is_online=0, ARIA & WCAG', async () => {
  // 1. sw.js publicPack || gameBank matches ALL public/data/**/*.json files
  const swSrc = readText('public/sw.js');
  const ppLit = swSrc.match(/const publicPack = (\/.*\/)\.test\(relative\);/)?.[1];
  const gbLit = swSrc.match(/const gameBank = (\/.*\/)\.test\(relative\);/)?.[1];
  assert.ok(ppLit && gbLit, 'sw.js must define publicPack and gameBank regexes');
  const publicPack = new RegExp(ppLit.slice(1, -1));
  const gameBank = new RegExp(gbLit.slice(1, -1));
  const allDataJson = listFilesRecursive(path.join(PUB, 'data'))
    .filter((rel) => rel.endsWith('.json'))
    .map((rel) => `data/${rel}`);
  assert.ok(allDataJson.includes('data/faith-bukhari-muslim.json'));
  assert.ok(allDataJson.includes('data/faith-duas-authentic.json'));
  const missed = allDataJson.filter((rel) => !publicPack.test(rel) && !gameBank.test(rel));
  assert.deepEqual(missed, [], `sw.js must cache all public/data/**/*.json; missed: ${missed.join(', ')}`);

  // 2. buildZipBuffer produces identical SHA-256 for CRLF vs LF text inputs
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bd-ota-eol-'));
  try {
    const dirLf = path.join(tmpRoot, 'lf');
    const dirCrLf = path.join(tmpRoot, 'crlf');
    fs.mkdirSync(dirLf, { recursive: true });
    fs.mkdirSync(dirCrLf, { recursive: true });
    const samples = {
      'index.html': '<!doctype html>\n<html>\n<body>BloomDay</body>\n</html>\n',
      'app.js': 'export const ok = true;\nconsole.log(ok);\n',
      'styles.css': 'body {\n  color: #3D6E41;\n}\n',
      'manifest.json': '{\n  "name": "BloomDay"\n}\n',
    };
    const lfEntries = [];
    const crlfEntries = [];
    for (const [rel, content] of Object.entries(samples)) {
      const fLf = path.join(dirLf, rel);
      const fCrlf = path.join(dirCrLf, rel);
      fs.writeFileSync(fLf, content, 'utf8');
      fs.writeFileSync(fCrlf, content.replace(/\n/g, '\r\n'), 'utf8');
      lfEntries.push({ full: fLf, rel });
      crlfEntries.push({ full: fCrlf, rel });
    }
    const shaLf = crypto.createHash('sha256').update(buildZipBuffer(lfEntries)).digest('hex');
    const shaCrlf = crypto.createHash('sha256').update(buildZipBuffer(crlfEntries)).digest('hex');
    assert.equal(shaLf, shaCrlf, 'OTA zip SHA-256 must match for CRLF vs LF inputs');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  // 3. developerOverview excludes is_online = 0 from onlineNow even when last_active_at is fresh
  const sqlite = createMigratedSqlite();
  const db = createAsyncD1(sqlite);
  const now = Date.now();
  sqlite.prepare(
    `INSERT INTO developer_telemetry (sync_id_hash, short_id, display_name, country_code, section_seconds_json, last_active_at, is_online, platform, app_version, lang, updated_at)
     VALUES (?, ?, ?, 'EG', '{"study":120}', ?, ?, 'web', '12.4.0', 'ar', ?)`
  ).run('h_on', 'ON1', 'Active', now, 1, now);
  sqlite.prepare(
    `INSERT INTO developer_telemetry (sync_id_hash, short_id, display_name, country_code, section_seconds_json, last_active_at, is_online, platform, app_version, lang, updated_at)
     VALUES (?, ?, ?, 'EG', '{"study":60}', ?, ?, 'web', '12.4.0', 'en', ?)`
  ).run('h_off', 'OFF1', 'Offline', now, 0, now);
  const adminReq = new Request('https://bloomday.test/api/developer/overview', {
    headers: { 'x-admin-token': 'unit-admin-tok' },
  });
  const adminRes = await developerOverview(adminReq, { DB: db, BLOOMDAY_ADMIN_TOKEN: 'unit-admin-tok' });
  assert.equal(adminRes.status, 200);
  const overview = await adminRes.json();
  assert.equal(overview.totalUsers, 2);
  assert.equal(overview.onlineNow, 1, 'is_online=0 must be excluded from onlineNow');
  assert.equal(overview.users.find((u) => u.shortId === 'ON1').onlineNow, true);
  assert.equal(overview.users.find((u) => u.shortId === 'OFF1').onlineNow, false);

  // 4. 0 role="tab" with aria-pressed in Study / Style / Play
  for (const rel of ['public/js/ui-study-studio.js', 'public/js/ui-space-style.js', 'public/js/ui-space-play.js']) {
    const src = readText(rel);
    const offending = src.split('\n').filter((l) => /role="tab"/.test(l) && /aria-pressed/.test(l));
    assert.equal(offending.length, 0, `${rel} must have 0 role="tab" elements with aria-pressed`);
  }

  // 5. #mMonthIn has aria-label
  const moneySrc = readText('public/js/ui-space-money.js');
  assert.match(moneySrc, /id="mMonthIn"[^>]*aria-label="/, '#mMonthIn must have aria-label');

  // 6. WCAG contrast hexes present & meet AA >= 4.5:1 on their actual backgrounds
  const cssSrc = readText('public/css/styles.css');
  const achSrc = readText('public/js/ui-achievements.js');
  const playSrc = readText('public/js/ui-space-play.js');
  assert.ok(moneySrc.includes('#3D6E41'));
  assert.ok(cssSrc.includes('#8A3F57'));
  assert.ok(achSrc.includes('#6A3C12'));
  assert.ok(achSrc.includes('#664202'));
  assert.ok(playSrc.includes('#4A1C2C'));
  assert.ok(contrastRatio('#3D6E41', '#FFFFFF') >= 4.5, '#3D6E41 vs #FFFFFF');
  assert.ok(contrastRatio('#8A3F57', '#FFF9FA') >= 4.5, '#8A3F57 vs #FFF9FA');
  assert.ok(contrastRatio('#6A3C12', '#F5ECE4') >= 4.5, '#6A3C12 vs bronze tinted bg');
  assert.ok(contrastRatio('#664202', '#F5EED8') >= 4.5, '#664202 vs gold tinted bg');
  assert.ok(contrastRatio('#4A1C2C', '#F2B8C6') >= 4.5, '#4A1C2C vs blush accent bg');
});
