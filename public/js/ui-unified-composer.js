// @ts-check
/**
 * BloomDay v12.0 — Shared Unified Goal & Habit Composer.
 * Used by BOTH the Add Goal sheet (`ui-goal-sheets.js`) and the Habits tab (`ui-habits-and-modals.js`).
 * Supports:
 * - Natural language title + smart NLP preview
 * - 13 categories
 * - Check | Time (Hours 0–24 + Minutes 0–59, up to 1440 min / 24h) | Count (up to 99999 + unit)
 * - Time of day (anytime, morning, noon, evening)
 * - Schedule / Recurrence pills: Today only, Daily, Specific days, Active/Rest, Every N days, Weekly quota, Monthly quota
 * - `prefill(...)` to populate the editable form from any suggestion chip without blind auto-insert!
 */
import { CATS, norm, parseGoal, targetText, timeLabel } from './i18n.js';
import { parseSmartTask, normalizeNumbers } from './quantity-parser.js';

/** @type {Record<string, typeof CATS[keyof typeof CATS]>} */
const CAT_MAP = CATS;

export const UNIFIED_CAT_ORDER = [
  'study', 'health', 'water', 'fitness', 'selfcare', 'home',
  'read', 'work', 'social', 'money', 'sleep', 'creative', 'general'
];

export const UNIFIED_RECURRENCES = [
  { id: 'today', ar: 'اليوم فقط', en: 'Today only' },
  { id: 'daily', ar: 'يوميًا', en: 'Daily' },
  { id: 'weekdays', ar: 'أيام محددة', en: 'Specific days' },
  { id: 'cycle_on_rest', ar: 'نشاط ثم راحة', en: 'Active / Rest' },
  { id: 'every_n_days', ar: 'كل عدة أيام', en: 'Every N days' },
  { id: 'weekly_quota', ar: 'مرات أسبوعيًا', en: 'Weekly quota' },
  { id: 'monthly_quota', ar: 'مرات شهريًا', en: 'Monthly quota' }
];

const DAY_PILLS = [
  [6, 'سبت', 'Sat'], [0, 'أحد', 'Sun'], [1, 'إثنين', 'Mon'],
  [2, 'ثلاثاء', 'Tue'], [3, 'أربعاء', 'Wed'], [4, 'خميس', 'Thu'], [5, 'جمعة', 'Fri']
];

const TIME_OF_DAY_OPTIONS = [
  { id: '', ar: 'أي وقت', en: 'Anytime' },
  { id: 'morning', ar: 'الصباح', en: 'Morning' },
  { id: 'noon', ar: 'الظهيرة', en: 'Midday' },
  { id: 'evening', ar: 'المساء', en: 'Evening' }
];

const COMPOSER_STYLE = `<style>
.bd-ucomp{display:grid;gap:12px}
.bd-ucomp .uc-group{display:grid;gap:6px}
.bd-ucomp .uc-lbl{font-size:.82rem;font-weight:700;color:var(--ink-soft,var(--muted))}
.bd-ucomp .uc-pills{display:flex;flex-wrap:wrap;gap:6px}
.bd-ucomp .uc-cat-pills{display:flex;flex-wrap:wrap;gap:6px;max-height:112px;overflow-y:auto;padding-bottom:2px}
.bd-ucomp .uc-row2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.bd-ucomp .uc-time-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:end}
.bd-ucomp .uc-preview{padding:8px 12px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line);font-size:.84rem;min-height:36px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.bd-ucomp .uc-subbox{padding:10px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line);display:grid;gap:8px}
.bd-ucomp .uc-pill-btn[aria-pressed="true"]{background:var(--primary);color:var(--on-accent,#fff);border-color:var(--primary)}
</style>`;

/** @param {unknown} v @param {number} min @param {number} max @param {number} fallback */
function clampNum(v, min, max, fallback) {
  const cleaned = normalizeNumbers(String(v ?? '')).text.replace(/[^\d.-]/g, '');
  const n = parseFloat(cleaned);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

/** @param {number} n */
function round2(n) {
  return Math.round(n * 100) / 100;
}

/** @param {string} txt */
function detectTimeUnit(txt) {
  return /^(min|mins|minute|minutes|hr|hrs|hour|hours|دقيقة|دقائق|دقيقتين|د|ساعة|ساعات|ساعتين|س)$/i.test(String(txt || '').trim());
}

/**
 * Render the shared unified composer HTML.
 * @param {{
 *   idPrefix?: string,
 *   lang?: string,
 *   defaultFreq?: string,
 *   showTodayOnly?: boolean,
 *   esc: (s: unknown) => string,
 *   catIcon?: (cat: string) => string,
 *   submitLabel?: string,
 *   titleInputId?: string,
 *   submitBtnId?: string,
 *   placeholder?: string
 * }} opts
 */
export function renderUnifiedComposerHtml(opts) {
  const p = opts.idPrefix || 'uc';
  const ar = opts.lang !== 'en';
  const e = opts.esc;
  const defFreq = opts.defaultFreq || 'today';
  const showToday = opts.showTodayOnly !== false;
  const titleId = opts.titleInputId || `${p}Title`;
  const submitId = opts.submitBtnId || `${p}Submit`;
  const recs = showToday ? UNIFIED_RECURRENCES : UNIFIED_RECURRENCES.filter(r => r.id !== 'today');
  const ph = opts.placeholder || (ar
    ? 'مثال: مذاكرة فيزياء 2 ساعة و30 دقيقة الصبح · أو قراءة 20 صفحة'
    : 'e.g. Study physics 2h 30m morning · or Read 20 pages');
  const subLabel = opts.submitLabel || (ar ? '+ أضيفي' : '+ Add');

  return `${COMPOSER_STYLE}<div class="bd-ucomp" id="${e(p)}Root" data-ucomp-prefix="${e(p)}">
    <div class="uc-group">
      <label class="uc-lbl" for="${e(titleId)}">${e(ar ? 'العنوان (يدعم الكتابة الطبيعية)' : 'Title (natural language supported)')}</label>
      <textarea id="${e(titleId)}" class="inp" rows="2" maxlength="160" style="min-height:66px" placeholder="${e(ph)}"></textarea>
      <div class="uc-preview" id="${e(p)}Prev">
        <span class="tiny muted">${e(ar ? 'اكتبي هدفكِ أو اختاري اقتراحًا بالأسفل لتعبئة النموذج وتعديله.' : 'Type your goal or tap a suggestion below to pre-fill and edit.')}</span>
      </div>
    </div>

    <div class="uc-group">
      <span class="uc-lbl">${e(ar ? 'التصنيف' : 'Category')}</span>
      <div class="uc-cat-pills" id="${e(p)}Cats" role="group" aria-label="${e(ar ? 'التصنيف' : 'Category')}">
        ${UNIFIED_CAT_ORDER.map(cid => {
          const meta = CAT_MAP[cid] || CAT_MAP.general;
          const lbl = ar ? meta.ar : meta.en;
          return `<button type="button" class="pill btn-pill uc-pill-btn" data-uc-cat="${e(cid)}" aria-pressed="${cid === 'general'}">${opts.catIcon ? opts.catIcon(cid) : ''}${e(lbl)}</button>`;
        }).join('')}
      </div>
    </div>

    <div class="uc-group">
      <span class="uc-lbl">${e(ar ? 'نوع الهدف' : 'Target kind')}</span>
      <div class="uc-pills" id="${e(p)}Kinds" role="group" aria-label="${e(ar ? 'نوع الهدف' : 'Target kind')}">
        <button type="button" class="tab uc-pill-btn" data-uc-kind="check" aria-pressed="true">${e(ar ? 'إنجاز بسيط' : 'Check')}</button>
        <button type="button" class="tab uc-pill-btn" data-uc-kind="time" aria-pressed="false">${e(ar ? 'مدة (حتى 24 س)' : 'Time (up to 24h)')}</button>
        <button type="button" class="tab uc-pill-btn" data-uc-kind="count" aria-pressed="false">${e(ar ? 'عدد' : 'Count')}</button>
      </div>
    </div>

    <div class="uc-subbox" id="${e(p)}TimeBox" hidden>
      <div class="uc-time-pair">
        <div class="field" style="margin:0">
          <label class="tiny muted" for="${e(p)}Hours">${e(ar ? 'الساعات (0–24)' : 'Hours (0–24)')}</label>
          <input id="${e(p)}Hours" class="inp num" type="number" inputmode="numeric" min="0" max="24" step="1" value="0">
        </div>
        <div class="field" style="margin:0">
          <label class="tiny muted" for="${e(p)}Mins">${e(ar ? 'الدقائق (0–59)' : 'Minutes (0–59)')}</label>
          <input id="${e(p)}Mins" class="inp num" type="number" inputmode="numeric" min="0" max="59" step="1" value="30">
        </div>
      </div>
      <div class="tiny muted" id="${e(p)}TimeSummary"></div>
      <div class="field" style="margin:0">
        <label class="tiny muted" for="${e(p)}TimerMode">${e(ar ? 'أسلوب المتابعة' : 'Tracking mode')}</label>
        <select id="${e(p)}TimerMode" class="inp" style="min-height:38px">
          <option value="flexible">${e(ar ? 'مرن (موزّع على اليوم)' : 'Flexible (across the day)')}</option>
          <option value="countdown">${e(ar ? 'عدّاد متواصل (إيقاف/استئناف)' : 'Countdown timer (pause/resume)')}</option>
        </select>
      </div>
    </div>

    <div class="uc-subbox" id="${e(p)}CountBox" hidden>
      <div class="uc-row2">
        <div class="field" style="margin:0">
          <label class="tiny muted" for="${e(p)}CountVal">${e(ar ? 'العدد المستهدف' : 'Target count')}</label>
          <input id="${e(p)}CountVal" class="inp num" type="number" inputmode="decimal" min="0.1" max="99999" step="any" value="10">
        </div>
        <div class="field" style="margin:0">
          <label class="tiny muted" for="${e(p)}CountUnit">${e(ar ? 'الوحدة (صفحة، كوب، مرة…)' : 'Unit (pages, cups…)')}</label>
          <input id="${e(p)}CountUnit" class="inp" maxlength="24" placeholder="${e(ar ? 'صفحة' : 'pages')}">
        </div>
      </div>
      <div class="tiny" id="${e(p)}CountErr" style="color:var(--danger,#B33B4B)" role="alert" hidden></div>
    </div>

    <div class="uc-group">
      <span class="uc-lbl">${e(ar ? 'وقت اليوم' : 'Time of day')}</span>
      <div class="uc-pills" id="${e(p)}Times" role="group" aria-label="${e(ar ? 'وقت اليوم' : 'Time of day')}">
        ${TIME_OF_DAY_OPTIONS.map(opt =>
          `<button type="button" class="pill btn-pill uc-pill-btn" data-uc-time="${e(opt.id)}" aria-pressed="${opt.id === ''}">${e(ar ? opt.ar : opt.en)}</button>`
        ).join('')}
      </div>
    </div>

    <div class="uc-group">
      <span class="uc-lbl">${e(ar ? 'الجدول والتكرار' : 'Schedule & recurrence')}</span>
      <div class="uc-pills" id="${e(p)}Freqs" role="group" aria-label="${e(ar ? 'التكرار' : 'Recurrence')}">
        ${recs.map(r =>
          `<button type="button" class="tab uc-pill-btn" data-uc-freq="${e(r.id)}" aria-pressed="${r.id === defFreq}">${e(ar ? r.ar : r.en)}</button>`
        ).join('')}
      </div>
      <div id="${e(p)}FreqOpts"></div>
    </div>

    <div class="actionrow">
      <button type="button" class="btn" id="${e(submitId)}" style="flex:1">${e(subLabel)}</button>
    </div>
  </div>`;
}

/**
 * Mount interactive handlers onto a rendered unified composer.
 * @param {HTMLElement} host
 * @param {{
 *   idPrefix?: string,
 *   lang?: string,
 *   defaultFreq?: string,
 *   tk?: string,
 *   esc: (s: unknown) => string,
 *   catIcon?: (cat: string) => string,
 *   titleInputId?: string,
 *   submitBtnId?: string,
 *   onSubmit?: (payload: any) => void
 * }} opts
 */
export function mountUnifiedComposer(host, opts) {
  const p = opts.idPrefix || 'uc';
  const ar = opts.lang !== 'en';
  const e = opts.esc;
  const titleId = opts.titleInputId || `${p}Title`;
  const submitId = opts.submitBtnId || `${p}Submit`;

  const root = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}Root`));
  const titleEl = /** @type {HTMLTextAreaElement|HTMLInputElement|null} */ (host.querySelector(`#${titleId}`));
  const prevEl = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}Prev`));
  const timeBox = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}TimeBox`));
  const countBox = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}CountBox`));
  const hoursEl = /** @type {HTMLInputElement|null} */ (host.querySelector(`#${p}Hours`));
  const minsEl = /** @type {HTMLInputElement|null} */ (host.querySelector(`#${p}Mins`));
  const timeSumEl = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}TimeSummary`));
  const timerModeEl = /** @type {HTMLSelectElement|null} */ (host.querySelector(`#${p}TimerMode`));
  const countValEl = /** @type {HTMLInputElement|null} */ (host.querySelector(`#${p}CountVal`));
  const countUnitEl = /** @type {HTMLInputElement|null} */ (host.querySelector(`#${p}CountUnit`));
  const countErrEl = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}CountErr`));
  const freqOptsEl = /** @type {HTMLElement|null} */ (host.querySelector(`#${p}FreqOpts`));
  const submitBtn = /** @type {HTMLButtonElement|null} */ (host.querySelector(`#${submitId}`));

  let cat = 'general';
  let kind = 'check';
  let timeOfDay = '';
  let freq = opts.defaultFreq || 'today';
  let intervalN = 2;
  let quotaW = 3;
  let quotaM = 8;
  let onDays = 2;
  let restDays = 1;
  let selectedDays = new Set([6, 1, 3]);
  let manualKindLock = false;
  let manualCatLock = false;
  let manualTimeLock = false;
  let autoFilledKind = false;
  let autoFilledCount = false;

  /** @param {unknown} v @returns {number} */
  const parseRawNum = (v) => {
    const cleaned = normalizeNumbers(String(v ?? '')).text.replace(/[^\d.-]/g, '').trim();
    if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return NaN;
    return Number(cleaned);
  };

  const getTimeValidation = () => {
    const rawH = parseRawNum(hoursEl?.value);
    const rawM = parseRawNum(minsEl?.value);
    const hEmpty = String(hoursEl?.value ?? '').trim() === '';
    const mEmpty = String(minsEl?.value ?? '').trim() === '';
    if ((!hEmpty && !Number.isFinite(rawH)) || (!mEmpty && !Number.isFinite(rawM)) || (Number.isFinite(rawH) && rawH < 0) || (Number.isFinite(rawM) && rawM < 0)) {
      return { valid: false, total: 0, h: 0, m: 0, error: ar ? 'أدخلي دقيقة واحدة على الأقل (حتى 24 ساعة)' : 'Enter at least 1 minute (up to 24h)' };
    }
    const h = hEmpty ? 0 : Math.trunc(rawH);
    const m = mEmpty ? 0 : Math.trunc(rawM);
    const total = h * 60 + m;
    if (total <= 0) {
      return { valid: false, total: 0, h: 0, m: 0, error: ar ? 'أدخلي دقيقة واحدة على الأقل (حتى 24 ساعة)' : 'Enter at least 1 minute (up to 24h)' };
    }
    if (total > 1440) {
      return { valid: false, total, h: Math.floor(total / 60), m: total % 60, error: ar ? 'الحد الأقصى 24 ساعة (1440 دقيقة)' : 'Maximum is 24 hours (1440 minutes)' };
    }
    return { valid: true, total, h: Math.floor(total / 60), m: total % 60, error: '' };
  };

  const getCountValidation = () => {
    const rawNum = parseRawNum(countValEl?.value);
    if (!Number.isFinite(rawNum) || rawNum <= 0) {
      return { valid: false, value: null, error: ar ? 'أدخلي قيمة أكبر من صفر' : 'Enter a value greater than zero' };
    }
    if (rawNum > 99999) {
      return { valid: false, value: null, error: ar ? 'الحد الأقصى 99999' : 'Maximum value is 99999' };
    }
    return { valid: true, value: round2(rawNum), error: '' };
  };

  const syncValidation = () => {
    const rawTitle = String(titleEl?.value || '').trim();
    let valid = Boolean(rawTitle);
    if (kind === 'time') {
      const tv = getTimeValidation();
      if (!tv.valid) valid = false;
      if (timeSumEl) {
        if (!tv.valid) {
          timeSumEl.textContent = tv.error;
          timeSumEl.style.color = 'var(--danger,#B33B4B)';
          timeSumEl.setAttribute('role', 'alert');
        } else {
          const hPart = tv.h > 0 ? (ar ? `${tv.h} س` : `${tv.h}h`) : '';
          const mPart = tv.m > 0 ? (ar ? `${tv.m} د` : `${tv.m}m`) : '';
          timeSumEl.textContent = ar
            ? `الإجمالي: ${[hPart, mPart].filter(Boolean).join(' ')} (${tv.total} دقيقة)`
            : `Total: ${[hPart, mPart].filter(Boolean).join(' ')} (${tv.total} min)`;
          timeSumEl.style.color = '';
          timeSumEl.removeAttribute('role');
        }
      }
      if (countErrEl) { countErrEl.textContent = ''; countErrEl.hidden = true; }
    } else if (kind === 'count') {
      const cv = getCountValidation();
      if (!cv.valid) valid = false;
      if (countErrEl) {
        countErrEl.textContent = cv.valid ? '' : cv.error;
        countErrEl.hidden = cv.valid;
      }
    } else if (countErrEl) {
      countErrEl.textContent = '';
      countErrEl.hidden = true;
    }
    if (submitBtn) submitBtn.disabled = !valid;
    return valid;
  };

  const syncTimeSum = () => {
    syncValidation();
  };

  const normalizeTimeInputs = () => {
    const tv = getTimeValidation();
    if (!tv.valid) return;
    if (hoursEl) hoursEl.value = String(tv.h);
    if (minsEl) minsEl.value = String(tv.m);
  };

  const syncPressed = () => {
    root?.querySelectorAll('[data-uc-cat]').forEach(b => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.ucCat === cat)));
    root?.querySelectorAll('[data-uc-kind]').forEach(b => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.ucKind === kind)));
    root?.querySelectorAll('[data-uc-time]').forEach(b => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.ucTime === timeOfDay)));
    root?.querySelectorAll('[data-uc-freq]').forEach(b => b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.ucFreq === freq)));
    if (timeBox) timeBox.hidden = kind !== 'time';
    if (countBox) countBox.hidden = kind !== 'count';
    syncTimeSum();
  };

  const renderFreqOpts = () => {
    if (!freqOptsEl) return;
    if (freq === 'today' || freq === 'daily') { freqOptsEl.innerHTML = ''; return; }
    if (freq === 'every_n_days') {
      freqOptsEl.innerHTML = `<div class="uc-subbox"><div class="btn-row-wrap" style="align-items:center"><span class="tiny">${e(ar ? 'تتكرر كل' : 'Repeat every')}</span><input id="${e(p)}Int" type="number" class="inp num" min="2" max="30" value="${intervalN}" style="width:76px"><span class="tiny">${e(ar ? 'أيام' : 'days')}</span></div></div>`;
      freqOptsEl.querySelector(`#${p}Int`)?.addEventListener('change', ev => {
        intervalN = Math.round(clampNum(/** @type {HTMLInputElement} */ (ev.target).value, 2, 30, 2));
      });
      return;
    }
    if (freq === 'weekdays') {
      freqOptsEl.innerHTML = `<div class="uc-subbox"><div class="tiny muted">${e(ar ? 'اختاري الأيام المناسبة:' : 'Tap active days:')}</div><div class="uc-pills">${DAY_PILLS.map(([idx, la, le]) =>
        `<button type="button" class="pill btn-pill uc-pill-btn" data-uc-day="${idx}" aria-pressed="${selectedDays.has(/** @type {number} */ (idx))}">${e(ar ? /** @type {string} */ (la) : /** @type {string} */ (le))}</button>`
      ).join('')}</div></div>`;
      freqOptsEl.querySelectorAll('[data-uc-day]').forEach(b => b.addEventListener('click', () => {
        const d = Number(/** @type {HTMLElement} */ (b).dataset.ucDay);
        if (selectedDays.has(d)) { if (selectedDays.size > 1) selectedDays.delete(d); } else selectedDays.add(d);
        b.setAttribute('aria-pressed', String(selectedDays.has(d)));
      }));
      return;
    }
    if (freq === 'weekly_quota') {
      freqOptsEl.innerHTML = `<div class="uc-subbox"><div class="btn-row-wrap" style="align-items:center"><span class="tiny">${e(ar ? 'عدد المرات أسبوعيًا:' : 'Times per week:')}</span><input id="${e(p)}QW" type="number" class="inp num" min="1" max="7" value="${quotaW}" style="width:76px"></div></div>`;
      freqOptsEl.querySelector(`#${p}QW`)?.addEventListener('change', ev => {
        quotaW = Math.round(clampNum(/** @type {HTMLInputElement} */ (ev.target).value, 1, 7, 3));
      });
      return;
    }
    if (freq === 'monthly_quota') {
      freqOptsEl.innerHTML = `<div class="uc-subbox"><div class="btn-row-wrap" style="align-items:center"><span class="tiny">${e(ar ? 'عدد المرات شهريًا:' : 'Times per month:')}</span><input id="${e(p)}QM" type="number" class="inp num" min="1" max="31" value="${quotaM}" style="width:76px"></div></div>`;
      freqOptsEl.querySelector(`#${p}QM`)?.addEventListener('change', ev => {
        quotaM = Math.round(clampNum(/** @type {HTMLInputElement} */ (ev.target).value, 1, 31, 8));
      });
      return;
    }
    if (freq === 'cycle_on_rest') {
      freqOptsEl.innerHTML = `<div class="uc-subbox"><div class="uc-row2">
        <label class="tiny">${e(ar ? 'أيام النشاط' : 'Active days')} <input id="${e(p)}On" type="number" class="inp num" min="1" max="14" value="${onDays}"></label>
        <label class="tiny">${e(ar ? 'أيام الراحة' : 'Rest days')} <input id="${e(p)}Rest" type="number" class="inp num" min="1" max="14" value="${restDays}"></label>
      </div></div>`;
      freqOptsEl.querySelector(`#${p}On`)?.addEventListener('change', ev => {
        onDays = Math.round(clampNum(/** @type {HTMLInputElement} */ (ev.target).value, 1, 14, 2));
      });
      freqOptsEl.querySelector(`#${p}Rest`)?.addEventListener('change', ev => {
        restDays = Math.round(clampNum(/** @type {HTMLInputElement} */ (ev.target).value, 1, 14, 1));
      });
    }
  };

  const buildRecurrence = () => {
    const anchor = opts.tk || new Date().toISOString().slice(0, 10);
    if (freq === 'daily') return { type: 'daily' };
    if (freq === 'every_n_days') return { type: 'every_n_days', interval: intervalN, anchorDate: anchor };
    if (freq === 'weekdays') return { type: 'weekdays', days: [...selectedDays].sort((a, b) => a - b) };
    if (freq === 'weekly_quota') return { type: 'weekly_quota', count: quotaW, flexible: true };
    if (freq === 'monthly_quota') return { type: 'monthly_quota', count: quotaM, flexible: true };
    if (freq === 'cycle_on_rest') return { type: 'cycle_on_rest', onDays, restDays, anchorDate: anchor };
    return { type: 'once', anchorDate: anchor };
  };

  const getPayload = () => {
    const raw = String(titleEl?.value || '').trim();
    const parsed = raw ? (parseSmartTask(raw, opts.lang || 'ar') || parseGoal(raw, opts.lang || 'ar')) : null;
    const cleanTitle = raw || String(parsed?.t || '').trim();
    let target = 1;
    let unit = '';
    if (kind === 'time') {
      const tv = getTimeValidation();
      target = tv.valid ? tv.total : 0;
      unit = ar ? 'دقيقة' : 'minute';
    } else if (kind === 'count') {
      const cv = getCountValidation();
      target = cv.valid && cv.value !== null ? cv.value : 0;
      unit = String(countUnitEl?.value || parsed?.unit || '').trim().slice(0, 24);
    }
    const recurrence = buildRecurrence();
    return {
      t: cleanTitle,
      title: cleanTitle,
      cat: CAT_MAP[cat] ? cat : 'general',
      kind,
      target,
      unit,
      time: timeOfDay || null,
      timerMode: timerModeEl?.value === 'countdown' ? 'countdown' : 'flexible',
      freq,
      recurrence,
      rep: recurrence.type === 'daily'
    };
  };

  const updatePreview = (allowAutoFill = false) => {
    const raw = String(titleEl?.value || '').trim();
    if (!raw) {
      if (allowAutoFill && !manualKindLock && (autoFilledKind || autoFilledCount)) {
        kind = 'check';
        if (autoFilledCount) {
          if (countValEl) countValEl.value = '10';
          if (countUnitEl) countUnitEl.value = '';
          autoFilledCount = false;
        }
        if (hoursEl) hoursEl.value = '0';
        if (minsEl) minsEl.value = '30';
        autoFilledKind = false;
        syncPressed();
      }
      syncValidation();
      if (prevEl) prevEl.innerHTML = `<span class="tiny muted">${e(ar ? 'اكتبي هدفكِ أو اختاري اقتراحًا بالأسفل لتعبئة النموذج وتعديله.' : 'Type your goal or tap a suggestion below to pre-fill and edit.')}</span>`;
      return;
    }
    const parsed = parseSmartTask(raw, opts.lang || 'ar') || parseGoal(raw, opts.lang || 'ar');
    if (allowAutoFill) {
      if (parsed && !manualCatLock && parsed.cat && CAT_MAP[parsed.cat]) cat = parsed.cat;
      if (parsed && !manualTimeLock && parsed.time && ['morning', 'noon', 'evening'].includes(parsed.time)) timeOfDay = parsed.time;
      if (!manualKindLock) {
        if (!parsed || (parsed.kind === 'check' && !detectTimeUnit(parsed.unit))) {
          kind = 'check';
          if (autoFilledCount) {
            if (countValEl) countValEl.value = '10';
            if (countUnitEl) countUnitEl.value = '';
            autoFilledCount = false;
          }
          if (autoFilledKind) {
            if (hoursEl) hoursEl.value = '0';
            if (minsEl) minsEl.value = '30';
            autoFilledKind = false;
          }
        } else if (parsed.kind === 'time' || detectTimeUnit(parsed.unit)) {
          kind = 'time';
          const mins = Math.max(1, Math.min(1440, Math.round(Number(parsed.target || 30))));
          if (hoursEl) hoursEl.value = String(Math.floor(mins / 60));
          if (minsEl) minsEl.value = String(mins % 60);
          if (autoFilledCount) {
            if (countValEl) countValEl.value = '10';
            if (countUnitEl) countUnitEl.value = '';
            autoFilledCount = false;
          }
          autoFilledKind = true;
        } else if (parsed.kind === 'count' && Number(parsed.target) > 0) {
          kind = 'count';
          if (countValEl) countValEl.value = String(round2(Number(parsed.target)));
          if (countUnitEl) countUnitEl.value = String(parsed.unit || '');
          if (hoursEl) hoursEl.value = '0';
          if (minsEl) minsEl.value = '30';
          autoFilledKind = true;
          autoFilledCount = true;
        }
      }
      syncPressed();
    } else {
      syncValidation();
    }
    const pay = getPayload();
    const recMeta = UNIFIED_RECURRENCES.find(r => r.id === freq);
    const meta = [
      (CAT_MAP[pay.cat] || CAT_MAP.general)[ar ? 'ar' : 'en'],
      pay.target > 0 || pay.kind === 'check' ? targetText(pay, ar ? 'ar' : 'en') : '',
      pay.time ? timeLabel(pay.time, ar ? 'ar' : 'en') : '',
      recMeta ? (ar ? recMeta.ar : recMeta.en) : ''
    ].filter(Boolean).join(' · ');
    if (prevEl) {
      prevEl.innerHTML = `${opts.catIcon ? opts.catIcon(pay.cat) : ''}<div style="min-width:0;flex:1"><b>${e(pay.title)}</b><div class="tiny muted">${e(meta)}</div></div>`;
    }
  };

  /**
   * Pre-fill editable fields from a suggestion chip or object without auto-inserting.
   * @param {{ title?: string, t?: string, cat?: string, kind?: string, target?: number, unit?: string, time?: string|null, freq?: string|Record<string, any>, timerMode?: string }} data
   */
  const prefill = (data = {}) => {
    const text = String(data.title ?? data.t ?? '').trim();
    if (titleEl) titleEl.value = text;
    manualCatLock = Boolean(data.cat);
    manualKindLock = Boolean(data.kind);
    manualTimeLock = data.time !== undefined;
    autoFilledKind = false;
    autoFilledCount = false;

    if (data.cat && CAT_MAP[data.cat]) cat = data.cat;
    else if (text) {
      const parsed = parseGoal(text, opts.lang || 'ar');
      cat = (parsed?.cat && CAT_MAP[parsed.cat]) ? parsed.cat : 'general';
    }

    const nextKind = data.kind === 'time' || detectTimeUnit(data.unit || '') ? 'time' : (data.kind === 'count' ? 'count' : 'check');
    kind = nextKind;
    if (nextKind === 'time') {
      const total = Math.max(1, Math.min(1440, Math.round(Number(data.target || 30))));
      if (hoursEl) hoursEl.value = String(Math.floor(total / 60));
      if (minsEl) minsEl.value = String(total % 60);
      if (timerModeEl && data.timerMode) timerModeEl.value = data.timerMode === 'countdown' ? 'countdown' : 'flexible';
    } else if (nextKind === 'count') {
      const val = clampNum(data.target ?? 1, 0.1, 99999, 1);
      if (countValEl) countValEl.value = String(round2(val));
      if (countUnitEl) countUnitEl.value = String(data.unit || '');
    }

    timeOfDay = (data.time && ['morning', 'noon', 'evening'].includes(data.time)) ? data.time : '';

    if (typeof data.freq === 'string' && UNIFIED_RECURRENCES.some(r => r.id === data.freq)) {
      freq = data.freq;
    } else if (data.freq && typeof data.freq === 'object' && data.freq.type) {
      const fType = data.freq.type === 'once' ? 'today' : data.freq.type;
      if (UNIFIED_RECURRENCES.some(r => r.id === fType)) freq = fType;
      if (Array.isArray(data.freq.days) && data.freq.days.length) selectedDays = new Set(data.freq.days.map(Number));
      if (data.freq.interval) intervalN = Math.round(clampNum(data.freq.interval, 2, 30, 2));
      if (data.freq.count && fType === 'weekly_quota') quotaW = Math.round(clampNum(data.freq.count, 1, 7, 3));
      if (data.freq.count && fType === 'monthly_quota') quotaM = Math.round(clampNum(data.freq.count, 1, 31, 8));
      if (data.freq.onDays) onDays = Math.round(clampNum(data.freq.onDays, 1, 14, 2));
      if (data.freq.restDays) restDays = Math.round(clampNum(data.freq.restDays, 1, 14, 1));
    }

    syncPressed();
    renderFreqOpts();
    updatePreview(false);
    root?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    titleEl?.focus?.({ preventScroll: true });
  };

  const reset = () => {
    if (titleEl) titleEl.value = '';
    cat = 'general';
    kind = 'check';
    timeOfDay = '';
    freq = opts.defaultFreq || 'today';
    manualKindLock = false;
    manualCatLock = false;
    manualTimeLock = false;
    autoFilledKind = false;
    autoFilledCount = false;
    if (hoursEl) hoursEl.value = '0';
    if (minsEl) minsEl.value = '30';
    if (countValEl) countValEl.value = '10';
    if (countUnitEl) countUnitEl.value = '';
    syncPressed();
    renderFreqOpts();
    updatePreview(false);
  };

  // Wire events
  titleEl?.addEventListener('input', () => updatePreview(true));
  titleEl?.addEventListener('keydown', ev => {
    if (ev instanceof KeyboardEvent && ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (submitBtn && !submitBtn.disabled) submitBtn.click();
    }
  });
  hoursEl?.addEventListener('input', () => {
    manualKindLock = true;
    autoFilledKind = false;
    syncTimeSum();
    updatePreview(false);
  });
  hoursEl?.addEventListener('change', () => {
    normalizeTimeInputs();
    syncTimeSum();
    updatePreview(false);
  });
  minsEl?.addEventListener('input', () => {
    manualKindLock = true;
    autoFilledKind = false;
    syncTimeSum();
    updatePreview(false);
  });
  minsEl?.addEventListener('change', () => {
    normalizeTimeInputs();
    syncTimeSum();
    updatePreview(false);
  });
  countValEl?.addEventListener('input', () => { manualKindLock = true; autoFilledKind = false; autoFilledCount = false; updatePreview(false); });
  countUnitEl?.addEventListener('input', () => { manualKindLock = true; autoFilledKind = false; autoFilledCount = false; updatePreview(false); });

  root?.querySelectorAll('[data-uc-cat]').forEach(b => b.addEventListener('click', () => {
    manualCatLock = true;
    cat = /** @type {HTMLElement} */ (b).dataset.ucCat || 'general';
    syncPressed();
    updatePreview(false);
  }));
  root?.querySelectorAll('[data-uc-kind]').forEach(b => b.addEventListener('click', () => {
    manualKindLock = true;
    autoFilledKind = false;
    autoFilledCount = false;
    kind = /** @type {HTMLElement} */ (b).dataset.ucKind || 'check';
    syncPressed();
    updatePreview(false);
  }));
  root?.querySelectorAll('[data-uc-time]').forEach(b => b.addEventListener('click', () => {
    manualTimeLock = true;
    timeOfDay = /** @type {HTMLElement} */ (b).dataset.ucTime || '';
    syncPressed();
    updatePreview(false);
  }));
  root?.querySelectorAll('[data-uc-freq]').forEach(b => b.addEventListener('click', () => {
    freq = /** @type {HTMLElement} */ (b).dataset.ucFreq || opts.defaultFreq || 'today';
    syncPressed();
    renderFreqOpts();
    updatePreview(false);
  }));

  submitBtn?.addEventListener('click', () => {
    if (!syncValidation()) return;
    if (kind === 'time') normalizeTimeInputs();
    const pay = getPayload();
    if (!pay.title) return;
    if (pay.kind === 'time' && (pay.target <= 0 || pay.target > 1440)) return;
    if (pay.kind === 'count' && (!Number.isFinite(pay.target) || pay.target <= 0)) return;
    opts.onSubmit?.(pay);
  });

  // Expose helper for matching suggestion titles
  syncPressed();
  renderFreqOpts();
  updatePreview(false);

  return {
    el: root,
    prefill,
    getPayload,
    reset,
    focus: () => titleEl?.focus?.(),
    normTitle: norm
  };
}
