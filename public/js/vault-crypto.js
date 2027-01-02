// @ts-check
const utf8 = new TextEncoder();
const formatV1 = Object.freeze({ v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256-210k', schemaVersion: 7 });
const format = Object.freeze({ v: 2, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256-210k', schemaVersion: 7 });

/** @param {unknown} id */
export function normalizeId(id) {
  return typeof id === 'string' ? id.trim().toUpperCase() : '';
}

/** @param {Uint8Array} bytes */
function encode(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}

/** @param {string} value */
function decode(value) {
  if (typeof value !== 'string') throw new TypeError('Invalid encoding');
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (encode(bytes) !== value) throw new Error('Noncanonical base64');
  return bytes;
}

/** @param {string} id */
async function saltFor(id) {
  if (!normalizeId(id)) throw new Error('Missing Sync ID');
  return new Uint8Array(await crypto.subtle.digest('SHA-256', utf8.encode('bloomday-vault-v1:' + normalizeId(id))));
}

/**
 * @param {string} syncId
 * @param {Uint8Array | null} [customSalt]
 */
export async function deriveVaultKey(syncId, customSalt = null) {
  const norm = normalizeId(syncId);
  if (!norm) throw new Error('Missing Sync ID');
  const salt = customSalt instanceof Uint8Array ? customSalt : await saltFor(norm);
  const material = await crypto.subtle.importKey('raw', utf8.encode(norm), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: /** @type {BufferSource} */ (salt), iterations: 210000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** @param {Uint8Array} ct @param {Uint8Array} iv @param {string} [metadata] */
async function checksum(ct, iv, metadata = '') {
  // Preserve the legacy digest for raw v1. Bind gzip & v2 salt metadata for keyless backup validation.
  const suffix = utf8.encode(metadata);
  const bytes = new Uint8Array(ct.length + iv.length + suffix.length);
  bytes.set(ct);
  bytes.set(iv, ct.length);
  bytes.set(suffix, ct.length + iv.length);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** @param {string} syncId @param {object} plainObj */
export async function encryptVaultPayload(syncId, plainObj) {
  const json = JSON.stringify(plainObj);
  if (!json?.startsWith('{')) throw new TypeError('Expected a JSON object');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const saltBytes = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = encode(saltBytes);
  const updatedAt = Date.now();
  const key = await deriveVaultKey(syncId, saltBytes);
  const gzip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  const bytes = gzip
    ? await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    : utf8.encode(json);
  const aadText = gzip ? updatedAt + ':v2:gzip' : updatedAt + ':v2';
  const ct = new Uint8Array(await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: utf8.encode(aadText)
  }, key, bytes));
  return {
    ...format,
    ...(gzip ? { enc: 'gzip' } : {}),
    iv: encode(iv),
    salt: saltB64,
    saltB64,
    ct: encode(ct),
    sha256: await checksum(ct, iv, `${aadText}:${saltB64}`),
    updatedAt
  };
}

/** @typedef {Awaited<ReturnType<typeof encryptVaultPayload>>} Envelope */
/** @param {unknown} envelope */
export async function verifyBackupEnvelope(envelope) {
  try {
    const e = /** @type {Envelope & {v: number}} */ (envelope);
    if (!e || typeof e !== 'object' || Array.isArray(e)) return false;
    const isV2 = e.v === format.v;
    const isV1 = (/** @type {number} */ (e.v)) === formatV1.v;
    if (!isV1 && !isV2) return false;
    const keys = [...Object.keys(format), 'iv', 'salt', 'ct', 'sha256', 'updatedAt'];
    if (isV2) keys.push('saltB64');
    if (e.enc === 'gzip') keys.push('enc');
    else if (e.enc !== undefined) return false;
    if (Object.keys(e).length !== keys.length || !keys.every(k => Object.hasOwn(e, k)) ||
        e.alg !== format.alg || e.kdf !== format.kdf || e.schemaVersion !== 7 ||
        !Number.isSafeInteger(e.updatedAt) || e.updatedAt < 0) return false;
    const iv = decode(e.iv), ct = decode(e.ct);
    if (iv.length !== 12 || ct.length < 18) return false;
    if (isV1) {
      if (decode(e.salt).length !== 32) return false;
      return e.sha256 === await checksum(ct, iv, e.enc === 'gzip' ? e.updatedAt + ':gzip' : '');
    }
    if (typeof e.saltB64 !== 'string' || e.salt !== e.saltB64) return false;
    if (decode(e.saltB64).length !== 16) return false;
    const aadText = e.enc === 'gzip' ? e.updatedAt + ':v2:gzip' : e.updatedAt + ':v2';
    return e.sha256 === await checksum(ct, iv, `${aadText}:${e.saltB64}`);
  } catch { return false; }
}

/** @param {string} syncId @param {Envelope} envelope */
export async function decryptVaultPayload(syncId, envelope) {
  if (!await verifyBackupEnvelope(envelope)) {
    throw new DOMException('Invalid vault or Sync ID', 'OperationError');
  }
  const isV1 = (/** @type {number} */ (envelope.v)) === 1;
  if (isV1 && envelope.salt !== encode(await saltFor(syncId))) {
    throw new Error('Invalid vault or Sync ID');
  }
  const gzip = envelope.enc === 'gzip';
  if (gzip && typeof DecompressionStream !== 'function') throw new Error('Gzip decompression unavailable');
  const saltBytes = isV1 ? null : decode(envelope.saltB64);
  const aadText = isV1
    ? (gzip ? envelope.updatedAt + ':gzip' : String(envelope.updatedAt))
    : (gzip ? envelope.updatedAt + ':v2:gzip' : envelope.updatedAt + ':v2');
  let bytes;
  try {
    bytes = await crypto.subtle.decrypt({
      name: 'AES-GCM', iv: decode(envelope.iv), additionalData: utf8.encode(aadText)
    }, await deriveVaultKey(syncId, saltBytes), decode(envelope.ct));
  } catch {
    throw new DOMException('Invalid vault or Sync ID', 'OperationError');
  }
  if (gzip) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid vault payload');
  return value;
}

/** @param {string} str */
async function sha256HexString(str) {
  const digest = await crypto.subtle.digest('SHA-256', utf8.encode(str));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

/** @param {string} str @param {number} maxBytes */
function splitUtf8SafeChunks(str, maxBytes) {
  const limit = Math.max(4, Math.min(384 * 1024, Math.floor(maxBytes)));
  /** @type {string[]} */
  const chunks = [];
  let start = 0;
  let bytes = 0;
  for (let i = 0; i < str.length; ) {
    const code = str.charCodeAt(i);
    let step = 1;
    let charBytes = 1;
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) { step = 2; charBytes = 4; }
      else charBytes = 3;
    } else if (code > 0x7FF) charBytes = 3;
    else if (code > 0x7F) charBytes = 2;
    if (bytes > 0 && bytes + charBytes > limit) {
      chunks.push(str.slice(start, i));
      start = i;
      bytes = 0;
    }
    bytes += charBytes;
    i += step;
  }
  if (start < str.length) chunks.push(str.slice(start));
  return chunks;
}

/**
 * @param {{
 *   base: string,
 *   syncId: string,
 *   envelope: Envelope,
 *   baseRevision: number,
 *   ownershipProof?: string,
 *   fetchImpl?: typeof globalThis.fetch,
 *   chunkBytes?: number,
 *   headers?: Record<string, string>,
 *   signal?: AbortSignal
 * }} opts
 * @returns {Promise<Record<string, any>>}
 */
export async function pushChunkedVaultEnvelope({
  base,
  syncId,
  envelope,
  baseRevision,
  ownershipProof = '',
  fetchImpl,
  chunkBytes = 320 * 1024,
  headers,
  signal
}) {
  const cleanBase = String(base || '').trim().replace(/\/+$/, '');
  const doFetch = fetchImpl || globalThis.fetch;
  const rand = crypto.getRandomValues(new Uint8Array(16));
  const uploadId = 'up_' + Array.from(rand, b => b.toString(16).padStart(2, '0')).join('');
  const raw = JSON.stringify(envelope);
  const envelopeSha256 = await sha256HexString(raw);
  const chunks = splitUtf8SafeChunks(raw, chunkBytes);
  const reqHeaders = {
    'Content-Type': 'application/json',
    ...(headers && typeof headers === 'object' ? headers : {}),
    ...(ownershipProof ? { 'X-Bloom-Ownership-Proof': String(ownershipProof) } : {})
  };

  for (let i = 0; i < chunks.length; i++) {
    const chunkSha256 = await sha256HexString(chunks[i]);
    const res = await doFetch(cleanBase + '/api/vault/push/chunk', {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: signal || AbortSignal.timeout?.(15000),
      headers: reqHeaders,
      body: JSON.stringify({ syncId, uploadId, chunkIndex: i, chunkTotal: chunks.length, chunkData: chunks[i], chunkSha256 })
    });
    /** @type {any} */
    let data = null;
    try { data = await res.json(); } catch { /* handled below */ }
    if (!res.ok || data?.ok !== true) {
      return { ok: false, status: res.status, revoked: res.status === 410, error: data?.error || 'Chunk upload failed' };
    }
  }

  const commitRes = await doFetch(cleanBase + '/api/vault/push/commit', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    signal: signal || AbortSignal.timeout?.(15000),
    headers: reqHeaders,
    body: JSON.stringify({
      syncId,
      uploadId,
      baseRevision,
      expectedRevision: baseRevision,
      envelopeSha256,
      ...(ownershipProof ? { ownershipProof } : {})
    })
  });
  if (commitRes.status === 409) {
    /** @type {any} */
    let cData = null;
    try { cData = await commitRes.json(); } catch { /* bodyless 409 */ }
    return {
      ok: false,
      status: 409,
      conflict: true,
      serverRevision: cData?.serverRevision ?? cData?.revision ?? null,
      serverUpdatedAt: cData?.serverUpdatedAt ?? cData?.updatedAt ?? null
    };
  }
  /** @type {any} */
  let commitData = null;
  try { commitData = await commitRes.json(); } catch { /* non-JSON error body */ }
  return commitRes.ok && commitData?.ok === true
    ? commitData
    : { ok: false, status: commitRes.status, revoked: commitRes.status === 410, error: commitData?.error || 'Chunk commit failed' };
}
