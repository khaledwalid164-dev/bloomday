// @ts-check
/**
 * Canonical rule -> occurrence -> event habit engine for BloomDay.
 * Covers BD-09..14, BD-16, BD-19, BD-33, BD-34, BD-37, and Light Day support.
 * Pure ESM, zero side effects, browser & Node.js safe (no top-level window/document).
 */

/**
 * @typedef {'daily'|'every_n_days'|'weekdays'|'weekly_quota'|'monthly_quota'|'cycle_on_rest'|'last_day_of_month'|'date_range'|'once'} RecurrenceType
 */

/**
 * @typedef {Object} RecurrenceSpec
 * @property {RecurrenceType} type
 * @property {number} [interval] Interval in days for every_n_days (>= 1).
 * @property {number[]|string[]} [days] Allowed weekdays 0..6 (Sun=0..Sat=6) or names.
 * @property {number} [count] Target quota count for weekly_quota or monthly_quota.
 * @property {number} [onDays] Active days per cycle for cycle_on_rest (e.g. 2).
 * @property {number} [restDays] Rest days per cycle for cycle_on_rest (e.g. 1).
 * @property {string} [anchorDate] ISO date YYYY-MM-DD anchoring intervals/cycles.
 * @property {string} [startDate] Inclusive start YYYY-MM-DD.
 * @property {string} [endDate] Inclusive end YYYY-MM-DD.
 * @property {string[]} [exceptions] Excluded YYYY-MM-DD dates.
 * @property {string[]} [restDates] Declared rest YYYY-MM-DD dates.
 * @property {number} [weekStart] Optional override 0..6 (Sun=0..Sat=6).
 * @property {boolean} [flexible] Whether quota days are flexible within period.
 */

/**
 * @typedef {Object} LightTargetSpec
 * @property {number} target
 * @property {string} [unit]
 * @property {string} [label]
 * @property {string} [kind]
 */

/**
 * @typedef {Object} HabitRuleVersion
 * @property {string} effectiveFrom
 * @property {number} rev
 * @property {number} [updatedAt]
 * @property {Record<string, any>} patch
 */

/**
 * @typedef {Object} HabitRule
 * @property {string} id
 * @property {string} [title]
 * @property {string} [t]
 * @property {string} [cat]
 * @property {'check'|'count'|'time'|'limit'} [kind]
 * @property {number} [target]
 * @property {string} [unit]
 * @property {string} [period]
 * @property {string} [reminderTime]
 * @property {string} [tz]
 * @property {string} [startDate]
 * @property {string} [endDate]
 * @property {string} [stoppedFrom]
 * @property {string[]} [exceptions]
 * @property {string[]} [restDays]
 * @property {number} [weekStart]
 * @property {number} [rev]
 * @property {RecurrenceSpec} [recurrence]
 * @property {LightTargetSpec|number} [lightTarget]
 * @property {LightTargetSpec|number} [lightDayTarget]
 * @property {HabitRuleVersion[]} [versions]
 * @property {Record<string, Record<string, any>>} [overrides]
 */

/**
 * @typedef {Object} Tombstone
 * @property {string} id
 * @property {string} ruleId
 * @property {'stop_series'|'skip_date'|'move_source'|'resume_series'} type
 * @property {string} effectiveDate
 * @property {string} [stoppedFrom]
 * @property {string} [period]
 * @property {string} [targetDate]
 * @property {string} [targetOccurrenceId]
 * @property {number} rev
 * @property {number} [updatedAt]
 * @property {string} [deviceId]
 */

/**
 * @typedef {Object} HabitOccurrence
 * @property {string} [t]
 * @property {string} id
 * @property {string} ruleId
 * @property {string} localPeriod
 * @property {string} dueDate
 * @property {string} [sourceDate]
 * @property {string} [title]
 * @property {string} [cat]
 * @property {'check'|'count'|'time'|'limit'} kind
 * @property {number} target
 * @property {number} count
 * @property {string} unit
 * @property {boolean} done
 * @property {string} status
 * @property {string} [reminderTime]
 * @property {boolean} [isExtraSession]
 * @property {boolean} [movedFrom]
 * @property {boolean} [flexible]
 * @property {number} rev
 * @property {LightTargetSpec|null} [lightTarget]
 */

/**
 * @typedef {Object} HabitEvent
 * @property {string} id
 * @property {string} [opId]
 * @property {string} occurrenceId
 * @property {string} [ruleId]
 * @property {string} [dueDate]
 * @property {string} [period]
 * @property {'increment'|'decrement'|'set'|'complete'|'uncomplete'|'adjust'|'snooze'|'undo'} type
 * @property {number} [value]
 * @property {number} [delta]
 * @property {number} [before]
 * @property {number} [after]
 * @property {number} [target]
 * @property {string} [unit]
 * @property {number} [rev]
 * @property {boolean} [doneBefore]
 * @property {boolean} [doneAfter]
 * @property {boolean} [clamped]
 * @property {string} [reversesEventId]
 * @property {string} [targetDate]
 * @property {string} [sourceDate]
 * @property {string} [mode]
 * @property {string} [tz]
 * @property {number} [appliedAt]
 * @property {string} [deviceId]
 */

/**
 * @typedef {Object} HabitEngineState
 * @property {Record<string, HabitOccurrence>} occurrences
 * @property {HabitEvent[]} events
 * @property {string[]} undoneEventIds
 * @property {Tombstone[]} [tombstones]
 */

const DAY_NAME_MAP = /** @type {Record<string, number>} */ ({
  sun: 0, sunday: 0, 'الأحد': 0, 'الاحد': 0, 'احد': 0,
  mon: 1, monday: 1, 'الاثنين': 1, 'الإثنين': 1, 'اثنين': 1,
  tue: 2, tuesday: 2, 'الثلاثاء': 2, 'ثلاثاء': 2,
  wed: 3, wednesday: 3, 'الأربعاء': 3, 'الاربعاء': 3, 'اربعاء': 3,
  thu: 4, thursday: 4, 'الخميس': 4, 'خميس': 4,
  fri: 5, friday: 5, 'الجمعة': 5, 'الجمعه': 5, 'جمعة': 5, 'جمعه': 5,
  sat: 6, saturday: 6, 'السبت': 6, 'سبت': 6
});

/** @param {number} n */
const pad2 = (n) => String(Math.trunc(n)).padStart(2, '0');

/** @param {number} n */
export function roundQty(n) {
  return Math.round(n * 1000) / 1000;
}

/**
 * Parse a decimal quantity safely using parseFloat (never truncates 1.5 / 0.5).
 * @param {unknown} v
 * @param {number} [fallback=0]
 * @returns {number}
 */
export function toFloat(v, fallback = 0) {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? roundQty(n) : fallback;
}

/**
 * Check whether a year is a Gregorian leap year.
 * @param {number} year
 * @returns {boolean}
 */
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Number of days in a 1-indexed month (1..12) for a given year.
 * @param {number} year
 * @param {number} month
 * @returns {number}
 */
export function daysInMonthUTC(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) return 0;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Validate strict YYYY-MM-DD calendar date string (rejects Feb 29 on non-leap years, etc.).
 * @param {unknown} dateStr
 * @returns {dateStr is string}
 */
export function isValidDateStr(dateStr) {
  if (typeof dateStr !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return false;
  return d <= daysInMonthUTC(y, mo);
}

/**
 * Convert YYYY-MM-DD to UTC midnight epoch ms.
 * @param {string} dateStr
 * @returns {number}
 */
function dateToUtcMs(dateStr) {
  const parts = dateStr.split('-');
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return Date.UTC(y, m - 1, d);
}

/**
 * Shift a YYYY-MM-DD string by deltaDays using UTC calendar arithmetic (DST-proof).
 * @param {string} dateStr
 * @param {number} deltaDays
 * @returns {string}
 */
export function addDaysUTC(dateStr, deltaDays) {
  if (!isValidDateStr(dateStr)) throw new RangeError(`Invalid date string: ${String(dateStr)}`);
  const delta = Number(deltaDays);
  if (!Number.isFinite(delta)) throw new RangeError(`Invalid deltaDays: ${String(deltaDays)}`);
  const dt = new Date(dateToUtcMs(dateStr) + Math.trunc(delta) * 86400000);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Whole calendar day difference (a - b).
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function diffDaysUTC(a, b) {
  if (!isValidDateStr(a) || !isValidDateStr(b)) {
    throw new RangeError(`Invalid date string(s): ${String(a)}, ${String(b)}`);
  }
  return Math.round((dateToUtcMs(a) - dateToUtcMs(b)) / 86400000);
}

/**
 * Day of week for YYYY-MM-DD (0=Sunday .. 6=Saturday).
 * @param {string} dateStr
 * @returns {number}
 */
export function dowOfDate(dateStr) {
  if (!isValidDateStr(dateStr)) throw new RangeError(`Invalid date string: ${String(dateStr)}`);
  return new Date(dateToUtcMs(dateStr)).getUTCDay();
}

/**
 * Normalize configurable weekStart (0..6, Sun=0..Sat=6). Defaults to 0 (Sunday) — never hardcoded Saturday.
 * @param {number|undefined|null} weekStart
 * @returns {number}
 */
export function normalizeWeekStart(weekStart) {
  if (weekStart === undefined || weekStart === null || weekStart === /** @type {any} */ ('')) return 0;
  const n = Number(weekStart);
  if (!Number.isFinite(n)) return 0;
  return ((Math.trunc(n) % 7) + 7) % 7;
}

/**
 * Return start YYYY-MM-DD of the week containing dateStr using configurable weekStart (0..6).
 * @param {string} dateStr
 * @param {number} [weekStart=0]
 * @returns {string}
 */
export function getWeekStart(dateStr, weekStart = 0) {
  const ws = normalizeWeekStart(weekStart);
  const dow = dowOfDate(dateStr);
  const offset = (dow - ws + 7) % 7;
  return addDaysUTC(dateStr, -offset);
}

/**
 * Return all 7 YYYY-MM-DD dates in the week containing dateStr.
 * @param {string} dateStr
 * @param {number} [weekStart=0]
 * @returns {string[]}
 */
export function getWeekDates(dateStr, weekStart = 0) {
  const start = getWeekStart(dateStr, weekStart);
  const out = /** @type {string[]} */ ([]);
  for (let i = 0; i < 7; i++) out.push(addDaysUTC(start, i));
  return out;
}

/**
 * Extract local calendar date, clock parts, and UTC offset minutes in any IANA timezone
 * (supports Africa/Cairo, Europe/London, Asia/Kathmandu +05:45, Pacific/Kiritimati/Apia IDL, etc.).
 * @param {Date|number|string} instant
 * @param {string} [tz='UTC']
 * @returns {{ y: number, m: number, d: number, h: number, mi: number, s: number, dateStr: string, dow: number, offsetMinutes: number, tz: string }}
 */
export function getLocalDateParts(instant, tz = 'UTC') {
  const dt = instant instanceof Date ? instant : new Date(instant);
  if (Number.isNaN(dt.getTime())) throw new RangeError(`Invalid instant: ${String(instant)}`);
  let activeTz = typeof tz === 'string' && tz.trim() ? tz.trim() : 'UTC';
  /** @type {Intl.DateTimeFormat|null} */
  let fmt = null;
  try {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: activeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
  } catch {
    activeTz = 'UTC';
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
  }
  /** @type {Record<string, string>} */
  const map = {};
  for (const part of fmt.formatToParts(dt)) {
    if (part.type !== 'literal') map[part.type] = part.value;
  }
  const y = Number(map.year);
  const m = Number(map.month);
  const d = Number(map.day);
  const h = Number(map.hour) % 24;
  const mi = Number(map.minute);
  const s = Number(map.second);
  const dateStr = `${y}-${pad2(m)}-${pad2(d)}`;
  const asUtcMs = Date.UTC(y, m - 1, d, h, mi, s);
  const offsetMinutes = Math.round((asUtcMs - dt.getTime()) / 60000);
  return { y, m, d, h, mi, s, dateStr, dow: dowOfDate(dateStr), offsetMinutes, tz: activeTz };
}

/**
 * Convert an instant to YYYY-MM-DD in the given IANA timezone.
 * @param {Date|number|string} instant
 * @param {string} [tz='UTC']
 * @returns {string}
 */
export function localDateInTz(instant, tz = 'UTC') {
  return getLocalDateParts(instant, tz).dateStr;
}

/**
 * Detect whether a local date in the given IANA timezone contains a DST offset shift.
 * @param {string} dateStr
 * @param {string} tz
 * @returns {boolean}
 */
export function isDstTransitionDate(dateStr, tz) {
  if (!isValidDateStr(dateStr)) return false;
  const startUtc = dateToUtcMs(dateStr);
  // Sample across 36h window centered around the date to cover extreme positive/negative UTC offsets
  const offStart = getLocalDateParts(startUtc - 14 * 3600000, tz).offsetMinutes;
  let prevOffset = offStart;
  for (let hr = -13; hr <= 36; hr++) {
    const cur = startUtc + hr * 3600000;
    const parts = getLocalDateParts(cur, tz);
    if (parts.dateStr === dateStr && parts.offsetMinutes !== prevOffset) {
      const prevParts = getLocalDateParts(cur - 3600000, tz);
      if (prevParts.dateStr === dateStr) return true;
    }
    prevOffset = parts.offsetMinutes;
  }
  return false;
}

/**
 * @param {string|undefined|null} period
 * @returns {string}
 */
export function normalizePeriod(period) {
  const raw = String(period ?? 'day').trim().toLowerCase();
  return raw || 'day';
}

/**
 * @param {string} part
 * @returns {string}
 */
function encodeKeyPart(part) {
  return encodeURIComponent(String(part ?? '').trim());
}

/**
 * Deterministic canonical occurrence ID from (ruleId, localPeriod, dueDate).
 * Guarantees identical ID across offline devices without collisions.
 * @param {string} ruleId
 * @param {string} localPeriod
 * @param {string} dueDate
 * @returns {string}
 */
export function occurrenceId(ruleId, localPeriod, dueDate) {
  if (!ruleId || typeof ruleId !== 'string') {
    throw new TypeError('ruleId must be a non-empty string');
  }
  if (!isValidDateStr(dueDate)) {
    throw new RangeError(`Invalid dueDate: ${String(dueDate)}`);
  }
  return `${encodeKeyPart(ruleId)}::${encodeKeyPart(normalizePeriod(localPeriod))}::${dueDate}`;
}

/**
 * Return a rule's stored Light Day target without mutating the original habit or target.
 * @param {HabitRule|HabitOccurrence|null|undefined} habit
 * @returns {{ hasLightTarget: boolean, target: number, unit: string, label: string, kind: string, isFallback: boolean }}
 */
export function getLightDayTarget(habit) {
  if (!habit || typeof habit !== 'object') {
    return { hasLightTarget: false, target: 1, unit: '', label: '', kind: 'check', isFallback: true };
  }
  const origTarget = toFloat(habit.target, 1);
  const origUnit = String(habit.unit ?? '');
  const origKind = String(habit.kind ?? 'check');
  const origLabel = String(habit.t ?? habit.title ?? '');
  const rawLight = 'lightDayTarget' in habit && habit.lightDayTarget !== undefined
    ? habit.lightDayTarget
    : ('lightTarget' in habit ? habit.lightTarget : undefined);

  if (typeof rawLight === 'number' && Number.isFinite(rawLight) && rawLight >= 0) {
    return {
      hasLightTarget: true,
      target: roundQty(rawLight),
      unit: origUnit,
      label: origLabel,
      kind: origKind,
      isFallback: false
    };
  }
  if (rawLight && typeof rawLight === 'object' && Number.isFinite(parseFloat(String(rawLight.target)))) {
    return {
      hasLightTarget: true,
      target: Math.max(0, toFloat(rawLight.target, origTarget)),
      unit: String(rawLight.unit ?? origUnit),
      label: String(rawLight.label ?? origLabel),
      kind: String(rawLight.kind ?? origKind),
      isFallback: false
    };
  }
  return {
    hasLightTarget: false,
    target: origTarget,
    unit: origUnit,
    label: origLabel,
    kind: origKind,
    isFallback: true
  };
}

/**
 * Merge two tombstone lists deterministically before generating occurrences (BD-12).
 * Stops win over stale missing entries across offline devices unless superseded by a
 * higher-rev `resume_series` tombstone for the same ruleId.
 * @param {Tombstone[]|undefined|null} listA
 * @param {Tombstone[]|undefined|null} listB
 * @returns {Tombstone[]}
 */
export function mergeTombstones(listA, listB) {
  /** @type {Map<string, Tombstone>} */
  const byKey = new Map();
  const combined = [...(Array.isArray(listA) ? listA : []), ...(Array.isArray(listB) ? listB : [])];

  for (const t of combined) {
    if (!t || !t.ruleId || !t.type) continue;
    const effDate = t.effectiveDate || t.stoppedFrom || '';
    if (!isValidDateStr(effDate)) continue;
    const key = t.type === 'stop_series' || t.type === 'resume_series'
      ? `${t.ruleId}::series::${t.type}::${effDate}`
      : `${t.ruleId}::${t.type}::${effDate}::${normalizePeriod(t.period)}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...t, effectiveDate: effDate });
      continue;
    }
    const prevRev = Number(prev.rev ?? 0);
    const curRev = Number(t.rev ?? 0);
    const prevAt = Number(prev.updatedAt ?? 0);
    const curAt = Number(t.updatedAt ?? 0);
    const curId = JSON.stringify([t.id, t.targetOccurrenceId]);
    const prevId = JSON.stringify([prev.id, prev.targetOccurrenceId]);
    if (curRev > prevRev || (curRev === prevRev && (curAt > prevAt || (curAt === prevAt && curId > prevId)))) {
      byKey.set(key, { ...t, effectiveDate: effDate });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.ruleId !== b.ruleId) return a.ruleId.localeCompare(b.ruleId);
    if (a.effectiveDate !== b.effectiveDate) return a.effectiveDate.localeCompare(b.effectiveDate);
    return Number(a.rev ?? 0) - Number(b.rev ?? 0);
  });
}

/**
 * Resolve the effective rule snapshot on dateStr using versioned effective dates
 * and single-date overrides (BD-11). Returns null if stopped or outside lifetime.
 * @param {HabitRule} rule
 * @param {string} dateStr
 * @param {Tombstone[]} [tombstones=[]]
 * @returns {HabitRule|null}
 */
export function resolveRuleVersion(rule, dateStr, tombstones = []) {
  if (!rule || !rule.id || !isValidDateStr(dateStr)) return null;

  // Check tombstones BEFORE generating/resolving occurrences (BD-12)
  let stoppedRev = -1;
  let resumedRev = -1;
  /** @type {string|null} */
  let earliestStop = rule.stoppedFrom && isValidDateStr(rule.stoppedFrom) ? rule.stoppedFrom : null;
  if (earliestStop) stoppedRev = Number(rule.rev ?? 0);

  let skippedByTombstone = false;
  for (const tb of tombstones) {
    if (!tb || tb.ruleId !== rule.id) continue;
    const eff = tb.effectiveDate || tb.stoppedFrom || '';
    if (!isValidDateStr(eff)) continue;
    const tbRev = Number(tb.rev ?? 0);
    if (tb.type === 'stop_series' && eff <= dateStr) {
      if (tbRev >= stoppedRev) {
        stoppedRev = tbRev;
        earliestStop = earliestStop && earliestStop < eff ? earliestStop : eff;
      }
    } else if (tb.type === 'resume_series' && eff <= dateStr) {
      if (tbRev > resumedRev) resumedRev = tbRev;
    } else if ((tb.type === 'skip_date' || tb.type === 'move_source') && eff === dateStr) {
      skippedByTombstone = true;
    }
  }

  if (earliestStop && earliestStop <= dateStr && stoppedRev >= resumedRev) {
    return null;
  }
  if (skippedByTombstone) return null;

  /** @type {HabitRule} */
  let resolved = {
    ...rule,
    recurrence: rule.recurrence ? { ...rule.recurrence } : { type: 'daily' }
  };

  if (Array.isArray(rule.versions) && rule.versions.length > 0) {
    const sorted = [...rule.versions]
      .filter(v => v && isValidDateStr(v.effectiveFrom))
      .sort((a, b) => {
        if (a.effectiveFrom !== b.effectiveFrom) return a.effectiveFrom.localeCompare(b.effectiveFrom);
        return Number(a.rev ?? 0) - Number(b.rev ?? 0);
      });
    for (const v of sorted) {
      if (v.effectiveFrom <= dateStr && v.patch && typeof v.patch === 'object') {
        const { recurrence: patchRec, ...restPatch } = v.patch;
        resolved = {
          ...resolved,
          ...restPatch,
          rev: Math.max(Number(resolved.rev ?? 0), Number(v.rev ?? 0)),
          recurrence: patchRec ? { ...(resolved.recurrence || { type: 'daily' }), ...patchRec } : resolved.recurrence
        };
      }
    }
  }

  if (rule.overrides && rule.overrides[dateStr]) {
    const ov = rule.overrides[dateStr];
    if (ov.deleted === true) return null;
    const { recurrence: ovRec, ...restOv } = ov;
    resolved = {
      ...resolved,
      ...restOv,
      recurrence: ovRec ? { ...(resolved.recurrence || { type: 'daily' }), ...ovRec } : resolved.recurrence
    };
  }

  return resolved;
}

/**
 * Normalize weekday specifications (0..6 or string names) into a Set<number>.
 * @param {Array<number|string>|undefined} days
 * @returns {Set<number>}
 */
function normalizeWeekdays(days) {
  /** @type {Set<number>} */
  const out = new Set();
  if (!Array.isArray(days)) return out;
  for (const item of days) {
    if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 6) {
      out.add(item);
    } else if (typeof item === 'string') {
      const k = item.trim().toLowerCase();
      if (k in DAY_NAME_MAP) {
        out.add(/** @type {number} */ (DAY_NAME_MAP[k]));
      } else if (/^[0-6]$/.test(k)) {
        out.add(Number(k));
      }
    }
  }
  return out;
}

/**
 * Evaluate whether a rule is due on dateStr across all BD-16 recurrence types.
 * Handles leap years, DST/timezone overrides, exceptions, rest days, and quotas.
 * @param {HabitRule} rule
 * @param {string} dateStr
 * @param {{
 *   tombstones?: Tombstone[],
 *   restDays?: string[],
 *   events?: HabitEvent[],
 *   weekStart?: number,
 *   tz?: string,
 *   instant?: Date|number|string,
 *   isLightDay?: boolean
 * }} [options={}]
 * @returns {{
 *   due: boolean,
 *   reason: string,
 *   dateStr: string,
 *   period: string,
 *   flexible: boolean,
 *   isRestDay: boolean,
 *   effectiveRule: HabitRule|null,
 *   lightTarget: ReturnType<typeof getLightDayTarget>|null,
 *   quota: { kind: 'weekly'|'monthly', target: number, periodKey: string, loggedCount: number, remaining: number }|null
 * }}
 */
export function isRuleDueOnDate(rule, dateStr, options = {}) {
  const effectiveTz = options.tz || rule?.tz || 'UTC';
  const targetDate = options.instant !== undefined ? localDateInTz(options.instant, effectiveTz) : dateStr;
  const basePeriod = normalizePeriod(rule?.period);
  const emptyRes = (/** @type {string} */ reason, isRestDay = false) => ({
    due: false,
    reason,
    dateStr: targetDate,
    period: basePeriod,
    flexible: false,
    isRestDay,
    effectiveRule: null,
    lightTarget: null,
    quota: null
  });

  if (!isValidDateStr(targetDate)) return emptyRes('invalid_date');
  const effRule = resolveRuleVersion(rule, targetDate, options.tombstones || []);
  if (!effRule) return emptyRes('stopped_or_skipped');

  const rec = effRule.recurrence || { type: 'daily' };
  const startDate = rec.startDate || effRule.startDate || null;
  const endDate = rec.endDate || effRule.endDate || null;

  if (startDate && isValidDateStr(startDate) && targetDate < startDate) {
    return emptyRes('before_start');
  }
  if (endDate && isValidDateStr(endDate) && targetDate > endDate) {
    return emptyRes('after_end');
  }

  const exceptions = new Set([
    ...(Array.isArray(effRule.exceptions) ? effRule.exceptions : []),
    ...(Array.isArray(rec.exceptions) ? rec.exceptions : [])
  ]);
  if (exceptions.has(targetDate)) return emptyRes('exception_date');

  const declaredRest = new Set([
    ...(Array.isArray(options.restDays) ? options.restDays : []),
    ...(Array.isArray(effRule.restDays) ? effRule.restDays : []),
    ...(Array.isArray(rec.restDates) ? rec.restDates : [])
  ]);
  if (declaredRest.has(targetDate)) return emptyRes('rest_day', true);

  const ws = normalizeWeekStart(options.weekStart ?? rec.weekStart ?? effRule.weekStart ?? 0);
  const period = normalizePeriod(effRule.period);
  const lightTarget = options.isLightDay ? getLightDayTarget(effRule) : null;
  const anchor = (rec.anchorDate && isValidDateStr(rec.anchorDate))
    ? rec.anchorDate
    : (startDate && isValidDateStr(startDate) ? startDate : targetDate);

  const type = rec.type || 'daily';
  /** @type {{ kind: 'weekly'|'monthly', target: number, periodKey: string, loggedCount: number, remaining: number }|null} */
  let quota = null;
  let due = false;
  let reason = 'not_scheduled';
  let flexible = false;

  if (type === 'daily' || type === 'date_range') {
    due = true;
    reason = type;
  } else if (type === 'once') {
    due = targetDate === anchor;
    reason = due ? 'once' : 'not_once_date';
  } else if (type === 'every_n_days') {
    const interval = Math.max(1, Math.trunc(Number(rec.interval ?? 1)));
    const delta = diffDaysUTC(targetDate, anchor);
    due = delta >= 0 && delta % interval === 0;
    reason = due ? `every_${interval}_days` : 'interval_off_day';
  } else if (type === 'weekdays') {
    const allowed = normalizeWeekdays(rec.days);
    due = allowed.has(dowOfDate(targetDate));
    reason = due ? 'weekday_match' : 'weekday_off';
  } else if (type === 'cycle_on_rest') {
    const onDays = Math.max(1, Math.trunc(Number(rec.onDays ?? 1)));
    const restCount = Math.max(0, Math.trunc(Number(rec.restDays ?? 0)));
    const cycleLen = onDays + restCount;
    const delta = diffDaysUTC(targetDate, anchor);
    if (delta >= 0) {
      const pos = delta % cycleLen;
      due = pos < onDays;
      reason = due ? 'cycle_on' : 'cycle_rest';
      if (!due) return { due: false, reason, dateStr: targetDate, period, flexible: false, isRestDay: true, effectiveRule: effRule, lightTarget, quota: null };
    } else {
      reason = 'before_anchor';
    }
  } else if (type === 'last_day_of_month') {
    const parts = targetDate.split('-');
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    due = d === daysInMonthUTC(y, m);
    reason = due ? 'last_day_of_month' : 'not_last_day';
  } else if (type === 'weekly_quota') {
    const qTarget = Math.max(1, Math.trunc(Number(rec.count ?? 1)));
    const wkStart = getWeekStart(targetDate, ws);
    const wkDates = new Set(getWeekDates(targetDate, ws));
    const loggedDates = countCompletedDatesForRule(effRule.id, wkDates, options.events || []);
    const remaining = Math.max(0, qTarget - loggedDates.size);
    flexible = rec.flexible !== false;
    due = true; // Flexible quota can be completed on any non-rest day of the week
    reason = remaining > 0 || loggedDates.has(targetDate) ? 'weekly_quota' : 'weekly_quota_met';
    quota = { kind: 'weekly', target: qTarget, periodKey: wkStart, loggedCount: loggedDates.size, remaining };
  } else if (type === 'monthly_quota') {
    const qTarget = Math.max(1, Math.trunc(Number(rec.count ?? 1)));
    const monthKey = targetDate.slice(0, 7);
    const loggedDates = countCompletedDatesForRulePrefix(effRule.id, monthKey, options.events || []);
    const remaining = Math.max(0, qTarget - loggedDates.size);
    flexible = rec.flexible !== false;
    due = true;
    reason = remaining > 0 || loggedDates.has(targetDate) ? 'monthly_quota' : 'monthly_quota_met';
    quota = { kind: 'monthly', target: qTarget, periodKey: monthKey, loggedCount: loggedDates.size, remaining };
  }

  return {
    due,
    reason,
    dateStr: targetDate,
    period,
    flexible,
    isRestDay: false,
    effectiveRule: effRule,
    lightTarget,
    quota
  };
}

/**
 * Expand a rule across an inclusive [fromDate, toDate] window.
 * @param {HabitRule} rule
 * @param {string} fromDate
 * @param {string} toDate
 * @param {Parameters<typeof isRuleDueOnDate>[2]} [options={}]
 * @returns {Array<{ dateStr: string, due: boolean, period: string, occurrenceId: string, reason: string, isRestDay: boolean }>}
 */
export function expandRuleDates(rule, fromDate, toDate, options = {}) {
  if (!isValidDateStr(fromDate) || !isValidDateStr(toDate) || fromDate > toDate) return [];
  const totalDays = diffDaysUTC(toDate, fromDate);
  /** @type {Array<{ dateStr: string, due: boolean, period: string, occurrenceId: string, reason: string, isRestDay: boolean }>} */
  const out = [];
  for (let i = 0; i <= totalDays; i++) {
    const d = addDaysUTC(fromDate, i);
    const evalRes = isRuleDueOnDate(rule, d, options);
    if (evalRes.due) {
      out.push({
        dateStr: d,
        due: true,
        period: evalRes.period,
        occurrenceId: occurrenceId(rule.id, evalRes.period, d),
        reason: evalRes.reason,
        isRestDay: evalRes.isRestDay
      });
    }
  }
  return out;
}

/**
 * @param {string} ruleId
 * @param {Set<string>} dateSet
 * @param {HabitEvent[]} events
 * @returns {Set<string>}
 */
function countCompletedDatesForRule(ruleId, dateSet, events) {
  /** @type {Set<string>} */
  const undone = new Set(events.filter(e => e.type === 'undo' && e.reversesEventId).map(e => String(e.reversesEventId)));
  /** @type {Map<string, boolean>} */
  const doneByDate = new Map();
  for (const e of events) {
    if (!e || e.type === 'undo' || undone.has(e.id)) continue;
    const d = e.dueDate || '';
    if (e.ruleId === ruleId && dateSet.has(d)) {
      if (e.doneAfter === true || e.type === 'complete') doneByDate.set(d, true);
      else if (e.doneAfter === false || e.type === 'uncomplete') doneByDate.set(d, false);
      else if (Number(e.after ?? 0) > 0) doneByDate.set(d, true);
    }
  }
  /** @type {Set<string>} */
  const out = new Set();
  for (const [d, ok] of doneByDate.entries()) if (ok) out.add(d);
  return out;
}

/**
 * @param {string} ruleId
 * @param {string} monthPrefix
 * @param {HabitEvent[]} events
 * @returns {Set<string>}
 */
function countCompletedDatesForRulePrefix(ruleId, monthPrefix, events) {
  /** @type {Set<string>} */
  const undone = new Set(events.filter(e => e.type === 'undo' && e.reversesEventId).map(e => String(e.reversesEventId)));
  /** @type {Map<string, boolean>} */
  const doneByDate = new Map();
  for (const e of events) {
    if (!e || e.type === 'undo' || undone.has(e.id)) continue;
    const d = e.dueDate || '';
    if (e.ruleId === ruleId && d.startsWith(monthPrefix)) {
      if (e.doneAfter === true || e.type === 'complete') doneByDate.set(d, true);
      else if (e.doneAfter === false || e.type === 'uncomplete') doneByDate.set(d, false);
      else if (Number(e.after ?? 0) > 0) doneByDate.set(d, true);
    }
  }
  /** @type {Set<string>} */
  const out = new Set();
  for (const [d, ok] of doneByDate.entries()) if (ok) out.add(d);
  return out;
}

/**
 * Snooze an occurrence to targetDate WITHOUT duplicating tomorrow's recurring occurrence (BD-09).
 * Supports mode: 'move' (merges with existing target occurrence when conflict exists)
 * and 'extra_session' (explicit deterministic extra occurrence keyed by sourceDate).
 * @param {HabitRule} rule
 * @param {Partial<HabitOccurrence> & { dueDate: string, localPeriod?: string, id?: string, count?: number, target?: number, rev?: number }} occurrence
 * @param {string} targetDate
 * @param {'move'|'extra_session'} [mode='move']
 * @param {{
 *   existingOccurrences?: HabitOccurrence[],
 *   tombstones?: Tombstone[],
 *   restDays?: string[],
 *   weekStart?: number,
 *   mergeProgress?: boolean,
 *   rev?: number,
 *   updatedAt?: number,
 *   deviceId?: string
 * }} [context={}]
 */
export function snoozeOccurrence(rule, occurrence, targetDate, mode = 'move', context = {}) {
  if (!rule || !rule.id) throw new TypeError('rule with id is required');
  if (!occurrence || !isValidDateStr(occurrence.dueDate)) {
    throw new RangeError('occurrence with valid dueDate is required');
  }
  if (!isValidDateStr(targetDate)) {
    throw new RangeError(`Invalid targetDate: ${String(targetDate)}`);
  }
  const sourceDate = occurrence.dueDate;
  const period = normalizePeriod(occurrence.localPeriod || rule.period);
  const srcId = occurrence.id || occurrenceId(rule.id, period, sourceDate);
  const rev = Number(context.rev ?? (Number(occurrence.rev ?? 0) + 1));
  const updatedAt = Number(context.updatedAt ?? Date.now());
  const existing = Array.isArray(context.existingOccurrences) ? context.existingOccurrences : [];

  if (targetDate === sourceDate && mode === 'move') {
    return {
      ok: true,
      idempotent: true,
      duplicated: false,
      conflict: false,
      action: 'noop_same_date',
      sourceDate,
      targetDate,
      occurrenceId: srcId,
      options: [],
      tombstones: /** @type {Tombstone[]} */ ([]),
      occurrences: existing
    };
  }

  const baseTargetId = occurrenceId(rule.id, period, targetDate);
  const extraPeriod = `${period}:extra:${sourceDate}`;
  const extraTargetId = occurrenceId(rule.id, extraPeriod, targetDate);
  const tombstones = context.tombstones || [];

  // Idempotency guard: if source was already moved to this targetDate, return cleanly with zero duplicate
  const previous = mergeTombstones(tombstones, []).find(tb =>
    tb.ruleId === rule.id && tb.type === 'move_source' && tb.effectiveDate === sourceDate &&
    normalizePeriod(tb.period) === period);
  const alreadyMoved = previous?.targetDate === targetDate && previous.targetOccurrenceId === baseTargetId;

  if (mode === 'extra_session') {
    const alreadyExtra = existing.find(o => o.id === extraTargetId);
    if (alreadyExtra) {
      return {
        ok: true,
        idempotent: true,
        duplicated: false,
        conflict: false,
        action: 'extra_session_already_exists',
        sourceDate,
        targetDate,
        occurrenceId: extraTargetId,
        options: [],
        tombstones: /** @type {Tombstone[]} */ ([]),
        occurrences: [...existing]
      };
    }
    /** @type {HabitOccurrence} */
    const extraOcc = {
      id: extraTargetId,
      ruleId: rule.id,
      localPeriod: extraPeriod,
      dueDate: targetDate,
      sourceDate,
      title: occurrence.title || rule.title || rule.t || '',
      cat: rule.cat || 'general',
      kind: /** @type {any} */ (occurrence.kind || rule.kind || 'check'),
      target: toFloat(occurrence.target ?? rule.target, 1),
      count: toFloat(occurrence.count, 0),
      unit: String(occurrence.unit ?? rule.unit ?? ''),
      done: false,
      status: 'planned',
      reminderTime: rule.reminderTime,
      isExtraSession: true,
      movedFrom: true,
      rev,
      lightTarget: null
    };
    /** @type {Tombstone} */
    const moveTb = {
      id: `mv:${rule.id}:${sourceDate}:${targetDate}:extra`,
      ruleId: rule.id,
      type: 'move_source',
      effectiveDate: sourceDate,
      period,
      targetDate,
      targetOccurrenceId: extraTargetId,
      rev,
      updatedAt,
      deviceId: context.deviceId
    };
    return {
      ok: true,
      idempotent: false,
      duplicated: false,
      conflict: false,
      action: 'extra_session_created',
      sourceDate,
      targetDate,
      occurrenceId: extraTargetId,
      options: [],
      tombstones: [moveTb],
      occurrences: [...existing.filter(o => o.id !== srcId), extraOcc]
    };
  }

  // mode === 'move' — match canonical id OR any existing non-extra occurrence for same (ruleId, targetDate)
  const existingTarget = existing.find(o => o.id === baseTargetId)
    || existing.find(o => !o.isExtraSession && o.ruleId === rule.id && o.dueDate === targetDate);
  const dueOnTarget = isRuleDueOnDate(rule, targetDate, {
    tombstones,
    restDays: context.restDays,
    weekStart: context.weekStart
  });
  const conflict = Boolean(existingTarget || dueOnTarget.due);
  const mergeProgress = context.mergeProgress !== false;

  /** @type {Tombstone} */
  const moveTombstone = {
    id: `mv:${rule.id}:${period}:${sourceDate}`,
    ruleId: rule.id,
    type: 'move_source',
    effectiveDate: sourceDate,
    period,
    targetDate,
    targetOccurrenceId: baseTargetId,
    rev: Math.max(rev, Number(previous?.rev ?? 0) + 1),
    updatedAt,
    deviceId: context.deviceId
  };

  if (alreadyMoved && existingTarget) {
    /** @type {Map<string, HabitOccurrence>} */
    const dedupExisting = new Map();
    for (const item of existing) {
      if (item.id === srcId) continue;
      if (!item.isExtraSession && item.ruleId === rule.id && item.dueDate === targetDate) continue;
      dedupExisting.set(item.id, item);
    }
    dedupExisting.set(baseTargetId, { ...existingTarget, id: baseTargetId });
    return {
      ok: true,
      idempotent: true,
      duplicated: false,
      conflict,
      action: 'already_moved',
      sourceDate,
      targetDate,
      occurrenceId: baseTargetId,
      options: conflict ? ['merge_progress', 'extra_session'] : [],
      tombstones: [previous],
      occurrences: Array.from(dedupExisting.values())
    };
  }

  const carryCount = Math.max(0, toFloat(occurrence.count, 0));
  const baseTarget = Math.max(0.001, toFloat(existingTarget?.target ?? dueOnTarget.effectiveRule?.target ?? occurrence.target ?? rule.target, 1));
  const mergedCount = existingTarget
    ? roundQty(mergeProgress ? Math.max(toFloat(existingTarget.count, 0), carryCount) : toFloat(existingTarget.count, 0))
    : carryCount;

  /** @type {HabitOccurrence} */
  const targetOcc = {
    id: baseTargetId,
    ruleId: rule.id,
    localPeriod: period,
    dueDate: targetDate,
    sourceDate: conflict ? undefined : sourceDate,
    title: existingTarget?.title || dueOnTarget.effectiveRule?.title || dueOnTarget.effectiveRule?.t || rule.title || rule.t || '',
    cat: rule.cat || 'general',
    kind: /** @type {any} */ (existingTarget?.kind || dueOnTarget.effectiveRule?.kind || rule.kind || 'check'),
    target: baseTarget,
    count: mergedCount,
    unit: String(existingTarget?.unit || dueOnTarget.effectiveRule?.unit || rule.unit || ''),
    done: Boolean(existingTarget?.done || (mergedCount >= baseTarget && baseTarget > 0)),
    status: (existingTarget?.done || (mergedCount >= baseTarget && baseTarget > 0)) ? 'logged' : (mergedCount > 0 ? 'logged' : 'planned'),
    reminderTime: existingTarget?.reminderTime || dueOnTarget.effectiveRule?.reminderTime || rule.reminderTime,
    movedFrom: !conflict,
    isExtraSession: false,
    rev,
    lightTarget: null
  };

  // Deduplicate strictly by occurrenceId and ensure exactly 1 non-extra occurrence for (ruleId, targetDate)
  /** @type {Map<string, HabitOccurrence>} */
  const byId = new Map();
  for (const item of existing) {
    if (item.id === srcId) continue;
    if (!item.isExtraSession && item.ruleId === rule.id && item.dueDate === targetDate) continue;
    if (item.id === previous?.targetOccurrenceId && item.movedFrom &&
        item.sourceDate === sourceDate && !item.isExtraSession && !item.done && !item.count) continue;
    byId.set(item.id, item);
  }
  byId.set(baseTargetId, targetOcc);

  return {
    ok: true,
    idempotent: alreadyMoved,
    duplicated: false,
    conflict,
    action: conflict ? 'merged_with_existing' : 'moved',
    sourceDate,
    targetDate,
    occurrenceId: baseTargetId,
    options: conflict ? ['merge_progress', 'extra_session'] : [],
    tombstones: [moveTombstone],
    occurrences: Array.from(byId.values())
  };
}

/**
 * Edit or stop a habit series with explicit scope (BD-11 & BD-12).
 * Pure function — never mutates the input rule or historical events.
 * @param {HabitRule} rule
 * @param {'today_only'|'from_date'|'stop_series'} scope
 * @param {string} effectiveDate
 * @param {Record<string, any>} [patch={}]
 * @param {{ rev?: number, updatedAt?: number, deviceId?: string }} [options={}]
 * @returns {{
 *   rule: HabitRule,
 *   scope: 'today_only'|'from_date'|'stop_series',
 *   effectiveDate: string,
 *   rev: number,
 *   tombstone: Tombstone|null,
 *   override: Record<string, any>|null
 * }}
 */
export function editHabitSeries(rule, scope, effectiveDate, patch = {}, options = {}) {
  if (!rule || !rule.id) throw new TypeError('rule with id is required');
  if (!isValidDateStr(effectiveDate)) throw new RangeError(`Invalid effectiveDate: ${String(effectiveDate)}`);
  const nextRev = Number(options.rev ?? (Number(rule.rev ?? 0) + 1));
  const updatedAt = Number(options.updatedAt ?? Date.now());

  if (scope === 'today_only') {
    const nextOverrides = { ...(rule.overrides || {}) };
    const mergedOverride = { ...(nextOverrides[effectiveDate] || {}), ...patch };
    nextOverrides[effectiveDate] = mergedOverride;
    /** @type {Tombstone|null} */
    const tb = patch.deleted === true
      ? {
          id: `skip:${rule.id}:${effectiveDate}:${nextRev}`,
          ruleId: rule.id,
          type: 'skip_date',
          effectiveDate,
          period: normalizePeriod(rule.period),
          rev: nextRev,
          updatedAt,
          deviceId: options.deviceId
        }
      : null;
    return {
      rule: { ...rule, rev: nextRev, overrides: nextOverrides },
      scope,
      effectiveDate,
      rev: nextRev,
      tombstone: tb,
      override: mergedOverride
    };
  }

  if (scope === 'from_date') {
    const versions = Array.isArray(rule.versions) ? [...rule.versions] : [];
    const safePatch = { ...patch };
    // Preserve unit/reminderTime/title/target when not explicitly cleared
    versions.push({
      effectiveFrom: effectiveDate,
      rev: nextRev,
      updatedAt,
      patch: safePatch
    });
    return {
      rule: { ...rule, rev: nextRev, versions },
      scope,
      effectiveDate,
      rev: nextRev,
      tombstone: null,
      override: null
    };
  }

  if (scope === 'stop_series') {
    /** @type {Tombstone} */
    const stopTb = {
      id: `stop:${rule.id}:${effectiveDate}:${nextRev}`,
      ruleId: rule.id,
      type: 'stop_series',
      effectiveDate,
      stoppedFrom: effectiveDate,
      rev: nextRev,
      updatedAt,
      deviceId: options.deviceId
    };
    const nextStoppedFrom = rule.stoppedFrom && rule.stoppedFrom < effectiveDate ? rule.stoppedFrom : effectiveDate;
    return {
      rule: { ...rule, rev: nextRev, stoppedFrom: nextStoppedFrom },
      scope,
      effectiveDate,
      rev: nextRev,
      tombstone: stopTb,
      override: null
    };
  }

  throw new RangeError(`Unsupported edit scope: ${String(scope)}`);
}

/**
 * Dynamically project active rules onto dateStr while preserving manual goals & appointments (BD-10).
 * Always merges tombstones before generating occurrences so stopped series never resurrect (BD-12).
 * @param {HabitRule[]} rules
 * @param {HabitEvent[] | undefined} events
 * @param {Tombstone[] | undefined} tombstones
 * @param {string} dateStr
 * @param {string} [tz='UTC']
 * @param {{
 *   restDays?: string[],
 *   weekStart?: number,
 *   isLightDay?: boolean,
 *   existingGoals?: Array<Record<string, any>>,
 *   appointments?: Array<Record<string, any>>
 * }} [options={}]
 */
export function projectDayOccurrences(rules, events = [], tombstones = [], dateStr, tz = 'UTC', options = {}) {
  if (!isValidDateStr(dateStr)) throw new RangeError(`Invalid dateStr: ${String(dateStr)}`);
  const mergedTombstones = mergeTombstones(
    tombstones,
    rules.flatMap(r => r && r.stoppedFrom && isValidDateStr(r.stoppedFrom)
      ? [{
          id: `stop-inline:${r.id}:${r.stoppedFrom}`,
          ruleId: r.id,
          type: /** @type {const} */ ('stop_series'),
          effectiveDate: r.stoppedFrom,
          stoppedFrom: r.stoppedFrom,
          rev: Number(r.rev ?? 0)
        }]
      : [])
  );

  /** @type {Map<string, HabitOccurrence>} */
  const occMap = new Map();
  /** @type {Map<string, HabitRule>} */
  const ruleById = new Map();

  for (const r of Array.isArray(rules) ? rules : []) {
    if (!r || !r.id) continue;
    ruleById.set(r.id, r);
    const evalRes = isRuleDueOnDate(r, dateStr, {
      tombstones: mergedTombstones,
      restDays: options.restDays,
      events,
      weekStart: options.weekStart,
      tz,
      isLightDay: options.isLightDay
    });
    if (!evalRes.due || !evalRes.effectiveRule) continue;
    const eff = evalRes.effectiveRule;
    const id = occurrenceId(r.id, evalRes.period, dateStr);
    occMap.set(id, {
      id,
      ruleId: r.id,
      localPeriod: evalRes.period,
      dueDate: dateStr,
      title: eff.title || eff.t || '',
      cat: eff.cat || 'general',
      kind: eff.kind || 'check',
      target: toFloat(eff.target, 1),
      count: 0,
      unit: String(eff.unit ?? ''),
      done: false,
      status: 'planned',
      reminderTime: eff.reminderTime,
      flexible: evalRes.flexible,
      rev: Number(eff.rev ?? 0),
      lightTarget: evalRes.lightTarget
    });
  }

  // A second move (A -> B -> C) supersedes the inbound occurrence on B.
  const movedAway = new Set(mergedTombstones
    .filter(tb => tb.type === 'move_source' && tb.effectiveDate === dateStr)
    .map(tb => occurrenceId(tb.ruleId, normalizePeriod(tb.period), dateStr)));
  const hasNonExtraRuleOnDate = (/** @type {string} */ rId) => {
    for (const o of occMap.values()) {
      if (!o.isExtraSession && o.ruleId === rId && o.dueDate === dateStr) return true;
    }
    return false;
  };
  // Include occurrences moved TO dateStr by move_source tombstones (never duplicating existing base occurrence!)
  for (const tb of mergedTombstones) {
    if (tb.type === 'move_source' && tb.targetDate === dateStr && tb.targetOccurrenceId) {
      const isExtra = tb.targetOccurrenceId.includes(':extra:');
      if (movedAway.has(tb.targetOccurrenceId) || occMap.has(tb.targetOccurrenceId)) continue;
      if (!isExtra && hasNonExtraRuleOnDate(tb.ruleId)) continue;
      const r = ruleById.get(tb.ruleId);
      if (!r) continue;
      const eff = resolveRuleVersion(r, dateStr, mergedTombstones.filter(x => x.id !== tb.id)) || r;
      occMap.set(tb.targetOccurrenceId, {
        id: tb.targetOccurrenceId,
        ruleId: r.id,
        localPeriod: isExtra ? `${normalizePeriod(tb.period)}:extra:${tb.effectiveDate}` : normalizePeriod(tb.period),
        dueDate: dateStr,
        sourceDate: tb.effectiveDate,
        title: eff.title || eff.t || '',
        cat: eff.cat || 'general',
        kind: eff.kind || 'check',
        target: toFloat(eff.target, 1),
        count: 0,
        unit: String(eff.unit ?? ''),
        done: false,
        status: 'planned',
        reminderTime: eff.reminderTime,
        movedFrom: true,
        isExtraSession: isExtra,
        rev: Number(tb.rev ?? eff.rev ?? 0),
        lightTarget: options.isLightDay ? getLightDayTarget(eff) : null
      });
    }
  }

  // Apply active events ONLY to projected canonical occurrences (never spawning orphan duplicates!)
  /** @type {HabitEngineState} */
  let engineState = {
    occurrences: Object.fromEntries(occMap.entries()),
    events: [],
    undoneEventIds: []
  };
  const relevantEvents = (Array.isArray(events) ? events : []).filter(
    e => e && occMap.has(e.occurrenceId)
  );
  for (const ev of relevantEvents) {
    if (ev.type === 'undo' && ev.reversesEventId) {
      engineState = undoSingleEvent(engineState, ev.reversesEventId).state;
    } else if (ev.type !== 'snooze') {
      engineState = applyHabitEvent(engineState, ev).state;
    }
  }

  /** @type {Set<string>} */
  const seenRuleDate = new Set();
  const occurrences = Object.values(engineState.occurrences).filter(o => {
    if (o.dueDate !== dateStr) return false;
    if (o.isExtraSession) return true;
    const key = `${o.ruleId}::${o.dueDate}`;
    if (seenRuleDate.has(key)) return false;
    seenRuleDate.add(key);
    return true;
  });
  const manualItems = (Array.isArray(options.existingGoals) ? options.existingGoals : []).filter(
    g => g && !g.ruleId && !occMap.has(String(g.occurrenceId || g.id || ''))
  );
  const appointments = Array.isArray(options.appointments) ? [...options.appointments] : [];
  const items = [...occurrences, ...manualItems];

  return {
    dateStr,
    tz,
    occurrences,
    manualItems,
    appointments,
    items,
    tombstones: mergedTombstones,
    summary: summarizeDayCompletion(items)
  };
}

/**
 * Recompute an occurrence's state from baseline 0 using only non-undone events for exact undo isolation (BD-14, BD-19).
 * @param {HabitOccurrence} baseOcc
 * @param {HabitEvent[]} events
 * @param {Set<string>} undoneIds
 * @returns {HabitOccurrence}
 */
function replayOccurrenceEvents(baseOcc, events, undoneIds) {
  let count = 0;
  let done = false;
  let rev = 0;
  let hasLog = false;
  const target = toFloat(baseOcc.target, 1);

  for (const ev of events) {
    if (!ev || ev.occurrenceId !== baseOcc.id) continue;
    if (ev.type === 'undo' || ev.type === 'snooze') continue;
    if (undoneIds.has(ev.id) || (ev.opId && undoneIds.has(ev.opId))) continue;
    hasLog = true;
    rev = Math.max(rev, Number(ev.rev ?? rev + 1));

    if (ev.type === 'complete') {
      count = toFloat(ev.target, target);
      done = true;
    } else if (ev.type === 'uncomplete') {
      count = 0;
      done = false;
    } else if (ev.type === 'set') {
      count = Math.max(0, toFloat(ev.value ?? ev.after, 0));
      done = target > 0 && count >= target;
    } else if (ev.type === 'increment') {
      const step = toFloat(ev.value ?? ev.delta, 1);
      count = roundQty(Math.max(0, count + Math.abs(step)));
      done = target > 0 && count >= target;
    } else if (ev.type === 'decrement') {
      const step = toFloat(ev.value ?? ev.delta, 1);
      count = roundQty(Math.max(0, count - Math.abs(step)));
      done = target > 0 && count >= target;
    } else if (ev.type === 'adjust') {
      const d = toFloat(ev.delta ?? ev.value, 0);
      count = roundQty(Math.max(0, count + d));
      done = target > 0 && count >= target;
    }
  }

  return {
    ...baseOcc,
    count,
    done,
    rev,
    status: hasLog ? 'logged' : 'planned'
  };
}

/**
 * Apply a single habit event atomically and record exact { before, delta, after, unit, rev } (BD-14, BD-19).
 * Idempotent by opId / id.
 * @param {Partial<HabitEngineState>} inputState
 * @param {HabitEvent} event
 * @returns {{ state: HabitEngineState, event: HabitEvent|null, duplicate: boolean }}
 */
export function applyHabitEvent(inputState, event) {
  /** @type {HabitEngineState} */
  const state = {
    occurrences: { ...(inputState?.occurrences || {}) },
    events: Array.isArray(inputState?.events) ? [...inputState.events] : [],
    undoneEventIds: Array.isArray(inputState?.undoneEventIds) ? [...inputState.undoneEventIds] : [],
    tombstones: Array.isArray(inputState?.tombstones) ? [...inputState.tombstones] : undefined
  };

  if (!event || !event.occurrenceId) {
    return { state, event: null, duplicate: false };
  }

  const dedupKey = event.opId || event.id;
  if (dedupKey && state.events.some(e => e.id === dedupKey || (e.opId && e.opId === dedupKey))) {
    return { state, event: null, duplicate: true };
  }

  const existing = state.occurrences[event.occurrenceId];
  const target = toFloat(event.target ?? existing?.target, 1);
  const unit = String(event.unit ?? existing?.unit ?? '');
  const before = toFloat(existing?.count, 0);
  const doneBefore = Boolean(existing?.done ?? false);
  const nextRev = Math.max(Number(existing?.rev ?? 0) + 1, Number(event.rev ?? 0));

  let after = before;
  let doneAfter = doneBefore;
  let clamped = false;

  if (event.type === 'complete') {
    after = target;
    doneAfter = true;
  } else if (event.type === 'uncomplete') {
    after = 0;
    doneAfter = false;
  } else if (event.type === 'set') {
    const raw = toFloat(event.value ?? event.after, 0);
    if (raw < 0) {
      after = 0;
      clamped = true;
    } else {
      after = raw;
    }
    doneAfter = target > 0 && after >= target;
  } else if (event.type === 'increment') {
    const step = Math.abs(toFloat(event.value ?? event.delta, 1));
    after = roundQty(before + step);
    doneAfter = target > 0 && after >= target;
  } else if (event.type === 'decrement') {
    const step = Math.abs(toFloat(event.value ?? event.delta, 1));
    const raw = roundQty(before - step);
    after = Math.max(0, raw);
    clamped = raw < 0;
    doneAfter = target > 0 && after >= target;
  } else if (event.type === 'adjust') {
    const delta = toFloat(event.delta ?? event.value, 0);
    const raw = roundQty(before + delta);
    after = Math.max(0, raw);
    clamped = raw < 0;
    doneAfter = target > 0 && after >= target;
  }

  const recordedDelta = roundQty(after - before);
  const evId = event.id || event.opId || `ev:${event.occurrenceId}:${nextRev}`;

  /** @type {HabitEvent} */
  const recorded = {
    ...event,
    id: evId,
    opId: event.opId || evId,
    before,
    delta: recordedDelta,
    after,
    target,
    unit,
    rev: nextRev,
    doneBefore,
    doneAfter,
    clamped,
    appliedAt: Number(event.appliedAt ?? Date.now())
  };

  /** @type {HabitOccurrence} */
  const nextOcc = {
    ...(existing || {
      id: event.occurrenceId,
      ruleId: event.ruleId || event.occurrenceId.split('::')[0] || '',
      localPeriod: normalizePeriod(event.period),
      dueDate: event.dueDate || event.occurrenceId.split('::')[2] || '',
      kind: 'count',
      title: '',
      cat: 'general',
      lightTarget: null
    }),
    target,
    unit,
    count: after,
    done: doneAfter,
    status: 'logged',
    rev: nextRev
  };

  state.occurrences[event.occurrenceId] = nextOcc;
  state.events.push(recorded);

  return { state, event: recorded, duplicate: false };
}

/**
 * Undo a single event by ID without corrupting counts or wiping subsequent edits (BD-14, BD-19).
 * Completing 1/8 cups records delta +7 -> undoing restores 1/8 (never 7/8!).
 * Replaying remaining active events preserves subsequent manual edits.
 * @param {Partial<HabitEngineState>} inputState
 * @param {string} eventId
 * @returns {{ state: HabitEngineState, undone: boolean, alreadyUndone: boolean, inverseEvent: HabitEvent|null }}
 */
export function undoSingleEvent(inputState, eventId) {
  /** @type {HabitEngineState} */
  const state = {
    occurrences: { ...(inputState?.occurrences || {}) },
    events: Array.isArray(inputState?.events) ? [...inputState.events] : [],
    undoneEventIds: Array.isArray(inputState?.undoneEventIds) ? [...inputState.undoneEventIds] : [],
    tombstones: Array.isArray(inputState?.tombstones) ? [...inputState.tombstones] : undefined
  };

  if (!eventId) {
    return { state, undone: false, alreadyUndone: false, inverseEvent: null };
  }
  const undoneSet = new Set(state.undoneEventIds);
  const targetEvent = state.events.find(e => (e.id === eventId || e.opId === eventId) && e.type !== 'undo');
  if (!targetEvent) {
    return { state, undone: false, alreadyUndone: false, inverseEvent: null };
  }
  if (undoneSet.has(targetEvent.id)) {
    return { state, undone: false, alreadyUndone: true, inverseEvent: null };
  }

  const prevOcc = state.occurrences[targetEvent.occurrenceId];
  if (!prevOcc) {
    return { state, undone: false, alreadyUndone: false, inverseEvent: null };
  }

  const beforeUndo = prevOcc.count;
  const doneBeforeUndo = prevOcc.done;
  undoneSet.add(targetEvent.id);
  if (targetEvent.opId) undoneSet.add(targetEvent.opId);
  state.undoneEventIds = Array.from(undoneSet);

  const replayed = replayOccurrenceEvents(prevOcc, state.events, undoneSet);
  const nextRev = Math.max(prevOcc.rev + 1, replayed.rev + 1);
  replayed.rev = nextRev;
  state.occurrences[targetEvent.occurrenceId] = replayed;

  /** @type {HabitEvent} */
  const inverseEvent = {
    id: `undo:${targetEvent.id}`,
    opId: `undo:${targetEvent.id}`,
    occurrenceId: targetEvent.occurrenceId,
    ruleId: targetEvent.ruleId,
    dueDate: targetEvent.dueDate,
    type: 'undo',
    reversesEventId: targetEvent.id,
    before: beforeUndo,
    delta: replayed.count - beforeUndo,
    after: replayed.count,
    unit: targetEvent.unit || prevOcc.unit,
    target: prevOcc.target,
    doneBefore: doneBeforeUndo,
    doneAfter: replayed.done,
    rev: nextRev,
    appliedAt: Date.now()
  };
  state.events.push(inverseEvent);

  return { state, undone: true, alreadyUndone: false, inverseEvent };
}

/**
 * Compute accurate weekly progress separating planned, logged, unknown, rest, and future (BD-13).
 * Never treats unopened/unknown days as failures and excludes future & rest days from elapsed denominator.
 * @param {HabitRule[]} rules
 * @param {HabitEvent[] | undefined} events
 * @param {string[] | undefined} restDays
 * @param {number | undefined} weekStart
 * @param {string} todayStr
 * @param {{ tombstones?: Tombstone[], tz?: string }} [options={}]
 */
export function computeWeeklyProgress(rules, events = [], restDays = [], weekStart = 0, todayStr, options = {}) {
  if (!isValidDateStr(todayStr)) throw new RangeError(`Invalid todayStr: ${String(todayStr)}`);
  const ws = normalizeWeekStart(weekStart);
  const weekDates = getWeekDates(todayStr, ws);
  const restSet = new Set(Array.isArray(restDays) ? restDays : []);
  const tombstones = Array.isArray(options.tombstones) ? options.tombstones : [];
  const tz = options.tz || 'UTC';

  let planned = 0;
  let elapsedPlanned = 0;
  let logged = 0;
  let completed = 0;
  let unknown = 0;
  let rest = 0;
  let future = 0;

  /** @type {Array<{ dateStr: string, status: string, planned: number, logged: number, completed: number, unknown: number, rest: number, isFuture: boolean, isRestDay: boolean }>} */
  const days = [];
  /** @type {Record<string, { ruleId: string, planned: number, elapsedPlanned: number, logged: number, completed: number, unknown: number, rest: number, future: number, quotaTarget: number|null }>} */
  const byHabit = {};

  /** @type {Map<string, HabitEvent[]>} */
  const eventsByOcc = new Map();
  const undoneSet = new Set(events.filter(e => e.type === 'undo' && e.reversesEventId).map(e => String(e.reversesEventId)));
  for (const e of events) {
    if (!e || e.type === 'undo' || e.type === 'snooze' || undoneSet.has(e.id)) continue;
    const arr = eventsByOcc.get(e.occurrenceId) || [];
    arr.push(e);
    eventsByOcc.set(e.occurrenceId, arr);
  }

  for (const r of Array.isArray(rules) ? rules : []) {
    if (!r || !r.id) continue;
    byHabit[r.id] = {
      ruleId: r.id,
      planned: 0,
      elapsedPlanned: 0,
      logged: 0,
      completed: 0,
      unknown: 0,
      rest: 0,
      future: 0,
      quotaTarget: r.recurrence?.type === 'weekly_quota' ? Math.max(1, Number(r.recurrence.count ?? 1)) : null
    };
  }

  // Handle weekly_quota rules at week granularity (e.g. 3×/wk = denominator 3, not 7!)
  const quotaRules = new Set(
    (Array.isArray(rules) ? rules : []).filter(r => r && r.recurrence?.type === 'weekly_quota').map(r => r.id)
  );

  for (const d of weekDates) {
    const isFuture = d > todayStr;
    const isDayRest = restSet.has(d);
    let dPlanned = 0;
    let dLogged = 0;
    let dCompleted = 0;
    let dUnknown = 0;
    let dRest = 0;

    for (const r of Array.isArray(rules) ? rules : []) {
      if (!r || !r.id) continue;
      const hStat = byHabit[r.id];
      if (!hStat) continue;

      if (isDayRest) {
        dRest++;
        hStat.rest++;
        rest++;
        continue;
      }

      const evalRes = isRuleDueOnDate(r, d, {
        tombstones,
        restDays,
        events,
        weekStart: ws,
        tz
      });
      if (evalRes.isRestDay) {
        dRest++;
        hStat.rest++;
        rest++;
        continue;
      }
      if (!evalRes.due) continue;

      const occId = occurrenceId(r.id, evalRes.period, d);
      const occEvents = eventsByOcc.get(occId) || [];
      const hasLog = occEvents.length > 0;
      const lastEv = occEvents[occEvents.length - 1];
      const isDone = Boolean(lastEv && (lastEv.doneAfter === true || lastEv.type === 'complete'));

      if (quotaRules.has(r.id)) {
        if (hasLog) {
          dLogged++;
          hStat.logged++;
          logged++;
          if (isDone) {
            dCompleted++;
            hStat.completed++;
            completed++;
          }
        } else if (isFuture) {
          hStat.future++;
          future++;
        }
        continue;
      }

      dPlanned++;
      hStat.planned++;
      planned++;

      if (isFuture) {
        hStat.future++;
        future++;
      } else {
        hStat.elapsedPlanned++;
        elapsedPlanned++;
        if (hasLog) {
          dLogged++;
          hStat.logged++;
          logged++;
          if (isDone) {
            dCompleted++;
            hStat.completed++;
            completed++;
          }
        } else {
          dUnknown++;
          hStat.unknown++;
          unknown++;
        }
      }
    }

    const dayStatus = isDayRest ? 'rest' : isFuture ? 'future' : dLogged > 0 ? 'logged' : dPlanned > 0 ? 'unknown' : 'empty';
    days.push({
      dateStr: d,
      status: dayStatus,
      planned: dPlanned,
      logged: dLogged,
      completed: dCompleted,
      unknown: dUnknown,
      rest: dRest,
      isFuture,
      isRestDay: isDayRest
    });
  }

  // Finalize weekly_quota denominators capped by available non-rest days in the week
  const availableNonRestDays = weekDates.filter(d => !restSet.has(d)).length;
  const elapsedNonRestDays = weekDates.filter(d => !restSet.has(d) && d <= todayStr).length;
  for (const rId of quotaRules) {
    const hStat = byHabit[rId];
    if (!hStat || hStat.quotaTarget === null) continue;
    const cap = Math.min(hStat.quotaTarget, availableNonRestDays);
    const remainingForWeek = Math.max(0, cap - hStat.completed);
    const elapsedCap = Math.min(cap, Math.max(hStat.logged, elapsedNonRestDays));
    hStat.planned = cap;
    hStat.elapsedPlanned = elapsedCap;
    hStat.unknown = Math.max(0, remainingForWeek - Math.max(0, availableNonRestDays - elapsedNonRestDays));
    planned += cap;
    elapsedPlanned += elapsedCap;
    unknown += hStat.unknown;
  }

  const completionRateOfLogged = logged > 0 ? Math.round((completed / logged) * 100) : 0;
  const completionRateOfElapsed = elapsedPlanned > 0
    ? (completed >= elapsedPlanned ? 100 : Math.min(99, Math.floor((completed / elapsedPlanned) * 100)))
    : 0;

  return {
    weekStart: ws,
    weekStartDate: weekDates[0] || todayStr,
    weekEndDate: weekDates[6] || todayStr,
    todayStr,
    planned,
    elapsedPlanned,
    logged,
    completed,
    unknown,
    rest,
    future,
    completionRateOfLogged,
    completionRateOfElapsed,
    days,
    byHabit
  };
}

/**
 * Apply a ritual template idempotently keyed by (templateId, dateStr) (BD-33).
 * Double-tapping yields 3 goals, NOT 6, unless allowExtraSession is explicitly true.
 * @param {Array<Record<string, any>>} existingGoals
 * @param {{ id: string, name?: string, time?: string, goals: Array<string|Record<string, any>> }} template
 * @param {string} dateStr
 * @param {{ allowExtraSession?: boolean }} [options={}]
 */
export function applyRitualTemplate(existingGoals, template, dateStr, options = {}) {
  const goals = Array.isArray(existingGoals) ? [...existingGoals] : [];
  if (!template || !template.id || !Array.isArray(template.goals) || !isValidDateStr(dateStr)) {
    return { goals, added: [], skippedDuplicate: false, alreadyApplied: false, ritualKey: '' };
  }
  const baseKey = `${template.id}::${dateStr}`;
  const existingMatches = goals.filter(
    g => g && (g.ritualBaseKey === baseKey || g.ritualKey === baseKey || (g.ritualId === template.id && g.ritualDate === dateStr))
  );

  if (existingMatches.length > 0 && !options.allowExtraSession) {
    return {
      goals,
      added: [],
      skippedDuplicate: true,
      alreadyApplied: true,
      ritualKey: baseKey
    };
  }

  const sessionIndex = existingMatches.length > 0
    ? Math.max(1, ...existingMatches.map(g => Number(g.ritualSession ?? 1))) + 1
    : 1;
  const ritualKey = sessionIndex === 1 ? baseKey : `${baseKey}#${sessionIndex}`;

  const added = template.goals.map((entry, idx) => {
    const isObj = entry && typeof entry === 'object';
    const title = isObj ? String(entry.t ?? entry.title ?? '') : String(entry);
    return {
      id: `${ritualKey}::${idx}`,
      ...(isObj ? entry : {}),
      t: title,
      ritualId: template.id,
      ritualDate: dateStr,
      ritualBaseKey: baseKey,
      ritualKey,
      ritualSession: sessionIndex,
      ritualItemIndex: idx,
      time: (isObj && entry.time) ? entry.time : (template.time || null),
      done: false,
      count: 0
    };
  });

  return {
    goals: [...goals, ...added],
    added,
    skippedDuplicate: false,
    alreadyApplied: false,
    ritualKey
  };
}

/**
 * Honest day completion summary (BD-34).
 * - Empty active day starts at 0% (never 30%!)
 * - 99/100 or 99.9% returns allComplete: false, celebrationAllowed: false, displayPct <= 99!
 * @param {Array<{ done?: boolean, count?: number, target?: number, progress?: number }>} items
 */
export function summarizeDayCompletion(items) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const total = list.length;
  if (total === 0) {
    return {
      total: 0,
      doneCount: 0,
      remaining: 0,
      pct: 0,
      exactPct: 0,
      displayPct: 0,
      activePct: 0,
      allComplete: false,
      isEmpty: true,
      hasActivity: false,
      celebrationAllowed: false
    };
  }

  let doneCount = 0;
  let partialUnits = 0;
  let hasActivity = false;

  for (const item of list) {
    const target = toFloat(item.target, 1);
    const count = toFloat(item.count, 0);
    const isDone = item.done === true || (target > 0 && count >= target);
    if (isDone) {
      doneCount++;
      partialUnits += 1;
      hasActivity = true;
    } else if (count > 0 && target > 0) {
      partialUnits += Math.min(0.999999, count / target);
      hasActivity = true;
    } else if (typeof item.progress === 'number' && item.progress > 0) {
      partialUnits += Math.min(0.999999, item.progress);
      hasActivity = true;
    }
  }

  const remaining = total - doneCount;
  const allComplete = remaining === 0;
  const exactPct = (partialUnits / total) * 100;
  const rawPct = (doneCount / total) * 100;
  // Strictly cap below 100 unless EVERY single item is genuinely complete
  const displayPct = allComplete ? 100 : Math.min(99, Math.floor(rawPct));
  const activePct = allComplete ? 100 : Math.min(99, Math.floor(exactPct));

  return {
    total,
    doneCount,
    remaining,
    pct: displayPct,
    exactPct,
    displayPct,
    activePct,
    allComplete,
    isEmpty: false,
    hasActivity,
    celebrationAllowed: allComplete
  };
}

/**
 * Compute consecutive vs flexible consistency streaks separately (BD-34).
 * Never labels gapped active days as a "consecutive streak".
 * @param {Record<string, { items?: any[], active?: boolean, allComplete?: boolean }>} dayRecords
 * @param {string} todayStr
 * @param {{ restDays?: string[], habitId?: string }} [options={}]
 */
export function computeStreaks(dayRecords, todayStr, options = {}) {
  if (!isValidDateStr(todayStr)) throw new RangeError(`Invalid todayStr: ${String(todayStr)}`);
  const restSet = new Set(Array.isArray(options.restDays) ? options.restDays : []);
  const habitId = options.habitId || null;

  /** @param {string} d */
  const isActive = (d) => {
    const rec = dayRecords?.[d];
    if (!rec) return false;
    if (habitId && Array.isArray(rec.items)) {
      return rec.items.some(it => (it.ruleId === habitId || it.id === habitId) && (it.done === true || Number(it.count ?? 0) > 0));
    }
    if (typeof rec.active === 'boolean') return rec.active;
    if (Array.isArray(rec.items)) return summarizeDayCompletion(rec.items).hasActivity;
    return false;
  };

  // Strict consecutive streak walking backward from todayStr (or yesterday if today is not yet active)
  let consecutiveStreak = 0;
  let cursor = isActive(todayStr) ? todayStr : addDaysUTC(todayStr, -1);
  for (let i = 0; i < 3650; i++) {
    if (restSet.has(cursor)) {
      cursor = addDaysUTC(cursor, -1);
      continue;
    }
    if (!isActive(cursor)) break;
    consecutiveStreak++;
    cursor = addDaysUTC(cursor, -1);
  }

  // Flexible consistency count across recorded dates (explicitly labeled flexible, NOT consecutive)
  const activeDates = Object.keys(dayRecords || {})
    .filter(d => isValidDateStr(d) && d <= todayStr && isActive(d))
    .sort();

  let bestConsecutive = 0;
  let run = 0;
  /** @type {string|null} */
  let prevDate = null;
  for (const d of activeDates) {
    if (!prevDate) {
      run = 1;
    } else {
      const gap = diffDaysUTC(d, prevDate);
      let onlyRestBetween = gap > 0;
      for (let step = 1; step < gap; step++) {
        if (!restSet.has(addDaysUTC(prevDate, step))) {
          onlyRestBetween = false;
          break;
        }
      }
      run = onlyRestBetween ? run + 1 : 1;
    }
    if (run > bestConsecutive) bestConsecutive = run;
    prevDate = d;
  }

  return {
    consecutiveStreak,
    consecutiveLabel: 'consecutive',
    bestConsecutive,
    flexibleActiveDays: activeDates.length,
    flexibleLabel: 'flexible',
    habitId
  };
}
