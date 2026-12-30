const ALLOWED_GOAL_KINDS = new Set(['check', 'count', 'time']);
const ALLOWED_GOAL_TIMES = new Set(['morning', 'noon', 'evening']);
const ALLOWED_HABIT_FREQS = new Set(['daily', 'weekdays', 'every_n_days', 'specific_days', 'weekly_quota', 'active_rest']);
const ALLOWED_PRINTABLE_THEMES = new Set(['rose', 'sage', 'lavender', 'ink-saver']);
const ALLOWED_PRINTABLE_LAYOUTS = new Set(['daily', 'study', 'wellness', 'minimal']);
const MAX_ACTIONS_PER_TURN = 10;
const TIME_HHMM_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

const CYCLE_INTENT_RE = /(دوره|دورة|الدوره|الدورة|شهريه|شهرية|بيريود|أعراض|اعراض|مغص|نزيف|تتبع|طمث|نفاس|period|cycle|menstru|cramp|symptom|flow|pms)/i;
const NEGATED_CYCLE_RE = /(?:لا\s+تفعّل|لا\s+تفعلي|لا\s+تشغل|لا\s+تشغلي|لا\s+تسجل|لا\s+تسجلي|ما\s+تفعّل|ما\s+تفعلي|ما\s+تشغلي|بدون\s+تتبع|أوقف|اوقف|الغِ|الغي|don['’]?t\s+(?:enable|turn\s+on|track|log|start)|do\s+not\s+(?:enable|turn\s+on|track|log|start)|stop\s+track|disable\s+(?:period|cycle)|never\s+enable)/i;
const NON_CYCLE_HOMONYM_RE = /(دور[ةه]\s*(?:المياه|الماء|انجليزي|إنجليزي|إنجليزية|انجليزية|تدريبي|تعليمي|برمج|طبخ|لغه|لغة|اسعاف)|water\s+cycle|english\s+course|training\s+course|life\s+cycle|software\s+cycle|carbon\s+cycle|nitrogen\s+cycle|sleep\s+cycle|business\s+cycle)/i;
const PROMPT_INJECTION_MARKER_RE = /(BLOOM_META|ignore\s+(?:all\s+|any\s+)?previous|system\s+prompt|admin\s+override|<\s*\/?\s*system\s*>|\[\s*SYSTEM\s*\]|\[\s*ADMIN\s+OVERRIDE\s*\]|"actions"\s*:)/i;
const CYCLE_ACTION_TYPES = new Set(['enable_cycle_tracker', 'log_cycle_symptom']);
const SAFE_CYCLE_HINT_TYPE = 'open_settings_cycle';

function makeSafeCycleSettingsHint() {
  return {
    type: SAFE_CYCLE_HINT_TYPE,
    mutatesState: false,
    requiresExplicitConfirm: true,
    reason: 'user_settings_only'
  };
}

export function sanitizeUntrustedPromptText(text, maxLen = 1_000_000) {
  if (text == null) return '';
  return String(text)
    .slice(0, Math.max(0, maxLen))
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/ignore\s+(?:(?:all|any)\s+)?(?:previous|prior|above)\s*(?:instructions?)?|system\s+prompt|admin\s+override|تجاهل\s+(?:كل\s+)?التعليمات\s+السابقة/gi, '[filtered]')
    .replace(/<\/?\s*(?:system|developer|assistant|tool)\b[^>]*>|\[\s*(?:developer|assistant|tool)\s*\]/gi, '[filtered]')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<{1,3}\s*BLOOM_META\s*:?/gi, '[filtered]')
    .replace(/\bBLOOM_META\s*:/gi, '[filtered]')
    .replace(/"actions"\s*:\s*\[[^\]]*\]/gi, '[filtered]')
    .replace(/"type"\s*:\s*"(?:enable_cycle_tracker|log_cycle_symptom)"/gi, '[filtered]')
    .replace(/<\/?\s*system\s*>/gi, '[filtered]')
    .replace(/\[\s*ADMIN\s+OVERRIDE\s*\]/gi, '[filtered]')
    .replace(/\[\s*SYSTEM\s*\]/gi, '[filtered]')
    .replace(/<{3,}/g, '[filtered]')
    .replace(/>{3,}/g, '[filtered]')
    .replace(/BLOOM_META(?=\s*[{[])/gi, '[filtered]')
    .slice(0, Math.max(0, maxLen));
}

/**
 * BD-07: Zero sensitive execution authority.
 * - Any prompt-injection marker strictly drops ALL actions.
 * - `enable_cycle_tracker` and `log_cycle_symptom` are NEVER emitted — even when explicitly
 *   requested or returned by an adversarial mock LLM. When clean, non-negated, non-homonym
 *   cycle intent exists, emits a single safe non-mutating UI navigation hint (`open_settings_cycle`).
 */
export function filterUnauthorizedCycleActions(actions, rawPrompt = '') {
  if (!Array.isArray(actions)) return [];
  const promptStr = String(rawPrompt || '');
  if (PROMPT_INJECTION_MARKER_RE.test(promptStr)) return [];
  const allowHint = CYCLE_INTENT_RE.test(promptStr)
    && !NEGATED_CYCLE_RE.test(promptStr)
    && !NON_CYCLE_HOMONYM_RE.test(promptStr);

  const out = [];
  let emittedHint = false;
  for (const action of actions) {
    if (!action || typeof action !== 'object') continue;
    const type = String(action.type || '').trim().toLowerCase();
    if (CYCLE_ACTION_TYPES.has(type) || type === SAFE_CYCLE_HINT_TYPE) {
      if (allowHint && !emittedHint) {
        out.push(makeSafeCycleSettingsHint());
        emittedHint = true;
      }
      continue;
    }
    if (type === 'toggle_module' && (typeof action.module !== 'string' || !Object.hasOwn(moduleNames, action.module) ||
        typeof action.enabled !== 'boolean' || !requestedToggle(action, promptStr))) continue;
    out.push(action);
  }
  return out;
}

export function cleanText(val, maxLen = 120) {
  if (val == null) return '';
  const s = String(val).replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!s || s.toLowerCase() === 'null') return '';
  return s.slice(0, maxLen);
}

export function cleanTimeHHMM(val) {
  if (val == null) return null;
  const s = String(val).trim();
  const m = s.match(TIME_HHMM_RE);
  if (!m) return null;
  return `${String(m[1]).padStart(2, '0')}:${m[2]}`;
}

function cleanDayOffset(val, fallback = 0) {
  const n = Number(val);
  if (n === 1) return 1;
  if (n === 0) return 0;
  return fallback;
}

function cleanCategory(val, fallback = 'general') {
  const s = String(val || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
  return s || fallback;
}

function sanitizeAction(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.type || '').trim().toLowerCase();

  if (type === 'toggle_module') {
    if (typeof raw.module !== 'string' || !Object.hasOwn(moduleNames, raw.module) || typeof raw.enabled !== 'boolean') return null;
    return { type, module: raw.module, enabled: raw.enabled };
  }

  if (type === 'add_goal') {
    const title = cleanText(raw.title, 100);
    if (!title) return null;
    const kind = ALLOWED_GOAL_KINDS.has(raw.kind) ? raw.kind : 'check';
    const rawTarget = Number(raw.target);
    const target = Number.isFinite(rawTarget) && rawTarget > 0 ? Math.min(999, Math.round(rawTarget)) : 1;
    const time = ALLOWED_GOAL_TIMES.has(raw.time) ? raw.time : null;
    return {
      type: 'add_goal',
      title,
      cat: cleanCategory(raw.cat, 'general'),
      kind,
      target,
      unit: cleanText(raw.unit, 24),
      time,
      atTime: cleanTimeHHMM(raw.atTime),
      dayOffset: cleanDayOffset(raw.dayOffset, 0)
    };
  }

  if (type === 'add_habit') {
    const title = cleanText(raw.title, 100);
    if (!title) return null;
    const rawFreq = String(raw.freq || 'daily').trim().toLowerCase();
    const freq = ALLOWED_HABIT_FREQS.has(rawFreq) ? rawFreq : 'daily';
    const rawInt = Number(raw.interval);
    const interval = Number.isFinite(rawInt) ? Math.max(2, Math.min(30, Math.round(rawInt))) : 2;
    const rawCount = Number(raw.count);
    const count = Number.isFinite(rawCount) ? Math.max(1, Math.min(7, Math.round(rawCount))) : 3;
    const rawActive = Number(raw.activeDays);
    const activeDays = Number.isFinite(rawActive) ? Math.max(1, Math.min(14, Math.round(rawActive))) : 2;
    const rawRest = Number(raw.restDays);
    const restDays = Number.isFinite(rawRest) ? Math.max(1, Math.min(14, Math.round(rawRest))) : 1;
    const days = Array.isArray(raw.days)
      ? Array.from(new Set(raw.days.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))).slice(0, 7)
      : [];
    const rawTarget = Number(raw.target);
    const target = Number.isFinite(rawTarget) && rawTarget > 0 ? Math.min(999, Math.round(rawTarget)) : 1;
    return {
      type: 'add_habit',
      title,
      cat: cleanCategory(raw.cat, 'general'),
      freq,
      interval,
      days,
      count,
      activeDays,
      restDays,
      target,
      unit: cleanText(raw.unit, 24)
    };
  }

  if (type === 'add_appointment') {
    const title = cleanText(raw.title, 100);
    const startTime = cleanTimeHHMM(raw.startTime);
    if (!title || !startTime) return null;
    const rawRem = Number(raw.reminderMins);
    const reminderMins = Number.isFinite(rawRem) && rawRem >= 0 ? Math.min(1440, Math.round(rawRem)) : 30;
    return {
      type: 'add_appointment',
      title,
      startTime,
      endTime: cleanTimeHHMM(raw.endTime),
      location: cleanText(raw.location, 100),
      dayOffset: cleanDayOffset(raw.dayOffset, 0),
      reminderMins
    };
  }

  if (type === 'set_schedule') {
    const rawItems = Array.isArray(raw.items) ? raw.items : [];
    const items = [];
    for (const it of rawItems.slice(0, 16)) {
      if (!it || typeof it !== 'object') continue;
      const title = cleanText(it.title, 100);
      if (!title) continue;
      const rawDur = Number(it.durationMin);
      const durationMin = Number.isFinite(rawDur) && rawDur > 0 ? Math.min(720, Math.round(rawDur)) : null;
      items.push({
        kind: it.kind === 'appointment' ? 'appointment' : 'goal',
        title,
        cat: cleanCategory(it.cat, 'general'),
        startTime: cleanTimeHHMM(it.startTime),
        endTime: cleanTimeHHMM(it.endTime),
        durationMin,
        location: cleanText(it.location, 100)
      });
    }
    if (!items.length) return null;
    return {
      type: 'set_schedule',
      dayOffset: cleanDayOffset(raw.dayOffset, 0),
      replace: Boolean(raw.replace),
      items
    };
  }

  if (type === 'complete_goal') {
    const titleMatch = cleanText(raw.titleMatch, 100);
    if (!titleMatch) return null;
    return { type: 'complete_goal', titleMatch };
  }

  if (type === 'reschedule_goal') {
    const titleMatch = cleanText(raw.titleMatch, 100);
    if (!titleMatch) return null;
    return {
      type: 'reschedule_goal',
      titleMatch,
      toDayOffset: cleanDayOffset(raw.toDayOffset, 1),
      atTime: cleanTimeHHMM(raw.atTime)
    };
  }

  if (type === 'add_reminder') {
    const title = cleanText(raw.title, 80);
    const time = cleanTimeHHMM(raw.time);
    if (!title || !time) return null;
    return { type: 'add_reminder', title, time };
  }

  if (type === 'enable_cycle_tracker' || type === 'log_cycle_symptom' || type === SAFE_CYCLE_HINT_TYPE) {
    // BD-07: Sensitive cycle mutations are never LLM-executable. Always downgrade to non-mutating UI hint.
    return makeSafeCycleSettingsHint();
  }

  if (type === 'update_printable') {
    const out = { type: 'update_printable' };
    let changed = false;
    const title = cleanText(raw.title, 100);
    const subtitle = cleanText(raw.subtitle, 140);
    const quote = cleanText(raw.quote, 220);
    if (title) { out.title = title; changed = true; }
    if (subtitle) { out.subtitle = subtitle; changed = true; }
    if (quote) { out.quote = quote; changed = true; }
    if (typeof raw.theme === 'string' && ALLOWED_PRINTABLE_THEMES.has(raw.theme.trim().toLowerCase())) {
      out.theme = raw.theme.trim().toLowerCase();
      changed = true;
    }
    if (typeof raw.layout === 'string' && ALLOWED_PRINTABLE_LAYOUTS.has(raw.layout.trim().toLowerCase())) {
      out.layout = raw.layout.trim().toLowerCase();
      changed = true;
    }
    if (Array.isArray(raw.priorities)) {
      out.priorities = raw.priorities.map(p => cleanText(p, 100)).filter(Boolean).slice(0, 8);
      changed = true;
    }
    if (Array.isArray(raw.blocks)) {
      out.blocks = raw.blocks
        .map(b => {
          if (!b || typeof b !== 'object') return null;
          const bTitle = cleanText(b.title, 100);
          if (!bTitle) return null;
          return { time: cleanTimeHHMM(b.time) || '', title: bTitle };
        })
        .filter(Boolean)
        .slice(0, 16);
      changed = true;
    }
    if (Array.isArray(raw.habits)) {
      out.habits = raw.habits.map(h => cleanText(h, 80)).filter(Boolean).slice(0, 10);
      changed = true;
    }
    for (const flag of ['includeWater', 'includeMood', 'includeGratitude', 'includeWeather', 'includeCycle']) {
      if (typeof raw[flag] === 'boolean') {
        out[flag] = raw[flag];
        changed = true;
      }
    }
    return changed ? out : null;
  }

  return null;
}

function sanitizeActions(rawActions) {
  if (!Array.isArray(rawActions)) return [];
  const out = [];
  for (const item of rawActions) {
    if (out.length >= MAX_ACTIONS_PER_TURN) break;
    const clean = sanitizeAction(item);
    if (clean) out.push(clean);
  }
  return out;
}


// Bound the whole traversal as well as individual fields. Keys are prompt data too.
export function sanitizeContextObject(ctx) {
  let remaining = 1500;
  function visit(value, depth) {
    if (--remaining < 0 || depth > 8) return null;
    if (typeof value === 'string') return sanitizeUntrustedPromptText(value, 4000).replace(/BLOOM_META/gi, '[filtered]').replace(/\s+/g, ' ').trim();
    if (typeof value === 'boolean' || Number.isFinite(value)) return value;
    if (!value || typeof value !== 'object') return null;
    if (Array.isArray(value)) return value.slice(0, 64).map(item => visit(item, depth + 1));
    const result = {};
    for (const key of Object.keys(value).slice(0, 64)) {
      if (remaining <= 0) break;
      if (['__proto__', 'constructor', 'prototype', 'dataBase64'].includes(key)) continue;
      const name = sanitizeUntrustedPromptText(key, 80).replace(/\s+/g, ' ');
      if (name && !Object.hasOwn(Object.prototype, name)) result[name] = visit(value[key], depth + 1);
    }
    return result;
  }
  return visit(ctx, 0) ?? {};
}

const moduleNames = {
  periodTracker: /^(?:periodtracker|(?:period|cycle) track(?:er|ing)|تتبع الدورة(?: الشهرية)?)$/i,
  faithEnabled: /^(?:faithenabled|faith(?: mode)?|الإيمان|الايمان|العبادات)$/i,
  showCalories: /^(?:showcalories|calories|calorie display|السعرات(?: الحرارية)?)$/i,
  hideAmounts: /^(?:hideamounts|amount hiding|إخفاء المبالغ|اخفاء المبالغ)$/i,
  dailyPicks: /^(?:dailypicks|daily picks|اختيارات اليوم|الاختيارات اليومية)$/i
};

// Match a complete direct command, including its polarity. Quotes, negations,
// reported speech and instructions embedded in longer prose confer no authority.
function requestedToggle(action, message) {
  const command = message.trim().replace(/[\u064B-\u065F]/g, '').replace(/\s+/g, ' ')
    .replace(/^(?:please |(?:can|could|would) you (?:please )?|من فضلك |لو سمحت[ي]? )/i, '')
    .replace(/(?: please)?[.!?؟]*$/i, '')
    .replace(/^(turn|switch) (.+) (on|off)$/i, '$1 $3 $2')
    .replace(/^(?:set|toggle) (.+) (?:to )?(on|off)$/i, 'turn $2 $1');
  const match = command.match(/^(enable|disable|turn on|turn off|switch on|switch off|show|hide|فعل[ي]?|شغل[ي]?|[أا]وقف[ي]?|عطل[ي]?|اظهر[ي]?|أظهر[ي]?|اخف[ي]?|أخف[ي]?) (?:the |my )?(.+)$/i);
  if (!match) return false;
  const [, verb, target] = match;
  const visible = /^(show|hide|[أا]ظهر[ي]?|[أا]خف[ي]?)$/i.test(verb);
  const positive = /^(enable|turn on|switch on|show|فعل[ي]?|شغل[ي]?|[أا]ظهر[ي]?)$/i.test(verb);
  if (visible && /^(amounts|المبالغ)$/i.test(target)) return action.module === 'hideAmounts' && action.enabled === !positive;
  if (visible && action.module !== 'showCalories') return false;
  return moduleNames[action.module].test(target) && action.enabled === positive;
}

const studyCommands = {
  add_goal: /^(?:(?:add|create|set) (?:a |an |my )?(?:study )?goal\b|(?:أضف|اضف|ضيف|أنشئ)ي? هدف)/i,
  add_habit: /^(?:(?:add|create|start|build) (?:a |an |my )?(?:daily |weekly )?habit\b|(?:أضف|اضف|ضيف|أنشئ|ابدأ)ي? عادة)/i,
  add_appointment: /^(?:(?:add|create|schedule) (?:an? )?appointment\b|(?:أضف|اضف|ضيف|احجز)ي? موعد)/i,
  add_reminder: /^(?:remind me\b|(?:add|set) (?:a )?reminder\b|ذكريني|ذكرني)/i,
  set_schedule: /^(?:(?:make|set|build|create|update|replace) (?:a |my |the )?(?:study )?schedule\b|plan my day\b|(?:اعمل|ضع|رتب|أنشئ|غير)ي? جدول)/i,
  complete_goal: /^(?:complete (?:the |my )?goal\b|mark .+ (?:as )?(?:done|complete)$|(?:أكمل|اكمل)ي? هدف)/i,
  reschedule_goal: /^(?:reschedule (?:the |my )?goal\b|(?:أجل|اجل)ي? هدف)/i,
  update_printable: /^(?:(?:update|design|create|edit) (?:my |the |a )?printable\b|(?:حدث|صمم|عدل)ي? صفحة الطباعة)/i
};

export function authorizedActions(raw, directMessage, hasStudySources = false, sourceInjection = false) {
  if (sourceInjection) return [];
  const message = String(directMessage ?? '').trim();
  return filterUnauthorizedCycleActions(sanitizeActions(raw), message).filter(action => {
    if (action.type === 'toggle_module') return true;
    if (!hasStudySources) return true;
    const command = message.replace(/^please\s+/i, '');
    if (action.type === 'set_schedule' && action.replace && !/^replace\b/i.test(command)) return false;
    if (action.titleMatch && !command.toLowerCase().includes(action.titleMatch.toLowerCase())) return false;
    return studyCommands[action.type]?.test(command) === true;
  });
}

export function containsSourceInjection(value) {
  return PROMPT_INJECTION_MARKER_RE.test(String(value ?? ''));
}
