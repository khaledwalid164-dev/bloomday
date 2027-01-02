import { norm, addDays } from './i18n.js';
import { deleteReminder } from './sync-and-ai.js';
import { isNativeApp, scheduleNativeReminders, reconcileOnLifecycleEvent } from './native-bridge.js';
import { defPrintable, applyPrintablePatch } from './printable.js';
import { normalizeWeekStart } from './habits-engine.js';

export function createAiActionsController(_appCtx) {
  const { L, tKey, moduleSetting, changeModule, tr, addGoalTo, uid, upsertAppointment, getDay, markDone,
    removeGoal, saveNow, ui, renderDailyPicks, renderHero, renderRing, renderGoals, renderSuggestions,
    renderMsg, renderFinish, renderTab, removeAppointment, findGoal, tz, toast,
  } = _appCtx;

/* ============ Agentic Action Execution + Transaction-Scoped Undo (BD-07, BD-19) ============ */
function executeAiActions(actions) {
  if (!Array.isArray(actions) || !actions.length) return { appliedLabels: [], undoTx: null, uiHints: [] };
  const appliedLabels = [];
  const undoTx = { addedGoals: [], addedAppts: [], completedPrev: [], movedGoals: [], addedReminders: [], prevPrintable: null };
  const uiHints = [];
  const isAr = L() === 'ar';
  let touchedDay = false;
  const matchGoal = (dayObj, query) => {
    const q = norm(query);
    if (!q || !dayObj?.goals?.length) return null;
    return dayObj.goals.find(g => norm(g.t) === q)
      || dayObj.goals.find(g => norm(g.t).includes(q) || q.includes(norm(g.t)))
      || null;
  };
  for (const act of actions) {
    if (!act || typeof act !== 'object') continue;
    const targetKey = addDays(tKey(), Number(act.dayOffset) === 1 ? 1 : 0);
    if (act.type === 'toggle_module') {
      const name = act.module;
      if (typeof act.enabled !== 'boolean' || !['periodTracker','faithEnabled','showCalories','hideAmounts','dailyPicks'].includes(name)) continue;
      const [owner,key] = moduleSetting(name);
      (undoTx.modules ??= []).push({name, before:owner[key], after:act.enabled});
      changeModule(name,act.enabled);
      appliedLabels.push(tr('aiActionApplied'));
      touchedDay = true;
    } else if (act.type === 'add_goal' && act.title) {
      const g = addGoalTo(targetKey, {
        t: act.title,
        cat: act.cat || 'general',
        kind: act.kind || 'check',
        target: act.target || 1,
        unit: act.unit || '',
        time: act.time || null
      }, false);
      if (act.atTime) g.atTime = act.atTime;
      undoTx.addedGoals.push({ k: targetKey, id: g.id });
      appliedLabels.push(isAr ? `هدف: ${act.title}` : `Goal: ${act.title}`);
      touchedDay = true;
    } else if (act.type === 'add_habit' && act.title) {
      const hId = `hr_${uid()}`;
      const f = act.freq || 'daily';
      const rec = f === 'every_n_days' ? { type: 'every_n_days', interval: act.interval || 2, anchorDate: tKey() }
        : f === 'weekdays' ? { type: 'weekdays', days: [0, 1, 2, 3, 4] }
        : f === 'specific_days' && act.days?.length ? { type: 'weekdays', days: act.days }
        : f === 'weekly_quota' ? { type: 'weekly_quota', count: act.count || 3, flexible: true }
        : f === 'active_rest' ? { type: 'active_rest', activeDays: act.activeDays || 2, restDays: act.restDays || 1, anchorDate: tKey() }
        : { type: 'daily' };
      const unit = act.unit || '';
      const rule = { id: hId, title: act.title, t: act.title, cat: act.cat || 'general', kind: (act.target || 1) > 1 ? (unit === 'min' || unit === 'دقيقة' ? 'time' : 'count') : 'check', target: act.target || 1, unit, startDate: tKey(), weekStart: normalizeWeekStart(_appCtx.S.settings?.weekStart ?? 6), rev: 1, recurrence: rec, updatedAt: Date.now() };
      (_appCtx.S.habitRules ??= []).push(rule);
      (undoTx.addedHabits ??= []).push(hId);
      appliedLabels.push(isAr ? `عادة: ${act.title}` : `Habit: ${act.title}`);
      touchedDay = true;
    } else if (act.type === 'add_appointment' && act.title && act.startTime) {
      const ap = upsertAppointment(targetKey, {
        title: act.title,
        startTime: act.startTime,
        endTime: act.endTime || '',
        location: act.location || '',
        reminderMins: act.reminderMins ?? 30
      });
      undoTx.addedAppts.push({ k: targetKey, id: ap.id });
      appliedLabels.push(isAr ? `موعد ${act.startTime}: ${act.title}` : `Appt ${act.startTime}: ${act.title}`);
      touchedDay = true;
    } else if (act.type === 'set_schedule' && Array.isArray(act.items) && act.items.length) {
      for (const it of act.items) {
        if (!it?.title) continue;
        if (it.kind === 'appointment' && it.startTime) {
          const ap = upsertAppointment(targetKey, { title: it.title, startTime: it.startTime, endTime: it.endTime || '', location: it.location || '' });
          undoTx.addedAppts.push({ k: targetKey, id: ap.id });
        } else {
          const g = addGoalTo(targetKey, {
            t: it.title,
            cat: it.cat || 'general',
            kind: it.durationMin ? 'time' : 'check',
            target: it.durationMin || 1,
            unit: it.durationMin ? (isAr ? 'دقيقة' : 'min') : '',
            time: null
          }, false);
          if (it.startTime) g.atTime = it.startTime;
          undoTx.addedGoals.push({ k: targetKey, id: g.id });
        }
      }
      appliedLabels.push(isAr ? `جدول (${act.items.length} عناصر)` : `Schedule (${act.items.length} items)`);
      touchedDay = true;
    } else if (act.type === 'complete_goal' && act.titleMatch) {
      const g = matchGoal(getDay(tKey(), false), act.titleMatch);
      if (g) {
        undoTx.completedPrev.push({ k: tKey(), id: g.id, done: g.done, count: g.count, doneAt: g.doneAt, doneH: g.doneH });
        markDone(g, true);
        appliedLabels.push(isAr ? `إنجاز: ${g.t}` : `Completed: ${g.t}`);
        touchedDay = true;
      }
    } else if (act.type === 'reschedule_goal' && act.titleMatch) {
      const fromDay = getDay(tKey(), false);
      const g = matchGoal(fromDay, act.titleMatch);
      if (g) {
        const destKey = addDays(tKey(), Number(act.toDayOffset) === 0 ? 0 : 1);
        if (destKey !== tKey()) {
          const r = removeGoal(tKey(), g.id);
          if (r) {
            const moved = { ...r.g, id: uid(), done: false, doneAt: null, doneH: null, at: Date.now(), updatedAt: Date.now() };
            if (act.atTime) moved.atTime = act.atTime;
            getDay(destKey, true).goals.push(moved);
            undoTx.movedGoals.push({ fromKey: tKey(), toKey: destKey, oldGoal: r.g, newId: moved.id });
          }
        } else if (act.atTime) { g.atTime = act.atTime; g.updatedAt = Date.now(); }
        appliedLabels.push(isAr ? `نقل: ${g.t}` : `Moved: ${g.t}`);
        touchedDay = true;
      }
    } else if (act.type === 'add_reminder' && act.title && act.time) {
      const remId = `rem_${uid()}`;
      if (_appCtx.S._cleared?.reminders) _appCtx.S._cleared.reminders = false;
      if (_appCtx.S.fieldMeta?.reminders?.cleared) _appCtx.S.fieldMeta.reminders = { ..._appCtx.S.fieldMeta.reminders, cleared: false, updatedAt: Date.now() };
      _appCtx.S.reminders.push({ id: remId, time: act.time, enabled: true, label: { ar: act.title, en: act.title }, title: act.title });
      undoTx.addedReminders.push(remId);
      if (isNativeApp()) scheduleNativeReminders(_appCtx.S.reminders, L());
      appliedLabels.push(isAr ? `تذكير ${act.time}` : `Reminder ${act.time}`);
    } else if (act.type === 'enable_cycle_tracker' || act.type === 'open_settings_cycle') {
      // BD-07: Assistant NEVER enables cycle tracking directly — non-mutating UI hint ONLY!
      uiHints.push('open_settings_cycle');
    } else if (act.type === 'log_cycle_symptom' && _appCtx.S.wellness?.cycleEnabled === true) { uiHints.push('open_settings_cycle'); } else if (act.type === 'update_printable') {
      if (!undoTx.prevPrintable) undoTx.prevPrintable = structuredClone(_appCtx.S.printable || defPrintable(L()));
      const patch = { ...act };
      if (!_appCtx.S.wellness?.cycleEnabled) patch.includeCycle = false;
      if (Array.isArray(patch.blocks)) { patch.blocks = patch.blocks.filter(b => b && typeof b === 'object').map(b => ({ time: b.time || '', text: b.title || b.text || '', kind: 'custom', done: false })); }
      _appCtx.S.printable = applyPrintablePatch(_appCtx.S.printable || defPrintable(L()), patch);
      appliedLabels.push(isAr ? 'تحديث المخطط الورقي' : 'Updated A4 planner');
    }
  }
  if (!appliedLabels.length && !uiHints.length) return { appliedLabels: [], undoSnapshot: null, undoTx: null, uiHints: [] };
  if (appliedLabels.length) saveNow();
  if (undoTx.modules && ui.tab === 'today') void renderDailyPicks();
  if (touchedDay) { renderHero(); renderRing(); renderGoals(); renderSuggestions(); renderMsg(); renderFinish(); if (ui.tab !== 'today') renderTab(ui.tab); }
  return { appliedLabels, undoSnapshot: appliedLabels.length ? undoTx : null, undoTx: appliedLabels.length ? undoTx : null, uiHints };
}

function undoAiAction(msgId) {
  const tx = ui.undoSnapshots.get(msgId);
  if (!tx) return false;
  for (const {name,before,after} of (tx.modules || []).reverse()) { const [owner,key] = moduleSetting(name); if (owner[key] === after) changeModule(name,before); }
  // BD-19: inverse ONLY the IDs created/touched by this assistant transaction
  if (Array.isArray(tx.addedGoals)) { for (const item of tx.addedGoals) removeGoal(item.k, item.id); }
  if (Array.isArray(tx.addedHabits)) {
    const rm = new Set(tx.addedHabits);
    _appCtx.S.habitRules = (_appCtx.S.habitRules || []).filter(r => !rm.has(r?.id));
    _appCtx.S.deletedHabitRuleIds = Array.from(new Set([...(_appCtx.S.deletedHabitRuleIds || []), ...tx.addedHabits]));
  }
  if (Array.isArray(tx.addedAppts)) { for (const item of tx.addedAppts) removeAppointment(item.k, item.id); }
  if (Array.isArray(tx.completedPrev)) {
    for (const item of tx.completedPrev) {
      const g = findGoal(item.k, item.id);
      if (g) { g.done = item.done; g.count = item.count; g.doneAt = item.doneAt; g.doneH = item.doneH; g.updatedAt = Date.now(); }
    }
  }
  if (Array.isArray(tx.movedGoals)) {
    for (const item of tx.movedGoals) {
      removeGoal(item.toKey, item.newId);
      const fd = getDay(item.fromKey, true);
      if (fd && !fd.goals.some(g => g.id === item.oldGoal.id)) fd.goals.push(item.oldGoal);
    }
  }
  if (Array.isArray(tx.addedReminders)) {
    for (const rid of tx.addedReminders) deleteReminder(_appCtx.S, rid);
    if (tx.addedReminders.length && isNativeApp()) {
      reconcileOnLifecycleEvent('delete', _appCtx.S.reminders, L(), { privacyMode: _appCtx.S.settings?.lockScreenPrivacy !== false, tz: tz() });
    }
  }
  if (tx.prevPrintable) _appCtx.S.printable = tx.prevPrintable;
  ui.undoSnapshots.delete(msgId);
  const msg = (_appCtx.S.aiChat || []).find(m => m.id === msgId);
  if (msg) delete msg.appliedLabels;
  saveNow();
  renderTab(ui.tab);
  toast(tr('aiActionUndone'));
  return true;
}

  return { executeAiActions, undoAiAction };
}
