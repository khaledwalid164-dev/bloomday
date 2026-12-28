// Isolated Standalone Developer Console Server for BloomDay (D01..D04).
// - Completely separate from the user app, dev-server.mjs, and live Cloudflare D1.
// - Binds 127.0.0.1 ONLY. Zero admin keys inside the user app.
// - Loads verbatim SQL schemas from ./schemas/{directory,metrics,feedback}.sql into
//   THREE separate synthetic SQLite databases + one payload-free audit.sqlite.
// - Fail-closed RBAC + simulated lab MFA session guard (401 unauth, 403 wrong role).
// - Separate roles: analytics | support | identity-reveal-with-reason.

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCHEMA_DIR = path.join(__dirname, 'schemas');
const STATIC_DIR = __dirname;

const ALLOWED_ROLES = Object.freeze([
  'analytics',
  'support',
  'identity-reveal-with-reason'
]);

const ALLOWED_CATEGORIES = Object.freeze([
  'study',
  'recipes',
  'planning',
  'hobbies',
  'other'
]);

const EXCLUDED_CATEGORIES = Object.freeze([
  'religion',
  'faith',
  'crisis',
  'health',
  'cycle',
  'period',
  'money',
  'finance',
  'chat',
  'feedback',
  'wardrobe'
]);

const ALLOWED_TICKET_KINDS = Object.freeze([
  'bug',
  'idea',
  'question',
  'privacy',
  'accessibility'
]);

const ALLOWED_TICKET_STATES = Object.freeze([
  'new',
  'review',
  'confirmed',
  'planned',
  'fixed',
  'verified',
  'closed'
]);

const ALLOWED_AGE_STATUS = Object.freeze([
  'adult_verified',
  'minor',
  'unknown'
]);

const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml'
});

const SECURITY_HEADERS = Object.freeze({
  'Cache-Control': 'no-store, no-cache, must-revalidate',
  'Pragma': 'no-cache',
  'Expires': '0',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"
});

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const ba = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(header) {
  const out = {};
  if (!header || typeof header !== 'string') return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    out[k] = decodeURIComponent(v);
  }
  return out;
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        req.destroy();
        reject(Object.assign(new Error('payload_too_large'), { status: 413 }));
        return;
      }
      raw += chunk.toString('utf8');
    });
    req.on('end', () => {
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('invalid_json'), { status: 400 }));
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function isIsoMonth(str) {
  return typeof str === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(str);
}

function openAdminDatabases(dataDir, { seed = true } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });

  const dirDb = new DatabaseSync(path.join(dataDir, 'directory.sqlite'));
  const metDb = new DatabaseSync(path.join(dataDir, 'metrics.sqlite'));
  const fdbDb = new DatabaseSync(path.join(dataDir, 'feedback.sqlite'));
  const audDb = new DatabaseSync(path.join(dataDir, 'audit.sqlite'));

  // Load verbatim schemas from ./schemas/
  dirDb.exec(fs.readFileSync(path.join(SCHEMA_DIR, 'directory.sql'), 'utf8'));
  metDb.exec(fs.readFileSync(path.join(SCHEMA_DIR, 'metrics.sql'), 'utf8'));
  fdbDb.exec(fs.readFileSync(path.join(SCHEMA_DIR, 'feedback.sql'), 'utf8'));

  // Companion age-verification guard table + trigger (keeps directory.sql untouched & verbatim).
  dirDb.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS age_eligibility (
      user_id TEXT PRIMARY KEY NOT NULL REFERENCES profiles(user_id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'unknown' CHECK(status IN ('adult_verified','minor','unknown'))
    );
    CREATE TRIGGER IF NOT EXISTS block_minor_or_unknown_age
    BEFORE INSERT ON favorite_month
    WHEN COALESCE((SELECT status FROM age_eligibility WHERE user_id = NEW.user_id), 'unknown') <> 'adult_verified'
    BEGIN
      SELECT RAISE(ABORT, 'minor_or_unknown_age_blocked');
    END;
  `);

  // Companion isolated support link vault + religious correction quarantine table (keeps feedback.sql verbatim).
  fdbDb.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS support_link_vault (
      ticket_id TEXT PRIMARY KEY NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      author_alias TEXT NOT NULL,
      user_id TEXT NOT NULL,
      explicit_consent INTEGER NOT NULL DEFAULT 0 CHECK(explicit_consent IN (0,1)),
      linked_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS religious_quarantine (
      record_id TEXT PRIMARY KEY NOT NULL,
      ticket_id TEXT REFERENCES tickets(id) ON DELETE SET NULL,
      source_version TEXT,
      reason_code TEXT NOT NULL,
      quarantined_at TEXT NOT NULL
    );
  `);

  // Payload-free access audit log. NEVER stores user message text or display_name.
  audDb.exec(`
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ts TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      role TEXT NOT NULL,
      action TEXT NOT NULL,
      target_ref TEXT,
      reason TEXT,
      outcome TEXT NOT NULL
    );
  `);

  if (seed) {
    seedSyntheticIfEmpty({ dirDb, metDb, fdbDb });
  }

  return { dirDb, metDb, fdbDb, audDb };
}

function seedSyntheticIfEmpty({ dirDb, metDb, fdbDb }) {
  const profileCount = dirDb.prepare('SELECT COUNT(*) AS c FROM profiles').get().c;
  if (profileCount === 0) {
    const insProf = dirDb.prepare(
      'INSERT INTO profiles(user_id, display_name, country, app_language, consent_version, named_metrics, support_link) VALUES(?,?,?,?,?,?,?)'
    );
    const insAge = dirDb.prepare('INSERT INTO age_eligibility(user_id, status) VALUES(?,?)');
    const insFav = dirDb.prepare('INSERT INTO favorite_month(user_id, month, category) VALUES(?,?,?)');

    // Synthetic fictional profiles ONLY
    insProf.run('U-LAB-001', 'Demo User A', 'EG', 'ar', 'v1', 1, 1);
    insAge.run('U-LAB-001', 'adult_verified');
    insFav.run('U-LAB-001', '2026-12', 'study');

    insProf.run('U-LAB-002', 'Demo User B', null, 'en', 'v1', 0, 0);
    insAge.run('U-LAB-002', 'adult_verified');

    insProf.run('U-LAB-003', 'Demo Minor C', 'SA', 'ar', 'v1', 0, 0);
    insAge.run('U-LAB-003', 'minor');
  }

  const totalsCount = metDb.prepare('SELECT COUNT(*) AS c FROM totals').get().c;
  if (totalsCount === 0) {
    const insTot = metDb.prepare(
      'INSERT INTO totals(month, category, contributors, active_minutes) VALUES(?,?,?,?)'
    );
    insTot.run('2026-12', 'recipes', 24, 250);
    insTot.run('2026-12', 'study', 23, 120);
    insTot.run('2026-12', 'planning', 21, 95);
  }

  const ticketsCount = fdbDb.prepare('SELECT COUNT(*) AS c FROM tickets').get().c;
  if (ticketsCount === 0) {
    const insTicket = fdbDb.prepare(
      'INSERT INTO tickets(id, author_alias, kind, category, cluster, original, month, state, priority, revision) VALUES(?,?,?,?,?,?,?,?,?,?)'
    );
    const insSug = fdbDb.prepare(
      'INSERT INTO suggestions(ticket_id, version, category, summary, idea, confidence, reviewed) VALUES(?,?,?,?,?,?,?)'
    );
    const insLink = fdbDb.prepare(
      'INSERT INTO support_link_vault(ticket_id, author_alias, user_id, explicit_consent, linked_at) VALUES(?,?,?,?,?)'
    );
    const now = new Date().toISOString();

    // Exact D04 dedup fixture: 4 tickets from 2 identified users (p twice, r once) + 1 anonymous (NULL).
    insTicket.run('T-LAB-1', 'alias_p', 'bug', 'study', 'import', 'SYNTHETIC: Last PDF page did not open.', '2026-12', 'new', 1, 1);
    insTicket.run('T-LAB-2', 'alias_p', 'bug', 'study', 'import', 'SYNTHETIC: Retried import, still missing last page.', '2026-12', 'review', 1, 1);
    insTicket.run('T-LAB-3', 'alias_r', 'bug', 'study', 'import', 'SYNTHETIC: Final lecture page missing in study viewer.', '2026-12', 'new', 1, 1);
    insTicket.run('T-LAB-4', null, 'bug', 'study', 'import', 'SYNTHETIC: Anonymous report — lecture page count looks short.', '2026-12', 'new', 2, 1);

    insSug.run('T-LAB-1', 1, 'study', 'Possible pagination bounds bug', 'Check PDF page-index off-by-one locally (unreviewed draft).', 0.72, 0);
    insLink.run('T-LAB-1', 'alias_p', 'U-LAB-001', 1, now);
    insLink.run('T-LAB-2', 'alias_p', 'U-LAB-001', 1, now);
    // alias_r intentionally lacks support_link consent to demonstrate fail-closed reveal guard.
    insLink.run('T-LAB-3', 'alias_r', 'U-LAB-002', 0, now);
  }
}

export function createAdminConsole(options = {}) {
  const dataDir =
    options.dataDir ||
    process.env.BLOOMDAY_ADMIN_DATA_DIR ||
    path.join(__dirname, '.lab-data');

  const sessionTtlMs = Number(options.sessionTtlMs || 30 * 60 * 1000);
  const dbs = openAdminDatabases(dataDir, { seed: options.seed !== false });
  const challenges = new Map(); // challengeId -> { operatorId, role, code, expiresAt }
  const sessions = new Map();   // token -> { operatorId, role, mfaVerified: true, expiresAt }

  function writeAudit({ actorId = 'anonymous', role = 'none', action, targetRef = null, reason = null, outcome }) {
    dbs.audDb
      .prepare('INSERT INTO audit_log(ts, actor_id, role, action, target_ref, reason, outcome) VALUES(?,?,?,?,?,?,?)')
      .run(
        new Date().toISOString(),
        String(actorId).slice(0, 64),
        String(role).slice(0, 48),
        String(action).slice(0, 64),
        targetRef ? String(targetRef).slice(0, 64) : null,
        reason ? String(reason).slice(0, 240) : null,
        String(outcome).slice(0, 32)
      );
  }

  function extractToken(req) {
    const auth = req.headers.authorization || '';
    if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
    const cookies = parseCookies(req.headers.cookie || '');
    return cookies.bd_admin_session || null;
  }

  function getSession(req) {
    const token = extractToken(req);
    if (!token) return null;
    const sess = sessions.get(token);
    if (!sess) return null;
    if (Date.now() > sess.expiresAt || !sess.mfaVerified) {
      sessions.delete(token);
      return null;
    }
    return { token, ...sess };
  }

  function revokeSession(token) {
    return sessions.delete(token);
  }

  function revokeRole(role) {
    let removed = 0;
    for (const [tok, sess] of sessions.entries()) {
      if (sess.role === role) {
        sessions.delete(tok);
        removed++;
      }
    }
    return removed;
  }

  function requireRoles(req, res, allowedRoles, actionName) {
    const sess = getSession(req);
    if (!sess) {
      writeAudit({ action: actionName, outcome: '401_unauthenticated' });
      sendJson(res, 401, { error: 'authentication_required', message: 'Valid MFA-verified admin session required.' });
      return null;
    }
    if (!allowedRoles.includes(sess.role)) {
      writeAudit({ actorId: sess.operatorId, role: sess.role, action: actionName, outcome: '403_forbidden' });
      sendJson(res, 403, { error: 'forbidden_role', role: sess.role, requiredRoles: allowedRoles });
      return null;
    }
    return sess;
  }

  function sendJson(res, status, body, extraHeaders = {}) {
    res.writeHead(status, {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders
    });
    res.end(JSON.stringify(body));
  }

  function serveStatic(res, fileName) {
    const safeName = path.basename(fileName);
    const fullPath = path.resolve(STATIC_DIR, safeName);
    if (!fullPath.startsWith(path.resolve(STATIC_DIR))) {
      return sendJson(res, 403, { error: 'forbidden' });
    }
    if (!['index.html', 'app.js', 'styles.css'].includes(safeName) || !fs.existsSync(fullPath)) {
      return sendJson(res, 404, { error: 'not_found' });
    }
    const ext = path.extname(fullPath);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': MIME[ext] || 'application/octet-stream'
    });
    fs.createReadStream(fullPath).pipe(res);
  }

  function isAllowedLoopbackHostHeader(rawHost) {
    if (typeof rawHost !== 'string') return false;
    const trimmed = rawHost.trim();
    const m = /^(127\.0\.0\.1|localhost|\[::1\])(?::(\d{1,5}))?$/i.exec(trimmed);
    if (!m) return false;
    if (m[2] !== undefined) {
      const port = Number(m[2]);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return false;
    }
    return true;
  }

  async function handleRequest(req, res) {
    const rawHost = String(req.headers?.host || '').trim();
    if (!isAllowedLoopbackHostHeader(rawHost)) {
      writeAudit({ action: 'host_header_rejected', targetRef: rawHost.slice(0, 80), outcome: '403_invalid_host' });
      return sendJson(res, 403, { error: 'invalid_host_header' });
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const p = url.pathname;
    const method = req.method || 'GET';

    try {
      // Static assets (loopback Developer Console UI only)
      if (method === 'GET' && (p === '/' || p === '/index.html')) return serveStatic(res, 'index.html');
      if (method === 'GET' && p === '/app.js') return serveStatic(res, 'app.js');
      if (method === 'GET' && p === '/styles.css') return serveStatic(res, 'styles.css');

      // Block bulk export attempts explicitly
      if (p.includes('/export') || url.searchParams.get('format') === 'csv') {
        writeAudit({ action: 'bulk_export_blocked', targetRef: p, outcome: '403_blocked' });
        return sendJson(res, 403, { error: 'unrestricted_export_disabled' });
      }

      // Health (non-sensitive banner metadata only)
      if (method === 'GET' && p === '/api/admin/health') {
        return sendJson(res, 200, {
          ok: true,
          isolatedStandalone: true,
          connectedToProduction: false,
          syntheticLabDataOnly: true,
          banner: 'SYNTHETIC LAB DATA ONLY — NOT CONNECTED TO PRODUCTION'
        });
      }

      // Simulated MFA step 1: challenge
      if (method === 'POST' && p === '/api/admin/auth/login') {
        const body = await readJsonBody(req);
        const role = String(body.role || '');
        const operatorId = String(body.operatorId || 'lab-operator').trim().slice(0, 40) || 'lab-operator';
        if (!ALLOWED_ROLES.includes(role)) {
          return sendJson(res, 400, { error: 'invalid_role', allowedRoles: ALLOWED_ROLES });
        }
        const challengeId = crypto.randomBytes(16).toString('hex');
        const code = String(crypto.randomInt(100000, 1000000));
        const expiresAt = Date.now() + 2 * 60 * 1000;
        challenges.set(challengeId, { operatorId, role, code, expiresAt });
        writeAudit({ actorId: operatorId, role, action: 'mfa_challenge_issued', outcome: 'pending_mfa' });
        return sendJson(res, 200, {
          challengeId,
          role,
          operatorId,
          expiresInSeconds: 120,
          labSimulatedMfaOnly: true,
          simulatedMfaCode: code
        });
      }

      // Simulated MFA step 2: verify code and issue session
      if (method === 'POST' && p === '/api/admin/auth/mfa') {
        const body = await readJsonBody(req);
        const ch = challenges.get(String(body.challengeId || ''));
        if (!ch || Date.now() > ch.expiresAt) {
          return sendJson(res, 401, { error: 'invalid_or_expired_challenge' });
        }
        if (!timingSafeEqualStr(String(body.code || '').trim(), ch.code)) {
          writeAudit({ actorId: ch.operatorId, role: ch.role, action: 'mfa_verify', outcome: '401_bad_code' });
          return sendJson(res, 401, { error: 'invalid_mfa_code' });
        }
        challenges.delete(String(body.challengeId));
        const token = crypto.randomBytes(32).toString('hex');
        const expiresAt = Date.now() + sessionTtlMs;
        sessions.set(token, { operatorId: ch.operatorId, role: ch.role, mfaVerified: true, expiresAt });
        writeAudit({ actorId: ch.operatorId, role: ch.role, action: 'mfa_verify', outcome: 'session_created' });
        return sendJson(
          res,
          200,
          { token, operatorId: ch.operatorId, role: ch.role, mfaVerified: true, expiresAt },
          { 'Set-Cookie': `bd_admin_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/` }
        );
      }

      if (method === 'POST' && p === '/api/admin/auth/logout') {
        const sess = getSession(req);
        if (sess) {
          revokeSession(sess.token);
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'logout', outcome: 'revoked' });
        }
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'bd_admin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' }
        );
      }

      if (method === 'GET' && p === '/api/admin/auth/me') {
        const sess = requireRoles(req, res, ALLOWED_ROLES, 'auth_me');
        if (!sess) return;
        return sendJson(res, 200, {
          operatorId: sess.operatorId,
          role: sess.role,
          mfaVerified: sess.mfaVerified,
          expiresAt: sess.expiresAt
        });
      }

      if (method === 'GET' && p === '/api/admin/developer-overview') {
        const sess = requireRoles(req, res, ['analytics'], 'developer_overview');
        if (!sess) return;
        // The simulated MFA lab may only contact the local development Worker.
        const token = process.env.BLOOMDAY_ADMIN_TOKEN?.trim();
        const port = Number(process.env.BLOOMDAY_DEV_PORT || 8787);
        if (!token || !Number.isInteger(port) || port < 1 || port > 65535) {
          return sendJson(res, 503, { error: 'local_telemetry_unconfigured' });
        }
        try {
          const upstream = await fetch(`http://127.0.0.1:${port}/api/admin/developer-overview`, {
            headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(5000)
          });
          if (!upstream.ok) throw new Error('Overview unavailable');
          const data = await upstream.json();
          const sections = ['today','habits','weekly','space','study','companion','kitchen','money','travel','style','play','printable'];
          const users = data.users.map(({ shortId, displayName, countryCode, onlineNow, sectionSeconds }) => ({
            shortId, displayName, countryCode, onlineNow,
            sectionSeconds: Object.fromEntries(sections.filter(k => Number.isSafeInteger(sectionSeconds?.[k]))
              .map(k => [k, sectionSeconds[k]]))
          }));
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'developer_overview', outcome: 'ok' });
          return sendJson(res, 200, { ok: true, users, totalUsers: users.length,
            onlineNow: users.filter(u => u.onlineNow).length }, { 'Cache-Control': 'no-store' });
        } catch {
          return sendJson(res, 502, { error: 'local_telemetry_unavailable' });
        }
      }

      // ---- D01 / D02 Directory ----
      if (method === 'GET' && p === '/api/admin/directory/summary') {
        const sess = requireRoles(req, res, ALLOWED_ROLES, 'directory_summary');
        if (!sess) return;
        const registered = dbs.dirDb.prepare('SELECT COUNT(*) AS c FROM profiles').get().c;
        const optNamed = dbs.dirDb.prepare('SELECT COUNT(*) AS c FROM profiles WHERE named_metrics = 1').get().c;
        const optSupport = dbs.dirDb.prepare('SELECT COUNT(*) AS c FROM profiles WHERE support_link = 1').get().c;
        const byLang = dbs.dirDb.prepare('SELECT app_language, COUNT(*) AS count FROM profiles GROUP BY app_language ORDER BY count DESC').all();
        const byCountry = dbs.dirDb
          .prepare("SELECT COALESCE(country, 'unspecified') AS country, COUNT(*) AS count FROM profiles GROUP BY COALESCE(country, 'unspecified') ORDER BY count DESC")
          .all();
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'directory_summary', outcome: 'ok' });
        return sendJson(res, 200, {
          registered_accounts: registered,
          guestsCounted: false,
          named_metrics_opted_in: optNamed,
          support_link_opted_in: optSupport,
          byLanguage: byLang,
          byCountry
        });
      }

      if (method === 'GET' && p === '/api/admin/directory/profiles') {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'directory_profiles');
        if (!sess) return;
        const rows = dbs.dirDb
          .prepare(`
            SELECT p.user_id, p.display_name, p.country, p.app_language, p.consent_version,
                   p.named_metrics, p.support_link,
                   COALESCE(a.status, 'unknown') AS age_status,
                   f.month AS favorite_month, f.category AS favorite_category
            FROM profiles p
            LEFT JOIN age_eligibility a ON a.user_id = p.user_id
            LEFT JOIN favorite_month f ON f.user_id = p.user_id
            ORDER BY p.user_id
          `)
          .all()
          .map((r) => {
            const showNamed = r.named_metrics === 1 && r.age_status === 'adult_verified';
            return {
              user_id: `masked_${crypto.createHash('sha256').update(r.user_id).digest('hex').slice(0, 8)}`,
              raw_user_id_hidden: true,
              display_name: showNamed
                ? r.display_name
                : (r.named_metrics === 1 ? '[hidden — minor or unverified age]' : '[hidden — no individual consent]'),
              country: r.country,
              app_language: r.app_language,
              consent_version: r.consent_version,
              named_metrics: r.named_metrics,
              support_link: r.support_link,
              age_status: r.age_status,
              favorite_month: showNamed ? r.favorite_month : null,
              favorite_category: showNamed ? r.favorite_category : null
            };
          });
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'directory_profiles', outcome: 'ok' });
        return sendJson(res, 200, { profiles: rows });
      }

      if (method === 'POST' && p === '/api/admin/directory/profiles') {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'create_profile');
        if (!sess) return;
        const body = await readJsonBody(req);
        const userId = String(body.user_id || '').trim();
        const appLang = String(body.app_language || 'ar').trim();
        const consentVer = String(body.consent_version || 'v1').trim();
        const country = body.country === null || body.country === undefined || body.country === '' ? null : String(body.country).toUpperCase();
        const ageStatus = ALLOWED_AGE_STATUS.includes(body.age_status) ? body.age_status : 'unknown';
        const namedMetrics = body.named_metrics ? 1 : 0;
        const supportLink = body.support_link ? 1 : 0;
        if (!userId || !['ar', 'en'].includes(appLang)) {
          return sendJson(res, 400, { error: 'invalid_profile_input' });
        }
        try {
          dbs.dirDb
            .prepare('INSERT INTO profiles(user_id, display_name, country, app_language, consent_version, named_metrics, support_link) VALUES(?,?,?,?,?,?,?)')
            .run(userId, body.display_name ?? null, country, appLang, consentVer, namedMetrics, supportLink);
          dbs.dirDb.prepare('INSERT INTO age_eligibility(user_id, status) VALUES(?,?)').run(userId, ageStatus);
        } catch (err) {
          return sendJson(res, 422, { error: 'constraint_violation', detail: err.message });
        }
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'create_profile', targetRef: userId, outcome: 'created' });
        return sendJson(res, 201, { ok: true, user_id: userId, age_status: ageStatus, named_metrics: namedMetrics, support_link: supportLink });
      }

      const consentMatch = /^\/api\/admin\/directory\/profiles\/([^/]+)\/consent$/.exec(p);
      if (method === 'POST' && consentMatch) {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'update_consent');
        if (!sess) return;
        const userId = decodeURIComponent(consentMatch[1]);
        const existing = dbs.dirDb.prepare('SELECT user_id FROM profiles WHERE user_id = ?').get(userId);
        if (!existing) return sendJson(res, 404, { error: 'profile_not_found' });
        const body = await readJsonBody(req);
        if (typeof body.named_metrics === 'boolean' || body.named_metrics === 0 || body.named_metrics === 1) {
          dbs.dirDb.prepare('UPDATE profiles SET named_metrics = ? WHERE user_id = ?').run(body.named_metrics ? 1 : 0, userId);
        }
        if (typeof body.support_link === 'boolean' || body.support_link === 0 || body.support_link === 1) {
          dbs.dirDb.prepare('UPDATE profiles SET support_link = ? WHERE user_id = ?').run(body.support_link ? 1 : 0, userId);
        }
        if (body.age_status && ALLOWED_AGE_STATUS.includes(body.age_status)) {
          dbs.dirDb
            .prepare('INSERT INTO age_eligibility(user_id, status) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET status=excluded.status')
            .run(userId, body.age_status);
        }
        const favCount = dbs.dirDb.prepare('SELECT COUNT(*) AS c FROM favorite_month WHERE user_id = ?').get(userId).c;
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'update_consent', targetRef: userId, outcome: 'ok' });
        return sendJson(res, 200, { ok: true, user_id: userId, remaining_favorite_month_rows: favCount });
      }

      if (method === 'POST' && p === '/api/admin/directory/favorite-month') {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'set_favorite_month');
        if (!sess) return;
        const body = await readJsonBody(req);
        const userId = String(body.user_id || '');
        const month = String(body.month || '');
        const category = String(body.category || '').toLowerCase();
        if (!isIsoMonth(month)) return sendJson(res, 400, { error: 'invalid_month' });
        if (EXCLUDED_CATEGORIES.includes(category) || !ALLOWED_CATEGORIES.includes(category)) {
          return sendJson(res, 422, { error: 'category_excluded', allowedCategories: ALLOWED_CATEGORIES });
        }
        const ageRow = dbs.dirDb.prepare('SELECT status FROM age_eligibility WHERE user_id = ?').get(userId);
        if (!ageRow || ageRow.status !== 'adult_verified') {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'set_favorite_month', targetRef: userId, outcome: '403_age_blocked' });
          return sendJson(res, 403, { error: 'minor_or_unknown_age_blocked' });
        }
        try {
          dbs.dirDb.prepare('INSERT INTO favorite_month(user_id, month, category) VALUES(?,?,?)').run(userId, month, category);
        } catch (err) {
          return sendJson(res, 422, { error: 'consent_or_immutability_violation', detail: err.message });
        }
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'set_favorite_month', targetRef: userId, outcome: 'inserted' });
        return sendJson(res, 201, { ok: true, user_id: userId, month, category });
      }

      const delProfMatch = /^\/api\/admin\/directory\/profiles\/([^/]+)$/.exec(p);
      if (method === 'DELETE' && delProfMatch) {
        const sess = requireRoles(req, res, ['identity-reveal-with-reason'], 'delete_profile');
        if (!sess) return;
        const userId = decodeURIComponent(delProfMatch[1]);
        const info = dbs.dirDb.prepare('DELETE FROM profiles WHERE user_id = ?').run(userId);
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'delete_profile', targetRef: userId, outcome: info.changes ? 'deleted' : 'not_found' });
        return sendJson(res, info.changes ? 200 : 404, { ok: info.changes > 0, deleted: Number(info.changes) });
      }

      // ---- D03 Sealed Monthly Aggregates ----
      if (method === 'GET' && p === '/api/admin/metrics/totals') {
        const sess = requireRoles(req, res, ['analytics'], 'metrics_totals');
        if (!sess) return;
        // Block slicing by country/user/day to prevent small-cohort re-identification.
        for (const forbidden of ['user_id', 'country', 'day', 'slice', 'device']) {
          if (url.searchParams.has(forbidden)) {
            return sendJson(res, 400, { error: 'small_slice_query_blocked', parameter: forbidden });
          }
        }
        const month = url.searchParams.get('month');
        const rows = month
          ? dbs.metDb.prepare('SELECT month, category, contributors, active_minutes, mean_minutes, position FROM ranking WHERE month = ? ORDER BY position, category').all(month)
          : dbs.metDb.prepare('SELECT month, category, contributors, active_minutes, mean_minutes, position FROM ranking ORDER BY month DESC, position, category').all();
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'metrics_totals', targetRef: month || 'all', outcome: 'ok' });
        return sendJson(res, 200, {
          minContributorsThreshold: 20,
          maxMinutesPerContributor: 1800,
          rawEventStreamStored: false,
          ipAddressesStored: false,
          note: 'Do NOT sum contributors across categories to count unique people.',
          excludedCategories: EXCLUDED_CATEGORIES,
          totals: rows
        });
      }

      if (method === 'POST' && p === '/api/admin/metrics/totals') {
        const sess = requireRoles(req, res, ['analytics'], 'ingest_monthly_total');
        if (!sess) return;
        const body = await readJsonBody(req);
        const month = String(body.month || '');
        const category = String(body.category || '').toLowerCase();
        const contributors = Number(body.contributors);
        const activeMinutes = Number(body.active_minutes);
        if (!isIsoMonth(month)) return sendJson(res, 400, { error: 'invalid_month' });
        if (EXCLUDED_CATEGORIES.includes(category) || !ALLOWED_CATEGORIES.includes(category)) {
          return sendJson(res, 422, { error: 'category_excluded', allowedCategories: ALLOWED_CATEGORIES });
        }
        if (!Number.isInteger(contributors) || contributors < 20) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'ingest_monthly_total', targetRef: `${month}:${category}`, outcome: '422_below_20' });
          return sendJson(res, 422, { error: 'group_threshold_not_met', minContributors: 20, received: contributors });
        }
        if (!Number.isInteger(activeMinutes) || activeMinutes < 0 || activeMinutes > contributors * 1800) {
          return sendJson(res, 422, { error: 'active_minutes_out_of_bounds', maxAllowed: contributors * 1800 });
        }
        try {
          dbs.metDb
            .prepare('INSERT INTO totals(month, category, contributors, active_minutes) VALUES(?,?,?,?)')
            .run(month, category, contributors, activeMinutes);
        } catch (err) {
          return sendJson(res, 422, { error: 'metrics_constraint_violation', detail: err.message });
        }
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'ingest_monthly_total', targetRef: `${month}:${category}`, outcome: 'accepted' });
        return sendJson(res, 201, { ok: true, month, category, contributors, active_minutes: activeMinutes });
      }

      // ---- D04 Immutable Feedback Triage ----
      if (method === 'GET' && p === '/api/admin/feedback/triage') {
        const sess = requireRoles(req, res, ALLOWED_ROLES, 'feedback_triage');
        if (!sess) return;
        const groups = dbs.fdbDb.prepare('SELECT category, cluster, kind, tickets, identified_users, anonymous_tickets, highest_priority, unresolved FROM triage').all();
        const overall = dbs.fdbDb
          .prepare('SELECT COUNT(*) AS tickets, COUNT(DISTINCT author_alias) AS identified_users, SUM(author_alias IS NULL) AS anonymous_tickets, SUM(state NOT IN (\'closed\',\'verified\')) AS unresolved FROM tickets')
          .get();
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'feedback_triage', outcome: 'ok' });
        return sendJson(res, 200, {
          overall: {
            tickets: Number(overall.tickets || 0),
            identified_users: Number(overall.identified_users || 0),
            anonymous_tickets: Number(overall.anonymous_tickets || 0),
            unresolved: Number(overall.unresolved || 0)
          },
          groups
        });
      }

      if (method === 'GET' && p === '/api/admin/feedback/tickets') {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'list_tickets');
        if (!sess) return;
        const category = url.searchParams.get('category');
        const tickets = category
          ? dbs.fdbDb.prepare('SELECT id, author_alias, kind, category, cluster, original, month, state, priority, revision FROM tickets WHERE category = ? ORDER BY priority, id').all(category)
          : dbs.fdbDb.prepare('SELECT id, author_alias, kind, category, cluster, original, month, state, priority, revision FROM tickets ORDER BY priority, id').all();
        const sugStmt = dbs.fdbDb.prepare('SELECT version, category, summary, idea, confidence, reviewed FROM suggestions WHERE ticket_id = ? ORDER BY version DESC');
        const out = tickets.map((t) => ({ ...t, suggestions: sugStmt.all(t.id) }));
        const quarantined = dbs.fdbDb.prepare('SELECT record_id, ticket_id, source_version, reason_code, quarantined_at FROM religious_quarantine ORDER BY quarantined_at DESC').all();
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'list_tickets', outcome: 'ok' });
        return sendJson(res, 200, { tickets: out, religiousQuarantine: quarantined });
      }

      if (method === 'POST' && p === '/api/admin/feedback/tickets') {
        const sess = requireRoles(req, res, ['support'], 'create_ticket');
        if (!sess) return;
        const body = await readJsonBody(req);
        const id = String(body.id || `T-${crypto.randomBytes(4).toString('hex').toUpperCase()}`);
        const authorAlias = body.author_alias === null || body.author_alias === undefined || body.author_alias === '' ? null : String(body.author_alias).slice(0, 64);
        const kind = String(body.kind || 'bug');
        const category = String(body.category || 'other').trim().toLowerCase().slice(0, 48);
        const cluster = String(body.cluster || 'general').slice(0, 48);
        const original = typeof body.original === 'string' ? body.original : '';
        const month = String(body.month || '2026-12');
        const priority = Number.isInteger(body.priority) ? body.priority : 2;
        if (EXCLUDED_CATEGORIES.includes(category)) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'create_ticket', targetRef: category, outcome: '422_category_excluded' });
          return sendJson(res, 422, { error: 'category_excluded', excludedCategory: category, allowedCategories: ALLOWED_CATEGORIES });
        }
        if (!ALLOWED_TICKET_KINDS.includes(kind) || !original.length || !isIsoMonth(month)) {
          return sendJson(res, 400, { error: 'invalid_ticket_input' });
        }
        try {
          dbs.fdbDb
            .prepare('INSERT INTO tickets(id, author_alias, kind, category, cluster, original, month, priority) VALUES(?,?,?,?,?,?,?,?)')
            .run(id, authorAlias, kind, category, cluster, original, month, priority);
          if (authorAlias && body.link_user_id && body.explicit_link_consent === true) {
            dbs.fdbDb
              .prepare('INSERT INTO support_link_vault(ticket_id, author_alias, user_id, explicit_consent, linked_at) VALUES(?,?,?,?,?)')
              .run(id, authorAlias, String(body.link_user_id), 1, new Date().toISOString());
          }
        } catch (err) {
          return sendJson(res, 422, { error: 'ticket_constraint_violation', detail: err.message });
        }
        // Audit NEVER copies original ticket text.
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'create_ticket', targetRef: id, outcome: 'created' });
        return sendJson(res, 201, { ok: true, id, anonymous: authorAlias === null });
      }

      const origMatch = /^\/api\/admin\/feedback\/tickets\/([^/]+)\/original$/.exec(p);
      if ((method === 'PATCH' || method === 'PUT') && origMatch) {
        const sess = requireRoles(req, res, ['support', 'identity-reveal-with-reason'], 'attempt_mutate_original');
        if (!sess) return;
        const ticketId = decodeURIComponent(origMatch[1]);
        try {
          // Intentionally let the SQLite trigger reject it as defense-in-depth proof.
          dbs.fdbDb.prepare('UPDATE tickets SET original = ? WHERE id = ?').run('MUTATION_ATTEMPT', ticketId);
          return sendJson(res, 500, { error: 'trigger_missing' });
        } catch (err) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'attempt_mutate_original', targetRef: ticketId, outcome: '409_immutable' });
          return sendJson(res, 409, { error: 'immutable_original', trigger: 'preserve_original', detail: err.message });
        }
      }

      const stateMatch = /^\/api\/admin\/feedback\/tickets\/([^/]+)\/state$/.exec(p);
      if (method === 'PATCH' && stateMatch) {
        const sess = requireRoles(req, res, ['support'], 'update_ticket_state');
        if (!sess) return;
        const ticketId = decodeURIComponent(stateMatch[1]);
        const body = await readJsonBody(req);
        const state = String(body.state || '');
        if (!ALLOWED_TICKET_STATES.includes(state)) return sendJson(res, 400, { error: 'invalid_state' });
        const info = dbs.fdbDb
          .prepare('UPDATE tickets SET state = ?, revision = revision + 1 WHERE id = ?')
          .run(state, ticketId);
        if (!info.changes) return sendJson(res, 404, { error: 'ticket_not_found' });
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'update_ticket_state', targetRef: ticketId, reason: `state->${state}`, outcome: 'updated' });
        return sendJson(res, 200, { ok: true, id: ticketId, state });
      }

      const sugMatch = /^\/api\/admin\/feedback\/tickets\/([^/]+)\/suggestion$/.exec(p);
      if (method === 'POST' && sugMatch) {
        const sess = requireRoles(req, res, ['support'], 'add_suggestion_draft');
        if (!sess) return;
        const ticketId = decodeURIComponent(sugMatch[1]);
        const body = await readJsonBody(req);
        const exists = dbs.fdbDb.prepare('SELECT id FROM tickets WHERE id = ?').get(ticketId);
        if (!exists) return sendJson(res, 404, { error: 'ticket_not_found' });
        const nextVer = (dbs.fdbDb.prepare('SELECT COALESCE(MAX(version), 0) AS m FROM suggestions WHERE ticket_id = ?').get(ticketId).m) + 1;
        const conf = typeof body.confidence === 'number' ? body.confidence : 0.5;
        dbs.fdbDb
          .prepare('INSERT INTO suggestions(ticket_id, version, category, summary, idea, confidence, reviewed) VALUES(?,?,?,?,?,?,0)')
          .run(ticketId, nextVer, body.category ?? null, String(body.summary || '').slice(0, 240), String(body.idea || '').slice(0, 400), conf);
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'add_suggestion_draft', targetRef: ticketId, outcome: 'draft_saved' });
        return sendJson(res, 201, { ok: true, ticket_id: ticketId, version: nextVer, originalModified: false });
      }

      const quarMatch = /^\/api\/admin\/feedback\/tickets\/([^/]+)\/quarantine-religious$/.exec(p);
      if (method === 'POST' && quarMatch) {
        const sess = requireRoles(req, res, ['support'], 'quarantine_religious_id');
        if (!sess) return;
        const ticketId = decodeURIComponent(quarMatch[1]);
        const body = await readJsonBody(req);
        const recordId = String(body.record_id || '').trim();
        if (!/^Q:[1-9]\d{0,2}:[1-9]\d{0,2}$/.test(recordId) && !/^H:[1-9]\d*$/.test(recordId)) {
          return sendJson(res, 400, { error: 'invalid_record_id' });
        }
        dbs.fdbDb
          .prepare('INSERT OR REPLACE INTO religious_quarantine(record_id, ticket_id, source_version, reason_code, quarantined_at) VALUES(?,?,?,?,?)')
          .run(recordId, ticketId, body.source_version ? String(body.source_version).slice(0, 64) : null, String(body.reason_code || 'reported_discrepancy').slice(0, 64), new Date().toISOString());
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'quarantine_religious_id', targetRef: recordId, outcome: 'quarantined_locally' });
        return sendJson(res, 201, { ok: true, record_id: recordId, sourceCorpusModified: false, publisherAutoSend: false });
      }

      // ---- Identity Reveal With Mandatory Audited Reason ----
      if (method === 'POST' && p === '/api/admin/identity/reveal') {
        const sess = requireRoles(req, res, ['identity-reveal-with-reason'], 'identity_reveal');
        if (!sess) return;
        const body = await readJsonBody(req);
        const alias = String(body.alias || '').trim();
        const reason = String(body.reason || '').trim();
        if (!alias) return sendJson(res, 400, { error: 'alias_required' });
        if (reason.length < 12) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'identity_reveal', targetRef: alias, outcome: '400_reason_too_short' });
          return sendJson(res, 400, { error: 'mandatory_reason_required', minLength: 12 });
        }
        const vault = dbs.fdbDb
          .prepare('SELECT user_id, explicit_consent FROM support_link_vault WHERE author_alias = ? AND explicit_consent = 1 LIMIT 1')
          .get(alias);
        if (!vault) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'identity_reveal', targetRef: alias, reason, outcome: '403_no_ticket_link_consent' });
          return sendJson(res, 403, { error: 'no_explicit_ticket_link_consent' });
        }
        const prof = dbs.dirDb.prepare('SELECT user_id, display_name, support_link FROM profiles WHERE user_id = ?').get(vault.user_id);
        if (!prof || prof.support_link !== 1) {
          writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'identity_reveal', targetRef: alias, reason, outcome: '403_profile_support_link_off' });
          return sendJson(res, 403, { error: 'profile_support_link_disabled' });
        }
        // Payload-free audit: records reason & alias ONLY, never ticket text!
        writeAudit({ actorId: sess.operatorId, role: sess.role, action: 'identity_reveal', targetRef: alias, reason, outcome: 'revealed' });
        return sendJson(res, 200, {
          ok: true,
          alias,
          user_id: prof.user_id,
          display_name: prof.display_name,
          reasonAuditedWithoutPayload: true
        });
      }

      if (method === 'GET' && p === '/api/admin/audit') {
        const sess = requireRoles(req, res, ['identity-reveal-with-reason'], 'read_audit_log');
        if (!sess) return;
        const rows = dbs.audDb
          .prepare('SELECT id, ts, actor_id, role, action, target_ref, reason, outcome FROM audit_log ORDER BY id DESC LIMIT 100')
          .all();
        return sendJson(res, 200, { payloadFree: true, entries: rows });
      }

      return sendJson(res, 404, { error: 'not_found' });
    } catch (err) {
      return sendJson(res, err.status || 500, { error: err.message || 'internal_error' });
    }
  }

  const server = http.createServer(handleRequest);

  return {
    server,
    dbs,
    revokeSession,
    revokeRole,
    listen(port = 0) {
      return new Promise((resolve) => {
        // Loopback ONLY: 127.0.0.1
        server.listen(port, '127.0.0.1', () => {
          const addr = server.address();
          resolve({ host: '127.0.0.1', port: addr.port, url: `http://127.0.0.1:${addr.port}` });
        });
      });
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => {
          for (const db of [dbs.dirDb, dbs.metDb, dbs.fdbDb, dbs.audDb]) {
            try { db.close(); } catch { /* noop */ }
          }
          resolve();
        });
      });
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const port = Number(process.env.BLOOMDAY_ADMIN_PORT || 4199);
  const consoleApp = createAdminConsole();
  const info = await consoleApp.listen(port);
  console.log(`BloomDay Isolated Developer Console listening at ${info.url} (SYNTHETIC LAB DATA ONLY)`);
}
