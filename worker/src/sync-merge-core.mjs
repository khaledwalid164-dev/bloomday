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

export function mergeArrayById(existingArr = [], incomingArr = [], conflicts = [], pathLabel = '', deletedIds = null) {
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
      map.set(key, mergeItemsSymmetric(map.get(key), item, conflicts, pathLabel, id));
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

  const deletedGoalSet = new Set(Array.isArray(merged.deletedGoalIds) ? merged.deletedGoalIds : []);
  const deletedApptSet = new Set(Array.isArray(merged.deletedApptIds) ? merged.deletedApptIds : []);
  const deletedChatSet = new Set(Array.isArray(merged.deletedChatIds) ? merged.deletedChatIds : []);
  const deletedMemorySet = new Set(Array.isArray(merged.deletedMemoryIds) ? merged.deletedMemoryIds : []);
  const deletedNotebookSet = new Set(Array.isArray(merged.deletedNotebookIds) ? merged.deletedNotebookIds : []);
  const deletedReminderSet = new Set(Array.isArray(merged.deletedReminderIds) ? merged.deletedReminderIds : []);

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
      dayMerged.goals = mergeArrayById(bd?.goals, id?.goals, conflicts, `days.${dk}.goals`, deletedGoalSet);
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
