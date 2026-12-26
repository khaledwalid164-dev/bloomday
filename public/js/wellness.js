// Discreet optional Cycle Tracker, Smart Reminders (+ .ics export),
// and Calm Breathing (4-4-6) + 5-4-3-2-1 Grounding micro-tool.
// 100% Node.js-safe (browser globals guarded).

import { addDays, diffDays, pad } from './i18n.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export function getTodayCycleLog(wellness, dateKey) {
  const logs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? wellness.symptomLogs : null;
  if (!logs || !DATE_RE.test(String(dateKey || ''))) return { flow: '', symptoms: [] };
  const entry = logs[dateKey];
  if (!entry || typeof entry !== 'object') return { flow: '', symptoms: [] };
  const flow = VALID_FLOW_IDS.has(entry.flow) ? entry.flow : '';
  const symptoms = Array.isArray(entry.symptoms)
    ? Array.from(new Set(entry.symptoms.map(s => String(s || '')).filter(s => VALID_SYMPTOM_IDS.has(s))))
    : [];
  return { flow, symptoms };
}

export function logCycleSymptoms(wellness, dateKey, { flow, symptoms } = {}) {
  const w = { ...defWellness(), ...(wellness || {}) };
  const prevLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? wellness.symptomLogs : {};
  w.symptomLogs = { ...prevLogs };
  if (!DATE_RE.test(String(dateKey || ''))) return w;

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

export function logPeriodStart(wellness, dateKey) {
  const w = { ...defWellness(), ...(wellness || {}) };
  w.symptomLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? { ...wellness.symptomLogs } : {};
  if (!DATE_RE.test(String(dateKey || ''))) return w;
  const set = new Set([...(Array.isArray(w.periodStarts) ? w.periodStarts : []), dateKey]);
  w.periodStarts = Array.from(set).filter(d => DATE_RE.test(d)).sort().slice(-24);
  return w;
}

export function removePeriodStart(wellness, dateKey) {
  const w = { ...defWellness(), ...(wellness || {}) };
  w.symptomLogs = wellness && typeof wellness.symptomLogs === 'object' && wellness.symptomLogs ? { ...wellness.symptomLogs } : {};
  w.periodStarts = (Array.isArray(w.periodStarts) ? w.periodStarts : []).filter(d => d !== dateKey);
  return w;
}

export function getCycleStatus(wellness, todayKeyStr, lang = 'ar') {
  if (!wellness || wellness.cycleEnabled !== true) return null;
  const starts = (Array.isArray(wellness.periodStarts) ? wellness.periodStarts : []).filter(d => DATE_RE.test(d)).sort();
  if (!starts.length || !DATE_RE.test(String(todayKeyStr || ''))) return null;

  const cycleLength = Math.max(20, Math.min(45, Math.round(Number(wellness.cycleLength) || 28)));
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness.periodLength) || 5)));

  const pastStarts = starts.filter(s => s <= todayKeyStr);
  const anchor = pastStarts.length ? pastStarts[pastStarts.length - 1] : starts[0];
  const rawDiff = diffDays(todayKeyStr, anchor);
  const day = ((rawDiff % cycleLength) + cycleLength) % cycleLength + 1;
  const cyclesPassed = Math.floor(Math.max(0, rawDiff) / cycleLength);
  const nextPeriodKey = rawDiff < 0 ? anchor : addDays(anchor, (cyclesPassed + 1) * cycleLength);
  const daysUntilNext = Math.max(0, diffDays(nextPeriodKey, todayKeyStr));

  const follEnd = Math.max(periodLength + 1, cycleLength - 15);
  let phase = 'luteal';
  if (day <= periodLength) phase = 'menstrual';
  else if (day <= follEnd) phase = 'follicular';
  else if (day <= follEnd + 3) phase = 'ovulatory';

  const isAr = lang !== 'en';
  const labels = {
    menstrual: isAr ? 'أيام الراحة' : 'Menstrual',
    follicular: isAr ? 'طاقة متجددة' : 'Follicular',
    ovulatory: isAr ? 'ذروة النشاط' : 'Ovulatory',
    luteal: isAr ? 'تهدئة ولطف' : 'Luteal'
  };
  const tips = {
    menstrual: isAr
      ? 'كوني ألطف مع نفسكِ اليوم: مشروب دافئ، أهداف أقل وأخف، وراحة كافية.'
      : 'Go extra gently today: warm tea, lighter goals, and cozy rest.',
    follicular: isAr
      ? 'طاقتك تتجدد تدريجيًا — وقت مناسب لبداية هدف أو تعلّم شيء جديد.'
      : 'Energy tends to rise — lovely time to start something fresh or study deeply.',
    ovulatory: isAr
      ? 'وقتكِ حيوي ومناسب للتواصل، الإنجاز، أو قضاء وقت لطيف مع من تحبين.'
      : 'Bright social energy — great for teamwork, outreach, or tackling a bigger goal.',
    luteal: isAr
      ? 'رتّبي أولوياتك بهدوء وخفّفي الضغط، وتذكّري شرب الماء والنوم المبكر.'
      : 'Slow down gently, keep tasks bite-sized, hydrate well, and protect sleep.'
  };

  const scheduleAdvices = {
    menstrual: isAr
      ? 'خفّفي الكتل الزمنية اليوم إلى جلسات قصيرة (20–25 د) مع استراحات دافئة وأجّلي المهام المرهقة.'
      : 'Keep schedule blocks light (20–25m) with cozy breaks and defer draining tasks.',
    follicular: isAr
      ? 'مثالي لجلسات التركيز العميق، التعلّم الجديد، والتخطيط لبدايات الأسبوع.'
      : 'Great window for deep-focus blocks, learning new topics, and fresh project kickoffs.',
    ovulatory: isAr
      ? 'خصصي وقتكِ للاجتماعات، العروض، المحادثات المهمة، والتعاون مع الآخرين.'
      : 'Prioritize social blocks, presentations, teamwork, and high-visibility milestones.',
    luteal: isAr
      ? 'أنجزي المهام الروتينية، راجعي التفاصيل، واختمي يومكِ مبكرًا بمساحة هدوء.'
      : 'Favor tidy wrap-ups, review checklists, smaller blocks, and earlier wind-down.'
  };

  return {
    day,
    cycleLength,
    periodLength,
    phase,
    phaseLabel: labels[phase],
    nextPeriodKey,
    daysUntilNext,
    tip: tips[phase],
    scheduleAdvice: scheduleAdvices[phase],
    todayLog: getTodayCycleLog(wellness, todayKeyStr)
  };
}

export function isPeriodDay(wellness, dateKey) {
  if (!wellness || wellness.cycleEnabled !== true || !DATE_RE.test(String(dateKey || ''))) return false;
  const periodLength = Math.max(2, Math.min(10, Math.round(Number(wellness.periodLength) || 5)));
  const starts = (Array.isArray(wellness.periodStarts) ? wellness.periodStarts : []).filter(d => DATE_RE.test(d));
  return starts.some((start) => {
    const d = diffDays(dateKey, start);
    return d >= 0 && d < periodLength;
  });
}

export function isPredictedPeriodDay(wellness, dateKey) {
  if (!wellness || wellness.cycleEnabled !== true || !DATE_RE.test(String(dateKey || ''))) return false;
  if (isPeriodDay(wellness, dateKey)) return false;
  const starts = (Array.isArray(wellness.periodStarts) ? wellness.periodStarts : []).filter(d => DATE_RE.test(d)).sort();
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

export function exportReminderICS(reminder, lang = 'ar') {
  const [hhStr, mmStr] = String(reminder?.time || '09:00').split(':');
  const hh = pad(Math.max(0, Math.min(23, Number(hhStr) || 9)));
  const mm = pad(Math.max(0, Math.min(59, Number(mmStr) || 0)));
  const now = new Date();
  const y = now.getUTCFullYear();
  const mo = pad(now.getUTCMonth() + 1);
  const d = pad(now.getUTCDate());
  const dtStamp = `${y}${mo}${d}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const dtStart = `${y}${mo}${d}T${hh}${mm}00`;
  const titleRaw = reminder?.label?.[lang] || reminder?.title || (lang === 'en' ? 'BloomDay Reminder' : 'تذكير BloomDay');
  const summary = String(titleRaw).replace(/[\r\n,;]/g, ' ');
  const desc = lang === 'en'
    ? 'Gentle daily nudge from BloomDay.'
    : 'تذكير لطيف يومي من تطبيق BloomDay.';
  const uid = `${String(reminder?.id || 'rem').replace(/[^a-zA-Z0-9_-]/g, '')}@bloomday.app`;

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

function escapeICSText(value) {
  return String(value ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

export function exportAppointmentICS(appt, dateKey, lang = 'ar') {
  const isAr = lang !== 'en';
  const now = new Date();
  const yNow = now.getUTCFullYear();
  const moNow = pad(now.getUTCMonth() + 1);
  const dNow = pad(now.getUTCDate());
  const dtStamp = `${yNow}${moNow}${dNow}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;

  const dk = DATE_RE.test(String(dateKey || '')) ? String(dateKey) : `${yNow}-${moNow}-${dNow}`;
  const [yStr, mStr, dStr] = dk.split('-');

  const parseHHMM = (raw, fallbackH, fallbackM) => {
    const m = String(raw || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return { h: fallbackH, mi: fallbackM };
    return {
      h: Math.max(0, Math.min(23, Number(m[1]))),
      mi: Math.max(0, Math.min(59, Number(m[2])))
    };
  };

  const startT = parseHHMM(appt?.start ?? appt?.time, 9, 0);
  const startMinsTotal = startT.h * 60 + startT.mi;
  let endDk = dk;
  let endT;
  if (appt?.end && /^\d{1,2}:\d{2}$/.test(String(appt.end))) {
    endT = parseHHMM(appt.end, startT.h + 1, startT.mi);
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
  const uidBase = String(appt?.id || `${dk}-${startT.h}${startT.mi}`).replace(/[^a-zA-Z0-9_-]/g, '');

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

export function mountCalmBreathing(rootEl, lang = 'ar') {
  if (!rootEl) return () => {};
  const isAr = lang !== 'en';
  const orb = rootEl.querySelector('#calmOrb');
  const phaseEl = rootEl.querySelector('#calmPhase');
  const countEl = rootEl.querySelector('#calmCount');
  const toggleBtn = rootEl.querySelector('#calmToggle');
  const paneBreath = rootEl.querySelector('#calmPaneBreath');
  const paneGround = rootEl.querySelector('#calmPaneGround');
  const paneReframe = rootEl.querySelector('#calmPaneReframe');
  const thoughtInput = rootEl.querySelector('#calmThoughtInput');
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
      const tab = btn.dataset.calmTab;
      rootEl.querySelectorAll('[data-calm-tab]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      if (paneBreath) paneBreath.hidden = tab !== 'breath';
      if (paneGround) paneGround.hidden = tab !== 'ground';
      if (paneReframe) paneReframe.hidden = tab !== 'reframe';
      if (tab !== 'breath') stop();
    });
  });

  rootEl.querySelectorAll('[data-reframe-chip]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const id = chip.dataset.reframeChip;
      const entry = reframeMap[id];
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
