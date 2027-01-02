// @ts-check
/**
 * @typedef {{flow:string, symptoms:string[], updatedAt?:number}} CycleLog
 * @typedef {{cycleEnabled?:boolean, cycleLength?:number, periodLength?:number, periodStarts?:string[], symptomLogs?:Record<string,CycleLog>, dismissedBanner?:boolean, quarantinedPeriodStarts?:string[]}} Wellness
 * @typedef {{id:string, enabled?:boolean, title?:string, label?:Record<string,string>, time?:string, sensitive?:boolean, category?:string}} Reminder
 * @typedef {{id?:string, start?:string, end?:string, time?:string, title?:string, text?:string, t?:string, location?:string, loc?:string, note?:string, notes?:string, desc?:string, reminderMins?:number}} Appointment
 */

// Discreet optional Cycle Tracker, Smart Reminders (+ .ics export),
// and Calm Breathing (4-4-6) + 5-4-3-2-1 Grounding micro-tool.
// 100% Node.js-safe (browser globals guarded).

import { addDays, diffDays, pad } from './i18n.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Strict Gregorian calendar date validation (YYYY-MM-DD) with UTC round-trip check.
 * Rejects impossible dates like 2025-02-30, 2026-13-01, 2025-04-31, 2025-00-10,
 * and non-leap 2025-02-29 while accepting leap dates like 2024-02-29 and 2028-02-29.
 */
/**
 * @param {unknown} dateStr
 * @returns {dateStr is string}
 */
export function isValidCalendarDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(0);
  dt.setUTCFullYear(y, m - 1, d);
  dt.setUTCHours(0, 0, 0, 0);
  return dt.getUTCFullYear() === y && (dt.getUTCMonth() + 1) === m && dt.getUTCDate() === d;
}

/** @param {unknown} rawStarts */
function partitionPeriodStarts(rawStarts) {
  const valid = [];
  const invalid = [];
  for (const entry of (Array.isArray(rawStarts) ? rawStarts : [])) {
    if (isValidCalendarDate(entry)) valid.push(entry);
    else if (entry !== null && entry !== undefined && String(entry).trim() !== '') invalid.push(String(entry));
  }
  return {
    valid: Array.from(new Set(valid)).sort(),
    invalid: Array.from(new Set(invalid))
  };
}

/** @param {string} str */
function parseStrictHour(str, fallback = 9) {
  const trimmed = String(str ?? '').trim();
  if (!/^\d{1,2}$/.test(trimmed)) return fallback;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback;
}

/** @param {string} str */
function parseStrictMinute(str, fallback = 0) {
  const trimmed = String(str ?? '').trim();
  if (!/^\d{1,2}$/.test(trimmed)) return fallback;
  const n = Number(trimmed);
  return Number.isInteger(n) && n >= 0 && n <= 59 ? n : fallback;
}

/* ============ 1. Discreet Optional Cycle Tracker ============ */
export const CYCLE_SYMPTOMS = [
  { id: 'cramps', icon: '🫶', ar: 'مغص / تقلصات', en: 'Cramps' },
  { id: 'fatigue', icon: '😴', ar: 'تعب / إرهاق', en: 'Fatigue' },
  { id: 'headache', icon: '🤕', ar: 'صداع', en: 'Headache' },
  { id: 'mood', icon: '💗', ar: 'تقلّب مزاج', en: 'Mood shifts' },
  { id: 'bloating', icon: '🫧', ar: 'انتفاخ', en: 'Bloating' },
  { id: 'high_energy', icon: '✨', ar: 'طاقة عالية', en: 'High energy' },
  { id: 'sensitive_skin', icon: '🌸', ar: 'بشرة حسّاسة', en: 'Sensitive skin' }
];

export const CYCLE_FLOWS = [
  { id: 'light', ar: 'خفيف', en: 'Light' },
  { id: 'medium', ar: 'متوسط', en: 'Medium' },
  { id: 'heavy', ar: 'غزير', en: 'Heavy' }
];

const VALID_FLOW_IDS = new Set(['light', 'medium', 'heavy']);
const VALID_SYMPTOM_IDS = new Set(CYCLE_SYMPTOMS.map(s => s.id));

/** @returns {Wellness} */
export function defWellness() {
  return {
    cycleEnabled: false,
    cycleLength: 28,
    periodLength: 5,
    periodStarts: [],
    symptomLogs: {},
    dismissedBanner: false
  };
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 */
export function getTodayCycleLog(wellness, dateKey) {
  const logs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? wellness.symptomLogs : null;
  if (!logs || !isValidCalendarDate(String(dateKey ?? ''))) return { flow: '', symptoms: [] };
  const entry = logs[dateKey];
  if (!entry || typeof entry !== 'object') return { flow: '', symptoms: [] };
  const flow = VALID_FLOW_IDS.has(entry.flow) ? entry.flow : '';
  const symptoms = Array.isArray(entry.symptoms)
    ? Array.from(new Set(entry.symptoms.map(s => String(s || '')).filter(s => VALID_SYMPTOM_IDS.has(s))))
    : [];
  return { flow, symptoms };
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 * @param {Partial<CycleLog>} entry
 */
export function logCycleSymptoms(wellness, dateKey, { flow, symptoms } = {}) {
  const w = { ...defWellness(), ...(wellness || {}) };
  const prevLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? wellness.symptomLogs : {};
  w.symptomLogs = { ...prevLogs };
  if (!isValidCalendarDate(String(dateKey ?? ''))) return w;

  const existing = getTodayCycleLog(w, dateKey);
  const nextFlow = flow === undefined
    ? existing.flow
    : (VALID_FLOW_IDS.has(flow) ? flow : '');
  const nextSymptoms = symptoms === undefined
    ? existing.symptoms
    : Array.from(new Set((Array.isArray(symptoms) ? symptoms : []).map(s => String(s || '')).filter(s => VALID_SYMPTOM_IDS.has(s))));

  w.symptomLogs[dateKey] = {
    flow: nextFlow,
    symptoms: nextSymptoms,
    updatedAt: Date.now()
  };
  return w;
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 * @param {{todayKey?:string}} opts
 */
export function logPeriodStart(wellness, dateKey, opts = {}) {
  const w = { ...defWellness(), ...(wellness || {}) };
  w.symptomLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? { ...wellness.symptomLogs } : {};
  const { valid: existingValid, invalid: existingInvalid } = partitionPeriodStarts(w.periodStarts);
  const prevQuarantined = Array.isArray(w.quarantinedPeriodStarts) ? w.quarantinedPeriodStarts.map(String) : [];
  const quarantined = Array.from(new Set([...prevQuarantined, ...existingInvalid]));
  if (quarantined.length) w.quarantinedPeriodStarts = quarantined;
  else delete w.quarantinedPeriodStarts;

  if (!isValidCalendarDate(dateKey)) {
    w.periodStarts = existingValid;
    return w;
  }
  if (opts && isValidCalendarDate(opts.todayKey) && dateKey > opts.todayKey) {
    w.periodStarts = existingValid;
    return w;
  }
  w.periodStarts = Array.from(new Set([...existingValid, dateKey])).sort();
  return w;
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 */
export function removePeriodStart(wellness, dateKey) {
  const w = { ...defWellness(), ...(wellness || {}) };
  w.symptomLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? { ...wellness.symptomLogs } : {};
  w.periodStarts = (Array.isArray(w.periodStarts) ? w.periodStarts : []).filter(d => d !== dateKey);
  if (Array.isArray(w.quarantinedPeriodStarts)) {
    const remaining = w.quarantinedPeriodStarts.filter(d => d !== dateKey);
    if (remaining.length) w.quarantinedPeriodStarts = remaining;
    else delete w.quarantinedPeriodStarts;
  }
  return w;
}

/** @param {unknown} str */
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Compute personalized cycle length using a linearly weighted moving average
 * across valid logged periodStarts (intervals 18–60 days).
 * Default user cycleLength is clamped to ACOG/WHO typical adult range (21–35 days).
 * Sets isIrregularPattern when recent intervals are consistently <21 or >35 days.
 * @param {Wellness} wellness
 * @param {string} [todayKeyStr]
 */
export function computeCycleStats(wellness, todayKeyStr) {
  const typicalDefaultCycleLength = Math.max(21, Math.min(35, Math.round(Number(wellness?.cycleLength) || 28)));
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness?.periodLength) || 5)));
  const { valid: allValid } = partitionPeriodStarts(wellness?.periodStarts);
  const eligibleStarts = (todayKeyStr && isValidCalendarDate(String(todayKeyStr))
    ? allValid.filter(d => d <= todayKeyStr)
    : allValid).slice(-24);

  /** @type {number[]} */
  const allIntervals = [];
  for (let i = 1; i < eligibleStarts.length; i++) {
    const gap = diffDays(eligibleStarts[i], eligibleStarts[i - 1]);
    if (gap > 0) allIntervals.push(gap);
  }
  const validIntervals = allIntervals.filter(gap => gap >= 18 && gap <= 60);
  const recentForAvg = validIntervals.slice(-6);

  /** @type {number|null} */
  let weightedAverageCycleLength = null;
  if (recentForAvg.length > 0) {
    let weightedSum = 0;
    let totalWeight = 0;
    for (let i = 0; i < recentForAvg.length; i++) {
      const w = i + 1;
      weightedSum += recentForAvg[i] * w;
      totalWeight += w;
    }
    weightedAverageCycleLength = Math.max(18, Math.min(60, Math.round(weightedSum / totalWeight)));
  }

  const recentForFlag = validIntervals.slice(-3);
  const shortCount = recentForFlag.filter(gap => gap < 21).length;
  const longCount = recentForFlag.filter(gap => gap > 35).length;
  const outsideCount = shortCount + longCount;
  const isIrregularPattern = recentForFlag.length >= 2 && (
    shortCount >= 2 ||
    longCount >= 2 ||
    (recentForFlag.length === 2 && outsideCount === 2)
  );
  /** @type {'short_cycles'|'long_cycles'|'mixed_irregular'|null} */
  const irregularReason = !isIrregularPattern
    ? null
    : shortCount >= 2 ? 'short_cycles' : longCount >= 2 ? 'long_cycles' : 'mixed_irregular';

  const variabilityDays = recentForAvg.length >= 2
    ? Math.max(...recentForAvg) - Math.min(...recentForAvg)
    : 0;

  return {
    eligibleStarts,
    allIntervals,
    validIntervals,
    intervalsCount: validIntervals.length,
    typicalDefaultCycleLength,
    weightedAverageCycleLength,
    usedWeightedAverage: weightedAverageCycleLength !== null,
    effectiveCycleLength: weightedAverageCycleLength ?? typicalDefaultCycleLength,
    periodLength,
    isIrregularPattern,
    irregularReason,
    variabilityDays
  };
}

/**
 * @param {Wellness} wellness
 * @param {string} todayKeyStr
 */
export function getCycleStatus(wellness, todayKeyStr, lang = 'ar') {
  if (!wellness || wellness.cycleEnabled !== true) return null;
  const isAr = lang !== 'en';
  const todayValid = isValidCalendarDate(String(todayKeyStr ?? ''));
  const stats = computeCycleStats(wellness, todayValid ? todayKeyStr : undefined);
  const {
    effectiveCycleLength: cycleLength,
    periodLength,
    isIrregularPattern,
    irregularReason,
    usedWeightedAverage,
    weightedAverageCycleLength,
    typicalDefaultCycleLength,
    intervalsCount,
    variabilityDays
  } = stats;
  const { valid: starts, invalid: invalidStarts } = partitionPeriodStarts(wellness.periodStarts);
  const prevQuarantined = Array.isArray(wellness.quarantinedPeriodStarts) ? wellness.quarantinedPeriodStarts.map(String) : [];
  const quarantinedDates = Array.from(new Set([...prevQuarantined, ...invalidStarts]));
  const todayLog = todayValid ? getTodayCycleLog(wellness, todayKeyStr) : { flow: '', symptoms: [] };
  const statsMeta = {
    isIrregularPattern,
    irregularReason,
    usedWeightedAverage,
    weightedAverageCycleLength,
    typicalDefaultCycleLength,
    intervalsCount,
    variabilityDays
  };

  if (!todayValid) {
    const msg = isAr
      ? 'تعذّر قراءة تاريخ اليوم بشكل صالح. راجعي التاريخ قبل متابعة الحالة. هذه المعلومات إرشادية وليست طبية.'
      : 'Today’s date could not be validated. Please review the date before showing status. Informational only, not medical advice.';
    return {
      status: 'unknown',
      isEstimated: false,
      needsConfirmation: false,
      day: null,
      cycleLength,
      periodLength,
      phase: 'unknown',
      phaseLabel: isAr ? 'غير معروف' : 'Unknown',
      nextPeriodKey: null,
      daysUntilNext: null,
      daysOverdue: 0,
      tip: msg,
      scheduleAdvice: isAr ? 'خططي يومكِ حسب راحتكِ اليومية المعتادة.' : 'Plan your day at your usual comfortable pace.',
      promptMessage: msg,
      ...statsMeta,
      ...(quarantinedDates.length ? { quarantinedDates } : {}),
      todayLog
    };
  }

  if (!starts.length) {
    if (!quarantinedDates.length) return null;
    const msg = isAr
      ? 'توجد تواريخ مسجّلة غير صالحة تم عزلها للمراجعة — لا توجد بيانات صالحة لعرض الحالة الآن. هذه المعلومات إرشادية وليست طبية.'
      : 'Invalid logged dates were quarantined for review — no valid cycle date is available right now. Informational only, not medical advice.';
    return {
      status: 'unknown',
      isEstimated: false,
      needsConfirmation: true,
      day: null,
      cycleLength,
      periodLength,
      phase: 'unknown',
      phaseLabel: isAr ? 'غير معروف' : 'Unknown',
      nextPeriodKey: null,
      daysUntilNext: null,
      daysOverdue: 0,
      tip: msg,
      scheduleAdvice: isAr ? 'راجعي التواريخ المسجّلة أو أضيفي تاريخًا صحيحًا.' : 'Please review your logged dates or add a valid start date.',
      promptMessage: msg,
      ...statsMeta,
      quarantinedDates,
      todayLog
    };
  }

  const pastStarts = starts.filter(s => s <= todayKeyStr);
  const futureStarts = starts.filter(s => s > todayKeyStr);

  if (!pastStarts.length) {
    const nextFuture = futureStarts[0];
    const msg = isAr
      ? 'التاريخ المسجّل في المستقبل، لذا لا يُحتسب كبداية دورة حالية. يمكنكِ تعديله أو حذفه متى شئتِ. هذه المعلومات إرشادية وليست طبية.'
      : 'The logged date is in the future, so it is not treated as an active cycle start. You can edit or remove it anytime. Informational only, not medical advice.';
    return {
      status: 'future_invalid',
      isEstimated: false,
      needsConfirmation: true,
      isFuture: true,
      day: null,
      cycleLength,
      periodLength,
      phase: 'unknown',
      phaseLabel: isAr ? 'تاريخ مستقبلي غير مؤكد' : 'Future date (not active)',
      nextPeriodKey: nextFuture,
      daysUntilNext: Math.max(0, diffDays(nextFuture, todayKeyStr)),
      daysOverdue: 0,
      tip: msg,
      scheduleAdvice: isAr
        ? 'لا يوجد يوم دورة نشط لأن التاريخ المسجّل مستقبلي.'
        : 'No active cycle day is shown because the logged date is in the future.',
      promptMessage: msg,
      ...statsMeta,
      ...(quarantinedDates.length ? { quarantinedDates } : {}),
      todayLog
    };
  }

  const anchor = pastStarts[pastStarts.length - 1];
  const rawDiff = diffDays(todayKeyStr, anchor);
  const actualDay = rawDiff + 1;
  const nextPeriodKey = addDays(anchor, cycleLength);

  if (rawDiff < periodLength) {
    return {
      status: 'observed',
      isEstimated: false,
      needsConfirmation: false,
      day: actualDay,
      cycleLength,
      periodLength,
      phase: 'menstrual',
      phaseLabel: isAr ? 'فترة مسجّلة' : 'Logged period',
      nextPeriodKey,
      daysUntilNext: Math.max(0, diffDays(nextPeriodKey, todayKeyStr)),
      daysOverdue: 0,
      anchorDate: anchor,
      tip: isAr
        ? 'يوم مسجّل بناءً على إدخالكِ. اختاري ما يناسب راحتكِ اليوم. هذه المعلومات إرشادية وليست طبية.'
        : 'Logged based on your entry. Adjust your day to what feels comfortable. Informational only, not medical advice.',
      scheduleAdvice: isAr
        ? 'يمكنكِ تعديل مدة الكتل أو الاستراحات اليوم حسب راحتكِ الفعلية.'
        : 'Feel free to pace blocks and breaks according to how you feel today.',
      ...statsMeta,
      ...(futureStarts.length ? { futureDatesIgnored: futureStarts } : {}),
      ...(quarantinedDates.length ? { quarantinedDates } : {}),
      todayLog
    };
  }

  if (rawDiff >= cycleLength) {
    const daysOverdue = rawDiff - cycleLength + 1;
    const msg = isAr
      ? 'تقدير يحتاج تأكيدكِ: مرّ الموعد التقديري دون تسجيل بداية جديدة. لم نبدأ الدورة تلقائيًا لأن اختلاف المواعيد أمر شائع — يمكنكِ تسجيل التاريخ الفعلي أو التخطي أو تعديل طول الدورة. هذه المعلومات إرشادية وليست طبية.'
      : 'This estimate needs your confirmation: the expected date has passed without a new logged start. We did not automatically restart at Day 1 because variation is common — you can log the actual date, skip, or update your cycle length. Informational only, not medical advice.';
    return {
      status: 'overdue_needs_confirm',
      isEstimated: true,
      needsConfirmation: true,
      day: actualDay,
      cycleLength,
      periodLength,
      phase: 'overdue_needs_confirm',
      phaseLabel: isAr ? 'تقدير يحتاج تأكيدكِ' : 'Estimate — needs confirmation',
      nextPeriodKey,
      daysUntilNext: 0,
      daysOverdue,
      anchorDate: anchor,
      tip: msg,
      promptMessage: msg,
      scheduleAdvice: isAr
        ? 'تقدير يحتاج تأكيدكِ: رتّبي يومكِ حسب راحتكِ الحالية دون افتراض بداية جديدة.'
        : 'Estimate needs confirmation: plan around how you feel today without assuming a new cycle start.',
      ...statsMeta,
      ...(futureStarts.length ? { futureDatesIgnored: futureStarts } : {}),
      ...(quarantinedDates.length ? { quarantinedDates } : {}),
      todayLog
    };
  }

  const follEnd = Math.max(periodLength + 1, cycleLength - 15);
  let phase = 'luteal';
  if (actualDay <= follEnd) phase = 'follicular';
  else if (actualDay <= follEnd + 3) phase = 'mid_cycle';

  /** @type {Record<string,string>} */
  const estLabels = {
    follicular: isAr ? 'تقدير · ما بعد الفترة' : 'Estimate · post-period',
    mid_cycle: isAr ? 'تقدير · منتصف الدورة' : 'Estimate · mid-cycle',
    luteal: isAr ? 'تقدير · أواخر الدورة' : 'Estimate · late cycle'
  };
  const estTip = isAr
    ? 'تقدير إرشادي مبني على سجلّكِ وطول الدورة فقط — وليس تشخيصًا أو مؤشرًا للخصوبة أو الطاقة. يمكنكِ التعديل في أي وقت.'
    : 'Informational estimate based on your logged starts and cycle length only — not a diagnosis, fertility indicator, or energy forecast.';
  const estSchedule = isAr
    ? 'تقدير إرشادي فقط: رتّبي يومكِ حسب إحساسكِ الفعلي لا حسب اليوم التقديري.'
    : 'Estimate only: plan your day around how you actually feel rather than the estimated day.';

  return {
    status: 'estimated',
    isEstimated: true,
    needsConfirmation: false,
    day: actualDay,
    cycleLength,
    periodLength,
    phase,
    phaseLabel: estLabels[phase],
    nextPeriodKey,
    daysUntilNext: Math.max(0, diffDays(nextPeriodKey, todayKeyStr)),
    daysOverdue: 0,
    anchorDate: anchor,
    tip: estTip,
    scheduleAdvice: estSchedule,
    ...statsMeta,
    ...(futureStarts.length ? { futureDatesIgnored: futureStarts } : {}),
    ...(quarantinedDates.length ? { quarantinedDates } : {}),
    todayLog
  };
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 */
export function isPeriodDay(wellness, dateKey) {
  if (!wellness || wellness.cycleEnabled !== true || !isValidCalendarDate(String(dateKey ?? ''))) return false;
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness.periodLength) || 5)));
  const starts = (Array.isArray(wellness.periodStarts) ? wellness.periodStarts : []).filter(isValidCalendarDate);
  return starts.some((start) => {
    const d = diffDays(dateKey, start);
    return d >= 0 && d < periodLength;
  });
}

/**
 * @param {Wellness} wellness
 * @param {string} dateKey
 */
export function isPredictedPeriodDay(wellness, dateKey) {
  if (!wellness || wellness.cycleEnabled !== true || !isValidCalendarDate(String(dateKey ?? ''))) return false;
  if (isPeriodDay(wellness, dateKey)) return false;
  const stats = computeCycleStats(wellness);
  const starts = stats.eligibleStarts;
  if (!starts.length) return false;
  const latest = starts[starts.length - 1];
  const { effectiveCycleLength: cycleLength, periodLength } = stats;
  for (let c = 1; c <= 3; c++) {
    const predStart = addDays(latest, c * cycleLength);
    const d = diffDays(dateKey, predStart);
    if (d >= 0 && d < periodLength) return true;
  }
  return false;
}

/* ============ 2. Smart Reminders & .ICS Export ============ */
export function defReminders(lang = 'ar') {
  const isAr = lang !== 'en';
  return [
    {
      id: 'morning',
      time: '08:30',
      enabled: true,
      label: { ar: 'بداية صباحية لطيفة', en: 'Gentle morning check-in' },
      title: isAr ? 'بداية صباحية لطيفة' : 'Gentle morning check-in'
    },
    {
      id: 'water',
      time: '14:00',
      enabled: false,
      label: { ar: 'تذكير شرب الماء', en: 'Hydration sip nudge' },
      title: isAr ? 'تذكير شرب الماء' : 'Hydration sip nudge'
    },
    {
      id: 'evening',
      time: '21:00',
      enabled: true,
      label: { ar: 'ختام اليوم وتقييمه', en: 'Evening review & calm' },
      title: isAr ? 'ختام اليوم وتقييمه' : 'Evening review & calm'
    }
  ];
}

/**
 * @param {{reminders:Reminder[], lastReminderFired?:Record<string,string>, lang?:string, settings?:{showReminderText?:boolean}}} state
 * @param {{h:number,mi:number}} nowP
 * @param {string} todayK
 * @param {{current?:{temp:number}}|null} weather
 * @param {((rem:Reminder,msg:string)=>void)|undefined} onTrigger
 */
export function checkDueReminders(state, nowP, todayK, weather, onTrigger) {
  if (!state || !Array.isArray(state.reminders) || !nowP || !todayK) return [];
  state.lastReminderFired = state.lastReminderFired && typeof state.lastReminderFired === 'object' ? state.lastReminderFired : {};
  const hhmm = `${pad(nowP.h)}:${pad(nowP.mi)}`;
  const lang = state.lang === 'en' ? 'en' : 'ar';
  const fired = [];

  for (const rem of state.reminders) {
    if (!rem || !rem.enabled || rem.time !== hhmm) continue;
    if (state.lastReminderFired[rem.id] === todayK) continue;
    state.lastReminderFired[rem.id] = todayK;

    const baseTitle = rem.label?.[lang] || rem.title || (lang === 'en' ? 'BloomDay reminder' : 'تذكير BloomDay');
    let msg = baseTitle;
    if (weather && weather.current) {
      const tVal = weather.current.temp;
      msg = lang === 'en'
        ? `${baseTitle} (${tVal}° outside — take care of yourself ♡)`
        : `${baseTitle} (${tVal}° في الخارج — كوني لطيفة مع نفسكِ ♡)`;
    }

    if (typeof onTrigger === 'function') onTrigger(rem, msg);

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const isSensitive = rem.sensitive === true || ['cycle', 'faith', 'private'].includes(String(rem.category || '').toLowerCase()) ||
          /cycle|period|menstr|faith|quran|hadith|private|دور[ةه]|قرآن|قران|حديث|خاص|سري/i.test(`${rem.id || ''} ${baseTitle}`);
        const allowText = state.settings?.showReminderText === true && !isSensitive;
        const notifBody = allowText ? msg : (lang === 'en' ? 'You have a gentle reminder in BloomDay' : 'لديكِ تذكير لطيف داخل BloomDay');
        new Notification('BloomDay ♡', { body: notifBody, tag: `bloomday-${rem.id}` });
      } catch { /* ignore */ }
    }
    fired.push({ reminder: rem, message: msg });
  }
  return fired;
}

export async function requestNotificationPermission() {
  if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

/** @param {Reminder} reminder */
export function exportReminderICS(reminder, lang = 'ar') {
  const rawTime = String(reminder?.time ?? '').trim();
  const [hhStr, mmStr] = rawTime ? rawTime.split(':') : ['09', '00'];
  const hh = pad(parseStrictHour(hhStr, 9));
  const mm = pad(parseStrictMinute(mmStr, 0));
  const now = new Date();
  const y = now.getUTCFullYear();
  const mo = pad(now.getUTCMonth() + 1);
  const d = pad(now.getUTCDate());
  const dtStamp = `${y}${mo}${d}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const dtStart = `${y}${mo}${d}T${hh}${mm}00`;
  const titleRaw = reminder?.label?.[lang] || reminder?.title || (lang === 'en' ? 'BloomDay Reminder' : 'تذكير BloomDay');
  const summary = escapeICSText(titleRaw);
  const desc = escapeICSText(lang === 'en'
    ? 'Gentle daily nudge from BloomDay.'
    : 'تذكير لطيف يومي من تطبيق BloomDay.');
  const uidBase = String(reminder?.id || 'rem').replace(/[^a-zA-Z0-9_-]/g, '') || 'rem';
  const uid = `${uidBase}@bloomday.app`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BloomDay//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:BloomDay - ${summary}`,
    `DESCRIPTION:${desc}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');
}

/** @param {Reminder} reminder */
export function downloadICS(reminder, lang = 'ar') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return false;
  const ics = exportReminderICS(reminder, lang);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `bloomday-${reminder?.id || 'reminder'}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** @param {unknown} value */
function escapeICSText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * @param {Appointment} appt
 * @param {string} dateKey
 */
export function exportAppointmentICS(appt, dateKey, lang = 'ar') {
  const isAr = lang !== 'en';
  const now = new Date();
  const yNow = now.getUTCFullYear();
  const moNow = pad(now.getUTCMonth() + 1);
  const dNow = pad(now.getUTCDate());
  const dtStamp = `${yNow}${moNow}${dNow}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  const dk = isValidCalendarDate(String(dateKey ?? '')) ? String(dateKey) : `${yNow}-${moNow}-${dNow}`;
  const [yStr, mStr, dStr] = dk.split('-');

  /**
   * @param {unknown} raw
   * @param {number} fallbackH
   * @param {number} fallbackM
   */
  const parseHHMM = (raw, fallbackH, fallbackM) => {
    const m = String(raw ?? '').trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return { h: fallbackH, mi: fallbackM };
    return {
      h: parseStrictHour(m[1], fallbackH),
      mi: parseStrictMinute(m[2], fallbackM)
    };
  };

  const startT = parseHHMM(appt?.start ?? appt?.time, 9, 0);
  const startMinsTotal = startT.h * 60 + startT.mi;
  let endDk = dk;
  let endT;
  if (appt?.end && /^\d{1,2}:\d{2}$/.test(String(appt.end).trim())) {
    endT = parseHHMM(appt.end, (startT.h + 1) % 24, startT.mi);
    if (endT.h * 60 + endT.mi <= startMinsTotal) endDk = addDays(dk, 1);
  } else {
    const endTotal = startMinsTotal + 60;
    if (endTotal >= 1440) {
      endDk = addDays(dk, 1);
      endT = { h: Math.floor((endTotal - 1440) / 60), mi: endTotal % 60 };
    } else {
      endT = { h: Math.floor(endTotal / 60), mi: endTotal % 60 };
    }
  }

  const [eyStr, emStr, edStr] = endDk.split('-');
  const dtStart = `${yStr}${mStr}${dStr}T${pad(startT.h)}${pad(startT.mi)}00`;
  const dtEnd = `${eyStr}${emStr}${edStr}T${pad(endT.h)}${pad(endT.mi)}00`;

  const titleRaw = appt?.title ?? appt?.text ?? appt?.t ?? (isAr ? 'موعد BloomDay' : 'BloomDay Appointment');
  const summary = escapeICSText(String(titleRaw).trim() || (isAr ? 'موعد BloomDay' : 'BloomDay Appointment'));
  const locationRaw = String(appt?.location ?? appt?.loc ?? '').trim();
  const descRaw = String(appt?.note ?? appt?.notes ?? appt?.desc ?? (isAr ? 'موعد من تطبيق BloomDay.' : 'Scheduled in BloomDay.')).trim();
  const remMins = Math.max(0, Math.min(1440, Math.round(Number(appt?.reminderMins ?? 15) || 0)));
  const uidBase = String(appt?.id || `${dk}-${startT.h}${startT.mi}`).replace(/[^a-zA-Z0-9_-]/g, '') || 'appt';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BloomDay//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:appt-${uidBase}@bloomday.app`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${summary}`,
    `DESCRIPTION:${escapeICSText(descRaw)}`
  ];
  if (locationRaw) lines.push(`LOCATION:${escapeICSText(locationRaw)}`);
  lines.push(
    'BEGIN:VALARM',
    `TRIGGER:-PT${remMins}M`,
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );
  return lines.join('\r\n');
}

/**
 * @param {Appointment} appt
 * @param {string} dateKey
 */
export function downloadAppointmentICS(appt, dateKey, lang = 'ar') {
  if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return false;
  const ics = exportAppointmentICS(appt, dateKey, lang);
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeId = String(appt?.id || dateKey || 'appointment').replace(/[^a-zA-Z0-9_-]/g, '');
  a.href = url;
  a.download = `bloomday-appt-${safeId}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/* ============ 3. Evidence-Based Cycle Guidance, Tabbed Tracker, Calm Breathing & Calmer Perspective ============ */

/**
 * Evidence-based educational menstrual cycle phase guidance aligned with ACOG, WHO, and NHS.
 * Strictly keyed by canonical enum: 'menstrual' | 'follicular' | 'mid_cycle' | 'luteal' | 'overdue_needs_confirm'.
 * @param {'menstrual'|'follicular'|'mid_cycle'|'luteal'|'overdue_needs_confirm'|string} phaseKey
 * @param {string} [lang='ar']
 * @param {{ isIrregularPattern?: boolean, irregularReason?: string|null, cycleLength?: number, daysOverdue?: number }} [opts={}]
 */
export function getMedicalCycleGuidance(phaseKey, lang = 'ar', opts = {}) {
  const ar = lang !== 'en';
  const sourceNote = ar
    ? 'المصدر العلمي: إرشادات تثقيفية عامة متوافقة مع الكلية الأمريكية لأطباء النساء (ACOG)، منظمة الصحة العالمية (WHO)، وخدمة الصحة الوطنية البريطانية (NHS) — وليست تشخيصًا طبيًا.'
    : 'Source: General educational facts aligned with ACOG, WHO, and NHS guidance — not medical advice or a diagnosis.';
  const redFlags = ar
    ? [
      'نزيف غزير يستدعي تغيير الفوطة كل ساعة إلى ساعتين أو يستمر أكثر من 7–8 أيام.',
      'ألم شديد يمنعكِ من الأنشطة اليومية أو لا يخفّ بالراحة والمسكنات المعتادة.',
      'تكرّر دورات أقصر من 21 يومًا أو أطول من 35 يومًا (أو انقطاع غير مفسّر).',
      'نزيف بين الدورات أو دوار وحرارة مرتفعة أو احتمال حمل.'
    ]
    : [
      'Heavy bleeding soaking through a pad or tampon every 1–2 hours, or lasting over 7–8 days.',
      'Severe pain disrupting daily life or unresponsive to gentle rest and OTC relief.',
      'Repeated cycles shorter than 21 days or longer than 35 days (or unexplained missed periods).',
      'Bleeding between periods, fever, dizziness/fainting, or a missed period with pregnancy possibility.'
    ];

  const irregularAlert = opts?.isIrregularPattern
    ? (ar
      ? (opts.irregularReason === 'short_cycles'
        ? 'ملاحظة طبية هادئة: تظهر دوراتكِ الأخيرة أقصر من المعدل المعتاد (أقل من 21 يومًا، بينما المدى الشائع لدى البالغات 21–35 يومًا حسب ACOG/WHO). يستحق الأمر مراجعة طبيبة نساء للاطمئنان، خاصةً عند وجود إرهاق أو غزارة.'
        : opts.irregularReason === 'long_cycles'
          ? 'ملاحظة طبية هادئة: تظهر دوراتكِ الأخيرة أطول من المعدل المعتاد (أكثر من 35 يومًا، بينما المدى الشائع لدى البالغات 21–35 يومًا حسب ACOG/WHO). يُنصح بمناقشة النمط مع طبيبة نساء للاطمئنان.'
          : 'ملاحظة طبية هادئة: توجد فروق متكررة خارج المدى المعتاد (21–35 يومًا حسب ACOG/WHO). يمكنكِ حفظ السجل ومشاركته مع طبيبة نساء لتقييم أدق.')
      : (opts.irregularReason === 'short_cycles'
        ? 'Calm clinical note: Your recent logged cycles are shorter than the typical 21–35 day adult range (ACOG/WHO). Worth mentioning to a clinician, especially if paired with fatigue or heavy flow.'
        : opts.irregularReason === 'long_cycles'
          ? 'Calm clinical note: Your recent logged cycles are longer than the typical 21–35 day adult range (ACOG/WHO). Consider sharing this log with a clinician.'
          : 'Calm clinical note: Your recent logged intervals fall outside the typical 21–35 day range (ACOG/WHO). Sharing this log with a clinician can help clarify your pattern.'))
    : '';

  const phases = {
    menstrual: {
      days: ar ? 'الأيام 1–5 تقريبًا' : 'Approx. days 1–5',
      hormones: ar
        ? 'الإستروجين والبروجسترون في أدنى مستوياتهما؛ ينقبض الرحم بفعل البروستاجلاندين لتجديد بطانته.'
        : 'Estrogen and progesterone are lowest; prostaglandins gently contract the uterus to shed its lining.',
      title: ar ? 'مرحلة الحيض — دفء وتعويض هادئ' : 'Menstrual Phase — Warmth & Replenishing',
      body: ar
        ? 'انخفاض النشاط أو المغص الخفيف والانتفاخ أمور فسيولوجية طبيعية. الحرارة الموضعية الدافئة، الترطيب، والحركة الخفيفة تخفّف التقلصات بفاعلية مثبتة.'
        : 'Lower energy, mild cramping, and bloating are expected physiologic shifts. Local warmth, steady hydration, and gentle movement ease cramps.',
      nutrition: ar
        ? 'أطعمة غنية بالحديد مع فيتامين C لتعزيز الامتصاص (عدس، سبانخ، لحم خفيف، حمضيات)، وماء دافئ وشوربات.'
        : 'Iron-rich foods paired with vitamin C (lentils, spinach, lean protein, citrus) plus warm hydrating soups and fluids.',
      movementSleep: ar
        ? 'مشي هادئ أو إطالة لطيفة عند الراحة، ونوم إضافي 30–60 دقيقة إن طلب جسمكِ ذلك.'
        : 'Gentle walking or light stretching if comfortable, plus 30–60 extra minutes of sleep when fatigued.',
      tips: ar
        ? [
          'قربة ماء دافئة على أسفل البطن أو الظهر لتهدئة التقلصات.',
          'ركّزي على الحديد + فيتامين C والترطيب المستمر بالماء أو الأعشاب.',
          'خفّفي التمارين الشاقة إلى مشي هادئ أو إطالة مريحة.'
        ]
        : [
          'Use a warm pack on the lower abdomen or back to soothe cramps.',
          'Pair iron-rich meals with vitamin C and steady fluids.',
          'Favor gentle walking, light stretching, and guilt-free rest.'
        ]
    },
    follicular: {
      days: ar ? 'تقريبًا بعد الحيض وحتى ما قبل منتصف الدورة' : 'Approx. post-period until mid-cycle',
      hormones: ar
        ? 'يحفّز هرمون FSH نمو الجريبات المبيضية ويرتفع الإستروجين تدريجيًا لإعادة بناء بطانة الرحم.'
        : 'FSH stimulates ovarian follicles while estrogen rises steadily to rebuild the uterine lining.',
      title: ar ? 'المرحلة الجريبية — تعلّم ونشاط متجدّد' : 'Follicular Phase — Renewed Clarity',
      body: ar
        ? 'غالبًا يتحسّن الانتباه والمزاج والتحمّل البدني مع ارتفاع الإستروجين تدريجيًا، مع بقاء اختلاف التجربة طبيعيًا بين كل امرأة وأخرى.'
        : 'Focus, mood, and physical stamina often climb as estrogen rises, though day-to-day experience varies naturally.',
      nutrition: ar
        ? 'بروتين متوازن، خضروات ورقية، ألياف، ودهون صحية لدعم الطاقة المستقرة وترميم مخزون الحديد بعد الحيض.'
        : 'Balanced protein, leafy greens, fiber, and healthy fats to support steady energy and replenish post-period iron.',
      movementSleep: ar
        ? 'وقت ملائم لتمارين القوة أو الكارديو المعتدل والمذاكرة العميقة، مع نوم منتظم.'
        : 'Good window for moderate strength or cardio and deep learning, supported by consistent sleep.',
      tips: ar
        ? [
          'ابدئي المهام التي تتطلب تركيزًا أو بناء عادة جديدة وفق راحتكِ.',
          'حافظي على وجبات غنية بالبروتين والألياف والماء.',
          'أضيفي نشاطًا حركيًا متدرجًا يحافظ على نشاطكِ.'
        ]
        : [
          'Schedule focused learning or habit-building as energy allows.',
          'Keep meals steady with protein, fiber, and water.',
          'Build progressive movement while honoring recovery.'
        ]
    },
    mid_cycle: {
      days: ar ? 'تقريبًا منتصف الدورة (قد يختلف التوقيت)' : 'Approx. mid-cycle (timing varies)',
      hormones: ar
        ? 'يصل الإستروجين لذروته ثم يحدث ارتفاع سريع في هرمون LH يطلق البويضة. تقدير التقويم لا يؤكد الإباضة ولا يُستخدم لمنع الحمل.'
        : 'Estrogen peaks and a rapid LH surge triggers ovulation. Calendar estimates cannot confirm ovulation or serve as contraception.',
      title: ar ? 'منتصف الدورة — توازن وترطيب' : 'Mid-Cycle — Hydration & Balance',
      body: ar
        ? 'تشعر كثيرات بنشاط بدني واجتماعي أكبر، وقد يظهر ألم خفيف عابر في أحد جانبي أسفل البطن لبضع ساعات.'
        : 'Many notice higher energy and sociability; a brief mild one-sided lower abdominal twinge can occur normally.',
      nutrition: ar
        ? 'ماء كافٍ وإلكتروليتات طبيعية، ألياف، وفواكه وخضروات ملونة غنية بمضادات الأكسدة.'
        : 'Plenty of water, fiber, and colorful fruits and vegetables rich in antioxidants.',
      movementSleep: ar
        ? 'حافظي على الإحماء الجيد قبل أي تمرين نشيط، وامنحي نفسكِ نومًا هادئًا ثابتًا.'
        : 'Warm up well before vigorous workouts and maintain steady, restful sleep.',
      tips: ar
        ? [
          'تذكّري أن التقدير الزمني إرشادي فقط وليس مؤشر خصوبة دقيقًا.',
          'أكثري من الماء والخضروات الطازجة والألياف.',
          'إن ظهر ألم جانبي حاد أو مستمر، استشيري طبيبة مختصة.'
        ]
        : [
          'Remember calendar estimates are informational, not fertility tracking.',
          'Prioritize steady hydration, fiber, and colorful whole foods.',
          'Seek medical care for sharp, persistent, or worsening pelvic pain.'
        ]
    },
    luteal: {
      days: ar ? 'تقريبًا آخر 12–14 يومًا قبل الدورة التالية' : 'Approx. final 12–14 days before next period',
      hormones: ar
        ? 'يرتفع البروجسترون بعد الإباضة لتهيئة البطانة ثم ينخفض مع الإستروجين إذا لم يحدث حمل، ما يفسّر تغيّرات ما قبل الدورة.'
        : 'Progesterone rises after ovulation, then both progesterone and estrogen fall if no pregnancy occurs, driving typical pre-period shifts.',
      title: ar ? 'المرحلة الأصفرية — تهدئة ودعم المزاج' : 'Luteal Phase — Pace & Nourish',
      body: ar
        ? 'زيادة الشهية الخفيفة، احتباس السوائل، الصداع أو حساسية المزاج استجابات هرمونية شائعة جدًا (PMS). تنظيم الأكل والنوم يخفّف حدّتها بوضوح.'
        : 'Mild cravings, water retention, headaches, or mood sensitivity are very common pre-period responses eased by steady nutrition and sleep.',
      nutrition: ar
        ? 'كربوهيدرات معقدة (شوفان، حبوب كاملة، بطاطا)، مغنيسيوم (مكسرات، بذور، شوكولاتة داكنة)، وتقليل الملح الزائد والكافيين.'
        : 'Complex carbohydrates (oats, whole grains, sweet potato), magnesium (nuts, seeds, dark chocolate), and moderated salt and caffeine.',
      movementSleep: ar
        ? 'قسّمي المهام، مارسي حركة معتدلة كالمشي أو اليوغا، وثبّتي روتين تهدئة قبل النوم.'
        : 'Keep workouts moderate (walking, mobility), break tasks smaller, and protect a calm bedtime wind-down.',
      tips: ar
        ? [
          'تناولي كربوهيدرات معقدة ومصادر مغنيسيوم بدل تخطّي الوجبات.',
          'خفّفي الملح والكافيين لتقليل الانتفاخ والأرق والتوتر.',
          'استخدمي تنفس 4-4-6 أو راحة 5-4-3-2-1 عند حساسية المزاج.'
        ]
        : [
          'Choose steady complex carbs and magnesium-rich foods instead of skipping meals.',
          'Ease back on excess salt and caffeine to reduce bloating and restlessness.',
          'Use calm breathing or grounding breaks if mood feels tender.'
        ]
    },
    overdue_needs_confirm: {
      days: ar ? 'تجاوز الموعد التقديري — يحتاج تأكيدكِ' : 'Past expected date — needs confirmation',
      hormones: ar
        ? 'يتغيّر توقيت الإباضة من شهر لآخر بسبب التوتر، قلة النوم، السفر، تغيّر الوزن أو التمارين، أو تغيّرات هرمونية — لذا لا نفترض بداية دورة تلقائيًا.'
        : 'Ovulation timing shifts naturally with stress, sleep, travel, weight or exercise changes, or hormonal factors — so the app never auto-restarts at Day 1.',
      title: ar ? 'الموعد التقديري مرّ — تأكّدي بلطف' : 'Expected Date Passed — Check In Gently',
      body: ar
        ? 'تأخر بضعة أيام عن التقدير أمر شائع جدًا. يمكنكِ تسجيل البداية الفعلية إن بدأت، أو الانتظار والمتابعة مع مراجعة العوامل اليومية كالنوم والتوتر.'
        : 'A delay of several days is very common. Log the actual start date when it begins, or keep tracking calmly while noting sleep, stress, or routine shifts.',
      nutrition: ar
        ? 'وجبات منتظمة ومتوازنة، ترطيب جيد، وتقليل الكافيين الزائد لدعم التوازن الجسدي وتخفيف التوتر.'
        : 'Regular balanced meals, hydration, and gentle caffeine moderation to support recovery from stress.',
      movementSleep: ar
        ? 'أعطي الأولوية لنوم منتظم (7–9 ساعات) وحركة لطيفة بدون إجهاد زائد.'
        : 'Prioritize consistent sleep (7–9 hours) and low-stress movement.',
      tips: ar
        ? [
          'سجّلي التاريخ الفعلي بمجرد بدء الدورة حتى تتحسّن الدقة تلقائيًا.',
          'إن وُجد احتمال حمل وتأخرت الدورة، يُنصح بإجراء اختبار حمل.',
          'إن تأخرت أكثر من المعتاد أو تكرّر الغياب، راجعي طبيبة نساء.'
        ]
        : [
          'Log the actual start date when it arrives to recalibrate your weighted average.',
          'If pregnancy is possible, consider a home pregnancy test.',
          'Consult a clinician if delay persists or missed cycles repeat.'
        ]
    }
  };

  /** @type {Record<string, keyof typeof phases>} */
  const aliasMap = {
    menstrual: 'menstrual',
    follicular: 'follicular',
    mid_cycle: 'mid_cycle',
    ovulatory: 'mid_cycle',
    luteal: 'luteal',
    overdue_needs_confirm: 'overdue_needs_confirm',
    overdue: 'overdue_needs_confirm'
  };
  const key = aliasMap[String(phaseKey || '').trim().toLowerCase()] || 'follicular';
  const entry = phases[key];
  return {
    phase: key,
    phaseKey: key,
    ...entry,
    redFlags,
    irregularAlert,
    sourceNote,
    disclaimer: sourceNote
  };
}

/**
 * Render a clean 3-tab period tracker UI so the sheet stays calm and scannable:
 * Tab 1: اليوم والمرحلة | Tab 2: تسجيل وتعديل | Tab 3: السجل الطبي
 * @param {{
 *   wellness: Wellness,
 *   todayKey: string,
 *   lang?: string,
 *   activeTab?: 'today'|'log'|'history',
 *   esc?: (s:any)=>string,
 *   tr?: (k:string, vars?:Record<string,any>)=>string,
 *   fmtDateShort?: (k:string, lang:string)=>string
 * }} params
 */
export function renderPeriodTrackerTabbedHtml(params) {
  const {
    wellness,
    todayKey,
    lang = 'ar',
    activeTab = 'today',
    esc = escHtml,
    tr = (k) => k,
    fmtDateShort = (k) => String(k)
  } = params;
  const ar = lang !== 'en';
  const cy = getCycleStatus(wellness, todayKey, lang);
  const stats = computeCycleStats(wellness, isValidCalendarDate(String(todayKey)) ? todayKey : undefined);
  const todayLog = cy?.todayLog || getTodayCycleLog(wellness, todayKey);
  const starts = stats.eligibleStarts.slice().reverse();
  const phaseKey = cy && ['menstrual', 'follicular', 'mid_cycle', 'luteal', 'overdue_needs_confirm'].includes(cy.phase)
    ? cy.phase
    : (cy?.status === 'overdue_needs_confirm' ? 'overdue_needs_confirm' : 'follicular');
  const mg = getMedicalCycleGuidance(phaseKey, lang, {
    isIrregularPattern: stats.isIrregularPattern,
    irregularReason: stats.irregularReason,
    cycleLength: stats.effectiveCycleLength,
    daysOverdue: cy?.daysOverdue || 0
  });
  const symptomLogs = wellness?.symptomLogs && typeof wellness.symptomLogs === 'object' ? wellness.symptomLogs : {};
  const recentSymDays = Object.keys(symptomLogs).filter(isValidCalendarDate).sort().reverse().slice(0, 6);
  const flowLabel = (/** @type {string} */ fid) => CYCLE_FLOWS.find(f => f.id === fid)?.[ar ? 'ar' : 'en'] || fid;
  const symLabel = (/** @type {string} */ sid) => {
    const s = CYCLE_SYMPTOMS.find(x => x.id === sid);
    return s ? `${s.icon} ${s[ar ? 'ar' : 'en']}` : sid;
  };
  const tab = ['today', 'log', 'history'].includes(activeTab) ? activeTab : 'today';

  const statusBlock = cy ? (
    cy.day == null
      ? `<b style="font-size:1.05rem">${esc(cy.phaseLabel)}</b><p class="tiny" style="margin-top:6px">${esc(cy.promptMessage || cy.tip)}</p>`
      : `<b style="font-size:1.1rem">${esc(tr('cycleDayBadge', { d: cy.day, p: cy.phaseLabel }))}</b>
         ${cy.nextPeriodKey && cy.daysUntilNext != null ? `<p class="tiny muted" style="margin-top:4px">${esc(tr('cycleNext', { date: fmtDateShort(cy.nextPeriodKey, lang), n: cy.daysUntilNext }))}</p>` : ''}
         <p class="tiny" style="margin-top:6px">${esc(cy.tip)}</p>`
  ) : `<p class="tiny muted">${esc(tr('cycleEmpty'))}</p>`;

  const avgNote = stats.usedWeightedAverage
    ? (ar ? `متوسط مرجّح من ${stats.intervalsCount} دورات (${stats.effectiveCycleLength} يومًا)` : `Weighted average of ${stats.intervalsCount} cycles (${stats.effectiveCycleLength}d)`)
    : (ar ? `القيمة الافتراضية المعتادة (${stats.effectiveCycleLength} يومًا)` : `Default baseline (${stats.effectiveCycleLength}d)`);

  return `<div class="cycle-tabs-wrap">
    <div class="seg" role="tablist" style="margin:10px 0 12px">
      <button type="button" role="tab" data-pt-tab="today" aria-selected="${tab === 'today'}">${esc(ar ? 'اليوم والمرحلة' : 'Today & Phase')}</button>
      <button type="button" role="tab" data-pt-tab="log" aria-selected="${tab === 'log'}">${esc(ar ? 'تسجيل وتعديل' : 'Log & Edit')}</button>
      <button type="button" role="tab" data-pt-tab="history" aria-selected="${tab === 'history'}">${esc(ar ? 'السجل الطبي' : 'Medical Log')}</button>
    </div>

    <div data-pt-pane="today" ${tab !== 'today' ? 'hidden' : ''}>
      <div class="cycle-card">${statusBlock}</div>
      ${cy?.scheduleAdvice ? `<div class="period-schedule-box"><b>${esc(tr('periodScheduleLabel'))}:</b><br>${esc(cy.scheduleAdvice)}</div>` : ''}
      ${mg.irregularAlert ? `<div class="module-card" style="margin:10px 0;border-color:color-mix(in srgb,#C96B84 55%,var(--line))"><p class="tiny" style="margin:0">${esc(mg.irregularAlert)}</p></div>` : ''}
      <div class="module-card" id="medCycleGuide" style="margin:10px 0;display:grid;gap:6px">
        <b>${esc(mg.title)} <span class="tiny muted">(${esc(mg.days)})</span></b>
        <p class="tiny" style="margin:0"><b>${esc(ar ? 'الهرمونات:' : 'Hormones:')}</b> ${esc(mg.hormones)}</p>
        <p class="tiny muted" style="margin:0">${esc(mg.body)}</p>
        <p class="tiny" style="margin:0"><b>${esc(ar ? 'التغذية والترطيب:' : 'Nutrition & Hydration:')}</b> ${esc(mg.nutrition)}</p>
        <p class="tiny" style="margin:0"><b>${esc(ar ? 'الحركة والنوم:' : 'Movement & Sleep:')}</b> ${esc(mg.movementSleep)}</p>
        <ul style="margin:2px 0 0;padding-inline-start:1.2rem;font-size:.83rem">${mg.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
        <small class="tiny muted">${esc(mg.sourceNote)}</small>
      </div>
    </div>

    <div data-pt-pane="log" ${tab !== 'log' ? 'hidden' : ''}>
      <h3 style="margin:4px 0 6px;font-size:.96rem">${esc(tr('periodFlowTitle'))}</h3>
      <div class="flow-seg">${CYCLE_FLOWS.map(fl => `<button type="button" data-cy-flow="${esc(fl.id)}" aria-pressed="${todayLog.flow === fl.id}">${esc(fl[ar ? 'ar' : 'en'])}</button>`).join('')}</div>
      <h3 style="margin:12px 0 6px;font-size:.96rem">${esc(tr('periodSymptomsTitle'))}</h3>
      <div class="sym-grid">${CYCLE_SYMPTOMS.map(sym => `<button type="button" class="sym-chip" data-cy-sym="${esc(sym.id)}" aria-pressed="${todayLog.symptoms.includes(sym.id)}"><span>${sym.icon}</span><span>${esc(sym[ar ? 'ar' : 'en'])}</span></button>`).join('')}</div>
      <div class="actionrow" style="margin:12px 0">
        <button type="button" class="btn sm" id="cyLogToday">${esc(tr('cycleLogToday'))}</button>
        <input type="date" id="cyDateIn" class="rem-time" value="${esc(todayKey)}">
        <button type="button" class="btn soft sm" id="cyLogBtn">${esc(tr('add'))}</button>
      </div>
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0">
        <div class="field" style="margin:0"><label for="cyLen">${esc(tr('cycleLength'))}</label><input id="cyLen" class="inp num" type="number" min="21" max="35" value="${stats.typicalDefaultCycleLength}"></div>
        <div class="field" style="margin:0"><label for="cyPLen">${esc(tr('periodLength'))}</label><input id="cyPLen" class="inp num" type="number" min="2" max="10" value="${stats.periodLength}"></div>
      </div>
      <p class="tiny muted" style="margin-top:4px">${esc(avgNote)}</p>
    </div>

    <div data-pt-pane="history" ${tab !== 'history' ? 'hidden' : ''}>
      <div class="module-card" style="display:grid;gap:6px;margin-bottom:10px">
        <b>${esc(ar ? 'ملخص النمط الطبي' : 'Clinical Pattern Summary')}</b>
        <span class="tiny">${esc(avgNote)}</span>
        <span class="tiny">${esc(ar ? `طول الحيض المعتاد: ${stats.periodLength} أيام · التفاوت: ${stats.variabilityDays} يومًا` : `Typical period: ${stats.periodLength}d · Variation: ${stats.variabilityDays}d`)}</span>
        <span class="tiny">${esc(stats.isIrregularPattern ? (ar ? 'الحالة: يُنصح بمراجعة طبيبة لوجود تفاوت متكرر خارج 21–35 يومًا.' : 'Pattern: Outside typical 21–35d range — worth discussing with a clinician.') : (ar ? 'الحالة: ضمن النمط الشائع أو ما زالت البيانات قيد البناء.' : 'Pattern: Within typical range or gathering more logs.'))}</span>
      </div>
      <h3 style="margin:8px 0 6px;font-size:.95rem">${esc(tr('cycleHistory'))}</h3>
      ${starts.length ? `<div class="mem-list">${starts.slice(0, 12).map(d => `<span class="mem-chip">${esc(d)}<button type="button" data-cy-rm="${esc(d)}">×</button></span>`).join('')}</div>` : `<p class="tiny muted">${esc(ar ? 'لا توجد تواريخ بداية مسجّلة بعد.' : 'No start dates logged yet.')}</p>`}
      ${recentSymDays.length ? `<h3 style="margin:12px 0 6px;font-size:.95rem">${esc(ar ? 'آخر الأعراض المسجّلة' : 'Recent Symptom Logs')}</h3><div style="display:grid;gap:6px">${recentSymDays.map(dk => {
        const entry = getTodayCycleLog(wellness, dk);
        const parts = [];
        if (entry.flow) parts.push(flowLabel(entry.flow));
        if (entry.symptoms.length) parts.push(entry.symptoms.map(symLabel).join(' · '));
        return parts.length ? `<div class="subtle-row"><b class="tiny">${esc(dk)}</b><span class="tiny muted">${esc(parts.join(' — '))}</span></div>` : '';
      }).join('')}</div>` : ''}
      <div class="module-card" style="margin-top:12px;display:grid;gap:6px">
        <b>${esc(ar ? 'متى يُنصح باستشارة الطبيبة؟' : 'When to consult a clinician')}</b>
        <ul style="margin:0;padding-inline-start:1.2rem;font-size:.82rem">${mg.redFlags.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        <small class="tiny muted">${esc(mg.sourceNote)}</small>
      </div>
      <div class="actionrow" style="margin-top:12px"><button type="button" class="btn soft sm" id="cyAskAi">${esc(tr('periodAskAi'))}</button></div>
    </div>
  </div>`;
}

/**
 * Mount interactive tab switching inside a period tracker container.
 * @param {HTMLElement|null} rootEl
 */
export function mountPeriodTrackerTabs(rootEl) {
  if (!rootEl) return;
  const tabs = rootEl.querySelectorAll('[data-pt-tab]');
  const panes = rootEl.querySelectorAll('[data-pt-pane]');
  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = /** @type {HTMLElement} */ (btn).dataset.ptTab || 'today';
      tabs.forEach(t => t.setAttribute('aria-selected', String(t === btn)));
      panes.forEach(p => {
        /** @type {HTMLElement} */ (p).hidden = /** @type {HTMLElement} */ (p).dataset.ptPane !== target;
      });
    });
  });
}

export const REFRAME_CATEGORIES = [
  { id: 'anxious', ar: 'قلق وتوتر', en: 'Anxiety' },
  { id: 'behind', ar: 'ضغط وتأخر', en: 'Overwhelm' },
  { id: 'selfdoubt', ar: 'لطف مع النفس', en: 'Self-Kindness' },
  { id: 'exhausted', ar: 'إرهاق وراحة', en: 'Rest & Energy' },
  { id: 'social', ar: 'مقارنة وحدود', en: 'Boundaries' },
  { id: 'hope', ar: 'توازن وأمل', en: 'Grounding & Hope' }
];

export const REFRAME_LIBRARY = [
  // anxious (5)
  { id: 'r01', cat: 'anxious', ar: { t: 'ماذا أعرف يقينًا الآن؟', b: 'التوتر يقدّم أسوأ احتمال وكأنه مؤكد. فرّقي بهدوء بين ما حدث فعلًا الآن وبين ما يتوقعه القلق فقط.' }, en: { t: 'What is true right now?', b: 'Anxiety presents the worst case as a certainty. Separate what is actually happening today from what worry is guessing.' } },
  { id: 'r02', cat: 'anxious', ar: { t: 'المشاعر ترتفع ثم تهدأ', b: 'تسارع القلب والقلق استجابة جسدية مؤقتة وليست أمرًا دائمًا. زفير أبطأ من الشهيق يساعد الجهاز العصبي على الهدوء.' }, en: { t: 'Feelings crest and settle', b: 'A racing mind is a temporary body surge, not a permanent state. A longer, slower exhale signals safety.' } },
  { id: 'r03', cat: 'anxious', ar: { t: 'لا داعي لحل الغد الليلة', b: 'المطلوب منكِ فقط ما يناسب هذه الساعة. القرارات المؤجلة ستكون أوضح وأهدأ بعد قسط من النوم.' }, en: { t: 'Tomorrow can wait until morning', b: 'You only need to handle this single hour. Pending decisions look clearer after real rest.' } },
  { id: 'r04', cat: 'anxious', ar: { t: 'الغموض ليس خطرًا مؤكدًا', b: 'حين تغيب بعض التفاصيل، يملأ العقل الفراغ بالخوف. يكفي أن تعتمدي خطوة صغيرة تملكينها الآن.' }, en: { t: 'Unanswered is not unsafe', b: 'When details are missing, the mind drafts scary endings. Anchor in one small step you actually control today.' } },
  { id: 'r05', cat: 'anxious', ar: { t: 'أرخي جسدكِ أولًا', b: 'أسندي قدميكِ جيدًا على الأرض، أرخي فكّكِ وكتفيكِ، ثم أعيدي قراءة الموقف بنَفَس أهدأ.' }, en: { t: 'Steady the body first', b: 'Plant both feet, soften your jaw, lower your shoulders. The mind softens once the body feels supported.' } },
  // behind (5)
  { id: 'r06', cat: 'behind', ar: { t: 'أصغر بداية تفكّ الجمود', b: 'اختاري مهمة واحدة واضحة لخمس دقائق فقط؛ البدء بهدوء أيسر كثيرًا من محاولة إنهاء القائمة دفعة واحدة.' }, en: { t: 'Start with five gentle minutes', b: 'Pick one clear piece for five minutes. Motion is far easier than waiting to feel ready for the whole list.' } },
  { id: 'r07', cat: 'behind', ar: { t: 'ليس كل موعد عاجلًا حقًا', b: 'اسألي نفسكِ بصدق: ما الذي يتضرر فعلًا لو تأجّل للغد؟ التخفيف الواعي يفتح مساحة للتنفس والإتقان.' }, en: { t: 'Sort urgent from noisy', b: 'Ask honestly what truly breaks if it moves to tomorrow. Choosing wisely saves room for what matters.' } },
  { id: 'r08', cat: 'behind', ar: { t: 'المقدار المتاح اليوم يساوي إنجازًا', b: 'إنجاز 20% من خطة كبيرة يحفظ استمراريتكِ ويخفف ثقل الغد، بخلاف انتظار يوم مثالي قد يتأخر.' }, en: { t: 'Partial work still moves forward', b: 'Finishing twenty percent keeps your momentum alive and lightens tomorrow far more than waiting for perfection.' } },
  { id: 'r09', cat: 'behind', ar: { t: 'تعديل الخطة قرار ناضج', b: 'إعادة جدولة مهامكِ لتناسب طاقتكِ وظروفكِ الحالية ليست فشلًا؛ إنها إدارة واقعية تحميكِ من الاحتراق.' }, en: { t: 'Re-planning is practical care', b: 'Adjusting a schedule to match real capacity is smart stewardship, not giving up.' } },
  { id: 'r10', cat: 'behind', ar: { t: 'أوقاتكِ ليست نسخة من وقت غيركِ', b: 'تختلف الموارد والمسؤوليات من شخص لآخر. الوتيرة التي تحفظ سلامتكِ وعافيتكِ هي الوتيرة الصحيحة لكِ.' }, en: { t: 'Honor your real bandwidth', b: 'Responsibilities and energy differ widely. A pace that keeps you well is a sustainable pace.' } },
  // selfdoubt (5)
  { id: 'r11', cat: 'selfdoubt', ar: { t: 'تحدّثي مع نفسكِ بنبرة عادلة', b: 'هل كنتِ ستقولين هذه القسوة لصديقة تحبينها في نفس الموقف؟ التقدير والوضوح أصدق من اللوم.' }, en: { t: 'Speak with fair warmth', b: 'Would you judge a close friend this sharply for the same slip? Fair kindness guides better than shame.' } },
  { id: 'r12', cat: 'selfdoubt', ar: { t: 'النقص في البداية أمر متوقع', b: 'كل مهارة أتقنتِها كانت غير مريحة في أولها. الارتباك الآن يعني أنكِ تبنين خبرة جديدة فعلًا.' }, en: { t: 'Awkwardness belongs to learning', b: 'Every skill you now do easily felt clumsy at first. Stumbling means you are actively building fluency.' } },
  { id: 'r13', cat: 'selfdoubt', ar: { t: 'أنتِ أكبر من خطأ واحد', b: 'تصرف أو نتيجة لم تعجبكِ تعطي معلومة لتحسين القادم، ولا تلغي كل ما أحسنتِه سابقًا.' }, en: { t: 'One outcome is not your whole story', b: 'A disappointing result offers useful feedback without erasing your effort, care, or past wins.' } },
  { id: 'r14', cat: 'selfdoubt', ar: { t: 'تذكّري صعوبة تجاوزتِها من قبل', b: 'فكّري بموقف قديم أقلقكِ كثيرًا ومع ذلك استطعتِ عبوره. هذه التجربة دليل عملي على قدرتكِ.' }, en: { t: 'Check your own track record', b: 'Recall a past season that once felt too heavy — yet you made it through. That resilience is still yours.' } },
  { id: 'r15', cat: 'selfdoubt', ar: { t: 'الصرامة الزائدة تُتعب ولا تُطوّر', b: 'التركيز على التحسّن الهادئ يمنحكِ شجاعة لتكرار المحاولة، بينما جلد الذات يستهلك طاقتكِ.' }, en: { t: 'Harsh criticism drains energy', b: 'Calm curiosity helps you try again; constant self-blame only steals the strength you need.' } },
  // exhausted (5)
  { id: 'r16', cat: 'exhausted', ar: { t: 'التعب رسالة احتياج حقيقية', b: 'الشعور بالإنهاك ليس تقصيرًا في الإرادة؛ هو إشارة طبيعية بأن جسمكِ أو ذهنكِ يحتاج ماءً وغذاءً ونومًا.' }, en: { t: 'Tiredness is a real signal', b: 'Fatigue is not a character flaw. It is a clear reminder that your body needs water, fuel, or sleep.' } },
  { id: 'r17', cat: 'exhausted', ar: { t: 'اختصري يومكِ إلى الأساسيات', b: 'اختاري أولوية واحدة لا غنى عنها اليوم، وأجّلي الكماليات إلى يوم تكونين فيه أكثر راحة.' }, en: { t: 'Pare today down to essentials', b: 'Choose the single priority that genuinely matters today and leave optional extras for a rested day.' } },
  { id: 'r18', cat: 'exhausted', ar: { t: 'الراحة المبكرة توفّر تعب الغد', b: 'أخذ استراحة قصيرة الآن أو النوم أبكر ساعة يمنحكِ تركيزًا أوضح ومزاجًا أهدأ غدًا.' }, en: { t: 'Early rest pays tomorrow back', b: 'Stopping to recharge now returns clearer focus and steadier energy tomorrow.' } },
  { id: 'r19', cat: 'exhausted', ar: { t: 'الطاقة ليست خطًا ثابتًا', b: 'النوم والهرمونات والعمل والضغط النفسي تغيّر نشاطنا يوميًا. قبول الأيام الهادئة يحافظ على توازنكِ.' }, en: { t: 'Capacity fluctuates naturally', b: 'Sleep, stress, hormones, and workload shift energy daily. Planning softly on low days is realistic.' } },
  { id: 'r20', cat: 'exhausted', ar: { t: 'العناية البسيطة تكفي هذا المساء', b: 'وجبة دافئة، رشفتا ماء، وترتيب نوم مريح ليست تفاصيل ثانوية — هي أساس تعافيكِ.' }, en: { t: 'Basics count as real care', b: 'A warm meal, steady water, and comfortable sleep are meaningful wins when you feel depleted.' } },
  // social (5)
  { id: 'r21', cat: 'social', ar: { t: 'لا تقارني يومكِ الكامل بلقطة منتقاة', b: 'ما يُعرض أمامكِ غالبًا لحظة منسّقة بعد جهد وتقلّبات لا ترينها. حياتكِ الواقعية لا تحتاج تجميلًا لتكون قيّمة.' }, en: { t: 'Skip unfair snapshots', b: 'People usually share polished moments, not the messy days behind them. Real life needs no highlight filter.' } },
  { id: 'r22', cat: 'social', ar: { t: 'مساحات النجاح تتّسع للجميع', b: 'تقدّم شخص آخر لا يغلق فرصكِ ولا يقلّل من جهدكِ؛ كل مسار له وقته ومكانه.' }, en: { t: 'There is room for your path too', b: 'Someone else reaching a milestone does not narrow your own possibilities or diminish your work.' } },
  { id: 'r23', cat: 'social', ar: { t: 'الرفض المهذّب يحفظ المودة والهدوء', b: 'يمكنكِ الاعتذار بلطف عمّا يفوق قدرتكِ الآن دون تبرير مطوّل أو شعور بالذنب.' }, en: { t: 'Kind limits protect relationships', b: 'A polite, brief no when you are stretched prevents resentment and protects your peace.' } },
  { id: 'r24', cat: 'social', ar: { t: 'الوضوح أرحم من التوقّع الصامت', b: 'طلب المساعدة أو شرح ما أزعجكِ بكلمات هادئة يخفّف سوء الفهم أكثر من الاحتفاظ به وحدكِ.' }, en: { t: 'Clear words beat quiet guessing', b: 'Saying calmly what you need clears up misunderstandings faster than hoping others guess.' } },
  { id: 'r25', cat: 'social', ar: { t: 'اختاري الرفقة التي تريح قلبكِ', b: 'ليست كل جلسة أو محادثة تستحق استنزافكِ؛ اقتربي ممّن يصغون باحترام ويحفظون حدودكِ.' }, en: { t: 'Invest where respect lives', b: 'Steady, caring connections refill you; step back calmly from interactions that leave you drained.' } },
  // hope (5)
  { id: 'r26', cat: 'hope', ar: { t: 'الفصل الصعب لا يصف الكتاب كله', b: 'هذا اليوم ثقيل الآن، لكنكِ لستِ عالقة فيه؛ الظروف تتغيّر والخطوات الصغيرة تتراكم بهدوء.' }, en: { t: 'One hard chapter is not the book', b: 'Today feels heavy, yet seasons shift and small steady choices accumulate quietly.' } },
  { id: 'r27', cat: 'hope', ar: { t: 'التقدّم الهادئ يدوم أطول', b: 'لا يلزم تغيير كل شيء بين ليلة وضحاها؛ عادة واحدة لطيفة متكرّرة أثرها أعمق من اندفاع مرهق.' }, en: { t: 'Quiet progress lasts longer', b: 'You do not need an overnight overhaul. One manageable habit kept softly outlasts exhausting bursts.' } },
  { id: 'r28', cat: 'hope', ar: { t: 'يمكنكِ بدء الصفحة من جديد الآن', b: 'الفرصة الثانية لا تنتظر بداية الأسبوع ولا أول الشهر؛ نفس هادئ واحد الآن يكفي لبداية جديدة.' }, en: { t: 'You can reset mid-day', b: 'A fresh start does not wait for a new month. One slow breath right now begins again.' } },
  { id: 'r29', cat: 'hope', ar: { t: 'مسموح طلب السند عند الحاجة', b: 'مشاركة ما تشعرين به مع شخص موثوق أو مختص خطوة شجاعة تخفف الحمل وتوسّع الرؤية.' }, en: { t: 'Support makes heavy loads lighter', b: 'Reaching out to someone you trust or a professional is practical strength, never weakness.' } },
  { id: 'r30', cat: 'hope', ar: { t: 'امنحي نفسكِ لحظة تقدير صادقة', b: 'وقوفكِ الآن لترتيب أفكاركِ والبحث عن هدوئكِ دليل واضح أنكِ تعتنين بنفسكِ بوعي وصدق.' }, en: { t: 'Notice the care you already show', b: 'Pausing right now to calm your thoughts is proof that you are actively looking after yourself.' } }
];

export function calmBreathingHTML(lang = 'ar') {
  const isAr = lang !== 'en';
  const restSteps = isAr
    ? [
      ['5', '5 أشياء ترينها حولكِ الآن', 'لاحظي ألوانها وتفاصيلها بهدوء لتعيدي ذهنكِ إلى اللحظة الحالية.'],
      ['4', '4 أشياء تشعرين بملامستها', 'قدماكِ على الأرض، ظهركِ على الكرسي، ملمس القماش أو كوب دافئ.'],
      ['3', '3 أصوات هادئة تسمعينها', 'أصوات قريبة أو بعيدة، لاحظيها بهدوء دون استعجال.'],
      ['2', 'نفسان عميقان بطيئان', 'شهيق هادئ من الأنف، ثم زفير أطول مع إرخاء كتفيكِ وفكّكِ.'],
      ['1', 'شيء واحد لطيف تهدينه لنفسكِ الآن', 'رشفة ماء أو جملة مشجعة واحدة قبل أن تكملي يومكِ.']
    ]
    : [
      ['5', '5 things you can see', 'Notice their colors and details calmly to bring your mind back to right now.'],
      ['4', '4 things you can feel', 'Your feet on the floor, your back on the chair, soft fabric, or a warm cup.'],
      ['3', '3 sounds you can hear', 'Listen softly for three distinct sounds, near or far, without rushing.'],
      ['2', '2 slow, deep breaths', 'Gentle inhale through your nose, then a longer exhale as your shoulders drop.'],
      ['1', '1 kind anchor for yourself', 'A sip of water or one warm encouraging sentence before continuing your day.']
    ];

  return `
    <style class="bd-rf-v12-style">
      .bd-rf-v12{display:grid;gap:12px;margin-top:8px}
      .bd-rf-v12 .rf-card-v12{display:grid;gap:6px;padding:14px;border-radius:16px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);cursor:pointer;position:relative;overflow-wrap:anywhere;word-break:normal;height:auto;min-height:0;transition:border-color .18s ease,background-color .18s ease,box-shadow .18s ease}
      .bd-rf-v12 .rf-card-v12:hover{border-color:color-mix(in srgb,var(--primary) 72%,var(--line))}
      .bd-rf-v12 .rf-card-v12.is-selected{border-color:var(--primary-strong);background:color-mix(in srgb,var(--cream) 76%,var(--surface-2));box-shadow:0 6px 18px color-mix(in srgb,var(--primary) 22%,transparent)}
      .bd-rf-v12 .rf-card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:10px}
      .bd-rf-v12 .rf-card-select{flex:1;min-width:0;text-align:start;font-family:var(--font-head);font-size:.97rem;font-weight:700;line-height:1.45;color:var(--rose-text);padding:4px 0;background:none;border:0;cursor:pointer}
      .bd-rf-v12 .rf-card-fav{flex:none;display:grid;place-items:center;min-width:36px;min-height:36px;width:36px;height:36px;border-radius:999px;border:1px solid var(--line);background:var(--card,var(--surface-2));color:var(--muted);font-size:1.05rem;line-height:1;cursor:pointer;transition:transform .14s ease,border-color .15s ease,color .15s ease,background-color .15s ease}
      .bd-rf-v12 .rf-card-fav:hover{border-color:var(--primary-strong);color:var(--rose-text)}
      .bd-rf-v12 .rf-card-fav[aria-pressed="true"]{color:var(--rose-text);border-color:color-mix(in srgb,var(--primary-strong) 55%,var(--line));background:color-mix(in srgb,var(--primary) 22%,var(--surface-2))}
      .bd-rf-v12 .rf-card-body{margin:0;font-size:.91rem;line-height:1.65;color:var(--muted);text-align:start}
      .bd-rf-v12 .rf-card-picked{display:grid;gap:4px;margin-top:4px;padding-top:8px;border-top:1px dashed color-mix(in srgb,var(--primary-strong) 30%,var(--line))}
      .bd-rf-v12 .rf-picked-badge{display:inline-flex;align-items:center;justify-self:start;padding:3px 10px;border-radius:999px;font-size:.78rem;font-weight:700;color:var(--rose-text);background:color-mix(in srgb,var(--primary) 20%,var(--surface-2));border:1px solid color-mix(in srgb,var(--primary-strong) 28%,transparent)}
      .bd-rf-v12 .rf-thought-echo{font-size:.82rem;line-height:1.55;color:var(--ink);overflow-wrap:anywhere}
      .bd-rest-v12 .ground-item{align-items:flex-start;gap:10px;padding:12px 13px;border-radius:16px}
      .bd-rest-v12 .rf-rest-copy{display:grid;gap:2px;flex:1;min-width:0;text-align:start}
      .bd-rest-v12 .rf-rest-title{font-family:var(--font-head);font-size:.94rem;font-weight:700;color:var(--ink);line-height:1.4}
      .bd-rest-v12 .rf-rest-desc{font-size:.86rem;line-height:1.58;color:var(--muted)}
    </style>
    <h2>${isAr ? 'دقيقتان من الهدوء ♡' : '2 Minutes of Calm ♡'}</h2>
    <p class="muted tiny">${isAr ? 'تمارين عملية بسيطة لتخفيف التوتر واستعادة نشاطكِ بلطف.' : 'Practical, gentle steps to release tension and reset your energy.'}</p>
    <div class="seg" style="margin:14px 0" role="tablist">
      <button type="button" role="tab" data-calm-tab="breath" aria-selected="true">${isAr ? 'تنفس <bdi dir="ltr">4-4-6</bdi>' : '<bdi dir="ltr">4-4-6 Breath</bdi>'}</button>
      <button type="button" role="tab" data-calm-tab="ground" aria-selected="false">${isAr ? 'راحة <bdi dir="ltr">5-4-3-2-1</bdi>' : '<bdi dir="ltr">5-4-3-2-1 Rest</bdi>'}</button>
      <button type="button" role="tab" data-calm-tab="reframe" aria-selected="false">${isAr ? 'تهدئة الأفكار' : 'Calmer Perspective'}</button>
    </div>
    <div id="calmPaneBreath">
      <div class="calm-wrap">
        <div class="calm-stage">
          <div class="calm-orb" id="calmOrb"><b class="num" id="calmCount">4</b></div>
        </div>
        <div class="calm-phase" id="calmPhase">${isAr ? 'اضغطي ابدئي للتنفس بهدوء' : 'Tap Start to breathe gently'}</div>
        <div class="actionrow">
          <button type="button" class="btn" id="calmToggle">${isAr ? 'ابدئي' : 'Start'}</button>
        </div>
      </div>
    </div>
    <div id="calmPaneGround" hidden>
      <p class="tiny muted" style="margin-bottom:8px">${isAr ? 'اضغطي على كل خطوة بعد تنفيذها لمتابعة راحتكِ:' : 'Tap each step as you complete it:'}</p>
      <div class="ground-steps bd-rest-v12" id="restChecklist">
        ${restSteps.map(([n, title, desc], i) => `<button type="button" class="ground-item" data-rest-step="${i}" aria-pressed="false" style="width:100%;text-align:start;cursor:pointer"><b>${n}</b><span class="rf-rest-copy"><strong class="rf-rest-title">${escHtml(title)}</strong><span class="rf-rest-desc">${escHtml(desc)}</span></span></button>`).join('')}
      </div>
      <p class="tiny muted" id="restProgressTxt" style="text-align:center;margin-top:8px">${isAr ? '0 / 5 خطوات مكتملة' : '0 / 5 steps done'}</p>
    </div>
    <div id="calmPaneReframe" hidden>
      <div class="reframe-wrap">
        <h3 style="margin:0 0 2px;font-size:1.05rem">${isAr ? 'تهدئة الأفكار' : 'Calmer Perspective'}</h3>
        <p class="tiny muted" style="margin:0 0 6px">${isAr ? 'اضغطي على أي بطاقة لتتحدّد في مكانها مع ملاحظتكِ الاختيارية.' : 'Tap any card to highlight it right in place with your optional note.'}</p>
        <label class="tiny muted" for="calmThoughtInput">${isAr ? 'اكتبي الفكرة التي تضايقكِ الآن (اختياري):' : 'Write the thought weighing on you (optional):'}</label>
        <textarea id="calmThoughtInput" rows="2" maxlength="320" placeholder="${isAr ? 'مثال: أشعر أني متأخرة ولن أنجز كل شيء…' : 'e.g. I feel behind and overwhelmed…'}"></textarea>
        <div class="chips reframe-chips" style="margin:8px 0" role="group" aria-label="${isAr ? 'تصنيف الأفكار' : 'Perspective category'}">
          <button type="button" class="tab chip is-active" data-rf-cat="all" aria-pressed="true">${isAr ? 'الكل (30)' : 'All (30)'}</button>
          <button type="button" class="tab chip" data-rf-cat="fav" aria-pressed="false" id="calmReframeFavTab">${isAr ? '★ المحفوظة (0)' : '★ Saved (0)'}</button>
          ${REFRAME_CATEGORIES.map(c => `<button type="button" class="tab chip" data-rf-cat="${c.id}" aria-pressed="false">${isAr ? c.ar : c.en}</button>`).join('')}
        </div>
        <span class="sr" id="calmReframeLive" aria-live="polite"></span>
        <div class="reframe-list bd-rf-v12" id="calmReframeList"></div>
      </div>
    </div>
  `;
}

/**
 * Mount Calm Breathing, 5-4-3-2-1 Grounding, and Calmer Perspective interactive controls.
 * @param {HTMLElement} rootEl
 * @param {string} [lang='ar']
 * @param {{ state?: { reframeFavorites?: Array<string|number> }, onFavoriteChange?: (favs:string[])=>void }} [opts={}]
 */
export function mountCalmBreathing(rootEl, lang = 'ar', opts = {}) {
  if (!rootEl) return () => {};
  const isAr = lang !== 'en';
  const orb = rootEl.querySelector('#calmOrb');
  const phaseEl = rootEl.querySelector('#calmPhase');
  const countEl = rootEl.querySelector('#calmCount');
  const toggleBtn = rootEl.querySelector('#calmToggle');
  /** @type {HTMLElement|null} */
  const paneBreath = rootEl.querySelector('#calmPaneBreath');
  /** @type {HTMLElement|null} */
  const paneGround = rootEl.querySelector('#calmPaneGround');
  /** @type {HTMLElement|null} */
  const paneReframe = rootEl.querySelector('#calmPaneReframe');
  /** @type {HTMLTextAreaElement|null} */
  const thoughtInput = rootEl.querySelector('#calmThoughtInput');
  /** @type {HTMLElement|null} */
  const reframeList = rootEl.querySelector('#calmReframeList');
  const reframeLive = rootEl.querySelector('#calmReframeLive');
  const reframeFavTab = rootEl.querySelector('#calmReframeFavTab');

  // Interactive 5-4-3-2-1 Rest checklist
  const restProg = rootEl.querySelector('#restProgressTxt');
  rootEl.querySelectorAll('[data-rest-step]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', String(next));
      btn.classList.toggle('is-done', next);
      const doneCount = rootEl.querySelectorAll('[data-rest-step][aria-pressed="true"]').length;
      if (restProg) {
        restProg.textContent = doneCount === 5
          ? (isAr ? '✨ أحسنتِ! أخذتِ استراحة لطيفة ومستحقة ♡' : '✨ Lovely! You completed a calm restorative break ♡')
          : (isAr ? `${doneCount} / 5 خطوات مكتملة` : `${doneCount} / 5 steps done`);
      }
    });
  });

  // Normalize state.reframeFavorites cleanly (handles legacy numeric indexes too)
  const validIds = new Set(REFRAME_LIBRARY.map(x => x.id));
  const normalizeFavs = (/** @type {unknown} */ raw) => {
    /** @type {string[]} */
    const out = [];
    for (const item of (Array.isArray(raw) ? raw : [])) {
      if (typeof item === 'string' && validIds.has(item)) out.push(item);
      else if (typeof item === 'number' && REFRAME_LIBRARY[item]) out.push(REFRAME_LIBRARY[item].id);
    }
    return Array.from(new Set(out));
  };
  let favSet = new Set(normalizeFavs(opts?.state?.reframeFavorites));
  let activeRfCat = 'all';
  let selectedRfId = '';
  const pickedLabel = isAr ? 'اخترتِ هذه الفكرة للتهدئة ♡' : 'Chosen for a calmer moment ♡';
  const getThoughtText = () => String(thoughtInput?.value || '').trim().slice(0, 140);
  const formatEcho = (/** @type {string} */ raw) => raw
    ? (isAr ? `الفكرة التي كتبتِها: «${raw}»` : `Your note: “${raw}”`)
    : '';

  const persistFavs = () => {
    const arr = Array.from(favSet);
    if (opts?.state && typeof opts.state === 'object') {
      opts.state.reframeFavorites = arr;
    }
    if (typeof opts?.onFavoriteChange === 'function') {
      opts.onFavoriteChange(arr);
    }
    if (reframeFavTab) {
      reframeFavTab.textContent = isAr ? `★ المحفوظة (${arr.length})` : `★ Saved (${arr.length})`;
    }
  };

  const syncSelectedInPlace = (/** @type {string} */ id, /** @type {boolean} */ announce = false) => {
    if (!reframeList) return;
    const rawThought = getThoughtText();
    const echoText = formatEcho(rawThought);
    reframeList.querySelectorAll('[data-rf-card]').forEach(cardEl => {
      const card = /** @type {HTMLElement} */ (cardEl);
      const active = card.dataset.rfCard === id;
      card.classList.toggle('is-selected', active);
      const selBtn = card.querySelector('[data-rf-id]');
      if (selBtn) selBtn.setAttribute('aria-pressed', String(active));
      let pickedBox = card.querySelector('.rf-card-picked');
      if (active) {
        if (!pickedBox && typeof document !== 'undefined') {
          pickedBox = document.createElement('div');
          pickedBox.className = 'rf-card-picked';
          const badge = document.createElement('span');
          badge.className = 'rf-picked-badge';
          badge.textContent = pickedLabel;
          pickedBox.appendChild(badge);
          card.appendChild(pickedBox);
        }
        if (pickedBox && typeof document !== 'undefined') {
          let echoEl = pickedBox.querySelector('.rf-thought-echo');
          if (echoText) {
            if (!echoEl) {
              echoEl = document.createElement('small');
              echoEl.className = 'rf-thought-echo';
              pickedBox.appendChild(echoEl);
            }
            echoEl.textContent = echoText;
          } else if (echoEl) {
            echoEl.remove();
          }
        }
      } else if (pickedBox) {
        pickedBox.remove();
      }
    });
    if (announce && reframeLive) {
      const entry = REFRAME_LIBRARY.find(x => x.id === id);
      if (entry) {
        const title = entry[isAr ? 'ar' : 'en'].t;
        reframeLive.textContent = `${pickedLabel} ${title}`;
      }
    }
  };

  const showReframe = (/** @type {string} */ id) => {
    if (!REFRAME_LIBRARY.some(x => x.id === id)) return;
    selectedRfId = id;
    syncSelectedInPlace(id, true);
  };

  const toggleFav = (/** @type {string} */ id) => {
    if (!validIds.has(id)) return;
    const isFav = !favSet.has(id);
    if (isFav) favSet.add(id);
    else favSet.delete(id);
    persistFavs();
    if (activeRfCat === 'fav') {
      renderReframes();
      return;
    }
    const favBtn = reframeList?.querySelector(`[data-rf-fav="${id}"]`);
    if (favBtn) {
      favBtn.setAttribute('aria-pressed', String(isFav));
      favBtn.setAttribute('aria-label', isAr ? (isFav ? 'إزالة من المفضلة' : 'حفظ في المفضلة') : (isFav ? 'Remove favorite' : 'Save favorite'));
      favBtn.textContent = isFav ? '★' : '☆';
    } else {
      renderReframes();
    }
  };

  const renderReframes = () => {
    if (!reframeList) return;
    const rows = activeRfCat === 'all'
      ? REFRAME_LIBRARY
      : activeRfCat === 'fav'
        ? REFRAME_LIBRARY.filter(x => favSet.has(x.id))
        : REFRAME_LIBRARY.filter(x => x.cat === activeRfCat);
    if (!rows.length) {
      reframeList.innerHTML = `<p class="tiny muted" style="text-align:center;padding:12px 6px">${escHtml(isAr ? 'لا توجد بطاقات محفوظة بعد — اضغطي النجمة ☆ على أي بطاقة لتبقى قريبة منكِ.' : 'No saved perspectives yet — tap ☆ on any card to keep it handy.')}</p>`;
      return;
    }
    const echoText = formatEcho(getThoughtText());
    reframeList.innerHTML = rows.map(r => {
      const txt = r[isAr ? 'ar' : 'en'];
      const isFav = favSet.has(r.id);
      const isSel = selectedRfId === r.id;
      const favAria = isAr ? (isFav ? 'إزالة من المفضلة' : 'حفظ في المفضلة') : (isFav ? 'Remove favorite' : 'Save favorite');
      const pickedHtml = isSel
        ? `<div class="rf-card-picked"><span class="rf-picked-badge">${escHtml(pickedLabel)}</span>${echoText ? `<small class="rf-thought-echo">${escHtml(echoText)}</small>` : ''}</div>`
        : '';
      return `<article class="rf-card-v12 reframe-card${isSel ? ' is-selected' : ''}" data-rf-card="${r.id}">
        <div class="rf-card-head">
          <button type="button" class="rf-card-select" data-rf-id="${r.id}" aria-pressed="${isSel}">${escHtml(txt.t)}</button>
          <button type="button" class="rf-card-fav" data-rf-fav="${r.id}" aria-pressed="${isFav}" aria-label="${escHtml(favAria)}">${isFav ? '★' : '☆'}</button>
        </div>
        <p class="rf-card-body">${escHtml(txt.b)}</p>
        ${pickedHtml}
      </article>`;
    }).join('');
    reframeList.querySelectorAll('[data-rf-card]').forEach(cardEl => {
      cardEl.addEventListener('click', (ev) => {
        const target = /** @type {HTMLElement|null} */ (ev.target instanceof Element ? ev.target : null);
        if (target?.closest('[data-rf-fav]')) return;
        showReframe(/** @type {HTMLElement} */ (cardEl).dataset.rfCard || '');
      });
    });
    reframeList.querySelectorAll('[data-rf-fav]').forEach(btn => {
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        toggleFav(/** @type {HTMLElement} */ (btn).dataset.rfFav || '');
      });
    });
  };

  if (thoughtInput) {
    thoughtInput.addEventListener('input', () => {
      if (selectedRfId) syncSelectedInPlace(selectedRfId, false);
    });
  }
  rootEl.querySelectorAll('[data-rf-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeRfCat = /** @type {HTMLElement} */ (btn).dataset.rfCat || 'all';
      rootEl.querySelectorAll('[data-rf-cat]').forEach(b => {
        const active = b === btn;
        b.setAttribute('aria-pressed', String(active));
        b.classList.toggle('is-active', active);
      });
      renderReframes();
    });
  });
  if (reframeFavTab) {
    reframeFavTab.textContent = isAr ? `★ المحفوظة (${favSet.size})` : `★ Saved (${favSet.size})`;
  }
  renderReframes();

  const steps = [
    { cls: 'inhale', dur: 4, label: isAr ? 'شهيق بهدوء…' : 'Inhale softly…' },
    { cls: 'hold', dur: 4, label: isAr ? 'اثبتي بلطف…' : 'Hold gently…' },
    { cls: 'exhale', dur: 6, label: isAr ? 'زفير عميق…' : 'Exhale slowly…' }
  ];

  /** @type {number|null} */
  let timer = null;
  let running = false;
  let idx = 0;
  let rem = steps[0].dur;

  const paint = () => {
    const s = steps[idx];
    if (orb) { orb.classList.remove('inhale', 'hold', 'exhale'); orb.classList.add(s.cls); }
    if (phaseEl) phaseEl.textContent = s.label;
    if (countEl) countEl.textContent = String(rem);
  };

  const stop = () => {
    running = false;
    if (timer) { clearInterval(timer); timer = null; }
    if (orb) orb.classList.remove('inhale', 'hold', 'exhale');
    if (toggleBtn) toggleBtn.textContent = isAr ? 'ابدئي' : 'Start';
  };

  const start = () => {
    running = true;
    idx = 0; rem = steps[0].dur;
    paint();
    if (toggleBtn) toggleBtn.textContent = isAr ? 'إيقاف مؤقت' : 'Pause';
    timer = setInterval(() => {
      rem--;
      if (rem <= 0) {
        idx = (idx + 1) % steps.length;
        rem = steps[idx].dur;
      }
      paint();
    }, 1000);
  };

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => (running ? stop() : start()));
  }
  rootEl.querySelectorAll('[data-calm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = /** @type {HTMLElement} */ (btn).dataset.calmTab;
      rootEl.querySelectorAll('[data-calm-tab]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      if (paneBreath) paneBreath.hidden = tab !== 'breath';
      if (paneGround) paneGround.hidden = tab !== 'ground';
      if (paneReframe) paneReframe.hidden = tab !== 'reframe';
      if (tab !== 'breath') stop();
    });
  });

  return () => stop();
}
