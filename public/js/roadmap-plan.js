// @ts-check
// BloomDay Roadmap Module — F01 Exam Mode & F02 Travel Mode (Wave 36 split from public/js/roadmap-modules.js).
// Zero circular imports: depends only on ./roadmap-core.js.
import { ROADMAP_SCHEMA_VERSION, TIME_RE, MS_PER_MIN, MS_PER_HOUR, makeId, cleanText, isPlainObject, isValidDateKey, dateKeyToUtcMs, addDaysKey, diffDaysKey, isValidTimeZone, getZonedParts, getZoneOffsetMinutes, formatOffsetLabel, cloneData, toDateKeyInZone } from './roadmap-core.js';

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

  /** @type {import('./roadmap-core.js').BilingualText | null} */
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
