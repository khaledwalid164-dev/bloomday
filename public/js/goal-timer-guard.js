// @ts-check
/**
 * Realistic Time-Based Goal Guard for BloomDay.
 * Prevents premature completion of timed goals (kind === 'time') unless elapsed time
 * reaches >= 90% of targetMin, with honest floor checks for both 'flexible' and 'countdown' modes.
 * Pure ESM, zero side effects, browser & Node.js safe.
 */

const COMPLETION_THRESHOLD = 0.9;
const MS_PER_MIN = 60000;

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
function toNonNegFloat(value) {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? ''));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** @param {number} value */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/**
 * Format duration in minutes into clear bilingual text.
 * @param {number} min
 * @param {'ar'|'en'|string} [lang='ar']
 * @returns {string}
 */
export function formatDurationArEn(min, lang = 'ar') {
  const isAr = lang !== 'en';
  const safe = Math.max(0, round1(toNonNegFloat(min)));
  if (safe === 0) return isAr ? '0 دقيقة' : '0 min';
  const totalMins = Math.round(safe);
  const hasHalf = Math.abs(safe - Math.round(safe)) >= 0.1;
  if (safe < 60) {
    const label = hasHalf ? String(safe) : String(Math.round(safe));
    if (!isAr) return `${label} min`;
    return Math.round(safe) === 1 && !hasHalf ? 'دقيقة واحدة' : `${label} د`;
  }
  const h = Math.floor(totalMins / 60);
  const rem = round1(safe - h * 60);
  if (rem < 0.1) return isAr ? `${h} س` : `${h}h`;
  const remStr = Math.abs(rem - Math.round(rem)) >= 0.1 ? String(rem) : String(Math.round(rem));
  return isAr ? `${h} س ${remStr} د` : `${h}h ${remStr}m`;
}

/**
 * Resolve timed goal tracking mode: 'flexible' (default) or 'countdown'.
 * @param {Record<string, any>|null|undefined} goal
 * @returns {'flexible'|'countdown'}
 */
export function getGoalTimerMode(goal) {
  return goal?.timerMode === 'countdown' ? 'countdown' : 'flexible';
}

/**
 * Compute realistic elapsed minutes for a timed goal with honest floor capping.
 * Never credits full targetMin when created recently with 0 timer run.
 * @param {Record<string, any>|null|undefined} goal
 * @param {number} [nowMs=Date.now()]
 * @returns {{ elapsedMin: number, trackedMin: number, wallMin: number, running: boolean, mode: 'flexible'|'countdown' }}
 */
export function computeGoalElapsedMin(goal, nowMs = Date.now()) {
  const mode = getGoalTimerMode(goal);
  if (!goal || typeof goal !== 'object') {
    return { elapsedMin: 0, trackedMin: 0, wallMin: Infinity, running: false, mode };
  }
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const accumMs = toNonNegFloat(goal.timerAccumMs);
  const runningStart = toNonNegFloat(goal.timerStartedAt) || toNonNegFloat(goal.timer);
  const running = runningStart > 0 && runningStart <= now;
  const liveSliceMs = running ? Math.max(0, now - runningStart) : 0;
  const timerMin = (accumMs + liveSliceMs) / MS_PER_MIN;
  const countMin = toNonNegFloat(goal.count);
  const trackedMin = Math.max(timerMin, countMin);

  const origins = [
    toNonNegFloat(goal.startedAt),
    toNonNegFloat(goal.createdAt),
    toNonNegFloat(goal.at),
    runningStart
  ].filter(v => v > 0 && v <= now);
  const originMs = origins.length ? Math.min(...origins) : 0;
  const wallMin = originMs > 0 ? Math.max(0, (now - originMs) / MS_PER_MIN) : Infinity;

  if (goal.customActualMin === true) {
    const manualMin = round1(toNonNegFloat(goal.actualMinutes ?? trackedMin));
    return { elapsedMin: manualMin, trackedMin: round1(trackedMin), wallMin: Number.isFinite(wallMin) ? round1(wallMin) : Infinity, running, mode };
  }

  let rawElapsed = trackedMin;
  if (mode === 'flexible' && trackedMin <= 0 && Number.isFinite(wallMin)) {
    rawElapsed = wallMin;
  } else if (Number.isFinite(wallMin) && trackedMin > wallMin) {
    // Cap unverified claimed count against real wall time since the goal existed
    rawElapsed = wallMin;
  }

  return {
    elapsedMin: round1(Math.max(0, rawElapsed)),
    trackedMin: round1(trackedMin),
    wallMin: Number.isFinite(wallMin) ? round1(wallMin) : Infinity,
    running,
    mode
  };
}

/**
 * Evaluate whether a timed goal may be marked complete right now.
 * Requires elapsedMin >= targetMin * 0.9 for timed goals with target > 0.
 * @param {Record<string, any>|null|undefined} goal
 * @param {number} [nowMs=Date.now()]
 */
export function evaluateTimedGoalCompletion(goal, nowMs = Date.now()) {
  const mode = getGoalTimerMode(goal);
  const targetMin = round1(toNonNegFloat(goal?.target));
  if (!goal || goal.kind !== 'time' || targetMin <= 0) {
    return { allowComplete: true, mode, elapsedMin: 0, targetMin, remainingMin: 0, ratio: 1, running: false, messageAr: '', messageEn: '' };
  }
  const { elapsedMin, running } = computeGoalElapsedMin(goal, nowMs);
  const requiredMin = targetMin * COMPLETION_THRESHOLD;
  const remainingMin = Math.max(0, round1(targetMin - elapsedMin));
  const ratio = Math.min(1, round1(elapsedMin / targetMin));
  if (elapsedMin >= requiredMin) {
    return { allowComplete: true, mode, elapsedMin, targetMin, remainingMin, ratio, running, messageAr: '', messageEn: '' };
  }
  const elapsedAr = formatDurationArEn(elapsedMin, 'ar');
  const targetAr = formatDurationArEn(targetMin, 'ar');
  const remAr = formatDurationArEn(remainingMin, 'ar');
  const elapsedEn = formatDurationArEn(elapsedMin, 'en');
  const targetEn = formatDurationArEn(targetMin, 'en');
  const remEn = formatDurationArEn(remainingMin, 'en');

  const messageAr = elapsedMin <= 0
    ? `لم يبدأ المؤقت لهذا الهدف (${targetAr}) بعد. شغّلي المؤقت أو احفظي التقدّم الفعلي قبل إغلاقه.`
    : `مرّ ${elapsedAr} فقط من أصل ${targetAr} — يتبقّى ${remAr}. هل تودين حفظ التقدّم الجزئي أو متابعة المؤقت؟`;
  const messageEn = elapsedMin <= 0
    ? `No timer time has been logged for this ${targetEn} goal yet. Start the timer or enter your actual time before completing.`
    : `Only ${elapsedEn} logged out of ${targetEn} — ${remEn} remaining. Save partial progress, resume the timer, or edit actual minutes?`;

  return { allowComplete: false, mode, elapsedMin, targetMin, remainingMin, ratio, running, messageAr, messageEn };
}

/**
 * Start a goal timer immutably.
 * @param {Record<string, any>} goal
 * @param {number} [nowMs=Date.now()]
 */
export function startGoalTimer(goal, nowMs = Date.now()) {
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const already = toNonNegFloat(goal?.timerStartedAt) || toNonNegFloat(goal?.timer);
  if (already > 0) return { ...goal, timer: already, timerStartedAt: already };
  return {
    ...goal,
    timer: now,
    timerStartedAt: now,
    startedAt: toNonNegFloat(goal?.startedAt) || now,
    timerAccumMs: toNonNegFloat(goal?.timerAccumMs)
  };
}

/**
 * Pause a goal timer immutably and fold active slice into timerAccumMs + count (minutes).
 * @param {Record<string, any>} goal
 * @param {number} [nowMs=Date.now()]
 */
export function pauseGoalTimer(goal, nowMs = Date.now()) {
  const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const runningStart = toNonNegFloat(goal?.timerStartedAt) || toNonNegFloat(goal?.timer);
  const accumMs = toNonNegFloat(goal?.timerAccumMs) + (runningStart > 0 && runningStart <= now ? now - runningStart : 0);
  const countMin = round1(Math.max(toNonNegFloat(goal?.count), accumMs / MS_PER_MIN));
  return {
    ...goal,
    timer: null,
    timerStartedAt: null,
    timerAccumMs: Math.round(accumMs),
    count: countMin
  };
}

/**
 * Build clean inline confirmation modal HTML with the 3 honest timed-goal actions.
 * @param {ReturnType<typeof evaluateTimedGoalCompletion>} evaluation
 * @param {'ar'|'en'|string} [lang='ar']
 * @param {{ goalTitle?: string, goalId?: string }} [opts={}]
 * @returns {string}
 */
export function buildTimedGoalGuardModalHtml(evaluation, lang = 'ar', opts = {}) {
  const isAr = lang !== 'en';
  const msg = isAr ? evaluation.messageAr : evaluation.messageEn;
  const elapsedLabel = formatDurationArEn(evaluation.elapsedMin, lang);
  const targetLabel = formatDurationArEn(evaluation.targetMin, lang);
  const remLabel = formatDurationArEn(evaluation.remainingMin, lang);
  const titleHtml = opts.goalTitle ? `<p class="tiny muted" style="margin:2px 0 8px">${esc(opts.goalTitle)}</p>` : '';
  const pct = Math.max(0, Math.min(99, Math.round((evaluation.elapsedMin / Math.max(1, evaluation.targetMin)) * 100)));

  return `<div class="goal-guard-modal" data-goal-guard-id="${esc(opts.goalId || '')}">
    <h3 style="margin:0 0 4px">${esc(isAr ? 'الوقت الفعلي غير مكتمل بعد' : 'Time target not reached yet')}</h3>
    ${titleHtml}
    <p class="tiny" style="margin:0 0 10px">${esc(msg)}</p>
    <div class="goal-guard-stats" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px">
      <span class="pill"><bdi>${esc(elapsedLabel)}</bdi> / <bdi>${esc(targetLabel)}</bdi></span>
      <span class="pill">${esc(isAr ? 'المتبقّي:' : 'Left:')} <bdi>${esc(remLabel)}</bdi></span>
      <span class="pill">${esc(evaluation.mode === 'countdown' ? (isAr ? 'مؤقت متواصل' : 'Countdown') : (isAr ? 'مرن خلال اليوم' : 'Flexible'))}</span>
    </div>
    <div class="pbar" style="margin-bottom:12px" aria-hidden="true"><i style="width:${pct}%"></i></div>
    <div class="goal-guard-custom" style="display:grid;gap:6px;margin-bottom:12px">
      <label class="tiny muted" for="goalGuardActualMin">${esc(isAr ? 'أو أدخلي الدقائق الفعلية التي أنجزتِها:' : 'Or enter the actual minutes completed:')}</label>
      <input id="goalGuardActualMin" class="inp num" type="number" step="0.5" min="0" value="${esc(String(evaluation.elapsedMin || ''))}" placeholder="${esc(String(evaluation.targetMin))}">
    </div>
    <div class="actionrow" style="display:grid;gap:8px">
      <button type="button" class="btn sm" data-goal-guard-act="resumeTimer">${esc(evaluation.running ? (isAr ? 'متابعة المؤقت الحالي' : 'Keep timer running') : (isAr ? 'تشغيل/متابعة المؤقت' : 'Start / Resume timer'))}</button>
      <button type="button" class="btn soft sm" data-goal-guard-act="savePartial">${esc(isAr ? 'حفظ التقدّم الجزئي' : 'Save partial progress')}</button>
      <button type="button" class="btn ghost sm" data-goal-guard-act="customMinutes">${esc(isAr ? 'تعديل المدة الفعلية' : 'Update actual duration')}</button>
    </div>
  </div>`;
}
