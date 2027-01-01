// Unified Watermarked Tombstone GC (BD-18) & Lossless Silent Auto-Merge (BD-04 / X02 / X03 / X04 / BD-17).
import { sanitizeStudyNotebooks } from './study.js';
import {
  stripUnsafeObjectKeys,
  canonicalString,
  compareCodeUnits,
  unionSorted,
  compareRecords,
  generateSyncId,
  normalizeSyncId,
} from './sync-utils.js';

const OPT_OUT_SENSITIVE_KEYS = new Set([
  'faithEnabled', 'faithAiSupport', 'periodTracker', 'cycleEnabled',
  'devMetricsConsent', 'telemetryConsent', 'shareCycleWithAi'
]);
const WELLNESS_OPT_OUT_KEYS = new Set(['cycleEnabled', 'shareCycleWithAi']);
const HABIT_RULE_DELETE_TYPES = new Set(['delete_rule', 'deleted', 'remove_rule']);
const VAULT_ENTITIES = Object.freeze({
  goals: 'goal', habits: 'habit', habitRules: 'habit', habitRule: 'habit',
  appointments: 'appointment', appt: 'appointment',
  studyNotebooks: 'notebook', studyNotebook: 'notebook',
  chatSessions: 'chatSession', messages: 'chat', aiChat: 'chat', chat: 'chat',
  entries: 'entry', ledger: 'entry', ledgerEntry: 'entry',
  memories: 'memory', aiMemories: 'memory',
  history: 'history', roadmapState: 'roadmap',
  incomeEntry: 'income', incomeEntries: 'income', incomes: 'income', income: 'income',
  expenses: 'expense', expense: 'expense', transactions: 'transaction', transaction: 'transaction',
  gameHistory: 'gameHistory', mushafSessions: 'mushafSession',
  faithFavorite: 'faithFav', faithFavorites: 'faithFav',
  reframeFavorite: 'reframeFav', reframeFavorites: 'reframeFav',
  repeats: 'repeat', reminders: 'reminder'
});
const isPlainObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const recordIdOf = (x) => x?.id ?? x?.entryId ?? x?.receiptId ?? x?.uuid ?? x?.opId ?? x?.key;
const entityOf = (name) => VAULT_ENTITIES[name] ?? name;
const rowTime = (row) => {
  const t = row?.deletedAt ?? row?.updatedAt ?? row?.ts ?? row?.createdAt ?? row?.at ?? row?.doneAt;
  const n = Number(t);
  return Number.isFinite(n) ? n : (Date.parse(t) || 0);
};
const rowOrder = (a, b) => {
  const ar = Number(a?.rev ?? a?.revision), br = Number(b?.rev ?? b?.revision);
  return (Number.isFinite(ar) && Number.isFinite(br) && ar - br) || rowTime(a) - rowTime(b) || (ar || 0) - (br || 0);
};
const isUnversioned = (row) => !rowTime(row) && row?.rev == null && row?.revision == null;
const isInlineDeleted = (row) => Boolean(row && typeof row === 'object' && (row.deleted || row.deletedAt || row._deleted || row.tombstone));

/* ============ 1. Watermarked Tombstone GC (BD-18) ============ */
export function pruneTombstones(tombstones = [], deviceAckWatermark = {}, opts = {}) {
  const softCap = Number.isInteger(opts?.softCap) && opts.softCap > 0 ? opts.softCap : 500;
  const list = Array.isArray(tombstones) ? tombstones : [];
  let minAckRev = null;
  if (typeof deviceAckWatermark === 'number' && Number.isFinite(deviceAckWatermark)) {
    minAckRev = deviceAckWatermark;
  } else if (isPlainObj(deviceAckWatermark)) {
    const activeRevs = [];
    for (const val of Object.values(deviceAckWatermark)) {
      if (typeof val === 'number' && Number.isFinite(val)) activeRevs.push(val);
      else if (isPlainObj(val) && !val.revoked && val.active !== false) {
        const rev = Number(val.ackRev ?? val.revision ?? 0);
        if (Number.isFinite(rev)) activeRevs.push(rev);
      }
    }
    if (activeRevs.length > 0) minAckRev = Math.min(...activeRevs);
  }
  const kept = [], pruned = [];
  for (const entry of list) {
    if (entry === null || entry === undefined) continue;
    if (typeof entry === 'string') { kept.push(entry); continue; }
    const rev = Number(entry.rev ?? entry.revision ?? Infinity);
    if (minAckRev !== null && Number.isFinite(rev) && rev <= minAckRev) pruned.push(entry);
    else kept.push(entry);
  }
  return { kept, pruned, minAckRev, needsFullResync: kept.length > softCap };
}

/* ============ 2. Fresh-Device Guard & Explicit Clearing (BD-17 / X02 / X03) ============ */
export function isFreshDefaultState(state) {
  if (!isPlainObj(state)) return true;
  if (state.isFreshDefault === true) return true;
  if (state.onboarded === false) {
    const hasDays = isPlainObj(state.days) && Object.values(state.days).some(
      d => (Array.isArray(d?.goals) && d.goals.length > 0) || (Array.isArray(d?.appointments) && d.appointments.length > 0)
    );
    const hasChat = Array.isArray(state.aiChat) && state.aiChat.length > 0;
    const hasNb = Array.isArray(state.studyNotebooks) && state.studyNotebooks.length > 0;
    const hasFieldMeta = isPlainObj(state.fieldMeta) && Object.keys(state.fieldMeta).length > 0;
    if (!hasDays && !hasChat && !hasNb && !hasFieldMeta) return true;
  }
  return false;
}

export function setClearedField(state, fieldName, cleared = true) {
  if (!state || !fieldName) return state;
  const now = Date.now();
  state.fieldMeta = isPlainObj(state.fieldMeta) ? { ...state.fieldMeta } : {};
  state._cleared = isPlainObj(state._cleared) ? { ...state._cleared } : {};
  const prevRev = Number(state.fieldMeta[fieldName]?.rev || 0);
  state.fieldMeta[fieldName] = { rev: prevRev + 1, ts: now, cleared: Boolean(cleared) };
  if (cleared) {
    state._cleared[fieldName] = true;
    if (fieldName === 'reminders') state.reminders = [];
    else state[fieldName] = '';
  } else {
    delete state._cleared[fieldName];
  }
  state.updatedAt = Math.max(now, Number(state.updatedAt || 0));
  return state;
}

export function deleteReminder(state, reminderId) {
  if (!state || !reminderId) return state;
  const id = String(reminderId);
  state.reminders = (Array.isArray(state.reminders) ? state.reminders : []).filter(r => r && String(r.id) !== id);
  state.deletedReminderIds = unionSorted(state.deletedReminderIds, [id]);
  if (state.reminders.length === 0) {
    state._cleared = { ...(state._cleared || {}), reminders: true };
    state.fieldMeta = {
      ...(state.fieldMeta || {}),
      reminders: { rev: Number(state.fieldMeta?.reminders?.rev || 0) + 1, ts: Date.now(), cleared: true }
    };
  }
  state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0));
  return state;
}

export function clearReminders(state) {
  if (!state) return state;
  const ids = (Array.isArray(state.reminders) ? state.reminders : []).map(r => r?.id).filter(Boolean);
  state.deletedReminderIds = unionSorted(state.deletedReminderIds, ids);
  return setClearedField(state, 'reminders', true);
}

export function restorePreferences(restoredState, localState = {}) {
  const R = stripUnsafeObjectKeys(isPlainObj(restoredState) ? restoredState : {});
  const L = stripUnsafeObjectKeys(isPlainObj(localState) ? localState : {});
  const mergedProfile = { ...(L.profile || {}), ...(R.profile || {}) };
  const mergedSettings = { ...(L.settings || {}), ...(R.settings || {}) };
  const cycleWasEnabled = Boolean(R.wellness?.cycleEnabled === true);
  return {
    lang: R.lang || L.lang || 'ar',
    locale: R.locale || mergedProfile.locale || L.locale || (R.lang === 'en' ? 'en' : 'ar'),
    profile: mergedProfile,
    settings: mergedSettings,
    sensitiveConsentReview: {
      cycleEnabledInBackup: cycleWasEnabled,
      requiresExplicitConfirmation: cycleWasEnabled,
      activeLocally: Boolean(L.wellness?.cycleEnabled === true)
    },
    diff: {
      lang: { local: L.lang ?? null, restored: R.lang ?? null },
      city: { local: L.profile?.city ?? null, restored: R.profile?.city ?? null },
      countryCode: { local: L.profile?.countryCode ?? null, restored: R.profile?.countryCode ?? null },
      theme: { local: L.settings?.theme ?? null, restored: R.settings?.theme ?? null },
      tz: { local: L.profile?.tz ?? null, restored: R.profile?.tz ?? null }
    }
  };
}

/* ============ 3. Shared Tombstone Index & Symmetric Record Helpers ============ */
function mergeFieldMeta(mL = {}, mR = {}) {
  const out = {};
  const keys = Array.from(new Set([...Object.keys(mL || {}), ...Object.keys(mR || {})])).sort(compareCodeUnits);
  for (const k of keys) {
    const a = mL?.[k], b = mR?.[k];
    if (!a && !b) continue;
    if (!a) { out[k] = { ...b }; continue; }
    if (!b) { out[k] = { ...a }; continue; }
    out[k] = compareRecords(a, b, r => Number(r?.ts || 0)) > 0 ? { ...b } : { ...a };
  }
  return out;
}

function collectTombstoneIndex(states) {
  const removed = new Map();
  const keyFor = (ent, sid) => {
    const entStr = String(ent);
    return `${entStr.length}:${entStr}:${sid}`;
  };
  const mark = (entity, entry) => {
    const id = isPlainObj(entry) ? (entry.entityId ?? entry.entryId ?? entry.receiptId ?? entry.id) : entry;
    if (id == null || typeof id === 'object') return;
    const key = keyFor(entityOf(entity), String(id));
    const marker = isPlainObj(entry) ? entry : { id: String(id) };
    const prior = removed.get(key);
    if (!prior || isUnversioned(marker) || (!isUnversioned(prior) && rowOrder(marker, prior) > 0)) {
      removed.set(key, marker);
    }
  };
  for (const st of states) {
    if (!isPlainObj(st)) continue;
    for (const [k, list] of Object.entries(st)) {
      const m = /^deleted(.+)Ids$/.exec(k);
      if (m && Array.isArray(list)) {
        const entity = m[1][0].toLowerCase() + m[1].slice(1);
        for (const item of list) mark(entity, item);
      }
    }
    if (Array.isArray(st.habitTombstones)) {
      for (const ht of st.habitTombstones) {
        if (isPlainObj(ht) && (ht.deleted === true || HABIT_RULE_DELETE_TYPES.has(String(ht.type || '')))) {
          mark('habit', { ...ht, id: ht.ruleId ?? ht.id });
        }
      }
    }
    for (const src of [st.tombstones, st.tombstoneLog, st.deletedIds]) {
      if (Array.isArray(src)) {
        for (const t of src) mark(t?.entity ?? t?.collection ?? t?.kind ?? t?.type ?? 'any', t);
      } else if (isPlainObj(src)) {
        for (const [entity, rows] of Object.entries(src)) {
          if (Array.isArray(rows)) for (const item of rows) mark(entity, item);
          else if (isPlainObj(rows) && ('updatedAt' in rows || 'deletedAt' in rows || 'rev' in rows)) {
            mark('any', { ...rows, id: entity });
          } else if (!isPlainObj(rows)) mark('any', { id: entity, deletedAt: rows });
          else for (const [id, val] of Object.entries(rows)) {
            mark(entity, isPlainObj(val) ? { ...val, id } : { id, deletedAt: val });
          }
        }
      }
    }
    if (Array.isArray(st.ledgerState?.deletedIds)) {
      for (const id of st.ledgerState.deletedIds) mark('entry', id);
    }
  }
  const isDeleted = (entityName, id, row = null) => {
    const sid = String(id);
    for (const ent of [entityOf(entityName), 'any']) {
      const del = removed.get(keyFor(ent, sid));
      if (del && (isUnversioned(del) || !row || rowOrder(del, row) >= 0)) return true;
    }
    return false;
  };
  return { removed, mark, isDeleted };
}

function unionIdOrObjectList(a, b) {
  const map = new Map();
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (item == null || item === '') continue;
    if (typeof item === 'object') {
      const id = item.id ?? item.entryId ?? item.receiptId ?? item.entityId ?? item.uuid;
      if (id == null) continue;
      const key = `o:${String(id)}`;
      const prev = map.get(key);
      if (!prev || typeof prev === 'string' || rowOrder(item, prev) > 0 ||
          (rowOrder(item, prev) === 0 && compareCodeUnits(canonicalString(item), canonicalString(prev)) > 0)) {
        map.set(key, item);
      }
    } else {
      const key = `s:${String(item)}`;
      if (!map.has(key)) map.set(key, String(item));
    }
  }
  return Array.from(map.entries()).sort((x, y) => compareCodeUnits(x[0], y[0])).map(e => e[1]);
}

function mergeFavorites(a, b, entityName, tomb) {
  const out = new Map();
  for (const item of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (item == null) continue;
    if (typeof item === 'object') {
      const id = item.id ?? item.key ?? item.uuid;
      if (id == null || tomb.isDeleted(entityName, id, item) || isInlineDeleted(item)) continue;
      const sk = String(id);
      const prev = out.get(sk);
      if (!prev || compareRecords(prev, item, rowTime) > 0) out.set(sk, item);
    } else {
      const sk = String(item);
      if (tomb.isDeleted(entityName, sk, null)) continue;
      if (!out.has(sk)) out.set(sk, item);
    }
  }
  return Array.from(out.entries()).sort((x, y) => compareCodeUnits(x[0], y[0])).map(e => e[1]);
}

function goalHabitKey(g) {
  if (!isPlainObj(g)) return null;
  if (g.occurrenceId) return `occ:${String(g.occurrenceId)}`;
  if (g.rid) return `rid:${String(g.rid)}`;
  if (g.ruleId) return `rule:${String(g.ruleId)}`;
  if (g.habitId) return `habit:${String(g.habitId)}`;
  return null;
}

function compareGoalWinner(a, b) {
  const revA = Number(a?.rev ?? a?.revision ?? 0);
  const revB = Number(b?.rev ?? b?.revision ?? 0);
  if (revA > 0 && revB > 0 && revA !== revB) return revB > revA ? 1 : -1;
  const tsA = Number(a?.updatedAt || a?.doneAt || a?.at || 0);
  const tsB = Number(b?.updatedAt || b?.doneAt || b?.at || 0);
  if (tsA !== tsB) return tsB > tsA ? 1 : -1;
  if (Boolean(a?.done) !== Boolean(b?.done)) return b?.done ? 1 : -1;
  return compareCodeUnits(canonicalString(b), canonicalString(a));
}

function mergeGoalList(a, b, tomb, inlineLog) {
  const byId = new Map();
  for (const g of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!isPlainObj(g) || !g.id) continue;
    const gid = String(g.id);
    if (isInlineDeleted(g)) {
      const m = { entity: 'goal', id: gid, deletedAt: rowTime(g), ...(g.rev ?? g.revision ? { rev: g.rev ?? g.revision } : {}) };
      inlineLog.push(m); tomb.mark('goal', m); continue;
    }
    if (tomb.isDeleted('goal', gid, g)) continue;
    const prev = byId.get(gid);
    if (!prev || compareGoalWinner(prev, g) > 0) byId.set(gid, g);
  }
  // Deduplicate same habit+date goals symmetrically (rid / ruleId / habitId / occurrenceId)
  const byHabit = new Map();
  const standalone = [];
  for (const g of byId.values()) {
    const hk = goalHabitKey(g);
    if (!hk) { standalone.push(g); continue; }
    const prev = byHabit.get(hk);
    if (!prev || compareGoalWinner(prev, g) > 0) byHabit.set(hk, g);
  }
  return [...standalone, ...byHabit.values()].sort((x, y) => compareCodeUnits(String(x.id), String(y.id)));
}

function mergeCollectionById(a, b, entityName, tomb, inlineLog, { idFn, tsFn, nestedArrays = [], sortFn } = {}) {
  const getId = idFn || recordIdOf;
  const getTs = tsFn || rowTime;
  const map = new Map();
  for (const row of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!isPlainObj(row)) continue;
    const rawId = getId(row);
    const hasExplicitId = !(rawId == null || rawId === '');
    const id = hasExplicitId ? String(rawId) : `anon:${canonicalString(row)}`;
    if (hasExplicitId && isInlineDeleted(row)) {
      const m = { entity: entityOf(entityName), id, deletedAt: rowTime(row), ...(row.rev ?? row.revision ? { rev: row.rev ?? row.revision } : {}) };
      inlineLog.push(m); tomb.mark(entityName, m); continue;
    }
    if (hasExplicitId && tomb.isDeleted(entityName, id, row)) continue;
    const prev = map.get(id);
    if (!prev) {
      map.set(id, row);
    } else {
      const win = compareRecords(prev, row, getTs) > 0 ? row : prev;
      const lose = win === row ? prev : row;
      const merged = { ...lose, ...win };
      for (const field of nestedArrays) {
        if (Array.isArray(prev[field]) || Array.isArray(row[field])) {
          merged[field] = mergeCollectionById(prev[field], row[field], field, tomb, inlineLog);
        }
      }
      map.set(id, merged);
    }
  }
  const items = Array.from(map.values());
  return items.sort(sortFn || ((x, y) => compareCodeUnits(String(getId(x) ?? canonicalString(x)), String(getId(y) ?? canonicalString(y)))));
}

function mergeSettingsAndConsent(L, R, older, newer, fieldMeta) {
  const lSet = isPlainObj(L.settings) ? L.settings : {};
  const rSet = isPlainObj(R.settings) ? R.settings : {};
  const oSet = isPlainObj(older.settings) ? older.settings : {};
  const nSet = isPlainObj(newer.settings) ? newer.settings : {};
  const settings = { ...oSet, ...nSet };
  const allSettingKeys = new Set([...Object.keys(lSet), ...Object.keys(rSet)]);
  for (const k of allSettingKeys) {
    if (OPT_OUT_SENSITIVE_KEYS.has(k)) {
      settings[k] = lSet[k] === true && rSet[k] === true;
      continue;
    }
    const metaKey = L.fieldMeta?.[`settings.${k}`] || R.fieldMeta?.[`settings.${k}`] ? `settings.${k}`
      : (L.fieldMeta?.[k] || R.fieldMeta?.[k] ? k : null);
    if (metaKey && fieldMeta[metaKey]) {
      const lMeta = L.fieldMeta?.[metaKey];
      const rMeta = R.fieldMeta?.[metaKey];
      if (lMeta && !rMeta && Object.hasOwn(lSet, k)) settings[k] = lSet[k];
      else if (rMeta && !lMeta && Object.hasOwn(rSet, k)) settings[k] = rSet[k];
      else if (lMeta && rMeta) settings[k] = compareRecords(lMeta, rMeta, m => Number(m?.ts || 0)) > 0 ? rSet[k] : lSet[k];
    }
  }
  if (settings.voiceGender !== undefined) settings.voiceGender = settings.voiceGender === 'male' ? 'male' : 'female';
  if (settings.companionGender !== undefined) settings.companionGender = settings.companionGender === 'male' ? 'male' : 'female';
  if (settings.voiceName !== undefined) settings.voiceName = String(settings.voiceName || '').trim().slice(0, 80);

  const hasConsent = isPlainObj(L.consent) || isPlainObj(R.consent);
  let consent;
  if (hasConsent) {
    const lC = isPlainObj(L.consent) ? L.consent : {};
    const rC = isPlainObj(R.consent) ? R.consent : {};
    consent = {};
    for (const k of Array.from(new Set([...Object.keys(lC), ...Object.keys(rC)])).sort(compareCodeUnits)) {
      const x = lC[k], y = rC[k];
      if (typeof x === 'boolean' || typeof y === 'boolean') {
        if (x === false || y === false) consent[k] = false;
        else if (x === undefined) consent[k] = y;
        else if (y === undefined) consent[k] = x;
        else consent[k] = x === true && y === true;
      } else {
        consent[k] = newer.consent && Object.hasOwn(newer.consent, k) ? newer.consent[k] : (x ?? y);
      }
    }
  }
  return { settings, ...(hasConsent ? { consent } : {}) };
}

function mergeGenericBranch(a, b, tomb, inlineLog) {
  const oA = isPlainObj(a) ? a : {};
  const oB = isPlainObj(b) ? b : {};
  const out = compareRecords(oA, oB, rowTime) > 0 ? { ...oA, ...oB } : { ...oB, ...oA };
  for (const k of Array.from(new Set([...Object.keys(oA), ...Object.keys(oB)])).sort(compareCodeUnits)) {
    const x = oA[k], y = oB[k];
    if (Array.isArray(x) || Array.isArray(y)) {
      const merged = mergeCollectionById(x, y, k, tomb, inlineLog);
      const hasObjects = [...(Array.isArray(x) ? x : []), ...(Array.isArray(y) ? y : [])].some(isPlainObj);
      out[k] = hasObjects ? merged : unionSorted(x, y);
    } else if (isPlainObj(x) && isPlainObj(y)) {
      out[k] = mergeGenericBranch(x, y, tomb, inlineLog);
    }
  }
  return out;
}

/* ============ 4. Primary Unified Lossless Silent Auto-Merge ============ */
export function mergeStates(localState, remoteState) {
  const cleanBranch = (src) => {
    const o = isPlainObj(src) ? src : {};
    return {
      ...o,
      days: isPlainObj(o.days) ? stripUnsafeObjectKeys(o.days) : {},
      badges: isPlainObj(o.badges) ? stripUnsafeObjectKeys(o.badges) : {},
      wellness: isPlainObj(o.wellness) ? stripUnsafeObjectKeys(o.wellness) : {},
      settings: isPlainObj(o.settings) ? stripUnsafeObjectKeys(o.settings) : {},
      profile: isPlainObj(o.profile) ? stripUnsafeObjectKeys(o.profile) : {},
      ...(isPlainObj(o.consent) ? { consent: stripUnsafeObjectKeys(o.consent) } : {}),
      fieldMeta: isPlainObj(o.fieldMeta) ? stripUnsafeObjectKeys(o.fieldMeta) : {},
      _cleared: isPlainObj(o._cleared) ? stripUnsafeObjectKeys(o._cleared) : {},
      printable: isPlainObj(o.printable) ? stripUnsafeObjectKeys(o.printable) : null,
      studyNotebooks: Array.isArray(o.studyNotebooks) ? stripUnsafeObjectKeys(o.studyNotebooks) : []
    };
  };
  const L = cleanBranch(localState);
  const R = cleanBranch(remoteState);
  const freshL = isFreshDefaultState(L), freshR = isFreshDefaultState(R);
  let newer, older;
  if (freshL && !freshR) { newer = R; older = L; }
  else if (freshR && !freshL) { newer = L; older = R; }
  else {
    const cmp = compareRecords(L, R, s => Number(s?.updatedAt || 0));
    newer = cmp > 0 ? R : L;
    older = cmp > 0 ? L : R;
  }

  const tomb = collectTombstoneIndex([L, R]);
  const inlineLog = [];
  const deletedChatIds = unionSorted(L.deletedChatIds, R.deletedChatIds);
  const deletedMemoryIds = unionSorted(L.deletedMemoryIds, R.deletedMemoryIds);
  const deletedGoalIds = unionSorted(L.deletedGoalIds, R.deletedGoalIds);
  const deletedApptIds = unionSorted(L.deletedApptIds, R.deletedApptIds);
  const deletedNotebookIds = unionSorted(L.deletedNotebookIds, R.deletedNotebookIds);
  const deletedRepeatIds = unionSorted(L.deletedRepeatIds, R.deletedRepeatIds);
  const deletedReminderIds = unionSorted(L.deletedReminderIds, R.deletedReminderIds);
  const hasDeletedHabitRuleIds = Array.isArray(L.deletedHabitRuleIds) || Array.isArray(R.deletedHabitRuleIds);
  const deletedHabitRuleIds = hasDeletedHabitRuleIds ? unionIdOrObjectList(L.deletedHabitRuleIds, R.deletedHabitRuleIds) : [];
  const forgottenTopics = unionSorted(L.forgottenTopics, R.forgottenTopics).slice(-120);
  const doNotLearnCategories = unionSorted(L.doNotLearnCategories, R.doNotLearnCategories);

  const days = {};
  for (const k of Array.from(new Set([...Object.keys(L.days), ...Object.keys(R.days)])).sort(compareCodeUnits)) {
    const dL = L.days[k], dR = R.days[k];
    if (!dL && !dR) continue;
    const hadAppts = Array.isArray(dL?.appointments) || Array.isArray(dR?.appointments);
    const review = dL?.review && dR?.review ? (compareRecords(dL.review, dR.review, x => Number(x?.at || 0)) > 0 ? dR.review : dL.review) : (dL?.review || dR?.review);
    const mood = dL?.mood && dR?.mood ? (compareRecords(dL.mood, dR.mood, x => Number(x?.at || 0)) > 0 ? dR.mood : dL.mood) : (dL?.mood || dR?.mood);
    const weather = dL?.weather && dR?.weather ? (compareRecords(dL.weather, dR.weather, x => Number(x?.fetchedAt || 0)) > 0 ? dR.weather : dL.weather) : (dL?.weather || dR?.weather);
    days[k] = {
      ...(older.days[k] || {}), ...(newer.days[k] || {}),
      goals: mergeGoalList(dL?.goals, dR?.goals, tomb, inlineLog),
      ...(hadAppts ? { appointments: mergeCollectionById(dL?.appointments, dR?.appointments, 'appointment', tomb, inlineLog, { tsFn: x => Number(x.updatedAt || x.createdAt || x.at || 0) }) } : {}),
      ...(review ? { review } : {}), ...(mood ? { mood } : {}), ...(weather ? { weather } : {})
    };
  }

  const chatSort = (a, b) => (Number(a.ts || 0) - Number(b.ts || 0)) || compareCodeUnits(String(a.id), String(b.id));
  const mergeChatArr = (arrA, arrB) => {
    const map = new Map();
    for (const msg of [...(Array.isArray(arrA) ? arrA : []), ...(Array.isArray(arrB) ? arrB : [])]) {
      if (!isPlainObj(msg) || !msg.id) continue;
      const mid = String(msg.id);
      if (isInlineDeleted(msg)) { const m = { entity: 'chat', id: mid, deletedAt: rowTime(msg) }; inlineLog.push(m); tomb.mark('chat', m); continue; }
      if (tomb.isDeleted('chat', mid, msg)) continue;
      const prev = map.get(mid);
      if (!prev) { map.set(mid, msg); continue; }
      const mTs = Math.max(Number(msg.editedAt || 0), Number(msg.ts || 0));
      const pTs = Math.max(Number(prev.editedAt || 0), Number(prev.ts || 0));
      if (mTs > pTs || (mTs === pTs && msg.redacted && !prev.redacted)) map.set(mid, msg);
      else if (mTs === pTs && Boolean(msg.redacted) === Boolean(prev.redacted) &&
               compareRecords(prev, msg, x => Math.max(Number(x.editedAt || 0), Number(x.ts || 0))) > 0) map.set(mid, msg);
    }
    return Array.from(map.values()).sort(chatSort).slice(-200);
  };
  const aiChat = mergeChatArr(L.aiChat, R.aiChat);
  const aiMemories = mergeCollectionById(L.aiMemories, R.aiMemories, 'memory', tomb, inlineLog, { tsFn: x => Number(x.ts || x.updatedAt || 0), sortFn: chatSort }).slice(-100);
  const studyNotebooks = sanitizeStudyNotebooks(mergeCollectionById(L.studyNotebooks, R.studyNotebooks, 'notebook', tomb, inlineLog, { tsFn: x => Number(x.updatedAt || 0), nestedArrays: ['pages', 'cards', 'notes', 'sources'] }));
  const repeats = mergeCollectionById(older.repeats, newer.repeats, 'repeat', tomb, inlineLog, { tsFn: x => Number(x.updatedAt || x.effectiveFromTs || 0) });

  const badges = {};
  for (const bid of Array.from(new Set([...Object.keys(L.badges), ...Object.keys(R.badges)])).sort(compareCodeUnits)) {
    const dtL = L.badges[bid], dtR = R.badges[bid];
    badges[bid] = dtL && dtR ? (dtL < dtR ? dtL : dtR) : (dtL || dtR);
  }
  const slL = isPlainObj(L.wellness.symptomLogs) ? L.wellness.symptomLogs : {};
  const slR = isPlainObj(R.wellness.symptomLogs) ? R.wellness.symptomLogs : {};
  const symptomLogs = {};
  for (const dk of Array.from(new Set([...Object.keys(slL), ...Object.keys(slR)])).sort(compareCodeUnits)) {
    symptomLogs[dk] = slL[dk] && slR[dk] ? (compareRecords(slL[dk], slR[dk], x => Number(x.updatedAt || x.at || 0)) > 0 ? slR[dk] : slL[dk]) : (slL[dk] || slR[dk]);
  }
  const wellness = { ...older.wellness, ...newer.wellness, ...(L.wellness.symptomLogs || R.wellness.symptomLogs ? { symptomLogs } : {}) };
  for (const wk of WELLNESS_OPT_OUT_KEYS) {
    if (Object.hasOwn(L.wellness, wk) || Object.hasOwn(R.wellness, wk)) wellness[wk] = L.wellness[wk] === true && R.wellness[wk] === true;
  }
  const printable = L.printable && R.printable ? (compareRecords(L.printable, R.printable, x => Number(x.updatedAt || 0)) > 0 ? R.printable : L.printable) : (L.printable || R.printable || null);
  const created = [L.created, R.created].filter(Boolean).sort(compareCodeUnits)[0] || null;
  const fieldMeta = mergeFieldMeta(L.fieldMeta, R.fieldMeta);
  const { settings, consent } = mergeSettingsAndConsent(L, R, older, newer, fieldMeta);

  const _cleared = {};
  const newerHasNewerNameMeta = Boolean(newer.fieldMeta?.name && newer.fieldMeta.name.cleared !== true && Number(newer.fieldMeta.name.ts || 0) > Number(fieldMeta.name?.ts || 0));
  let name = '';
  if (fieldMeta.name?.cleared === true && !newerHasNewerNameMeta) { name = ''; _cleared.name = true; }
  else if (Object.hasOwn(newer, 'name') && newer.name !== undefined) { name = String(newer.name); if (name === '') _cleared.name = true; }
  else if (Object.hasOwn(older, 'name') && older.name !== undefined) name = String(older.name);

  const hasRemN = Array.isArray(newer.reminders), hasRemO = Array.isArray(older.reminders);
  let reminders = [];
  if ((fieldMeta.reminders?.cleared === true && (!hasRemN || newer.reminders.length === 0)) || (hasRemN && newer.reminders.length === 0)) {
    reminders = []; _cleared.reminders = true;
  } else if (hasRemN && hasRemO) {
    reminders = mergeCollectionById(older.reminders, newer.reminders, 'reminder', tomb, inlineLog, { tsFn: x => Number(x.updatedAt || x.ts || 0) });
  } else {
    reminders = (hasRemN ? newer.reminders : (hasRemO ? older.reminders : [])).filter(r => r && !tomb.isDeleted('reminder', r.id, r));
  }

  const optionalSlices = {};
  if (Array.isArray(L.goals) || Array.isArray(R.goals)) optionalSlices.goals = mergeGoalList(L.goals, R.goals, tomb, inlineLog);
  if (Array.isArray(L.chat) || Array.isArray(R.chat)) optionalSlices.chat = mergeChatArr(L.chat, R.chat);
  for (const [key, ent] of [
    ['habitRules', 'habit'], ['habitEvents', 'habitEvent'], ['habitTombstones', 'habitTombstone'],
    ['routines', 'routine'], ['transactions', 'transaction'], ['expenses', 'expense'],
    ['incomes', 'income'], ['incomeEntries', 'income'], ['gameHistory', 'gameHistory'],
    ['mushafSessions', 'mushafSession']
  ]) {
    if (Array.isArray(L[key]) || Array.isArray(R[key])) {
      optionalSlices[key] = mergeCollectionById(L[key], R[key], ent, tomb, inlineLog, key === 'habitEvents' ? { tsFn: x => Number(x.appliedAt || x.ts || 0), sortFn: (a, b) => (Number(a.appliedAt || a.ts || 0) - Number(b.appliedAt || b.ts || 0)) || compareCodeUnits(String(a.id || a.opId), String(b.id || b.opId)) } : {});
    }
  }
  if (Array.isArray(L.chatSessions) || Array.isArray(R.chatSessions)) {
    optionalSlices.chatSessions = mergeCollectionById(L.chatSessions, R.chatSessions, 'chatSession', tomb, inlineLog, {
      nestedArrays: ['messages'],
      sortFn: (a, b) => (Number(a.createdAt || 0) - Number(b.createdAt || 0)) || compareCodeUnits(String(a.id), String(b.id))
    });
  }
  if (Array.isArray(L.restDays) || Array.isArray(R.restDays)) optionalSlices.restDays = unionSorted(L.restDays, R.restDays);
  if (Array.isArray(L.lightDays) || Array.isArray(R.lightDays)) optionalSlices.lightDays = unionSorted(L.lightDays, R.lightDays);
  if (Array.isArray(L.faithFavorites) || Array.isArray(R.faithFavorites)) optionalSlices.faithFavorites = mergeFavorites(L.faithFavorites, R.faithFavorites, 'faithFav', tomb);
  if (Array.isArray(L.reframeFavorites) || Array.isArray(R.reframeFavorites)) optionalSlices.reframeFavorites = mergeFavorites(L.reframeFavorites, R.reframeFavorites, 'reframeFav', tomb);
  if (isPlainObj(L.ledgerState) || isPlainObj(R.ledgerState)) {
    optionalSlices.ledgerState = mergeGenericBranch(L.ledgerState, R.ledgerState, tomb, inlineLog);
    const lDel = Array.isArray(L.ledgerState?.deletedIds) ? L.ledgerState.deletedIds : [];
    const rDel = Array.isArray(R.ledgerState?.deletedIds) ? R.ledgerState.deletedIds : [];
    if (lDel.length || rDel.length) {
      optionalSlices.ledgerState.deletedIds = unionSorted(lDel, rDel);
    }
  }
  if (isPlainObj(L.moneyState) || isPlainObj(R.moneyState)) {
    optionalSlices.moneyState = mergeGenericBranch(L.moneyState, R.moneyState, tomb, inlineLog);
    if (L.moneyState?.hideTotals === true && R.moneyState?.hideTotals === undefined) optionalSlices.moneyState.hideTotals = true;
    else if (R.moneyState?.hideTotals === true && L.moneyState?.hideTotals === undefined) optionalSlices.moneyState.hideTotals = true;
  }
  if (isPlainObj(L.roadmapState) || isPlainObj(R.roadmapState)) optionalSlices.roadmapState = mergeGenericBranch(L.roadmapState, R.roadmapState, tomb, inlineLog);

  const mergedWatermarks = { ...(older.deviceAckWatermarks || {}), ...(newer.deviceAckWatermarks || {}) };
  let needsFullResync = Boolean(L.needsFullResync || R.needsFullResync);
  let tombstoneLog = [];
  const allLogs = [...(Array.isArray(L.tombstoneLog) ? L.tombstoneLog : []), ...(Array.isArray(R.tombstoneLog) ? R.tombstoneLog : []), ...inlineLog];
  if (allLogs.length) {
    const logMap = new Map();
    for (const entry of allLogs) {
      if (!entry || !entry.id) continue;
      const key = `${entry.entity || 'any'}:${entry.id}`;
      const prev = logMap.get(key);
      if (!prev || compareRecords(prev, entry, e => Number(e.ts || e.deletedAt || 0)) > 0) logMap.set(key, entry);
    }
    const gc = pruneTombstones(Array.from(logMap.values()).sort((a, b) => compareCodeUnits(`${a.entity}:${a.id}`, `${b.entity}:${b.id}`)), mergedWatermarks);
    tombstoneLog = gc.kept;
    if (gc.needsFullResync) needsFullResync = true;
  }

  const maxSchema = Math.max(Number(L.schemaVersion || 0), Number(R.schemaVersion || 0));
  const maxStateSeq = Math.max(Number(L.stateSeq || 0), Number(R.stateSeq || 0));
  const syncIdRaw = newer.syncId || older.syncId;
  return {
    ...older, ...newer, ...optionalSlices,
    v: Math.max(2, Number(L.v || 0), Number(R.v || 0)),
    ...(L.schemaVersion !== undefined || R.schemaVersion !== undefined ? { schemaVersion: maxSchema } : {}),
    ...(L.stateSeq !== undefined || R.stateSeq !== undefined ? { stateSeq: maxStateSeq } : {}),
    syncId: syncIdRaw ? normalizeSyncId(syncIdRaw) : generateSyncId(),
    updatedAt: Math.max(Number(L.updatedAt || 0), Number(R.updatedAt || 0)),
    created, name,
    lang: newer.lang || older.lang || 'ar',
    profile: { ...older.profile, ...newer.profile },
    settings,
    ...(consent ? { consent } : {}),
    wellness,
    ...(printable ? { printable } : {}),
    reminders, days, repeats, badges, aiChat, aiMemories, studyNotebooks,
    deletedChatIds, deletedMemoryIds, deletedGoalIds, deletedApptIds,
    deletedNotebookIds, deletedRepeatIds, deletedReminderIds,
    ...(hasDeletedHabitRuleIds ? { deletedHabitRuleIds } : {}),
    forgottenTopics, doNotLearnCategories,
    ...(Object.keys(fieldMeta).length ? { fieldMeta } : {}),
    ...(Object.keys(_cleared).length ? { _cleared } : {}),
    ...(Object.keys(mergedWatermarks).length ? { deviceAckWatermarks: mergedWatermarks } : {}),
    ...(tombstoneLog.length ? { tombstoneLog } : {}),
    ...(needsFullResync ? { needsFullResync: true } : {})
  };
}

/* ============ 5. Vault Snapshot Non-Destructive Merge (Shared Unified Path) ============ */
export function mergeVaultStatesNonDestructive(localState, remoteState) {
  const [left, right] = [localState, remoteState].map(s => JSON.parse(canonicalString(s || {})));
  const tomb = collectTombstoneIndex([left, right]);
  const inline = [];

  function mergeRows(a, b, name) {
    const rows = new Map();
    const markers = /^(tombstones|tombstoneLog|deleted.*Ids)$/.test(name);
    for (const row of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
      const id = recordIdOf(row);
      const key = markers || id == null ? canonicalString(row) : String(id);
      if (!markers && id != null && isInlineDeleted(row)) {
        const marker = { entity: entityOf(name), id, deletedAt: rowTime(row), ...((row.rev ?? row.revision) != null ? { rev: row.rev ?? row.revision } : {}) };
        inline.push(marker); tomb.mark(name, marker); continue;
      }
      const prev = rows.get(key);
      rows.set(key, isPlainObj(row) && !markers ? combine(prev || {}, row, name) : row);
    }
    const result = [];
    for (const [key, row] of [...rows].sort(([x], [y]) => compareCodeUnits(x, y))) {
      if (!markers && tomb.isDeleted(name, key, row)) continue;
      result.push(row);
    }
    return name === 'goals' ? dedupeHabitGoalsKeepMarkers(result) : result;
  }

  function dedupeHabitGoalsKeepMarkers(list) {
    const byHabit = new Map(), out = [];
    for (const g of list) {
      const hk = goalHabitKey(g);
      if (!hk) { out.push(g); continue; }
      const prev = byHabit.get(hk);
      if (!prev || compareGoalWinner(prev, g) > 0) byHabit.set(hk, g);
    }
    return [...out, ...byHabit.values()].sort((a, b) => compareCodeUnits(String(a?.id ?? ''), String(b?.id ?? '')));
  }

  function combine(a, b, name, parentOrder = 0) {
    const diff = name === 'settings' ? rowTime(a) - rowTime(b) || parentOrder : rowOrder(a, b);
    const takeA = diff > 0 || (!diff && compareCodeUnits(canonicalString(a), canonicalString(b)) > 0);
    const out = takeA ? { ...b, ...a } : { ...a, ...b };
    const conflicts = {};
    for (const key of Object.keys(out)) {
      if (key === '_mergedFromConflictAt') continue;
      const x = a[key], y = b[key];
      if (key === 'schemaVersion' && (x !== undefined || y !== undefined)) {
        out[key] = Math.max(Number(x || 0), Number(y || 0));
      } else if (OPT_OUT_SENSITIVE_KEYS.has(key) || (name === 'consent' && (typeof x === 'boolean' || typeof y === 'boolean'))) {
        out[key] = x === true && y === true;
      } else if (['tombstones', 'deletedIds'].includes(key) && (isPlainObj(x) || isPlainObj(y))) {
        out[key] = {};
        for (const group of new Set([...Object.keys(x || {}), ...Object.keys(y || {})])) {
          const l = x?.[group], r = y?.[group];
          if (Array.isArray(l) || Array.isArray(r)) out[key][group] = mergeRows(l || [], r || [], 'tombstones');
          else if (isPlainObj(l) || isPlainObj(r)) out[key][group] = combine(l || {}, r || {}, 'tombstones');
          else out[key][group] = rowTime({ ts: l }) > rowTime({ ts: r }) ? l : (r ?? l);
        }
      } else if (Array.isArray(x ?? []) && Array.isArray(y ?? []) && (x || y)) {
        out[key] = mergeRows(x ?? [], y ?? [], key);
      } else if (isPlainObj(x ?? {}) && isPlainObj(y ?? {}) && (x || y)) {
        out[key] = combine(x ?? {}, y ?? {}, key, diff);
      } else if (/^(t|title|text|body|notes?|description|content|name|summary|details|comment|prompt|answer|label)$/i.test(key)) {
        const distinct = [...new Set([x, y, ...[a, b].flatMap(r => r._mergedFromConflictAt?.[key] ?? [])].filter(v => typeof v === 'string'))].sort();
        if (distinct.length > 1) conflicts[key] = distinct;
      }
    }
    if (Object.keys(conflicts).length) out._mergedFromConflictAt = conflicts;
    return out;
  }

  const result = combine(left, right, 'root');
  if (inline.length) result.tombstoneLog = mergeRows(result.tombstoneLog || [], inline, 'tombstoneLog');
  if (left.fieldMeta || right.fieldMeta) {
    result.fieldMeta = mergeFieldMeta(left.fieldMeta, right.fieldMeta);
    const themeMeta = result.fieldMeta['settings.theme'] || result.fieldMeta.theme;
    const mk = result.fieldMeta['settings.theme'] ? 'settings.theme' : (result.fieldMeta.theme ? 'theme' : null);
    if (mk && themeMeta && isPlainObj(result.settings)) {
      const lm = left.fieldMeta?.[mk], rm = right.fieldMeta?.[mk];
      if (lm && !rm && left.settings?.theme !== undefined) result.settings.theme = left.settings.theme;
      else if (rm && !lm && right.settings?.theme !== undefined) result.settings.theme = right.settings.theme;
      else if (lm && rm) result.settings.theme = compareRecords(lm, rm, m => Number(m?.ts || 0)) > 0 ? right.settings?.theme : left.settings?.theme;
    }
  }
  return result;
}
