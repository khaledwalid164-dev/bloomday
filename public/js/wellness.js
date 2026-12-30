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

/* ============ 3. Calm Breathing (4-4-6), 5-4-3-2-1 Rest & 30 Supportive Thought Reframes ============ */

/**
 * Evidence-based educational menstrual cycle phase guidance (ACOG/NHS aligned, non-diagnostic).
 * @param {'menstrual'|'follicular'|'ovulatory'|'luteal'|string} phase
 * @param {string} [lang]
 */
export function getMedicalCycleGuidance(phase, lang = 'ar') {
  const ar = lang !== 'en';
  const disclaimer = ar
    ? 'معلومة تثقيفية عامة وليست تشخيصًا طبيًا. إذا كان الألم شديدًا يمنعكِ من يومكِ، أو النزيف غزير جدًا، أو الدورة غير منتظمة باستمرار، استشيري طبيبة نساء مختصة.'
    : 'General educational guidance — not a medical diagnosis. Consult a gynecologist for severe pain, very heavy bleeding, or persistently irregular cycles.';
  const phases = {
    menstrual: {
      days: ar ? 'تقريبًا الأيام 1–5' : 'Approx. Days 1–5',
      hormones: ar ? 'الإستروجين والبروجسترون في أدنى مستوياتهما أثناء تخلّص الرحم من بطانته.' : 'Estrogen and progesterone are at their lowest while the uterine lining sheds.',
      title: ar ? 'طور الحيض — طاقة هادئة وراحة' : 'Menstrual Phase — Rest & Replenish',
      body: ar ? 'قد تشعرين بتعب أو مغص خفيف نتيجة انقباضات البروستاجلاندين. الدفء (قربة ماء دافئة)، شرب السوائل، المشي الخفيف أو التمدد، والأطعمة الغنية بالحديد مع فيتامين C (مثل العدس والسبانخ والليمون) تساعد جسمكِ بلطف.' : 'Lower energy or mild cramps are common due to prostaglandins. Gentle warmth, hydration, light stretching, and iron-rich foods paired with vitamin C (lentils, leafy greens, citrus) support your body comfortably.',
      tips: ar ? ['أولوية النوم والراحة بدون تأنيب ضمير', 'ماء دافئ، أعشاب هادئة، وأطعمة غنية بالحديد', 'خفّفي التمارين العنيفة إلى مشي لطيف أو يوغا'] : ['Prioritize extra sleep and rest guilt-free', 'Warm fluids, gentle herbal tea, iron + vitamin C meals', 'Swap intense workouts for walking or soft stretching']
    },
    follicular: {
      days: ar ? 'تقريبًا الأيام 6–13' : 'Approx. Days 6–13',
      hormones: ar ? 'يرتفع هرمون الإستروجين تدريجيًا لتحفيز نضج البويضة وبناء بطانة الرحم.' : 'Estrogen rises steadily as ovarian follicles mature and the lining rebuilds.',
      title: ar ? 'الطور الجريبي — صفاء وتجدّد الطاقة' : 'Follicular Phase — Renewed Clarity & Energy',
      body: ar ? 'عادةً يتحسن المزاج والتركيز والقدرة على التعلّم وبدء مشاريع أو عادات جديدة. هذا وقت مناسب لتجربة مهام إبداعية، تمارين مقاومة أو كارديو معتدلة، ووجبات متوازنة بالبروتين والألياف والخضار الطازجة.' : 'Mood, focus, and motivation often rise naturally. Great window for learning, planning, creative work, moderate strength or cardio, and balanced meals rich in lean protein and fresh produce.',
      tips: ar ? ['استغلي التركيز في المهام الصعبة أو المذاكرة', 'وجبات متوازنة ببروتين وخضروات طازجة', 'وقت ممتاز لبناء عادة أو تجربة تمرين جديد'] : ['Tackle deep study, planning, or new projects', 'Fresh, protein-balanced meals with leafy greens', 'Great time to try fresh workouts or build habits']
    },
    ovulatory: {
      days: ar ? 'تقريبًا حول اليوم 14' : 'Approx. Around Day 14',
      hormones: ar ? 'ذروة الإستروجين وارتفاع سريع في هرمون LH لإطلاق البويضة.' : 'Estrogen peaks and a surge in LH triggers ovulation.',
      title: ar ? 'طور الإباضة — ذروة النشاط والتواصل' : 'Ovulatory Phase — Peak Energy & Connection',
      body: ar ? 'كثير من الفتيات يلاحظن نشاطًا بدنيًا واجتماعيًا أعلى في هذه الأيام. حافظي على الترطيب الجيد، الألياف، ومضادات الأكسدة، واستمعي لجسمكِ إن شعرتِ بألم خفيف لحظي في أحد الجانبين.' : 'Energy, confidence, and social ease often peak briefly. Stay hydrated, keep meals colorful with antioxidants and fiber, and rest if you notice brief mild one-sided discomfort.',
      tips: ar ? ['مناسب للقاءات المهمة والعروض والعمل الجماعي', 'أكثري من الماء والخضار والفواكه الملونة', 'حافظي على توازن النشاط مع نوم كافٍ'] : ['Great for presentations, teamwork, and social plans', 'Hydrate well and enjoy colorful antioxidant foods', 'Balance higher energy with steady sleep']
    },
    luteal: {
      days: ar ? 'تقريبًا الأيام 15–28' : 'Approx. Days 15–28',
      hormones: ar ? 'يرتفع البروجسترون بعد الإباضة ثم ينخفض مع الإستروجين قبل الدورة التالية.' : 'Progesterone rises after ovulation, then both hormones dip before the next period.',
      title: ar ? 'الطور الأصفري — تهدئة وتنظيم لطيف' : 'Luteal Phase — Slow Down & Nourish',
      body: ar ? 'الزيادة الطفيفة في الشهية، الانتفاخ، حساسية المزاج، أو الحاجة لنوم أطول كلها استجابات هرمونية طبيعية جدًا قبل الدورة. الكربوهيدرات المعقدة (شوفان، بطاطا، حبوب كاملة)، المغنيسيوم (مكسرات، شوكولاتة داكنة)، وتقليل الملح والكافيين يخففان الأعراض.' : 'Mild cravings, bloating, mood sensitivity, or needing extra sleep are very common pre-period shifts. Complex carbs (oats, sweet potato, whole grains), magnesium (nuts, dark chocolate), and easing back on salt and caffeine help steadily.',
      tips: ar ? ['قسّمي المهام الكبيرة إلى خطوات صغيرة ومرنة', 'تناولي كربوهيدرات معقدة ومغنيسيوم بدل الحرمان', 'امنحي نفسكِ مساحة هدوء قبل النوم وتنفس 4-4-6'] : ['Break big tasks into calm, manageable steps', 'Choose complex carbs and magnesium-rich snacks', 'Wind down early with gentle breathing before bed']
    }
  };
  const key = phase in phases ? phase : 'follicular';
  return { phase: key, ...phases[/** @type {keyof typeof phases} */ (key)], disclaimer };
}

export const REFRAME_CATEGORIES = [
  { id: 'anxious', ar: 'قلق وتوتر', en: 'Anxiety' },
  { id: 'behind', ar: 'تأخر وضغط', en: 'Feeling Behind' },
  { id: 'selfdoubt', ar: 'شك في النفس', en: 'Self-Doubt' },
  { id: 'exhausted', ar: 'إرهاق وطاقة قليلة', en: 'Exhaustion' },
  { id: 'social', ar: 'علاقات ومقارنة', en: 'Comparison' },
  { id: 'hope', ar: 'أمل وطمأنينة', en: 'Hope & Reset' }
];

export const REFRAME_LIBRARY = [
  // anxious (5)
  { id: 'r01', cat: 'anxious', ar: { t: 'حقيقة أم قلق؟', b: 'العقل المتعب يضخّم الاحتمالات الأسوأ. ما الدليل الفعلي الآن، وما الاحتمال الأهدأ والأقرب للواقع؟' }, en: { t: 'Fact or fear?', b: 'A tired mind loves worst-case stories. What is actually proven right now, and what is a calmer explanation?' } },
  { id: 'r02', cat: 'anxious', ar: { t: 'هذا الشعور موجة وستمر', b: 'القلق ليس أمرًا دائمًا ولا نذير شر. هو موجة جسدية مؤقتة ترتفع ثم تهدأ عندما تتنفسين ببطء.' }, en: { t: 'This is a passing wave', b: 'Anxiety feels urgent, not permanent. Like a wave, it rises and settles when you slow your breathing.' } },
  { id: 'r03', cat: 'anxious', ar: { t: 'ركّزي على هذه الساعة فقط', b: 'لستِ بحاجة لحل الأسبوع كله الآن. ما الذي يحتاجكِ في هذه الساعة وحدها؟ الباقي ينتظر.' }, en: { t: 'Just this hour', b: 'You do not need to solve the whole week tonight. Only this single hour matters right now.' } },
  { id: 'r04', cat: 'anxious', ar: { t: 'عدم اليقين لا يعني الخطر', b: 'أن لا أعرف كل التفاصيل بعد أمر بشري طبيعي. ما زلتِ قادرة على التعامل مع كل خطوة في وقتها.' }, en: { t: 'Unknown ≠ unsafe', b: 'Not having every answer yet does not mean disaster. You have navigated uncertainty before and you will again.' } },
  { id: 'r05', cat: 'anxious', ar: { t: 'أنتِ في أمان الآن', b: 'ضعي قدميكِ على الأرض وأرخي فكّكِ وكتفيكِ. في هذه اللحظة تحديدًا، أنتِ بخير وموجودة ومحمية.' }, en: { t: 'Safe right here', b: 'Rest both feet flat, unclench your jaw, drop your shoulders. In this exact moment, you are okay.' } },
  // behind (5)
  { id: 'r06', cat: 'behind', ar: { t: 'خطوة واحدة صغيرة تكفي', b: 'بدل قائمة من عشر مهام ثقيلة، اختاري أصغر خطوة مدتها 5 دقائق فقط — الزخم يولد بعد البدء.' }, en: { t: 'One tiny step', b: 'Instead of ten heavy tasks, pick one 5-minute action. Momentum follows starting softly.' } },
  { id: 'r07', cat: 'behind', ar: { t: 'تأخرتِ على مَن؟', b: 'لكل إنسان توقيته وظروفه وطاقته. السباق الوحيد المفيد هو مقارنة نفسكِ بلطف بما يخدم صحتكِ.' }, en: { t: 'Behind whose timeline?', b: 'Everyone moves through different seasons. Your pace is allowed to protect your health.' } },
  { id: 'r08', cat: 'behind', ar: { t: 'البداية الناقصة أفضل من الصفر', b: 'قراءة صفحة واحدة أو كتابة سطرين اليوم انتصار حقيقي على الشلل الذي يسببه الكمال.' }, en: { t: 'Done beats perfect', b: 'One page read or two lines written today beats waiting forever for a spotless mood.' } },
  { id: 'r09', cat: 'behind', ar: { t: 'مسموح إعادة الترتيب', b: 'تغيير خطة اليوم لا يعني الفشل — يعني أنكِ ذكية ومرنة وتراعين واقعكِ الحالي.' }, en: { t: 'Adjusting is wisdom', b: 'Rescheduling a task is not failure. It is smart self-awareness fitting reality.' } },
  { id: 'r10', cat: 'behind', ar: { t: 'يوم بطيء لا يهدم رحلتكِ', b: 'حتى الأنهار تهدأ في بعض المنعطفات وتظل تصل إلى البحر. خطوتكِ القادمة ما زالت متاحة.' }, en: { t: 'A slow day doesn’t erase progress', b: 'Even rivers bend slowly and still reach the sea. Tomorrow carries fresh momentum.' } },
  // selfdoubt (5)
  { id: 'r11', cat: 'selfdoubt', ar: { t: 'كلام الصديقة المخلصة', b: 'لو جاءتكِ أعز صديقة تقول لكِ نفس هذا النقد القاسي، ماذا كنتِ ستقولين لها؟ قولي ذلك لنفسكِ الآن.' }, en: { t: 'Kind-friend lens', b: 'If someone you love spoke this harshly about themselves, you would defend them gently. Give yourself that grace.' } },
  { id: 'r12', cat: 'selfdoubt', ar: { t: 'أنتِ تتعلمين لا تفشلين', b: 'كل شخص متمكن اليوم كان يومًا يخطئ ويتعثر ويتساءل. التعثر دليل أنكِ تجربين وتكبرين.' }, en: { t: 'Learning, not failing', b: 'Everyone skilled today once stumbled through beginner days. Effort proves you are growing.' } },
  { id: 'r13', cat: 'selfdoubt', ar: { t: 'الخطأ حدث وليس هويتكِ', b: 'غلطة أو يوم صعب لا يمحو قيمتكِ ولا طيبتكِ ولا كل الأشياء الصحيحة التي تنجزينها.' }, en: { t: 'Mistakes aren’t identity', b: 'A slip-up is a moment to learn from, never a verdict on your worth.' } },
  { id: 'r14', cat: 'selfdoubt', ar: { t: 'اذكري 3 مرات تجاوزتِ فيها الصعب', b: 'قبل عام كان هناك شيء ظننتِ أنه أكبر منكِ، ومع ذلك تجاوزتِه. نفس القوة ما زالت بداخلكِ.' }, en: { t: 'Remember what you survived', b: 'You have already made it through days you once doubted you could handle. That strength is still yours.' } },
  { id: 'r15', cat: 'selfdoubt', ar: { t: 'محاولتكِ الصادقة تكفي', b: 'الكمال وهم مرهق. وجودكِ بقلب صادق وسعي لطيف يستحق الفخر والتقدير اليوم.' }, en: { t: 'Honest effort is enough', b: 'Perfection is exhausting myth. Showing up earnestly today deserves real respect.' } },
  // exhausted (5)
  { id: 'r16', cat: 'exhausted', ar: { t: 'الراحة جزء من الإنجاز', b: 'البطارية لا تعمل إلى الأبد دون شحن. حين ترتاحين أنتِ تحمين إنتاجية الغد.' }, en: { t: 'Rest is productive', b: 'Even the strongest phone dies without charging. Resting now protects tomorrow’s strength.' } },
  { id: 'r17', cat: 'exhausted', ar: { t: 'استمعي لرسالة جسدكِ', b: 'الإرهاق ليس كسلًا؛ هو إشارة صادقة بأنكِ حملتِ كثيرًا وتستحقين كوب ماء وهدوءًا ونومًا.' }, en: { t: 'Fatigue isn’t laziness', b: 'Exhaustion is a kind signal that you have carried a lot and deserve real recovery.' } },
  { id: 'r18', cat: 'exhausted', ar: { t: 'اختاري الوضع الخفيف اليوم', b: 'هل هذا الشيء عاجل فعلًا؟ أجّلي غير الضروري واكتفي بأهم مهمة واحدة ثم استريحي.' }, en: { t: 'Switch to low-battery mode', b: 'Drop what is not truly urgent. One gentle essential task, then unplug guilt-free.' } },
  { id: 'r19', cat: 'exhausted', ar: { t: 'الطاقة تتغير كالطقس', b: 'ليس من المفترض أن تكوني في قمة نشاطكِ كل يوم. اليوم الغائم لا يمنع الشمس من العودة.' }, en: { t: 'Energy shifts like weather', b: 'You are not a machine meant for peak output every day. Cloudy days pass.' } },
  { id: 'r20', cat: 'exhausted', ar: { t: 'يكفي أن تعتني بنفسكِ اليوم', b: 'لو لم تفعلي اليوم سوى وجبة دافئة، ماء كافٍ، ونوم مريح — فهذا يوم ناجح تمامًا.' }, en: { t: 'Care counts as progress', b: 'If today is just a warm meal, steady water, and good sleep, that still counts as a good day.' } },
  // social (5)
  { id: 'r21', cat: 'social', ar: { t: 'أنتِ ترين مقتطفات فقط', b: 'ما نراه لدى الآخرين هو لحظة مختارة بعد تعب طويل؛ لا تقارني كواليسكِ الحقيقية بلقطة مُلمّعة.' }, en: { t: 'Highlight reels aren’t full life', b: 'Never compare your full behind-the-scenes chapter to someone else’s edited snapshot.' } },
  { id: 'r22', cat: 'social', ar: { t: 'نجاح غيركِ لا ينقص رزقكِ', b: 'العالم واسع والفرص ليست حصة واحدة. تمنّي الخير بقلب صافٍ يجلب السكينة لنفسكِ.' }, en: { t: 'Enough room to bloom', b: 'Another flower blooming does not steal light from your garden.' } },
  { id: 'r23', cat: 'social', ar: { t: 'مساحتكِ وحدودكِ حقكِ', b: 'مسموح لكِ الاعتذار بلطف عن أي ضغط أو نقاش يستنزف سلامكِ النفسي.' }, en: { t: 'Boundaries protect peace', b: 'It is completely okay to say no gently to things that drain your calm.' } },
  { id: 'r24', cat: 'social', ar: { t: 'توقّفي عند من يحترمونكِ', b: 'أنتِ تستحقين علاقات تسمعكِ بلطف لا تستدعي أن تشرحي قيمتكِ باستمرار.' }, en: { t: 'Choose warmth over proving', b: 'Your energy belongs with people who meet you with kindness, not constant judgment.' } },
  { id: 'r25', cat: 'social', ar: { t: 'لا أحد يقرأ أفكاركِ', b: 'التعبير الهادئ عما تحتاجينه أو يضايقكِ أوضح وأرحم بقلبكِ من الكتمان والتخمين.' }, en: { t: 'Clarity over guessing', b: 'Expressing your needs calmly is kinder to both sides than silent worry.' } },
  // hope (5)
  { id: 'r26', cat: 'hope', ar: { t: 'الأبواب تُفتح بخطوات غير متوقعة', b: 'أحيانًا يتأخر شيء تمنيتِه ليأتي ما هو أوسع وألطف وأكثر ملاءمة لقلبكِ.' }, en: { t: 'Better doors open quietly', b: 'Sometimes a delay protects space for something kinder and better suited to you.' } },
  { id: 'r27', cat: 'hope', ar: { t: 'غدًا فرصة جديدة تمامًا', b: 'مع كل صباح يبدأ حساب جديد نظيف بدون أعباء الأمس. تنفّسي واستقبلي النور.' }, en: { t: 'Tomorrow is a clean slate', b: 'Every morning resets the page gently. You are never trapped in yesterday.' } },
  { id: 'r28', cat: 'hope', ar: { t: 'المطر يُنبت الزهور', b: 'الأيام الصعبة تعلّمنا عمقًا ورحمةً وصبرًا لا نكتسبها إلا منها — ثم يأتي الربيع.' }, en: { t: 'Rain feeds the garden', b: 'Difficult seasons quietly grow depth, compassion, and resilience before spring returns.' } },
  { id: 'r29', cat: 'hope', ar: { t: 'لستِ وحدكِ أبدًا', b: 'في أصعب لحظة هناك رحمة تحيط بكِ وفرج قريب وقلوب صادقة تدعمكِ حتى لو لم تريها الآن.' }, en: { t: 'You are never truly alone', b: 'Even on the quietest night, mercy, support, and brighter days are closer than fear claims.' } },
  { id: 'r30', cat: 'hope', ar: { t: 'اشكري نفسكِ على الصمود', b: 'أنتِ هنا الآن تحاولين، وتبحثين عن هدوءكِ وخيركِ. وهذا وحده سبب حقيقي للاطمئنان والفخر.' }, en: { t: 'Thank yourself for staying', b: 'You are here, caring about your peace and growth. That alone is real courage.' } }
];

export function calmBreathingHTML(lang = 'ar') {
  const isAr = lang !== 'en';
  const restSteps = isAr
    ? [
      ['5', 'أرخي 5 عضلات مشدودة في جسمكِ (الجبين، الفك، الكتفين، اليدين، البطن)'],
      ['4', 'خذي 4 أنفاس بطيئة من البطن: شهيق هادئ ثم زفير أطول'],
      ['3', 'اتركي الشاشة 3 دقائق وانظري لأبعد نقطة مريحة في الغرفة أو من الشباك'],
      ['2', 'اشربي رشفتَي ماء وحرّكي كتفيكِ دائريًا للخلف مرتين'],
      ['1', 'قولي لنفسكِ جملة واحدة دافئة واختاري أصغر خطوة لطيفة بعد الراحة']
    ]
    : [
      ['5', 'Release 5 tense spots (forehead, jaw, shoulders, hands, belly)'],
      ['4', 'Take 4 slow belly breaths: gentle inhale, longer relaxed exhale'],
      ['3', 'Step away from screens for 3 minutes and rest your eyes on something far'],
      ['2', 'Take 2 sips of water and roll both shoulders back twice'],
      ['1', 'Give yourself 1 kind reminder, then pick just the smallest next step']
    ];

  return `
    <h2>${isAr ? 'دقيقتان من الهدوء ♡' : '2 Minutes of Calm ♡'}</h2>
    <p class="muted tiny">${isAr ? 'تمارين عملية بسيطة لتخفيف التوتر واستعادة نشاطكِ بلطف.' : 'Practical, gentle steps to release tension and reset your energy.'}</p>
    <div class="seg" style="margin:14px 0" role="tablist">
      <button type="button" role="tab" data-calm-tab="breath" aria-selected="true">${isAr ? 'تنفس 4-4-6' : '4-4-6 Breath'}</button>
      <button type="button" role="tab" data-calm-tab="ground" aria-selected="false">${isAr ? 'راحة 5-4-3-2-1' : '5-4-3-2-1 Rest'}</button>
      <button type="button" role="tab" data-calm-tab="reframe" aria-selected="false">${isAr ? 'إعادة صياغة (30)' : 'Thought Reframe (30)'}</button>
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
      <div class="ground-steps" id="restChecklist">
        ${restSteps.map(([n, txt], i) => `<button type="button" class="ground-item" data-rest-step="${i}" aria-pressed="false" style="width:100%;text-align:start;cursor:pointer"><b>${n}</b><span>${txt}</span></button>`).join('')}
      </div>
      <p class="tiny muted" id="restProgressTxt" style="text-align:center;margin-top:8px">${isAr ? '0 / 5 خطوات مكتملة' : '0 / 5 steps done'}</p>
    </div>
    <div id="calmPaneReframe" hidden>
      <div class="reframe-wrap">
        <label class="tiny muted" for="calmThoughtInput">${isAr ? 'اكتبي الفكرة التي تضايقكِ الآن (اختياري):' : 'Write the thought weighing on you (optional):'}</label>
        <textarea id="calmThoughtInput" rows="2" maxlength="320" placeholder="${isAr ? 'مثال: أشعر أني متأخرة ولن أنجز كل شيء…' : 'e.g. I feel behind and overwhelmed…'}"></textarea>
        <div class="chips" style="margin:8px 0" role="group" aria-label="${isAr ? 'نوع الشعور' : 'Feeling category'}">
          <button type="button" class="tab" data-rf-cat="all" aria-pressed="true">${isAr ? 'الكل (30)' : 'All (30)'}</button>
          ${REFRAME_CATEGORIES.map(c => `<button type="button" class="tab" data-rf-cat="${c.id}" aria-pressed="false">${isAr ? c.ar : c.en}</button>`).join('')}
        </div>
        <div id="calmReframeList" style="display:grid;gap:8px;max-height:300px;overflow-y:auto"></div>
        <div id="calmReframeOut" class="reframe-card" hidden style="margin-top:10px">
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
  const reframeList = rootEl.querySelector('#calmReframeList');
  /** @type {HTMLElement|null} */
  const reframeOut = rootEl.querySelector('#calmReframeOut');
  const reframeTitle = rootEl.querySelector('#calmReframeTitle');
  const reframeBody = rootEl.querySelector('#calmReframeBody');
  const reframeEcho = rootEl.querySelector('#calmReframeEcho');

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

  // 30 Categorized Thought Reframes
  let activeRfCat = 'all';
  const renderReframes = () => {
    if (!reframeList) return;
    const rows = activeRfCat === 'all' ? REFRAME_LIBRARY : REFRAME_LIBRARY.filter(x => x.cat === activeRfCat);
    reframeList.innerHTML = rows.map(r => {
      const txt = r[isAr ? 'ar' : 'en'];
      return `<button type="button" class="chip" data-rf-id="${r.id}" style="text-align:start;justify-content:flex-start;padding:10px 12px;border-radius:14px;display:grid;gap:2px;height:auto;white-space:normal"><b>${txt.t}</b><span class="tiny muted">${txt.b}</span></button>`;
    }).join('');
    reframeList.querySelectorAll('[data-rf-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const entry = REFRAME_LIBRARY.find(x => x.id === /** @type {HTMLElement} */ (btn).dataset.rfId);
        if (!entry || !reframeOut) return;
        const txt = entry[isAr ? 'ar' : 'en'];
        if (reframeTitle) reframeTitle.textContent = txt.t;
        if (reframeBody) reframeBody.textContent = txt.b;
        const rawThought = String(thoughtInput?.value || '').trim().slice(0, 140);
        if (reframeEcho) {
          reframeEcho.textContent = rawThought
            ? (isAr ? `الفكرة التي سمعتها منكِ: «${rawThought}»` : `Thought heard: “${rawThought}”`)
            : '';
        }
        reframeOut.hidden = false;
      });
    });
  };
  rootEl.querySelectorAll('[data-rf-cat]').forEach(btn => {
    btn.addEventListener('click', () => {
      activeRfCat = /** @type {HTMLElement} */ (btn).dataset.rfCat || 'all';
      rootEl.querySelectorAll('[data-rf-cat]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      renderReframes();
    });
  });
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
