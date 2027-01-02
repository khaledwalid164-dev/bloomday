// Extracted from public/js/app.js (Wave 36 modularization): Neural TTS & AI Companion Sheet.
// Zero circular dependencies: never imports from ./app.js.
import { loadFaith100Hope } from './ui-faith-mushaf.js';
import { searchAppKnowledge, validateBloomRoute, parseAiDeepLinks, cleanAiDisplayText } from './ai-app-index.js';
import { t, norm } from './i18n.js';
import { getApiBase, deleteChatMessage, redactChatMessagePart, deleteChatMessages, addAiMemory, deleteAiMemory, clearAllAiData, filterMessagesByScope, filterMemoriesByScope, buildAiContext, askAiCompanion, transcribeVoiceBlob, synthesizeVoiceTts, fetchUnderstanding, forgetUnderstandingTrait } from './sync-and-ai.js';
import { isNativeApp, scheduleNativeReminders } from './native-bridge.js';

export function createAiCompanionController(_bdCtx) {
  const { $, $$, esc, ico, uid, pick, L, tr, ui, companionAvatarSrc, ensureVoicePreset, companionTitle, save, saveNow, buildNowInfo, renderMsg, toast, armBtn, openSheet, setSheetBody, executeAiActions, undoAiAction, navigateBloomRoute } = _bdCtx;

let activeAudio = null;
let activeAudioUrl = '';
let activeSpeakBtn = null;
let ttsSeq = 0;
const guestChatBuffer = [];

function resetSpeakBtn(btn) {
  if (!btn) return;
  btn.classList.remove('is-playing');
  btn.disabled = false;
  if (btn.dataset.lblIdle) btn.textContent = btn.dataset.lblIdle;
  if (btn.dataset.ariaIdle) btn.setAttribute('aria-label', btn.dataset.ariaIdle);
}

function stopActiveAudio() {
  ttsSeq++;
  try { if (activeAudio) { activeAudio.pause(); activeAudio.src = ''; } } catch { /* ignore */ }
  activeAudio = null;
  if (activeAudioUrl) {
    try { URL.revokeObjectURL(activeAudioUrl); } catch { /* ignore */ }
    activeAudioUrl = '';
  }
  try { if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel(); } catch { /* ignore */ }
  if (activeSpeakBtn) { resetSpeakBtn(activeSpeakBtn); activeSpeakBtn = null; }
}

function fallbackBrowserSpeak(text, gender, btnEl, mySeq) {
  try {
    if (typeof window === 'undefined' || !window.speechSynthesis) { if (mySeq === ttsSeq && btnEl) resetSpeakBtn(btnEl); activeSpeakBtn = null; return; }
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(String(text || '').slice(0, 1800));
    const d = _bdCtx.S.voiceDialect || 'auto';
    utt.lang = d === 'en' ? 'en-US' : (d.startsWith('ar-') ? d : (L() === 'en' ? 'en-US' : 'ar-EG'));
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const wantLang = utt.lang.slice(0, 2).toLowerCase();
    const langVoices = voices.filter(v => String(v.lang || '').toLowerCase().startsWith(wantLang));
    const pool = langVoices.length ? langVoices : voices;
    const wantMale = gender === 'male';
    const re = wantMale
      ? /male|david|mark|george|daniel|james|omar|tarik|hamed|shakir|kareem|paul|alex/i
      : /female|zira|hazel|samantha|victoria|karen|sara|salma|laila|hoda|zariyah|fatima|amira/i;
    const pickVoice = pool.find(v => re.test(v.name || '')) || pool[0];
    if (pickVoice) utt.voice = pickVoice;
    utt.pitch = wantMale ? 0.9 : 1.05;
    utt.rate = 0.98;
    utt.onend = () => { if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; } };
    utt.onerror = () => { if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; } };
    window.speechSynthesis.speak(utt);
  } catch { if (mySeq === ttsSeq) { resetSpeakBtn(btnEl); activeSpeakBtn = null; } }
}

async function speakText(text, btnEl = null) {
  const clean = String(text || '').trim().slice(0, 1200);
  if (!clean) return;
  if (btnEl && activeSpeakBtn === btnEl) { stopActiveAudio(); return; }
  stopActiveAudio();
  const mySeq = ttsSeq;
  activeSpeakBtn = btnEl || null;
  if (btnEl) {
    if (btnEl.dataset.lblIdle === undefined && btnEl.textContent.trim() && !btnEl.querySelector('svg')) { btnEl.dataset.lblIdle = btnEl.textContent.trim(); }
    if (btnEl.dataset.ariaIdle === undefined) { btnEl.dataset.ariaIdle = btnEl.getAttribute('aria-label') || tr('aiSpeak'); }
    btnEl.classList.add('is-playing');
    if (btnEl.dataset.lblStop) btnEl.textContent = btnEl.dataset.lblStop;
    btnEl.setAttribute('aria-label', tr('voiceStop'));
  }
  const gender = _bdCtx.S.settings?.companionGender === 'male' ? 'male' : 'female';
  const voiceName = ensureVoicePreset(gender);
  let createdObjectUrl = '';
  try {
    const r = await synthesizeVoiceTts({ text: clean, gender, voiceName, lang: L() }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
    if (mySeq !== ttsSeq) return;
    let srcUrl = '';
    if (r && r.ok && r.audioBase64) {
      srcUrl = `data:${r.mimeType || 'audio/wav'};base64,${r.audioBase64}`;
    } else if (r && r.ok && r.blob) {
      createdObjectUrl = URL.createObjectURL(r.blob);
      srcUrl = createdObjectUrl;
      activeAudioUrl = createdObjectUrl;
    }
    if (srcUrl && typeof Audio !== 'undefined') {
      const audio = new Audio(srcUrl);
      activeAudio = audio;
      audio.onended = () => { if (mySeq === ttsSeq) stopActiveAudio(); };
      audio.onerror = () => {
        if (mySeq !== ttsSeq) {
          if (createdObjectUrl) { try { URL.revokeObjectURL(createdObjectUrl); } catch { /* ignore */ } }
          return;
        }
        if (createdObjectUrl) {
          try { URL.revokeObjectURL(createdObjectUrl); } catch { /* ignore */ }
          if (activeAudioUrl === createdObjectUrl) activeAudioUrl = '';
          createdObjectUrl = '';
        } else if (activeAudioUrl) {
          try { URL.revokeObjectURL(activeAudioUrl); } catch { /* ignore */ }
          activeAudioUrl = '';
        }
        activeAudio = null;
        fallbackBrowserSpeak(clean, gender, btnEl, mySeq);
      };
      await audio.play();
      return;
    }
  } catch {
    if (createdObjectUrl) {
      try { URL.revokeObjectURL(createdObjectUrl); } catch { /* ignore */ }
      if (activeAudioUrl === createdObjectUrl) activeAudioUrl = '';
      createdObjectUrl = '';
    } else if (activeAudioUrl) {
      try { URL.revokeObjectURL(activeAudioUrl); } catch { /* ignore */ }
      activeAudioUrl = '';
    }
    if (mySeq === ttsSeq) activeAudio = null;
    /* fallback below */
  }
  if (mySeq !== ttsSeq) return;
  fallbackBrowserSpeak(clean, gender, btnEl, mySeq);
}

function createVoiceController({ onTranscript, onStateChange }) {
  const SpeechRec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
  let recorder = null;
  let stream = null;
  let chunks = [];
  let mode = ''; // 'media' | 'speech' | ''
  const stopTracks = () => {
    try { stream?.getTracks?.().forEach(t => t.stop()); } catch { /* ignore */ }
    stream = null;
  };
  const cleanup = () => {
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch { /* ignore */ }
    recorder = null;
    stopTracks();
    try { _bdCtx.activeSpeechRec?.stop(); } catch { /* ignore */ }
    _bdCtx.activeSpeechRec = null;
    mode = '';
    onStateChange?.('idle');
  };
  const startSpeechFallback = () => {
    if (!SpeechRec) { onStateChange?.('idle'); toast(tr('voiceFailed')); return; }
    try {
      const rec = new SpeechRec();
      _bdCtx.activeSpeechRec = rec;
      const d = _bdCtx.S.voiceDialect || 'auto';
      rec.lang = d === 'en' ? 'en-US' : (d.startsWith('ar-') ? d : (L() === 'en' ? 'en-US' : 'ar-EG'));
      rec.interimResults = false;
      mode = 'speech';
      onStateChange?.('recording');
      rec.onresult = (ev) => { const transcript = ev.results?.[0]?.[0]?.transcript || ''; if (transcript) onTranscript?.(transcript); };
      rec.onend = () => { mode = ''; onStateChange?.('idle'); };
      rec.onerror = () => { mode = ''; onStateChange?.('idle'); toast(tr('voiceFailed')); };
      rec.start();
    } catch { mode = ''; onStateChange?.('idle'); toast(tr('voiceFailed')); }
  };
  const toggle = async () => {
    if (mode === 'media' && recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch { cleanup(); } return; }
    if (mode === 'speech' && _bdCtx.activeSpeechRec) { cleanup(); return; }
    const canMedia = typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
    if (canMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimePref = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } });
        recorder = mimePref ? new MediaRecorder(stream, { mimeType: mimePref }) : new MediaRecorder(stream);
        chunks = [];
        recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        recorder.onstop = async () => {
          const mime = recorder?.mimeType || mimePref || 'audio/webm';
          const blob = new Blob(chunks, { type: mime });
          chunks = [];
          stopTracks();
          recorder = null;
          mode = '';
          if (!blob.size) { onStateChange?.('idle'); return; }
          onStateChange?.('transcribing');
          toast(tr('voiceTranscribing'));
          const d = _bdCtx.S.voiceDialect || 'auto';
          const langArg = d === 'en' ? 'en' : (d.startsWith('ar-') ? 'ar' : 'auto');
          const r = await transcribeVoiceBlob(blob, { lang: langArg, dialect: d }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
          onStateChange?.('idle');
          if (r.ok && r.text) onTranscript?.(r.text); else toast(tr('voiceFailed'));
        };
        mode = 'media';
        onStateChange?.('recording');
        toast(tr('voiceRecording'));
        recorder.start();
        return;
      } catch { stopTracks(); recorder = null; mode = ''; }
    }
    startSpeechFallback();
  };
  const supported = Boolean( (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') || SpeechRec );
  return { toggle, cleanup, supported };
}

function splitRedactChunks(text) {
  const raw = String(text || '').trim();
  if (!raw) return [];
  const parts = raw .split(/(?<=[.!?؟!،؛\n])\s+|\n+/) .map(p => p.trim()) .filter(p => p.length >= 2);
  if (parts.length <= 1 && raw.length > 50) {
    const words = raw.split(/\s+/);
    const out = [];
    for (let i = 0; i < words.length; i += 6) { out.push(words.slice(i, i + 6).join(' ')); }
    return out.slice(0, 10);
  }
  return Array.from(new Set(parts)).slice(0, 10);
}

function openAiSheet(initialPrompt = '') {
  const nowInfo = buildNowInfo();
  const ctx = buildAiContext(_bdCtx.S, _bdCtx.S.weatherCache, nowInfo);
  const wStr = _bdCtx.S.weatherCache?.current ? `${_bdCtx.S.weatherCache.current.temp}°` : '—';
  let pendingSuggestedRem = null;
  let aiMultiMode = false;
  const aiSelectedIds = new Set();
  let redactMsgId = null;
  let redactCustomText = '';
  let redactForget = true;
  let voiceState = 'idle'; // 'idle' | 'recording' | 'transcribing'
  const dialectOptions = [
    ['auto', tr('dialectAuto')],
    ['ar-EG', tr('dialectEG')],
    ['ar-SA', tr('dialectSA')],
    ['ar-JO', tr('dialectLEV')],
    ['ar-MA', tr('dialectMAG')],
    ['en', tr('dialectEN')]
  ];
  const voice = createVoiceController({
    onTranscript: (text) => {
      const inp = $('#aiInput');
      if (inp) {
        inp.value = inp.value ? `${inp.value.trim()} ${text}` : text;
        inp.focus();
      }
    },
    onStateChange: (st) => {
      voiceState = st;
      const btn = $('#aiMicBtn');
      if (btn && btn.isConnected) {
        btn.classList.toggle('recording', st === 'recording');
        btn.disabled = st === 'transcribing';
        btn.setAttribute('aria-label', st === 'recording' ? tr('voiceStopSend') : tr('aiVoiceStart'));
      }
    }
  });
  const draw = () => {
    const activeSid = _bdCtx.S.activeSessionId || 'default';
    const isGuest = activeSid === 'guest';
    const msgs = isGuest
      ? guestChatBuffer
      : filterMessagesByScope(_bdCtx.S.aiChat || [], { sessionId: activeSid, guestMode: false });
    const mems = filterMemoriesByScope(_bdCtx.S.aiMemories || [], { sessionId: activeSid, guestMode: isGuest });
    const vGender = _bdCtx.S.settings?.companionGender === 'male' ? 'male' : 'female';
    const memNormSet = new Set(mems.map(m => norm(m.text)).filter(Boolean));
    const forgottenNormSet = new Set((_bdCtx.S.forgottenTopics || []).map(norm).filter(Boolean));
    const learnedTraits = (Array.isArray(_bdCtx.liveUnderstanding?.traits) ? _bdCtx.liveUnderstanding.traits : []).filter(trItem => {
      const nt = norm(trItem?.text || '');
      if (!nt || memNormSet.has(nt)) return false;
      for (const ft of forgottenNormSet) { if (nt === ft || nt.includes(ft) || ft.includes(nt)) return false; }
      return true;
    });
    const isLive = Boolean(_bdCtx.lastAiSource && !['local-fallback', 'quota-fallback'].includes(_bdCtx.lastAiSource));
    const badgeHtml = _bdCtx.lastAiSource
      ? `<span class="ai-status ${isLive ? 'live' : 'local'}">${esc(isLive ? tr('aiLiveBadge') : tr('aiLocalBadge'))}</span>`
      : '';
    const toneLine = _bdCtx.liveUnderstanding?.preferredTone
      ? `<div class="tiny muted" style="margin-top:6px">${esc(tr('aiToneLabel', { tone: _bdCtx.liveUnderstanding.preferredTone }))}</div>`
      : '';
    const activeSelIds = Array.from(aiSelectedIds).filter(id => msgs.some(m => m.id === id));
    setSheetBody(` <div class="ai-head-row"> <img class="bloomie-avatar" src="${esc(companionAvatarSrc())}" alt="BloomDay AI" width="34" height="34">
        <div style="min-width:0"><h2 style="margin:0;font-size:1.18rem">${esc(companionTitle())}${badgeHtml}</h2><p class="muted tiny">${esc(tr('aiSub'))}</p></div> </div> <div class="ai-aware">
        <span>📍 ${esc(ctx.location.city || '—')}</span> <span>·</span><span>🌤 ${esc(wStr)}</span> <span>·</span><span>🕒 ${esc(nowInfo.localTime)}</span> <span>·</span><span>🎯 ${ctx.goals.done}/${ctx.goals.total}</span> </div>
      <div class="ai-controls-row" style="justify-content:flex-end">
        <button type="button" class="btn soft sm" id="aiMultiBtn" aria-pressed="${aiMultiMode}">${ico('s-check-sq')}<span>${esc(aiMultiMode ? tr('aiMultiCancel') : tr('aiMultiSelect'))}</span></button> </div> ${aiMultiMode ? `
        <div class="ai-select-bar"> <span class="tiny"><b>${activeSelIds.length}</b> ${esc(L() === 'ar' ? 'رسائل محدّدة' : 'selected')}</span> <div class="actionrow">
            <button type="button" class="btn danger sm" id="aiDelSelBtn" ${activeSelIds.length ? '' : 'disabled'}>${ico('s-trash')}${esc(tr('aiDeleteSelected', { n: activeSelIds.length }))}</button>
            <button type="button" class="btn soft sm" id="aiSelCancelBtn">${esc(tr('cancel'))}</button> </div> </div>` : ''} <div class="ai-chips">
        ${['aiQuick1', 'aiQuick2', 'aiQuick3', 'aiQuick4'].map(k => `<button type="button" class="ai-chip" data-ai-q="${esc(tr(k))}">${esc(tr(k))}</button>`).join('')} </div> <div class="ai-chat" id="aiChatBox">
        ${msgs.length ? msgs.map(m => { const isUser = m.role === 'user'; const isChecked = aiSelectedIds.has(m.id); const isRedacting = redactMsgId === m.id; const chunks = isRedacting ? splitRedactChunks(m.text) : []; const parsedDl = isUser ? { cleanText: m.text, links: [] } : parseAiDeepLinks(m.text); const dlMerged = [...parsedDl.links, ...((Array.isArray(m.deepLinks) ? m.deepLinks : []).filter(l => validateBloomRoute(l.route) && !parsedDl.links.some(x => x.route === l.route)))].slice(0, 5); return `
            <div class="ai-bubble-row ${isUser ? 'user' : 'assistant'}"> ${aiMultiMode ? `<input type="checkbox" class="ai-chk" data-ai-chk="${esc(m.id)}" ${isChecked ? 'checked' : ''} aria-label="${esc(tr('aiMultiSelect'))}">` : ''}
              <div class="ai-bubble-wrap ${isUser ? 'user' : 'assistant'}"> <div class="ai-bubble ${isUser ? 'user' : 'assistant'} ${isChecked ? 'selected' : ''}"> ${esc(cleanAiDisplayText(parsedDl.cleanText || m.text))} <div class="ai-bubble-tools">
                    <button type="button" class="ai-redact-btn" data-ai-redact="${esc(m.id)}" aria-label="${esc(tr('aiRedactBtn'))}" title="${esc(tr('aiRedactBtn'))}">${ico('s-scissors')}</button>
                    <button type="button" class="ai-del" data-ai-del="${esc(m.id)}" aria-label="${esc(tr('aiDelMsg'))}">×</button> </div>
                  ${!isUser ? `<button type="button" class="ai-speak" data-ai-speak-id="${esc(m.id)}" aria-label="${esc(tr('aiSpeak'))}">${ico('s-volume')}</button>` : ''} </div> ${isRedacting ? `
                  <div class="ai-redact-panel" data-redact-panel="${esc(m.id)}"> <b style="font-size:.82rem;color:var(--rose-text)">${esc(tr('aiRedactTitle'))}</b> <span class="tiny muted">${esc(tr('aiRedactHint'))}</span>
                    ${chunks.length ? `<div class="ai-redact-chips">${chunks.map((ch, idx) => `<button type="button" class="ai-redact-chip" data-redact-chip="${idx}" aria-pressed="${redactCustomText === ch}">${esc(ch.length > 72 ? ch.slice(0, 72) + '…' : ch)}</button>`).join('')}</div>` : ''}
                    <input id="redactCustomIn" class="inp" style="min-height:38px;font-size:.85rem" maxlength="300" value="${esc(redactCustomText)}" placeholder="${esc(tr('aiRedactCustomPh'))}">
                    <label class="ai-redact-forget"><input type="checkbox" id="redactForgetCb" ${redactForget ? 'checked' : ''}><span>${esc(tr('aiRedactForget'))}</span></label> <div class="actionrow">
                      <button type="button" class="btn sm" id="redactApplyBtn">${esc(tr('aiRedactApply'))}</button> <button type="button" class="btn soft sm" id="redactCancelBtn">${esc(tr('cancel'))}</button> </div> </div>` : ''}
                ${!isUser && Array.isArray(m.appliedLabels) && m.appliedLabels.length ? ` <div class="ai-actions-bar"> <span>✓ ${esc(m.appliedLabels.join(' · '))}</span>
                    ${ui.undoSnapshots.has(m.id) ? `<button type="button" data-ai-undo="${esc(m.id)}">${esc(tr('aiActionUndo'))}</button>` : ''} </div>` : ''}
                ${!isUser && dlMerged.length ? ` <div class="ai-deeplink-row">${dlMerged.map(l => `<button type="button" class="ai-deeplink-pill" data-bloom-route="${esc(l.route)}">${esc(l.label)}</button>`).join('')}</div>` : ''}
                ${!isUser && Array.isArray(m.webSources) && m.webSources.length ? ` <div class="ai-deeplink-row ai-web-sources" aria-label="${esc(L() === 'ar' ? 'مصادر الويب' : 'Web sources')}">${m.webSources.slice(0, 5).filter(s => /^https?:\/\//i.test(String(s?.url || ''))).map(s => `<a class="ai-deeplink-pill ai-source-pill" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">🌐 ${esc(String(s.title || s.domain || s.url).slice(0, 44))}</a>`).join('')}</div>` : ''}
                ${!isUser && m.comfortCard ? `<div class="module-card" style="margin-top:8px;padding:10px;display:grid;gap:6px;background:var(--cream);border-color:var(--primary)"><small class="tiny" style="font-weight:700;color:var(--primary-strong)">${esc(L() === 'ar' ? `📿 ${m.comfortCard.grade} · نص منقول حرفيًا (بدون تعديل AI)` : `📿 ${m.comfortCard.grade} · Verbatim source text (unmodified)`)}</small><p dir="rtl" style="font-family:'Amiri',serif;font-size:1.02rem;line-height:1.8;white-space:pre-line">${esc(m.comfortCard.hadithAr)}</p>${m.comfortCard.explanationAr ? `<p dir="rtl" class="tiny muted" style="white-space:pre-line">${esc(m.comfortCard.explanationAr)}</p>` : ''}<p dir="ltr" class="tiny" style="border-top:1px dashed var(--line);padding-top:6px;white-space:pre-line">${esc(m.comfortCard.hadithEn)}</p>${m.comfortCard.explanationEn ? `<p dir="ltr" class="tiny muted" style="white-space:pre-line">${esc(m.comfortCard.explanationEn)}</p>` : ''}</div>` : ''}
                ${!isUser && Array.isArray(m.uiHints) && m.uiHints.includes('open_settings_cycle') ? ` <div class="ai-actions-bar">
                    <button type="button" class="tiny-link" data-act="wellnessOpen">${esc(L() === 'ar' ? 'فتح إعدادات متابعة الدورة ←' : 'Open Cycle Tracker Settings →')}</button> </div>` : ''} ${!isUser ? `
                  <div class="actionrow" style="margin-top:4px;justify-content:flex-end"> <button type="button" class="tiny-link" data-ai-report="${esc(m.id)}">${esc(L() === 'ar' ? 'الإبلاغ عن رد' : 'Report output')}</button>
                  </div>` : ''} </div> </div>`;
        }).join('') : `<p class="tiny muted" style="text-align:center;padding:18px 8px">${esc(L() === 'ar' ? 'ابدئي بكلمة أو اضغطي أي اقتراح بالأعلى ♡' : 'Say hi or tap a quick prompt above ♡')}</p>`} </div>
      ${pendingSuggestedRem ? `<button type="button" class="ai-sug-rem" id="aiAcceptRem">${ico('s-bell')} ${esc(tr('aiAddSuggestedRem', { time: pendingSuggestedRem.time }))} · ${esc(pendingSuggestedRem.title)}</button>` : ''}
      <div class="voice-bar"> <span>${ico('s-mic').replace('class="ico"', 'class="ico" style="width:14px;height:14px;display:inline;vertical-align:middle"')} ${esc(L() === 'ar' ? 'لهجة الصوت' : 'Voice dialect')}</span>
        <select id="aiDialectSel" class="dialect-select" aria-label="${esc(L() === 'ar' ? 'لهجة الصوت' : 'Voice dialect')}">
          ${dialectOptions.map(([v, label]) => `<option value="${esc(v)}" ${(_bdCtx.S.voiceDialect || 'auto') === v ? 'selected' : ''}>${esc(label)}</option>`).join('')} </select> </div> <div class="ai-compose">
        ${voice.supported ? `<button type="button" class="ai-mic ${voiceState === 'recording' ? 'recording' : ''}" id="aiMicBtn" aria-label="${esc(voiceState === 'recording' ? tr('voiceStopSend') : tr('aiVoiceStart'))}">${ico('s-mic')}</button>` : ''}
        <input id="aiInput" class="inp" maxlength="1000" placeholder="${esc(tr('aiPlaceholder'))}"> <button type="button" class="btn sm" id="aiSendBtn">${esc(tr('aiSend'))}</button> </div> <div class="mem-drawer">
        <button type="button" id="memToggleBtn" style="display:flex;align-items:center;justify-content:space-between;width:100%;font-weight:700;font-size:.88rem">
          <span>${ico('s-eye').replace('class="ico"', 'class="ico" style="width:16px;height:16px;display:inline;vertical-align:middle"')} ${esc(tr('aiMemoryTitle'))} (${mems.length + learnedTraits.length})</span>
          <span class="tiny muted">${ui.memOpen ? '▲' : '▼'}</span> </button> ${ui.memOpen ? ` <p class="tiny muted" style="margin-top:6px">${esc(tr('aiPrivacyNote'))}</p> ${toneLine} <div class="mem-list">
            ${mems.length ? mems.map(m => `<span class="mem-chip">${esc(m.text)}<button type="button" data-mem-del="${esc(m.id)}" aria-label="Delete">×</button></span>`).join('') : ''}
            ${learnedTraits.map(trItem => `<span class="trait-pill">${esc(trItem.text)}<button type="button" data-trait-del="${esc(trItem.id)}" data-trait-txt="${esc(trItem.text)}" aria-label="Forget">×</button></span>`).join('')}
            ${(!mems.length && !learnedTraits.length) ? `<span class="tiny muted">${esc(tr('aiMemoryEmpty'))}</span>` : ''} </div> <div class="ai-compose" style="margin-top:8px">
            <input id="memInput" class="inp" maxlength="160" placeholder="${esc(tr('aiMemoryPh'))}" style="min-height:38px;font-size:.88rem"> <button type="button" class="btn soft sm" id="memAddBtn">${esc(tr('aiMemoryAdd'))}</button>
          </div> <div class="actionrow" style="margin-top:10px"> <button type="button" class="btn danger sm" id="memClearBtn">${ico('s-trash')}${esc(tr('aiMemoryClear'))}</button> </div> ` : ''} </div> `);
    const box = $('#aiChatBox');
    if (box && !redactMsgId) box.scrollTop = box.scrollHeight;
    const send = async (textOverride) => {
      const inp = $('#aiInput');
      const prompt = String(textOverride ?? inp?.value ?? '').trim();
      if (!prompt) return;
      if (inp) inp.value = '';
      pendingSuggestedRem = null;
      redactMsgId = null;
      const activeSid = _bdCtx.S.activeSessionId || 'default';
      const isGuest = activeSid === 'guest';
      const nowWithScope = { ...buildNowInfo(), sessionId: activeSid, guestMode: isGuest };
      const userMsg = { id: `m_${uid()}`, role: 'user', text: prompt, ts: Date.now(), sessionId: activeSid };
      if (isGuest) guestChatBuffer.push(userMsg);
      else { _bdCtx.S.aiChat.push(userMsg); saveNow(); }
      draw();
      const sendBtn = $('#aiSendBtn');
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = tr('aiThinking'); }
      const appMatchesRaw = await searchAppKnowledge(prompt, { lang: L(), countryCode: _bdCtx.S.profile?.countryCode }).catch(() => []);
      const appMatchesPayload = appMatchesRaw.map(m => ({ route: m.route, title: L() === 'ar' ? m.labelAr : m.labelEn }));
      const res = await askAiCompanion(prompt, _bdCtx.S, _bdCtx.S.weatherCache, { ...nowWithScope, appMatches: appMatchesPayload }, getApiBase(), { mode: 'chat', state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
      _bdCtx.lastAiSource = res.source || '';
      if (!isGuest && res.learnedMemory) {
        const lowerForgotten = new Set((_bdCtx.S.forgottenTopics || []).map(x => String(x).toLowerCase()));
        if (!lowerForgotten.has(String(res.learnedMemory).toLowerCase())) { addAiMemory(_bdCtx.S, res.learnedMemory, 'learned', { sessionId: activeSid }); }
      }
      if (res.suggestedReminder) pendingSuggestedRem = res.suggestedReminder;
      const msgId = `m_${uid()}`;
      let appliedLabels = [];
      let uiHints = [];
      if (Array.isArray(res.actions) && res.actions.length) {
        const exec = executeAiActions(res.actions);
        appliedLabels = exec.appliedLabels;
        uiHints = exec.uiHints || [];
        if (exec.undoSnapshot) ui.undoSnapshots.set(msgId, exec.undoSnapshot);
        if (appliedLabels.length) toast(tr('aiActionApplied'),tr('undo'),() => undoAiAction(msgId));
      }
      const comfortCard = null; // AI hadith auto-injection removed permanently per v11 policy
      const assistantMsg = {
        id: msgId, role: 'assistant', text: res.text, ts: Date.now(), sessionId: activeSid,
        ...(comfortCard ? { comfortCard } : {}),
        ...(appMatchesPayload.length ? { deepLinks: appMatchesPayload.map(m => ({ route: m.route, label: m.title })) } : {}),
        ...(Array.isArray(res.webSources) && res.webSources.length ? { webSources: res.webSources } : {}),
        ...(appliedLabels.length ? { appliedLabels } : {}),
        ...(uiHints.length ? { uiHints } : {})
      };
      if (isGuest) guestChatBuffer.push(assistantMsg);
      else { _bdCtx.S.aiChat.push(assistantMsg); saveNow(); }
      if (_bdCtx.S.localOnly === false) {
        fetchUnderstanding(_bdCtx.S.syncId, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} }).then(u => {
          if (u.ok && u.understanding) { _bdCtx.liveUnderstanding = u.understanding; if (ui.tab === 'today') renderMsg(); if (_bdCtx.sheetState?.type === 'ai' && ui.memOpen) draw(); }
        });
      }
      if (_bdCtx.sheetState?.type === 'ai') draw();
    };
    // Companion persona & voice gender are strictly locked (no contradictory separate voice toggle)
    const multiBtn = $('#aiMultiBtn');
    if (multiBtn) { multiBtn.onclick = () => { aiMultiMode = !aiMultiMode; if (!aiMultiMode) aiSelectedIds.clear(); redactMsgId = null; draw(); }; }
    const selCancelBtn = $('#aiSelCancelBtn');
    if (selCancelBtn) { selCancelBtn.onclick = () => { aiMultiMode = false; aiSelectedIds.clear(); draw(); }; }
    const delSelBtn = $('#aiDelSelBtn');
    if (delSelBtn) {
      delSelBtn.onclick = () => {
        const ids = Array.from(aiSelectedIds);
        if (!ids.length) return;
        const activeSid = _bdCtx.S.activeSessionId || 'default';
        let count = 0;
        if (activeSid === 'guest') {
          const idSet = new Set(ids);
          for (let i = guestChatBuffer.length - 1; i >= 0; i--) {
            if (idSet.has(guestChatBuffer[i].id)) { guestChatBuffer.splice(i, 1); count++; }
          }
        } else {
          count = deleteChatMessages(_bdCtx.S, ids, { forgetSnippets: false });
          saveNow();
        }
        ids.forEach(id => ui.undoSnapshots.delete(id));
        aiSelectedIds.clear();
        aiMultiMode = false;
        if (count > 0) toast(tr('aiMsgDeleted'));
        draw();
      };
    }
    $$('[data-ai-chk]').forEach(cb => {
      cb.onchange = () => { const id = cb.dataset.aiChk; if (cb.checked) aiSelectedIds.add(id); else aiSelectedIds.delete(id); draw(); };
    });
    const accBtn = $('#aiAcceptRem');
    if (accBtn && pendingSuggestedRem) {
      accBtn.onclick = () => {
        if (_bdCtx.S._cleared?.reminders) _bdCtx.S._cleared.reminders = false;
        if (_bdCtx.S.fieldMeta?.reminders?.cleared) _bdCtx.S.fieldMeta.reminders = { ..._bdCtx.S.fieldMeta.reminders, cleared: false, updatedAt: Date.now() };
        _bdCtx.S.reminders.push({
          id: `rem_${uid()}`,
          time: pendingSuggestedRem.time,
          enabled: true,
          label: { ar: pendingSuggestedRem.title, en: pendingSuggestedRem.title },
          title: pendingSuggestedRem.title
        });
        pendingSuggestedRem = null;
        saveNow();
        if (isNativeApp()) scheduleNativeReminders(_bdCtx.S.reminders, L());
        toast(tr('aiAddedRem'));
        draw();
      };
    }
    const dSel = $('#aiDialectSel');
    if (dSel) dSel.onchange = () => { _bdCtx.S.voiceDialect = dSel.value || 'auto'; save(); };
    const micBtn = $('#aiMicBtn');
    if (micBtn) micBtn.onclick = () => voice.toggle();
    $('#aiSendBtn').onclick = () => send();
    $('#aiInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    $$('[data-ai-q]').forEach(b => { b.onclick = () => send(b.dataset.aiQ); });
    $$('[data-ai-speak-id]').forEach(b => {
      b.onclick = () => {
        const pool = (_bdCtx.S.activeSessionId || 'default') === 'guest' ? guestChatBuffer : (_bdCtx.S.aiChat || []);
        const msg = pool.find(m => m.id === b.dataset.aiSpeakId);
        if (msg) speakText(msg.text, b);
      };
    });
    $$('[data-ai-undo]').forEach(b => { b.onclick = () => { if (undoAiAction(b.dataset.aiUndo)) draw(); }; });
    $$('[data-ai-report]').forEach(b => {
      b.onclick = () => {
        const pool = (_bdCtx.S.activeSessionId || 'default') === 'guest' ? guestChatBuffer : (_bdCtx.S.aiChat || []);
        const msg = pool.find(m => m.id === b.dataset.aiReport);
        if (!msg) return;
        _bdCtx.S.reportedAiOutputs = Array.isArray(_bdCtx.S.reportedAiOutputs) ? _bdCtx.S.reportedAiOutputs : [];
        _bdCtx.S.reportedAiOutputs.push({
          id: `rep_${uid()}`,
          msgId: msg.id,
          snippet: String(msg.text || '').slice(0, 200),
          reason: 'user_reported',
          at: Date.now()
        });
        _bdCtx.S.reportedAiOutputs = _bdCtx.S.reportedAiOutputs.slice(-50);
        saveNow();
        toast(L() === 'ar' ? 'تم تسجيل البلاغ عن الرد محليًا للمراجعة ✓' : 'AI output reported for safety review ✓');
      };
    });
    $$('[data-ai-redact]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.aiRedact;
        if (redactMsgId === id) { redactMsgId = null; redactCustomText = ''; } else { redactMsgId = id; redactCustomText = ''; redactForget = true; }
        draw();
      };
    });
    if (redactMsgId) {
      const isGuestRedact = (_bdCtx.S.activeSessionId || 'default') === 'guest';
      const targetPool = isGuestRedact ? guestChatBuffer : (_bdCtx.S.aiChat || []);
      const targetMsg = targetPool.find(m => m.id === redactMsgId);
      const chunks = targetMsg ? splitRedactChunks(targetMsg.text) : [];
      $$('[data-redact-chip]').forEach(chBtn => {
        chBtn.onclick = () => {
          const picked = chunks[+chBtn.dataset.redactChip] || '';
          redactCustomText = picked;
          const ci = $('#redactCustomIn');
          if (ci) ci.value = picked;
          $$('[data-redact-chip]').forEach(x => x.setAttribute('aria-pressed', x === chBtn));
        };
      });
      const ci = $('#redactCustomIn');
      if (ci) ci.addEventListener('input', e => { redactCustomText = e.target.value; });
      const fcb = $('#redactForgetCb');
      if (fcb) fcb.onchange = e => { redactForget = Boolean(e.target.checked); };
      const rCancel = $('#redactCancelBtn');
      if (rCancel) rCancel.onclick = () => { redactMsgId = null; redactCustomText = ''; draw(); };
      const rApply = $('#redactApplyBtn');
      if (rApply) rApply.onclick = async () => {
        const snippet = (ci?.value ?? redactCustomText ?? '').trim();
        if (!snippet || !redactMsgId) return;
        const res = isGuestRedact
          ? redactChatMessagePart({ aiChat: guestChatBuffer, forgottenTopics: [] }, redactMsgId, snippet, { forget: false })
          : redactChatMessagePart(_bdCtx.S, redactMsgId, snippet, { forget: redactForget });
        if (!res.ok) { toast(L() === 'ar' ? 'النص غير موجود داخل هذه الرسالة' : 'Snippet not found in this message'); return; }
        if (res.deletedWhole) ui.undoSnapshots.delete(redactMsgId);
        if (!isGuestRedact && redactForget) {
          const nt = norm(res.removedSnippet || snippet);
          for (const mem of (_bdCtx.S.aiMemories || []).slice()) {
            const nmTxt = norm(mem.text || '');
            if (nmTxt && nt && (nmTxt === nt || nmTxt.includes(nt) || nt.includes(nmTxt))) { deleteAiMemory(_bdCtx.S, mem.id); }
          }
          if (_bdCtx.liveUnderstanding && Array.isArray(_bdCtx.liveUnderstanding.traits) && nt) {
            _bdCtx.liveUnderstanding.traits = _bdCtx.liveUnderstanding.traits.filter(x => {
              const nx = norm(x.text || '');
              return nx && nx !== nt && !nx.includes(nt) && !nt.includes(nx);
            });
          }
          forgetUnderstandingTrait(_bdCtx.S.syncId, { topic: res.removedSnippet || snippet }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
        }
        redactMsgId = null;
        redactCustomText = '';
        if (!isGuestRedact) saveNow();
        toast(tr('aiRedactedOk'));
        draw();
      };
    }
    $$('[data-bloom-route]').forEach(b => { b.onclick = () => navigateBloomRoute(b.dataset.bloomRoute); });
    $$('[data-ai-del]').forEach(b => {
      b.onclick = () => {
        if ((_bdCtx.S.activeSessionId || 'default') === 'guest') {
          const idx = guestChatBuffer.findIndex(m => m.id === b.dataset.aiDel);
          if (idx >= 0) guestChatBuffer.splice(idx, 1);
        } else {
          deleteChatMessage(_bdCtx.S, b.dataset.aiDel);
          saveNow();
        }
        ui.undoSnapshots.delete(b.dataset.aiDel);
        aiSelectedIds.delete(b.dataset.aiDel);
        if (redactMsgId === b.dataset.aiDel) redactMsgId = null;
        toast(tr('aiMsgDeleted'));
        draw();
      };
    });
    $('#memToggleBtn').onclick = () => {
      ui.memOpen = !ui.memOpen;
      draw();
      if (ui.memOpen && _bdCtx.S.localOnly === false) {
        fetchUnderstanding(_bdCtx.S.syncId, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} }).then(u => {
          if (u.ok && u.understanding) { _bdCtx.liveUnderstanding = u.understanding; if (_bdCtx.sheetState?.type === 'ai') draw(); }
        });
      }
    };
    if (ui.memOpen) {
      $$('[data-mem-del]').forEach(b => {
        b.onclick = async () => {
          const target = (_bdCtx.S.aiMemories || []).find(x => x.id === b.dataset.memDel);
          const topic = target?.text || '';
          deleteAiMemory(_bdCtx.S, b.dataset.memDel);
          if (_bdCtx.liveUnderstanding && Array.isArray(_bdCtx.liveUnderstanding.traits) && topic) {
            const nt = norm(topic);
            _bdCtx.liveUnderstanding.traits = _bdCtx.liveUnderstanding.traits.filter(x => {
              const nx = norm(x.text || '');
              return nx && nx !== nt && !nx.includes(nt) && !nt.includes(nx);
            });
          }
          saveNow();
          await forgetUnderstandingTrait(_bdCtx.S.syncId, { topic }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
          toast(tr('aiMemoryRemoved'));
          draw();
        };
      });
      $$('[data-trait-del]').forEach(b => {
        b.onclick = async () => {
          const txt = b.dataset.traitTxt || '';
          const nt = norm(txt);
          if (txt && !_bdCtx.S.forgottenTopics.includes(txt)) _bdCtx.S.forgottenTopics.push(txt);
          for (const m of (_bdCtx.S.aiMemories || []).slice()) {
            const nmTxt = norm(m.text || '');
            if (nmTxt && nt && (nmTxt === nt || nmTxt.includes(nt) || nt.includes(nmTxt))) { deleteAiMemory(_bdCtx.S, m.id); }
          }
          saveNow();
          const r = await forgetUnderstandingTrait(_bdCtx.S.syncId, { traitId: b.dataset.traitDel, topic: txt }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
          if (_bdCtx.liveUnderstanding) { _bdCtx.liveUnderstanding.traits = r.ok ? r.traits : (_bdCtx.liveUnderstanding.traits || []).filter(x => x.id !== b.dataset.traitDel); }
          toast(tr('aiMemoryRemoved'));
          draw();
        };
      });
      const addMem = () => {
        const mi = $('#memInput');
        if (!mi) return;
        const added = addAiMemory(_bdCtx.S, mi.value, 'preference', { sessionId: _bdCtx.S.activeSessionId || 'default' });
        if (added) { saveNow(); draw(); }
      };
      $('#memAddBtn').onclick = addMem;
      $('#memInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addMem(); } });
      $('#memClearBtn').onclick = e => armBtn(e.currentTarget, tr('aiMemoryClearConfirm'), async () => {
        guestChatBuffer.length = 0;
        clearAllAiData(_bdCtx.S);
        ui.undoSnapshots.clear();
        aiSelectedIds.clear();
        aiMultiMode = false;
        redactMsgId = null;
        saveNow();
        await forgetUnderstandingTrait(_bdCtx.S.syncId, { clearAll: true }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
        _bdCtx.liveUnderstanding = null;
        toast(tr('aiMemoryCleared'));
        draw();
      });
    }
    if (typeof initialPrompt === 'string' && initialPrompt.trim()) { const pSend = initialPrompt.trim(); initialPrompt = ''; setTimeout(() => send(pSend), 80); }
  };
  openSheet('<div></div>', { type: 'ai', onClose: () => { voice.cleanup(); stopActiveAudio(); } });
  _bdCtx.sheetCleanup = () => { voice.cleanup(); stopActiveAudio(); };
  if (_bdCtx.S.localOnly === false) {
    fetchUnderstanding(_bdCtx.S.syncId, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} }).then(u => {
      if (u.ok && u.understanding) { _bdCtx.liveUnderstanding = u.understanding; if (_bdCtx.sheetState?.type === 'ai') draw(); }
    });
  }
  draw();
}


  return { resetSpeakBtn, stopActiveAudio, fallbackBrowserSpeak, speakText, createVoiceController, splitRedactChunks, openAiSheet };
}
