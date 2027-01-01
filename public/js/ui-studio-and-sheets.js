// Extracted from public/js/app.js (Wave 36 modularization): Calm, Reminders, Wellness, Printable, Feedback, Insights, Location, Onboard, Day/Review/Report Sheets.
// Zero circular dependencies: never imports from ./app.js.
import { openSelfCareCalmSheet } from './ui-privacy-reminders.js';
import { PRINT_TEMPLATES_V10, renderPrintableTemplateA4 } from './ui-printable-templates.js';
import { getSortedCountries, findCountry } from '../data/countries.js';
import { getMajorCities, findMajorCity, searchLocalCities } from '../data/cities.js';
import { t, MOODS, REV_TAGS, GRATITUDE_PROMPTS, norm, readFeelings, nowParts, addDays, todayKey, fmtDate, fmtDateShort, fmtClock } from './i18n.js';
import { searchCities, fetchWeather, describeWeather } from './weather.js';
import { normalizeSyncId, isValidSyncId, getApiBase, askAiCompanion, submitFeedback, sendEmotionCheckin, fetchVapidPublicKey, subscribeBackgroundPush } from './sync-and-ai.js';
import { isNativeApp, isIOS, canInstallPWA, promptInstallPWA, urlBase64ToUint8Array, reconcileOnLifecycleEvent } from './native-bridge.js';
import { CYCLE_SYMPTOMS, CYCLE_FLOWS, getTodayCycleLog, logCycleSymptoms, getCycleStatus, logPeriodStart, removePeriodStart, getMedicalCycleGuidance, defReminders, requestNotificationPermission, calmBreathingHTML, mountCalmBreathing } from './wellness.js';
import { defPrintable, syncPrintableFromState, applyPrintablePatch, renderPrintableA4HTML, triggerSinglePagePrint } from './printable.js';
import { exportPlannerPdf } from './pdf-exporter.js';

export function createStudioAndSheetsController(_bdCtx) {
  const { $, $$, esc, ico, clamp, round, hash, L, tr, tz, tKey, pc, catIcon, ui, pullProfile, safeFlagHTML, companionAvatarSrc, companionTitle, csvSafeCell, downloadBlobFile, defaultConsent, writeDevice, save, saveNow, getDay, dayStats, refreshWeather, buildNowInfo, weatherImgTag, renderWeatherCard, applyStaticLang, ringSVG, getAppointments, goalListHTML, localizeDefaultCity, renderHero, renderSuggestions, renderMsg, toast, openSheet, setSheetBody, closeSheet, addGoalTo, afterChange, executeAiActions, openAiSheet, openStagedLinkModal, renderWeekly, changeModule, goSpace, refreshCountryViews, openPrivacy } = _bdCtx;

function openCalmSheet() {
  openSelfCareCalmSheet({
    S: _bdCtx.S, L, esc, tr, ico, toast, saveNow, openSheet, closeSheet,
    setSheetCleanup: fn => { _bdCtx.sheetCleanup = fn; },
    calmBreathingHTML, mountCalmBreathing, changeModule, renderHero,
    openWellnessSheet: typeof openWellnessSheet === 'function' ? openWellnessSheet : () => {}
  });
}

async function enableBackgroundPushFlow() {
  _bdCtx.S.consent ??= defaultConsent();
  _bdCtx.S.consent.push = true;
  if (isNativeApp()) {
    const ok = await reconcileOnLifecycleEvent('add', _bdCtx.S.reminders, L(), { privacyMode: _bdCtx.S.settings?.lockScreenPrivacy !== false, tz: tz() });
    if (ok) { _bdCtx.S.pushSettings.enabled = true; saveNow(); toast(tr('pushSubOk')); return true; }
  }
  const perm = await requestNotificationPermission();
  if (perm !== 'granted') { toast(tr('pushSubFail')); return false; }
  const vapid = await fetchVapidPublicKey(getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
  let subJson = null;
  if (vapid.configured && vapid.publicKey && 'serviceWorker' in navigator && 'PushManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid.publicKey) });
      subJson = sub.toJSON();
      _bdCtx.S.pushSettings.endpoint = subJson.endpoint || '';
    } catch { subJson = null; }
  }
  const r = await subscribeBackgroundPush({
    syncId: _bdCtx.S.syncId,
    subscription: subJson,
    telegramChatId: _bdCtx.S.pushSettings.telegramChatId || '',
    tz: tz(),
    lang: L(),
    city: _bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city || '',
    reminders: _bdCtx.S.reminders,
    proactiveEnabled: _bdCtx.S.pushSettings.proactiveEnabled !== false,
    quietStart: _bdCtx.S.pushSettings.quietStart || '23:00',
    quietEnd: _bdCtx.S.pushSettings.quietEnd || '07:30'
  }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
  if (r.ok || subJson) { _bdCtx.S.pushSettings.enabled = true; saveNow(); toast(tr('pushSubOk')); return true; }
  toast(tr('pushSubFail'));
  return false;
}

function openRemindersSheet() {
  openPrivacy();
}

function openInstallSheet() {
  openSheet(` <h2>${ico('s-install')} ${esc(tr('installShort'))} BloomDay</h2> <div class="ios-guide"> ${isIOS() ? `<p>${esc(tr('installIosStep1'))}</p><p>${esc(tr('installIosStep2'))}</p>` :
        `<p>${L() === 'ar' ? 'ثبّتي من قائمة المتصفح أو اختاري نسخة جهازك من الدليل.' : 'Install from the browser menu or choose your device in the guide.'}</p>`}
      ${canInstallPWA() && !isIOS() ? `<button class="btn" id="promptPwa">${esc(tr('installAppBtn'))}</button>` : ''} <a class="btn soft" href="install.html${L() === 'en' ? '#en' : ''}">${esc(tr('installGuide'))}</a>
      <button type="button" class="btn ghost" data-act="close">${esc(tr('done'))}</button> </div> `, { type: 'install' });
  const prompt = $('#promptPwa');
  if (prompt) prompt.onclick = async () => {
    prompt.hidden = true;
    if (await promptInstallPWA() === 'accepted') { closeSheet(); toast(tr('installOk')); $('#installBannerBtn').hidden = true; }
  };
}

function openWellnessSheet() {
  if (_bdCtx.S.wellness?.cycleEnabled !== true) return goSpace('personal');
  let activeTab = 'today';
  const CANON_PHASES = new Set(['menstrual', 'follicular', 'mid_cycle', 'luteal', 'overdue_needs_confirm']);
  const draw = () => {
    const bodyEl = document.getElementById('sheetBody');
    const prevScroll = bodyEl ? bodyEl.scrollTop : 0;
    const tk = tKey();
    const ar = L() === 'ar';
    const cy = getCycleStatus(_bdCtx.S.wellness, tk, L());
    const todayLog = cy?.todayLog || getTodayCycleLog(_bdCtx.S.wellness, tk);
    const starts = (_bdCtx.S.wellness.periodStarts || []).slice().sort().reverse();
    const pKey = CANON_PHASES.has(cy?.phase) ? cy.phase : 'follicular';
    const mg = getMedicalCycleGuidance(pKey, L(), {
      cycleLength: _bdCtx.S.wellness.cycleLength || 28,
      daysOverdue: cy?.daysOverdue || 0,
      isIrregularPattern: Boolean(cy?.isIrregularPattern),
      irregularReason: cy?.irregularReason || null
    });
    const tabsHtml = `<div class="cycle-tabs" role="tablist">
      <button type="button" class="tab" role="tab" data-cy-tab="today" aria-selected="${activeTab === 'today'}" aria-pressed="${activeTab === 'today'}">${esc(ar ? 'اليوم والمرحلة' : 'Today & Phase')}</button>
      <button type="button" class="tab" role="tab" data-cy-tab="log" aria-selected="${activeTab === 'log'}" aria-pressed="${activeTab === 'log'}">${esc(ar ? 'تسجيل وتعديل' : 'Log & Edit')}</button>
      <button type="button" class="tab" role="tab" data-cy-tab="guide" aria-selected="${activeTab === 'guide'}" aria-pressed="${activeTab === 'guide'}">${esc(ar ? 'الدليل الطبي' : 'Medical Guide')}</button>
    </div>`;
    const todayPane = `<div class="cycle-card">${cy ? (cy.day == null
      ? `<b style="font-size:1.08rem">${esc(cy.phaseLabel || (ar ? 'تحتاج تأكيدًا' : 'Needs confirmation'))}</b><p style="margin-top:8px;font-size:.93rem">${esc(cy.promptMessage || cy.tip)}</p>`
      : `<b style="font-size:1.12rem">${esc(tr('cycleDayBadge', { d: cy.day, p: cy.phaseLabel }))}</b>${cy.nextPeriodKey && cy.daysUntilNext != null ? `<p class="tiny muted" style="margin-top:4px">${esc(tr('cycleNext', { date: fmtDateShort(cy.nextPeriodKey, L()), n: cy.daysUntilNext }))}</p>` : ''}<p style="margin-top:8px;font-size:.93rem">${esc(cy.tip)}</p>`) : `<p class="muted">${esc(tr('cycleEmpty'))}</p>`}</div>
      ${cy?.scheduleAdvice ? `<div class="period-schedule-box" style="margin-top:8px"><b>${esc(tr('periodScheduleLabel'))}:</b><br>${esc(cy.scheduleAdvice)}</div>` : ''}
      <h3 style="margin:12px 0 4px;font-size:.95rem">${esc(tr('periodFlowTitle'))}</h3>
      <div class="flow-seg">${CYCLE_FLOWS.map(fl => `<button type="button" data-cy-flow="${esc(fl.id)}" aria-pressed="${todayLog.flow === fl.id}">${esc(fl[L()])}</button>`).join('')}</div>
      <h3 style="margin:10px 0 4px;font-size:.95rem">${esc(tr('periodSymptomsTitle'))}</h3>
      <div class="sym-grid">${CYCLE_SYMPTOMS.map(sym => `<button type="button" class="sym-chip" data-cy-sym="${esc(sym.id)}" aria-pressed="${todayLog.symptoms.includes(sym.id)}"><span>${sym.icon}</span><span>${esc(sym[L()])}</span></button>`).join('')}</div>
      <div class="actionrow" style="margin-top:12px"><button type="button" class="btn soft sm" id="cyAskAi" style="width:100%">${ico('s-chat')}${esc(tr('periodAskAi'))}</button></div>`;
    const logPane = `<div class="actionrow" style="margin:8px 0"><button type="button" class="btn sm" id="cyLogToday">${esc(tr('cycleLogToday'))}</button><input type="date" id="cyDateIn" class="rem-time" value="${tk}"><button type="button" class="btn soft sm" id="cyLogBtn">${esc(tr('add'))}</button></div>
      <div class="two" style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:10px 0">
        <div class="field" style="margin:0"><label for="cyLen">${esc(tr('cycleLength'))}</label><input id="cyLen" class="inp num" type="number" min="20" max="45" value="${_bdCtx.S.wellness.cycleLength || 28}"></div>
        <div class="field" style="margin:0"><label for="cyPLen">${esc(tr('periodLength'))}</label><input id="cyPLen" class="inp num" type="number" min="2" max="10" value="${_bdCtx.S.wellness.periodLength || 5}"></div>
      </div>
      ${starts.length ? `<h3 style="margin:12px 0 6px;font-size:.95rem">${esc(tr('cycleHistory'))}</h3><div class="mem-list">${starts.slice(0, 12).map(d => `<span class="mem-chip">${esc(d)}<button type="button" data-cy-rm="${esc(d)}">×</button></span>`).join('')}</div>` : `<p class="tiny muted">${esc(ar ? 'لا توجد تواريخ مسجّلة بعد.' : 'No start dates logged yet.')}</p>`}`;
    const guidePane = `<div class="module-card" id="medCycleGuide" style="margin:8px 0;display:grid;gap:6px"><b>${esc(mg.title)} (${esc(mg.days)})</b><p class="tiny"><b>${esc(ar ? 'الهرمونات:' : 'Hormones:')}</b> ${esc(mg.hormones)}</p><p class="tiny muted">${esc(mg.body)}</p><ul style="margin:0;padding-inline-start:1.2rem;font-size:.85rem">${mg.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${mg.redFlags?.length ? `<div class="tiny" style="padding:8px;border-radius:10px;background:color-mix(in srgb,var(--danger,#c04) 10%,var(--card-2))"><b>${esc(ar ? 'متى تستشيرين الطبيبة؟' : 'When to see a clinician?')}</b><ul style="margin:4px 0 0;padding-inline-start:1.1rem">${mg.redFlags.map(r => `<li>${esc(r)}</li>`).join('')}</ul></div>` : ''}<small class="tiny muted">${esc(mg.disclaimer)}</small></div>`;
    setSheetBody(`<h2>${ico('s-wellness')} ${esc(tr('wellnessMenu'))}</h2><p class="muted tiny">${esc(tr('cycleNote'))}</p>${tabsHtml}${activeTab === 'log' ? logPane : activeTab === 'guide' ? guidePane : todayPane}<div style="margin-top:12px"><button type="button" class="btn soft" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>`);
    if (bodyEl) bodyEl.scrollTop = prevScroll;
    $$('[data-cy-tab]').forEach(b => { b.onclick = () => { activeTab = b.dataset.cyTab; draw(); }; });
    $$('[data-cy-flow]').forEach(b => {
      b.onclick = () => {
        const cur = getTodayCycleLog(_bdCtx.S.wellness, tk).flow;
        _bdCtx.S.wellness = logCycleSymptoms(_bdCtx.S.wellness, tk, { flow: cur === b.dataset.cyFlow ? '' : b.dataset.cyFlow });
        save(); draw(); renderMsg();
      };
    });
    $$('[data-cy-sym]').forEach(b => {
      b.onclick = () => {
        const cur = getTodayCycleLog(_bdCtx.S.wellness, tk).symptoms;
        const id = b.dataset.cySym;
        _bdCtx.S.wellness = logCycleSymptoms(_bdCtx.S.wellness, tk, { symptoms: cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id] });
        save(); draw(); renderMsg();
      };
    });
    const logToday = $('#cyLogToday');
    if (logToday) logToday.onclick = () => { _bdCtx.S.wellness = logPeriodStart(_bdCtx.S.wellness, tk, { todayKey: tk }); save(); draw(); renderHero(); if (ui.tab === 'weekly') renderWeekly(); };
    const logBtn = $('#cyLogBtn');
    if (logBtn) logBtn.onclick = () => { const v = $('#cyDateIn')?.value; if (v) { _bdCtx.S.wellness = logPeriodStart(_bdCtx.S.wellness, v, { todayKey: tk }); save(); draw(); renderHero(); if (ui.tab === 'weekly') renderWeekly(); } };
    const cyLen = $('#cyLen');
    if (cyLen) cyLen.onchange = e => { _bdCtx.S.wellness.cycleLength = clamp(+e.target.value || 28, 20, 45); save(); draw(); };
    const cyPLen = $('#cyPLen');
    if (cyPLen) cyPLen.onchange = e => { _bdCtx.S.wellness.periodLength = clamp(+e.target.value || 5, 2, 10); save(); draw(); if (ui.tab === 'weekly') renderWeekly(); };
    $$('[data-cy-rm]').forEach(b => { b.onclick = () => { _bdCtx.S.wellness = removePeriodStart(_bdCtx.S.wellness, b.dataset.cyRm); save(); draw(); renderHero(); if (ui.tab === 'weekly') renderWeekly(); }; });
    const askAi = $('#cyAskAi');
    if (askAi) askAi.onclick = () => openAiSheet(ar ? 'ساعديني أنظم يومي بلطف على حسب مرحلة الدورة وأعراضي اليوم' : 'Help me plan my day gently based on my cycle phase and symptoms today');
  };
  openSheet('<div></div>', { type: 'wellness' });
  draw();
}

/* ============ AI-Co-Designed 1-Page A4 Printable PDF Studio ============ */
function buildPrintableContext() {
  const tk = tKey();
  const cObj = findCountry(_bdCtx.S.profile.countryCode, L());
  const cityLabel = _bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city || (cObj ? cObj.defaultCity : '');
  return {
    lang: L(),
    dateKey: tk,
    name: _bdCtx.S.name || '',
    dateText: fmtDate(tk, L()),
    locationText: cObj ? `${cityLabel}, ${cObj.name}` : cityLabel,
    flagHtml: cObj ? safeFlagHTML(cObj.code, cObj.name, 20) : '',
    weather: _bdCtx.S.weatherCache,
    cycle: _bdCtx.S.wellness?.cycleEnabled === true ? getCycleStatus(_bdCtx.S.wellness, tk, L()) : null
  };
}
function buildMappedStateForPrintable() {
  const tk = tKey();
  const d = _bdCtx.S.days?.[tk];
  if (!d) return _bdCtx.S;
  const mappedGoals = (d.goals || []).map(g => ({ ...g, start: g.atTime || g.time || g.start || '' }));
  const mappedAppts = getAppointments(tk).map(a => ({ ...a, start: a.startTime || a.start || '', end: a.endTime || a.end || '' }));
  return { ..._bdCtx.S, days: { ...(_bdCtx.S.days || {}), [tk]: { ...d, goals: mappedGoals, appointments: mappedAppts } } };
}
function openPrintableStudio() {
  if (!_bdCtx.S.printable || typeof _bdCtx.S.printable !== 'object') { _bdCtx.S.printable = defPrintable(L()); }
  const themes = [ ['rose', tr('printThemeRose')], ['sage', tr('printThemeSage')], ['lavender', tr('printThemeLavender')], ['ink-saver', tr('printThemeInk')] ];
  const layouts = [ ['daily', tr('printLayoutDaily')], ['study', tr('printLayoutStudy')], ['wellness', tr('printLayoutWellness')], ['minimal', tr('printLayoutMinimal')] ];
  const computeCurveValues = (days, tk) => Array.from({ length: days }, (_, i) => {
    const dk = addDays(tk, i - (days - 1));
    const dd = _bdCtx.S.days?.[dk];
    if (!dd) return null;
    const st = dayStats(dd);
    return st?.n ? round(st.pct || 0) : null;
  });
  const getActiveGoals = (tk) => [...(_bdCtx.S.habitRules || []).map(r => r.title || r.t), ...((_bdCtx.S.days?.[tk]?.goals) || []).map(g => g.t)].filter(Boolean);
  const draw = () => {
    const tk = tKey();
    const lang = L();
    const p = _bdCtx.S.printable;
    const ctx = buildPrintableContext();
    const v10TplId = ui.printTemplateV10 || '';
    const v10Tpl = v10TplId ? PRINT_TEMPLATES_V10.find(x => x.id === v10TplId) : null;
    const activeGoals = getActiveGoals(tk);
    const a4Html = v10Tpl
      ? renderPrintableTemplateA4({ templateId: v10Tpl.id, lang, title: p.title || '', goals: activeGoals, monthLabel: fmtDate(tk, lang), values: v10Tpl.id === 'calm_daily' ? [] : computeCurveValues(v10Tpl.days, tk), includeCycle: Boolean(p.includeCycle && _bdCtx.S.wellness?.cycleEnabled) })
      : renderPrintableA4HTML(p, ctx);
    const msgs = ui.printChat;
    const cycleOn = _bdCtx.S.wellness?.cycleEnabled === true;
    setSheetBody(` <div class="ai-head-row"> ${ico('s-print')} <div style="min-width:0"><h2 style="margin:0">${esc(tr('printStudioTitle'))}</h2><p class="muted tiny">${esc(tr('printStudioSub'))}</p></div> </div>
      <div class="art-banner sm"><img src="./images/print-hero.webp" alt="A4 Printable Studio" width="480" height="300" decoding="async"><span class="art-banner-badge">A4 · ${esc(tr('printBtn'))}</span></div>
      <div class="print-studio-grid"> <div class="a4-preview-frame" id="a4PreviewFrame">${a4Html}</div> <div class="print-controls"> <div>
            <div class="tiny muted" style="margin-bottom:4px;font-weight:700">${esc(L() === 'ar' ? 'الألوان' : 'Theme')}</div> <div class="print-pill-row">
              ${themes.map(([id, label]) => `<button type="button" class="tab" data-p-theme="${id}" aria-pressed="${p.theme === id}">${esc(label)}</button>`).join('')} </div> </div> <div>
            <div class="tiny muted" style="margin-bottom:4px;font-weight:700">${esc(L() === 'ar' ? 'القالب' : 'Layout')}</div> <div class="print-pill-row" style="margin-bottom:6px"><button type="button" class="tab" data-pv10="" aria-pressed="${!ui.printTemplateV10}">${esc(L()==='ar'?'يومي كلاسيكي':'Classic Daily')}</button>${PRINT_TEMPLATES_V10.map(tp=>`<button type="button" class="tab" data-pv10="${tp.id}" aria-pressed="${ui.printTemplateV10===tp.id}">${tp.icon} ${esc(L()==='ar'?tp.ar:tp.en)}</button>`).join('')}</div><div class="print-pill-row">
              ${layouts.map(([id, label]) => `<button type="button" class="tab" data-p-layout="${id}" aria-pressed="${p.layout === id}">${esc(label)}</button>`).join('')} </div> </div> <div class="print-checks">
            <label><input type="checkbox" data-p-flag="includeWeather" ${p.includeWeather !== false ? 'checked' : ''}> ${esc(tr('printWeather'))}</label>
            <label><input type="checkbox" data-p-flag="includeWater" ${p.includeWater !== false ? 'checked' : ''}> ${esc(tr('printWater'))}</label>
            <label><input type="checkbox" data-p-flag="includeMood" ${p.includeMood !== false ? 'checked' : ''}> ${esc(tr('printMood'))}</label>
            <label><input type="checkbox" data-p-flag="includeGratitude" ${p.includeGratitude !== false ? 'checked' : ''}> ${esc(tr('printGratitude'))}</label>
            ${cycleOn ? `<label><input type="checkbox" data-p-flag="includeCycle" ${p.includeCycle ? 'checked' : ''}> ${esc(tr('printCycle'))}</label>` : ''} </div> <div class="actionrow" style="flex-wrap:wrap">
            <button type="button" class="btn soft sm" id="printSyncBtn">${ico('s-sync')}${esc(tr('printSyncToday'))}</button>
            <button type="button" class="btn sm" id="printDownloadPdfBtn">📥 ${esc(L()==='ar'?'حفظ PDF':'Save PDF')}</button>
            <button type="button" class="btn soft sm" id="printSharePdfBtn">📤 ${esc(L()==='ar'?'مشاركة PDF':'Share PDF')}</button>
            <button type="button" class="btn soft sm" id="printExportBtn">${ico('s-print')}${esc(L()==='ar'?'طباعة':'Print')}</button> </div> <p class="tiny muted">${esc(tr('printSinglePageNote'))}</p>
          <div style="border-top:1px solid var(--line);padding-top:10px;display:grid;gap:8px">
            <div style="display:flex;align-items:center;gap:8px"><img class="bloomie-avatar" src="${esc(companionAvatarSrc())}" alt="BloomDay AI" width="28" height="28" style="width:28px;height:28px"><b style="font-size:.9rem">${esc(companionTitle())}</b></div>
            <div class="ai-chips"> ${['printQuick1', 'printQuick2', 'printQuick3', 'printQuick4'].map(k => `<button type="button" class="ai-chip" data-pq="${esc(tr(k))}">${esc(tr(k))}</button>`).join('')} </div>
            <div class="print-chat-box" id="printChatBox">
              ${msgs.length ? msgs.map(m => `<div class="ai-bubble ${m.role === 'user' ? 'user' : 'assistant'}" style="padding-inline-end:14px">${esc(m.text)}</div>`).join('') : `<p class="tiny muted" style="margin:4px">${esc(tr('printAiWelcome'))}</p>`}
            </div> <div class="ai-compose"> <input id="printChatIn" class="inp" maxlength="600" placeholder="${esc(tr('printChatPh'))}" style="min-height:42px;font-size:.88rem">
              <button type="button" class="btn sm" id="printChatSend">${esc(tr('aiSend'))}</button> </div> </div> </div> </div> `);
    const pBox = $('#printChatBox');
    if (pBox) pBox.scrollTop = pBox.scrollHeight;
    $$('[data-pv10]').forEach(b => { b.onclick = () => { ui.printTemplateV10 = b.dataset.pv10 || ''; draw(); }; });
    $$('[data-p-theme]').forEach(b => { b.onclick = () => { _bdCtx.S.printable = applyPrintablePatch(_bdCtx.S.printable, { theme: b.dataset.pTheme }); save(); draw(); }; });
    $$('[data-p-layout]').forEach(b => { b.onclick = () => { _bdCtx.S.printable = applyPrintablePatch(_bdCtx.S.printable, { layout: b.dataset.pLayout }); save(); draw(); }; });
    $$('[data-p-flag]').forEach(cb => {
      cb.onchange = () => { _bdCtx.S.printable = applyPrintablePatch(_bdCtx.S.printable, { [cb.dataset.pFlag]: Boolean(cb.checked) }); save(); draw(); };
    });
    $('#printSyncBtn').onclick = () => {
      _bdCtx.S.printable = syncPrintableFromState(buildMappedStateForPrintable(), _bdCtx.S.weatherCache, tKey(), L());
      saveNow(); draw();
      toast(L() === 'ar' ? 'تمت مزامنة أهداف ومواعيد اليوم ♡' : 'Synced today’s goals & appointments ♡');
    };
    const buildPdfData = () => {
      const tk = tKey();
      const lang = L();
      const printableCfg = _bdCtx.S.printable || defPrintable(lang);
      const synced = syncPrintableFromState(buildMappedStateForPrintable(), _bdCtx.S.weatherCache, tk, lang);
      const tpl = ui.printTemplateV10 ? PRINT_TEMPLATES_V10.find(x => x.id === ui.printTemplateV10) : null;
      const day = _bdCtx.S.days?.[tk] || {};
      const rev = day.review || {};
      const moodMap = lang === 'ar' ? { 1: 'صعب', 2: 'عادي', 3: 'كويس', 4: 'جميل', 5: 'رائع' } : { 1: 'Hard', 2: 'Okay', 3: 'Good', 4: 'Lovely', 5: 'Amazing' };
      const cObj = findCountry(_bdCtx.S.profile?.countryCode, lang);
      const cityLabel = _bdCtx.S.profile?.cityDisplay || _bdCtx.S.profile?.city || (cObj ? cObj.defaultCity : '');
      const locationText = cObj ? `${cityLabel}, ${cObj.name}` : cityLabel;
      const showChart = Boolean(tpl && tpl.id !== 'calm_daily');
      return {
        ...printableCfg,
        ...synced,
        title: tpl ? (lang === 'ar' ? tpl.ar : tpl.en) : (printableCfg.title || synced.title),
        subtitle: tpl ? (fmtDate(tk, lang) || printableCfg.subtitle) : (printableCfg.subtitle || synced.subtitle),
        dateKey: tk,
        dateText: fmtDate(tk, lang),
        locationText,
        monthLabel: fmtDate(tk, lang),
        mood: rev.mood ? moodMap[rev.mood] || '' : '',
        energy: rev.mood || null,
        notes: day.notes || day.note || rev.text || synced.notesHint || '',
        days: tpl?.days || 1,
        values: showChart ? computeCurveValues(tpl.days, tk) : [],
        showChart,
        templateId: tpl ? tpl.id : (printableCfg.layout || 'daily'),
        templateTitle: tpl ? (lang === 'ar' ? tpl.ar : tpl.en) : printableCfg.title,
        goals: getActiveGoals(tk),
        cycle: (printableCfg.includeCycle && _bdCtx.S.wellness?.cycleEnabled) ? getCycleStatus(_bdCtx.S.wellness, tk, lang) : null
      };
    };
    const dlPdf = $('#printDownloadPdfBtn');
    if (dlPdf) dlPdf.onclick = async () => {
      try {
        const res = await exportPlannerPdf({ templateData: buildPdfData(), mode: 'download', lang: L(), toast });
        if (res?.ok && !res?.toasted) toast(L() === 'ar' ? 'تم تجهيز وحفظ ملف PDF الحقيقي ♡' : 'Real PDF saved ♡');
        else if (!res?.ok && !res?.cancelled) {
          console.error('[BloomDay PDF] Download failed result:', res);
          toast(L() === 'ar' ? 'تعذّر إنشاء PDF الآن' : 'Could not build PDF right now');
        }
      } catch (err) {
        console.error('[BloomDay PDF] Download error:', err);
        toast(L() === 'ar' ? 'تعذّر إنشاء PDF الآن' : 'Could not build PDF right now');
      }
    };
    const shPdf = $('#printSharePdfBtn');
    if (shPdf) shPdf.onclick = async () => {
      try {
        const res = await exportPlannerPdf({ templateData: buildPdfData(), mode: 'share', lang: L(), toast });
        if (!res?.ok && !res?.cancelled) {
          console.error('[BloomDay PDF] Share failed result:', res);
          toast(L() === 'ar' ? 'تعذّر مشاركة PDF الآن' : 'Could not share PDF right now');
        }
      } catch (err) {
        console.error('[BloomDay PDF] Share error:', err);
        toast(L() === 'ar' ? 'تعذّر مشاركة PDF الآن' : 'Could not share PDF right now');
      }
    };
    $('#printExportBtn').onclick = async () => {
      const tk = tKey();
      const lang = L();
      if (isNativeApp()) {
        try {
          const res = await exportPlannerPdf({ templateData: buildPdfData(), mode: 'print', lang, toast });
          if (!res?.ok && !res?.cancelled) {
            console.error('[BloomDay PDF] Native print failed result:', res);
            toast(lang === 'ar' ? 'الطباعة غير متاحة الآن' : 'Printing is unavailable right now');
          }
        } catch (err) {
          console.error('[BloomDay PDF] Native print error:', err);
          toast(lang === 'ar' ? 'الطباعة غير متاحة الآن' : 'Printing is unavailable right now');
        }
        return;
      }
      const tpl = ui.printTemplateV10 ? PRINT_TEMPLATES_V10.find(x => x.id === ui.printTemplateV10) : null;
      const freshHtml = tpl
        ? renderPrintableTemplateA4({ templateId: tpl.id, lang, title: _bdCtx.S.printable.title || '', goals: getActiveGoals(tk), monthLabel: fmtDate(tk, lang), values: tpl.id === 'calm_daily' ? [] : computeCurveValues(tpl.days, tk), includeCycle: Boolean(_bdCtx.S.printable.includeCycle && _bdCtx.S.wellness?.cycleEnabled) })
        : renderPrintableA4HTML(_bdCtx.S.printable, buildPrintableContext());
      const ok = triggerSinglePagePrint(freshHtml, { lang, dir: lang === 'ar' ? 'rtl' : 'ltr', title: _bdCtx.S.printable.title || 'BloomDay Daily Planner' });
      if (!ok) toast(lang === 'ar' ? 'الطباعة غير مدعومة في هذا المتصفح' : 'Printing is unavailable in this browser');
    };
    const sendDesign = async (override) => {
      const inp = $('#printChatIn');
      const prompt = String(override ?? inp?.value ?? '').trim();
      if (!prompt) return;
      if (inp) inp.value = '';
      ui.printChat.push({ role: 'user', text: prompt });
      draw();
      const sendBtn = $('#printChatSend');
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = tr('aiThinking'); }
      const res = await askAiCompanion(prompt, _bdCtx.S, _bdCtx.S.weatherCache, buildNowInfo(), getApiBase(), { mode: 'printable', state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
      if (Array.isArray(res.actions) && res.actions.length) { executeAiActions(res.actions); }
      ui.printChat.push({ role: 'assistant', text: res.text });
      saveNow();
      if (_bdCtx.sheetState?.type === 'printable') draw();
    };
    $('#printChatSend').onclick = () => sendDesign();
    $('#printChatIn').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sendDesign(); } });
    $$('[data-pq]').forEach(b => { b.onclick = () => sendDesign(b.dataset.pq); });
  };
  openSheet('<div></div>', { type: 'printable', wide: true });
  draw();
}

/* ============ Feedback & Owner Insights Sheets ============ */
async function flushPendingFeedback() {
  if (_bdCtx.S.localOnly !== false) return;
  if (!Array.isArray(_bdCtx.S.pendingFeedback) || !_bdCtx.S.pendingFeedback.length) return;
  const keep = [];
  for (const item of _bdCtx.S.pendingFeedback) { const r = await submitFeedback(item, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} }); if (!r.ok) keep.push(item); }
  if (keep.length !== _bdCtx.S.pendingFeedback.length) { _bdCtx.S.pendingFeedback = keep; void writeDevice(); }
}

function openFeedbackSheet() {
  const catNames = tr('fbCatNames');
  const surfaceNames = tr('fbSurfaces');
  const opts = [['auto', tr('fbAuto')], ...Object.entries(catNames)];
  const surfaceOpts = Object.entries(surfaceNames && typeof surfaceNames === 'object' ? surfaceNames : { general: 'General' });
  let selectedRating = 0;
  openSheet(` <h2>${ico('s-feedback')} ${esc(tr('fbTitle'))}</h2> <p class="muted tiny">${esc(tr('fbSub'))}</p> <div class="field"> <label>${esc(tr('fbRatingLabel'))}</label>
      <div class="fb-stars" role="group" aria-label="${esc(tr('fbRatingLabel'))}">
        ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="fb-star" data-fb-star="${n}" aria-pressed="false" aria-label="${n}/5">${ico('s-star-fill')}</button>`).join('')} </div> </div>
    <div class="field"><label for="fbSurface">${esc(tr('fbSurfaceLabel'))}</label> <select id="fbSurface" class="inp">${surfaceOpts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('')}</select> </div>
    <div class="field"><label for="fbCat">${esc(tr('fbCategory'))}</label> <select id="fbCat" class="inp">${opts.map(([v, label]) => `<option value="${esc(v)}">${esc(label)}</option>`).join('')}</select> </div>
    <div class="field"><textarea id="fbText" class="inp" rows="4" maxlength="2000" placeholder="${esc(tr('fbPh'))}"></textarea></div>
    <div class="actionrow"><button type="button" class="btn" id="fbSendBtn">${esc(tr('fbSend'))}</button></div> `, { type: 'feedback' });
  $$('[data-fb-star]').forEach(b => {
    b.onclick = () => {
      const val = +b.dataset.fbStar;
      selectedRating = selectedRating === val ? 0 : val;
      $$('[data-fb-star]').forEach(s => s.setAttribute('aria-pressed', (+s.dataset.fbStar) <= selectedRating ? 'true' : 'false'));
    };
  });
  $('#fbSendBtn').onclick = async () => {
    const text = $('#fbText').value.trim();
    if (!text) return;
    const category = $('#fbCat').value || 'auto';
    const surface = $('#fbSurface').value || 'general';
    const payload = { syncId: _bdCtx.S.syncId, lang: L(), text, category, ...(selectedRating > 0 ? { rating: selectedRating } : {}), surface };
    const r = await submitFeedback(payload, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
    closeSheet();
    if (r.ok) { const catLabel = catNames[r.category] || r.category; toast(tr('fbThanks', { cat: catLabel })); } else { _bdCtx.S.pendingFeedback.push(payload); void writeDevice(); toast(tr('fbOffline')); }
  };
}

function openOwnerInsightsSheet() {
  openSheet(` <h2>${esc(tr('ownerTitle'))}</h2> <div class="field"><label for="ownerTok">${esc(tr('ownerTokenLabel'))}</label><input id="ownerTok" type="password" class="inp" autocomplete="off"></div>
    <div class="actionrow"><button type="button" class="btn sm" id="ownerLoadBtn">${esc(tr('ownerLoad'))}</button></div> <div id="ownerOut" style="margin-top:14px"></div> `, { type: 'owner', wide: true });
  $('#ownerLoadBtn').onclick = async () => {
    const tok = $('#ownerTok').value.trim();
    const out = $('#ownerOut');
    let data = null;
    try {
      const res = await fetch(`${getApiBase()}/api/admin/feedback-summary`, {
        method: 'GET',
        headers: { 'x-admin-token': tok },
        signal: AbortSignal.timeout ? AbortSignal.timeout(9000) : undefined
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch {
      out.innerHTML = `<p class="tiny" style="color:#A23B55">${esc(tr('ownerAuthErr'))}</p>`;
      return;
    }
    if (!data?.ok) { out.innerHTML = `<p class="tiny" style="color:#A23B55">${esc(tr('ownerAuthErr'))}</p>`; return; }
    const total = Number(data.total || 0);
    const categories = Array.isArray(data.categories) ? data.categories : [];
    const topThemes = Array.isArray(data.topThemes) ? data.topThemes : [];
    const recent = Array.isArray(data.recent) ? data.recent : [];
    const ov = data.overview && typeof data.overview === 'object' ? data.overview : {};
    const users = ov.users && typeof ov.users === 'object' ? ov.users : {};
    const sent = ov.sentimentBreakdown && typeof ov.sentimentBreakdown === 'object' ? ov.sentimentBreakdown : { positive: 0, neutral: 0, negative: 0 };
    const sentTotal = Math.max(1, (sent.positive || 0) + (sent.neutral || 0) + (sent.negative || 0));
    const emPulse = ov.emotionPulse && typeof ov.emotionPulse === 'object' ? Object.entries(ov.emotionPulse).sort((a, b) => b[1] - a[1]) : [];
    const vg = users.voiceGenderPref || {};
    const langs = Object.entries(users.byLang || {});
    const countries = Array.isArray(users.topCountries) ? users.topCountries : [];
    const catNames = tr('fbCatNames');
    out.innerHTML = ` <div class="actionrow" style="margin-bottom:8px"> <button type="button" class="btn soft sm" id="ownerExportJsonBtn">${ico('s-save')}${esc(tr('ownerExportJson'))}</button>
        <button type="button" class="btn soft sm" id="ownerExportCsvBtn">${ico('s-save')}${esc(tr('ownerExportCsv'))}</button> </div> <div class="owner-kpis">
        <div class="owner-kpi"><b class="num">${Number(users.totalSynced || 0)}</b><span>${esc(tr('ownerUsers'))}</span></div>
        <div class="owner-kpi"><b class="num">${ov.avgRating !== null && ov.avgRating !== undefined ? `${ov.avgRating}/5` : '—'}</b><span>${esc(tr('ownerAvgRating'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(ov.aiRequestsToday || 0)}</b><span>${esc(tr('ownerAiToday'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(users.studyUsers || 0)}</b><span>${esc(tr('studyBtn'))}</span></div>
        <div class="owner-kpi"><b class="num">${Number(users.printableUsers || 0)}</b><span>${esc(tr('printBtn'))}</span></div> </div> <div class="owner-subgrid"> <div class="owner-box"> <h4>${esc(tr('ownerSentiment'))}</h4>
          <div class="sentiment-bar"> <i class="pos" style="width:${((sent.positive || 0) / sentTotal * 100).toFixed(1)}%"></i> <i class="neu" style="width:${((sent.neutral || 0) / sentTotal * 100).toFixed(1)}%"></i>
            <i class="neg" style="width:${((sent.negative || 0) / sentTotal * 100).toFixed(1)}%"></i> </div> <span class="tiny muted">+${sent.positive || 0} · ~${sent.neutral || 0} · -${sent.negative || 0}</span> </div>
        <div class="owner-box"> <h4>${esc(tr('ownerVoices'))}</h4> <div class="tiny">${esc(tr('voiceFemale'))}: <b>${vg.female || 0}</b> · ${esc(tr('voiceMale'))}: <b>${vg.male || 0}</b> · —: <b>${vg.unset || 0}</b></div>
          ${langs.length ? `<div class="tiny muted">${langs.map(([l, c]) => `${esc(l.toUpperCase())}: ${c}`).join(' · ')}</div>` : ''}
          ${countries.length ? `<div class="tiny muted">${countries.slice(0, 6).map(x => `${esc(x.countryCode)}: ${x.count}`).join(' · ')}</div>` : ''} </div> </div>
      ${emPulse.length ? `<h3 style="margin:10px 0 4px;font-size:.93rem">${esc(tr('ownerEmotions'))}</h3><div class="emotion-pills">${emPulse.slice(0, 10).map(([em, c]) => `<span class="mem-chip">${esc(em)} (${c})</span>`).join('')}</div>` : ''}
      ${!total ? `<p class="muted">${esc(tr('ownerEmpty'))}</p>` : ` <p style="margin-top:10px"><b>${esc(tr('ownerTotal', { n: total }))}</b></p> <div class="fb-list">
          ${categories.map(c => `<div class="fb-row"><span>${esc(catNames[c.category] || c.category)}</span><div class="fb-bar"><i style="width:${c.pct}%"></i></div><span class="tiny num">${c.count} (${c.pct}%)</span></div>`).join('')}
        </div> ${topThemes.length ? `<div class="mem-list">${topThemes.map(th => `<span class="mem-chip">#${esc(th.theme)} (${th.count})</span>`).join('')}</div>` : ''}
        <h3 style="margin:12px 0 6px;font-size:.95rem">${esc(L() === 'ar' ? 'آخر المقترحات' : 'Latest requests')}</h3>
        <div style="display:grid;gap:6px">${recent.slice(0, 15).map(it => `<div class="subtle-row" style="flex-direction:column;align-items:flex-start;gap:2px"><span class="tiny muted">${esc(catNames[it.category] || it.category)} · ${esc(it.lang)}</span><span>${esc(it.message)}</span></div>`).join('')}</div>
      `} `;
    $('#ownerExportJsonBtn').onclick = () => {
      downloadBlobFile(`bloomday-insights-${tKey()}.json`, JSON.stringify(data, null, 2), 'application/json');
    };
    $('#ownerExportCsvBtn').onclick = () => {
      const header = ['category', 'lang', 'created_at', 'message'].map(csvSafeCell).join(',');
      const rows = recent.map(it => [ it.category || '', it.lang || '', it.created_at || it.createdAt || '', it.message || '' ].map(csvSafeCell).join(','));
      downloadBlobFile(`bloomday-feedback-${tKey()}.csv`, '\uFEFF' + [header, ...rows].join('\r\n'), 'text/csv;charset=utf-8');
    };
  };
}

/* ============ Location Picker Sheet (Auto-Collapsing Pickers, Real Flags & All Subdivisions) ============ */
function bindCountryCityPicker({
  countryPickedSel, countryBodySel, countrySearchSel, countryListSel,
  cityPickedSel, cityBodySel, cityInputSel, cityListSel,
  livePreviewSel, countryCountSel, tzPreviewSel, onSelect
}) {
  const cPicked = countryPickedSel ? $(countryPickedSel) : null;
  const cBody = countryBodySel ? $(countryBodySel) : null;
  const cSearch = $(countrySearchSel), cList = $(countryListSel);
  const cityPicked = cityPickedSel ? $(cityPickedSel) : null;
  const cityBody = cityBodySel ? $(cityBodySel) : null;
  const cityInp = $(cityInputSel), cityList = $(cityListSel);
  const liveEl = livePreviewSel ? $(livePreviewSel) : null;
  const countEl = countryCountSel ? $(countryCountSel) : null;
  const tzPrev = tzPreviewSel ? $(tzPreviewSel) : null;
  const allCountries = getSortedCountries(L());
  let cityTimer = null;
  let cityDirty = false;
  let lastCityResults = [];
  let destroyed = false;
  let weatherSeq = 0;
  let searchSeq = 0;
  let liveWeather = null;
  let liveWeatherLoading = false;
  let clockInterval = null;
  let countryExpanded = !_bdCtx.S.profile?.countryCode;
  let cityExpanded = !(_bdCtx.S.profile?.cityDisplay || _bdCtx.S.profile?.city);
  if (countEl) countEl.textContent = tr('countryCount', { n: allCountries.length });
  const destroy = () => { destroyed = true; clearTimeout(cityTimer); if (clockInterval) { clearInterval(clockInterval); clockInterval = null; } };
  const renderPickedRows = () => {
    const cObj = findCountry(_bdCtx.S.profile.countryCode, L());
    const cityName = _bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city || (cObj ? cObj.defaultCity : '');
    if (cPicked) {
      cPicked.innerHTML = cObj ? ` <div class="picked-row"> <div class="picked-main">${safeFlagHTML(cObj.code, cObj.name)}<div class="picked-meta"><b>${esc(cObj.name)}</b><small>${esc(tr('selectedCountry'))}</small></div></div>
          <button type="button" class="picked-change" id="${esc(cPicked.id)}_btn">${esc(countryExpanded ? tr('close') : tr('changeBtn'))}</button> </div>` : '';
      const cBtn = cPicked.querySelector('button');
      if (cBtn) cBtn.onclick = () => { countryExpanded = !countryExpanded; syncCollapseUI(); if (countryExpanded) { drawCountries(true); cSearch?.focus(); } };
    }
    if (cityPicked) {
      cityPicked.innerHTML = ` <div class="picked-row"> <div class="picked-main">${ico('s-pin')}<div class="picked-meta"><b>${esc(cityName || '—')}</b><small>${esc(_bdCtx.S.profile.tz || 'UTC')}</small></div></div>
          <button type="button" class="picked-change" id="${esc(cityPicked.id)}_btn">${esc(cityExpanded ? tr('close') : tr('changeBtn'))}</button> </div>`;
      const ciBtn = cityPicked.querySelector('button');
      if (ciBtn) ciBtn.onclick = () => { cityExpanded = !cityExpanded; syncCollapseUI(); if (cityExpanded) { drawLocalCities(''); cityInp?.focus(); } };
    }
  };
  const syncCollapseUI = () => { if (cBody) cBody.hidden = !countryExpanded; if (cityBody) cityBody.hidden = !cityExpanded; renderPickedRows(); };
  const renderLivePreview = () => {
    if (destroyed || !liveEl || !liveEl.isConnected) return;
    const pTz = _bdCtx.S.profile.tz || 'UTC';
    const p = nowParts(pTz);
    const clk = fmtClock(p, L());
    const dateStr = fmtDate(todayKey(pTz), L());
    const cObj = findCountry(_bdCtx.S.profile.countryCode, L());
    const cityName = _bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city || (cObj ? cObj.defaultCity : '');
    const flagHtml = cObj ? safeFlagHTML(cObj.code, cObj.name) : ico('s-pin');
    const wHtml = liveWeather?.current
      ? (() => {
        const wi = describeWeather(liveWeather.current.code, liveWeather.current.isDay, L());
        return `<span class="plc-weather">${weatherImgTag(wi, 'weather-art-md')}<span class="num">${liveWeather.current.temp}°</span><span>${esc(wi.label)}</span><span class="muted">· ${esc(tr('humidity', { h: liveWeather.current.humidity }))}</span></span>`;
      })()
      : `<span class="plc-weather muted">${esc(liveWeatherLoading ? tr('weatherLoading') : tr('weatherUnavailable'))}</span>`;
    liveEl.innerHTML = ` <div class="plc-head"> <div class="plc-loc"> <small>${esc(tr('liveNowPreview', { city: cityName }))}</small>
          <b style="display:flex;align-items:center;gap:6px">${flagHtml}<span>${esc(cityName)}${cObj ? `, ${esc(cObj.name)}` : ''}</span></b> </div> <div class="plc-clock-wrap">
          <div class="plc-clock" data-live-clock>${clk.t}<small>:${clk.s}</small><span class="ap">${clk.ap}</span></div> <small class="tiny muted">${esc(tr('localTimeNow'))}</small> </div> </div> <div class="plc-meta">
        <span data-live-date>${esc(dateStr)} · ${esc(pTz)}</span> ${wHtml} </div> `;
  };
  const tickLiveClock = () => {
    if (destroyed || !liveEl || !liveEl.isConnected) { destroy(); return; }
    const pTz = _bdCtx.S.profile.tz || 'UTC';
    const clk = fmtClock(nowParts(pTz), L());
    const clkEl = liveEl.querySelector('[data-live-clock]');
    if (clkEl) clkEl.innerHTML = `${clk.t}<small>:${clk.s}</small><span class="ap">${clk.ap}</span>`;
    const dateEl = liveEl.querySelector('[data-live-date]');
    if (dateEl) dateEl.textContent = `${fmtDate(todayKey(pTz), L())} · ${pTz}`;
  };
  const refreshLiveWeather = async () => {
    if (destroyed || !liveEl) return;
    const lat = Number(_bdCtx.S.profile.lat), lon = Number(_bdCtx.S.profile.lon), tzVal = _bdCtx.S.profile.tz || 'auto';
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    const cached = _bdCtx.S.weatherCache;
    const matchesCached = cached && cached.current && Math.abs(Number(cached.lat) - lat) < 0.05 && Math.abs(Number(cached.lon) - lon) < 0.05;
    const seq = ++weatherSeq;
    if (matchesCached && cached.fetchedAt && (Date.now() - cached.fetchedAt < 15 * 60 * 1000)) {
      liveWeather = cached;
      liveWeatherLoading = false;
      renderLivePreview();
      return;
    }
    liveWeather = matchesCached ? cached : null;
    liveWeatherLoading = true;
    renderLivePreview();
    try {
      const w = await fetchWeather(lat, lon, tzVal, getApiBase());
      if (destroyed || seq !== weatherSeq) return;
      _bdCtx.S.weatherCache = w;
      void writeDevice();
      if (ui.tab === 'today') { renderWeatherCard(); renderSuggestions(); }
      liveWeather = w;
      liveWeatherLoading = false;
      renderLivePreview();
    } catch { if (destroyed || seq !== weatherSeq) return; liveWeatherLoading = false; renderLivePreview(); }
  };
  const drawCountries = (scrollSelected = false) => {
    const q = norm(cSearch.value);
    const items = allCountries.filter(c => !q || norm(c.name).includes(q) || norm(c.en).includes(q) || norm(c.ar).includes(q) || c.code.toLowerCase() === q);
    cList.innerHTML = items.map(c => ` <button type="button" class="picker-item" data-cc="${c.code}" aria-selected="${_bdCtx.S.profile.countryCode === c.code}"> ${safeFlagHTML(c.code, c.name)}<span>${esc(c.name)}</span><small>${esc(c.defaultCity)}</small> </button> `).join('');
    if (scrollSelected && !q) { const sel = cList.querySelector('[aria-selected="true"]'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: 'nearest' }); }
  };
  const renderCombinedCities = (localHits, remoteHits = []) => {
    if (!cityList || !cityList.isConnected) return;
    const seen = new Set();
    const merged = [];
    for (const c of localHits) {
      const key = norm(c.en || c.name);
      if (key && !seen.has(key)) { seen.add(key); merged.push({ ...c, displayName: c.name, sub: c.en && c.en !== c.name ? c.en : c.tz, local: true }); }
    }
    for (const r of remoteHits) {
      const key = norm(r.name);
      if (key && !seen.has(key)) {
        seen.add(key);
        merged.push({ ...r, displayName: r.admin1 ? `${r.name}, ${r.admin1}` : r.name, sub: r.tz, local: false });
      }
    }
    lastCityResults = merged;
    const curDispN = norm(_bdCtx.S.profile.cityDisplay || '');
    const curCityN = norm(_bdCtx.S.profile.city || '');
    cityList.innerHTML = merged.length ? merged.map((r, i) => {
      const isSel = (curCityN && curCityN === norm(r.en || r.name)) || (curDispN && curDispN === norm(r.name));
      return `<button type="button" class="picker-item" data-city-idx="${i}" aria-selected="${Boolean(isSel)}"> <span>📍</span><span>${esc(r.displayName)}</span><small>${esc(r.sub || '')}</small> </button>`;
    }).join('') : `<p class="tiny muted" style="padding:10px;text-align:center">${esc(tr('allGovsHint'))}</p>`;
    cityList.onclick = ev => {
      const b = ev.target.closest('[data-city-idx]'); if (!b) return;
      const pickCity = merged[+b.dataset.cityIdx]; if (!pickCity) return;
      applyCityResult(pickCity);
    };
  };
  const drawLocalCities = (q = '') => { const hits = searchLocalCities(_bdCtx.S.profile.countryCode, q, L()); renderCombinedCities(hits, []); return hits; };
  const applyCityResult = (pickCity) => {
    const cc = pickCity.countryCode || _bdCtx.S.profile.countryCode;
    const major = findMajorCity(cc, pickCity.en || pickCity.name, L());
    _bdCtx.S.profile = {
      isAdult18Plus: _bdCtx.S.profile.isAdult18Plus === true,
      countryCode: cc,
      city: major ? major.en : (pickCity.en || pickCity.name),
      cityDisplay: major ? major.name : pickCity.name,
      lat: pickCity.lat,
      lon: pickCity.lon,
      tz: pickCity.tz || _bdCtx.S.profile.tz
    };
    if (cityInp) cityInp.value = _bdCtx.S.profile.cityDisplay;
    cityDirty = false;
    cityExpanded = false;
    if (tzPrev) tzPrev.textContent = tr('obTzPreview', { tz: _bdCtx.S.profile.tz });
    syncCollapseUI();
    refreshLiveWeather();
    onSelect && onSelect(_bdCtx.S.profile);
  };
  cSearch.addEventListener('input', () => drawCountries(false));
  cList.onclick = e => {
    const b = e.target.closest('[data-cc]'); if (!b) return;
    const c = findCountry(b.dataset.cc, L()); if (!c) return;
    const majors = getMajorCities(c.code, L());
    const defMajor = majors.find(x => norm(x.en) === norm(c.defaultCityEn)) || null;
    _bdCtx.S.profile = {
      isAdult18Plus: _bdCtx.S.profile.isAdult18Plus === true,
      countryCode: c.code,
      city: defMajor ? defMajor.en : c.defaultCityEn,
      cityDisplay: defMajor ? defMajor.name : c.defaultCity,
      lat: defMajor ? defMajor.lat : c.lat,
      lon: defMajor ? defMajor.lon : c.lon,
      tz: defMajor ? defMajor.tz : c.tz
    };
    if (cityInp) cityInp.value = '';
    cityDirty = false;
    lastCityResults = [];
    countryExpanded = false;
    cityExpanded = true;
    if (tzPrev) tzPrev.textContent = tr('obTzPreview', { tz: _bdCtx.S.profile.tz });
    syncCollapseUI();
    drawLocalCities('');
    refreshLiveWeather();
    onSelect && onSelect(_bdCtx.S.profile);
  };
  const runCitySearch = async (q) => {
    const localHits = drawLocalCities(q);
    if (q.length < 2) return localHits;
    const seq = ++searchSeq;
    const remoteHits = await searchCities(q, _bdCtx.S.profile.countryCode, L(), getApiBase());
    if (destroyed || seq !== searchSeq) return localHits;
    renderCombinedCities(localHits, remoteHits);
    return [...localHits, ...remoteHits];
  };
  const resolvePendingCity = async () => {
    const typed = (cityInp?.value || '').trim();
    if (!typed) return _bdCtx.S.profile;
    if (!cityDirty && norm(typed) === norm(_bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city)) return _bdCtx.S.profile;
    const localHits = searchLocalCities(_bdCtx.S.profile.countryCode, typed, L());
    if (localHits.length) { applyCityResult(localHits[0]); return _bdCtx.S.profile; }
    if (typed.length >= 2) {
      clearTimeout(cityTimer);
      const list = lastCityResults.length ? lastCityResults : await searchCities(typed, _bdCtx.S.profile.countryCode, L(), getApiBase());
      if (list && list.length) { applyCityResult(list[0]); return _bdCtx.S.profile; }
    }
    _bdCtx.S.profile.cityDisplay = typed;
    cityDirty = false;
    cityExpanded = false;
    syncCollapseUI();
    return _bdCtx.S.profile;
  };
  if (cityInp) {
    cityInp.addEventListener('input', () => {
      cityDirty = true;
      lastCityResults = [];
      clearTimeout(cityTimer);
      const q = cityInp.value.trim();
      drawLocalCities(q);
      if (q.length < 2) return;
      cityTimer = setTimeout(() => { runCitySearch(q); }, 280);
    });
    cityInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); resolvePendingCity(); } });
  }
  syncCollapseUI();
  if (countryExpanded) drawCountries(true);
  if (cityExpanded) drawLocalCities('');
  if (liveEl) { renderLivePreview(); refreshLiveWeather(); clockInterval = setInterval(tickLiveClock, 1000); }
  return { resolvePendingCity, destroy };
}

function openLocationSheet() {
  openSheet(` <h2>${ico('s-pin')} ${esc(tr('changeLocation'))}</h2> <div class="field"> <div class="picker-label-row"><label>${esc(tr('obCountryLabel'))}</label><span class="country-count-badge" id="locCCount"></span></div>
      <div id="locCPicked"></div> <div id="locCBody" hidden> <input id="locCSearch" class="inp" style="margin-top:6px" placeholder="${esc(tr('obCountrySearch'))}"> <div class="picker-list" id="locCList"></div> </div> </div>
    <div class="field"> <label>${esc(tr('obCityLabel'))}</label> <div id="locCityPicked"></div> <div id="locCityBody" hidden> <input id="locCity" class="inp" style="margin-top:6px" value="" placeholder="${esc(tr('citySearchHint'))}">
        <div class="picker-list" id="locCityList" style="max-height:190px"></div> </div> <div id="locLivePreview" class="picker-live-card"></div>
      <span class="tiny muted" id="locTzPrev">${esc(tr('obTzPreview', { tz: _bdCtx.S.profile.tz }))}</span> </div> <div class="actionrow"><button type="button" class="btn" id="locDoneBtn" style="flex:1">${esc(tr('save'))}</button></div> `, { type: 'location' });
  const picker = bindCountryCityPicker({
    countryPickedSel: '#locCPicked', countryBodySel: '#locCBody',
    countrySearchSel: '#locCSearch', countryListSel: '#locCList',
    cityPickedSel: '#locCityPicked', cityBodySel: '#locCityBody',
    cityInputSel: '#locCity', cityListSel: '#locCityList',
    livePreviewSel: '#locLivePreview', countryCountSel: '#locCCount', tzPreviewSel: '#locTzPrev'
  });
  _bdCtx.sheetCleanup = () => picker.destroy();
  $('#locDoneBtn').onclick = async () => {
    const btn = $('#locDoneBtn');
    if (btn) btn.disabled = true;
    await picker.resolvePendingCity();
    saveNow(); closeSheet(); refreshWeather(true); refreshCountryViews();
    if (isNativeApp()) { reconcileOnLifecycleEvent('tz', _bdCtx.S.reminders, L(), { privacyMode: _bdCtx.S.settings?.lockScreenPrivacy !== false, tz: tz() }); }
    toast(L() === 'ar' ? 'تم تحديث المدينة والطقس ♡' : 'Location & weather updated ♡');
  };
}

/* ============ Onboarding Wizard (Language First -> Name/Country/City -> Sync ID + Discreet Toggle) ============ */
function openOnboard() {
  let activePicker = null;
  const cleanupPicker = () => { if (activePicker) { activePicker.destroy(); activePicker = null; } };
  const draw = () => {
    cleanupPicker();
    const step = ui.ob.step;
    const dots = `<div class="ob-steps">${[1, 2, 3].map(n => `<i class="ob-dot ${step >= n ? 'on' : ''}"></i>`).join('')}</div>`;
    if (step === 1) {
      setSheetBody(` ${dots} <div style="text-align:center"> <svg viewBox="0 0 230 140" style="width:155px;height:auto;margin:0 auto 4px" aria-hidden="true"><use href="#i-princess" x="70" y="0" width="90" height="135"/></svg>
          <h2 style="font-size:1.45rem">${esc(tr('obTitle1'))}</h2> <p class="muted tiny" style="margin-top:4px">${esc(tr('obSub1'))}</p> </div> <div class="lang-grid">
          <button type="button" class="lang-card" data-ob-lang="ar" aria-pressed="${_bdCtx.S.lang === 'ar'}"><span>🌙</span><b>العربية</b><small>من اليمين لليسار</small></button>
          <button type="button" class="lang-card" data-ob-lang="en" aria-pressed="${_bdCtx.S.lang === 'en'}"><span>✨</span><b>English</b><small>Left to right</small></button> </div>
        <div class="actionrow"><button type="button" class="btn" id="obNext1" style="flex:1">${esc(tr('obNext'))}</button></div> <div style="text-align:center;margin-top:12px">
          <button type="button" class="tiny-link" id="obRestoreToggle">${esc(tr('obHaveId'))}</button> </div> ${ui.ob.restoreOpen ? ` <div class="field" style="margin-top:10px"> <div class="ai-compose">
              <input id="obRestoreIn" class="inp" dir="ltr" placeholder="${esc(tr('obRestorePlaceholder'))}"> <button type="button" class="btn soft sm" id="obRestoreBtn">${esc(tr('obRestoreBtn'))}</button> </div> </div> ` : ''} `);
      $$('[data-ob-lang]').forEach(b => {
        b.onclick = () => { _bdCtx.S.lang = b.dataset.obLang; _bdCtx.S.reminders = defReminders(_bdCtx.S.lang); localizeDefaultCity(_bdCtx.S.lang); applyStaticLang(); draw(); };
      });
      $('#obNext1').onclick = () => { ui.ob.step = 2; draw(); };
      $('#obRestoreToggle').onclick = () => { ui.ob.restoreOpen = !ui.ob.restoreOpen; draw(); };
      const rb = $('#obRestoreBtn');
      if (rb) rb.onclick = async () => {
        const id = normalizeSyncId($('#obRestoreIn').value);
        if (!isValidSyncId(id)) { toast(tr('setBadId')); return; }
        rb.disabled = true;
        const r = await pullProfile(id, getApiBase(), { state: { ..._bdCtx.S, localOnly: false }, consent: { ...(_bdCtx.S.consent || {}), sync: true } });
        rb.disabled = false;
        if (r.ok && r.found && r.state) { openStagedLinkModal(id, r.state, { revision: r.revision, onDone: () => { refreshWeather(true); } }); } else {
          toast(r.revoked
            ? (L() === 'ar' ? 'تم إلغاء هذا المعرّف نهائيًا.' : 'This Sync ID was permanently revoked.')
            : (L() === 'ar' ? 'لم نجد بيانات لهذا المعرّف بعد.' : 'No cloud data found for that ID yet.'));
        }
      };
      return;
    }
    if (step === 2) {
      setSheetBody(` ${dots} <h2>${esc(tr('obTitle2'))}</h2> <p class="muted tiny">${esc(tr('obSub2'))}</p>
        <div class="field"><label for="obName">${esc(tr('obNameLabel'))}</label><input id="obName" class="inp" maxlength="24" value="${esc(_bdCtx.S.name)}" placeholder="${esc(tr('obNamePh'))}"></div> <div class="field">
          <div class="picker-label-row"><label>${esc(tr('obCountryLabel'))}</label><span class="country-count-badge" id="obCCount"></span></div> <div id="obCPicked"></div> <div id="obCBody" hidden>
            <input id="obCSearch" class="inp" style="margin-top:6px" placeholder="${esc(tr('obCountrySearch'))}"> <div class="picker-list" id="obCList" style="max-height:145px"></div> </div> </div> <div class="field">
          <label>${esc(tr('obCityLabel'))}</label> <div id="obCityPicked"></div> <div id="obCityBody" hidden> <input id="obCity" class="inp" style="margin-top:6px" value="" placeholder="${esc(tr('citySearchHint'))}">
            <div class="picker-list" id="obCityList" style="max-height:145px"></div> </div> <div id="obLivePreview" class="picker-live-card"></div>
          <span class="tiny muted" id="obTzPrev">${esc(tr('obTzPreview', { tz: _bdCtx.S.profile.tz }))}</span> </div> <div class="actionrow"> <button type="button" class="btn soft" id="obBack2">${esc(tr('obBack'))}</button>
          <button type="button" class="btn" id="obNext2" style="flex:1">${esc(tr('obNext'))}</button> </div> `);
      $('#obName').addEventListener('input', e => { _bdCtx.S.name = e.target.value.trim().slice(0, 24); });
      activePicker = bindCountryCityPicker({
        countryPickedSel: '#obCPicked', countryBodySel: '#obCBody',
        countrySearchSel: '#obCSearch', countryListSel: '#obCList',
        cityPickedSel: '#obCityPicked', cityBodySel: '#obCityBody',
        cityInputSel: '#obCity', cityListSel: '#obCityList',
        livePreviewSel: '#obLivePreview', countryCountSel: '#obCCount', tzPreviewSel: '#obTzPrev',
        onSelect: () => refreshCountryViews()
      });
      _bdCtx.sheetCleanup = cleanupPicker;
      $('#obBack2').onclick = () => { ui.ob.step = 1; draw(); };
      $('#obNext2').onclick = async () => { const btn = $('#obNext2'); if (btn) btn.disabled = true; await activePicker?.resolvePendingCity(); ui.ob.step = 3; draw(); };
      return;
    }
    setSheetBody(` ${dots} <h2>${esc(tr('obTitle3'))}</h2> <p class="muted tiny" style="margin-bottom:10px">${esc(tr('obSub3'))}</p> <div class="sync-id-box"> <span class="sync-code" id="obSyncCode">${esc(_bdCtx.S.syncId)}</span>
        <button type="button" class="btn soft sm" id="obCopyBtn">${ico('s-copy')}${esc(tr('obCopyId'))}</button> </div> <div class="actionrow" style="margin-top:16px">
        <button type="button" class="btn soft" id="obBack3">${esc(tr('obBack'))}</button> <button type="button" class="btn" id="obGo" style="flex:1">${ico('s-check')}${esc(tr('obStart'))}</button> </div> `);
    $('#obCopyBtn').onclick = () => { navigator.clipboard?.writeText(_bdCtx.S.syncId).catch(() => {}); toast(tr('obCopied')); };
    $('#obBack3').onclick = () => { ui.ob.step = 2; draw(); };
    $('#obGo').onclick = () => { _bdCtx.S.onboarded = true; saveNow(true); closeSheet(true); refreshWeather(true); refreshCountryViews(); };
  };
  openSheet('<div></div>', { type: 'onboard', onClose: () => { cleanupPicker(); _bdCtx.S.onboarded = true; save(); } });
  _bdCtx.sheetCleanup = cleanupPicker;
  draw();
}

/* ============ Review & Report (with Gratitude Prompt) ============ */
function openDaySheet(k) { openSheet(daySheetHTML(k), { type: 'day', k }); }
function daySheetHTML(k) {
  const d = getDay(k, false), st = dayStats(d), t0 = tKey(), reviewed = d?.review?.at;
  return `<h2>${esc(fmtDate(k, L()))}</h2> <p class="muted tiny">${esc(st.n ? `${st.done} / ${st.n} · ${pc(st.pct)}` : tr('noGoalsDay'))}</p> <div class="goals" style="margin:12px 0">${goalListHTML(k, false, true)}</div> <div class="actionrow">
      <button type="button" class="btn" data-act="addDay" data-k="${k}">${ico('s-plus')}${esc(tr('newGoal'))}</button>
      ${k <= t0 && st.n ? (reviewed ? `<button type="button" class="btn soft" data-act="report" data-k="${k}">${esc(tr('viewReport'))}</button>` : `<button type="button" class="btn soft" data-act="review" data-k="${k}">${esc(tr('reviewBtn'))}</button>`) : ''}
    </div>`;
}

function openReview(k) {
  const day = getDay(k, true); day.review = day.review || {}; const rev = day.review; rev.tags = rev.tags || [];
  const gp = GRATITUDE_PROMPTS[L()][hash(k) % GRATITUDE_PROMPTS[L()].length];
  openSheet(` <h2>${esc(tr('reviewBtn'))} · ${esc(fmtDateShort(k, L()))}</h2> <div class="goals" id="revGoals" style="margin:12px 0">${goalListHTML(k, false, false)}</div> <h3 style="margin:14px 0 8px;font-size:1rem">${esc(tr('revHowMood'))}</h3>
    <div class="moods" id="revMood">${MOODS.map(m => `<button type="button" class="mood" data-mood="${m.v}" aria-pressed="${rev.mood === m.v}"><span>${m.e}</span>${esc(m[L()])}</button>`).join('')}</div>
    <h3 style="margin:14px 0 8px;font-size:1rem">${esc(tr('revFeel'))}</h3>
    <div class="tabs" id="revTags" style="flex-wrap:wrap;overflow:visible">${REV_TAGS[L()].map(tg => `<button type="button" class="tab" data-tag="${esc(tg)}" aria-pressed="${rev.tags.includes(tg)}">${esc(tg)}</button>`).join('')}</div>
    <div class="field"><label for="revGrat">${esc(tr('gratitudeLabel'))}</label><input id="revGrat" class="inp" maxlength="200" value="${esc(rev.gratitude || '')}" placeholder="${esc(gp)}"></div>
    <div class="field"><label for="revText">${esc(tr('revWrite'))}</label><textarea id="revText" class="inp" rows="3" placeholder="${esc(tr('revWritePh'))}">${esc(rev.text || '')}</textarea></div>
    <div class="actionrow"><button type="button" class="btn" id="revDone">${ico('s-check')}${esc(tr('revDone'))}</button></div> `, { type: 'review', k });
  $('#revMood').onclick = e => { const b = e.target.closest('[data-mood]'); if (!b) return; rev.mood = +b.dataset.mood; $$('#revMood .mood').forEach(x => x.setAttribute('aria-pressed', x === b)); save(); };
  $('#revTags').onclick = e => { const b = e.target.closest('[data-tag]'); if (!b) return; const tg = b.dataset.tag, i = rev.tags.indexOf(tg); if (i >= 0) rev.tags.splice(i, 1); else rev.tags.push(tg); b.setAttribute('aria-pressed', i < 0); save(); };
  $('#revGrat').addEventListener('input', e => { rev.gratitude = e.target.value.slice(0, 200); save(); });
  $('#revText').addEventListener('input', e => { rev.text = e.target.value.slice(0, 1500); save(); });
  $('#revDone').onclick = () => {
    rev.at = Date.now();
    saveNow();
    if (rev.mood) {
      const mMap = { 1: 'sad', 2: 'tired', 3: 'steady', 4: 'calm', 5: 'happy' };
      sendEmotionCheckin({
        syncId: _bdCtx.S.syncId, dayKey: k, emotion: mMap[rev.mood] || 'steady',
        intensity: rev.mood <= 2 ? 4 : 3, energy: rev.mood,
        weatherTemp: _bdCtx.S.weatherCache?.current?.temp ?? null,
        weatherCode: _bdCtx.S.weatherCache?.current?.code ?? null,
        note: (rev.tags || []).join(', ')
      }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
    }
    closeSheet(true); afterChange(k, { silent: true }); openReport(k);
  };
}

function openReport(k) {
  const day = _bdCtx.S.days[k]; if (!day) return;
  const st = dayStats(day), pct = st.pct === null ? 0 : st.pct, rev = day.review || {};
  const feel = readFeelings(`${rev.text || ''} ${(rev.tags || []).join(' ')}`);
  const isAr = L() === 'ar';
  if (feel.crisis && feel.crisis.length) {
    openSheet(`<div class="report"><h2>${isAr ? 'أنا معكِ' : "I'm with you"}</h2><div class="ai-out" style="margin-top:12px">${esc(isAr ? 'أنتِ أهم من أي قائمة أهداف. تحدّثي الآن مع شخص تثقين به أو مختص أو خط الطوارئ المحلي.' : 'You matter more than any checklist. Please talk right now to someone you trust or local support services.')}</div></div>`, { type: 'report', k });
    return;
  }
  const undone = (day.goals || []).filter(g => !g.done).slice(0, 3);
  const headline = (st.n > 0 && st.done === st.n) ? (isAr ? 'يوم مكتمل — أحسنتِ' : 'Complete day — lovely job') : pct >= 60 ? (isAr ? 'يوم قوي ومتوازن' : 'Strong, steady day') : (isAr ? 'يوم هادئ… وأنتِ ما زلتِ هنا' : 'A gentle day — you showed up');
  const note = feel.tired.length
    ? (isAr ? 'ذكرتِ التعب — خفّفي أهداف الغد وامنحي نفسكِ راحة حقيقية.' : 'You felt tired — lighten tomorrow and prioritize rest.')
    : (feel.stress.length ? (isAr ? 'جرّبي تقسيم المهام لخطوات 5 دقائق وتنفس 4-4-6.' : 'Shrink tasks to 5 gentle minutes and try 4-4-6 breathing.')
      : (isAr ? 'الاستمرار بلطف أهم بكثير من الكمال.' : 'Gentle consistency beats perfection every time.'));
  openSheet(`<div class="report"> <h2>${esc(fmtDateShort(k, L()))}</h2>
    <div class="big"><div class="ring"><div style="position:absolute;inset:0">${ringSVG(pct)}</div><div class="mid"><b class="num">${round(pct)}%</b></div></div><div><b style="font-size:1.15rem">${esc(headline)}</b><div class="tiny muted">${st.done} / ${st.n}</div></div></div>
    <div style="padding:14px;border-radius:18px;background:var(--card-2);border:1px solid var(--line)"><p>${esc(note)}</p>${rev.gratitude ? `<p class="tiny muted" style="margin-top:8px">♡ ${esc(rev.gratitude)}</p>` : ''}</div>
    ${undone.length ? `<h3>${esc(tr('revCarry'))}</h3><div class="chipgrid" id="tmChips">${undone.map((g, i) => `<button type="button" class="qchip" data-tm="${i}">${catIcon(g.cat)}${esc(g.t)}</button>`).join('')}</div>` : ''}
    <div class="actionrow" style="margin-top:16px"><button type="button" class="btn ghost sm" data-act="review" data-k="${k}">${esc(tr('editReview'))}</button><button type="button" class="btn soft sm" data-act="close">${esc(tr('close'))}</button></div>
  </div>`, { type: 'report', k });
  const c = $('#tmChips');
  if (c) c.onclick = e => {
    const b = e.target.closest('[data-tm]'); if (!b || b.disabled) return;
    addGoalTo(addDays(k, 1), undone[+b.dataset.tm], false);
    b.disabled = true; b.style.opacity = 0.55; b.append(' ✓'); save();
  };
}


  return { openCalmSheet, enableBackgroundPushFlow, openRemindersSheet, openInstallSheet, openWellnessSheet, buildPrintableContext, buildMappedStateForPrintable, openPrintableStudio, flushPendingFeedback, openFeedbackSheet, openOwnerInsightsSheet, bindCountryCityPicker, openLocationSheet, openOnboard, openDaySheet, daySheetHTML, openReview, openReport };
}
