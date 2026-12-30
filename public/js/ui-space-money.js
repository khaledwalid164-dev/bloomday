// @ts-check
// BloomDay v10.0 — Ultra-Simple Money Studio:
// Quick-add Expense OR Income, Dual Colored SVG Donut Charts (% Expenses / % Income),
// Net Balance (+/-) with encouraging logical commentary, optional Savings Goal progress bar,
// hide-amounts toggle, undo, and separated collapsible FX converter (#moneyFxBox).
import {
  createLedgerState, parseDelimitedTable, createReceiptDraft,
  detectDuplicateReceipts, approveDraftEntries, undoLastApproval, summarizeMonthSpending,
  formatMinorUnits, toMinorUnits
} from './spending-ledger.js';
import { CURRENCY_DECIMALS, convertCurrencyExact, fetchReferenceRates } from './fx-converter.js';

const common = ['EGP', 'DZD', 'INR', 'BDT', 'SAR', 'AED', 'USD', 'EUR'];
const other = Object.keys(CURRENCY_DECIMALS).filter(c => !common.includes(c)).sort();

const EXP_CATS = [
  { id: 'food', icon: '🍲', color: '#D99AA8', ar: 'أكل', en: 'Food' },
  { id: 'transport', icon: '🚗', color: '#E6B77A', ar: 'مواصلات', en: 'Transport' },
  { id: 'shopping', icon: '🛍️', color: '#B48CD9', ar: 'تسوق', en: 'Shopping' },
  { id: 'bills', icon: '🧾', color: '#7B3F52', ar: 'فواتير', en: 'Bills' },
  { id: 'study', icon: '📚', color: '#6FA1B8', ar: 'دراسة', en: 'Study' },
  { id: 'health', icon: '💚', color: '#8FA67A', ar: 'صحة', en: 'Health' },
  { id: 'selfcare', icon: '🧴', color: '#F1B6A8', ar: 'عناية', en: 'Care' },
  { id: 'other', icon: '✨', color: '#A595A0', ar: 'أخرى', en: 'Other' }
];
const INC_CATS = [
  { id: 'salary', icon: '💼', color: '#6D9F71', ar: 'راتب', en: 'Salary' },
  { id: 'freelance', icon: '💻', color: '#5D8AA8', ar: 'عمل حر', en: 'Freelance' },
  { id: 'gift', icon: '🎁', color: '#E6B77A', ar: 'مصروف / هدية', en: 'Gift / Allowance' },
  { id: 'invest', icon: '📈', color: '#8FBC8F', ar: 'استثمار', en: 'Investment' },
  { id: 'other_inc', icon: '✨', color: '#B8C49A', ar: 'أخرى', en: 'Other' }
];

/**
 * Renders a crisp colored SVG donut chart from category totals.
 * @param {{label:string, color:string, amount:number}[]} slices
 * @param {string} centerLabel
 * @param {string} emptyText
 * @param {(s:string)=>string} esc
 */
function donutHtml(slices, centerLabel, emptyText, esc) {
  const positive = slices.filter(s => s.amount > 0);
  const total = positive.reduce((a, b) => a + b.amount, 0);
  if (!total) return `<div style="text-align:center;padding:18px 8px" class="tiny muted">${esc(emptyText)}</div>`;
  const C = 2 * Math.PI * 38;
  let offset = 0;
  const arcs = positive.map(s => {
    const pct = s.amount / total;
    const len = pct * C;
    const out = `<circle cx="50" cy="50" r="38" fill="none" stroke="${s.color}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90 50 50)"/>`;
    offset += len;
    return out;
  }).join('');
  const legend = positive.sort((a, b) => b.amount - a.amount).map(s =>
    `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:.76rem"><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:${s.color};margin-inline-end:5px"></span>${esc(s.label)}</span><b>${Math.round(s.amount / total * 100)}%</b></div>`
  ).join('');
  return `<div style="display:grid;gap:8px;justify-items:center">
    <svg width="118" height="118" viewBox="0 0 100 100" role="img" aria-label="${esc(centerLabel)}">
      <circle cx="50" cy="50" r="38" fill="none" stroke="var(--blush)" stroke-width="14"/>${arcs}
      <text x="50" y="53" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink)">${esc(centerLabel)}</text>
    </svg>
    <div style="width:100%;display:grid;gap:4px">${legend}</div>
  </div>`;
}

const styles = `<style>
.bd-money-v10{display:grid;gap:14px;color:var(--ink)}
.bd-money-v10 .m-hero{display:grid;gap:10px;padding:16px;border-radius:20px;background:linear-gradient(135deg,var(--cream),var(--blush));border:1px solid var(--line)}
.bd-money-v10 .m-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;text-align:center}
.bd-money-v10 .m-stat-box{background:var(--surface-2);border:1px solid var(--line);border-radius:14px;padding:8px 4px}
.bd-money-v10 .m-stat-box b{display:block;font-size:.98rem;font-variant-numeric:tabular-nums}
.bd-money-v10 .m-donuts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:10px}
.bd-money-v10 .m-cats{display:flex;flex-wrap:wrap;gap:6px}
.bd-money-v10 .m-cat{border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:999px;padding:6px 11px;font-size:.84rem;cursor:pointer;min-height:38px}
.bd-money-v10 .m-cat[aria-pressed="true"]{background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-money-v10 .m-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bd-money-v10 .m-inp{border:1px solid var(--line);border-radius:14px;background:var(--surface-2);color:var(--ink);padding:9px 11px;font:inherit;min-height:42px}
.bd-money-v10 .m-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.bd-money-v10 .m-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:9px 12px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
.bd-money-v10 .money-fx-box{border:1px solid var(--line);border-radius:18px;background:var(--surface-2);padding:12px 14px}
.bd-money-v10 .money-fx-box summary{cursor:pointer;font-weight:700;color:var(--primary-strong);list-style:none;display:flex;justify-content:space-between;align-items:center}
.bd-money-v10 .money-fx-box[open] summary{margin-bottom:10px}
.bd-money-v10 .m-fx-out{display:block;padding:10px 12px;border-radius:12px;background:var(--blush);font-weight:700;font-variant-numeric:tabular-nums;margin-top:8px}
</style>`;

/** @param {File} file */
async function receiptCanvas(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const c = document.createElement('canvas');
    const sc = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    c.width = Math.max(1, Math.round(bitmap.width * sc)); c.height = Math.max(1, Math.round(bitmap.height * sc));
    c.style.maxWidth = '100%';
    c.getContext('2d')?.drawImage(bitmap, 0, 0, c.width, c.height);
    return c;
  } finally { bitmap.close(); }
}

/** @param {HTMLElement} container @param {any} ctx */
export function renderMoneyStudio(container, ctx) {
  const { state, esc, toast } = ctx;
  const ar = ctx.lang === 'ar';
  const settings = state.settings ??= {};
  const ledger = () => state.ledgerState ??= createLedgerState();
  const incomeList = () => state.incomeEntries ??= [];
  /** @param {string} a @param {string} e */
  const t = (a, e) => (ar ? a : e);
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cc = String(state.profile?.countryCode || '').toUpperCase();
  const defaultCur = { EG: 'EGP', DZ: 'DZD', IN: 'INR', BD: 'BDT', SA: 'SAR', AE: 'AED' }[cc] || 'EGP';

  let month = today.slice(0, 7);
  let currency = defaultCur;
  let mode = 'expense'; // 'expense' | 'income'
  let selectedCat = 'food';
  let fxOpen = Boolean(ctx.openFx || ctx.initialTab === 'fx');
  let fxLive = null, fxFailed = false, fxFrom = 'USD', fxTo = defaultCur, fxAmount = '100', fxManual = '';

  const root = document.createElement('section');
  root.className = 'bd-money-v10';
  root.dir = t('rtl', 'ltr');
  container.replaceChildren(root);

  const curSelect = (name, code) => {
    const opt = c => `<option${c === code ? ' selected' : ''}>${c}</option>`;
    return `<select class="m-inp" name="${name}" aria-label="${esc(t('العملة', 'Currency'))}"><optgroup label="★">${common.map(opt).join('')}</optgroup><optgroup label="ISO">${other.map(opt).join('')}</optgroup></select>`;
  };
  const safeCat = l => (Object.hasOwn(Object.prototype, l) ? 'other' : l);

  function render() {
    const { entries, undoStack } = ledger();
    const hidden = Boolean(settings.hideAmounts);
    const summary = summarizeMonthSpending(entries, month);
    const expMinor = summary.byCurrency[currency]?.netExpenseMinor ?? Object.values(summary.byCurrency)[0]?.netExpenseMinor ?? 0;
    const activeCur = summary.byCurrency[currency] ? currency : (Object.values(summary.byCurrency)[0]?.currency || currency);
    const monthIncomes = incomeList().filter(x => String(x.date).startsWith(month + '-') && x.currency === activeCur);
    const incMinor = monthIncomes.reduce((s, x) => s + Number(x.amountMinor || 0), 0);
    const netMinor = incMinor - expMinor;
    const goalMinor = Number(state.savingsGoal?.[activeCur] || 0);

    const money = (amt, c = activeCur) => hidden ? '••••' : esc(formatMinorUnits(amt, c) + ' ' + c);
    const monthExpenses = entries.filter(e => String(e.date).startsWith(month + '-')).slice().reverse();

    // Aggregate slices for dual colored donuts
    const expByCat = new Map();
    for (const e of monthExpenses) {
      const cat = String(e.category || e.lines?.[0]?.category || 'other');
      expByCat.set(cat, (expByCat.get(cat) || 0) + Math.max(0, Number(e.ledgerImpactMinor ?? e.total ?? e.amountMinor ?? 0)));
    }
    const expSlices = EXP_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: expByCat.get(c.id) || 0 }));

    const incByCat = new Map();
    for (const x of monthIncomes) incByCat.set(x.category, (incByCat.get(x.category) || 0) + Math.max(0, Number(x.amountMinor || 0)));
    const incSlices = INC_CATS.map(c => ({ label: ar ? c.ar : c.en, color: c.color, amount: incByCat.get(c.id) || 0 }));

    const balanceComment = incMinor === 0 && expMinor === 0
      ? t('أضيفي دخلكِ ومصروفاتكِ ليظهر لكِ صافي رصيدكِ وتوزيع نسبتكِ تلقائيًا ♡', 'Add income and expenses to see your balance and charts ♡')
      : netMinor > 0
        ? t(`رائع! معكِ فائض ${money(netMinor)} هذا الشهر${goalMinor > 0 ? (netMinor >= goalMinor ? ' — حققتِ هدف الادخار! 🎉' : ` (تبقّى ${money(goalMinor - netMinor)} لهدف الادخار)`) : ' — فرصة جميلة لادخار جزء منه.'}`, `Great! You have a surplus of ${money(netMinor)}${goalMinor > 0 ? (netMinor >= goalMinor ? ' — Savings goal reached! 🎉' : ` (${money(goalMinor - netMinor)} left to goal)`) : ' — nice space to save.'}`)
        : netMinor === 0
          ? t('مصروفاتكِ تساوي دخلكِ تمامًا هذا الشهر — توازن دقيق.', 'Your expenses match your income exactly this month.')
          : t(`تنبيه لطيف: أنتِ سالب بمقدار ${money(Math.abs(netMinor))} — راجعي أكبر بند مصروف في الرسم الدائري لتوازني ميزانيتكِ.`, `Heads up: net balance is −${money(Math.abs(netMinor))} — check your biggest expense slice above.`);

    const cats = mode === 'income' ? INC_CATS : EXP_CATS;
    if (!cats.some(c => c.id === selectedCat)) selectedCat = cats[0].id;
    const goalPct = goalMinor > 0 && netMinor > 0 ? Math.min(100, Math.round(netMinor / goalMinor * 100)) : 0;

    root.innerHTML = `${styles}
      <div class="m-hero">
        <div class="m-row" style="justify-content:space-between">
          <input class="m-inp" type="month" id="mMonthIn" value="${esc(month)}" style="min-height:36px;padding:4px 8px;font-size:.86rem">
          <button type="button" class="btn soft sm" id="mHideBtn">${hidden ? '👁️ ' + t('إظهار', 'Show') : '🙈 ' + t('إخفاء', 'Hide')}</button>
        </div>
        <div class="m-stats">
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الدخل', 'Income'))}</small><b style="color:#4F7F52" id="mIncTotal">${money(incMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('المصاريف', 'Expenses'))}</small><b style="color:var(--primary-strong)" class="m-total">${money(expMinor)}</b></div>
          <div class="m-stat-box"><small class="tiny muted">${esc(t('الصافي', 'Net'))}</small><b style="color:${netMinor >= 0 ? '#4F7F52' : '#B33B4B'}" id="mNetTotal">${netMinor < 0 && !hidden ? '−' : ''}${money(Math.abs(netMinor))}</b></div>
        </div>
        <p class="tiny" style="text-align:center">${balanceComment}</p>
        ${goalMinor > 0 ? `<div><div class="tiny muted" style="display:flex;justify-content:space-between"><span>${esc(t('هدف الادخار', 'Savings Goal'))}: ${money(goalMinor)}</span><b>${goalPct}%</b></div><progress style="width:100%" value="${goalPct}" max="100"></progress></div>` : ''}
      </div>

      <section class="card" style="display:grid;gap:10px">
        <div class="seg" role="tablist">
          <button type="button" role="tab" data-m-mode="expense" aria-selected="${mode === 'expense'}">➖ ${esc(t('إضافة مصروف', 'Add Expense'))}</button>
          <button type="button" role="tab" data-m-mode="income" aria-selected="${mode === 'income'}">➕ ${esc(t('إضافة دخل', 'Add Income'))}</button>
        </div>
        <div class="m-row">
          <input id="mAmountIn" class="m-inp" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="${esc(t('المبلغ', 'Amount'))}" style="flex:1 1 110px">
          ${curSelect('mCur', currency)}
        </div>
        <div class="m-cats" role="group">
          ${cats.map(c => `<button type="button" class="m-cat" data-m-cat="${c.id}" aria-pressed="${selectedCat === c.id}">${c.icon} ${esc(ar ? c.ar : c.en)}</button>`).join('')}
        </div>
        <div class="m-row">
          <input id="mNoteIn" class="m-inp" maxlength="100" placeholder="${esc(mode === 'income' ? t('ملاحظة (مثال: راتب مايو، مشروع)', 'Note (e.g. salary, freelance)') : t('ملاحظة (مثال: غداء، مواصلات)', 'Note (e.g. lunch, taxi)'))}" style="flex:1 1 160px">
          <button type="button" class="btn sm" id="mAddBtn">${esc(t('حفظ', 'Add'))}</button>
        </div>
      </section>

      <section class="card" style="display:grid;gap:10px">
        <h3>${esc(t('التوزيع النسبي (مصاريف ودخل)', 'Breakdown Charts'))}</h3>
        <div class="m-donuts">
          <div class="module-card">${donutHtml(expSlices, t('المصاريف', 'Expenses'), t('لا توجد مصاريف بعد', 'No expenses yet'), esc)}</div>
          <div class="module-card">${donutHtml(incSlices, t('الدخل', 'Income'), t('لا يوجد دخل مسجّل بعد', 'No income logged yet'), esc)}</div>
        </div>
      </section>

      <section class="card" style="display:grid;gap:8px">
        <h3>🎯 ${esc(t('مبلغ أرغب في ادخاره شهريًا', 'Monthly Savings Target'))}</h3>
        <div class="m-row">
          <input id="mGoalIn" class="m-inp" type="number" inputmode="decimal" min="0" step="1" value="${goalMinor ? esc(formatMinorUnits(goalMinor, activeCur).replace(/,/g, '')) : ''}" placeholder="${esc(t('مثال: 2000', 'e.g. 2000'))}" style="flex:1 1 120px">
          <button type="button" class="btn soft sm" id="mGoalSave">${esc(t('حفظ الهدف', 'Save goal'))}</button>
        </div>
      </section>

      <section class="card" style="display:grid;gap:8px">
        <div class="card-h">
          <h3>${esc(t('آخر الحركات', 'Recent Entries'))} (${monthExpenses.length + monthIncomes.length})</h3>
          <button type="button" class="btn ghost sm" id="mUndoBtn" ${undoStack.length ? '' : 'disabled'}>${esc(t('تراجع', 'Undo'))}</button>
        </div>
        ${(monthExpenses.length + monthIncomes.length)
          ? `<ul class="m-list">
              ${monthIncomes.slice().reverse().slice(0, 10).map(x => `<li class="m-item"><span>➕ ${hidden ? esc(t('دخل', 'Income')) : esc(x.note || x.label)}<br><small class="tiny muted">${esc(x.date)}</small></span><b style="color:#4F7F52">+${money(x.amountMinor, x.currency)}</b></li>`).join('')}
              ${monthExpenses.slice(0, 15).map(e => `<li class="m-item"><span>➖ ${hidden ? esc(t('مصروف', 'Expense')) : esc(e.merchant || e.category || t('مصروف', 'Expense'))}<br><small class="tiny muted">${esc(e.date)}</small></span><b>−${money(e.ledgerImpactMinor ?? e.total ?? e.amountMinor, e.currency)}</b></li>`).join('')}
            </ul>`
          : `<p class="tiny muted">${esc(t('لا توجد حركات مسجّلة في هذا الشهر بعد.', 'No entries recorded this month yet.'))}</p>`}
      </section>

      <details class="money-fx-box" id="moneyFxBox" ${fxOpen ? 'open' : ''}>
        <summary><span>💱 ${esc(t('محول العملات (منفصل)', 'Currency Converter (FX)'))}</span><span class="tiny muted">${esc(t('اختياري', 'Optional'))}</span></summary>
        <div class="m-row">
          <input id="fxAmountIn" class="m-inp" inputmode="decimal" value="${esc(fxAmount)}" style="flex:1 1 90px">
          ${curSelect('fxFrom', fxFrom)}
          <button type="button" class="btn soft sm" id="fxSwapBtn">⇄</button>
          ${curSelect('fxTo', fxTo)}
        </div>
        <div class="m-row" style="margin-top:8px">
          <input id="fxManualIn" class="m-inp" inputmode="decimal" value="${esc(fxManual)}" placeholder="${esc(t('سعر يدوي (اختياري)', 'Manual rate'))}" style="flex:1 1 130px">
          <button type="button" class="btn soft sm" id="fxLiveBtn">${esc(t('تحديث السعر', 'Live rate'))}</button>
        </div>
        <output class="m-fx-out" id="fxOutput" aria-live="polite"></output>
        <small class="tiny muted" id="fxMeta"></small>
      </details>

      <details class="money-fx-box" id="moneyMoreBox">
        <summary><span>📎 ${esc(t('خيارات متقدمة (CSV / صورة إيصال)', 'Advanced (CSV / Receipt photo)'))}</span></summary>
        <div style="display:grid;gap:10px">
          <textarea id="mCsvIn" class="m-inp" style="width:100%" placeholder="coffee,45"></textarea>
          <button type="button" class="btn soft sm" id="mCsvBtn">${esc(t('استيراد', 'Import'))}</button>
          <input id="mPhotoIn" type="file" accept="image/*" capture="environment">
          <div id="mPhotoPreview"></div>
        </div>
      </details>`;

    const updateFx = () => {
      const out = root.querySelector('#fxOutput'), meta = root.querySelector('#fxMeta');
      if (!out || !meta) return;
      const r = convertCurrencyExact({ amount: fxAmount, from: fxFrom, to: fxTo, manualRate: fxManual || null, rates: fxLive?.rates, baseCurrency: fxLive?.base || 'USD', fetchedAt: fxLive?.date });
      out.textContent = r.convertedMinor == null ? t('أدخلي مبلغًا وسعرًا صالحين', 'Enter valid amount and rate') : `${formatMinorUnits(r.convertedMinor, fxTo)} ${fxTo} · 1 ${fxFrom} = ${r.rate} ${fxTo}`;
      meta.textContent = fxFrom === fxTo ? t('نفس العملة', 'Same currency') : fxManual ? t('سعر يدوي', 'Manual rate') : (fxFailed ? t('تعذّر التحديث · ', 'Refresh failed · ') : '') + (fxLive ? `${fxLive.source || 'Frankfurter'} · ${fxLive.date || ''}` : '');
    };
    updateFx();

    root.querySelector('#mMonthIn')?.addEventListener('change', e => { const v = /** @type {HTMLInputElement} */ (e.target).value; if (/^\d{4}-\d\d$/.test(v)) { month = v; render(); } });
    root.querySelector('[name="mCur"]')?.addEventListener('change', e => { currency = /** @type {HTMLSelectElement} */ (e.target).value; });
    root.querySelector('#mHideBtn')?.addEventListener('click', () => { settings.hideAmounts = !hidden; render(); ctx.saveNow(); });
    root.querySelectorAll('[data-m-mode]').forEach(b => b.addEventListener('click', () => { mode = /** @type {HTMLElement} */ (b).dataset.mMode || 'expense'; selectedCat = (mode === 'income' ? INC_CATS : EXP_CATS)[0].id; render(); }));
    root.querySelectorAll('[data-m-cat]').forEach(b => b.addEventListener('click', () => { selectedCat = /** @type {HTMLElement} */ (b).dataset.mCat || 'other'; root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); }));
    root.querySelector('#mAddBtn')?.addEventListener('click', () => {
      try {
        const amtRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mAmountIn'))?.value || '').trim();
        const minor = toMinorUnits(amtRaw, currency);
        if (!Number.isSafeInteger(minor) || minor <= 0) throw Error();
        const note = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mNoteIn'))?.value || '').trim();
        if (mode === 'income') {
          const catObj = INC_CATS.find(c => c.id === selectedCat) || INC_CATS[0];
          incomeList().push({ id: `inc_${Date.now()}`, category: catObj.id, label: ar ? catObj.ar : catObj.en, note: note || (ar ? catObj.ar : catObj.en), amountMinor: minor, currency, date: today, updatedAt: Date.now() });
          ctx.saveNow(); toast(t('تم تسجيل الدخل ♡', 'Income added ♡')); render();
        } else {
          const catObj = EXP_CATS.find(c => c.id === selectedCat) || EXP_CATS[EXP_CATS.length - 1];
          const draft = createReceiptDraft({ merchant: note || (ar ? catObj.ar : catObj.en), date: today, currency, total: minor, lines: [{ amount: minor, category: safeCat(selectedCat) }] });
          const result = approveDraftEntries(ledger(), draft, { approved: true });
          if (result.saved) { state.ledgerState = result.ledger; month = today.slice(0, 7); ctx.saveNow(); toast(t('تم تسجيل المصروف ♡', 'Expense added ♡')); render(); }
        }
      } catch { toast(t('أدخلي مبلغًا صحيحًا أكبر من صفر.', 'Enter a valid amount greater than zero.')); }
    });
    root.querySelector('#mGoalSave')?.addEventListener('click', () => {
      const raw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mGoalIn'))?.value || '').trim();
      const minor = raw ? toMinorUnits(raw, activeCur) : 0;
      state.savingsGoal ??= {};
      state.savingsGoal[activeCur] = Math.max(0, Number.isSafeInteger(minor) ? minor : 0);
      ctx.saveNow(); toast(t('تم حفظ هدف الادخار ✓', 'Savings goal saved ✓')); render();
    });
    root.querySelector('#mUndoBtn')?.addEventListener('click', () => { state.ledgerState = undoLastApproval(ledger()).ledger; ctx.saveNow(); render(); });
    const fxBox = /** @type {HTMLDetailsElement|null} */ (root.querySelector('#moneyFxBox'));
    if (fxBox) fxBox.ontoggle = () => { fxOpen = fxBox.open; };
    root.querySelector('#fxAmountIn')?.addEventListener('input', e => { fxAmount = /** @type {HTMLInputElement} */ (e.target).value; updateFx(); });
    root.querySelector('#fxManualIn')?.addEventListener('input', e => { fxManual = /** @type {HTMLInputElement} */ (e.target).value.trim(); updateFx(); });
    root.querySelector('[name="fxFrom"]')?.addEventListener('change', e => { fxFrom = /** @type {HTMLSelectElement} */ (e.target).value; fxManual = ''; updateFx(); });
    root.querySelector('[name="fxTo"]')?.addEventListener('change', e => { fxTo = /** @type {HTMLSelectElement} */ (e.target).value; fxManual = ''; updateFx(); });
    root.querySelector('#fxSwapBtn')?.addEventListener('click', () => { [fxFrom, fxTo] = [fxTo, fxFrom]; render(); });
    root.querySelector('#fxLiveBtn')?.addEventListener('click', async e => {
      const btn = /** @type {HTMLButtonElement} */ (e.currentTarget); btn.disabled = true;
      try {
        const apiBase = ctx.getApiBase();
        const r = await fetchReferenceRates({ optedIn: true, apiBase, symbols: [...new Set([fxFrom, fxTo])].filter(c => c !== 'USD') });
        if (r.unavailable || !Object.keys(r.rates || {}).length) throw Error();
        fxLive = r; fxFailed = false;
      } catch { fxFailed = true; }
      btn.disabled = false; updateFx();
    });
    root.querySelector('#mCsvBtn')?.addEventListener('click', () => {
      const raw = (/** @type {HTMLTextAreaElement|null} */ (root.querySelector('#mCsvIn'))?.value || '').trim();
      if (!raw) return;
      try {
        const parsed = parseDelimitedTable(raw);
        if (!parsed?.rows?.length) throw Error();
        let added = 0;
        for (const row of parsed.rows) {
          const minor = toMinorUnits(String(row.amount ?? ''), currency);
          if (!Number.isSafeInteger(minor) || minor <= 0) continue;
          const draft = createReceiptDraft({ merchant: String(row.item || t('بند', 'Item')), date: today, currency, total: minor, lines: [{ amount: minor, category: 'other' }] });
          if (!detectDuplicateReceipts(ledger().entries, draft).length) {
            const res = approveDraftEntries(ledger(), draft, { approved: true });
            if (res.saved) { state.ledgerState = res.ledger; added++; }
          }
        }
        ctx.saveNow(); toast(t(`تم استيراد ${added} بند ✓`, `Imported ${added} entries ✓`)); render();
      } catch { toast(t('تعذّر قراءة ملف CSV.', 'Could not parse CSV.')); }
    });
    root.querySelector('#mPhotoIn')?.addEventListener('change', async e => {
      const f = /** @type {HTMLInputElement} */ (e.target).files?.[0];
      const box = root.querySelector('#mPhotoPreview');
      if (!f || !box) return;
      try { box.replaceChildren(await receiptCanvas(f)); } catch { box.textContent = t('صورة غير صالحة.', 'Invalid image.'); }
    });
  }
  render();
}
