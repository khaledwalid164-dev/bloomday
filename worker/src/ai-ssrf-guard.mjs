// WHATWG URL canonicalizes alternate numeric IPv4 spellings and compresses IPv6.
const normalizeHost = host => host.replace(/\.+$/, '').toLowerCase();

function publicHttpsUrl(raw) {
  if (typeof raw !== 'string' && !(raw instanceof URL)) return null;
  let url;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  // Reparse after stripping dots: "0177.1.." becomes the loopback IPv4 address.
  url.hostname = normalizeHost(url.hostname);
  const host = url.hostname;
  if (!host || host.endsWith('.') || host.includes('..') ||
      /(?:^|\.)(?:localhost|local|internal|arpa)$/.test(host)) return null;
  if (host.startsWith('[')) {
    // Only global unicast (2000::/3). Exclude transition ranges that can
    // tunnel IPv4, in addition to mapped, local and link-local addresses.
    if (!/^\[[23][0-9a-f]{3}:/.test(host) ||
        /^\[(?:2002:|2001:0*:)/.test(host)) return null;
  } else if (/^[\d.]+$/.test(host)) {
    const [a, b] = host.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || host === '168.63.129.16') return null;
  }
  return url;
}

export function isAllowedHttpsHost(rawUrl, allowedHosts) {
  const url = publicHttpsUrl(rawUrl);
  if (!url || !(Array.isArray(allowedHosts) || allowedHosts instanceof Set)) return false;
  for (const host of allowedHosts) {
    if (typeof host === 'string' && normalizeHost(host) === url.hostname) return true;
  }
  return false;
}

export function isAllowedFreeLlmApiUrl(rawUrl) {
  return typeof rawUrl === 'string' && !!publicHttpsUrl(rawUrl);
}

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

export async function safeFetchWithRevalidatedRedirects(url, init, allowedHosts, maxRedirects = 3, fetchImpl = fetch) {
  if (!Number.isSafeInteger(maxRedirects) || maxRedirects < 0) throw new Error('invalid_redirect_limit');
  let current = publicHttpsUrl(url);
  let request = { ...init, redirect: 'manual', credentials: 'omit' };
  for (let hops = 0; ; hops++) {
    if (!current || !isAllowedHttpsHost(current, allowedHosts)) throw new Error('blocked_host');
    const response = await fetchImpl(current.href, request);
    if (!redirectStatuses.has(response.status)) return response;
    await response.body?.cancel?.();
    const location = response.headers?.get?.('location');
    if (!location || hops >= maxRedirects) throw new Error('blocked_redirect');
    let next;
    try { next = publicHttpsUrl(new URL(location, current)); } catch { /* Reject malformed locations. */ }
    if (!next || !isAllowedHttpsHost(next, allowedHosts)) throw new Error('blocked_redirect');
    const method = (request.method || 'GET').toUpperCase();
    const toGet = (response.status === 303 && method !== 'HEAD') ||
      ([301, 302].includes(response.status) && method === 'POST');
    if (next.origin !== current.origin || toGet) {
      // Never replay a prompt, upload, custom credentials or cookies to a
      // different origin, even if both hosts are trusted destinations.
      if (!toGet && (request.body != null || !['GET', 'HEAD'].includes(method))) {
        throw new Error('blocked_redirect');
      }
      request = { method: toGet ? 'GET' : method, signal: request.signal, redirect: 'manual', credentials: 'omit' };
    }
    current = next;
  }
}
