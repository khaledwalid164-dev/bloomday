import { LIB, norm, splitInput, parseGoal, targetText, timeLabel, addDays, fmtDate, fmtDateShort } from './i18n.js';
import { downloadAppointmentICS } from './wellness.js';
import { parseSmartTask, parseQuickInput } from './quantity-parser.js';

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
  const libObj = LIB[L()], groups = Object.keys(libObj);
  const have = new Set((getDay(k, true).goals || []).map(titleKey));
  const chipsHTML = sel => (sel === '__all__' ? Object.values(libObj).flat() : (libObj[sel] || [])).map(s => {
    const g = parseGoal(s, L()), used = have.has(norm(g.t));
    return `<button type="button" class="qchip" data-add-chip="${esc(s)}" ${used ? 'disabled style="opacity:.55"' : ''}>${catIcon(g.cat)}${esc(s)}${used ? ' ✓' : ''}</button>`;
  }).join('');
  openSheet(` <h2>${esc(k === tKey() ? tr('newGoal') : fmtDateShort(k, L()))}</h2> <p class="muted tiny">${esc(tr('addGoalSheet'))}</p>
    <div class="field"><textarea id="goalIn" class="inp" rows="2" style="min-height:74px" placeholder="${esc(tr('addGoalPh'))}"></textarea></div> <div id="parsePrev">${parseHTML([])}</div>
    <div class="toggle" style="margin:10px 0"><span id="repSwLbl">${esc(tr('repeatDaily'))}</span><button type="button" class="sw" role="switch" aria-checked="false" aria-labelledby="repSwLbl" id="repSw"></button></div>
    <div class="field" id="timerModeWrap" style="margin:6px 0" hidden><label class="tiny muted" for="goalTimerMode">${esc(L()==='ar'?'أسلوب الأهداف الزمنية':'Timed goal mode')}</label><select id="goalTimerMode" class="inp" style="min-height:38px"><option value="flexible">${esc(L()==='ar'?'مرن (موزّع على اليوم)':'Flexible (spread across day)')}</option><option value="countdown">${esc(L()==='ar'?'عدّاد متصل (إيقاف/استئناف)':'Countdown timer (pause/resume)')}</option></select></div>
    <div class="actionrow"><button type="button" class="btn" id="addBtn" disabled>${ico('s-plus')}${esc(tr('add'))}</button></div> <h3 style="margin:16px 0 6px;font-size:1.02rem">${esc(tr('readyTitle'))}</h3>
    <div class="tabs" id="libTabs">${[['__all__', tr('all')], ...groups.map(gn => [gn, gn])].map(([v, label]) => `<button type="button" class="tab" aria-pressed="${ui.addSel === v}" data-lib-tab="${esc(v)}">${esc(label)}</button>`).join('')}</div>
    <div class="chipgrid" id="libChips">${chipsHTML(ui.addSel)}</div> <div style="margin-top:16px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div> `, { type: 'add', k });
  const inp = $('#goalIn'), prev = $('#parsePrev'), btn = $('#addBtn'), sw = $('#repSw');
  let cur = [];
  const bindCandClicks = () => {
    $$('[data-cand-idx]', prev).forEach(b => {
      b.onclick = () => {
        const idx = +b.dataset.candIdx;
        const val = Number(b.dataset.candVal);
        if (cur[idx] && Number.isFinite(val) && val > 0) {
          cur[idx] = { ...cur[idx], target: val, needsConfirmation: false };
          prev.innerHTML = parseHTML(cur);
          bindCandClicks();
        }
      };
    });
  };
  const upd = () => {
    const quick = parseQuickInput(inp.value, L());
    cur = (Array.isArray(quick?.tasks) && quick.tasks.length)
      ? quick.tasks
      : splitInput(inp.value).map(s => parseSmartTask(s, { lang: L() }) || parseGoal(s, L())).filter(Boolean);
    prev.innerHTML = parseHTML(cur);
    const tmWrap = $('#timerModeWrap'); if (tmWrap) tmWrap.hidden = !cur.some(g => g?.kind === 'time');
    bindCandClicks();
    btn.disabled = !cur.length;
  };
  inp.addEventListener('input', upd);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); btn.click(); } });
  sw.onclick = () => sw.setAttribute('aria-checked', sw.getAttribute('aria-checked') !== 'true');
  btn.onclick = () => {
    if (!cur.length) return;
    const rep = sw.getAttribute('aria-checked') === 'true';
    const tMode = $('#goalTimerMode')?.value === 'countdown' ? 'countdown' : 'flexible';
    cur.forEach(p => addGoalTo(k, p?.kind === 'time' ? { ...p, timerMode: tMode } : p, rep));
    closeSheet(); afterChange(k, { silent: true });
    toast(L() === 'ar' ? 'أُضيف الهدف بنجاح ♡' : 'Goal added ♡');
  };
  $('#libTabs').onclick = e => {
    const b = e.target.closest('[data-lib-tab]'); if (!b) return;
    ui.addSel = b.dataset.libTab;
    $$('#libTabs .tab').forEach(x => x.setAttribute('aria-pressed', x === b));
    $('#libChips').innerHTML = chipsHTML(ui.addSel);
  };
  $('#libChips').onclick = e => {
    const b = e.target.closest('[data-add-chip]'); if (!b || b.disabled) return;
    addGoalTo(k, parseGoal(b.dataset.addChip, L()), sw.getAttribute('aria-checked') === 'true');
    b.disabled = true; b.style.opacity = 0.55; b.append(' ✓');
    sparkFx(b); afterChange(k, { silent: true });
  };
}

function openGoalMenu(k, id) {
  const g = findGoal(k, id); if (!g) return;
  openSheet(` <h2>${esc(g.t)}</h2> <p class="muted tiny">${esc([catName(g.cat), targetText(g, L())].filter(Boolean).join(' · '))}</p>
    <div class="field"><label for="gName">${esc(tr('goalName'))}</label><input id="gName" class="inp" value="${esc(g.t)}" maxlength="80"></div> ${g.kind !== 'check' ? `
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="field" style="margin:0"><label for="gTarget">${esc(tr('goalTarget'))}</label>${_appCtx.goalTargetInput(g.target)}</div>
        <div class="field" style="margin:0"><label for="gCount">${esc(tr('goalDoneSoFar'))}</label><input id="gCount" class="inp num" type="number" step="any" min="0" max="999" value="${g.count || 0}"></div> </div>` : ''}
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px"> <div class="field" style="margin:0"><label for="gTime">${esc(L() === 'ar' ? 'الفترة' : 'Time of day')}</label> <select id="gTime" class="inp">
          <option value="" ${!g.time ? 'selected' : ''}>${esc(tr('groupAnytime'))}</option> <option value="morning" ${g.time === 'morning' ? 'selected' : ''}>${esc(tr('groupMorning'))}</option>
          <option value="noon" ${g.time === 'noon' ? 'selected' : ''}>${esc(tr('groupNoon'))}</option> <option value="evening" ${g.time === 'evening' ? 'selected' : ''}>${esc(tr('groupEvening'))}</option> </select> </div>
      <div class="field" style="margin:0"><label for="gAtTime">${esc(tr('apptStart'))}</label> <input id="gAtTime" type="time" class="inp num" value="${esc(g.atTime || '')}"> </div> </div>
    <div class="field"><label for="gNote">${esc(tr('goalNote'))}</label><input id="gNote" class="inp" value="${esc(g.note || '')}" maxlength="140"></div>
    <div class="toggle" style="margin-bottom:12px"><span id="gRepLbl">${esc(tr('repeatDaily'))}</span><button type="button" class="sw" role="switch" aria-checked="${Boolean(g.rep)}" aria-labelledby="gRepLbl" id="gRep"></button></div>
    <div class="actionrow"><button type="button" class="btn" id="gSave">${esc(tr('save'))}</button><button type="button" class="btn soft" id="gFocus">${ico('s-focus')}${esc(tr('focusStart'))}</button><button type="button" class="btn soft" id="gTomorrow">${ico('s-next')}${esc(tr('goalPushTomorrow'))}</button></div>
    <div class="actionrow" style="margin-top:10px"><button type="button" class="btn danger sm" id="gDel">${ico('s-trash')}${esc(tr('goalDelete'))}</button></div> `, { type: 'goal', k, id });
  const rep = $('#gRep');
  rep.onclick = () => rep.setAttribute('aria-checked', rep.getAttribute('aria-checked') !== 'true');
  $('#gFocus').onclick = () => openFocusSheet(k, id);
  $('#gSave').onclick = () => {
    const name = $('#gName').value.trim(); if (name) g.t = name;
    if (g.kind !== 'check') {
      const tg = _appCtx.readGoalTarget(); if (Number.isFinite(tg) && tg > 0) g.target = Math.round(tg * 100) / 100;
      const c = parseFloat($('#gCount').value); g.count = Number.isNaN(c) ? 0 : Math.max(0, Math.round(c * 100) / 100);
      if (g.count >= g.target) markDone(g, true); else if (g.done) { g.done = false; g.doneAt = null; }
    }
    g.time = $('#gTime').value || null;
    g.atTime = $('#gAtTime').value || null;
    g.note = $('#gNote').value.trim();
    g.updatedAt = Date.now();
    const wantRep = rep.getAttribute('aria-checked') === 'true';
    if (wantRep && !g.rep) { const r = { id: uid(), t: g.t, cat: g.cat, kind: g.kind, target: g.target, unit: g.unit, time: g.time }; _appCtx.S.repeats.push(r); g.rid = r.id; g.rep = true; }
    if (!wantRep && g.rep) { _appCtx.S.repeats = _appCtx.S.repeats.filter(r => r.id !== g.rid); g.rep = false; g.rid = null; }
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
  let totalMin = g.kind === 'time' ? Math.max(1, Math.min(180, Math.round(g.target || 25))) : 25;
  let totalSec = totalMin * 60;
  let remSec = totalSec;
  let running = false;
  let iv = null;
  const stopTimer = () => { running = false; if (iv) { clearInterval(iv); iv = null; } };
  const draw = () => {
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    const pct = totalSec > 0 ? ((totalSec - remSec) / totalSec) * 100 : 0;
    const R = 82, C = 2 * Math.PI * R, off = C * (1 - clamp(pct, 0, 100) / 100);
    setSheetBody(` <h2>${ico('s-focus')} ${esc(tr('focusTitle'))}</h2> <p class="muted tiny">${esc(g.t)}</p> <div class="focus-wrap"> <div class="focus-ring"> <svg viewBox="0 0 190 190" aria-hidden="true">
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="var(--track)" stroke-width="12"/>
            <circle cx="95" cy="95" r="${R}" fill="none" stroke="url(#gRing)" stroke-width="12" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/> </svg>
          <div class="focus-clock"><span id="focusClockTxt">${mm}:${ss}</span><small>${esc(tr('focusMinutes', { m: totalMin }))}</small></div> </div> <div class="focus-presets">
          ${[15, 25, 45].map(m => `<button type="button" class="tab" data-f-min="${m}" aria-pressed="${totalMin === m}">${esc(tr('focusMinutes', { m }))}</button>`).join('')} </div> <div class="actionrow">
          <button type="button" class="btn" id="focusToggleBtn">${ico(running ? 's-pause' : 's-play')}${esc(running ? tr('focusPause') : (remSec < totalSec ? tr('focusResume') : tr('focusStart')))}</button>
          <button type="button" class="btn soft" id="focusDoneBtn">${ico('s-check')}${esc(tr('done'))}</button> </div> </div> `);
    $$('[data-f-min]').forEach(b => { b.onclick = () => { stopTimer(); totalMin = +b.dataset.fMin; totalSec = totalMin * 60; remSec = totalSec; draw(); }; });
    $('#focusToggleBtn').onclick = () => {
      if (running) { stopTimer(); draw(); } else {
        running = true;
        if (remSec <= 0) remSec = totalSec;
        iv = setInterval(() => {
          remSec = Math.max(0, remSec - 1);
          if (remSec <= 0) { stopTimer(); markDone(g, true); afterChange(k); toast(tr('focusDone')); showerFx(); if (_appCtx.sheetState?.type === 'focus') draw(); return; }
          const txt = $('#focusClockTxt');
          if (txt) {
            const m2 = String(Math.floor(remSec / 60)).padStart(2, '0');
            const s2 = String(remSec % 60).padStart(2, '0');
            txt.textContent = `${m2}:${s2}`;
          }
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
