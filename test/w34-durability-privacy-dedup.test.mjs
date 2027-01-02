import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  saveLocalState,
  saveLocalStateDurable,
  sendDeveloperHeartbeat,
  readLocalDeleteReceipt,
} from '../public/js/sync-and-ai.js';
import { openPrivacyRemindersSheet } from '../public/js/ui-privacy-reminders.js';

function createMockIndexedDB(behavior) {
  return {
    open() {
      const req = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const db = {
          objectStoreNames: { contains: () => true },
          createObjectStore: () => {},
          close: () => {},
          transaction() {
            const tx = {
              oncomplete: null,
              onerror: null,
              objectStore() {
                return {
                  put() {
                    behavior(tx);
                  },
                  get() {
                    const q = { result: null, onsuccess: null, onerror: null };
                    queueMicrotask(() => q.onsuccess?.());
                    return q;
                  },
                  delete() {},
                  clear() {},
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

function withWindowMocks({ lsThrows = false, idbBehavior = null } = {}, fn) {
  const store = new Map();
  const prevWindow = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => {
        if (lsThrows && !String(k).includes('delete_receipt')) {
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        store.set(k, String(v));
      },
      removeItem: (k) => { store.delete(k); },
    },
    ...(idbBehavior ? { indexedDB: createMockIndexedDB(idbBehavior) } : {}),
  };
  return Promise.resolve()
    .then(() => fn(store))
    .finally(() => {
      if (prevWindow === undefined) delete globalThis.window;
      else globalThis.window = prevWindow;
    });
}

test('W34: saveLocalState never claims ok:true on unawaited IDB fallback when LS fails', async () => {
  await withWindowMocks({
    lsThrows: true,
    idbBehavior: (tx) => queueMicrotask(() => tx.onerror?.()),
  }, async () => {
    const syncRes = saveLocalState({ hello: 'world' });
    assert.equal(syncRes, false);
    const durableRes = await saveLocalStateDurable({ hello: 'world' });
    assert.equal(durableRes, false);
  });
});

test('W34: saveLocalStateDurable awaits IDB success and returns true when LS throws', async () => {
  await withWindowMocks({
    lsThrows: true,
    idbBehavior: (tx) => queueMicrotask(() => tx.oncomplete?.()),
  }, async () => {
    assert.equal(saveLocalState({ saved: 1 }), false);
    assert.equal(await saveLocalStateDurable({ saved: 1 }), true);
  });
});

test('W34: delayed IDB write cannot clear a newer local delete receipt', async () => {
  let resolvePut = null;
  await withWindowMocks({
    lsThrows: true,
    idbBehavior: (tx) => {
      resolvePut = () => tx.oncomplete?.();
    },
  }, async (store) => {
    const receiptKey = [...store.keys()].find((k) => k.includes('receipt')) || 'bloomday.v2.delete_receipt';
    store.set(receiptKey, JSON.stringify({ scope: 'local', blockResurrection: true, ts: 100 }));
    const ok = saveLocalState({ x: 1 });
    assert.equal(ok, false);
    // Simulate a newer delete arriving while idbPut is in flight
    store.set(receiptKey, JSON.stringify({ scope: 'local', blockResurrection: true, ts: 200 }));
    resolvePut?.();
    await new Promise((r) => setTimeout(r, 25));
    const after = readLocalDeleteReceipt();
    assert.equal(after.blockResurrection, true);
    assert.equal(after.ts, 200);
  });
});

test('W34: sendDeveloperHeartbeat enforces strict telemetry opt-in', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return Response.json({ ok: true });
  };
  const base = { syncId: 'BD-TEST-ONLY-0001', localOnly: false };
  assert.equal((await sendDeveloperHeartbeat(base, '', { fetchImpl })).blocked, true);
  assert.equal((await sendDeveloperHeartbeat(base, '', { fetchImpl, consent: { sync: true } })).blocked, true);
  assert.equal((await sendDeveloperHeartbeat(base, '', { fetchImpl, consent: { sync: true, telemetry: false } })).blocked, true);
  assert.equal(calls, 0);
  assert.equal((await sendDeveloperHeartbeat(base, '', { fetchImpl, consent: { telemetry: true } })).ok, true);
  assert.equal(calls, 1);
});

test('W34: app.js + ui-privacy-reminders.js enforce opt-in telemetry, 5-min heartbeat & rid dedup', () => {
  assert.equal(typeof openPrivacyRemindersSheet, 'function');
  const src = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const prSrc = readFileSync(new URL('../public/js/ui-privacy-reminders.js', import.meta.url), 'utf8');
  assert.match(src, /S\.consent\?\.telemetry\s*===\s*true/);
  assert.doesNotMatch(src, /S\.consent\?\.telemetry\s*!==\s*false/);
  assert.match(src, /setInterval\([^;]*heartbeat\(\)[^,]*,\s*(?:300_?000|5\s*\*\s*60\s*\*\s*1000)\s*\)/);
  assert.match(prSrc, /id="consent_telemetry"|'consent_telemetry'/);
  assert.match(prSrc, /querySelector\('#consent_telemetry'\)/);
  assert.match(prSrc, /S\.consent\.telemetry\s*=\s*S\.consent\.telemetry\s*===\s*false/);
  assert.match(src, /tomorrow\.goals\.some\(\s*\(?g\)?\s*=>\s*g\.rid\s*===\s*r\.g\.rid\s*\)/);
});
