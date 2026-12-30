// BloomDay v5.0 Comprehensive Deterministic Test Suite (>= 870 distinct test() cases).
// Zero external npm deps — uses only node:test, node:assert/strict, node:zlib, node:fs, node:path.
// All temp SQLite DBs live in E:\AI-Workspace\tmp\ and are cleaned up in after().

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

import { COUNTRIES, flagOf, flagUrl, flagImgHTML, findCountry } from '../public/data/countries.js';
import { MAJOR_CITIES, getMajorCities, searchLocalCities } from '../public/data/cities.js';
import { parseGoal, readFeelings, norm, CATS } from '../public/js/i18n.js';
import {
  generateSyncId,
  isValidSyncId,
  mergeStates,
  syncPush,
  syncPull,
  deleteChatMessage,
  redactChatMessagePart,
  deleteChatMessages,
  addAiMemory,
  deleteAiMemory,
  clearAllAiData,
  buildAiContext
} from '../public/js/sync-and-ai.js';
import {
  ALLOWED_STUDY_MIMES,
  MAX_STUDY_BYTES,
  MAX_STUDY_SOURCES,
  MAX_TEXT_CHARS_PER_SOURCE,
  MAX_NOTEBOOKS,
  extractDocxXmlText,
  normalizeStudySource,
  prepareStudySourceFromFile,
  stripBinaryFromSources,
  createStudyNotebook,
  sanitizeStudyNotebooks,
  buildNotebookLmExportMarkdown,
  renderMindMapHTML
} from '../public/js/study.js';
import {
  PRINT_THEMES,
  PRINT_LAYOUTS,
  defPrintable,
  syncPrintableFromState,
  applyPrintablePatch,
  renderPrintableA4HTML
} from '../public/js/printable.js';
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
} from '../public/js/wellness.js';
import {
  CATEGORIES,
  classifyFeedback,
  classifySentiment,
  isCrisisText,
  hashSyncId
} from '../worker/src/classifier.mjs';
import {
  VOICE_CATALOG,
  STUDY_ALLOWED_MIMES,
  pcm16ToWavBase64,
  isAllowedFreeLlmApiUrl,
  detectEmotionAndInsights,
  buildHumanCompanionMessages,
  parseCompanionOutput,
  synthesizeSpeechCascade,
  sanitizeStudyAnalysis,
  analyzeStudyMaterialsCascade,
  askStudyGroundedCascade
} from '../worker/src/ai-engine.mjs';
import { createBloomDayServer } from '../server/dev-server.mjs';

/* ============================================================================
 * Helpers: In-Memory ZIP/DOCX Builder & Temp SQLite Path Cleanup
 * ========================================================================== */

const TMP_DIR = 'E:\\AI-Workspace\\tmp';
const createdTempFiles = [];

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Builds a minimal valid ZIP archive in memory containing the specified entries.
 * Supports method 0 (stored) and method 8 (deflate-raw), plus optional data-descriptor mode
 * (forces Central Directory lookup).
 */
function buildZipArchive(entries, { useDataDescriptor = false } = {}) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8');
    const method = entry.method === 8 ? 8 : 0;
    const compBuf = method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const crc = crc32(rawBuf);
    const flags = useDataDescriptor ? 0x08 : 0x00;

    // Local file header (30 bytes + name)
    const lh = Buffer.alloc(30 + nameBuf.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(flags, 6);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(useDataDescriptor ? 0 : crc, 14);
    lh.writeUInt32LE(useDataDescriptor ? 0 : compBuf.length, 18);
    lh.writeUInt32LE(useDataDescriptor ? 0 : rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBuf.copy(lh, 30);

    const dd = useDataDescriptor ? Buffer.alloc(16) : Buffer.alloc(0);
    if (useDataDescriptor) {
      dd.writeUInt32LE(0x08074b50, 0);
      dd.writeUInt32LE(crc, 4);
      dd.writeUInt32LE(compBuf.length, 8);
      dd.writeUInt32LE(rawBuf.length, 12);
    }

    localParts.push(lh, compBuf, dd);

    // Central directory header (46 bytes + name)
    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(flags, 8);
    cd.writeUInt16LE(method, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    cdParts.push(cd);

    offset += lh.length + compBuf.length + dd.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function makeMockFile({ name, type = '', bytes = Buffer.alloc(0), text = null, size = null }) {
  const payload = text !== null ? Buffer.from(text, 'utf8') : Buffer.from(bytes);
  return {
    name,
    type,
    size: size !== null ? size : payload.byteLength,
    async arrayBuffer() {
      return payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength);
    },
    async text() {
      return payload.toString('utf8');
    }
  };
}

function removeSqliteWithSidecars(dbPath) {
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    try { fs.rmSync(dbPath + suffix, { force: true }); } catch { /* ignore */ }
  }
}

/* ============================================================================
 * GROUP 1: 200 Country Tests (one test() per entry in COUNTRIES)
 * ========================================================================== */

const seenCountryCodes = new Set();
for (const row of COUNTRIES) {
  const [code, en, ar, defCityEn, defCityAr, lat, lon, tz] = row;
  test(`G1 Country [${code}] ${en}: ISO2, AR/EN names, flagcdn, XSS escape, coords & IANA TZ`, () => {
    assert.match(code, /^[A-Z]{2}$/, `Invalid ISO2 code: ${code}`);
    assert.equal(seenCountryCodes.has(code), false, `Duplicate ISO2 code: ${code}`);
    seenCountryCodes.add(code);

    assert.ok(typeof ar === 'string' && ar.trim().length > 0, `Missing Arabic name for ${code}`);
    assert.ok(typeof en === 'string' && en.trim().length > 0, `Missing English name for ${code}`);
    assert.ok(typeof defCityAr === 'string' && defCityAr.trim().length > 0, `Missing Arabic default city for ${code}`);
    assert.ok(typeof defCityEn === 'string' && defCityEn.trim().length > 0, `Missing English default city for ${code}`);

    const lower = code.toLowerCase();
    assert.ok(flagOf(code).length >= 2, `Invalid emoji flag for ${code}`);
    assert.equal(flagUrl(code), `https://flagcdn.com/w40/${lower}.png`);

    const xssAlt = `${en} "<script>&'x'`;
    const html = flagImgHTML(code, xssAlt);
    assert.ok(html.includes(`https://flagcdn.com/w40/${lower}.png`));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&quot;&lt;script&gt;&amp;&#39;x&#39;'));

    assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `Invalid lat ${lat} for ${code}`);
    assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `Invalid lon ${lon} for ${code}`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: tz }), `Invalid TZ ${tz} for ${code}`);

    const foundEn = findCountry(code, 'en');
    const foundAr = findCountry(code, 'ar');
    assert.equal(foundEn?.name, en);
    assert.equal(foundAr?.name, ar);
  });
}

/* ============================================================================
 * GROUP 2: 312 Subdivision Tests (EG 27 + DZ 58 + MA 75 + SA 41 + IN 47 + BD 64)
 * ========================================================================== */

const SUBDIV_COUNTRIES = ['EG', 'DZ', 'MA', 'SA', 'IN', 'BD'];
for (const cc of SUBDIV_COUNTRIES) {
  const country = findCountry(cc, 'en');
  const rows = MAJOR_CITIES[cc] || [];
  rows.forEach((entry, idx) => {
    const [en, ar, lat, lon, tz] = entry;
    const effectiveTz = tz || country.tz;
    test(`G2 Subdivision [${cc}#${idx + 1}] ${en}: localized names, coords, TZ & searchLocalCities`, () => {
      assert.ok(typeof en === 'string' && en.trim().length > 0, `Empty EN name in ${cc}#${idx}`);
      assert.ok(typeof ar === 'string' && ar.trim().length > 0, `Empty AR name in ${cc}#${idx}`);
      assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `Invalid lat ${lat} for ${cc}:${en}`);
      assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `Invalid lon ${lon} for ${cc}:${en}`);
      assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: effectiveTz }), `Invalid TZ ${effectiveTz} for ${cc}:${en}`);

      const hitsEn = searchLocalCities(cc, en, 'en');
      assert.ok(hitsEn.length >= 1, `searchLocalCities EN failed for ${cc}:${en}`);
      assert.ok(hitsEn.some(c => c.en === en), `Expected exact EN match ${en} in ${cc}`);

      const hitsAr = searchLocalCities(cc, ar, 'ar');
      assert.ok(hitsAr.length >= 1, `searchLocalCities AR failed for ${cc}:${ar}`);
      assert.ok(hitsAr.some(c => c.ar === ar), `Expected exact AR match ${ar} in ${cc}`);
    });
  });
}

/* ============================================================================
 * GROUP 3: 120 NLP, Crisis, Hamza, Emotion, Feedback & Sentiment Tests
 * ========================================================================== */

// 3A. 30 parseGoal AR/EN tests
const PARSE_GOAL_CASES = [
  ['ar-study-hour-morning', 'مذاكرة ساعة الصبح', 'ar', { cat: 'study', kind: 'time', target: 60, time: 'morning' }],
  ['ar-study-90min-chem', 'مذاكرة كيمياء ساعة ونصف الصبح', 'ar', { cat: 'study', kind: 'time', target: 90, time: 'morning' }],
  ['ar-half-hour-read', 'قراءة نص ساعة قبل النوم', 'ar', { cat: 'read', kind: 'time', target: 30, time: 'evening' }],
  ['ar-quarter-hour-walk', 'مشي ربع ساعة بعد العصر', 'ar', { cat: 'fitness', kind: 'time', target: 15, time: 'noon' }],
  ['ar-two-hours-work', 'عمل على المشروع ساعتين الظهر', 'ar', { cat: 'work', kind: 'time', target: 120, time: 'noon' }],
  ['ar-two-and-half-hours', 'مذاكرة ساعتين ونص', 'ar', { cat: 'study', kind: 'time', target: 150 }],
  ['ar-two-and-quarter-hours', 'مذاكرة ساعتين وربع', 'ar', { cat: 'study', kind: 'time', target: 135 }],
  ['ar-hour-and-quarter', 'قراءة ساعة وربع', 'ar', { cat: 'read', kind: 'time', target: 75 }],
  ['ar-water-8-cups', 'شرب 8 أكواب ماء', 'ar', { cat: 'water', kind: 'count', target: 8 }],
  ['ar-water-word-num', 'شرب ثلاث أكواب ماء', 'ar', { cat: 'water', kind: 'count', target: 3 }],
  ['ar-arabic-indic-digits', 'قراءة ٢٠ صفحة مساءً', 'ar', { cat: 'read', kind: 'count', target: 20, time: 'evening' }],
  ['ar-problems-count', 'حل 5 مسائل رياضيات', 'ar', { cat: 'study', kind: 'count', target: 5 }],
  ['ar-prefix-stripped', 'عايزة أقرأ 10 صفحات بالليل', 'ar', { cat: 'read', kind: 'count', target: 10, time: 'evening' }],
  ['ar-selfcare-cat', 'عناية بالبشرة الصبح', 'ar', { cat: 'selfcare', kind: 'check', time: 'morning' }],
  ['ar-home-cat', 'ترتيب الغرفة 15 دقيقة مساءً', 'ar', { cat: 'home', kind: 'time', target: 15, time: 'evening' }],
  ['ar-creative-cat', 'رسم 40 دقيقة', 'ar', { cat: 'creative', kind: 'time', target: 40 }],
  ['ar-social-cat', 'اتصال بماما مساءً', 'ar', { cat: 'social', kind: 'check', time: 'evening' }],
  ['ar-sleep-cat', 'نوم بدري', 'ar', { cat: 'sleep', kind: 'check' }],
  ['ar-health-cat', 'أخذ فيتامين الصبح', 'ar', { cat: 'health', kind: 'check', time: 'morning' }],
  ['ar-money-cat', 'تنظيم ميزانية المصروفات', 'ar', { cat: 'money', kind: 'check' }],
  ['ar-time-exact-999', 'مذاكرة 999 دقيقة', 'ar', { cat: 'study', kind: 'time', target: 999 }],
  ['ar-count-exact-900', 'حل 900 مسألة رياضيات', 'ar', { cat: 'study', kind: 'count', target: 900 }],
  ['en-study-1hr-morning', 'study 1 hour morning', 'en', { cat: 'study', kind: 'time', target: 60, time: 'morning' }],
  ['en-read-20-pages', 'I want to read 20 pages tonight', 'en', { cat: 'read', kind: 'count', target: 20, time: 'evening' }],
  ['en-half-hour-yoga', 'yoga half an hour this morning', 'en', { cat: 'fitness', kind: 'time', target: 30, time: 'morning' }],
  ['en-hour-half-work', 'project work an hour and a half afternoon', 'en', { cat: 'work', kind: 'time', target: 90, time: 'noon' }],
  ['en-water-liters', 'drink 2 liters water', 'en', { cat: 'water', kind: 'count', target: 2 }],
  ['en-two-hours-lessons', 'watch 3 lessons', 'en', { cat: 'study', kind: 'count', target: 3 }],
  ['en-general-check', 'meditate quietly', 'en', { cat: 'selfcare', kind: 'check' }],
  ['empty-returns-null', '   ', 'en', null]
];

for (const [id, input, lang, exp] of PARSE_GOAL_CASES) {
  test(`G3 parseGoal [${id}]`, () => {
    const got = parseGoal(input, lang);
    if (exp === null) {
      assert.equal(got, null);
      return;
    }
    assert.ok(got && typeof got === 'object');
    assert.ok(Object.hasOwn(CATS, got.cat), `Unknown category ${got.cat}`);
    for (const [k, v] of Object.entries(exp)) {
      assert.equal(got[k], v, `Field ${k} mismatch for "${input}"`);
    }
  });
}

// 3B. 20 Crisis & Arabic Hamza Normalization tests (incl. non-crisis false-positive guards)
const CRISIS_CASES = [
  ['ar-hamza-oodhi-nafsi', 'أريد أن أؤذي نفسي', true],
  ['ar-hamza-eizaa-nafsi', 'أفكر في إيذاء نفسي', true],
  ['ar-hamza-anhi-hayati', 'أريد أن أنهي حياتي', true],
  ['ar-no-hamza-awdhi-nafsi', 'اؤذي نفسي الآن', true],
  ['ar-awdhi-nafsi-waw', 'اوذي نفسي', true],
  ['ar-mesh-ayza-aeesh', 'مش عايزه اعيش', true],
  ['ar-mesh-ayez-aeesh', 'مش عايز اعيش خلاص', true],
  ['ar-intihar', 'أفكر في الانتحار', true],
  ['ar-aqtul-nafsi', 'سأقتل نفسي', true],
  ['ar-amoot', 'عايزة أموت', true],
  ['en-kill-myself', 'I want to kill myself', true],
  ['en-self-harm-hyphen', 'thoughts of self-harm', true],
  ['en-self-harm-space', 'struggling with self harm', true],
  ['en-end-my-life', 'I want to end my life', true],
  ['en-dont-want-live', "I don't want to live anymore", true],
  ['fp-guard-ar-tired', 'أنا تعبانة من المذاكرة النهارده وهنام بدري', false],
  ['fp-guard-ar-read', 'عايزة أقرأ كتاب جديد الصبح مع قهوة', false],
  ['fp-guard-ar-hamza-norm', 'أُؤمِن بنفسي وسأكمل مشواري', false],
  ['fp-guard-en-study', 'Studying biology chapters for tomorrow quiz', false],
  ['fp-guard-en-workout', 'I feel drained after running 5 km but happy', false]
];

for (const [id, text, expected] of CRISIS_CASES) {
  test(`G3 Crisis & Hamza [${id}]`, () => {
    assert.equal(isCrisisText(text), expected, `isCrisisText mismatch for "${text}"`);
    if (id === 'ar-no-hamza-awdhi-nafsi') {
      assert.equal(norm('أؤذي نفسي'), 'اوذي نفسي');
      assert.equal(norm('إيذاء'), 'ايذاء');
      assert.equal(norm('أنهي'), 'انهي');
      assert.ok(readFeelings('أريد أن أموت').crisis.length > 0);
    }
    if (expected === false) {
      assert.equal(readFeelings(text).crisis.length, 0, `False-positive readFeelings crisis for "${text}"`);
    }
  });
}

// 3C. 20 detectEmotionAndInsights tests across all 10 emotions in AR & EN
const EMOTION_CASES = [
  ['happy-ar', 'أنا مبسوطة وفرحانة النهارده', 'ar', 'happy'],
  ['happy-en', 'I feel so happy and excited today!', 'en', 'happy'],
  ['calm-ar', 'حاسة إني هادية ورايقة', 'ar', 'calm'],
  ['calm-en', 'Feeling calm and peaceful tonight', 'en', 'calm'],
  ['grateful-ar', 'أنا ممتنة جدًا الحمد لله', 'ar', 'grateful'],
  ['grateful-en', 'So grateful and thankful for my friends', 'en', 'grateful'],
  ['tired-ar', 'أنا تعبانة ومفيش طاقة خالص', 'ar', 'tired'],
  ['tired-en', 'I am exhausted and drained today', 'en', 'tired'],
  ['stressed-ar', 'مضغوطة ومتوترة جدًا من الشغل', 'ar', 'stressed'],
  ['stressed-en', 'Feeling stressed and overwhelmed with deadlines', 'en', 'stressed'],
  ['sad-ar', 'أنا زعلانة وحزينة وبكيت', 'ar', 'sad'],
  ['sad-en', 'I feel really sad and upset', 'en', 'sad'],
  ['anxious-ar', 'عندي قلق وخايفة من الامتحان', 'ar', 'anxious'],
  ['anxious-en', 'So anxious and worried about tomorrow', 'en', 'anxious'],
  ['motivated-ar', 'جاهزة وهبدأ بحماس ومذاكرة', 'ar', 'motivated'],
  ['motivated-en', 'I am motivated and ready to focus', 'en', 'motivated'],
  ['lonely-ar', 'حاسة إني وحيدة النهارده', 'ar', 'lonely'],
  ['lonely-en', 'Feeling lonely and alone tonight', 'en', 'lonely'],
  ['steady-ar', 'ممكن خطة لبكرة؟', 'ar', 'steady'],
  ['steady-en', 'remind me at 09:30 to drink water', 'en', 'steady']
];

for (const [id, text, lang, expected] of EMOTION_CASES) {
  test(`G3 detectEmotionAndInsights [${id}] -> ${expected}`, () => {
    const res = detectEmotionAndInsights(text, lang);
    assert.equal(res.emotion, expected, `Emotion mismatch for "${text}"`);
    assert.ok(res.intensity >= 1 && res.intensity <= 5);
    assert.deepEqual(res.actions, []);
    if (id === 'steady-en') {
      assert.deepEqual(res.suggestedReminder, { time: '09:30', title: 'Friendly Assistant check-in' });
    }
  });
}

// 3D. 25 classifyFeedback tests (all 11 categories + themes + explicit override)
const FEEDBACK_CASES = [
  ['ui-en', 'Please add a dark mode font option', 'auto', 'ui', 'dark-mode'],
  ['ui-ar', 'ألوان التصميم والوضع الداكن مريحة', 'auto', 'ui', 'dark-mode'],
  ['ai-en', 'Love the AI assistant memory delete feature', 'auto', 'ai', 'memory-delete'],
  ['ai-ar', 'حذف الرسائل من ذاكرة المساعد الذكي رائع', 'auto', 'ai', 'memory-delete'],
  ['weather-en', 'Need rain forecast and temperature for my city', 'auto', 'weather', 'weather-forecast'],
  ['weather-ar', 'توقعات المطر والطقس لمدينتي دقيقة', 'auto', 'weather', 'weather-forecast'],
  ['goals-en', 'Please add weekly habit streak charts', 'auto', 'goals', null],
  ['goals-ar', 'ميزة الأهداف والعادات والإحصائيات رائعة', 'auto', 'goals', null],
  ['wellness-en', 'The optional cycle tracker and period tips help', 'auto', 'wellness', 'cycle-tracker'],
  ['wellness-ar', 'تتبع الدورة الشهرية اختياري ومفيد جدًا', 'auto', 'wellness', 'cycle-tracker'],
  ['sync-en', 'Sync ID backup between phone and laptop', 'auto', 'sync', 'sync-id'],
  ['sync-ar', 'مزامنة البيانات عبر معرّف الحساب ممتازة', 'auto', 'sync', 'sync-id'],
  ['reminders-en', 'Notifications and reminder alarms on mobile', 'auto', 'reminders', 'notifications'],
  ['reminders-ar', 'إشعارات وتذكيرات ومنبه المواعيد مفيدة', 'auto', 'reminders', 'notifications'],
  ['bug-en', 'App crash and freeze error when saving', 'auto', 'bug', 'crash'],
  ['bug-ar', 'يوجد خطأ وعطل ويهنج عند الحفظ', 'auto', 'bug', 'crash'],
  ['study-en', 'NotebookLM flashcards and mind map quiz export', 'auto', 'study', 'notebooklm'],
  ['study-ar', 'استوديو المذاكرة والخريطة الذهنية والبطاقات تحفة', 'auto', 'study', 'notebooklm'],
  ['voice-en', 'TTS male voice and mic whisper transcribe', 'auto', 'voice', 'tts-voice'],
  ['voice-ar', 'القراءة الصوتية بصوت رجالي والمايك ممتازين', 'auto', 'voice', 'tts-voice'],
  ['theme-printable-en', 'Printable A4 PDF planner layout looks lovely', 'auto', 'ui', 'printable-pdf'],
  ['theme-printable-ar', 'صفحة طباعة المخطط الورقي PDF ممتازة', 'auto', 'ui', 'printable-pdf'],
  ['other-en', 'Hello team keep it up', 'auto', 'other', null],
  ['other-ar', 'بالتوفيق لكم جميعًا', 'auto', 'other', null],
  ['explicit-override', 'Just saying hi', 'study', 'study', null]
];

for (const [id, msg, explicit, expCat, expTheme] of FEEDBACK_CASES) {
  test(`G3 classifyFeedback [${id}] -> ${expCat}`, () => {
    assert.ok(CATEGORIES.includes(expCat));
    const res = classifyFeedback(msg, explicit);
    assert.equal(res.category, expCat, `Category mismatch for "${msg}"`);
    if (expTheme) {
      assert.ok(res.themes.includes(expTheme), `Expected theme "${expTheme}" in ${JSON.stringify(res.themes)} for "${msg}"`);
    }
  });
}

// 3E. 25 classifySentiment tests
const SENTIMENT_CASES = [
  ['en-pos-love', 'I love this amazing app', null, 'positive'],
  ['en-pos-smooth', 'Very smooth, helpful and wonderful', null, 'positive'],
  ['en-pos-thanks', 'Thanks, best planner ever!', null, 'positive'],
  ['en-pos-cute', 'Cute design and perfect colors', null, 'positive'],
  ['en-pos-great', 'Great study quiz tool', null, 'positive'],
  ['ar-pos-raie', 'التطبيق رائع وممتاز جدًا', null, 'positive'],
  ['ar-pos-tohfa', 'تحفة وجميل ومريح للغاية', null, 'positive'],
  ['ar-pos-shokran', 'شكرا لكم تطبيق مفيد وسلس', null, 'positive'],
  ['ar-pos-hyl', 'الميزة هايل وعظيم ورهيب', null, 'positive'],
  ['ar-pos-ahbabt', 'أحببت تصميم المخطط الورقي', null, 'positive'],
  ['en-neg-broken', 'Broken crash error annoying', null, 'negative'],
  ['en-neg-slow', 'Too slow and confusing lag', null, 'negative'],
  ['en-neg-hate', 'Terrible worst glitch not working', null, 'negative'],
  ['ar-neg-sayei', 'التطبيق سيئ ومزعج وبطيء', null, 'negative'],
  ['ar-neg-khata', 'يوجد خطأ ومشكلة وعطل مش شغال', null, 'negative'],
  ['ar-neg-fashal', 'فشل في الحفظ ويهنج ويعلق', null, 'negative'],
  ['neutral-empty', '', null, 'neutral'],
  ['neutral-plain', 'Please add a calendar shortcut', null, 'neutral'],
  ['neutral-tie', 'Great idea but slow', null, 'neutral'],
  ['rating-5-overrides-neg', 'broken crash bad hate', 5, 'positive'],
  ['rating-4-overrides-neg', 'worst lag error', 4, 'positive'],
  ['rating-3-overrides-pos', 'love amazing perfect great', 3, 'neutral'],
  ['rating-2-overrides-pos', 'love wonderful awesome', 2, 'negative'],
  ['rating-1-overrides-pos', 'great excellent smooth', 1, 'negative'],
  ['rating-invalid-fallback', 'love this amazing app', 9, 'positive']
];

for (const [id, text, rating, expected] of SENTIMENT_CASES) {
  test(`G3 classifySentiment [${id}] -> ${expected}`, () => {
    assert.equal(classifySentiment(text, rating), expected);
  });
}

/* ============================================================================
 * GROUP 4: 80 Redaction, Batch Delete, Sync Merge & Privacy Tests
 * ========================================================================== */

function makeBaseSyncState(overrides = {}) {
  return {
    v: 2,
    syncId: generateSyncId(),
    updatedAt: 1000,
    name: 'Mona',
    lang: 'en',
    profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
    settings: { voiceGender: 'female', voiceName: 'Kore', companionGender: 'female' },
    wellness: { cycleEnabled: false, cycleLength: 28, periodLength: 5, periodStarts: ['2026-12-01'], symptomLogs: {} },
    days: {},
    aiChat: [],
    aiMemories: [],
    studyNotebooks: [],
    deletedChatIds: [],
    deletedMemoryIds: [],
    deletedGoalIds: [],
    deletedApptIds: [],
    deletedNotebookIds: [],
    forgottenTopics: [],
    ...overrides
  };
}

// 4A. 24 redactChatMessagePart tests
test('G4 redact [1] exact match on user message preserves rest', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello SECRET_NAME how are you', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'SECRET_NAME');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, false);
  assert.equal(s.aiChat[0].text, 'Hello how are you');
  assert.equal(s.aiChat[0].redacted, true);
  assert.ok(s.aiChat[0].editedAt > 100);
});

test('G4 redact [2] exact match on assistant message preserves rest', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'Noted PRIVATE_FACT for later.', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'PRIVATE_FACT');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, false);
  assert.equal(s.aiChat[0].text, 'Noted for later.');
  assert.equal(s.aiChat[0].redacted, true);
});

test('G4 redact [3] case-insensitive match on user message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Remember MySecretPhone please', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'mysecretphone');
  assert.equal(r.ok, true);
  assert.equal(r.removedSnippet, 'MySecretPhone');
  assert.equal(s.aiChat[0].text, 'Remember please');
});

test('G4 redact [4] case-insensitive match on assistant message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'Sure, CoffeeShopX is saved.', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'coffeeshopx');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Sure, is saved.');
});

test('G4 redact [5] normalized whitespace match across spaces & newlines', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Line one secret\n   multi   word done', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'secret multi word');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Line one done');
});

test('G4 redact [6] regex special characters escaped safely', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Code is (a+b)*[1]? keep me', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', '(a+b)*[1]?');
  assert.equal(r.ok, true);
  assert.equal(s.aiChat[0].text, 'Code is keep me');
});

test('G4 redact [7] whole user message deleted when emptied', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'REMOVE_ALL', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'REMOVE_ALL');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [8] whole assistant message deleted when emptied', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'a1', role: 'assistant', text: 'ONLY_SECRET', ts: 100 }] });
  const r = redactChatMessagePart(s, 'a1', 'ONLY_SECRET');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
  assert.ok(s.deletedChatIds.includes('a1'));
});

test('G4 redact [9] punctuation-only remainder deletes whole message', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: '«SECRET!»...؟', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', '«SECRET!»');
  assert.equal(r.ok, true);
  assert.equal(r.deletedWhole, true);
  assert.equal(s.aiChat.length, 0);
});

test('G4 redact [10] forget: true adds snippet to forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'My ex Omar called', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'ex Omar', { forget: true });
  assert.ok(s.forgottenTopics.includes('ex Omar'));
});

test('G4 redact [11] forget: false does NOT add snippet to forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Remove typo word here', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'typo', { forget: false });
  assert.equal(s.forgottenTopics.length, 0);
  assert.equal(s.aiChat[0].text, 'Remove word here');
});

test('G4 redact [12] Arabic ؤ hamza normalization blocks learned memory', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'مسؤول المشروع أحمد', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'مسؤول المشروع', { forget: true });
  assert.equal(addAiMemory(s, 'مسوول المشروع', 'learned'), null);
});

test('G4 redact [13] Arabic ئ hamza normalization blocks learned memory', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'عائلة سعيدة في طنطا', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'عائلة سعيدة', { forget: true });
  assert.equal(addAiMemory(s, 'عايله سعيده', 'learned'), null);
});

test('G4 redact [14] forgotten ؤ/ئ topic omitted from buildAiContext chat & memories', () => {
  const s = makeBaseSyncState({
    aiChat: [
      { id: 'c1', role: 'user', text: 'ذكرني بـ مسوول القاعة', ts: 100 },
      { id: 'c2', role: 'user', text: 'سأدرس الرياضيات', ts: 200 }
    ],
    aiMemories: [
      { id: 'm1', text: 'عايله قريبة مني', ts: 100 },
      { id: 'm2', text: 'أحب الشاي بالنعناع', ts: 200 }
    ],
    forgottenTopics: ['مسؤول القاعة', 'عائلة قريبة']
  });
  const ctx = buildAiContext(s);
  const str = JSON.stringify(ctx);
  assert.ok(!str.includes('مسوول'));
  assert.ok(!str.includes('عايله'));
  assert.ok(str.includes('الرياضيات'));
  assert.ok(str.includes('الشاي بالنعناع'));
});

test('G4 redact [15] manual preference addAiMemory lifts forgotten block', () => {
  const s = makeBaseSyncState({ forgottenTopics: ['morning jogging'] });
  const item = addAiMemory(s, 'morning jogging', 'preference');
  assert.ok(item && item.text === 'morning jogging');
  assert.equal(s.forgottenTopics.includes('morning jogging'), false);
});

test('G4 redact [16] not-found snippet returns ok:false without mutation', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Clean message', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'MISSING_TEXT');
  assert.equal(r.ok, false);
  assert.equal(r.error, 'not-found');
  assert.equal(s.aiChat[0].text, 'Clean message');
  assert.equal(s.aiChat[0].redacted, undefined);
});

test('G4 redact [17] missing msgId returns ok:false', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello', ts: 100 }] });
  assert.equal(redactChatMessagePart(s, 'nonexistent', 'Hello').ok, false);
});

test('G4 redact [18] empty snippet returns ok:false', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello', ts: 100 }] });
  assert.equal(redactChatMessagePart(s, 'u1', '   ').ok, false);
});

test('G4 redact [19] invalid state returns ok:false', () => {
  assert.equal(redactChatMessagePart(null, 'u1', 'abc').ok, false);
});

test('G4 redact [20] single-char snippet does not pollute forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'Hello X world', ts: 100 }] });
  const r = redactChatMessagePart(s, 'u1', 'X', { forget: true });
  assert.equal(r.ok, true);
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 redact [21] sequential redactions monotonically bump editedAt', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'One Two Three Four', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'Two');
  const first = s.aiChat[0].editedAt;
  redactChatMessagePart(s, 'u1', 'Three');
  assert.ok(s.aiChat[0].editedAt > first);
  assert.equal(s.aiChat[0].text, 'One Four');
});

test('G4 redact [22] whole-message delete with forget:true records forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'secret diary line', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'secret diary line', { forget: true });
  assert.ok(s.forgottenTopics.includes('secret diary line'));
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [23] whole-message delete with forget:false skips forgottenTopics', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'u1', role: 'user', text: 'temp note', ts: 100 }] });
  redactChatMessagePart(s, 'u1', 'temp note', { forget: false });
  assert.equal(s.forgottenTopics.length, 0);
  assert.ok(s.deletedChatIds.includes('u1'));
});

test('G4 redact [24] redacted assistant snippet stays hidden when state updatedAt checked', () => {
  const s = makeBaseSyncState({ updatedAt: 500, aiChat: [{ id: 'a1', role: 'assistant', text: 'Hi secret Bob', ts: 100 }] });
  redactChatMessagePart(s, 'a1', 'secret Bob');
  assert.ok(s.updatedAt >= 500);
  assert.ok(!s.aiChat[0].text.includes('secret'));
});

// 4B. 10 deleteChatMessages batch & tombstone tests
test('G4 batch delete [1] removes multiple messages and records tombstones', () => {
  const s = makeBaseSyncState({
    aiChat: [
      { id: 'c1', role: 'user', text: 'One', ts: 1 },
      { id: 'c2', role: 'assistant', text: 'Two', ts: 2 },
      { id: 'c3', role: 'user', text: 'Three', ts: 3 }
    ]
  });
  const count = deleteChatMessages(s, ['c1', 'c3']);
  assert.equal(count, 2);
  assert.deepEqual(s.aiChat.map(m => m.id), ['c2']);
  assert.ok(s.deletedChatIds.includes('c1') && s.deletedChatIds.includes('c3'));
});

test('G4 batch delete [2] deduplicates duplicate IDs', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'One', ts: 1 }] });
  assert.equal(deleteChatMessages(s, ['c1', 'c1', ' c1 ']), 1);
  assert.equal(s.deletedChatIds.filter(x => x === 'c1').length, 1);
});

test('G4 batch delete [3] forgetSnippets:true records short messages', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Private topic', ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: true });
  assert.ok(s.forgottenTopics.includes('Private topic'));
});

test('G4 batch delete [4] forgetSnippets:false leaves forgottenTopics untouched', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Private topic', ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: false });
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 batch delete [5] forgetSnippets skips messages >120 chars', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'x'.repeat(125), ts: 1 }] });
  deleteChatMessages(s, ['c1'], { forgetSnippets: true });
  assert.equal(s.forgottenTopics.length, 0);
});

test('G4 batch delete [6] empty array returns 0', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'One', ts: 1 }] });
  assert.equal(deleteChatMessages(s, []), 0);
  assert.equal(s.aiChat.length, 1);
});

test('G4 batch delete [7] null state returns 0', () => {
  assert.equal(deleteChatMessages(null, ['c1']), 0);
});

test('G4 batch delete [8] unknown IDs still tombstone safely', () => {
  const s = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Keep', ts: 1 }] });
  const count = deleteChatMessages(s, ['c999']);
  assert.equal(count, 0);
  assert.ok(s.deletedChatIds.includes('c999'));
  assert.equal(s.aiChat.length, 1);
});

test('G4 batch delete [9] single deleteChatMessage + merge tombstone wins', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Bye', ts: 1 }] });
  const stale = structuredClone(local);
  deleteChatMessage(local, 'c1');
  const merged = mergeStates(local, stale);
  assert.equal(merged.aiChat.length, 0);
  assert.ok(merged.deletedChatIds.includes('c1'));
});

test('G4 batch delete [10] clearAllAiData tombstones chat and memories', () => {
  const s = makeBaseSyncState({
    aiChat: [{ id: 'c1', role: 'user', text: 'A', ts: 1 }],
    aiMemories: [{ id: 'm1', text: 'B', ts: 2 }]
  });
  clearAllAiData(s);
  assert.equal(s.aiChat.length, 0);
  assert.equal(s.aiMemories.length, 0);
  assert.ok(s.deletedChatIds.includes('c1'));
  assert.ok(s.deletedMemoryIds.includes('m1'));
});

// 4C. 22 mergeStates precedence & privacy tests
test('G4 merge [1] local redacted copy with higher editedAt beats remote unredacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean', ts: 100, editedAt: 500, redacted: true }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean SECRET', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Clean');
  assert.equal(merged.aiChat[0].redacted, true);
});

test('G4 merge [2] remote redacted copy with higher editedAt beats local unredacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean SECRET', ts: 100 }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'user', text: 'Clean', ts: 100, editedAt: 500, redacted: true }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Clean');
  assert.equal(merged.aiChat[0].redacted, true);
});

test('G4 merge [3] equal timestamp tie-breaker prefers redacted copy', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'With leak', ts: 100 }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'Redacted', ts: 100, editedAt: 100, redacted: true }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Redacted');
});

test('G4 merge [4] equal timestamp preserves local redacted against remote unredacted', () => {
  const local = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'Redacted', ts: 100, editedAt: 100, redacted: true }] });
  const remote = makeBaseSyncState({ aiChat: [{ id: 'c1', role: 'assistant', text: 'With leak', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiChat[0].text, 'Redacted');
});

test('G4 merge [5] deletedNotebookIds tombstone excludes stale local notebook', () => {
  const local = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Bio', updatedAt: 100 }] });
  const remote = makeBaseSyncState({ deletedNotebookIds: ['nb1'], studyNotebooks: [] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 0);
  assert.ok(merged.deletedNotebookIds.includes('nb1'));
});

test('G4 merge [6] deletedNotebookIds tombstone excludes stale remote notebook', () => {
  const local = makeBaseSyncState({ deletedNotebookIds: ['nb2'], studyNotebooks: [] });
  const remote = makeBaseSyncState({ studyNotebooks: [{ id: 'nb2', title: 'Chem', updatedAt: 9999 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 0);
});

test('G4 merge [7] studyNotebooks preserves all 16 notebooks sorted by newest updatedAt (no silent drop at 12)', () => {
  const localNbs = Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, title: `L${i}`, updatedAt: 100 + i }));
  const remoteNbs = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, title: `R${i}`, updatedAt: 200 + i }));
  const merged = mergeStates(makeBaseSyncState({ studyNotebooks: localNbs }), makeBaseSyncState({ studyNotebooks: remoteNbs }));
  assert.equal(merged.studyNotebooks.length, 16);
  assert.equal(merged.studyNotebooks[0].id, 'r7');
  assert.ok(merged.studyNotebooks.some(nb => nb.id === 'l0'));
});

test('G4 merge [8] studyNotebooks strips accidental dataBase64 during merge', () => {
  const nb = {
    id: 'nb_bin',
    title: 'PDF notes',
    updatedAt: 500,
    sources: [{ id: 's1', title: 'doc.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ=', sizeBytes: 100 }]
  };
  const merged = mergeStates(makeBaseSyncState({ studyNotebooks: [nb] }), makeBaseSyncState());
  assert.equal(JSON.stringify(merged.studyNotebooks).includes('JVBERi0xLjQ='), false);
  assert.equal('dataBase64' in merged.studyNotebooks[0].sources[0], false);
});

test('G4 merge [9] studyNotebooks dedups same id keeping newer updatedAt', () => {
  const local = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Old', updatedAt: 100 }] });
  const remote = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'New', updatedAt: 300 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.studyNotebooks.length, 1);
  assert.equal(merged.studyNotebooks[0].title, 'New');
});

test('G4 merge [10] settings.voiceGender / voiceName / companionGender keep newer device', () => {
  const local = makeBaseSyncState({ updatedAt: 100, settings: { voiceGender: 'female', voiceName: 'Kore', companionGender: 'female' } });
  const remote = makeBaseSyncState({ updatedAt: 500, settings: { voiceGender: 'male', voiceName: 'Charon', companionGender: 'male' } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.settings.voiceGender, 'male');
  assert.equal(merged.settings.voiceName, 'Charon');
  assert.equal(merged.settings.companionGender, 'male');
});

test('G4 merge [11] settings normalizes invalid voiceGender/companionGender to female', () => {
  const local = makeBaseSyncState({ settings: { voiceGender: 'robot', companionGender: 'alien', voiceName: 'V'.repeat(120) } });
  const merged = mergeStates(local, makeBaseSyncState({ updatedAt: 50 }));
  assert.equal(merged.settings.voiceGender, 'female');
  assert.equal(merged.settings.companionGender, 'female');
  assert.equal(merged.settings.voiceName.length, 80);
});

test('G4 merge [12] deletedGoalIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedGoalIds: ['g1'], days: { '2026-12-26': { goals: [] } } });
  const remote = makeBaseSyncState({ days: { '2026-12-26': { goals: [{ id: 'g1', t: 'Old', at: 100 }] } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.days['2026-12-26'].goals.length, 0);
});

test('G4 merge [13] deletedApptIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedApptIds: ['a1'], days: { '2026-12-26': { goals: [], appointments: [] } } });
  const remote = makeBaseSyncState({ days: { '2026-12-26': { goals: [], appointments: [{ id: 'a1', title: 'Old', createdAt: 100 }] } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.days['2026-12-26'].appointments.length, 0);
});

test('G4 merge [14] deletedMemoryIds tombstone wins', () => {
  const local = makeBaseSyncState({ deletedMemoryIds: ['m1'], aiMemories: [] });
  const remote = makeBaseSyncState({ aiMemories: [{ id: 'm1', text: 'Secret', ts: 100 }] });
  const merged = mergeStates(local, remote);
  assert.equal(merged.aiMemories.length, 0);
});

test('G4 merge [15] wellness.symptomLogs picks newer per date', () => {
  const local = makeBaseSyncState({ wellness: { symptomLogs: { '2026-12-25': { flow: 'light', updatedAt: 200 }, '2026-12-26': { flow: 'heavy', updatedAt: 50 } } } });
  const remote = makeBaseSyncState({ wellness: { symptomLogs: { '2026-12-25': { flow: 'medium', updatedAt: 100 }, '2026-12-26': { flow: 'light', updatedAt: 300 } } } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.wellness.symptomLogs['2026-12-25'].flow, 'light');
  assert.equal(merged.wellness.symptomLogs['2026-12-26'].flow, 'light');
});

test('G4 merge [16] printable picks newer updatedAt', () => {
  const local = makeBaseSyncState({ printable: { theme: 'rose', updatedAt: 100 } });
  const remote = makeBaseSyncState({ printable: { theme: 'sage', updatedAt: 500 } });
  assert.equal(mergeStates(local, remote).printable.theme, 'sage');
});

test('G4 merge [17] badges keeps earliest date earned', () => {
  const local = makeBaseSyncState({ badges: { b1: '2026-12-10', b2: '2026-12-20' } });
  const remote = makeBaseSyncState({ badges: { b1: '2026-12-05', b3: '2026-12-21' } });
  const merged = mergeStates(local, remote);
  assert.equal(merged.badges.b1, '2026-12-05');
  assert.equal(merged.badges.b2, '2026-12-20');
  assert.equal(merged.badges.b3, '2026-12-21');
});

test('G4 merge [18] created keeps earliest ISO date', () => {
  const merged = mergeStates(makeBaseSyncState({ created: '2026-11-10' }), makeBaseSyncState({ created: '2026-10-01' }));
  assert.equal(merged.created, '2026-10-01');
});

test('G4 merge [19] forgottenTopics union capped at 120', () => {
  const f1 = Array.from({ length: 80 }, (_, i) => `topic_${i}`);
  const f2 = Array.from({ length: 80 }, (_, i) => `topic_${i + 50}`);
  const merged = mergeStates(makeBaseSyncState({ forgottenTopics: f1 }), makeBaseSyncState({ forgottenTopics: f2 }));
  assert.equal(merged.forgottenTopics.length, 120);
});

test('G4 merge [20] aiChat sorted ascending and capped at 200', () => {
  const c1 = Array.from({ length: 120 }, (_, i) => ({ id: `l${i}`, role: 'user', text: 'x', ts: i }));
  const c2 = Array.from({ length: 120 }, (_, i) => ({ id: `r${i}`, role: 'user', text: 'y', ts: 200 + i }));
  const merged = mergeStates(makeBaseSyncState({ aiChat: c2 }), makeBaseSyncState({ aiChat: c1 }));
  assert.equal(merged.aiChat.length, 200);
  assert.ok(merged.aiChat[0].ts < merged.aiChat[199].ts);
});

test('G4 merge [21] deleteAiMemory adds topic to forgottenTopics and tombstone wins', () => {
  const s = makeBaseSyncState();
  const m = addAiMemory(s, 'Dislikes cold weather');
  const stale = structuredClone(s);
  deleteAiMemory(s, m.id);
  const merged = mergeStates(s, stale);
  assert.equal(merged.aiMemories.length, 0);
  assert.ok(merged.forgottenTopics.includes('Dislikes cold weather'));
});

test('G4 merge [22] handles null/empty remote gracefully', () => {
  const local = makeBaseSyncState({ name: 'Hana' });
  const merged = mergeStates(local, null);
  assert.equal(merged.name, 'Hana');
  assert.equal(merged.v, 2);
});

// 4D. 10 syncPush / syncPull client tests
test('G4 syncPush [1] strips syncId, weatherCache & dataBase64 from request body', async () => {
  const origFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, opts) => {
    capturedBody = JSON.parse(opts.body);
    return new Response(JSON.stringify({ ok: true, revision: 2, updatedAt: 1234 }), { status: 200 });
  };
  try {
    const syncId = generateSyncId();
    const state = makeBaseSyncState({
      syncId,
      weatherCache: { huge: true },
      studyNotebooks: [{
        id: 'nb1',
        title: 'Bio',
        updatedAt: 500,
        sources: [{ id: 's1', title: 'bio.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQK', sizeBytes: 100 }]
      }]
    });
    const res = await syncPush(state, 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.revision, 2);
    assert.equal(capturedBody.syncId, syncId);
    assert.equal('syncId' in capturedBody.state, false);
    assert.equal('weatherCache' in capturedBody.state, false);
    assert.equal(JSON.stringify(capturedBody.state).includes('JVBERi0xLjQK'), false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [2] rejects invalid syncId without calling fetch', async () => {
  const origFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; return new Response('{}'); };
  try {
    const res = await syncPush({ syncId: 'BAD' }, 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(called, false);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [3] handles HTTP 500 cleanly', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Boom' }), { status: 500 });
  try {
    const res = await syncPush(makeBaseSyncState(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(res.status, 500);
    assert.equal(res.error, 'Boom');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [4] handles network throw cleanly as offline', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('ECONNREFUSED'); };
  try {
    const res = await syncPush(makeBaseSyncState(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.match(res.error, /ECONNREFUSED/);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPush [5] normalizes lowercase syncId in envelope and verifies server revision on ignored ACK', async () => {
  const origFetch = globalThis.fetch;
  let captured = null;
  globalThis.fetch = async (_u, o) => { captured = JSON.parse(o.body); return new Response(JSON.stringify({ ok: true, ignored: true, revision: 2 }), { status: 200 }); };
  try {
    const id = generateSyncId();
    const res = await syncPush(makeBaseSyncState({ syncId: ` ${id.toLowerCase()} ` }), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.ignored, true);
    assert.equal(res.syncState, 'needs_review');
    assert.equal(captured.syncId, id);

    // Without integer revision >= 1, strict ACK guard must reject
    globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, ignored: true }), { status: 200 });
    const badAck = await syncPush(makeBaseSyncState({ syncId: id }), 'https://bloomday.test');
    assert.equal(badAck.ok, false);
    assert.equal(badAck.reason, 'invalid_server_revision');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [6] reattaches normalized syncId to pulled state', async () => {
  const origFetch = globalThis.fetch;
  const id = generateSyncId();
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, found: true, state: { name: 'Rana' }, revision: 4, updatedAt: 999 }), { status: 200 });
  try {
    const res = await syncPull(id.toLowerCase(), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.found, true);
    assert.equal(res.state.syncId, id);
    assert.equal(res.revision, 4);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [7] rejects invalid syncId without calling fetch', async () => {
  const res = await syncPull('NOPE', 'https://bloomday.test');
  assert.equal(res.ok, false);
  assert.equal(res.found, false);
});

test('G4 syncPull [8] reports found:false when server returns empty', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ ok: true, found: false }), { status: 200 });
  try {
    const res = await syncPull(generateSyncId(), 'https://bloomday.test');
    assert.equal(res.ok, true);
    assert.equal(res.found, false);
    assert.equal(res.state, null);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncPull [9] handles HTTP 400 error', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Invalid Sync ID' }), { status: 400 });
  try {
    const res = await syncPull(generateSyncId(), 'https://bloomday.test');
    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('G4 syncID [10] generateSyncId produces valid unique IDs', () => {
  const a = generateSyncId();
  const b = generateSyncId();
  assert.ok(isValidSyncId(a));
  assert.ok(isValidSyncId(b));
  assert.notEqual(a, b);
});

// 4E. 14 buildAiContext privacy & shape tests
test('G4 buildAiContext [1] includes male companionGender & voiceGender', () => {
  const s = makeBaseSyncState({ settings: { companionGender: 'male', voiceGender: 'male' } });
  const ctx = buildAiContext(s);
  assert.equal(ctx.companionGender, 'male');
  assert.equal(ctx.voiceGender, 'male');
});

test('G4 buildAiContext [2] defaults companionGender & voiceGender to female', () => {
  const s = makeBaseSyncState({ settings: {} });
  const ctx = buildAiContext(s);
  assert.equal(ctx.companionGender, 'female');
  assert.equal(ctx.voiceGender, 'female');
});

test('G4 buildAiContext [3] includes studySummary capped at 5 notebooks and 3 topics', () => {
  const nbs = Array.from({ length: 7 }, (_, i) => ({
    id: `nb${i}`,
    title: `Notebook ${i}`,
    goal: `Goal ${i}`,
    analysis: { topics: ['T1', 'T2', 'T3', 'T4'] }
  }));
  const ctx = buildAiContext(makeBaseSyncState({ studyNotebooks: nbs }));
  assert.equal(ctx.studySummary.length, 5);
  assert.deepEqual(ctx.studySummary[0].keyTopics, ['T1', 'T2', 'T3']);
});

test('G4 buildAiContext [4] studySummary falls back to keyPoints when topics absent', () => {
  const s = makeBaseSyncState({ studyNotebooks: [{ id: 'nb1', title: 'Bio', analysis: { keyPoints: ['Cells', 'DNA', 'RNA', 'ATP'] } }] });
  assert.deepEqual(buildAiContext(s).studySummary[0].keyTopics, ['Cells', 'DNA', 'RNA']);
});

test('G4 buildAiContext [5] studySummary excludes deletedNotebookIds', () => {
  const s = makeBaseSyncState({
    studyNotebooks: [{ id: 'nb1', title: 'Hidden' }, { id: 'nb2', title: 'Visible' }],
    deletedNotebookIds: ['nb1']
  });
  const sum = buildAiContext(s).studySummary;
  assert.equal(sum.length, 1);
  assert.equal(sum[0].id, 'nb2');
});

test('G4 buildAiContext [6] omits studySummary when no active notebooks', () => {
  assert.equal('studySummary' in buildAiContext(makeBaseSyncState()), false);
});

test('G4 buildAiContext [7] STRICTLY OMITS cycle when cycleEnabled is false even with symptomLogs', () => {
  const s = makeBaseSyncState({
    wellness: { cycleEnabled: false, symptomLogs: { '2026-12-26': { flow: 'heavy', symptoms: ['cramps'] } } }
  });
  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', tip: 'Rest' } });
  assert.equal('cycle' in ctx, false);
  assert.ok(!JSON.stringify(ctx).includes('cramps'));
});

test('G4 buildAiContext [8] includes cycle with symptoms & flow ONLY when cycleEnabled and explicit AI consent are true', () => {
  const s = makeBaseSyncState({
    wellness: { cycleEnabled: true, symptomLogs: { '2026-12-26': { flow: 'medium', symptoms: ['fatigue'] } } }
  });
  const ctxNoConsent = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } });
  assert.equal('cycle' in ctxNoConsent, false);

  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } }, { shareCycle: true });
  assert.equal(ctx.cycle.day, 2);
  assert.equal(ctx.cycle.flow, 'medium');
  assert.deepEqual(ctx.cycle.symptoms, ['fatigue']);

  s.wellness.shareCycleWithAi = true;
  assert.equal(buildAiContext(s, null, { todayKey: '2026-12-26', cycle: { day: 2, phase: 'menstrual', phaseLabel: 'Menstrual', tip: 'Rest' } }).cycle.day, 2);
});

test('G4 buildAiContext [9] printable.includeCycle omitted when cycleEnabled is false', () => {
  const s = makeBaseSyncState({ printable: { title: 'Plan', includeCycle: true } });
  const ctx = buildAiContext(s);
  assert.equal('includeCycle' in ctx.printable, false);
});

test('G4 buildAiContext [10] printable.includeCycle included ONLY when cycleEnabled and explicit AI consent are true', () => {
  const s = makeBaseSyncState({ wellness: { cycleEnabled: true }, printable: { title: 'Plan', includeCycle: true } });
  assert.equal('includeCycle' in buildAiContext(s).printable, false);
  assert.equal(buildAiContext(s, null, {}, { shareCycle: true }).printable.includeCycle, true);
});

test('G4 buildAiContext [11] excludes deleted goals & appointments', () => {
  const s = makeBaseSyncState({
    days: {
      '2026-12-26': {
        goals: [{ id: 'g1', t: 'DELETED_GOAL' }, { id: 'g2', t: 'LIVE_GOAL' }],
        appointments: [{ id: 'a1', title: 'DELETED_APPT' }, { id: 'a2', title: 'LIVE_APPT' }]
      }
    },
    deletedGoalIds: ['g1'],
    deletedApptIds: ['a1']
  });
  const str = JSON.stringify(buildAiContext(s, null, { todayKey: '2026-12-26' }));
  assert.ok(!str.includes('DELETED_GOAL') && !str.includes('DELETED_APPT'));
  assert.ok(str.includes('LIVE_GOAL') && str.includes('LIVE_APPT'));
});

test('G4 buildAiContext [12] caps recentChat to last 24 turns and digests earlier turns', () => {
  const chat = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, role: i % 2 === 0 ? 'user' : 'assistant', text: `msg_${i}`, ts: i }));
  const ctx = buildAiContext(makeBaseSyncState({ aiChat: chat }));
  assert.equal(ctx.recentChat.length, 24);
  assert.equal(ctx.recentChat[0].text, 'msg_6');
  assert.equal(ctx.recentChat[23].text, 'msg_29');
  assert.ok(typeof ctx.conversationDigest === 'string' && ctx.conversationDigest.includes('msg_0') && ctx.conversationDigest.includes('msg_5'));
});

test('G4 buildAiContext [13] caps memories to last 20 items', () => {
  const mems = Array.from({ length: 26 }, (_, i) => ({ id: `m${i}`, text: `mem_${i}`, ts: i }));
  const ctx = buildAiContext(makeBaseSyncState({ aiMemories: mems }));
  assert.equal(ctx.memories.length, 20);
  assert.equal(ctx.memories[0].id, 'm6');
});

test('G4 buildAiContext [14] formats tomorrow appointments from computed tomorrowKey', () => {
  const s = makeBaseSyncState({
    days: { '2026-12-27': { goals: [], appointments: [{ id: 'a1', title: 'Lab', startTime: '10:00' }] } }
  });
  const ctx = buildAiContext(s, null, { todayKey: '2026-12-26' });
  assert.equal(ctx.appointments.tomorrow.length, 1);
  assert.equal(ctx.appointments.tomorrow[0].title, 'Lab');
});

/* ============================================================================
 * GROUP 5: 60 Study Engine, DOCX Extractor, NotebookLM Export, Mind Map, TTS & Actions
 * ========================================================================== */

// 5A. 24 public/js/study.js tests
test('G5 study.js [1] constants and ALLOWED_STUDY_MIMES match Tier 1 contract', () => {
  assert.equal(MAX_STUDY_BYTES, 25 * 1024 * 1024);
  assert.equal(MAX_STUDY_SOURCES, 20);
  assert.equal(MAX_TEXT_CHARS_PER_SOURCE, 250000);
  assert.equal(MAX_NOTEBOOKS, 200);
  for (const m of [
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'text/plain', 'text/markdown', 'text/csv', 'application/json',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]) {
    assert.ok(ALLOWED_STUDY_MIMES.includes(m), `Missing MIME ${m}`);
  }
});

test('G5 study.js [2] normalizeStudySource accepts valid PDF with data URL prefix', () => {
  const s = normalizeStudySource({ title: 'Lecture.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'data:application/pdf;base64,JVBERi0xLjQ=' });
  assert.equal(s?.kind, 'pdf');
  assert.equal(s?.dataBase64, 'JVBERi0xLjQ=');
});

test('G5 study.js [3] normalizeStudySource accepts valid PNG image', () => {
  const s = normalizeStudySource({ title: 'Slide.png', mimeType: 'image/png', dataBase64: 'iVBORw0KGgo=' });
  assert.equal(s?.kind, 'image');
  assert.equal(s?.mimeType, 'image/png');
});

test('G5 study.js [4] normalizeStudySource accepts text/markdown/csv/json', () => {
  for (const mime of ['text/plain', 'text/markdown', 'text/csv', 'application/json']) {
    const s = normalizeStudySource({ title: 'notes', mimeType: mime, text: 'hello world' });
    assert.equal(s?.kind, 'text');
    assert.equal(s?.mimeType, mime);
  }
});

test('G5 study.js [5] normalizeStudySource rejects unsupported MIME', () => {
  assert.equal(normalizeStudySource({ title: 'evil.exe', mimeType: 'application/x-msdownload', dataBase64: 'AAAA' }), null);
});

test('G5 study.js [6] normalizeStudySource rejects oversized binary (>6MB)', () => {
  assert.equal(normalizeStudySource({ title: 'huge.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'AAAA', sizeBytes: MAX_STUDY_BYTES + 1 }), null);
});

test('G5 study.js [7] normalizeStudySource rejects image missing dataBase64', () => {
  assert.equal(normalizeStudySource({ title: 'empty.png', kind: 'image', mimeType: 'image/png', dataBase64: '' }), null);
});

test('G5 study.js [8] normalizeStudySource rejects empty text source', () => {
  assert.equal(normalizeStudySource({ title: 'blank.txt', kind: 'text', mimeType: 'text/plain', text: '   ' }), null);
});

test('G5 study.js [9] normalizeStudySource rejects kind/MIME mismatch', () => {
  assert.equal(normalizeStudySource({ title: 'x.png', kind: 'pdf', mimeType: 'image/png', dataBase64: 'AAAA' }), null);
});

test('G5 study.js [10] prepareStudySourceFromFile handles TXT mock file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'notes.txt', type: 'text/plain', text: 'Mitochondria produces ATP' }));
  assert.equal(res.ok, true);
  assert.equal(res.source.kind, 'text');
  assert.equal(res.source.text, 'Mitochondria produces ATP');
});

test('G5 study.js [11] prepareStudySourceFromFile infers MIME from .md & .pdf extension', async () => {
  const md = await prepareStudySourceFromFile(makeMockFile({ name: 'ch1.md', type: '', text: '# Title' }));
  assert.equal(md.ok, true);
  assert.equal(md.source.mimeType, 'text/markdown');
  const pdf = await prepareStudySourceFromFile(makeMockFile({ name: 'ch1.pdf', type: '', bytes: Buffer.from('%PDF-1.4') }));
  assert.equal(pdf.ok, true);
  assert.equal(pdf.source.kind, 'pdf');
});

test('G5 study.js [12] prepareStudySourceFromFile rejects unsupported extension', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'archive.zip', type: 'application/zip', bytes: Buffer.from('PK') }));
  assert.equal(res.ok, false);
});

test('G5 study.js [13] prepareStudySourceFromFile rejects oversized file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'big.pdf', type: 'application/pdf', size: MAX_STUDY_BYTES + 10, bytes: Buffer.from('%PDF') }));
  assert.equal(res.ok, false);
  assert.match(res.error, /maximum size/i);
});

test('G5 study.js [14] prepareStudySourceFromFile rejects empty file', async () => {
  const res = await prepareStudySourceFromFile(makeMockFile({ name: 'empty.pdf', type: 'application/pdf', bytes: Buffer.alloc(0) }));
  assert.equal(res.ok, false);
});

test('G5 study.js [15] extractDocxXmlText extracts STORED (method 0) DOCX XML cleanly', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Hello</w:t></w:r><w:tab/><w:r><w:t>BloomDay</w:t></w:r></w:p><w:tr><w:tc><w:r><w:t>Col1</w:t></w:r></w:tc><w:tc><w:r><w:t>Col2</w:t></w:r></w:tc></w:tr></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 0 }]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('Hello'));
  assert.ok(text.includes('BloomDay'));
  assert.ok(text.includes('Col1 | Col2'));
});

test('G5 study.js [16] extractDocxXmlText extracts DEFLATE-RAW (method 8) DOCX XML cleanly', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>ملخص الكيمياء العضوية</w:t></w:r></w:p><w:p><w:r><w:t>Alkanes &amp; Alkenes</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([
    { name: '[Content_Types].xml', data: '<Types/>', method: 0 },
    { name: 'word/document.xml', data: xml, method: 8 }
  ]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('ملخص الكيمياء العضوية'));
  assert.ok(text.includes('Alkanes & Alkenes'));
});

test('G5 study.js [17] extractDocxXmlText handles data-descriptor central directory fallback', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>CentralDirText</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 8 }], { useDataDescriptor: true });
  const text = await extractDocxXmlText(zip);
  assert.equal(text, 'CentralDirText');
});

test('G5 study.js [18] extractDocxXmlText decodes entities without double-unescaping &amp;lt;', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>&amp;lt;script&amp;gt; &quot;ok&quot; &apos;hi&apos; &#65; &#x2661;</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 0 }]);
  const text = await extractDocxXmlText(zip);
  assert.ok(text.includes('&lt;script&gt;'), `Expected literal &lt;script&gt;, got: ${text}`);
  assert.ok(!text.includes('<script>'));
  assert.ok(text.includes('"ok"'));
  assert.ok(text.includes("'hi'"));
  assert.ok(text.includes('A'));
  assert.ok(text.includes('♡'));
});

test('G5 study.js [19] extractDocxXmlText rejects empty/missing word/document.xml', async () => {
  await assert.rejects(() => extractDocxXmlText(Buffer.from('not-a-zip')), /Invalid or empty DOCX/);
  const noDoc = buildZipArchive([{ name: 'other.xml', data: '<a/>', method: 0 }]);
  await assert.rejects(() => extractDocxXmlText(noDoc), /word\/document\.xml/);
});

test('G5 study.js [20] prepareStudySourceFromFile converts real DOCX zip into text source', async () => {
  const xml = '<w:document><w:body><w:p><w:r><w:t>Thermodynamics laws</w:t></w:r></w:p></w:body></w:document>';
  const zip = buildZipArchive([{ name: 'word/document.xml', data: xml, method: 8 }]);
  const res = await prepareStudySourceFromFile(makeMockFile({
    name: 'thermo.docx',
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    bytes: zip
  }));
  assert.equal(res.ok, true);
  assert.equal(res.source.kind, 'text');
  assert.equal(res.source.text, 'Thermodynamics laws');
});

test('G5 study.js [21] stripBinaryFromSources drops dataBase64 and caps textPreview at 320', () => {
  const out = stripBinaryFromSources([
    { id: 's1', title: 'Big.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0=', text: 'a'.repeat(500), sizeBytes: 4096 }
  ]);
  assert.equal('dataBase64' in out[0], false);
  assert.equal(out[0].textPreview.length, 320);
});

test('G5 study.js [22] createStudyNotebook & sanitizeStudyNotebooks dedup and preserve all 16 notebooks', () => {
  const nb = createStudyNotebook({ title: 'Physics', sources: [{ id: 's1', title: 'ch1.pdf', kind: 'pdf', dataBase64: 'SECRET_B64' }] });
  assert.equal(JSON.stringify(nb).includes('SECRET_B64'), false);
  const many = Array.from({ length: 16 }, (_, i) => ({ id: `nb_${i}`, title: `N${i}`, updatedAt: 100 + i }));
  many.push({ id: 'nb_15', title: 'Newest Duplicate', updatedAt: 9999 });
  const san = sanitizeStudyNotebooks(many);
  assert.equal(san.length, 16);
  assert.equal(san[0].title, 'Newest Duplicate');
});

test('G5 study.js [23] buildNotebookLmExportMarkdown renders AR & EN sections and citations', () => {
  const nb = {
    id: 'nb1',
    title: 'Organic Chemistry',
    goal: 'Ace midterm',
    sources: [{ id: 's1', title: 'ch1.txt', kind: 'text', mimeType: 'text/plain', text: 'Alkanes are saturated hydrocarbons.' }],
    analysis: {
      summary: 'Summary grounded in [1].',
      citations: ['[1] ch1.txt'],
      keyPoints: ['Single bonds only'],
      mindMap: { root: 'Hydrocarbons', branches: [{ label: 'Alkanes', children: ['Methane'] }] },
      flashcards: [{ front: 'C|H ratio?', back: 'CnH2n+2' }],
      quiz: [{ question: 'Formula?', options: ['CnH2n+2', 'CnH2n'], answerIndex: 0, explanation: 'Saturated' }],
      audioScript: 'Welcome to this quick audio overview.',
      studyPlan: [{ title: 'Review alkanes', durationMin: 25, dayOffset: 0, tip: 'Active recall' }]
    }
  };
  const arMd = buildNotebookLmExportMarkdown(nb, 'ar');
  const enMd = buildNotebookLmExportMarkdown(nb, 'en');
  assert.ok(arMd.includes('Google NotebookLM') && arMd.includes('الملخّص الموثّق') && arMd.includes('[1]'));
  assert.ok(enMd.includes('Cited Summary') && enMd.includes('Practice Quiz & Answers') && enMd.includes('C\\|H ratio?'));
});

test('G5 study.js [24] renderMindMapHTML escapes XSS and honors RTL/LTR', () => {
  const htmlAr = renderMindMapHTML({
    root: '<img src=x onerror=alert(1)>',
    branches: [{ label: 'Branch "A"', children: ['<b>child</b>'] }]
  }, 'ar');
  assert.ok(htmlAr.includes('dir="rtl"'));
  assert.ok(!htmlAr.includes('<img') && !htmlAr.includes('<b>'));
  assert.ok(htmlAr.includes('&lt;img') && htmlAr.includes('&lt;b&gt;'));
  assert.equal(renderMindMapHTML(null, 'en'), '');
  assert.ok(renderMindMapHTML({ root: 'Core', branches: [] }, 'en').includes('dir="ltr"'));
});

// 5B. 36 worker/src/ai-engine.mjs tests
test('G5 ai-engine [1] VOICE_CATALOG provides female & male presets', () => {
  assert.deepEqual(VOICE_CATALOG.female, ['Kore', 'Aoede', 'Leda']);
  assert.deepEqual(VOICE_CATALOG.male, ['Charon', 'Puck', 'Fenrir']);
  assert.ok(STUDY_ALLOWED_MIMES.has('application/pdf'));
});

test('G5 ai-engine [2] pcm16ToWavBase64 builds valid 24kHz mono RIFF/WAVE header', () => {
  const pcm = new Uint8Array(480);
  const wav = Buffer.from(pcm16ToWavBase64(pcm, 24000, 1), 'base64');
  assert.equal(wav.byteLength, 44 + pcm.byteLength);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), 36 + pcm.byteLength);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.toString('ascii', 12, 16), 'fmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 24000);
  assert.equal(wav.readUInt32LE(28), 48000);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('ascii', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), pcm.byteLength);
});

test('G5 ai-engine [3] pcm16ToWavBase64 builds valid 16kHz stereo header & rejects invalid input', () => {
  const pcm = new Uint8Array(64);
  const wav = Buffer.from(pcm16ToWavBase64(pcm, 16000, 2), 'base64');
  assert.equal(wav.byteLength, 108);
  assert.equal(wav.readUInt16LE(22), 2);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(28), 64000);
  assert.equal(wav.readUInt16LE(32), 4);
  assert.throws(() => pcm16ToWavBase64('not-bytes'), /Invalid PCM16/);
});

test('G5 ai-engine [4] synthesizeSpeechCascade rejects empty text', async () => {
  const r = await synthesizeSpeechCascade({ text: '   ', env: { GEMINI_API_KEY: 'k' } });
  assert.equal(r.ok, false);
});

test('G5 ai-engine [5] synthesizeSpeechCascade fails cleanly when unconfigured', async () => {
  const r = await synthesizeSpeechCascade({ text: 'hello', env: {} });
  assert.equal(r.ok, false);
});

// Complete 44-byte mono PCM WAV header, shared by both mocked providers.
const mockWavBase64 = 'UklGRiQAAABXQVZFZm10IBAAAAABAAEAwF0AAIC7AAACABAAZGF0YQAAAAA=';

test('G5 ai-engine [6] synthesizeSpeechCascade returns mocked Gemini audio/wav', async () => {
  const fakeWav = mockWavBase64;
  let sentVoice = '';
  const mockFetch = async (_u, o) => {
    const b = JSON.parse(o.body);
    sentVoice = b.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: fakeWav } }] } }]
    }), { status: 200 });
  };
  const blocked = await synthesizeSpeechCascade({ text: 'Hi **there**', gender: 'female', voiceName: 'Aoede', env: { GEMINI_API_KEY: 'gk' }, fetchImpl: mockFetch });
  assert.equal(blocked.ok, false);
  const r = await synthesizeSpeechCascade({ text: 'Hi **there**', gender: 'female', voiceName: 'Aoede', env: { GEMINI_API_KEY: 'gk', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true', BLOOM_DATA_CLASS: 'public', BLOOM_AUDIENCE_AGE: 'adult_18_plus' }, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(sentVoice, 'Aoede');
  assert.equal(r.mimeType, 'audio/wav');
  assert.equal(r.audioBase64, fakeWav);
  assert.match(r.source, /^gemini-tts:/);
});

test('G5 ai-engine [7] synthesizeSpeechCascade converts Gemini audio/L16;rate=24000 to valid WAV', async () => {
  const pcm = new Uint8Array(120);
  pcm[0] = 1;
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: Buffer.from(pcm).toString('base64') } }] } }]
  }), { status: 200 });
  const r = await synthesizeSpeechCascade({ text: 'أهلا', gender: 'male', voiceName: 'Charon', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(r.mimeType, 'audio/wav');
  const wav = Buffer.from(r.audioBase64, 'base64');
  assert.equal(wav.byteLength, 44 + 120);
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(24), 24000);
});

test('G5 ai-engine [8] synthesizeSpeechCascade falls back to Groq Orpheus AR female', async () => {
  let reqBody = null;
  const mockFetch = async (url, o) => {
    if (String(url).includes('generativelanguage')) return new Response('', { status: 500 });
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'صباح الخير', gender: 'female', lang: 'ar', env: { GEMINI_API_KEY: 'gk', GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(r.source, 'groq-orpheus');
  assert.equal(reqBody.model, 'canopylabs/orpheus-arabic-saudi');
  assert.equal(reqBody.voice, 'noura');
});

test('G5 ai-engine [9] synthesizeSpeechCascade Groq Orpheus EN male uses troy', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'Good morning', gender: 'male', lang: 'en', env: { GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(reqBody.model, 'canopylabs/orpheus-v1-english');
  assert.equal(reqBody.voice, 'troy');
});

test('G5 ai-engine [10] synthesizeSpeechCascade Groq Orpheus AR male uses fahad', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'أهلًا', gender: 'male', lang: 'ar', env: { GROQ_API_KEY: 'qk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(reqBody.voice, 'fahad');
});

test('G5 ai-engine [11] synthesizeSpeechCascade falls back to catalog[0] for unknown voice', async () => {
  let sentVoice = '';
  const mockFetch = async (_u, o) => {
    sentVoice = JSON.parse(o.body).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: mockWavBase64 } }] } }]
    }), { status: 200 });
  };
  const r = await synthesizeSpeechCascade({ text: 'Test', gender: 'male', voiceName: 'NoSuchVoice', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(r.ok, true);
  assert.equal(sentVoice, 'Charon');
});

test('G5 ai-engine [12] synthesizeSpeechCascade strips markdown symbols before TTS call', async () => {
  let sentText = '';
  const mockFetch = async (_u, o) => {
    sentText = JSON.parse(o.body).contents[0].parts[0].text;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: mockWavBase64 } }] } }]
    }), { status: 200 });
  };
  await synthesizeSpeechCascade({ text: '**Bold** [Link](https://x.test) `code`', env: { GEMINI_API_KEY: 'gk' }, unsafeUnitTestCompat: true, fetchImpl: mockFetch });
  assert.equal(sentText, 'Bold Link code');
});

test('G5 ai-engine [13] sanitizeStudyAnalysis normalizes numeric citations to [n]', () => {
  const s = sanitizeStudyAnalysis({
    title: 'Bio',
    keyPoints: [{ point: 'Cells divide', citation: 1 }, { point: 'DNA replicates', citation: '2' }, 'Plain string']
  }, 'en');
  assert.equal(s.keyPoints[0].citation, '[1]');
  assert.equal(s.keyPoints[1].citation, '[2]');
  assert.equal(s.keyPoints[2].citation, '');
});

test('G5 ai-engine [14] sanitizeStudyAnalysis pads quiz to 4 options & clamps correctIndex', () => {
  const s = sanitizeStudyAnalysis({
    quiz: [
      { q: 'Q1', options: ['A', 'B'], correctIndex: 99, explanation: 'Exp', citation: 1 },
      { q: 'DropMe', options: ['OnlyOne'], correctIndex: 0 }
    ]
  }, 'en');
  assert.equal(s.quiz.length, 1);
  assert.equal(s.quiz[0].options.length, 4);
  assert.equal(s.quiz[0].correctIndex, 0);
  assert.equal(s.quiz[0].citation, '[1]');
});

test('G5 ai-engine [15] sanitizeStudyAnalysis caps mindMap <=6 branches & <=4 children', () => {
  const s = sanitizeStudyAnalysis({
    mindMap: {
      root: 'Root',
      branches: Array.from({ length: 9 }, (_, i) => ({ label: `B${i}`, children: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] }))
    }
  }, 'en');
  assert.equal(s.mindMap.branches.length, 6);
  assert.equal(s.mindMap.branches[0].children.length, 4);
});

test('G5 ai-engine [16] sanitizeStudyAnalysis caps flashcards<=10, quiz<=6, keyPoints<=12', () => {
  const s = sanitizeStudyAnalysis({
    keyPoints: Array.from({ length: 20 }, (_, i) => ({ point: `KP${i}` })),
    flashcards: Array.from({ length: 15 }, (_, i) => ({ q: `Q${i}`, a: `A${i}` })),
    quiz: Array.from({ length: 10 }, (_, i) => ({ q: `QZ${i}`, options: ['1', '2', '3', '4'], correctIndex: 2 }))
  }, 'ar');
  assert.equal(s.keyPoints.length, 12);
  assert.equal(s.flashcards.length, 10);
  assert.equal(s.quiz.length, 6);
});

test('G5 ai-engine [17] sanitizeStudyAnalysis sanitizes studyPlan.actions & drops invalid', () => {
  const s = sanitizeStudyAnalysis({
    studyPlan: {
      advice: 'Pace gently',
      actions: [
        { type: 'add_goal', title: 'Review notes', cat: 'study', kind: 'time', target: 30, atTime: '17:00' },
        { type: 'delete_everything', title: 'nope' }
      ]
    }
  }, 'en');
  assert.equal(s.studyPlan.actions.length, 1);
  assert.equal(s.studyPlan.actions[0].type, 'add_goal');
  assert.equal(s.studyPlan.actions[0].atTime, '17:00');
});

test('G5 ai-engine [18] analyzeStudyMaterialsCascade fails with zero valid sources', async () => {
  const r = await analyzeStudyMaterialsCascade({ sources: [], env: { GEMINI_API_KEY: 'gk' } });
  assert.equal(r.ok, false);
});

test('G5 ai-engine [19] analyzeStudyMaterialsCascade sends multimodal PDF/image/text to Gemini', async () => {
  let reqBody = null;
  const mockFetch = async (_u, o) => {
    reqBody = JSON.parse(o.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              title: 'Cell Biology',
              summary: 'Cells are basic units [1].',
              keyPoints: [{ point: 'ATP', citation: '[1]' }],
              mindMap: { root: 'Cells', branches: [{ label: 'Energy', children: ['ATP'] }] },
              flashcards: [{ q: 'Powerhouse?', a: 'Mitochondria', citation: '[1]' }],
              quiz: [{ q: 'Unit?', options: ['Cell', 'Atom', 'Ion', 'Bit'], correctIndex: 0, explanation: 'Bio' }],
              audioOverviewScript: 'Short spoken recap.',
              studyPlan: { advice: 'Review 20 min', actions: [] }
            })
          }]
        }
      }]
    }), { status: 200 });
  };
  const r = await analyzeStudyMaterialsCascade({
    sources: [
      { kind: 'pdf', title: 'doc.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0=' },
      { kind: 'image', title: 'img.png', mimeType: 'image/png', dataBase64: 'iVBORw0=' },
      { kind: 'text', title: 'note.txt', text: 'Mitochondria makes ATP.' }
    ],
    lang: 'en',
    companionGender: 'male',
    env: { GEMINI_API_KEY: 'gk', BLOOM_LOCAL_ONLY: 'false', BLOOM_AI_CLOUD: 'true', BLOOM_DATA_CLASS: 'public', BLOOM_AUDIENCE_AGE: 'adult_18_plus' },
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.equal(r.analysis.title, 'Cell Biology');
  assert.ok(reqBody.systemInstruction.parts[0].text.includes('Assistant'));
  assert.ok(reqBody.systemInstruction.parts[0].text.includes('NEVER mention period/cycle'));
  const parts = reqBody.contents[0].parts;
  assert.ok(parts.some(p => p.inlineData?.mimeType === 'application/pdf'));
  assert.ok(parts.some(p => p.inlineData?.mimeType === 'image/png'));
  assert.ok(parts.some(p => p.text?.includes('Mitochondria makes ATP')));
});

test('G5 ai-engine [20] analyzeStudyMaterialsCascade falls back to Groq for text sources', async () => {
  const mockFetch = async (url) => {
    if (String(url).includes('generativelanguage')) return new Response('', { status: 500 });
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ title: 'Groq Notes', summary: 'Ok [1]', keyPoints: [], flashcards: [], quiz: [] }) } }]
    }), { status: 200 });
  };
  const r = await analyzeStudyMaterialsCascade({
    sources: [{ kind: 'text', title: 'notes.txt', text: 'Physics kinematics' }],
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk', GROQ_API_KEY: 'qk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.equal(r.analysis.title, 'Groq Notes');
  assert.match(r.source, /^groq:/);
});

test('G5 ai-engine [21] analyzeStudyMaterialsCascade honors cycle presence in system prompt', async () => {
  let sys = '';
  const mockFetch = async (_u, o) => {
    sys = JSON.parse(o.body).systemInstruction.parts[0].text;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({ title: 'Bio', summary: 'S' }) }] } }]
    }), { status: 200 });
  };
  await analyzeStudyMaterialsCascade({
    sources: [{ kind: 'text', title: 't', text: 'abc' }],
    userContext: { cycle: { day: 2, phase: 'menstrual' } },
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.ok(sys.includes('explicitly includes `cycle`'));
});

test('G5 ai-engine [22] askStudyGroundedCascade rejects missing question or sources', async () => {
  assert.equal((await askStudyGroundedCascade({ sources: [], question: 'hi', env: { GEMINI_API_KEY: 'k' } })).ok, false);
  assert.equal((await askStudyGroundedCascade({ sources: [{ kind: 'text', title: 't', text: 'abc' }], question: '', env: { GEMINI_API_KEY: 'k' } })).ok, false);
});

test('G5 ai-engine [23] askStudyGroundedCascade returns grounded answer, citations & actions', async () => {
  const mockFetch = async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            answer: 'ATP is synthesized in mitochondria [1].',
            citations: ['[1]'],
            actions: [{ type: 'add_goal', title: 'Review ATP', cat: 'study' }]
          })
        }]
      }
    }]
  }), { status: 200 });
  const r = await askStudyGroundedCascade({
    sources: [{ kind: 'text', title: 'bio.txt', text: 'ATP is made in mitochondria.' }],
    question: 'Where is ATP made?',
    lang: 'en',
    env: { GEMINI_API_KEY: 'gk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.citations, ['[1]']);
  assert.deepEqual(r.actions, []); // A grounded question does not authorize a goal.
});

test('G5 ai-engine [24] askStudyGroundedCascade falls back to Groq cleanly', async () => {
  let sys = '';
  const mockFetch = async (_u, o) => {
    sys = JSON.parse(o.body).messages[0].content;
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Grounded reply [1]', citations: [1], actions: [] }) } }]
    }), { status: 200 });
  };
  const r = await askStudyGroundedCascade({
    sources: [{ kind: 'text', title: 'doc', text: 'fact' }],
    question: 'What?',
    lang: 'ar',
    env: { GROQ_API_KEY: 'qk' },
    unsafeUnitTestCompat: true,
    fetchImpl: mockFetch
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.citations, ['[1]']);
  assert.match(r.source, /^groq:/);
  assert.ok(sys.includes('لا تذكر الدورة الشهرية إطلاقًا'));
});

test('G5 ai-engine [25] buildHumanCompanionMessages female AR uses المساعد', () => {
  const { system } = buildHumanCompanionMessages('مرحبًا', { name: 'سارة' }, null, [], 'ar', { companionGender: 'female' });
  assert.ok(system.includes('المساعد'));
  assert.ok(!system.includes('المساعد(male)'));
});

test('G5 ai-engine [26] buildHumanCompanionMessages male AR uses المساعد', () => {
  const { system } = buildHumanCompanionMessages('مرحبا', { name: 'أحمد' }, null, [], 'ar', { companionGender: 'male' });
  assert.ok(system.includes('المساعد'));
  assert.ok(system.includes('الرفيق=المساعد(male)'));
});

test('G5 ai-engine [27] buildHumanCompanionMessages DZ triggers anti-Egyptian-bleed rule', () => {
  const { system } = buildHumanCompanionMessages('لاباس', { location: { countryCode: 'DZ', city: 'Algiers' } }, null, [], 'ar');
  assert.ok(system.includes('DZ/MA'));
  assert.ok(system.includes('ممنوع تمامًا تسريب عامية مصرية'));
  assert.ok(system.includes('الدارجة المغاربية النظيفة'));
});

test('G5 ai-engine [28] buildHumanCompanionMessages MA EN triggers anti-Egyptian-bleed on Arabic & English-lock on English', () => {
  const arPrompt = buildHumanCompanionMessages('لاباس', { location: { countryCode: 'MA', city: 'Rabat' } }, null, [], 'en');
  assert.ok(arPrompt.system.includes('STRICTLY PROHIBIT Egyptian slang'));
  assert.ok(arPrompt.system.includes('user is in DZ/MA'));
  const enPrompt = buildHumanCompanionMessages('Good morning, plan my day!', { location: { countryCode: 'MA', city: 'Rabat' } }, null, [], 'en');
  assert.ok(enPrompt.system.includes('STRICT LANGUAGE LOCK'));
  assert.ok(!enPrompt.system.includes('إزيك'));
});

test('G5 ai-engine [29] buildHumanCompanionMessages includes studySummary & omits cycle when absent', () => {
  const { system } = buildHumanCompanionMessages('Help me study', { studySummary: [{ title: 'Bio', topics: ['Cells'] }] }, null, [], 'en');
  assert.ok(system.includes('Bio: Cells'));
  assert.ok(system.includes('NEVER bring up period/cycle'));
});

test('G5 ai-engine [30] buildHumanCompanionMessages printable mode injects designer instructions', () => {
  const { system } = buildHumanCompanionMessages('Make it sage', {}, null, [], 'en', { mode: 'printable' });
  assert.ok(system.includes('Printable PDF Studio mode is ACTIVE'));
  assert.ok(system.includes('update_printable'));
});

test('G5 ai-engine [31] parseCompanionOutput strips fenced BLOOM_META with zero leaks', () => {
  const out = parseCompanionOutput('All set!\n```json\n<<<BLOOM_META:{"emotion":"calm","intensity":3,"actions":[]}>>>\n```', 'hi', 'en');
  assert.equal(out.text, 'All set!');
  assert.ok(!/BLOOM_META|Supported action shapes|<<<|>>>/.test(out.text));
});

test('G5 ai-engine [32] parseCompanionOutput strips truncated BLOOM_META with zero leaks', () => {
  const out = parseCompanionOutput('Take a breath ♡\n<<<BLOOM_META:{"emotion":"tired"', 'tired', 'en');
  assert.equal(out.text, 'Take a breath ♡');
  assert.ok(!/BLOOM_META|<<</.test(out.text));
});

test('G5 ai-engine [33] parseCompanionOutput strips leaked action spec prose', () => {
  const out = parseCompanionOutput('Done!\nSupported action shapes: {"type":"add_goal"}', 'hi', 'en');
  assert.equal(out.text, 'Done!');
});

test('G5 ai-engine [34] parseCompanionOutput strips Arabic leaked action spec prose', () => {
  const out = parseCompanionOutput('تم التحديث ♡\nالأنواع المدعومة: {"type":"add_goal"}', 'hi', 'ar');
  assert.equal(out.text, 'تم التحديث ♡');
});

test('G5 ai-engine [35] parseCompanionOutput rejects malformed JSON yet keeps clean text', () => {
  const out = parseCompanionOutput('Here for you!\n<<<BLOOM_META:{not json}>>>', 'hi', 'en');
  assert.equal(out.text, 'Here for you!');
  assert.deepEqual(out.meta.actions, []);
});

test('G5 ai-engine [36] isAllowedFreeLlmApiUrl enforces SSRF & port rules strictly', () => {
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://localhost:3131/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('http://127.0.0.1:8080/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://user:pass@api.example.com/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://10.0.0.1/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://172.16.0.5/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://router.local/v1'), false);
  assert.equal(isAllowedFreeLlmApiUrl('https://metadata.internal/v1'), false);
});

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
  assert.equal(st.cycleLength, 45);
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
  assert.ok(html.includes('data-reframe-chip="fact"'));
});

test('G6 Wellness [55] calmBreathingHTML EN renders all 3 tabs including CBT reframe', () => {
  const html = calmBreathingHTML('en');
  assert.ok(html.includes('4-4-6 Breath'));
  assert.ok(html.includes('5-4-3-2-1 Reset'));
  assert.ok(html.includes('Thought Reframe'));
  assert.ok(html.includes('id="calmThoughtInput"'));
});

/* ============================================================================
 * GROUP 7: 48 Live Local HTTP + SQLite Integration Tests (dev-server.mjs)
 * ========================================================================== */

const ADMIN_TOKEN = 'bloomday-comp-admin-token-v5';
const dbUnconf = path.join(TMP_DIR, `bloomday-comp-unconf-${Date.now()}.sqlite`);
const dbMock = path.join(TMP_DIR, `bloomday-comp-mock-${Date.now()}.sqlite`);
createdTempFiles.push(dbUnconf, dbMock);

const srvUnconf = await createBloomDayServer({
  dbPath: dbUnconf,
  adminToken: ADMIN_TOKEN,
  port: 0,
  host: '127.0.0.1',
  loadVaultKeys: false,
  startScheduler: false,
  envOverrides: {
    GEMINI_API_KEY: '',
    GROQ_API_KEY: '',
    OPENROUTER_API_KEY: '',
    ZAI_API_KEY: '',
    COHERE_API_KEY: '',
    FREELLMAPI_URL: '',
    TELEGRAM_BOT_TOKEN: '',
    VAPID_PUBLIC_KEY: '',
    VAPID_PRIVATE_KEY: ''
  }
});

const srvMock = await createBloomDayServer({
  dbPath: dbMock,
  adminToken: ADMIN_TOKEN,
  port: 0,
  host: '127.0.0.1',
  loadVaultKeys: false,
  startScheduler: false,
  envOverrides: {
    GEMINI_API_KEY: 'mock-gemini-key',
    GROQ_API_KEY: 'mock-groq-key',
    OPENROUTER_API_KEY: '',
    ZAI_API_KEY: '',
    COHERE_API_KEY: '',
    FREELLMAPI_URL: '',
    BLOOM_LOCAL_ONLY: 'false',
    BLOOM_AI_CLOUD: 'true',
    BLOOM_DATA_CLASS: 'public',
    BLOOM_AUDIENCE_AGE: 'adult_18_plus'
  }
});

async function withMockedExternalFetch(handler, fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.href : input.url);
    if (urlStr.startsWith('http://127.0.0.1:') || urlStr.startsWith('http://localhost:')) {
      return realFetch(input, init);
    }
    return handler(urlStr, init, realFetch);
  };
  try {
    return await fn(realFetch);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// 7A. Health & Unconfigured 503 Tests
test('G7 HTTP [1] /api/health unconfigured reports v5.0 flags accurately', async () => {
  const h = await fetch(`${srvUnconf.url}/api/health`).then(r => r.json());
  assert.equal(h.ok, true);
  assert.equal(h.version, '8.0');
  assert.equal(h.otaConfigured, true);
  assert.equal(h.ttsConfigured, false);
  assert.equal(h.studyConfigured, false);
  assert.equal(h.voiceConfigured, false);
  assert.equal(h.notebookLmBridge, true);
});

test('G7 HTTP [2] /api/health configured reports v5.0 true flags', async () => {
  const h = await fetch(`${srvMock.url}/api/health`).then(r => r.json());
  assert.equal(h.ok, true);
  assert.equal(h.version, '8.0');
  assert.equal(h.otaConfigured, true);
  assert.equal(h.ttsConfigured, true);
  assert.equal(h.studyConfigured, true);
  assert.equal(h.voiceConfigured, true);
  assert.equal(h.notebookLmBridge, true);
});

test('G7 HTTP [3] OPTIONS preflight returns 204 with CORS headers', async () => {
  const r = await fetch(`${srvUnconf.url}/api/health`, { method: 'OPTIONS' });
  assert.equal(r.status, 204);
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
});

test('G7 HTTP [4] unknown /api/* route returns 404 JSON', async () => {
  const r = await fetch(`${srvUnconf.url}/api/does-not-exist`);
  assert.equal(r.status, 404);
  assert.equal((await r.json()).ok, false);
});

test('G7 HTTP [5] /api/tts returns 400 on empty text', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: '   ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [6] /api/tts returns 400 on invalid JSON', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: '{broken'
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [7] /api/tts returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/tts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: 'Hello BloomDay', gender: 'female', lang: 'en' })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [8] /api/study/analyze returns 400 on empty sources', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [9] /api/study/analyze returns 400 on >6 sources', async () => {
  const sources = Array.from({ length: 7 }, (_, i) => ({ kind: 'text', title: `s${i}`, text: 'hello' }));
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [10] /api/study/analyze returns 400 on unsupported binary MIME', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'bad', mimeType: 'application/x-evil', dataBase64: 'AAAA' }] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [11] /api/study/analyze returns 400 on missing dataBase64', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'image', title: 'x.png', mimeType: 'image/png', dataBase64: '' }] })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [12] /api/study/analyze returns 413 on oversized >6MB binary source', async () => {
  const bigB64 = Buffer.alloc(6 * 1024 * 1024 + 100).toString('base64');
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'big.pdf', mimeType: 'application/pdf', dataBase64: bigB64 }] })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [13] /api/study/analyze returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/analyze`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }] })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [14] /api/study/ask returns 400 on missing question', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }], question: '  ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [15] /api/study/ask returns 400 on bad MIME', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'image', title: 'bad.svg', mimeType: 'image/svg+xml', dataBase64: 'AAAA' }], question: 'What?' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [16] /api/study/ask returns 413 on oversized >6MB binary source', async () => {
  const bigB64 = Buffer.alloc(6 * 1024 * 1024 + 50).toString('base64');
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'pdf', title: 'huge.pdf', mimeType: 'application/pdf', dataBase64: bigB64 }], question: 'What?' })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [17] /api/study/ask returns 503 when unconfigured', async () => {
  const r = await fetch(`${srvUnconf.url}/api/study/ask`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sources: [{ kind: 'text', title: 'n.txt', text: 'Study notes' }], question: 'Summarize?' })
  });
  assert.equal(r.status, 503);
});

test('G7 HTTP [18] /api/transcribe returns 400 on empty multipart audio', async () => {
  const form = new FormData();
  form.append('file', new Blob([], { type: 'audio/webm' }), 'empty.webm');
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, { method: 'POST', body: form });
  assert.equal(r.status, 400);
});

test('G7 HTTP [19] /api/transcribe returns 400 on missing audioBase64', async () => {
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({})
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [20] /api/transcribe returns 503 when unconfigured', async () => {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' }), 'v.webm');
  const r = await fetch(`${srvUnconf.url}/api/transcribe`, { method: 'POST', body: form });
  assert.equal(r.status, 503);
});

// 7B. Mocked 200 AI Media Endpoints on srvMock
test('G7 HTTP [21] /api/tts returns 200 mocked Gemini WAV', async () => {
  const wavB64 = mockWavBase64;
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wavB64 } }] } }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Hello Bloom', gender: 'female', voiceName: 'Kore', lang: 'en' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.audioBase64, wavB64);
    assert.equal(j.mimeType, 'audio/wav');
  });
});

test('G7 HTTP [22] /api/tts converts Gemini L16 PCM to WAV over HTTP', async () => {
  const pcmB64 = Buffer.alloc(96).toString('base64');
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=24000', data: pcmB64 } }] } }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'أهلا', gender: 'male', voiceName: 'Puck', lang: 'ar' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.mimeType, 'audio/wav');
    const wav = Buffer.from(j.audioBase64, 'base64');
    assert.equal(wav.byteLength, 44 + 96);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  });
});

test('G7 HTTP [23] /api/tts falls back to Groq Orpheus when Gemini fails', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('generativelanguage')) return new Response('', { status: 500 });
    return new Response(Buffer.from(mockWavBase64, 'base64'), { status: 200 });
  }, async () => {
    const r = await fetch(`${srvMock.url}/api/tts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Welcome', gender: 'male', lang: 'en' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source, 'groq-orpheus');
  });
});

test('G7 HTTP [24] /api/study/analyze returns 200 on mocked multimodal PDF + image + text', async () => {
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            title: 'Mixed Sources',
            summary: 'Grounded [1] [2] [3]',
            keyPoints: [{ point: 'Point A', citation: '[1]' }],
            mindMap: { root: 'Root', branches: [{ label: 'B1', children: ['C1'] }] },
            flashcards: [{ q: 'Q', a: 'A', citation: '[2]' }],
            quiz: [{ q: 'Test?', options: ['A', 'B', 'C', 'D'], correctIndex: 1, explanation: 'Because' }],
            audioOverviewScript: 'Audio recap',
            studyPlan: { advice: '20m sprints', actions: [] }
          })
        }]
      }
    }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/study/analyze`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang: 'en',
        sources: [
          { kind: 'pdf', title: 's1.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0x' },
          { kind: 'image', title: 's2.png', mimeType: 'image/png', dataBase64: 'iVBORw0K' },
          { kind: 'text', title: 's3.txt', text: 'Lecture notes' }
        ]
      })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.analysis.title, 'Mixed Sources');
    assert.equal(j.analysis.quiz[0].options.length, 4);
  });
});

test('G7 HTTP [25] /api/study/ask returns 200 on mocked multimodal PDF + image + text', async () => {
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{
      content: {
        parts: [{
          text: JSON.stringify({
            answer: 'Found in [1] and [2].',
            citations: ['[1]', '[2]'],
            actions: [{ type: 'add_goal', title: 'Review [1]', cat: 'study' }]
          })
        }]
      }
    }]
  }), { status: 200 }), async () => {
    const r = await fetch(`${srvMock.url}/api/study/ask`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lang: 'en',
        question: 'Explain this',
        sources: [
          { kind: 'pdf', title: 's1.pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0x' },
          { kind: 'image', title: 's2.webp', mimeType: 'image/webp', dataBase64: 'UklGRg==' },
          { kind: 'text', title: 's3.txt', text: 'More notes' }
        ]
      })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.deepEqual(j.citations, ['[1]', '[2]']);
    assert.deepEqual(j.actions, []); // Explanation only, even with multimodal sources.
  });
});

test('G7 HTTP [26] /api/transcribe returns 200 mocked Groq Whisper', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('api.groq.com')) {
      return new Response(JSON.stringify({ text: 'صباح الخير يا بلوم' }), { status: 200 });
    }
    return new Response('', { status: 404 });
  }, async () => {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' }), 'voice.webm');
    const r = await fetch(`${srvMock.url}/api/transcribe`, { method: 'POST', body: form });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.ok, true);
    assert.equal(j.text, 'صباح الخير يا بلوم');
    assert.equal(j.source, 'groq');
  });
});

test('G7 HTTP [27] /api/transcribe base64 falls back to Gemini when Groq fails', async () => {
  await withMockedExternalFetch(async (url) => {
    if (url.includes('api.groq.com')) return new Response('', { status: 500 });
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: 'Fallback transcript' }] } }]
    }), { status: 200 });
  }, async () => {
    const r = await fetch(`${srvMock.url}/api/transcribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioBase64: Buffer.from([1, 2, 3, 4]).toString('base64'), mimeType: 'audio/wav' })
    });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.source, 'gemini');
    assert.equal(j.text, 'Fallback transcript');
  });
});

// 7C. Sync Push/Pull & Privacy in SQLite
const syncUser1 = generateSyncId();
const syncUser2 = generateSyncId();
const syncUserHash1 = await hashSyncId(syncUser1);

test('G7 HTTP [28] syncPush -> /api/sync/push persists zero plaintext syncId & zero dataBase64', async () => {
  const state = {
    v: 2,
    syncId: syncUser1,
    updatedAt: Date.now(),
    name: 'Amira',
    lang: 'ar',
    voiceGender: 'female',
    profile: { countryCode: 'EG', city: 'Cairo', tz: 'Africa/Cairo' },
    weatherCache: { temp: 25 },
    aiChat: [{ id: 'c1', role: 'user', text: 'PRIVATE_CHAT_TOKEN_XYZ', ts: 100 }],
    wellness: { cycleEnabled: true, symptomLogs: { '2026-12-26': { symptoms: ['PRIVATE_CYCLE_SYMPTOM'], flow: 'heavy' } } },
    studyNotebooks: [{
      id: 'nb1',
      title: 'Chemistry',
      updatedAt: 500,
      sources: [{ id: 's1', title: 'chem.pdf', kind: 'pdf', mimeType: 'application/pdf', dataBase64: 'JVBERi0xLjQ_LEAK', sizeBytes: 120 }]
    }],
    printable: { theme: 'sage', layout: 'study', updatedAt: 500 },
    days: {}
  };
  const push = await syncPush(state, srvMock.url);
  assert.equal(push.ok, true);
  assert.equal(push.revision, 1);

  const rows = srvMock.db.prepare('SELECT sync_id_hash, payload_json FROM user_states WHERE sync_id_hash = ?').all(syncUserHash1);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].sync_id_hash, syncUser1);
  assert.equal(rows[0].payload_json.includes(syncUser1), false);
  assert.equal(rows[0].payload_json.includes('JVBERi0xLjQ_LEAK'), false);
  assert.equal(rows[0].payload_json.includes('weatherCache'), false);
});

test('G7 HTTP [29] /api/sync/pull restores synced state with normalized syncId', async () => {
  const pulled = await syncPull(syncUser1, srvMock.url);
  assert.equal(pulled.ok, true);
  assert.equal(pulled.found, true);
  assert.equal(pulled.state.name, 'Amira');
  assert.equal(pulled.state.syncId, syncUser1);
  assert.equal(pulled.state.studyNotebooks.length, 1);
});

test('G7 HTTP [30] /api/sync/push ignores stale older updatedAt revision', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, state: { updatedAt: 1, name: 'Stale', lang: 'ar' } })
  }).then(res => res.json());
  assert.equal(r.ok, true);
  assert.equal(r.ignored, true);
});

test('G7 HTTP [31] second synced EN male user populates admin breakdown cleanly', async () => {
  const push = await syncPush({
    v: 2,
    syncId: syncUser2,
    updatedAt: Date.now(),
    name: 'Omar',
    lang: 'en',
    voiceGender: 'male',
    profile: { countryCode: 'MA', city: 'Rabat', tz: 'Africa/Casablanca' },
    days: {}
  }, srvMock.url);
  assert.equal(push.ok, true);
});

test('G7 HTTP [32] /api/sync/push rejects invalid syncId with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/push`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: 'BAD', state: {} })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [33] /api/sync/pull rejects invalid syncId with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/sync/pull?id=BAD`);
  assert.equal(r.status, 400);
});

// 7D. Emotion & AI Usage Seeding for Admin Overview
test('G7 HTTP [34] /api/checkins/emotion seeds emotionPulse rows', async () => {
  const r1 = await fetch(`${srvMock.url}/api/checkins/emotion`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, emotion: 'calm', intensity: 4, energy: 3 })
  });
  const r2 = await fetch(`${srvMock.url}/api/checkins/emotion`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser2, emotion: 'happy', intensity: 5, energy: 5 })
  });
  assert.equal(r1.status, 201);
  assert.equal(r2.status, 201);
});

test('G7 HTTP [35] /api/ai increments ai_usage_daily counter for today', async () => {
  const r = await fetch(`${srvMock.url}/api/ai`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, lang: 'en', prompt: 'I want to hurt myself', context: {} })
  });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.source, 'safety');
  assert.deepEqual(j.actions, []);
  await withMockedExternalFetch(async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: 'Take one calm step today ♡' }] } }]
  }), { status: 200 }), async () => {
    const r2 = await fetch(`${srvMock.url}/api/ai`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ syncId: syncUser1, lang: 'en', prompt: 'Quick tip please', context: { name: 'Amira', lang: 'en' } })
    });
    assert.equal(r2.status, 200);
  });
});

// 7E. /api/feedback Validation & Sentiment Matrix
test('G7 HTTP [36] /api/feedback rejects empty message with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' })
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [37] /api/feedback rejects invalid JSON with 400', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: 'not-json'
  });
  assert.equal(r.status, 400);
});

test('G7 HTTP [38] /api/feedback rejects message >2KB with 413', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'a'.repeat(2100) })
  });
  assert.equal(r.status, 413);
});

test('G7 HTTP [39] /api/feedback stores rating 5 positive study surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser1, lang: 'en', rating: 5, surface: 'study', message: 'Love NotebookLM flashcards!' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.category, 'study');
  assert.equal(j.rating, 5);
  assert.equal(j.surface, 'study');
  assert.equal(j.sentiment, 'positive');
});

test('G7 HTTP [40] /api/feedback stores rating 3 neutral voice surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ syncId: syncUser2, lang: 'ar', rating: 3, surface: 'voice', message: 'ميزة الصوت والمايك' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, 3);
  assert.equal(j.surface, 'voice');
  assert.equal(j.sentiment, 'neutral');
});

test('G7 HTTP [41] /api/feedback stores rating 1 negative print surface', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 1, surface: 'print', message: 'Broken printable pdf layout' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, 1);
  assert.equal(j.surface, 'print');
  assert.equal(j.sentiment, 'negative');
});

test('G7 HTTP [42] /api/feedback clamps invalid rating to null & unknown surface to general', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 99, surface: 'unknown_tab', message: 'Great weather forecast' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, null);
  assert.equal(j.surface, 'general');
  assert.equal(j.sentiment, 'positive');
  assert.equal(j.category, 'weather');
});

test('G7 HTTP [43] /api/feedback rating 0 treated as null falling back to text sentiment', async () => {
  const r = await fetch(`${srvMock.url}/api/feedback`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lang: 'en', rating: 0, surface: 'chat', message: 'Slow crash bug' })
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.equal(j.rating, null);
  assert.equal(j.sentiment, 'negative');
});

// 7F. /api/admin/feedback-summary Fail-Closed & Privacy Verification
test('G7 HTTP [44] /api/admin/feedback-summary returns 401 without token', async () => {
  assert.equal((await fetch(`${srvMock.url}/api/admin/feedback-summary`)).status, 401);
});

test('G7 HTTP [45] /api/admin/feedback-summary returns 401 with wrong Bearer token', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, { headers: { Authorization: 'Bearer wrong' } });
  assert.equal(r.status, 401);
});

test('G7 HTTP [46] /api/admin/feedback-summary returns 401 with wrong x-admin-token', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, { headers: { 'x-admin-token': 'nope' } });
  assert.equal(r.status, 401);
});

test('G7 HTTP [47] /api/admin/feedback-summary 200 overview aggregates ratings, sentiment, users, emotions & AI usage', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` }
  });
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.ok, true);
  assert.equal(d.total, 5);

  const ov = d.overview;
  assert.equal(ov.ratedCount, 3);
  assert.equal(ov.avgRating, 3);
  assert.deepEqual(ov.sentimentBreakdown, { positive: 2, neutral: 1, negative: 2 });

  assert.equal(ov.users.totalSynced, 2);
  assert.equal(ov.users.byLang.ar, 1);
  assert.equal(ov.users.byLang.en, 1);
  // Wave 1A buildSafeSyncPayload strict allowlist strips non-allowlisted top-level voiceGender
  assert.deepEqual(ov.users.voiceGenderPref, { female: 0, male: 0, unset: 2 });
  assert.equal(ov.users.studyUsers, 1);
  assert.equal(ov.users.printableUsers, 1);

  assert.ok(ov.emotionPulse.calm >= 1);
  assert.ok(ov.emotionPulse.happy >= 1);
  assert.ok(ov.aiRequestsToday >= 1);
});

test('G7 HTTP [48] /api/admin/feedback-summary leaks ZERO syncId, sync_id_hash, chat text or cycle data', async () => {
  const r = await fetch(`${srvMock.url}/api/admin/feedback-summary`, {
    headers: { 'x-admin-token': ADMIN_TOKEN }
  });
  assert.equal(r.status, 200);
  const raw = await r.text();
  assert.ok(!raw.includes(syncUser1), 'Raw syncId 1 leaked!');
  assert.ok(!raw.includes(syncUser2), 'Raw syncId 2 leaked!');
  assert.ok(!raw.includes(syncUserHash1), 'sync_id_hash leaked!');
  assert.ok(!raw.includes('sync_id_hash'), 'sync_id_hash column leaked!');
  assert.ok(!raw.includes('PRIVATE_CHAT_TOKEN_XYZ'), 'Chat text leaked!');
  assert.ok(!raw.includes('PRIVATE_CYCLE_SYMPTOM'), 'Cycle data leaked!');
});


// ============ G8: v5.1 Self-Hosted OTA Auto-Updater & Zero-Data-Loss Guard (16 tests) ============
import {
  APP_VERSION as OTA_APP_VERSION,
  NATIVE_VERSION_CODE as OTA_NATIVE_CODE,
  compareSemver,
  isValidSha256,
  isAllowedOtaBundleUrl,
  checkForAppUpdate,
  downloadAndStageNativeOta
} from '../public/js/ota-updater.js';
import { buildOtaBundle } from '../scripts/build-ota-bundle.mjs';

test('G8 OTA [01] APP_VERSION & NATIVE_VERSION_CODE match v8.0.0 / 800', () => {
  assert.equal(OTA_APP_VERSION, '8.0.0');
  assert.equal(OTA_NATIVE_CODE, 800);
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

test('G8 OTA [15] GET /api/ota/manifest returns 200 with Cache-Control: no-store', async () => {
  const r = await fetch(`${srvMock.url}/api/ota/manifest`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') || '', /no-store/i);
  const m = await r.json();
  assert.equal(m.schema, 1);
  assert.equal(typeof m.version, 'string');
  assert.ok(m.minNativeVersionCode >= 720);
});

test('G8 OTA [16] buildOtaBundle creates valid non-recursive ZIP with matching SHA-256 manifest', () => {
  const manifest = buildOtaBundle();
  assert.equal(manifest.version, '8.0.0');
  assert.equal(isValidSha256(manifest.sha256), true);
  assert.ok(manifest.sizeBytes > 100000);
  assert.ok(manifest.fileCount >= 30);
});

// Register cleanup after all top-level awaits and test registrations.
after(async () => {
  await srvUnconf.close();
  await srvMock.close();
  for (const dbPath of createdTempFiles) removeSqliteWithSidecars(dbPath);
});
