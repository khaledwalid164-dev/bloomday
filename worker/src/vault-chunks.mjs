// BloomDay v12.5.0 — Chunked Resumable Encrypted Vault (BD-10).
// Leaf module: imports only sync-merge-core.mjs and push-admin-routes.mjs (zero cycles).
import { sha256Hex } from './sync-merge-core.mjs';
import { json, parseJsonSafe, verifyOrBindOwnership } from './push-admin-routes.mjs';

export const MAX_CHUNK_BYTES = 384 * 1024;
export const MAX_CHUNK_TOTAL = 32;
export const MAX_VAULT_ASSEMBLED_BYTES = MAX_CHUNK_BYTES * MAX_CHUNK_TOTAL;
export const MAX_PENDING_UPLOADS = 3;
export const ORPHAN_TTL_MS = 15 * 60 * 1000;

const UPLOAD_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const HEX64_RE = /^[0-9a-f]{64}$/i;
const B64_SAMPLE_RE = /^[A-Za-z0-9+/=]+$/;
const ensuredDbs = new WeakSet();
const utf8Enc = new TextEncoder();

const utf8Bytes = (s) => utf8Enc.encode(s).byteLength;

function isValidVaultEnvelopeHeader(envObj) {
  if (!envObj || typeof envObj !== 'object' || Array.isArray(envObj)) return false;
  const isV1 = envObj.v === 1;
  const isV2 = envObj.v === 2;
  if (!isV1 && !isV2) return false;
  if (envObj.alg !== 'AES-256-GCM' || envObj.kdf !== 'PBKDF2-SHA256-210k' || envObj.schemaVersion !== 7) return false;
  if (!Number.isSafeInteger(envObj.updatedAt) || envObj.updatedAt < 0) return false;
  if (envObj.enc !== undefined && envObj.enc !== 'gzip') return false;
  if (typeof envObj.iv !== 'string' || envObj.iv.length < 16 || envObj.iv.length > 24 || !B64_SAMPLE_RE.test(envObj.iv)) return false;
  if (typeof envObj.salt !== 'string' || envObj.salt.length < 22 || envObj.salt.length > 64 || !B64_SAMPLE_RE.test(envObj.salt)) return false;
  if (isV2 && (typeof envObj.saltB64 !== 'string' || envObj.saltB64 !== envObj.salt)) return false;
  if (typeof envObj.ct !== 'string' || envObj.ct.length < 24 || !B64_SAMPLE_RE.test(envObj.ct.slice(0, 64)) || !B64_SAMPLE_RE.test(envObj.ct.slice(-64))) return false;
  if (typeof envObj.sha256 !== 'string' || !HEX64_RE.test(envObj.sha256)) return false;
  return true;
}

export async function ensureVaultChunksTable(db) {
  if (!db || ensuredDbs.has(db)) return;
  await db.prepare(
    `CREATE TABLE IF NOT EXISTS sync_vault_chunks (
      sync_id_hash TEXT NOT NULL,
      upload_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      chunk_total INTEGER NOT NULL,
      chunk_data TEXT NOT NULL,
      chunk_sha256 TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (sync_id_hash, upload_id, chunk_index)
    )`,
  ).run();
  await db.prepare('CREATE INDEX IF NOT EXISTS idx_vault_chunks_created ON sync_vault_chunks(sync_id_hash, created_at)').run();
  ensuredDbs.add(db);
}

export function parseChunkPointer(raw) {
  const obj = typeof raw === 'string' ? parseJsonSafe(raw, null) : raw;
  if (!obj || typeof obj !== 'object' || obj.chunked !== true) return null;
  if (typeof obj.uploadId !== 'string' || !UPLOAD_ID_RE.test(obj.uploadId)) return null;
  if (!Number.isInteger(obj.chunkCount) || obj.chunkCount < 1 || obj.chunkCount > MAX_CHUNK_TOTAL) return null;
  return obj;
}

const isRevoked = (db, hash) => db.prepare('SELECT 1 AS revoked FROM sync_revocations WHERE sync_id_hash = ?').bind(hash).first();

export async function handleVaultChunkPush(db, hash, body, now = Date.now(), ownershipProof = '', rawSyncId = '') {
  await ensureVaultChunksTable(db);
  if (await isRevoked(db, hash)) return json({ ok: false, revoked: true }, 410);
  const effProof = ownershipProof || (typeof body?.ownershipProof === 'string' ? body.ownershipProof.trim() : '');
  const isSha256Id = String(rawSyncId || '').startsWith('sha256:');
  const ownCheck = await verifyOrBindOwnership({ DB: db }, hash, effProof, { allowBind: false, rawSyncId, isSha256Id });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);

  const uploadId = typeof body?.uploadId === 'string' ? body.uploadId : '';
  const { chunkIndex, chunkTotal, chunkData, chunkSha256 } = body || {};
  if (!UPLOAD_ID_RE.test(uploadId)
    || !Number.isInteger(chunkIndex) || !Number.isInteger(chunkTotal)
    || chunkIndex < 0 || chunkIndex >= chunkTotal || chunkTotal > MAX_CHUNK_TOTAL
    || typeof chunkData !== 'string'
    || utf8Bytes(chunkData) > MAX_CHUNK_BYTES) {
    return json({ ok: false, error: 'Invalid vault chunk' }, 400);
  }

  const actualSha = await sha256Hex(chunkData);
  if (chunkSha256 !== undefined && (typeof chunkSha256 !== 'string' || !HEX64_RE.test(chunkSha256) || chunkSha256.toLowerCase() !== actualSha)) {
    return json({ ok: false, error: 'Chunk checksum mismatch' }, 400);
  }

  const existing = await db.prepare(
    'SELECT chunk_total FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ? LIMIT 1',
  ).bind(hash, uploadId).first();
  if (existing) {
    if (Number(existing.chunk_total) !== chunkTotal) {
      return json({ ok: false, error: 'chunkTotal mismatch' }, 409);
    }
  } else {
    const curRow = await db.prepare('SELECT envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first().catch(() => null);
    const liveUploadId = parseChunkPointer(curRow?.envelope_json)?.uploadId || '';
    const pending = await db.prepare(
      'SELECT COUNT(DISTINCT upload_id) AS cnt FROM sync_vault_chunks WHERE sync_id_hash = ? AND created_at >= ? AND upload_id <> ?',
    ).bind(hash, now - ORPHAN_TTL_MS, liveUploadId).first();
    if (Number(pending?.cnt || 0) >= MAX_PENDING_UPLOADS) {
      return json({ ok: false, error: 'Too many pending uploads' }, 429);
    }
  }

  await db.prepare(
    `INSERT INTO sync_vault_chunks (sync_id_hash, upload_id, chunk_index, chunk_total, chunk_data, chunk_sha256, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(sync_id_hash, upload_id, chunk_index) DO UPDATE SET
       chunk_total = excluded.chunk_total,
       chunk_data = excluded.chunk_data,
       chunk_sha256 = excluded.chunk_sha256,
       created_at = excluded.created_at`,
  ).bind(hash, uploadId, chunkIndex, chunkTotal, chunkData, actualSha, now).run();
  if (!ownCheck.owned && effProof) {
    const bindRes = await verifyOrBindOwnership({ DB: db }, hash, effProof, { allowBind: true, rawSyncId, isSha256Id });
    if (!bindRes.ok) return json({ ok: false, error: bindRes.error }, bindRes.status);
  }

  return json({ ok: true, uploadId, chunkIndex, chunkTotal, chunkSha256: actualSha });
}

export async function handleVaultChunkCommit(db, hash, rawSyncId, body, now = Date.now(), ownershipProof = '') {
  await ensureVaultChunksTable(db);
  const uploadId = typeof body?.uploadId === 'string' ? body.uploadId : '';
  const { baseRevision, envelopeSha256 } = body || {};
  const expectedRevision = baseRevision ?? body?.expectedRevision ?? null;
  if (!UPLOAD_ID_RE.test(uploadId)
    || (baseRevision !== undefined && (baseRevision === null
      || (body?.expectedRevision !== undefined && body.expectedRevision !== baseRevision)))
    || (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0))) {
    return json({ ok: false, error: 'Invalid vault commit request' }, 400);
  }
  if (await isRevoked(db, hash)) return json({ ok: false, revoked: true }, 410);
  const effProof = ownershipProof || (typeof body?.ownershipProof === 'string' ? body.ownershipProof.trim() : '');
  const isSha256Id = String(rawSyncId || '').startsWith('sha256:');
  const ownCheck = await verifyOrBindOwnership({ DB: db }, hash, effProof, { allowBind: false, rawSyncId, isSha256Id });
  if (!ownCheck.ok) return json({ ok: false, error: ownCheck.error }, ownCheck.status);

  const chunkRes = await db.prepare(
    'SELECT chunk_index, chunk_total, chunk_data, chunk_sha256 FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ? ORDER BY chunk_index ASC',
  ).bind(hash, uploadId).all();
  const rows = chunkRes?.results || [];
  if (!rows.length) return json({ ok: false, error: 'Missing vault chunks' }, 400);
  const total = Number(rows[0].chunk_total);
  if (!Number.isInteger(total) || total < 1 || total > MAX_CHUNK_TOTAL || rows.length !== total) {
    return json({ ok: false, error: 'Incomplete vault chunks' }, 400);
  }
  let totalBytes = 0;
  for (let i = 0; i < total; i++) {
    if (Number(rows[i].chunk_index) !== i || Number(rows[i].chunk_total) !== total || typeof rows[i].chunk_data !== 'string' || !HEX64_RE.test(String(rows[i].chunk_sha256 || ''))) {
      return json({ ok: false, error: 'Corrupt vault chunk sequence' }, 400);
    }
    totalBytes += utf8Bytes(rows[i].chunk_data);
    if (totalBytes > MAX_VAULT_ASSEMBLED_BYTES) {
      return json({ ok: false, error: 'Vault exceeds maximum size' }, 413);
    }
  }

  // Lightweight envelope header check + chunk/envelope SHA-256 without 12 MB atob/btoa roundtrip.
  const rawEnvelopeStr = rows.map(r => r.chunk_data).join('');
  const rawSha256 = await sha256Hex(rawEnvelopeStr);
  const envelope = parseJsonSafe(rawEnvelopeStr, null);
  if (!isValidVaultEnvelopeHeader(envelope)) {
    return json({ ok: false, error: 'Invalid vault envelope' }, 400);
  }
  if (envelopeSha256 !== undefined) {
    const reqHex = typeof envelopeSha256 === 'string' ? envelopeSha256.toLowerCase() : '';
    if (!HEX64_RE.test(reqHex) || (reqHex !== rawSha256 && reqHex !== String(envelope.sha256 || '').toLowerCase())) {
      return json({ ok: false, error: 'Envelope checksum mismatch' }, 400);
    }
  }

  const prevRow = await db.prepare('SELECT envelope_json FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
  const oldUploadId = parseChunkPointer(prevRow?.envelope_json)?.uploadId || '';
  const pointerJson = JSON.stringify({
    v: 1,
    chunked: true,
    uploadId,
    chunkCount: total,
    sha256: envelope.sha256,
    bytes: totalBytes,
  });

  const saved = await db.prepare(
    `INSERT INTO sync_vaults (sync_id_hash, envelope_json, payload_sha256, updated_at)
     SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM sync_revocations WHERE sync_id_hash = ?)
     AND (? IS NULL OR ? = 0 OR EXISTS (SELECT 1 FROM sync_vaults WHERE sync_id_hash = ?))
     ON CONFLICT(sync_id_hash) DO UPDATE SET revision = revision + 1, envelope_json = excluded.envelope_json,
       payload_sha256 = excluded.payload_sha256, updated_at = excluded.updated_at
     WHERE payload_sha256 <> excluded.payload_sha256 AND (? IS NULL OR revision = ?)
     RETURNING revision`,
  ).bind(hash, pointerJson, envelope.sha256, now, hash, expectedRevision, expectedRevision, hash, expectedRevision, expectedRevision).first();

  if (saved) {
    if (!ownCheck.owned && effProof) {
      await verifyOrBindOwnership({ DB: db }, hash, effProof, { allowBind: true, rawSyncId, isSha256Id });
    }
    if (oldUploadId && oldUploadId !== uploadId) {
      await db.prepare('DELETE FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ?').bind(hash, oldUploadId).run();
    }
    await db.prepare(
      'DELETE FROM sync_vault_chunks WHERE sync_id_hash = ? AND created_at < ? AND upload_id <> ? AND upload_id <> ?',
    ).bind(hash, now - ORPHAN_TTL_MS, uploadId, oldUploadId).run();
    return json({ ok: true, revision: saved.revision, sha256: envelope.sha256, chunked: true, chunkCount: total });
  }

  if (await isRevoked(db, hash)) return json({ ok: false, revoked: true }, 410);
  const current = await db.prepare('SELECT revision, payload_sha256, updated_at FROM sync_vaults WHERE sync_id_hash = ?').bind(hash).first();
  if (current?.payload_sha256 === envelope.sha256 && (baseRevision === undefined || baseRevision === current.revision)) {
    if (uploadId !== oldUploadId) {
      await db.prepare('DELETE FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ?').bind(hash, uploadId).run().catch(() => {});
    }
    return json({ ok: true, revision: current.revision, sha256: envelope.sha256, duplicate: true });
  }
  if (uploadId !== oldUploadId) {
    await db.prepare('DELETE FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ?').bind(hash, uploadId).run().catch(() => {});
  }
  return json({ error: 'conflict', serverRevision: current?.revision ?? 0, serverUpdatedAt: current?.updated_at ?? null }, 409);
}

export async function readVaultEnvelope(db, hash, row) {
  if (!row) return null;
  const parsed = parseJsonSafe(row.envelope_json, null);
  if (!parsed) return null;
  const ptr = parseChunkPointer(parsed);
  if (!ptr) return parsed;
  await ensureVaultChunksTable(db);
  const res = await db.prepare(
    'SELECT chunk_index, chunk_data FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ? ORDER BY chunk_index ASC',
  ).bind(hash, ptr.uploadId).all();
  const rows = res?.results || [];
  if (rows.length !== ptr.chunkCount) throw new Error('Vault chunks incomplete');
  for (let i = 0; i < ptr.chunkCount; i++) {
    if (Number(rows[i].chunk_index) !== i || typeof rows[i].chunk_data !== 'string') {
      throw new Error('Vault chunk sequence invalid');
    }
  }
  return JSON.parse(rows.map(r => r.chunk_data).join(''));
}

export async function cleanupReplacedChunkPointer(db, hash, oldEnvelopeJson) {
  const ptr = parseChunkPointer(oldEnvelopeJson);
  if (!ptr) return;
  await ensureVaultChunksTable(db);
  await db.prepare('DELETE FROM sync_vault_chunks WHERE sync_id_hash = ? AND upload_id = ?').bind(hash, ptr.uploadId).run().catch(() => {});
}

export async function purgeVaultChunksForUser(db, hash) {
  try {
    const exists = await db.prepare(
      "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'sync_vault_chunks'",
    ).first();
    if (!exists) return false;
    await db.prepare('DELETE FROM sync_vault_chunks WHERE sync_id_hash = ?').bind(hash).run();
    return true;
  } catch {
    return false;
  }
}
