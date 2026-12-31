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
const ERROR_COOLDOWN_MS = 5_000;
const MAX_RR_CREDITS = 128;

const providerStats = new Map();
const rrCredits = new Map();
let rrCursor = 0;

function getProviderWeight(id) {
  const softRpm = BLOOM_PROVIDER_SOFT_RPM[id] || 12;
  // Square-root dampening preserves higher soft-RPM bias (e.g. groq > gemini)
  // while keeping every 3+ equal-latency provider subset balanced (max <= 40.5%).
  return Math.sqrt(Math.max(1, softRpm) / 12);
}

function getOrCreateEntry(providerId) {
  let entry = providerStats.get(providerId);
  if (!entry) {
    entry = {
      events: [],
      ewmaLatencyMs: 0,
      lastStatus: 0,
      lastUsedAt: 0,
      lastErrorAt: 0,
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
  if (ok) {
    entry.lastErrorAt = 0;
  } else {
    entry.lastErrorAt = ts;
  }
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
  rrCredits.clear();
  rrCursor = 0;
}

export function selectBloomAiProviderOrder(
  eligibleIds,
  { now = Date.now(), mode = 'chat', lang = 'ar', deterministicFirst = true, random = Math.random } = {},
) {
  void mode;
  void lang;
  void random;
  if (!Array.isArray(eligibleIds) || eligibleIds.length <= 1) {
    return Array.isArray(eligibleIds) ? [...eligibleIds] : [];
  }
  const ts = Number.isFinite(Number(now)) ? Number(now) : Date.now();
  const candidates = eligibleIds.map((rawId, idx) => {
    const id = String(rawId || '').trim().toLowerCase();
    const entry = providerStats.get(id);
    if (entry) pruneEntry(entry, ts);
    const softRpm = BLOOM_PROVIDER_SOFT_RPM[id] || 12;
    const count60s = entry ? entry.events.length : 0;
    const errorCount60s = entry ? entry.events.reduce((acc, ev) => acc + (ev.ok ? 0 : 1), 0) : 0;
    const util = count60s / softRpm;
    const ewmaMs = entry ? entry.ewmaLatencyMs : 0;
    const inErrorCooldown = Boolean(
      entry && entry.lastErrorAt > 0 && (ts - entry.lastErrorAt) < ERROR_COOLDOWN_MS
      && (entry.lastStatus === 429 || entry.lastStatus >= 500 || errorCount60s >= 2),
    );
    return {
      rawId,
      id,
      idx,
      count60s,
      errorCount60s,
      util,
      ewmaMs,
      weight: getProviderWeight(id),
      inErrorCooldown,
    };
  });

  const totalRecent = candidates.reduce((acc, c) => acc + c.count60s, 0);
  if (deterministicFirst === true && totalRecent === 0) {
    return [...eligibleIds];
  }

  // Only apply soft-RPM backpressure when at least one peer has headroom,
  // preventing saturated windows (e.g. 512-event cap) from freezing traffic on Groq.
  const hasUnderSoftRpm = candidates.some(c => !c.inErrorCooldown && c.util < BACKPRESSURE_UTIL_THRESHOLD);
  let minHealthyEwma = 0;
  for (const c of candidates) {
    if (c.ewmaMs > 0 && !c.inErrorCooldown && !(hasUnderSoftRpm && c.util >= BACKPRESSURE_UTIL_THRESHOLD)) {
      if (minHealthyEwma === 0 || c.ewmaMs < minHealthyEwma) minHealthyEwma = c.ewmaMs;
    }
  }

  for (const c of candidates) {
    const severeErrorRate = c.errorCount60s >= 2 && c.errorCount60s * 4 >= Math.max(1, c.count60s);
    const slowLatency = minHealthyEwma > 0 && c.ewmaMs > minHealthyEwma * 2;
    const softRpmSaturated = hasUnderSoftRpm && c.util >= BACKPRESSURE_UTIL_THRESHOLD;
    if (c.inErrorCooldown) c.tier = 2;
    else if (softRpmSaturated || slowLatency || severeErrorRate) c.tier = 1;
    else c.tier = 0;
  }

  const bestTier = Math.min(...candidates.map(c => c.tier));
  const tierGroups = new Map();
  for (const c of candidates) {
    let group = tierGroups.get(c.tier);
    if (!group) {
      group = [];
      tierGroups.set(c.tier, group);
    }
    group.push(c);
  }

  if (rrCredits.size > MAX_RR_CREDITS) rrCredits.clear();
  const offset = rrCursor % candidates.length;
  const ordered = [];
  for (const tier of [...tierGroups.keys()].sort((a, b) => a - b)) {
    const group = tierGroups.get(tier);
    let totalWeight = 0;
    for (const c of group) {
      const prev = tier === bestTier ? (rrCredits.get(c.id) || 0) : 0;
      c.credit = tier === bestTier ? prev + c.weight : c.weight;
      totalWeight += c.weight;
      if (tier === bestTier) rrCredits.set(c.id, c.credit);
    }
    group.sort((a, b) => {
      if (b.credit !== a.credit) return b.credit - a.credit;
      const ra = (a.idx - offset + candidates.length) % candidates.length;
      const rb = (b.idx - offset + candidates.length) % candidates.length;
      return ra - rb;
    });
    if (tier === bestTier && group.length > 0) {
      const winner = group[0];
      rrCredits.set(winner.id, winner.credit - totalWeight);
    }
    for (const c of group) ordered.push(c.rawId);
  }
  rrCursor = (rrCursor + 1) % 1_000_000;
  return ordered;
}
