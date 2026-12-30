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
export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const CURRENCY_RE = /^[A-Z]{3}$/;
export const MS_PER_MIN = 60_000;
export const MS_PER_HOUR = 3_600_000;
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
export function makeId(prefix, explicit) {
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
export function cleanText(value, maxLen = 400) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\u0000/g, '').trim().slice(0, maxLen);
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, any>}
 */
export function isPlainObject(value) {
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
export function isValidDateKey(dateStr) {
  if (!DATE_RE.test(String(dateStr || ''))) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * @param {string} dateStr
 * @returns {number}
 */
export function dateKeyToUtcMs(dateStr) {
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
export function addDaysKey(dateStr, deltaDays) {
  return utcMsToDateKey(dateKeyToUtcMs(dateStr) + deltaDays * MS_PER_DAY);
}

/**
 * @param {string} startDate
 * @param {string} endDate
 * @returns {number}
 */
export function diffDaysKey(startDate, endDate) {
  return Math.round((dateKeyToUtcMs(endDate) - dateKeyToUtcMs(startDate)) / MS_PER_DAY);
}

/**
 * @param {string} zone
 * @returns {boolean}
 */
export function isValidTimeZone(zone) {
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
export function getZonedParts(utcMs, timeZone) {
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
export function getZoneOffsetMinutes(utcMs, timeZone) {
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
export function formatOffsetLabel(offsetMin) {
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
export function sha256Hex(input) {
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
export function cloneData(value) {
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
export function toEpochMs(value) {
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
export function toDateKeyInZone(value, timeZone = 'UTC') {
  if (typeof value === 'string' && isValidDateKey(value.trim())) return value.trim();
  const ms = toEpochMs(value);
  if (ms === null) return null;
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  return getZonedParts(ms, tz).dateKey;
}


/* ==================== Capsule Envelope Helpers (Shared with F03) ==================== */
export const CAPSULE_CLOCK_DISCLAIMER = Object.freeze({
  ar: 'تنبيه: الجهاز المحلي لا يضمن قفلًا زمنيًا مقاومًا لتغيير ساعة الجهاز.',
  en: 'Notice: A local device cannot guarantee a tamper-proof time lock if the device clock is changed.'
});

/** @param {{ id?: string, notificationId?: string | null }} input
 * @param {number} openMs
 * @param {number} createdMs
 * @param {string} zone
 * @param {string} sealedEnvelope */
export function sealedCapsule(input, openMs, createdMs, zone, sealedEnvelope, protectionMode = 'custom_key_cipher') {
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

export const capsuleAlgorithms = Object.freeze({ alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA-256' });
/** @param {Uint8Array} bytes */
export const encodeBytes = bytes => btoa(String.fromCharCode(...bytes));
/** @param {unknown} value */
export function decodeBytes(value) {
  if (typeof value !== 'string' || value.length > 44000) throw new Error('invalid_envelope');
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (encodeBytes(bytes) !== value) throw new Error('invalid_envelope');
  return bytes;
}

/** @param {number} count */
export function checkIterations(count) {
  if (!Number.isInteger(count) || count < 1 || count > 2000000) throw new Error('invalid_iterations');
  return count;
}

/** @param {unknown} value */
export function readEnvelope(value) {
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

