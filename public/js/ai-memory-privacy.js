// Extracted from sync-and-ai.js (Wave 35 modularization):
// Explicit AI Chat & Memory Deletion Controls (BD-20) & Privacy-Respecting Multi-Session AI Context (X17 & BD-22).
import { readFeelings } from './i18n.js';
import { isOutboundAllowed } from './feature-flags.js';
import { validateBloomRoute } from './ai-app-index.js';
import {
  SENSITIVE_ENTITY_TYPES,
  TOOL_CONTEXT_ALLOWLIST,
  stripUnsafeObjectKeys,
  utf8ByteLength,
  deepClone,
  shortId,
  normTopic,
  matchesForgotten,
  compareCodeUnits,
  unionCap,
  unionSorted,
  checkOutboundGate,
  generateSyncId,
  normalizeSyncId,
  isValidSyncId,
  isSensitiveMessage,
  getApiBase,
} from './sync-utils.js';

/* ============ 5. Explicit AI Chat & Memory Deletion Controls + Hard Delete vs Do-Not-Learn (BD-20) ============ */
export function getDoNotLearnCategories(state) {
  return Array.isArray(state?.doNotLearnCategories) ? [...state.doNotLearnCategories] : [];
}

export function setDoNotLearnCategory(state, categoryToken, enabled = true) {
  if (!state) return [];
  const token = String(categoryToken || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
  if (!token) return getDoNotLearnCategories(state);
  const current = new Set(Array.isArray(state.doNotLearnCategories) ? state.doNotLearnCategories : []);
  if (enabled) current.add(token);
  else current.delete(token);
  state.doNotLearnCategories = Array.from(current).sort(compareCodeUnits);
  state.updatedAt = Date.now();
  return [...state.doNotLearnCategories];
}

/**
 * Permanently purge a verbatim phrase from ALL local state locations including
 * aiChat, aiMemories, forgottenTopics, cached digests, study summaries, and searchIndex (BD-20).
 * Never stores the verbatim phrase in forgottenTopics or doNotLearnCategories.
 */
export function hardDeleteTextEverywhere(state, targetText, { optionalCategoryToken = '' } = {}) {
  if (!state) return { ok: false, removedCount: 0 };
  const phrase = String(targetText || '').trim();
  if (!phrase) return { ok: false, removedCount: 0 };
  const normPhrase = normTopic(phrase);
  let removedCount = 0;

  // 1. Remove matching messages (and record ID tombstones)
  if (Array.isArray(state.aiChat)) {
    const kept = [];
    const delIds = [];
    for (const msg of state.aiChat) {
      if (!msg) continue;
      const mt = normTopic(msg.text || '');
      if (String(msg.text || '').includes(phrase) || (normPhrase && mt && (mt === normPhrase || mt.includes(normPhrase)))) {
        if (msg.id) delIds.push(msg.id);
        removedCount++;
      } else {
        kept.push(msg);
      }
    }
    state.aiChat = kept;
    if (delIds.length) state.deletedChatIds = unionSorted(state.deletedChatIds, delIds);
  }

  // 2. Remove matching memories (and record ID tombstones)
  if (Array.isArray(state.aiMemories)) {
    const kept = [];
    const delIds = [];
    for (const mem of state.aiMemories) {
      if (!mem) continue;
      const mt = normTopic(mem.text || '');
      if (String(mem.text || '').includes(phrase) || (normPhrase && mt && (mt === normPhrase || mt.includes(normPhrase)))) {
        if (mem.id) delIds.push(mem.id);
        removedCount++;
      } else {
        kept.push(mem);
      }
    }
    state.aiMemories = kept;
    if (delIds.length) state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, delIds);
  }

  // 3. Purge verbatim phrase from forgottenTopics (BD-20 critical fix!)
  if (Array.isArray(state.forgottenTopics)) {
    const before = state.forgottenTopics.length;
    state.forgottenTopics = state.forgottenTopics.filter(ft => {
      const sft = String(ft || '');
      const nft = normTopic(sft);
      if (sft.includes(phrase)) return false;
      if (normPhrase && nft && (nft === normPhrase || nft.includes(normPhrase) || normPhrase.includes(nft))) return false;
      return true;
    });
    removedCount += before - state.forgottenTopics.length;
  }

  // 4. Scrub derived caches/digests/search index/embeddings
  if (typeof state.conversationDigest === 'string' && (state.conversationDigest.includes(phrase) || (normPhrase && normTopic(state.conversationDigest).includes(normPhrase)))) {
    delete state.conversationDigest;
    removedCount++;
  }
  if (state.searchIndex && typeof state.searchIndex === 'object') {
    for (const key of Object.keys(state.searchIndex)) {
      const entryStr = JSON.stringify(state.searchIndex[key] || '');
      if (entryStr.includes(phrase) || (normPhrase && normTopic(entryStr).includes(normPhrase))) {
        delete state.searchIndex[key];
        removedCount++;
      }
    }
  }
  if (Array.isArray(state.embeddings)) {
    const before = state.embeddings.length;
    state.embeddings = state.embeddings.filter(e => !JSON.stringify(e || '').includes(phrase));
    removedCount += before - state.embeddings.length;
  }

  // 5. Optional abstract category-only do-not-learn token (never the verbatim phrase!)
  if (optionalCategoryToken) {
    setDoNotLearnCategory(state, optionalCategoryToken, true);
  }
  state.updatedAt = Date.now();
  return { ok: true, removedCount };
}

export function hardDeleteChatMessage(state, msgId, { optionalCategoryToken = '' } = {}) {
  if (!state || !msgId) return state;
  const target = (Array.isArray(state.aiChat) ? state.aiChat : []).find(m => m && m.id === msgId);
  state.aiChat = (Array.isArray(state.aiChat) ? state.aiChat : []).filter(m => m && m.id !== msgId);
  state.deletedChatIds = unionSorted(state.deletedChatIds, [msgId]);
  if (target?.text) hardDeleteTextEverywhere(state, target.text, { optionalCategoryToken });
  else if (optionalCategoryToken) setDoNotLearnCategory(state, optionalCategoryToken, true);
  state.updatedAt = Date.now();
  return state;
}

export function hardDeleteAiMemory(state, memId, { optionalCategoryToken = '' } = {}) {
  if (!state || !memId) return state;
  const target = (Array.isArray(state.aiMemories) ? state.aiMemories : []).find(m => m && m.id === memId);
  state.aiMemories = (Array.isArray(state.aiMemories) ? state.aiMemories : []).filter(m => m && m.id !== memId);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, [memId]);
  if (target?.text) hardDeleteTextEverywhere(state, target.text, { optionalCategoryToken });
  else if (optionalCategoryToken) setDoNotLearnCategory(state, optionalCategoryToken, true);
  state.updatedAt = Date.now();
  return state;
}

export function deleteChatMessage(state, msgId) {
  if (!state || !msgId) return state;
  state.aiChat = (Array.isArray(state.aiChat) ? state.aiChat : []).filter(m => m.id !== msgId);
  state.deletedChatIds = unionSorted(state.deletedChatIds, [msgId]);
  state.updatedAt = Date.now();
  return state;
}

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeSnippetFromText(orig, rawSnippet) {
  const source = String(orig || '');
  const snippet = String(rawSnippet || '').trim();
  if (!snippet) return null;

  // 1. Exact match
  const exactIdx = source.indexOf(snippet);
  if (exactIdx >= 0) {
    return {
      removedSnippet: snippet,
      rawResult: source.slice(0, exactIdx) + source.slice(exactIdx + snippet.length)
    };
  }

  // 2. Case-insensitive match
  const ciRe = new RegExp(escapeRegExp(snippet), 'i');
  const ciMatch = source.match(ciRe);
  if (ciMatch && typeof ciMatch.index === 'number') {
    return {
      removedSnippet: ciMatch[0].trim(),
      rawResult: source.slice(0, ciMatch.index) + source.slice(ciMatch.index + ciMatch[0].length)
    };
  }

  // 3. Normalized whitespace fallback
  const tokens = snippet.split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (tokens.length > 0) {
    const wsRe = new RegExp(tokens.join('\\s+'), 'i');
    const wsMatch = source.match(wsRe);
    if (wsMatch && typeof wsMatch.index === 'number') {
      return {
        removedSnippet: wsMatch[0].trim(),
        rawResult: source.slice(0, wsMatch.index) + source.slice(wsMatch.index + wsMatch[0].length)
      };
    }
  }

  // 4. Arabic hamza/diacritic/tatweel-folded fallback
  const arDiac = '[\\u064B-\\u065F\\u0670\\u0640]*';
  const stripped = snippet.replace(/[\u064B-\u065F\u0670\u0640]/g, '');
  const arFoldedParts = stripped.split(/\s+/).filter(Boolean).map(word =>
    Array.from(word).map(ch => {
      let pat;
      if (/[اأإآٱ]/.test(ch)) pat = '[اأإآٱ]';
      else if (/[وؤ]/.test(ch)) pat = '[وؤ]';
      else if (/[يىئ]/.test(ch)) pat = '[يىئ]';
      else if (/[هة]/.test(ch)) pat = '[هة]';
      else pat = escapeRegExp(ch);
      return pat + arDiac;
    }).join('')
  );
  if (arFoldedParts.length > 0) {
    const arRe = new RegExp(arFoldedParts.join('\\s+'), 'i');
    const arMatch = source.match(arRe);
    if (arMatch && typeof arMatch.index === 'number') {
      return {
        removedSnippet: arMatch[0].trim(),
        rawResult: source.slice(0, arMatch.index) + source.slice(arMatch.index + arMatch[0].length)
      };
    }
  }
  return null;
}

export function redactChatMessagePart(state, msgId, snippet, opts = { forget: true }) {
  if (!state || !msgId || !Array.isArray(state.aiChat)) {
    return { ok: false, deletedWhole: false, removedSnippet: '' };
  }
  const msg = state.aiChat.find(m => m && m.id === msgId);
  if (!msg) return { ok: false, deletedWhole: false, removedSnippet: '' };

  const rawSnippet = String(snippet || '').trim();
  if (!rawSnippet) return { ok: false, deletedWhole: false, removedSnippet: '' };

  const hit = removeSnippetFromText(msg.text, rawSnippet);
  if (!hit) return { ok: false, deletedWhole: false, removedSnippet: '', error: 'not-found' };

  const cleaned = hit.rawResult
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const hardDelete = opts?.hardDelete === true;
  const shouldForget = !hardDelete && opts?.forget !== false && rawSnippet.length >= 2;
  const nothingMeaningful = cleaned.length === 0 || /^[\s.,،؛;:!؟?\-–—()\[\]]+$/.test(cleaned);

  if (nothingMeaningful) {
    deleteChatMessage(state, msgId);
    if (hardDelete) {
      hardDeleteTextEverywhere(state, hit.removedSnippet, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
    } else {
      if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
      if (shouldForget) {
        state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
      }
    }
    return { ok: true, deletedWhole: true, removedSnippet: hit.removedSnippet };
  }

  const nextEdited = Math.max(Date.now(), Number(msg.editedAt || msg.ts || 0) + 1);
  msg.text = cleaned;
  msg.editedAt = nextEdited;
  msg.redacted = true;
  state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0));

  if (hardDelete) {
    hardDeleteTextEverywhere(state, hit.removedSnippet, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
  } else {
    if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
    if (shouldForget) {
      state.forgottenTopics = unionCap(state.forgottenTopics, [hit.removedSnippet.slice(0, 120)], 120);
    }
  }
  return { ok: true, deletedWhole: false, removedSnippet: hit.removedSnippet, text: cleaned };
}

export function deleteChatMessages(state, msgIds = [], opts = { forgetSnippets: false }) {
  if (!state || !Array.isArray(msgIds) || msgIds.length === 0) return 0;
  const ids = Array.from(new Set(msgIds.map(id => String(id || '').trim()).filter(Boolean)));
  if (!ids.length) return 0;
  const idSet = new Set(ids);
  const current = Array.isArray(state.aiChat) ? state.aiChat : [];
  const removed = [];
  const kept = [];
  for (const msg of current) {
    if (msg && idSet.has(msg.id)) removed.push(msg);
    else kept.push(msg);
  }
  state.aiChat = kept;
  state.deletedChatIds = unionSorted(state.deletedChatIds, ids);
  if (opts?.hardDelete === true && removed.length) {
    for (const m of removed) {
      if (m?.text) hardDeleteTextEverywhere(state, m.text, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
    }
  } else if (opts?.forgetSnippets === true && removed.length) {
    const snippets = removed
      .map(m => String(m?.text || '').trim())
      .filter(txt => txt.length >= 2 && txt.length <= 120);
    if (snippets.length) {
      state.forgottenTopics = unionCap(state.forgottenTopics, snippets, 120);
    }
  }
  if (opts?.doNotLearnCategory) setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
  state.updatedAt = Date.now();
  return removed.length;
}

export function addAiMemory(state, text, category = 'preference', opts = {}) {
  if (!state) return null;
  const clean = String(text || '').trim().slice(0, 160);
  if (!clean) return null;
  const normKey = normTopic(clean);
  if (!normKey) return null;
  state.aiMemories = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  state.forgottenTopics = Array.isArray(state.forgottenTopics) ? state.forgottenTopics : [];

  if (category === 'learned') {
    // Check category-level do-not-learn tokens (BD-20)
    const blockedCats = new Set(Array.isArray(state.doNotLearnCategories) ? state.doNotLearnCategories : []);
    const catToken = String(opts?.categoryToken || '').trim().toLowerCase();
    if (catToken && blockedCats.has(catToken)) return null;

    const fSet = new Set(state.forgottenTopics.map(normTopic).filter(Boolean));
    if (matchesForgotten(clean, fSet)) return null;
  } else if (category === 'preference') {
    // Explicit manual re-addition by the user lifts a matching forgotten block
    state.forgottenTopics = state.forgottenTopics.filter(ft => {
      const nft = normTopic(ft);
      return nft && nft !== normKey && !nft.includes(normKey) && !normKey.includes(nft);
    });
  }

  if (state.aiMemories.some(m => normTopic(m.text) === normKey)) {
    return null;
  }
  const item = {
    id: `mem_${shortId()}`,
    text: clean,
    category,
    ts: Date.now(),
    ...(opts?.sessionId ? { sessionId: String(opts.sessionId) } : {}),
    ...(opts?.ownerId ? { ownerId: String(opts.ownerId) } : {}),
    ...(opts?.profileId ? { profileId: String(opts.profileId) } : {}),
    ...(opts?.workspaceId ? { workspaceId: String(opts.workspaceId) } : {}),
    ...(opts?.notebookId ? { notebookId: String(opts.notebookId) } : {}),
    ...(opts?.categoryToken ? { categoryToken: String(opts.categoryToken) } : {})
  };
  state.aiMemories.push(item);
  state.updatedAt = Date.now();
  return item;
}

export function deleteAiMemory(state, memId, opts = {}) {
  if (!state || !memId) return state;
  if (opts?.hardDelete === true) {
    return hardDeleteAiMemory(state, memId, { optionalCategoryToken: opts?.doNotLearnCategory || '' });
  }
  const list = Array.isArray(state.aiMemories) ? state.aiMemories : [];
  const target = list.find(m => m && m.id === memId);
  state.aiMemories = list.filter(m => m.id !== memId);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, [memId]);
  if (opts?.doNotLearnCategory) {
    setDoNotLearnCategory(state, opts.doNotLearnCategory, true);
  }
  if (target?.text) {
    state.forgottenTopics = unionCap(state.forgottenTopics, [String(target.text).trim()], 120);
  }
  state.updatedAt = Date.now();
  return state;
}

export function clearAllAiData(state) {
  if (!state) return state;
  const cIds = (state.aiChat || []).map(m => m.id).filter(Boolean);
  const mIds = (state.aiMemories || []).map(m => m.id).filter(Boolean);
  state.deletedChatIds = unionSorted(state.deletedChatIds, cIds);
  state.deletedMemoryIds = unionSorted(state.deletedMemoryIds, mIds);
  state.aiChat = [];
  state.aiMemories = [];
  state.updatedAt = Date.now();
  return state;
}

/* ============ 6. Privacy-Respecting Multi-Session AI Context (X17 & BD-22) ============ */
function recordMatchesScope(rec, scope) {
  if (!rec || typeof rec !== 'object') return false;
  if (scope.guestMode) return false; // guest session NEVER inherits persisted chat/memory
  const recSession = rec.sessionId !== undefined && rec.sessionId !== null && rec.sessionId !== ''
    ? String(rec.sessionId)
    : 'default';
  if (recSession !== scope.sessionId) return false;
  if (scope.ownerId && String(rec.ownerId || '') !== scope.ownerId) return false;
  if (scope.profileId && String(rec.profileId || '') !== scope.profileId) return false;
  if (scope.workspaceId && String(rec.workspaceId || '') !== scope.workspaceId) return false;
  if (scope.notebookId && String(rec.notebookId || '') !== scope.notebookId) return false;
  return true;
}

function buildScope(nowInfo = {}) {
  const sessionId = nowInfo.sessionId !== undefined && nowInfo.sessionId !== null && String(nowInfo.sessionId).trim() !== ''
    ? String(nowInfo.sessionId).trim()
    : 'default';
  return {
    ownerId: nowInfo.ownerId ? String(nowInfo.ownerId).trim() : '',
    profileId: nowInfo.profileId ? String(nowInfo.profileId).trim() : '',
    workspaceId: nowInfo.workspaceId ? String(nowInfo.workspaceId).trim() : '',
    sessionId,
    notebookId: nowInfo.notebookId ? String(nowInfo.notebookId).trim() : '',
    guestMode: Boolean(nowInfo.guestMode === true || sessionId === 'guest')
  };
}

export function filterMessagesByScope(messages = [], scopeInfo = {}) {
  const scope = buildScope(scopeInfo);
  return (Array.isArray(messages) ? messages : []).filter(m => recordMatchesScope(m, scope));
}

export function filterMemoriesByScope(memories = [], scopeInfo = {}) {
  const scope = buildScope(scopeInfo);
  return (Array.isArray(memories) ? memories : []).filter(m => recordMatchesScope(m, scope));
}

function isNutritionGoal(goal) {
  if (!goal || typeof goal !== 'object') return false;
  const cat = String(goal.cat || '').toLowerCase();
  if (['food', 'nutrition', 'water', 'hydration', 'meal'].includes(cat)) return true;
  return /ماء|ميه|كوب|لتر|أكل|وجبة|طعام|سعرات|water|cup|ml|liter|meal|food|calor|protein|eat/i.test(String(goal.t || ''));
}

export function buildAiContext(state, weather = null, nowInfo = {}, consent = undefined) {
  const s = state || {};
  const lang = s.lang === 'en' ? 'en' : 'ar';
  const rawPurpose = String(nowInfo?.purpose || consent?.purpose || 'chat').trim().toLowerCase();

  // BD-22: Faith context is NEVER outbound!
  if (rawPurpose === 'faith') {
    return {
      purpose: 'faith',
      lang,
      localOnly: true,
      outboundAllowed: false,
      fields: []
    };
  }
  const allowlist = Object.prototype.hasOwnProperty.call(TOOL_CONTEXT_ALLOWLIST, rawPurpose)
    ? new Set(TOOL_CONTEXT_ALLOWLIST[rawPurpose])
    : null;
  if (!allowlist) {
    // Unknown purpose -> fail closed
    return {
      purpose: rawPurpose || 'unknown',
      lang,
      localOnly: true,
      outboundAllowed: false,
      fields: []
    };
  }

  const scope = buildScope(nowInfo);
  const chatTomb = new Set(s.deletedChatIds || []);
  const memTomb = new Set(s.deletedMemoryIds || []);
  const goalTomb = new Set(s.deletedGoalIds || []);
  const apptTomb = new Set(s.deletedApptIds || []);
  const nbTomb = new Set(s.deletedNotebookIds || []);
  const forgottenNorms = new Set((s.forgottenTopics || []).map(normTopic).filter(Boolean));

  const dayKey = nowInfo.todayKey || '';
  let tomorrowKey = nowInfo.tomorrowKey || '';
  if (!tomorrowKey && /^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    const [yy, mm, dd] = dayKey.split('-').map(Number);
    tomorrowKey = new Date(Date.UTC(yy, mm - 1, dd + 1)).toISOString().slice(0, 10);
  }
  const day = dayKey && s.days?.[dayKey] ? s.days[dayKey] : { goals: [] };
  const activeGoalsRaw = (day.goals || []).filter(g => g && !goalTomb.has(g.id));
  const activeGoals = rawPurpose === 'nutrition' ? activeGoalsRaw.filter(isNutritionGoal) : activeGoalsRaw;
  const doneCount = activeGoals.filter(g => g.done).length;
  const openTitles = activeGoals.filter(g => !g.done).map(g => g.t).slice(0, 8);

  const pickAppts = (dk) => (dk && Array.isArray(s.days?.[dk]?.appointments) ? s.days[dk].appointments : [])
    .filter(a => a && a.id && !apptTomb.has(a.id))
    .slice(0, 15)
    .map(a => ({
      id: a.id,
      title: a.title || a.t || '',
      startTime: a.startTime || '',
      endTime: a.endTime || null,
      location: a.location || ''
    }));

  const hasConsentObj = consent && typeof consent === 'object';
  const allowCycle = Boolean(
    s.wellness?.cycleEnabled === true
    && (hasConsentObj ? consent.shareCycle === true : s.wellness?.shareCycleWithAi === true)
  );

  const ctx = {};
  if (rawPurpose !== 'chat') ctx.purpose = rawPurpose;
  if (allowlist.has('lang')) ctx.lang = lang;
  if (allowlist.has('name')) ctx.name = s.name || '';
  if (allowlist.has('assistantName') && typeof s.assistantName === 'string' && s.assistantName.trim()) {
    ctx.assistantName = s.assistantName.trim().slice(0, 32);
  }
  if (allowlist.has('aiTone')) {
    const rawTone = String(s.settings?.aiTone || 'gentle').trim().toLowerCase();
    ctx.aiTone = ['gentle', 'concise', 'coach'].includes(rawTone) ? rawTone : 'gentle';
  }
  if (allowlist.has('companionGender')) ctx.companionGender = s.settings?.companionGender === 'male' ? 'male' : 'female';
  if (allowlist.has('voiceGender')) ctx.voiceGender = s.settings?.voiceGender === 'male' ? 'male' : 'female';

  if (allowlist.has('location') && (!hasConsentObj || consent.shareLocation !== false)) {
    ctx.location = {
      countryCode: s.profile?.countryCode || '',
      city: s.profile?.cityDisplay || s.profile?.city || '',
      tz: s.profile?.tz || 'UTC'
    };
  }
  if (allowlist.has('localTime')) ctx.localTime = nowInfo.localTime || '';
  if (allowlist.has('hour')) ctx.hour = typeof nowInfo.hour === 'number' ? nowInfo.hour : 12;
  if (allowlist.has('phase')) ctx.phase = nowInfo.phase || 'morning';

  if (allowlist.has('weather') && (!hasConsentObj || consent.shareWeather !== false)) {
    ctx.weather = weather && weather.current ? {
      temp: weather.current.temp,
      feelsLike: weather.current.feelsLike,
      humidity: weather.current.humidity,
      wind: weather.current.wind,
      code: weather.current.code,
      daily: (weather.daily || []).slice(0, 5)
    } : null;
  }

  if (allowlist.has('goals')) {
    ctx.goals = {
      total: activeGoals.length,
      done: doneCount,
      openTitles,
      items: activeGoals.slice(0, 12).map(g => ({
        t: g.t,
        cat: g.cat,
        done: Boolean(g.done),
        kind: g.kind,
        count: g.count || 0,
        target: g.target || 1,
        time: g.time || null,
        ...(g.atTime ? { atTime: g.atTime } : {})
      }))
    };
  }

  if (allowlist.has('appointments')) {
    ctx.appointments = {
      today: pickAppts(dayKey),
      tomorrow: pickAppts(tomorrowKey)
    };
  }

  if (allowlist.has('energy') && (!hasConsentObj || (consent.moodSharing === true || (consent.moodSharing === undefined && consent.shareMood !== false && rawPurpose === 'chat')))) {
    ctx.energy = day.mood?.morning || null;
  }
  if (allowlist.has('moodTrend') && (!hasConsentObj || consent.moodSharing === true || (consent.moodSharing === undefined && consent.shareMood === true))) {
    const dayKeys = Object.keys(s.days || {}).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort().slice(-7);
    const vals = [];
    for (const dk of dayKeys) {
      const m = Number(s.days[dk]?.mood?.morning);
      if (Number.isFinite(m) && m >= 1 && m <= 5) vals.push(m);
    }
    if (vals.length) {
      ctx.moodTrend = {
        avgEnergy: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
        lowDays: vals.filter(v => v <= 2).length,
        trackedDays: vals.length
      };
    }
  }
  if (allowlist.has('habits') && (!hasConsentObj || consent.shareHabits !== false)) {
    const hTomb = new Set([
      ...(Array.isArray(s.deletedHabitRuleIds) ? s.deletedHabitRuleIds : []),
      ...(Array.isArray(s.habitTombstones) ? s.habitTombstones.map(t => (typeof t === 'string' ? t : t?.id)).filter(Boolean) : [])
    ]);
    const activeHabits = (Array.isArray(s.habitRules) ? s.habitRules : [])
      .filter(h => h && h.id && !hTomb.has(h.id) && !matchesForgotten(h.title || h.t || '', forgottenNorms))
      .slice(0, 10)
      .map(h => ({
        title: String(h.title || h.t || '').trim().slice(0, 60),
        freq: String(h.recurrence?.type || 'daily').slice(0, 24),
        cat: String(h.cat || 'general').slice(0, 24)
      }))
      .filter(h => h.title);
    if (activeHabits.length) ctx.habits = activeHabits;
  }
  if (allowlist.has('achievements') && s.badges && typeof s.badges === 'object') {
    const unlocked = Object.keys(s.badges).length;
    if (unlocked > 0) ctx.achievements = { unlocked, total: 64 };
  }
  if (allowlist.has('dietPref')) {
    const dietMap = { sport: 'active', active: 'active', lose: 'light', light: 'light', gain: 'gain', clean: 'balanced', balanced: 'balanced', maintain: 'balanced', maintenance: 'balanced', explore: 'explore' };
    const rawDietGoal = String(s.dietPlan?.goalId || s.kitchenDiet?.goal || s.dietGoal || '').trim().toLowerCase();
    const mapped = dietMap[rawDietGoal];
    if (mapped) ctx.dietPref = { goal: mapped };
  }
  try {
    if (allowlist.has('tasteProfile') && (!hasConsentObj || (consent.shareHabits !== false && consent.includeStudy !== false))) {
      const tp = buildUserTasteProfile(s);
      if (tp && Object.keys(tp).length) {
        if (hasConsentObj && consent.shareFaith !== true) delete tp.mushafProgress;
        if (Object.keys(tp).length) ctx.tasteProfile = tp;
      }
    }
  } catch { /* non-fatal taste profile */ }
  if (allowlist.has('streak')) ctx.streak = Number(nowInfo.streak || 0);

  // X17: Strict multi-session partitioning for memories and chat history
  if (allowlist.has('memories')) {
    ctx.memories = filterMemoriesByScope(s.aiMemories || [], scope)
      .filter(m => m && m.id && !memTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms))
      .slice(-20)
      .map(m => ({ id: m.id, text: m.text, category: m.category || 'preference' }));
  }

  if (allowlist.has('recentChat') && (rawPurpose !== 'study' || (hasConsentObj && consent.shareChat === true)) && (!hasConsentObj || consent.shareChat !== false)) {
    const filteredChat = filterMessagesByScope(s.aiChat || [], scope)
      .filter(m => m && m.id && !chatTomb.has(m.id) && !matchesForgotten(m.text, forgottenNorms))
      .filter(m => !(isSensitiveMessage(m) && consent?.allowPrivateChat !== true));
    ctx.recentChat = filteredChat
      .slice(-24)
      .map(m => ({ role: m.role, text: String(m.text || '').slice(0, 700), ...(m.sessionId ? { sessionId: m.sessionId } : {}) }));

    if (allowlist.has('conversationDigest') && filteredChat.length > 24) {
      const olderChat = filteredChat.slice(0, -24);
      const collected = [];
      let totalLen = 0;
      for (let i = olderChat.length - 1; i >= 0; i--) {
        const m = olderChat[i];
        const prefix = m.role === 'assistant' ? (lang === 'en' ? 'A' : 'م') : (lang === 'en' ? 'U' : 'س');
        const snippet = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 90);
        if (!snippet) continue;
        const entry = `${prefix}: ${snippet}`;
        const addedLen = collected.length ? entry.length + 3 : entry.length;
        if (totalLen + addedLen > 1200) break;
        collected.push(entry);
        totalLen += addedLen;
      }
      if (collected.length) {
        ctx.conversationDigest = collected.reverse().join(' | ');
      }
    }
  }

  if (allowlist.has('printable') && s.printable && typeof s.printable === 'object' && (!hasConsentObj || consent.includePrintable !== false)) {
    ctx.printable = {
      title: s.printable.title || '',
      subtitle: s.printable.subtitle || '',
      theme: s.printable.theme || 'rose',
      layout: s.printable.layout || 'daily',
      quote: s.printable.quote || '',
      priorities: Array.isArray(s.printable.priorities) ? s.printable.priorities.slice(0, 8) : [],
      blocks: Array.isArray(s.printable.blocks) ? s.printable.blocks.slice(0, 16) : [],
      habits: Array.isArray(s.printable.habits) ? s.printable.habits.slice(0, 10) : [],
      includeWater: s.printable.includeWater !== false,
      includeMood: s.printable.includeMood !== false,
      includeGratitude: s.printable.includeGratitude !== false,
      includeWeather: s.printable.includeWeather !== false,
      ...(allowCycle ? { includeCycle: Boolean(s.printable.includeCycle) } : {})
    };
  }

  if (allowlist.has('appMatches') && Array.isArray(nowInfo?.appMatches) && nowInfo.appMatches.length) {
    ctx.appMatches = nowInfo.appMatches.slice(0, 5)
      .filter(m => m && typeof m.route === 'string' && validateBloomRoute(m.route) !== null)
      .map(m => ({ route: validateBloomRoute(m.route).route, title: String(m.title || '').slice(0, 80) }));
  }

  if (allowlist.has('studySummary') && (!hasConsentObj || consent.includeStudy !== false)) {
    let activeNotebooks = (Array.isArray(s.studyNotebooks) ? s.studyNotebooks : [])
      .filter(nb => nb && nb.id && !nbTomb.has(nb.id));
    if (scope.notebookId) {
      activeNotebooks = activeNotebooks.filter(nb => String(nb.id) === scope.notebookId);
    }
    if (activeNotebooks.length > 0) {
      ctx.studySummary = activeNotebooks.slice(0, 5).map(nb => {
        const topicPool = Array.isArray(nb.analysis?.topics) && nb.analysis.topics.length
          ? nb.analysis.topics
          : (Array.isArray(nb.analysis?.keyPoints) ? nb.analysis.keyPoints : []);
        return {
          id: String(nb.id),
          title: String(nb.title || '').slice(0, 100),
          goal: String(nb.goal || '').slice(0, 140),
          keyTopics: topicPool.slice(0, 3).map(tp => String(tp || '').slice(0, 80)).filter(Boolean)
        };
      });
    }
  }

  // BD-02 & BD-22: Strict discreet privacy — OMIT cycle unless cycleEnabled === true AND explicitly permitted!
  if (allowlist.has('cycle') && allowCycle) {
    const todayLog = dayKey && s.wellness.symptomLogs?.[dayKey] ? s.wellness.symptomLogs[dayKey] : null;
    if (nowInfo.cycle || todayLog) {
      const symptoms = nowInfo.cycle?.symptoms ?? todayLog?.symptoms ?? [];
      const flow = nowInfo.cycle?.flow ?? todayLog?.flow ?? null;
      ctx.cycle = {
        ...(nowInfo.cycle ? {
          day: nowInfo.cycle.day,
          phase: nowInfo.cycle.phase,
          phaseLabel: nowInfo.cycle.phaseLabel,
          tip: nowInfo.cycle.tip
        } : {}),
        symptoms: Array.isArray(symptoms) ? symptoms : [],
        flow: flow || null
      };
    }
  }
  return ctx;
}

/**
 * Preview "What will be sent?" with strict fail-closed opt-in defaults per tool purpose (BD-22).
 */
export function previewOutboundContext(purpose, state, consent = {}, weather = null, nowInfo = {}) {
  const normPurpose = String(purpose || 'chat').trim().toLowerCase();
  const strictConsent = {
    shareCycle: false,
    shareLocation: false,
    shareWeather: false,
    shareMood: false,
    shareHabits: false,
    shareChat: false,
    includeStudy: false,
    includePrintable: false,
    allowPrivateChat: false,
    ...(consent && typeof consent === 'object' ? consent : {})
  };
  const payload = buildAiContext(state, weather, { ...(nowInfo || {}), purpose: normPurpose }, strictConsent);
  const blockedPurpose = normPurpose === 'faith' || payload.outboundAllowed === false;
  const fields = blockedPurpose ? [] : Object.keys(payload).filter(k => k !== 'purpose');
  const allPossible = TOOL_CONTEXT_ALLOWLIST.chat;
  const excludedFields = allPossible.filter(k => !fields.includes(k));
  const estimatedBytes = blockedPurpose ? 0 : utf8ByteLength(JSON.stringify(payload));
  const outboundCategory = normPurpose === 'faith' ? 'faith' : (normPurpose === 'weather' ? 'weather' : 'ai');
  return {
    purpose: normPurpose,
    outboundAllowed: !blockedPurpose && isOutboundAllowed(outboundCategory),
    fields,
    excludedFields,
    estimatedBytes,
    payload: blockedPurpose ? {} : payload
  };
}

function localCompanionReply(prompt, ctx) {
  const isAr = ctx.lang !== 'en';
  const rawPrompt = String(prompt || '');
  const nm = ctx.name ? (isAr ? ` يا ${ctx.name}` : `, ${ctx.name}`) : '';
  const city = ctx.location?.city ? (isAr ? ` في ${ctx.location.city}` : ` in ${ctx.location.city}`) : '';
  const phase = String(ctx.phase || '').toLowerCase();
  const aiTone = ['gentle', 'concise', 'coach'].includes(String(ctx.aiTone || '').toLowerCase()) ? String(ctx.aiTone).toLowerCase() : 'gentle';
  const greetAr = phase === 'morning' ? `صباح الخير${nm}` : phase === 'evening' || phase === 'night' ? `مساء الخير${nm}` : `أهلًا${nm}`;
  const greetEn = phase === 'morning' ? `Good morning${nm}` : phase === 'evening' ? `Good evening${nm}` : phase === 'night' ? `Hi tonight${nm}` : `Hi${nm}`;
  const parts = [];
  const isLowMood = /متعب|تعبان|تعبانه|مرهق|مضغوط|ضغط|قلق|حزين|زعلان|مخنوق|وحيد|tired|exhausted|stressed|overwhelmed|anxious|sad|low energy/i.test(rawPrompt);
  const isFood = /أكل|اكل|طبخ|وصف|غداء|عشاء|فطار|دايت|حلويات|food|cook|recipe|meal|dinner|lunch|breakfast|diet|dessert/i.test(rawPrompt);
  const isPlan = /جدول|رتب|مذاكر|دراس|امتحان|تنظيم|مواعيد|schedule|plan|study|exam|organize/i.test(rawPrompt);
  const isHabit = /عاد[ةه]|عادات|روتين|استمرار|habit|routine|streak/i.test(rawPrompt);

  if (isLowMood) {
    parts.push(isAr
      ? `${greetAr} ♡ لا تقسي على نفسكِ عند التعب — مشاعركِ مفهومة تمامًا. جرّبي دقيقتين من تنفس 4-4-6 أو راحة 5-4-3-2-1 من [العناية والهدوء](bloom://calm) وخفّفي اليوم.`
      : `${greetEn} ♡ Be extra kind when energy is low — try 2 minutes of 4-4-6 breathing or 5-4-3-2-1 Rest in [Self-Care & Calm](bloom://calm).`);
  } else if (ctx.weather) {
    const temp = ctx.weather.temp;
    const rainNext = (ctx.weather.daily || []).slice(0, 3).some(d => Number(d.rainProb || 0) >= 50);
    if (temp >= 30) {
      parts.push(isAr
        ? `${greetAr} ♡ الجو${city} دافئ وحار الآن (${temp}°)، فخلي كوب الماء قريبًا منك وابدئي الأهداف الخفيفة أولًا.`
        : `${greetEn} ♡ It's quite warm${city} right now (${temp}°), so keep water close and pace yourself softly.`);
    } else if (temp <= 13) {
      parts.push(isAr
        ? `${greetAr} ♡ الجو${city} بارد الآن (${temp}°)، البسي شيئًا دافئًا وخذي استراحة بمشروب ساخن.`
        : `${greetEn} ♡ It's chilly${city} (${temp}°), so grab a cozy layer and a warm drink.`);
    } else {
      parts.push(isAr
        ? `${greetAr} ♡ الطقس${city} لطيف الآن (${temp}°)${rainNext ? ' مع احتمالية مطر خلال الأيام القادمة' : ''}.`
        : `${greetEn} ♡ Weather${city} is pleasant (${temp}°)${rainNext ? ' with a chance of rain in the coming days' : ''}.`);
    }
  } else {
    parts.push(isAr ? `${greetAr} ♡ أنا هنا معكِ خطوة بخطوة.` : `${greetEn} ♡ I'm right here with you step by step.`);
  }

  if (isFood && aiTone !== 'concise') {
    parts.push(isAr
      ? 'تقدري تختاري وجبة مشبعة بسعراتها لكل مكوّن أو تبني نظامكِ الغذائي من [استوديو المطبخ](bloom://kitchen).'
      : 'You can pick a hearty meal with per-ingredient nutrition or build a safe plan in [Kitchen Studio](bloom://kitchen).');
  } else if (isPlan && Array.isArray(ctx.studySummary) && ctx.studySummary[0]?.title) {
    parts.push(isAr
      ? `ابدئي بـ 20 دقيقة هادئة في «${ctx.studySummary[0].title}» داخل [استوديو المذاكرة](bloom://study) ثم راحة قصيرة.`
      : `Start with 20 calm minutes on “${ctx.studySummary[0].title}” in [Study Studio](bloom://study), then a short break.`);
  }

  if (ctx.goals?.openTitles?.length) {
    parts.push(isAr
      ? (aiTone === 'coach'
        ? `الخطوة العملية الآن: 5 دقائق مركزة فقط على «${ctx.goals.openTitles[0]}» (${ctx.goals.done}/${ctx.goals.total} منجز).`
        : `لديكِ ${ctx.goals.total - ctx.goals.done} أهداف متبقية اليوم — أنصحكِ تبدئي بخطوة صغيرة من «${ctx.goals.openTitles[0]}» لمدة 5 دقائق فقط.`)
      : (aiTone === 'coach'
        ? `Next step: give “${ctx.goals.openTitles[0]}” 5 focused minutes (${ctx.goals.done}/${ctx.goals.total} done).`
        : `You have ${ctx.goals.total - ctx.goals.done} open goal(s) today — start tiny with 5 gentle minutes on “${ctx.goals.openTitles[0]}”.`));
  } else if (ctx.goals?.total > 0) {
    parts.push(isAr
      ? `ما شاء الله، أنهيتِ أهدافك اليوم (${ctx.goals.done}/${ctx.goals.total})! خذي وقتًا للراحة.`
      : `You completed all your goals today (${ctx.goals.done}/${ctx.goals.total})! Enjoy some guilt-free rest.`);
  } else if (!isLowMood && !isFood) {
    parts.push(isAr
      ? 'ابدئي بهدف واحد صغير سهل اليوم، وسنبني عليه بهدوء.'
      : 'Pick one tiny, cozy goal for today and we will build gently from there.');
  }

  if (isHabit && Array.isArray(ctx.habits) && ctx.habits.length && aiTone !== 'concise') {
    parts.push(isAr
      ? `عادتكِ النشطة «${ctx.habits[0].title}» بداية رائعة — الاستمرار الهادئ أهم من الكمال.`
      : `Your active habit “${ctx.habits[0].title}” is a great anchor — steady consistency beats perfection.`);
  }

  if (ctx.memories?.length && aiTone !== 'concise') {
    const first = ctx.memories[ctx.memories.length - 1].text;
    parts.push(isAr ? `وبما أنك ذكرتِ: «${first}»، لنراعي ذلك في خطتك.` : `Keeping your note in mind: “${first}”.`);
  }

  if (ctx.cycle && ctx.cycle.tip) {
    parts.push(ctx.cycle.tip);
  }

  const joined = parts.join('\n');
  const linkBits = (Array.isArray(ctx.appMatches) ? ctx.appMatches.slice(0, 2) : [])
    .filter(m => m && validateBloomRoute(m.route) !== null && !joined.includes(m.route))
    .map(m => `[${String(m.title || m.route).slice(0, 60)}](${validateBloomRoute(m.route).route})`);
  if (linkBits.length) {
    parts.push(isAr ? `روابط قد تفيدكِ: ${linkBits.join(' · ')}` : `Helpful quick jumps: ${linkBits.join(' · ')}`);
  }

  return parts.join('\n\n');
}

const PRIVATE_FINANCE_RE = /(?:دفعت|صرفت|مصروفي|مصروف|مصاريف|راتبي|راتب|مرتبي|مرتب|دخلي|دخل|ميزانيتي|ميزانية|ادخار|مدخرات|بنك|بنكي|حسابي\s+البنكي|قرض|ديون|دين|مديون|تقسيط|قسط|فاتور[ةه]|إيجار|ايجار|رصيدي|سداد|سلف|استثمار|فيزا|ماستركارد|\b(?:paid|spent|expense|expenses|budget|salary|wage|paycheck|income|bank|banking|debt|loan|mortgage|credit\s+card|debit\s+card|iban|cvv|balance|savings|rent|bill|bills|invoice|tax|taxes|installment|owed|owe|allowance|stipend|money)\b|(?:^|\s)\d+(?:[.,]\d+)?\s*(?:جنيه|ريال|درهم|دينار|دولار|يورو|روبي[ةه]|تاكا|egp|dzd|inr|bdt|usd|eur|sar|aed)\b|[$€£¥]\s?\d+)/i;

/**
 * Classifies a chat message's data sensitivity class.
 * Strictly returns `'private_finance'` for expense/budget/salary/bank/debt/money messages (never `'public'`).
 * @param {string} text
 * @returns {'private_finance' | 'public'}
 */
export function classifyChatDataClass(text) {
  const s = String(text || '').trim();
  if (!s) return 'public';
  // Pure public FX rate lookup without personal spending/account markers stays public.
  const isPureFxQuestion = /(?:سعر\s+(?:الدولار|اليورو|الصرف|العمل[ةه])|تحويل\s+عمل[ةه]|exchange\s+rate|\b(?:usd|eur|egp|dzd|inr|bdt)\s+to\s+(?:usd|eur|egp|dzd|inr|bdt)\b)/i.test(s)
    && !/(?:دفعت|صرفت|راتبي|مرتبي|دخلي|ميزانيتي|مصروفي|بنك|دين|قرض|paid|spent|salary|income|budget|expense|bank|debt|loan)/i.test(s);
  if (!isPureFxQuestion && PRIVATE_FINANCE_RE.test(s)) return 'private_finance';
  return 'public';
}

function cleanTasteList(rawList, forgottenNorms, limit = 8) {
  const out = [];
  const seen = new Set();
  for (const item of Array.isArray(rawList) ? rawList : []) {
    const val = typeof item === 'string' ? item : (item?.title || item?.name || item?.id || '');
    const clean = String(val || '').trim().slice(0, 80);
    if (!clean || seen.has(clean) || matchesForgotten(clean, forgottenNorms)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Builds a privacy-respecting User Taste Graph from local BloomDay state.
 * Strictly honors `forgottenTopics` and `doNotLearnCategories` (`wellness`, `finance`, `faith`, `private_chat`),
 * NEVER reads wellness/cycle, finance, or private_chat data, and includes `mushafProgress` ONLY when
 * `settings.faithEnabled === true` (and faith is not blocked). Never triggers AI hadith.
 * @param {Record<string, any>} state
 */
export function buildUserTasteProfile(state) {
  const s = state || {};
  const blocked = new Set((Array.isArray(s.doNotLearnCategories) ? s.doNotLearnCategories : []).map(x => String(x || '').trim().toLowerCase()));
  const forgottenNorms = new Set((Array.isArray(s.forgottenTopics) ? s.forgottenTopics : []).map(normTopic).filter(Boolean));
  const dietMap = { sport: 'active', active: 'active', lose: 'light', light: 'light', gain: 'gain', clean: 'balanced', balanced: 'balanced', maintain: 'balanced', maintenance: 'balanced', explore: 'explore' };
  const profile = /** @type {Record<string, any>} */ ({});

  if (!blocked.has('play') && s.entertainmentState && typeof s.entertainmentState === 'object') {
    const ent = s.entertainmentState;
    profile.movies = {
      preferredGenres: cleanTasteList(ent.preferredGenres || ent.genres, forgottenNorms, 6),
      watchlist: cleanTasteList(ent.watchlist, forgottenNorms, 10),
      watched: cleanTasteList(ent.watched, forgottenNorms, 10)
    };
  }

  if (!blocked.has('kitchen')) {
    const rawDiet = String(s.dietPlan?.goalId || s.kitchenDiet?.goal || s.dietGoal || '').trim().toLowerCase();
    const dietGoal = dietMap[rawDiet] || '';
    const ks = s.kitchenState && typeof s.kitchenState === 'object' ? s.kitchenState : {};
    const savedRecipes = cleanTasteList(ks.savedRecipes || ks.favorites || ks.savedIds, forgottenNorms, 10);
    const cookedRecipes = cleanTasteList(ks.cookedRecipes || ks.cookedIds || ks.cooked, forgottenNorms, 10);
    if (dietGoal || savedRecipes.length || cookedRecipes.length) {
      profile.kitchen = { ...(dietGoal ? { dietGoal } : {}), savedRecipes, cookedRecipes };
    }
  }

  if (!blocked.has('outfit') && s.outfitState && typeof s.outfitState === 'object') {
    const os = s.outfitState;
    profile.outfits = {
      preferredOccasions: cleanTasteList(os.preferredOccasions || os.occasions || (os.occasion ? [os.occasion] : []), forgottenNorms, 6),
      preferredMoods: cleanTasteList(os.preferredMoods || os.moods || (os.mood ? [os.mood] : []), forgottenNorms, 6),
      savedLookIds: cleanTasteList(os.savedLookIds || os.favorites || os.savedIds || os.saved, forgottenNorms, 8)
    };
  }

  if (!blocked.has('play') && s.playState && typeof s.playState === 'object') {
    const ps = s.playState;
    const playCounts = ps.playCounts && typeof ps.playCounts === 'object' ? ps.playCounts : (ps.gamesPlayed && typeof ps.gamesPlayed === 'object' ? ps.gamesPlayed : {});
    const mostPlayed = Object.entries(playCounts)
      .filter(([id, n]) => Number(n) > 0 && !matchesForgotten(id, forgottenNorms))
      .sort((a, b) => Number(b[1]) - Number(a[1]))
      .slice(0, 5)
      .map(([id, count]) => ({ id, count: Number(count) }));
    const quizMap = ps.quizStats && typeof ps.quizStats === 'object' ? ps.quizStats : (ps.quizScores && typeof ps.quizScores === 'object' ? ps.quizScores : {});
    let totalCorrect = 0, totalAsked = 0;
    const strengths = [], weaknesses = [];
    for (const [topic, rec] of Object.entries(quizMap)) {
      if (matchesForgotten(topic, forgottenNorms)) continue;
      const c = Number(rec?.correct || 0), tot = Number(rec?.total || 0);
      if (!Number.isFinite(c) || !Number.isFinite(tot) || tot <= 0) continue;
      totalCorrect += c; totalAsked += tot;
      const pct = Math.round((c / tot) * 100);
      if (pct >= 75) strengths.push(topic);
      else if (pct < 60) weaknesses.push(topic);
    }
    profile.games = {
      mostPlayed,
      quizAccuracy: {
        tracked: totalAsked,
        overallPct: totalAsked > 0 ? Math.round((totalCorrect / totalAsked) * 100) : null,
        strengths: strengths.slice(0, 5),
        weaknesses: weaknesses.slice(0, 5)
      }
    };
  }

  if (!blocked.has('habits')) {
    const hTomb = new Set([
      ...(Array.isArray(s.deletedHabitRuleIds) ? s.deletedHabitRuleIds : []),
      ...(Array.isArray(s.habitTombstones) ? s.habitTombstones.map(t => (typeof t === 'string' ? t : t?.id)).filter(Boolean) : [])
    ]);
    const activeHabits = (Array.isArray(s.habitRules) ? s.habitRules : [])
      .filter(h => h && h.id && !hTomb.has(h.id) && !matchesForgotten(h.title || h.t || '', forgottenNorms));
    const events = Array.isArray(s.habitEvents) ? s.habitEvents : [];
    const done7d = events.filter(ev => ev && (ev.done === true || ev.type === 'complete')).length;
    profile.habits = {
      activeCount: activeHabits.length,
      titles: activeHabits.slice(0, 8).map(h => String(h.title || h.t || '').trim().slice(0, 60)).filter(Boolean),
      rhythm: {
        dailyCount: activeHabits.filter(h => !h.recurrence?.type || h.recurrence.type === 'daily').length,
        recentCompletions: done7d
      }
    };
  }

  if (!blocked.has('study')) {
    const nbTomb = new Set(Array.isArray(s.deletedNotebookIds) ? s.deletedNotebookIds : []);
    const activeNbs = (Array.isArray(s.studyNotebooks) ? s.studyNotebooks : [])
      .filter(nb => nb && nb.id && !nbTomb.has(nb.id) && !matchesForgotten(nb.title || nb.subject || '', forgottenNorms));
    if (activeNbs.length) {
      profile.study = {
        notebookCount: activeNbs.length,
        subjects: cleanTasteList(activeNbs.map(nb => nb.subject || nb.title), forgottenNorms, 6)
      };
    }
  }

  if (!blocked.has('travel')) {
    const cc = String(s.profile?.countryCode || '').trim().toUpperCase();
    const savedTrips = cleanTasteList(s.travelState?.savedTrips || s.savedTrips, forgottenNorms, 6);
    if (cc || savedTrips.length) {
      profile.travel = { ...(cc ? { countryCode: cc } : {}), savedTrips };
    }
  }

  // Strictly opt-in Mushaf progress ONLY — never triggers AI hadith and never emitted when disabled/blocked.
  if (s.settings?.faithEnabled === true && !blocked.has('faith') && s.mushafBookmark && typeof s.mushafBookmark === 'object') {
    const page = Number(s.mushafBookmark.page);
    if (Number.isFinite(page) && page >= 1 && page <= 604) {
      profile.mushafProgress = {
        page: Math.round(page),
        ...(s.mushafBookmark.surah ? { surah: String(s.mushafBookmark.surah).slice(0, 40) } : {})
      };
    }
  }

  return profile;
}

/** @param {unknown} value @returns {boolean} */
function hasSensitiveValue(value) {
  if (value == null || value === false) return false;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'object') return Object.values(value).some(hasSensitiveValue);
  return true;
}

/** @typedef {Record<string, boolean>} OutboundConsent */
/**
 * @param {{category?: string, state?: {localOnly?: boolean, profile?: {isAdult18Plus?: boolean}, consent?: OutboundConsent}, context?: Record<string, unknown> | null, consent?: OutboundConsent, prompt?: string}} [options]
 */
export function classifyOutboundPayload({ category, state, context, consent, prompt } = {}) {
  const ageFlag = state?.profile?.isAdult18Plus;
  const audienceAge = ageFlag === true
    ? 'adult_18_plus'
    : (ageFlag === false ? 'minor_or_unknown' : 'unconfirmed');
  const effConsent = consent ?? state?.consent ?? {};
  let allowed = false;
  switch (category) {
    case 'ai':
    case 'ai_cloud': allowed = Boolean(effConsent.aiCloud || effConsent.ai); break;
    case 'study_ai': allowed = Boolean(effConsent.studyAi); break;
    case 'stt': allowed = Boolean(effConsent.stt || effConsent.voice); break;
    case 'tts': allowed = Boolean(effConsent.tts || effConsent.voice); break;
  }
  const sensitive = ['cycle', 'faith', 'finance', 'privateChats', 'privateChat', 'wellness']
    .some(key => hasSensitiveValue(context?.[key]))
    || hasSensitiveValue(context?.tasteProfile?.mushafProgress)
    || (typeof prompt === 'string' && classifyChatDataClass(prompt) !== 'public');
  return { dataClass: state?.localOnly === false && allowed && !sensitive ? 'public' : 'private', audienceAge };
}

export async function askAiCompanion(prompt, state, weather = null, nowInfo = {}, apiBase = getApiBase(), opts = {}) {
  const cleanPrompt = String(prompt || '').trim();
  const lang = state?.lang === 'en' ? 'en' : 'ar';
  const mode = opts?.mode === 'printable' ? 'printable' : 'chat';
  const feel = readFeelings(cleanPrompt);
  if (feel.crisis && feel.crisis.length > 0) {
    return {
      ok: true,
      crisis: true,
      source: 'safety',
      actions: [],
      text: lang === 'en'
        ? 'I care about your safety more than any goal list. Please reach out right now to someone you trust or a local emergency/support helpline. You are not alone, and asking for help is real strength.'
        : 'سلامتك أهم من أي قائمة أهداف. من فضلكِ تحدّثي الآن مع شخص تثقين به أو مختص أو خط مساعدة/طوارئ في بلدك. لستِ وحدكِ وطلب المساعدة قوة حقيقية.'
    };
  }

  const consent = opts?.consent && typeof opts.consent === 'object' ? opts.consent : { shareCycle: false };
  const context = buildAiContext(state, weather, { ...nowInfo, ...(opts?.purpose ? { purpose: opts.purpose } : {}) }, consent);
  const gate = checkOutboundGate(opts?.purpose === 'faith' ? 'faith' : 'ai', state, opts);
  if (!gate.ok || opts?.purpose === 'faith') {
    return {
      ok: true,
      text: localCompanionReply(cleanPrompt, context),
      source: 'local-only',
      emotion: 'steady',
      learnedMemory: null,
      suggestedReminder: null,
      actions: []
    };
  }

  const chatDataClass = classifyChatDataClass(cleanPrompt);
  const outboundMeta = classifyOutboundPayload({ category: 'ai', state, context, consent: opts?.consent, prompt: cleanPrompt });
  try {
    const res = await fetch(`${apiBase}/api/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        syncId: (consent?.sync !== false && state?.consent?.sync !== false) ? (state?.syncId || '') : '',
        ...outboundMeta,
        chatDataClass,
        consent: { moodSharing: consent?.moodSharing === true },
        prompt: cleanPrompt,
        context,
        lang,
        mode,
        assistantName: typeof state?.assistantName === 'string' ? state.assistantName.trim().slice(0, 32) : '',
        companionGender: context.companionGender,
        voiceGender: context.voiceGender
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(18000) : undefined
    });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data.text === 'string' && data.text.trim()) {
        return {
          ok: true,
          text: data.text.trim(),
          source: data.source || 'api',
          emotion: data.emotion || 'steady',
          learnedMemory: data.learnedMemory || null,
          suggestedReminder: data.suggestedReminder || null,
          actions: Array.isArray(data.actions) ? data.actions : []
        };
      }
    }
  } catch { /* fall back gracefully */ }

  return {
    ok: true,
    text: localCompanionReply(cleanPrompt, context),
    source: 'local-fallback',
    emotion: 'steady',
    learnedMemory: null,
    suggestedReminder: null,
    actions: []
  };
}

export async function transcribeVoiceBlob(blob, { lang = 'auto', dialect = 'auto', syncId } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('stt', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
  if (!blob || !Number(blob.size)) {
    return { ok: false, error: 'Empty audio' };
  }
  const mime = String(blob.type || 'audio/webm').toLowerCase();
  const ext = (mime.includes('mp4') || mime.includes('m4a')) ? 'm4a'
    : (mime.includes('mpeg') || mime.includes('mp3')) ? 'mp3'
    : (mime.includes('ogg') || mime.includes('opus')) ? 'ogg'
    : mime.includes('wav') ? 'wav'
    : mime.includes('flac') ? 'flac'
    : 'webm';
  try {
    const form = new FormData();
    form.append('file', blob, `voice.${ext}`);
    const { dataClass, audienceAge } = classifyOutboundPayload({ ...opts, category: 'stt' });
    form.append('dataClass', dataClass);
    form.append('audienceAge', audienceAge);
    form.append('lang', lang === 'ar' || lang === 'en' ? lang : 'auto');
    form.append('dialect', String(dialect || 'auto').slice(0, 40));
    const state = opts?.state;
    const consent = opts?.consent ?? state?.consent;
    const id = syncId ?? opts?.syncId ?? (state?.localOnly === false && consent?.sync === true ? state.syncId : '');
    if (isValidSyncId(id)) form.append('syncId', normalizeSyncId(id));
    const res = await fetch(`${apiBase}/api/transcribe`, {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok && typeof data.text === 'string' && data.text.trim()) {
      return { ok: true, text: data.text.trim(), source: data.source || 'api' };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

/** @param {{text?: string, gender?: string, voiceName?: string, lang?: string}} [input] */
export async function synthesizeVoiceTts({ text, gender = 'female', voiceName = '', lang = 'ar' } = {}, apiBase = getApiBase(), opts = {}) {
  const gate = checkOutboundGate('tts', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, fallback: true, error: gate.reason };
  const cleanText = String(text || '').trim().slice(0, 4000);
  if (!cleanText) return { ok: false, error: 'empty' };
  try {
    const res = await fetch(`${apiBase}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'tts' }),
        text: cleanText,
        gender: gender === 'male' ? 'male' : 'female',
        voiceName: String(voiceName || '').trim().slice(0, 80),
        lang: lang === 'en' ? 'en' : 'ar'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined
    });
    const ct = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (res.ok && ct.startsWith('audio/')) {
      const blob = await res.blob();
      return {
        ok: true,
        blob,
        mimeType: ct.split(';')[0],
        voiceName: res.headers?.get?.('x-voice-name') || voiceName || '',
        source: res.headers?.get?.('x-tts-provider') || 'api'
      };
    }
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return { ok: true, ...data };
    }
    return {
      ok: false,
      status: res.status,
      fallback: Boolean(data.fallback),
      error: data.error || `HTTP ${res.status}`
    };
  } catch (e) {
    return { ok: false, fallback: true, error: e?.message || 'offline' };
  }
}

export const CLOUD_STUDY_MAX_SOURCES = 12;
export const CLOUD_STUDY_MAX_BINARY_BYTES = 6 * 1024 * 1024;
export const CLOUD_STUDY_MAX_TEXT_CHARS = 200_000;

/**
 * Clips outgoing cloud study sources strictly to Worker caps (12 sources, 6 MiB total binary, 200k text chars per chunk)
 * while deterministically packing excess text sources into labeled multi-source chunks so all short sources survive.
 * Local notebook sources remain untouched for local BM25 RAG search.
 * @param {Array<Record<string, any>>} sources
 * @param {{maxSources?:number,maxBinaryBytes?:number,maxTextChars?:number}} [limits]
 */
export function clipStudySourcesForCloud(sources, limits = {}) {
  const maxSources = Math.max(1, Number(limits.maxSources) || CLOUD_STUDY_MAX_SOURCES);
  const maxBinaryBytes = Math.max(1024, Number(limits.maxBinaryBytes) || CLOUD_STUDY_MAX_BINARY_BYTES);
  const maxTextChars = Math.max(1000, Number(limits.maxTextChars) || CLOUD_STUDY_MAX_TEXT_CHARS);
  const list = Array.isArray(sources) ? sources : [];
  const sourceCountTotal = list.length;
  const keptBinary = [];
  const textCandidates = [];
  let totalBinaryBytes = 0;
  let clippedCount = 0;
  let clippedTextCount = 0;
  let sourcesIncludedCount = 0;

  for (const src of list) {
    if (!src || typeof src !== 'object') { clippedCount++; continue; }
    const kind = String(src.kind || 'text').toLowerCase();
    if ((kind === 'pdf' || kind === 'image') && typeof src.dataBase64 === 'string' && src.dataBase64.trim()) {
      const clean = src.dataBase64.replace(/^data:[^;,]+;base64,/i, '').replace(/\s+/g, '');
      const approxBytes = Math.floor((clean.length * 3) / 4) - (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0);
      if (approxBytes <= 0 || keptBinary.length >= maxSources || totalBinaryBytes + approxBytes > maxBinaryBytes) {
        clippedCount++;
        continue;
      }
      totalBinaryBytes += approxBytes;
      keptBinary.push({ ...src, dataBase64: clean });
      sourcesIncludedCount++;
    } else {
      textCandidates.push(src);
    }
  }

  const slotsLeft = Math.max(0, maxSources - keptBinary.length);
  const outText = [];
  const clipHeadTail = (body, b) => {
    if (body.length <= b) return body;
    const m = '\n[...]\n';
    if (b <= m.length + 12) return body.slice(0, b);
    const h = Math.floor((b - m.length) / 2);
    const t = b - m.length - h;
    return `${body.slice(0, h)}${m}${body.slice(body.length - t)}`;
  };
  if (slotsLeft === 0) {
    clippedCount += textCandidates.length;
  } else if (textCandidates.length <= slotsLeft) {
    for (const src of textCandidates) {
      const rawTxt = String(src.text ?? src.content ?? '');
      if (rawTxt.length > maxTextChars) {
        clippedTextCount++;
        outText.push({ ...src, kind: 'text', text: clipHeadTail(rawTxt, maxTextChars), truncatedForCloud: true });
      } else {
        outText.push({ ...src });
      }
      sourcesIncludedCount++;
    }
  } else {
    /** @type {Array<Array<Record<string, any>>>} */
    const grouped = Array.from({ length: slotsLeft }, () => []);
    textCandidates.forEach((src, idx) => grouped[idx % slotsLeft].push(src));
    grouped.forEach((group, gi) => {
      if (group.length === 1) {
        const src = group[0];
        const rawTxt = String(src.text ?? src.content ?? '');
        if (rawTxt.length > maxTextChars) {
          clippedTextCount++;
          outText.push({ ...src, kind: 'text', text: clipHeadTail(rawTxt, maxTextChars), truncatedForCloud: true });
        } else {
          outText.push({ ...src });
        }
        sourcesIncludedCount++;
        return;
      }
      const sections = group.map((src, si) => {
        const title = String(src.title || src.id || `Source ${si + 1}`).trim();
        const body = String(src.text ?? src.content ?? '');
        return { title, header: `[Source: ${title}]\n`, body };
      });
      const fullJoined = sections.map(s => s.header + s.body).join('\n\n');
      let packedText = fullJoined;
      let truncated = false;
      if (fullJoined.length > maxTextChars) {
        truncated = true;
        clippedTextCount++;
        const sepTotal = (sections.length - 1) * 2;
        const headerTotal = sections.reduce((sum, s) => sum + s.header.length, 0);
        const usable = Math.max(0, maxTextChars - sepTotal - headerTotal);
        const perBudget = Math.max(24, Math.floor(usable / sections.length));
        packedText = sections.map(s => s.header + clipHeadTail(s.body, perBudget)).join('\n\n');
        if (packedText.length > maxTextChars) packedText = packedText.slice(0, maxTextChars);
      }
      sourcesIncludedCount += group.length;
      outText.push({
        id: group[0].id ? `packed_${gi + 1}_${String(group[0].id)}` : `packed_${gi + 1}`,
        kind: 'text',
        mimeType: 'text/plain',
        title: `Combined Sources ${gi + 1} (${group.length})`,
        packedTitles: sections.map(s => s.title),
        text: packedText,
        ...(truncated ? { truncatedForCloud: true } : {})
      });
    });
  }

  return {
    sources: [...keptBinary, ...outText],
    sourceCountTotal,
    sourcesIncludedCount,
    clippedCount,
    clippedTextCount,
    totalBinaryBytes
  };
}

export async function analyzeStudySources(
  { syncId = '', sources = [], goal = '', context = null, lang = 'ar', companionGender = 'female' } = {},
  apiBase = getApiBase(),
  opts = {}
) {
  const gate = checkOutboundGate('study_ai', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
  if (!Array.isArray(sources) || sources.length === 0) {
    return { ok: false, error: 'No study sources provided' };
  }
  const clipped = clipStudySourcesForCloud(sources);
  if (clipped.sources.length === 0) {
    return { ok: false, error: 'Study sources exceed cloud cap (6 MiB)', cloudClippedCount: clipped.clippedCount, fallback: 'local_bm25' };
  }
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'study_ai', context }),
        syncId: normId,
        sources: clipped.sources,
        goal: String(goal || '').trim().slice(0, 300),
        context: context && typeof context === 'object' ? context : null,
        lang: lang === 'en' ? 'en' : 'ar',
        companionGender: companionGender === 'male' ? 'male' : 'female'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        analysis: data.analysis || data,
        source: data.source || 'api',
        sourceCountTotal: clipped.sourceCountTotal,
        sourcesIncludedCount: clipped.sourcesIncludedCount,
        cloudClippedCount: clipped.clippedCount,
        cloudClippedTextCount: clipped.clippedTextCount
      };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}`, sourceCountTotal: clipped.sourceCountTotal, sourcesIncludedCount: clipped.sourcesIncludedCount, cloudClippedCount: clipped.clippedCount };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline', sourceCountTotal: clipped.sourceCountTotal, sourcesIncludedCount: clipped.sourcesIncludedCount, cloudClippedCount: clipped.clippedCount };
  }
}

export async function askStudyQuestion(
  { syncId = '', sources = [], question = '', history = [], context = null, lang = 'ar', companionGender = 'female' } = {},
  apiBase = getApiBase(),
  opts = {}
) {
  const gate = checkOutboundGate('study_ai', opts?.state, opts);
  if (!gate.ok) return { ok: false, blocked: true, error: gate.reason };
  const cleanQuestion = String(question || '').trim().slice(0, 2000);
  if (!cleanQuestion) return { ok: false, error: 'empty' };
  const clipped = clipStudySourcesForCloud(sources);
  try {
    const normId = isValidSyncId(syncId) ? normalizeSyncId(syncId) : '';
    const res = await fetch(`${apiBase}/api/study/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...classifyOutboundPayload({ ...opts, category: 'study_ai', context }),
        syncId: normId,
        sources: clipped.sources,
        question: cleanQuestion,
        history: Array.isArray(history) ? history.slice(-12) : [],
        context: context && typeof context === 'object' ? context : null,
        lang: lang === 'en' ? 'en' : 'ar',
        companionGender: companionGender === 'male' ? 'male' : 'female'
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) {
      return {
        ok: true,
        answer: String(data.answer || data.text || '').trim(),
        citations: Array.isArray(data.citations) ? data.citations : [],
        source: data.source || 'api'
      };
    }
    return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: e?.message || 'offline' };
  }
}

