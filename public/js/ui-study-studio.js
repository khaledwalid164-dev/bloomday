// Extracted from public/js/app.js (Wave 36 modularization): NotebookLM-Grade Smart Study Studio.
// Zero circular dependencies: never imports from ./app.js.
import { getApiBase, buildAiContext, analyzeStudySources, askStudyQuestion } from './sync-and-ai.js';
import { MAX_STUDY_BYTES, MAX_STUDY_SOURCES, MAX_TEXT_CHARS_PER_SOURCE, prepareStudySourceFromFile, normalizeStudySource, stripBinaryFromSources, sanitizeClassification, createStudyNotebook, sanitizeStudyNotebooks, buildNotebookLmExportMarkdown, renderMindMapHTML } from './study.js';
import { buildLocalBm25Index, searchNotebookLocal } from './study-rag.js';
import { defPrintable, applyPrintablePatch } from './printable.js';

const WORKER_MAX_SOURCES = 12;
const WORKER_MAX_BINARY_BYTES = 6 * 1024 * 1024;
const WORKER_MAX_TEXT_CHARS_PER_SOURCE = 48000;
const WORKER_MAX_TOTAL_TEXT_CHARS = 200000;
const COMPANION_TONE_VOICES = {
  female: [
    ['Kore', 'Warm', 'دافئة'],
    ['Aoede', 'Clear', 'واضحة'],
    ['Leda', 'Calm', 'هادئة'],
    ['Zephyr', 'Bright', 'مشرقة'],
    ['Autonoe', 'Gentle', 'لطيفة']
  ],
  male: [
    ['Charon', 'Deep', 'عميق'],
    ['Puck', 'Lively', 'حيوي'],
    ['Fenrir', 'Steady', 'ثابت'],
    ['Orus', 'Crisp', 'واضح'],
    ['Algenib', 'Warm', 'دافئ']
  ]
};

function estimateBinarySourceBytes(src) {
  if (!src || (src.kind !== 'pdf' && src.kind !== 'image')) return 0;
  const declared = Number(src.sizeBytes || 0);
  const b64 = String(src.dataBase64 || '').replace(/^data:[^;,]+;base64,/i, '').replace(/\s+/g, '');
  const fromB64 = b64 ? Math.max(0, Math.floor((b64.length * 3) / 4)) : 0;
  return Math.max(declared > 0 ? declared : 0, fromB64);
}

function safeSliceHead(str, len) {
  let end = Math.max(0, Math.min(str.length, len));
  if (end > 0 && end < str.length) {
    const c = str.charCodeAt(end - 1);
    if (c >= 0xd800 && c <= 0xdbff) end--;
  }
  return str.slice(0, end);
}

function safeSliceTail(str, len) {
  let start = Math.max(0, str.length - Math.max(0, len));
  if (start > 0 && start < str.length) {
    const c = str.charCodeAt(start);
    if (c >= 0xdc00 && c <= 0xdfff) start++;
  }
  return str.slice(start);
}

function sampleHeadMidTail(text, budget, extraMid = '') {
  const full = String(text || '');
  if (full.length <= budget) return full;
  const sep = '\n[...]\n';
  if (budget <= sep.length * 2 + 24) {
    const h = Math.max(1, Math.floor((budget - sep.length) / 2));
    const t = Math.max(1, budget - sep.length - h);
    return `${safeSliceHead(full, h)}${sep}${safeSliceTail(full, t)}`.slice(0, budget);
  }
  const usable = budget - sep.length * 2;
  const head = Math.max(16, Math.floor(usable * 0.3));
  const tail = Math.max(16, Math.floor(usable * 0.3));
  const midBudget = Math.max(0, usable - head - tail);
  let midPart = '';
  if (midBudget > 0) {
    const cleanExtra = String(extraMid || '').trim();
    if (cleanExtra && !full.slice(0, head).includes(cleanExtra.slice(0, 24))) {
      midPart = safeSliceHead(cleanExtra, midBudget);
    } else {
      const midStart = Math.max(head, Math.floor((full.length - midBudget) / 2));
      midPart = full.slice(midStart, midStart + midBudget).trim();
    }
  }
  return `${safeSliceHead(full, head).trimEnd()}${sep}${midPart}${sep}${safeSliceTail(full, tail).trimStart()}`.slice(0, budget);
}

function allocateWaterFillBudgets(lengths, totalBudget) {
  const n = lengths.length;
  const alloc = new Array(n).fill(0);
  const done = new Array(n).fill(false);
  let remaining = Math.max(0, totalBudget);
  let active = n;
  while (active > 0) {
    const share = Math.floor(remaining / active);
    let settledAny = false;
    for (let i = 0; i < n; i++) {
      if (done[i]) continue;
      if (lengths[i] <= share) {
        alloc[i] = lengths[i];
        remaining -= lengths[i];
        done[i] = true;
        active--;
        settledAny = true;
      }
    }
    if (!settledAny) {
      let rem = remaining - share * active;
      for (let i = 0; i < n; i++) {
        if (done[i]) continue;
        alloc[i] = share + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
      }
      break;
    }
  }
  return alloc;
}

function compactSourcesForWorker(sources, query = '') {
  const list = Array.isArray(sources) ? sources : [];
  const totalBinaryBytes = list.reduce((sum, s) => sum + estimateBinarySourceBytes(s), 0);
  const totalTextChars = list.reduce((sum, s) => sum + (s?.kind === 'text' ? String(s.text || '').length : 0), 0);
  const anyOversizedText = list.some(s => s?.kind === 'text' && String(s.text || '').length > WORKER_MAX_TEXT_CHARS_PER_SOURCE);
  const exceeds = list.length > WORKER_MAX_SOURCES || totalBinaryBytes > WORKER_MAX_BINARY_BYTES || anyOversizedText || totalTextChars > WORKER_MAX_TOTAL_TEXT_CHARS;
  if (!exceeds) return { sources: list, compacted: false, droppedBinaries: 0 };

  const keptBinary = [];
  const textCandidates = [];
  let usedBinBytes = 0;
  let droppedBinaries = 0;
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    if (s.kind === 'pdf' || s.kind === 'image') {
      const sz = estimateBinarySourceBytes(s);
      if (keptBinary.length < WORKER_MAX_SOURCES && s.dataBase64 && usedBinBytes + sz <= WORKER_MAX_BINARY_BYTES) {
        keptBinary.push(s);
        usedBinBytes += sz;
      } else {
        droppedBinaries++;
        if (s.text || s.textPreview) {
          textCandidates.push({ id: s.id, kind: 'text', mimeType: 'text/plain', title: s.title, text: String(s.text || s.textPreview) });
        }
      }
    } else if (String(s.text || s.textPreview || '').trim()) {
      textCandidates.push({ id: s.id, kind: 'text', mimeType: 'text/plain', title: s.title, text: String(s.text || s.textPreview) });
    }
  }

  const slotsLeft = Math.max(0, WORKER_MAX_SOURCES - keptBinary.length);
  if (!slotsLeft || !textCandidates.length) {
    return { sources: keptBinary, compacted: true, droppedBinaries };
  }

  const idx = buildLocalBm25Index(textCandidates);
  const hits = searchNotebookLocal(query || 'summary overview main concepts key points', idx, { topK: Math.min(40, Math.max(12, textCandidates.length * 2)), maxQuoteChars: 900 });
  const hitsBySource = new Map();
  for (const h of hits) {
    const arr = hitsBySource.get(h.sourceId) || [];
    arr.push(h.quote || h.text || '');
    hitsBySource.set(h.sourceId, arr);
  }

  const headerOverhead = textCandidates.reduce((sum, s) => sum + `[Source: ${s.title}]\n`.length + 4, 0);
  const usableTotal = Math.max(textCandidates.length * 80, WORKER_MAX_TOTAL_TEXT_CHARS - headerOverhead);
  const budgets = allocateWaterFillBudgets(textCandidates.map(s => s.text.length), usableTotal);
  const prepared = textCandidates.map((s, i) => {
    const budget = Math.min(WORKER_MAX_TEXT_CHARS_PER_SOURCE, Math.max(60, budgets[i]));
    const rel = (hitsBySource.get(s.id) || []).filter(Boolean).join('\n');
    const body = s.text.length <= budget ? s.text : sampleHeadMidTail(s.text, budget, rel);
    return { ...s, text: body };
  });

  const outText = [];
  if (prepared.length <= slotsLeft) {
    for (const s of prepared) outText.push(s);
  } else {
    const grouped = Array.from({ length: slotsLeft }, () => []);
    prepared.forEach((s, i) => grouped[i % slotsLeft].push(s));
    grouped.forEach((group, gi) => {
      const combined = group.map(s => `[Source: ${s.title}]\n${s.text}`).join('\n\n');
      outText.push({
        id: `rag_pack_${gi + 1}`,
        kind: 'text',
        mimeType: 'text/plain',
        title: group.length === 1 ? group[0].title : `Study Digest ${gi + 1} (${group.length} sources)`,
        text: combined
      });
    });
  }

  return { sources: [...keptBinary, ...outText].slice(0, WORKER_MAX_SOURCES), compacted: true, droppedBinaries };
}

export function createStudyStudioController(_bdCtx) {
  const { $, $$, esc, ico, round, L, tr, ui, downloadBlobFile, save, saveNow, buildNowInfo, toast, openSheet, setSheetBody, executeAiActions, stopActiveAudio, speakText, openPrintableStudio } = _bdCtx;

function buildActiveNotebookObject(rawAnalysis, meta = {}) {
  const raw = rawAnalysis && typeof rawAnalysis === 'object' ? rawAnalysis : {};
  const rawKp = Array.isArray(raw.keyPoints) ? raw.keyPoints : [];
  const kpFormatted = rawKp.map(kp => {
    if (typeof kp === 'string') return kp;
    if (kp && typeof kp === 'object') {
      const pt = String(kp.point || kp.text || '').trim();
      const cite = String(kp.citation || '').trim();
      return pt ? (cite ? `${pt} [${cite}]` : pt) : '';
    }
    return '';
  }).filter(Boolean);
  const rawFc = (Array.isArray(raw.flashcards) ? raw.flashcards : []).map(fc => ({
    front: fc?.front || fc?.q || fc?.question || '',
    back: fc?.back || fc?.a || fc?.answer || '',
    citation: fc?.citation || ''
  })).filter(fc => fc.front && fc.back);
  const rawQuiz = (Array.isArray(raw.quiz) ? raw.quiz : []).map(item => ({
    question: item?.question || item?.q || '',
    options: Array.isArray(item?.options) ? item.options : [],
    answerIndex: Number.isInteger(Number(item?.answerIndex)) ? Number(item.answerIndex) : (Number.isInteger(Number(item?.correctIndex)) ? Number(item.correctIndex) : 0),
    explanation: item?.explanation || '',
    citation: item?.citation || ''
  })).filter(q => q.question && q.options.length >= 2);
  const rawPlan = raw.studyPlan;
  const planAdvice = (!Array.isArray(rawPlan) && rawPlan && typeof rawPlan === 'object') ? String(rawPlan.advice || '') : '';
  const planActions = (!Array.isArray(rawPlan) && rawPlan && typeof rawPlan === 'object' && Array.isArray(rawPlan.actions)) ? rawPlan.actions : [];
  const planSteps = Array.isArray(rawPlan)
    ? rawPlan
    : planActions.map(a => ({
      title: a.title || a.task || '',
      durationMin: a.target || a.durationMin || 25,
      tip: a.note || a.tip || '',
      dayOffset: a.dayOffset || 0,
      cat: a.cat || 'study'
    })).filter(x => x.title);
  const audioScript = String(raw.audioScript || raw.audioOverviewScript || '').trim();
  const classification = sanitizeClassification(meta.classification ?? raw.classification);
  const base = createStudyNotebook({
    id: meta.id,
    title: meta.title || raw.title || (ui.studySources[0]?.title) || (L() === 'en' ? 'Study Notebook' : 'دفتر مذاكرة'),
    goal: meta.goal || '',
    sources: stripBinaryFromSources(meta.sources || ui.studySources),
    analysis: {
      summary: raw.summary || '',
      citations: Array.isArray(raw.citations) ? raw.citations : rawKp.map(k => (k && typeof k === 'object' ? k.citation : '')).filter(Boolean),
      keyPoints: kpFormatted,
      topics: Array.isArray(raw.topics) ? raw.topics : [],
      flashcards: rawFc,
      quiz: rawQuiz,
      audioScript,
      mindMap: raw.mindMap || null,
      studyPlan: planSteps
    },
    ...(classification ? { classification } : {}),
    qaHistory: Array.isArray(meta.qaHistory) ? meta.qaHistory : []
  });
  return {
    notebook: base,
    advice: planAdvice,
    actions: planActions,
    rawKeyPoints: rawKp.map(kp => (typeof kp === 'object' && kp ? { point: kp.point || kp.text || '', citation: kp.citation || '' } : { point: String(kp), citation: '' })).filter(x => x.point),
    rawQuiz
  };
}

function notebookPlanToActions(nbView) {
  if (!nbView) return [];
  if (Array.isArray(nbView.actions) && nbView.actions.length) return nbView.actions;
  const steps = nbView.notebook?.analysis?.studyPlan || [];
  return steps.slice(0, 10).map(step => ({
    type: 'add_goal',
    title: step.title,
    cat: step.cat || 'study',
    kind: step.durationMin ? 'time' : 'check',
    target: step.durationMin || 25,
    unit: L() === 'en' ? 'min' : 'دقيقة',
    dayOffset: step.dayOffset ? 1 : 0
  }));
}

function openStudyStudio() {
  if (!ui.studyActiveNb && Array.isArray(_bdCtx.S.studyNotebooks) && _bdCtx.S.studyNotebooks.length) {
    ui.studyActiveNb = buildActiveNotebookObject(_bdCtx.S.studyNotebooks[0].analysis, _bdCtx.S.studyNotebooks[0]);
    ui.studyQa = Array.isArray(_bdCtx.S.studyNotebooks[0].qaHistory) ? _bdCtx.S.studyNotebooks[0].qaHistory.slice() : [];
  }
  let lastCoverage = null;
  const getSourcesForRequest = () => {
    if (ui.studySources.length) return ui.studySources;
    const saved = ui.studyActiveNb?.notebook?.sources || [];
    return saved .map(s => (s.textPreview ? { id: s.id, kind: 'text', title: s.title, text: s.textPreview, mimeType: 'text/plain' } : null)) .filter(Boolean);
  };
  const draw = () => {
    const nbView = ui.studyActiveNb;
    const nb = nbView?.notebook || null;
    const a = nb?.analysis || null;
    const cGender = _bdCtx.S.settings?.companionGender === 'male' ? 'male' : 'female';
    const toneVoices = COMPANION_TONE_VOICES[cGender];
    const activeVoice = toneVoices.some(([id]) => id === _bdCtx.S.settings?.voiceName) ? _bdCtx.S.settings.voiceName : toneVoices[0][0];
    const savedNbs = (_bdCtx.S.studyNotebooks || []).filter(x => x && x.id && !(_bdCtx.S.deletedNotebookIds || []).includes(x.id));
    const domLabels = tr('studyDomains') && typeof tr('studyDomains') === 'object' ? tr('studyDomains') : {};
    const diffLabels = tr('studyDifficulties') && typeof tr('studyDifficulties') === 'object' ? tr('studyDifficulties') : {};
    const nbDomains = Array.from(new Set(savedNbs.map(x => x.classification?.domain || 'general')));
    if (ui.studyFilter !== 'all' && !nbDomains.includes(ui.studyFilter)) ui.studyFilter = 'all';
    const filteredSavedNbs = ui.studyFilter === 'all' ? savedNbs : savedNbs.filter(x => (x.classification?.domain || 'general') === ui.studyFilter);
    const tabs = [
      ['summary', tr('studyTabSummary')],
      ['ask', tr('studyTabAsk')],
      ['cards', tr('studyTabCards')],
      ['audio', tr('studyTabAudio')],
      ['plan', tr('studyTabPlan')]
    ];
    let panelHtml = '';
    if (!nb || !a) {
      panelHtml = `<div class="study-panel"><p class="muted tiny" style="text-align:center;padding:18px 8px">${esc(tr('studyNoSources'))}</p></div>`;
    } else if (ui.studyTab === 'summary') {
      const kps = nbView.rawKeyPoints?.length ? nbView.rawKeyPoints : (a.keyPoints || []).map(p => ({ point: p, citation: '' }));
      const cls = nb.classification || null;
      const metaHtml = (cls || lastCoverage) ? ` <div class="study-meta-row"> ${cls ? `<span class="study-meta-badge">${esc(domLabels[cls.domain] || cls.domain)}</span> ${cls.subject ? `<span class="study-meta-badge">${esc(cls.subject)}</span>` : ''}
          <span class="study-meta-badge">${esc(diffLabels[cls.difficulty] || cls.difficulty)}</span> <span class="study-meta-badge">${esc(tr('studyEstMins', { m: cls.estimatedStudyMins }))}</span>
          ${(cls.tags || []).map(tg => `<span class="study-tag">#${esc(tg)}</span>`).join('')}` : ''} ${lastCoverage ? `<span class="study-meta-badge">${esc(L() === 'en' ? `Sources sent: ${lastCoverage.included}/${lastCoverage.total}` : `المصادر المرسلة: ${lastCoverage.included}/${lastCoverage.total}`)}</span>` : ''} </div>` : '';
      panelHtml = ` <div class="study-panel"> <div> ${metaHtml} <h3 style="font-size:1rem;margin-bottom:6px">${esc(nb.title)}</h3> <p class="study-summary-text">${esc(a.summary || '')}</p> </div> ${kps.length ? ` <div>
              <h4 style="font-size:.92rem;color:var(--rose-text);margin-bottom:6px">${esc(tr('studyKeyPoints'))}</h4> <ul class="study-kp-list">
                ${kps.map(kp => `<li class="study-kp-item">${esc(kp.point)}${kp.citation ? `<span class="study-cite">${esc(kp.citation)}</span>` : ''}</li>`).join('')} </ul> </div>` : ''} ${a.mindMap ? ` <div>
              <h4 style="font-size:.92rem;color:var(--rose-text);margin-bottom:6px">${esc(tr('studyMindMap'))}</h4> ${renderMindMapHTML(a.mindMap, L())} </div>` : ''} </div>`;
    } else if (ui.studyTab === 'ask') {
      panelHtml = ` <div class="study-panel"> <div class="study-ask-chat" id="studyAskBox"> ${ui.studyQa.length ? ui.studyQa.map((m, i) => `
              <div class="ai-bubble ${m.role === 'user' ? 'user' : 'assistant'}" style="padding-inline-end:${m.role === 'user' ? '14px' : '34px'};max-width:94%"> ${esc(m.text)}
                ${Array.isArray(m.citations) && m.citations.length ? `<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">${m.citations.map(c => `<span class="study-cite" style="margin:0">${esc(c)}</span>`).join('')}</div>` : ''}
                ${m.role === 'assistant' ? `<button type="button" class="ai-speak" data-study-speak-qa="${i}" aria-label="${esc(tr('aiSpeak'))}">${ico('s-volume')}</button>` : ''}
              </div>`).join('') : `<p class="tiny muted" style="text-align:center;padding:12px 6px">${esc(tr('studyAskPh'))}</p>`} </div> <div class="ai-compose">
            <input id="studyAskIn" class="inp" maxlength="1000" placeholder="${esc(tr('studyAskPh'))}" style="min-height:42px;font-size:.9rem">
            <button type="button" class="btn sm" id="studyAskBtn" ${ui.studyAsking ? 'disabled' : ''}>${esc(ui.studyAsking ? tr('aiThinking') : tr('studyAskBtn'))}</button> </div> </div>`;
    } else if (ui.studyTab === 'cards') {
      const fcs = a.flashcards || [];
      const quiz = nbView.rawQuiz?.length ? nbView.rawQuiz : (a.quiz || []);
      let correctCount = 0;
      let answeredCount = 0;
      quiz.forEach((item, idx) => {
        const picked = ui.studyQuizAnswers[idx];
        if (picked !== undefined) { answeredCount++; const ansIdx = item.answerIndex ?? item.correctIndex ?? 0; if (picked === ansIdx) correctCount++; }
      });
      panelHtml = ` <div class="study-panel"> <div> <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px">
              <h4 style="font-size:.94rem;color:var(--rose-text);margin:0">${esc(tr('studyFlashcards'))} (${fcs.length})</h4> <span class="tiny muted">${esc(tr('studyFlipHint'))}</span> </div>
            ${fcs.length ? `<div class="flashcard-grid">${fcs.map((fc, i) => ` <button type="button" class="flashcard ${ui.studyFlipped.has(i) ? 'flipped' : ''}" data-card-flip="${i}"> <div class="flashcard-inner">
                  <div class="flashcard-face flashcard-front"><span class="flashcard-tag">Q${i + 1}</span><span>${esc(fc.front || fc.q)}</span></div>
                  <div class="flashcard-face flashcard-back"><span class="flashcard-tag">A${i + 1}</span><span>${esc(fc.back || fc.a)}</span></div> </div> </button>`).join('')}</div>` : `<p class="tiny muted">—</p>`} </div>
          ${quiz.length ? ` <div style="border-top:1px solid var(--line);padding-top:10px"> <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px">
                <h4 style="font-size:.94rem;color:var(--rose-text);margin:0">${esc(tr('studyQuiz'))} (${quiz.length})</h4>
                ${answeredCount ? `<span class="quiz-score">${esc(tr('studyQuizScore', { s: correctCount, n: quiz.length }))}</span>` : ''} </div> <div class="quiz-list"> ${quiz.map((item, qi) => {
                  const ansIdx = item.answerIndex ?? item.correctIndex ?? 0; const picked = ui.studyQuizAnswers[qi]; return `<div class="quiz-q"> <b style="font-size:.9rem">${qi + 1}. ${esc(item.question || item.q)}</b>
                    <div class="quiz-opts"> ${(item.options || []).map((opt, oi) => { let cls = 'quiz-opt'; if (picked !== undefined) { if (oi === ansIdx) cls += ' right'; else if (oi === picked) cls += ' wrong'; }
                        return `<button type="button" class="${cls}" data-quiz-q="${qi}" data-quiz-opt="${oi}">${esc(opt)}</button>`; }).join('')} </div>
                    ${picked !== undefined && item.explanation ? `<div class="quiz-exp">${esc(item.explanation)}</div>` : ''} </div>`; }).join('')} </div> </div>` : ''} </div>`;
    } else if (ui.studyTab === 'audio') {
      const script = a.audioScript || a.summary || '';
      const genderTag = cGender === 'male' ? tr('voiceMale') : tr('voiceFemale');
      panelHtml = ` <div class="study-panel"> <div class="study-audio-card"> <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
              <b style="font-size:.96rem">${ico('s-volume').replace('class="ico"', 'class="ico" style="width:18px;height:18px;display:inline;vertical-align:middle"')} ${esc(tr('studyAudioTitle'))}</b>
              <span class="study-badge">${esc(genderTag)}</span> </div>
            <div class="seg" role="group" aria-label="${esc(genderTag)}" style="display:flex;flex-wrap:wrap;gap:4px;padding:4px">
              ${toneVoices.map(([id, enTone, arTone]) => `<button type="button" data-study-voice="${id}" aria-pressed="${activeVoice === id}" style="min-height:28px;font-size:.76rem;padding:4px 8px">${esc(id)} · ${esc(L() === 'en' ? enTone : arTone)}</button>`).join('')}
            </div>
            <div class="study-audio-script">${esc(script || (L() === 'en' ? 'No script yet.' : 'لا يوجد نص صوتي بعد.'))}</div> <div class="actionrow">
              <button type="button" class="btn sm" id="studyAudioPlayBtn" data-lbl-idle="${esc(tr('studyAudioPlay'))}" data-lbl-stop="${esc(tr('studyAudioStop'))}" ${script ? '' : 'disabled'}>${esc(tr('studyAudioPlay'))}</button>
            </div> <span class="tiny muted">${esc(tr('voiceFallbackNote'))}</span> </div> </div>`;
    } else if (ui.studyTab === 'plan') {
      const steps = Array.isArray(a.studyPlan) ? a.studyPlan : [];
      panelHtml = ` <div class="study-panel"> <h4 style="font-size:.95rem;color:var(--rose-text);margin:0">${esc(tr('studyPlanTitle'))}</h4> ${nbView.advice ? `<p style="font-size:.9rem;line-height:1.65">${esc(nbView.advice)}</p>` : ''}
          ${steps.length ? `<ul class="study-kp-list">${steps.map(st => `<li class="study-kp-item"><b>${esc(st.title)}</b> <span class="tiny muted">(${st.durationMin || 25} ${esc(L() === 'en' ? 'min' : 'د')})</span>${st.tip ? `<div class="tiny muted">${esc(st.tip)}</div>` : ''}</li>`).join('')}</ul>` : ''}
          <div class="actionrow"> <button type="button" class="btn sm" id="studyApplyPlanBtn" ${notebookPlanToActions(nbView).length ? '' : 'disabled'}>${ico('s-plus')}${esc(tr('studyApplyPlan'))}</button>
            <button type="button" class="btn soft sm" id="studyOpenPdfBtn">${ico('s-print')}${esc(tr('studyApplyPdf'))}</button> </div> <div class="study-nlm-card">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"> <b>${esc(tr('studyNotebookLmTitle'))}</b> <span class="study-badge">NotebookLM</span> </div>
            <p class="tiny muted">${esc(tr('studyNotebookLmHint'))}</p> <div class="actionrow"> <button type="button" class="btn sm" id="studyExportMdBtn">${ico('s-save')}${esc(tr('studyExportMd'))}</button>
              <button type="button" class="btn soft sm" id="studyCopyMdBtn">${ico('s-copy')}${esc(tr('studyCopySources'))}</button>
              <a class="btn ghost sm" href="https://notebooklm.google.com/" target="_blank" rel="noopener noreferrer">${esc(tr('studyOpenNotebookLm'))} ↗</a> </div> </div> </div>`;
    }
    setSheetBody(` <div class="ai-head-row"> ${ico('s-study')} <div style="min-width:0"><h2 style="margin:0;font-size:1.2rem">${esc(tr('studyTitle'))}</h2><p class="muted tiny">${esc(tr('studySub'))}</p></div> </div> <div class="study-hero-banner">
        <img src="./images/study-hero.webp" alt="BloomDay Study Studio" width="480" height="300" decoding="async"> <div class="study-hero-overlay"> <span class="study-badge">✨ NotebookLM-Grade · ${esc(tr('studyBadge'))}</span>
          <span class="tiny" style="font-weight:700">${ui.studySources.length}/${MAX_STUDY_SOURCES}${lastCoverage ? ` · ${lastCoverage.included}/${lastCoverage.total}` : ''}</span> </div> </div> <div class="study-drop">
        <label class="study-upload-lbl" for="studyFileIn">${ico('s-up')}<span>${esc(tr('studyUpload'))}</span></label> <input type="file" id="studyFileIn" accept=".pdf,.txt,.md,.csv,.docx,image/*" multiple hidden>
        <span class="tiny muted">${esc(tr('studyUploadHint'))}</span> ${ui.studySources.length ? `<div class="study-src-list">${ui.studySources.map((src, i) => ` <span class="study-src-pill" title="${esc(src.title)}">
            <span>${src.kind === 'pdf' ? '📄' : src.kind === 'image' ? '🖼️' : '📝'} ${esc(src.title)}</span> <button type="button" data-src-rm="${i}" aria-label="${esc(tr('cancel'))}">×</button> </span>`).join('')}</div>` : ''}
        <div style="display:grid;gap:6px">
          <input id="studyPasteTitleIn" class="inp" style="min-height:38px;font-size:.86rem" maxlength="120" value="${esc(ui.studyPasteTitle)}" placeholder="${esc(L() === 'en' ? 'Optional note title' : 'عنوان اختياري للملاحظات')}">
          <textarea id="studyPasteIn" class="inp" rows="2" style="min-height:64px;font-size:.88rem" placeholder="${esc(tr('studyPastePh'))}">${esc(ui.studyPaste)}</textarea> <div class="actionrow">
            <button type="button" class="btn soft sm" id="studyPasteAddBtn">${ico('s-plus')}${esc(L() === 'en' ? 'Add text source' : 'أضيفي النص كمصدر')}</button> </div> </div> <div class="field" style="margin:2px 0 0">
          <label for="studyGoalIn" style="font-size:.84rem">${esc(tr('studyGoalLabel'))}</label>
          <input id="studyGoalIn" class="inp" style="min-height:40px;font-size:.88rem" maxlength="300" value="${esc(ui.studyGoal)}" placeholder="${esc(tr('studyGoalPh'))}"> </div>
        <button type="button" class="btn" id="studyAnalyzeBtn" ${ui.studyAnalyzing ? 'disabled' : ''}>${ico('s-ai')}<span>${esc(ui.studyAnalyzing ? tr('studyAnalyzing') : tr('studyAnalyze'))}</span></button> </div>
      <div class="study-tabs" role="tablist">
        ${tabs.map(([id, label]) => `<button type="button" class="tab" role="tab" data-study-tab="${id}" aria-selected="${ui.studyTab === id}">${esc(label)}</button>`).join('')} </div> ${panelHtml}
      <div style="margin-top:14px"> <h3 style="font-size:.94rem;margin-bottom:6px">${esc(tr('studySavedTitle'))} (${savedNbs.length})</h3> ${nbDomains.length > 1 ? `<div class="study-filter-row">
          <button type="button" class="tab" data-nb-filter="all" aria-pressed="${ui.studyFilter === 'all'}" style="min-height:30px;padding:4px 10px;font-size:.76rem">${esc(tr('studyFilterAll'))}</button>
          ${nbDomains.map(dom => `<button type="button" class="tab" data-nb-filter="${esc(dom)}" aria-pressed="${ui.studyFilter === dom}" style="min-height:30px;padding:4px 10px;font-size:.76rem">${esc(domLabels[dom] || dom)}</button>`).join('')}
        </div>` : ''} ${filteredSavedNbs.length ? `<div class="study-saved-strip">${filteredSavedNbs.map(snb => ` <div class="study-saved-card"> <b title="${esc(snb.title)}">${esc(snb.title)}</b>
            <span class="tiny muted">${(snb.sources || []).length} ${esc(L() === 'en' ? 'src' : 'مصدر')}${snb.classification?.domain ? ` · ${esc(domLabels[snb.classification.domain] || snb.classification.domain)}` : ''}</span>
            <div class="actionrow"> <button type="button" class="btn soft sm" data-nb-load="${esc(snb.id)}" style="flex:1;min-height:32px;font-size:.78rem">${esc(L() === 'en' ? 'Open' : 'فتح')}</button>
              <button type="button" class="btn danger sm" data-nb-del="${esc(snb.id)}" style="min-height:32px;padding:0 10px" aria-label="${esc(tr('studyDeleted'))}">×</button> </div>
          </div>`).join('')}</div>` : `<p class="tiny muted">${esc(tr('studyEmptySaved'))}</p>`} </div> `);
    const askBox = $('#studyAskBox');
    if (askBox) askBox.scrollTop = askBox.scrollHeight;
    const fileIn = $('#studyFileIn');
    if (fileIn) {
      fileIn.onchange = async () => {
        const files = Array.from(fileIn.files || []);
        for (const f of files) {
          if (ui.studySources.length >= MAX_STUDY_SOURCES) {
            toast(L() === 'en' ? `Max ${MAX_STUDY_SOURCES} sources allowed` : `الحد الأقصى ${MAX_STUDY_SOURCES} مصادر`);
            break;
          }
          if (f.size > MAX_STUDY_BYTES) {
            const maxMb = Math.round(MAX_STUDY_BYTES / (1024 * 1024));
            toast(L() === 'en' ? `File exceeds ${maxMb} MB limit` : `حجم الملف يتجاوز ${maxMb} ميجابايت`);
            continue;
          }
          const prep = await prepareStudySourceFromFile(f);
          if (prep.ok && prep.source) ui.studySources.push(prep.source); else toast(prep.error || (L() === 'en' ? 'Unsupported file' : 'نوع ملف غير مدعوم'));
        }
        fileIn.value = '';
        if (_bdCtx.sheetState?.type === 'study') draw();
      };
    }
    $$('[data-src-rm]').forEach(b => { b.onclick = () => { ui.studySources.splice(+b.dataset.srcRm, 1); draw(); }; });
    const pTitleIn = $('#studyPasteTitleIn');
    if (pTitleIn) pTitleIn.addEventListener('input', e => { ui.studyPasteTitle = e.target.value; });
    const pIn = $('#studyPasteIn');
    if (pIn) pIn.addEventListener('input', e => { ui.studyPaste = e.target.value; });
    const gIn = $('#studyGoalIn');
    if (gIn) gIn.addEventListener('input', e => { ui.studyGoal = e.target.value; });
    const addTextSource = () => {
      const text = String(ui.studyPaste || '').trim().slice(0, MAX_TEXT_CHARS_PER_SOURCE);
      if (!text) return false;
      if (ui.studySources.length >= MAX_STUDY_SOURCES) {
        toast(L() === 'en' ? `Max ${MAX_STUDY_SOURCES} sources allowed` : `الحد الأقصى ${MAX_STUDY_SOURCES} مصادر`);
        return false;
      }
      const normSrc = normalizeStudySource({
        kind: 'text',
        mimeType: 'text/plain',
        title: (ui.studyPasteTitle || '').trim() || (L() === 'en' ? `Notes ${ui.studySources.length + 1}` : `ملاحظات ${ui.studySources.length + 1}`),
        text
      });
      if (!normSrc) return false;
      ui.studySources.push(normSrc);
      ui.studyPaste = '';
      ui.studyPasteTitle = '';
      return true;
    };
    const pasteAddBtn = $('#studyPasteAddBtn');
    if (pasteAddBtn) pasteAddBtn.onclick = () => { if (addTextSource()) draw(); };
    const analyzeBtn = $('#studyAnalyzeBtn');
    if (analyzeBtn) {
      analyzeBtn.onclick = async () => {
        if (ui.studyPaste.trim() && ui.studySources.length < MAX_STUDY_SOURCES) addTextSource();
        if (!ui.studySources.length) { toast(tr('studyNoSources')); return; }
        ui.studyAnalyzing = true;
        const totalSources = ui.studySources.length;
        const oversizedBinaryCount = ui.studySources.filter(s => (s?.kind === 'pdf' || s?.kind === 'image') && estimateBinarySourceBytes(s) > WORKER_MAX_BINARY_BYTES).length;
        const packed = compactSourcesForWorker(ui.studySources, ui.studyGoal);
        const includedCount = Math.max(0, totalSources - packed.droppedBinaries);
        lastCoverage = { included: includedCount, total: totalSources, skippedLarge: oversizedBinaryCount };
        draw();
        let r = null;
        if (packed.sources.length) {
          if (oversizedBinaryCount > 0 || packed.droppedBinaries > 0) {
            toast(L() === 'en'
              ? `Skipped ${Math.max(oversizedBinaryCount, packed.droppedBinaries)} source(s) exceeding 6 MiB cloud cap`
              : `تم تخطي ${Math.max(oversizedBinaryCount, packed.droppedBinaries)} مصدر يتجاوز حد السحابة (6 ميجابايت)`);
          } else if (packed.compacted) {
            toast(L() === 'en' ? 'Large sources condensed locally via BM25 before analysis' : 'تم تكثيف المصادر الكبيرة محليًا عبر BM25 قبل التحليل');
          }
          r = await analyzeStudySources({
            syncId: _bdCtx.S.syncId,
            sources: packed.sources,
            goal: ui.studyGoal,
            context: buildAiContext(_bdCtx.S, _bdCtx.S.weatherCache, buildNowInfo(), _bdCtx.S.consent || {}),
            lang: L(),
            companionGender: cGender
          }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
          if (Number.isInteger(r?.cloudClippedCount) && r.cloudClippedCount > 0) {
            const actualIncluded = Math.max(0, includedCount - r.cloudClippedCount);
            lastCoverage = { included: actualIncluded, total: totalSources, skippedLarge: Math.max(oversizedBinaryCount, packed.droppedBinaries + r.cloudClippedCount) };
            toast(L() === 'en'
              ? `Cloud limit (6 MiB): analyzed ${actualIncluded}/${totalSources} sources`
              : `حد السحابة (6 ميجابايت): تم تحليل ${actualIncluded}/${totalSources} مصدر`);
          }
        } else {
          const idx = buildLocalBm25Index(ui.studySources.map(s => ({ ...s, text: s.text || s.textPreview || s.title || '' })));
          const hits = searchNotebookLocal(ui.studyGoal || 'summary', idx, { topK: 6, maxQuoteChars: 500 });
          r = {
            ok: true,
            analysis: {
              title: ui.studySources[0]?.title || (L() === 'en' ? 'Study Notebook' : 'دفتر مذاكرة'),
              summary: hits.length ? hits.map(h => h.quote || h.text).join('\n\n') : (L() === 'en' ? 'File exceeds cloud limit (6 MiB). Add text notes for full AI synthesis.' : 'حجم الملف يتجاوز حد السحابة (6 ميجابايت). أضيفي ملاحظات نصية للتحليل الكامل.'),
              keyPoints: hits.slice(0, 5).map(h => ({ point: (h.quote || h.text || '').slice(0, 180), citation: h.citation || '' })),
              flashcards: [], quiz: [], studyPlan: []
            }
          };
          lastCoverage = { included: 0, total: totalSources, skippedLarge: oversizedBinaryCount || totalSources };
          toast(L() === 'en' ? 'Saved local digest (file > 6 MiB cloud limit)' : 'تم حفظ ملخص محلي (الملف يتجاوز 6 ميجابايت)');
        }
        ui.studyAnalyzing = false;
        if (r?.ok && r.analysis) {
          const built = buildActiveNotebookObject(r.analysis, { title: r.analysis.title || ui.studySources[0]?.title, goal: ui.studyGoal, sources: ui.studySources });
          ui.studyActiveNb = built;
          ui.studyQa = [];
          ui.studyQuizAnswers = {};
          ui.studyFlipped = new Set();
          ui.studyTab = 'summary';
          _bdCtx.S.studyNotebooks = sanitizeStudyNotebooks([built.notebook, ...(_bdCtx.S.studyNotebooks || [])]);
          saveNow();
          toast(L() === 'en' ? 'Study notebook ready ♡' : 'تم تجهيز دفتر المذاكرة ♡');
        } else { toast(r?.error || (L() === 'en' ? 'Analysis failed — try again' : 'تعذّر التحليل حاليًا — جرّبي مرة أخرى')); }
        if (_bdCtx.sheetState?.type === 'study') draw();
      };
    }
    $$('[data-study-tab]').forEach(b => { b.onclick = () => { ui.studyTab = b.dataset.studyTab; draw(); }; });
    $$('[data-card-flip]').forEach(b => {
      b.onclick = () => {
        const idx = +b.dataset.cardFlip;
        if (ui.studyFlipped.has(idx)) ui.studyFlipped.delete(idx); else ui.studyFlipped.add(idx);
        b.classList.toggle('flipped');
      };
    });
    $$('[data-quiz-opt]').forEach(b => {
      b.onclick = () => {
        const qi = +b.dataset.quizQ;
        const oi = +b.dataset.quizOpt;
        if (ui.studyQuizAnswers[qi] !== undefined) return;
        ui.studyQuizAnswers[qi] = oi;
        draw();
      };
    });
    $$('[data-study-voice]').forEach(b => {
      b.onclick = () => {
        const picked = String(b.dataset.studyVoice || '');
        if (!toneVoices.some(([id]) => id === picked)) return;
        _bdCtx.S.settings.voiceGender = cGender;
        _bdCtx.S.settings.voiceName = picked;
        stopActiveAudio();
        save();
        draw();
      };
    });
    const audioPlayBtn = $('#studyAudioPlayBtn');
    if (audioPlayBtn && a) { audioPlayBtn.onclick = () => speakText(a.audioScript || a.summary || '', audioPlayBtn); }
    const askBtn = $('#studyAskBtn');
    const askIn = $('#studyAskIn');
    const runAsk = async () => {
      const q = String(askIn?.value || '').trim();
      if (!q || ui.studyAsking) return;
      ui.studyQa.push({ role: 'user', text: q, ts: Date.now() });
      ui.studyAsking = true;
      if (askIn) askIn.value = '';
      draw();
      const reqSources = getSourcesForRequest();
      const packedAsk = compactSourcesForWorker(reqSources, q);
      lastCoverage = { included: Math.min(reqSources.length, packedAsk.sources.length ? reqSources.length : 0), total: reqSources.length };
      const useLocalRagFallback = _bdCtx.S.localOnly !== false || _bdCtx.S.consent?.studyAi !== true || !packedAsk.sources.length;
      let r = null;
      if (!useLocalRagFallback) {
        r = await askStudyQuestion({
          syncId: _bdCtx.S.syncId,
          sources: packedAsk.sources,
          question: q,
          history: ui.studyQa.slice(-10).map(m => ({ role: m.role, text: m.text })),
          context: buildAiContext(_bdCtx.S, _bdCtx.S.weatherCache, buildNowInfo(), _bdCtx.S.consent || {}),
          lang: L(),
          companionGender: cGender
        }, getApiBase(), { state: _bdCtx.S, consent: _bdCtx.S.consent || {} });
      }
      if (!r || !r.ok) {
        const saved = ui.studyActiveNb?.notebook;
        const sources = ui.studySources.length ? ui.studySources : saved?.sources || reqSources;
        const idx = buildLocalBm25Index(sources.map(s => ({ ...s, text: s.text || s.textPreview || saved?.analysis?.summary || '' })));
        const hits = searchNotebookLocal(q, idx, { topK: 3 });
        if (hits.length) {
          const cites = hits.map(h => h.citation).filter(Boolean);
          const ans = hits.map(h => h.quote || h.text).filter(Boolean).join('\n\n').slice(0, 1200);
          r = { ok: true, answer: ans, citations: cites, source: 'local-bm25' };
        }
      }
      ui.studyAsking = false;
      if (r?.ok && r.answer) {
        ui.studyQa.push({ role: 'assistant', text: r.answer, citations: r.citations || [], ts: Date.now() });
        if (Array.isArray(r.actions) && r.actions.length) { const exec = executeAiActions(r.actions); if (exec.appliedLabels.length) toast(tr('aiActionApplied')); }
        if (nb) {
          nb.qaHistory = ui.studyQa.slice(-16).map(m => ({ role: m.role, text: m.text, ts: m.ts || Date.now() }));
          _bdCtx.S.studyNotebooks = sanitizeStudyNotebooks([nb, ...(_bdCtx.S.studyNotebooks || []).filter(x => x.id !== nb.id)]);
          saveNow();
        }
      } else { toast(r.error || (L() === 'en' ? 'Could not answer right now' : 'تعذّر الرد الآن')); }
      if (_bdCtx.sheetState?.type === 'study') draw();
    };
    if (askBtn) askBtn.onclick = runAsk;
    if (askIn) askIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); runAsk(); } });
    $$('[data-study-speak-qa]').forEach(b => { b.onclick = () => { const msg = ui.studyQa[+b.dataset.studySpeakQa]; if (msg) speakText(msg.text, b); }; });
    const applyPlanBtn = $('#studyApplyPlanBtn');
    if (applyPlanBtn && nbView) {
      applyPlanBtn.onclick = () => {
        const acts = notebookPlanToActions(nbView);
        const exec = executeAiActions(acts);
        if (exec.appliedLabels.length) toast(tr('aiActionApplied'));
      };
    }
    const openPdfBtn = $('#studyOpenPdfBtn');
    if (openPdfBtn && nb && a) {
      openPdfBtn.onclick = () => {
        const steps = Array.isArray(a.studyPlan) ? a.studyPlan : [];
        const priorities = (steps.length ? steps.map(s => s.title) : (a.keyPoints || [])).slice(0, 5);
        const blocks = steps.slice(0, 8).map((s, idx) => ({
          time: `${String(9 + idx).padStart(2, '0')}:00`,
          text: `${s.title} (${s.durationMin || 25}m)`,
          kind: 'custom',
          done: false
        }));
        _bdCtx.S.printable = applyPrintablePatch(_bdCtx.S.printable || defPrintable(L()), {
          title: nb.title,
          subtitle: nb.goal || tr('studyTitle'),
          layout: 'study',
          priorities,
          ...(blocks.length ? { blocks } : {})
        });
        saveNow();
        openPrintableStudio();
      };
    }
    const exportMdBtn = $('#studyExportMdBtn');
    if (exportMdBtn && nb) {
      exportMdBtn.onclick = () => {
        const exportObj = { ...nb, sources: ui.studySources.length ? ui.studySources : nb.sources };
        const md = buildNotebookLmExportMarkdown(exportObj, L());
        const slug = String(nb.title || 'bloomday-study').replace(/[^\p{L}\p{N}-]+/gu, '-').slice(0, 40) || 'bloomday-study';
        if (downloadBlobFile(`${slug}-notebooklm.md`, md, 'text/markdown;charset=utf-8')) {
          toast(L() === 'en' ? 'Markdown exported for NotebookLM ♡' : 'تم تصدير ملف NotebookLM (.md) ♡');
        }
      };
    }
    const copyMdBtn = $('#studyCopyMdBtn');
    if (copyMdBtn && nb) {
      copyMdBtn.onclick = async () => {
        const exportObj = { ...nb, sources: ui.studySources.length ? ui.studySources : nb.sources };
        const md = buildNotebookLmExportMarkdown(exportObj, L());
        try {
          if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(md);
          else { const ta = document.createElement('textarea'); ta.value = md; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
          toast(L() === 'en' ? 'Sources copied to clipboard ♡' : 'تم نسخ المصادر إلى الحافظة ♡');
        } catch { toast(L() === 'en' ? 'Copy failed — try Markdown export' : 'تعذّر النسخ — جرّبي تصدير الملف'); }
      };
    }
    $$('[data-nb-filter]').forEach(b => { b.onclick = () => { ui.studyFilter = b.dataset.nbFilter || 'all'; draw(); }; });
    $$('[data-nb-load]').forEach(b => {
      b.onclick = () => {
        const found = (_bdCtx.S.studyNotebooks || []).find(x => x.id === b.dataset.nbLoad);
        if (!found) return;
        ui.studyActiveNb = buildActiveNotebookObject(found.analysis, found);
        ui.studyQa = Array.isArray(found.qaHistory) ? found.qaHistory.slice() : [];
        ui.studyQuizAnswers = {};
        ui.studyFlipped = new Set();
        ui.studyTab = 'summary';
        draw();
      };
    });
    $$('[data-nb-del]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.nbDel;
        _bdCtx.S.studyNotebooks = (_bdCtx.S.studyNotebooks || []).filter(x => x.id !== id);
        if (!_bdCtx.S.deletedNotebookIds.includes(id)) _bdCtx.S.deletedNotebookIds.push(id);
        if (ui.studyActiveNb?.notebook?.id === id) { ui.studyActiveNb = null; ui.studyQa = []; }
        saveNow();
        toast(tr('studyDeleted'));
        draw();
      };
    });
  };
  openSheet('<div></div>', { type: 'study', wide: true, onClose: () => stopActiveAudio() });
  _bdCtx.sheetCleanup = () => stopActiveAudio();
  draw();
}


  return { buildActiveNotebookObject, notebookPlanToActions, openStudyStudio };
}
