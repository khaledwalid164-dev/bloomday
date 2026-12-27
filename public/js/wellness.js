// @ts-check
/**
 * @typedef {{flow:string, symptoms:string[], updatedAt?:number}} CycleLog
 * @typedef {{cycleEnabled?:boolean, cycleLength?:number, periodLength?:number, periodStarts?:string[], symptomLogs?:Record<string,CycleLog>, dismissedBanner?:boolean, quarantinedPeriodStarts?:string[]}} Wellness
 * @typedef {{id:string, enabled?:boolean, title?:string, label?:Record<string,string>, time?:string}} Reminder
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
    w.periodStarts = existingValid.slice(-24);
    return w;
  }
  if (opts && isValidCalendarDate(opts.todayKey) && dateKey > opts.todayKey) {
    w.periodStarts = existingValid.slice(-24);
    return w;
  }
  w.periodStarts = Array.from(new Set([...existingValid, dateKey])).sort().slice(-24);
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

/**
 * @param {Wellness} wellness
 * @param {string} todayKeyStr
 */
export function getCycleStatus(wellness, todayKeyStr, lang = 'ar') {
  if (!wellness || wellness.cycleEnabled !== true) return null;
  const isAr = lang !== 'en';
  const cycleLength = Math.max(20, Math.min(45, Math.round(Number(wellness.cycleLength) || 28)));
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness.periodLength) || 5)));
  const todayValid = isValidCalendarDate(String(todayKeyStr ?? ''));
  const { valid: starts, invalid: invalidStarts } = partitionPeriodStarts(wellness.periodStarts);
  const prevQuarantined = Array.isArray(wellness.quarantinedPeriodStarts) ? wellness.quarantinedPeriodStarts.map(String) : [];
  const quarantinedDates = Array.from(new Set([...prevQuarantined, ...invalidStarts]));
  const todayLog = todayValid ? getTodayCycleLog(wellness, todayKeyStr) : { flow: '', symptoms: [] };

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
      phase: 'overdue',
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
    ? 'تقدير إرشادي مبني على طول الدورة المدخل فقط — وليس تشخيصًا أو مؤشرًا للخصوبة أو الطاقة. يمكنكِ التعديل في أي وقت.'
    : 'Informational estimate based on your entered cycle length only — not a diagnosis, fertility indicator, or energy forecast.';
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
  const starts = (Array.isArray(wellness.periodStarts) ? wellness.periodStarts : []).filter(isValidCalendarDate).sort();
  if (!starts.length) return false;
  const latest = starts[starts.length - 1];
  const cycleLength = Math.max(20, Math.min(45, Math.round(Number(wellness.cycleLength) || 28)));
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness.periodLength) || 5)));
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
 * @param {{reminders:Reminder[], lastReminderFired?:Record<string,string>, lang?:string}} state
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
        new Notification('BloomDay ♡', { body: msg, tag: `bloomday-${rem.id}` });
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

/* ============ 3. Calm Breathing (4-4-6), 5-4-3-2-1 Grounding & CBT Thought Reframe ============ */
export function calmBreathingHTML(lang = 'ar') {
  const isAr = lang !== 'en';
  const ground = isAr
    ? [
      ['5', 'أشياء جميلة أو هادئة ترينها حولكِ الآن'],
      ['4', 'أشياء تشعرين بملمسها (ملابسك، الكرسي، كوب دافئ)'],
      ['3', 'أصوات هادئة تسمعينها في المكان'],
      ['2', 'روائح لطيفة تلاحظينها'],
      ['1', 'نَفَس عميق وجملة لطيفة لنفسكِ: «أنا بخير الآن»']
    ]
    : [
      ['5', 'things you can softly see around you'],
      ['4', 'things you can gently feel (fabric, desk, warm mug)'],
      ['3', 'quiet sounds you can hear right now'],
      ['2', 'pleasant scents you notice'],
      ['1', 'deep breath and one kind thought: “I am safe right now”']
    ];

  const reframeChips = isAr
    ? [
      ['fact', 'هل هي حقيقة أم خوف؟'],
      ['step', 'خطوة صغيرة الآن'],
      ['friend', 'ماذا أقول لصديقتي؟'],
      ['control', 'ما الذي أتحكم به؟'],
      ['enough', 'يكفي أن أبذل ما أستطيع']
    ]
    : [
      ['fact', 'Fact or fear?'],
      ['step', 'One tiny step'],
      ['friend', 'Kind friend lens'],
      ['control', 'In my control'],
      ['enough', 'Good enough is enough']
    ];

  return `
    <h2>${isAr ? 'دقيقتان من الهدوء ♡' : '2 Minutes of Calm ♡'}</h2>
    <p class="muted tiny">${isAr ? 'مستوحاة من أسلوب Finch وLiven لتخفيف التوتر بلطف.' : 'Gentle nervous-system reset inspired by Finch & Liven.'}</p>
    <div class="seg" style="margin:14px 0" role="tablist">
      <button type="button" role="tab" data-calm-tab="breath" aria-selected="true">${isAr ? 'تنفس 4-4-6' : '4-4-6 Breath'}</button>
      <button type="button" role="tab" data-calm-tab="ground" aria-selected="false">${isAr ? 'تأريض 5-4-3-2-1' : '5-4-3-2-1 Reset'}</button>
      <button type="button" role="tab" data-calm-tab="reframe" aria-selected="false">${isAr ? 'إعادة صياغة فكرة' : 'Thought Reframe'}</button>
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
      <div class="ground-steps">
        ${ground.map(([n, txt]) => `<div class="ground-item"><b>${n}</b><span>${txt}</span></div>`).join('')}
      </div>
    </div>
    <div id="calmPaneReframe" hidden>
      <div class="reframe-wrap">
        <label class="tiny muted" for="calmThoughtInput">${isAr ? 'اكتبي الفكرة التي تسبّب لكِ التوتر الآن:' : 'Write down the stressful thought on your mind:'}</label>
        <textarea id="calmThoughtInput" rows="2" maxlength="320" placeholder="${isAr ? 'مثال: أشعر أني متأخرة ولن أنجز كل شيء…' : 'e.g. I feel behind and like I cannot finish everything…'}"></textarea>
        <div class="tiny muted" style="margin:10px 0 6px">${isAr ? 'اختاري عدسة لطيفة لإعادة الصياغة:' : 'Tap a gentle reframe chip:'}</div>
        <div class="reframe-chips" style="display:flex;flex-wrap:wrap;gap:6px">
          ${reframeChips.map(([id, label]) => `<button type="button" class="chip" data-reframe-chip="${id}">${label}</button>`).join('')}
        </div>
        <div id="calmReframeOut" class="reframe-card" hidden style="margin-top:12px">
          <b id="calmReframeTitle"></b>
          <p id="calmReframeBody" style="margin:6px 0 4px"></p>
          <small class="muted" id="calmReframeEcho"></small>
        </div>
      </div>
    </div>
  `;
}

/** @param {HTMLElement} rootEl */
export function mountCalmBreathing(rootEl, lang = 'ar') {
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
  const reframeOut = rootEl.querySelector('#calmReframeOut');
  const reframeTitle = rootEl.querySelector('#calmReframeTitle');
  const reframeBody = rootEl.querySelector('#calmReframeBody');
  const reframeEcho = rootEl.querySelector('#calmReframeEcho');

  const reframeMap = isAr
    ? {
      fact: {
        title: 'حقيقة أم قلق؟ ♡',
        body: 'العقل المتعب يُضخّم الاحتمالات الأسوأ. اسألي نفسكِ بلطف: ما الدليل الفعلي على هذه الفكرة، وما الاحتمال الأهدأ والأقرب للواقع؟'
      },
      step: {
        title: 'خطوة واحدة صغيرة تكفي',
        body: 'لستِ مضطرة لحل كل شيء الآن. اختاري أصغر خطوة ممكنة تستغرق 5 دقائق فقط، ودعي الباقي لوقته.'
      },
      friend: {
        title: 'عدسة الصديقة اللطيفة',
        body: 'لو جاءتكِ أقرب صديقة تقول لكِ نفس هذا الكلام، كنتِ ستطمئنينها بحنان. وجّهي نفس الكلمات الدافئة لنفسكِ الآن.'
      },
      control: {
        title: 'مساحة التحكم والقبول',
        body: 'ركّزي طاقتكِ على ما يقع بين يديكِ اليوم فقط، واتركي ما خارج سيطرتكِ بسلام — تنفّسي واتركي الحمل الإضافي.'
      },
      enough: {
        title: 'المحاولة الطيبة كافية جدًا',
        body: 'ليس مطلوبًا الكمال. وجودكِ وسعيكِ اللطيف اليوم يستحق التقدير، وكل تقدّم صغير يُحسب لكِ.'
      }
    }
    : {
      fact: {
        title: 'Fact or fear? ♡',
        body: 'A tired mind loves worst-case stories. Gently ask: what is actually proven right now, and what is a calmer, fairer explanation?'
      },
      step: {
        title: 'Just one tiny step',
        body: 'You do not have to carry the whole mountain at once. Pick one gentle 5-minute action and let the rest wait.'
      },
      friend: {
        title: 'The kind-friend lens',
        body: 'If someone you love shared this exact worry, you would speak to them softly and reassuringly. Offer yourself that same warmth.'
      },
      control: {
        title: 'Control vs. release',
        body: 'Hold onto the small piece you can shape today, and exhale everything outside your hands for now.'
      },
      enough: {
        title: 'Good enough is more than enough',
        body: 'Perfection is not required to be proud of yourself. Showing up imperfectly still moves your day forward.'
      }
    };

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

  rootEl.querySelectorAll('[data-reframe-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = /** @type {HTMLElement} */ (chip).dataset.reframeChip;
      const entry = reframeMap[/** @type {keyof typeof reframeMap} */ (id)];
      if (!entry || !reframeOut) return;
      rootEl.querySelectorAll('[data-reframe-chip]').forEach(c => c.classList.toggle('is-active', c === chip));
      if (reframeTitle) reframeTitle.textContent = entry.title;
      if (reframeBody) reframeBody.textContent = entry.body;
      const rawThought = String(thoughtInput?.value || '').trim().slice(0, 140);
      if (reframeEcho) {
        reframeEcho.textContent = rawThought
          ? (isAr ? `الفكرة التي سمعتها منكِ: «${rawThought}»` : `Thought heard: “${rawThought}”`)
          : '';
      }
      reframeOut.hidden = false;
    });
  });

  return () => stop();
}
