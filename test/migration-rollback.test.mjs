// Worker 6A-3 — Offline D1 schema migration & rollback proof for BloomDay v7.
//
// Uses ONLY node:test + node:sqlite DatabaseSync on disposable SQLite databases
// created in the lab tmp folder or system temp directory and removed in
// finally blocks. Zero network, zero mutation of candidate/ or kit/ files.
//
// Coverage:
//   (e) 0004 forward and rollback preserve all populated legacy tables.
//   (a) 0001_init.sql -> 0002_companion_and_push.sql -> 0003_v6_extended.sql chain
//       (falls back to EXTENDED_SCHEMA_DDL parsed from worker/src/index.mjs if
//       0003_v6_extended.sql is not on disk yet).
//   (b) Synthetic multi-day user rows + tombstones survive the 0003 upgrade
//       byte-for-byte (exact row counts + per-table/overall SHA-256 checksums).
//   (c) 0003_v6_extended_rollback.sql drops ONLY 0003 tables/indexes and leaves
//       every 0001/0002 object and user row 100% untouched.
//   (d) Backup-before-migrate (VACUUM INTO) + full file restore roundtrip yields
//       identical logical state, and the restored DB can be re-migrated cleanly.

import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CANDIDATE_ROOT = path.resolve(__dirname, '..');
const LAB_ROOT = path.resolve(CANDIDATE_ROOT, '..');

const MIGRATIONS_DIR = path.join(CANDIDATE_ROOT, 'worker', 'migrations');
const WORKER_INDEX_PATH = path.join(CANDIDATE_ROOT, 'worker', 'src', 'index.mjs');
const MIGRATION_0001 = path.join(MIGRATIONS_DIR, '0001_init.sql');
const MIGRATION_0002 = path.join(MIGRATIONS_DIR, '0002_companion_and_push.sql');
const MIGRATION_0003 = path.join(MIGRATIONS_DIR, '0003_v6_extended.sql');
const MIGRATION_0003_ROLLBACK = path.join(CANDIDATE_ROOT, 'worker', 'migrations-rollback', '0003_v6_extended_rollback.sql');
const TMP_ROOT = fs.existsSync(path.join(LAB_ROOT, 'kit')) ? path.join(LAB_ROOT, 'tmp') : os.tmpdir();

// 0001/0002 base tables, sorted alphabetically (matches sqlite_master ORDER BY name).
const BASE_TABLES = Object.freeze([
  'ai_usage_daily',
  'emotional_checkins',
  'feedback_items',
  'proactive_nudges',
  'push_subscriptions',
  'user_states',
  'user_understanding'
]);

// Exact synthetic row counts seeded into the 0001/0002 tables.
const EXPECTED_BASE_COUNTS = Object.freeze({
  ai_usage_daily: 16,
  emotional_checkins: 20,
  feedback_items: 5,
  proactive_nudges: 12,
  push_subscriptions: 4,
  user_states: 4,
  user_understanding: 4
});
const EXPECTED_TOTAL_ROWS = Object.values(EXPECTED_BASE_COUNTS).reduce((a, b) => a + b, 0);

const USERS = Object.freeze([
  { key: 'ahmed', nameEn: 'Ahmed', nameAr: 'أحمد', lang: 'ar', country: 'EG', city: 'Cairo', tz: 'Africa/Cairo', tone: 'warm', baseline: 'steady', channel: 'webpush', endpoint: 'https://push.example.test/ahmed', p256dh: 'p256dh-ahmed', auth: 'auth-ahmed', telegram: '' },
  { key: 'sara', nameEn: 'Sara', nameAr: 'سارة', lang: 'en', country: 'EG', city: 'Alexandria', tz: 'Africa/Cairo', tone: 'gentle', baseline: 'hopeful', channel: 'telegram', endpoint: '', p256dh: '', auth: '', telegram: '100200300' },
  { key: 'layla', nameEn: 'Layla', nameAr: 'ليلى', lang: 'ar', country: 'SA', city: 'Jeddah', tz: 'Asia/Riyadh', tone: 'direct', baseline: 'tired', channel: 'webpush', endpoint: 'https://push.example.test/layla', p256dh: 'p256dh-layla', auth: 'auth-layla', telegram: '' },
  { key: 'omar', nameEn: 'Omar', nameAr: 'عمر', lang: 'en', country: 'AE', city: 'Dubai', tz: 'Asia/Dubai', tone: 'warm', baseline: 'steady', channel: 'webpush', endpoint: 'https://push.example.test/omar', p256dh: 'p256dh-omar', auth: 'auth-omar', telegram: '' }
]);

const MULTI_DAYS = Object.freeze(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
const NUDGE_DAYS = Object.freeze(['2026-12-20', '2026-12-22', '2026-12-24']);
const CHECKIN_DAYS = Object.freeze(['2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26']);
const USAGE_DAYS = Object.freeze(['2026-12-22', '2026-12-23', '2026-12-25', '2026-12-26']);

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

function hashSyncKey(userKey, idx) {
  return crypto.createHash('sha256').update(`bloomday-lab:${userKey}:${idx}`).digest('hex');
}

function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function sqlStringLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function safeClose(db) {
  if (!db) return;
  try { db.close(); } catch { /* already closed */ }
}

function makeTempDir() {
  const prefix = 'migration-rollback-';
  try {
    fs.mkdirSync(TMP_ROOT, { recursive: true });
    return fs.mkdtempSync(path.join(TMP_ROOT, prefix));
  } catch (error) {
    // A sandbox may expose the sibling kit read-only.
    if (TMP_ROOT === os.tmpdir() || !['EPERM', 'EACCES', 'EROFS'].includes(error.code)) throw error;
    return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  }
}

function removeTempDir(dir) {
  if (!dir) return;
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch { /* best-effort cleanup of disposable lab files */ }
}

function readSqlFile(filePath) {
  assert.ok(fs.existsSync(filePath), `Expected migration file on disk: ${filePath}`);
  return fs.readFileSync(filePath, 'utf8');
}

function applyBaseMigrations(db, upTo = 2) {
  const files = [MIGRATION_0001, MIGRATION_0002];
  assert.ok(upTo >= 1 && upTo <= files.length, `Invalid base migration count: ${upTo}`);
  for (let i = 0; i < upTo; i += 1) {
    db.exec(readSqlFile(files[i]));
  }
}

function assertIntegrityOk(db, label) {
  const rows = db.prepare('PRAGMA integrity_check').all();
  const values = rows.map((r) => String(Object.values(r)[0]));
  assert.deepEqual(values, ['ok'], `${label}: PRAGMA integrity_check must return ok`);
}

// ---------------------------------------------------------------------------
// SQL text parsing (DDL object ownership without executing anything)
// ---------------------------------------------------------------------------

const SQL_IDENT = String.raw`(?:"[^"]+"|` + '`[^`]+`' + String.raw`|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_$]*)`;
const QUALIFIED_IDENT_RE = `${SQL_IDENT}(?:\\s*\\.\\s*${SQL_IDENT})?`;
const CREATE_OBJECT_RE = new RegExp(
  `^CREATE\\s+(?:TEMP(?:ORARY)?\\s+)?(?:UNIQUE\\s+)?(TABLE|INDEX|VIEW|TRIGGER)\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?(${QUALIFIED_IDENT_RE})`,
  'i'
);
const DROP_OBJECT_RE = new RegExp(
  `^DROP\\s+(TABLE|INDEX|VIEW|TRIGGER)\\s+(?:IF\\s+EXISTS\\s+)?(${QUALIFIED_IDENT_RE})`,
  'i'
);
const ROLLBACK_ALLOWED_HEAD_RE = /^(DROP|PRAGMA|BEGIN|COMMIT|END|ROLLBACK|VACUUM)\b/i;

function stripSqlComments(sql) {
  return String(sql)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ');
}

function splitSqlStatements(sql) {
  return stripSqlComments(sql)
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
}

function unquoteIdentifier(raw) {
  const s = String(raw).trim();
  if (s.startsWith('"') && s.endsWith('"')) return s.slice(1, -1).replace(/""/g, '"');
  if (s.startsWith('`') && s.endsWith('`')) return s.slice(1, -1).replace(/``/g, '`');
  if (s.startsWith('[') && s.endsWith(']')) return s.slice(1, -1);
  return s;
}

function lastIdentifierPart(qualified) {
  // Split on dots outside of quotes/brackets; migration identifiers never contain dots.
  const parts = String(qualified).match(new RegExp(SQL_IDENT, 'g')) || [];
  return unquoteIdentifier(parts[parts.length - 1]);
}

function parseCreatedObjects(sql) {
  const objects = [];
  for (const stmt of splitSqlStatements(sql)) {
    const m = CREATE_OBJECT_RE.exec(stmt);
    if (m) objects.push({ type: m[1].toUpperCase(), name: lastIdentifierPart(m[2]) });
  }
  return objects;
}

function parseDroppedObjects(sql) {
  const objects = [];
  for (const stmt of splitSqlStatements(sql)) {
    const m = DROP_OBJECT_RE.exec(stmt);
    if (m) objects.push({ type: m[1].toUpperCase(), name: lastIdentifierPart(m[2]), statement: stmt });
  }
  return objects;
}

function objectKey(obj) {
  return `${String(obj.type).toUpperCase()}:${obj.name}`;
}

// ---------------------------------------------------------------------------
// Loading the 0003 migration (disk first, EXTENDED_SCHEMA_DDL fallback)
// ---------------------------------------------------------------------------

function readExtendedDdlFromWorkerSource() {
  const src = fs.readFileSync(WORKER_INDEX_PATH, 'utf8')
    + '\n' + fs.readFileSync(path.join(path.dirname(WORKER_INDEX_PATH), 'cf-quota-shield.mjs'), 'utf8');
  const start = src.indexOf('const EXTENDED_SCHEMA_DDL = [');
  assert.notEqual(start, -1, 'EXTENDED_SCHEMA_DDL declaration not found in worker/src/{index,cf-quota-shield}.mjs');
  const end = src.indexOf('];', start);
  assert.notEqual(end, -1, 'EXTENDED_SCHEMA_DDL terminator not found in worker/src/index.mjs');
  const block = src.slice(start, end);
  const statements = [...block.matchAll(/`([\s\S]*?)`/g)]
    .map((m) => m[1].trim())
    .filter((s) => /^CREATE\s+/i.test(s));
  assert.ok(statements.length > 0, 'EXTENDED_SCHEMA_DDL contains no CREATE statements');
  return `${statements.map((s) => (s.endsWith(';') ? s : `${s};`)).join('\n')}\n`;
}

function loadExtendedMigration() {
  const hasForwardFile = fs.existsSync(MIGRATION_0003);
  const hasRollbackFile = fs.existsSync(MIGRATION_0003_ROLLBACK);
  const forwardSql = hasForwardFile ? fs.readFileSync(MIGRATION_0003, 'utf8') : readExtendedDdlFromWorkerSource();
  const rollbackSql = hasRollbackFile ? fs.readFileSync(MIGRATION_0003_ROLLBACK, 'utf8') : null;
  return {
    forwardSql,
    rollbackSql,
    forwardSource: hasForwardFile ? 'disk:candidate/worker/migrations/0003_v6_extended.sql' : 'fallback:EXTENDED_SCHEMA_DDL(candidate/worker/src/index.mjs)',
    hasForwardFile,
    hasRollbackFile
  };
}

// ---------------------------------------------------------------------------
// Schema + logical state snapshots
// ---------------------------------------------------------------------------

function listSchemaObjects(db) {
  return db
    .prepare(
      `SELECT type, name, tbl_name, sql
         FROM sqlite_master
        WHERE name NOT LIKE 'sqlite_%'
        ORDER BY type, name`
    )
    .all()
    .map((r) => ({
      type: String(r.type),
      name: String(r.name),
      tbl_name: String(r.tbl_name),
      sql: r.sql === null || r.sql === undefined ? null : String(r.sql)
    }));
}

function listUserTables(db) {
  return db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
    .all()
    .map((r) => String(r.name));
}

function tableColumns(db, table) {
  return db
    .prepare(`PRAGMA table_info(${quoteIdent(table)})`)
    .all()
    .map((r) => ({ cid: Number(r.cid), name: String(r.name), pk: Number(r.pk || 0) }));
}

function tableOrderByClause(db, table) {
  const cols = tableColumns(db, table);
  const pkCols = cols.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name);
  const orderCols = pkCols.length > 0 ? pkCols : cols.map((c) => c.name);
  return orderCols.map(quoteIdent).join(', ');
}

function encodeCell(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return { $bigint: value.toString() };
  if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString('hex') };
  return value;
}

function snapshotTable(db, table) {
  const cols = tableColumns(db, table).map((c) => c.name);
  const rows = db
    .prepare(`SELECT ${cols.map(quoteIdent).join(', ')} FROM ${quoteIdent(table)} ORDER BY ${tableOrderByClause(db, table)}`)
    .all();
  const hash = crypto.createHash('sha256');
  hash.update(`table:${table}\n`);
  for (const row of rows) {
    hash.update(JSON.stringify(cols.map((c) => encodeCell(row[c]))));
    hash.update('\n');
  }
  return { rowCount: rows.length, sha256: hash.digest('hex') };
}

function snapshotLogicalState(db, tables) {
  const tableNames = [...(tables || listUserTables(db))].sort();
  const perTable = {};
  const overall = crypto.createHash('sha256');
  for (const table of tableNames) {
    const snap = snapshotTable(db, table);
    perTable[table] = snap;
    overall.update(`${table}:${snap.rowCount}:${snap.sha256}\n`);
  }
  return { tables: perTable, overallSha256: overall.digest('hex') };
}

function countsFromSnapshot(snapshot) {
  const counts = {};
  for (const [table, snap] of Object.entries(snapshot.tables)) counts[table] = snap.rowCount;
  return counts;
}

// ---------------------------------------------------------------------------
// Synthetic multi-day user data + tombstones (written only to disposable DBs)
// ---------------------------------------------------------------------------

function buildUserPayload(user, idx) {
  const baseTs = 1798000000000 + idx * 100000;
  const days = {};
  MULTI_DAYS.forEach((day, d) => {
    days[day] = {
      mood: ['calm', 'tired', 'hopeful', 'steady', 'grateful', 'focused', 'rested'][(d + idx) % 7],
      steps: 3200 + d * 411 + idx * 97,
      waterMl: 1250 + d * 110,
      sleepHours: 6.5 + ((d + idx) % 3) * 0.5,
      habitsDone: [`habit-${(d + idx) % 4}`, `habit-${(d + idx + 1) % 4}`],
      recipes: [`recipe-${user.key}-${day}`],
      journal: {
        ar: `يوم ${day} — ملاحظة خاصة لـ ${user.nameAr}`,
        en: `Day ${day} — private note for ${user.nameEn}`
      }
    };
  });

  const tombstoneLog = [
    { entity: 'habit', id: `habit-${user.key}-old-1`, deletedAt: baseTs + 10000, opId: `op-${user.key}-tb-1`, deviceId: `device-${user.key}-a` },
    { entity: 'recipe', id: `recipe-${user.key}-old-2`, deletedAt: baseTs + 20000, opId: `op-${user.key}-tb-2`, deviceId: `device-${user.key}-b` },
    { entity: 'aiChat', id: `msg-${user.key}-deleted-3`, deletedAt: baseTs + 30000, opId: `op-${user.key}-tb-3`, deviceId: `device-${user.key}-a` }
  ];

  const tombstones = [
    { ruleId: `habit-rule-${user.key}`, kind: 'stop_series', effectiveDate: '2026-12-22', createdAt: baseTs + 40000, rev: 1 },
    { ruleId: `habit-rule-${user.key}`, kind: 'move_occurrence', fromDate: '2026-12-23', toDate: '2026-12-24', createdAt: baseTs + 50000, rev: 2 }
  ];

  return {
    schemaVersion: 520,
    deviceId: `device-${user.key}-a`,
    revision: 7 + idx,
    updatedAt: baseTs + 7 * 86400000,
    profile: { nameAr: user.nameAr, nameEn: user.nameEn, lang: user.lang, tz: user.tz, city: user.city, country: user.country },
    days,
    tombstoneLog,
    tombstones,
    deletedItems: {
      habits: { [`habit-${user.key}-old-1`]: { deletedAt: baseTs + 10000 } },
      recipes: { [`recipe-${user.key}-old-2`]: { deletedAt: baseTs + 20000 } }
    },
    aiChat: [
      { id: `msg-${user.key}-1`, role: 'user', ts: baseTs + 100, text: `كيف أبدأ يومي بهدوء يا ${user.nameAr}؟` },
      { id: `msg-${user.key}-2`, role: 'assistant', ts: baseTs + 200, text: 'Start with three slow breaths.', deletedAt: baseTs + 30000 }
    ],
    aiMemories: [
      { id: `mem-${user.key}-1`, text: 'Prefers morning reminders', updatedAt: baseTs + 300 },
      { id: `mem-${user.key}-2`, text: 'Old memory removed by user', deletedAt: baseTs + 35000 }
    ],
    settings: { theme: 'auto', quietStart: '23:00', quietEnd: '07:30', reminders: [{ id: `rem-${user.key}-1`, time: '07:00', enabled: true }] }
  };
}

function seedSyntheticBaseData(db) {
  const users = USERS.map((u, idx) => ({ ...u, idx, hash: hashSyncKey(u.key, idx) }));
  const payloadsByHash = {};

  db.exec('BEGIN IMMEDIATE');
  try {
    const insState = db.prepare(
      'INSERT INTO user_states(sync_id_hash, revision, updated_at, payload_json, lang, country_code, city) VALUES(?,?,?,?,?,?,?)'
    );
    const insFeedback = db.prepare(
      'INSERT INTO feedback_items(id, sync_id_hash, lang, category, themes_json, message, created_at) VALUES(?,?,?,?,?,?,?)'
    );
    const insUsage = db.prepare('INSERT INTO ai_usage_daily(day_key, sync_id_hash, req_count) VALUES(?,?,?)');
    const insUnderstanding = db.prepare(
      'INSERT INTO user_understanding(sync_id_hash, display_name, lang, tz, country_code, city, preferred_tone, emotional_baseline, peak_hours_json, traits_json, blocked_topics_json, last_checkin_at, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    const insCheckin = db.prepare(
      'INSERT INTO emotional_checkins(id, sync_id_hash, day_key, emotion, intensity, energy, weather_temp, weather_code, note, created_at) VALUES(?,?,?,?,?,?,?,?,?,?)'
    );
    const insPush = db.prepare(
      'INSERT INTO push_subscriptions(id, sync_id_hash, channel, endpoint, p256dh, auth, telegram_chat_id, tz, lang, city, reminders_json, proactive_enabled, quiet_start, quiet_end, updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
    );
    const insNudge = db.prepare(
      'INSERT INTO proactive_nudges(id, sync_id_hash, nudge_key, channel, title, body, scheduled_day, sent_at, status) VALUES(?,?,?,?,?,?,?,?,?)'
    );

    users.forEach((u, idx) => {
      const baseTs = 1798000000000 + idx * 100000;

      // 7 days of nested per-day state + explicit tombstones inside user_states.
      const payload = buildUserPayload(u, idx);
      const rawPayload = JSON.stringify(payload);
      payloadsByHash[u.hash] = { payload, raw: rawPayload };
      insState.run(u.hash, 7 + idx, baseTs + 7 * 86400000, rawPayload, u.lang, u.country, u.city);

      USAGE_DAYS.forEach((day, d) => {
        insUsage.run(day, u.hash, 12 + idx * 3 + d * 5);
      });

      insUnderstanding.run(
        u.hash,
        u.nameEn,
        u.lang,
        u.tz,
        u.country,
        u.city,
        u.tone,
        u.baseline,
        JSON.stringify(['07:00-09:00', '21:00-23:00']),
        JSON.stringify(['values-family', 'likes-structure', `trait-${u.key}`]),
        JSON.stringify(idx === 2 ? ['cycle', 'finance'] : []),
        baseTs + 6 * 86400000,
        baseTs + 7 * 86400000
      );

      CHECKIN_DAYS.forEach((day, d) => {
        const even = (d + idx) % 2 === 0;
        insCheckin.run(
          `chk-${u.key}-${day}`,
          u.hash,
          day,
          ['calm', 'hopeful', 'tired', 'grateful', 'focused'][(d + idx) % 5],
          2 + ((d + idx) % 4),
          even ? 3 + ((d + idx) % 3) : null,
          even ? 18.5 + d + idx : null,
          even ? 1 + (d % 3) : null,
          idx % 2 === 0 ? `مذكرة ${day}: شعور متوازن` : `Check-in ${day}: steady with some fatigue`,
          1798300000000 + d * 86400000 + idx * 1000
        );
      });

      const reminders = [
        { id: `rem-${u.key}-1`, time: '07:00', titleAr: 'صباح هادئ', titleEn: 'Gentle morning', enabled: true },
        { id: `rem-${u.key}-2`, time: '21:30', titleAr: 'مراجعة اليوم', titleEn: 'Daily review', enabled: true }
      ];
      insPush.run(
        `push-${u.key}`,
        u.hash,
        u.channel,
        u.endpoint,
        u.p256dh,
        u.auth,
        u.telegram,
        u.tz,
        u.lang,
        u.city,
        JSON.stringify(reminders),
        idx === 3 ? 0 : 1,
        '23:00',
        '07:30',
        1798300000000 + idx * 86400000
      );

      NUDGE_DAYS.forEach((day, d) => {
        insNudge.run(
          `nudge-${u.key}-${day}`,
          u.hash,
          `morning-${day}`,
          u.channel === 'telegram' ? 'telegram' : 'webpush',
          idx % 2 === 0 ? 'تذكير لطيف' : 'A gentle nudge',
          idx % 2 === 0 ? `صباح الخير ${u.nameAr} — خطة خفيفة ليوم ${day}` : `Good morning ${u.nameEn} — a light plan for ${day}`,
          day,
          1798300000000 + d * 86400000 + idx * 5000,
          'sent'
        );
      });
    });

    const feedbackRows = [
      ['fb-001', users[0].hash, 'ar', 'study', JSON.stringify(['ocr', 'pagination']), 'آخر صفحة من ملف المحاضرة لا تظهر في قارئ الدراسة.', 1798300001000],
      ['fb-002', users[1].hash, 'en', 'recipes', JSON.stringify(['images', 'servings']), 'Recipe images did not load offline after first install.', 1798300002000],
      ['fb-003', users[2].hash, 'ar', 'planning', JSON.stringify(['reminders']), 'التذكيرات الأسبوعية تحتاج ترتيبًا أفضل.', 1798300003000],
      ['fb-004', users[3].hash, 'en', 'other', JSON.stringify(['sync']), 'Sync between two devices kept an older habit revision.', 1798300004000],
      ['fb-005', null, 'en', 'study', JSON.stringify(['accessibility']), 'Anonymous report: larger Arabic font size would help reading.', 1798300005000]
    ];
    for (const row of feedbackRows) insFeedback.run(...row);

    db.exec('COMMIT');
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  }

  return { users, payloadsByHash };
}

// ===========================================================================
// (a) Full migration chain 0001 -> 0002 -> 0003_v6_extended.sql
// ===========================================================================

test('(a) full 0001 -> 0002 -> 0003_v6_extended.sql migration chain applies cleanly and idempotently', (t) => {
  const dir = makeTempDir();
  let db = null;
  try {
    const ext = loadExtendedMigration();
    t.diagnostic(`0003 forward source: ${ext.forwardSource}`);

    const sql0001 = readSqlFile(MIGRATION_0001);
    const sql0002 = readSqlFile(MIGRATION_0002);
    const ddlFromWorker = readExtendedDdlFromWorkerSource();
    const ddlObjects = parseCreatedObjects(ddlFromWorker);
    assert.ok(ddlObjects.length >= 10, 'EXTENDED_SCHEMA_DDL should define the extended v6 tables/indexes');

    db = new DatabaseSync(path.join(dir, 'chain.sqlite'));

    // --- Step 0001 ---
    db.exec(sql0001);
    let keys = new Set(listSchemaObjects(db).map(objectKey));
    const created0001 = parseCreatedObjects(sql0001);
    assert.ok(created0001.length >= 5, '0001_init.sql should create at least 5 objects');
    for (const obj of created0001) {
      assert.ok(keys.has(objectKey(obj)), `0001 object missing after apply: ${obj.type} ${obj.name}`);
    }
    assert.ok(keys.has('TABLE:user_states'));
    assert.ok(keys.has('TABLE:feedback_items'));
    assert.ok(keys.has('TABLE:ai_usage_daily'));

    // --- Step 0002 ---
    db.exec(sql0002);
    const schemaAfter0002 = listSchemaObjects(db);
    keys = new Set(schemaAfter0002.map(objectKey));
    const created0002 = parseCreatedObjects(sql0002);
    assert.ok(created0002.length >= 7, '0002_companion_and_push.sql should create at least 7 objects');
    for (const obj of created0002) {
      assert.ok(keys.has(objectKey(obj)), `0002 object missing after apply: ${obj.type} ${obj.name}`);
    }
    for (const obj of created0001) {
      assert.ok(keys.has(objectKey(obj)), `0001 object lost during 0002: ${obj.type} ${obj.name}`);
    }

    const baseKeys = new Set(schemaAfter0002.map(objectKey));
    for (const obj of ddlObjects) {
      assert.ok(!baseKeys.has(objectKey(obj)), `Extended object ${obj.type} ${obj.name} must NOT exist before 0003`);
    }

    // --- Step 0003 (disk file, or EXTENDED_SCHEMA_DDL fallback) ---
    const createdBy0003 = parseCreatedObjects(ext.forwardSql);
    assert.ok(createdBy0003.length >= 10, '0003 forward migration should create the extended v6 objects');
    for (const dropped of parseDroppedObjects(ext.forwardSql)) {
      assert.ok(!baseKeys.has(objectKey(dropped)), `0003 forward migration must not DROP base object ${dropped.type} ${dropped.name}`);
    }

    db.exec(ext.forwardSql);
    const schemaAfter0003 = listSchemaObjects(db);
    keys = new Set(schemaAfter0003.map(objectKey));

    for (const obj of createdBy0003) {
      assert.ok(keys.has(objectKey(obj)), `0003 object missing after apply: ${obj.type} ${obj.name}`);
    }
    // The on-disk 0003 file must cover every object EXTENDED_SCHEMA_DDL creates.
    for (const obj of ddlObjects) {
      assert.ok(keys.has(objectKey(obj)), `EXTENDED_SCHEMA_DDL object missing after 0003 (${ext.forwardSource}): ${obj.type} ${obj.name}`);
    }
    // Every base object from 0001 + 0002 is still present.
    for (const baseObj of schemaAfter0002) {
      assert.ok(keys.has(objectKey(baseObj)), `Base object lost during 0003: ${baseObj.type} ${baseObj.name}`);
      const found = schemaAfter0003.find((o) => objectKey(o) === objectKey(baseObj));
      assert.equal(found.sql, baseObj.sql, `Base object SQL changed during 0003: ${baseObj.type} ${baseObj.name}`);
    }
    assertIntegrityOk(db, 'after 0003');

    // --- Idempotent re-apply (matches runtime ensureExtendedSchema behaviour) ---
    db.exec(ext.forwardSql);
    assert.deepEqual(listSchemaObjects(db), schemaAfter0003, 'Re-applying 0003 must be a no-op');
    assertIntegrityOk(db, 'after 0003 re-apply');

    // Summary diagnostics.
    const tables = listUserTables(db);
    assert.ok(tables.includes('applied_ops'));
    assert.ok(tables.includes('sync_changes'));
    assert.ok(tables.includes('sync_revocations'));
    assert.ok(tables.includes('push_reminders_queue'));
    t.diagnostic(`schema objects: base=${schemaAfter0002.length}, total=${schemaAfter0003.length}, extended=${schemaAfter0003.length - schemaAfter0002.length}`);
  } finally {
    safeClose(db);
    removeTempDir(dir);
  }
});

// ===========================================================================
// (b) Synthetic multi-day rows + tombstones survive the 0003 upgrade intact
// ===========================================================================

test('(b) synthetic multi-day user rows and tombstones survive 0003 upgrade 100% intact (counts + SHA-256)', (t) => {
  const dir = makeTempDir();
  let db = null;
  try {
    const ext = loadExtendedMigration();
    db = new DatabaseSync(path.join(dir, 'upgrade.sqlite'));
    applyBaseMigrations(db, 2);

    const seeded = seedSyntheticBaseData(db);
    const before = snapshotLogicalState(db, BASE_TABLES);

    assert.deepEqual(countsFromSnapshot(before), EXPECTED_BASE_COUNTS);
    assert.equal(Object.values(countsFromSnapshot(before)).reduce((a, b) => a + b, 0), EXPECTED_TOTAL_ROWS);
    assert.equal(EXPECTED_TOTAL_ROWS, 65);

    const preSchema = listSchemaObjects(db);
    const preKeys = new Set(preSchema.map(objectKey));

    // Upgrade to v6 extended schema.
    db.exec(ext.forwardSql);
    const postSchema = listSchemaObjects(db);
    const postKeys = new Set(postSchema.map(objectKey));
    assert.ok(postKeys.size > preKeys.size, '0003 upgrade must add extended objects');
    for (const key of preKeys) {
      assert.ok(postKeys.has(key), `Base object disappeared during upgrade: ${key}`);
    }

    const after = snapshotLogicalState(db, BASE_TABLES);

    // Exact row counts + per-table SHA-256 + combined overall SHA-256.
    assert.deepEqual(countsFromSnapshot(after), EXPECTED_BASE_COUNTS);
    for (const table of BASE_TABLES) {
      assert.equal(after.tables[table].rowCount, before.tables[table].rowCount, `row count changed for ${table}`);
      assert.equal(after.tables[table].sha256, before.tables[table].sha256, `SHA-256 changed for ${table}`);
    }
    assert.equal(after.overallSha256, before.overallSha256, 'Overall logical state checksum changed during upgrade');
    assert.deepEqual(after, before, 'Logical state after 0003 upgrade must equal pre-upgrade state');
    t.diagnostic(`pre-upgrade overall sha256=${before.overallSha256} rows=${EXPECTED_TOTAL_ROWS}`);
    t.diagnostic(`post-upgrade overall sha256=${after.overallSha256} rows=${EXPECTED_TOTAL_ROWS}`);

    // Explicit tombstone + multi-day payload verification per user.
    const stateStmt = db.prepare('SELECT payload_json, revision, lang, country_code, city FROM user_states WHERE sync_id_hash = ?');
    for (const user of seeded.users) {
      const expected = seeded.payloadsByHash[user.hash];
      const row = stateStmt.get(user.hash);
      assert.ok(row, `Missing user_states row for ${user.key}`);
      assert.equal(row.payload_json, expected.raw, `user_states payload changed for ${user.key}`);
      assert.equal(row.lang, user.lang);
      assert.equal(row.country_code, user.country);
      assert.equal(row.city, user.city);

      const parsed = JSON.parse(row.payload_json);
      assert.equal(Object.keys(parsed.days).length, MULTI_DAYS.length, `multi-day history incomplete for ${user.key}`);
      for (const day of MULTI_DAYS) {
        assert.deepEqual(parsed.days[day], expected.payload.days[day], `day ${day} changed for ${user.key}`);
      }
      assert.deepEqual(parsed.tombstoneLog, expected.payload.tombstoneLog, `tombstoneLog changed for ${user.key}`);
      assert.deepEqual(parsed.tombstones, expected.payload.tombstones, `tombstones changed for ${user.key}`);
      assert.deepEqual(parsed.deletedItems, expected.payload.deletedItems, `deletedItems changed for ${user.key}`);
      assert.equal(parsed.tombstoneLog.length, 3);
      assert.equal(parsed.tombstones.length, 2);
      assert.ok(parsed.aiChat.some((m) => typeof m.deletedAt === 'number'), 'deleted chat tombstone missing');
      assert.ok(parsed.aiMemories.some((m) => typeof m.deletedAt === 'number'), 'deleted memory tombstone missing');
    }

    // Extended v6 tables exist and start empty (no synthetic rows invented by migration).
    assert.deepEqual(listUserTables(db), [...BASE_TABLES, ...listUserTables(db).filter((x) => !BASE_TABLES.includes(x))].sort());
    const extTables = listUserTables(db).filter((name) => !BASE_TABLES.includes(name));
    assert.ok(extTables.length >= 10, 'Expected at least 10 extended v6 tables');
    for (const table of extTables) {
      const count = db.prepare(`SELECT COUNT(*) AS c FROM ${quoteIdent(table)}`).get().c;
      assert.equal(Number(count), 0, `Extended table ${table} should be empty after additive migration`);
    }
    assertIntegrityOk(db, 'post-upgrade integrity');
  } finally {
    safeClose(db);
    removeTempDir(dir);
  }
});

// ===========================================================================
// (c) Rollback drops ONLY 0003 tables/indexes, leaving 0001/0002 untouched
// ===========================================================================

test('(c) 0003_v6_extended_rollback.sql drops only 0003 objects and leaves all 0001/0002 user rows intact', (t) => {
  const dir = makeTempDir();
  let db = null;
  try {
    const ext = loadExtendedMigration();
    db = new DatabaseSync(path.join(dir, 'rollback.sqlite'));
    applyBaseMigrations(db, 2);
    seedSyntheticBaseData(db);

    const before = snapshotLogicalState(db, BASE_TABLES);
    const baseSchema = listSchemaObjects(db);
    const baseKeys = new Set(baseSchema.map(objectKey));
    assert.deepEqual(countsFromSnapshot(before), EXPECTED_BASE_COUNTS);

    db.exec(ext.forwardSql);
    const upgradedSchema = listSchemaObjects(db);
    const nonBaseAfterUpgrade = upgradedSchema.filter((o) => !baseKeys.has(objectKey(o)));
    assert.ok(nonBaseAfterUpgrade.length >= 12, '0003 upgrade should add at least 12 extended objects');
    assert.ok(nonBaseAfterUpgrade.some((o) => o.type === 'table'), '0003 upgrade should add tables');
    assert.ok(nonBaseAfterUpgrade.some((o) => o.type === 'index'), '0003 upgrade should add indexes');

    if (!ext.rollbackSql) {
      t.skip(`0003_v6_extended_rollback.sql is not on disk yet (${MIGRATION_0003_ROLLBACK}); forward chain validated via ${ext.forwardSource}`);
      return;
    }
    t.diagnostic(`rollback source: disk:candidate/worker/migrations-rollback/0003_v6_extended_rollback.sql (${nonBaseAfterUpgrade.length} 0003-owned objects)`);

    // --- Static audit of rollback statements ---
    const rollbackStatements = splitSqlStatements(ext.rollbackSql);
    assert.ok(rollbackStatements.length > 0, 'Rollback SQL must contain at least one statement');
    for (const stmt of rollbackStatements) {
      assert.match(
        stmt,
        ROLLBACK_ALLOWED_HEAD_RE,
        `Rollback statement may only drop schema objects (no DML/DDL mutation): ${stmt.slice(0, 100)}`
      );
      assert.ok(!/\b(INSERT|UPDATE|DELETE|ALTER|CREATE)\b/i.test(stmt), `Rollback statement must not mutate data: ${stmt.slice(0, 100)}`);
    }

    const dropped = parseDroppedObjects(ext.rollbackSql);
    assert.ok(dropped.length > 0, 'Rollback SQL must contain DROP statements');

    const nonBaseKeys = new Set(nonBaseAfterUpgrade.map(objectKey));
    const baseNames = new Set(baseSchema.map((o) => o.name));
    const droppedKeys = new Set();

    for (const obj of dropped) {
      const key = objectKey(obj);
      assert.ok(!baseNames.has(obj.name), `Rollback must NOT drop 0001/0002 object: ${obj.type} ${obj.name}`);
      assert.ok(!baseKeys.has(key), `Rollback must NOT drop 0001/0002 object: ${obj.type} ${obj.name}`);
      assert.ok(nonBaseKeys.has(key), `Rollback drops ${obj.type} ${obj.name}, which was not created by 0003`);
      assert.ok(!droppedKeys.has(key), `Duplicate DROP in rollback: ${obj.type} ${obj.name}`);
      droppedKeys.add(key);
    }
    for (const obj of nonBaseAfterUpgrade) {
      assert.ok(droppedKeys.has(objectKey(obj)), `Rollback is missing DROP for 0003 object: ${obj.type} ${obj.name}`);
    }

    // --- Execute rollback ---
    db.exec(ext.rollbackSql);

    const afterSchema = listSchemaObjects(db);
    const afterKeys = new Set(afterSchema.map(objectKey));

    // Every base (0001/0002) object is still present with identical SQL.
    for (const baseObj of baseSchema) {
      assert.ok(afterKeys.has(objectKey(baseObj)), `Rollback removed base object: ${baseObj.type} ${baseObj.name}`);
      const found = afterSchema.find((o) => objectKey(o) === objectKey(baseObj));
      assert.equal(found.sql, baseObj.sql, `Rollback altered base object SQL: ${baseObj.type} ${baseObj.name}`);
    }

    // No 0003 object (table, index, trigger or view) survives rollback.
    const leaked = afterSchema.filter((o) => !baseKeys.has(objectKey(o)));
    assert.deepEqual(leaked, [], 'Rollback left 0003 objects behind');
    assert.deepEqual(afterSchema, baseSchema, 'Schema after rollback must match the pre-0003 schema exactly');

    // Logical state: exact counts + per-table SHA-256 + overall SHA-256 unchanged.
    const after = snapshotLogicalState(db, BASE_TABLES);
    assert.deepEqual(countsFromSnapshot(after), EXPECTED_BASE_COUNTS);
    for (const table of BASE_TABLES) {
      assert.equal(after.tables[table].rowCount, before.tables[table].rowCount, `row count changed for ${table} after rollback`);
      assert.equal(after.tables[table].sha256, before.tables[table].sha256, `SHA-256 changed for ${table} after rollback`);
    }
    assert.equal(after.overallSha256, before.overallSha256, 'Overall logical state checksum changed after rollback');
    assert.deepEqual(after, before, 'Logical state after rollback must equal pre-0003 state');
    assert.deepEqual(listUserTables(db), BASE_TABLES, 'Rollback must leave exactly the 0001/0002 tables');

    assertIntegrityOk(db, 'post-rollback integrity');
    t.diagnostic(`rollback dropped ${dropped.length} objects; post-rollback overall sha256=${after.overallSha256} rows=${EXPECTED_TOTAL_ROWS}`);
  } finally {
    safeClose(db);
    removeTempDir(dir);
  }
});

// ===========================================================================
// (d) Backup-before-migrate + full restore roundtrip
// ===========================================================================

test('(d) backup-before-migrate and full restore roundtrip produces identical logical state', (t) => {
  const dir = makeTempDir();
  let liveDb = null;
  let backupDb = null;
  let restoredDb = null;
  try {
    const ext = loadExtendedMigration();
    const livePath = path.join(dir, 'live.sqlite');
    const backupPath = path.join(dir, 'backup-before-0003.sqlite');

    // 1. Pre-migration (v5.2) database with synthetic multi-day data + tombstones.
    liveDb = new DatabaseSync(livePath);
    applyBaseMigrations(liveDb, 2);
    seedSyntheticBaseData(liveDb);

    const preState = snapshotLogicalState(liveDb, BASE_TABLES);
    const preSchema = listSchemaObjects(liveDb);
    assert.deepEqual(countsFromSnapshot(preState), EXPECTED_BASE_COUNTS);

    // 2. Backup BEFORE migrating (consistent SQLite snapshot via VACUUM INTO).
    liveDb.exec(`VACUUM INTO ${sqlStringLiteral(backupPath)}`);
    assert.ok(fs.existsSync(backupPath), 'Backup file was not created');
    assert.ok(fs.statSync(backupPath).size > 0, 'Backup file is empty');

    // 3. Independently verify the backup is a faithful pre-migration snapshot.
    backupDb = new DatabaseSync(backupPath, { readOnly: true });
    assert.deepEqual(listSchemaObjects(backupDb), preSchema, 'Backup schema differs from pre-migration schema');
    assert.deepEqual(snapshotLogicalState(backupDb, BASE_TABLES), preState, 'Backup logical state differs from pre-migration state');
    assertIntegrityOk(backupDb, 'backup file');
    safeClose(backupDb);
    backupDb = null;

    // 4. Migrate live DB to 0003 and simulate post-migration activity (base + extended).
    liveDb.exec(ext.forwardSql);
    assert.ok(listSchemaObjects(liveDb).length > preSchema.length, '0003 migration did not add objects to live DB');

    const victim = liveDb.prepare('SELECT sync_id_hash, revision FROM user_states ORDER BY sync_id_hash LIMIT 1').get();
    assert.ok(victim, 'Expected at least one user_states row');
    liveDb
      .prepare('UPDATE user_states SET revision = ?, payload_json = ?, updated_at = ? WHERE sync_id_hash = ?')
      .run(Number(victim.revision) + 1, JSON.stringify({ postMigrationWrite: true, note: 'must vanish after restore' }), 1798999999000, victim.sync_id_hash);

    const extendedTables = listUserTables(liveDb).filter((name) => !BASE_TABLES.includes(name));
    assert.ok(extendedTables.includes('ai_global_usage_daily'), 'Expected ai_global_usage_daily after 0003');
    liveDb.prepare('INSERT INTO ai_global_usage_daily(day_key, req_count, max_cost_usd) VALUES(?,?,?)').run('2026-12-27', 42, 0.42);

    const mutatedState = snapshotLogicalState(liveDb, BASE_TABLES);
    assert.notEqual(mutatedState.overallSha256, preState.overallSha256, 'Post-migration write should change live state');

    // 5. Full restore: close live DB and replace the database file with the backup.
    safeClose(liveDb);
    liveDb = null;
    for (const suffix of ['', '-wal', '-shm', '-journal']) {
      const candidatePath = `${livePath}${suffix}`;
      if (fs.existsSync(candidatePath)) fs.rmSync(candidatePath, { force: true });
    }
    fs.copyFileSync(backupPath, livePath);
    assert.ok(fs.existsSync(livePath), 'Restored live DB file missing');

    // 6. Verify restored DB equals the pre-migration logical state and schema.
    restoredDb = new DatabaseSync(livePath);
    const restoredSchema = listSchemaObjects(restoredDb);
    const restoredState = snapshotLogicalState(restoredDb, BASE_TABLES);

    assert.deepEqual(restoredSchema, preSchema, 'Restored schema differs from pre-migration schema');
    assert.deepEqual(listUserTables(restoredDb), BASE_TABLES, 'Extended 0003 tables must not exist after restore');
    assert.deepEqual(countsFromSnapshot(restoredState), EXPECTED_BASE_COUNTS);
    assert.equal(restoredState.overallSha256, preState.overallSha256, 'Restored overall SHA-256 differs from pre-migration state');
    assert.deepEqual(restoredState, preState, 'Restored logical state differs from pre-migration state');
    assertIntegrityOk(restoredDb, 'restored live DB');

    // 7. Restored pre-0003 snapshot must still migrate cleanly (repeatable upgrade).
    restoredDb.exec(ext.forwardSql);
    const reUpgradedSchema = listSchemaObjects(restoredDb);
    assert.ok(reUpgradedSchema.length > restoredSchema.length, 'Re-applying 0003 after restore should add extended objects');
    assert.deepEqual(snapshotLogicalState(restoredDb, BASE_TABLES), preState, 'Re-migration after restore must not alter base rows');
    assertIntegrityOk(restoredDb, 're-migrated restored DB');

    t.diagnostic(`backup/restore roundtrip sha256=${restoredState.overallSha256} rows=${EXPECTED_TOTAL_ROWS}; post-migration mutation sha256=${mutatedState.overallSha256}`);
  } finally {
    safeClose(backupDb);
    safeClose(liveDb);
    safeClose(restoredDb);
    removeTempDir(dir);
  }
});

test('(e) 0001 → 0002 → 0003 → 0004 and rollback preserve every legacy table SHA-256', () => {
  const db = new DatabaseSync(':memory:');
  try {
    applyBaseMigrations(db);
    seedSyntheticBaseData(db);
    const base = snapshotLogicalState(db);
    assert.deepEqual(countsFromSnapshot(base), EXPECTED_BASE_COUNTS);
    db.exec(readSqlFile(MIGRATION_0003));
    assert.deepEqual(snapshotLogicalState(db, BASE_TABLES), base);
    // Populate every 0003 table, including composite keys and nullable columns.
    const tables = listUserTables(db);
    const extended = tables.filter(name => !BASE_TABLES.includes(name));
    assert.equal(extended.length, 10);
    for (const name of extended) {
      const columns = db.prepare('PRAGMA table_info(' + quoteIdent(name) + ')').all();
      const insert = db.prepare('INSERT INTO ' + quoteIdent(name) +
        ' VALUES (' + columns.map(() => '?').join(',') + ')');
      for (const n of [1, 2, 3]) {
        insert.run(...columns.map(c => /INT|REAL/.test(c.type) ? n :
          c.name.endsWith('_json') ? JSON.stringify({ n }) : c.name + '-' + n));
      }
    }
    const schema = listSchemaObjects(db);
    const before = snapshotLogicalState(db);
    const up = readSqlFile(path.join(MIGRATIONS_DIR, '0004_v7_vault_and_telemetry.sql'));
    const down = readSqlFile(path.join(MIGRATIONS_DIR, '../migrations-rollback/0004_v7_vault_and_telemetry_rollback.sql'));
    db.exec(up);
    db.exec(up);
    assert.deepEqual(listUserTables(db), [...tables, 'developer_telemetry', 'sync_vaults'].sort());
    assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_dev_telemetry_active'").get());
    db.exec("INSERT INTO sync_vaults VALUES ('a',1,7,'{}','b',1);" +
      "INSERT INTO developer_telemetry(sync_id_hash,short_id,last_active_at,updated_at) VALUES ('a','b',1,1)");
    assert.deepEqual(snapshotLogicalState(db, tables), before);
    db.exec(down);
    assert.deepEqual(listSchemaObjects(db), schema);
    assert.deepEqual(snapshotLogicalState(db), before);
    assertIntegrityOk(db, '0004 rollback');
  } finally { db.close(); }
});
