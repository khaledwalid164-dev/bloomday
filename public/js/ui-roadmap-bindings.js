// Extracted from public/js/app.js (Wave 36 modularization): Roadmap Module Forms, Guide & Tool Bindings.
// Zero circular dependencies: never imports from ./app.js.
import { t, addDays } from './i18n.js';
import { saveLocalStateDurable } from './sync-and-ai.js';
import { projectDayOccurrences } from './habits-engine.js';
import { toMinorUnits } from './spending-ledger.js';
import { ROADMAP_MODULE_CATALOG, createRoadmapState, isModuleEnabled, setModuleKillSwitch, pinModuleToToday, runRoadmapModule, createExamPlan, createTrip, createEncryptedCapsuleAsync, openEncryptedCapsuleAsync, CAPSULE_CLOCK_DISCLAIMER, buildYearReview, createWallet, addSavingsEntry, getSavingsSummary, STARTER_ROUTINE_TEMPLATES, importRoutineTemplate } from './roadmap-modules.js';

export function createRoadmapBindingsController(_bdCtx) {
  const { $, $$, esc, uid, round, L, tr, tz, tKey, ui, spaceText, localized, spaceOptions, spaceButton, currencyOptions, safeModule, save, saveNow, totals, renderPinnedModulesCard, toast, renderSpace } = _bdCtx;

function roadmapForm(id) {
  const t = spaceText, today = tKey();
  const field = (label, name, type = 'text', attrs = '') =>
    `<label>${label}<input class="inp" name="${name}" type="${type}" required ${attrs}></label>`;
  const plan = _bdCtx.S.examPlan, trip = _bdCtx.S.travelPlan;
  let fields, action, status = '';
  if (id === 'F01') {
    fields = field(t('المادة','Course'),'course') + field(t('موعد الامتحان','Deadline'),'deadline','date',`min="${today}" max="${addDays(today,730)}"`) +
      field(t('دقائق المذاكرة','Study minutes'),'minutes','number','min="1" max="10000" value="60"');
    action = t('إنشاء خطة','Plan study');
    if (plan) status = `${esc(plan.title)} · ${esc(plan.deadline)} · ${plan.sessions.length} ${t('جلسات','sessions')} · ${plan.scheduledMinutes} ${t('دقيقة مجدولة','min scheduled')} · ${plan.shortfallMinutes} ${t('دقيقة متبقية','min unscheduled')}`;
  } else if (id === 'F02') {
    fields = field(t('منطقة الوجهة','Destination time zone'),'zone','text','placeholder="Asia/Dubai"') +
      field(t('الذهاب','Depart'),'start','date') + field(t('العودة','Return'),'end','date');
    action = t('حفظ الرحلة','Save trip');
    if (trip) status = esc(`${trip.fromZone} (${trip.fromOffsetLabel}) → ${trip.toZone} (${trip.toOffsetLabel}) · ${trip.start} – ${trip.end}`);
  } else if (id === 'F03') {
    const password = field(t('عبارة المرور','Passphrase'),'passphrase','password','autocomplete="off"');
    return `<small>${localized(CAPSULE_CLOCK_DISCLAIMER)}</small> <form data-road-form="F03" class="space-stack" autocomplete="off">
        <label>${t('الرسالة','Message')}<textarea class="inp" name="message" maxlength="8000" required spellcheck="false"></textarea></label> ${field(t('موعد الفتح','Unlock at'),'openAt','datetime-local')}${password}
        <small>${t('احفظي عبارة المرور. لا يمكن استعادة الرسالة بدونها.','Keep your passphrase safe. Without it, the message cannot be recovered.')}</small> <button class="btn sm">${t('تشفير وإغلاق','Seal')}</button><output></output>
      </form> ${_bdCtx.S.roadmapState.capsules.map((c, i) => ` <form class="module-card space-stack" data-capsule="${i}" autocomplete="off"> <b>${t('موعد الفتح','Unlock at')} · ${esc(new Date(c.openAt).toLocaleString(L()))}</b> ${password}
          <label><input type="checkbox" name="early"> ${t('أؤكد الفتح قبل الموعد','I confirm early opening')}</label> <div class="actionrow"><button class="btn sm">${t('فتح','Unlock')}</button>
            <button type="button" class="btn soft sm" data-delete-capsule>${t('حذف','Delete')}</button></div> <output dir="auto" style="white-space:pre-wrap;overflow-wrap:anywhere"></output> </form>`).join('')}`;
  } else if (id === 'F09') {
    const masked = _bdCtx.S.savingsMasked !== false;
    const totals = getSavingsSummary(_bdCtx.S.savingsWallets || [], { maskOverride: masked });
    fields = `<label>${t('العملة','Currency')}<select class="inp" name="currency">${currencyOptions()}</select></label> ${field(t('المبلغ','Amount'),'amount','text','inputmode="decimal"')}
      <select class="inp" name="kind" aria-label="${t('الحركة','Transaction')}">${spaceOptions({deposit:t('إيداع','Deposit'),withdrawal:t('سحب','Withdrawal')})}</select>
      ${spaceButton(masked ? t('إظهار الأرصدة','Reveal balances') : t('إخفاء الأرصدة','Mask balances'),'id="spMask"')}`;
    action = t('تسجيل الحركة','Record entry');
    status = totals.currencyCodes.map(c => `<b>${masked ? esc(c) + ' · ' : ''}${esc(totals.byCurrency[c].displayBalance)}</b>`).join(' ');
  } else return '';
  return `<form data-road-form="${id}" class="space-stack"><div class="space-fields">${fields}<button class="btn sm">${action}</button></div><output>${status}</output></form>`;
}

function bindRoadmap(page) {
  const t = spaceText;
  function capsuleError(result) {
    if (result.requiresConfirmation) return t('راجعي ساعة الجهاز أو أكدي الفتح المبكر.','Check the device clock or confirm early opening.');
    if (result.reason === 'wrong_passphrase_or_corrupted') return t('عبارة المرور خاطئة أو الكبسولة تالفة.','Incorrect passphrase or damaged capsule.');
    if (result.reason === 'crypto_unavailable') return t('التشفير غير متاح على هذا الجهاز.','Encryption is unavailable on this device.');
    return t('تعذرت العملية. راجعي البيانات وعبارة المرور.','Could not complete the request. Check the details and passphrase.');
  }
  async function storeCapsules(capsules) {
    const roadmapState = { ..._bdCtx.S.roadmapState, capsules };
    if (!await saveLocalStateDurable({ ..._bdCtx.S, roadmapState })) { toast(t('تعذر الحفظ على الجهاز.','Could not save on this device.')); return; }
    _bdCtx.S.roadmapState = roadmapState;
    renderSpace();
  }
  $$('[data-capsule]', page).forEach(form => {
    const capsule = _bdCtx.S.roadmapState.capsules[Number(form.dataset.capsule)];
    const out = form.querySelector('output');
    form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('button');
      if (button.disabled) return;
      button.disabled = true;
      out.textContent = '';
      const pending = openEncryptedCapsuleAsync(capsule, form.elements.passphrase.value, { earlyOpenConfirmed: form.elements.early.checked });
      form.reset();
      const result = await pending;
      button.disabled = false;
      if (form.isConnected && _bdCtx.S.roadmapState.capsules.includes(capsule)) { out.textContent = result.ok ? result.content : capsuleError(result); }
    };
    form.querySelector('[data-delete-capsule]').onclick = () => {
      if (window.confirm(t('حذف الكبسولة نهائيًا؟','Permanently delete this capsule?'))) { storeCapsules(_bdCtx.S.roadmapState.capsules.filter(c => c !== capsule)); }
    };
  });
  $('#spMask')?.addEventListener('click', () => { _bdCtx.S.savingsMasked = _bdCtx.S.savingsMasked === false; saveNow(); renderSpace(); });
  $$('[data-road-form]',page).forEach(form => form.onsubmit = async event => {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    const out = form.querySelector('output');
    try {
      switch (form.dataset.roadForm) {
        case 'F01':
          _bdCtx.S.examPlan = createExamPlan({ courseId: f.course, deadline: f.deadline, tz: tz(), startDate: tKey(),
            materials: [{ label: f.course, estimatedMinutes: Number(f.minutes) }] });
          break;
        case 'F02':
          _bdCtx.S.travelPlan = createTrip({ fromZone: tz(), toZone: f.zone.trim(), start: f.start, end: f.end });
          break;
        case 'F03': {
          const button = form.querySelector('button');
          if (button.disabled) return;
          button.disabled = true;
          try {
            const result = await createEncryptedCapsuleAsync({ message: f.message, openAt: f.openAt, zone: tz() }, f.passphrase);
            if (!form.isConnected) return;
            if (!result.ok) out.textContent = capsuleError(result); else storeCapsules([..._bdCtx.S.roadmapState.capsules, result.capsule]);
          } finally { button.disabled = false; form.elements.passphrase.value = ''; }
          return;
        }
        case 'F09': {
          const wallets = _bdCtx.S.savingsWallets || [];
          const wallet = wallets.find(w => w.currency === f.currency) || createWallet({ currency: f.currency });
          const result = addSavingsEntry(wallet, { id: uid(), kind: f.kind, currency: f.currency, minorUnits: toMinorUnits(f.amount, f.currency), date: tKey() });
          if (!result.applied) throw new Error();
          _bdCtx.S.savingsWallets = [...wallets.filter(w => w !== wallet), result.wallet];
          break;
        }
      }
      saveNow(); renderSpace();
      toast(t('تم الحفظ','Saved'));
    } catch { out.textContent = t('راجعي القيم والتواريخ المدخلة.','Check the entered values and dates.'); }
  });
  $('#spRmYearBtn')?.addEventListener('click', () => {
    const year = Number(tKey().slice(0,4));
    const logs = Object.entries(_bdCtx.S.days || {}).flatMap(([date, day]) => (day.goals || []).filter(g => g.done)
      .map((g,i) => ({ date, eventId: `goal-${date}-${g.id || i}`, section: g.cat })));
    const dates = new Set((_bdCtx.S.habitEvents || []).map(e => e.dueDate).filter(d => d?.startsWith(year+'-')));
    for (const date of dates) {
      const projection = projectDayOccurrences(_bdCtx.S.habitRules, _bdCtx.S.habitEvents, _bdCtx.S.habitTombstones || [], date, tz(),
        { restDays: _bdCtx.S.restDays || [], weekStart: _bdCtx.S.settings?.weekStart ?? 6 });
      for (const o of projection.occurrences) if (o.done) logs.push({ date, eventId: o.id, section: o.cat });
    }
    const review = runRoadmapModule('F05', () => buildYearReview(year, logs, _bdCtx.S.restDays || [], { timeZone: tz() }));
    const rev = review.value;
    $('#spRmOut').innerHTML = review.ok ? `<article class="module-card"><b>${year} · ${t('إنجازات فريدة','Unique completions')} ${rev.uniqueCompletions}</b>
      <span>${t('أيام الراحة','Rest days')} ${rev.coverage.restDays} · ${t('أيام غير معروفة','Unknown days')} ${rev.coverage.unknownDays}</span>
      <small>${t('تُستبعد الأقسام الحساسة من المشاركة','Sensitive sections excluded from sharing')} (${rev.hiddenSections.length})</small></article>` : localized(review.message);
  });
  $('#spRmRoutineBtn')?.addEventListener('click', () => {
    const tpl = STARTER_ROUTINE_TEMPLATES[0];
    const imp = importRoutineTemplate(tpl);
    if (!imp.ok) return toast(t('تعذر الاستيراد','Import failed'));
    const rules = imp.privateCopy.steps.map(step => ({
      id: `hr_${uid()}`, title: step.label[L()], t: step.label[L()], cat: 'general', kind: 'check',
      target: 1, unit: '', startDate: tKey(), weekStart: _bdCtx.S.settings?.weekStart ?? 6, rev: 1,
      recurrence: { type: 'daily' }, routineId: imp.privateCopy.copyId
    }));
    _bdCtx.S.habitRules = [...(_bdCtx.S.habitRules || []), ...rules];
    saveNow();
    $('#spRmOut').textContent = t('تمت الإضافة إلى عاداتي','Added to My Habits') + ' · ' + rules.length;
    toast($('#spRmOut').textContent);
  });
}

function howGuide(tab) {
  const ar = L() === 'ar';
  const steps = {
    today: ar ? ['حددي طاقتك', 'أضيفي هدفًا', 'علّميه عند الإنجاز'] : ['Set your energy', 'Add a goal', 'Tick it off'],
    habits: ar ? ['اختاري عادة', 'حددي أيامها', 'سجّلي تقدّمك'] : ['Pick a habit', 'Choose days', 'Log progress'],
    space: ar ? ['ابحثي عن أداة', 'افتحيها', 'ارجعي لكل الأقسام'] : ['Search tools', 'Open one', 'Return to All modules']
  }[tab];
  const paths = ['M10 6a5 5 0 1 0 .01 0M14 15l5 5', 'M6 12h12M12 6v12', 'M5 12l5 5L19 7'];
  return `<details class="how-pill" lang="${L()}"><summary>${esc(tr('howGuide'))}</summary><ol>${steps.map((step,i) =>
    `<li><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="${['#D8C1E8','#FCECEC','#B8C49A'][i]}"/><path d="${paths[i]}" fill="none" stroke="#6B4A55" stroke-width="2" stroke-linecap="round"/></svg>${step}</li>`).join('')}</ol></details>`;
}

function recentTools() {
  try { const ids = JSON.parse(localStorage.getItem('bloomday.space.recent')); return Array.isArray(ids) ? ids.slice(0, 2) : []; } catch { return []; }
}

function roadmapPanel(isAr) {
      return safeModule('Roadmap Modules', () => {
        if (!_bdCtx.S.roadmapState) _bdCtx.S.roadmapState = createRoadmapState();
        const switches = _bdCtx.S.roadmapState.enabledModules || {};
        const pinned = Array.isArray(_bdCtx.S.roadmapState.pinnedToToday) ? _bdCtx.S.roadmapState.pinnedToToday : [];
        return `<div class="space-panel"> <div class="space-panel-h"><h3>${esc(isAr ? 'الوحدات الإضافية' : 'Roadmap Modules')}</h3></div> <div style="display:grid;gap:8px">${ROADMAP_MODULE_CATALOG.map(m => {
            const en = isModuleEnabled(m.id, switches); const pin = pinned.includes(m.id); return `<div class="module-card"> <div class="space-panel-h"> <b>${localized(m.title)}</b> <div class="actionrow">
                  <button type="button" class="btn soft sm" data-rm-pin="${esc(m.id)}">${esc(pin ? (isAr ? 'مثبّتة ✓' : 'Pinned ✓') : (isAr ? 'تثبيت باليوم' : 'Pin'))}</button>
                  <button type="button" class="sw" role="switch" data-rm-sw="${esc(m.id)}" aria-label="${esc(m.id)}" aria-checked="${en}"></button> </div> </div> <span class="tiny muted">${localized(m.summary)}</span>
              ${en ? roadmapForm(m.id) : ''} </div>`; }).join('')}</div> <div class="actionrow" style="margin-top:8px"> ${isModuleEnabled('F05', switches) ? spaceButton(spaceText('ملخص السنة','Year Review'),'id="spRmYearBtn"') : ''}
            ${isModuleEnabled('F10', switches) ? spaceButton(spaceText('استيراد روتين جاهز','Import Starter Routine'),'id="spRmRoutineBtn"') : ''} </div> <div id="spRmOut" class="tiny muted"></div> </div>`;
      });
}
function bindRoadmapTools(page) {
    $$('[data-rm-sw]', page).forEach(sw => {
      sw.onclick = () => {
        const id = sw.dataset.rmSw;
        const cur = isModuleEnabled(id, _bdCtx.S.roadmapState?.enabledModules);
        _bdCtx.S.roadmapState = setModuleKillSwitch(_bdCtx.S.roadmapState, id, !cur);
        saveNow(); renderSpace();
      };
    });
    $$('[data-rm-pin]', page).forEach(b => {
      b.onclick = () => {
        const id = b.dataset.rmPin;
        const pinned = Array.isArray(_bdCtx.S.roadmapState?.pinnedToToday) && _bdCtx.S.roadmapState.pinnedToToday.includes(id);
        _bdCtx.S.roadmapState = pinModuleToToday(_bdCtx.S.roadmapState, id, !pinned);
        saveNow(); renderSpace();
        if (ui.tab === 'today') renderPinnedModulesCard();
      };
    });
    bindRoadmap(page);
}

  return { roadmapForm, bindRoadmap, howGuide, recentTools, roadmapPanel, bindRoadmapTools };
}
