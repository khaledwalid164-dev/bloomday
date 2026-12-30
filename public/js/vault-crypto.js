// @ts-check
const utf8 = new TextEncoder();
const format = Object.freeze({ v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256-210k', schemaVersion: 7 });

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

/** @param {string} syncId */
export async function deriveVaultKey(syncId) {
  const salt = await saltFor(syncId);
  const material = await crypto.subtle.importKey('raw', utf8.encode(normalizeId(syncId)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 210000, hash: 'SHA-256' },
    material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/** @param {Uint8Array} ct @param {Uint8Array} iv @param {string} [metadata] */
async function checksum(ct, iv, metadata = '') {
  // Preserve the legacy digest for raw v1. Bind gzip metadata for keyless backup validation.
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
  const updatedAt = Date.now();
  const key = await deriveVaultKey(syncId);
  const gzip = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  const bytes = gzip
    ? await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
    : utf8.encode(json);
  const ct = new Uint8Array(await crypto.subtle.encrypt({
    name: 'AES-GCM', iv, additionalData: utf8.encode(gzip ? updatedAt + ':gzip' : String(updatedAt))
  }, key, bytes));
  return { ...format, ...(gzip ? { enc: 'gzip' } : {}), iv: encode(iv), salt: encode(await saltFor(syncId)), ct: encode(ct),
    sha256: await checksum(ct, iv, gzip ? updatedAt + ':gzip' : ''), updatedAt };
}

/** @typedef {Awaited<ReturnType<typeof encryptVaultPayload>>} Envelope */
/** @param {unknown} envelope */
export async function verifyBackupEnvelope(envelope) {
  try {
    const e = /** @type {Envelope} */ (envelope);
    const keys = [...Object.keys(format), 'iv', 'salt', 'ct', 'sha256', 'updatedAt'];
    if (e.enc === 'gzip') keys.push('enc');
    else if (e.enc !== undefined) return false;
    if (Object.keys(e).length !== keys.length || !keys.every(k => Object.hasOwn(e, k)) || e.v !== format.v || e.alg !== format.alg ||
        e.kdf !== format.kdf || e.schemaVersion !== 7 || !Number.isSafeInteger(e.updatedAt) ||
        e.updatedAt < 0 || decode(e.salt).length !== 32) return false;
    const iv = decode(e.iv), ct = decode(e.ct);
    return iv.length === 12 && ct.length >= 18 && e.sha256 === await checksum(ct, iv, e.enc === 'gzip' ? e.updatedAt + ':gzip' : '');
  } catch { return false; }
}

/** @param {string} syncId @param {Envelope} envelope */
export async function decryptVaultPayload(syncId, envelope) {
  if (!await verifyBackupEnvelope(envelope)) {
    throw new DOMException('Invalid vault or Sync ID', 'OperationError');
  }
  if (envelope.salt !== encode(await saltFor(syncId))) throw new Error('Invalid vault or Sync ID');
  const gzip = envelope.enc === 'gzip';
  if (gzip && typeof DecompressionStream !== 'function') throw new Error('Gzip decompression unavailable');
  let bytes = await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: decode(envelope.iv), additionalData: utf8.encode(gzip ? envelope.updatedAt + ':gzip' : String(envelope.updatedAt))
  }, await deriveVaultKey(syncId), decode(envelope.ct));
  if (gzip) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    bytes = await new Response(stream).arrayBuffer();
  }
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid vault payload');
  return value;
}
