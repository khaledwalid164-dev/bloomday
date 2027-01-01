import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import worker, { runDueNudges } from '../worker/src/index.mjs';
import { buildLocalAiFallback, hashSyncId } from '../worker/src/classifier.mjs';
import { generateVapidKeyPair } from '../worker/src/webpush.mjs';
import { mergeVaultStatesNonDestructive as merge } from '../public/js/sync-merge.js';

const now = new Date('2026-12-30T12:05:00Z');
function fixture(t, count = 0) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const dir = new URL('../worker/migrations/', import.meta.url);
  for (const file of readdirSync(dir).filter(f => f.endsWith('.sql')).sort())
    db.exec(readFileSync(new URL(file, dir), 'utf8'));
  let writes = 0;
  function prepare(sql, args = []) {
    return {
      bind: (...values) => prepare(sql, values),
      first: async () => db.prepare(sql).get(...args),
      all: async () => ({ results: db.prepare(sql).all(...args) }),
      run: async () => {
        writes++;
        return { meta: db.prepare(sql).run(...args) };
      },
      execute() { return /^\s*SELECT/i.test(sql) ? this.all() : this.run(); },
    };
  }
  const DB = { prepare, batch: stmts => Promise.all(stmts.map(s => s.execute())) };
  for (let i = 1; i <= count; i++) {
    const id = 'sub-' + (100 + i);
    db.prepare(`INSERT INTO push_subscriptions
      (id,sync_id_hash,channel,endpoint,p256dh,auth,telegram_chat_id,tz,lang,city,
       reminders_json,proactive_enabled,quiet_start,quiet_end,updated_at)
      VALUES (?,?,'telegram','','','',?,'UTC','en','','[]',0,'23:00','07:30',1000)`)
      .run(id, id, String(100000 + i));
    db.prepare(`INSERT INTO push_reminders_queue
      (sub_id,sync_id_hash,reminder_id,reminder_json,time_hhmm,enabled,updated_at)
      VALUES (?,?,'r',?,'12:00',1,1000)`)
      .run(id, id, JSON.stringify({ id: 'r', time: '12:00', enabled: true }));
  }
  const calls = [];
  const env = { DB, TELEGRAM_BOT_TOKEN: 'fixture' };
  const tick = options => runDueNudges(env, { now, fetchImpl: async (_, init) => {
    calls.push(JSON.parse(init.body).chat_id);
    return Response.json({ ok: true });
  }, ...options });
  return { db, env, tick, calls, writes: () => writes };
}

test('65 subscribers with tied timestamps resume after the 40th send across pages', async t => {
  const { db, tick, calls } = fixture(t, 65);
  const first = await tick({ pageSize: 13 });
  assert.equal(first.subrequestCapHit, true);
  assert.equal(first.sent, 40);
  assert.equal(calls.length, 40);
  assert.equal(db.prepare('SELECT last_sub_id FROM push_scheduler_cursor').get().last_sub_id, 'sub-140');
  assert.equal((await tick({ pageSize: 13 })).sent, 25);
  assert.equal(calls.length, 65);
  assert.equal(new Set(calls).size, 65);
});

test('idle tick does no writes', async t => {
  const f = fixture(t);
  assert.deepEqual(await f.tick(), { checked: 0, sent: 0 });
  assert.equal(f.writes(), 0);
});

test('invalid Telegram ID retains permanent failure without retry', async t => {
  const { db, tick, calls } = fixture(t, 1);
  db.exec("UPDATE push_subscriptions SET telegram_chat_id='invalid'");
  await tick();
  const slot = () => db.prepare('SELECT rowid,* FROM push_dispatch_slots').get();
  const before = slot();
  assert.equal(before.status, 'permanent_fail');
  assert.equal(db.prepare('SELECT status FROM proactive_nudges').get().status, 'failed');
  db.exec("UPDATE push_subscriptions SET telegram_chat_id='12345678'");
  await tick({ now: new Date(+now + 60000) });
  assert.deepEqual(slot(), before);
  assert.equal(calls.length, 0);
});

test('410 Web Push still delivers via Telegram', async t => {
  const { db, env, tick } = fixture(t, 1);
  const keys = await generateVapidKeyPair();
  env.VAPID_PUBLIC_KEY = keys.publicKeyB64Url;
  env.VAPID_PRIVATE_KEY = keys.privateKeyJwk;
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = Buffer.from(await crypto.subtle.exportKey('raw', ua.publicKey));
  db.prepare("UPDATE push_subscriptions SET endpoint='https://fcm.googleapis.com/send/test',p256dh=?,auth=?")
    .run(pub.toString('base64url'), Buffer.alloc(16, 1).toString('base64url'));
  const hosts = [];
  const result = await tick({ fetchImpl: async url => {
    hosts.push(new URL(url).hostname);
    return hosts.length === 1 ? new Response(null, { status: 410 }) : Response.json({ ok: true });
  } });
  assert.deepEqual(hosts, ['fcm.googleapis.com', 'api.telegram.org']);
  assert.equal(result.sent, 1);
  assert.equal(db.prepare('SELECT status FROM push_dispatch_slots').get().status, 'sent');
});

for (const explicit of [false, true]) test('bounded retention preserves reserved and cutoff rows, explicit=' + explicit, async t => {
  const { db, tick } = fixture(t, explicit ? 0 : 1);
  for (const [id, day, status] of [['old','2026-12-15','sent'], ['active','2026-12-15','reserved'], ['edge','2026-12-16','sent']]) {
    db.prepare(`INSERT INTO push_dispatch_slots
      (due_slot_key,subscription_id,sync_id_hash,nudge_key,scheduled_day,scheduled_min,status,reserved_at)
      VALUES (?,?,?,?,?,720,?,1)`).run(id,id,id,id,day,status);
    db.prepare(`INSERT INTO proactive_nudges
      (id,sync_id_hash,nudge_key,channel,title,body,scheduled_day,sent_at,status)
      VALUES (?,?,?,'telegram','','',?,1,?)`).run(id,id,id,day,status);
  }
  if (explicit) {
    await tick();
    assert.equal(db.prepare('SELECT count(*) n FROM push_dispatch_slots').get().n, 3);
  }
  assert.equal((await tick({ pruneRetention: explicit })).sent, explicit ? 0 : 1);
  for (const table of ['push_dispatch_slots', 'proactive_nudges'])
    assert.deepEqual(db.prepare('SELECT nudge_key FROM ' + table + ' WHERE scheduled_day <= ? ORDER BY 1')
      .all('2026-12-16').map(r => r.nudge_key), ['active','edge']);
});

const api = (route, init, env = {}) => worker.fetch(new Request('https://example.test/api/' + route, init), env, {});
for (const [route, limit] of [['tts', 16384], ['ai', 65536]]) {
  test(route + ' rejects oversized declared and streamed bytes', async () => {
    const headers = { 'content-length': String(limit + 1) };
    assert.equal((await api(route, { method: 'POST', headers, body: '{}' })).status, 413);
    const body = new ReadableStream({ start(c) {
      c.enqueue(new TextEncoder().encode(' '.repeat(limit - 1)));
      c.enqueue(new TextEncoder().encode('é'));
      c.close();
    } });
    assert.equal((await api(route, { method: 'POST', body, duplex: 'half' })).status, 413);
  });
}
test('TTS text cap applies independently of bytes', async () => {
  const body = JSON.stringify({ text: 'a'.repeat(1201) });
  assert.equal((await api('tts', { method: 'POST', body })).status, 413);
  assert.equal((await api('tts', { method: 'POST', body: '{' })).status, 400);
});

test('receipt lookup is limited after 20 requests', async t => {
  const { env } = fixture(t);
  env.BLOOM_FORCE_RATE_LIMIT = 'true';
  for (let n = 1; n <= 21; n++) {
    const res = await api('sync/delete-receipt/receipt123', {}, env);
    assert.equal(res.status, n <= 20 ? 404 : 429);
  }
});

for (const multipart of [true, false]) test('transcription respects exhausted user quota, multipart=' + multipart, async t => {
  const { env, db } = fixture(t);
  const syncId = ' BD-ABCD-EFGH-2345 ';
  db.prepare('INSERT INTO ai_usage_daily(day_key,sync_id_hash,req_count) VALUES (?,?,120)')
    .run(new Date().toISOString().slice(0,10), await hashSyncId(syncId));
  env.GROQ_API_KEY = 'fixture';
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  const form = new FormData();
  form.append('syncId', syncId);
  form.append('file', new Blob(['voice'], { type: 'audio/webm' }), 'voice.webm');
  const body = multipart ? form : JSON.stringify({ syncId, audioBase64: btoa('voice') });
  const res = await api('transcribe', { method: 'POST', body }, env);
  assert.equal(res.status, 429);
  assert.equal((await res.json()).reason, 'quota-fallback');
  assert.equal(fetch.mock.callCount(), 0);
});

test('tombstone keys distinguish delimiter and NUL collisions, including wildcard deletes', () => {
  for (const sep of [':', '\u0000']) {
    const group = 'notes' + sep + 'a';
    const a = { notes: [{ id: 'a' + sep + 'b' }, { id: 'all' }], [group]: [{ id: 'b' }, { id: 'all' }] };
    const b = { tombstones: [{ entity: group, id: 'b' }, { entity: 'any', id: 'all' }] };
    const result = merge(a, b);
    assert.deepEqual(result.notes, [a.notes[0]]);
    assert.deepEqual(result[group], []);
    assert.deepEqual(merge(b, a), result);
    assert.deepEqual(merge(result, result), result);
  }
});

const app = readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8').replaceAll('\r', '');
const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('chat, transcription, speech and study isolate their circuit breakers', () => {
  const workerSource = source('worker/src/index.mjs');
  assert.doesNotMatch(workerSource, /SHARED_AI_CIRCUIT_BREAKER/);
  for (const [handler, group] of Object.entries({
    Ai: 'CHAT', Transcribe: 'TRANSCRIBE', Tts: 'TTS', StudyAnalyze: 'STUDY', StudyAsk: 'STUDY'
  })) {
    const breaker = group + '_CIRCUIT_BREAKER';
    assert.ok(workerSource.includes('const ' + breaker + ' = createCircuitBreaker()'));
    const body = workerSource.split('async function handle' + handler + '(')[1].split('\n}')[0];
    assert.ok(body.includes('circuitBreaker: ' + breaker), handler);
  }
});

test('study skips the unavailable Gemini model', () => {
  assert.ok(!source('worker/src/study-engine.mjs').includes('gemini-2.5-flash'));
});

test('untitled open goals still count as remaining in both languages', () => {
  const context = { goals: { total: 2, done: 0, openTitles: [] } };
  const ar = buildLocalAiFallback(context, 'hi', 'ar');
  assert.doesNotMatch(ar, /أنجزتِ كل أهداف اليوم/);
  assert.match(ar, /متبقٍ لكِ 2 هدف اليوم \(0\/2\)/);
  assert.match(buildLocalAiFallback(context, 'hi', 'en'), /2 goal\(s\) left today \(0\/2\)/);
});

test('travel datasets have no unresolved city placeholders', () => {
  const files = readdirSync(new URL('../public/data/', import.meta.url)).filter(f => /^travel-.*\.json$/.test(f));
  assert.ok(files.includes('travel-pack.json'));
  for (const file of files) assert.ok(!source('public/data/' + file).includes('${city}'), file);
});

test('travel breakdown formats ranges, scalars and incomplete values safely', () => {
  const travel = source('public/js/ui-space-travel.js');
  const start = travel.indexOf('const fmt =');
  const helpers = travel.slice(start, travel.indexOf('budgetNode.append(', start));
  for (const ar of [true, false]) {
    const format = runInNewContext(helpers + '\nfmtRange', { ar });
    const n = v => v.toLocaleString(ar ? 'ar' : 'en');
    assert.equal(format({ min: 4750, max: 12000 }), n(4750) + '–' + n(12000));
    assert.equal(format({ min: 5, max: 5 }), n(5));
    assert.equal(format(0), n(0));
    for (const v of [null, undefined, NaN, Infinity, {}, { min: 1, max: NaN }]) assert.equal(format(v), '—');
  }
  for (const key of ['stay', 'food', 'transport', 'tickets'])
    assert.ok(travel.includes('fmtRange(bud.breakdown?.' + key + ')'));
});

test('static language switch updates Calm button and keeps app under 2100 lines', () => {
  const lang = section('function applyStaticLang()', 'function ringSVG');
  assert.match(lang, /#btnCalmCare/);
  assert.match(lang, /العناية والهدوء/);
  assert.match(lang, /Calm & Self-Care/);
  assert.ok(app.trimEnd().split('\n').length < 2100);
});
test('app stays small and preserves the extracted onboarding factories verbatim', () => {
  const hashes = {
    defaultConsent: 'b20e814cea43a0644807e98b63e0bd9dddd05e9020368d630dcffc06bafc2fb5',
    defaultSessions: '81cd18152d1513f8b83453c58f771355a4270156d7a32456df2506fdb1f13e71',
    defState: '75c07eb8671b739a34252c05117a0290f2698c268e0e1ed7d40499b0fa35521f',
  };
  for (const [name, expected] of Object.entries(hashes)) {
    const start = app.indexOf('function ' + name + '() {');
    const end = name === 'defaultSessions' ? app.indexOf('\n', start) : app.indexOf('\n}', start) + 2;
    assert.equal(createHash('sha256').update(app.slice(start, end)).digest('hex'), expected, name);
  }
  assert.ok(app.split('\n').length < 2100);
});

function section(from, to) {
  const start = app.indexOf(from), end = app.indexOf(to, start + 1);
  assert.ok(start >= 0 && end > start, from);
  return app.slice(start, end);
}

test('hidden ticks stop and visible ticks refresh only changed or replaced DOM', () => {
  let writes = 0, renders = 0;
  const clock = () => ({ set innerHTML(v) { writes++; }, set textContent(v) { writes++; } });
  const nodes = { '#clock': clock(), '#leftTxt': clock(), '#hero': { firstElementChild: {} }, '#heroChips': { firstElementChild: {} } };
  const ctx = {
    document: { hidden: true }, S: { days: {}, profile: {} }, ui: { tab: 'today' },
    $: key => nodes[key], tKey: () => 'today', pNow: () => ({ h: 12, mi: 0, s: 0 }),
    fmtClock: () => ({ t: '12', s: '00', ap: 'PM' }), L: () => 'en', tr: (_, { t }) => t,
    durText: String, dayStats: () => ({ n: 1, done: 0, pct: 0 }), phaseOf: () => 'day',
    companionAvatarSrc: () => 'avatar', rendered: () => renders++,
  };
  const tick = runInNewContext(section('let heroMemo', 'function renderHero()') +
    section('function renderClock()', 'function renderRing()') +
    section('function tickAll()', '\n}') + '\n}' +
    `\nlet tickN, lastKey;
    function renderHero() {
      rendered();
      heroMemo = { el: $('#hero'), chips: $('#heroChips'), sig: heroSig(tKey(), dayStats(), 12) };
    }
    () => { tickN = 59; tickAll(); }`, ctx);
  tick();
  ctx.document.hidden = false;
  ctx.document.visibilityState = 'hidden';
  tick();
  assert.equal(writes + renders, 0);
  ctx.document.visibilityState = 'visible';
  tick(); tick();
  assert.deepEqual([writes, renders], [2, 1]);
  nodes['#clock'] = clock();
  nodes['#leftTxt'] = clock();
  ctx.S.name = 'Sam';
  tick();
  assert.deepEqual([writes, renders], [4, 2]);
  nodes['#hero'] = { firstElementChild: {} };
  tick();
  nodes['#heroChips'].firstElementChild = null;
  tick();
  assert.equal(renders, 4);
});

test('overlapping writeDevice and saveNow callers wait through the last durable pass', async () => {
  const pending = [], snapshots = [], resolved = [];
  const ctx = {
    S: { value: 1 }, saveTimer: null, syncTimer: null, clearTimeout, syncReady: () => false,
    updateSyncPill() {}, getLastStateSeq: () => snapshots.length, saveLocalStateDurable(state) {
      snapshots.push(state.value);
      return new Promise(resolve => pending.push(resolve));
    },
  };
  const api = runInNewContext(section('let writeInFlight', 'function scheduleSyncPush()') +
    '\n({writeDevice, saveNow})', ctx);
  const calls = [api.writeDevice(), api.saveNow(false), api.writeDevice()].map(p => p.then(v => resolved.push(v)));
  ctx.S.value = 2;
  pending.shift()(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(snapshots, [1, 2]);
  assert.deepEqual(resolved, []);
  ctx.S.value = 3;
  calls.push(api.saveNow(false).then(v => resolved.push(v)));
  pending.shift()(true);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(snapshots, [1, 2, 3]);
  assert.deepEqual(resolved, []);
  pending.shift()(false);
  await Promise.all(calls);
  assert.deepEqual(resolved, [false, false, false, false]);
});
