// @ts-check
import {
  createLedgerState, parseFreeTextExpense, parseDelimitedTable, createReceiptDraft,
  detectDuplicateReceipts, approveDraftEntries, undoLastApproval, summarizeMonthSpending,
  compareSpendingMonths, formatMinorUnits, toMinorUnits
} from './spending-ledger.js';
import { CURRENCY_DECIMALS, convertCurrencyExact, fetchReferenceRates } from './fx-converter.js';

const common = ['EGP','DZD','INR','BDT','SAR','AED','USD','EUR'];
const other = Object.keys(CURRENCY_DECIMALS).filter(c => !common.includes(c)).sort();

/** @param {File} file */
async function receiptCanvas(file) {
  if (!file.size || file.size > 10 * 1024 * 1024) throw Error();
  const bytes = new Uint8Array(await file.slice(0,12).arrayBuffer());
  const head = String.fromCharCode(...bytes);
  const type = head.startsWith('\xff\xd8\xff') ? 'image/jpeg'
    : head.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
    : head.startsWith('RIFF') && head.slice(8) === 'WEBP' ? 'image/webp' : '';
  if (!type || type !== file.type) throw Error();
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1800 / Math.max(bitmap.width, bitmap.height));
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
 * state:{ledgerState?:ReturnType<typeof createLedgerState>|null,settings?:{hideAmounts?:boolean}},
 * saveNow:()=>unknown,getApiBase:()=>string,onOpenAi?:Function}} MoneyContext */
/** @param {HTMLElement} container @param {MoneyContext} ctx */
export function renderMoneyStudio(container, ctx) {
  const {state, esc, toast} = ctx;
  const settings = state.settings ??= {};
  const ledger = () => state.ledgerState ??= createLedgerState();
  /** @param {string} ar @param {string} en */
  const t = (ar,en) => ctx.lang === 'ar' ? ar : en;
  const now = new Date();
  const today = new Date(now.getTime() - now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  let month = today.slice(0,7), currency = 'EGP', filter = '';
  const invalid = t('راجعي البيانات والمبالغ','Check the fields and amounts');
  /** @param {string} id @param {string} label */
  const button = (id,label) => `<button type="button" class="btn soft sm" data-do="${id}">${esc(label)}</button>`;
  /** @param {string} name @param {string} label @param {string} code */
  function currencies(name,label,code) {
    /** @param {string} c */
    const option = c => `<option${c===code?' selected':''}>${c}</option>`;
    return `<label>${esc(label)} <select name="${name}"><optgroup label="★">${common.map(option).join('')}</optgroup>
      <optgroup label="ISO 4217">${other.map(option).join('')}</optgroup></select></label>`;
  }
  const root = document.createElement('section');
  root.className = 'space-panel space-stack';
  container.replaceChildren(root);
  const tabs = [['ledger',t('المصاريف','Ledger')],['receipt',t('إيصال','Receipt')],['fx',t('تحويل عملة','Currency FX')]];
  root.innerHTML = `<nav class="btn-row-wrap">${tabs.map(([id,label])=>button(id,label)).join('')}</nav><div class="space-stack"></div>`;
  const panel = /** @type {HTMLElement} */ (root.lastElementChild);
  /** @param {string} id */
  const btn = id => /** @type {HTMLButtonElement} */ (root.querySelector(`[data-do="${id}"]`));
  /** @param {string} name */
  const field = name => /** @type {HTMLInputElement} */ (panel.querySelector(`[name="${name}"]`));
  /** @param {string} name */
  const value = name => field(name).value.trim();
  let dispose = () => {};
  /** @param {string} tab */
  function show(tab) {
    dispose();
    dispose = () => {};
    for (const [id] of tabs) {
      btn(id).setAttribute('aria-pressed',String(id===tab));
      btn(id).className = id===tab ? 'btn sm' : 'btn soft sm';
      btn(id).onclick = () => { if (id !== tab) show(id); };
    }
    if (tab==='ledger') overview();
    else if (tab==='receipt') receipt();
    else fx();
  }

  /** @param {ReturnType<typeof createReceiptDraft>} draft @param {boolean} [check] */
  function post(draft, check=false) {
    const current = ledger();
    if (check && detectDuplicateReceipts({...draft,total:draft.reconciliation.total},current.entries).hasDuplicates &&
      !window.confirm(t('إيصال مشابه مسجل. هل هذه عملية أخرى؟','Similar receipt found. Is this a separate purchase?'))) return;
    const result = approveDraftEntries(current,draft,{approved:true});
    if (!result.saved) return toast(t('مسجل بالفعل','Already recorded'));
    state.ledgerState = result.ledger;
    month = draft.date.slice(0,7);
    currency = draft.currency;
    filter = '';
    show('ledger');
    ctx.saveNow();
  }

  function overview() {
    const {entries,undoStack} = ledger();
    const hidden = settings.hideAmounts;
    const summary = summarizeMonthSpending(entries,month);
    const comparison = compareSpendingMonths(entries,month,{asOfDay:month===today.slice(0,7)?now.getDate():31});
    /** @param {number} amount @param {string} c */
    const money = (amount,c) => hidden ? '••••' : esc(formatMinorUnits(amount,c)+' '+c);
    const empty = t('لا توجد مصاريف هنا بعد','No spending here yet');
    /** @type {string[]} */
    const categories = [];
    const breakdown = Object.values(summary.byCurrency).map(b => {
      const rows = Object.entries(b.byCategory).map(([cat,n])=>{
        const index = categories.push(cat)-1;
        const ratio = b.netExpenseMinor>0 ? Math.max(0,Math.min(1,n/b.netExpenseMinor)) : 0;
        return `<tr><th scope="row"><button class="btn soft sm" type="button" data-cat="${index}" aria-pressed="${filter===cat}">${esc(cat)}
          ${hidden?'':`<meter aria-hidden="true" value="${ratio}" max="1"></meter>`}</button></th><td>${money(n,b.currency)}</td></tr>`;
      }).join('');
      const delta = comparison.deltas[b.currency]?.deltaMinor ?? 0;
      return `<article><h3>${money(b.netExpenseMinor,b.currency)}</h3>
        <p>${t('التغير عن الشهر السابق حتى يوم','Change vs previous month through day')} ${comparison.comparedDayRange.currentThroughDay} · ${money(delta,b.currency)}</p>
        <table><caption>${t('المصاريف حسب الفئة','Spending by category')} · ${esc(b.currency)}</caption><tbody>${rows}</tbody></table></article>`;
    }).join('');
    const list = entries.filter(e=>String(e.date).startsWith(month+'-') && (!filter || (e.category||'unclassified')===filter));
    panel.innerHTML = `<div class="btn-row-wrap"><label>${t('الشهر','Month')} <input name="month" type="month" value="${esc(month)}"></label>
      ${button('hide',hidden?t('إظهار المبالغ','Show amounts'):t('إخفاء المبالغ','Hide amounts'))}</div>
      ${breakdown || `<p>${empty}</p>`}
      <form class="btn-row-wrap">${currencies('currency',t('العملة','Currency'),currency)}
      <label>${t('مصروف اليوم','Today’s expense')} <input name="quick" required maxlength="160" placeholder="${t('مواصلات 45','coffee 85')}"></label>
      <button class="btn sm">${t('إضافة','Add')}</button></form>
      <details><summary>${t('استيراد','Import')} CSV / TSV</summary>
      <label>${t('الصنف، المبلغ','Item, amount')}<textarea name="paste" placeholder="coffee,85"></textarea></label>
      ${button('import',t('مراجعة الاستيراد','Review import'))}</details>
      <div class="btn-row-wrap">${button('undo',t('تراجع عن آخر اعتماد','Undo last approval'))}
      ${filter?button('clear',t('مسح المرشح','Clear filter')):''}</div>
      <ul>${list.reverse().map(e=>`<li>${esc(e.date)} · ${hidden?'':esc(e.merchant)} · ${money(e.ledgerImpactMinor ?? e.total ?? e.amountMinor,e.currency)}</li>`).join('')}</ul>
      ${!list.length && breakdown?empty:''}`;
    field('month').onchange = () => { if (/^\d{4}-\d\d$/.test(value('month'))) {month=value('month'); filter=''; overview();} };
    field('currency').onchange = () => { currency=value('currency'); };
    btn('hide').onclick = () => { settings.hideAmounts=!hidden; overview(); ctx.saveNow(); };
    panel.querySelectorAll('button[data-cat]').forEach((el,i)=>el.addEventListener('click',()=>{filter=categories[i]; overview();}));
    if (filter) btn('clear').onclick = () => {filter=''; overview();};
    btn('undo').disabled = !undoStack.length;
    btn('undo').onclick = () => {state.ledgerState=undoLastApproval(ledger()).ledger; filter=''; overview(); ctx.saveNow();};
    panel.querySelector('form')?.addEventListener('submit',event=>{
      event.preventDefault();
      try {
        // The free-text parser can otherwise interpret "-85" as 85 or "1,200" as 1.
        const raw=value('quick').replace(/٫/g,'.');
        const numbers=raw.match(/[\d٠-٩۰-۹]+(?:[.,٬][\d٠-٩۰-۹]+)*/g) || [];
        if (numbers.length!==1 || /[-−–(.,]\s*[\d٠-٩۰-۹]/.test(raw.replace(numbers[0], '0')) ||
          /[,٬]/.test(numbers[0])) throw Error();
        const iso=raw.toUpperCase().split(/\s+/).find(word=>Object.hasOwn(CURRENCY_DECIMALS,word));
        const parsed = parseFreeTextExpense(raw,{defaultCurrency:iso||currency,defaultDate:today});
        if (parsed.netMinor!==toMinorUnits(numbers[0],parsed.currency||currency)) throw Error();
        if (!parsed.expenseCandidate || parsed.state!=='confirm' || !parsed.netMinor || parsed.recordType!=='expense') throw Error();
        const label = parsed.rawRedacted.replace(/[\d٠-٩۰-۹.,٫]+/g,'').trim() || t('مصروف','Expense');
        post(createReceiptDraft({merchant:label,date:today,currency:parsed.currency||currency,total:parsed.netMinor,
          lines:[{amount:parsed.netMinor,category:safeCategory(label)}]}));
      } catch {toast(invalid);}
    });
    btn('import').onclick = () => {
      try {
        const lines = parseDelimitedTable(value('paste'),{currency}).lines.filter(l=>l.kind==='item');
        if (!lines.length || lines.some(l=>!l.confidence || l.lineAmountMinor<0)) throw Error();
        const total = lines.reduce((sum,l)=>sum+l.lineAmountMinor,0);
        const draft = createReceiptDraft({merchant:'CSV / TSV',date:today,currency,total,
          lines:lines.map(l=>({...l,category:safeCategory(l.category)}))});
        if (total<=0) throw Error();
        if (window.confirm(t('اعتماد كعملية واحدة؟','Approve as one transaction?')+'\n'+lines.length+' · '+money(total,currency))) post(draft,true);
      } catch {toast(invalid);}
    };
  }
  /** @param {string} label */
  function safeCategory(label) {
    return Object.hasOwn(Object.prototype,label) ? 'unclassified' : label;
  }

  function receipt() {
    /** @param {string} name @param {string} label @param {string} [initial] */
    const amount = (name,label,initial='0') => `<label>${esc(label)} <input name="${name}" inputmode="decimal" size="9" value="${initial}"></label>`;
    panel.innerHTML = `<label>${t('تصوير إيصال أو اختيار صورة','Take a receipt photo or choose an image')}
      <input name="photo" type="file" accept="image/*" capture="environment"></label>
      <p>${t('لا يوجد قارئ تلقائي. التدقيق اليدوي السريع متاح محليًا بدون رفع الصورة','No OCR bundled. Review manually on this device without uploading the photo.')}</p>
      <div data-preview role="status"></div>
      <div class="btn-row-wrap"><label>${t('المتجر','Merchant')} <input name="merchant" maxlength="120"></label>
      <label>${t('التاريخ','Date')} <input name="date" type="date" value="${today}"></label>
      ${currencies('currency',t('العملة','Currency'),currency)}</div>
      <div data-lines class="space-stack"></div>${button('line',t('إضافة صنف','Add item'))}
      <div class="btn-row-wrap">${amount('discount',t('خصم','Discount'))}${amount('tax',t('ضريبة','Tax'))}
      ${amount('fee',t('خدمة','Service'))}${amount('total',t('الإجمالي المكتوب','Stated total'),'')}</div>
      <output aria-live="polite"></output>
      <label><input name="only" type="checkbox"> ${t('تسجيل الإجمالي فقط','Record stated total only')}</label>
      <div class="btn-row-wrap">${button('approve',t('اعتماد','Approve'))}${button('cancel',t('إلغاء','Cancel'))}</div>`;
    const preview = /** @type {HTMLElement} */ (panel.querySelector('[data-preview]'));
    const rows = /** @type {HTMLElement} */ (panel.querySelector('[data-lines]'));
    const output = /** @type {HTMLOutputElement} */ (panel.querySelector('output'));
    const photo = field('photo');
    let generation = 0;
    function clear() {
      generation++;
      photo.value = '';
      const canvas = preview.querySelector('canvas');
      if (canvas) canvas.width = 0;
      preview.replaceChildren();
    }
    photo.onchange = async () => {
      const file = photo.files?.[0];
      clear();
      const token = generation;
      if (!file) return;
      try {
        const canvas = await receiptCanvas(file);
        if (token !== generation || !root.contains(preview)) {canvas.width=0; return;}
        preview.append(canvas);
      } catch {
        if (token===generation) preview.textContent=t('اختاري صورة صالحة حتى ١٠ ميجابايت','Choose a valid image up to 10 MB')+' · JPEG, PNG, WebP';
      }
    };
    function addLine() {
      const row = document.createElement('div');
      row.className='btn-row-wrap';
      row.innerHTML=`<label>${t('الصنف','Item')} <input name="item" size="12" maxlength="80"></label>
        ${amount('qty',t('الكمية','Qty'),'1')} × ${amount('unitPrice',t('سعر الوحدة','Unit price'),'')}
        ${button('remove',t('حذف','Remove'))}`;
      row.querySelector('button')?.addEventListener('click',()=>{row.remove(); reset();});
      rows.append(row);
      reset();
    }
    function review() {
      btn('approve').disabled=true;
      output.textContent=invalid;
      try {
        const c=value('currency'), merchant=value('merchant'), date=value('date');
        const total=toMinorUnits(value('total'),c);
        if (total<=0) throw Error();
        const only=field('only').checked;
        const category=t('إيصال','Receipt');
        let parts;
        try {
          const lines=Array.from(rows.children,row=>{
            const [item,q,p]=row.querySelectorAll('input');
            const qty=Number(q.value), unitPriceMinor=toMinorUnits(p.value,c);
            const lineAmountMinor=qty*unitPriceMinor;
            if (!Number.isSafeInteger(qty) || qty<=0 || unitPriceMinor<0 || !Number.isSafeInteger(lineAmountMinor)) throw Error();
            return {description:item.value,qty,unitPriceMinor,lineAmountMinor,category};
          });
          const [discount,tax,fee]=['discount','tax','fee'].map(key=>toMinorUnits(value(key)||0,c));
          const sum=lines.reduce((n,l)=>n+l.lineAmountMinor,0);
          const calculated=sum-discount+tax+fee;
          if (!lines.length || Math.min(discount,tax,fee)<0 || !Number.isSafeInteger(sum) || !Number.isSafeInteger(calculated)) throw Error();
          const diff=Math.abs(calculated-total);
          output.innerHTML=esc(t('المحسوب','Calculated')+' '+formatMinorUnits(calculated,c)+' '+c)+' · '+
            (diff?`<mark>${esc(t('الفرق','Difference')+' '+formatMinorUnits(diff,c))}</mark>`:esc(t('متطابق','Balanced')));
          if (!diff && discount<=sum) parts={lines,discount,tax,fee};
        } catch { output.textContent=t('راجعي الأصناف أو اختاري الإجمالي فقط','Check items or select total only'); }
        if (only) parts={lines:[{amount:total,category}]};
        if (!parts || !merchant || !date) return;
        const draft=createReceiptDraft({merchant,date,currency:c,total,...parts});
        btn('approve').disabled=false;
        return draft;
      } catch { return; }
    }
    function reset() { field('only').checked=false; review(); }
    const edit = /** @param {Event} e */ e => {
      if (e.target===field('only')) review();
      else if (e.target!==photo) reset();
    };
    panel.addEventListener('input',edit);
    dispose=()=>{clear(); panel.removeEventListener('input',edit);};
    btn('line').onclick=addLine;
    btn('cancel').onclick=()=>show('ledger');
    btn('approve').onclick=()=>{const draft=review(); if (draft) post(draft,true);};
    addLine();
  }

  function fx() {
    panel.innerHTML=`<div class="btn-row-wrap"><label>${t('المبلغ','Amount')} <input name="amount" inputmode="decimal" value="1"></label>
      ${currencies('from',t('من','From'),'USD')}${button('swap',t('تبديل','Swap'))}${currencies('to',t('إلى','To'),'EGP')}</div>
      <div class="btn-row-wrap"><label>${t('سعر يدوي لكل وحدة','Manual rate per unit')} <input name="rate" inputmode="decimal"></label>
      ${button('live',t('سعر مباشر','Live rate'))}</div><output aria-live="polite"></output><small role="status"></small>`;
    const output=/** @type {HTMLOutputElement} */(panel.querySelector('output'));
    const badge=/** @type {HTMLElement} */(panel.querySelector('small'));
    /** @type {Awaited<ReturnType<typeof fetchReferenceRates>>} */
    let live=null;
    let failed=false;
    function update() {
      const manualRate=value('rate')||null, from=value('from'), to=value('to');
      const result=convertCurrencyExact({amount:value('amount'),from,to,manualRate,rates:live?.rates,
        baseCurrency:live?.base||'USD',fetchedAt:live?.date||live?.fetchedAt});
      output.textContent=result.convertedMinor==null?t('أدخلي مبلغًا وسعرًا صالحين','Enter a valid amount and rate'):
        formatMinorUnits(result.convertedMinor,to)+' '+to+' · 1 '+from+' = '+result.rate+' '+to;
      const date=new Date(live?.date||live?.fetchedAt);
      badge.textContent=from===to?t('نفس العملة','Same currency'):manualRate?t('سعر يدوي','Manual rate'):
        (failed?t('تعذر التحديث · ','Refresh failed · '):'')+(live?
          [live.source||live.provider||'Frankfurter',Number.isFinite(+date)?date.toLocaleString(ctx.lang):'—',
            result.stale||live.stale||!Number.isFinite(+date)?t('قديم أو غير مؤرخ','Stale or undated'):t('حديث','Recent')].join(' · '):
          t('لم يتم تحميل سعر','No reference rate loaded'));
    }
    for(const key of ['amount','rate']) field(key).oninput=update;
    const change=()=>{field('rate').value=''; update();};
    for(const key of ['from','to']) field(key).onchange=change;
    btn('swap').onclick=()=>{[field('from').value,field('to').value]=[value('to'),value('from')]; change();};
    const liveButton=btn('live');
    liveButton.onclick=async()=>{
      liveButton.disabled=true;
      const prior=value('rate');
      try {
        const apiBase=ctx.getApiBase();
        if (apiBase && !/^https:\/\//i.test(apiBase)) throw Error();
        const response=await fetchReferenceRates({optedIn:true,apiBase,symbols:[...new Set([value('from'),value('to')])].filter(c=>c!=='USD')});
        if (!root.contains(liveButton)) return;
        if (response.unavailable || !Object.keys(response.rates).length) throw Error();
        live=response;
        failed=false;
        if (value('rate')===prior) field('rate').value='';
      } catch {failed=true;}
      finally {liveButton.disabled=false; if(root.contains(liveButton)) update();}
    };
    update();
  }
  show('ledger');
}

