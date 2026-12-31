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

export function localTimeParts(tz, nowDate = new Date()) {
  let safeTz = 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC' }).format(nowDate);
    safeTz = tz || 'UTC';
  } catch { safeTz = 'UTC'; }
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: safeTz,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(nowDate);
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
  let completedUpdatedAt = persistedUpdatedAt;
  let completedSubId = persistedSubId;
  const scanCursor = { updatedAt: persistedUpdatedAt, subId: persistedSubId };
  const canWrap = Boolean(persistedUpdatedAt || persistedSubId);
  let wrappedOnce = false;
  let wrapPending = false;
  let checked = 0;
  let sent = 0;
  const seenSubIds = new Set();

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

    subscribers: for (const { s, dayKey, totalMin, quiet } of entries) {
      checked++;
      if (quiet) {
        completedUpdatedAt = Number(s.updated_at || 0);
        completedSubId = String(s.id || '');
        continue;
      }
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
        // S2: Inclusive grace window delivers late cron ticks (+15 min) once instead of dropping.
        if (diff >= 0 && diff <= safeGrace) {
          candidates.push({ key: `rem:${rem.id}`, scheduledDay: schedDay, scheduledMin: rMin });
        }
      }

      if (Number(s.proactive_enabled) === 1) {
        const careMin = 15 * 60;
        const careDiff = totalMin - careMin;
        if (careDiff >= 0 && careDiff <= safeGrace) {
          candidates.push({ key: 'proactive:care15', scheduledDay: dayKey, scheduledMin: careMin });
        }
      }

      const webPush = Boolean(s.endpoint && s.p256dh && s.auth && env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
      const telegram = Boolean(s.telegram_chat_id && env.TELEGRAM_BOT_TOKEN);
      const neededFetches = Number(webPush) + Number(telegram);
      for (const c of candidates) {
        if (neededFetches && subrequestsUsed + neededFetches > safeMaxSubrequests) {
          stoppedOnSubrequestCap = true;
          break subscribers;
        }
        const slotKey = deliveryPolicy === 'all_devices'
          ? `${s.sync_id_hash}|${s.id}|${c.key}|${c.scheduledDay}`
          : `${s.sync_id_hash}|${c.key}|${c.scheduledDay}`;
        const nudgeId = crypto.randomUUID();

        // S1: Atomic unique due-slot reservation BEFORE calling push sender.
        const slotRes = await env.DB.prepare(
          `INSERT OR IGNORE INTO push_dispatch_slots
             (due_slot_key, subscription_id, sync_id_hash, nudge_key, scheduled_day, scheduled_min, status, reserved_at)
           VALUES (?, ?, ?, ?, ?, ?, 'reserved', ?)`
        ).bind(slotKey, s.id, s.sync_id_hash, c.key, c.scheduledDay, c.scheduledMin, now.getTime()).run();
        if (getAffectedRows(slotRes) === 0) continue;

        let nudgeReserved = true;
        if (deliveryPolicy !== 'all_devices') {
          const msg = composeNeutralLockScreenNudge(s.lang || 'ar');
          const resv = await env.DB.prepare(
            `INSERT OR IGNORE INTO proactive_nudges
               (id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status)
             VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, 'reserved')`
          ).bind(nudgeId, s.sync_id_hash, c.key, msg.title, msg.body, c.scheduledDay, now.getTime()).run();
          if (getAffectedRows(resv) === 0) {
            nudgeReserved = false;
            await env.DB.prepare('UPDATE push_dispatch_slots SET status = ?, completed_at = ? WHERE due_slot_key = ?')
              .bind('deduped', now.getTime(), slotKey).run();
            continue;
          }
        }

        // Neutral lock-screen push payload (no sensitive habit, appointment, or cycle details).
        const msg = composeNeutralLockScreenNudge(s.lang || 'ar');
        const payload = JSON.stringify({
          title: msg.title,
          body: msg.body,
          tag: `bloomday-${c.key}`,
          url: './?open=today',
        });

        let deliveredChannel = '';
        let subGone = false;
        let attemptedChannels = 0;
        let permanentFailures = 0;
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
        }

        if (deliveredChannel) {
          const postSendStmts = [
            env.DB.prepare(
              'UPDATE push_dispatch_slots SET status = ?, completed_at = ? WHERE due_slot_key = ?'
            ).bind('sent', now.getTime(), slotKey),
          ];
          if (nudgeReserved && deliveryPolicy !== 'all_devices') {
            postSendStmts.push(
              env.DB.prepare(
                `UPDATE proactive_nudges SET channel = ?, status = 'sent', sent_at = ? WHERE id = ?`
              ).bind(deliveredChannel, now.getTime(), nudgeId),
            );
          } else {
            postSendStmts.push(
              env.DB.prepare(
                `INSERT OR IGNORE INTO proactive_nudges
                   (id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sent')`
              ).bind(nudgeId, s.sync_id_hash, c.key, deliveredChannel, msg.title, msg.body, c.scheduledDay, now.getTime()),
            );
          }
          if (subGone) {
            postSendStmts.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
          }
          if (typeof env.DB.batch === 'function' && postSendStmts.length > 1) {
            await env.DB.batch(postSendStmts);
          } else {
            for (const st of postSendStmts) await st.run();
          }
          sent++;
        } else {
          // Retain terminal slots. A transient fallback still needs the subscription for retry.
          const failStmts = [];
          if (attemptedChannels > 0 && permanentFailures === attemptedChannels) {
            failStmts.push(env.DB.prepare(
              "UPDATE push_dispatch_slots SET status = 'permanent_fail', completed_at = ? WHERE due_slot_key = ?"
            ).bind(now.getTime(), slotKey));
            if (nudgeReserved && deliveryPolicy !== 'all_devices') {
              failStmts.push(env.DB.prepare("UPDATE proactive_nudges SET status = 'failed' WHERE id = ?").bind(nudgeId));
            }
            if (subGone) failStmts.push(env.DB.prepare('DELETE FROM push_subscriptions WHERE id = ?').bind(s.id));
          } else {
            failStmts.push(env.DB.prepare('DELETE FROM push_dispatch_slots WHERE due_slot_key = ?').bind(slotKey));
            if (nudgeReserved && deliveryPolicy !== 'all_devices') {
              failStmts.push(env.DB.prepare('DELETE FROM proactive_nudges WHERE id = ?').bind(nudgeId));
            }
          }
          if (typeof env.DB.batch === 'function' && failStmts.length > 1) {
            await env.DB.batch(failStmts);
          } else {
            for (const st of failStmts) await st.run();
          }
        }
      }
      completedUpdatedAt = Number(s.updated_at || 0);
      completedSubId = String(s.id || '');
    }

    // Compare-and-swap the previous checkpoint so overlapping ticks cannot rewind it.
    // Only the first completed page after reaching the end may move backwards.
    if (checked > 0 && (completedUpdatedAt !== persistedUpdatedAt || completedSubId !== persistedSubId)) {
      const checkpoint = await env.DB.prepare(
        `INSERT INTO push_scheduler_cursor (cursor_id, last_updated_at, last_sub_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(cursor_id) DO UPDATE SET
           last_updated_at = excluded.last_updated_at,
           last_sub_id = excluded.last_sub_id,
           updated_at = excluded.updated_at
         WHERE last_updated_at = ? AND last_sub_id = ?
           AND (? = 1 OR (excluded.last_updated_at, excluded.last_sub_id) > (last_updated_at, last_sub_id))`
      ).bind(cursorId, completedUpdatedAt, completedSubId, now.getTime(),
        persistedUpdatedAt, persistedSubId, Number(wrapPending)).run().catch(() => null);
      if (getAffectedRows(checkpoint)) {
        persistedUpdatedAt = completedUpdatedAt;
        persistedSubId = completedSubId;
        wrapPending = false;
      }
    }
    if (stoppedOnSubrequestCap || entries.length < page.length) break;
    if (page.length < remaining) {
      if (!canWrap || wrappedOnce) break;
      wrappedOnce = true;
      wrapPending = true;
      scanCursor.updatedAt = 0;
      scanCursor.subId = '';
    }
  }

  if (sent > 0 || pruneRetention === true) {
    try {
      const cutoff = shiftDayKey(localTimeParts('UTC', now).dayKey, -14);
      await env.DB.prepare(
        `DELETE FROM push_dispatch_slots WHERE due_slot_key IN
         (SELECT due_slot_key FROM push_dispatch_slots WHERE scheduled_day < ? AND status != 'reserved' LIMIT 500)`
      ).bind(cutoff).run();
      await env.DB.prepare(
        `DELETE FROM proactive_nudges WHERE id IN
         (SELECT id FROM proactive_nudges WHERE scheduled_day < ? AND status != 'reserved' LIMIT 500)`
      ).bind(cutoff).run();
    } catch { /* Best-effort retention must not fail delivery. */ }
  }

  return { checked, sent, ...(stoppedOnSubrequestCap ? { subrequestCapHit: true } : {}) };
}
