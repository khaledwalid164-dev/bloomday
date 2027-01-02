// Pure Web-Crypto RFC 8292 VAPID (ES256) + RFC 8291 (aes128gcm) Web Push + Telegram Push.
// Zero Node Buffer/fs dependencies — runs identically on Cloudflare Workers AND Node.js v26+.

const te = new TextEncoder();
const td = new TextDecoder();

export function b64urlEncode(input) {
  const bytes = input instanceof Uint8Array
    ? input
    : typeof input === 'string'
      ? te.encode(input)
      : new Uint8Array(input);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(str) {
  const clean = String(str || '').trim().replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (clean.length % 4)) % 4;
  const bin = atob(clean + '='.repeat(padLen));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays) {
  const total = arrays.reduce((s, a) => s + a.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const a of arrays) {
    out.set(a, off);
    off += a.length;
  }
  return out;
}

export async function generateVapidKeyPair() {
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const privJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return {
    publicKeyB64Url: b64urlEncode(rawPub),
    privateKeyJwk: JSON.stringify(privJwk)
  };
}

export async function signVapidJwt({ audience, subject, privateKeyJwk, ttlSeconds = 43200 }) {
  const jwk = typeof privateKeyJwk === 'string' ? JSON.parse(privateKeyJwk) : privateKeyJwk;
  const key = await crypto.subtle.importKey(
    'jwk',
    { ...jwk, key_ops: ['sign'], ext: true },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );
  const exp = Math.floor(Date.now() / 1000) + Math.min(86400, Math.max(60, Number(ttlSeconds) || 43200));
  const header = b64urlEncode(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = b64urlEncode(JSON.stringify({ aud: audience, exp, sub: subject }));
  const unsigned = `${header}.${claims}`;
  // Web Crypto ECDSA P-256 sign() outputs raw 64-byte IEEE P1363 (r || s), directly valid for ES256 JWS.
  const sig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(unsigned))
  );
  return `${unsigned}.${b64urlEncode(sig)}`;
}

async function hmacSha256(keyBytes, dataBytes) {
  const k = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, dataBytes));
}

async function hkdfExpandSingle(prk, infoBytes, length) {
  const t1 = await hmacSha256(prk, concatBytes(infoBytes, new Uint8Array([0x01])));
  return t1.slice(0, length);
}

async function deriveAes128GcmParams({ sharedSecret, uaPublicRaw, asPublicRaw, authSecret, salt }) {
  // RFC 8291 §3.3-3.4 key schedule
  const prkKey = await hmacSha256(authSecret, sharedSecret);
  const keyInfo = concatBytes(te.encode('WebPush: info\0'), uaPublicRaw, asPublicRaw);
  const ikm = await hkdfExpandSingle(prkKey, keyInfo, 32);

  const prk = await hmacSha256(salt, ikm);
  const cekInfo = te.encode('Content-Encoding: aes128gcm\0');
  const nonceInfo = te.encode('Content-Encoding: nonce\0');
  const cek = await hkdfExpandSingle(prk, cekInfo, 16);
  const nonce = await hkdfExpandSingle(prk, nonceInfo, 12);
  return { cek, nonce };
}

export async function encryptWebPushPayload(payloadObjOrStr, { p256dh, auth }) {
  const plainStr = typeof payloadObjOrStr === 'string'
    ? payloadObjOrStr
    : JSON.stringify(payloadObjOrStr);
  const plaintext = te.encode(plainStr);
  const uaPublicRaw = typeof p256dh === 'string' ? b64urlDecode(p256dh) : new Uint8Array(p256dh);
  const authSecret = typeof auth === 'string' ? b64urlDecode(auth) : new Uint8Array(auth);

  if (uaPublicRaw.length !== 65 || uaPublicRaw[0] !== 0x04) {
    throw new Error('Invalid p256dh public key');
  }
  if (authSecret.length !== 16) {
    throw new Error('Invalid auth secret length');
  }

  const uaPubKey = await crypto.subtle.importKey(
    'raw',
    uaPublicRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaPubKey }, asKeyPair.privateKey, 256)
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const { cek, nonce } = await deriveAes128GcmParams({
    sharedSecret, uaPublicRaw, asPublicRaw, authSecret, salt
  });

  // Single record with RFC 8188 delimiter 0x02 (last record)
  const record = concatBytes(plaintext, new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, record)
  );

  // Header: salt (16) || rs (4, uint32 BE = 4096) || idlen (1 = 65) || keyid (65)
  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPublicRaw.length;
  header.set(asPublicRaw, 21);

  return { body: concatBytes(header, ciphertext), salt, asPublicRaw };
}

export async function decryptWebPushPayload(bodyBytes, { subscriberPrivateJwk, subscriberPublicRaw, auth }) {
  const bytes = bodyBytes instanceof Uint8Array ? bodyBytes : new Uint8Array(bodyBytes);
  const salt = bytes.slice(0, 16);
  const idlen = bytes[20];
  const asPublicRaw = bytes.slice(21, 21 + idlen);
  const ciphertext = bytes.slice(21 + idlen);

  const uaPublicRaw = typeof subscriberPublicRaw === 'string'
    ? b64urlDecode(subscriberPublicRaw)
    : new Uint8Array(subscriberPublicRaw);
  const authSecret = typeof auth === 'string' ? b64urlDecode(auth) : new Uint8Array(auth);
  const privJwk = typeof subscriberPrivateJwk === 'string' ? JSON.parse(subscriberPrivateJwk) : subscriberPrivateJwk;

  const uaPrivKey = await crypto.subtle.importKey(
    'jwk',
    { ...privJwk, key_ops: ['deriveBits'], ext: true },
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    ['deriveBits']
  );
  const asPubKey = await crypto.subtle.importKey(
    'raw',
    asPublicRaw,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asPubKey }, uaPrivKey, 256)
  );
  const { cek, nonce } = await deriveAes128GcmParams({
    sharedSecret, uaPublicRaw, asPublicRaw, authSecret, salt
  });

  const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const padded = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aesKey, ciphertext)
  );
  // Strip trailing 0x00 padding and 0x02 delimiter
  let end = padded.length - 1;
  while (end >= 0 && padded[end] === 0x00) end--;
  if (end < 0 || padded[end] !== 0x02) throw new Error('Invalid aes128gcm delimiter');
  return td.decode(padded.slice(0, end));
}

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
]);

const ALLOWED_PUSH_SUFFIXES = [
  '.push.services.mozilla.com',
  '.notify.windows.com',
  '.push.apple.com',
  '.webpush.microsoft.com',
];

const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

export function validateWebPushEndpoint(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'Push endpoint URL required' };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, error: 'Invalid endpoint URL' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'HTTPS endpoint required' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Credentials in push endpoint are not allowed' };
  }
  if (parsed.port && parsed.port !== '443') {
    return { ok: false, error: 'Non-standard push endpoint port is not allowed' };
  }
  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || IPV4_LITERAL_RE.test(host) || host.includes(':') || host.startsWith('[') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost' || host.endsWith('.localhost')) {
    return { ok: false, error: 'Disallowed push endpoint host' };
  }
  if (ALLOWED_PUSH_EXACT_HOSTS.has(host)) {
    return { ok: true, url: parsed };
  }
  for (const suffix of ALLOWED_PUSH_SUFFIXES) {
    if (host.endsWith(suffix)) {
      const prefix = host.slice(0, host.length - suffix.length);
      const labels = prefix.split('.');
      if (labels.length >= 1 && labels.every(lbl => DNS_LABEL_RE.test(lbl))) {
        return { ok: true, url: parsed };
      }
    }
  }
  return { ok: false, error: 'Push endpoint host is not in allowlist' };
}

export async function sendWebPushNotification(
  { endpoint, p256dh, auth },
  payload,
  { vapidPublicKey, vapidPrivateKeyJwk, vapidSubject = 'mailto:bloomday@khaled.app', fetchImpl = fetch } = {}
) {
  const epCheck = validateWebPushEndpoint(endpoint);
  if (!epCheck.ok) {
    return { ok: false, status: 0, gone: false, error: epCheck.error };
  }
  const parsed = epCheck.url;
  if (!vapidPublicKey || !vapidPrivateKeyJwk) {
    return { ok: false, status: 0, gone: false, error: 'VAPID keys not configured' };
  }

  try {
    const jwt = await signVapidJwt({
      audience: parsed.origin,
      subject: vapidSubject,
      privateKeyJwk: vapidPrivateKeyJwk,
      ttlSeconds: 43200
    });
    const { body } = await encryptWebPushPayload(payload, { p256dh, auth });
    const res = await fetchImpl(parsed.toString(), {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Encoding': 'aes128gcm',
        'TTL': '86400',
        'Urgency': 'normal',
        'Authorization': `vapid t=${jwt}, k=${vapidPublicKey}`
      },
      body,
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
  } catch (e) {
    return { ok: false, status: 0, gone: false, error: e?.message || 'push failed' };
  }
}

export async function sendTelegramNotification({ botToken, chatId, title, body, fetchImpl = fetch } = {}) {
  const tok = String(botToken || '').trim();
  const cid = String(chatId || '').trim();
  if (!tok) return { ok: false, status: 0, error: 'Telegram bot not configured' };
  if (!/^-?\d{5,20}$/.test(cid)) return { ok: false, status: 400, error: 'Invalid Telegram chat ID' };

  const text = `${String(title || 'BloomDay ♡').slice(0, 120)}\n\n${String(body || '').slice(0, 3500)}`;
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${encodeURIComponent(tok)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: cid,
        text,
        disable_web_page_preview: true
      }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false, status: 0, error: 'telegram request failed' };
  }
}
