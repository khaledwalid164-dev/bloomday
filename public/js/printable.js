// @ts-check
/**
 * @typedef {<T extends object>(value:T|null) => value is T} Present
 * @typedef {{text?:string, t?:string, title?:string, label?:string, done?:boolean, source?:string, time?:string, atTime?:string, start?:string, startTime?:string, end?:string, endTime?:string, kind?:string, date?:string, rep?:unknown, id?:string, rid?:string, enabled?:boolean, paused?:boolean, archived?:boolean}} PlanItem
 * @typedef {PlanItem|string|number} ItemInput
 * @typedef {{priorities?:ItemInput[], blocks?:ItemInput[], habits?:ItemInput[]}} PlanLists
 * @typedef {{includeWater?:boolean, includeMood?:boolean, includeGratitude?:boolean, includeWeather?:boolean, includeCycle?:boolean}} PrintFlags
 * @typedef {PrintFlags & PlanLists & {title?:string, subtitle?:string, theme?:string, layout?:string, quote?:string, overflow?:Partial<Record<keyof PlanLists,number>>, syncedForDate?:string, notesHint?:string, updatedAt?:number}} Printable
 * @typedef {{printable?:Printable, days?:Record<string,{goals?:PlanItem[], appointments?:PlanItem[], notes?:string, note?:string, journal?:string, brainDump?:string}>, appointments?:PlanItem[]|Record<string,PlanItem[]>, repeats?:PlanItem[], habitRules?:PlanItem[], habits?:PlanItem[]}} Planner
 * @typedef {{lang?:string, dateKey?:string, name?:string, dateText?:string, locationText?:string, flagHtml?:string, weather?:{current:{code:number,isDay:boolean,temp:number}}, cycle?:{day?:number,phaseLabel?:string,scheduleAdvice?:string,tip?:string}}} PrintContext
 */

// AI-Co-Designed 1-Page A4 Printable Daily Planner Studio.
// Clean ESM, zero external deps, 100% Node.js-safe (guards window/document).

import { describeWeather } from './weather.js';

export const PRINT_THEMES = ['rose', 'sage', 'lavender', 'ink-saver'];
export const PRINT_LAYOUTS = ['daily', 'study', 'wellness', 'minimal'];

const MAX_PRIORITIES = 5;
const MAX_BLOCKS = 12;
const MAX_HABITS = 6;

/** @type {Record<string,string>} */
const SLOT_TIME_MAP = {
  morning: '08:30',
  noon: '13:00',
  evening: '18:30',
  night: '20:30'
};

const DEFAULT_DAILY_HOURS = ['07:00', '09:00', '11:00', '13:00', '15:00', '17:00', '19:00', '21:00'];
const DEFAULT_STUDY_HOURS = ['08:00', '09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00'];
const DEFAULT_WELLNESS_HOURS = ['08:00', '10:30', '13:00', '16:00', '18:30', '21:00'];

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** @param {unknown} value */
function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** @param {unknown} value */
function safeStr(value, maxLen = 120) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/** @param {unknown} value */
function safeKeyNorm(value) {
  return safeStr(value, 140).toLowerCase();
}

/** @param {unknown} url */
function safeImgUrl(url) {
  const s = safeStr(url, 300);
  if (!s) return '';
  if (/^\.\/images\/[a-zA-Z0-9_./-]+\.(webp|png|jpg|jpeg|svg)$/.test(s)) return s;
  if (/^https?:\/\/[a-zA-Z0-9.-]+/i.test(s)) return s;
  return '';
}

/** @param {unknown} raw */
function sanitizeFlagHtml(raw) {
  if (typeof raw !== 'string') return '';
  const s = raw.trim();
  if (!s) return '';
  const tagMatch = s.match(/^<img\b([^>]*)\/?>$/i);
  if (!tagMatch) return esc(s);
  const attrs = tagMatch[1];
  if (/javascript:|data:|vbscript:/i.test(attrs)) return esc(s);
  // Reject any event handler attribute other than flagImgHTML's exact benign hide-on-error handler
  const cleanedAttrs = attrs.replace(/\bonerror\s*=\s*(?:"this\.style\.display='none'"|'this\.style\.display="none"'|"this\.replaceWith\(document\.createTextNode\('[^']{0,16}'\)\)")/gi, '');
  if (/\bon[a-z]+\s*=/i.test(cleanedAttrs)) return esc(s);
  const srcMatch = cleanedAttrs.match(/\bsrc\s*=\s*"((?:https:\/\/flagcdn\.com\/|(?:\.\/)?images\/flags\/)[a-zA-Z0-9_/-]+\.(?:png|svg|webp))"/i);
  if (!srcMatch) return esc(s);
  const altMatch = cleanedAttrs.match(/\balt\s*=\s*"([^"]*)"/i);
  const srcsetMatch = cleanedAttrs.match(/\bsrcset\s*=\s*"(https:\/\/flagcdn\.com\/[a-zA-Z0-9_/-]+\.(?:png|svg|webp)(?:\s+[1-4]x)?)"/i);
  const safeSrc = esc(srcMatch[1]);
  const rawAlt = (altMatch ? altMatch[1] : '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .slice(0, 80);
  const safeAlt = esc(rawAlt);
  const srcsetAttr = srcsetMatch ? ` srcset="${esc(srcsetMatch[1])}"` : '';
  return `<img class="flag-img" src="${safeSrc}"${srcsetAttr} width="22" height="15" alt="${safeAlt}" loading="lazy" decoding="async">`;
}

/** @param {unknown} value */
function normalizeTime(value) {
  const s = safeStr(value, 20);
  if (!s) return '';
  if (SLOT_TIME_MAP[s.toLowerCase()]) return SLOT_TIME_MAP[s.toLowerCase()];
  const m = s.match(/^(\d{1,2}):(\d{2})$/);
  if (m) {
    const h = Math.max(0, Math.min(23, Number(m[1])));
    const mi = Math.max(0, Math.min(59, Number(m[2])));
    return `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`;
  }
  return s;
}

/** @param {string|undefined} timeStr */
function timeSortValue(timeStr) {
  const m = String(timeStr || '').match(/^(\d{2}):(\d{2})$/);
  if (!m) return 9999;
  return Number(m[1]) * 60 + Number(m[2]);
}

const VALID_SOURCES = new Set(['derived', 'rule', 'manual']);

/** @param {unknown} value */
function normalizeSource(value) {
  const s = safeStr(value, 16).toLowerCase();
  return VALID_SOURCES.has(s) ? s : '';
}

/** @param {ItemInput} item */
function normalizeCheckItem(item, maxLen = 90) {
  if (typeof item === 'string' || typeof item === 'number') {
    const text = safeStr(item, maxLen);
    return text ? { text, done: false } : null;
  }
  if (!item || typeof item !== 'object') return null;
  const text = safeStr(item.text ?? item.t ?? item.title ?? item.label ?? '', maxLen);
  if (!text) return null;
  const source = normalizeSource(item.source);
  return source ? { text, done: Boolean(item.done), source } : { text, done: Boolean(item.done) };
}

/** @param {ItemInput} item */
function normalizeBlockItem(item) {
  if (typeof item === 'string' || typeof item === 'number') {
    const raw = safeStr(item, 120);
    if (!raw) return null;
    const rangeMatch = raw.match(/^(\d{1,2}:\d{2})(?:\s*[-–—]\s*(\d{1,2}:\d{2}))?\s+(.+)$/);
    if (rangeMatch) {
      return {
        time: normalizeTime(rangeMatch[1]),
        end: rangeMatch[2] ? normalizeTime(rangeMatch[2]) : '',
        text: safeStr(rangeMatch[3], 90),
        kind: 'custom',
        done: false
      };
    }
    return { time: '', end: '', text: safeStr(raw, 90), kind: 'custom', done: false };
  }
  if (!item || typeof item !== 'object') return null;
  const text = safeStr(item.text ?? item.title ?? item.t ?? item.label ?? '', 90);
  const time = normalizeTime(item.time ?? item.start ?? '');
  const end = normalizeTime(item.end ?? '');
  if (!text && !time) return null;
  const rawKind = safeStr(item.kind ?? '', 16);
  const kind = rawKind === 'appt' || rawKind === 'goal' ? rawKind : 'custom';
  const source = normalizeSource(item.source);
  return source
    ? { time, end, text, kind, done: Boolean(item.done), source }
    : { time, end, text, kind, done: Boolean(item.done) };
}

/** @param {unknown} value */
function safeOverflowCount(value) {
  const n = Math.floor(Number(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** @param {Printable} base */
function clonePrintable(base, lang = 'ar') {
  const def = defPrintable(lang);
  const src = base && typeof base === 'object' ? base : {};
  const theme = PRINT_THEMES.includes(/** @type {string} */ (src.theme)) ? /** @type {string} */ (src.theme) : def.theme;
  const layout = PRINT_LAYOUTS.includes(/** @type {string} */ (src.layout)) ? /** @type {string} */ (src.layout) : def.layout;
  const fullPriorities = Array.isArray(src.priorities)
    ? src.priorities.map(x => normalizeCheckItem(x, 90)).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)))
    : [];
  const fullBlocks = Array.isArray(src.blocks)
    ? src.blocks.map(normalizeBlockItem).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)))
    : [];
  const fullHabits = Array.isArray(src.habits)
    ? src.habits.map(x => normalizeCheckItem(x, 70)).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)))
    : [];
  const prevOv = src.overflow && typeof src.overflow === 'object' ? src.overflow : {};
  const overflow = {
    priorities: fullPriorities.length > MAX_PRIORITIES
      ? fullPriorities.length - MAX_PRIORITIES
      : (fullPriorities.length >= 3 ? safeOverflowCount(prevOv.priorities) : 0),
    blocks: fullBlocks.length > MAX_BLOCKS
      ? fullBlocks.length - MAX_BLOCKS
      : (fullBlocks.length === MAX_BLOCKS ? safeOverflowCount(prevOv.blocks) : 0),
    habits: fullHabits.length > MAX_HABITS
      ? fullHabits.length - MAX_HABITS
      : (fullHabits.length === MAX_HABITS ? safeOverflowCount(prevOv.habits) : 0)
  };
  return {
    title: safeStr(src.title, 80) || def.title,
    subtitle: typeof src.subtitle === 'string' ? safeStr(src.subtitle, 120) : def.subtitle,
    theme,
    layout,
    quote: typeof src.quote === 'string' ? safeStr(src.quote, 160) : def.quote,
    priorities: fullPriorities.slice(0, MAX_PRIORITIES),
    blocks: fullBlocks.slice(0, MAX_BLOCKS),
    habits: fullHabits.slice(0, MAX_HABITS),
    overflow,
    syncedForDate: typeof src.syncedForDate === 'string' ? safeStr(src.syncedForDate, 10) : '',
    notesHint: typeof src.notesHint === 'string' ? safeStr(src.notesHint, 140) : def.notesHint,
    includeWater: src.includeWater === undefined ? def.includeWater : Boolean(src.includeWater),
    includeMood: src.includeMood === undefined ? def.includeMood : Boolean(src.includeMood),
    includeGratitude: src.includeGratitude === undefined ? def.includeGratitude : Boolean(src.includeGratitude),
    includeWeather: src.includeWeather === undefined ? def.includeWeather : Boolean(src.includeWeather),
    includeCycle: src.includeCycle === undefined ? def.includeCycle : Boolean(src.includeCycle),
    updatedAt: Number.isFinite(Number(src.updatedAt)) ? Number(src.updatedAt) : Date.now()
  };
}

export function defPrintable(lang = 'ar') {
  const isAr = lang !== 'en';
  return {
    title: isAr ? 'مخطط يومي · BloomDay' : 'Daily Planner · BloomDay',
    subtitle: isAr ? 'يوم هادئ ولطيف بإيقاعك الخاص ♡' : 'A calm, intentional day at your own pace ♡',
    theme: 'rose',
    layout: 'daily',
    quote: isAr
      ? 'خطوة واحدة لطيفة في كل مرة، وأنتِ تبنين يومًا جميلًا.'
      : 'One gentle step at a time builds a lovely day.',
    priorities: [],
    blocks: [],
    habits: [],
    overflow: { priorities: 0, blocks: 0, habits: 0 },
    syncedForDate: '',
    notesHint: isAr
      ? 'أفكار سريعة، تذكيرات، أو أشياء تودّين الاحتفاظ بها…'
      : 'Quick thoughts, reminders, or gentle notes to keep…',
    includeWater: true,
    includeMood: true,
    includeGratitude: true,
    includeWeather: true,
    includeCycle: false,
    updatedAt: Date.now()
  };
}

/**
 * @param {Planner} state
 * @param {unknown} _weather
 * @param {string} todayK
 * @param {{keepManual?:boolean,ruleProjections?:PlanLists}} options
 */
export function syncPrintableFromState(state, _weather, todayK, lang = 'ar', options = {}) {
  const safeLang = lang === 'en' ? 'en' : 'ar';
  const base = clonePrintable(state?.printable || defPrintable(safeLang), safeLang);
  const keepManual = Boolean(options && options.keepManual === true);
  const ruleProj = options && options.ruleProjections && typeof options.ruleProjections === 'object'
    ? options.ruleProjections
    : null;
  const day = todayK && state?.days && typeof state.days === 'object' ? (state.days[todayK] || {}) : {};
  const goals = Array.isArray(day.goals) ? day.goals : [];

  // Top 3 goals -> priorities (prefer incomplete first, then keep order; track overflow)
  const orderedGoals = [
    ...goals.filter(g => g && !g.done),
    ...goals.filter(g => g && g.done)
  ];
  const allPriorities = [];
  const seenPriorities = new Set();
  for (const g of orderedGoals) {
    const text = safeStr(g?.t ?? g?.text ?? g?.title ?? '', 90);
    if (!text) continue;
    const key = safeKeyNorm(text);
    if (seenPriorities.has(key)) continue;
    seenPriorities.add(key);
    allPriorities.push({ text, done: Boolean(g.done), source: 'derived' });
  }
  if (Array.isArray(ruleProj?.priorities)) {
    for (const rp of ruleProj.priorities) {
      const norm = normalizeCheckItem(rp, 90);
      if (!norm) continue;
      const key = safeKeyNorm(norm.text);
      if (seenPriorities.has(key)) continue;
      seenPriorities.add(key);
      allPriorities.push({ text: norm.text, done: false, source: 'rule' });
    }
  }
  if (keepManual) {
    for (const mp of base.priorities) {
      if (mp.source !== 'manual') continue;
      const key = safeKeyNorm(mp.text);
      if (seenPriorities.has(key)) continue;
      seenPriorities.add(key);
      allPriorities.push({ text: mp.text, done: false, source: 'manual' });
    }
  }
  const priorities = allPriorities.slice(0, 3);

  // Timed goals & appointments -> blocks (sorted chronologically, cap <= 12, track overflow)
  const rawBlocks = [];
  const dayAppts = Array.isArray(day.appointments) ? day.appointments : [];
  const rootAppts = Array.isArray(state?.appointments)
    ? state.appointments.filter(a => a && (!todayK || !a.date || a.date === todayK))
    : (todayK && state?.appointments && Array.isArray(state.appointments[todayK]) ? state.appointments[todayK] : []);

  for (const appt of [...dayAppts, ...rootAppts]) {
    if (!appt || typeof appt !== 'object') continue;
    const text = safeStr(appt.title ?? appt.text ?? appt.t ?? '', 90);
    const time = normalizeTime(appt.startTime ?? appt.start ?? appt.time ?? '');
    const end = normalizeTime(appt.endTime ?? appt.end ?? '');
    if (!text && !time) continue;
    rawBlocks.push({ time, end, text, kind: 'appt', done: Boolean(appt.done), source: 'derived' });
  }

  for (const g of goals) {
    if (!g || typeof g !== 'object') continue;
    const rawTime = g.atTime ?? g.start ?? g.time ?? '';
    if (!rawTime) continue;
    const text = safeStr(g.t ?? g.text ?? g.title ?? '', 90);
    if (!text) continue;
    rawBlocks.push({
      time: normalizeTime(rawTime),
      end: normalizeTime(g.endTime ?? g.end ?? ''),
      text,
      kind: 'goal',
      done: Boolean(g.done),
      source: 'derived'
    });
  }

  if (Array.isArray(ruleProj?.blocks)) {
    for (const rb of ruleProj.blocks) {
      const norm = normalizeBlockItem(rb);
      if (!norm) continue;
      rawBlocks.push({ ...norm, done: false, source: 'rule' });
    }
  }
  if (keepManual) {
    for (const mb of base.blocks) {
      if (mb.source !== 'manual') continue;
      rawBlocks.push({ ...mb, done: false, source: 'manual' });
    }
  }

  rawBlocks.sort((a, b) => timeSortValue(a.time) - timeSortValue(b.time));
  const seenBlocks = new Set();
  const allBlocks = [];
  for (const b of rawBlocks) {
    const key = `${b.time}|${safeKeyNorm(b.text)}`;
    if (seenBlocks.has(key)) continue;
    seenBlocks.add(key);
    allBlocks.push(b);
  }
  const blocks = allBlocks.slice(0, MAX_BLOCKS);

  // Recurring rule projections -> habits (cap <= 6, track overflow)
  const goalDoneByRid = new Map();
  const goalDoneByName = new Map();
  for (const g of goals) {
    if (!g || typeof g !== 'object') continue;
    if (g.rid) goalDoneByRid.set(String(g.rid), Boolean(g.done));
    const nameKey = safeKeyNorm(g.t ?? g.text ?? g.title ?? '');
    if (nameKey) goalDoneByName.set(nameKey, Boolean(g.done));
  }

  const liveHabitRules = Array.isArray(state?.habitRules)
    ? state.habitRules.filter(r => r && r.enabled !== false && r.paused !== true && r.archived !== true)
    : [];
  const legacyHabits = Array.isArray(state?.habits)
    ? state.habits.filter(h => h && h.enabled !== false && h.paused !== true && h.archived !== true)
    : [];
  const hasRepeats = Array.isArray(state?.repeats) && state.repeats.length > 0;
  const repeatSources = /** @type {PlanItem[]} */ ([
    ...liveHabitRules,
    ...legacyHabits,
    ...(hasRepeats ? /** @type {PlanItem[]} */ (state.repeats) : []),
    ...goals.filter(g => g && g.rep)
  ]);

  const seenHabits = new Set();
  const allHabits = [];
  for (const r of repeatSources) {
    if (!r || typeof r !== 'object') continue;
    const text = safeStr(r.t ?? r.text ?? r.title ?? r.label ?? '', 70);
    if (!text) continue;
    const key = safeKeyNorm(text);
    if (seenHabits.has(key)) continue;
    seenHabits.add(key);
    const done = (r.id && goalDoneByRid.has(String(r.id)))
      ? goalDoneByRid.get(String(r.id))
      : Boolean(r.done || goalDoneByName.get(key));
    allHabits.push({ text, done, source: (liveHabitRules.length || hasRepeats) ? 'rule' : 'derived' });
  }
  if (Array.isArray(ruleProj?.habits)) {
    for (const rh of ruleProj.habits) {
      const norm = normalizeCheckItem(rh, 70);
      if (!norm) continue;
      const key = safeKeyNorm(norm.text);
      if (seenHabits.has(key)) continue;
      seenHabits.add(key);
      allHabits.push({ text: norm.text, done: false, source: 'rule' });
    }
  }
  if (keepManual) {
    for (const mh of base.habits) {
      if (mh.source !== 'manual') continue;
      const key = safeKeyNorm(mh.text);
      if (seenHabits.has(key)) continue;
      seenHabits.add(key);
      allHabits.push({ text: mh.text, done: false, source: 'manual' });
    }
  }
  const habits = allHabits.slice(0, MAX_HABITS);

  const liveDayNote = safeStr(day.notes ?? day.note ?? day.journal ?? day.brainDump ?? '', 140);

  // BD-35: Never bleed yesterday's completed/manual blocks into an empty or new day.
  return {
    ...base,
    priorities,
    blocks,
    habits,
    ...(liveDayNote ? { notesHint: liveDayNote } : {}),
    overflow: {
      priorities: Math.max(0, allPriorities.length - priorities.length),
      blocks: Math.max(0, allBlocks.length - blocks.length),
      habits: Math.max(0, allHabits.length - habits.length)
    },
    syncedForDate: typeof todayK === 'string' ? safeStr(todayK, 10) : '',
    updatedAt: Date.now()
  };
}

/**
 * @param {Printable} printable
 * @param {Printable} patch
 */
export function applyPrintablePatch(printable, patch) {
  const next = clonePrintable(printable);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return next;

  /** @type {(key:string)=>boolean} */
  const has = key => Object.prototype.hasOwnProperty.call(patch, key) && !UNSAFE_KEYS.has(key);

  if (has('title')) {
    const val = safeStr(patch.title, 80);
    if (val) next.title = val;
  }
  if (has('subtitle')) next.subtitle = safeStr(patch.subtitle, 120);
  if (has('quote')) next.quote = safeStr(patch.quote, 160);
  if (has('notesHint')) next.notesHint = safeStr(patch.notesHint, 140);

  if (has('theme') && PRINT_THEMES.includes(String(patch.theme))) {
    next.theme = String(patch.theme);
  }
  if (has('layout') && PRINT_LAYOUTS.includes(String(patch.layout))) {
    next.layout = String(patch.layout);
  }

  if (has('priorities') && Array.isArray(patch.priorities)) {
    const full = patch.priorities.map(x => normalizeCheckItem(x, 90)).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)));
    next.priorities = full.slice(0, MAX_PRIORITIES);
    next.overflow.priorities = Math.max(0, full.length - MAX_PRIORITIES);
  }
  if (has('blocks') && Array.isArray(patch.blocks)) {
    const full = patch.blocks.map(normalizeBlockItem).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)));
    next.blocks = full.slice(0, MAX_BLOCKS);
    next.overflow.blocks = Math.max(0, full.length - MAX_BLOCKS);
  }
  if (has('habits') && Array.isArray(patch.habits)) {
    const full = patch.habits.map(x => normalizeCheckItem(x, 70)).filter(/** @type {Present} */ (/** @type {Function} */ (Boolean)));
    next.habits = full.slice(0, MAX_HABITS);
    next.overflow.habits = Math.max(0, full.length - MAX_HABITS);
  }

  for (const flag of /** @type {const} */ (['includeWater', 'includeMood', 'includeGratitude', 'includeWeather', 'includeCycle'])) {
    if (has(flag) && typeof patch[flag] === 'boolean') next[flag] = patch[flag];
  }

  next.updatedAt = Date.now();
  return next;
}

function dropletSVG() {
  return '<svg class="a4-drop" viewBox="0 0 24 28" width="18" height="21" aria-hidden="true">'
    + '<path d="M12 2.2C12 2.2 4 11.4 4 17.2a8 8 0 0 0 16 0C20 11.4 12 2.2 12 2.2Z" '
    + 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>';
}

/** @param {number} level */
function moodFaceSVG(level) {
  /** @type {Record<number,string>} */ const mouths = {
    1: 'M8 17.5c1.2-1.8 6.8-1.8 8 0',
    2: 'M8.5 16.5h7',
    3: 'M8.5 15.5c1.2 1.8 5.8 1.8 7 0',
    4: 'M8 14.8c1.5 2.7 6.5 2.7 8 0',
    5: 'M7.6 14.3c1.6 3.5 7.2 3.5 8.8 0Z'
  };
  return `<svg class="a4-mood-ico" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">`
    + `<circle cx="12" cy="12" r="9.2" fill="none" stroke="currentColor" stroke-width="1.45"/>`
    + `<circle cx="9" cy="10" r="1" fill="currentColor"/><circle cx="15" cy="10" r="1" fill="currentColor"/>`
    + `<path d="${mouths[level] || mouths[3]}" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"/>`
    + `</svg>`;
}

/**
 * @param {PlanItem[]} blocks
 * @param {string} layout
 */
function buildScheduleRows(blocks, layout) {
  const clean = Array.isArray(blocks) ? blocks.slice(0, MAX_BLOCKS) : [];
  if (clean.length >= 8) return clean;
  const template = layout === 'study'
    ? DEFAULT_STUDY_HOURS
    : layout === 'wellness'
      ? DEFAULT_WELLNESS_HOURS
      : DEFAULT_DAILY_HOURS;
  const rows = [...clean];
  const usedTimes = new Set(rows.map(r => r.time).filter(Boolean));
  const targetLen = layout === 'minimal' ? 6 : template.length;
  for (const h of template) {
    if (rows.length >= targetLen) break;
    if (usedTimes.has(h)) continue;
    rows.push({ time: h, end: '', text: '', kind: 'blank', done: false });
  }
  rows.sort((a, b) => timeSortValue(a.time) - timeSortValue(b.time));
  return rows.slice(0, MAX_BLOCKS);
}

/**
 * @param {number} count
 * @param {boolean} isAr
 */
function overflowBadgeHtml(count, isAr) {
  const n = Math.floor(Number(count) || 0);
  if (n <= 0) return '';
  const text = isAr ? `+${n} أخرى` : `+${n} more`;
  const aria = isAr
    ? `${n} عناصر إضافية لم تتسع في الصفحة الواحدة`
    : `${n} additional items did not fit on one page`;
  return `<span class="a4-overflow-badge" role="note" aria-label="${esc(aria)}" style="display:inline-block;margin-inline-start:6px;padding:1px 6px;border-radius:999px;font-size:.72em;font-weight:700;background:var(--p-tint);color:var(--p-ink);border:1px solid var(--p-line);vertical-align:middle">${esc(text)}</span>`;
}

/**
 * @param {Printable} printable
 * @param {PrintContext} ctx
 */
export function renderPrintableA4HTML(printable, ctx = {}) {
  const lang = ctx?.lang === 'en' ? 'en' : 'ar';
  const isAr = lang !== 'en';
  const p = clonePrintable(printable, lang);

  // BD-35: If rendering for a different explicit dateKey than the synced snapshot,
  // drop stale derived items so yesterday's completed/scheduled blocks never bleed in.
  const ctxDateKey = typeof ctx?.dateKey === 'string' ? safeStr(ctx.dateKey, 10) : '';
  if (ctxDateKey && p.syncedForDate && p.syncedForDate !== ctxDateKey) {
    p.priorities = p.priorities.filter(item => item.source === 'rule');
    p.blocks = p.blocks.filter(item => item.source === 'rule');
    p.habits = p.habits.filter(item => item.source === 'rule');
    p.overflow = { priorities: 0, blocks: 0, habits: 0 };
  }

  const name = safeStr(ctx?.name || '', 60);
  const dateText = safeStr(ctx?.dateText || '', 80);
  const locationText = safeStr(ctx?.locationText || '', 80);
  const flagHtml = sanitizeFlagHtml(ctx?.flagHtml);
  const weather = ctx?.weather && ctx.weather.current ? ctx.weather : null;
  const cycle = ctx?.cycle && typeof ctx.cycle === 'object' ? ctx.cycle : null;
  const showCycle = Boolean(p.includeCycle === true && cycle);

  const theme = PRINT_THEMES.includes(p.theme) ? p.theme : 'rose';
  const layout = PRINT_LAYOUTS.includes(p.layout) ? p.layout : 'daily';

  let wxBadge = '';
  if (p.includeWeather !== false && weather) {
    const info = describeWeather(weather.current.code, weather.current.isDay, lang);
    const imgUrl = safeImgUrl(info?.img);
    const temp = Math.round(Number(weather.current.temp ?? 0));
    const imgTag = imgUrl ? `<img class="a4-wx-img" src="${esc(imgUrl)}" alt="" />` : '';
    wxBadge = `<span class="a4-wx">${imgTag}<b class="a4-wx-temp">${temp}°</b><span class="a4-wx-lbl">${esc(info?.label || '')}</span></span>`;
  }

  const labels = isAr
    ? {
      priorities: layout === 'study' ? 'أهم 3 أهداف مذاكرة' : 'أهم 3 أولويات اليوم',
      schedule: layout === 'study' ? 'جدول جلسات التركيز' : layout === 'wellness' ? 'إيقاع يومكِ اللطيف' : 'الجدول الزمني',
      habits: 'عادات اليوم',
      water: 'الماء · 8 أكواب',
      mood: 'مزاجي اليوم',
      gratitude: 'امتنان صغير لليوم',
      cycle: 'الدورة والطاقة',
      cycleDay: cycle?.day != null ? `يوم ${esc(cycle.day)}` : '',
      notes: 'مساحة الأفكار والملاحظات',
      moodNames: ['صعب', 'عادي', 'كويس', 'جميل', 'رائع']
    }
    : {
      priorities: layout === 'study' ? 'Top 3 Study Targets' : 'Big 3 Priorities',
      schedule: layout === 'study' ? 'Focus & Study Blocks' : layout === 'wellness' ? 'Gentle Daily Rhythm' : 'Time-Blocking Schedule',
      habits: 'Daily Habits',
      water: 'Water · 8 Cups',
      mood: 'Today’s Mood',
      gratitude: 'Today’s Gratitude',
      cycle: 'Cycle & Energy',
      cycleDay: cycle?.day != null ? `Day ${esc(cycle.day)}` : '',
      notes: 'Brain Dump & Notes',
      moodNames: ['Hard', 'Okay', 'Good', 'Lovely', 'Amazing']
    };

  // Priorities rows (always at least 3 writable lines, up to 5)
  const prioCount = Math.max(3, Math.min(MAX_PRIORITIES, p.priorities.length));
  const prioRows = [];
  for (let i = 0; i < prioCount; i++) {
    const item = p.priorities[i];
    const checkCls = item?.done ? 'a4-check is-done' : 'a4-check';
    const textHtml = item?.text
      ? `<span class="a4-item-txt${item.done ? ' is-done' : ''}">${esc(item.text)}</span>`
      : '<span class="a4-line a4-line-inline"></span>';
    prioRows.push(`<li class="a4-prio-row"><span class="${checkCls}" aria-hidden="true"></span>${textHtml}</li>`);
  }

  // Schedule rows
  const schedRows = buildScheduleRows(p.blocks, layout);
  const compactSched = schedRows.length > 9;
  const schedHtml = schedRows.map((b) => {
    const timeDisp = b.time
      ? (b.end ? `${esc(b.time)}–${esc(b.end)}` : esc(b.time))
      : '··:··';
    const rowCls = b.kind === 'appt' ? 'a4-slot is-appt' : 'a4-slot';
    const textHtml = b.text
      ? `<span class="a4-slot-txt${b.done ? ' is-done' : ''}">${esc(b.text)}</span>`
      : '<span class="a4-line a4-line-inline"></span>';
    return `<div class="${rowCls}"><span class="a4-slot-time">${timeDisp}</span>${textHtml}</div>`;
  }).join('');

  // Habits rows (at least 4 writable lines, up to 6)
  const habitCount = Math.max(4, Math.min(MAX_HABITS, p.habits.length));
  const habitRows = [];
  for (let i = 0; i < habitCount; i++) {
    const item = p.habits[i];
    const circCls = item?.done ? 'a4-circle is-done' : 'a4-circle';
    const textHtml = item?.text
      ? `<span class="a4-item-txt${item.done ? ' is-done' : ''}">${esc(item.text)}</span>`
      : '<span class="a4-line a4-line-inline"></span>';
    habitRows.push(`<li class="a4-habit-row"><span class="${circCls}" aria-hidden="true"></span>${textHtml}</li>`);
  }

  const waterHtml = p.includeWater !== false
    ? `<section class="a4-card a4-water"><h3 class="a4-sec-title">${esc(labels.water)}</h3><div class="a4-drops">${dropletSVG().repeat(8)}</div></section>`
    : '';

  const moodHtml = p.includeMood !== false
    ? `<section class="a4-card a4-mood"><h3 class="a4-sec-title">${esc(labels.mood)}</h3><div class="a4-moods">${[1, 2, 3, 4, 5].map((lv, idx) => `<span class="a4-mood-cell">${moodFaceSVG(lv)}<small>${esc(labels.moodNames[idx])}</small></span>`).join('')}</div></section>`
    : '';

  const gratLines = showCycle ? 2 : 3;
  const gratHtml = p.includeGratitude !== false
    ? `<section class="a4-card a4-gratitude"><h3 class="a4-sec-title">${esc(labels.gratitude)}</h3><div class="a4-lines">${'<div class="a4-line"></div>'.repeat(gratLines)}</div></section>`
    : '';

  const cycleNote = safeStr(cycle?.scheduleAdvice || cycle?.tip || '', 150);
  const cyclePillText = [labels.cycleDay, cycle?.phaseLabel ? esc(cycle.phaseLabel) : ''].filter(Boolean).join(' · ');
  const cycleHtml = showCycle
    ? `<section class="a4-card a4-cycle"><h3 class="a4-sec-title">${esc(labels.cycle)}</h3>${cyclePillText ? `<div class="a4-cycle-meta"><span class="a4-cycle-pill">${cyclePillText}</span></div>` : ''}${cycleNote ? `<p class="a4-cycle-tip">${esc(cycleNote)}</p>` : ''}</section>`
    : '';

  const notesLineCount = layout === 'minimal' ? 4 : (showCycle ? 4 : 5);
  const notesHtml = `<section class="a4-card a4-notes"><h3 class="a4-sec-title">${esc(labels.notes)}</h3>${p.notesHint ? `<p class="a4-hint">${esc(p.notesHint)}</p>` : ''}<div class="a4-lines">${'<div class="a4-line"></div>'.repeat(notesLineCount)}</div></section>`;

  const metaParts = [];
  if (name) metaParts.push(`<span class="a4-meta-chip a4-meta-name">${esc(name)}</span>`);
  if (dateText) metaParts.push(`<span class="a4-meta-chip">${esc(dateText)}</span>`);
  if (locationText || flagHtml) {
    metaParts.push(`<span class="a4-meta-chip a4-meta-loc">${flagHtml}${locationText ? `<span>${esc(locationText)}</span>` : ''}</span>`);
  }

  const headerHtml = `
    <header class="a4-header">
      <div class="a4-head-main">
        <div class="a4-brand-tag">BloomDay ♡</div>
        <h1 class="a4-title">${esc(p.title)}</h1>
        ${p.subtitle ? `<p class="a4-subtitle">${esc(p.subtitle)}</p>` : ''}
      </div>
      <div class="a4-head-side">
        ${wxBadge}
        ${metaParts.length ? `<div class="a4-meta-row">${metaParts.join('')}</div>` : ''}
      </div>
    </header>`;

  const prioritiesCard = `<section class="a4-card a4-priorities"><h3 class="a4-sec-title">${esc(labels.priorities)}${overflowBadgeHtml(p.overflow.priorities, isAr)}</h3><ul class="a4-list">${prioRows.join('')}</ul></section>`;
  const scheduleCard = `<section class="a4-card a4-schedule${compactSched ? ' is-compact' : ''}"><h3 class="a4-sec-title">${esc(labels.schedule)}${overflowBadgeHtml(p.overflow.blocks, isAr)}</h3><div class="a4-slots">${schedHtml}</div></section>`;
  const habitsCard = `<section class="a4-card a4-habits"><h3 class="a4-sec-title">${esc(labels.habits)}${overflowBadgeHtml(p.overflow.habits, isAr)}</h3><ul class="a4-list">${habitRows.join('')}</ul></section>`;

  const bodyHtml = layout === 'minimal'
    ? `<div class="a4-grid a4-minimal-stack">
        ${prioritiesCard}
        ${scheduleCard}
        <div class="a4-mini-pair">${habitsCard}${waterHtml}${moodHtml}</div>
        ${cycleHtml}
        ${gratHtml}
        ${notesHtml}
      </div>`
    : `<div class="a4-grid">
        <div class="a4-col a4-col-a">
          ${prioritiesCard}
          ${scheduleCard}
        </div>
        <div class="a4-col a4-col-b">
          ${habitsCard}
          ${waterHtml}
          ${moodHtml}
          ${cycleHtml}
          ${gratHtml}
          ${notesHtml}
        </div>
      </div>`;

  const footerHtml = `
    <footer class="a4-footer">
      <p class="a4-quote">${p.quote ? `“${esc(p.quote)}”` : ''}</p>
      <span class="a4-page-mark">BloomDay · A4 · 1/1</span>
    </footer>`;

  return `<article class="a4-sheet theme-${theme} layout-${layout}" dir="${isAr ? 'rtl' : 'ltr'}" lang="${lang}">${headerHtml}${bodyHtml}${footerHtml}</article>`;
}

/** Collects inline CSS text from the host document so hidden iframe printing is styled synchronously. */
function collectPrintStyles() {
  const chunks = [
    '@page{size:A4 portrait;margin:8mm}',
    'html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.a4-sheet,.a4-v10-sheet{width:194mm;max-width:194mm;max-height:279mm;margin:0 auto;box-sizing:border-box;page-break-inside:avoid;break-inside:avoid;overflow:hidden}'
  ];
  try {
    for (const sheet of Array.from(document.styleSheets || [])) {
      try {
        for (const rule of Array.from(sheet.cssRules || [])) chunks.push(rule.cssText);
      } catch { /* ignore cross-origin stylesheet restrictions */ }
    }
  } catch { /* ignore */ }
  return chunks.join('\n').replace(/<\/style/gi, '<\\/style');
}

/** @param {string} a4Html @param {string} safeLang @param {string} safeDir @param {string} safeTitle */
function printViaHiddenIframe(a4Html, safeLang, safeDir, safeTitle) {
  /** @type {HTMLIFrameElement | null} */
  let iframe = null;
  try {
    iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.setAttribute('title', safeTitle);
    iframe.setAttribute('sandbox', 'allow-modals allow-same-origin');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(iframe);
    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!win || !doc || typeof win.print !== 'function') {
      iframe.remove();
      return false;
    }
    const baseHref = typeof window.location?.href === 'string' && /^https?:\/\//i.test(window.location.href)
      ? `<base href="${esc(window.location.href)}">`
      : '';
    doc.open();
    doc.write(`<!doctype html><html lang="${safeLang}" dir="${safeDir}"><head><meta charset="utf-8"><title>${esc(safeTitle)}</title>${baseHref}<style>${collectPrintStyles()}</style></head><body>${String(a4Html || '')}</body></html>`);
    doc.close();

    let removed = false;
    /** @type {number|null} */ let timer = null;
    const cleanup = () => {
      if (removed) return;
      removed = true;
      if (timer) { clearTimeout(timer); timer = null; }
      try { win.removeEventListener?.('afterprint', cleanup); } catch { /* ignore */ }
      try { iframe?.remove(); } catch { /* ignore */ }
      try { window.focus?.(); } catch { /* ignore */ }
    };
    try { win.addEventListener?.('afterprint', cleanup); } catch { /* ignore */ }
    timer = setTimeout(cleanup, 30000);
    win.focus?.();
    win.print();
    try { window.focus?.(); } catch { /* ignore */ }
    return true;
  } catch (err) {
    console.warn('[BloomDay Print] Hidden iframe print failed, falling back:', err);
    try { iframe?.remove(); } catch { /* ignore */ }
    return false;
  }
}

/** @param {string} a4Html */
export function triggerSinglePagePrint(a4Html, { lang = 'ar', dir = 'rtl', title = 'BloomDay Daily Planner' } = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  const safeDir = dir === 'ltr' ? 'ltr' : 'rtl';
  const safeLang = lang === 'en' ? 'en' : 'ar';
  const safeTitle = safeStr(title, 100) || 'BloomDay Daily Planner';

  if (printViaHiddenIframe(a4Html, safeLang, safeDir, safeTitle)) {
    return true;
  }

  if (typeof window.print !== 'function') {
    return false;
  }

  let area = document.getElementById('bloomPrintArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'bloomPrintArea';
    document.body.appendChild(area);
  }
  area.setAttribute('dir', safeDir);
  area.setAttribute('lang', safeLang);
  area.innerHTML = String(a4Html || '');

  const prevTitle = document.title;
  document.title = safeTitle;
  document.body.dataset.printing = '1';

  let cleaned = false;
  /** @type {number|null} */ let fallbackTimer = null;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    window.removeEventListener('afterprint', cleanup);
    document.title = prevTitle;
    delete document.body.dataset.printing;
    if (area) area.innerHTML = '';
  };

  window.addEventListener('afterprint', cleanup);
  fallbackTimer = setTimeout(cleanup, 30000);

  try {
    window.print();
    return true;
  } catch (err) {
    console.error('[BloomDay Print] Fallback window.print failed:', err);
    cleanup();
    return false;
  }
}
