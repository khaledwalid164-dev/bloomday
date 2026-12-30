// @ts-check
// BloomDay Roadmap Module — F05 Year Review, F06 Study Buddy & F07 (Wave 36 split from public/js/roadmap-modules.js).
// Zero circular imports: depends only on ./roadmap-core.js.
import { ROADMAP_SCHEMA_VERSION, SENSITIVE_DOMAINS, MS_PER_MIN, makeId, cleanText, isPlainObject, addDaysKey, diffDaysKey, isValidTimeZone, sha256Hex, cloneData, toEpochMs, toDateKeyInZone } from './roadmap-core.js';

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
