// BloomDay Wave 38 — Sync, Vault & Delete-Receipt routes extracted from worker/src/index.mjs.
// Optimizes D1 reads/writes via batched initial/dedup queries, complete-revision-boundary pruning,
// and no-op secondary sync diff guards. Strictly zero circular imports.

import { verifyBackupEnvelope } from '../../public/js/vault-crypto.js';
import { hashSyncId, isValidSyncIdFormat } from './classifier.mjs';
import { mergeUnderstandingProfile } from './ai-engine.mjs';
import { parseStrictNumber } from './provider-registry.mjs';
import { ensureExtendedSchema } from './cf-quota-shield.mjs';
import {
  handleVaultChunkPush,
  handleVaultChunkCommit,
  readVaultEnvelope,
  cleanupReplacedChunkPointer,
  purgeVaultChunksForUser,
} from './vault-chunks.mjs';
import { syncRemindersQueueForUser } from './push-scheduler.mjs';
import {
  canonicalizeValue,
  sha256Hex,
  mergeStatesNonDestructive,
  stripUnsafeKeys,
} from './sync-merge-core.mjs';
import {
  MAX_REMINDERS,
  ALLOWED_TELEMETRY_SECTIONS,
  ALLOWED_HEARTBEAT_FIELDS,
  corsHeaders,
  apiSecurityHeaders,
  json,
  safeEqual,
  parseJsonSafe,
  understandingDiffers,
  upsertUnderstanding,
  telemetryFields,
  readSyncIdFromRequest,
  readOwnershipProofFromRequest,
  verifyOrBindOwnership,
} from './push-admin-routes.mjs';
export { verifyOrBindOwnership };

export class SyncStorageError extends Error {
  constructor(message = 'Sync storage unavailable', cause = null) {
    super(message);
    this.name = 'SyncStorageError';
    this.status = 503;
    this.cause = cause;
  }
}

const MAX_SYNC_BYTES = 512 * 1024;
const MAX_VAULT_BYTES = 1_572_864;
const MAX_OPS_BATCH_BYTES = 64 * 1024;
const MAX_OPS_PER_BATCH = 50;
const UNSAFE_OP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isUnsafeOpKey = k => UNSAFE_OP_KEYS.has(String(k || '').trim());

function didStateCasFail(res) {
  if (!res || typeof res !== 'object') return false;
  if (res.meta && typeof res.meta.changes === 'number') return res.meta.changes === 0;
  if (typeof res.changes === 'number') return res.changes === 0;
  return false;
}

export async function getRevocationRecord(db, hash) {
  try {
    return await db.prepare('SELECT revocation_epoch, deleted_at, receipt_id FROM sync_revocations WHERE sync_id_hash = ?').bind(hash).first();
  } catch (err) {
    throw new SyncStorageError('Revocation check failed', err);
  }
}

export async function getChangesSince(db, hash, sinceRev) {
  try {
    const res = await db.prepare(
      'SELECT revision, op_id, kind, body_json, created_at FROM sync_changes WHERE sync_id_hash = ? AND revision > ? ORDER BY revision ASC LIMIT 100',
    ).bind(hash, Math.max(0, Number(sinceRev) || 0)).all();
    return (res?.results || []).map(r => ({
      revision: Number(r.revision || 0),
      opId: r.op_id || '',
      kind: r.kind || 'state',
      body: parseJsonSafe(r.body_json, null),
      createdAt: Number(r.created_at || 0),
    }));
  } catch (err) {
    throw new SyncStorageError('Change log query failed', err);
  }
}

export async function readBoundedText(request, maxBytes) {
  if (request.body && typeof request.body.getReader === 'function') {
    const reader = request.body.getReader();
    const chunks = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        total += value.byteLength;
        if (total > maxBytes) {
          try { await reader.cancel(); } catch { /* ignore */ }
          return { tooLarge: true, bytes: total, text: '' };
        }
        chunks.push(value);
      }
    } catch {
      return { badBody: true, bytes: total, text: '' };
    }
    const merged = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) { merged.set(c, off); off += c.byteLength; }
    return { tooLarge: false, bytes: total, text: new TextDecoder().decode(merged) };
  }
  try {
    const raw = await request.text();
    const bytes = new TextEncoder().encode(raw).byteLength;
    if (bytes > maxBytes) return { tooLarge: true, bytes, text: '' };
    return { tooLarge: false, bytes, text: raw };
  } catch {
    return { badBody: true, bytes: 0, text: '' };
  }
}

function stripDisallowedSensitiveFields(stateObj, bodyConsent) {
  if (!stateObj || typeof stateObj !== 'object') return stateObj;
  const hasConsentObj = (bodyConsent && typeof bodyConsent === 'object') || (stateObj.consent && typeof stateObj.consent === 'object');
  const allowed = (bodyConsent?.sensitiveSync === true || stateObj.consent?.sensitiveSync === true) && stateObj.wellness?.cycleEnabled === true;
  if (!hasConsentObj || allowed) return stateObj;
  const next = { ...stateObj };
  delete next.wellness;
  if (next.printable && typeof next.printable === 'object' && 'includeCycle' in next.printable) {
    const { includeCycle: _dropCycle, ...restPrintable } = next.printable;
    next.printable = restPrintable;
  }
  return next;
}

function stripNotebookBinaries(rawStateForDb) {
  if (!Array.isArray(rawStateForDb.studyNotebooks)) return rawStateForDb;
  return {
    ...rawStateForDb,
    studyNotebooks: rawStateForDb.studyNotebooks.map(nb => {
      if (!nb || typeof nb !== 'object') return nb;
      const nextSources = Array.isArray(nb.sources)
        ? nb.sources.map(src => {
          if (!src || typeof src !== 'object') return src;
          const { dataBase64: _dropB64, ...restSrc } = src;
          return restSrc;
        })
        : nb.sources;
      return { ...nb, ...(nextSources ? { sources: nextSources } : {}) };
    }),
  };
}

async function readPushPreconditionState(db, hash, payloadSha256) {
  if (typeof db.batch === 'function') {
    try {
      const [revRes, exRes, dupRes] = await db.batch([
        db.prepare('SELECT revocation_epoch, deleted_at, receipt_id FROM sync_revocations WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT revision, updated_at, response_json FROM sync_payload_hashes WHERE sync_id_hash = ? AND payload_sha256 = ?').bind(hash, payloadSha256),
      ]);
      return {
        revoked: revRes?.results?.[0] ?? null,
        existing: exRes?.results?.[0] ?? null,
        dupRow: dupRes?.results?.[0] ?? null,
      };
    } catch (err) {
      throw new SyncStorageError('Push precondition check failed', err);
    }
  }
  const revoked = await getRevocationRecord(db, hash);
  const existing = await db.prepare('SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
  const dupRow = await db.prepare(
    'SELECT revision, updated_at, response_json FROM sync_payload_hashes WHERE sync_id_hash = ? AND payload_sha256 = ?',
  ).bind(hash, payloadSha256).first();
  return { revoked, existing, dupRow };
}

async function syncSecondaryPushState(db, hash, finalState, { tz, lang, cityDisplay, nowMs }) {
  const curU = await db.prepare('SELECT * FROM user_understanding WHERE sync_id_hash = ?').bind(hash).first();
  const mergedU = mergeUnderstandingProfile(curU, { state: finalState });
  if (understandingDiffers(curU, mergedU)) {
    await upsertUnderstanding(db, hash, mergedU);
  }

  const hasReminders = Array.isArray(finalState.reminders);
  const ps = finalState.pushSettings && typeof finalState.pushSettings === 'object' ? finalState.pushSettings : null;
  if (!hasReminders && !ps) return;

  const proVal = ps ? (ps.proactiveEnabled === false ? 0 : 1) : null;
  const qs = ps ? String(ps.quietStart || '23:00').slice(0, 5) : null;
  const qe = ps ? String(ps.quietEnd || '07:30').slice(0, 5) : null;
  const remJson = hasReminders ? JSON.stringify(finalState.reminders) : null;

  const subRes = await db.prepare(
    'SELECT id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end FROM push_subscriptions WHERE sync_id_hash = ?',
  ).bind(hash).all();
  const subs = subRes?.results || [];
  if (!subs.length) return;

  const unchanged = subs.every(row => {
    if (String(row.tz || '') !== tz) return false;
    if (String(row.lang || '') !== lang) return false;
    if (String(row.city || '') !== cityDisplay) return false;
    if (hasReminders && String(row.reminders_json || '') !== remJson) return false;
    if (ps) {
      if (Number(row.proactive_enabled ?? 1) !== proVal) return false;
      if (String(row.quiet_start || '') !== qs) return false;
      if (String(row.quiet_end || '') !== qe) return false;
    }
    return true;
  });
  if (unchanged) return;

  if (ps && hasReminders) {
    await db.prepare(
      `UPDATE push_subscriptions
       SET tz = ?, lang = ?, city = ?, reminders_json = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE sync_id_hash = ?`,
    ).bind(tz, lang, cityDisplay, remJson, proVal, qs, qe, nowMs, hash).run();
    await syncRemindersQueueForUser(db, hash, finalState.reminders, nowMs);
  } else if (ps) {
    await db.prepare(
      `UPDATE push_subscriptions
       SET tz = ?, lang = ?, city = ?, proactive_enabled = ?, quiet_start = ?, quiet_end = ?, updated_at = ?
       WHERE sync_id_hash = ?`,
    ).bind(tz, lang, cityDisplay, proVal, qs, qe, nowMs, hash).run();
  } else if (hasReminders) {
    await db.prepare(
      `UPDATE push_subscriptions
       SET tz = ?, lang = ?, city = ?, reminders_json = ?, updated_at = ?
       WHERE sync_id_hash = ?`,
    ).bind(tz, lang, cityDisplay, remJson, nowMs, hash).run();
    await syncRemindersQueueForUser(db, hash, finalState.reminders, nowMs);
  }
}

export async function handleSyncPush(request, env) {
  await ensureExtendedSchema(env.DB);
  const bodyRead = await readBoundedText(request, MAX_SYNC_BYTES);
  if (bodyRead.badBody) return json({ ok: false, error: 'Bad body' }, 400);
  if (bodyRead.tooLarge) {
    return json({ ok: false, error: 'Payload too large (max 512 KB)', maxBatchBytes: MAX_SYNC_BYTES, suggestedChunkOps: 25 }, 413);
  }
  let body;
  try { body = JSON.parse(bodyRead.text); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = readSyncIdFromRequest(request, body?.syncId);
  const state = body?.state;
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  if (!state || typeof state !== 'object') return json({ ok: false, error: 'State object required' }, 400);
  if (Array.isArray(state.reminders) && state.reminders.length > MAX_REMINDERS) {
    return json({ ok: false, error: `Reminders exceed limit (${MAX_REMINDERS})`, maxReminders: MAX_REMINDERS, received: state.reminders.length }, 400);
  }

  const incomingUpdatedAt = Number(state.updatedAt || Date.now());
  const batchId = String(body?.batchId || crypto.randomUUID()).slice(0, 80);
  const opId = String(body?.opId || `push:${batchId}`).slice(0, 120);
  const hasExpectedRev = body?.expectedRevision !== undefined && body?.expectedRevision !== null;
  const expectedRevision = hasExpectedRev ? Number(body.expectedRevision) : undefined;
  if (hasExpectedRev && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
    return json({ ok: false, error: 'expectedRevision must be a non-negative integer' }, 400);
  }

  const hash = await hashSyncId(syncId);
  const { syncId: _omitSyncId, ...rawStateForDb } = state;
  const stateForDb = stripUnsafeKeys(stripNotebookBinaries(stripDisallowedSensitiveFields(rawStateForDb, body?.consent)));
  const payloadSha256 = await sha256Hex(JSON.stringify(canonicalizeValue(stateForDb)));

  let preconditions;
  try {
    preconditions = await readPushPreconditionState(env.DB, hash, payloadSha256);
  } catch (err) {
    if (err instanceof SyncStorageError || err?.status === 503) {
      return json({ ok: false, error: 'Service temporarily unavailable' }, 503);
    }
    throw err;
  }
  const { revoked, existing, dupRow } = preconditions;
  if (revoked) {
    return json({ ok: false, error: 'Profile permanently deleted', revoked: true, revocationEpoch: Number(revoked.revocation_epoch || 1) }, 410);
  }

  const ownershipProof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const ownCheck = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: false, rawSyncId: syncId });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);

  const currentRev = existing ? Number(existing.revision || 1) : 0;
  if (dupRow && Number(dupRow.revision || 0) === currentRev && (!hasExpectedRev || expectedRevision === currentRev)) {
    const rev = Number(dupRow.revision || 1);
    return json({
      ok: true, deduplicated: true, batchId, appliedOpIds: [opId],
      revision: rev, serverRevision: rev, syncState: 'synced',
      updatedAt: Number(dupRow.updated_at || incomingUpdatedAt),
    });
  }

  if (hasExpectedRev && expectedRevision !== currentRev) {
    let changesSince;
    try {
      changesSince = await getChangesSince(env.DB, hash, expectedRevision);
    } catch (err) {
      if (err instanceof SyncStorageError || err?.status === 503) {
        return json({ ok: false, error: 'Service temporarily unavailable' }, 503);
      }
      throw err;
    }
    const serverUpdatedAt = existing ? Number(existing.updated_at || 0) : null;
    return json({
      ok: false, conflict: true, error: 'Revision conflict', expectedRevision, serverRevision: currentRev, serverUpdatedAt,
      conflicts: [{ reason: 'expected_revision_mismatch', expectedRevision, serverRevision: currentRev }],
      changesSince,
    }, 409);
  }

  if (existing && !hasExpectedRev && incomingUpdatedAt < Number(existing.updated_at || 0)) {
    return json({
      ok: true, ignored: true, revision: currentRev, serverRevision: currentRev,
      syncState: 'stale_ignored', updatedAt: Number(existing.updated_at),
    });
  }

  if (!ownCheck.owned && ownershipProof) {
    const bindRes = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: true, rawSyncId: syncId });
    if (!bindRes.ok) return json({ ok: false, error: bindRes.error }, bindRes.status);
  }

  let finalState = stateForDb;
  let merged = false;
  let conflicts = [];
  if (existing && incomingUpdatedAt === Number(existing.updated_at || 0)) {
    const existingState = parseJsonSafe(existing.payload_json, {});
    const mergedRes = mergeStatesNonDestructive(existingState, stateForDb);
    finalState = mergedRes.merged;
    conflicts = mergedRes.conflicts;
    merged = true;
  }

  const payloadJson = JSON.stringify(finalState);
  const payloadLen = payloadJson.length;
  const payloadHead = payloadJson.slice(0, 64);
  const lang = String(finalState.lang || 'ar').slice(0, 8);
  const countryCode = String(finalState.profile?.countryCode || '').slice(0, 8);
  const city = String(finalState.profile?.city || '').slice(0, 80);
  const cityDisplay = String(finalState.profile?.cityDisplay || finalState.profile?.city || '').slice(0, 80);
  const tz = String(finalState.profile?.tz || 'UTC').slice(0, 60);

  const nextRev = existing ? currentRev + 1 : 1;
  const nowMs = Date.now();
  const ack = {
    ok: true, batchId, appliedOpIds: [opId], revision: nextRev, serverRevision: nextRev,
    syncState: 'synced', updatedAt: incomingUpdatedAt,
    ...(merged ? { merged: true, conflictsCount: conflicts.length } : {}),
  };

  const writeStmts = [
    existing
      ? env.DB.prepare(
        `UPDATE user_states
         SET revision = ?, updated_at = ?, payload_json = ?, lang = ?, country_code = ?, city = ?
         WHERE sync_id_hash = ? AND revision = ?`,
      ).bind(nextRev, incomingUpdatedAt, payloadJson, lang, countryCode, city, hash, currentRev)
      : env.DB.prepare(
        `INSERT OR IGNORE INTO user_states (sync_id_hash, revision, updated_at, payload_json, lang, country_code, city)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(hash, nextRev, incomingUpdatedAt, payloadJson, lang, countryCode, city),
    env.DB.prepare(
      `INSERT OR REPLACE INTO sync_payload_hashes (sync_id_hash, payload_sha256, revision, updated_at, response_json)
       SELECT ?, ?, ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM user_states WHERE sync_id_hash = ? AND revision = ? AND updated_at = ? AND length(payload_json) = ? AND substr(payload_json, 1, 64) = ?)
         AND NOT EXISTS (SELECT 1 FROM sync_payload_hashes WHERE sync_id_hash = ? AND revision = ? AND payload_sha256 <> ?)`,
    ).bind(hash, payloadSha256, nextRev, incomingUpdatedAt, JSON.stringify(ack), hash, nextRev, incomingUpdatedAt, payloadLen, payloadHead, hash, nextRev, payloadSha256),
    env.DB.prepare(
      `INSERT OR IGNORE INTO sync_changes (sync_id_hash, revision, op_id, kind, body_json, created_at)
       SELECT ?, ?, ?, 'state', ?, ?
       WHERE EXISTS (SELECT 1 FROM sync_payload_hashes WHERE sync_id_hash = ? AND revision = ? AND payload_sha256 = ?)`,
    ).bind(hash, nextRev, opId, payloadJson, nowMs, hash, nextRev, payloadSha256),
  ];
  // Complete-revision-boundary pruning: never truncate partial multi-op revisions.
  if (nextRev > 20) {
    writeStmts.push(
      env.DB.prepare(
        `DELETE FROM sync_changes
         WHERE sync_id_hash = ? AND revision <= ?
           AND EXISTS (SELECT 1 FROM sync_payload_hashes WHERE sync_id_hash = ? AND revision = ? AND payload_sha256 = ?)`,
      ).bind(hash, nextRev - 20, hash, nextRev, payloadSha256),
    );
  }
  if (nextRev > 5) {
    writeStmts.push(
      env.DB.prepare(
        `DELETE FROM sync_payload_hashes
         WHERE sync_id_hash = ? AND revision <= ?
           AND EXISTS (SELECT 1 FROM sync_payload_hashes WHERE sync_id_hash = ? AND revision = ? AND payload_sha256 = ?)`,
      ).bind(hash, nextRev - 5, hash, nextRev, payloadSha256),
    );
  }
  let firstWriteRes = null;
  if (typeof env.DB.batch === 'function') {
    const batchRes = await env.DB.batch(writeStmts);
    firstWriteRes = Array.isArray(batchRes) ? batchRes[0] : null;
  } else {
    firstWriteRes = await writeStmts[0].run();
    if (!didStateCasFail(firstWriteRes)) {
      for (let i = 1; i < writeStmts.length; i++) await writeStmts[i].run();
    }
  }
  if (didStateCasFail(firstWriteRes)) {
    const latest = await env.DB.prepare('SELECT revision, updated_at FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
    const latestRev = Number(latest?.revision || currentRev);
    const baseExp = hasExpectedRev ? expectedRevision : currentRev;
    return json({
      ok: false, conflict: true, error: 'Revision conflict', expectedRevision: baseExp,
      serverRevision: latestRev, serverUpdatedAt: latest ? Number(latest.updated_at || 0) : null,
      conflicts: [{ reason: 'concurrent_revision_conflict', expectedRevision: baseExp, serverRevision: latestRev }],
      changesSince: await getChangesSince(env.DB, hash, baseExp),
    }, 409);
  }

  try {
    await syncSecondaryPushState(env.DB, hash, finalState, { tz, lang, cityDisplay, nowMs });
  } catch { /* non-fatal secondary sync */ }

  return json(ack);
}

export function applySingleOpToState(state, op) {
  const entity = String(op.entity || '').trim().toLowerCase();
  const entityId = String(op.entityId || '').trim();
  const operation = String(op.operation || '').trim().toLowerCase();
  if (!entity || !entityId || isUnsafeOpKey(entity) || isUnsafeOpKey(entityId) || isUnsafeOpKey(op.dayKey)) return;
  const val = stripUnsafeKeys(op.value);

  if (entity === 'day_goal' && op.dayKey) {
    state.days = state.days && typeof state.days === 'object' ? state.days : {};
    const day = state.days[op.dayKey] && typeof state.days[op.dayKey] === 'object'
      ? state.days[op.dayKey]
      : { goals: [] };
    const goals = Array.isArray(day.goals) ? [...day.goals] : [];
    const idx = goals.findIndex(g => String(g?.id || '') === entityId);
    if (operation === 'delete') {
      if (idx >= 0) goals.splice(idx, 1);
      state.deletedGoalIds = [...new Set([...(Array.isArray(state.deletedGoalIds) ? state.deletedGoalIds : []), entityId])];
    } else if (operation === 'increment') {
      const delta = Number(op.delta ?? val?.delta ?? 1);
      if (idx >= 0) {
        const cur = Number(goals[idx].progress ?? goals[idx].doneCount ?? 0);
        goals[idx] = { ...goals[idx], progress: Math.max(0, cur + (Number.isFinite(delta) ? delta : 0)) };
      }
    } else {
      const next = { ...(idx >= 0 ? goals[idx] : {}), ...(val && typeof val === 'object' ? val : {}), id: entityId };
      if (idx >= 0) goals[idx] = next;
      else goals.push(next);
    }
    state.days[op.dayKey] = { ...day, goals };
    return;
  }

  if (entity === 'reminder') {
    const list = Array.isArray(state.reminders) ? [...state.reminders] : [];
    const idx = list.findIndex(r => String(r?.id || '') === entityId);
    if (operation === 'delete') {
      if (idx >= 0) list.splice(idx, 1);
      state.deletedReminderIds = [...new Set([...(Array.isArray(state.deletedReminderIds) ? state.deletedReminderIds : []), entityId])];
    } else {
      const next = { ...(idx >= 0 ? list[idx] : {}), ...(val && typeof val === 'object' ? val : {}), id: entityId };
      if (idx >= 0) list[idx] = next;
      else list.push(next);
    }
    state.reminders = list;
    return;
  }

  if (entity === 'setting') {
    state.settings = state.settings && typeof state.settings === 'object' ? state.settings : {};
    if (operation === 'delete') delete state.settings[entityId];
    else state.settings[entityId] = val;
    return;
  }

  if (entity === 'day') {
    state.days = state.days && typeof state.days === 'object' ? state.days : {};
    if (operation === 'delete') delete state.days[entityId];
    else state.days[entityId] = val && typeof val === 'object' ? val : {};
    return;
  }

  if (!state.opRecords || typeof state.opRecords !== 'object') state.opRecords = Object.create(null);
  if (!Object.hasOwn(state.opRecords, entity) || !state.opRecords[entity] || typeof state.opRecords[entity] !== 'object') {
    state.opRecords[entity] = Object.create(null);
  }
  if (operation === 'delete') delete state.opRecords[entity][entityId];
  else if (operation === 'increment') {
    const cur = Number(state.opRecords[entity][entityId] || 0);
    const delta = Number(op.delta ?? val ?? 1);
    state.opRecords[entity][entityId] = cur + (Number.isFinite(delta) ? delta : 0);
  } else {
    state.opRecords[entity][entityId] = val;
  }
}

async function fetchExistingAppliedOpIds(db, hash, uniqueOpIds) {
  const existingOpIds = new Set();
  if (!uniqueOpIds.length) return existingOpIds;
  const placeholders = uniqueOpIds.map(() => '?').join(',');
  const stmt = db.prepare(
    `SELECT op_id, revision FROM applied_ops WHERE sync_id_hash = ? AND op_id IN (${placeholders})`,
  ).bind(hash, ...uniqueOpIds);
  if (typeof stmt.all === 'function') {
    const res = await stmt.all();
    for (const row of (res?.results || [])) {
      if (row?.op_id != null) existingOpIds.add(String(row.op_id));
    }
    return existingOpIds;
  }
  for (const opId of uniqueOpIds) {
    const prior = await db.prepare(
      'SELECT op_id, revision FROM applied_ops WHERE sync_id_hash = ? AND op_id = ?',
    ).bind(hash, opId).first();
    if (prior) existingOpIds.add(opId);
  }
  return existingOpIds;
}

export async function handleSyncOps(request, env) {
  await ensureExtendedSchema(env.DB);
  const maxBatchBytes = Math.max(4096, Math.floor(parseStrictNumber(env?.BLOOM_OPS_MAX_BYTES, MAX_OPS_BATCH_BYTES)));
  const bodyRead = await readBoundedText(request, maxBatchBytes);
  if (bodyRead.badBody) return json({ ok: false, error: 'Bad body' }, 400);
  if (bodyRead.tooLarge) {
    return json({
      ok: false, error: `Batch too large (max ${maxBatchBytes} bytes)`,
      maxBatchBytes, suggestedChunkOps: Math.max(1, Math.min(25, Math.floor(MAX_OPS_PER_BATCH / 2))),
    }, 413);
  }
  let body;
  try { body = JSON.parse(bodyRead.text); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const ops = Array.isArray(body?.ops) ? body.ops : null;
  if (!ops || ops.length === 0) return json({ ok: false, error: 'Non-empty ops array required' }, 400);
  if (ops.length > MAX_OPS_PER_BATCH) {
    return json({ ok: false, error: `Too many ops in batch (max ${MAX_OPS_PER_BATCH})`, maxBatchBytes, suggestedChunkOps: 25 }, 413);
  }

  const hash = await hashSyncId(syncId);
  let revoked;
  try {
    revoked = await getRevocationRecord(env.DB, hash);
  } catch (err) {
    if (err instanceof SyncStorageError || err?.status === 503) {
      return json({ ok: false, error: 'Service temporarily unavailable' }, 503);
    }
    throw err;
  }
  if (revoked) {
    return json({ ok: false, error: 'Profile permanently deleted', revoked: true, revocationEpoch: Number(revoked.revocation_epoch || 1) }, 410);
  }
  const ownershipProof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  const ownCheck = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: false, rawSyncId: syncId });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);

  const batchId = String(body?.batchId || crypto.randomUUID()).slice(0, 80);
  const hasExpectedRev = body?.expectedRevision !== undefined && body?.expectedRevision !== null;
  const expectedRevision = hasExpectedRev ? Number(body.expectedRevision) : undefined;
  if (hasExpectedRev && (!Number.isInteger(expectedRevision) || expectedRevision < 0)) {
    return json({ ok: false, error: 'expectedRevision must be a non-negative integer' }, 400);
  }

  const validOps = [];
  for (const op of ops) {
    if (!op || typeof op !== 'object') return json({ ok: false, error: 'Invalid op entry' }, 400);
    const opId = String(op.opId || '').trim();
    const entity = String(op.entity || '').trim();
    const entityId = String(op.entityId || '').trim();
    const operation = String(op.operation || '').trim().toLowerCase();
    if (!opId || !entity || !entityId || !['upsert', 'set', 'increment', 'delete'].includes(operation)) {
      return json({ ok: false, error: 'Op requires opId, entity, entityId, and valid operation' }, 400);
    }
    if (isUnsafeOpKey(entity) || isUnsafeOpKey(entityId) || isUnsafeOpKey(op.dayKey)) {
      return json({ ok: false, error: 'Unsafe key in sync operation' }, 400);
    }
    validOps.push({ ...op, opId, entity, entityId, operation });
  }

  const uniqueOpIds = [...new Set(validOps.map(o => o.opId))];
  const existingOpIds = await fetchExistingAppliedOpIds(env.DB, hash, uniqueOpIds);
  const seenInBatch = new Set();
  const appliedOpIds = [];
  const deduplicatedOpIds = [];
  const pendingOps = [];
  for (const op of validOps) {
    if (existingOpIds.has(op.opId) || seenInBatch.has(op.opId)) {
      deduplicatedOpIds.push(op.opId);
      appliedOpIds.push(op.opId);
    } else {
      seenInBatch.add(op.opId);
      pendingOps.push(op);
    }
  }

  const existing = await env.DB.prepare('SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
  const currentRev = existing ? Number(existing.revision || 1) : 0;

  if (pendingOps.length === 0) {
    return json({
      ok: true, batchId, appliedOpIds, deduplicatedOpIds, deduplicated: true,
      serverRevision: currentRev, revision: currentRev, syncState: 'synced',
      updatedAt: Number(existing?.updated_at || Date.now()),
    });
  }

  if (hasExpectedRev && expectedRevision !== currentRev) {
    const changesSince = await getChangesSince(env.DB, hash, expectedRevision);
    const serverUpdatedAt = existing ? Number(existing.updated_at || 0) : null;
    return json({
      ok: false, conflict: true, error: 'Revision conflict', expectedRevision, serverRevision: currentRev, serverUpdatedAt,
      conflicts: [{ reason: 'expected_revision_mismatch', expectedRevision, serverRevision: currentRev }],
      changesSince,
    }, 409);
  }

  const baseState = existing ? parseJsonSafe(existing.payload_json, {}) : { v: 2, days: {} };
  const nextState = stripUnsafeKeys(baseState && typeof baseState === 'object' ? baseState : {});
  const nowMs = Date.now();
  for (const op of pendingOps) applySingleOpToState(nextState, op);
  nextState.updatedAt = nowMs;

  const nextRev = currentRev + 1;
  const payloadJson = JSON.stringify(nextState);
  const payloadLen = payloadJson.length;
  const payloadHead = payloadJson.slice(0, 64);
  const payloadTail = payloadJson.slice(-64);
  const nextLang = String(nextState.lang || 'ar').slice(0, 8);
  const nextCc = String(nextState.profile?.countryCode || '').slice(0, 8);
  const nextCity = String(nextState.profile?.city || '').slice(0, 80);
  if (!ownCheck.owned && ownershipProof) {
    const bindRes = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: true, rawSyncId: syncId });
    if (!bindRes.ok) return json({ ok: false, error: bindRes.error }, bindRes.status);
  }
  const stmts = [
    existing
      ? env.DB.prepare(
        `UPDATE user_states
         SET revision = ?, updated_at = ?, payload_json = ?, lang = ?, country_code = ?, city = ?
         WHERE sync_id_hash = ? AND revision = ?`,
      ).bind(nextRev, nowMs, payloadJson, nextLang, nextCc, nextCity, hash, currentRev)
      : env.DB.prepare(
        `INSERT OR IGNORE INTO user_states (sync_id_hash, revision, updated_at, payload_json, lang, country_code, city)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).bind(hash, nextRev, nowMs, payloadJson, nextLang, nextCc, nextCity),
  ];

  for (const op of pendingOps) {
    const receiptJson = JSON.stringify({ opId: op.opId, batchId, revision: nextRev, appliedAt: nowMs });
    stmts.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO applied_ops (sync_id_hash, op_id, batch_id, revision, receipt_json, applied_at)
         SELECT ?, ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM user_states WHERE sync_id_hash = ? AND revision = ? AND updated_at = ? AND length(payload_json) = ? AND substr(payload_json, 1, 64) = ? AND substr(payload_json, -64) = ?)`,
      ).bind(hash, op.opId, batchId, nextRev, receiptJson, nowMs, hash, nextRev, nowMs, payloadLen, payloadHead, payloadTail),
      env.DB.prepare(
        `INSERT OR IGNORE INTO sync_changes (sync_id_hash, revision, op_id, kind, body_json, created_at)
         SELECT ?, ?, ?, ?, ?, ?
         WHERE EXISTS (SELECT 1 FROM user_states WHERE sync_id_hash = ? AND revision = ? AND updated_at = ? AND length(payload_json) = ? AND substr(payload_json, 1, 64) = ? AND substr(payload_json, -64) = ?)`,
      ).bind(hash, nextRev, op.opId, `${op.entity}:${op.operation}`, JSON.stringify(op), nowMs, hash, nextRev, nowMs, payloadLen, payloadHead, payloadTail),
    );
    appliedOpIds.push(op.opId);
  }

  let firstOpsRes = null;
  if (typeof env.DB.batch === 'function') {
    const batchRes = await env.DB.batch(stmts);
    firstOpsRes = Array.isArray(batchRes) ? batchRes[0] : null;
  } else {
    firstOpsRes = await stmts[0].run();
    if (!didStateCasFail(firstOpsRes)) {
      for (let i = 1; i < stmts.length; i++) await stmts[i].run();
    }
  }
  if (didStateCasFail(firstOpsRes)) {
    const latest = await env.DB.prepare('SELECT revision, updated_at FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
    const latestRev = Number(latest?.revision || currentRev);
    const baseExp = hasExpectedRev ? expectedRevision : currentRev;
    return json({
      ok: false, conflict: true, error: 'Revision conflict', expectedRevision: baseExp,
      serverRevision: latestRev, serverUpdatedAt: latest ? Number(latest.updated_at || 0) : null,
      conflicts: [{ reason: 'concurrent_revision_conflict', expectedRevision: baseExp, serverRevision: latestRev }],
      changesSince: await getChangesSince(env.DB, hash, baseExp),
    }, 409);
  }

  return json({
    ok: true, batchId, appliedOpIds, deduplicatedOpIds,
    serverRevision: nextRev, revision: nextRev, syncState: 'synced', updatedAt: nowMs,
  });
}

export async function handleSyncPull(url, env, request = null) {
  await ensureExtendedSchema(env.DB);
  const syncId = readSyncIdFromRequest(request, url.searchParams.get('id'));
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  const hash = await hashSyncId(syncId);
  let revoked;
  try {
    revoked = await getRevocationRecord(env.DB, hash);
  } catch (err) {
    if (err instanceof SyncStorageError || err?.status === 503) {
      return json({ ok: false, error: 'Service temporarily unavailable' }, 503);
    }
    throw err;
  }
  if (revoked) {
    return json({ ok: true, found: false, revoked: true, revocationEpoch: Number(revoked.revocation_epoch || 1), state: null });
  }
  const ownershipProof = readOwnershipProofFromRequest(request, url.searchParams.get('ownershipProof'));
  const ownCheck = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: false, rawSyncId: syncId });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);
  const row = await env.DB.prepare('SELECT revision, updated_at, payload_json FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
  if (!row) return json({ ok: true, found: false });

  const state = parseJsonSafe(row.payload_json, null);
  return json({
    ok: true, found: Boolean(state), state,
    revision: Number(row.revision || 1), serverRevision: Number(row.revision || 1),
    updatedAt: Number(row.updated_at || 0),
  });
}

export async function handleSyncDelete(request, env) {
  await ensureExtendedSchema(env.DB);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const syncId = readSyncIdFromRequest(request, body?.syncId);
  if (!isValidSyncIdFormat(syncId)) return json({ ok: false, error: 'Invalid Sync ID format' }, 400);
  if (body?.confirmDelete === false) return json({ ok: false, error: 'Deletion not confirmed' }, 400);
  const ownershipProof = readOwnershipProofFromRequest(request, body?.ownershipProof);
  if (!ownershipProof || ownershipProof.length < 8) {
    return json({ ok: false, error: 'ownershipProof (>= 8 chars, decoupled from syncId) is required' }, 400);
  }
  if (ownershipProof.toUpperCase() === syncId.toUpperCase()) {
    return json({ ok: false, error: 'ownershipProof must not equal pairing syncId' }, 400);
  }

  const hash = await hashSyncId(syncId);
  const proofHash = await sha256Hex(`proof:${ownershipProof}`);
  let storedOwner = null;
  let prevRevoc = null;
  if (typeof env.DB.batch === 'function') {
    try {
      const [ownRes, revRes] = await env.DB.batch([
        env.DB.prepare('SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?').bind(hash),
        env.DB.prepare('SELECT revocation_epoch, proof_hash, deleted_at, receipt_id FROM sync_revocations WHERE sync_id_hash = ?').bind(hash),
      ]);
      storedOwner = ownRes?.results?.[0] ?? null;
      prevRevoc = revRes?.results?.[0] ?? null;
    } catch {
      storedOwner = await env.DB.prepare('SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?').bind(hash).first();
      prevRevoc = await getRevocationRecord(env.DB, hash);
    }
  } else {
    storedOwner = await env.DB.prepare('SELECT ownership_proof_hash FROM sync_ownership WHERE sync_id_hash = ?').bind(hash).first();
    prevRevoc = await getRevocationRecord(env.DB, hash);
  }
  if (storedOwner?.ownership_proof_hash && !safeEqual(storedOwner.ownership_proof_hash, proofHash)) {
    return json({ ok: false, error: 'Invalid ownershipProof' }, 403);
  }
  if (prevRevoc?.proof_hash && !safeEqual(prevRevoc.proof_hash, proofHash)) {
    return json({ ok: false, error: 'Invalid ownershipProof' }, 403);
  }

  const nextEpoch = Number(prevRevoc?.revocation_epoch || 0) + 1;
  const receiptId = `del_${crypto.randomUUID().replace(/-/g, '')}`;
  const deletedAt = Date.now();
  const tablesToPurge = [
    'sync_vaults', 'developer_telemetry', 'user_states', 'user_understanding', 'emotional_checkins',
    'push_subscriptions', 'push_reminders_queue', 'push_dispatch_slots', 'proactive_nudges',
    'applied_ops', 'sync_changes', 'sync_payload_hashes', 'sync_ownership', 'ai_usage_daily',
    'feedback_items',
  ];

  const statements = tablesToPurge.map(tbl => env.DB.prepare(`DELETE FROM ${tbl} WHERE sync_id_hash = ?`).bind(hash));
  statements.push(
    env.DB.prepare(
      `INSERT INTO sync_revocations (sync_id_hash, revocation_epoch, proof_hash, deleted_at, receipt_id)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(sync_id_hash) DO UPDATE SET
         revocation_epoch = excluded.revocation_epoch, proof_hash = excluded.proof_hash,
         deleted_at = excluded.deleted_at, receipt_id = excluded.receipt_id`,
    ).bind(hash, nextEpoch, proofHash, deletedAt, receiptId),
    env.DB.prepare(
      `INSERT INTO delete_receipts (receipt_id, sync_id_hash, revocation_epoch, status, tables_purged_json, deleted_at)
       VALUES (?, ?, ?, 'completed', ?, ?)`,
    ).bind(receiptId, hash, nextEpoch, JSON.stringify(tablesToPurge), deletedAt),
  );

  if (typeof env.DB.batch === 'function') {
    await env.DB.batch(statements);
  } else {
    let txStarted = false;
    try { await env.DB.prepare('BEGIN IMMEDIATE').bind().run(); txStarted = true; } catch { /* mock without tx verb */ }
    try {
      for (const st of statements) await st.run();
      if (txStarted) await env.DB.prepare('COMMIT').bind().run();
    } catch (err) {
      if (txStarted) { try { await env.DB.prepare('ROLLBACK').bind().run(); } catch { /* ignore */ } }
      throw err;
    }
  }
  await purgeVaultChunksForUser(env.DB, hash);

  return json({ ok: true, deleted: true, receiptId, status: 'completed', revocationEpoch: nextEpoch, tablesPurged: tablesToPurge, deletedAt });
}

export async function handleGetDeleteReceipt(receiptId, env) {
  await ensureExtendedSchema(env.DB);
  const row = await env.DB.prepare(
    'SELECT receipt_id, revocation_epoch, status, tables_purged_json, deleted_at FROM delete_receipts WHERE receipt_id = ?',
  ).bind(receiptId).first();
  if (!row) return json({ ok: false, found: false, error: 'Receipt not found' }, 404);
  return json({
    ok: true, found: true,
    receipt: {
      receiptId: row.receipt_id, status: row.status, revocationEpoch: Number(row.revocation_epoch || 1),
      tablesPurged: parseJsonSafe(row.tables_purged_json, []), deletedAt: Number(row.deleted_at || 0),
    },
  });
}

export async function handleVaultRoute(request, url, env) {
  const pull = request.method === 'GET';
  const heartbeat = url.pathname === '/api/telemetry/heartbeat';
  let body;
  if (!pull) {
    const limit = heartbeat ? 16384 : MAX_VAULT_BYTES;
    const tooLarge = () => json({ ok: false, error: 'Payload too large' }, 413);
    if (Number(request.headers.get('content-length')) > limit) return tooLarge();
    const decoder = new TextDecoder();
    let size = 0;
    let raw = '';
    if (request.body) {
      const reader = request.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > limit) { void reader.cancel().catch(() => {}); return tooLarge(); }
        raw += decoder.decode(value, { stream: true });
      }
    }
    body = parseJsonSafe(raw + decoder.decode(), null);
  }
  const id = readSyncIdFromRequest(request, pull ? url.searchParams.get('id') : body?.syncId);
  if (typeof id !== 'string' || (!isValidSyncIdFormat(id) && !/^sha256:[0-9a-f]{64}$/.test(id))) {
    return json({ ok: false, error: 'Invalid Sync ID' }, 400);
  }
  const isSha256Id = id.startsWith('sha256:');
  const hash = isSha256Id ? id.slice(7) : await hashSyncId(id);
  const ownershipProof = readOwnershipProofFromRequest(request, pull ? url.searchParams.get('ownershipProof') : body?.ownershipProof);
  const db = env.DB;
  await ensureExtendedSchema(db);
  const gone = () => json({ ok: false, revoked: true }, 410);
  const revoked = () => db.prepare('SELECT 1 AS revoked FROM sync_revocations WHERE sync_id_hash = ?').bind(hash).first();
  const ownCheck = await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: false, rawSyncId: id, isSha256Id });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);
  if (pull) {
    let isRevoked = null;
    let row = null;
    let legacy = null;
    if (typeof db.batch === 'function') {
      const [revRes, vaultRes, legRes] = await db.batch([
        db.prepare('SELECT 1 AS revoked FROM sync_revocations WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT revision, envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash),
        db.prepare('SELECT 1 AS present FROM user_states WHERE sync_id_hash = ?').bind(hash),
      ]);
      isRevoked = revRes?.results?.[0] ?? null;
      row = vaultRes?.results?.[0] ?? null;
      legacy = legRes?.results?.[0] ?? null;
    } else {
      isRevoked = await revoked();
      if (!isRevoked) {
        row = await db.prepare('SELECT revision, envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
        legacy = await db.prepare('SELECT 1 AS present FROM user_states WHERE sync_id_hash = ?').bind(hash).first();
      }
    }
    if (isRevoked) return gone();
    const rev = row?.revision ?? 0;
    const etag = `"rev-${rev}"`;
    const inm = (request.headers.get('if-none-match') || '').trim();
    if (row && rev > 0 && (inm === etag || inm === `W/${etag}`)) {
      return new Response(null, { status: 304, headers: { ...corsHeaders(), ...apiSecurityHeaders(), ETag: etag, 'Cache-Control': 'no-store' } });
    }
    const vaultEnv = row ? await readVaultEnvelope(db, hash, row) : null;
    return json({ ok: true, vault: vaultEnv, revision: rev, hasLegacyProfile: Boolean(legacy) }, 200, { 'Cache-Control': 'no-store', ETag: etag });
  }
  const now = Date.now();
  if (url.pathname === '/api/vault/push/chunk') {
    if (await revoked()) return gone();
    return await handleVaultChunkPush(db, hash, body, now, ownershipProof, id);
  }
  if (url.pathname === '/api/vault/push/commit') {
    return await handleVaultChunkCommit(db, hash, id, body, now, ownershipProof);
  }
  if (heartbeat) {
    const sections = body.sectionSeconds ?? {};
    const deltas = body.sectionDeltaSeconds;
    const validMap = (obj) => obj && typeof obj === 'object' && !Array.isArray(obj)
      && Object.keys(obj).every(key => ALLOWED_TELEMETRY_SECTIONS.has(key) && Number.isFinite(obj[key]));
    if (Object.keys(body).some(key => !ALLOWED_HEARTBEAT_FIELDS.has(key))
      || !validMap(sections)
      || (deltas !== undefined && !validMap(deltas))) {
      return json({ ok: false, error: 'Invalid telemetry fields' }, 400);
    }
    const t = telemetryFields(body);
    const shortId = 'USR-' + hash.slice(0, 8).toUpperCase();
    // BD-49: Accumulate section durations across sessions instead of overwriting prior sections.
    const existingRow = await db.prepare(
      'SELECT section_seconds_json FROM developer_telemetry WHERE sync_id_hash = ?'
    ).bind(hash).first().catch(() => null);
    const existingRaw = parseJsonSafe(existingRow?.section_seconds_json, {});
    const mergedSections = {};
    for (const key of ALLOWED_TELEMETRY_SECTIONS) {
      const prev = Number(existingRaw?.[key]);
      if (Number.isFinite(prev) && prev > 0) mergedSections[key] = Math.min(2147483647, Math.trunc(prev));
    }
    const prevSid = typeof existingRaw?._sid === 'string' ? existingRaw._sid : '';
    const nextSid = t.sessionId || '';
    if (t.sectionDeltaSeconds && Object.keys(t.sectionDeltaSeconds).length > 0) {
      for (const [k, d] of Object.entries(t.sectionDeltaSeconds)) {
        mergedSections[k] = Math.min(2147483647, (mergedSections[k] || 0) + Math.max(0, Math.trunc(d)));
      }
    } else if (!Object.keys(t.sectionDeltaSeconds || {}).length && Object.keys(t.sectionSeconds).length > 0) {
      const isNewSession = Boolean(nextSid && nextSid !== prevSid) || !nextSid;
      for (const [k, cur] of Object.entries(t.sectionSeconds)) {
        const prev = mergedSections[k] || 0;
        if (cur <= 0) continue;
        if (nextSid && prevSid && nextSid === prevSid) {
          mergedSections[k] = Math.min(2147483647, Math.max(prev, cur));
        } else if (isNewSession && prev > 0 && cur < prev) {
          mergedSections[k] = Math.min(2147483647, prev + cur);
        } else if (isNewSession && prev > 0 && prevSid && nextSid && nextSid !== prevSid) {
          mergedSections[k] = Math.min(2147483647, prev + cur);
        } else {
          mergedSections[k] = Math.min(2147483647, Math.max(prev, cur));
        }
      }
    }
    if (nextSid) mergedSections._sid = nextSid;
    const saved = await db.prepare(
      `INSERT INTO developer_telemetry
      (sync_id_hash,short_id,display_name,country_code,section_seconds_json,last_active_at,is_online,platform,app_version,lang,updated_at)
      SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sync_revocations WHERE sync_id_hash = ?)
      ON CONFLICT(sync_id_hash) DO UPDATE SET display_name=excluded.display_name,country_code=excluded.country_code,
        section_seconds_json=excluded.section_seconds_json,last_active_at=excluded.last_active_at,is_online=excluded.is_online,
        platform=excluded.platform,app_version=excluded.app_version,lang=excluded.lang,updated_at=excluded.updated_at
      RETURNING short_id`,
    ).bind(hash, shortId, t.displayName, t.countryCode, JSON.stringify(mergedSections), now, Number(t.isOnline), t.platform, t.appVersion, t.lang, now, hash).first();
    return saved ? json({ ok: true, shortId }) : gone();
  }
  const { envelope, baseRevision } = body;
  const expectedRevision = baseRevision ?? body.expectedRevision ?? null;
  if ((baseRevision !== undefined && (baseRevision === null
    || (body.expectedRevision !== undefined && body.expectedRevision !== baseRevision)))
    || (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))
    || !await verifyBackupEnvelope(envelope)) {
    return json({ ok: false, error: 'Invalid vault envelope or revision' }, 400);
  }
  const priorRow = await db.prepare('SELECT envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first().catch(() => null);
  const saved = await db.prepare(
    `INSERT INTO sync_vaults (sync_id_hash,envelope_json,payload_sha256,updated_at)
    SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM sync_revocations WHERE sync_id_hash = ?)
    AND (? IS NULL OR ? = 0 OR EXISTS (SELECT 1 FROM sync_vaults WHERE sync_id_hash = ?))
    ON CONFLICT(sync_id_hash) DO UPDATE SET revision=revision+1,envelope_json=excluded.envelope_json,
      payload_sha256=excluded.payload_sha256,updated_at=excluded.updated_at
    WHERE payload_sha256 <> excluded.payload_sha256 AND (? IS NULL OR revision = ?)
    RETURNING revision`,
  ).bind(hash, JSON.stringify(envelope), envelope.sha256, now, hash, expectedRevision, expectedRevision, hash, expectedRevision, expectedRevision).first();
  if (saved) {
    if (priorRow?.envelope_json) await cleanupReplacedChunkPointer(db, hash, priorRow.envelope_json);
    if (!ownCheck.owned && ownershipProof) {
      await verifyOrBindOwnership(env, hash, ownershipProof, { allowBind: true, rawSyncId: id, isSha256Id });
    }
    return json({ ok: true, revision: saved.revision, sha256: envelope.sha256 });
  }
  if (await revoked()) return gone();
  const current = await db.prepare('SELECT revision,payload_sha256,updated_at FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
  if (current?.payload_sha256 === envelope.sha256 && (baseRevision === undefined || baseRevision === current.revision)) {
    return json({ ok: true, revision: current.revision, sha256: envelope.sha256, duplicate: true });
  }
  return json({ error: 'conflict', serverRevision: current?.revision ?? 0, serverUpdatedAt: current?.updated_at ?? null }, 409);
}
