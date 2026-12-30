// @ts-check
// BloomDay v9.0 — Ultra-simple Money Studio:
// Quick-add (amount + category pills + optional note), monthly total with hide-eye,
// recent list + undo, and Currency Converter (FX) cleanly separated in a collapsible bottom box.
import {
  createLedgerState, parseDelimitedTable, createReceiptDraft,
  detectDuplicateReceipts, approveDraftEntries, undoLastApproval, summarizeMonthSpending,
  formatMinorUnits, toMinorUnits
} from './spending-ledger.js';
import { CURRENCY_DECIMALS, convertCurrencyExact, fetchReferenceRates } from './fx-converter.js';

const common = ['EGP', 'DZD', 'INR', 'BDT', 'SAR', 'AED', 'USD', 'EUR'];
const other = Object.keys(CURRENCY_DECIMALS).filter(c => !common.includes(c)).sort();

const QUICK_CATS = [
  { id: 'food', icon: '🍲', ar: 'أكل', en: 'Food' },
  { id: 'transport', icon: '🚗', ar: 'مواصلات', en: 'Transport' },
  { id: 'shopping', icon: '🛍️', ar: 'تسوق', en: 'Shopping' },
  { id: 'bills', icon: '🧾', ar: 'فواتير', en: 'Bills' },
  { id: 'study', icon: '📚', ar: 'دراسة', en: 'Study' },
  { id: 'health', icon: '💚', ar: 'صحة', en: 'Health' },
  { id: 'selfcare', icon: '🧴', ar: 'عناية', en: 'Care' },
  { id: 'other', icon: '✨', ar: 'أخرى', en: 'Other' }
];

const styles = `<style>
.bd-money-v9{display:grid;gap:14px;color:var(--ink)}
.bd-money-v9 .m-hero{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px;border-radius:20px;background:linear-gradient(135deg,var(--cream),var(--blush));border:1px solid var(--line)}
.bd-money-v9 .m-total{font-size:1.5rem;font-weight:800;color:var(--primary-strong);font-variant-numeric:tabular-nums}
.bd-money-v9 .m-cats{display:flex;flex-wrap:wrap;gap:6px}
.bd-money-v9 .m-cat{border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:999px;padding:7px 12px;font-size:.86rem;cursor:pointer;min-height:40px}
.bd-money-v9 .m-cat[aria-pressed="true"]{background:var(--primary-strong);color:#fff;border-color:var(--primary-strong)}
.bd-money-v9 .m-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.bd-money-v9 .m-inp{border:1px solid var(--line);border-radius:14px;background:var(--surface-2);color:var(--ink);padding:10px 12px;font:inherit;min-height:44px}
.bd-money-v9 .m-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.bd-money-v9 .m-item{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;background:var(--surface-2);border:1px solid var(--line)}
.bd-money-v9 .money-fx-box{border:1px solid var(--line);border-radius:18px;background:var(--surface-2);padding:12px 14px}
.bd-money-v9 .money-fx-box summary{cursor:pointer;font-weight:700;color:var(--primary-strong);list-style:none;display:flex;justify-content:space-between;align-items:center}
.bd-money-v9 .money-fx-box[open] summary{margin-bottom:10px}
.bd-money-v9 .m-fx-out{display:block;padding:10px 12px;border-radius:12px;background:var(--blush);font-weight:700;color:var(--ink);font-variant-numeric:tabular-nums;margin-top:8px}
</style>`;

/** @param {File} file */
async function receiptCanvas(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const head = String.fromCharCode(...bytes);
  const type = head.startsWith('\xff\xd8\xff') ? 'image/jpeg'
    : head.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
    : head.startsWith('RIFF') && head.slice(8) === 'WEBP' ? 'image/webp' : '';
  if (!type || type !== file.type) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.style.maxWidth = '100%';
    const pen = canvas.getContext('2d');
    if (!pen) throw Error();
    pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  } finally { bitmap.close(); }
}

/** @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,
 * state:{ledgerState?:ReturnType<typeof createLedgerState>|null,settings?:{hideAmounts?:boolean},profile?:{countryCode?:string}},
 * saveNow:()=>unknown,getApiBase:()=>string,initialTab?:string,openFx?:boolean}} MoneyContext */
/** @param {HTMLElement} container @param {MoneyContext} ctx */
export function renderMoneyStudio(container, ctx) {
  const { state, esc, toast } = ctx;
  const settings = state.settings ??= {};
  const ledger = () => state.ledgerState ??= createLedgerState();
  /** @param {string} ar @param {string} en */
  const t = (ar, en) => ctx.lang === 'ar' ? ar : en;
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const cc = String(state.profile?.countryCode || '').toUpperCase();
  const defaultCur = { EG: 'EGP', DZ: 'DZD', IN: 'INR', BD: 'BDT', SA: 'SAR', AE: 'AED' }[cc] || 'EGP';

  let month = today.slice(0, 7);
  let currency = defaultCur;
  let selectedCat = 'food';
  let fxOpen = Boolean(ctx.openFx || ctx.initialTab === 'fx');
  let fxLive = /** @type {Awaited<ReturnType<typeof fetchReferenceRates>>|null} */ (null);
  let fxFailed = false;
  let fxFrom = 'USD';
  let fxTo = defaultCur;
  let fxAmount = '100';
  let fxManual = '';

  const root = document.createElement('section');
  root.className = 'bd-money-v9';
  root.dir = t('rtl', 'ltr');
  container.replaceChildren(root);

  /** @param {string} name @param {string} code */
  function currencySelect(name, code) {
    const opt = (/** @type {string} */ c) => `<option${c === code ? ' selected' : ''}>${c}</option>`;
    return `<select class="m-inp" name="${name}" aria-label="${esc(t('العملة', 'Currency'))}"><optgroup label="★">${common.map(opt).join('')}</optgroup><optgroup label="ISO 4217">${other.map(opt).join('')}</optgroup></select>`;
  }

  /** @param {string} label */
  const safeCat = label => (Object.hasOwn(Object.prototype, label) ? 'other' : label);

  function render() {
    const { entries, undoStack } = ledger();
    const hidden = Boolean(settings.hideAmounts);
    const summary = summarizeMonthSpending(entries, month);
    const money = (/** @type {number} */ amt, /** @type {string} */ c) => hidden ? '••••' : esc(formatMinorUnits(amt, c) + ' ' + c);
    const totals = Object.values(summary.byCurrency);
    const primaryTotal = totals.length
      ? totals.map(b => money(b.netExpenseMinor, b.currency)).join(' · ')
      : money(0, currency);
    const monthEntries = entries.filter(e => String(e.date).startsWith(month + '-')).slice().reverse();

    root.innerHTML = `${styles}
      <div class="m-hero">
        <div>
          <div class="tiny muted">${esc(t('إجمالي مصاريف الشهر', 'Monthly Total'))} · <input class="m-inp" type="month" id="mMonthIn" value="${esc(month)}" style="min-height:32px;padding:3px 8px;font-size:.82rem"></div>
          <div class="m-total">${primaryTotal}</div>
        </div>
        <button type="button" class="btn soft sm" id="mHideBtn" aria-label="${esc(hidden ? t('إظهار', 'Show') : t('إخفاء', 'Hide'))}">${hidden ? '👁️ ' + t('إظهار', 'Show') : '🙈 ' + t('إخفاء', 'Hide')}</button>
      </div>

      <section class="card" style="display:grid;gap:10px">
        <h3>${esc(t('إضافة مصروف سريع', 'Quick Add Expense'))}</h3>
        <div class="m-row">
          <input id="mAmountIn" class="m-inp" type="number" inputmode="decimal" step="0.01" min="0.01" placeholder="${esc(t('المبلغ', 'Amount'))}" style="flex:1 1 110px">
          ${currencySelect('mCur', currency)}
        </div>
        <div class="m-cats" role="group" aria-label="${esc(t('الفئة', 'Category'))}">
          ${QUICK_CATS.map(c => `<button type="button" class="m-cat" data-m-cat="${c.id}" aria-pressed="${selectedCat === c.id}">${c.icon} ${esc(c[ctx.lang === 'ar' ? 'ar' : 'en'])}</button>`).join('')}
        </div>
        <div class="m-row">
          <input id="mNoteIn" class="m-inp" maxlength="100" placeholder="${esc(t('ملاحظة اختيارية (مثال: غداء، أوبر)', 'Optional note (e.g. lunch, taxi)'))}" style="flex:1 1 160px">
          <button type="button" class="btn sm" id="mAddBtn">${esc(t('حفظ', 'Add'))}</button>
        </div>
      </section>

      <section class="card" style="display:grid;gap:8px">
        <div class="card-h">
          <h3>${esc(t('آخر المصاريف', 'Recent Expenses'))} (${monthEntries.length})</h3>
          <button type="button" class="btn ghost sm" id="mUndoBtn" ${undoStack.length ? '' : 'disabled'}>${esc(t('تراجع', 'Undo'))}</button>
        </div>
        ${monthEntries.length
          ? `<ul class="m-list">${monthEntries.slice(0, 25).map(e => {
              const catObj = QUICK_CATS.find(c => c.id === e.category || c.ar === e.category || c.en.toLowerCase() === String(e.category || '').toLowerCase());
              return `<li class="m-item"><span>${catObj ? catObj.icon + ' ' : ''}${hidden ? esc(t('مصروف', 'Expense')) : esc(e.merchant || e.category || t('مصروف', 'Expense'))}<br><small class="tiny muted">${esc(e.date)}</small></span><b>${money(e.ledgerImpactMinor ?? e.total ?? e.amountMinor, e.currency)}</b></li>`;
            }).join('')}</ul>`
          : `<p class="tiny muted">${esc(t('لا توجد مصاريف مسجلة في هذا الشهر بعد.', 'No expenses recorded this month yet.'))}</p>`}
      </section>

      <details class="money-fx-box" id="moneyFxBox" ${fxOpen ? 'open' : ''}>
        <summary><span>💱 ${esc(t('محول العملات (منفصل)', 'Currency Converter (FX)'))}</span><span class="tiny muted">${esc(t('اختياري', 'Optional'))}</span></summary>
        <div class="m-row">
          <input id="fxAmountIn" class="m-inp" inputmode="decimal" value="${esc(fxAmount)}" style="flex:1 1 90px" aria-label="${esc(t('المبلغ', 'Amount'))}">
          ${currencySelect('fxFrom', fxFrom)}
          <button type="button" class="btn soft sm" id="fxSwapBtn" aria-label="${esc(t('تبديل', 'Swap'))}">⇄</button>
          ${currencySelect('fxTo', fxTo)}
        </div>
        <div class="m-row" style="margin-top:8px">
          <input id="fxManualIn" class="m-inp" inputmode="decimal" value="${esc(fxManual)}" placeholder="${esc(t('سعر يدوي (اختياري)', 'Manual rate (optional)'))}" style="flex:1 1 130px">
          <button type="button" class="btn soft sm" id="fxLiveBtn">${esc(t('تحديث السعر المباشر', 'Live rate'))}</button>
        </div>
        <output class="m-fx-out" id="fxOutput" aria-live="polite"></output>
        <small class="tiny muted" id="fxMeta"></small>
      </details>

      <details class="money-fx-box" id="moneyMoreBox">
        <summary><span>📎 ${esc(t('خيارات متقدمة (CSV / صورة إيصال)', 'Advanced (CSV / Receipt photo)'))}</span></summary>
        <div style="display:grid;gap:10px">
          <label class="tiny muted">${esc(t('استيراد نص CSV (صنف، مبلغ)', 'Import CSV lines (item, amount)'))}
            <textarea id="mCsvIn" class="m-inp" style="width:100%;margin-top:4px" placeholder="coffee,45"></textarea>
          </label>
          <button type="button" class="btn soft sm" id="mCsvBtn">${esc(t('استيراد', 'Import'))}</button>
          <label class="tiny muted">${esc(t('حفظ معاينة إيصال محليًا (بدون رفع)', 'Local receipt preview (never uploaded)'))}
            <input id="mPhotoIn" type="file" accept="image/*" capture="environment" style="display:block;margin-top:4px">
          </label>
          <div id="mPhotoPreview"></div>
        </div>
      </details>`;

    const updateFx = () => {
      const out = root.querySelector('#fxOutput');
      const meta = root.querySelector('#fxMeta');
      if (!out || !meta) return;
      const result = convertCurrencyExact({
        amount: fxAmount, from: fxFrom, to: fxTo,
        manualRate: fxManual || null,
        rates: fxLive?.rates, baseCurrency: fxLive?.base || 'USD', fetchedAt: fxLive?.date || fxLive?.fetchedAt
      });
      out.textContent = result.convertedMinor == null
        ? t('أدخلي مبلغًا وسعرًا صالحين', 'Enter a valid amount and rate')
        : `${formatMinorUnits(result.convertedMinor, fxTo)} ${fxTo} · 1 ${fxFrom} = ${result.rate} ${fxTo}`;
      meta.textContent = fxFrom === fxTo ? t('نفس العملة', 'Same currency')
        : fxManual ? t('سعر يدوي', 'Manual rate')
        : (fxFailed ? t('تعذر التحديث · ', 'Refresh failed · ') : '') + (fxLive ? `${fxLive.source || 'Frankfurter'} · ${fxLive.date || ''}` : t('اضغطي تحديث السعر المباشر أو أدخلي سعرًا يدويًا', 'Tap Live rate or enter a manual rate'));
    };
    updateFx();

    root.querySelector('#mMonthIn')?.addEventListener('change', e => {
      const v = /** @type {HTMLInputElement} */ (e.target).value;
      if (/^\d{4}-\d\d$/.test(v)) { month = v; render(); }
    });
    root.querySelector('[name="mCur"]')?.addEventListener('change', e => {
      currency = /** @type {HTMLSelectElement} */ (e.target).value;
    });
    root.querySelector('#mHideBtn')?.addEventListener('click', () => {
      settings.hideAmounts = !hidden; render(); ctx.saveNow();
    });
    root.querySelectorAll('[data-m-cat]').forEach(b => {
      b.addEventListener('click', () => {
        selectedCat = /** @type {HTMLElement} */ (b).dataset.mCat || 'other';
        root.querySelectorAll('[data-m-cat]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      });
    });
    root.querySelector('#mAddBtn')?.addEventListener('click', () => {
      try {
        const amtRaw = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mAmountIn'))?.value || '').trim();
        const minor = toMinorUnits(amtRaw, currency);
        if (!Number.isSafeInteger(minor) || minor <= 0) throw Error();
        const note = (/** @type {HTMLInputElement|null} */ (root.querySelector('#mNoteIn'))?.value || '').trim();
        const catObj = QUICK_CATS.find(c => c.id === selectedCat) || QUICK_CATS[QUICK_CATS.length - 1];
        const merchant = note || catObj[ctx.lang === 'ar' ? 'ar' : 'en'];
        const draft = createReceiptDraft({ merchant, date: today, currency, total: minor, lines: [{ amount: minor, category: safeCat(selectedCat) }] });
        const result = approveDraftEntries(ledger(), draft, { approved: true });
        if (result.saved) { state.ledgerState = result.ledger; month = today.slice(0, 7); ctx.saveNow(); toast(t('تم تسجيل المصروف ♡', 'Expense added ♡')); render(); }
      } catch { toast(t('أدخلي مبلغًا صحيحًا أكبر من صفر.', 'Enter a valid amount greater than zero.')); }
    });
    root.querySelector('#mUndoBtn')?.addEventListener('click', () => {
      state.ledgerState = undoLastApproval(ledger()).ledger; ctx.saveNow(); render();
    });

    // FX bindings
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
        if (apiBase && !/^https:\/\//i.test(apiBase)) throw Error();
        const response = await fetchReferenceRates({ optedIn: true, apiBase, symbols: [...new Set([fxFrom, fxTo])].filter(c => c !== 'USD') });
        if (response.unavailable || !Object.keys(response.rates || {}).length) throw Error();
        fxLive = response; fxFailed = false;
      } catch { fxFailed = true; }
      finally { btn.disabled = false; updateFx(); }
    });

    // CSV & local photo preview
    root.querySelector('#mCsvBtn')?.addEventListener('click', () => {
      try {
        const raw = /** @type {HTMLTextAreaElement|null} */ (root.querySelector('#mCsvIn'))?.value || '';
        const lines = parseDelimitedTable(raw, { currency }).lines.filter(l => l.kind === 'item');
        if (!lines.length) throw Error();
        const total = lines.reduce((sum, l) => sum + l.lineAmountMinor, 0);
        if (total <= 0) throw Error();
        const draft = createReceiptDraft({ merchant: 'CSV', date: today, currency, total, lines: lines.map(l => ({ ...l, category: safeCat(l.category) })) });
        if (detectDuplicateReceipts({ ...draft, total }, ledger().entries).hasDuplicates && !window.confirm(t('إيصال مشابه مسجل. المتابعة؟', 'Similar entry exists. Continue?'))) return;
        const result = approveDraftEntries(ledger(), draft, { approved: true });
        if (result.saved) { state.ledgerState = result.ledger; ctx.saveNow(); render(); }
      } catch { toast(t('تعذّر قراءة نص CSV.', 'Could not parse CSV lines.')); }
    });
    root.querySelector('#mPhotoIn')?.addEventListener('change', async e => {
      const file = /** @type {HTMLInputElement} */ (e.target).files?.[0];
      const box = root.querySelector('#mPhotoPreview');
      if (!file || !box) return;
      box.replaceChildren();
      try { box.append(await receiptCanvas(file)); }
      catch { box.textContent = t('اختاري صورة صالحة حتى 10 ميجابايت.', 'Choose a valid image up to 10 MB.'); }
    });
  }

  render();
}
