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
function toAsciiDigits(value) {
  return String(value ?? '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

/** @param {unknown} value */
function toNonNegFloat(value) {
  const n = typeof value === 'number' ? value : parseFloat(toAsciiDigits(value));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** @param {number} value */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** @param {number} value */
function round2(value) {
  return Math.round(value * 100) / 100;
}

/**
 * Format duration in minutes into clear bilingual text using Western ASCII digits ONLY.
 * @param {number} min
 * @param {'ar'|'en'|string} [lang='ar']
 * @returns {string}
 */
export function formatDurationArEn(min, lang = 'ar') {
  const isAr = lang !== 'en';
  const safe = Math.max(0, round1(toNonNegFloat(min)));
  if (safe === 0) return isAr ? '0 دقيقة' : '0 min';
  const hasHalf = Math.abs(safe - Math.round(safe)) >= 0.1;
  if (safe < 60) {
    const label = toAsciiDigits(hasHalf ? String(safe) : String(Math.round(safe)));
    if (!isAr) return `${label} min`;
    return Math.round(safe) === 1 && !hasHalf ? 'دقيقة واحدة' : `${label} د`;
  }
  const h = Math.floor(safe / 60);
  const rem = round1(safe - h * 60);
  if (rem < 0.1) return isAr ? `${h} س` : `${h}h`;
  const remStr = toAsciiDigits(Math.abs(rem - Math.round(rem)) >= 0.1 ? String(rem) : String(Math.round(rem)));
  return isAr ? `${h} س ${remStr} د` : `${h}h ${remStr}m`;
}

/**
 * Pluralize a count unit simply in AR/EN using Western ASCII digits.
 * @param {number} n
 * @param {string} unit
 * @param {'ar'|'en'|string} lang
 */
function fmtCountWithUnit(n, unit, lang) {
  const cleanN = toAsciiDigits(String(round2(Math.max(0, n))));
  const u = String(unit || '').trim();
  if (!u) return cleanN;
  const isAr = lang !== 'en';
  if (!isAr) {
    if (n !== 1 && /^(page|cup|glass|problem|exercise|lesson|chapter|step|time|liter)$/i.test(u)) return `${cleanN} ${u}s`;
    return `${cleanN} ${u}`;
  }
  if (n >= 3 && n <= 10 && Number.isInteger(n)) {
    const map = /** @type {Record<string, string>} */ ({
      'صفحة': 'صفحات', 'كوب': 'أكواب', 'مسألة': 'مسائل', 'تمرين': 'تمارين',
      'درس': 'دروس', 'فصل': 'فصول', 'محاضرة': 'محاضرات', 'خطوة': 'خطوات',
      'مرة': 'مرات', 'لتر': 'لترات', 'دقيقة': 'دقائق', 'ساعة': 'ساعات'
    });
    if (map[u]) return `${cleanN} ${map[u]}`;
  }
  return `${cleanN} ${u}`;
}

/**
 * Whether a goal or habit should show the universal honest completion prompt
 * when the user taps Done before finishing (timed goals OR multi-count > 1).
 * @param {Record<string, any>|null|undefined} item
 * @returns {boolean}
 */
export function shouldPromptUniversalCompletion(item) {
  if (!item || typeof item !== 'object' || item.done) return false;
  const target = toNonNegFloat(item.target);
  if (item.kind === 'time' && target > 0) return true;
  if (item.kind === 'count' && target > 1) return true;
  return false;
}

/**
 * Format exact remaining progress & friendly honest message (Western digits ONLY).
 * @param {Record<string, any>|null|undefined} item
 * @param {number} [doneValue=0]
 * @param {'ar'|'en'|string} [lang='ar']
 */
export function formatRemainingTargetArEn(item, doneValue = 0, lang = 'ar') {
  const isAr = lang !== 'en';
  const kind = item?.kind === 'time' ? 'time' : (item?.kind === 'count' ? 'count' : 'check');
  const target = kind === 'time' ? round1(toNonNegFloat(item?.target)) : round2(toNonNegFloat(item?.target));
  const done = Math.max(0, Math.min(target, kind === 'time' ? round1(toNonNegFloat(doneValue)) : round2(toNonNegFloat(doneValue))));
  const remaining = Math.max(0, kind === 'time' ? round1(target - done) : round2(target - done));
  const unit = String(item?.unit || '');
  const remLabel = kind === 'time' ? formatDurationArEn(remaining, lang) : fmtCountWithUnit(remaining, unit, lang);
  const doneLabel = kind === 'time' ? formatDurationArEn(done, lang) : fmtCountWithUnit(done, unit, lang);
  const targetLabel = kind === 'time' ? formatDurationArEn(target, lang) : fmtCountWithUnit(target, unit, lang);
  const pct = target > 0 ? Math.min(100, Math.round((done / target) * 100)) : 0;

  const messageAr = remaining <= 0
    ? 'أحسنتِ! أتممتِ الهدف بالكامل ✓'
    : `تبقّى لكِ ${remLabel} لم تُنجَز بعد`;
  const messageEn = remaining <= 0
    ? 'Well done! Target 100% completed ✓'
    : `${remLabel} remaining`;

  return {
    kind,
    target,
    done,
    remaining,
    pct,
    doneLabel,
    targetLabel,
    remLabel,
    messageAr,
    messageEn,
    message: isAr ? messageAr : messageEn
  };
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

/**
 * Build the Universal Honest Completion Modal HTML for ANY timed (`kind === 'time'`)
 * OR multi-count (`kind === 'count' && target > 1`) goal or habit.
 * Uses Western ASCII digits (0123456789) exclusively.
 * @param {Record<string, any>} item
 * @param {'ar'|'en'|string} [lang='ar']
 * @param {{ showTimerButton?: boolean, initialDone?: number }} [opts={}]
 * @returns {string}
 */
export function buildUniversalCompletionModalHtml(item, lang = 'ar', opts = {}) {
  const isAr = lang !== 'en';
  const kind = item?.kind === 'time' ? 'time' : 'count';
  const title = String(item?.t || item?.title || '');
  const initialDone = opts.initialDone !== undefined
    ? toNonNegFloat(opts.initialDone)
    : toNonNegFloat(item?.count);
  const info = formatRemainingTargetArEn(item, initialDone, lang);
  const question = kind === 'time'
    ? (isAr ? 'هل أنجزتِ المدة بالكامل؟' : 'Did you complete the full duration?')
    : (isAr ? 'هل أنجزتِ العدد بالكامل؟' : 'Did you complete the full target?');
  const curH = Math.floor(info.done / 60);
  const curM = Math.round(info.done - curH * 60);
  const showTimer = kind === 'time' && opts.showTimerButton !== false;

  return `<div class="goal-guard-modal" data-uc-modal="1">
    <h3 style="margin:0 0 6px">${esc(question)}</h3>
    ${title ? `<p class="tiny muted" style="margin:0 0 6px"><b>${esc(title)}</b></p>` : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
      <span class="pill">${esc(isAr ? 'الهدف:' : 'Target:')} <bdi class="num">${esc(info.targetLabel)}</bdi></span>
      ${info.done > 0 ? `<span class="pill">${esc(isAr ? 'أُنجز:' : 'Done:')} <bdi class="num">${esc(info.doneLabel)}</bdi></span>` : ''}
      ${info.remaining > 0 ? `<span class="pill">${esc(info.message)}</span>` : ''}
    </div>
    <div class="pbar" style="margin-bottom:12px" aria-hidden="true"><i id="ucModalBar" style="width:${info.pct}%"></i></div>
    <div class="actionrow" style="display:grid;gap:8px">
      <button type="button" class="btn sm" data-uc-act="full">${esc(isAr ? 'نعم، أنجزتُه بالكامل ✓' : 'Yes, 100% done ✓')}</button>
      <button type="button" class="btn soft sm" data-uc-act="showPartial">${esc(isAr ? 'لا، أنجزتُ جزءًا فقط' : 'No, partially done')}</button>
      ${showTimer ? `<button type="button" class="btn ghost sm" data-uc-act="resumeTimer">${esc(isAr ? 'تشغيل/متابعة المؤقت' : 'Start / Resume timer')}</button>` : ''}
    </div>
    <div id="ucPartialWrap" hidden style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line);display:grid;gap:10px">
      <b class="tiny">${esc(isAr ? 'كم أنجزتِ؟' : 'How much did you complete?')}</b>
      ${kind === 'time' ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field" style="margin:0">
            <label class="tiny muted" for="ucHours">${esc(isAr ? 'الساعات (0–24)' : 'Hours (0–24)')}</label>
            <input id="ucHours" class="inp num" type="number" inputmode="numeric" min="0" max="24" step="1" value="${esc(String(curH))}">
          </div>
          <div class="field" style="margin:0">
            <label class="tiny muted" for="ucMins">${esc(isAr ? 'الدقائق (0–59)' : 'Minutes (0–59)')}</label>
            <input id="ucMins" class="inp num" type="number" inputmode="numeric" min="0" max="59" step="1" value="${esc(String(curM))}">
          </div>
        </div>` : `
        <div class="field" style="margin:0">
          <label class="tiny muted" for="ucCount">${esc(isAr ? 'العدد المُنجَز' : 'Completed count')}${item?.unit ? ` (${esc(item.unit)})` : ''}</label>
          <input id="ucCount" class="inp num" type="number" inputmode="decimal" min="0" max="99999" step="any" value="${esc(String(info.done))}">
        </div>`}
      <div class="tiny" id="ucRemPreview" style="font-weight:600;color:var(--primary-strong,var(--ink))">${esc(info.message)}</div>
      <button type="button" class="btn sm" data-uc-act="savePartial">${esc(isAr ? 'حفظ التقدّم الجزئي' : 'Save partial progress')}</button>
    </div>
  </div>`;
}

/**
 * Bind interactive listeners for `buildUniversalCompletionModalHtml`.
 * @param {HTMLElement|null} root
 * @param {Record<string, any>} item
 * @param {'ar'|'en'|string} [lang='ar']
 * @param {{
 *   onFull?: () => void,
 *   onPartial?: (doneVal: number, info: ReturnType<typeof formatRemainingTargetArEn>) => void,
 *   onResumeTimer?: () => void
 * }} [callbacks={}]
 */
export function bindUniversalCompletionModal(root, item, lang = 'ar', callbacks = {}) {
  if (!root) return;
  const kind = item?.kind === 'time' ? 'time' : 'count';
  const target = kind === 'time' ? round1(toNonNegFloat(item?.target)) : round2(toNonNegFloat(item?.target));
  const partialWrap = /** @type {HTMLElement|null} */ (root.querySelector('#ucPartialWrap'));
  const remPrev = /** @type {HTMLElement|null} */ (root.querySelector('#ucRemPreview'));
  const barEl = /** @type {HTMLElement|null} */ (root.querySelector('#ucModalBar'));
  const hoursEl = /** @type {HTMLInputElement|null} */ (root.querySelector('#ucHours'));
  const minsEl = /** @type {HTMLInputElement|null} */ (root.querySelector('#ucMins'));
  const countEl = /** @type {HTMLInputElement|null} */ (root.querySelector('#ucCount'));

  const readDone = () => {
    if (kind === 'time') {
      const h = Math.max(0, Math.min(24, Math.floor(toNonNegFloat(hoursEl?.value))));
      const m = h === 24 ? 0 : Math.max(0, Math.min(59, Math.floor(toNonNegFloat(minsEl?.value))));
      return Math.min(target > 0 ? target : 1440, h * 60 + m);
    }
    return Math.min(99999, Math.max(0, round2(toNonNegFloat(countEl?.value))));
  };

  const refreshPreview = () => {
    const val = readDone();
    const info = formatRemainingTargetArEn(item, val, lang);
    if (remPrev) remPrev.textContent = info.message;
    if (barEl) barEl.style.width = `${info.pct}%`;
  };

  hoursEl?.addEventListener('input', refreshPreview);
  minsEl?.addEventListener('input', refreshPreview);
  countEl?.addEventListener('input', refreshPreview);

  root.querySelector('[data-uc-act="full"]')?.addEventListener('click', () => callbacks.onFull?.());
  root.querySelector('[data-uc-act="showPartial"]')?.addEventListener('click', () => {
    if (partialWrap) {
      partialWrap.hidden = false;
      refreshPreview();
      (kind === 'time' ? hoursEl : countEl)?.focus?.();
    }
  });
  root.querySelector('[data-uc-act="resumeTimer"]')?.addEventListener('click', () => callbacks.onResumeTimer?.());
  root.querySelector('[data-uc-act="savePartial"]')?.addEventListener('click', () => {
    const val = readDone();
    const info = formatRemainingTargetArEn(item, val, lang);
    if (target > 0 && val >= target) {
      callbacks.onFull?.();
    } else {
      callbacks.onPartial?.(val, info);
    }
  });
}
