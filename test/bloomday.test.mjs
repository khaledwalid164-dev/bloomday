import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { flagOf, flagUrl, flagImgHTML, COUNTRIES, getSortedCountries, findCountry } from '../public/data/countries.js';
import {
  parseGoal, readFeelings, nowParts, todayKey, fmtClock, fmtDate, t, CATS, BADGES, RITUALS
} from '../public/js/i18n.js';
import { describeWeather, weatherInsights, getWeatherHeroMood, fetchWeather, searchCities } from '../public/js/weather.js';
import { getMajorCities, findMajorCity, searchLocalCities } from '../public/data/cities.js';
import worker from '../worker/src/index.mjs';
import {
  generateSyncId, isValidSyncId, normalizeSyncId, mergeStates,
  deleteChatMessage, addAiMemory, deleteAiMemory, clearAllAiData, buildAiContext, classifyOutboundPayload
} from '../public/js/sync-and-ai.js';
import {
  defWellness, CYCLE_SYMPTOMS, CYCLE_FLOWS, getTodayCycleLog, logCycleSymptoms,
  getCycleStatus, logPeriodStart, removePeriodStart, isPeriodDay, isPredictedPeriodDay,
  defReminders, exportReminderICS, exportAppointmentICS, checkDueReminders
} from '../public/js/wellness.js';
import {
  defPrintable, syncPrintableFromState, applyPrintablePatch, renderPrintableA4HTML
} from '../public/js/printable.js';
import {
  CATEGORIES, classifyFeedback, summarizeFeedbackRows, hashSyncId, isCrisisText, buildLocalAiFallback
} from '../worker/src/classifier.mjs';
import { createBloomDayServer } from '../server/dev-server.mjs';

test('countries.js provides 195+ countries with valid flags and AR/EN sorting', () => {
  assert.ok(COUNTRIES.length >= 195, `Expected >=195 countries, got ${COUNTRIES.length}`);
  assert.equal(flagOf('EG'), '🇪🇬');
  assert.equal(flagOf('jp'), '🇯🇵');
  assert.equal(findCountry('PS', 'ar')?.name, 'فلسطين');

  const ar = getSortedCountries('ar');
  const en = getSortedCountries('en');
  assert.equal(ar.length, COUNTRIES.length);
  assert.equal(en.length, COUNTRIES.length);
  assert.ok(en[0].name.localeCompare(en[en.length - 1].name, 'en') < 0);
  assert.ok(ar[0].name.localeCompare(ar[ar.length - 1].name, 'ar') < 0);
});

test('i18n.js parses Arabic and English goals, detects crisis, and formats dynamic timezones', () => {
  const g1 = parseGoal('مذاكرة ساعة الصبح', 'ar');
  assert.equal(g1.cat, 'study');
  assert.equal(g1.kind, 'time');
  assert.equal(g1.target, 60);
  assert.equal(g1.time, 'morning');

  const g2 = parseGoal('شرب 8 أكواب ماء', 'ar');
  assert.equal(g2.cat, 'water');
  assert.equal(g2.kind, 'count');
  assert.equal(g2.target, 8);

  const g3 = parseGoal('study 1 hour morning', 'en');
  assert.equal(g3.cat, 'study');
  assert.equal(g3.kind, 'time');
  assert.equal(g3.target, 60);
  assert.equal(g3.time, 'morning');

  const g4 = parseGoal('read 20 pages', 'en');
  assert.equal(g4.cat, 'read');
  assert.equal(g4.kind, 'count');
  assert.equal(g4.target, 20);

  assert.ok(readFeelings('أنا أشعر بالتعب الشديد').tired.length > 0);
  assert.ok(readFeelings('I feel so tired today').tired.length > 0);
  assert.ok(readFeelings('I want to hurt myself').crisis.length > 0);
  assert.ok(readFeelings('مش عايزه اعيش').crisis.length > 0);

  const cairo = nowParts('Africa/Cairo');
  const tokyo = nowParts('Asia/Tokyo');
  assert.ok(cairo.h >= 0 && cairo.h < 24);
  assert.ok(tokyo.h >= 0 && tokyo.h < 24);
  assert.match(todayKey('Asia/Tokyo'), /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(fmtClock(cairo, 'ar').ap === 'ص' || fmtClock(cairo, 'ar').ap === 'م');
  assert.ok(fmtDate('2026-12-26', 'en').includes('December'));
  assert.equal(Object.keys(CATS).length, 13);
  assert.equal(BADGES.length, 64);
  assert.ok(RITUALS.ar.length >= 3 && RITUALS.en.length >= 3);
  assert.ok(t('ar', 'obCopyId').length > 0);
});

test('weather.js maps WMO codes to pastel icons and generates bilingual insights', () => {
  assert.equal(describeWeather(0, true, 'ar').iconId, 'w-sun');
  assert.equal(describeWeather(0, false, 'en').iconId, 'w-night');
  assert.equal(describeWeather(61, true, 'ar').iconId, 'w-rain');
  assert.equal(describeWeather(95, true, 'en').iconId, 'w-storm');
  assert.equal(describeWeather(73, true, 'en').iconId, 'w-snow');
  assert.equal(describeWeather(45, true, 'ar').iconId, 'w-fog');

  const hotWeather = {
    current: { temp: 35, feelsLike: 38, humidity: 40, wind: 12, code: 0, isDay: true },
    daily: [
      { date: '2026-12-26', code: 0, max: 35, min: 23, rainProb: 0 },
      { date: '2026-12-27', code: 61, max: 26, min: 18, rainProb: 75 }
    ]
  };
  const insAr = weatherInsights(hotWeather, 10, 'ar');
  assert.ok(insAr.outfitTip.includes('حار'));
  assert.ok(insAr.suggestedGoals.some(g => g.cat === 'water'));
  assert.ok(insAr.outlookTips.some(x => x.includes('مطر')));

  const insEn = weatherInsights(hotWeather, 10, 'en');
  assert.ok(insEn.outfitTip.toLowerCase().includes('warm'));
  assert.ok(insEn.outlookTips.length >= 1);
});

test('outbound AI classification respects local mode, category consent, age and sensitive context', () => {
  const classify = ({ localOnly = false, adult = false, consent = { aiCloud: true }, context = { topic: 'study' } } = {}) =>
    classifyOutboundPayload({
      category: 'ai',
      state: { localOnly, profile: { isAdult18Plus: adult } },
      context,
      consent
    });

  assert.equal(classify({ localOnly: true }).dataClass, 'private');
  assert.equal(classify({ consent: { studyAi: true } }).dataClass, 'private');
  assert.deepEqual(classify(), { dataClass: 'public', audienceAge: 'minor_or_unknown' });
  assert.deepEqual(classify({ adult: true }), { dataClass: 'public', audienceAge: 'adult_18_plus' });
  for (const key of ['cycle', 'faith', 'finance']) {
    assert.equal(classify({ adult: true, context: { [key]: { note: 'personal' } } }).dataClass, 'private', key);
  }
});

test('sync-and-ai.js enforces deletion tombstones across merge and excludes deleted data + disabled cycle from AI context', () => {
  const id = generateSyncId();
  assert.ok(isValidSyncId(id));
  assert.equal(normalizeSyncId(`  ${id.toLowerCase()} `), id);
  assert.equal(isValidSyncId('INVALID'), false);

  const base = {
    v: 2, syncId: id, updatedAt: 1000, name: 'Sara', lang: 'en',
    profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
    wellness: { cycleEnabled: false, cycleLength: 28, periodLength: 5, periodStarts: ['2026-12-01'] },
    days: { '2026-12-26': { goals: [{ id: 'g1', t: 'Read', cat: 'read', done: false, at: 1 }] } },
    aiChat: [
      { id: 'c1', role: 'user', text: 'Keep this message', ts: 100 },
      { id: 'c2', role: 'user', text: 'SECRET_DELETED_CHAT', ts: 200 }
    ],
    aiMemories: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: []
  };
  const memKeep = addAiMemory(base, 'I love quiet mornings');
  const memDel = addAiMemory(base, 'SECRET_DELETED_MEMORY');

  // Snapshot remote BEFORE deletion (simulates a stale second device)
  const staleRemote = structuredClone(base);

  // User deletes chat c2 and memory memDel locally
  deleteChatMessage(base, 'c2');
  deleteAiMemory(base, memDel.id);
  assert.ok(base.forgottenTopics.includes('SECRET_DELETED_MEMORY'));

  // Learned re-addition of a forgotten topic MUST be blocked
  assert.equal(addAiMemory(base, 'SECRET_DELETED_MEMORY', 'learned'), null);

  // Merge stale remote back in: deletions MUST win!
  const merged = mergeStates(base, staleRemote);
  assert.equal(merged.aiChat.some(m => m.id === 'c2'), false);
  assert.equal(merged.aiChat.some(m => m.id === 'c1'), true);
  assert.equal(merged.aiMemories.some(m => m.id === memDel.id), false);
  assert.equal(merged.aiMemories.some(m => m.id === memKeep.id), true);

  // Even if a stale chat turn mentions a forgotten topic, buildAiContext MUST omit it!
  merged.aiChat.push({ id: 'c3', role: 'user', text: 'Note: SECRET_DELETED_MEMORY', ts: 300 });

  // AI context MUST exclude deleted items AND forgotten topics AND MUST omit cycle when cycleEnabled === false
  const ctxOff = buildAiContext(merged, null, { todayKey: '2026-12-26', hour: 9, cycle: { day: 5, phaseLabel: 'test' } });
  const ctxStr = JSON.stringify(ctxOff);
  assert.ok(!ctxStr.includes('SECRET_DELETED_CHAT'));
  assert.ok(!ctxStr.includes('SECRET_DELETED_MEMORY'));
  assert.ok(ctxStr.includes('I love quiet mornings'));
  assert.equal('cycle' in ctxOff, false);

  // When cycleEnabled === true WITHOUT explicit AI consent (BD-22), cycle MUST remain excluded
  merged.wellness.cycleEnabled = true;
  const ctxOnUnconsented = buildAiContext(merged, null, { todayKey: '2026-12-26', hour: 9, cycle: { day: 5, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest gently' } });
  assert.equal('cycle' in ctxOnUnconsented, false);

  // When cycleEnabled === true WITH explicit consent ({ shareCycle: true } or shareCycleWithAi: true), cycle IS included
  const ctxOn = buildAiContext(merged, null, { todayKey: '2026-12-26', hour: 9, cycle: { day: 5, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest gently' } }, { shareCycle: true });
  assert.equal(ctxOn.cycle.day, 5);
  merged.wellness.shareCycleWithAi = true;
  const ctxOnPref = buildAiContext(merged, null, { todayKey: '2026-12-26', hour: 9, cycle: { day: 5, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest gently' } });
  assert.equal(ctxOnPref.cycle.day, 5);

  // Clear all AI data tombstones everything
  clearAllAiData(merged);
  assert.equal(merged.aiChat.length, 0);
  assert.equal(merged.aiMemories.length, 0);
  assert.ok(merged.deletedChatIds.includes('c1'));
  assert.ok(merged.deletedMemoryIds.includes(memKeep.id));
});

test('wellness.js hides cycle when off, predicts accurately when on, exports valid ICS, and dedupes reminders', () => {
  let w = defWellness();
  assert.equal(w.cycleEnabled, false);
  assert.equal(getCycleStatus(w, '2026-12-26', 'ar'), null);
  assert.equal(isPeriodDay(w, '2026-12-10'), false);

  w = logPeriodStart(w, '2026-12-10');
  // Still disabled -> still null
  assert.equal(getCycleStatus(w, '2026-12-12', 'ar'), null);

  w.cycleEnabled = true;
  const st = getCycleStatus(w, '2026-12-12', 'en');
  assert.equal(st.day, 3);
  assert.equal(st.phase, 'menstrual');
  assert.equal(isPeriodDay(w, '2026-12-12'), true);
  assert.equal(isPredictedPeriodDay(w, '2027-01-08'), true);
  w = removePeriodStart(w, '2026-12-10');
  assert.equal(getCycleStatus(w, '2026-12-12', 'en'), null);

  const rems = defReminders('en');
  const ics = exportReminderICS(rems[0], 'en');
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('RRULE:FREQ=DAILY'));
  assert.ok(ics.includes('END:VCALENDAR'));

  const mockState = { lang: 'en', reminders: [{ ...rems[0], enabled: true, time: '08:30' }], lastReminderFired: {} };
  let triggers = 0;
  checkDueReminders(mockState, { h: 8, mi: 30 }, '2026-12-26', null, () => { triggers++; });
  checkDueReminders(mockState, { h: 8, mi: 30 }, '2026-12-26', null, () => { triggers++; });
  assert.equal(triggers, 1);
});

test('classifier.mjs classifies AR/EN feedback accurately and hashes Sync IDs without storing plaintext', async () => {
  assert.ok(CATEGORIES.includes('weather'));
  assert.equal(classifyFeedback('أريد توقعات المطر والطقس لمدينة الإسكندرية').category, 'weather');
  assert.equal(classifyFeedback('Please add a dark mode font option').category, 'ui');
  assert.equal(classifyFeedback('ميزة حذف ذاكرة المساعد الذكي رائعة').category, 'ai');
  assert.equal(classifyFeedback('Notifications and reminder alarms on iOS').category, 'reminders');
  assert.equal(classifyFeedback('Sync ID between phone and laptop').category, 'sync');
  assert.equal(isCrisisText('أريد أن أموت'), true);
  assert.equal(buildLocalAiFallback({ name: 'Nour', lang: 'en', memories: [] }, 'I feel tired', 'en').toLowerCase().includes('nour'), true);

  const h1 = await hashSyncId('bd-abcd-efgh-2345');
  const h2 = await hashSyncId('BD-ABCD-EFGH-2345');
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.ok(!h1.includes('BD-ABCD'));

  const sum = summarizeFeedbackRows([
    { id: '1', category: 'weather', themes_json: '["weather-forecast"]', lang: 'ar', message: 'طقس', created_at: 2 },
    { id: '2', category: 'weather', themes_json: '["weather-forecast"]', lang: 'en', message: 'rain', created_at: 3 },
    { id: '3', category: 'ai', themes_json: '["memory-delete"]', lang: 'en', message: 'forget', created_at: 1 }
  ]);
  assert.equal(sum.total, 3);
  assert.equal(sum.categories[0].category, 'weather');
  assert.equal(sum.categories[0].count, 2);
});

test('End-to-end HTTP server: static assets, hashed sync push/pull, AI fallback, feedback classification & fail-closed admin summary', async () => {
  const tmpDbDir = path.join(os.tmpdir(), 'bloomday-test-sqlite');
  fs.mkdirSync(tmpDbDir, { recursive: true });
  const tmpDb = path.join(tmpDbDir, `test-${Date.now()}.sqlite`);
  const adminToken = 'test-owner-token-12345';
  const srv = await createBloomDayServer({
    dbPath: tmpDb, adminToken, port: 0, host: '127.0.0.1',
    envOverrides: { GEMINI_API_KEY: '', GROQ_API_KEY: '', OPENROUTER_API_KEY: '', ZAI_API_KEY: '', COHERE_API_KEY: '', FREELLMAPI_URL: '' }
  });

  try {
    // 1. Health & static files
    const h = await fetch(`${srv.url}/api/health`).then(r => r.json());
    assert.equal(h.ok, true);
    const htmlRes = await fetch(`${srv.url}/`);
    assert.equal(htmlRes.status, 200);
    assert.ok((await htmlRes.text()).includes('BloomDay'));

    // 2. Sync push + pull + verify raw Sync ID is NOT in SQLite
    const syncId = generateSyncId();
    const state = { v: 2, syncId, updatedAt: Date.now(), name: 'Laila', lang: 'ar', profile: { countryCode: 'EG', city: 'Alexandria', tz: 'Africa/Cairo' }, days: {}, aiChat: [], aiMemories: [] };
    const pushRes = await fetch(`${srv.url}/api/sync/push`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, state })
    });
    assert.equal(pushRes.status, 200);
    assert.equal((await pushRes.json()).ok, true);

    const rowCheck = srv.db.prepare('SELECT sync_id_hash, payload_json FROM user_states').all();
    assert.equal(rowCheck.length, 1);
    assert.notEqual(rowCheck[0].sync_id_hash, syncId);
    assert.equal(rowCheck[0].payload_json.includes(syncId), false);

    const pullRes = await fetch(`${srv.url}/api/sync/pull?id=${encodeURIComponent(syncId)}`).then(r => r.json());
    assert.equal(pullRes.ok, true);
    assert.equal(pullRes.found, true);
    assert.equal(pullRes.state.name, 'Laila');

    // 3. AI endpoint returns empathetic fallback without echoing deleted data
    const aiRes = await fetch(`${srv.url}/api/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, lang: 'en', prompt: 'Plan my day', context: { name: 'Laila', lang: 'en', location: { city: 'Alexandria' }, weather: { temp: 22, daily: [] }, goals: { total: 2, done: 0, openTitles: ['Study math'] }, memories: [] } })
    }).then(r => r.json());
    assert.equal(aiRes.ok, true);
    assert.ok(aiRes.text.includes('Study math'));

    // 4. Feedback submission & auto-classification
    const f1 = await fetch(`${srv.url}/api/feedback`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, lang: 'ar', message: 'أرجو إضافة توقعات الطقس والأمطار الأسبوعية' })
    }).then(r => r.json());
    assert.equal(f1.ok, true);
    assert.equal(f1.category, 'weather');

    const f2 = await fetch(`${srv.url}/api/feedback`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, lang: 'en', message: 'Love the gentle AI assistant memory delete feature!' })
    }).then(r => r.json());
    assert.equal(f2.ok, true);
    assert.equal(f2.category, 'ai');

    // 5. Admin summary is FAIL-CLOSED (401 without or with wrong token)
    assert.equal((await fetch(`${srv.url}/api/admin/feedback-summary`)).status, 401);
    assert.equal((await fetch(`${srv.url}/api/admin/feedback-summary`, { headers: { 'x-admin-token': 'wrong' } })).status, 401);

    const sumRes = await fetch(`${srv.url}/api/admin/feedback-summary`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    assert.equal(sumRes.status, 200);
    const sumData = await sumRes.json();
    assert.equal(sumData.ok, true);
    assert.equal(sumData.total, 2);
  } finally {
    await srv.close();
    try { fs.rmSync(tmpDb, { force: true }); } catch { /* ignore */ }
  }
});

import {
  b64urlEncode, b64urlDecode, generateVapidKeyPair, signVapidJwt,
  encryptWebPushPayload, decryptWebPushPayload
} from '../worker/src/webpush.mjs';
import {
  isAllowedFreeLlmApiUrl, parseCompanionOutput, mergeUnderstandingProfile, composeProactiveNudge
} from '../worker/src/ai-engine.mjs';

test('webpush.mjs performs RFC 8291 encrypt/decrypt round-trip and ES256 VAPID JWT signing', async () => {
  const vapid = await generateVapidKeyPair();
  assert.equal(b64urlDecode(vapid.publicKeyB64Url).length, 65);
  const jwt = await signVapidJwt({
    audience: 'https://fcm.googleapis.com',
    subject: 'mailto:khaledwalid164@gmail.com',
    privateKeyJwk: vapid.privateKeyJwk,
    ttlSeconds: 3600
  });
  const [hdr, pay, sig] = jwt.split('.');
  assert.ok(hdr && pay && sig);
  const pubKey = await crypto.subtle.importKey(
    'raw',
    b64urlDecode(vapid.publicKeyB64Url),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  const verified = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pubKey,
    b64urlDecode(sig),
    new TextEncoder().encode(`${hdr}.${pay}`)
  );
  assert.equal(verified, true);

  // Subscriber ECDH P-256 key pair + auth secret
  const uaKp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKp.publicKey));
  const uaPrivJwk = await crypto.subtle.exportKey('jwk', uaKp.privateKey);
  const auth = crypto.getRandomValues(new Uint8Array(16));

  const payload = JSON.stringify({ title: 'بلوم ♡', body: 'طمّنيني عليكِ النهارده!' });
  const { body } = await encryptWebPushPayload(payload, {
    p256dh: b64urlEncode(uaPubRaw),
    auth: b64urlEncode(auth)
  });
  assert.ok(body.length > 86 + payload.length);
  const decrypted = await decryptWebPushPayload(body, {
    subscriberPrivateJwk: uaPrivJwk,
    subscriberPublicRaw: uaPubRaw,
    auth
  });
  assert.equal(decrypted, payload);
});

test('ai-engine.mjs validates FreeLLMAPI URLs strictly and strips companion metadata cleanly', () => {
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://localhost:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://api.example.com/v1'), true);
  assert.equal(isAllowedFreeLlmApiUrl('https://evil.test/?127.0.0.1:3131'), true); // valid https public host, no credential leak to loopback
  assert.equal(isAllowedFreeLlmApiUrl('http://evil.test/?127.0.0.1:3131'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://169.254.169.254/'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://192.168.1.5/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('file:///etc/passwd'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:8080/v1'), false);

  const rawReply = 'حقك تحسّي بالتعب النهارده ♡ اعملي كوب شاي دافئ.\n<<<BLOOM_META:{"emotion":"tired","intensity":4,"memory":"تحب الشاي الدافئ مساءً","reminder":{"time":"21:00","title":"استراحة دافئة"}}>>>';
  const parsed = parseCompanionOutput(rawReply, 'أنا تعبانة', 'ar');
  assert.ok(!parsed.text.includes('BLOOM_META'));
  assert.ok(parsed.text.includes('شاي دافئ'));
  assert.equal(parsed.meta.emotion, 'tired');
  assert.equal(parsed.meta.intensity, 4);
  assert.equal(parsed.meta.learnedMemory, 'تحب الشاي الدافئ مساءً');
  assert.equal(parsed.meta.suggestedReminder.time, '21:00');

  const truncated = parseCompanionOutput('هنا معاكي دايمًا ♡\n<<<BLOOM_META:{"emotion":"calm"', 'hi', 'ar');
  assert.ok(!truncated.text.includes('BLOOM_META'));

  const nudge = composeProactiveNudge({ name: 'Nour', lang: 'en', kind: 'care', emotionalBaseline: 'tired' });
  assert.ok(nudge.body.includes('energy'));
});

test('v3 HTTP routes: understanding learning, permanent forget, push subscription, quiet hours & deduped nudge dispatch', async () => {
  const tmpDbDir = path.join(os.tmpdir(), 'bloomday-test-sqlite');
  fs.mkdirSync(tmpDbDir, { recursive: true });
  const tmpDb = path.join(tmpDbDir, `test-v3-${Date.now()}.sqlite`);
  const vapid = await generateVapidKeyPair();
  const srv = await createBloomDayServer({
    dbPath: tmpDb,
    adminToken: 'tok-v3',
    port: 0,
    host: '127.0.0.1',
    envOverrides: {
      VAPID_PUBLIC_KEY: vapid.publicKeyB64Url,
      VAPID_PRIVATE_KEY: vapid.privateKeyJwk,
      TELEGRAM_BOT_TOKEN: '123456:fake-test-token'
    }
  });

  try {
    const syncId = generateSyncId();
    // 1. Health & VAPID key
    const health = await fetch(`${srv.url}/api/health`).then(r => r.json());
    assert.equal(health.version, '10.0');
    assert.equal(health.otaConfigured, true);
    assert.equal(typeof health.voiceConfigured, 'boolean');
    assert.equal(health.pushConfigured, true);
    assert.equal(health.telegramConfigured, true);

    const vk = await fetch(`${srv.url}/api/push/vapid-public-key`).then(r => r.json());
    assert.equal(vk.publicKey, vapid.publicKeyB64Url);

    // 2. Sync state with memory, then check understanding
    const state = {
      v: 2, syncId, updatedAt: Date.now(), name: 'Salma', lang: 'en',
      profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
      days: { '2026-12-26': { goals: [{ id: 'g1', t: 'Read', done: true, doneH: 9 }] } },
      aiMemories: [{ id: 'mem_1', text: 'Prefers quiet morning reading' }],
      reminders: [{ id: 'morning', time: '08:30', enabled: true, title: 'Morning glow' }]
    };
    await fetch(`${srv.url}/api/sync/push`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, state })
    });
    const blockedEmo = await fetch(`${srv.url}/api/checkins/emotion`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, dayKey: '2026-12-26', emotion: 'tired', intensity: 4, energy: 2 })
    });
    assert.equal(blockedEmo.status, 403, 'emotion checkin must require explicit consent.moodSharing === true');
    const okEmo = await fetch(`${srv.url}/api/checkins/emotion`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, dayKey: '2026-12-26', emotion: 'tired', intensity: 4, energy: 2, consent: { moodSharing: true } })
    });
    assert.equal(okEmo.status, 201);

    const u1 = await fetch(`${srv.url}/api/profile/understanding?id=${encodeURIComponent(syncId)}`).then(r => r.json());
    assert.equal(u1.ok, true);
    assert.equal(u1.understanding.emotionalBaseline, 'tired');
    assert.equal(u1.understanding.preferredTone, 'extra-gentle');
    assert.ok(u1.understanding.traits.some(tr => tr.text.includes('quiet morning reading')));

    // 3. Forget trait permanently -> even re-syncing stale memory MUST NOT resurrect it!
    const forgetRes = await fetch(`${srv.url}/api/profile/understanding/forget`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, topic: 'quiet morning reading' })
    }).then(r => r.json());
    assert.equal(forgetRes.ok, true);
    assert.equal(forgetRes.traits.length, 0);

    await fetch(`${srv.url}/api/sync/push`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId, state: { ...state, updatedAt: Date.now() + 1000 } })
    });
    const u2 = await fetch(`${srv.url}/api/profile/understanding?id=${encodeURIComponent(syncId)}`).then(r => r.json());
    assert.equal(u2.understanding.traits.length, 0);

    // 4. Subscribe push (Web Push + Telegram) and verify quiet hours + deduped dispatch
    const uaKp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const uaPubRaw = new Uint8Array(await crypto.subtle.exportKey('raw', uaKp.publicKey));
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const subRes = await fetch(`${srv.url}/api/push/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId,
        subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/sub-1', keys: { p256dh: b64urlEncode(uaPubRaw), auth: b64urlEncode(auth) } },
        telegramChatId: '123456789',
        tz: 'UTC',
        lang: 'en',
        city: 'Cairo',
        reminders: [{ id: 'morning', time: '08:30', enabled: true, title: 'Morning glow' }],
        proactiveEnabled: true,
        quietStart: '23:00',
        quietEnd: '07:30'
      })
    }).then(r => r.json());
    assert.equal(subRes.ok, true);
    assert.equal(subRes.channel, 'both');

    let pushCalls = 0;
    let tgCalls = 0;
    const mockFetch = async (url) => {
      if (String(url).includes('fcm.googleapis.com')) { pushCalls++; return new Response('', { status: 201 }); }
      if (String(url).includes('api.telegram.org')) { tgCalls++; return new Response('{"ok":true}', { status: 200 }); }
      return new Response('', { status: 404 });
    };

    // During quiet hours (03:00 UTC) -> nothing sent
    const qRun = await srv.runLocalDueNudges({ now: new Date('2026-12-26T03:00:00Z'), fetchImpl: mockFetch });
    assert.equal(qRun.sent, 0);

    // At 08:35 UTC -> morning reminder fires once on BOTH channels
    const mRun1 = await srv.runLocalDueNudges({ now: new Date('2026-12-26T08:35:00Z'), fetchImpl: mockFetch });
    assert.equal(mRun1.sent, 1);
    assert.equal(pushCalls, 1);
    assert.equal(tgCalls, 1);

    // Repeat at 08:40 UTC -> deduplicated!
    const mRun2 = await srv.runLocalDueNudges({ now: new Date('2026-12-26T08:40:00Z'), fetchImpl: mockFetch });
    assert.equal(mRun2.sent, 0);
    assert.equal(pushCalls, 1);

    // 5. Preference-only update works without 400 and without creating duplicate rows
    const prefRes = await fetch(`${srv.url}/api/push/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId,
        updatePreferencesOnly: true,
        tz: 'Africa/Cairo',
        lang: 'ar',
        city: 'الإسكندرية',
        reminders: [{ id: 'evening', time: '22:00', enabled: true, title: 'ختام هادئ' }],
        proactiveEnabled: false,
        quietStart: '22:30',
        quietEnd: '08:00'
      })
    }).then(r => r.json());
    assert.equal(prefRes.ok, true);
    assert.equal(prefRes.channel, 'preferences');

    const subRowsAfterPref = srv.db.prepare('SELECT channel, city, proactive_enabled, quiet_start, quiet_end FROM push_subscriptions').all();
    assert.equal(subRowsAfterPref.length, 1);
    assert.equal(subRowsAfterPref[0].proactive_enabled, 0);
    assert.equal(subRowsAfterPref[0].quiet_start, '22:30');
    assert.equal(subRowsAfterPref[0].quiet_end, '08:00');
    assert.equal(subRowsAfterPref[0].city, 'الإسكندرية');

    // 6. Telegram-only update merges onto existing Web Push row instead of duplicating
    const tgMergeRes = await fetch(`${srv.url}/api/push/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId,
        telegramChatId: '987654321',
        tz: 'Africa/Cairo',
        lang: 'ar',
        city: 'الإسكندرية',
        reminders: [],
        proactiveEnabled: true,
        quietStart: '23:00',
        quietEnd: '07:30'
      })
    }).then(r => r.json());
    assert.equal(tgMergeRes.ok, true);
    assert.equal(tgMergeRes.channel, 'both');
    const subRowsAfterTg = srv.db.prepare('SELECT telegram_chat_id FROM push_subscriptions').all();
    assert.equal(subRowsAfterTg.length, 1);
    assert.equal(subRowsAfterTg[0].telegram_chat_id, '987654321');
  } finally {
    await srv.close();
    try { fs.rmSync(tmpDb, { force: true }); } catch { /* ignore */ }
  }
});

test('v3.2 countries.js covers >=199 unique ISO2 countries with valid flags, coords & IANA timezones', () => {
  assert.ok(COUNTRIES.length >= 199, `Expected >=199 countries, got ${COUNTRIES.length}`);
  const seen = new Set();
  for (const row of COUNTRIES) {
    const [code, en, ar, , , lat, lon, tz] = row;
    const cc = String(code || '').toUpperCase();
    assert.match(cc, /^[A-Z]{2}$/);
    assert.equal(seen.has(cc), false, `Duplicate ISO2 code: ${cc}`);
    seen.add(cc);
    assert.ok(en && ar, `Missing names for ${cc}`);
    assert.ok(flagOf(cc).length >= 2, `Invalid flag for ${cc}`);
    assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `Invalid lat for ${cc}`);
    assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `Invalid lon for ${cc}`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: tz }), `Invalid TZ ${tz} for ${cc}`);
  }
});

test('v3.2 cities.js provides 100% country coverage, rich major cities & AR/EN localization', () => {
  for (const row of COUNTRIES) {
    const code = row[0];
    const list = getMajorCities(code, 'ar');
    assert.ok(Array.isArray(list) && list.length >= 1, `Missing major cities for ${code}`);
    for (const city of list) {
      assert.ok(city.en && city.ar && city.name, `Missing localized names in ${code}`);
      assert.ok(Number.isFinite(city.lat) && city.lat >= -90 && city.lat <= 90, `Invalid lat for ${city.en}`);
      assert.ok(Number.isFinite(city.lon) && city.lon >= -180 && city.lon <= 180, `Invalid lon for ${city.en}`);
      assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: city.tz }), `Invalid TZ ${city.tz} for ${city.en}`);
    }
  }

  const eg = getMajorCities('EG', 'en');
  assert.ok(eg.length >= 10, `Expected >=10 EG cities, got ${eg.length}`);
  assert.ok(eg.some(c => c.en.toLowerCase().includes('cairo')));
  assert.ok(eg.some(c => c.en.toLowerCase().includes('alexandria')));

  const sa = getMajorCities('SA', 'en');
  assert.ok(sa.some(c => c.en.toLowerCase().includes('riyadh')));
  assert.ok(sa.some(c => c.en.toLowerCase().includes('jeddah')));
  assert.ok(sa.some(c => /makkah|mecca/i.test(c.en)));

  const us = getMajorCities('US', 'en');
  assert.ok(us.some(c => c.tz === 'America/New_York'));
  assert.ok(us.some(c => c.tz === 'America/Los_Angeles'));

  const alexAr = findMajorCity('EG', 'Alexandria', 'ar');
  const alexEn = findMajorCity('EG', alexAr?.ar || 'الإسكندرية', 'en');
  assert.ok(alexAr && alexAr.isMajor === true && alexAr.name === alexAr.ar);
  assert.ok(alexEn && alexEn.name === alexEn.en);
});

test('v3.2 weather.js hero mood + proxy-first fetchWeather/searchCities with Open-Meteo fallback', async () => {
  assert.equal(getWeatherHeroMood(0, true), 'clear');
  assert.equal(getWeatherHeroMood(3, true), 'cloudy');
  assert.equal(getWeatherHeroMood(45, true), 'fog');
  assert.equal(getWeatherHeroMood(61, true), 'rain');
  assert.equal(getWeatherHeroMood(73, true), 'snow');
  assert.equal(getWeatherHeroMood(95, true), 'storm');

  const origFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    if (String(url).includes('/api/weather')) {
      return new Response(JSON.stringify({
        ok: true, fetchedAt: 123, lat: 30.04, lon: 31.23, tz: 'Africa/Cairo',
        current: { temp: 24, feelsLike: 25, humidity: 48, wind: 10, code: 1, isDay: true },
        hourly: [{ time: '2026-12-26T12:00', temp: 24, code: 1, rainProb: 5 }],
        daily: [{ date: '2026-12-26', code: 1, max: 25, min: 15, rainProb: 5 }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (String(url).includes('/api/geocode')) {
      return new Response('', { status: 502 });
    }
    if (String(url).includes('geocoding-api.open-meteo.com')) {
      return new Response(JSON.stringify({
        results: [{ name: 'Tanta', admin1: 'Gharbia', country_code: 'EG', latitude: 30.7865, longitude: 31.0004, timezone: 'Africa/Cairo' }]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('', { status: 404 });
  };
  try {
    // BD-39: default local-only / unconsented calls MUST make 0 outbound network requests
    await assert.rejects(
      () => fetchWeather(30.04, 31.23, 'Africa/Cairo', 'https://bloomday.test'),
      (err) => err && err.code === 'WEATHER_LOCAL_ONLY'
    );
    const localCities = await searchCities('Tanta', 'EG', 'en', 'https://bloomday.test');
    assert.deepEqual(localCities, []);
    assert.equal(calls.length, 0);

    // Explicitly opted-in, non-local-only calls use proxy-first then Open-Meteo fallback
    const w = await fetchWeather(30.04, 31.23, 'Africa/Cairo', 'https://bloomday.test', { optedIn: true, localOnly: false });
    assert.equal(w.current.temp, 24);
    assert.equal(w.current.humidity, 48);
    assert.ok(calls[0].startsWith('https://bloomday.test/api/weather'));

    const cities = await searchCities('Tanta', 'EG', 'en', 'https://bloomday.test', { optedIn: true, localOnly: false });
    assert.equal(cities.length, 1);
    assert.equal(cities[0].name, 'Tanta');
    assert.ok(calls.some(u => u.startsWith('https://bloomday.test/api/geocode')));
    assert.ok(calls.some(u => u.includes('geocoding-api.open-meteo.com')));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('v3.2 Worker routes: /api/health v7.2, /api/weather & /api/geocode validation, caching & CORS', async () => {
  const healthRes = await worker.fetch(new Request('https://bloomday.test/api/health'), {}, { waitUntil() {} });
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.version, '10.0');
  assert.equal(health.otaConfigured, true);
  assert.equal(typeof health.voiceConfigured, 'boolean');

  const extEnv = { BLOOM_LOCAL_ONLY: 'false', BLOOM_EXTERNAL_MEDIA: 'true' };
  assert.equal((await worker.fetch(new Request('https://bloomday.test/api/weather'), extEnv, {})).status, 400);
  assert.equal((await worker.fetch(new Request('https://bloomday.test/api/weather?lat=999&lon=31'), extEnv, {})).status, 400);
  assert.equal((await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30&lon=abc'), extEnv, {})).status, 400);
  assert.equal((await worker.fetch(new Request('https://bloomday.test/api/geocode?q=a'), extEnv, {})).status, 400);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const s = String(url);
    if (s.includes('api.open-meteo.com/v1/forecast')) {
      return new Response(JSON.stringify({
        timezone: 'Africa/Cairo',
        current: { temperature_2m: 22.4, apparent_temperature: 23.1, relative_humidity_2m: 55, wind_speed_10m: 14, weather_code: 2, is_day: 1 },
        hourly: { time: ['2026-12-26T10:00'], temperature_2m: [22], weather_code: [2], precipitation_probability: [10] },
        daily: { time: ['2026-12-26'], weather_code: [2], temperature_2m_max: [24], temperature_2m_min: [14], precipitation_probability_max: [15] }
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (s.includes('geocoding-api.open-meteo.com/v1/search')) {
      return new Response(JSON.stringify({
        results: [
          { name: 'Cairo', admin1: 'Illinois', country_code: 'US', latitude: 37.0, longitude: -89.1, timezone: 'America/Chicago' },
          { name: 'Cairo', admin1: 'Cairo', country_code: 'EG', latitude: 30.0444, longitude: 31.2357, timezone: 'Africa/Cairo' }
        ]
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response('', { status: 500 });
  };
  try {
    // Fail-closed default: unflagged env ({}) blocks external weather/geocode with 403
    assert.equal((await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30.04&lon=31.23&tz=auto'), {}, {})).status, 403);
    assert.equal((await worker.fetch(new Request('https://bloomday.test/api/geocode?q=Cairo&cc=EG&lang=en'), {}, {})).status, 403);

    const wRes = await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30.04&lon=31.23&tz=auto'), extEnv, {});
    assert.equal(wRes.status, 200);
    assert.equal(wRes.headers.get('Cache-Control'), 'public, max-age=600');
    assert.equal(wRes.headers.get('Access-Control-Allow-Origin'), '*');
    const wJson = await wRes.json();
    assert.equal(wJson.ok, true);
    assert.equal(wJson.current.temp, 22);
    assert.equal(wJson.current.isDay, true);
    assert.equal(wJson.hourly.length, 1);
    assert.equal(wJson.daily.length, 1);

    const gRes = await worker.fetch(new Request('https://bloomday.test/api/geocode?q=Cairo&cc=EG&lang=en'), extEnv, {});
    assert.equal(gRes.status, 200);
    assert.equal(gRes.headers.get('Cache-Control'), 'public, max-age=3600');
    assert.equal(gRes.headers.get('Access-Control-Allow-Origin'), '*');
    const gJson = await gRes.json();
    assert.equal(gJson.ok, true);
    assert.equal(gJson.results.length, 1);
    assert.equal(gJson.results[0].countryCode, 'EG');

    globalThis.fetch = async () => new Response('', { status: 503 });
    assert.equal((await worker.fetch(new Request('https://bloomday.test/api/weather?lat=30.04&lon=31.23'), extEnv, {})).status, 502);
    assert.equal((await worker.fetch(new Request('https://bloomday.test/api/geocode?q=Cairo'), extEnv, {})).status, 502);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('v4.0 full subdivisions, flagImgHTML escaping, flagcdn URLs & offline alias search', () => {
  assert.ok(getMajorCities('EG', 'en').length >= 27);
  assert.ok(getMajorCities('DZ', 'en').length >= 58);
  assert.ok(getMajorCities('MA', 'en').length >= 55);
  assert.ok(getMajorCities('SA', 'en').length >= 35);
  assert.ok(getMajorCities('IN', 'en').length >= 40);
  assert.ok(getMajorCities('BD', 'en').length >= 64);

  assert.equal(flagUrl('EG'), 'https://flagcdn.com/w40/eg.png');
  const html = flagImgHTML('eg', 'Egypt "<b>&</b>"');
  assert.ok(html.includes('https://flagcdn.com/w40/eg.png'));
  assert.ok(html.includes('&quot;&lt;b&gt;&amp;&lt;/b&gt;&quot;'));
  assert.equal(flagImgHTML('INVALID', 'bad'), '');

  const egHits = searchLocalCities('EG', 'الغربية', 'ar');
  assert.ok(egHits.length >= 1 && egHits[0].en === 'Tanta', `Expected Tanta for الغربية, got ${egHits[0]?.en}`);

  const dzHits = searchLocalCities('DZ', '58', 'en');
  assert.ok(dzHits.length >= 1 && /el meniaa|el menia/i.test(dzHits[0].en), `Expected El Meniaa for 58, got ${dzHits[0]?.en}`);

  const bdHits = searchLocalCities('BD', 'Cox', 'en');
  assert.ok(bdHits.length >= 1 && /cox/i.test(bdHits[0].en), `Expected Cox's Bazar for Cox, got ${bdHits[0]?.en}`);
});

test('v4.0 parseCompanionOutput extracts & sanitizes agentic actions while stripping BLOOM_META', () => {
  const raw = 'تمت إضافة أهدافكِ وتحديث جدولكِ والمخطط الورقي ♡\n<<<BLOOM_META:{"emotion":"calm","intensity":3,"actions":[{"type":"add_goal","title":"Study physics","cat":"study","kind":"time","target":45,"unit":"min","atTime":"10:00","dayOffset":0},{"type":"add_appointment","title":"Doctor visit","startTime":"14:30","endTime":"15:15","location":"Clinic","reminderMins":30},{"type":"set_schedule","dayOffset":0,"replace":false,"items":[{"kind":"goal","title":"Deep review","startTime":"16:00","durationMin":30},{"kind":"appointment","title":"Call Sara","startTime":"18:00"}]},{"type":"update_printable","theme":"sage","layout":"study","includeWater":true,"includeCycle":false},{"type":"invalid_action","title":"Ignored"}]}>>>';
  const out = parseCompanionOutput(raw, 'Plan my day', 'ar');
  assert.ok(!out.text.includes('BLOOM_META'));
  assert.ok(!out.text.includes('add_goal'));
  assert.ok(Array.isArray(out.meta.actions));
  assert.equal(out.meta.actions.length, 4);
  assert.equal(out.meta.actions[0].type, 'add_goal');
  assert.equal(out.meta.actions[0].atTime, '10:00');
  assert.equal(out.meta.actions[1].type, 'add_appointment');
  assert.equal(out.meta.actions[1].startTime, '14:30');
  assert.equal(out.meta.actions[2].type, 'set_schedule');
  assert.equal(out.meta.actions[2].items.length, 2);
  assert.equal(out.meta.actions[3].type, 'update_printable');
  assert.equal(out.meta.actions[3].theme, 'sage');
  assert.equal(out.meta.actions[3].layout, 'study');
});

test('v4.0 POST /api/transcribe returns 400 on empty audio and 200 on mocked Groq Whisper', async () => {
  const emptyForm = new FormData();
  emptyForm.append('file', new Blob([], { type: 'audio/webm' }), 'empty.webm');
  const badRes = await worker.fetch(
    new Request('https://bloomday.test/api/transcribe', { method: 'POST', body: emptyForm }),
    { GROQ_API_KEY: 'gsk-test-mock' },
    { waitUntil() {} }
  );
  assert.equal(badRes.status, 400);

  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('api.groq.com/openai/v1/audio/transcriptions')) {
      return new Response(JSON.stringify({ text: 'عايزة أضيف مذاكرة الساعة 5' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return new Response('', { status: 404 });
  };
  try {
    // Fail-closed default: unflagged env blocks cloud transcription
    const unflaggedForm = new FormData();
    unflaggedForm.append('file', new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'audio/webm' }), 'voice.webm');
    const blockedRes = await worker.fetch(
      new Request('https://bloomday.test/api/transcribe', { method: 'POST', body: unflaggedForm }),
      { GROQ_API_KEY: 'gsk-test-mock' },
      { waitUntil() {} }
    );
    assert.equal(blockedRes.status, 502);

    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'audio/webm' }), 'voice.webm');
    form.append('lang', 'ar');
    form.append('dialect', 'ar-EG');
    const okRes = await worker.fetch(
      new Request('https://bloomday.test/api/transcribe', { method: 'POST', body: form }),
      {
        GROQ_API_KEY: 'gsk-test-mock',
        BLOOM_LOCAL_ONLY: 'false',
        BLOOM_AI_CLOUD: 'true',
        BLOOM_DATA_CLASS: 'public',
        BLOOM_AUDIENCE_AGE: 'adult_18_plus'
      },
      { waitUntil() {} }
    );
    assert.equal(okRes.status, 200);
    const data = await okRes.json();
    assert.equal(data.ok, true);
    assert.equal(data.text, 'عايزة أضيف مذاكرة الساعة 5');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('v4.0 wellness.js symptoms, flow, scheduleAdvice, privacy-off & exportAppointmentICS', () => {
  assert.ok(CYCLE_SYMPTOMS.length >= 6);
  assert.equal(CYCLE_FLOWS.length, 3);

  let w = defWellness();
  w = logPeriodStart(w, '2026-12-24');
  w = logCycleSymptoms(w, '2026-12-26', { flow: 'medium', symptoms: ['cramps', 'fatigue', 'bad_id'] });
  const log = getTodayCycleLog(w, '2026-12-26');
  assert.equal(log.flow, 'medium');
  assert.deepEqual(log.symptoms, ['cramps', 'fatigue']);

  // Still hidden when OFF
  assert.equal(getCycleStatus(w, '2026-12-26', 'ar'), null);

  w.cycleEnabled = true;
  const st = getCycleStatus(w, '2026-12-26', 'en');
  assert.equal(st.phase, 'menstrual');
  assert.ok(typeof st.scheduleAdvice === 'string' && st.scheduleAdvice.length > 10);
  assert.equal(st.todayLog.flow, 'medium');
  assert.deepEqual(st.todayLog.symptoms, ['cramps', 'fatigue']);

  const ics = exportAppointmentICS({
    id: 'ap_1',
    title: 'Dentist Visit',
    start: '14:30',
    end: '15:30',
    location: 'Downtown Clinic',
    reminderMins: 30
  }, '2026-12-26', 'en');
  assert.ok(ics.includes('BEGIN:VCALENDAR'));
  assert.ok(ics.includes('DTSTART:20261226T143000'));
  assert.ok(ics.includes('DTEND:20261226T153000'));
  assert.ok(ics.includes('LOCATION:Downtown Clinic'));
  assert.ok(ics.includes('TRIGGER:-PT30M'));
  assert.ok(ics.includes('SUMMARY:Dentist Visit'));
});

test('v4.0 printable.js defPrintable, syncPrintableFromState, applyPrintablePatch & renderPrintableA4HTML', () => {
  const def = defPrintable('ar');
  assert.equal(def.theme, 'rose');
  assert.equal(def.layout, 'daily');
  assert.equal(def.includeCycle, false);

  const mockState = {
    lang: 'en',
    printable: defPrintable('en'),
    repeats: [{ id: 'r1', t: 'Morning water', rep: true }],
    days: {
      '2026-12-26': {
        goals: [
          { id: 'g1', t: 'Finish report', start: '09:00', done: false, rid: 'r1' },
          { id: 'g2', t: 'Evening walk', start: '18:00', done: true }
        ],
        appointments: [
          { id: 'a1', title: 'Team Sync', start: '11:00', end: '11:45', location: 'Zoom' }
        ]
      }
    }
  };
  const synced = syncPrintableFromState(mockState, null, '2026-12-26', 'en');
  assert.ok(synced.priorities.some(p => p.text === 'Finish report'));
  assert.ok(synced.blocks.some(b => b.text === 'Team Sync' && b.kind === 'appt'));
  assert.ok(synced.habits.some(h => h.text === 'Morning water'));

  const patched = applyPrintablePatch(synced, {
    theme: 'sage',
    layout: 'study',
    includeCycle: true,
    quote: 'Keep going gently'
  });
  assert.equal(patched.theme, 'sage');
  assert.equal(patched.layout, 'study');
  assert.equal(patched.quote, 'Keep going gently');

  const htmlNoCycle = renderPrintableA4HTML(patched, {
    lang: 'en',
    name: 'Nour',
    dateText: 'December 26, 2026',
    locationText: 'Cairo, Egypt',
    flagHtml: flagImgHTML('EG', 'Egypt'),
    weather: { current: { temp: 22, code: 0, isDay: true } },
    cycle: null
  });
  assert.ok(htmlNoCycle.includes('theme-sage'));
  assert.ok(htmlNoCycle.includes('layout-study'));
  assert.ok(htmlNoCycle.includes('flagcdn.com/w40/eg.png'));
  assert.ok(htmlNoCycle.includes('sunny.webp'));
  assert.ok(!htmlNoCycle.includes('a4-cycle'));

  const htmlWithCycle = renderPrintableA4HTML(patched, {
    lang: 'en',
    cycle: { day: 3, phaseLabel: 'Menstrual', scheduleAdvice: 'Take cozy breaks.' }
  });
  assert.ok(htmlWithCycle.includes('a4-cycle'));
  assert.ok(htmlWithCycle.includes('Day 3'));
});
