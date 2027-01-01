// Extracted from public/js/app.js (Wave 36 modularization): Staged Link, Delete Choice, Habit Scope, Habits & Weekly Views.
// Zero circular dependencies: never imports from ./app.js.
import { renderHabitsCatalogSection, bindHabitsCatalog } from './ui-habits-catalog.js';
import { renderUnifiedComposerHtml, mountUnifiedComposer } from './ui-unified-composer.js';
import { shouldPromptUniversalCompletion, buildUniversalCompletionModalHtml, bindUniversalCompletionModal, formatRemainingTargetArEn } from './goal-timer-guard.js';
import { t, parseGoal, K, parseK, addDays, dowOf, dowShortOrder, daysInMonth, fmtDateShort, DOW, MONTHS } from './i18n.js';
import { eraseLocalDevice, deleteAllDataEverywhere, queryDeleteReceipt, retryPendingDelete, resetAfterConfirmedDelete, stageDeviceLink, commitDeviceLink, cancelDeviceLink, getApiBase } from './sync-and-ai.js';
import { isNativeApp, reconcileOnLifecycleEvent } from './native-bridge.js';
import { isPeriodDay, isPredictedPeriodDay } from './wellness.js';
import { normalizeWeekStart, snoozeOccurrence, editHabitSeries, projectDayOccurrences, applyHabitEvent, undoSingleEvent, computeWeeklyProgress, computeStreaks, getLightDayTarget, mergeTombstones, roundQty, toFloat } from './habits-engine.js';

export function createHabitsAndModalsController(_bdCtx) {
  const { $, $$, esc, ico, uid, L, tr, tz, tKey, honestPct, catIcon, ui, defState, migrate, save, saveNow, dayStats, allKeys, applyStaticLang, toast, armBtn, openSheet, setSheetBody, closeSheet, openOnboard, weatherMoodInsight, cellStyle, howGuide, showTab, renderTab, applyTheme } = _bdCtx;

function openStagedLinkModal(candidateId, remoteState, { onDone, revision } = {}) {
  const staged = stageDeviceLink(candidateId, remoteState, _bdCtx.S);
  if (!staged.ok) { toast(staged.error || tr('setBadId')); return; }
  const isAr = L() === 'ar';
  const loc = staged.summary.local;
  const rem = staged.summary.remote;
  openSheet(` <h2>${ico('s-sync')} ${esc(isAr ? 'معاينة ربط الجهاز' : 'Preview Device Link')}</h2>
    <p class="muted tiny">${esc(isAr ? 'راجعي الفرق قبل دمج أو استبدال بيانات هذا الجهاز. لم يتم تغيير أي شيء بعد.' : 'Review the summary before replacing or merging this device. Nothing has changed yet.')}</p>
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0"> <div class="module-card"> <b>${esc(isAr ? 'هذا الجهاز (الحالي)' : 'This device (current)')}</b>
        <span class="tiny">${esc(loc.name || '—')} · ${esc(loc.city || '—')}</span> <span class="tiny muted">${loc.daysCount} ${esc(isAr ? 'أيام' : 'days')} · ${loc.goalsCount} ${esc(isAr ? 'أهداف' : 'goals')}</span> </div>
      <div class="module-card"> <b>${esc(isAr ? 'النسخة السحابية' : 'Cloud profile')}</b> <span class="tiny">${esc(rem.name || '—')} · ${esc(rem.city || '—')}</span>
        <span class="tiny muted">${rem.daysCount} ${esc(isAr ? 'أيام' : 'days')} · ${rem.goalsCount} ${esc(isAr ? 'أهداف' : 'goals')}</span> </div> </div> <div class="module-card" style="margin-bottom:12px">
      <span class="tiny">${esc(isAr ? `أهداف محلية فقط: ${staged.diff.onlyLocalGoalIds.length} · أهداف سحابية فقط: ${staged.diff.onlyRemoteGoalIds.length} · مشتركة: ${staged.diff.sharedGoalIds.length}` : `Local-only goals: ${staged.diff.onlyLocalGoalIds.length} · Remote-only goals: ${staged.diff.onlyRemoteGoalIds.length} · Shared: ${staged.diff.sharedGoalIds.length}`)}</span>
      ${rem.hasSensitive ? `<span class="tiny" style="color:var(--rose-text)">${esc(isAr ? 'تحتوي النسخة على سجل عناية/دورة — يظل التصدير الحساس معطلًا إلا بموافقتكِ.' : 'Backup includes wellness/cycle logs — sensitive sync stays off unless you opt in.')}</span>` : ''}
    </div> <div class="actionrow"> <button type="button" class="btn" id="linkReplaceBtn">${esc(isAr ? 'استبدال بيانات الجهاز' : 'Replace this device')}</button>
      <button type="button" class="btn soft" id="linkMergeBtn">${esc(isAr ? 'دمج الاثنين معًا' : 'Merge both')}</button> <button type="button" class="btn ghost" id="linkCancelBtn">${esc(tr('cancel'))}</button> </div> `, {
    type: 'staged-link',
    onClose: () => { cancelDeviceLink(staged); }
  });
  const applyCommit = async (mode) => {
    const replaceBtn = $('#linkReplaceBtn');
    const mergeBtn = $('#linkMergeBtn');
    const cancelBtn = $('#linkCancelBtn');
    if (replaceBtn) replaceBtn.disabled = true;
    if (mergeBtn) mergeBtn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;
    const res = commitDeviceLink(staged, mode);
    if (!res.ok) {
      if (replaceBtn) replaceBtn.disabled = false;
      if (mergeBtn) mergeBtn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = false;
      toast(res.error || tr('setSyncFail'));
      return;
    }
    _bdCtx.S = migrate(res.state);
    _bdCtx.vaultOwner = _bdCtx.S.syncId;
    _bdCtx.vaultRevision = revision ?? 0;
    _bdCtx.S.localOnly = false;
    _bdCtx.S.consent = { ...(_bdCtx.S.consent || {}), sync: true };
    _bdCtx.S.onboarded = true;
    const saved = await saveNow(true);
    if (saved !== true) {
      if (replaceBtn) replaceBtn.disabled = false;
      if (mergeBtn) mergeBtn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = false;
      toast(tr('storage_full'));
      return;
    }
    applyTheme();
    applyStaticLang();
    if (isNativeApp()) { reconcileOnLifecycleEvent('restore', _bdCtx.S.reminders, L(), { privacyMode: _bdCtx.S.settings?.lockScreenPrivacy !== false, tz: tz() }); }
    closeSheet(true);
    renderTab(ui.tab);
    toast(tr('setSyncOk'));
    if (onDone) onDone(res);
  };
  $('#linkReplaceBtn').onclick = () => applyCommit('replace');
  $('#linkMergeBtn').onclick = () => applyCommit('merge');
  $('#linkCancelBtn').onclick = () => { cancelDeviceLink(staged); closeSheet(true); };
}

function openDeleteChoiceModal() {
  const isAr = L() === 'ar';
  const draw = (receiptInfo = null) => {
    if (receiptInfo) {
      const doneRemote = receiptInfo.ok && receiptInfo.status === 'completed';
      setSheetBody(` <h2>${ico('s-shield')} ${esc(isAr ? 'إيصال حذف البيانات' : 'Deletion Receipt')}</h2> <div class="module-card" style="margin:12px 0">
          <b>${esc(doneRemote ? (isAr ? 'تم الحذف نهائيًا من هذا الجهاز والخادم ✓' : 'Deleted from this device and server ✓') : (isAr ? 'تم مسح هذا الجهاز والحذف السحابي قيد الانتظار' : 'Device wiped; cloud deletion pending offline'))}</b>
          <span class="tiny muted" dir="ltr">Receipt: ${esc(receiptInfo.receiptId || '—')}</span> <span class="tiny muted">Scope: ${esc(receiptInfo.scope || 'everywhere')} · Epoch: ${esc(receiptInfo.revocationEpoch ?? 0)}</span> </div>
        <div class="actionrow"> ${!doneRemote ? `<button type="button" class="btn soft sm" id="delCheckReceiptBtn">${esc(isAr ? 'تحقق من الإيصال' : 'Check receipt')}</button>` : ''}
          <button type="button" class="btn" id="delFreshStartBtn">${esc(isAr ? 'بدء مساحة جديدة نظيفة' : 'Start fresh local space')}</button> </div> `);
      const chkBtn = $('#delCheckReceiptBtn');
      if (chkBtn) {
        chkBtn.onclick = async () => {
          const retried = await retryPendingDelete({ apiBase: getApiBase() });
          const q = await queryDeleteReceipt(retried.receiptId || receiptInfo.receiptId, { apiBase: getApiBase() });
          draw(q.receipt || retried);
        };
      }
      $('#delFreshStartBtn').onclick = () => {
        _bdCtx.S = migrate(resetAfterConfirmedDelete(defState));
        ui.ob = { step: 1, restoreOpen: false, countryQ: '', cityResults: [], cityQ: '' };
        applyTheme();
        applyStaticLang();
        closeSheet(true);
        showTab('today');
        setTimeout(openOnboard, 200);
      };
      return;
    }
    setSheetBody(` <h2>${ico('s-trash')} ${esc(isAr ? 'مسح أو حذف البيانات' : 'Erase or Delete Data')}</h2>
      <p class="muted tiny">${esc(isAr ? 'اختاري بين مسح هذا الجهاز فقط (مع بقاء النسخة السحابية إن وُجدت)، أو حذف بياناتك نهائيًا من كل مكان.' : 'Choose between erasing only this device (keeping cloud backup if any), or permanently deleting your data everywhere.')}</p>
      <div class="module-card" style="margin:12px 0"> <b>${esc(isAr ? '1. مسح هذا الجهاز فقط' : '1. Erase this device')}</b>
        <span class="tiny muted">${esc(isAr ? 'يحذف كل التخزين المحلي والذاكرة المؤقتة على هذا الجهاز فقط.' : 'Clears all local storage, IndexedDB, and caches on this device only.')}</span>
        <button type="button" class="btn soft sm" id="delLocalBtn">${esc(isAr ? 'مسح هذا الجهاز' : 'Erase this device')}</button> </div>
      <div class="module-card" style="margin-bottom:12px;border-color:color-mix(in srgb,#C96B84 45%,var(--line))"> <b>${esc(isAr ? '2. حذف بياناتي من كل مكان' : '2. Delete my data everywhere')}</b>
        <span class="tiny muted">${esc(isAr ? 'يحذف البيانات محليًا ومن الخادم مع إصدار إيصال حذف ومنع الاستعادة.' : 'Permanently wipes local + remote server data, issues a deletion receipt, and blocks resurrection.')}</span>
        <button type="button" class="btn danger sm" id="delEverywhereBtn">${esc(isAr ? 'حذف بياناتي من كل مكان' : 'Delete my data everywhere')}</button> </div>
      <div class="actionrow"><button type="button" class="btn ghost sm" data-act="close">${esc(tr('cancel'))}</button></div> `);
    $('#delLocalBtn').onclick = async () => {
      await eraseLocalDevice();
      _bdCtx.S = defState();
      saveNow(false);
      applyTheme();
      applyStaticLang();
      ui.ob = { step: 1, restoreOpen: false, countryQ: '', cityResults: [], cityQ: '' };
      closeSheet(true);
      showTab('today');
      setTimeout(openOnboard, 250);
    };
    $('#delEverywhereBtn').onclick = async e => armBtn(e.currentTarget, isAr ? 'تأكيد الحذف النهائي من كل مكان؟' : 'Confirm permanent delete everywhere?', async () => {
      const receipt = await deleteAllDataEverywhere({ syncId: _bdCtx.S.syncId, apiBase: getApiBase() });
      if (receipt.ok) { await queryDeleteReceipt(receipt.receiptId, { apiBase: getApiBase() }); _bdCtx.S = migrate(resetAfterConfirmedDelete(defState)); } else { _bdCtx.S = defState(); }
      draw(receipt);
    });
  };
  openSheet('<div></div>', { type: 'delete-choice' });
  draw(null);
}

/* ============ Habits Tab (`#page-habits`) ============ */
function recurrenceLabel(rule, isAr) {
  const rec = rule?.recurrence || { type: 'daily' };
  if (rec.type === 'every_n_days') return isAr ? `كل ${rec.interval || 2} أيام` : `Every ${rec.interval || 2} days`;
  if (rec.type === 'weekdays') return isAr ? 'أيام محددة' : 'Specific weekdays';
  if (rec.type === 'weekly_quota') return isAr ? `${rec.count || 3} مرات أسبوعيًا` : `${rec.count || 3}× / week`;
  if (rec.type === 'monthly_quota') return isAr ? `${rec.count || 8} مرات شهريًا` : `${rec.count || 8}× / month`;
  if (rec.type === 'cycle_on_rest') return isAr ? `${rec.onDays || 2} نشاط / ${rec.restDays || 1} راحة` : `${rec.onDays || 2} on / ${rec.restDays || 1} rest`;
  return isAr ? 'يوميًا' : 'Daily';
}

function fmtQty(val) {
  const n = toFloat(val, 0);
  return String(roundQty(n));
}
let habitTimerInterval = null;

function openHabitScopeSheet(ruleId, dateStr) {
  const rule = (_bdCtx.S.habitRules || []).find(r => r && r.id === ruleId);
  if (!rule) return;
  const isAr = L() === 'ar';
  const initTarget = Math.max(0.1, toFloat(rule.target, 1));
  const initLight = Math.max(0.1, toFloat(rule.lightDayTarget?.target ?? rule.lightDayTarget, 1));
  openSheet(` <h2>${esc(rule.title || rule.t)}</h2> <p class="muted tiny">${esc(isAr ? 'اختاري نطاق التعديل حتى لا يتغير ماضيكِ المسجّل.' : 'Choose edit scope so your past history remains intact.')}</p>
    <div class="field"><label for="hsTitle">${esc(tr('goalName'))}</label><input id="hsTitle" class="inp" maxlength="80" value="${esc(rule.title || rule.t || '')}"></div>
    <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      <div class="field" style="margin:0"><label for="hsTarget">${esc(tr('goalTarget'))}</label><input id="hsTarget" class="inp num" type="number" step="any" min="0.1" max="99999" value="${initTarget}"></div>
      <div class="field" style="margin:0"><label for="hsLight">${esc(tr('lightDayTargetLabel'))}</label><input id="hsLight" class="inp num" type="number" step="any" min="0.1" max="99999" value="${initLight}"></div>
    </div> <div class="actionrow" style="margin-top:14px"> <button type="button" class="btn soft sm" id="hsTodayBtn">${esc(tr('habitScopeToday'))}</button>
      <button type="button" class="btn sm" id="hsFromBtn">${esc(tr('habitScopeFromDate'))}</button> <button type="button" class="btn danger sm" id="hsStopBtn">${esc(tr('habitScopeStop'))}</button> </div> `, { type: 'habit-scope', ruleId });
  const buildPatch = () => {
    const title = ($('#hsTitle')?.value || '').trim() || rule.title || rule.t;
    const rawTarget = parseFloat($('#hsTarget')?.value || '1');
    const rawLight = parseFloat($('#hsLight')?.value || '1');
    const target = Math.max(0.1, Number.isFinite(rawTarget) ? roundQty(rawTarget) : 1);
    const lightVal = Math.max(0.1, Number.isFinite(rawLight) ? roundQty(rawLight) : 1);
    return { title, t: title, target, lightDayTarget: { target: lightVal, unit: rule.unit || '' } };
  };
  const applyScope = (scope) => {
    const patch = scope === 'stop_series' ? {} : buildPatch();
    const res = editHabitSeries(rule, scope, dateStr, patch, { deviceId: _bdCtx.S.deviceId || 'local' });
    _bdCtx.S.habitRules = (_bdCtx.S.habitRules || []).map(r => (r.id === ruleId ? res.rule : r));
    if (res.tombstone) _bdCtx.S.habitTombstones = mergeTombstones(_bdCtx.S.habitTombstones || [], [res.tombstone]);
    saveNow();
    closeSheet();
    renderHabits();
    if (ui.tab === 'weekly') renderWeekly();
    toast(tr('save'));
  };
  $('#hsTodayBtn').onclick = () => applyScope('today_only');
  $('#hsFromBtn').onclick = () => applyScope('from_date');
  $('#hsStopBtn').onclick = () => applyScope('stop_series');
}

function renderHabits() {
  const page = $('#page-habits');
  if (!page) return;
  const isAr = L() === 'ar';
  const tk = tKey();
  const isLight = (_bdCtx.S.lightDays || []).includes(tk);
  const isRest = (_bdCtx.S.restDays || []).includes(tk);
  const ws = _bdCtx.S.settings?.weekStart ?? 6;
  const rules = Array.isArray(_bdCtx.S.habitRules) ? _bdCtx.S.habitRules : [];
  const events = Array.isArray(_bdCtx.S.habitEvents) ? _bdCtx.S.habitEvents : [];
  const tombs = Array.isArray(_bdCtx.S.habitTombstones) ? _bdCtx.S.habitTombstones : [];
  const proj = projectDayOccurrences(rules, events, tombs, tk, tz(), { restDays: _bdCtx.S.restDays || [], weekStart: ws, isLightDay: isLight });
  const occs = Array.isArray(proj.occurrences) ? proj.occurrences : [];
  // Map latest non-undone event per occurrence for exact inverse undo
  const undoneSet = new Set(events.filter(e => e.type === 'undo' && e.reversesEventId).map(e => String(e.reversesEventId)));
  const lastEventByOcc = new Map();
  for (const ev of events) { if (!ev || ev.type === 'undo' || ev.type === 'snooze' || undoneSet.has(ev.id)) continue; lastEventByOcc.set(ev.occurrenceId, ev); }
  const activeTimers = _bdCtx.S.habitTimers && typeof _bdCtx.S.habitTimers === 'object' ? _bdCtx.S.habitTimers : (_bdCtx.S.habitTimers = {});
  const fmtTimerMMSS = (startedAt) => {
    const sec = Math.max(0, Math.floor((Date.now() - Number(startedAt || Date.now())) / 1000));
    const m = Math.floor(sec / 60), s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };
  page.innerHTML = `<div class="tabcol"> ${howGuide('habits')} <section class="card"> <div class="card-h"> <h2>${ico('s-habits')}<span>${esc(tr('tabHabits'))}</span></h2> <div class="mini">
          <button type="button" class="pill btn-pill" data-act="toggleLightDay" aria-pressed="${isLight}">${esc(isAr ? (isLight ? 'يوم خفيف ✓' : 'يوم خفيف') : (isLight ? 'Light Day ✓' : 'Light Day'))}</button>
          <button type="button" class="pill btn-pill" data-act="toggleRestDay" aria-pressed="${isRest}">${esc(isAr ? (isRest ? 'يوم راحة ✓' : 'يوم راحة') : (isRest ? 'Rest Day ✓' : 'Rest Day'))}</button> </div> </div>
      <p class="tiny muted">${esc(isRest ? (isAr ? 'اليوم محدّد كيوم راحة — مستثنى من حساب التقصير.' : 'Today is marked as a Rest Day — excluded from missed calculations.') : (isLight ? (isAr ? 'وضع اليوم الخفيف مفعّل: يتم عرض الأهداف المخففة بلطف.' : 'Light Day active: showing gentle alternative targets.') : (isAr ? 'تتبع عاداتكِ المتكررة بتعديلات مرنة بدون التأثير على الأيام السابقة.' : 'Track recurring habits with scoped edits that preserve past logs.')))}</p>
    </section>  <section class="card" id="habComposerCard">
      <div class="card-h"><h3>${esc(isAr ? '✨ أضيفي عادة جديدة بسهولة' : '✨ New Habit')}</h3></div>
      <div id="habUnifiedMount"></div>
    </section>
    <section class="card">
      <div class="card-h"><h3>${esc(isAr ? 'عادات اليوم' : 'Today’s Habits')} (${occs.length})</h3></div> ${occs.length ? `<div class="goals">${occs.map(occ => { const lastEv = lastEventByOcc.get(occ.id);
        const lightInfo = getLightDayTarget({ target: occ.target, unit: occ.unit, kind: occ.kind, lightDayTarget: occ.lightTarget });
        const startedAt = Number(activeTimers[occ.id] || 0);
        const isRunning = startedAt > 0;
        const stepAmt = occ.target < 2 && !Number.isInteger(occ.target) ? 0.5 : 1;
        const stepLabel = stepAmt === 0.5 ? '+0.5' : '+1';
        const showRem = !occ.done && (occ.kind === 'time' || (occ.kind === 'count' && occ.target > 1)) && (occ.count || 0) > 0 && (occ.count || 0) < occ.target;
        const remInfo = showRem ? formatRemainingTargetArEn(occ, occ.count || 0, L()) : null;
        return `<article class="goal ${occ.done ? 'done' : ''}"> ${catIcon(occ.cat || 'general')}
          <div class="g-main" role="button" tabindex="0" data-hab-scope="${esc(occ.ruleId)}"> <div class="g-t">${esc(occ.title || occ.ruleId)}</div> <div class="g-sub">
              <span><bdi class="num">${esc(fmtQty(occ.count || 0))}/${esc(fmtQty(occ.target))}</bdi>${occ.unit ? ' ' + esc(occ.unit) : ''}</span>
              ${remInfo ? `<span class="space-status" data-hab-rem="${esc(occ.id)}">${esc(remInfo.message)}</span>` : ''}
              ${isRunning ? `<span class="space-status" data-hab-timer-read="${esc(occ.id)}"><bdi class="num">${fmtTimerMMSS(startedAt)}</bdi></span>` : ''}
              ${isLight && lightInfo.hasLightTarget ? `<span class="space-status">${esc(tr('lightDayLabel'))}</span>` : ''} </div> </div>
          <div class="g-act"> ${lastEv ? `<button type="button" class="btn ghost sm" data-hab-undo="${esc(lastEv.id)}">${esc(tr('undo'))}</button>` : ''}
            ${occ.kind === 'time' ? `<button type="button" class="step sm ${isRunning ? 'plus' : ''}" data-hab-timer="${esc(occ.id)}" aria-pressed="${isRunning}" aria-label="${esc(isRunning ? (isAr ? 'إيقاف المؤقت وحفظ الوقت' : 'Pause timer and save elapsed time') : (isAr ? 'تشغيل المؤقت' : 'Start timer'))}">${ico(isRunning ? 's-pause' : 's-play')}</button>` : ''}
            <button type="button" class="btn ghost sm" data-hab-snooze="${esc(occ.id)}" aria-label="${esc(isAr ? 'تأجيل للغد' : 'Snooze to tomorrow')}">${ico('s-next')}</button>
            <button type="button" class="btn ghost sm" data-hab-del="${esc(occ.ruleId)}" aria-label="${esc(isAr ? 'حذف العادة' : 'Delete habit')}">${ico('s-trash')}</button>
            ${!occ.done && occ.target > (occ.count || 0) && (occ.target > 1 || !Number.isInteger(occ.target)) ? `<button type="button" class="step sm plus" data-hab-inc="${esc(occ.id)}" data-hab-step="${stepAmt}" aria-label="${stepLabel}">${stepLabel}</button>` : ''}
            <button type="button" class="chk" data-hab-toggle="${esc(occ.id)}" aria-pressed="${Boolean(occ.done)}" aria-label="${esc(occ.title || occ.ruleId)}">${ico('s-check')}</button> </div> </article>`;
      }).join('')}</div>` : `<p class="tiny muted">${esc(isAr ? 'لا توجد عادات مجدولة لهذا اليوم — أضيفي عادة بالأعلى أو استخدمي قالب روتين.' : 'No habits scheduled for today — add a habit above or try a starter ritual.')}</p>`}
    </section>  <section class="card"> <div class="card-h"><h3>${esc(isAr ? 'كل سلاسل العادات' : 'All Habit Series')} (${rules.length})</h3></div> ${rules.length ? `<div style="display:grid;gap:8px">${rules.map(r => `
        <div class="subtle-row"> <div style="min-width:0;flex:1"> <b>${esc(r.title || r.t)}</b>
            <div class="tiny muted">${esc(recurrenceLabel(r, isAr))}${r.stoppedFrom ? ` · ${esc(isAr ? `متوقفة من ${r.stoppedFrom}` : `Stopped from ${r.stoppedFrom}`)}` : ''}</div> </div>
          <div style="display:flex;gap:6px;align-items:center">
            <button type="button" class="btn soft sm" data-hab-scope="${esc(r.id)}">${esc(isAr ? 'نطاق التعديل' : 'Edit scope')}</button>
            <button type="button" class="btn ghost sm" data-hab-del="${esc(r.id)}" aria-label="${esc(isAr ? 'حذف العادة' : 'Delete habit')}">${ico('s-trash')}</button>
          </div> </div> `).join('')}</div>` : `<p class="tiny muted">—</p>`} </section>  ${renderHabitsCatalogSection({ lang: L(), esc })} </div>`;
  if (habitTimerInterval) { clearInterval(habitTimerInterval); habitTimerInterval = null; }
  if (Object.keys(activeTimers).length) {
    habitTimerInterval = setInterval(() => {
      if (!page.isConnected || ui.tab !== 'habits') { clearInterval(habitTimerInterval); habitTimerInterval = null; return; }
      for (const [oid, stMs] of Object.entries(activeTimers)) {
        const el = page.querySelector(`[data-hab-timer-read="${oid}"] bdi`);
        if (el) el.textContent = fmtTimerMMSS(stMs);
      }
    }, 1000);
  }
  void bindHabitsCatalog(page, { S: _bdCtx.S, lang: L(), tk, ws, esc, uid, saveNow, toast, rerender: renderHabits, initialCategory: ui.habitCatalogCat });
  ui.habitCatalogCat = undefined;

  const habMount = page.querySelector('#habUnifiedMount');
  if (habMount) {
    habMount.innerHTML = renderUnifiedComposerHtml({
      idPrefix: 'hb',
      lang: L(),
      defaultFreq: 'daily',
      showTodayOnly: true,
      esc,
      catIcon,
      titleInputId: 'habAddTitle',
      submitBtnId: 'habAddBtn',
      submitLabel: isAr ? '+ أضيفي العادة' : '+ Add Habit',
      placeholder: isAr ? 'مثال: قراءة 10 صفحات أو مذاكرة ساعتين و30 دقيقة' : 'e.g. Read 10 pages or study 2h 30m'
    });
    mountUnifiedComposer(habMount, {
      idPrefix: 'hb',
      lang: L(),
      defaultFreq: 'daily',
      tk,
      esc,
      catIcon,
      titleInputId: 'habAddTitle',
      submitBtnId: 'habAddBtn',
      onSubmit: payload => {
        if (payload.recurrence?.type === 'once' && typeof _bdCtx.addGoalTo === 'function') {
          _bdCtx.addGoalTo(tk, payload, false);
          saveNow();
          toast(isAr ? 'أُضيف الهدف لليوم فقط ✓' : 'Added for today only ✓');
          renderHabits();
          return;
        }
        const lightVal = payload.target >= 1 ? Math.max(0.5, Math.round((payload.target / 2) * 10) / 10) : Math.max(0.1, Math.round((payload.target / 2) * 100) / 100);
        _bdCtx.S.habitRules = [...(_bdCtx.S.habitRules || []), {
          id: `hr_${uid()}`,
          title: payload.title,
          t: payload.title,
          cat: payload.cat || 'general',
          kind: payload.kind || 'check',
          target: payload.target,
          unit: payload.unit || '',
          time: payload.time || null,
          timerMode: payload.kind === 'time' ? (payload.timerMode || 'flexible') : undefined,
          startDate: tk,
          weekStart: ws,
          rev: 1,
          recurrence: payload.recurrence || { type: 'daily' },
          lightDayTarget: { target: lightVal, unit: payload.unit || '' }
        }];
        saveNow();
        toast(isAr ? 'تمت إضافة العادة بنجاح ✓' : 'Habit added ✓');
        renderHabits();
      }
    });
  }

  const applyOccAction = (occId, type, delta = 1, extra = {}) => {
    const occ = occs.find(o => o.id === occId);
    if (!occ) return;
    const occMap = Object.fromEntries(occs.map(o => [o.id, { ...o }]));
    const ev = {
      id: `hev_${uid()}`,
      occurrenceId: occ.id,
      ruleId: occ.ruleId,
      dueDate: tk,
      type,
      delta,
      ...extra,
      appliedAt: Date.now(),
      deviceId: _bdCtx.S.deviceId || 'local'
    };
    const nextEngine = applyHabitEvent({ occurrences: occMap, events: _bdCtx.S.habitEvents || [], undoneEventIds: [] }, ev);
    _bdCtx.S.habitEvents = nextEngine.events;
    saveNow();
    renderHabits();
  };
  $$('[data-hab-toggle]', page).forEach(b => {
    b.onclick = () => {
      const occ = occs.find(o => o.id === b.dataset.habToggle);
      if (!occ) return;
      if (!occ.done && shouldPromptUniversalCompletion(occ)) {
        const runningSince = Number(activeTimers[occ.id] || 0);
        const liveMin = runningSince > 0 ? Math.max(0, roundQty((Date.now() - runningSince) / 60000)) : 0;
        const initDone = occ.kind === 'time' ? Math.min(occ.target, roundQty((occ.count || 0) + liveMin)) : (occ.count || 0);
        openSheet(buildUniversalCompletionModalHtml(occ, L(), { showTimerButton: occ.kind === 'time', initialDone: initDone }), { type: 'habit-complete', occId: occ.id });
        const root = $('#sheetBody');
        bindUniversalCompletionModal(root, { ...occ, count: initDone }, L(), {
          onFull: () => {
            if (activeTimers[occ.id]) delete activeTimers[occ.id];
            closeSheet();
            applyOccAction(occ.id, 'complete');
            toast(isAr ? 'أحسنتِ! أُنجزت العادة بالكامل ✓' : 'Habit 100% completed ✓');
          },
          onPartial: (doneVal, remInfo) => {
            if (activeTimers[occ.id]) delete activeTimers[occ.id];
            closeSheet();
            applyOccAction(occ.id, 'set', 0, { value: doneVal });
            toast(isAr ? remInfo.messageAr : remInfo.messageEn);
          },
          onResumeTimer: () => {
            if (!activeTimers[occ.id]) activeTimers[occ.id] = Date.now();
            closeSheet();
            saveNow();
            renderHabits();
          }
        });
        return;
      }
      if (activeTimers[occ.id]) { delete activeTimers[occ.id]; }
      applyOccAction(occ.id, occ.done ? 'uncomplete' : 'complete');
    };
  });
  $$('[data-hab-del]', page).forEach(b => {
    b.onclick = () => {
      const ruleId = b.dataset.habDel;
      const curRules = Array.isArray(_bdCtx.S.habitRules) ? _bdCtx.S.habitRules : [];
      const idx = curRules.findIndex(r => r && r.id === ruleId);
      if (idx < 0) return;
      const removedRule = curRules[idx];
      const savedTimers = {};
      for (const [oid, ms] of Object.entries(activeTimers)) {
        if (oid.startsWith(`${encodeURIComponent(ruleId)}::`) || oid.startsWith(`${ruleId}::`)) {
          savedTimers[oid] = ms;
          delete activeTimers[oid];
        }
      }
      _bdCtx.S.habitRules = curRules.filter((_, i) => i !== idx);
      saveNow();
      renderHabits();
      if (ui.tab === 'weekly') renderWeekly();
      toast(isAr ? `تم حذف العادة: ${removedRule.title || removedRule.t}` : `Deleted habit: ${removedRule.title || removedRule.t}`, tr('undo'), () => {
        const list = Array.isArray(_bdCtx.S.habitRules) ? [..._bdCtx.S.habitRules] : [];
        if (!list.some(r => r.id === removedRule.id)) {
          list.splice(Math.min(idx, list.length), 0, removedRule);
          _bdCtx.S.habitRules = list;
        }
        Object.assign(activeTimers, savedTimers);
        saveNow();
        renderHabits();
        if (ui.tab === 'weekly') renderWeekly();
      });
    };
  });
  $$('[data-hab-inc]', page).forEach(b => {
    b.onclick = () => {
      const step = parseFloat(b.dataset.habStep || '1');
      applyOccAction(b.dataset.habInc, 'increment', Number.isFinite(step) && step > 0 ? roundQty(step) : 1);
    };
  });
  $$('[data-hab-timer]', page).forEach(b => {
    b.onclick = () => {
      const occId = b.dataset.habTimer;
      const occ = occs.find(o => o.id === occId);
      if (!occ) return;
      const startedAt = Number(activeTimers[occId] || 0);
      if (startedAt > 0) {
        const elapsedMin = Math.max(0.1, roundQty((Date.now() - startedAt) / 60000));
        delete activeTimers[occId];
        applyOccAction(occId, 'increment', elapsedMin);
        toast(isAr ? `تم حفظ ${fmtQty(elapsedMin)} د ♡` : `Saved ${fmtQty(elapsedMin)} min ♡`);
      } else {
        activeTimers[occId] = Date.now();
        saveNow();
        renderHabits();
      }
    };
  });
  $$('[data-hab-undo]', page).forEach(b => {
    b.onclick = () => {
      const occMap = Object.fromEntries(occs.map(o => [o.id, { ...o }]));
      const nextEngine = undoSingleEvent({ occurrences: occMap, events: _bdCtx.S.habitEvents || [], undoneEventIds: [] }, b.dataset.habUndo);
      _bdCtx.S.habitEvents = nextEngine.events;
      saveNow();
      renderHabits();
      toast(tr('aiActionUndone'));
    };
  });
  $$('[data-hab-snooze]', page).forEach(b => {
    b.onclick = () => {
      const occ = occs.find(o => o.id === b.dataset.habSnooze);
      const rule = occ ? rules.find(r => r.id === occ.ruleId) : null;
      if (!occ || !rule) return;
      const res = snoozeOccurrence(rule, occ, addDays(tk, 1), 'move', {
        existingOccurrences: occs,
        tombstones: tombs,
        restDays: _bdCtx.S.restDays || [],
        weekStart: ws,
        deviceId: _bdCtx.S.deviceId || 'local'
      });
      if (res.tombstones?.length) { _bdCtx.S.habitTombstones = mergeTombstones(_bdCtx.S.habitTombstones || [], res.tombstones); }
      saveNow();
      renderHabits();
      toast(isAr ? 'تم تأجيل العادة للغد ♡' : 'Snoozed habit to tomorrow ♡');
    };
  });
  $$('[data-hab-scope]', page).forEach(b => { b.onclick = () => openHabitScopeSheet(b.dataset.habScope, tk); });
}

/* ============ Weekly Tab (`#page-weekly`) ============ */
function renderWeekly() {
  const page = $('#page-weekly');
  if (!page) return;
  const isAr = L() === 'ar';
  const tk = tKey();
  const ws = normalizeWeekStart(_bdCtx.S.settings?.weekStart ?? 6);
  const wp = computeWeeklyProgress(_bdCtx.S.habitRules || [], _bdCtx.S.habitEvents || [], _bdCtx.S.restDays || [], ws, tk, { tombstones: _bdCtx.S.habitTombstones || [], tz: tz() });
  // Build day records for streaks & honest completion
  const dayRecords = {};
  for (const k of allKeys()) { const d = _bdCtx.S.days[k]; if (!d) continue; dayRecords[k] = { items: d.goals || [] }; }
  const streaks = computeStreaks(dayRecords, tk, { restDays: _bdCtx.S.restDays || [] });
  // Monthly calendar grid with high-contrast numbers (BD-38 / X14)
  const p = parseK(tk), mm = p.m - 1 + ui.cal.off, y = p.y + Math.floor(mm / 12), m = ((mm % 12) + 12) % 12 + 1;
  const n = daysInMonth(y, m), first = K(y, m, 1);
  const dowsOrdered = dowShortOrder(L(), ws);
  let cells = dowsOrdered.map(d => `<div class="dn">${esc(d)}</div>`).join('');
  const leadEmpty = (dowOf(first) - ws + 7) % 7;
  for (let i = 0; i < leadEmpty; i++) cells += '<div class="cell blank"></div>';
  for (let d = 1; d <= n; d++) {
    const k = K(y, m, d), day = _bdCtx.S.days[k];
    const st = dayStats(day);
    const isFull = st.n > 0 && st.done === st.n;
    const pcv = st.n > 0 ? (isFull ? 100 : honestPct(st.done, st.n)) : null;
    const l = pcv === null ? 0 : isFull ? 4 : pcv >= 60 ? 3 : pcv >= 30 ? 2 : 1;
    const isRest = (_bdCtx.S.restDays || []).includes(k);
    const cyDot = _bdCtx.S.wellness?.cycleEnabled
      ? (isPeriodDay(_bdCtx.S.wellness, k) ? '<i class="cy-dot"></i>' : (isPredictedPeriodDay(_bdCtx.S.wellness, k) ? '<i class="cy-dot pred"></i>' : ''))
      : '';
    cells += `<button type="button" class="cell ${k === tk ? 'today' : ''} ${k > tk ? 'future' : ''}" style="${cellStyle(l)}" data-act="openDay" data-k="${k}"><b class="num">${d}</b>${isRest ? `<small>🌿</small>` : (pcv !== null ? `<small>${pcv}%</small>` : '')}${day?.review?.at ? '<i class="rv"></i>' : ''}${cyDot}</button>`;
  }
  const wm = weatherMoodInsight();
  const dayNames = DOW[L()];
  page.innerHTML = `<div class="tabcol"> <section class="card"> <div class="card-h"> <h2>${ico('s-cal')}<span>${esc(tr('tabWeekly'))}</span></h2> <div style="display:flex;align-items:center;gap:6px">
          <label for="wkStartSel" class="tiny muted">${esc(isAr ? 'بداية الأسبوع:' : 'Week starts:')}</label> <select id="wkStartSel" class="dialect-select" style="min-height:34px">
            ${dayNames.map((dn, idx) => `<option value="${idx}" ${ws === idx ? 'selected' : ''}>${esc(dn)}</option>`).join('')} </select> </div> </div>
      <p class="tiny muted">${esc(fmtDateShort(wp.weekStartDate, L()))} – ${esc(fmtDateShort(wp.weekEndDate, L()))}</p> </section>  <div class="kpis">
      <div class="kpi"><b class="num">${wp.planned}</b><span>${esc(isAr ? 'مخطط' : 'Planned')}</span></div> <div class="kpi"><b class="num">${wp.logged}</b><span>${esc(isAr ? 'مسجّل' : 'Logged')}</span></div>
      <div class="kpi"><b class="num">${wp.unknown}</b><span>${esc(isAr ? 'غير معروف' : 'Unknown')}</span></div> <div class="kpi"><b class="num">${wp.rest}</b><span>${esc(isAr ? 'راحة' : 'Rest')}</span></div> </div>
    <section class="card"> <div class="card-h"><h3>${esc(isAr ? 'السلسلة والاستمرارية' : 'Streaks & Consistency')}</h3></div> <div class="mini">
        <span class="pill">${ico('s-flame')}${esc(isAr ? `سلسلة متتالية: ${streaks.consecutiveStreak}` : `Consecutive streak: ${streaks.consecutiveStreak}`)}</span>
        <span class="pill">${ico('s-target')}${esc(isAr ? `أيام نشطة مرنة: ${streaks.flexibleActiveDays}` : `Flexible active days: ${streaks.flexibleActiveDays}`)}</span>
        <span class="pill">${esc(isAr ? `إنجاز الأسبوع: ${wp.completionRateOfElapsed}%` : `Elapsed rate: ${wp.completionRateOfElapsed}%`)}</span> </div> <div class="cal" style="margin-top:12px"> ${wp.days.map(wd => {
          const dLabel = dayNames[dowOf(wd.dateStr)].slice(0, isAr ? 5 : 3);
          const bg = wd.isRestDay ? 'background:var(--surface-2);color:var(--ink)' : wd.status === 'logged' ? 'background:var(--primary);color:var(--on-accent)' : 'background:var(--track);color:var(--ink)';
          return `<button type="button" class="cell ${wd.dateStr === tk ? 'today' : ''}" style="${bg}" data-act="openDay" data-k="${wd.dateStr}"><small>${esc(dLabel)}</small><b class="num">${wd.isRestDay ? '🌿' : `${wd.completed}/${wd.planned}`}</b></button>`;
        }).join('')} </div> </section>  <section class="card"> <div class="rangebar" style="margin-bottom:10px"> <div class="nav-arrows">
          <button type="button" class="icon-btn" data-act="calNav" data-d="-1" aria-label="${esc(isAr ? 'الشهر السابق' : 'Previous month')}">${ico('s-prev')}</button> <span class="period">${esc(MONTHS[L()][m - 1])} ${y}</span>
          <button type="button" class="icon-btn" data-act="calNav" data-d="1" aria-label="${esc(isAr ? 'الشهر التالي' : 'Next month')}">${ico('s-next')}</button> </div>
        <button type="button" class="pill btn-pill" data-act="wellnessOpen">${ico('s-wellness')}${esc(tr('wellnessMenu'))}</button> </div> <div class="cal">${cells}</div> </section>
    ${wm ? `<section class="card"><p class="tiny">${esc(wm)}</p></section>` : ''} </div>`;
  const wkSel = $('#wkStartSel');
  if (wkSel) { wkSel.onchange = () => { _bdCtx.S.settings.weekStart = normalizeWeekStart(wkSel.value); saveNow(); renderWeekly(); }; }
}


  return { openStagedLinkModal, openDeleteChoiceModal, recurrenceLabel, openHabitScopeSheet, renderHabits, renderWeekly };
}
