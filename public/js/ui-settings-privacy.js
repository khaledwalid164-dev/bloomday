// Extracted from public/js/app.js (Wave 36 modularization): Settings & Privacy Hub Sheets.
// Zero circular dependencies: never imports from ./app.js.
import { openPrivacyRemindersSheet } from './ui-privacy-reminders.js';
import { findCountry } from '../data/countries.js';
import { DOW } from './i18n.js';
import { normalizeSyncId, isValidSyncId, deleteReminder, mergeStates, buildScrubbedExport, getApiBase, getDoNotLearnCategories, setDoNotLearnCategory, hardDeleteTextEverywhere, subscribeBackgroundPush, updatePushPreferences, unsubscribeBackgroundPush, sendTestPush } from './sync-and-ai.js';
import { isNativeApp, reconcileOnLifecycleEvent } from './native-bridge.js';
import { downloadICS } from './wellness.js';
import { APP_VERSION } from './ota-updater.js';
import { normalizeWeekStart } from './habits-engine.js';

const VOICE_TONE_CATALOG = {
  female: [
    { id: 'Kore', ar: 'دافئة وهادئة', en: 'Warm & Calm' },
    { id: 'Aoede', ar: 'مشرقة ومرحة', en: 'Bright & Cheerful' },
    { id: 'Leda', ar: 'ناعمة ولطيفة', en: 'Soft & Gentle' },
    { id: 'Zephyr', ar: 'حيوية وواضحة', en: 'Crisp & Energetic' },
    { id: 'Autonoe', ar: 'رصينة ومشجعة', en: 'Steady & Reassuring' }
  ],
  male: [
    { id: 'Charon', ar: 'هادئ وعميق', en: 'Calm & Deep' },
    { id: 'Puck', ar: 'ودود وحيوي', en: 'Friendly & Upbeat' },
    { id: 'Fenrir', ar: 'واثق وواضح', en: 'Confident & Clear' },
    { id: 'Orus', ar: 'رصين وداعم', en: 'Steady & Supportive' },
    { id: 'Algenib', ar: 'دافئ ومتزن', en: 'Warm & Balanced' }
  ]
};

function pickToneForGender(gender, requested = '') {
  const list = VOICE_TONE_CATALOG[gender === 'male' ? 'male' : 'female'];
  const req = String(requested || '').trim().toLowerCase();
  const match = req ? list.find(v => v.id.toLowerCase() === req) : null;
  return match ? match.id : list[0].id;
}

const SAFE_GOAL_ID_RE = /^[A-Za-z0-9_.:-]{1,80}$/;

function sanitizeImportedGoalIds(data, fallbackFn) {
  const cleanId = (rawId) => {
    const s = String(rawId ?? '').trim();
    return SAFE_GOAL_ID_RE.test(s) ? s : `g_${fallbackFn()}`;
  };
  if (Array.isArray(data.goals)) {
    data.goals = data.goals.map(g => (g && typeof g === 'object' ? { ...g, id: cleanId(g.id) } : g));
  }
  for (const day of Object.values(data.days)) {
    if (day && Array.isArray(day.goals)) {
      day.goals = day.goals.map(g => (g && typeof g === 'object' ? { ...g, id: cleanId(g.id) } : g));
    }
  }
  if (Array.isArray(data.deletedGoalIds)) {
    data.deletedGoalIds = data.deletedGoalIds.filter(id => SAFE_GOAL_ID_RE.test(String(id ?? '').trim())).map(id => String(id).trim());
  }
  return data;
}

export function createSettingsPrivacyController(_bdCtx) {
  const { $, $$, esc, ico, uid, L, tr, tz, tKey, ui, pullProfile, safeFlagHTML, syncCompanionAvatar, defaultConsent, downloadBlobFile, migrate, save, saveNow, doSyncPush, verifyUpdateBackup, switchLanguage, applyStaticLang, renderHero, renderMsg, toast, openSheet, setSheetBody, closeSheet, stopActiveAudio, speakText, openCalmSheet, enableBackgroundPushFlow, openOwnerInsightsSheet, openLocationSheet, openStagedLinkModal, openDeleteChoiceModal, renderTab, applyTheme, runUpdateCheck } = _bdCtx;

function openSettings() {
  _bdCtx.S.settings ??= {};
  const th = _bdCtx.S.settings?.theme || 'light';
  const compGender = _bdCtx.S.settings?.companionGender === 'male' ? 'male' : 'female';
  const voiceGender = compGender;
  const tones = VOICE_TONE_CATALOG[voiceGender];
  const voiceName = pickToneForGender(voiceGender, _bdCtx.S.settings?.voiceName);
  const cObj = findCountry(_bdCtx.S.profile.countryCode, L());
  const locHtml = `${cObj ? safeFlagHTML(cObj.code, cObj.name) : ''} <span>${esc(_bdCtx.S.profile.cityDisplay || _bdCtx.S.profile.city)}${cObj ? ', ' + esc(cObj.name) : ''}</span>`;
  const ws = normalizeWeekStart(_bdCtx.S.settings.weekStart ?? 6);
  const isAr = L() === 'ar';
  const personaLabel = g => g === 'male'
    ? (isAr ? 'رفيق (رجالي)' : 'Male Companion')
    : (isAr ? 'رفيقة (أنثوي)' : 'Female Companion');
  const shortcuts = [
    [isAr ? '🫧 العناية ومنظور أهدأ' : '🫧 Self-Care & Calm', openCalmSheet],
    [isAr ? '🔔 الخصوصية والتذكيرات' : '🔔 Privacy & Reminders', openPrivacy]
  ];
  openSheet(` <h2>${esc(tr('setTitle'))}</h2> <div class="actionrow v9-set-top" id="menuShortcuts">${shortcuts.map(([label]) => `<button class="btn soft sm" type="button">${esc(label)}</button>`).join('')}</div>
    <div class="field"><label>${esc(tr('setLang'))}</label>
      <div class="seg" id="setLangSeg">${[['ar', 'العربية'], ['en', 'English']].map(([v, n]) => `<button type="button" data-lg="${v}" aria-pressed="${L() === v}">${n}</button>`).join('')}</div> </div>
    <div class="field"><label for="setName">${esc(tr('setName'))}</label><input id="setName" class="inp" maxlength="24" value="${esc(_bdCtx.S.name)}"></div> <div class="field">
      <label for="setAssistantName">${esc(tr('drawerFieldAssistant'))}</label> <div class="ai-compose">
        <input id="setAssistantName" class="inp" maxlength="32" value="${esc(_bdCtx.S.assistantName || '')}">
        <button type="button" class="btn soft sm" id="setClearAssistantName">${esc(tr('drawerFieldClear'))}</button> </div> </div> <div class="field"><label>${esc(tr('setLocation'))}</label>
      <button type="button" class="subtle-row" id="setLocBtn"><span style="display:inline-flex;align-items:center;gap:7px">${locHtml}</span><span class="tiny muted">${esc(tr('changeLocation'))}</span></button> </div>
    <div class="field"><label>${esc(tr('setTheme'))}</label>
      <div class="seg" id="setThemeSeg">${[['light', tr('themeLight')], ['auto', tr('themeAuto')], ['dark', tr('themeDark')]].map(([v, n]) => `<button type="button" data-th="${v}" aria-pressed="${th === v}">${esc(n)}</button>`).join('')}</div>
    </div> <details><summary>${esc(tr('companionSettingsTitle'))}</summary> <label>${esc(tr('companionStyleLabel'))}</label>
      <div class="comp-choice-grid">${['female','male'].map(g => `<button type="button" class="comp-choice" data-comp-gender="${g}" aria-pressed="${compGender===g}"><img src="./images/${g==='male'?'companion-male':'bloomie-avatar'}.webp" alt="" width="30" height="30">${esc(personaLabel(g))}</button>`).join('')}</div>
      <label for="setVoiceName">${esc(isAr ? 'نبرة الصوت' : 'Voice tone')}</label>
      <div class="ai-compose"><select id="setVoiceName" class="inp">${tones.map(v => `<option value="${esc(v.id)}" ${voiceName===v.id?'selected':''}>${esc(`${v.id} — ${isAr ? v.ar : v.en}`)}</option>`).join('')}</select>
        <button class="btn soft sm" id="setVoiceTestBtn" data-lbl-idle="${esc(tr('voiceTestBtn'))}" data-lbl-stop="${esc(tr('voiceStop'))}">${esc(tr('voiceTestBtn'))}</button></div>
      <span class="tiny muted">${esc(tr('voiceFallbackNote'))}</span> </details> <div class="field"> <div class="field" style="margin:0"><label for="custTone">${esc(tr('drawerFieldTone'))}</label>
    <select id="custTone" class="inp">${[['gentle', tr('drawerFieldGentle')], ['concise', tr('drawerFieldConcise')], ['coach', tr('drawerFieldCoach')]].map(([v, l]) => `<option value="${v}" ${(_bdCtx.S.settings?.aiTone || 'gentle') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
  </div> <div class="field" style="margin:0"><label for="custWeekStart">${esc(tr('drawerFieldWeekStart'))}</label>
    <select id="custWeekStart" class="inp">${DOW[L()].map((dn, idx) => `<option value="${idx}" ${ws === idx ? 'selected' : ''}>${esc(dn)}</option>`).join('')}</select> </div> </div> <div class="actionrow" style="margin-top:12px">
      <button type="button" class="btn soft sm" data-act="feedback">${ico('s-feedback')}${esc(tr('footerFeedback'))}</button> <button type="button" class="btn ghost sm" id="setOwnerBtn">${esc(tr('ownerTitle'))}</button> </div>
    <div class="subtle-row" style="margin-top:12px"> <div style="min-width:0"> <b style="font-size:.9rem">${esc(tr('updateVersionLbl'))}</b> <div class="tiny muted" dir="ltr">v${esc(APP_VERSION)}</div> </div>
      <button type="button" class="btn soft sm" id="setCheckUpdateBtn">${ico('s-sync')}${esc(tr('updateCheckBtn'))}</button> </div> <button type="button" class="btn" data-act="close">${esc(tr('done'))}</button> `, { type: 'settings' });
  $$('#menuShortcuts button').forEach((b,i) => { b.onclick = () => { closeSheet(); shortcuts[i][1](); }; });
  $('#custTone').onchange = e => { _bdCtx.S.settings.aiTone = e.target.value; saveNow(); };
  $('#custWeekStart').onchange = e => { _bdCtx.S.settings.weekStart = normalizeWeekStart(e.target.value); saveNow(); renderTab(ui.tab); };
  $('#setLangSeg').onclick = e => {
    const b = e.target.closest('[data-lg]'); if (!b) return;
    switchLanguage(b.dataset.lg);
    openSettings();
  };
  $('#setName').addEventListener('input', e => { _bdCtx.S.name = e.target.value.trim().slice(0, 24); save(); if (ui.tab === 'today') { renderHero(); renderMsg(); } });
  const input = $('#setAssistantName');
  input.oninput = () => { _bdCtx.S.assistantName = input.value.trim().slice(0,32); syncCompanionAvatar(); save(); };
  $('#setClearAssistantName').onclick = () => { input.value = ''; input.oninput(); saveNow(); };
  $('#setLocBtn').onclick = openLocationSheet;
  $('#setThemeSeg').onclick = e => {
    const b = e.target.closest('[data-th]'); if (!b) return;
    _bdCtx.S.settings.theme = b.dataset.th; applyTheme(); save();
    $$('#setThemeSeg button').forEach(x => x.setAttribute('aria-pressed', x === b));
  };
  _bdCtx.sheetCleanup = () => stopActiveAudio();
  $$('[data-comp-gender]').forEach(b => { b.onclick = () => {
    const nextGender = b.dataset.compGender === 'male' ? 'male' : 'female';
    _bdCtx.S.settings ??= {};
    _bdCtx.S.settings.companionGender = nextGender;
    _bdCtx.S.settings.voiceGender = nextGender;
    _bdCtx.S.settings.voiceName = pickToneForGender(nextGender, _bdCtx.S.settings.voiceName);
    syncCompanionAvatar();
    stopActiveAudio();
    save();
    openSettings();
  }; });
  $('#setVoiceName').onchange = e => {
    _bdCtx.S.settings ??= {};
    _bdCtx.S.settings.voiceGender = compGender;
    _bdCtx.S.settings.voiceName = pickToneForGender(compGender, e.target.value);
    stopActiveAudio();
    save();
  };
  $('#setVoiceTestBtn').onclick = e => {
    _bdCtx.S.settings ??= {};
    _bdCtx.S.settings.voiceGender = compGender;
    _bdCtx.S.settings.voiceName = pickToneForGender(compGender, _bdCtx.S.settings.voiceName);
    speakText(tr('drawerVoice'), e.currentTarget);
  };
  $('#setOwnerBtn').onclick = openOwnerInsightsSheet;
  const cuBtn = $('#setCheckUpdateBtn');
  if (cuBtn) cuBtn.onclick = () => runUpdateCheck({ manual: true });
}
function drawerSwitch(id,label,on) {
  return `<div class="toggle"><span id="${id}Lbl">${esc(label)}</span><button type="button" class="sw" role="switch" id="${id}" aria-labelledby="${id}Lbl" aria-checked="${on}"></button></div>`;
}
function openPrivacy() {
  const isAr = L() === 'ar';
  openPrivacyRemindersSheet({
    S: _bdCtx.S, L, esc, tr, ico, tz, uid, toast, save, saveNow, openSheet, setSheetBody,
    getApiBase, defaultConsent, isNativeApp, reconcileOnLifecycleEvent, downloadICS,
    deleteReminder, enableBackgroundPushFlow, unsubscribeBackgroundPush,
    updatePushPreferences, sendTestPush, subscribeBackgroundPush,
    getDoNotLearnCategories, renderHero,
    bindAdvancedPrivacyHandlers(refresh) {
      const page = $('#sheetBody');
      const dnl = getDoNotLearnCategories(_bdCtx.S);
      $('#spHardDelBtn')?.addEventListener('click', () => {
        const phrase = $('#spHardDelInp')?.value.trim(); if (!phrase) return;
        const res = hardDeleteTextEverywhere(_bdCtx.S, phrase); saveNow(); refresh();
        toast(isAr ? `تم الحذف النهائي (${res.removedCount})` : `Purged everywhere (${res.removedCount})`);
      });
      for (const b of $$('[data-dnl-cat]', page)) b.onclick = () => { const cat = b.dataset.dnlCat; setDoNotLearnCategory(_bdCtx.S, cat, !dnl.includes(cat)); saveNow(); refresh(); };
      $('#spReportAiBtn')?.addEventListener('click', () => {
        const reason = $('#spReportAiInp')?.value.trim(); if (!reason) return;
        _bdCtx.S.reportedAiOutputs = [...(_bdCtx.S.reportedAiOutputs || []), { id: `rep_${uid()}`, snippet: reason, reason: 'privacy_hub_report', at: Date.now() }].slice(-50);
        saveNow(); refresh(); toast(tr('drawerFieldReported'));
      });
      $('#spOpenDelModalBtn')?.addEventListener('click', openDeleteChoiceModal);
      $('#setCopyId')?.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(_bdCtx.S.syncId); toast(tr('obCopied')); } catch { toast(tr('drawerFieldCopyError')); }
      });
      $('#setSyncNow')?.addEventListener('click', async () => {
        const p = await doSyncPush();
        toast(p.ok ? tr('setSyncOk') : tr('setSyncFail'));
        renderTab(ui.tab);
      });
      $('#setLinkBtn')?.addEventListener('click', async () => {
        const nid = normalizeSyncId($('#setLinkIn')?.value);
        if (!isValidSyncId(nid)) { toast(tr('setBadId')); return; }
        const btn = $('#setLinkBtn');
        if (btn) btn.disabled = true;
        const curState = _bdCtx.S || {};
        const r = await pullProfile(nid, getApiBase(), { state: { ...curState, localOnly: false }, consent: { ...(curState.consent || {}), sync: true } });
        if (btn) btn.disabled = false;
        if (r.ok && r.found && r.state) { openStagedLinkModal(nid, r.state, { revision: r.revision }); } else { toast(r.revoked ? tr('drawerFieldRevoked') : tr('setSyncFail')); }
      });
      $('#verifyBackup')?.addEventListener('click', async () => {
        const result = await verifyUpdateBackup(_bdCtx.S, APP_VERSION);
        if (result.verified) saveNow(false);
        toast(tr(result.verified ? 'drawerVerified' : 'drawerFailed'));
      });
      $('#setExport')?.addEventListener('click', () => downloadBlobFile(`bloomday-backup-${tKey()}.json`, JSON.stringify(buildScrubbedExport(_bdCtx.S), null, 2), 'application/json'));
      $('#setImport')?.addEventListener('click', () => $('#impFile')?.click());
      $('#impFile')?.addEventListener('change', async e => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
          const raw = JSON.parse(await file.text()), data = raw?.scrubbed ? raw.data : raw;
          if (!data?.days || typeof data.days !== 'object' || Array.isArray(data.days)) throw new Error('invalid');
          sanitizeImportedGoalIds(data, uid);
          const curState = _bdCtx.S || {};
          const merged = mergeStates(curState, data);
          _bdCtx.S = migrate({
            ...merged,
            syncId: curState.syncId,
            deviceId: curState.deviceId,
            consent: curState.consent,
            localOnly: curState.localOnly,
            wellness: curState.wellness,
            settings: { ...(merged.settings || {}), faithEnabled: curState.settings?.faithEnabled === true }
          });
          await saveNow(); applyTheme(); applyStaticLang(); closeSheet(); renderTab(ui.tab);
          toast(_bdCtx.storageOK ? tr('setSyncOk') : tr('storage_full'));
        } catch { toast(tr('drawerFieldInvalidFile')); }
      });
    }
  });
}


  return { openSettings, drawerSwitch, openPrivacy };
}
