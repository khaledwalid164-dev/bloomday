// @ts-check
// BloomDay v9.0 — Unified Top-Bar Sheets:
// 1. Self-Care & Calm (#btnCalmCare): Breathing 4-4-6 + Personal Care + Quiet Optional Period Tracker (default OFF)
// 2. Privacy, Sync & Reminders (#btnSyncPill): Ultra-simple Sync ID + 2 main switches + Reminders + Collapsed Advanced Options

/**
 * @param {string} id
 * @param {string} label
 * @param {boolean} on
 */
export function renderSwitchRow(id, label, on) {
  return `<div class="toggle"><span id="${id}Lbl">${label}</span><button type="button" class="sw" role="switch" id="${id}" aria-labelledby="${id}Lbl" aria-checked="${Boolean(on)}"></button></div>`;
}

/**
 * @param {any} ctx
 */
export function openSelfCareCalmSheet(ctx) {
  const {
    S, L, esc, tr, ico, saveNow, openSheet, closeSheet, setSheetCleanup,
    calmBreathingHTML, mountCalmBreathing, changeModule, renderHero, openWellnessSheet
  } = ctx;
  const ar = L() === 'ar';
  const enabled = S.wellness?.cycleEnabled === true;
  const art = `<div class="art-banner sm"><img src="./images/calm-sanctuary.webp" alt="${esc(ar ? 'ركن هادئ للتنفس والمنظور الأهدأ' : 'Calm sanctuary for breathing and a calmer perspective')}" width="480" height="300" decoding="async"><span class="art-banner-badge">🫧 ${esc(ar ? 'العناية ومنظور أهدأ' : 'Self-Care & Calmer Perspective')}</span></div>`;
  const careBlock = `<section class="module-card v9-care-box" style="margin-top:14px">
    <h3>${esc(ar ? 'العناية الشخصية' : 'Personal Care')}</h3>
    <p class="tiny muted">${esc(ar ? 'مساحة لطيفة لكِ — اختياراتكِ الخاصة تبقى على جهازكِ فقط ومغلقة افتراضيًا.' : 'A gentle space for you — private options stay local-only and off by default.')}</p>
    <div class="btn-row-wrap" style="margin-top:8px">
      <button type="button" class="btn soft sm" id="scQuickWater">${esc(ar ? '💧 تذكّر كوب ماء' : '💧 Sip a glass of water')}</button>
      <button type="button" class="btn soft sm" id="scQuickStretch">${esc(ar ? '🌿 تمدّد دقيقتين' : '🌿 2-min stretch')}</button>
    </div>
    <div style="margin-top:10px">
      ${renderSwitchRow('scCycleSw', esc(tr('hubCycle')), enabled)}
    </div>
    ${enabled ? `<button type="button" class="btn sm" id="scOpenWellness" style="margin-top:8px;width:100%">${esc(tr('wellnessMenu'))}</button>` : ''}
  </section>
  <button type="button" class="btn ghost" style="width:100%;margin-top:10px" data-act="close">${esc(tr('done'))}</button>`;

  openSheet(art + calmBreathingHTML(L()) + careBlock, { type: 'calm' });
  const root = document.getElementById('sheetBody');
  const stopCalm = root ? mountCalmBreathing(root, L()) : null;
  if (typeof setSheetCleanup === 'function') setSheetCleanup(stopCalm);

  root?.querySelector('#scQuickWater')?.addEventListener('click', () => {
    ctx.toast(ar ? 'ممتازة! كوب ماء الآن ينعش يومكِ ♡' : 'Lovely! A glass of water refreshes your day ♡');
  });
  root?.querySelector('#scQuickStretch')?.addEventListener('click', () => {
    ctx.toast(ar ? 'ارفعي كتفيكِ وخذي نفسًا عميقًا لمدة دقيقتين 🌿' : 'Roll your shoulders and breathe softly for 2 minutes 🌿');
  });
  root?.querySelector('#scCycleSw')?.addEventListener('click', () => {
    changeModule('periodTracker', !enabled);
    saveNow();
    renderHero();
    openSelfCareCalmSheet(ctx);
  });
  root?.querySelector('#scOpenWellness')?.addEventListener('click', () => {
    closeSheet();
    openWellnessSheet();
  });
}

/** @type {Record<string, { ar: string, en: string }>} */
const DNL_CATEGORY_LABELS = {
  wellness: { ar: 'الصحة والراحة', en: 'Wellness' },
  finance: { ar: 'المال والميزانية', en: 'Finance' },
  faith: { ar: 'القارئ الإيماني', en: 'Faith Reader' },
  private_chat: { ar: 'المحادثات الخاصة', en: 'Private Chat' }
};

/**
 * @param {any} ctx
 */
export function openPrivacyRemindersSheet(ctx) {
  const {
    S, L, esc, tr, ico, tz, uid, toast, save, saveNow, openSheet, setSheetBody,
    getApiBase, defaultConsent, isNativeApp, reconcileOnLifecycleEvent, downloadICS,
    deleteReminder, enableBackgroundPushFlow, unsubscribeBackgroundPush,
    updatePushPreferences, sendTestPush, subscribeBackgroundPush,
    getDoNotLearnCategories, renderHero, bindAdvancedPrivacyHandlers
  } = ctx;
  const ar = L() === 'ar';
  const openAdvanced = new Set();

  const draw = (restoreScroll = 0) => {
    const ps = (S.pushSettings && typeof S.pushSettings === 'object')
      ? S.pushSettings
      : { enabled: true, proactiveEnabled: true, quietStart: '23:00', quietEnd: '07:30', telegramChatId: '' };
    const perm = typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    const dnl = getDoNotLearnCategories(S);
    const dnlLabel = (/** @type {string} */ cat) => DNL_CATEGORY_LABELS[cat]?.[ar ? 'ar' : 'en'] || cat;
    const sensitiveCycle = S.wellness?.cycleEnabled === true;
    const localOnly = S.localOnly === true;
    const syncOn = S.consent?.sync !== false && !localOnly;
    const notifOn = ps.enabled !== false && S.consent?.push !== false;
    const adultConfirmed = S.profile?.isAdult18Plus === true;
    const backupStatusText = localOnly
      ? (ar ? 'محفوظ تلقائيًا على هذا الجهاز فقط' : 'Auto-saved on this device only')
      : syncOn && S.syncState === 'synced'
        ? (ar ? '☁️ نسخ سحابي تلقائي مفعّل' : '☁️ Automatic Cloud Backup active')
        : syncOn
          ? (ar ? '☁️ نسخ سحابي تلقائي' : '☁️ Automatic Cloud Backup')
          : (ar ? 'محفوظ تلقائيًا محليًا' : 'Auto-saved locally');

    const syncSimpleHtml = `<section class="module-card v9-sync-simple">
      <div class="card-h" style="gap:8px;flex-wrap:wrap">
        <h3>${ico('s-sync')} ${esc(ar ? 'النسخ السحابي التلقائي' : 'Automatic Cloud Backup')}</h3>
        <span class="badge sp-backup-badge">${esc(backupStatusText)}</span>
      </div>
      <p class="tiny muted">${esc(ar ? 'بياناتكِ محفوظة تلقائيًا وتنتقل معكِ بين أجهزتكِ باستخدام معرّفكِ الخاص فقط.' : 'Your data saves automatically and stays backed up across devices with your private Sync ID.')}</p>
      <div class="sync-id-box">
        <span class="sync-code" dir="ltr">${esc(S.syncId)}</span>
        <button type="button" class="btn soft sm" id="setCopyId">${ico('s-copy')}${esc(tr('obCopyId'))}</button>
      </div>
      <div class="actionrow" style="margin-top:8px">
        <button type="button" class="btn soft sm" id="setSyncNow">${ico('s-sync')}${esc(tr('setSyncNow'))}</button>
      </div>
    </section>`;

    const notificationsHtml = `<section class="module-card v9-notif-card">
      <div class="card-h"><h3>${ico('s-bell')} ${esc(ar ? 'الإشعارات والخصوصية' : 'Notifications & Privacy')}</h3></div>
      <div class="push-box" style="margin-bottom:0">
        <div class="toggle" style="margin:0">
          <div><b id="pushBgSwLbl">${esc(tr('pushBgTitle'))}</b><div class="tiny muted">${esc(tr('pushBgSub'))}</div></div>
          <button type="button" class="sw" role="switch" aria-labelledby="pushBgSwLbl" id="pushBgSw" aria-checked="${notifOn}"></button>
        </div>
        ${renderSwitchRow('custLockPrivSw', esc(tr('drawerLock')), S.settings?.lockScreenPrivacy !== false)}
        <div class="quiet-row">
          <span class="tiny muted">${esc(tr('pushQuietLabel'))}</span>
          <input type="time" class="rem-time" id="quietStartIn" value="${esc(ps.quietStart || '23:00')}">
          <span>–</span>
          <input type="time" class="rem-time" id="quietEndIn" value="${esc(ps.quietEnd || '07:30')}">
          <button type="button" class="btn soft sm" id="pushTestBtn" style="margin-inline-start:auto">${esc(tr('pushTestBtn'))}</button>
        </div>
        ${perm === 'granted' || perm === 'denied' ? `<div class="tiny muted">${esc(perm === 'granted' ? tr('remBrowserOn') : tr('remBrowserOff'))}</div>` : ''}
        ${!isNativeApp() && notifOn && perm === 'default' ? `<button type="button" class="btn soft sm" id="pushPermArmBtn">${esc(ar ? 'تفعيل إذن إشعارات المتصفح' : 'Allow browser notifications')}</button>` : ''}
      </div>
    </section>`;

    const remindersHtml = `<section class="module-card v9-rem-section">
      <div class="card-h"><h3>${ico('s-bell')} ${esc(ar ? 'تذكيراتي' : 'My Reminders')}</h3></div>
      <div id="remList">${(S.reminders || []).map((/** @type {{id?:string,label?:Record<string,string>,title?:string,time?:string,enabled?:boolean}} */ r, /** @type {number} */ i) => `
        <div class="rem-row">
          <div class="rem-main">
            <b>${esc(r.label?.[L()] || r.title)}</b>
            <div class="rem-controls">
              <input type="time" class="rem-time" data-rem-time="${i}" value="${esc(r.time || '09:00')}">
              <button type="button" class="tiny-link" data-rem-ics="${i}">${esc(tr('remIcs'))}</button>
              ${!['morning', 'water', 'evening'].includes(r.id ?? '') ? `<button type="button" class="tiny-link" data-rem-del="${i}">×</button>` : ''}
            </div>
          </div>
          <button type="button" class="sw" role="switch" aria-label="${esc(r.label?.[L()] || r.title)}" aria-checked="${Boolean(r.enabled)}" data-rem-sw="${i}"></button>
        </div>`).join('')}
      </div>
      <div class="ai-compose" style="margin-top:10px">
        <input id="remNewTitle" class="inp" maxlength="60" placeholder="${esc(tr('remNamePh'))}">
        <input id="remNewTime" class="rem-time" type="time" value="16:00" style="min-height:44px">
        <button type="button" class="btn sm" id="remAddBtn">${esc(tr('remAdd'))}</button>
      </div>
    </section>`;

    const advancedHtml = `<details id="advPrivacyList" class="module-card sp-rare-drawer" ${openAdvanced.has('advPrivacyList') ? 'open' : ''}>
      <summary>${esc(ar ? 'أدوات متقدمة للبيانات والخصوصية' : 'Advanced Data & Privacy Tools')}</summary>
      <div class="space-stack" style="margin-top:10px">
        <div class="field" style="margin:0">
          <label for="setLinkIn">${esc(ar ? 'ربط جهاز آخر بمعرّف سابق' : 'Link another device with Sync ID')}</label>
          <div class="ai-compose">
            <input id="setLinkIn" class="inp" dir="ltr" placeholder="BD-XXXX-XXXX-XXXX">
            <button type="button" class="btn soft sm" id="setLinkBtn">${esc(tr('setLinkBtn'))}</button>
          </div>
        </div>
        ${renderSwitchRow('spLocalSw', esc(ar ? 'حفظ على هذا الجهاز فقط' : 'This device only (offline)'), localOnly)}
        ${renderSwitchRow('consent_sync', esc(ar ? 'مزامنة تلقائية مشفّرة' : 'Automatic encrypted sync'), syncOn)}

        <div class="toggle" style="margin:0">
          <div><b id="pushProSwLbl" style="font-size:.88rem">${esc(tr('pushProactiveTitle'))}</b><div class="tiny muted">${esc(tr('pushProactiveSub'))}</div></div>
          <button type="button" class="sw" role="switch" aria-labelledby="pushProSwLbl" id="pushProSw" aria-checked="${ps.proactiveEnabled !== false}"></button>
        </div>
        ${renderSwitchRow('v10ShowRemTextSw', esc(ar ? 'إظهار نص التذكير داخل الإشعار المحلي' : 'Show reminder message in local notifications'), S.settings?.showReminderText !== false)}
        ${renderSwitchRow('v10CheckinNudgeSw', esc(ar ? 'رسائل اطمئنان ودعم يومية لطيفة' : 'Daily gentle supportive check-ins'), S.settings?.checkinNudges !== false)}
        ${renderSwitchRow('consent_telemetry', esc(tr('drawerMetrics')), S.consent?.telemetry !== false)}
        <p class="tiny muted">${esc(tr('drawerTelemetryNote'))}</p>
        ${sensitiveCycle ? renderSwitchRow('consent_sensitiveSync', esc(tr('drawerFieldCycleSync')), S.consent?.sensitiveSync === true) : ''}
        ${renderSwitchRow('v10Adult18Sw', esc(ar ? 'أؤكد أن عمري 18 سنة أو أكثر' : 'I confirm I am 18 or older'), adultConfirmed)}
        <p class="tiny muted">${esc(ar ? 'تُفعَّل نماذج الذكاء المقيدة بالعمر فقط بعد تأكيدكِ الصريح.' : 'Age-gated AI models activate only after explicit confirmation.')}</p>

        <div class="module-card">
          <b>${esc(tr('tgTitle'))}</b>
          <p class="tiny muted" style="margin:2px 0 4px">${esc(tr('tgHint'))}</p>
          <div class="ai-compose">
            <input id="tgChatIn" class="inp" dir="ltr" placeholder="e.g. 123456789" value="${esc(ps.telegramChatId || '')}" style="min-height:38px;font-size:.88rem">
            <button type="button" class="btn soft sm" id="tgSaveBtn">${esc(tr('tgSave'))}</button>
          </div>
        </div>

        <div class="actionrow">
          <button class="btn soft sm" id="setExport">${esc(tr('drawerExport'))}</button>
          <button class="btn soft sm" id="verifyBackup">${esc(tr('drawerBackup'))}</button>
          <button class="btn soft sm" id="setImport">${esc(tr('setImport'))}</button>
          <input type="file" id="impFile" accept=".json,application/json" hidden>
        </div>

        <div class="module-card">
          <b>${esc(tr('drawerFieldForget'))}</b>
          <div class="ai-compose">
            <input id="spHardDelInp" class="inp" placeholder="${esc(tr('drawerFieldPhrase'))}">
            <button type="button" class="btn danger sm" id="spHardDelBtn">${esc(tr('drawerFieldPurge'))}</button>
          </div>
          <div class="tiny muted">${esc(ar ? `فئات ممنوعة من التعلّم: ${dnl.map(dnlLabel).join('، ') || 'لا يوجد'}` : `Do-not-learn categories: ${dnl.map(dnlLabel).join(', ') || 'none'}`)}</div>
          <div class="btn-row-wrap">${['wellness', 'finance', 'faith', 'private_chat'].map(cat => `<button type="button" class="tab" data-dnl-cat="${cat}" aria-pressed="${dnl.includes(cat)}">${esc(dnlLabel(cat))}</button>`).join('')}</div>
        </div>

        <div class="module-card">
          <b>${esc(tr('drawerFieldReporting'))}</b>
          <span class="tiny muted">${esc(ar ? `البلاغات المسجّلة: ${(S.reportedAiOutputs || []).length}` : `Reported outputs logged: ${(S.reportedAiOutputs || []).length}`)}</span>
          <div class="ai-compose">
            <input id="spReportAiInp" class="inp" maxlength="200" placeholder="${esc(tr('drawerFieldDescribe'))}">
            <button type="button" class="btn soft sm" id="spReportAiBtn">${esc(tr('drawerFieldReport'))}</button>
          </div>
        </div>

        <div class="actionrow" style="justify-content:center">
          <a class="tiny-link" href="./privacy.html" target="_blank" rel="noopener noreferrer">${esc(tr('drawerFieldPolicy'))}</a>
          <a class="tiny-link" href="https://github.com/khaledwalid164-dev/bloomday/blob/main/ATTRIBUTIONS.md" target="_blank" rel="noopener noreferrer">${esc(ar ? 'التراخيص ونسب الصور' : 'Licenses & Attributions')}</a>
        </div>
        <button class="btn danger sm" id="spOpenDelModalBtn">${esc(tr('drawerErase'))}</button>
      </div>
    </details>`;

    setSheetBody(`<h2>${ico('s-shield')} ${esc(ar ? 'الخصوصية والتذكيرات' : 'Privacy & Reminders')}</h2>
      <div class="space-stack">${syncSimpleHtml}${notificationsHtml}${remindersHtml}${advancedHtml}
      <button type="button" class="btn" style="width:100%" data-act="close">${esc(tr('done'))}</button></div>`);

    const sheetBody = document.getElementById('sheetBody');
    const scroller = sheetBody?.parentElement;
    const advEl = /** @type {HTMLDetailsElement|null} */ (document.getElementById('advPrivacyList'));
    if (advEl) advEl.ontoggle = () => { if (advEl.open) openAdvanced.add('advPrivacyList'); else openAdvanced.delete('advPrivacyList'); };
    const refresh = () => {
      if (advEl?.open) openAdvanced.add('advPrivacyList');
      draw(scroller?.scrollTop || 0);
    };

    const syncPushPrefsIfActive = () => {
      if (notifOn || ps.telegramChatId) {
        updatePushPreferences({
          syncId: S.syncId, tz: tz(), lang: L(),
          city: S.profile.cityDisplay || S.profile.city || '',
          reminders: S.reminders, proactiveEnabled: ps.proactiveEnabled !== false,
          quietStart: ps.quietStart || '23:00', quietEnd: ps.quietEnd || '07:30'
        }, getApiBase(), { state: S, consent: S.consent || {} });
      }
    };

    sheetBody?.querySelector('#spLocalSw')?.addEventListener('click', () => {
      S._userSetLocalOnly = true;
      S.localOnly = S.localOnly !== true;
      saveNow(); renderHero(); refresh();
    });
    sheetBody?.querySelector('#consent_sync')?.addEventListener('click', () => {
      S.consent ??= defaultConsent();
      const next = S.consent.sync === false;
      S.consent.sync = next;
      if (next && S.localOnly) { S._userSetLocalOnly = true; S.localOnly = false; }
      saveNow(); renderHero(); refresh();
    });
    sheetBody?.querySelector('#consent_telemetry')?.addEventListener('click', () => {
      S.consent ??= defaultConsent();
      S.consent.telemetry = S.consent.telemetry === false;
      saveNow(); refresh();
    });
    if (sensitiveCycle) {
      sheetBody?.querySelector('#consent_sensitiveSync')?.addEventListener('click', () => {
        S.consent ??= defaultConsent();
        S.consent.sensitiveSync = S.consent.sensitiveSync !== true;
        saveNow(); refresh();
      });
    }
    sheetBody?.querySelector('#custLockPrivSw')?.addEventListener('click', () => {
      S.settings ??= {};
      S.settings.lockScreenPrivacy = S.settings.lockScreenPrivacy === false;
      saveNow(); refresh();
      if (isNativeApp()) reconcileOnLifecycleEvent('edit', S.reminders, L(), { privacyMode: S.settings.lockScreenPrivacy, tz: tz() });
    });
    sheetBody?.querySelector('#v10ShowRemTextSw')?.addEventListener('click', () => {
      S.settings ??= {}; S.settings.showReminderText = S.settings.showReminderText === false; saveNow(); refresh();
    });
    sheetBody?.querySelector('#v10CheckinNudgeSw')?.addEventListener('click', () => {
      S.settings ??= {}; S.settings.checkinNudges = S.settings.checkinNudges === false; saveNow(); refresh();
    });
    sheetBody?.querySelector('#v10Adult18Sw')?.addEventListener('click', () => {
      S.profile ??= {}; S.profile.isAdult18Plus = S.profile.isAdult18Plus !== true; saveNow(); refresh();
    });

    // Reminders bindings
    sheetBody?.querySelectorAll('[data-rem-sw]').forEach(sw => {
      sw.addEventListener('click', () => {
        const idx = Number(/** @type {HTMLElement} */ (sw).dataset.remSw);
        const r = S.reminders[idx]; if (!r) return;
        r.enabled = !r.enabled; sw.setAttribute('aria-checked', String(r.enabled));
        save(); syncPushPrefsIfActive();
        if (isNativeApp()) reconcileOnLifecycleEvent('edit', S.reminders, L(), { privacyMode: S.settings?.lockScreenPrivacy !== false, tz: tz() });
      });
    });
    sheetBody?.querySelectorAll('[data-rem-time]').forEach(inp => {
      inp.addEventListener('change', () => {
        const el = /** @type {HTMLInputElement} */ (inp);
        const r = S.reminders[Number(el.dataset.remTime)];
        if (r) {
          r.time = el.value;
          save(); syncPushPrefsIfActive();
          if (isNativeApp()) reconcileOnLifecycleEvent('edit', S.reminders, L(), { privacyMode: S.settings?.lockScreenPrivacy !== false, tz: tz() });
        }
      });
    });
    sheetBody?.querySelectorAll('[data-rem-ics]').forEach(b => {
      b.addEventListener('click', () => {
        const r = S.reminders[Number(/** @type {HTMLElement} */ (b).dataset.remIcs)];
        if (r && downloadICS(r, L())) toast(ar ? 'تم تحميل ملف التذكير .ics ♡' : 'Downloaded .ics reminder ♡');
      });
    });
    sheetBody?.querySelectorAll('[data-rem-del]').forEach(b => {
      b.addEventListener('click', () => {
        const rem = S.reminders[Number(/** @type {HTMLElement} */ (b).dataset.remDel)];
        if (rem) deleteReminder(S, rem.id);
        save(); syncPushPrefsIfActive();
        if (isNativeApp()) reconcileOnLifecycleEvent('delete', S.reminders, L(), { privacyMode: S.settings?.lockScreenPrivacy !== false, tz: tz() });
        refresh();
      });
    });
    sheetBody?.querySelector('#remAddBtn')?.addEventListener('click', () => {
      const titleIn = /** @type {HTMLInputElement|null} */ (sheetBody.querySelector('#remNewTitle'));
      const timeIn = /** @type {HTMLInputElement|null} */ (sheetBody.querySelector('#remNewTime'));
      const title = (titleIn?.value || '').trim();
      const time = timeIn?.value || '16:00';
      if (!title) return;
      if (S._cleared?.reminders) S._cleared.reminders = false;
      if (S.fieldMeta?.reminders?.cleared) S.fieldMeta.reminders = { ...S.fieldMeta.reminders, cleared: false, updatedAt: Date.now() };
      S.reminders.push({ id: `rem_${uid()}`, time, enabled: true, label: { ar: title, en: title }, title });
      save(); syncPushPrefsIfActive();
      if (isNativeApp()) reconcileOnLifecycleEvent('add', S.reminders, L(), { privacyMode: S.settings?.lockScreenPrivacy !== false, tz: tz() });
      refresh();
    });

    // Push bindings
    sheetBody?.querySelector('#pushBgSw')?.addEventListener('click', async () => {
      S.pushSettings = ps;
      S.consent ??= defaultConsent();
      if (notifOn) {
        S.pushSettings.enabled = false;
        S.consent.push = false;
        saveNow();
        await unsubscribeBackgroundPush({ syncId: S.syncId, endpoint: S.pushSettings.endpoint || '' }, getApiBase(), { state: S, consent: S.consent || {} });
      } else {
        S.pushSettings.enabled = true;
        S.consent.push = true;
        saveNow();
        await enableBackgroundPushFlow();
      }
      refresh();
    });
    sheetBody?.querySelector('#pushPermArmBtn')?.addEventListener('click', async () => {
      S.pushSettings = ps;
      S.consent ??= defaultConsent();
      S.pushSettings.enabled = true;
      S.consent.push = true;
      saveNow();
      await enableBackgroundPushFlow();
      refresh();
    });
    sheetBody?.querySelector('#pushProSw')?.addEventListener('click', () => {
      S.pushSettings = ps;
      ps.proactiveEnabled = ps.proactiveEnabled === false; saveNow(); syncPushPrefsIfActive(); refresh();
    });
    sheetBody?.querySelector('#quietStartIn')?.addEventListener('change', e => {
      S.pushSettings = ps;
      ps.quietStart = /** @type {HTMLInputElement} */ (e.target).value || '23:00'; saveNow(); syncPushPrefsIfActive();
    });
    sheetBody?.querySelector('#quietEndIn')?.addEventListener('change', e => {
      S.pushSettings = ps;
      ps.quietEnd = /** @type {HTMLInputElement} */ (e.target).value || '07:30'; saveNow(); syncPushPrefsIfActive();
    });
    sheetBody?.querySelector('#pushTestBtn')?.addEventListener('click', async () => {
      const r = await sendTestPush(S.syncId, L(), getApiBase(), { state: S, consent: S.consent || {} });
      toast(r.ok ? tr('pushTestOk') : tr('pushTestFail'));
    });
    sheetBody?.querySelector('#tgSaveBtn')?.addEventListener('click', async () => {
      S.pushSettings = ps;
      const cid = (/** @type {HTMLInputElement|null} */ (sheetBody.querySelector('#tgChatIn'))?.value || '').trim();
      ps.telegramChatId = cid; saveNow();
      if (!cid) {
        await unsubscribeBackgroundPush({ syncId: S.syncId, clearTelegram: true }, getApiBase(), { state: S, consent: S.consent || {} });
        toast(tr('save')); return;
      }
      const r = await subscribeBackgroundPush({
        syncId: S.syncId, telegramChatId: cid, tz: tz(), lang: L(),
        city: S.profile.cityDisplay || S.profile.city || '',
        reminders: S.reminders, proactiveEnabled: ps.proactiveEnabled !== false,
        quietStart: ps.quietStart || '23:00', quietEnd: ps.quietEnd || '07:30'
      }, getApiBase(), { state: S, consent: S.consent || {} });
      toast(r.ok ? tr('pushSubOk') : tr('pushSubFail'));
    });

    if (typeof bindAdvancedPrivacyHandlers === 'function') bindAdvancedPrivacyHandlers(refresh);
    if (restoreScroll && scroller) scroller.scrollTop = restoreScroll;
  };

  openSheet('<div></div>', { type: 'privacy' });
  draw();
}
