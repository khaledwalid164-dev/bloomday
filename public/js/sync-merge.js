// Extracted from sync-and-ai.js (Wave 35 modularization):
// Watermarked Tombstone GC (BD-18) & Commutative/Associative/Idempotent Merge (BD-04 / X02 / X03 / X04 / BD-17).
import { sanitizeStudyNotebooks } from './study.js';
import {
  UNSAFE_KEYS,
  stripUnsafeObjectKeys,
  deepClone,
  normTopic,
  canonicalString,
  compareCodeUnits,
  unionCap,
  unionSorted,
  compareRecords,
  addConflict,
  generateSyncId,
  normalizeSyncId,
} from './sync-utils.js';

/* ============ 3. Watermarked Tombstone GC (BD-18) & Commutative Merge (BD-04 / X02 / X03 / X04 / BD-17) ============ */

/**
 * Watermark-aware tombstone garbage collection (BD-18).
 * NEVER drops tombstones that have not been acknowledged by ALL active devices.
 * If retained unacked tombstones exceed `softCap`, preserves ALL of them and sets `needsFullResync: true`.
 */
export function pruneTombstones(tombstones = [], deviceAckWatermark = {}, opts = {}) {
  const softCap = Number.isInteger(opts?.softCap) && opts.softCap > 0 ? opts.softCap : 500;
  const list = Array.isArray(tombstones) ? tombstones : [];

  // Accept either a single numeric watermark or a map of { deviceId: ackRev | { ackRev, active, revoked } }
  let minAckRev = null;
  if (typeof deviceAckWatermark === 'number' && Number.isFinite(deviceAckWatermark)) {
    minAckRev = deviceAckWatermark;
  } else if (deviceAckWatermark && typeof deviceAckWatermark === 'object') {
    const activeRevs = [];
    for (const val of Object.values(deviceAckWatermark)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        activeRevs.push(val);
      } else if (val && typeof val === 'object' && !val.revoked && val.active !== false) {
        const rev = Number(val.ackRev ?? val.revision ?? 0);
        if (Number.isFinite(rev)) activeRevs.push(rev);
      }
    }
    if (activeRevs.length > 0) {
      minAckRev = Math.min(...activeRevs);
    }
  }

  const kept = [];
  const pruned = [];
  for (const entry of list) {
    if (entry === null || entry === undefined) continue;
    if (typeof entry === 'string') {
      // Bare ID without revision metadata cannot be proven acked by all devices -> NEVER drop!
      kept.push(entry);
      continue;
    }
    const rev = Number(entry.rev ?? entry.revision ?? Infinity);
    if (minAckRev !== null && Number.isFinite(rev) && rev <= minAckRev) {
      pruned.push(entry);
    } else {
      kept.push(entry);
    }
  }

  const needsFullResync = kept.length > softCap;
  return {
    kept,
    pruned,
    minAckRev,
    needsFullResync
  };
}

/** Detect fresh-device default states so restores never overwrite real user prefs (BD-17). */
export function isFreshDefaultState(state) {
  if (!state || typeof state !== 'object') return true;
  if (state.isFreshDefault === true) return true;
  if (state.onboarded === false) {
    const hasDays = state.days && typeof state.days === 'object' && Object.values(state.days).some(
      d => (Array.isArray(d?.goals) && d.goals.length > 0) || (Array.isArray(d?.appointments) && d.appointments.length > 0)
    );
    const hasChat = Array.isArray(state.aiChat) && state.aiChat.length > 0;
    const hasNb = Array.isArray(state.studyNotebooks) && state.studyNotebooks.length > 0;
    const hasFieldMeta = state.fieldMeta && typeof state.fieldMeta === 'object' && Object.keys(state.fieldMeta).length > 0;
    if (!hasDays && !hasChat && !hasNb && !hasFieldMeta) return true;
  }
  return false;
}

/** Helper to mark a scalar/list field explicitly cleared with timestamp/rev (X02 / X03). */
export function setClearedField(state, fieldName, cleared = true) {
  if (!state || !fieldName) return state;
  const now = Date.now();
  state.fieldMeta = state.fieldMeta && typeof state.fieldMeta === 'object' ? { ...state.fieldMeta } : {};
  state._cleared = state._cleared && typeof state._cleared === 'object' ? { ...state._cleared } : {};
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

/** Delete a single reminder with tombstone + empty-list protection (X03). */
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

/** Clear all reminders explicitly (X03). */
export function clearReminders(state) {
  if (!state) return state;
  const ids = (Array.isArray(state.reminders) ? state.reminders : []).map(r => r?.id).filter(Boolean);
  state.deletedReminderIds = unionSorted(state.deletedReminderIds, ids);
  return setClearedField(state, 'reminders', true);
}

/** Restore preferences safely when linking/restoring a remote backup over a fresh device (BD-17). */
export function restorePreferences(restoredState, localState = {}) {
  const R = stripUnsafeObjectKeys(restoredState && typeof restoredState === 'object' ? restoredState : {});
  const L = stripUnsafeObjectKeys(localState && typeof localState === 'object' ? localState : {});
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

function mergeFieldMeta(mL = {}, mR = {}) {
  const out = {};
  const keys = new Set([...Object.keys(mL || {}), ...Object.keys(mR || {})]);
  for (const k of keys) {
    const a = mL?.[k];
    const b = mR?.[k];
    if (!a && !b) continue;
    if (!a) { out[k] = { ...b }; continue; }
    if (!b) { out[k] = { ...a }; continue; }
    const cmp = compareRecords(a, b, r => Number(r?.ts || 0));
    out[k] = cmp > 0 ? { ...b } : { ...a };
  }
  return out;
}

export function mergeStates(localState, remoteState) {
  const sanitizeStateBranch = (src) => {
    const o = src && typeof src === 'object' ? src : {};
    return {
      ...o,
      days: o.days && typeof o.days === 'object' ? stripUnsafeObjectKeys(o.days) : {},
      badges: o.badges && typeof o.badges === 'object' ? stripUnsafeObjectKeys(o.badges) : {},
      wellness: o.wellness && typeof o.wellness === 'object' ? stripUnsafeObjectKeys(o.wellness) : {},
      settings: o.settings && typeof o.settings === 'object' ? stripUnsafeObjectKeys(o.settings) : {},
      profile: o.profile && typeof o.profile === 'object' ? stripUnsafeObjectKeys(o.profile) : {},
      fieldMeta: o.fieldMeta && typeof o.fieldMeta === 'object' ? stripUnsafeObjectKeys(o.fieldMeta) : {},
      _cleared: o._cleared && typeof o._cleared === 'object' ? stripUnsafeObjectKeys(o._cleared) : {},
      printable: o.printable && typeof o.printable === 'object' ? stripUnsafeObjectKeys(o.printable) : null,
      studyNotebooks: Array.isArray(o.studyNotebooks) ? stripUnsafeObjectKeys(o.studyNotebooks) : []
    };
  };

  const L = sanitizeStateBranch(localState);
  const R = sanitizeStateBranch(remoteState);
  const localTs = Number(L.updatedAt || 0);
  const remoteTs = Number(R.updatedAt || 0);

  // BD-17: A fresh-device default state MUST NOT overwrite restored real profile prefs even if its clock is newer!
  const freshL = isFreshDefaultState(L);
  const freshR = isFreshDefaultState(R);
  let newer;
  let older;
  if (freshL && !freshR) {
    newer = R;
    older = L;
  } else if (freshR && !freshL) {
    newer = L;
    older = R;
  } else {
    const stateCmp = compareRecords(L, R, s => Number(s?.updatedAt || 0));
    newer = stateCmp > 0 ? R : L;
    older = stateCmp > 0 ? L : R;
  }

  // BD-18: Entity tombstones are NEVER hard-truncated at 500 without device ACK watermarks!
  const deletedChatIds = unionSorted(L.deletedChatIds, R.deletedChatIds);
  const deletedMemoryIds = unionSorted(L.deletedMemoryIds, R.deletedMemoryIds);
  const deletedGoalIds = unionSorted(L.deletedGoalIds, R.deletedGoalIds);
  const deletedApptIds = unionSorted(L.deletedApptIds, R.deletedApptIds);
  const deletedNotebookIds = unionSorted(L.deletedNotebookIds, R.deletedNotebookIds);
  const deletedRepeatIds = unionSorted(L.deletedRepeatIds, R.deletedRepeatIds);
  const deletedReminderIds = unionSorted(L.deletedReminderIds, R.deletedReminderIds);
  const forgottenTopics = unionSorted(L.forgottenTopics, R.forgottenTopics).slice(-120);
  const doNotLearnCategories = unionSorted(L.doNotLearnCategories, R.doNotLearnCategories);

  // Merge tombstoneLog with watermark-aware GC
  const mergedWatermarks = { ...(older.deviceAckWatermarks || {}), ...(newer.deviceAckWatermarks || {}) };
  let needsFullResync = Boolean(L.needsFullResync || R.needsFullResync);
  let tombstoneLog = [];
  if (Array.isArray(L.tombstoneLog) || Array.isArray(R.tombstoneLog)) {
    const logMap = new Map();
    for (const entry of [...(L.tombstoneLog || []), ...(R.tombstoneLog || [])]) {
      if (!entry || !entry.id) continue;
      const key = `${entry.entity || 'any'}:${entry.id}`;
      const prev = logMap.get(key);
      if (!prev || compareRecords(prev, entry, e => Number(e.ts || 0)) > 0) logMap.set(key, entry);
    }
    const gc = pruneTombstones(
      Array.from(logMap.values()).sort((a, b) => compareCodeUnits(`${a.entity}:${a.id}`, `${b.entity}:${b.id}`)),
      mergedWatermarks
    );
    tombstoneLog = gc.kept;
    if (gc.needsFullResync) needsFullResync = true;
  }

  const chatTomb = new Set(deletedChatIds);
  const memTomb = new Set(deletedMemoryIds);
  const goalTomb = new Set(deletedGoalIds);
  const apptTomb = new Set(deletedApptIds);
  const notebookTomb = new Set(deletedNotebookIds);
  const repeatTomb = new Set(deletedRepeatIds);
  const reminderTomb = new Set(deletedReminderIds);

  const conflictsMap = new Map();
  // Preserve prior conflicts symmetrically
  for (const prevC of [...(Array.isArray(L._conflicts) ? L._conflicts : []), ...(Array.isArray(R._conflicts) ? R._conflicts : [])]) {
    if (prevC && prevC.key) {
      const existing = conflictsMap.get(prevC.key);
      const variants = Array.from(new Set([...(existing?.variants || []), ...(Array.isArray(prevC.variants) ? prevC.variants : [])])).sort(compareCodeUnits);
      conflictsMap.set(prevC.key, { ...prevC, variants });
    }
  }

  // Merge days, goals & appointments per day with strictly symmetric tie-breaking (BD-04 / X04)
  const allDays = Array.from(new Set([...Object.keys(L.days || {}), ...Object.keys(R.days || {})])).sort(compareCodeUnits);
  const days = {};
  for (const k of allDays) {
    const dL = L.days?.[k];
    const dR = R.days?.[k];
    if (!dL && !dR) continue;
    const gMap = new Map();
    for (const g of [...(dL?.goals || []), ...(dR?.goals || [])]) {
      if (!g || !g.id || goalTomb.has(String(g.id))) continue;
      const gid = String(g.id);
      const prev = gMap.get(gid);
      if (!prev) {
        gMap.set(gid, g);
      } else {
        const tsPrev = Number(prev.updatedAt || prev.doneAt || prev.at || 0);
        const tsCur = Number(g.updatedAt || g.doneAt || g.at || 0);
        const revPrev = Number(prev.rev ?? prev.revision ?? 0);
        const revCur = Number(g.rev ?? g.revision ?? 0);
        if (tsPrev === tsCur && revPrev === revCur) {
          addConflict(conflictsMap, 'goal', gid, prev, g, tsCur, revCur, k);
        }
        if (compareRecords(prev, g, x => Number(x.updatedAt || x.doneAt || x.at || 0)) > 0) {
          gMap.set(gid, g);
        }
      }
    }
    const hadAppts = Array.isArray(dL?.appointments) || Array.isArray(dR?.appointments);
    const apptMap = new Map();
    for (const a of [...(dL?.appointments || []), ...(dR?.appointments || [])]) {
      if (!a || !a.id || apptTomb.has(String(a.id))) continue;
      const aid = String(a.id);
      const prev = apptMap.get(aid);
      if (!prev) {
        apptMap.set(aid, a);
      } else {
        const tsPrev = Number(prev.updatedAt || prev.createdAt || prev.at || 0);
        const tsCur = Number(a.updatedAt || a.createdAt || a.at || 0);
        const revPrev = Number(prev.rev ?? prev.revision ?? 0);
        const revCur = Number(a.rev ?? a.revision ?? 0);
        if (tsPrev === tsCur && revPrev === revCur) {
          addConflict(conflictsMap, 'appointment', aid, prev, a, tsCur, revCur, k);
        }
        if (compareRecords(prev, a, x => Number(x.updatedAt || x.createdAt || x.at || 0)) > 0) {
          apptMap.set(aid, a);
        }
      }
    }
    const revL = dL?.review;
    const revR = dR?.review;
    const review = revL && revR ? (compareRecords(revL, revR, x => Number(x?.at || 0)) > 0 ? revR : revL) : (revL || revR);
    const moodL = dL?.mood;
    const moodR = dR?.mood;
    const mood = moodL && moodR ? (compareRecords(moodL, moodR, x => Number(x?.at || 0)) > 0 ? moodR : moodL) : (moodL || moodR);
    const wtrL = dL?.weather;
    const wtrR = dR?.weather;
    const weather = wtrL && wtrR ? (compareRecords(wtrL, wtrR, x => Number(x?.fetchedAt || 0)) > 0 ? wtrR : wtrL) : (wtrL || wtrR);

    days[k] = {
      ...(older.days?.[k] || {}),
      ...(newer.days?.[k] || {}),
      goals: Array.from(gMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]),
      ...(hadAppts ? { appointments: Array.from(apptMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]) } : {}),
      ...(review ? { review } : {}),
      ...(mood ? { mood } : {}),
      ...(weather ? { weather } : {})
    };
  }

  // Merge AI chat excluding tombstones (redacted wins equal ts/rev, then symmetric canonical order)
  const chatMap = new Map();
  for (const msg of [...(L.aiChat || []), ...(R.aiChat || [])]) {
    if (!msg || !msg.id || chatTomb.has(String(msg.id))) continue;
    const mid = String(msg.id);
    const prev = chatMap.get(mid);
    if (!prev) {
      chatMap.set(mid, msg);
    } else {
      const mTs = Math.max(Number(msg.editedAt || 0), Number(msg.ts || 0));
      const pTs = Math.max(Number(prev.editedAt || 0), Number(prev.ts || 0));
      if (mTs > pTs) {
        chatMap.set(mid, msg);
      } else if (mTs === pTs) {
        if (msg.redacted && !prev.redacted) {
          chatMap.set(mid, msg);
        } else if (!msg.redacted && prev.redacted) {
          // keep redacted prev
        } else {
          const revPrev = Number(prev.rev ?? prev.revision ?? 0);
          const revCur = Number(msg.rev ?? msg.revision ?? 0);
          if (revPrev === revCur) addConflict(conflictsMap, 'aiChat', mid, prev, msg, mTs, revCur);
          if (compareRecords(prev, msg, x => Math.max(Number(x.editedAt || 0), Number(x.ts || 0))) > 0) {
            chatMap.set(mid, msg);
          }
        }
      }
    }
  }
  const aiChat = Array.from(chatMap.values())
    .sort((a, b) => (Number(a.ts || 0) - Number(b.ts || 0)) || compareCodeUnits(String(a.id), String(b.id)))
    .slice(-200);

  // Merge AI memories excluding tombstones
  const memMap = new Map();
  for (const mem of [...(L.aiMemories || []), ...(R.aiMemories || [])]) {
    if (!mem || !mem.id || memTomb.has(String(mem.id))) continue;
    const mid = String(mem.id);
    const prev = memMap.get(mid);
    if (!prev || compareRecords(prev, mem, x => Number(x.ts || 0)) > 0) memMap.set(mid, mem);
  }
  const aiMemories = Array.from(memMap.values())
    .sort((a, b) => (Number(a.ts || 0) - Number(b.ts || 0)) || compareCodeUnits(String(a.id), String(b.id)))
    .slice(-100);

  // Merge study notebooks by id symmetrically (excluding deletedNotebookIds, stripping dataBase64)
  const nbMap = new Map();
  for (const nb of [...(Array.isArray(L.studyNotebooks) ? L.studyNotebooks : []), ...(Array.isArray(R.studyNotebooks) ? R.studyNotebooks : [])]) {
    if (!nb || !nb.id || notebookTomb.has(String(nb.id))) continue;
    const nbid = String(nb.id);
    const prev = nbMap.get(nbid);
    if (!prev || compareRecords(prev, nb, x => Number(x.updatedAt || 0)) > 0) nbMap.set(nbid, nb);
  }
  const studyNotebooks = sanitizeStudyNotebooks(
    Array.from(nbMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1])
  );

  // Merge repeats by id symmetrically (excluding deletedRepeatIds / stopped repeats) (BD-12)
  const repMap = new Map();
  for (const rep of [...(older.repeats || []), ...(newer.repeats || [])]) {
    if (!rep || !rep.id || repeatTomb.has(String(rep.id))) continue;
    const rid = String(rep.id);
    const prev = repMap.get(rid);
    if (!prev || compareRecords(prev, rep, x => Number(x.updatedAt || x.effectiveFromTs || 0)) > 0) {
      repMap.set(rid, rep);
    }
  }
  const repeats = Array.from(repMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  // Merge badges keeping earliest date earned (sorted keys)
  const badges = {};
  const badgeKeys = Array.from(new Set([...Object.keys(L.badges || {}), ...Object.keys(R.badges || {})])).sort(compareCodeUnits);
  for (const bid of badgeKeys) {
    const dtL = L.badges?.[bid];
    const dtR = R.badges?.[bid];
    if (dtL && dtR) badges[bid] = dtL < dtR ? dtL : dtR;
    else badges[bid] = dtL || dtR;
  }

  // Merge wellness.symptomLogs cleanly by YYYY-MM-DD symmetrically
  const wL = L.wellness && typeof L.wellness === 'object' ? L.wellness : {};
  const wR = R.wellness && typeof R.wellness === 'object' ? R.wellness : {};
  const slL = wL.symptomLogs && typeof wL.symptomLogs === 'object' ? wL.symptomLogs : {};
  const slR = wR.symptomLogs && typeof wR.symptomLogs === 'object' ? wR.symptomLogs : {};
  const hadSymptomLogs = Boolean(wL.symptomLogs || wR.symptomLogs);
  const symptomLogs = {};
  for (const dk of Array.from(new Set([...Object.keys(slL), ...Object.keys(slR)])).sort(compareCodeUnits)) {
    const eL = slL[dk];
    const eR = slR[dk];
    if (!eL && !eR) continue;
    if (!eL) { symptomLogs[dk] = eR; continue; }
    if (!eR) { symptomLogs[dk] = eL; continue; }
    symptomLogs[dk] = compareRecords(eL, eR, x => Number(x.updatedAt || x.at || 0)) > 0 ? eR : eL;
  }
  const wellness = {
    ...(older.wellness || {}),
    ...(newer.wellness || {}),
    ...(hadSymptomLogs ? { symptomLogs } : {})
  };

  // Keep newer printable studio config symmetrically
  const pL = L.printable && typeof L.printable === 'object' ? L.printable : null;
  const pR = R.printable && typeof R.printable === 'object' ? R.printable : null;
  const printable = pL && pR
    ? (compareRecords(pL, pR, x => Number(x.updatedAt || 0)) > 0 ? pR : pL)
    : (pL || pR || null);

  // Earliest created date
  const created = [L.created, R.created].filter(Boolean).sort(compareCodeUnits)[0] || null;

  // Preserve voice/companion customization settings cleanly
  const settings = { ...(older.settings || {}), ...(newer.settings || {}) };
  if (settings.voiceGender !== undefined) {
    settings.voiceGender = settings.voiceGender === 'male' ? 'male' : 'female';
  }
  if (settings.companionGender !== undefined) {
    settings.companionGender = settings.companionGender === 'male' ? 'male' : 'female';
  }
  if (settings.voiceName !== undefined) {
    settings.voiceName = String(settings.voiceName || '').trim().slice(0, 80);
  }

  // Merge fieldMeta and _cleared flags
  const fieldMeta = mergeFieldMeta(L.fieldMeta, R.fieldMeta);
  const _cleared = {};

  // X02: Explicit clear semantics for `name` (empty string '' on newer state MUST NOT resurrect old name!)
  const hasNameNewer = Object.prototype.hasOwnProperty.call(newer, 'name') && newer.name !== undefined;
  const hasNameOlder = Object.prototype.hasOwnProperty.call(older, 'name') && older.name !== undefined;
  const mergedNameMetaTs = Number(fieldMeta.name?.ts || 0);
  const newerNameMetaTs = Number(newer.fieldMeta?.name?.ts || 0);
  const newerHasNewerNameMeta = Boolean(
    newer.fieldMeta?.name &&
    newer.fieldMeta.name.cleared !== true &&
    newerNameMetaTs > mergedNameMetaTs
  );
  let name;
  if (fieldMeta.name?.cleared === true && !newerHasNewerNameMeta) {
    name = '';
    _cleared.name = true;
  } else if (hasNameNewer) {
    name = String(newer.name);
    if (name === '') _cleared.name = true;
  } else if (hasNameOlder) {
    name = String(older.name);
  } else {
    name = '';
  }

  // X03: Explicit empty-list tombstone semantics for `reminders` (`reminders: []` MUST NOT resurrect old list!)
  const hasRemNewer = Array.isArray(newer.reminders);
  const hasRemOlder = Array.isArray(older.reminders);
  let reminders;
  if (fieldMeta.reminders?.cleared === true && (!hasRemNewer || newer.reminders.length === 0)) {
    reminders = [];
    _cleared.reminders = true;
  } else if (hasRemNewer && newer.reminders.length === 0) {
    reminders = [];
    _cleared.reminders = true;
  } else if (hasRemNewer && hasRemOlder) {
    const rMap = new Map();
    for (const r of [...older.reminders, ...newer.reminders]) {
      if (!r || !r.id || reminderTomb.has(String(r.id))) continue;
      const rid = String(r.id);
      const prev = rMap.get(rid);
      if (!prev || compareRecords(prev, r, x => Number(x.updatedAt || x.ts || 0)) > 0) rMap.set(rid, r);
    }
    reminders = Array.from(rMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);
  } else if (hasRemNewer) {
    reminders = newer.reminders.filter(r => r && !reminderTomb.has(String(r.id || '')));
  } else if (hasRemOlder) {
    reminders = older.reminders.filter(r => r && !reminderTomb.has(String(r.id || '')));
  } else {
    reminders = [];
  }

  // Merge habitRules, habitEvents, habitTombstones, restDays, lightDays, routines, and chatSessions symmetrically (P0 #8)
  const hasHabitRules = Array.isArray(L.habitRules) || Array.isArray(R.habitRules);
  const habitRuleMap = new Map();
  for (const hr of [...(Array.isArray(L.habitRules) ? L.habitRules : []), ...(Array.isArray(R.habitRules) ? R.habitRules : [])]) {
    if (!hr || !hr.id) continue;
    const hrid = String(hr.id);
    const prev = habitRuleMap.get(hrid);
    if (!prev || compareRecords(prev, hr, x => Number(x.updatedAt || 0)) > 0) habitRuleMap.set(hrid, hr);
  }
  const habitRules = Array.from(habitRuleMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasHabitEvents = Array.isArray(L.habitEvents) || Array.isArray(R.habitEvents);
  const habitEventMap = new Map();
  for (const he of [...(Array.isArray(L.habitEvents) ? L.habitEvents : []), ...(Array.isArray(R.habitEvents) ? R.habitEvents : [])]) {
    if (!he || (!he.id && !he.opId)) continue;
    const heid = String(he.id || he.opId);
    const prev = habitEventMap.get(heid);
    if (!prev || compareRecords(prev, he, x => Number(x.appliedAt || x.ts || 0)) > 0) habitEventMap.set(heid, he);
  }
  const habitEvents = Array.from(habitEventMap.values())
    .sort((a, b) => (Number(a.appliedAt || a.ts || 0) - Number(b.appliedAt || b.ts || 0)) || compareCodeUnits(String(a.id || a.opId), String(b.id || b.opId)));

  const hasHabitTombstones = Array.isArray(L.habitTombstones) || Array.isArray(R.habitTombstones);
  const habitTombMap = new Map();
  for (const htb of [...(Array.isArray(L.habitTombstones) ? L.habitTombstones : []), ...(Array.isArray(R.habitTombstones) ? R.habitTombstones : [])]) {
    if (!htb || !htb.id) continue;
    const htbid = String(htb.id);
    const prev = habitTombMap.get(htbid);
    if (!prev || compareRecords(prev, htb, x => Number(x.updatedAt || 0)) > 0) habitTombMap.set(htbid, htb);
  }
  const habitTombstones = Array.from(habitTombMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasRestDays = Array.isArray(L.restDays) || Array.isArray(R.restDays);
  const restDays = unionSorted(L.restDays, R.restDays);

  const hasLightDays = Array.isArray(L.lightDays) || Array.isArray(R.lightDays);
  const lightDays = unionSorted(L.lightDays, R.lightDays);

  const hasRoutines = Array.isArray(L.routines) || Array.isArray(R.routines);
  const routineMap = new Map();
  for (const rt of [...(Array.isArray(L.routines) ? L.routines : []), ...(Array.isArray(R.routines) ? R.routines : [])]) {
    if (!rt || !rt.id) continue;
    const rtid = String(rt.id);
    const prev = routineMap.get(rtid);
    if (!prev || compareRecords(prev, rt, x => Number(x.updatedAt || 0)) > 0) routineMap.set(rtid, rt);
  }
  const routines = Array.from(routineMap.entries()).sort((a, b) => compareCodeUnits(a[0], b[0])).map(e => e[1]);

  const hasChatSessions = Array.isArray(L.chatSessions) || Array.isArray(R.chatSessions);
  const sessMap = new Map();
  for (const cs of [...(Array.isArray(L.chatSessions) ? L.chatSessions : []), ...(Array.isArray(R.chatSessions) ? R.chatSessions : [])]) {
    if (!cs || !cs.id) continue;
    const csid = String(cs.id);
    const prev = sessMap.get(csid);
    if (!prev || compareRecords(prev, cs, x => Number(x.updatedAt || x.createdAt || 0)) > 0) sessMap.set(csid, cs);
  }
  const chatSessions = Array.from(sessMap.values())
    .sort((a, b) => (Number(a.createdAt || 0) - Number(b.createdAt || 0)) || compareCodeUnits(String(a.id), String(b.id)));

  const syncIdRaw = newer.syncId || older.syncId;
  const merged = {
    ...older,
    ...newer,
    v: 2,
    syncId: syncIdRaw ? normalizeSyncId(syncIdRaw) : generateSyncId(),
    updatedAt: Math.max(localTs, remoteTs),
    created,
    name,
    lang: newer.lang || older.lang || 'ar',
    profile: { ...(older.profile || {}), ...(newer.profile || {}) },
    settings,
    wellness,
    ...(printable ? { printable } : {}),
    reminders,
    days,
    repeats,
    ...(hasHabitRules ? { habitRules } : {}),
    ...(hasHabitEvents ? { habitEvents } : {}),
    ...(hasHabitTombstones ? { habitTombstones } : {}),
    ...(hasRestDays ? { restDays } : {}),
    ...(hasLightDays ? { lightDays } : {}),
    ...(hasRoutines ? { routines } : {}),
    ...(hasChatSessions ? { chatSessions } : {}),
    badges,
    aiChat,
    aiMemories,
    studyNotebooks,
    deletedChatIds,
    deletedMemoryIds,
    deletedGoalIds,
    deletedApptIds,
    deletedNotebookIds,
    deletedRepeatIds,
    deletedReminderIds,
    forgottenTopics,
    doNotLearnCategories,
    ...(Object.keys(fieldMeta).length ? { fieldMeta } : {}),
    ...(Object.keys(_cleared).length ? { _cleared } : {}),
    ...(Object.keys(mergedWatermarks).length ? { deviceAckWatermarks: mergedWatermarks } : {}),
    ...(tombstoneLog.length ? { tombstoneLog } : {}),
    ...(needsFullResync ? { needsFullResync: true } : {}),
    ...(conflictsMap.size ? { _conflicts: Array.from(conflictsMap.values()).sort((a, b) => compareCodeUnits(a.key, b.key)) } : {})
  };
  return merged;
}

