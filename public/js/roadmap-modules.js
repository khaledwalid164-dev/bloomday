// @ts-check
/**
 * BloomDay Roadmap Modules (F01..F10) — local-first, kill-switchable, AR/EN parity.
 * Separate schema version from BloomDay 5.2.0 (`roadmap-local-v1`).
 * Pure ESM, zero external dependencies, Node.js-safe, Worker-safe, browser-safe.
 *
 * Error isolation guarantee: module failures NEVER throw through `runRoadmapModule`
 * and NEVER block opening `Today`. Max 3 taps after setup; optional `Today` pin state.
 */

export const ROADMAP_SCHEMA_VERSION = 'roadmap-local-v1';

/** @typedef {'ar' | 'en'} Locale */
/** @typedef {typeof globalThis & { Buffer: { from(data: Uint8Array | string, encoding?: string): Uint8Array & { toString(encoding: string): string } } }} BufferGlobal */
/** @typedef {{ ar: string, en: string }} BilingualText */

export const ROADMAP_MODULE_IDS = (
  Object.freeze(/** @type {const} */ (['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07', 'F08', 'F09', 'F10']))
);

/** @typedef {(typeof ROADMAP_MODULE_IDS)[number]} RoadmapModuleId */

export const SENSITIVE_DOMAINS = (
  Object.freeze(/** @type {const} */ (['faith', 'cycle', 'food', 'finance', 'chats', 'health']))
);

/**
 * ISO-4217 minor-unit decimal precision map for exact integer math (F09).
 * @type {Readonly<Record<string, 0 | 2 | 3>>}
 */
export const CURRENCY_MINOR_DECIMALS = Object.freeze({
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  UGX: 0,
  RWF: 0,
  USD: 2,
  EUR: 2,
  GBP: 2,
  EGP: 2,
  SAR: 2,
  AED: 2,
  QAR: 2,
  CAD: 2,
  AUD: 2,
  TRY: 2,
  MAD: 2,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
  IQD: 3,
  LYD: 3
});

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const CURRENCY_RE = /^[A-Z]{3}$/;
const MS_PER_MIN = 60_000;
const MS_PER_HOUR = 3_600_000;
const MS_PER_DAY = 86_400_000;

/**
 * All 10 roadmap module descriptors for the "My Space / مساحتي" index.
 * Never adds 10 navigation tabs; users may optionally pin chosen modules to Today.
 */
export const ROADMAP_MODULE_CATALOG = Object.freeze([
  Object.freeze({
    id: 'F01',
    key: 'exam_mode',
    title: Object.freeze({ ar: 'وضع الامتحانات', en: 'Exam Mode' }),
    summary: Object.freeze({ ar: 'خطة مذاكرة تحمي النوم وتعيد جدولة المستقبل فقط.', en: 'Study plan that protects sleep and reschedules future sessions only.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F02',
    key: 'travel_mode',
    title: Object.freeze({ ar: 'وضع السفر', en: 'Travel Mode' }),
    summary: Object.freeze({ ar: 'مناطق زمنية يدوية دون GPS مع معاينة التوقيتين وحماية السجل الماضي.', en: 'Manual time zones without GPS, dual-time preview, and intact past logs.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F03',
    key: 'time_capsule',
    title: Object.freeze({ ar: 'كبسولة الزمن', en: 'Time Capsule' }),
    summary: Object.freeze({ ar: 'رسالة محلية مغلقة مخفية من البحث والمساعد والإشعارات حتى موعدها.', en: 'Sealed local message hidden from search, AI, and notifications until due.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F04',
    key: 'vision_board',
    title: Object.freeze({ ar: 'لوحة الأحلام', en: 'Vision Board' }),
    summary: Object.freeze({ ar: 'بطاقات مرنة مرتبطة بالأهداف دون استنتاج للجسم أو الشخصية.', en: 'Flexible goal cards with keyboard/drag reorder and zero body or personality inference.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F05',
    key: 'year_review',
    title: Object.freeze({ ar: 'مراجعة السنة', en: 'Year Review' }),
    summary: Object.freeze({ ar: 'ملخص محلي من الإنجازات الفريدة يستبعد الأقسام الحساسة من المشاركة افتراضيًا.', en: 'Local unique-completion recap excluding sensitive sections from sharing by default.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F06',
    key: 'study_buddy',
    title: Object.freeze({ ar: 'زميلة المذاكرة', en: 'Study Buddy' }),
    summary: Object.freeze({ ar: 'مؤقت فردي أو غرفة ثنائية بدعوة لمرة واحدة (محاكاة مختبر فقط، مغلقة للقاصرات).', en: 'Solo timer or lab-mocked one-time duo invite (blocked for minors/unknown age).' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F07',
    key: 'skill_coach',
    title: Object.freeze({ ar: 'مدرّب المهارات', en: 'Skill Coach' }),
    summary: Object.freeze({ ar: 'تقدّم مبني على الممارسة والأدلة مع معيار تقييم ذاتي وعينة رسم 3 أيام.', en: 'Practice-based progression with self-assessment rubrics and a 3-day drawing sample.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F08',
    key: 'smart_wardrobe',
    title: Object.freeze({ ar: 'خزانة الملابس', en: 'Smart Wardrobe' }),
    summary: Object.freeze({ ar: 'تنسيق محلي قائم على القواعد دون رفع صور أو تحليل جسد.', en: 'Local rule-based outfit matching with zero photo upload or body analysis.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F09',
    key: 'savings',
    title: Object.freeze({ ar: 'الادخار', en: 'Savings' }),
    summary: Object.freeze({ ar: 'دفتر محلي بأعداد صحيحة يفصل العملات ويدعم العكس دون ربط بنكي.', en: 'Integer minor-unit ledger separating currencies with idempotent reversals and zero bank links.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  }),
  Object.freeze({
    id: 'F10',
    key: 'routine_library',
    title: Object.freeze({ ar: 'مكتبة الروتين العالمية', en: 'Global Routine Library' }),
    summary: Object.freeze({ ar: 'قوالب بداية ثنائية اللغة واستيراد JSON مقيد بالمخطط مع عزل النسخة الخاصة.', en: 'Bilingual starter templates and schema-validated copy-on-import JSON.' }),
    defaultEnabled: true,
    maxTapsAfterSetup: 3,
    localOnly: true,
    canPinToToday: true,
    offlineReady: true,
    supportsPreview: true,
    supportsCancel: true,
    supportsUndo: true,
    schemaVersion: ROADMAP_SCHEMA_VERSION
  })
]);

const MODULE_KEY_BY_ID = Object.freeze(
  ROADMAP_MODULE_CATALOG.reduce((acc, m) => {
    acc[m.id] = m.key;
    return acc;
  }, /** @type {Record<string, string>} */ ({}))
);

/* ============================== Shared Helpers ============================== */

/** @type {number} */
let _idSeq = 0;

/**
 * Generate a deterministic-friendly local ID.
 * @param {string} prefix
 * @param {string | undefined} [explicit]
 * @returns {string}
 */
function makeId(prefix, explicit) {
  if (typeof explicit === 'string' && explicit.trim()) {
    return cleanText(explicit, 80).replace(/[^A-Za-z0-9_.:-]/g, '_');
  }
  _idSeq = (_idSeq + 1) % 1_000_000;
  return `${prefix}_${Date.now().toString(36)}_${_idSeq.toString(36)}`;
}

/**
 * @param {unknown} value
 * @param {number} [maxLen=400]
 * @returns {string}
 */
function cleanText(value, maxLen = 400) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\u0000/g, '').trim().slice(0, maxLen);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * @param {string | undefined} value
 * @returns {Locale}
 */
function normalizeLocale(value) {
  return String(value || 'ar').toLowerCase().startsWith('en') ? 'en' : 'ar';
}

/**
 * @param {string} dateStr
 * @returns {boolean}
 */
function isValidDateKey(dateStr) {
  if (!DATE_RE.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * @param {string} dateStr
 * @returns {number}
 */
function dateKeyToUtcMs(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d, 0, 0, 0, 0);
}

/**
 * @param {number} utcMs
 * @returns {string}
 */
function utcMsToDateKey(utcMs) {
  const dt = new Date(utcMs);
  const y = String(dt.getUTCFullYear()).padStart(4, '0');
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
function addDaysKey(dateStr, deltaDays) {
  return utcMsToDateKey(dateKeyToUtcMs(dateStr) + deltaDays * MS_PER_DAY);
}

/**
 * @param {string} startDate
 * @param {string} endDate
 * @returns {number}
 */
function diffDaysKey(startDate, endDate) {
  return Math.round((dateKeyToUtcMs(endDate) - dateKeyToUtcMs(startDate)) / MS_PER_DAY);
}

/**
 * @param {string} zone
 * @returns {boolean}
 */
function isValidTimeZone(zone) {
  if (typeof zone !== 'string' || !zone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Format UTC ms into wall-clock parts inside an IANA timezone using h23 (00..23).
 * @param {number} utcMs
 * @param {string} timeZone
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number, dateKey: string, timeKey: string }}
 */
function getZonedParts(utcMs, timeZone) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  /** @type {Record<string, number>} */
  const map = {};
  for (const part of parts) {
    if (part.type !== 'literal') map[part.type] = Number(part.value);
  }
  const hour = map.hour === 24 ? 0 : map.hour;
  const dateKey = `${String(map.year).padStart(4, '0')}-${String(map.month).padStart(2, '0')}-${String(map.day).padStart(2, '0')}`;
  const timeKey = `${String(hour).padStart(2, '0')}:${String(map.minute).padStart(2, '0')}`;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
    dateKey,
    timeKey
  };
}

/**
 * Offset in minutes (local - UTC) at a given UTC instant.
 * E.g. Kathmandu = +345, Kiritimati = +840, Honolulu = -600.
 * @param {number} utcMs
 * @param {string} timeZone
 * @returns {number}
 */
function getZoneOffsetMinutes(utcMs, timeZone) {
  const p = getZonedParts(utcMs, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const truncated = Math.floor(utcMs / 1000) * 1000;
  return Math.round((asUtc - truncated) / MS_PER_MIN);
}

/**
 * Format offset minutes as `UTC+05:45` / `UTC-10:00`.
 * @param {number} offsetMin
 * @returns {string}
 */
function formatOffsetLabel(offsetMin) {
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `UTC${sign}${hh}:${mm}`;
}

/**
 * Pure-JS FIPS 180-4 SHA-256 hex digest (synchronous, Node + Browser + Worker safe).
 * Used for one-time study buddy invite digests (F06) so raw tokens are not stored in rooms.
 * @param {string} input
 * @returns {string}
 */
function sha256Hex(input) {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(String(input ?? ''));
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const buf = new Uint8Array(paddedLen);
  buf.set(bytes);
  buf[bytes.length] = 0x80;
  const view = new DataView(buf.buffer);
  const highBits = Math.floor(bitLen / 0x100000000);
  const lowBits = bitLen >>> 0;
  view.setUint32(paddedLen - 8, highBits, false);
  view.setUint32(paddedLen - 4, lowBits, false);

  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const W = new Uint32Array(64);
  /** @param {number} n @param {number} c */
  const rotr = (n, c) => (n >>> c) | (n << (32 - c));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

/**
 * Pure UTF-8 base64 encode (Node + Browser + Worker safe).
 * @param {string} text
 * @returns {string}
 */
function encodeUtf8Base64(text) {
  const bytes = new TextEncoder().encode(text);
  if (typeof /** @type {BufferGlobal} */ (globalThis).Buffer === 'function') {
    return /** @type {BufferGlobal} */ (globalThis).Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return globalThis.btoa(binary);
}

/**
 * Pure UTF-8 base64 decode (Node + Browser + Worker safe).
 * @param {string} b64
 * @returns {string}
 */
function decodeUtf8Base64(b64) {
  if (typeof /** @type {BufferGlobal} */ (globalThis).Buffer === 'function') {
    return new TextDecoder('utf-8').decode(/** @type {BufferGlobal} */ (globalThis).Buffer.from(b64, 'base64'));
  }
  const binary = globalThis.atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Deep clone plain JSON-compatible data for isolation.
 * @template T
 * @param {T} value
 * @returns {T}
 */
function cloneData(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(value));
}

/**
 * Parse a timestamp / Date / ms into finite epoch ms, or null.
 * @param {unknown} value
 * @returns {number | null}
 */
function toEpochMs(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.getTime();
  if (typeof value === 'string' && value.trim()) {
    const parsed = Date.parse(value.trim());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Parse any date-like value into a YYYY-MM-DD key inside `timeZone`.
 * @param {unknown} value
 * @param {string} [timeZone='UTC']
 * @returns {string | null}
 */
function toDateKeyInZone(value, timeZone = 'UTC') {
  if (typeof value === 'string' && isValidDateKey(value.trim())) return value.trim();
  const ms = toEpochMs(value);
  if (ms === null) return null;
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return getZonedParts(ms, tz).dateKey;
}

/* ==================== Registry, Kill-Switches & Isolation ==================== */

/**
 * Create a local roadmap container state isolated from BloomDay 5.2.0 schema.
 * @param {{ enabledModules?: Record<string, boolean>, pinnedToToday?: string[], capsules?: any[] }} [overrides]
 */
export function createRoadmapState(overrides = {}) {
  /** @type {Record<string, boolean>} */
  const enabledModules = {};
  for (const mod of ROADMAP_MODULE_CATALOG) {
    enabledModules[mod.id] = overrides.enabledModules?.[mod.id] !== undefined
      ? Boolean(overrides.enabledModules[mod.id])
      : mod.defaultEnabled;
  }
  const validSet = new Set(/** @type {readonly string[]} */ (ROADMAP_MODULE_IDS));
  const pinnedToToday = Array.from(
    new Set((Array.isArray(overrides.pinnedToToday) ? overrides.pinnedToToday : []).filter((id) => validSet.has(id)))
  );
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    enabledModules,
    pinnedToToday,
    capsules: Array.isArray(overrides.capsules) ? overrides.capsules.flatMap(restoreCapsule) : [],
    lastErrorByModule: /** @type {Record<string, string>} */ ({})
  };
}

/**
 * Fail-safe kill-switch check. Missing or unknown IDs return false.
 * @param {string} moduleId
 * @param {Record<string, boolean> | null | undefined} [killSwitches]
 * @returns {boolean}
 */
export function isModuleEnabled(moduleId, killSwitches) {
  const key = MODULE_KEY_BY_ID[moduleId];
  if (!key) return false;
  if (!killSwitches || typeof killSwitches !== 'object') return true;
  if (killSwitches.global === false || killSwitches.ALL === false) return false;
  if (killSwitches[moduleId] === false || killSwitches[key] === false) return false;
  return true;
}

/**
 * Toggle kill-switch for one module without mutating previous state.
 * @param {ReturnType<typeof createRoadmapState>} state
 * @param {string} moduleId
 * @param {boolean} enabled
 */
export function setModuleKillSwitch(state, moduleId, enabled) {
  if (!MODULE_KEY_BY_ID[moduleId]) return state;
  return {
    ...state,
    enabledModules: {
      ...state.enabledModules,
      [moduleId]: Boolean(enabled)
    }
  };
}

/**
 * Optional pin/unpin of a module shortcut inside `Today` (never forces 10 tabs).
 * @param {ReturnType<typeof createRoadmapState>} state
 * @param {string} moduleId
 * @param {boolean} pinned
 */
export function pinModuleToToday(state, moduleId, pinned) {
  if (!MODULE_KEY_BY_ID[moduleId]) return state;
  const set = new Set(state.pinnedToToday || []);
  if (pinned) set.add(moduleId);
  else set.delete(moduleId);
  return { ...state, pinnedToToday: Array.from(set) };
}

/**
 * Error-isolation wrapper: disabled or throwing modules NEVER block `Today`.
 * @template T
 * @param {string} moduleId
 * @param {() => T} fn
 * @param {{ killSwitches?: Record<string, boolean>, locale?: string }} [opts]
 * @returns {{ ok: true, moduleId: string, blocksToday: false, value: T } | { ok: false, moduleId: string, blocksToday: false, blocked?: boolean, degraded?: boolean, reason: string, message: BilingualText }}
 */
export function runRoadmapModule(moduleId, fn, opts = {}) {
  if (!isModuleEnabled(moduleId, opts.killSwitches)) {
    return {
      ok: false,
      moduleId,
      blocksToday: false,
      blocked: true,
      reason: 'module_disabled',
      message: {
        ar: 'هذه الوحدة معطلة حاليًا ولن تؤثر على شاشة اليوم.',
        en: 'This module is currently disabled and does not block Today.'
      }
    };
  }
  try {
    return {
      ok: true,
      moduleId,
      blocksToday: false,
      value: fn()
    };
  } catch (err) {
    const reason = cleanText(err instanceof Error ? err.message : String(err), 160) || 'module_error';
    return {
      ok: false,
      moduleId,
      blocksToday: false,
      degraded: true,
      reason,
      message: {
        ar: 'تعذر تشغيل هذه الوحدة مؤقتًا؛ شاشة اليوم تعمل بشكل طبيعي.',
        en: 'This module is temporarily unavailable; Today continues normally.'
      }
    };
  }
}

/**
 * Build the localized "My Space / مساحتي" index for all 10 modules.
 * @param {{ killSwitches?: Record<string, boolean>, pinnedIds?: string[], locale?: string }} [opts]
 */
export function getRoadmapIndex(opts = {}) {
  const locale = normalizeLocale(opts.locale);
  const pinnedSet = new Set(Array.isArray(opts.pinnedIds) ? opts.pinnedIds : []);
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    placement: 'my_space',
    addsTenTabs: false,
    locale,
    modules: ROADMAP_MODULE_CATALOG.map((m) => ({
      ...m,
      enabled: isModuleEnabled(m.id, opts.killSwitches),
      pinnedToToday: pinnedSet.has(m.id),
      displayTitle: m.title[locale],
      displaySummary: m.summary[locale]
    }))
  };
}

/* =========================== F01 • Exam Mode ============================ */

/**
 * @typedef {'hard' | 'medium' | 'easy'} ExamDifficulty
 * @typedef {{ id?: string, label: string, pageRef?: string, estimatedMinutes?: number, userAdjustedMinutes?: number, difficulty?: ExamDifficulty | number, missingFile?: boolean }} ExamMaterialInput
 */

/**
 * Normalize difficulty to rank (3=hard first, 2=medium, 1=easy).
 * @param {ExamDifficulty | number | undefined} difficulty
 * @returns {{ rank: number, label: ExamDifficulty }}
 */
function normalizeDifficulty(difficulty) {
  if (difficulty === 'hard' || difficulty === 3) return { rank: 3, label: 'hard' };
  if (difficulty === 'easy' || difficulty === 1) return { rank: 1, label: 'easy' };
  return { rank: 2, label: 'medium' };
}

/**
 * Build sleep-safe study schedule across `[startDate..deadline]`.
 * @param {Array<{ id: string, label: string, pageRef: string | null, kind: 'study' | 'review' | 'mock_test', difficulty: ExamDifficulty, rank: number, minutes: number }>} workItems
 * @param {string} startDate
 * @param {string} deadline
 * @param {Set<string>} excludedSet
 * @param {number} totalAvailableCap
 * @param {number} dailySafeCap
 * @param {number} bufferDays
 * @param {number} sessionMinutes
 */
function scheduleExamWork(workItems, startDate, deadline, excludedSet, totalAvailableCap, dailySafeCap, bufferDays, sessionMinutes) {
  const spanDays = Math.max(0, diffDaysKey(startDate, deadline));
  /** @type {string[]} */
  const eligibleDates = [];
  for (let i = 0; i <= spanDays; i++) {
    const key = addDaysKey(startDate, i);
    if (!excludedSet.has(key)) eligibleDates.push(key);
  }
  const effectiveBufferCount = eligibleDates.length > 1 ? Math.min(Math.max(0, bufferDays), eligibleDates.length - 1) : 0;
  const bufferDates = effectiveBufferCount > 0 ? eligibleDates.slice(eligibleDates.length - effectiveBufferCount) : [];
  const studyDates = effectiveBufferCount > 0 ? eligibleDates.slice(0, eligibleDates.length - effectiveBufferCount) : eligibleDates;

  const perDayBase = studyDates.length > 0 ? Math.min(dailySafeCap, Math.floor(totalAvailableCap / studyDates.length)) : 0;
  let extraPool = studyDates.length > 0 ? Math.min(totalAvailableCap - perDayBase * studyDates.length, studyDates.length * Math.max(0, dailySafeCap - perDayBase)) : 0;

  /** @type {Map<string, number>} */
  const remainingByDate = new Map();
  for (const d of studyDates) {
    let cap = perDayBase;
    if (extraPool > 0 && cap < dailySafeCap) {
      const add = Math.min(extraPool, dailySafeCap - cap);
      cap += add;
      extraPool -= add;
    }
    remainingByDate.set(d, cap);
  }

  /** @type {Array<{ id: string, date: string, materialId: string, label: string, pageRef: string | null, opensPage: string | null, kind: 'study' | 'review' | 'mock_test' | 'buffer', difficulty: ExamDifficulty, plannedMinutes: number, completedMinutes: number, status: 'planned' | 'in_progress' | 'completed' | 'skipped' }>} */
  const sessions = [];
  let scheduledMinutes = 0;
  let dateIdx = 0;
  /** @type {Array<{ id: string, label: string, kind: string, unscheduledMinutes: number, difficulty: ExamDifficulty }>} */
  const deferredItems = [];

  for (const item of workItems) {
    let left = Math.max(0, Math.round(item.minutes));
    while (left > 0 && dateIdx < studyDates.length) {
      const dateKey = studyDates[dateIdx];
      const rem = remainingByDate.get(dateKey) || 0;
      if (rem <= 0) {
        dateIdx++;
        continue;
      }
      const chunk = Math.min(left, rem, Math.max(15, sessionMinutes));
      sessions.push({
        id: makeId('exsess'),
        date: dateKey,
        materialId: item.id,
        label: item.label,
        pageRef: item.pageRef,
        opensPage: item.pageRef,
        kind: item.kind,
        difficulty: item.difficulty,
        plannedMinutes: chunk,
        completedMinutes: 0,
        status: 'planned'
      });
      remainingByDate.set(dateKey, rem - chunk);
      left -= chunk;
      scheduledMinutes += chunk;
      if (rem - chunk <= 0) dateIdx++;
    }
    if (left > 0) {
      deferredItems.push({
        id: item.id,
        label: item.label,
        kind: item.kind,
        unscheduledMinutes: left,
        difficulty: item.difficulty
      });
    }
  }

  for (const bDate of bufferDates) {
    sessions.push({
      id: makeId('exbuf'),
      date: bDate,
      materialId: 'buffer_day',
      label: 'Buffer & light catch-up',
      pageRef: null,
      opensPage: null,
      kind: 'buffer',
      difficulty: 'easy',
      plannedMinutes: 0,
      completedMinutes: 0,
      status: 'planned'
    });
  }

  return { sessions, scheduledMinutes, bufferDates, studyDates, deferredItems };
}

/**
 * F01: Create a sleep-protected, hard-sections-first exam study plan with buffer day & shortfall warning.
 * @param {{
 *   id?: string,
 *   courseId: string,
 *   title?: string,
 *   deadline: string,
 *   startDate?: string,
 *   nowDate?: string,
 *   tz?: string,
 *   availableMinutes?: number,
 *   excludedDays?: string[],
 *   materials?: ExamMaterialInput[],
 *   bufferDays?: number,
 *   sleepHoursProtected?: number,
 *   includeReview?: boolean,
 *   includeMockTest?: boolean,
 *   reviewMinutes?: number,
 *   mockTestMinutes?: number,
 *   sessionMinutes?: number,
 *   previousUiState?: Record<string, any> | null
 * }} input
 */
export function createExamPlan(input) {
  if (!isPlainObject(input)) throw new Error('Exam plan input must be an object');
  const courseId = cleanText(input.courseId, 80);
  if (!courseId) throw new Error('courseId is required');
  if (!isValidDateKey(input.deadline)) throw new Error('Valid deadline YYYY-MM-DD is required');

  const tz = isValidTimeZone(input.tz || '') ? String(input.tz) : 'UTC';
  const nowDate = toDateKeyInZone(input.nowDate || new Date().toISOString(), tz) || input.deadline;
  const startDate = isValidDateKey(input.startDate || '') ? String(input.startDate) : (nowDate <= input.deadline ? nowDate : input.deadline);

  // Protect sleep: NEVER cut below 7 hours (default 8h).
  const requestedSleep = Number(input.sleepHoursProtected ?? 8);
  const sleepHoursProtected = Number.isFinite(requestedSleep) ? Math.max(7, Math.min(10, requestedSleep)) : 8;
  const sleepProtectionApplied = Number.isFinite(requestedSleep) && requestedSleep < 7;
  const dailySafeCap = Math.max(0, Math.round((24 - sleepHoursProtected) * 60));

  const rawExcluded = Array.isArray(input.excludedDays) ? input.excludedDays : [];
  const excludedDays = Array.from(new Set(rawExcluded.filter((d) => isValidDateKey(String(d))))).sort();
  const excludedSet = new Set(excludedDays);

  const rawMaterials = Array.isArray(input.materials) ? input.materials : [];
  const materials = rawMaterials.map((m, idx) => {
    const diff = normalizeDifficulty(m?.difficulty);
    const est = Number.isFinite(Number(m?.userAdjustedMinutes))
      ? Math.max(0, Math.round(Number(m.userAdjustedMinutes)))
      : Math.max(0, Math.round(Number(m?.estimatedMinutes ?? 30)));
    return {
      id: makeId(`mat${idx + 1}`, m?.id),
      label: cleanText(m?.label, 120) || `Section ${idx + 1}`,
      pageRef: m?.pageRef ? cleanText(m.pageRef, 160) : null,
      estimatedMinutes: est,
      difficulty: diff.label,
      rank: diff.rank,
      missingFile: Boolean(m?.missingFile)
    };
  });

  // Sort hard sections first, preserving user effort numbers.
  const orderedMaterials = [...materials].sort((a, b) => b.rank - a.rank);
  const studyRequired = orderedMaterials.reduce((sum, m) => sum + m.estimatedMinutes, 0);
  const reviewMinutes = input.includeReview === false ? 0 : Math.max(0, Math.round(Number(input.reviewMinutes ?? 0)));
  const mockTestMinutes = input.includeMockTest === false ? 0 : Math.max(0, Math.round(Number(input.mockTestMinutes ?? 0)));
  const requiredMinutes = studyRequired + reviewMinutes + mockTestMinutes;

  const spanDays = Math.max(1, diffDaysKey(startDate, input.deadline) + 1);
  const maxTotalSleepSafe = spanDays * dailySafeCap;
  const userAvailable = Number.isFinite(Number(input.availableMinutes))
    ? Math.max(0, Math.round(Number(input.availableMinutes)))
    : Math.min(requiredMinutes, maxTotalSleepSafe);
  const availableMinutes = Math.min(userAvailable, maxTotalSleepSafe);

  const bufferDays = Math.max(0, Math.round(Number(input.bufferDays ?? 1)));
  const sessionMinutes = Math.max(15, Math.min(180, Math.round(Number(input.sessionMinutes ?? 30))));

  const workItems = orderedMaterials.map((m) => ({
    id: m.id,
    label: m.label,
    pageRef: m.pageRef,
    kind: /** @type {'study' | 'review' | 'mock_test'} */ ('study'),
    difficulty: m.difficulty,
    rank: m.rank,
    minutes: m.estimatedMinutes
  }));
  if (reviewMinutes > 0) {
    workItems.push({
      id: 'exam_review',
      label: 'Consolidated review',
      pageRef: null,
      kind: 'review',
      difficulty: 'medium',
      rank: 2,
      minutes: reviewMinutes
    });
  }
  if (mockTestMinutes > 0) {
    workItems.push({
      id: 'exam_mock_test',
      label: 'Mock test',
      pageRef: null,
      kind: 'mock_test',
      difficulty: 'hard',
      rank: 3,
      minutes: mockTestMinutes
    });
  }

  const sched = scheduleExamWork(workItems, startDate, input.deadline, excludedSet, availableMinutes, dailySafeCap, bufferDays, sessionMinutes);
  const shortfallMinutes = Math.max(0, requiredMinutes - availableMinutes);
  const autoExited = nowDate > input.deadline;
  const missingMaterials = materials.filter((m) => m.missingFile).map((m) => m.id);

  /** @type {BilingualText | null} */
  const shortfallWarning = shortfallMinutes > 0
    ? {
        ar: `يوجد نقص قدره ${shortfallMinutes} دقيقة عن المطلوب (${requiredMinutes} مقابل ${availableMinutes}). اختاري الأولويات دون اقتطاع وقت النوم (${sleepHoursProtected} ساعات محمية).`,
        en: `Shortfall of ${shortfallMinutes} minutes (${requiredMinutes} required vs ${availableMinutes} available). Pick priorities without cutting sleep (${sleepHoursProtected}h protected).`
      }
    : null;

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F01',
    id: makeId('exam', input.id),
    courseId,
    title: cleanText(input.title, 120) || courseId,
    deadline: input.deadline,
    startDate,
    tz,
    excludedDays,
    bufferDays: sched.bufferDates.length,
    bufferDates: sched.bufferDates,
    materials,
    sessionMinutes,
    reviewMinutes,
    mockTestMinutes,
    requiredMinutes,
    availableMinutes,
    scheduledMinutes: sched.scheduledMinutes,
    shortfallMinutes,
    shortfallWarning,
    sleepHoursProtected,
    sleepCutAllowed: false,
    sleepProtectionApplied,
    priorityChoices: orderedMaterials.slice(0, 3).map((m) => ({ id: m.id, label: m.label, difficulty: m.difficulty })),
    missingMaterials,
    deferredItems: sched.deferredItems,
    sessions: sched.sessions,
    previousUiState: input.previousUiState ? cloneData(input.previousUiState) : { activeView: 'today' },
    modeActive: !autoExited,
    autoExited,
    restorePreviousUi: autoExited,
    offlineReady: true
  };
}

/**
 * F01: Reschedule ONLY future uncompleted exam sessions without altering completed or past logs.
 * @param {ReturnType<typeof createExamPlan>} plan
 * @param {{
 *   fromDate: string,
 *   newDeadline?: string,
 *   newAvailableMinutes?: number,
 *   newExcludedDays?: string[],
 *   bufferDays?: number,
 *   sleepHoursProtected?: number
 * }} options
 */
export function rescheduleFutureExamSessions(plan, options) {
  if (!isPlainObject(plan)) throw new Error('Valid exam plan required');
  if (!isValidDateKey(options?.fromDate)) throw new Error('Valid fromDate YYYY-MM-DD is required');
  const fromDate = options.fromDate;
  const newDeadline = isValidDateKey(options.newDeadline || '') ? String(options.newDeadline) : plan.deadline;
  const excludedDays = Array.isArray(options.newExcludedDays)
    ? Array.from(new Set(options.newExcludedDays.filter((d) => isValidDateKey(String(d))))).sort()
    : plan.excludedDays;
  const excludedSet = new Set(excludedDays);

  const requestedSleep = Number(options.sleepHoursProtected ?? plan.sleepHoursProtected);
  const sleepHoursProtected = Number.isFinite(requestedSleep) ? Math.max(7, Math.min(10, requestedSleep)) : 8;
  const dailySafeCap = Math.max(0, Math.round((24 - sleepHoursProtected) * 60));

  // Preserve past dates and completed sessions verbatim.
  const preservedSessions = plan.sessions
    .filter((s) => s.date < fromDate || s.status === 'completed')
    .map((s) => ({ ...s }));
  const completedMinutesByMat = new Map();
  for (const s of preservedSessions) {
    const credit = s.status === 'completed' ? (s.completedMinutes || s.plannedMinutes) : 0;
    if (credit > 0) completedMinutesByMat.set(s.materialId, (completedMinutesByMat.get(s.materialId) || 0) + credit);
  }

  const remainingWork = [...plan.materials]
    .sort((a, b) => b.rank - a.rank)
    .map((m) => ({
      id: m.id,
      label: m.label,
      pageRef: m.pageRef,
      kind: /** @type {'study' | 'review' | 'mock_test'} */ ('study'),
      difficulty: m.difficulty,
      rank: m.rank,
      minutes: Math.max(0, m.estimatedMinutes - (completedMinutesByMat.get(m.id) || 0))
    }))
    .filter((item) => item.minutes > 0);

  if (plan.reviewMinutes > 0) {
    const remReview = Math.max(0, plan.reviewMinutes - (completedMinutesByMat.get('exam_review') || 0));
    if (remReview > 0) {
      remainingWork.push({ id: 'exam_review', label: 'Consolidated review', pageRef: null, kind: 'review', difficulty: 'medium', rank: 2, minutes: remReview });
    }
  }
  if (plan.mockTestMinutes > 0) {
    const remMock = Math.max(0, plan.mockTestMinutes - (completedMinutesByMat.get('exam_mock_test') || 0));
    if (remMock > 0) {
      remainingWork.push({ id: 'exam_mock_test', label: 'Mock test', pageRef: null, kind: 'mock_test', difficulty: 'hard', rank: 3, minutes: remMock });
    }
  }

  const remainingRequired = remainingWork.reduce((sum, w) => sum + w.minutes, 0);
  const completedTotal = preservedSessions.reduce((sum, s) => sum + (s.status === 'completed' ? (s.completedMinutes || s.plannedMinutes) : 0), 0);
  const spanDays = Math.max(1, diffDaysKey(fromDate, newDeadline) + 1);
  const maxFutureSleepSafe = spanDays * dailySafeCap;
  const futureAvailable = Number.isFinite(Number(options.newAvailableMinutes))
    ? Math.min(maxFutureSleepSafe, Math.max(0, Math.round(Number(options.newAvailableMinutes))))
    : Math.min(maxFutureSleepSafe, Math.max(0, plan.availableMinutes - completedTotal));

  const bufferDays = options.bufferDays ?? plan.bufferDays;
  const sched = fromDate <= newDeadline
    ? scheduleExamWork(remainingWork, fromDate, newDeadline, excludedSet, futureAvailable, dailySafeCap, bufferDays, plan.sessionMinutes)
    : { sessions: [], scheduledMinutes: 0, bufferDates: [], studyDates: [], deferredItems: [] };

  const shortfallMinutes = Math.max(0, remainingRequired - futureAvailable);
  const autoExited = fromDate > newDeadline;

  return {
    ...plan,
    deadline: newDeadline,
    excludedDays,
    bufferDays: sched.bufferDates.length,
    bufferDates: sched.bufferDates,
    sleepHoursProtected,
    sleepCutAllowed: false,
    availableMinutes: completedTotal + futureAvailable,
    scheduledMinutes: preservedSessions.reduce((sum, s) => sum + s.plannedMinutes, 0) + sched.scheduledMinutes,
    shortfallMinutes,
    shortfallWarning: shortfallMinutes > 0
      ? {
          ar: `بعد إعادة الجدولة يوجد نقص قدره ${shortfallMinutes} دقيقة دون المساس بساعات النوم (${sleepHoursProtected} ساعات محمية).`,
          en: `After rescheduling, ${shortfallMinutes} minutes remain short without cutting sleep (${sleepHoursProtected}h protected).`
        }
      : null,
    deferredItems: sched.deferredItems,
    preservedSessionCount: preservedSessions.length,
    rescheduledFrom: fromDate,
    sessions: [...preservedSessions, ...sched.sessions],
    modeActive: !autoExited,
    autoExited,
    restorePreviousUi: autoExited
  };
}

/**
 * F01: Summarize exam progress and auto-exit state after exam deadline.
 * @param {ReturnType<typeof createExamPlan>} plan
 * @param {string | Date | number} [nowOrDate]
 */
export function getExamProgress(plan, nowOrDate) {
  const tz = isValidTimeZone(plan.tz) ? plan.tz : 'UTC';
  const today = toDateKeyInZone(nowOrDate ?? new Date().toISOString(), tz) || plan.deadline;
  const studySessions = plan.sessions.filter((s) => s.kind !== 'buffer');
  const completedSessions = studySessions.filter((s) => s.status === 'completed');
  const completedMinutes = studySessions.reduce(
    (sum, s) => sum + (s.status === 'completed' ? (s.completedMinutes || s.plannedMinutes) : Math.max(0, s.completedMinutes || 0)),
    0
  );
  const percentComplete = plan.requiredMinutes > 0
    ? Math.min(100, Math.round((completedMinutes / plan.requiredMinutes) * 100))
    : 100;
  const autoExited = today > plan.deadline;
  const modeActive = !autoExited;
  const status = autoExited ? 'auto_exited' : (percentComplete >= 100 ? 'completed' : (plan.shortfallMinutes > 0 ? 'shortfall' : 'active'));

  return {
    examId: plan.id,
    courseId: plan.courseId,
    asOfDate: today,
    deadline: plan.deadline,
    totalSessions: studySessions.length,
    completedSessions: completedSessions.length,
    requiredMinutes: plan.requiredMinutes,
    scheduledMinutes: plan.scheduledMinutes,
    completedMinutes,
    remainingMinutes: Math.max(0, plan.requiredMinutes - completedMinutes),
    shortfallMinutes: plan.shortfallMinutes,
    percentComplete,
    sleepHoursProtected: plan.sleepHoursProtected,
    sleepCutAllowed: false,
    missingMaterials: [...plan.missingMaterials],
    modeActive,
    autoExited,
    restorePreviousUi: autoExited,
    previousUiState: autoExited ? cloneData(plan.previousUiState) : null,
    status,
    summary: {
      ar: autoExited
        ? 'انتهى موعد الامتحان؛ أُغلق وضع الامتحان واستُعيدت الواجهة السابقة.'
        : `التقدم ${percentComplete}% (${completedMinutes}/${plan.requiredMinutes} دقيقة). النوم محمي (${plan.sleepHoursProtected} ساعات).`,
      en: autoExited
        ? 'Exam date passed; Exam Mode exited automatically and previous UI restored.'
        : `Progress ${percentComplete}% (${completedMinutes}/${plan.requiredMinutes} min). Sleep protected (${plan.sleepHoursProtected}h).`
    }
  };
}

/* =========================== F02 • Travel Mode =========================== */

/**
 * Resolve a wall-clock local date/time in an IANA zone, accurately detecting DST gaps & repeats.
 * Safe for Cairo, London, Kathmandu (+05:45), Kiritimati (+14:00), and Honolulu (-10:00).
 * @param {string} dateKey
 * @param {string} timeKey
 * @param {string} timeZone
 */
function inspectLocalDateTimeInZone(dateKey, timeKey, timeZone) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = timeKey.split(':').map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, hh, mm, 0, 0);

  /** @type {Set<number>} */
  const offsetSet = new Set();
  for (const deltaHours of [-36, -18, -3, -2, -1, 0, 1, 2, 3, 18, 36]) {
    offsetSet.add(getZoneOffsetMinutes(naiveUtc + deltaHours * MS_PER_HOUR, timeZone));
  }

  /** @type {number[]} */
  const matches = [];
  for (const offsetMin of offsetSet) {
    const candidate = naiveUtc - offsetMin * MS_PER_MIN;
    const p = getZonedParts(candidate, timeZone);
    if (p.dateKey === dateKey && p.timeKey === timeKey && !matches.includes(candidate)) {
      matches.push(candidate);
    }
  }
  matches.sort((a, b) => a - b);

  if (matches.length === 1) {
    return {
      status: /** @type {'exact' | 'nonexistent_gap' | 'ambiguous_repeat'} */ ('exact'),
      candidates: matches,
      offsetMinutes: getZoneOffsetMinutes(matches[0], timeZone)
    };
  }
  if (matches.length > 1) {
    return {
      status: /** @type {'exact' | 'nonexistent_gap' | 'ambiguous_repeat'} */ ('ambiguous_repeat'),
      candidates: matches,
      offsetMinutes: getZoneOffsetMinutes(matches[0], timeZone)
    };
  }

  // Spring-forward nonexistent gap: find nearest valid instants before and after.
  const sortedOffsets = Array.from(offsetSet).sort((a, b) => a - b);
  const stdOffset = sortedOffsets[0];
  const dstOffset = sortedOffsets[sortedOffsets.length - 1];
  const shiftForward = naiveUtc - stdOffset * MS_PER_MIN;
  const shiftBackward = naiveUtc - dstOffset * MS_PER_MIN;
  return {
    status: /** @type {'exact' | 'nonexistent_gap' | 'ambiguous_repeat'} */ ('nonexistent_gap'),
    candidates: [shiftBackward, shiftForward].sort((a, b) => a - b),
    offsetMinutes: dstOffset
  };
}

/**
 * F02: Create a manual-timezone trip (zero GPS). Tracks owned notifications for clean return.
 * @param {{
 *   id?: string,
 *   fromZone: string,
 *   toZone: string,
 *   start: string,
 *   end: string,
 *   ruleOverrides?: Record<string, 'origin' | 'local' | 'pause'>,
 *   ownedNotificationIds?: string[]
 * }} input
 */
export function createTrip(input) {
  if (!isPlainObject(input)) throw new Error('Trip input must be an object');
  if (!isValidTimeZone(input.fromZone)) throw new Error(`Invalid fromZone: ${input.fromZone}`);
  if (!isValidTimeZone(input.toZone)) throw new Error(`Invalid toZone: ${input.toZone}`);
  if (!isValidDateKey(input.start) || !isValidDateKey(input.end)) throw new Error('Valid start and end YYYY-MM-DD required');
  if (input.end < input.start) throw new Error('Trip end date must not precede start date');

  /** @type {Record<string, 'origin' | 'local' | 'pause'>} */
  const ruleOverrides = {};
  if (isPlainObject(input.ruleOverrides)) {
    for (const [habitId, mode] of Object.entries(input.ruleOverrides)) {
      if (mode === 'origin' || mode === 'local' || mode === 'pause') {
        ruleOverrides[cleanText(habitId, 80)] = mode;
      }
    }
  }

  const startUtc = dateKeyToUtcMs(input.start) + 12 * MS_PER_HOUR;
  const fromOffset = getZoneOffsetMinutes(startUtc, input.fromZone);
  const toOffset = getZoneOffsetMinutes(startUtc, input.toZone);

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F02',
    id: makeId('trip', input.id),
    fromZone: input.fromZone.trim(),
    toZone: input.toZone.trim(),
    start: input.start,
    end: input.end,
    ruleOverrides,
    ownedNotificationIds: Array.isArray(input.ownedNotificationIds)
      ? input.ownedNotificationIds.map((x) => cleanText(x, 80)).filter(Boolean)
      : [],
    cleanupOnlyOwnedNotifications: true,
    manualZoneOnly: true,
    gpsUsed: false,
    offsetDeltaMinutesAtStart: toOffset - fromOffset,
    fromOffsetLabel: formatOffsetLabel(fromOffset),
    toOffsetLabel: formatOffsetLabel(toOffset),
    offlineReady: true
  };
}

/**
 * F02: Resolve a habit time during a trip with dual-time preview, DST gap/repeat safety,
 * IDL single-entitlement ID, and strict protection of historical logs.
 * @param {ReturnType<typeof createTrip>} trip
 * @param {{
 *   habitId: string,
 *   date: string,
 *   time: string,
 *   mode?: 'origin' | 'local' | 'pause',
 *   isHistoricalLog?: boolean,
 *   completedAtUtc?: string | null,
 *   occurrenceId?: string
 * }} habitSchedule
 * @param {{
 *   dstPolicy?: 'prompt' | 'first' | 'second' | 'shift_forward' | 'shift_backward',
 *   isPast?: boolean
 * }} [opts]
 */
export function resolveHabitTimeForTrip(trip, habitSchedule, opts = {}) {
  if (!isPlainObject(trip) || !isValidTimeZone(trip.fromZone) || !isValidTimeZone(trip.toZone)) {
    throw new Error('Valid trip with IANA zones required');
  }
  const habitId = cleanText(habitSchedule?.habitId, 80);
  if (!habitId) throw new Error('habitId is required');
  if (!isValidDateKey(habitSchedule?.date)) throw new Error('Valid habit date YYYY-MM-DD required');
  if (!TIME_RE.test(String(habitSchedule?.time || ''))) throw new Error('Valid habit time HH:MM required');

  // Single canonical entitlement ID anchored to origin habit + date so IDL crossings never duplicate it.
  const occurrenceId = habitSchedule.occurrenceId
    ? cleanText(habitSchedule.occurrenceId, 120)
    : `occ:${habitId}:${habitSchedule.date}:${trip.fromZone}`;

  // NEVER shift past/historical logs.
  const isHistorical = Boolean(habitSchedule.isHistoricalLog || habitSchedule.completedAtUtc || opts.isPast);
  if (isHistorical) {
    const originCheck = inspectLocalDateTimeInZone(habitSchedule.date, habitSchedule.time, trip.fromZone);
    const utcMs = originCheck.candidates[0];
    const targetParts = getZonedParts(utcMs, trip.toZone);
    return {
      habitId,
      occurrenceId,
      mode: 'origin',
      paused: false,
      historicalPreserved: true,
      shifted: false,
      gpsUsed: false,
      dstStatus: originCheck.status,
      requiresExplicitChoice: false,
      resolvedUtc: habitSchedule.completedAtUtc || new Date(utcMs).toISOString(),
      candidates: originCheck.candidates.map((ms) => new Date(ms).toISOString()),
      dualTimePreview: {
        origin: { zone: trip.fromZone, date: habitSchedule.date, time: habitSchedule.time, offsetLabel: formatOffsetLabel(originCheck.offsetMinutes) },
        target: { zone: trip.toZone, date: targetParts.dateKey, time: targetParts.timeKey, offsetLabel: formatOffsetLabel(getZoneOffsetMinutes(utcMs, trip.toZone)) }
      },
      dateCrossed: targetParts.dateKey !== habitSchedule.date,
      dateDeltaDays: diffDaysKey(habitSchedule.date, targetParts.dateKey),
      cleanupOnlyOwnedNotifications: true,
      notice: {
        ar: 'السجل التاريخي محفوظ في يومه الأصلي ولم يُنقل.',
        en: 'Historical log preserved on its original day and never shifted.'
      }
    };
  }

  const chosenMode = habitSchedule.mode || trip.ruleOverrides?.[habitId] || 'origin';
  if (chosenMode === 'pause') {
    return {
      habitId,
      occurrenceId,
      mode: /** @type {'origin' | 'local' | 'pause'} */ ('pause'),
      paused: true,
      historicalPreserved: false,
      shifted: false,
      gpsUsed: false,
      dstStatus: /** @type {'exact' | 'nonexistent_gap' | 'ambiguous_repeat'} */ ('exact'),
      requiresExplicitChoice: false,
      resolvedUtc: null,
      candidates: [],
      dualTimePreview: {
        origin: { zone: trip.fromZone, date: habitSchedule.date, time: habitSchedule.time, offsetLabel: trip.fromOffsetLabel },
        target: { zone: trip.toZone, date: habitSchedule.date, time: habitSchedule.time, offsetLabel: trip.toOffsetLabel }
      },
      dateCrossed: false,
      dateDeltaDays: 0,
      cleanupOnlyOwnedNotifications: true,
      notice: {
        ar: 'تم إيقاف هذه العادة مؤقتًا خلال السفر.',
        en: 'This habit is paused for the trip.'
      }
    };
  }

  const anchorZone = chosenMode === 'local' ? trip.toZone : trip.fromZone;
  const check = inspectLocalDateTimeInZone(habitSchedule.date, habitSchedule.time, anchorZone);
  const policy = opts.dstPolicy || 'prompt';

  /** @type {number | null} */
  let resolvedMs = null;
  let requiresExplicitChoice = false;
  if (check.status === 'exact') {
    resolvedMs = check.candidates[0];
  } else if (check.status === 'ambiguous_repeat') {
    if (policy === 'first') resolvedMs = check.candidates[0];
    else if (policy === 'second') resolvedMs = check.candidates[check.candidates.length - 1];
    else requiresExplicitChoice = true;
  } else {
    // nonexistent_gap
    if (policy === 'shift_forward') resolvedMs = check.candidates[check.candidates.length - 1];
    else if (policy === 'shift_backward') resolvedMs = check.candidates[0];
    else requiresExplicitChoice = true;
  }

  const previewMs = resolvedMs ?? check.candidates[0];
  const originParts = getZonedParts(previewMs, trip.fromZone);
  const targetParts = getZonedParts(previewMs, trip.toZone);
  const originOffset = getZoneOffsetMinutes(previewMs, trip.fromZone);
  const targetOffset = getZoneOffsetMinutes(previewMs, trip.toZone);
  const dateDeltaDays = diffDaysKey(originParts.dateKey, targetParts.dateKey);

  return {
    habitId,
    occurrenceId,
    mode: chosenMode,
    paused: false,
    historicalPreserved: false,
    shifted: chosenMode === 'local',
    gpsUsed: false,
    dstStatus: check.status,
    requiresExplicitChoice,
    resolvedUtc: resolvedMs === null ? null : new Date(resolvedMs).toISOString(),
    candidates: check.candidates.map((ms) => new Date(ms).toISOString()),
    dualTimePreview: {
      origin: { zone: trip.fromZone, date: originParts.dateKey, time: originParts.timeKey, offsetLabel: formatOffsetLabel(originOffset) },
      target: { zone: trip.toZone, date: targetParts.dateKey, time: targetParts.timeKey, offsetLabel: formatOffsetLabel(targetOffset) }
    },
    dateCrossed: originParts.dateKey !== targetParts.dateKey,
    dateDeltaDays,
    cleanupOnlyOwnedNotifications: true,
    notice: requiresExplicitChoice
      ? {
          ar: check.status === 'ambiguous_repeat'
            ? 'ساعة متكررة بسبب التوقيت الصيفي؛ يرجى اختيار الحدوث الأول أو الثاني.'
            : 'فجوة توقيت صيفي (ساعة غير موجودة)؛ يرجى اختيار التقديم أو التأخير.',
          en: check.status === 'ambiguous_repeat'
            ? 'Repeated DST hour detected; please choose the first or second occurrence.'
            : 'DST spring-forward gap detected; please choose shift forward or backward.'
        }
      : {
          ar: dateDeltaDays !== 0
            ? 'يعبر الموعد خط التاريخ مع الاحتفاظ بمعرف استحقاق واحد فقط.'
            : 'تمت المعاينة بالتوقيتين مع حفظ منطقة زمنية يدوية دون GPS.',
          en: dateDeltaDays !== 0
            ? 'Date line crossed while keeping a single stable occurrence ID.'
            : 'Dual-time preview ready using manual time zones without GPS.'
        }
  };
}

/**
 * F02: Return cleanup payload cancelling ONLY notifications owned by the trip.
 * @param {ReturnType<typeof createTrip>} trip
 */
export function buildTripReturnCleanup(trip) {
  return {
    tripId: trip.id,
    cancelNotificationIds: [...(trip.ownedNotificationIds || [])],
    preserveOtherNotifications: true,
    gpsUsed: false
  };
}

/* =========================== F03 • Time Capsule ========================== */

export const CAPSULE_CLOCK_DISCLAIMER = Object.freeze({
  ar: 'تنبيه: الجهاز المحلي لا يضمن قفلًا زمنيًا مقاومًا لتغيير ساعة الجهاز.',
  en: 'Notice: A local device cannot guarantee a tamper-proof time lock if the device clock is changed.'
});

/**
 * F03: Seal a private local message. Fails closed (saves NO plaintext) if protectionKeyAvailable !== true.
 * @param {{
 *   id?: string,
 *   message: string,
 *   openAt: string | Date | number,
 *   zone?: string,
 *   notificationId?: string | null,
 *   protectionKeyAvailable?: boolean,
 *   encrypt?: (plaintext: string) => string,
 *   createdAt?: string | Date | number
 * }} input
 */
export function createCapsule(input) {
  if (!isPlainObject(input)) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'invalid_input',
      message: { ar: 'بيانات الكبسولة غير صالحة.', en: 'Invalid capsule input.' }
    };
  }
  if (input.protectionKeyAvailable !== true || typeof input.encrypt !== 'function') {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: input.protectionKeyAvailable !== true ? 'protection_key_unavailable' : 'encrypt_function_required',
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'مفتاح الحماية أو دالة التشفير المحلية غير متاحة؛ لم يُحفظ أي نص مكشوف.',
        en: 'Local protection key or encrypt function is unavailable; plaintext was NOT saved.'
      }
    };
  }

  const plaintext = cleanText(input.message, 8000);
  if (!plaintext) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'empty_message',
      message: { ar: 'لا يمكن إغلاق رسالة فارغة.', en: 'Cannot seal an empty message.' }
    };
  }
  const openMs = toEpochMs(input.openAt);
  if (openMs === null) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'invalid_open_at',
      message: { ar: 'موعد الفتح غير صالح.', en: 'Invalid openAt timestamp.' }
    };
  }
  const createdMs = toEpochMs(input.createdAt) ?? Date.now();
  const zone = isValidTimeZone(input.zone || '') ? String(input.zone) : 'UTC';
  let sealedEnvelope;
  try {
    sealedEnvelope = input.encrypt(plaintext);
  } catch {
    sealedEnvelope = '';
  }
  if (typeof sealedEnvelope !== 'string' || !sealedEnvelope) {
    return {
      ok: false,
      sealed: false,
      savedPlaintext: false,
      reason: 'encryption_failed',
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'تعذر تشفير الكبسولة محليًا؛ لم يُحفظ أي نص مكشوف.',
        en: 'Failed to encrypt capsule locally; plaintext was NOT saved.'
      }
    };
  }

  return sealedCapsule(input, openMs, createdMs, zone, sealedEnvelope);
}

/** @param {{ id?: string, notificationId?: string | null }} input
 * @param {number} openMs
 * @param {number} createdMs
 * @param {string} zone
 * @param {string} sealedEnvelope */
function sealedCapsule(input, openMs, createdMs, zone, sealedEnvelope, protectionMode = 'custom_key_cipher') {
  return {
    ok: true,
    sealed: true,
    savedPlaintext: false,
    capsule: {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      moduleId: 'F03',
      id: makeId('cap', input.id),
      openAt: new Date(openMs).toISOString(),
      createdAt: new Date(createdMs).toISOString(),
      lastSeenUtc: new Date(createdMs).toISOString(),
      zone,
      contentRef: sealedEnvelope,
      protectionMode,
      notificationId: input.notificationId ? cleanText(input.notificationId, 80) : null,
      status: /** @type {'sealed' | 'opened' | 'opened_early' | 'deleted'} */ ('sealed'),
      hiddenFromSearch: true,
      hiddenFromAI: true,
      hiddenFromNotifications: true,
      hiddenFromIndex: true,
      emailAllowed: false,
      uploadAllowed: false,
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
    }
  };
}

/**
 * F03: Check whether a capsule is due to open, including honest device-clock rollback check.
 * @param {any} capsule
 * @param {string | Date | number | { now?: string | Date | number, lastSeenUtc?: string | Date | number }} [nowOrOpts]
 */
export function canOpenCapsule(capsule, nowOrOpts) {
  if (!isPlainObject(capsule) || capsule.status === 'deleted') {
    return { canOpen: false, isDue: false, remainingMs: 0, clockTamperSuspected: false, earlyOpenRequiresConfirmation: false, status: 'deleted', clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const nowVal = isPlainObject(nowOrOpts) && 'now' in nowOrOpts ? nowOrOpts.now : nowOrOpts;
  const lastSeenVal = isPlainObject(nowOrOpts) && 'lastSeenUtc' in nowOrOpts ? nowOrOpts.lastSeenUtc : capsule.lastSeenUtc;
  const nowMs = toEpochMs(nowVal) ?? Date.now();
  const openMs = toEpochMs(capsule.openAt);
  const lastSeenMs = toEpochMs(lastSeenVal);
  if (openMs === null) {
    return { canOpen: false, isDue: false, remainingMs: 0, clockTamperSuspected: false, earlyOpenRequiresConfirmation: false, status: 'invalid', clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const clockTamperSuspected = lastSeenMs !== null && nowMs < lastSeenMs;
  const remainingMs = Math.max(0, openMs - nowMs);
  const isDue = nowMs >= openMs && !clockTamperSuspected;
  return {
    canOpen: isDue,
    isDue,
    remainingMs,
    clockTamperSuspected,
    earlyOpenRequiresConfirmation: !isDue,
    status: capsule.status,
    clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
  };
}

/**
 * F03: Open (when due or early-open confirmed) or permanently delete a capsule. Fail-closed without key.
 * @param {any} capsule
 * @param {{
 *   now?: string | Date | number,
 *   confirmEarlyOpen?: boolean,
 *   protectionKeyAvailable?: boolean,
 *   decrypt?: (envelope: string) => string,
 *   deleteNow?: boolean,
 *   confirmDelete?: boolean
 * }} [opts]
 */
export function openCapsule(capsule, opts = {}) {
  if (!isPlainObject(capsule)) {
    return { ok: false, reason: 'invalid_capsule', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  if (opts.deleteNow === true) {
    if (opts.confirmDelete !== true) {
      return {
        ok: false,
        reason: 'delete_confirmation_required',
        requiresConfirmation: true,
        content: null,
        clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
      };
    }
    return {
      ok: true,
      status: 'deleted',
      content: null,
      notificationIdToCancel: capsule.notificationId || null,
      capsule: { ...capsule, contentRef: null, status: 'deleted' },
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
    };
  }
  if (capsule.status === 'deleted') {
    return { ok: false, reason: 'capsule_deleted', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  if (opts.protectionKeyAvailable !== true || typeof opts.decrypt !== 'function') {
    return {
      ok: false,
      reason: opts.protectionKeyAvailable !== true ? 'protection_key_unavailable' : 'decrypt_function_required',
      content: null,
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER,
      message: {
        ar: 'مفتاح الحماية أو دالة فك التشفير المحلية غير متاحة؛ يتعذر فك القفل.',
        en: 'Local protection key or decrypt function is unavailable; cannot unlock capsule.'
      }
    };
  }
  const check = canOpenCapsule(capsule, opts.now);
  if (!check.isDue && opts.confirmEarlyOpen !== true) {
    return {
      ok: false,
      locked: true,
      reason: check.clockTamperSuspected ? 'clock_rollback_detected' : 'sealed_until_open_at',
      requiresConfirmation: true,
      openAt: capsule.openAt,
      remainingMs: check.remainingMs,
      clockTamperSuspected: check.clockTamperSuspected,
      content: null,
      clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
    };
  }
  const ref = String(capsule.contentRef || '');
  if (!ref) {
    return { ok: false, reason: 'unreadable_envelope', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  /** @type {string} */
  let content;
  try {
    content = opts.decrypt(ref);
  } catch {
    return { ok: false, reason: 'decryption_failed', content: null, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  }
  const status = check.isDue ? 'opened' : 'opened_early';
  return {
    ok: true,
    status,
    openedEarly: !check.isDue,
    content,
    capsule: { ...capsule, status },
    clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER
  };
}

const capsuleAlgorithms = Object.freeze({ alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256' });
/** @param {Uint8Array} bytes */
const encodeBytes = bytes => btoa(String.fromCharCode(...bytes));
/** @param {unknown} value */
function decodeBytes(value) {
  if (typeof value !== 'string' || value.length > 44000) throw new Error('invalid_envelope');
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (encodeBytes(bytes) !== value) throw new Error('invalid_envelope');
  return bytes;
}

/** @param {number} count */
function checkIterations(count) {
  if (!Number.isInteger(count) || count < 1 || count > 2000000) throw new Error('invalid_iterations');
  return count;
}

/** @param {unknown} value */
function readEnvelope(value) {
  const e = typeof value === 'string' ? JSON.parse(value) : value;
  if (e?.alg !== capsuleAlgorithms.alg || e.kdf !== capsuleAlgorithms.kdf) throw new Error('invalid_envelope');
  const iterations = checkIterations(e.iterations);
  const salt = decodeBytes(e.saltB64), iv = decodeBytes(e.ivB64), ct = decodeBytes(e.ctB64);
  if (salt.length !== 16 || iv.length !== 12 || ct.length < 16) throw new Error('invalid_envelope');
  return { iterations, salt, iv, ct };
}

/** @param {{ status: string, moduleId: string, protectionMode: string, contentRef: string, openAt: string, createdAt: string, zone: string, id: string, lastSeenUtc?: string }} record */
function restoreCapsule(record) {
  if (record?.status !== 'sealed' || record.moduleId !== 'F03' || record.protectionMode !== 'webcrypto') return [];
  try {
    const { iterations, salt, iv, ct } = readEnvelope(record.contentRef);
    const ref = JSON.stringify({ ...capsuleAlgorithms, iterations, saltB64: encodeBytes(salt),
      ivB64: encodeBytes(iv), ctB64: encodeBytes(ct) });
    const open = toEpochMs(record.openAt), created = toEpochMs(record.createdAt);
    if (open === null || created === null) return [];
    const zone = isValidTimeZone(record.zone) ? record.zone : 'UTC';
    const { capsule } = sealedCapsule({ id: record.id }, open, created, zone, ref, 'webcrypto');
    capsule.lastSeenUtc = new Date(toEpochMs(record.lastSeenUtc) ?? created).toISOString();
    return [capsule];
  } catch {
    return [];
  }
}

/** @param {string} passphrase */
export function createWebCryptoCapsuleCipher(passphrase, { iterations = 210000 } = {}) {
  if (typeof passphrase !== 'string' || !passphrase.trim()) throw new Error('passphrase_required');
  const crypto = globalThis.crypto;
  if (!crypto?.subtle) throw new Error('crypto_unavailable');
  checkIterations(iterations);
  const encoder = new TextEncoder();
  /** @param {Uint8Array<ArrayBuffer>} salt
   * @param {number} count
   * @param {'encrypt' | 'decrypt'} usage */
  async function derive(salt, count, usage) {
    const base = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: count, salt },
      base, { name: 'AES-GCM', length: 256 }, false, [usage]);
  }
  return {
    ...capsuleAlgorithms, iterations,
    /** @param {string} plaintext */
    async encrypt(plaintext) {
      if (typeof plaintext !== 'string' || plaintext.length > 8000) throw new Error('invalid_message');
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await derive(salt, iterations, 'encrypt');
      const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(plaintext));
      return JSON.stringify({ ...capsuleAlgorithms, iterations, saltB64: encodeBytes(salt),
        ivB64: encodeBytes(iv), ctB64: encodeBytes(new Uint8Array(ct)) });
    },
    /** @param {string} value */
    async decrypt(value) {
      const { salt, iv, ct, iterations: count } = readEnvelope(value);
      const key = await derive(salt, count, 'decrypt');
      const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
      return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    }
  };
}

/** @param {string} reason */
function capsuleFailure(reason) {
  return { ok: false, sealed: false, savedPlaintext: false, content: null, reason, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
}

/** @param {{ id?: string, message: string, openAt: string | number | Date, createdAt?: string | number | Date, zone?: string }} input
 * @param {string} passphrase
 * @param {{ iterations?: number }} [opts] */
export async function createEncryptedCapsuleAsync(input, passphrase, opts = {}) {
  if (!isPlainObject(input)) return capsuleFailure('invalid_input');
  const { message, openAt, createdAt, zone, id } = input;
  if (typeof message !== 'string' || !message.trim()) return capsuleFailure('empty_message');
  if (message.length > 8000) return capsuleFailure('invalid_message');
  const open = toEpochMs(openAt), created = toEpochMs(createdAt ?? Date.now());
  if (open === null || !Number.isFinite(new Date(open).getTime())) return capsuleFailure('invalid_open_at');
  if (created === null || !Number.isFinite(new Date(created).getTime())) return capsuleFailure('invalid_input');
  try {
    const ref = await createWebCryptoCapsuleCipher(passphrase, opts).encrypt(message);
    return sealedCapsule({ id }, open, created, isValidTimeZone(zone || '') ? /** @type {string} */ (zone) : 'UTC', ref, 'webcrypto');
  } catch (error) {
    return capsuleFailure(['passphrase_required', 'crypto_unavailable'].includes(/** @type {Error} */ (error).message) ? /** @type {Error} */ (error).message : 'encryption_failed');
  }
}

/** @param {{ status: string, contentRef: string, openAt: string, lastSeenUtc?: string }} capsule
 * @param {string} passphrase
 * @param {{ now?: string | number | Date, earlyOpenConfirmed?: boolean }} [opts] */
export async function openEncryptedCapsuleAsync(capsule, passphrase, opts = {}) {
  if (!isPlainObject(capsule)) return capsuleFailure('invalid_capsule');
  if (capsule.status === 'deleted') return capsuleFailure('capsule_deleted');
  const check = canOpenCapsule(capsule, opts.now);
  if (check.status === 'invalid') return capsuleFailure('invalid_open_at');
  if (!check.isDue && opts.earlyOpenConfirmed !== true) {
    return { ...capsuleFailure(check.clockTamperSuspected ? 'clock_rollback_detected' : 'sealed_until_open_at'),
      locked: true, requiresConfirmation: true };
  }
  try {
    const content = await createWebCryptoCapsuleCipher(passphrase).decrypt(capsule.contentRef);
    return { ok: true, content, openedEarly: !check.isDue, clockDisclaimer: CAPSULE_CLOCK_DISCLAIMER };
  } catch (error) {
    return capsuleFailure(['passphrase_required', 'crypto_unavailable'].includes(/** @type {Error} */ (error).message)
      ? /** @type {Error} */ (error).message : 'wrong_passphrase_or_corrupted');
  }
}

/* =========================== F04 • Vision Board ========================== */

/**
 * F04: Create a local Vision Board with zero body/personality/appearance inference.
 * @param {{
 *   id?: string,
 *   title?: string,
 *   theme?: string,
 *   direction?: 'rtl' | 'ltr',
 *   cards?: Array<{ id?: string, imageId?: string, goalId?: string | null, habitId?: string | null, caption?: string, order?: number, privacy?: 'private' | 'shareable', missingImage?: boolean, sizeWarning?: boolean }>
 * }} [input]
 */
export function createBoard(input = {}) {
  const seenKeys = new Set();
  /** @type {string[]} */
  const duplicateWarnings = [];
  const rawCards = Array.isArray(input.cards) ? input.cards : [];
  const cards = rawCards.map((c, idx) => {
    const imageId = cleanText(c?.imageId, 80);
    const goalId = c?.goalId ? cleanText(c.goalId, 80) : null;
    const dupKey = `${imageId}|${goalId || ''}`;
    if (imageId && seenKeys.has(dupKey)) duplicateWarnings.push(dupKey);
    seenKeys.add(dupKey);
    return {
      id: makeId(`card${idx + 1}`, c?.id),
      imageId: imageId || null,
      goalId,
      habitId: c?.habitId ? cleanText(c.habitId, 80) : null,
      caption: cleanText(c?.caption, 300),
      order: idx,
      privacy: /** @type {'private' | 'shareable'} */ (c?.privacy === 'shareable' ? 'shareable' : 'private'),
      missingImage: Boolean(c?.missingImage || !imageId),
      sizeWarning: Boolean(c?.sizeWarning),
      fallbackLabel: !imageId || c?.missingImage ? { ar: 'صورة غير متاحة محليًا', en: 'Image unavailable locally' } : null
    };
  });

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F04',
    id: makeId('board', input.id),
    title: cleanText(input.title, 120) || 'My Vision Board',
    theme: cleanText(input.theme, 60) || 'calm',
    direction: input.direction === 'ltr' ? 'ltr' : 'rtl',
    cards,
    duplicateWarnings,
    inferencePolicy: Object.freeze({
      bodyInference: false,
      personalityInference: false,
      appearanceInference: false
    }),
    lastReorderMethod: /** @type {string | null} */ (null)
  };
}

/**
 * F04: Reorder cards via keyboard buttons, drag-and-drop indices, or ordered ID text alternative.
 * @param {ReturnType<typeof createBoard>} board
 * @param {{ cardId?: string, direction?: 'up' | 'down' | 'prev' | 'next' | 'top' | 'bottom', fromIndex?: number, toIndex?: number, orderedIds?: string[] }} moveSpec
 */
export function reorderBoardCards(board, moveSpec) {
  const cards = board.cards.map((c) => ({ ...c }));
  let method = 'none';

  if (Array.isArray(moveSpec?.orderedIds)) {
    const byId = new Map(cards.map((c) => [c.id, c]));
    /** @type {typeof cards} */
    const next = [];
    for (const id of moveSpec.orderedIds) {
      const card = byId.get(id);
      if (card) {
        next.push(card);
        byId.delete(id);
      }
    }
    for (const rem of byId.values()) next.push(rem);
    method = 'text_order';
    return {
      ...board,
      cards: next.map((c, idx) => ({ ...c, order: idx })),
      lastReorderMethod: method
    };
  }

  if (typeof moveSpec?.fromIndex === 'number' && typeof moveSpec?.toIndex === 'number') {
    const from = Math.max(0, Math.min(cards.length - 1, Math.trunc(moveSpec.fromIndex)));
    const to = Math.max(0, Math.min(cards.length - 1, Math.trunc(moveSpec.toIndex)));
    if (cards.length > 0 && from !== to) {
      const [item] = cards.splice(from, 1);
      cards.splice(to, 0, item);
    }
    method = 'drag';
  } else if (typeof moveSpec?.cardId === 'string' && moveSpec?.direction) {
    const idx = cards.findIndex((c) => c.id === moveSpec.cardId);
    if (idx >= 0) {
      let target = idx;
      if (moveSpec.direction === 'up' || moveSpec.direction === 'prev') target = Math.max(0, idx - 1);
      else if (moveSpec.direction === 'down' || moveSpec.direction === 'next') target = Math.min(cards.length - 1, idx + 1);
      else if (moveSpec.direction === 'top') target = 0;
      else if (moveSpec.direction === 'bottom') target = cards.length - 1;
      const [item] = cards.splice(idx, 1);
      cards.splice(target, 0, item);
    }
    method = 'keyboard';
  }

  return {
    ...board,
    cards: cards.map((c, idx) => ({ ...c, order: idx })),
    lastReorderMethod: method
  };
}

/**
 * F04: Unlink a goal from a card WITHOUT deleting the underlying habit.
 * @param {ReturnType<typeof createBoard>} board
 * @param {string} cardId
 * @param {{ removeCard?: boolean }} [opts]
 */
export function unlinkGoalFromCard(board, cardId, opts = {}) {
  const target = board.cards.find((c) => c.id === cardId);
  if (!target) {
    return { board, found: false, unlinkedGoalId: null, preservedHabitId: null, habitDeleted: false };
  }
  const nextCards = opts.removeCard
    ? board.cards.filter((c) => c.id !== cardId).map((c, idx) => ({ ...c, order: idx }))
    : board.cards.map((c) => (c.id === cardId ? { ...c, goalId: null } : { ...c }));
  return {
    board: { ...board, cards: nextCards },
    found: true,
    unlinkedGoalId: target.goalId,
    preservedHabitId: target.habitId,
    habitDeleted: false,
    message: {
      ar: 'تم فك ربط الهدف من البطاقة مع إبقاء العادة محفوظة كما هي.',
      en: 'Goal unlinked from card while keeping the underlying habit intact.'
    }
  };
}

/**
 * F04: Export a flat, metadata-scrubbed board excluding private cards & private captions.
 * @param {ReturnType<typeof createBoard>} board
 * @param {{ includeShareableCaptions?: boolean, exportedAt?: string }} [opts]
 */
export function exportScrubbedBoard(board, opts = {}) {
  const shareableCards = board.cards
    .filter((c) => c.privacy === 'shareable')
    .sort((a, b) => a.order - b.order)
    .map((c, idx) => ({
      id: c.id,
      order: idx,
      imageId: c.imageId,
      privacy: /** @type {'shareable'} */ ('shareable'),
      caption: opts.includeShareableCaptions === true ? c.caption : ''
    }));
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F04',
    title: board.title,
    direction: board.direction,
    scrubbed: true,
    metadataStripped: true,
    privateCardsExcluded: board.cards.length - shareableCards.length,
    inferencePerformed: false,
    exportedAt: opts.exportedAt || new Date().toISOString(),
    cards: shareableCards
  };
}

/* ==================== F05 • Year Review (BloomDay Wrapped) ==================== */

export const DEFAULT_EXCLUDED_WRAPPED_SECTIONS = Object.freeze([...SENSITIVE_DOMAINS]);

/** @type {Readonly<Record<string, string>>} */
const WRAPPED_SECTION_ALIASES = Object.freeze({
  period: 'cycle',
  menstrual: 'cycle',
  menstruation: 'cycle',
  prayer: 'faith',
  salah: 'faith',
  salat: 'faith',
  quran: 'faith',
  dhikr: 'faith',
  spending: 'finance',
  expense: 'finance',
  expenses: 'finance',
  receipt: 'finance',
  receipts: 'finance',
  budget: 'finance',
  savings: 'finance',
  diary: 'chats',
  journal: 'chats',
  private_chat: 'chats',
  'private-chat': 'chats',
  privatechat: 'chats',
  chat: 'chats',
  meal: 'food',
  meals: 'food',
  kitchen: 'food',
  recipe: 'food',
  recipes: 'food'
});

/**
 * Normalize section/category aliases onto canonical SENSITIVE_DOMAINS.
 * @param {unknown} raw
 * @returns {string}
 */
function normalizeWrappedSection(raw) {
  const token = String(raw || '').trim().toLowerCase();
  return WRAPPED_SECTION_ALIASES[token] || token;
}

/**
 * @param {number} year
 * @returns {boolean}
 */
function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

/**
 * F05: Build local Year Review (Wrapped) from unique completions, separating rest & unknown days,
 * leap-year & TZ safe, excluding sensitive domains from sharePayload by default.
 * @param {number} year
 * @param {Array<{ id?: string, eventId?: string, date?: string, timestamp?: string | number | Date, completedAt?: string | number | Date, section?: string, category?: string, habitId?: string, label?: string, skill?: string, undone?: boolean, retracted?: boolean, deleted?: boolean }>} logs
 * @param {string[]} [restDays=[]]
 * @param {{
 *   timeZone?: string,
 *   coverageDates?: string[],
 *   hiddenSections?: string[],
 *   includeSensitiveInShare?: string[],
 *   explicitShareConsent?: boolean,
 *   selectedCardIds?: string[],
 *   sourceVersions?: Record<string, string | number>,
 *   priorPeriod?: { coverageDays: number, activeDays: number, uniqueCompletions: number } | null
 * }} [opts]
 */
export function buildYearReview(year, logs = [], restDays = [], opts = {}) {
  const y = Math.trunc(Number(year));
  if (!Number.isFinite(y) || y < 1970 || y > 9999) throw new Error('Valid year required');
  const timeZone = isValidTimeZone(opts.timeZone || '') ? String(opts.timeZone) : 'UTC';
  const leapYear = isLeapYear(y);
  const daysInYear = leapYear ? 366 : 365;
  const yearStart = `${String(y).padStart(4, '0')}-01-01`;
  const yearEnd = `${String(y).padStart(4, '0')}-12-31`;

  const hiddenSet = new Set(
    (Array.isArray(opts.hiddenSections) ? opts.hiddenSections : DEFAULT_EXCLUDED_WRAPPED_SECTIONS)
      .map((s) => normalizeWrappedSection(s))
      .filter(Boolean)
  );
  // Enforce default sensitive exclusions unless caller provides BOTH explicitShareConsent + section allowlist.
  const explicitAllow = opts.explicitShareConsent === true && Array.isArray(opts.includeSensitiveInShare)
    ? new Set(opts.includeSensitiveInShare.map((s) => normalizeWrappedSection(s)).filter(Boolean))
    : new Set();
  for (const sec of DEFAULT_EXCLUDED_WRAPPED_SECTIONS) {
    if (!explicitAllow.has(sec)) hiddenSet.add(sec);
  }

  // First pass: collect undone/retracted event IDs so undo removes prior events cleanly.
  const retractedIds = new Set();
  for (const row of Array.isArray(logs) ? logs : []) {
    if (row && (row.undone === true || row.retracted === true || row.deleted === true)) {
      const eid = row.eventId || row.id;
      if (eid) retractedIds.add(String(eid));
    }
  }

  /** @type {Map<string, { eventKey: string, dateKey: string, section: string, label: string, skill: string | null }>} */
  const uniqueMap = new Map();
  for (const row of Array.isArray(logs) ? logs : []) {
    if (!row || row.undone === true || row.retracted === true || row.deleted === true) continue;
    const eid = row.eventId || row.id;
    if (eid && retractedIds.has(String(eid))) continue;
    const dateKey = toDateKeyInZone(row.timestamp ?? row.completedAt ?? row.date, timeZone);
    if (!dateKey || dateKey < yearStart || dateKey > yearEnd) continue;
    const section = String(row.section || row.category || 'general').trim().toLowerCase();
    const habitId = cleanText(row.habitId || row.label || 'habit', 80);
    const eventKey = eid ? `id:${String(eid)}` : `k:${dateKey}|${section}|${habitId}`;
    if (!uniqueMap.has(eventKey)) {
      uniqueMap.set(eventKey, {
        eventKey,
        dateKey,
        section,
        label: cleanText(row.label || habitId, 100),
        skill: row.skill ? cleanText(row.skill, 80) : null
      });
    }
  }

  const uniqueEntries = Array.from(uniqueMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const restSet = new Set(
    (Array.isArray(restDays) ? restDays : [])
      .map((d) => toDateKeyInZone(d, timeZone))
      .filter((d) => Boolean(d && d >= yearStart && d <= yearEnd))
  );
  const activeDaySet = new Set(uniqueEntries.map((e) => e.dateKey));

  const hasCoverage = Array.isArray(opts.coverageDates) && opts.coverageDates.length > 0;
  const coverageSet = hasCoverage
    ? new Set(/** @type {string[]} */ (opts.coverageDates).map((d) => toDateKeyInZone(d, timeZone)).filter((d) => Boolean(d && d >= yearStart && d <= yearEnd)))
    : null;

  let unknownDays = 0;
  let missedDays = 0;
  for (let i = 0; i < daysInYear; i++) {
    const dk = addDaysKey(yearStart, i);
    if (activeDaySet.has(dk) || restSet.has(dk)) continue;
    if (!coverageSet || !coverageSet.has(dk)) unknownDays++;
    else missedDays++;
  }

  const sortedActiveDays = Array.from(activeDaySet).sort();
  /** @type {{ gapDays: number, fromDate: string, returnDate: string } | null} */
  let bestComeback = null;
  for (let i = 1; i < sortedActiveDays.length; i++) {
    const prev = sortedActiveDays[i - 1];
    const curr = sortedActiveDays[i];
    const rawGap = diffDaysKey(prev, curr) - 1;
    if (rawGap <= 0) continue;
    // Count only non-rest gap days as true pause.
    let nonRestGap = 0;
    for (let step = 1; step <= rawGap; step++) {
      if (!restSet.has(addDaysKey(prev, step))) nonRestGap++;
    }
    if (nonRestGap > 0 && (!bestComeback || nonRestGap > bestComeback.gapDays)) {
      bestComeback = { gapDays: nonRestGap, fromDate: prev, returnDate: curr };
    }
  }

  const knownCoverageDays = coverageSet ? coverageSet.size : activeDaySet.size + restSet.size;
  const extrapolationBlocked = knownCoverageDays < 14;
  const comparisonToPriorPeriod = opts.priorPeriod && opts.priorPeriod.coverageDays >= 14 && knownCoverageDays >= 14
    ? {
        available: true,
        activeDaysDelta: sortedActiveDays.length - opts.priorPeriod.activeDays,
        completionsDelta: uniqueEntries.length - opts.priorPeriod.uniqueCompletions,
        priorCoverageDays: opts.priorPeriod.coverageDays
      }
    : { available: false, reason: 'insufficient_known_coverage', extrapolationBlocked };

  // Build STRICTLY filtered share payload excluding sensitive sections by default.
  const shareableEntries = uniqueEntries.filter((e) => !hiddenSet.has(normalizeWrappedSection(e.section)));
  const shareActiveDaySet = new Set(shareableEntries.map((e) => e.dateKey));
  const shareSkills = Array.from(new Set(shareableEntries.map((e) => e.skill).filter(Boolean)));
  const shareFirst = shareableEntries[0]
    ? { date: shareableEntries[0].dateKey, label: shareableEntries[0].label, section: shareableEntries[0].section }
    : null;

  const allCards = [
    { id: 'participation', title: { ar: 'أيام المشاركة', en: 'Participation Days' }, value: shareActiveDaySet.size },
    { id: 'unique_completions', title: { ar: 'إنجازات فريدة', en: 'Unique Completions' }, value: shareableEntries.length },
    { id: 'first_completion', title: { ar: 'أول إنجاز', en: 'First Completion' }, value: shareFirst },
    { id: 'best_comeback', title: { ar: 'أفضل عودة بعد توقف', en: 'Best Comeback' }, value: bestComeback },
    { id: 'skills', title: { ar: 'المهارات', en: 'Skills' }, value: shareSkills }
  ];
  const selectedIds = Array.isArray(opts.selectedCardIds) ? new Set(opts.selectedCardIds) : null;
  const shareCards = selectedIds ? allCards.filter((c) => selectedIds.has(c.id)) : allCards;

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F05',
    year: y,
    timeZone,
    leapYear,
    daysInYear,
    coverage: {
      knownDays: knownCoverageDays,
      unknownDays,
      restDays: restSet.size,
      missedDays,
      extrapolationBlocked
    },
    sourceVersions: isPlainObject(opts.sourceVersions) ? cloneData(opts.sourceVersions) : {},
    hiddenSections: Array.from(hiddenSet).sort(),
    participationDays: sortedActiveDays.length,
    uniqueCompletions: uniqueEntries.length,
    firstCompletion: uniqueEntries[0]
      ? { date: uniqueEntries[0].dateKey, section: uniqueEntries[0].section, label: hiddenSet.has(normalizeWrappedSection(uniqueEntries[0].section)) ? '[hidden]' : uniqueEntries[0].label }
      : null,
    bestComeback,
    restDays: Array.from(restSet).sort(),
    skills: shareSkills,
    comparisonToPriorPeriod,
    noTimeGuessing: true,
    previewRequiredBeforeSave: true,
    sharePayload: {
      year: y,
      leapYear,
      excludedSections: Array.from(hiddenSet).sort(),
      participationDays: shareActiveDaySet.size,
      uniqueCompletions: shareableEntries.length,
      firstCompletion: shareFirst,
      skills: shareSkills,
      cards: shareCards,
      entries: shareableEntries.map((e) => ({ dateKey: e.dateKey, section: e.section, label: e.label }))
    }
  };
}

/* =========================== F06 • Study Buddy =========================== */

const STUDY_BUDDY_CAPABILITIES = Object.freeze({
  statusOnly: true,
  timerOnly: true,
  directory: false,
  strangerMatching: false,
  location: false,
  camera: false,
  files: false,
  freeChat: false,
  mockedLabOnly: true
});

/**
 * @param {unknown} audienceAge
 * @returns {boolean}
 */
function isAdultAllowedForDuo(audienceAge) {
  return audienceAge === 'adult' || audienceAge === 'adult_verified';
}

/**
 * F06: Create an offline-capable solo study timer room (safe for all ages).
 * @param {{ id?: string, alias?: string, durationMinutes?: number, startedAt?: string | Date | number }} [input]
 */
export function createSoloStudyRoom(input = {}) {
  const durationMinutes = Math.max(5, Math.min(180, Math.round(Number(input.durationMinutes ?? 25))));
  const startedMs = toEpochMs(input.startedAt) ?? Date.now();
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F06',
    id: makeId('solo', input.id),
    mode: 'solo',
    state: /** @type {'ready' | 'running' | 'paused' | 'completed'} */ ('ready'),
    maxMembers: 1,
    durationMinutes,
    remainingSeconds: durationMinutes * 60,
    startedAt: new Date(startedMs).toISOString(),
    offlineContinues: true,
    capabilities: STUDY_BUDDY_CAPABILITIES,
    participants: [{ alias: cleanText(input.alias, 40) || 'Me', ready: true, consent: true, role: 'host', online: true }]
  };
}

/**
 * F06: Create a lab-mocked one-time invite duo room.
 * Strictly BLOCKED when `audienceAge` is `'minor_or_unknown'`, minor, missing, or unverified.
 * @param {{
 *   id?: string,
 *   hostAlias?: string,
 *   audienceAge: 'adult' | 'adult_verified' | 'minor_or_unknown' | string,
 *   durationMinutes?: number,
 *   ttlMinutes?: number,
 *   now?: string | Date | number,
 *   inviteCode?: string
 * }} input
 */
export function createMockDuoInvite(input) {
  if (!isPlainObject(input) || !isAdultAllowedForDuo(input.audienceAge)) {
    return {
      ok: false,
      blocked: true,
      reason: 'minor_or_unknown_blocked',
      capabilities: STUDY_BUDDY_CAPABILITIES,
      message: {
        ar: 'المشاركة الثنائية مغلقة للقاصرات والعمر المجهول لحين مراجعة حماية مستقلة. يمكنك استخدام المؤقت الفردي.',
        en: 'Duo sharing is blocked for minors and unknown ages pending independent safety review. Solo timer remains available.'
      }
    };
  }
  const nowMs = toEpochMs(input.now) ?? Date.now();
  const ttlMinutes = Math.max(5, Math.min(120, Math.round(Number(input.ttlMinutes ?? 30))));
  const durationMinutes = Math.max(5, Math.min(180, Math.round(Number(input.durationMinutes ?? 25))));
  const rawCode = cleanText(input.inviteCode, 64) || `LAB-${sha256Hex(`${nowMs}:${makeId('inv')}`).slice(0, 10).toUpperCase()}`;
  const inviteDigest = sha256Hex(`bd-f06:${rawCode}`);

  const room = {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F06',
    id: makeId('duo', input.id),
    mode: 'duo_mock_lab',
    state: /** @type {'waiting_for_guest' | 'active' | 'expired' | 'closed'} */ ('waiting_for_guest'),
    expiry: new Date(nowMs + ttlMinutes * MS_PER_MIN).toISOString(),
    inviteDigest,
    inviteUsed: false,
    maxMembers: 2,
    durationMinutes,
    remainingSeconds: durationMinutes * 60,
    offlineContinuesSolo: true,
    capabilities: STUDY_BUDDY_CAPABILITIES,
    participants: [{ alias: cleanText(input.hostAlias, 40) || 'Host', ready: false, consent: true, role: 'host', online: true }],
    blockedAliases: /** @type {string[]} */ ([]),
    reports: /** @type {Array<{ by: string, reason: string, at: string }>} */ ([])
  };
  return {
    ok: true,
    room,
    oneTimeInvite: {
      code: rawCode,
      expiresAt: room.expiry,
      singleUse: true
    }
  };
}

/**
 * F06: Join/interact with a lab-mocked duo room (status & timer ONLY; blocked for minors/unknown).
 * @param {any} room
 * @param {{
 *   inviteCode?: string,
 *   alias?: string,
 *   consent?: boolean,
 *   audienceAge: 'adult' | 'adult_verified' | 'minor_or_unknown' | string,
 *   now?: string | Date | number,
 *   clockSkewMs?: number,
 *   offline?: boolean,
 *   action?: 'join' | 'leave' | 'block' | 'report' | 'expire_invite' | 'set_ready',
 *   ready?: boolean,
 *   reportReason?: string,
 *   freeChat?: unknown,
 *   location?: unknown,
 *   camera?: unknown,
 *   files?: unknown
 * }} input
 */
export function joinMockDuoRoom(room, input) {
  if (!isPlainObject(room)) {
    return { ok: false, reason: 'invalid_room', capabilities: STUDY_BUDDY_CAPABILITIES };
  }
  if (!isPlainObject(input) || !isAdultAllowedForDuo(input.audienceAge)) {
    return {
      ok: false,
      blocked: true,
      reason: 'minor_or_unknown_blocked',
      capabilities: STUDY_BUDDY_CAPABILITIES,
      message: {
        ar: 'المشاركة الثنائية مغلقة للقاصرات والعمر المجهول.',
        en: 'Duo rooms are blocked for minors and unknown ages.'
      }
    };
  }

  const droppedForbiddenFields = ['freeChat', 'location', 'camera', 'files', 'directoryQuery', 'strangerMatch'].filter(
    (k) => input[/** @type {keyof typeof input} */ (k)] !== undefined
  );
  const alias = cleanText(input.alias, 40) || 'Guest';
  const nowMs = toEpochMs(input.now) ?? Date.now();
  const action = input.action || 'join';

  if (action === 'expire_invite') {
    return { ok: true, room: { ...room, inviteUsed: true, state: 'expired' }, droppedForbiddenFields };
  }
  if (action === 'block') {
    const blocked = Array.from(new Set([...(room.blockedAliases || []), alias]));
    const nextParts = (room.participants || []).filter((/** @type {any} */ p) => p.alias !== alias);
    return { ok: true, room: { ...room, blockedAliases: blocked, participants: nextParts }, droppedForbiddenFields };
  }
  if (action === 'report') {
    const reports = [...(room.reports || []), { by: alias, reason: cleanText(input.reportReason, 120) || 'safety_report', at: new Date(nowMs).toISOString() }];
    return { ok: true, room: { ...room, reports }, droppedForbiddenFields };
  }
  if (action === 'leave') {
    const nextParts = (room.participants || []).filter((/** @type {any} */ p) => p.alias !== alias);
    return { ok: true, room: { ...room, participants: nextParts, state: nextParts.length > 0 ? 'waiting_for_guest' : 'closed' }, droppedForbiddenFields };
  }
  if (action === 'set_ready') {
    const nextParts = (room.participants || []).map((/** @type {any} */ p) => (p.alias === alias ? { ...p, ready: Boolean(input.ready), online: !input.offline } : { ...p }));
    return { ok: true, room: { ...room, participants: nextParts }, droppedForbiddenFields };
  }

  if (input.consent !== true) {
    return { ok: false, reason: 'consent_required', droppedForbiddenFields };
  }
  if ((room.blockedAliases || []).includes(alias)) {
    return { ok: false, reason: 'user_blocked', droppedForbiddenFields };
  }
  const expiryMs = toEpochMs(room.expiry);
  if (expiryMs === null || nowMs > expiryMs || room.state === 'expired') {
    return { ok: false, reason: 'invite_expired', droppedForbiddenFields };
  }
  if (room.inviteUsed === true) {
    return { ok: false, reason: 'invite_already_used', droppedForbiddenFields };
  }
  if ((room.participants || []).length >= (room.maxMembers || 2)) {
    return { ok: false, reason: 'room_full', droppedForbiddenFields };
  }
  const digest = sha256Hex(`bd-f06:${cleanText(input.inviteCode, 64)}`);
  if (digest !== room.inviteDigest) {
    return { ok: false, reason: 'invalid_invite', droppedForbiddenFields };
  }

  const clockSkewWarning = typeof input.clockSkewMs === 'number' && Math.abs(input.clockSkewMs) > MS_PER_MIN;
  const nextRoom = {
    ...room,
    inviteUsed: true,
    state: 'active',
    participants: [
      ...(room.participants || []).map((/** @type {any} */ p) => ({ ...p, online: !input.offline })),
      { alias, ready: Boolean(input.ready), consent: true, role: 'guest', online: !input.offline }
    ]
  };
  return {
    ok: true,
    room: nextRoom,
    peerOffline: Boolean(input.offline),
    soloTimerContinues: true,
    clockSkewWarning,
    droppedForbiddenFields,
    capabilities: STUDY_BUDDY_CAPABILITIES
  };
}

/* =========================== F07 • Skill Coach =========================== */

const DRAWING_3DAY_MILESTONE = Object.freeze([
  Object.freeze({
    id: 'draw_d1',
    day: 1,
    title: Object.freeze({ ar: 'اليوم 1: ملاحظة الأشكال الأساسية', en: 'Day 1: Observe Basic Shapes' }),
    prompt: Object.freeze({ ar: 'حوّل كوبًا أو كتابًا أمامك إلى دوائر ومستطيلات بسيطة بالقلم الرصاص.', en: 'Break a nearby cup or book into simple circles and rectangles with a pencil.' }),
    referenceNote: Object.freeze({ ar: 'اركّز على النسب لا التفاصيل.', en: 'Focus on proportions, not detail.' }),
    exampleNote: Object.freeze({ ar: 'جسم أسطواني = مستطيل + بيضاوي في الأعلى.', en: 'Cylinder = rectangle + oval top.' }),
    rubric: Object.freeze([
      Object.freeze({ id: 'shapes_seen', criterion: Object.freeze({ ar: 'حددّتُ شكلين أساسيين على الأقل', en: 'Identified at least 2 basic shapes' }) }),
      Object.freeze({ id: 'proportions', criterion: Object.freeze({ ar: 'قارنتُ الطول والعرض بعيني', en: 'Compared height vs width visually' }) })
    ])
  }),
  Object.freeze({
    id: 'draw_d2',
    day: 2,
    title: Object.freeze({ ar: 'اليوم 2: تدريب الظلال', en: 'Day 2: Shadow & Value Practice' }),
    prompt: Object.freeze({ ar: 'ارسم 5 مربعات متدرجة من الفاتح إلى الغامق باستخدام التظليل المتقاطع.', en: 'Draw a 5-step value strip from light to dark using simple hatching.' }),
    referenceNote: Object.freeze({ ar: 'خفف ضغط القلم في المربعات الفاتحة.', en: 'Ease pencil pressure on the lighter squares.' }),
    exampleNote: Object.freeze({ ar: 'طبقة واحدة فاتحة مقابل 3 طبقات متقاطعة غامقة.', en: 'One light pass vs three cross-hatched dark passes.' }),
    rubric: Object.freeze([
      Object.freeze({ id: 'value_steps', criterion: Object.freeze({ ar: 'الفرق واضح بين 3 درجات ظل على الأقل', en: 'Clear contrast across at least 3 tonal steps' }) }),
      Object.freeze({ id: 'steady_stroke', criterion: Object.freeze({ ar: 'الخطوط متماسكة ومريحة', en: 'Consistent, relaxed stroke spacing' }) })
    ])
  }),
  Object.freeze({
    id: 'draw_d3',
    day: 3,
    title: Object.freeze({ ar: 'اليوم 3: بناء تكوين صغير', en: 'Day 3: Compose a Small Scene' }),
    prompt: Object.freeze({ ar: 'رتّب 3 أغراض صغيرة وارسمها بأشكال بسيطة ثم أضف اتجاه ظل واحد.', en: 'Arrange 3 small objects, sketch basic shapes, and add one shadow direction.' }),
    referenceNote: Object.freeze({ ar: 'ثبّت مصدر ضوء واحد فقط.', en: 'Keep a single consistent light source.' }),
    exampleNote: Object.freeze({ ar: 'مثلث تكويني يربط الأطول بالأقصر.', en: 'A triangle layout linking tallest to smallest.' }),
    rubric: Object.freeze([
      Object.freeze({ id: 'three_objects', criterion: Object.freeze({ ar: 'تداخل الأجسام يبدو مقنعًا', en: 'Objects overlap convincingly' }) }),
      Object.freeze({ id: 'single_light', criterion: Object.freeze({ ar: 'الظلال تتفق مع جهة ضوء واحدة', en: 'Shadows agree with one light direction' }) })
    ])
  })
]);

/**
 * F07: Create a local skill track (includes built-in 3-day drawing starter sample).
 * @param {{ id?: string, domain?: string, level?: 'beginner' | 'intermediate' | 'advanced', weeklyMinutes?: number, title?: string, sample?: string }} [input]
 */
export function createSkillTrack(input = {}) {
  const domain = cleanText(input.domain, 40).toLowerCase() || 'drawing';
  const isDrawingSample = domain === 'drawing' || input.sample === 'drawing_3day';
  const exercises = isDrawingSample
    ? DRAWING_3DAY_MILESTONE.map((ex) => ({
        ...cloneData(ex),
        skipAllowed: true,
        repeatAllowed: true,
        status: /** @type {'pending' | 'completed' | 'skipped'} */ ('pending'),
        evidence: /** @type {Array<any>} */ ([])
      }))
    : [
        {
          id: `${domain}_d1`,
          day: 1,
          title: { ar: 'تمرين استكشافي أول', en: 'Starter practice exercise' },
          prompt: { ar: 'نفّذي خطوة صغيرة واحدة ودوّني ملاحظتك.', en: 'Complete one focused micro-practice and log a note.' },
          referenceNote: { ar: 'استخدمي القالب المحلي دون اتصال.', en: 'Uses local offline template.' },
          exampleNote: { ar: 'دقة الخطوة أهم من المدة.', en: 'Quality of attempt matters more than raw time.' },
          rubric: [{ id: 'done_step', criterion: { ar: 'أنجزتُ المحاولة الأساسية', en: 'Completed the core attempt' } }],
          skipAllowed: true,
          repeatAllowed: true,
          status: /** @type {'pending' | 'completed' | 'skipped'} */ ('pending'),
          evidence: /** @type {Array<any>} */ ([])
        }
      ];

  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F07',
    id: makeId('skill', input.id),
    domain,
    title: cleanText(input.title, 100) || (isDrawingSample ? '3-Day Drawing Starter' : domain),
    level: input.level === 'intermediate' || input.level === 'advanced' ? input.level : 'beginner',
    weeklyMinutes: Math.max(15, Math.min(1200, Math.round(Number(input.weeklyMinutes ?? 45)))),
    localTemplateUsed: true,
    aiRequired: false,
    timeCountedAsMastery: false,
    masteryScore: 0,
    pausedWeeks: 0,
    milestones: [{ id: makeId('ms'), title: isDrawingSample ? { ar: 'أساسيات الرسم في 3 أيام', en: '3-Day Drawing Basics' } : { ar: 'الخطوة الأولى', en: 'First Milestone' }, exercises }]
  };
}

/**
 * F07: Record practice evidence & self-assessment rubric. Mastery NEVER comes from raw minutes spent.
 * @param {ReturnType<typeof createSkillTrack>} track
 * @param {{
 *   exerciseId: string,
 *   selfAssessment?: Record<string, 'emerging' | 'practicing' | 'solid'>,
 *   note?: string,
 *   artifactRef?: string | null,
 *   skipped?: boolean,
 *   repeated?: boolean,
 *   minutesSpent?: number
 * }} evidenceInput
 */
export function recordExerciseEvidence(track, evidenceInput) {
  const next = cloneData(track);
  const rubricPoints = { emerging: 1, practicing: 2, solid: 3 };
  let totalMax = 0;
  let totalEarned = 0;
  let found = false;

  for (const ms of next.milestones) {
    for (const ex of ms.exercises) {
      if (ex.id === evidenceInput.exerciseId) {
        found = true;
        if (evidenceInput.skipped === true) {
          ex.status = 'skipped';
        } else {
          const assessment = isPlainObject(evidenceInput.selfAssessment) ? evidenceInput.selfAssessment : {};
          const hasRubricMark = ex.rubric.some((r) => assessment[r.id] === 'emerging' || assessment[r.id] === 'practicing' || assessment[r.id] === 'solid');
          const hasArtifact = Boolean(evidenceInput.artifactRef || cleanText(evidenceInput.note, 500));
          ex.evidence.push({
            id: makeId('ev'),
            recordedAt: new Date().toISOString(),
            selfAssessment: cloneData(assessment),
            note: cleanText(evidenceInput.note, 500),
            artifactRef: evidenceInput.artifactRef ? cleanText(evidenceInput.artifactRef, 160) : null,
            private: true,
            repeated: Boolean(evidenceInput.repeated),
            minutesLoggedForReferenceOnly: Math.max(0, Math.round(Number(evidenceInput.minutesSpent ?? 0))),
            countsTowardMastery: hasRubricMark || hasArtifact
          });
          ex.status = hasRubricMark || hasArtifact ? 'completed' : 'pending';
        }
      }
      // Compute mastery strictly from rubric evidence, NEVER from minutesSpent.
      for (const r of ex.rubric) {
        totalMax += 3;
        const latest = [...ex.evidence].reverse().find((ev) => ev.countsTowardMastery && ev.selfAssessment?.[r.id]);
        if (latest) {
          const level = latest.selfAssessment[r.id];
          totalEarned += rubricPoints[/** @type {keyof typeof rubricPoints} */ (level)] || 0;
        }
      }
    }
  }
  next.masteryScore = totalMax > 0 ? Math.round((totalEarned / totalMax) * 100) : 0;
  next.timeCountedAsMastery = false;
  return { ok: found, track: next, masteryScore: next.masteryScore, timeCountedAsMastery: false };
}

/**
 * F07: Propose converting ONE exercise into a habit — strictly opt-in (requires explicit confirmation).
 * @param {ReturnType<typeof createSkillTrack>} track
 * @param {string} exerciseId
 * @param {{ confirmed?: boolean, durationMinutes?: number }} [opts]
 */
export function proposeSkillHabit(track, exerciseId, opts = {}) {
  let target = null;
  for (const ms of track.milestones) {
    for (const ex of ms.exercises) {
      if (ex.id === exerciseId) target = ex;
    }
  }
  if (!target) {
    return { ok: false, reason: 'exercise_not_found', autoCreated: false };
  }
  const confirmed = opts.confirmed === true;
  return {
    ok: true,
    requiresConfirmation: !confirmed,
    autoCreated: false,
    created: confirmed,
    habitProposal: {
      sourceModule: 'F07',
      trackId: track.id,
      exerciseId: target.id,
      title: cloneData(target.title),
      durationMinutes: Math.max(5, Math.min(60, Math.round(Number(opts.durationMinutes ?? 10)))),
      optInOnly: true
    }
  };
}

/* ========================= F08 • Smart Wardrobe ========================== */

const COLOR_NEUTRALS = new Set(['black', 'white', 'beige', 'cream', 'gray', 'grey', 'navy', 'brown', 'ivory', 'camel', 'taupe']);

/**
 * F08: Add a garment locally with manual crop/EXIF flags and zero body/size/attractiveness analysis.
 * @param {{ items: Array<any>, schemaVersion?: string }} wardrobe
 * @param {{
 *   id?: string,
 *   name: string,
 *   category: 'top' | 'bottom' | 'outerwear' | 'dress' | 'shoes' | 'accessory' | 'hijab',
 *   season?: string | string[],
 *   colors?: string[],
 *   occasion?: string | string[],
 *   availability?: boolean,
 *   excluded?: boolean,
 *   photoRef?: string | null,
 *   cropApplied?: boolean,
 *   exifStripped?: boolean
 * }} garmentInput
 */
export function addGarment(wardrobe, garmentInput) {
  const prevItems = Array.isArray(wardrobe?.items) ? wardrobe.items : [];
  const name = cleanText(garmentInput?.name, 80);
  if (!name) throw new Error('Garment name is required');
  const category = garmentInput.category;
  const seasons = (Array.isArray(garmentInput.season) ? garmentInput.season : [garmentInput.season || 'all'])
    .map((s) => cleanText(s, 24).toLowerCase())
    .filter(Boolean);
  const colors = (Array.isArray(garmentInput.colors) ? garmentInput.colors : [])
    .map((c) => cleanText(c, 30).toLowerCase())
    .filter(Boolean);
  const occasions = (Array.isArray(garmentInput.occasion) ? garmentInput.occasion : [garmentInput.occasion || 'casual'])
    .map((o) => cleanText(o, 30).toLowerCase())
    .filter(Boolean);

  const dupKey = `${name.toLowerCase()}|${category}|${[...colors].sort().join(',')}`;
  const isDuplicate = prevItems.some((it) => `${String(it.name || '').toLowerCase()}|${it.category}|${[...(it.colors || [])].sort().join(',')}` === dupKey);
  const photoRef = garmentInput.photoRef ? cleanText(garmentInput.photoRef, 200) : null;
  const exifStripped = Boolean(garmentInput.exifStripped);

  const garment = {
    id: makeId('gar', garmentInput.id),
    name,
    category,
    season: seasons.length > 0 ? seasons : ['all'],
    colors,
    occasion: occasions.length > 0 ? occasions : ['casual'],
    availability: garmentInput.availability !== false,
    excluded: Boolean(garmentInput.excluded),
    photoRef,
    cropApplied: Boolean(garmentInput.cropApplied),
    exifStripped,
    uploaded: false,
    localOnly: true,
    bodyAnalysisPerformed: false,
    displayFallback: photoRef ? null : { name, colors }
  };

  return {
    wardrobe: {
      schemaVersion: ROADMAP_SCHEMA_VERSION,
      moduleId: 'F08',
      items: [...prevItems, garment]
    },
    garment,
    duplicateWarning: isDuplicate,
    privacyWarning: photoRef && !exifStripped ? 'exif_not_yet_stripped' : null,
    uploaded: false,
    bodyAnalysisPerformed: false
  };
}

/**
 * F08: Rule-based outfit matching respecting availability, exclusions, season, occasion, and color harmony.
 * @param {{ items: Array<any> }} wardrobe
 * @param {{ season?: string, occasion?: string, preferredColors?: string[], excludeIds?: string[] }} [criteria]
 */
export function composeOutfit(wardrobe, criteria = {}) {
  const season = cleanText(criteria.season, 24).toLowerCase();
  const occasion = cleanText(criteria.occasion, 30).toLowerCase();
  const prefColors = new Set((Array.isArray(criteria.preferredColors) ? criteria.preferredColors : []).map((c) => c.toLowerCase()));
  const excludeSet = new Set(Array.isArray(criteria.excludeIds) ? criteria.excludeIds : []);

  const pool = (Array.isArray(wardrobe?.items) ? wardrobe.items : []).filter((it) => {
    if (!it || it.availability === false || it.excluded === true || excludeSet.has(it.id)) return false;
    if (season && season !== 'all' && !(it.season || []).includes('all') && !(it.season || []).includes(season)) return false;
    if (occasion && occasion !== 'any' && !(it.occasion || []).includes('any') && !(it.occasion || []).includes(occasion)) return false;
    return true;
  });

  /** @param {any} a @param {any} b */
  const colorScore = (a, b) => {
    const ca = a.colors || [];
    const cb = b.colors || [];
    let score = 0;
    for (const c of ca) {
      if (COLOR_NEUTRALS.has(c)) score += 2;
      if (prefColors.has(c)) score += 3;
      if (cb.includes(c)) score += 2;
    }
    for (const c of cb) {
      if (COLOR_NEUTRALS.has(c)) score += 2;
      if (prefColors.has(c)) score += 3;
    }
    return score;
  };

  const tops = pool.filter((i) => i.category === 'top');
  const bottoms = pool.filter((i) => i.category === 'bottom');
  const dresses = pool.filter((i) => i.category === 'dress');
  const shoes = pool.filter((i) => i.category === 'shoes');
  const outer = pool.filter((i) => i.category === 'outerwear');

  /** @type {Array<{ itemIds: string[], items: any[], score: number }>} */
  const outfits = [];
  for (const t of tops) {
    for (const b of bottoms) {
      const ids = [t.id, b.id];
      const items = [t, b];
      let score = colorScore(t, b);
      if (shoes[0]) { ids.push(shoes[0].id); items.push(shoes[0]); score += 1; }
      if (season === 'winter' && outer[0]) { ids.push(outer[0].id); items.push(outer[0]); score += 1; }
      outfits.push({ itemIds: ids, items, score });
    }
  }
  for (const d of dresses) {
    const ids = [d.id];
    const items = [d];
    let score = /** @type {string[]} */ (d.colors || []).reduce((s, c) => s + (COLOR_NEUTRALS.has(c) ? 2 : 0) + (prefColors.has(c) ? 3 : 0), 0);
    if (shoes[0]) { ids.push(shoes[0].id); items.push(shoes[0]); score += 1; }
    outfits.push({ itemIds: ids, items, score });
  }
  outfits.sort((a, b) => b.score - a.score);

  if (outfits.length === 0) {
    return {
      ok: false,
      engine: 'rule_based',
      outfits: [],
      itemIds: [],
      bodyAnalysisPerformed: false,
      emptyReason: {
        ar: 'لا يوجد تنسيق متاح يطابق الشروط المختارة حاليًا.',
        en: 'No available outfit matches the selected criteria right now.'
      }
    };
  }
  return {
    ok: true,
    engine: 'rule_based',
    aiRequired: false,
    bodyAnalysisPerformed: false,
    suggestsPurchases: false,
    outfits: outfits.slice(0, 3),
    itemIds: outfits[0].itemIds
  };
}

/**
 * F08: Toggle garment availability, exclusion, or remove local photo/thumbnail cleanly.
 * @param {{ items: Array<any> }} wardrobe
 * @param {string} garmentId
 * @param {boolean} available
 * @param {{ excluded?: boolean, clearPhoto?: boolean }} [opts]
 */
export function toggleGarmentAvailability(wardrobe, garmentId, available, opts = {}) {
  const nextItems = (Array.isArray(wardrobe?.items) ? wardrobe.items : []).map((it) => {
    if (it.id !== garmentId) return it;
    const clearPhoto = opts.clearPhoto === true;
    const nextPhoto = clearPhoto ? null : it.photoRef;
    return {
      ...it,
      availability: Boolean(available),
      excluded: opts.excluded !== undefined ? Boolean(opts.excluded) : it.excluded,
      photoRef: nextPhoto,
      displayFallback: nextPhoto ? null : { name: it.name, colors: it.colors }
    };
  });
  return { ...wardrobe, items: nextItems };
}

/* ============================= F09 • Savings ============================= */

/**
 * Exact integer minor-unit formatter (zero floating point!).
 * @param {number} minorUnits
 * @param {0 | 2 | 3} precision
 * @param {string} currency
 * @returns {string}
 */
function formatMinorUnitsExact(minorUnits, precision, currency) {
  const sign = minorUnits < 0 ? '-' : '';
  const abs = Math.abs(minorUnits);
  if (precision === 0) return `${sign}${abs} ${currency}`;
  const factor = precision === 3 ? 1000 : 100;
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(precision, '0');
  return `${sign}${whole}.${frac} ${currency}`;
}

/**
 * F09: Create a local savings wallet with exact ISO currency minor-unit precision (0/2/3).
 * @param {{
 *   id?: string,
 *   currency: string,
 *   precision?: 0 | 2 | 3,
 *   label?: string,
 *   masked?: boolean,
 *   locked?: boolean,
 *   goal?: { targetMinorUnits: number, due?: string | null } | null
 * }} input
 */
export function createWallet(input) {
  const currency = String(input?.currency || '').trim().toUpperCase();
  if (!CURRENCY_RE.test(currency)) throw new Error('Valid 3-letter ISO currency code required');
  const known = CURRENCY_MINOR_DECIMALS[currency];
  const precision = /** @type {0 | 2 | 3} */ (known !== undefined ? known : (input.precision === 0 || input.precision === 3 ? input.precision : 2));
  if (input.precision !== undefined && input.precision !== precision) {
    throw new Error(`Currency ${currency} requires precision ${precision}`);
  }
  let goal = null;
  if (input.goal) {
    if (!Number.isSafeInteger(input.goal.targetMinorUnits) || input.goal.targetMinorUnits < 0) {
      throw new Error('goal.targetMinorUnits must be a non-negative safe integer');
    }
    goal = {
      targetMinorUnits: input.goal.targetMinorUnits,
      due: input.goal.due && isValidDateKey(input.goal.due) ? input.goal.due : null
    };
  }
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F09',
    id: makeId(`wal_${currency.toLowerCase()}`, input.id),
    currency,
    precision,
    label: cleanText(input.label, 80) || `${currency} Savings`,
    masked: Boolean(input.masked),
    locked: Boolean(input.locked),
    goal,
    entries: /** @type {Array<{ id: string, kind: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out', minorUnits: number, category: string, date: string, reverseOf: string | null, note: string }>} */ ([]),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false
  };
}

/**
 * F09: Add an idempotent exact-integer savings entry matching the wallet currency.
 * @param {ReturnType<typeof createWallet>} wallet
 * @param {{
 *   id: string,
 *   kind: 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out',
 *   minorUnits: number,
 *   currency?: string,
 *   category?: string,
 *   date: string,
 *   reverseOf?: string | null,
 *   note?: string
 * }} entryInput
 */
export function addSavingsEntry(wallet, entryInput) {
  if (!isPlainObject(wallet)) throw new Error('Valid wallet required');
  if (wallet.locked === true) {
    return { ok: false, wallet, applied: false, reason: 'wallet_locked' };
  }
  const entryId = cleanText(entryInput?.id, 100);
  if (!entryId) throw new Error('Entry id is required for idempotency');
  if (wallet.entries.some((e) => e.id === entryId)) {
    return { ok: true, wallet, duplicate: true, applied: false };
  }
  if (entryInput.currency && String(entryInput.currency).toUpperCase() !== wallet.currency) {
    return { ok: false, wallet, applied: false, reason: 'currency_mismatch' };
  }
  const kind = entryInput.kind;
  if (kind !== 'deposit' && kind !== 'withdrawal' && kind !== 'transfer_in' && kind !== 'transfer_out') {
    return { ok: false, wallet, applied: false, reason: 'invalid_kind' };
  }
  if (!Number.isSafeInteger(entryInput.minorUnits) || entryInput.minorUnits <= 0) {
    return { ok: false, wallet, applied: false, reason: 'minor_units_must_be_positive_safe_integer' };
  }
  if (!isValidDateKey(entryInput.date)) {
    return { ok: false, wallet, applied: false, reason: 'invalid_date' };
  }
  const nextEntry = {
    id: entryId,
    kind,
    minorUnits: entryInput.minorUnits,
    category: cleanText(entryInput.category, 40) || 'general',
    date: entryInput.date,
    reverseOf: entryInput.reverseOf ? cleanText(entryInput.reverseOf, 100) : null,
    note: cleanText(entryInput.note, 200)
  };
  return {
    ok: true,
    applied: true,
    duplicate: false,
    wallet: { ...wallet, entries: [...wallet.entries, nextEntry] },
    entry: nextEntry
  };
}

/**
 * F09: Idempotent reversal referencing `reverseOf`. Prevents double reversals.
 * @param {ReturnType<typeof createWallet>} wallet
 * @param {string} entryId
 * @param {{ id?: string, date?: string, note?: string }} [opts]
 */
export function reverseSavingsEntry(wallet, entryId, opts = {}) {
  const original = wallet.entries.find((e) => e.id === entryId);
  if (!original) return { ok: false, wallet, applied: false, reason: 'entry_not_found' };
  if (original.reverseOf) return { ok: false, wallet, applied: false, reason: 'cannot_reverse_reversal' };
  if (wallet.entries.some((e) => e.reverseOf === entryId)) {
    return { ok: true, wallet, applied: false, alreadyReversed: true };
  }
  /** @type {Record<'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out', 'deposit' | 'withdrawal' | 'transfer_in' | 'transfer_out'>} */
  const inverse = {
    deposit: 'withdrawal',
    withdrawal: 'deposit',
    transfer_in: 'transfer_out',
    transfer_out: 'transfer_in'
  };
  return addSavingsEntry(wallet, {
    id: opts.id || `rev:${entryId}`,
    kind: inverse[original.kind],
    minorUnits: original.minorUnits,
    category: original.category,
    date: opts.date && isValidDateKey(opts.date) ? opts.date : original.date,
    reverseOf: entryId,
    note: opts.note || `Reversal of ${entryId}`
  });
}

/**
 * Compute exact integer balance for one wallet.
 * @param {ReturnType<typeof createWallet>} wallet
 */
function summarizeSingleWallet(wallet) {
  let balanceMinorUnits = 0;
  let totalInMinorUnits = 0;
  let totalOutMinorUnits = 0;
  for (const e of wallet.entries) {
    if (e.kind === 'deposit' || e.kind === 'transfer_in') {
      balanceMinorUnits += e.minorUnits;
      totalInMinorUnits += e.minorUnits;
    } else {
      balanceMinorUnits -= e.minorUnits;
      totalOutMinorUnits += e.minorUnits;
    }
  }
  const goalRemainingMinorUnits = wallet.goal ? Math.max(0, wallet.goal.targetMinorUnits - balanceMinorUnits) : null;
  const formattedBalance = formatMinorUnitsExact(balanceMinorUnits, wallet.precision, wallet.currency);
  return {
    walletId: wallet.id,
    currency: wallet.currency,
    precision: wallet.precision,
    masked: wallet.masked,
    locked: wallet.locked,
    entryCount: wallet.entries.length,
    balanceMinorUnits,
    totalInMinorUnits,
    totalOutMinorUnits,
    formattedBalance,
    displayBalance: wallet.masked ? '•••' : formattedBalance,
    goalRemainingMinorUnits,
    displayGoalRemaining: goalRemainingMinorUnits === null
      ? null
      : (wallet.masked ? '•••' : formatMinorUnitsExact(goalRemainingMinorUnits, wallet.precision, wallet.currency)),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false
  };
}

/**
 * F09: Summarize one or more wallets. NEVER auto-sums across different currencies.
 * @param {ReturnType<typeof createWallet> | Array<ReturnType<typeof createWallet>>} walletsOrWallet
 * @param {{ maskOverride?: boolean }} [opts]
 */
export function getSavingsSummary(walletsOrWallet, opts = {}) {
  const list = Array.isArray(walletsOrWallet) ? walletsOrWallet : [walletsOrWallet];
  /** @type {Record<string, { currency: string, precision: 0 | 2 | 3, walletCount: number, balanceMinorUnits: number, formattedBalance: string, displayBalance: string, masked: boolean }>} */
  const byCurrency = {};
  const walletSummaries = list.map((w) => {
    const eff = opts.maskOverride !== undefined ? { ...w, masked: Boolean(opts.maskOverride) } : w;
    const s = summarizeSingleWallet(eff);
    if (!byCurrency[s.currency]) {
      byCurrency[s.currency] = {
        currency: s.currency,
        precision: s.precision,
        walletCount: 0,
        balanceMinorUnits: 0,
        formattedBalance: '',
        displayBalance: '',
        masked: s.masked
      };
    }
    byCurrency[s.currency].walletCount += 1;
    byCurrency[s.currency].balanceMinorUnits += s.balanceMinorUnits;
    byCurrency[s.currency].masked = byCurrency[s.currency].masked || s.masked;
    byCurrency[s.currency].formattedBalance = formatMinorUnitsExact(byCurrency[s.currency].balanceMinorUnits, s.precision, s.currency);
    byCurrency[s.currency].displayBalance = byCurrency[s.currency].masked ? '•••' : byCurrency[s.currency].formattedBalance;
    return s;
  });

  const currencyCodes = Object.keys(byCurrency).sort();
  return {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F09',
    currencyCodes,
    byCurrency,
    wallets: walletSummaries,
    crossCurrencySummed: false,
    totalAcrossCurrencies: currencyCodes.length > 1 ? null : (currencyCodes.length === 1 ? byCurrency[currencyCodes[0]].balanceMinorUnits : 0),
    bankLinked: false,
    smsReading: false,
    developerAccess: false,
    investmentAdvice: false,
    notice: currencyCodes.length > 1
      ? {
          ar: 'العملات مفصولة تمامًا ولا تُجمع تلقائيًا بسعر صرف مفترض.',
          en: 'Currencies remain strictly separated and are never auto-summed.'
        }
      : {
          ar: 'حساب محلي بأعداد صحيحة دون ربط بنكي أو نصائح استثمارية.',
          en: 'Local integer ledger with zero bank links or investment advice.'
        }
  };
}

/* ===================== F10 • Global Routine Library ====================== */

/** 5 built-in bilingual starter templates (copy-on-import isolated). */
export const STARTER_ROUTINE_TEMPLATES = Object.freeze([
  Object.freeze({
    id: 'tpl_calm_morning',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'صباح هادئ', en: 'Calm Morning' }),
    summary: Object.freeze({ ar: 'بداية لطيفة بدون شاشات لمدة 15 دقيقة.', en: 'Gentle screen-free 15-minute morning start.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 15,
    energyLevel: 'low',
    equipment: Object.freeze([]),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 3, label: Object.freeze({ ar: 'كوب ماء وتنفس هادئ', en: 'Glass of water and calm breathing' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 5, label: Object.freeze({ ar: 'إطالة خفيفة بجانب النافذة', en: 'Light stretching by the window' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 7, label: Object.freeze({ ar: 'اختيار أولوية واحدة فقط لليوم', en: 'Pick just one priority for the day' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_short_study',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'مذاكرة قصيرة', en: 'Short Study' }),
    summary: Object.freeze({ ar: 'جلسة مركّزة لمدة 25 دقيقة بمقطع واحد واسترجاع سريع.', en: 'Focused 25-minute single-topic study sprint with quick recall.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 25,
    energyLevel: 'medium',
    equipment: Object.freeze(['notebook', 'timer']),
    days: Object.freeze([1, 2, 3, 4, 5]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 3, label: Object.freeze({ ar: 'تحديد سؤال واحد للمذاكرة', en: 'Write one study question' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 17, label: Object.freeze({ ar: 'تركيز هادئ على المقطع', en: 'Focused pass on the section' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 5, label: Object.freeze({ ar: 'تسميع ذاتي من الذاكرة', en: 'Closed-book self-recall' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_shift_day',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'يوم وردية', en: 'Shift Day' }),
    summary: Object.freeze({ ar: 'روتين مرن لا يعتمد على ساعة الصباح لمواعيد العمل المتغيرة.', en: 'Flexible clock-agnostic routine tailored for rotating shift schedules.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 20,
    energyLevel: 'low',
    equipment: Object.freeze(['water_bottle']),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 5, label: Object.freeze({ ar: 'إفطار سريع وتجهيز الماء', en: 'Quick meal and water prep' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 5, label: Object.freeze({ ar: 'مراجعة موعد الراحة التالي', en: 'Mark the next recovery break' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 10, label: Object.freeze({ ar: 'فصل ذهني هادئ بعد انتهاء الوردية', en: 'Calm post-shift wind-down' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_weekend_reset',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'إعادة ضبط العطلة', en: 'Weekend Reset' }),
    summary: Object.freeze({ ar: 'ترتيب خفيف ومساحة راحة خلال 30 دقيقة.', en: 'Light 30-minute tidy-up and gentle rest reset.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 30,
    energyLevel: 'medium',
    equipment: Object.freeze([]),
    days: Object.freeze([6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 10, label: Object.freeze({ ar: 'جمع الأغراض المتناثرة في سطح واحد', en: 'Clear one visible surface' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 10, label: Object.freeze({ ar: 'مراجعة مهام الأسبوع القادم بلطف', en: 'Soft preview of the upcoming week' }) }),
      Object.freeze({ id: 's3', order: 3, durationMinutes: 10, label: Object.freeze({ ar: 'استراحة دافئة دون مهام', en: 'Task-free warm pause' }) })
    ])
  }),
  Object.freeze({
    id: 'tpl_five_min_hobby',
    version: '1.0.0',
    locale: 'ar-en',
    direction: 'auto',
    title: Object.freeze({ ar: 'هواية خمس دقائق', en: '5-Minute Hobby' }),
    summary: Object.freeze({ ar: 'دفعة إبداعية سريعة دون ضغط أو إتقان.', en: 'Tiny pressure-free 5-minute creative pause.' }),
    authorCredit: 'BloomDay Curated Library',
    license: 'CC0-1.0',
    estimatedMinutes: 5,
    energyLevel: 'low',
    equipment: Object.freeze(['paper', 'pen']),
    days: Object.freeze([1, 2, 3, 4, 5, 6, 7]),
    accessibility: Object.freeze({ screenReaderReady: true, lowEnergyOption: true, keyboardOnly: true }),
    steps: Object.freeze([
      Object.freeze({ id: 's1', order: 1, durationMinutes: 1, label: Object.freeze({ ar: 'تجهيز أداة واحدة فقط', en: 'Pick just one tool' }) }),
      Object.freeze({ id: 's2', order: 2, durationMinutes: 4, label: Object.freeze({ ar: 'محاولة حرة لمدة 4 دقائق', en: 'Four minutes of free play' }) })
    ])
  })
]);

const FORBIDDEN_TEMPLATE_KEYS = new Set([
  '__proto__', 'constructor', 'prototype',
  'script', 'scripts', 'onclick', 'onerror', 'onload', 'onmouseover',
  'eval', 'function', 'code', 'command', 'exec', 'handler', 'sql',
  'html', 'innerhtml', 'dangerouslysetinnerhtml',
  'owneremail', 'email', 'phone', 'ownerphone', 'address', 'ownerid',
  'token', 'apikey', 'password', 'secret', 'ssn', 'iban', 'cardnumber', 'bankaccount'
]);
const DANGEROUS_VALUE_RE = /<\s*\/?\s*(script|iframe|object|embed|svg|img|style)\b|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|on(?:error|load|click|focus|mouseover)\s*=/i;

/**
 * Recursively scan imported routine JSON for depth, cycles, forbidden keys, XSS, and active URLs.
 * @param {unknown} node
 * @param {number} depth
 * @param {number} maxDepth
 * @param {WeakSet<object>} seen
 * @returns {string | null}
 */
function findUnsafeTemplateIssue(node, depth, maxDepth, seen) {
  if (depth > maxDepth) return 'excessive_nesting';
  if (typeof node === 'string') {
    if (DANGEROUS_VALUE_RE.test(node)) return 'unsafe_script_or_url';
    return null;
  }
  if (typeof node === 'function' || typeof node === 'symbol') return 'executable_value';
  if (!node || typeof node !== 'object') return null;
  if (seen.has(node)) return 'circular_reference';
  seen.add(node);
  if (Array.isArray(node)) {
    if (node.length > 200) return 'excessive_array_length';
    for (const item of node) {
      const err = findUnsafeTemplateIssue(item, depth + 1, maxDepth, seen);
      if (err) return err;
    }
    return null;
  }
  for (const [k, v] of Object.entries(node)) {
    if (FORBIDDEN_TEMPLATE_KEYS.has(k.toLowerCase())) {
      return /email|phone|address|owner|token|key|password|secret|ssn|iban|card|bank/i.test(k)
        ? 'owner_pii_or_secret_rejected'
        : 'executable_field_rejected';
    }
    const err = findUnsafeTemplateIssue(v, depth + 1, maxDepth, seen);
    if (err) return err;
  }
  return null;
}

/**
 * Detect circular `dependsOn` links inside routine steps.
 * @param {Array<any>} steps
 * @returns {boolean}
 */
function hasStepCycle(steps) {
  /** @type {Map<string, string[]>} */
  const graph = new Map();
  for (const s of steps) {
    if (s && s.id) {
      const deps = Array.isArray(s.dependsOn) ? s.dependsOn.map(String) : (s.dependsOn ? [String(s.dependsOn)] : []);
      graph.set(String(s.id), deps);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  /** @param {string} id @returns {boolean} */
  const dfs = (id) => {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dep of graph.get(id) || []) {
      if (graph.has(dep) && dfs(dep)) return true;
    }
    visiting.delete(id);
    visited.add(id);
    return false;
  };
  for (const id of graph.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}

/**
 * F10: Strictly schema-validate and copy-on-import a routine template (JSON string or object).
 * Rejects `<script>`, `javascript:` URLs, executable fields, owner PII, excessive nesting, and cycles.
 * @param {string | Record<string, any>} rawInput
 * @param {{ existingImports?: Array<{ templateId: string, version: string }>, allowDuplicateVersion?: boolean, maxDepth?: number }} [opts]
 */
export function importRoutineTemplate(rawInput, opts = {}) {
  const maxDepth = Math.max(3, Math.min(10, Math.round(Number(opts.maxDepth ?? 6))));
  /** @type {unknown} */
  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    if (rawInput.length > 64_000) return { ok: false, reason: 'payload_too_large' };
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      return { ok: false, reason: 'invalid_json' };
    }
  }
  if (!isPlainObject(parsed)) return { ok: false, reason: 'template_must_be_object' };

  const unsafe = findUnsafeTemplateIssue(parsed, 0, maxDepth, new WeakSet());
  if (unsafe) return { ok: false, rejected: true, reason: unsafe };

  const templateId = cleanText(parsed.id, 80);
  const version = cleanText(parsed.version, 32);
  const authorCredit = cleanText(parsed.authorCredit, 120);
  const license = cleanText(parsed.license, 60);
  if (!templateId || !version || !authorCredit || !license) {
    return { ok: false, rejected: true, reason: 'missing_required_metadata' };
  }
  if (!parsed.title || (typeof parsed.title !== 'string' && !isPlainObject(parsed.title))) {
    return { ok: false, rejected: true, reason: 'missing_title' };
  }
  if (!Array.isArray(parsed.steps) || parsed.steps.length === 0) {
    return { ok: false, rejected: true, reason: 'steps_required' };
  }
  if (hasStepCycle(parsed.steps)) {
    return { ok: false, rejected: true, reason: 'circular_step_dependency' };
  }

  const existing = Array.isArray(opts.existingImports) ? opts.existingImports : [];
  if (!opts.allowDuplicateVersion && existing.some((x) => x.templateId === templateId && x.version === version)) {
    return {
      ok: false,
      duplicate: true,
      status: 'exists',
      reason: 'template_already_exists',
      message: {
        ar: 'هذا القالب موجود بالفعل؛ يرجى التأكيد قبل إنشاء نسخة ثانية.',
        en: 'This template already exists; confirm before creating a second copy.'
      }
    };
  }

  const titleObj = typeof parsed.title === 'string'
    ? { ar: cleanText(parsed.title, 120), en: cleanText(parsed.title, 120) }
    : { ar: cleanText(parsed.title.ar || parsed.title.en, 120), en: cleanText(parsed.title.en || parsed.title.ar, 120) };

  const sanitizedSteps = parsed.steps.map((s, idx) => {
    const mins = Math.max(1, Math.min(480, Math.round(Number(s?.durationMinutes ?? 5))));
    const labelObj = typeof s?.label === 'string'
      ? { ar: cleanText(s.label, 160), en: cleanText(s.label, 160) }
      : { ar: cleanText(s?.label?.ar || s?.label?.en, 160), en: cleanText(s?.label?.en || s?.label?.ar, 160) };
    return {
      id: makeId(`step${idx + 1}`, s?.id),
      order: idx + 1,
      durationMinutes: mins,
      label: labelObj
    };
  });

  // Copy-on-import isolation: private deep copy decoupled from upstream template mutations/updates.
  const privateCopy = {
    schemaVersion: ROADMAP_SCHEMA_VERSION,
    moduleId: 'F10',
    copyId: makeId('routine_copy'),
    templateId,
    upstreamVersion: version,
    isPrivateCopy: true,
    isolatedFromUpstream: true,
    autoUpdateFromTemplate: false,
    title: cloneData(titleObj),
    authorCredit,
    license,
    estimatedMinutes: sanitizedSteps.reduce((sum, s) => sum + s.durationMinutes, 0),
    energyLevel: parsed.energyLevel === 'high' || parsed.energyLevel === 'medium' ? parsed.energyLevel : 'low',
    equipment: Array.isArray(parsed.equipment) ? parsed.equipment.map((x) => cleanText(x, 40)).filter(Boolean) : [],
    days: Array.isArray(parsed.days) ? parsed.days.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7) : [1, 2, 3, 4, 5, 6, 7],
    accessibility: {
      screenReaderReady: true,
      lowEnergyOption: Boolean(parsed.accessibility?.lowEnergyOption ?? true),
      keyboardOnly: true
    },
    steps: sanitizedSteps,
    importedAt: new Date().toISOString()
  };

  return {
    ok: true,
    isolated: true,
    privateCopy
  };
}
