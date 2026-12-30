// BloomDay Wave 38 — BD-06-compliant isolate-local adaptive AI load balancer.
// Zero circular imports, zero D1/DO cost. Runs strictly AFTER BD-06 eligibility and circuit breaker gates.

export const BLOOM_PROVIDER_SOFT_RPM = Object.freeze({
  gemini: 12,
  groq: 24,
  freellmapi: 20,
  openrouter: 16,
  zai: 20,
  cohere: 14,
});

const WINDOW_MS = 60_000;
const MAX_TIMESTAMPS_PER_PROVIDER = 512;
const EWMA_ALPHA = 0.25;
const BACKPRESSURE_UTIL_THRESHOLD = 0.85;
const BACKPRESSURE_PENALTY = 10;
const MAX_LATENCY_PENALTY = 0.25;
const LATENCY_NORM_MS = 5000;
const JITTER_SCALE = 0.05;

const providerStats = new Map();

function getOrCreateEntry(providerId) {
  let entry = providerStats.get(providerId);
  if (!entry) {
    entry = {
      events: [],
      ewmaLatencyMs: 0,
      lastStatus: 0,
      lastUsedAt: 0,
    };
    providerStats.set(providerId, entry);
  }
  return entry;
}

function pruneEntry(entry, now) {
  const cutoff = now - WINDOW_MS;
  const events = entry.events;
  if (!events.length) return;
  let dropCount = 0;
  while (dropCount < events.length && events[dropCount].ts <= cutoff) {
    dropCount++;
  }
  if (dropCount > 0) events.splice(0, dropCount);
  if (events.length > MAX_TIMESTAMPS_PER_PROVIDER) {
    events.splice(0, events.length - MAX_TIMESTAMPS_PER_PROVIDER);
  }
}

export function recordBloomProviderUse(
  providerId,
  { now = Date.now(), ok = true, status = 0, latencyMs = 0 } = {},
) {
  const id = String(providerId || '').trim().toLowerCase();
  if (!id) return;
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const entry = getOrCreateEntry(id);
  pruneEntry(entry, ts);
  entry.events.push({ ts, ok: Boolean(ok), status: Number(status || 0) });
  if (entry.events.length > MAX_TIMESTAMPS_PER_PROVIDER) {
    entry.events.splice(0, entry.events.length - MAX_TIMESTAMPS_PER_PROVIDER);
  }
  const lat = Number(latencyMs);
  if (Number.isFinite(lat) && lat > 0) {
    entry.ewmaLatencyMs = entry.ewmaLatencyMs > 0
      ? entry.ewmaLatencyMs * (1 - EWMA_ALPHA) + lat * EWMA_ALPHA
      : lat;
  }
  entry.lastStatus = Number(status || 0);
  entry.lastUsedAt = ts;
}

export function getBloomProviderLoadSnapshot(now = Date.now()) {
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const ids = new Set([...Object.keys(BLOOM_PROVIDER_SOFT_RPM), ...providerStats.keys()]);
  const out = {};
  for (const id of ids) {
    const entry = providerStats.get(id);
    if (entry) pruneEntry(entry, ts);
    const softRpm = BLOOM_PROVIDER_SOFT_RPM[id] || 12;
    const count60s = entry ? entry.events.length : 0;
    const errorCount60s = entry ? entry.events.reduce((acc, ev) => acc + (ev.ok ? 0 : 1), 0) : 0;
    out[id] = {
      count60s,
      errorCount60s,
      softRpm,
      util: count60s / softRpm,
      ewmaLatencyMs: entry ? Math.round(entry.ewmaLatencyMs) : 0,
      lastStatus: entry ? entry.lastStatus : 0,
    };
  }
  return out;
}

export function resetBloomAiLoadBalancerForTest() {
  providerStats.clear();
}

export function selectBloomAiProviderOrder(
  eligibleIds,
  { now = Date.now(), mode = 'chat', lang = 'ar', deterministicFirst = true, random = Math.random } = {},
) {
  void mode;
  void lang;
  if (!Array.isArray(eligibleIds) || eligibleIds.length <= 1) {
    return Array.isArray(eligibleIds) ? [...eligibleIds] : [];
  }
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  let totalRecent = 0;
  for (const rawId of eligibleIds) {
    const id = String(rawId || '').trim().toLowerCase();
    const entry = providerStats.get(id);
    if (!entry) continue;
    pruneEntry(entry, ts);
    totalRecent += entry.events.length;
  }
  if (deterministicFirst === true && totalRecent === 0) {
    return [...eligibleIds];
  }
  const scored = eligibleIds.map((rawId, idx) => {
    const id = String(rawId || '').trim().toLowerCase();
    const entry = providerStats.get(id);
    const softRpm = BLOOM_PROVIDER_SOFT_RPM[id] || 12;
    const count60s = entry ? entry.events.length : 0;
    const util = count60s / softRpm;
    const backpressure = util >= BACKPRESSURE_UTIL_THRESHOLD ? BACKPRESSURE_PENALTY : 0;
    const ewmaMs = entry ? entry.ewmaLatencyMs : 0;
    const latPenalty = ewmaMs > 0 ? Math.min(1.0, ewmaMs / LATENCY_NORM_MS) * MAX_LATENCY_PENALTY : 0;
    const randVal = Number(random());
    const jitter = (Number.isFinite(randVal) ? randVal : 0) * JITTER_SCALE;
    return { rawId, idx, score: util + backpressure + latPenalty + jitter };
  });
  scored.sort((a, b) => a.score - b.score || a.idx - b.idx);
  return scored.map(item => item.rawId);
}
