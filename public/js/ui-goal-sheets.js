import { LIB, norm, parseGoal, targetText, addDays, fmtDate, fmtDateShort } from './i18n.js';
import { downloadAppointmentICS } from './wellness.js';
import { renderUnifiedComposerHtml, mountUnifiedComposer } from './ui-unified-composer.js';
import { formatDurationArEn, formatRemainingTargetArEn } from './goal-timer-guard.js';

const EXTRA_SUGGESTIONS = {
  ar: {
    'دراسة': ['مذاكرة ساعتين بتركيز', 'جلسة مراجعة 90 دقيقة', 'حل 15 مسألة تدريبية', 'مذاكرة لغة أجنبية 30 دقيقة', 'قراءة ملخص محاضرة'],
    'قراءة': ['قراءة 30 صفحة', 'قراءة كتاب صوتي 40 دقيقة', 'تدوين 3 أفكار من الكتاب'],
    'صحة': ['شرب 2 لتر ماء', 'مشي 45 دقيقة', 'تمارين إطالة 15 دقيقة', 'تحضير فطور صحي', 'فحص الفيتامينات اليومية'],
    'عناية': ['ماسكات عناية 20 دقيقة', 'كتابة 5 أشياء ممتنة لها', 'جلسة هدوء بدون هاتف 30 دقيقة', 'شرب شاي أعشاب مساءً'],
    'بيت': ['ترتيب الخزانة 25 دقيقة', 'تنظيف المطبخ 20 دقيقة', 'إعداد قائمة تسوق الأسبوع'],
    'عمل': ['عمل عميق 2 ساعة', 'تنظيف البريد الإلكتروني 15 دقيقة', 'مراجعة خطة الأسبوع 20 دقيقة'],
    'علاقات': ['اتصال هاتفي مع العائلة', 'كتابة رسالة تقدير لصديقة', 'زيارة أو جلسة عائلية'],
    'إبداع': ['رسم حر 45 دقيقة', 'كتابة صفحة إبداعية', 'تصوير 3 لقطات جميلة', 'تعلم مهارة جديدة ساعة'],
    'مال وراحة': ['تحديث ميزانية الشهر', 'ادخار مبلغ يومي صغير', 'نوم 8 ساعات كاملة', 'استراحة بدون شاشات 45 دقيقة']
  },
  en: {
    Study: ['Deep study 2 hours', '90-min exam review', 'Solve 15 practice problems', 'Language practice 30 min', 'Summarize lecture slides'],
    Reading: ['Read 30 pages', 'Audiobook 40 minutes', 'Write 3 takeaways from a book'],
    Health: ['Drink 2 liters of water', '45-minute brisk walk', '15-min morning stretch', 'Prepare a balanced breakfast', 'Take daily vitamins'],
    'Self-care': ['20-min skincare mask', 'Write 5 gratitudes', '30-min phone-free calm break', 'Evening herbal tea ritual'],
    Home: ['Closet tidy 25 minutes', 'Kitchen reset 20 minutes', 'Weekly grocery checklist'],
    Work: ['2-hour deep work block', 'Inbox zero 15 minutes', 'Weekly plan review 20 min'],
    Relationships: ['Call family', 'Write a thank-you note', 'Unplugged family tea time'],
    Creativity: ['Free sketching 45 min', 'Write one creative page', 'Capture 3 pretty photos', 'Learn a new skill 1 hour'],
    'Money & Rest': ['Update monthly budget', 'Small daily savings transfer', 'Full 8 hours of sleep', '45-min screen-free rest']
  }
};

function mergeLib(lang) {
  const base = LIB[lang] || LIB.ar;
  const extra = EXTRA_SUGGESTIONS[lang] || EXTRA_SUGGESTIONS.ar;
  const out = {};
  for (const grp of new Set([...Object.keys(base), ...Object.keys(extra)])) {
    const seen = new Set();
    const list = [];
    for (const s of [...(base[grp] || []), ...(extra[grp] || [])]) {
      const key = norm(s);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(s);
    }
    out[grp] = list;
  }
  return out;
}

export function createGoalSheetsController(_appCtx) {
  const { getDay, newGoalFrom, uid, tKey, save, renderRing, renderGoals, renderSuggestions, renderMsg,
    renderFinish, renderHero, renderEnergy, setSheetBody, daySheetHTML, $, goalListHTML, ui, renderTab,
    dayStats, showerFx, toast, L, checkBadges, ico, esc, tr, catIcon, catName, titleKey, openSheet, $$,
    closeSheet, sparkFx, markDone, getAppointments, upsertAppointment, saveNow, removeAppointment, clamp,
  } = _appCtx;

/* ============ Goal CRUD ============ */
function findGoal(k, id) { const d = _appCtx.S.days[k]; return d ? (d.goals || []).find(g => g.id === id) : null; }
function addGoalTo(k, parsed, rep = false) {
  const d = getDay(k, true);
  const g = newGoalFrom({ ...parsed, rep }, false);
  if (parsed?.ruleId) g.ruleId = parsed.ruleId;
  if (rep) { const r = { ...parsed, id: uid() }; _appCtx.S.repeats.push(r); g.rid = r.id; g.rep = true; }
  d.goals.push(g);
  if (!_appCtx.S.created) _appCtx.S.created = tKey();
  return g;
}
function removeGoal(k, id) {
  const d = _appCtx.S.days[k]; if (!d) return null;
  const i = d.goals.findIndex(g => g.id === id); if (i < 0) return null;
  const [g] = d.goals.splice(i, 1);
  if (!_appCtx.S.deletedGoalIds.includes(id)) _appCtx.S.deletedGoalIds.push(id);
  return { g, i };
}
function afterChange(k, opts = {}) {
  save();
  if (k === tKey()) { renderRing(); renderGoals(); renderSuggestions(); renderMsg(); renderFinish(); renderHero(); renderEnergy(); }
  if (_appCtx.sheetState?.type === 'day' && _appCtx.sheetState.k === k) setSheetBody(daySheetHTML(k));
  if (_appCtx.sheetState?.type === 'review' && _appCtx.sheetState.k === k) { const el = $('#revGoals'); if (el) el.innerHTML = goalListHTML(k, false, false); }
  if (ui.tab !== 'today') renderTab(ui.tab);
  const st = dayStats(_appCtx.S.days[k]);
  if (k === tKey() && st.n > 0 && st.done === st.n && !opts.silent && ui.celebrated !== k) {
    ui.celebrated = k; showerFx();
    toast(L() === 'ar' ? 'أنهيتِ كل أهداف اليوم! 🎉' : 'You finished every goal today! 🎉');
  }
  if (st.done < st.n && ui.celebrated === k) ui.celebrated = null;
  checkBadges();
}

/* ============ Add / Edit Goal Sheets ============ */
function parseHTML(list) {
  if (!list.length) return `<div class="parse empty-p">${ico('s-bulb')}<span>${esc(tr('parseHint'))}</span></div>`;
  return list.slice(0, 4).map((g, idx) => {
    const cands = Array.isArray(g.candidates) && g.candidates.length > 1 ? g.candidates : [];
    return `<div class="parse" style="margin-bottom:8px">${catIcon(g.cat)}<div style="min-width:0;flex:1"><b>${esc(g.t)}</b><div class="tiny muted">${esc([catName(g.cat), targetText(g, L()), g.time ? timeLabel(g.time, L()) : ''].filter(Boolean).join(' · '))}</div>${g.needsConfirmation && cands.length ? `<div class="actionrow" style="margin-top:6px"><span class="tiny muted">${esc(L() === 'ar' ? 'تأكيد الرقم:' : 'Confirm number:')}</span>${cands.map(c => `<button type="button" class="tab" data-cand-idx="${idx}" data-cand-val="${esc(c)}" aria-pressed="${Number(g.target) === Number(c)}">${esc(c)}</button>`).join('')}</div>` : ''}</div></div>`;
  }).join('');
}
function openAddSheet(k) {
  const libObj = mergeLib(L()), groups = Object.keys(libObj);
  const have = new Set((getDay(k, true).goals || []).map(titleKey));
  const isAr = L() === 'ar';
  const chipsHTML = sel => (sel === '__all__' ? Object.values(libObj).flat() : (libObj[sel] || [])).map(s => {
    const g = parseGoal(s, L()), used = have.has(norm(g.t));
    return `<button type="button" class="qchip" data-add-chip="${esc(s)}" aria-pressed="false">${catIcon(g.cat)}${esc(s)}${used ? ' ✓' : ''}</button>`;
  }).join('');
  openSheet(` <h2>${esc(k === tKey() ? tr('newGoal') : fmtDateShort(k, L()))}</h2> <p class="muted tiny">${esc(tr('addGoalSheet'))}</p>
    <div id="goalComposerMount"></div>
    <h3 style="margin:18px 0 6px;font-size:1.02rem">${esc(tr('readyTitle'))}</h3>
    <p class="tiny muted" style="margin:0 0 8px">${esc(isAr ? 'اضغطي على أي اقتراح لتعبئة النموذج بالأعلى وتعديله قبل الإضافة.' : 'Tap any suggestion to pre-fill the form above and customize before adding.')}</p>
    <div class="tabs" id="libTabs">${[['__all__', tr('all')], ...groups.map(gn => [gn, gn])].map(([v, label]) => `<button type="button" class="tab" aria-pressed="${ui.addSel === v}" data-lib-tab="${esc(v)}">${esc(label)}</button>`).join('')}</div>
    <div class="chipgrid" id="libChips">${chipsHTML(ui.addSel)}</div>
    <div style="margin-top:16px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div> `, { type: 'add', k });
  const composerMount = $('#goalComposerMount');
  composerMount.innerHTML = renderUnifiedComposerHtml({
    idPrefix: 'ag',
    lang: L(),
    defaultFreq: 'today',
    showTodayOnly: true,
    esc,
    catIcon,
    titleInputId: 'goalIn',
    submitBtnId: 'addBtn',
    submitLabel: tr('add'),
    placeholder: tr('addGoalPh')
  });
  const composer = mountUnifiedComposer(composerMount, {
    idPrefix: 'ag',
    lang: L(),
    defaultFreq: 'today',
    tk: k,
    esc,
    catIcon,
    titleInputId: 'goalIn',
    submitBtnId: 'addBtn',
    onSubmit: payload => {
      const recType = payload.recurrence?.type || 'once';
      const isDaily = recType === 'daily';
      const isWeekdays = recType === 'weekdays' && Array.isArray(payload.recurrence?.days);
      const todayDow = new Date(`${k}T12:00:00Z`).getUTCDay();
      const dueToday = !isWeekdays || payload.recurrence.days.includes(todayDow);
      let created = null;
      if (recType !== 'once' && recType !== 'daily') {
        const ws = _appCtx.S.settings?.weekStart ?? 6;
        const ruleList = Array.isArray(_appCtx.S.habitRules) ? _appCtx.S.habitRules : (_appCtx.S.habitRules = []);
        const lightVal = payload.target >= 1 ? Math.max(0.5, Math.round((payload.target / 2) * 10) / 10) : Math.max(0.1, Math.round((payload.target / 2) * 100) / 100);
        const rule = {
          id: `hr_${uid()}`,
          title: payload.title,
          t: payload.title,
          cat: payload.cat || 'general',
          kind: payload.kind || 'check',
          target: payload.target,
          unit: payload.unit || '',
          time: payload.time || null,
          timerMode: payload.kind === 'time' ? (payload.timerMode || 'flexible') : undefined,
          startDate: dueToday ? addDays(k, 1) : k,
          weekStart: ws,
          rev: 1,
          recurrence: payload.recurrence,
          lightDayTarget: { target: lightVal, unit: payload.unit || '' }
        };
        ruleList.push(rule);
        if (dueToday) {
          created = addGoalTo(k, {
            ...payload,
            ruleId: rule.id,
            timerMode: payload.kind === 'time' ? (payload.timerMode || 'flexible') : undefined
          }, false);
          if (created) { created.rep = true; created.ruleId = rule.id; }
        }
      } else {
        created = addGoalTo(k, {
          ...payload,
          timerMode: payload.kind === 'time' ? (payload.timerMode || 'flexible') : undefined
        }, isDaily);
      }
      closeSheet();
      afterChange(k, { silent: true });
      toast(isAr
        ? (recType === 'once' ? 'أُضيف الهدف بنجاح ♡' : (dueToday ? 'أُضيف الهدف وتكرّر حسب الجدول ♡' : 'تمت جدولة الهدف للأيام المحددة ♡'))
        : (recType === 'once' ? 'Goal added ♡' : (dueToday ? 'Goal added & scheduled ♡' : 'Goal scheduled for selected days ♡')));
    }
  });
  $('#libTabs').onclick = e => {
    const b = e.target.closest('[data-lib-tab]'); if (!b) return;
    ui.addSel = b.dataset.libTab;
    $$('#libTabs .tab').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#libChips').innerHTML = chipsHTML(ui.addSel);
  };
  $('#libChips').onclick = e => {
    const b = e.target.closest('[data-add-chip]'); if (!b) return;
    const raw = b.dataset.addChip;
    const parsed = parseGoal(raw, L()) || { t: raw, cat: 'general', kind: 'check', target: 1, unit: '', time: null };
    $$('#libChips [data-add-chip]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    composer.prefill({
      title: parsed.t || raw,
      cat: parsed.cat,
      kind: parsed.kind,
      target: parsed.target,
      unit: parsed.unit,
      time: parsed.time,
      freq: 'today'
    });
    sparkFx(b);
    toast(isAr ? 'تمت تعبئة النموذج — عدّليه ثم اضغطي إضافة ♡' : 'Pre-filled above — edit then tap Add ♡');
  };
}

function openGoalMenu(k, id) {
  const g = findGoal(k, id); if (!g) return;
  const isAr = L() === 'ar';
  const tH = g.kind === 'time' ? Math.floor((g.target || 0) / 60) : 0;
  const tM = g.kind === 'time' ? Math.round((g.target || 0) - tH * 60) : 0;
  const cH = g.kind === 'time' ? Math.floor((g.count || 0) / 60) : 0;
  const cM = g.kind === 'time' ? Math.round((g.count || 0) - cH * 60) : 0;
  const remInfo = g.kind !== 'check' ? formatRemainingTargetArEn(g, g.count || 0, L()) : null;
  openSheet(` <h2>${esc(g.t)}</h2> <p class="muted tiny">${esc([catName(g.cat), targetText(g, L())].filter(Boolean).join(' · '))}</p>
    <div class="field"><label for="gName">${esc(tr('goalName'))}</label><input id="gName" class="inp" value="${esc(g.t)}" maxlength="80"></div>
    ${g.kind === 'time' ? `
      <input id="gTarget" type="hidden" value="${esc(g.target || 30)}">
      <div class="tiny muted" style="margin-bottom:4px"><b>${esc(tr('goalTarget'))}</b> (${esc(isAr ? 'حتى 24 ساعة' : 'up to 24h')})</div>
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px">
        <div class="field" style="margin:0"><label for="gTargetH">${esc(isAr ? 'الساعات (0–24)' : 'Hours (0–24)')}</label><input id="gTargetH" class="inp num" type="number" min="0" max="24" step="1" value="${esc(tH)}"></div>
        <div class="field" style="margin:0"><label for="gTargetM">${esc(isAr ? 'الدقائق (0–59)' : 'Minutes (0–59)')}</label><input id="gTargetM" class="inp num" type="number" min="0" max="59" step="1" value="${esc(tM)}"></div>
      </div>
      <div class="tiny muted" style="margin-bottom:4px"><b>${esc(tr('goalDoneSoFar'))}</b></div>
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:8px">
        <div class="field" style="margin:0"><label for="gCountH">${esc(isAr ? 'ساعات منجزة' : 'Done hours')}</label><input id="gCountH" class="inp num" type="number" min="0" max="24" step="1" value="${esc(cH)}"></div>
        <div class="field" style="margin:0"><label for="gCountM">${esc(isAr ? 'دقائق منجزة' : 'Done minutes')}</label><input id="gCountM" class="inp num" type="number" min="0" max="59" step="1" value="${esc(cM)}"></div>
      </div>
      ${remInfo && !g.done && remInfo.remaining > 0 ? `<p class="tiny" style="margin:0 0 10px;color:var(--primary-strong,var(--ink))">${esc(remInfo.message)}</p>` : ''}` : ''}
    ${g.kind === 'count' ? `
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field" style="margin:0"><label for="gTarget">${esc(tr('goalTarget'))}</label><input id="gTarget" class="inp num" type="number" step="any" min="0.1" max="99999" value="${esc(g.target)}"></div>
        <div class="field" style="margin:0"><label for="gCount">${esc(tr('goalDoneSoFar'))}</label><input id="gCount" class="inp num" type="number" step="any" min="0" max="99999" value="${esc(g.count || 0)}"></div>
      </div>
      ${remInfo && !g.done && remInfo.remaining > 0 ? `<p class="tiny" style="margin:6px 0 10px;color:var(--primary-strong,var(--ink))">${esc(remInfo.message)}</p>` : ''}` : ''}
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"> <div class="field" style="margin:0"><label for="gTime">${esc(isAr ? 'الفترة' : 'Time of day')}</label> <select id="gTime" class="inp">
          <option value="" ${!g.time ? 'selected' : ''}>${esc(tr('groupAnytime'))}</option> <option value="morning" ${g.time === 'morning' ? 'selected' : ''}>${esc(tr('groupMorning'))}</option>
          <option value="noon" ${g.time === 'noon' ? 'selected' : ''}>${esc(tr('groupNoon'))}</option> <option value="evening" ${g.time === 'evening' ? 'selected' : ''}>${esc(tr('groupEvening'))}</option> </select> </div>
      <div class="field" style="margin:0"><label for="gAtTime">${esc(tr('apptStart'))}</label> <input id="gAtTime" type="time" class="inp num" value="${esc(g.atTime || '')}"> </div> </div>
    <div class="field"><label for="gNote">${esc(tr('goalNote'))}</label><input id="gNote" class="inp" value="${esc(g.note || '')}" maxlength="140"></div>
    <div class="toggle" style="margin-bottom:12px"><span id="gRepLbl">${esc(tr('repeatDaily'))}<br><small class="tiny muted">${esc(isAr ? 'يؤثر على الأيام القادمة' : 'Updates future scheduled days')}</small></span><button type="button" class="sw" role="switch" aria-checked="${Boolean(g.rep)}" aria-labelledby="gRepLbl" id="gRep"></button></div>
    <div class="actionrow"><button type="button" class="btn" id="gSave">${esc(tr('save'))}</button><button type="button" class="btn soft" id="gFocus">${ico('s-focus')}${esc(tr('focusStart'))}</button><button type="button" class="btn soft" id="gTomorrow">${ico('s-next')}${esc(tr('goalPushTomorrow'))}</button></div>
    <div class="actionrow" style="margin-top:10px"><button type="button" class="btn danger sm" id="gDel">${ico('s-trash')}${esc(tr('goalDelete'))}</button></div> `, { type: 'goal', k, id });
  const rep = $('#gRep');
  const syncTimeHidden = () => {
    const rawH = Math.max(0, Math.floor(parseFloat($('#gTargetH')?.value || '0') || 0));
    const rawM = Math.max(0, Math.floor(parseFloat($('#gTargetM')?.value || '0') || 0));
    const total = Math.min(1440, rawH * 60 + rawM);
    const hid = $('#gTarget');
    if (hid) hid.value = String(total);
  };
  $('#gTargetH')?.addEventListener('input', syncTimeHidden);
  $('#gTargetM')?.addEventListener('input', syncTimeHidden);
  rep.onclick = () => rep.setAttribute('aria-checked', rep.getAttribute('aria-checked') !== 'true');
  $('#gFocus').onclick = () => openFocusSheet(k, id);
  const showGoalErr = (msg) => {
    let errEl = $('#gSaveErr');
    if (!errEl) {
      errEl = document.createElement('p');
      errEl.id = 'gSaveErr';
      errEl.setAttribute('role', 'alert');
      errEl.className = 'tiny';
      errEl.style.cssText = 'color:#b33b4b;font-weight:700;margin:6px 0';
      $('#gSave')?.parentElement?.before(errEl);
    }
    errEl.textContent = msg;
  };
  $('#gSave').onclick = () => {
    const prevT = g.t, prevTarget = g.target, prevUnit = g.unit, prevCount = g.count, prevDone = g.done;
    const rawName = $('#gName').value.trim();
    if (g.kind === 'time') {
      const thRaw = parseFloat($('#gTargetH')?.value || '0');
      const tmRaw = parseFloat($('#gTargetM')?.value || '0');
      const chRaw = parseFloat($('#gCountH')?.value || '0');
      const cmRaw = parseFloat($('#gCountM')?.value || '0');
      const totalTarget = (Number.isFinite(thRaw) ? thRaw : 0) * 60 + (Number.isFinite(tmRaw) ? tmRaw : 0);
      const totalCount = (Number.isFinite(chRaw) ? chRaw : 0) * 60 + (Number.isFinite(cmRaw) ? cmRaw : 0);
      if (thRaw < 0 || tmRaw < 0 || totalTarget <= 0 || totalTarget > 1440) {
        showGoalErr(isAr ? 'أدخلي مدة صالحة بين 1 دقيقة و24 ساعة.' : 'Enter a valid duration between 1 min and 24 hours.');
        return;
      }
      if (chRaw < 0 || cmRaw < 0 || totalCount < 0) {
        showGoalErr(isAr ? 'الوقت المنجز لا يمكن أن يكون سالبًا.' : 'Completed time cannot be negative.');
        return;
      }
      const normTotal = Math.round(totalTarget);
      if ($('#gTargetH')) $('#gTargetH').value = String(Math.floor(normTotal / 60));
      if ($('#gTargetM')) $('#gTargetM').value = String(normTotal % 60);
      g.target = normTotal;
      g.count = Math.round(Math.min(1440, totalCount) * 100) / 100;
      if (g.count >= g.target) markDone(g, true); else if (g.done) { g.done = false; g.doneAt = null; }
    } else if (g.kind === 'count') {
      const rawTg = parseFloat($('#gTarget')?.value || '');
      if (!Number.isFinite(rawTg) || rawTg <= 0 || rawTg > 99999) {
        showGoalErr(isAr ? 'أدخلي هدفًا أكبر من صفر.' : 'Enter a target greater than 0.');
        return;
      }
      const rawC = parseFloat($('#gCount')?.value || '0');
      if (!Number.isFinite(rawC) || rawC < 0 || rawC > 99999) {
        showGoalErr(isAr ? 'أدخلي تقدمًا صالحًا (0 أو أكثر).' : 'Enter a valid progress (0 or higher).');
        return;
      }
      g.target = Math.round(rawTg * 100) / 100;
      g.count = Math.round(rawC * 100) / 100;
      if (g.count >= g.target) markDone(g, true); else if (g.done) { g.done = false; g.doneAt = null; }
    }
    if (rawName) g.t = rawName;
    g.time = $('#gTime').value || null;
    g.atTime = $('#gAtTime').value || null;
    g.note = $('#gNote').value.trim();
    const nowTsEdit = Date.now();
    const defChanged = g.t !== prevT || g.target !== prevTarget || g.unit !== prevUnit;
    const progChanged = g.count !== prevCount || g.done !== prevDone;
    if (defChanged) g.defUpdatedAt = nowTsEdit;
    if (progChanged) g.progressUpdatedAt = nowTsEdit;
    if (defChanged || progChanged) g.updatedAt = nowTsEdit;
    const wantRep = rep.getAttribute('aria-checked') === 'true';
    if (wantRep && !g.rep) { const r = { id: uid(), t: g.t, cat: g.cat, kind: g.kind, target: g.target, unit: g.unit, time: g.time }; _appCtx.S.repeats.push(r); g.rid = r.id; g.rep = true; }
    if (wantRep && g.rep) {
      if (Array.isArray(_appCtx.S.repeats)) {
        const repRule = _appCtx.S.repeats.find(r => r && (r.id === g.rid || (g.ruleId && r.id === g.ruleId)));
        if (repRule) { repRule.t = g.t; repRule.target = g.target; repRule.unit = g.unit; repRule.time = g.time; repRule.updatedAt = nowTsEdit; }
      }
      if (Array.isArray(_appCtx.S.habitRules)) {
        const targetId = g.ruleId || g.rid;
        const hRule = _appCtx.S.habitRules.find(r => r && targetId && r.id === targetId) ||
          (!targetId ? _appCtx.S.habitRules.find(r => r && norm(r.title || r.t || '') === norm(prevT || '')) : null);
        if (hRule) {
          if ('title' in hRule) hRule.title = g.t;
          if ('t' in hRule) hRule.t = g.t;
          hRule.target = g.target;
          hRule.unit = g.unit;
          hRule.updatedAt = nowTsEdit;
        }
      }
    }
    if (!wantRep && g.rep) {
      const nowTs = Date.now();
      const tombLog = Array.isArray(_appCtx.S.tombstoneLog) ? _appCtx.S.tombstoneLog : (_appCtx.S.tombstoneLog = []);
      let removedRepeat = false;
      if (g.rid) {
        const beforeRep = Array.isArray(_appCtx.S.repeats) ? _appCtx.S.repeats : [];
        const nextRep = beforeRep.filter(r => r.id !== g.rid);
        if (nextRep.length !== beforeRep.length) {
          removedRepeat = true;
          _appCtx.S.repeats = nextRep;
        }
        const delRep = Array.isArray(_appCtx.S.deletedRepeatIds) ? _appCtx.S.deletedRepeatIds : (_appCtx.S.deletedRepeatIds = []);
        if (!delRep.includes(g.rid)) delRep.push(g.rid);
        tombLog.push({ entity: 'repeat', id: g.rid, deletedAt: nowTs });
      }
      const rules = Array.isArray(_appCtx.S.habitRules) ? _appCtx.S.habitRules : [];
      const targetKey = g.ruleId || g.rid;
      let removedRules = [];
      if (targetKey) {
        removedRules = rules.filter(r => r && r.id === targetKey);
        if (removedRules.length) {
          _appCtx.S.habitRules = rules.filter(r => !r || r.id !== targetKey);
        }
      }
      if (!removedRules.length && !g.ruleId && !removedRepeat) {
        const titleNorm = norm(g.t);
        const titleMatches = rules.filter(r => r && norm(r.title || r.t || '') === titleNorm);
        if (titleMatches.length === 1) {
          removedRules = titleMatches;
          _appCtx.S.habitRules = rules.filter(r => !r || r.id !== titleMatches[0].id);
        }
      }
      if (removedRules.length) {
        const delRules = Array.isArray(_appCtx.S.deletedHabitRuleIds) ? _appCtx.S.deletedHabitRuleIds : (_appCtx.S.deletedHabitRuleIds = []);
        for (const rm of removedRules) {
          if (!delRules.includes(rm.id)) delRules.push(rm.id);
          tombLog.push({ entity: 'habit', id: rm.id, deletedAt: nowTs });
        }
      }
      g.rep = false;
      g.rid = null;
      g.ruleId = null;
    }
    closeSheet(); afterChange(k, { silent: true }); toast(tr('save'));
  };
  $('#gTomorrow').onclick = () => {
    const r = removeGoal(k, id); if (!r) return;
    const tomorrow = getDay(addDays(k, 1), true);
    const alreadyExists = _appCtx.hasTomorrowRepeat(tomorrow, r);
    if (!alreadyExists) {
      tomorrow.goals.push({ ...r.g, id: uid(), done: false, doneAt: null, doneH: null, count: 0, timer: null, at: Date.now(), updatedAt: Date.now() });
    }
    closeSheet(); afterChange(k, { silent: true });
    toast(alreadyExists
      ? (L() === 'ar' ? 'العادة موجودة غداً بالفعل — احتفظتُ بها دون تكرار ♡' : 'Already scheduled tomorrow — kept without duplicate ♡')
      : (L() === 'ar' ? 'نقلتُه إلى غد ♡' : 'Moved to tomorrow ♡'));
  };
  $('#gDel').onclick = () => {
    const r = removeGoal(k, id); if (!r) return;
    closeSheet(); afterChange(k, { silent: true });
    toast(tr('goalDeleted'), tr('undo'), () => {
      _appCtx.S.deletedGoalIds = _appCtx.S.deletedGoalIds.filter(x => x !== r.g.id);
      const d = getDay(k, true); d.goals.splice(Math.min(r.i, d.goals.length), 0, r.g);
      afterChange(k, { silent: true });
    });
  };
}

/* ============ Appointments & Focus Timer Modals ============ */
function openAppointmentSheet(k = tKey(), apptId = null) {
  const existing = apptId ? getAppointments(k).find(a => a.id === apptId) : null;
  const startVal = existing?.startTime || existing?.start || '10:00';
  const endVal = existing?.endTime || existing?.end || '11:00';
  openSheet(` <h2>${ico('s-appt')} ${esc(existing ? existing.title : tr('newAppt'))}</h2> <p class="muted tiny">${esc(fmtDate(k, L()))}</p>
    <div class="field"><label for="apTitle">${esc(tr('apptTitle'))}</label><input id="apTitle" class="inp" maxlength="100" value="${esc(existing?.title || '')}" placeholder="${esc(L() === 'ar' ? 'مثال: موعد دكتور أو مكالمة مهمة' : 'e.g. Dentist visit or team call')}"></div>
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field" style="margin:0"><label for="apStart">${esc(tr('apptStart'))}</label><input id="apStart" type="time" class="inp num" value="${esc(startVal)}"></div>
      <div class="field" style="margin:0"><label for="apEnd">${esc(tr('apptEnd'))}</label><input id="apEnd" type="time" class="inp num" value="${esc(endVal)}"></div> </div>
    <div class="two" style="display:grid;grid-template-columns:1.3fr .7fr;gap:10px;margin-top:10px">
      <div class="field" style="margin:0"><label for="apLoc">${esc(tr('apptLoc'))}</label><input id="apLoc" class="inp" maxlength="100" value="${esc(existing?.location || '')}"></div>
      <div class="field" style="margin:0"><label for="apRem">${esc(tr('apptRem'))}</label><input id="apRem" type="number" min="0" max="1440" class="inp num" value="${existing?.reminderMins ?? 30}"></div> </div>
    <div class="actionrow" style="margin-top:14px"> <button type="button" class="btn" id="apSave">${ico('s-check')}${esc(tr('save'))}</button>
      ${existing ? `<button type="button" class="btn soft" id="apIcs">${ico('s-cal')}${esc(tr('apptIcs'))}</button>` : ''} </div>
    ${existing ? `<div class="actionrow" style="margin-top:10px"><button type="button" class="btn danger sm" id="apDel">${ico('s-trash')}${esc(tr('goalDelete'))}</button></div>` : ''} `, { type: 'appt', k, apptId });
  $('#apSave').onclick = () => {
    const title = $('#apTitle').value.trim();
    if (!title) return;
    upsertAppointment(k, {
      id: existing?.id,
      title,
      startTime: $('#apStart').value || '10:00',
      endTime: $('#apEnd').value || '',
      location: $('#apLoc').value.trim(),
      reminderMins: Number($('#apRem').value || 0)
    });
    saveNow();
    closeSheet();
    ui.goalView = 'timeline';
    renderGoals();
    toast(tr('apptAdded'));
  };
  const icsBtn = $('#apIcs');
  if (icsBtn && existing) {
    icsBtn.onclick = () => { if (downloadAppointmentICS(existing, k, L())) { toast(L() === 'ar' ? 'تم تحميل ملف الموعد .ics ♡' : 'Downloaded appointment .ics ♡'); } };
  }
  const delBtn = $('#apDel');
  if (delBtn && existing) {
    delBtn.onclick = () => {
      const r = removeAppointment(k, existing.id);
      if (!r) return;
      saveNow();
      closeSheet();
      renderGoals();
      toast(tr('apptDeleted'), tr('undo'), () => {
        _appCtx.S.deletedApptIds = _appCtx.S.deletedApptIds.filter(x => x !== r.appt.id);
        const d = getDay(k, true);
        d.appointments = d.appointments || [];
        d.appointments.splice(Math.min(r.i, d.appointments.length), 0, r.appt);
        saveNow();
        renderGoals();
      });
    };
  }
}

function openFocusSheet(k, goalId) {
  const g = findGoal(k, goalId);
  if (!g) return;
  const isAr = L() === 'ar';
  let totalMin = g.kind === 'time' ? Math.max(1, Math.min(1440, Math.round(g.target || 25))) : 25;
  let totalSec = totalMin * 60;
  let remSec = totalSec;
  let running = false;
  let iv = null;
  const fmtClockRem = sec => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${String(h).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
  };
  const stopTimer = () => { running = false; if (iv) { clearInterval(iv); iv = null; } };
  const draw = () => {
    const pct = totalSec > 0 ? ((totalSec - remSec) / totalSec) * 100 : 0;
    const R = 82, C = 2 * Math.PI * R, off = C * (1 - clamp(pct, 0, 100) / 100);
    const durLabel = formatDurationArEn(totalMin, L());
    setSheetBody(` <h2>${ico('s-focus')} ${esc(tr('focusTitle'))}</h2> <p class="muted tiny">${esc(g.t)}</p> <div class="focus-wrap"> <div class="focus-ring"> <svg viewBox="0 0 190 190" aria-hidden="true">
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--track)" stroke-width="12"/>
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="url(#gRing)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/> </svg>
          <div class="focus-clock"><span id="focusClockTxt" class="num">${fmtClockRem(remSec)}</span><small class="num">${esc(durLabel)}</small></div> </div>
        <div class="focus-presets" style="flex-wrap:wrap;justify-content:center">
          ${[15, 25, 45, 60, 90, 120].map(m => `<button type="button" class="tab" data-f-min="${m}" aria-pressed="${totalMin === m}">${esc(m >= 60 ? formatDurationArEn(m, L()) : tr('focusMinutes', { m }))}</button>`).join('')}
        </div>
        <div class="btn-row-wrap" style="justify-content:center;align-items:center;gap:8px;margin-top:8px">
          <label class="tiny muted" for="focusCustomMin">${esc(isAr ? 'مدة مخصصة (1–1440 د):' : 'Custom (1–1440 min):')}</label>
          <input id="focusCustomMin" class="inp num" type="number" min="1" max="1440" step="1" value="${esc(totalMin)}" style="width:92px">
          <button type="button" class="btn soft sm" id="focusCustomSet">${esc(isAr ? 'تطبيق' : 'Set')}</button>
        </div>
        <div class="actionrow">
          <button type="button" class="btn" id="focusToggleBtn">${ico(running ? 's-pause' : 's-play')}${esc(running ? tr('focusPause') : (remSec < totalSec ? tr('focusResume') : tr('focusStart')))}</button>
          <button type="button" class="btn soft" id="focusDoneBtn">${ico('s-check')}${esc(tr('done'))}</button> </div> </div> `);
    $$('[data-f-min]').forEach(b => { b.onclick = () => { stopTimer(); totalMin = +b.dataset.fMin; totalSec = totalMin * 60; remSec = totalSec; draw(); }; });
    $('#focusCustomSet')?.addEventListener('click', () => {
      const custom = Math.round(parseFloat($('#focusCustomMin')?.value || '25') || 25);
      stopTimer();
      totalMin = Math.max(1, Math.min(1440, custom));
      totalSec = totalMin * 60;
      remSec = totalSec;
      draw();
    });
    $('#focusToggleBtn').onclick = () => {
      if (running) { stopTimer(); draw(); } else {
        running = true;
        if (remSec <= 0) remSec = totalSec;
        iv = setInterval(() => {
          remSec = Math.max(0, remSec - 1);
          if (remSec <= 0) { stopTimer(); markDone(g, true); afterChange(k); toast(tr('focusDone')); showerFx(); if (_appCtx.sheetState?.type === 'focus') draw(); return; }
          const txt = $('#focusClockTxt');
          if (txt) txt.textContent = fmtClockRem(remSec);
          const progCircle = $('#sheetBody .focus-ring svg circle:nth-child(2)');
          if (progCircle) {
            const p2 = ((totalSec - remSec) / totalSec) * 100;
            progCircle.setAttribute('stroke-dashoffset', (C * (1 - clamp(p2, 0, 100) / 100)).toFixed(1));
          }
        }, 1000);
        draw();
      }
    };
    $('#focusDoneBtn').onclick = () => { stopTimer(); markDone(g, true); closeSheet(); afterChange(k); toast(tr('focusDone')); };
  };
  openSheet('<div></div>', { type: 'focus', k, goalId });
  _appCtx.sheetCleanup = stopTimer;
  draw();
}

  return { findGoal, addGoalTo, removeGoal, afterChange, openAddSheet, openGoalMenu, openAppointmentSheet, openFocusSheet };
}
