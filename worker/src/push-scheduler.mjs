// BloomDay Wave 37 Push Scheduler — extracted from worker/src/index.mjs (zero cycles).
// Eliminates idle D1 cursor writes (96 -> 0/day when idle) and N+1 push_reminders_queue SELECTs
// while strictly preserving S1 atomic due_slot_key reservation, S2 inclusive grace window,
// quiet hours, wraparound cursor fairness, and neutral lock-screen push payloads.
import { ensureExtendedSchema } from './cf-quota-shield.mjs';
import { sendWebPushNotification, sendTelegramNotification } from './webpush.mjs';
import { parseStrictNumber } from './provider-registry.mjs';

const DEFAULT_PUSH_GRACE_WINDOW_MIN = 20;
const DEFAULT_PUSH_PAGE_SIZE = 200;
const DEFAULT_PUSH_MAX_SUBS_PER_TICK = 5000;
const DEFAULT_PUSH_MAX_SUBREQUESTS_PER_TICK = 40;
const REMINDERS_BATCH_IDS_CHUNK = 80;
const DEFAULT_OUTBOX_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_OUTBOX_ATTEMPTS = 3;
const MAX_DTF_CACHE = 64;
const RETENTION_BATCH_LIMIT = 500;
const DTF_CACHE = new Map();
const LAST_PRUNED_HOUR_BY_DB = new WeakMap();

const OUTBOX_SCHEMA_DBS = new WeakSet();
const PUSH_DUE_OUTBOX_DDL = `CREATE TABLE IF NOT EXISTS push_due_outbox (
  outbox_key TEXT PRIMARY KEY,
  sub_id TEXT NOT NULL,
  reminder_id TEXT NOT NULL,
  day_key TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  last_error TEXT,
  updated_at INTEGER NOT NULL
)`;
const PUSH_DUE_OUTBOX_IDX_DDL =
  `CREATE INDEX IF NOT EXISTS idx_push_due_outbox_status_due ON push_due_outbox(status, due_at ASC, outbox_key ASC)`;
const PUSH_UPDATED_ID_IDX_DDL =
  `CREATE INDEX IF NOT EXISTS idx_push_updated_id ON push_subscriptions(updated_at, id)`;

async function ensureDueOutboxTable(db) {
  if (!db || typeof db.prepare !== 'function' || OUTBOX_SCHEMA_DBS.has(db)) return;
  let hasOutbox = false;
  let hasPushUpdatedIdx = false;
  try {
    const chk = await db.prepare(
      `SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'push_due_outbox'`
    ).first();
    hasOutbox = Boolean(chk?.ok);
    const idxChk = await db.prepare(
      `SELECT 1 AS ok FROM sqlite_master WHERE type = 'index' AND name = 'idx_push_updated_id'`
    ).first();
    hasPushUpdatedIdx = Boolean(idxChk?.ok);
  } catch {
    // Proceed to idempotent DDL on mocks without sqlite_master
  }
  if (!hasOutbox) {
    await db.prepare(PUSH_DUE_OUTBOX_DDL).run();
    try {
      await db.prepare(PUSH_DUE_OUTBOX_IDX_DDL).run();
    } catch { /* Non-fatal if mocked DB omits index DDL */ }
  }
  if (!hasPushUpdatedIdx) {
    try {
      await db.prepare(PUSH_UPDATED_ID_IDX_DDL).run();
    } catch { /* Non-fatal if push_subscriptions is absent in minimal unit tests */ }
  }
  OUTBOX_SCHEMA_DBS.add(db);
}

async function runBatchOrSeq(db, stmts) {
  if (!stmts.length) return [];
  if (typeof db.batch === 'function' && stmts.length > 1) {
    return db.batch(stmts);
  }
  const out = [];
  for (const st of stmts) out.push(await st.run());
  return out;
}

async function loadExistingSlotKeys(db, slotKeys) {
  const existing = new Set();
  const unique = [...new Set(slotKeys.filter(Boolean))];
  if (!unique.length) return existing;
  for (let i = 0; i < unique.length; i += REMINDERS_BATCH_IDS_CHUNK) {
    const chunk = unique.slice(i, i + REMINDERS_BATCH_IDS_CHUNK);
    const placeholders = chunk.map(() => '?').join(',');
    try {
      const res = await db.prepare(
        `SELECT due_slot_key FROM push_dispatch_slots WHERE due_slot_key IN (${placeholders})`
      ).bind(...chunk).all();
      for (const r of (res?.results || [])) {
        if (r?.due_slot_key) existing.add(String(r.due_slot_key));
      }
    } catch { /* Fall back to INSERT OR IGNORE atomic guard */ }
  }
  return existing;
}

async function loadExistingOutboxKeys(db, outboxKeys) {
  const existing = new Set();
  const unique = [...new Set(outboxKeys.filter(Boolean))];
  if (!unique.length) return existing;
  for (let i = 0; i < unique.length; i += REMINDERS_BATCH_IDS_CHUNK) {
    const chunk = unique.slice(i, i + REMINDERS_BATCH_IDS_CHUNK);
    const placeholders = chunk.map(() => '?').join(',');
    try {
      const res = await db.prepare(
        `SELECT outbox_key FROM push_due_outbox WHERE outbox_key IN (${placeholders})`
      ).bind(...chunk).all();
      for (const r of (res?.results || [])) {
        if (r?.outbox_key) existing.add(String(r.outbox_key));
      }
    } catch {
      // Table may not exist yet on legacy DBs; caller runs ensureDueOutboxTable before insert.
      return existing;
    }
  }
  return existing;
}

async function loadSubscriptionsByIds(db, subIds) {
  const byId = new Map();
  const unique = [...new Set(subIds.filter(Boolean))];
  if (!unique.length) return byId;
  for (let i = 0; i < unique.length; i += REMINDERS_BATCH_IDS_CHUNK) {
    const chunk = unique.slice(i, i + REMINDERS_BATCH_IDS_CHUNK);
    const placeholders = chunk.map(() => '?').join(',');
    const res = await db.prepare(
      `SELECT * FROM push_subscriptions WHERE id IN (${placeholders})`
    ).bind(...chunk).all();
    for (const s of (res?.results || [])) {
      if (s?.id) byId.set(String(s.id), s);
    }
  }
  return byId;
}

function parseJsonSafe(raw, fallback) {
  if (typeof raw !== 'string') return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

function getAffectedRows(runResult) {
  if (!runResult || typeof runResult !== 'object') return 0;
  if (typeof runResult?.meta?.changes === 'number') return runResult.meta.changes;
  if (typeof runResult?.changes === 'number') return runResult.changes;
  return 0;
}

function getCachedDateTimeFormatter(tz, variant) {
  const safeTz = tz || 'UTC';
  const key = `${safeTz}|${variant}`;
  const cached = DTF_CACHE.get(key);
  if (cached) {
    // Refresh recency for simple LRU eviction.
    DTF_CACHE.delete(key);
    DTF_CACHE.set(key, cached);
    return cached;
  }
  const fmt = variant === 'validate'
    ? new Intl.DateTimeFormat('en-US', { timeZone: safeTz })
    : new Intl.DateTimeFormat('en-GB', {
        timeZone: safeTz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false,
      });
  if (DTF_CACHE.size >= MAX_DTF_CACHE) {
    const oldest = DTF_CACHE.keys().next().value;
    if (oldest !== undefined) DTF_CACHE.delete(oldest);
  }
  DTF_CACHE.set(key, fmt);
  return fmt;
}

export function localTimeParts(tz, nowDate = new Date()) {
  let partsFmt;
  try {
    partsFmt = getCachedDateTimeFormatter(tz || 'UTC', 'parts');
  } catch {
    partsFmt = getCachedDateTimeFormatter('UTC', 'parts');
  }
  const parts = partsFmt.formatToParts(nowDate);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  const h = Number(map.hour) === 24 ? 0 : Number(map.hour || 0);
  const mi = Number(map.minute || 0);
  return {
    dayKey: `${map.year}-${map.month}-${map.day}`,
    h,
    mi,
    totalMin: h * 60 + mi,
  };
}

export function parseHHMM(str, fallbackMin) {
  const m = String(str || '').match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!m) return fallbackMin;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function isWithinQuietHours(nowMin, quietStartStr, quietEndStr) {
  const qs = parseHHMM(quietStartStr, 23 * 60);
  const qe = parseHHMM(quietEndStr, 7 * 60 + 30);
  if (qs === qe) return false;
  if (qs < qe) return nowMin >= qs && nowMin < qe;
  return nowMin >= qs || nowMin < qe;
}

export function shiftDayKey(dayKey, deltaDays) {
  const m = String(dayKey || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dayKey;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  return d.toISOString().slice(0, 10);
}

export function composeNeutralLockScreenNudge(lang = 'ar') {
  return lang === 'en'
    ? { title: 'BloomDay', body: 'You have a gentle scheduled check-in waiting inside BloomDay.' }
    : { title: 'BloomDay', body: 'لديكِ تذكير لطيف مجدول داخل تطبيق BloomDay.' };
}

export async function syncRemindersQueueForUser(db, hash, reminders, nowMs) {
  if (!Array.isArray(reminders)) return;
  const subsRes = await db.prepare('SELECT id FROM push_subscriptions WHERE sync_id_hash = ?').bind(hash).all();
  const subs = subsRes?.results || [];
  for (const s of subs) {
    const stmts = [db.prepare('DELETE FROM push_reminders_queue WHERE sub_id = ?').bind(s.id)];
    for (let i = 0; i < reminders.length; i++) {
      const rem = reminders[i];
      if (!rem || typeof rem !== 'object') continue;
      const rid = String(rem.id || `rem_${i}`).slice(0, 80);
      stmts.push(
        db.prepare(
          `INSERT INTO push_reminders_queue (sub_id, sync_id_hash, reminder_id, reminder_json, time_hhmm, enabled, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(sub_id, reminder_id) DO UPDATE SET
             reminder_json = excluded.reminder_json,
             time_hhmm = excluded.time_hhmm,
             enabled = excluded.enabled,
             updated_at = excluded.updated_at`
        ).bind(s.id, hash, rid, JSON.stringify(rem), String(rem.time || '').slice(0, 5), rem.enabled ? 1 : 0, nowMs),
      );
    }
    if (typeof db.batch === 'function' && stmts.length > 1) {
      await db.batch(stmts);
    } else {
      for (const st of stmts) await st.run();
    }
  }
}

async function loadRemindersBatchBySubId(db, subIds) {
  const bySub = new Map();
  if (!subIds.length) return bySub;
  for (let i = 0; i < subIds.length; i += REMINDERS_BATCH_IDS_CHUNK) {
    const chunk = subIds.slice(i, i + REMINDERS_BATCH_IDS_CHUNK);
    const placeholders = chunk.map(() => '?').join(',');
    try {
      const qRows = await db.prepare(
        `SELECT sub_id, reminder_json FROM push_reminders_queue WHERE sub_id IN (${placeholders}) ORDER BY sub_id ASC, reminder_id ASC`
      ).bind(...chunk).all();
      for (const r of (qRows?.results || [])) {
        const parsed = parseJsonSafe(r.reminder_json, null);
        if (!parsed) continue;
        let list = bySub.get(r.sub_id);
        if (!list) { list = []; bySub.set(r.sub_id, list); }
        list.push(parsed);
      }
    } catch {
      // Fallback to per-row s.reminders_json when queue table unavailable
    }
  }
  return bySub;
}

function permanentFailure(r) {
  return r.gone === true || [400, 403, 404, 410].includes(r.status)
    || /Invalid (?:Telegram chat ID|endpoint URL)|HTTPS endpoint required/i.test(r.error || '');
}

export async function runDueNudges(env, {
  now = new Date(),
  fetchImpl = fetch,
  graceWindowMin = undefined,
  pageSize = DEFAULT_PUSH_PAGE_SIZE,
  maxSubsPerTick = DEFAULT_PUSH_MAX_SUBS_PER_TICK,
  maxSubrequests = undefined,
  pruneRetention = false,
  deliveryPolicy = 'single_device',
} = {}) {
  if (!env?.DB) return { checked: 0, sent: 0 };
  await ensureExtendedSchema(env.DB);

  const safeGrace = Math.max(0, Math.min(120, Math.floor(parseStrictNumber(graceWindowMin ?? env?.BLOOM_PUSH_GRACE_WINDOW_MIN, DEFAULT_PUSH_GRACE_WINDOW_MIN))));
  const safePageSize = Math.max(1, Math.min(500, Math.floor(Number(pageSize) || DEFAULT_PUSH_PAGE_SIZE)));
  const safeMaxSubs = Math.max(safePageSize, Math.floor(Number(maxSubsPerTick) || DEFAULT_PUSH_MAX_SUBS_PER_TICK));
  const cursorId = 'default';
  const safeMaxSubrequests = Math.max(1, Math.min(45, Math.floor(parseStrictNumber(
    maxSubrequests ?? env?.BLOOM_PUSH_MAX_SUBREQUESTS, DEFAULT_PUSH_MAX_SUBREQUESTS_PER_TICK,
  ))));
  let subrequestsUsed = 0;
  let stoppedOnSubrequestCap = false;
  const countedFetch = (...args) => {
    subrequestsUsed++;
    return fetchImpl(...args);
  };

  let savedCursor = null;
  let prefetchedFirstPage = null;
  if (typeof env.DB.batch === 'function') {
    try {
      const [cursorBatchRes, firstPageBatchRes] = await env.DB.batch([
        env.DB.prepare(
          'SELECT last_updated_at, last_sub_id FROM push_scheduler_cursor WHERE cursor_id = ?'
        ).bind(cursorId),
        env.DB.prepare(
          'SELECT * FROM push_subscriptions ORDER BY updated_at ASC, id ASC LIMIT ?'
        ).bind(safePageSize),
      ]);
      savedCursor = cursorBatchRes?.results?.[0] ?? null;
      prefetchedFirstPage = firstPageBatchRes ?? null;
    } catch {
      savedCursor = await env.DB.prepare(
        'SELECT last_updated_at, last_sub_id FROM push_scheduler_cursor WHERE cursor_id = ?'
      ).bind(cursorId).first().catch(() => null);
    }
  } else {
    savedCursor = await env.DB.prepare(
      'SELECT last_updated_at, last_sub_id FROM push_scheduler_cursor WHERE cursor_id = ?'
    ).bind(cursorId).first().catch(() => null);
  }

  let persistedUpdatedAt = Number(savedCursor?.last_updated_at || 0);
  let persistedSubId = String(savedCursor?.last_sub_id || '');
  let scanCompletedUpdatedAt = persistedUpdatedAt;
  let scanCompletedSubId = persistedSubId;
  const scanCursor = { updatedAt: persistedUpdatedAt, subId: persistedSubId };
  const canWrap = Boolean(persistedUpdatedAt || persistedSubId);
  let wrappedOnce = false;
  let scanWrapPending = false;
  let checked = 0;
  let enqueued = 0;
  let sent = 0;
  let pendingCount = 0;
  const seenSubIds = new Set();
  const nowMs = now.getTime();
  const nowMinuteMs = Math.floor(nowMs / 60_000) * 60_000;

  // Phase 1: Zero-subrequest due scan — persist ALL due reminders inside the grace window
  // into durable push_due_outbox before any external fetch calls occur.
  while (checked < safeMaxSubs) {
    const remaining = Math.min(safePageSize, safeMaxSubs - checked);
    let pageRes;
    if (scanCursor.updatedAt > 0 || scanCursor.subId) {
      prefetchedFirstPage = null;
      pageRes = await env.DB.prepare(
        `SELECT * FROM push_subscriptions
         WHERE updated_at > ? OR (updated_at = ? AND id > ?)
         ORDER BY updated_at ASC, id ASC
         LIMIT ?`
      ).bind(scanCursor.updatedAt, scanCursor.updatedAt, scanCursor.subId, remaining).all();
    } else if (prefetchedFirstPage && remaining === safePageSize) {
      pageRes = prefetchedFirstPage;
      prefetchedFirstPage = null;
    } else {
      prefetchedFirstPage = null;
      pageRes = await env.DB.prepare(
        'SELECT * FROM push_subscriptions ORDER BY updated_at ASC, id ASC LIMIT ?'
      ).bind(remaining).all();
    }

    const page = pageRes?.results || [];
    // Batch-fetch push_reminders_queue for active (non-quiet-hours) subscriptions on this page (eliminates N+1!)
    const entries = [];
    const activeIds = [];
    for (const s of page) {
      scanCursor.updatedAt = Number(s.updated_at || 0);
      scanCursor.subId = String(s.id || '');
      if (seenSubIds.has(scanCursor.subId)) break;
      seenSubIds.add(scanCursor.subId);
      const { dayKey, totalMin } = localTimeParts(s.tz || 'UTC', now);
      const quiet = isWithinQuietHours(totalMin, s.quiet_start || '23:00', s.quiet_end || '07:30');
      entries.push({ s, dayKey, totalMin, quiet });
      if (!quiet) activeIds.push(s.id);
    }

    const remindersBySub = await loadRemindersBatchBySubId(env.DB, activeIds);
    const pageCandidates = [];

    for (const { s, dayKey, totalMin, quiet } of entries) {
      checked++;
      scanCompletedUpdatedAt = Number(s.updated_at || 0);
      scanCompletedSubId = String(s.id || '');
      if (quiet) continue;

      const webPush = Boolean(s.endpoint && s.p256dh && s.auth && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
      const telegram = Boolean(s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN);
      if (!webPush && !telegram) continue;

      let reminders = remindersBySub.get(s.id) || [];
      if (!reminders.length) {
        const parsed = parseJsonSafe(s.reminders_json, []);
        reminders = Array.isArray(parsed) ? parsed : [];
      }

      const candidates = [];
      for (const rem of reminders) {
        if (!rem || !rem.enabled || !rem.time) continue;
        const rMin = parseHHMM(rem.time, -999);
        if (rMin < 0) continue;
        let diff = totalMin - rMin;
        let schedDay = dayKey;
        if (diff < 0 && totalMin + 1440 - rMin <= safeGrace) {
          diff = totalMin + 1440 - rMin;
          schedDay = shiftDayKey(dayKey, -1);
        }
        // S2: Inclusive grace window captures late cron ticks (+15 min) once instead of dropping.
        if (diff >= 0 && diff <= safeGrace) {
          const remId = String(rem.id ?? '');
          candidates.push({
            key: `rem:${remId}`,
            reminderId: remId,
            scheduledDay: schedDay,
            scheduledMin: rMin,
            diff,
          });
        }
      }

      if (Number(s.proactive_enabled) === 1) {
        const careMin = 15 * 60;
        const careDiff = totalMin - careMin;
        if (careDiff >= 0 && careDiff <= safeGrace) {
          candidates.push({
            key: 'proactive:care15',
            reminderId: 'proactive:care15',
            scheduledDay: dayKey,
            scheduledMin: careMin,
            diff: careDiff,
          });
        }
      }

      for (const c of candidates) {
        const slotKey = deliveryPolicy === 'all_devices'
          ? `${s.sync_id_hash}|${s.id}|${c.key}|${c.scheduledDay}`
          : `${s.sync_id_hash}|${c.key}|${c.scheduledDay}`;
        const dueAt = nowMinuteMs - c.diff * 60_000;
        const msg = composeNeutralLockScreenNudge(s.lang || 'ar');
        pageCandidates.push({
          outboxKey: `${s.id}|${c.reminderId}|${c.scheduledDay}`,
          subId: String(s.id),
          reminderId: c.reminderId,
          dayKey: c.scheduledDay,
          dueAt,
          expiresAt: dueAt + DEFAULT_OUTBOX_TTL_MS,
          slotKey,
          payloadJson: JSON.stringify({
            slotKey,
            nudgeKey: c.key,
            scheduledDay: c.scheduledDay,
            scheduledMin: c.scheduledMin,
            lang: s.lang || 'ar',
            deliveryPolicy,
            syncIdHash: s.sync_id_hash,
            subUpdatedAt: Number(s.updated_at || 0),
            title: msg.title,
            body: msg.body,
            tag: `bloomday-${c.key}`,
            url: './?open=today',
          }),
        });
      }
    }

    if (pageCandidates.length > 0) {
      const existingSlots = await loadExistingSlotKeys(env.DB, pageCandidates.map(c => c.slotKey));
      const slotFiltered = pageCandidates.filter(c => !existingSlots.has(c.slotKey));
      if (slotFiltered.length > 0) {
        // Avoid repeated INSERT OR IGNORE storms across ticks for already-queued outbox rows.
        const existingOutbox = await loadExistingOutboxKeys(env.DB, slotFiltered.map(c => c.outboxKey));
        const toEnqueue = slotFiltered.filter(c => !existingOutbox.has(c.outboxKey));
        if (toEnqueue.length > 0) {
          await ensureDueOutboxTable(env.DB);
          for (let i = 0; i < toEnqueue.length; i += REMINDERS_BATCH_IDS_CHUNK) {
            const chunk = toEnqueue.slice(i, i + REMINDERS_BATCH_IDS_CHUNK);
            const stmts = chunk.map(c => env.DB.prepare(
              `INSERT OR IGNORE INTO push_due_outbox
                 (outbox_key, sub_id, reminder_id, day_key, due_at, expires_at, payload_json, attempts, status, last_error, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'pending', NULL, ?)`
            ).bind(c.outboxKey, c.subId, c.reminderId, c.dayKey, c.dueAt, c.expiresAt, c.payloadJson, nowMs));
            const results = await runBatchOrSeq(env.DB, stmts);
            for (const r of results) enqueued += getAffectedRows(r);
          }
        }
      }
    }

    if (entries.length < page.length) break;
    if (page.length < remaining) {
      if (!canWrap || wrappedOnce) break;
      wrappedOnce = true;
      scanWrapPending = true;
      scanCursor.updatedAt = 0;
      scanCursor.subId = '';
    }
  }

  // Phase 2: Durable outbox drain — expire stale rows, then send oldest pending rows
  // bounded by safeMaxSubrequests with S1 atomic push_dispatch_slots idempotency.
  let outboxAvailable = false;
  let lastDeliveredUpdatedAt = 0;
  let lastDeliveredSubId = '';
  if (checked > 0) {
    try {
      await env.DB.prepare(
        `UPDATE push_due_outbox SET status = 'expired', updated_at = ? WHERE status = 'pending' AND expires_at < ?`
      ).bind(nowMs, nowMs).run();
      outboxAvailable = true;
    } catch {
      outboxAvailable = false;
    }
  }

  if (outboxAvailable) {
    let drainDueAt = -1;
    let drainOutboxKey = '';
    drainLoop: while (subrequestsUsed < safeMaxSubrequests) {
      const batchLimit = Math.min(200, Math.max(safeMaxSubrequests - subrequestsUsed + 20, 40));
      let pendingRes;
      if (drainDueAt >= 0) {
        pendingRes = await env.DB.prepare(
          `SELECT * FROM push_due_outbox
           WHERE status = 'pending' AND (due_at > ? OR (due_at = ? AND outbox_key > ?))
           ORDER BY due_at ASC, outbox_key ASC
           LIMIT ?`
        ).bind(drainDueAt, drainDueAt, drainOutboxKey, batchLimit).all();
      } else {
        pendingRes = await env.DB.prepare(
          `SELECT * FROM push_due_outbox
           WHERE status = 'pending'
           ORDER BY due_at ASC, outbox_key ASC
           LIMIT ?`
        ).bind(batchLimit).all();
      }
      const rows = pendingRes?.results || [];
      if (!rows.length) break;

      const subsById = await loadSubscriptionsByIds(env.DB, rows.map(r => r.sub_id));

      for (const row of rows) {
        drainDueAt = Number(row.due_at || 0);
        drainOutboxKey = String(row.outbox_key || '');
        const meta = parseJsonSafe(row.payload_json, {}) || {};
        const s = subsById.get(String(row.sub_id));
        if (!s) {
          await env.DB.prepare(
            `UPDATE push_due_outbox SET status = 'cancelled', last_error = 'subscription_missing', updated_at = ? WHERE outbox_key = ?`
          ).bind(nowMs, drainOutboxKey).run();
          continue;
        }

        const webPush = Boolean(s.endpoint && s.p256dh && s.auth && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
        const telegram = Boolean(s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN);
        const neededFetches = Number(webPush) + Number(telegram);
        if (!neededFetches) {
          await env.DB.prepare(
            `UPDATE push_due_outbox SET status = 'cancelled', last_error = 'channel_unconfigured', updated_at = ? WHERE outbox_key = ?`
          ).bind(nowMs, drainOutboxKey).run();
          continue;
        }
        if (subrequestsUsed + neededFetches > safeMaxSubrequests) {
          stoppedOnSubrequestCap = true;
          break drainLoop;
        }

        const rowPolicy = meta.deliveryPolicy || deliveryPolicy;
        const nudgeKey = meta.nudgeKey || (String(row.reminder_id).startsWith('proactive:') ? String(row.reminder_id) : `rem:${row.reminder_id}`);
        const scheduledDay = meta.scheduledDay || row.day_key;
        const scheduledMin = Number(meta.scheduledMin || 0);
        const slotKey = meta.slotKey || (rowPolicy === 'all_devices'
          ? `${s.sync_id_hash}|${s.id}|${nudgeKey}|${scheduledDay}`
          : `${s.sync_id_hash}|${nudgeKey}|${scheduledDay}`);
        const nudgeId = crypto.randomUUID();

        // S1: Atomic unique due-slot reservation BEFORE calling push sender.
        const slotRes = await env.DB.prepare(
          `INSERT OR IGNORE INTO push_dispatch_slots
             (due_slot_key, subscription_id, sync_id_hash, nudge_key, scheduled_day, scheduled_min, status, reserved_at)
           VALUES (?, ?, ?, ?, ?, ?, 'reserved', ?)`
        ).bind(slotKey, s.id, s.sync_id_hash, nudgeKey, scheduledDay, scheduledMin, nowMs).run();
        if (getAffectedRows(slotRes) === 0) {
          // Only mark deduped if the winning slot already finished; leave 'pending' if another tick is mid-flight.
          await env.DB.prepare(
            `UPDATE push_due_outbox SET status = 'deduped', updated_at = ?
             WHERE outbox_key = ? AND status = 'pending'
               AND EXISTS (SELECT 1 FROM push_dispatch_slots WHERE due_slot_key = ? AND status IN ('sent', 'permanent_fail', 'deduped'))`
          ).bind(nowMs, drainOutboxKey, slotKey).run();
          continue;
        }

        const msg = composeNeutralLockScreenNudge(meta.lang || s.lang || 'ar');
        let nudgeReserved = true;
        if (rowPolicy !== 'all_devices') {
          const resv = await env.DB.prepare(
            `INSERT OR IGNORE INTO proactive_nudges
               (id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status)
             VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, 'reserved')`
          ).bind(nudgeId, s.sync_id_hash, nudgeKey, msg.title, msg.body, scheduledDay, nowMs).run();
          if (getAffectedRows(resv) === 0) {
            nudgeReserved = false;
            await runBatchOrSeq(env.DB, [
              env.DB.prepare('UPDATE push_dispatch_slots SET status = ?, completed_at = ? WHERE due_slot_key = ?')
                .bind('deduped', nowMs, slotKey),
              env.DB.prepare(`UPDATE push_due_outbox SET status = 'deduped', updated_at = ? WHERE outbox_key = ?`)
                .bind(nowMs, drainOutboxKey),
            ]);
            continue;
          }
        }

        // Neutral lock-screen push payload (no sensitive habit, appointment, or cycle details).
        const payload = JSON.stringify({
          title: msg.title,
          body: msg.body,
          tag: `bloomday-${nudgeKey}`,
          url: './?open=today',
        });

        let deliveredChannel = '';
        let subGone = false;
        let attemptedChannels = 0;
        let permanentFailures = 0;
        let lastError = '';
        if (webPush) {
          const r = await sendWebPushNotification(
            { endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth },
            payload,
            {
              vapidPublicKey: env.VAPID_PUBLIC_KEY,
              vapidPrivateKeyJwk: env.VAPID_PRIVATE_KEY,
              vapidSubject: env.VAPID_SUBJECT || 'mailto:khaledwalid164@gmail.com',
              fetchImpl: countedFetch,
            },
          );
          attemptedChannels++;
          if (permanentFailure(r)) permanentFailures++;
          if (r.ok) deliveredChannel = 'webpush';
          else if (r.error || r.status) lastError = String(r.error || `http_${r.status}`).slice(0, 200);
          if (r.gone) subGone = true;
        }
        if (telegram) {
          const r = await sendTelegramNotification({
            botToken: env.TELEGRAM_BOT_TOKEN,
            chatId: s.telegram_chat_id,
            title: msg.title,
            body: msg.body,
            fetchImpl: countedFetch,
          });
          attemptedChannels++;
          if (permanentFailure(r)) permanentFailures++;
          if (r.ok) deliveredChannel = deliveredChannel ? 'both' : 'telegram';
          else if (r.error || r.status) lastError = String(r.error || `http_${r.status}`).slice(0, 200);
        }

        if (deliveredChannel) {
          // Keep push_dispatch_slots UPDATE first and proactive_nudges second in batch.
          const postSendStmts = [
            env.DB.prepare(
              'UPDATE push_dispatch_slots SET status = ?, completed_at = ? WHERE due_slot_key = ?'
            ).bind('sent', nowMs, slotKey),
          ];
          if (nudgeReserved && rowPolicy !== 'all_devices') {
            postSendStmts.push(
              env.DB.prepare(
                `UPDATE proactive_nudges SET channel = ?, status = 'sent', sent_at = ? WHERE id = ?`
              ).bind(deliveredChannel, nowMs, nudgeId),
            );
          } else {
            postSendStmts.push(
              env.DB.prepare(
                `INSERT OR IGNORE INTO proactive_nudges
                   (id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent')`
              ).bind(nudgeId, s.sync_id_hash, nudgeKey, deliveredChannel, msg.title, msg.body, scheduledDay, nowMs),
            );
          }
          postSendStmts.push(
            env.DB.prepare(
              `UPDATE push_due_outbox SET status = 'sent', attempts = attempts + 1, last_error = NULL, updated_at = ? WHERE outbox_key = ?`
            ).bind(nowMs, drainOutboxKey),
          );
          if (subGone) {
            postSendStmts.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
            subsById.delete(String(s.id));
          }
          await runBatchOrSeq(env.DB, postSendStmts);
          sent++;
          lastDeliveredUpdatedAt = Number(s.updated_at || 0);
          lastDeliveredSubId = String(s.id || '');
        } else {
          const nextAttempts = Number(row.attempts || 0) + 1;
          const isPermanent = attemptedChannels > 0 && permanentFailures === attemptedChannels;
          const failStmts = [];
          if (isPermanent || nextAttempts >= MAX_OUTBOX_ATTEMPTS) {
            failStmts.push(env.DB.prepare(
              "UPDATE push_dispatch_slots SET status = 'permanent_fail', completed_at = ? WHERE due_slot_key = ?"
            ).bind(nowMs, slotKey));
            if (nudgeReserved && rowPolicy !== 'all_devices') {
              failStmts.push(env.DB.prepare("UPDATE proactive_nudges SET status = 'failed' WHERE id = ?").bind(nudgeId));
            }
            failStmts.push(env.DB.prepare(
              `UPDATE push_due_outbox SET status = 'failed', attempts = ?, last_error = ?, updated_at = ? WHERE outbox_key = ?`
            ).bind(nextAttempts, lastError || 'delivery_failed', nowMs, drainOutboxKey));
            if (isPermanent && subGone) {
              failStmts.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
              subsById.delete(String(s.id));
            }
          } else {
            // Transient failure: release slot reservation so a future tick retries up to MAX_OUTBOX_ATTEMPTS.
            failStmts.push(env.DB.prepare('DELETE FROM push_dispatch_slots WHERE due_slot_key = ?').bind(slotKey));
            if (nudgeReserved && rowPolicy !== 'all_devices') {
              failStmts.push(env.DB.prepare('DELETE FROM proactive_nudges WHERE id = ?').bind(nudgeId));
            }
            failStmts.push(env.DB.prepare(
              `UPDATE push_due_outbox SET status = 'pending', attempts = ?, last_error = ?, updated_at = ? WHERE outbox_key = ?`
            ).bind(nextAttempts, lastError || 'transient_error', nowMs, drainOutboxKey));
          }
          await runBatchOrSeq(env.DB, failStmts);
        }
      }
      if (rows.length < batchLimit) break;
    }

    if (stoppedOnSubrequestCap) {
      try {
        const pRow = await env.DB.prepare(
          `SELECT COUNT(*) AS n FROM push_due_outbox WHERE status = 'pending'`
        ).first();
        pendingCount = Number(pRow?.n || 0);
      } catch { pendingCount = 0; }
    }
  }

  // Compare-and-swap the previous checkpoint so overlapping ticks cannot rewind it.
  // When stopped on subrequest cap after draining, checkpoint the last delivered subscription.
  const targetUpdatedAt = stoppedOnSubrequestCap && lastDeliveredSubId ? lastDeliveredUpdatedAt : scanCompletedUpdatedAt;
  const targetSubId = stoppedOnSubrequestCap && lastDeliveredSubId ? lastDeliveredSubId : scanCompletedSubId;
  const allowWrap = stoppedOnSubrequestCap && lastDeliveredSubId ? false : scanWrapPending;
  if (checked > 0 && (targetUpdatedAt !== persistedUpdatedAt || targetSubId !== persistedSubId)) {
    const checkpoint = await env.DB.prepare(
      `INSERT INTO push_scheduler_cursor (cursor_id, last_updated_at, last_sub_id, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cursor_id) DO UPDATE SET
         last_updated_at = excluded.last_updated_at,
         last_sub_id = excluded.last_sub_id,
         updated_at = excluded.updated_at
       WHERE last_updated_at = ? AND last_sub_id = ?
         AND (? = 1 OR (excluded.last_updated_at, excluded.last_sub_id) > (last_updated_at, last_sub_id))`
    ).bind(cursorId, targetUpdatedAt, targetSubId, nowMs,
      persistedUpdatedAt, persistedSubId, Number(allowWrap)).run().catch(() => null);
    if (getAffectedRows(checkpoint)) {
      persistedUpdatedAt = targetUpdatedAt;
      persistedSubId = targetSubId;
    }
  }

  const utcNow = localTimeParts('UTC', now);
  const utcHourKey = `${utcNow.dayKey}T${String(utcNow.h).padStart(2, '0')}`;
  const hourlyGateDue = checked > 0 && sent > 0 && LAST_PRUNED_HOUR_BY_DB.get(env.DB) !== utcHourKey;
  if (pruneRetention === true || hourlyGateDue) {
    if (hourlyGateDue) LAST_PRUNED_HOUR_BY_DB.set(env.DB, utcHourKey);
    const cutoffDay14 = shiftDayKey(utcNow.dayKey, -14);
    const outboxCutoffMs7d = nowMs - 7 * 86_400_000;
    const appliedOpsCutoffMs30d = nowMs - 30 * 86_400_000;
    const vaultChunksCutoffMs24h = nowMs - 86_400_000;
    const retentionStatements = [
      [
        `DELETE FROM push_dispatch_slots WHERE due_slot_key IN
         (SELECT due_slot_key FROM push_dispatch_slots WHERE scheduled_day < ? AND status != 'reserved' LIMIT ${RETENTION_BATCH_LIMIT})`,
        [cutoffDay14],
      ],
      [
        `DELETE FROM proactive_nudges WHERE id IN
         (SELECT id FROM proactive_nudges WHERE scheduled_day < ? AND status != 'reserved' LIMIT ${RETENTION_BATCH_LIMIT})`,
        [cutoffDay14],
      ],
      [
        `DELETE FROM push_due_outbox WHERE outbox_key IN
         (SELECT outbox_key FROM push_due_outbox WHERE status != 'pending' AND updated_at < ? LIMIT ${RETENTION_BATCH_LIMIT})`,
        [outboxCutoffMs7d],
      ],
      [
        `DELETE FROM applied_ops WHERE (sync_id_hash, op_id) IN
         (SELECT sync_id_hash, op_id FROM applied_ops WHERE applied_at < ? LIMIT ${RETENTION_BATCH_LIMIT})`,
        [appliedOpsCutoffMs30d],
      ],
      [
        // Preserve chunks referenced by a live sync_vaults pointer; prune only orphaned/stale chunks > 24h.
        `DELETE FROM sync_vault_chunks WHERE rowid IN
         (SELECT c.rowid FROM sync_vault_chunks c
          WHERE c.created_at < ?
            AND NOT EXISTS (
              SELECT 1 FROM sync_vaults v
              WHERE v.sync_id_hash = c.sync_id_hash
                AND instr(v.envelope_json, '"uploadId":"' || c.upload_id || '"') > 0
            )
          LIMIT ${RETENTION_BATCH_LIMIT})`,
        [vaultChunksCutoffMs24h],
      ],
    ];
    for (const [sql, params] of retentionStatements) {
      try {
        await env.DB.prepare(sql).bind(...params).run();
      } catch { /* Best-effort retention per table must not fail delivery. */ }
    }
  }

  return {
    checked,
    sent,
    ...(stoppedOnSubrequestCap ? { subrequestCapHit: true } : {}),
    ...(pendingCount > 0 ? { enqueued, pending: pendingCount } : {}),
  };
}
