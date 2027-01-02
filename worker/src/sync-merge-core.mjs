// BloomDay Worker sync-merge leaf helpers (Wave 37 extraction from worker/src/index.mjs).
// Zero circular imports.
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function canonicalizeValue(val, depth = 0) {
  if (val === null || typeof val !== 'object') return val;
  if (depth >= 12) return Array.isArray(val) ? [] : {};
  if (Array.isArray(val)) return val.map(v => canonicalizeValue(v, depth + 1));
  const out = {};
  for (const k of Object.keys(val).sort()) {
    if (UNSAFE_KEYS.has(k)) continue;
    out[k] = canonicalizeValue(val[k], depth + 1);
  }
  return out;
}

export async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(String(input || ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('');
}

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val) && !(val instanceof Date);
}

function canonicalKey(val) {
  return JSON.stringify(canonicalizeValue(val));
}

function mergePlainSymmetric(objA, objB, depth = 0) {
  if (!isPlainObject(objA) || !isPlainObject(objB) || depth >= 12) {
    return canonicalKey(objA) >= canonicalKey(objB) ? objA : objB;
  }
  const keys = [...new Set([...Object.keys(objA), ...Object.keys(objB)])].sort();
  const out = {};
  for (const k of keys) {
    if (UNSAFE_KEYS.has(k)) continue;
    const hasA = Object.prototype.hasOwnProperty.call(objA, k);
    const hasB = Object.prototype.hasOwnProperty.call(objB, k);
    if (!hasA) { out[k] = objB[k]; continue; }
    if (!hasB) { out[k] = objA[k]; continue; }
    const va = objA[k];
    const vb = objB[k];
    if (k === 'updatedAt' || k === 'editedAt' || k === 'ts') {
      const na = Number(va);
      const nb = Number(vb);
      if (Number.isFinite(na) && Number.isFinite(nb)) {
        out[k] = Math.max(na, nb);
        continue;
      }
    }
    if (k === 'created') {
      const candidates = [va, vb].filter(Boolean).map(String).sort();
      if (candidates.length) {
        out[k] = candidates[0];
        continue;
      }
    }
    if (k === 'done' || k === 'completed' || k === 'redacted') {
      out[k] = Boolean(va) || Boolean(vb);
      continue;
    }
    if (k === 'conflictVariants') {
      const mergedVariants = [
        ...(Array.isArray(va) ? va : []),
        ...(Array.isArray(vb) ? vb : [])
      ].map(String);
      out[k] = [...new Set(mergedVariants)].sort();
      continue;
    }
    if (isPlainObject(va) && isPlainObject(vb)) {
      if (typeof va.updatedAt === 'number' || typeof vb.updatedAt === 'number') {
        const ta = Number(va.updatedAt || 0);
        const tb = Number(vb.updatedAt || 0);
        if (ta !== tb) {
          out[k] = ta > tb ? va : vb;
          continue;
        }
      }
      out[k] = mergePlainSymmetric(va, vb, depth + 1);
      continue;
    }
    out[k] = canonicalKey(va) >= canonicalKey(vb) ? va : vb;
  }
  return out;
}

function mergeItemsSymmetric(itemA, itemB, conflicts = [], pathLabel = '', id = '') {
  const ca = canonicalKey(itemA);
  const cb = canonicalKey(itemB);
  const [first, second] = ca <= cb ? [itemA, itemB] : [itemB, itemA];
  const tsA = Math.max(Number(first?.editedAt || 0), Number(first?.updatedAt || 0), Number(first?.at || 0), Number(first?.ts || 0));
  const tsB = Math.max(Number(second?.editedAt || 0), Number(second?.updatedAt || 0), Number(second?.at || 0), Number(second?.ts || 0));

  let merged;
  if (tsA !== tsB) {
    const winner = tsA > tsB ? first : second;
    const loser = tsA > tsB ? second : first;
    merged = { ...loser, ...winner };
    if ('done' in first || 'done' in second) merged.done = Boolean(first?.done) || Boolean(second?.done);
    if ('completed' in first || 'completed' in second) merged.completed = Boolean(first?.completed) || Boolean(second?.completed);
    if ('redacted' in first || 'redacted' in second) merged.redacted = Boolean(first?.redacted) || Boolean(second?.redacted);
  } else {
    merged = mergePlainSymmetric(first, second);
  }

  const firstText = String(first?.t ?? first?.title ?? first?.text ?? '');
  const secondText = String(second?.t ?? second?.title ?? second?.text ?? '');
  if (firstText && secondText && firstText !== secondText) {
    conflicts.push({ entity: pathLabel, id, existing: first, incoming: second });
    const variants = [
      ...(Array.isArray(first?.conflictVariants) ? first.conflictVariants : [firstText]),
      ...(Array.isArray(second?.conflictVariants) ? second.conflictVariants : [secondText])
    ].map(String);
    merged.conflictVariants = [...new Set(variants)].sort();
  }
  return merged;
}

function itemTs(item) {
  return Math.max(Number(item?.editedAt || 0), Number(item?.updatedAt || 0), Number(item?.at || 0), Number(item?.ts || 0));
}

function mergeGoalPairCore(itemA, itemB, conflicts = [], pathLabel = '', id = '') {
  const ca = canonicalKey(itemA);
  const cb = canonicalKey(itemB);
  const [first, second] = ca <= cb ? [itemA, itemB] : [itemB, itemA];
  const hasDefTs = first?.defUpdatedAt != null || second?.defUpdatedAt != null;
  const defA = Number(first?.defUpdatedAt ?? itemTs(first));
  const defB = Number(second?.defUpdatedAt ?? itemTs(second));
  const defWin = defA !== defB ? (defA > defB ? first : second) : second;
  const defLose = defWin === first ? second : first;
  let merged = hasDefTs || defA !== defB
    ? { ...defLose, ...defWin }
    : mergePlainSymmetric(first, second);
  if (hasDefTs) {
    for (const dk of ['t', 'title', 'target', 'unit', 'cat', 'time', 'atTime', 'rep', 'rid', 'note', 'kind']) {
      if (defWin?.[dk] !== undefined) merged[dk] = defWin[dk];
      else if (defLose?.[dk] !== undefined) merged[dk] = defLose[dk];
    }
    merged.defUpdatedAt = Math.max(Number(first?.defUpdatedAt || 0), Number(second?.defUpdatedAt || 0));
  }
  const hasProgTs = first?.progressUpdatedAt != null || second?.progressUpdatedAt != null;
  if (hasProgTs) {
    const pA = Number(first?.progressUpdatedAt || 0), pB = Number(second?.progressUpdatedAt || 0);
    const pWin = pB > pA ? second : (pA > pB ? first : (Number(second?.count || 0) >= Number(first?.count || 0) ? second : first));
    if (pWin?.count !== undefined) merged.count = pWin.count;
    merged.progressUpdatedAt = Math.max(pA, pB);
    const targetNum = Number(merged.target);
    if (merged.kind !== 'check' && Number.isFinite(targetNum) && targetNum > 0 && typeof merged.count === 'number') {
      merged.done = merged.count >= targetNum || Boolean(first?.done && second?.done);
    } else if (first?.done !== undefined || second?.done !== undefined) {
      merged.done = pB > pA ? Boolean(second.done) : (pA > pB ? Boolean(first.done) : Boolean(first?.done || second?.done));
    }
  } else if (typeof first?.count === 'number' || typeof second?.count === 'number') {
    merged.count = Math.max(Number(first?.count || 0), Number(second?.count || 0));
    const targetNum = Number(merged.target);
    if (merged.kind !== 'check' && Number.isFinite(targetNum) && targetNum > 0) {
      merged.done = merged.count >= targetNum || Boolean(first?.done || second?.done);
    } else if ('done' in first || 'done' in second) {
      merged.done = Boolean(first?.done) || Boolean(second?.done);
    }
  } else if ('done' in first || 'done' in second) {
    merged.done = Boolean(first?.done) || Boolean(second?.done);
  }
  if (merged.done) {
    const ds = first?.done && second?.done ? (Number(first.doneAt || 0) >= Number(second.doneAt || 0) ? first : second) : (first?.done ? first : second);
    if (ds?.doneAt != null) merged.doneAt = ds.doneAt;
    if (ds?.doneH != null) merged.doneH = ds.doneH;
  } else if (merged.done === false && (first?.doneAt !== undefined || second?.doneAt !== undefined)) {
    merged.doneAt = null;
    if (first?.doneH !== undefined || second?.doneH !== undefined) merged.doneH = null;
  }
  if (first?.updatedAt !== undefined || second?.updatedAt !== undefined) {
    merged.updatedAt = Math.max(Number(first?.updatedAt || 0), Number(second?.updatedAt || 0));
  }
  const firstText = String(first?.t ?? first?.title ?? first?.text ?? '');
  const secondText = String(second?.t ?? second?.title ?? second?.text ?? '');
  if (firstText && secondText && firstText !== secondText) {
    conflicts.push({ entity: pathLabel, id, existing: first, incoming: second });
    const variants = [
      ...(Array.isArray(first?.conflictVariants) ? first.conflictVariants : [firstText]),
      ...(Array.isArray(second?.conflictVariants) ? second.conflictVariants : [secondText])
    ].map(String);
    merged.conflictVariants = [...new Set(variants)].sort();
  }
  return merged;
}

function mergeDayModeMeta(base, inc) {
  const mL = isPlainObject(base?.dayModeMeta) ? base.dayModeMeta : {};
  const mR = isPlainObject(inc?.dayModeMeta) ? inc.dayModeMeta : {};
  const out = {};
  for (const d of [...new Set([...Object.keys(mL), ...Object.keys(mR)])].sort()) {
    const a = isPlainObject(mL[d]) ? mL[d] : {}, b = isPlainObject(mR[d]) ? mR[d] : {};
    const entry = {};
    for (const [fk, tk] of [['rest', 'restTs'], ['light', 'lightTs']]) {
      const hasA = typeof a[fk] === 'boolean', hasB = typeof b[fk] === 'boolean';
      if (!hasA && !hasB) continue;
      if (hasA && !hasB) { entry[fk] = a[fk]; entry[tk] = Number(a[tk] || 0); }
      else if (!hasA && hasB) { entry[fk] = b[fk]; entry[tk] = Number(b[tk] || 0); }
      else {
        const ta = Number(a[tk] || 0), tb = Number(b[tk] || 0);
        entry[fk] = ta > tb ? a[fk] : (tb > ta ? b[fk] : (a[fk] && b[fk]));
        entry[tk] = Math.max(ta, tb);
      }
    }
    if (Object.keys(entry).length) out[d] = entry;
  }
  return out;
}

function mergeDayFlagList(base, inc, listKey, flagKey, removedKey, mergedMeta) {
  const hasAny = Array.isArray(base?.[listKey]) || Array.isArray(inc?.[listKey])
    || Array.isArray(base?.[removedKey]) || Array.isArray(inc?.[removedKey])
    || Object.values(mergedMeta).some(v => typeof v?.[flagKey] === 'boolean');
  if (!hasAny) return null;
  const removed = new Set([
    ...(Array.isArray(base?.[removedKey]) ? base[removedKey] : []),
    ...(Array.isArray(inc?.[removedKey]) ? inc[removedKey] : [])
  ].map(String));
  const dates = new Set([
    ...(Array.isArray(base?.[listKey]) ? base[listKey] : []),
    ...(Array.isArray(inc?.[listKey]) ? inc[listKey] : []),
    ...Object.keys(mergedMeta)
  ]);
  const out = [];
  for (const d of [...dates].filter(Boolean).map(String).sort()) {
    if (typeof mergedMeta[d]?.[flagKey] === 'boolean') { if (mergedMeta[d][flagKey]) out.push(d); continue; }
    if (removed.has(d)) continue;
    out.push(d);
  }
  return out;
}

function collectAllGoalsById(st) {
  const out = new Map();
  if (!isPlainObject(st)) return out;
  const add = (g) => { if (isPlainObject(g) && g.id != null) out.set(String(g.id), g); };
  if (Array.isArray(st.goals)) for (const g of st.goals) add(g);
  if (isPlainObject(st.days)) for (const d of Object.values(st.days)) if (Array.isArray(d?.goals)) for (const g of d.goals) add(g);
  return out;
}

function collectCancelledRepeatIds(base, inc) {
  const gL = collectAllGoalsById(base), gR = collectAllGoalsById(inc);
  const cancelled = new Map();
  for (const [gid, a] of gL) {
    const b = gR.get(gid); if (!b) continue;
    const ta = itemTs(a), tb = itemTs(b);
    if (a.rep === false && b.rep === true && b.rid && ta > tb) cancelled.set(String(b.rid), Math.max(cancelled.get(String(b.rid)) || 0, ta));
    else if (b.rep === false && a.rep === true && a.rid && tb > ta) cancelled.set(String(a.rid), Math.max(cancelled.get(String(a.rid)) || 0, tb));
  }
  if (!cancelled.size) return [];
  const repById = new Map();
  for (const r of [...(Array.isArray(base?.repeats) ? base.repeats : []), ...(Array.isArray(inc?.repeats) ? inc.repeats : [])]) {
    if (isPlainObject(r) && r.id != null) repById.set(String(r.id), Math.max(repById.get(String(r.id)) || 0, itemTs(r)));
  }
  const allGoals = [...gL.values(), ...gR.values()];
  const out = [];
  for (const [rid, cTs] of cancelled) {
    if ((repById.get(rid) || 0) > cTs) continue;
    if (allGoals.some(g => g.rep === true && String(g.rid || '') === rid && itemTs(g) >= cTs)) continue;
    out.push(rid);
  }
  return out;
}

export function mergeArrayById(existingArr = [], incomingArr = [], conflicts = [], pathLabel = '', deletedIds = null, pairMerger = mergeItemsSymmetric) {
  const deletedSet = deletedIds instanceof Set
    ? deletedIds
    : (Array.isArray(deletedIds) ? new Set(deletedIds.map(String)) : null);
  const map = new Map();
  const push = (item) => {
    if (item == null) return;
    if (typeof item !== 'object') {
      const k = `prim:${String(item)}`;
      if (!map.has(k)) map.set(k, item);
      return;
    }
    const id = item.id != null ? String(item.id) : null;
    if (!id) {
      const k = `obj:${canonicalKey(item)}`;
      if (!map.has(k)) map.set(k, item);
      return;
    }
    if (deletedSet && deletedSet.has(id)) return;
    const key = `id:${id}`;
    if (!map.has(key)) {
      map.set(key, item);
    } else {
      map.set(key, pairMerger(map.get(key), item, conflicts, pathLabel, id));
    }
  };
  for (const x of (Array.isArray(existingArr) ? existingArr : [])) push(x);
  for (const x of (Array.isArray(incomingArr) ? incomingArr : [])) push(x);
  return [...map.keys()].sort().map(k => map.get(k));
}

const SYNC_TOMBSTONE_FIELDS = [
  'deletedGoalIds',
  'deletedChatIds',
  'deletedMemoryIds',
  'deletedApptIds',
  'deletedNotebookIds',
  'deletedReminderIds',
  'deletedRepeatIds',
  'removedRestDays',
  'removedLightDays',
  'forgottenTopics'
];

export function mergeStatesNonDestructive(existingState, incomingState) {
  const base = existingState && typeof existingState === 'object' ? stripUnsafeKeys(existingState) : {};
  const inc = incomingState && typeof incomingState === 'object' ? stripUnsafeKeys(incomingState) : {};
  const conflicts = [];
  const merged = mergePlainSymmetric(base, inc);

  for (const setField of SYNC_TOMBSTONE_FIELDS) {
    if (Array.isArray(base[setField]) || Array.isArray(inc[setField])) {
      merged[setField] = [...new Set([
        ...(Array.isArray(base[setField]) ? base[setField] : []),
        ...(Array.isArray(inc[setField]) ? inc[setField] : [])
      ].map(String))].sort();
    }
  }
  const cancelledReps = collectCancelledRepeatIds(base, inc);
  if (cancelledReps.length) {
    merged.deletedRepeatIds = [...new Set([...(Array.isArray(merged.deletedRepeatIds) ? merged.deletedRepeatIds : []), ...cancelledReps])].sort();
  }

  const deletedGoalSet = new Set(Array.isArray(merged.deletedGoalIds) ? merged.deletedGoalIds : []);
  const deletedApptSet = new Set(Array.isArray(merged.deletedApptIds) ? merged.deletedApptIds : []);
  const deletedChatSet = new Set(Array.isArray(merged.deletedChatIds) ? merged.deletedChatIds : []);
  const deletedMemorySet = new Set(Array.isArray(merged.deletedMemoryIds) ? merged.deletedMemoryIds : []);
  const deletedNotebookSet = new Set(Array.isArray(merged.deletedNotebookIds) ? merged.deletedNotebookIds : []);
  const deletedReminderSet = new Set(Array.isArray(merged.deletedReminderIds) ? merged.deletedReminderIds : []);
  const deletedRepeatSet = new Set(Array.isArray(merged.deletedRepeatIds) ? merged.deletedRepeatIds : []);

  const dayModeMeta = mergeDayModeMeta(base, inc);
  if (Object.keys(dayModeMeta).length) merged.dayModeMeta = dayModeMeta;
  const mergedRest = mergeDayFlagList(base, inc, 'restDays', 'rest', 'removedRestDays', dayModeMeta);
  const mergedLight = mergeDayFlagList(base, inc, 'lightDays', 'light', 'removedLightDays', dayModeMeta);
  if (mergedRest) merged.restDays = mergedRest;
  if (mergedLight) merged.lightDays = mergedLight;
  if (Array.isArray(merged.removedRestDays)) merged.removedRestDays = merged.removedRestDays.filter(d => dayModeMeta[d]?.rest !== true);
  if (Array.isArray(merged.removedLightDays)) merged.removedLightDays = merged.removedLightDays.filter(d => dayModeMeta[d]?.light !== true);

  const baseDays = base.days && typeof base.days === 'object' ? base.days : {};
  const incDays = inc.days && typeof inc.days === 'object' ? inc.days : {};
  const allDayKeys = [...new Set([...Object.keys(baseDays), ...Object.keys(incDays)])].sort();
  if (allDayKeys.length > 0) {
    const daysOut = {};
    for (const dk of allDayKeys) {
      const bd = isPlainObject(baseDays[dk]) ? baseDays[dk] : null;
      const id = isPlainObject(incDays[dk]) ? incDays[dk] : null;
      if (!bd && !id) continue;
      const dayMerged = bd && id ? mergePlainSymmetric(bd, id) : { ...(bd || id) };
      dayMerged.goals = mergeArrayById(bd?.goals, id?.goals, conflicts, `days.${dk}.goals`, deletedGoalSet, mergeGoalPairCore);
      if (Array.isArray(bd?.appointments) || Array.isArray(id?.appointments)) {
        dayMerged.appointments = mergeArrayById(bd?.appointments, id?.appointments, conflicts, `days.${dk}.appointments`, deletedApptSet);
      }
      daysOut[dk] = dayMerged;
    }
    merged.days = daysOut;
  }

  const arrayFieldTombstones = {
    aiMemories: deletedMemorySet,
    aiChat: deletedChatSet,
    reminders: deletedReminderSet,
    repeats: deletedRepeatSet,
    studyNotebooks: deletedNotebookSet,
    notebooks: deletedNotebookSet
  };
  for (const [arrField, tombSet] of Object.entries(arrayFieldTombstones)) {
    if (Array.isArray(base[arrField]) || Array.isArray(inc[arrField])) {
      merged[arrField] = mergeArrayById(base[arrField], inc[arrField], conflicts, arrField, tombSet);
    }
  }
  return { merged, conflicts };
}

export function stripUnsafeKeys(val, depth = 0) {
  if (val === null || typeof val !== 'object') return val;
  if (depth >= 12) return Array.isArray(val) ? [] : {};
  if (Array.isArray(val)) return val.map(item => stripUnsafeKeys(item, depth + 1));
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val.toISOString() : null;
  const out = {};
  for (const key of Object.keys(val)) {
    if (UNSAFE_KEYS.has(key)) continue;
    out[key] = stripUnsafeKeys(val[key], depth + 1);
  }
  return out;
}
