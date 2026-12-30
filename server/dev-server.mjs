// Zero-dependency Node.js v26+ local server for BloomDay v6.0 (HTTP + node:sqlite).
// Mirrors the Cloudflare Worker /api/* contract identically AND supports optional
// read-only DPAPI key loading + local background nudge scheduling when run as CLI.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createFaithHttpHandler, createFaithService } from './faith-api.mjs';
import workerEntry, { runDueNudges, ensureExtendedSchema } from '../worker/src/index.mjs';
import { listConfiguredAiProviders } from '../worker/src/ai-engine.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DEFAULT_PUBLIC = path.join(PROJECT_ROOT, 'public');
const SCHEMA_FILES = [
  path.join(PROJECT_ROOT, 'worker', 'migrations', '0001_init.sql'),
  path.join(PROJECT_ROOT, 'worker', 'migrations', '0002_companion_and_push.sql'),
  path.join(PROJECT_ROOT, 'worker', 'migrations', '0004_v7_vault_and_telemetry.sql')
];
const DEFAULT_DB = path.join(PROJECT_ROOT, 'data', 'bloomday.sqlite');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

// Minimal D1-compatible wrapper over Node v26 built-in node:sqlite DatabaseSync (with transactional batch)
function createD1Adapter(sqliteDb) {
  return {
    prepare(sql) {
      let boundArgs = [];
      const stmt = sqliteDb.prepare(sql);
      const isRead = /^\s*(?:SELECT|WITH|PRAGMA)\b/i.test(sql) || /\bRETURNING\b/i.test(sql);
      return {
        bind(...args) {
          boundArgs = args;
          return this;
        },
        async first() {
          const row = stmt.get(...boundArgs);
          return row ?? null;
        },
        async all() {
          const results = stmt.all(...boundArgs);
          return { results };
        },
        async run() {
          const info = stmt.run(...boundArgs);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        },
        _execInBatch() {
          if (isRead) {
            return { success: true, results: stmt.all(...boundArgs) };
          }
          const info = stmt.run(...boundArgs);
          return { success: true, meta: { changes: Number(info?.changes || 0) } };
        }
      };
    },
    async batch(statements) {
      sqliteDb.exec('BEGIN IMMEDIATE');
      const results = [];
      try {
        for (const st of statements) {
          results.push(typeof st._execInBatch === 'function' ? st._execInBatch() : await st.run());
        }
        sqliteDb.exec('COMMIT');
        return results;
      } catch (err) {
        try { sqliteDb.exec('ROLLBACK'); } catch { /* ignore */ }
        throw err;
      }
    }
  };
}

function readDpapiJsonNamesOnly(dpapiPath, keyNames) {
  if (process.platform !== 'win32' || !fs.existsSync(dpapiPath)) return {};
  const psKeys = keyNames.filter(k => /^[A-Za-z0-9_]+$/.test(k)).map(k => `'${k}'`).join(',');
  if (!psKeys) return {};
  const safePath = dpapiPath.replace(/'/g, "''");
  const psScript = [
    "$ErrorActionPreference = 'Stop'",
    'Add-Type -AssemblyName System.Security',
    `$p = '${safePath}'`,
    '$b = [System.IO.File]::ReadAllBytes($p)',
    '$raw = [System.Security.Cryptography.ProtectedData]::Unprotect($b, $null, [System.Security.Cryptography.DataProtectionScope]::CurrentUser)',
    'try { $v = [System.Text.Encoding]::UTF8.GetString($raw) | ConvertFrom-Json } finally { [Array]::Clear($raw, 0, $raw.Length) }',
    '$o = [ordered]@{}',
    `foreach ($k in @(${psKeys})) { $prop = $v.PSObject.Properties[$k]; if ($prop -and -not [string]::IsNullOrWhiteSpace([string]$prop.Value)) { $o[$k] = [string]$prop.Value } }`,
    '$o | ConvertTo-Json -Compress'
  ].join('; ');

  for (const exe of ['pwsh', 'powershell.exe']) {
    const out = spawnSync(exe, ['-NoProfile', '-NonInteractive', '-Command', psScript], {
      shell: false,
      windowsHide: true,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 64 * 1024,
      timeout: 15000
    });
    if (!out.error && out.status === 0 && typeof out.stdout === 'string' && out.stdout.trim()) {
      try { return JSON.parse(out.stdout.trim()); } catch { return {}; }
    }
  }
  return {};
}

function serveStatic(res, publicDir, pathname) {
  let cleanPath;
  try { cleanPath = decodeURIComponent(pathname); }
  catch {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Bad path' }));
    return;
  }
  if (cleanPath === '/' || !cleanPath) cleanPath = '/index.html';
  const resolvedRoot = path.resolve(publicDir);
  const fullPath = path.resolve(resolvedRoot, '.' + cleanPath);
  if (/[\\:\x00]/.test(cleanPath) || cleanPath.split('/').includes('..') ||
      (fullPath !== resolvedRoot && !fullPath.startsWith(resolvedRoot + path.sep))) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'Forbidden' }));
    return;
  }
  let target = fullPath;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    const ext = path.extname(target);
    if (!ext) target = path.join(resolvedRoot, 'index.html');
    else {
      res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Not Found' }));
      return;
    }
  }
  // Resolve symlinks and Windows junctions before opening a public file.
  const realTarget = fs.realpathSync(target);
  if (!realTarget.startsWith(fs.realpathSync(resolvedRoot) + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  const data = fs.readFileSync(realTarget);
  const ext = path.extname(target).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    'X-Content-Type-Options': 'nosniff',
    ...(ext === '.html' ? { 'Permissions-Policy': 'camera=(), geolocation=()' } : {}),
    'Content-Length': data.length
  });
  res.end(data);
}

function readRawBody(req, maxBytes = 640 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('Payload too large');
        err.status = 413;
        reject(err);
        // Drain oversized requests so the client receives the 413 response.
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export async function createBloomDayServer({
  dbPath = DEFAULT_DB,
  adminToken = process.env.BLOOMDAY_ADMIN_TOKEN || '',
  port = Number(process.env.PORT || 8787),
  host = '127.0.0.1',
  publicDir = DEFAULT_PUBLIC,
  loadVaultKeys = false,
  startScheduler = false,
  envOverrides = {}
} = {}) {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  for (const sf of SCHEMA_FILES) {
    db.exec(fs.readFileSync(sf, 'utf8'));
  }

  const vaultEnv = {};
  if (loadVaultKeys) {
    Object.assign(vaultEnv, readDpapiJsonNamesOnly('E:\\AI-Workspace\\secrets\\master-keys.dpapi', [
      'GEMINI_API_KEY', 'GROQ_API_KEY', 'OPENROUTER_API_KEY', 'ZAI_API_KEY', 'COHERE_API_KEY',
      'FREELLMAPI_UNIFIED_KEY', 'TELEGRAM_BOT_TOKEN'
    ]));
    Object.assign(vaultEnv, readDpapiJsonNamesOnly('E:\\AI-Workspace\\secrets\\bloomday-keys.dpapi', [
      'BLOOMDAY_ADMIN_TOKEN', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'
    ]));
  }

  const d1 = createD1Adapter(db);
  await ensureExtendedSchema(d1);

  const policyEnv = {};
  for (const key of [
    'BLOOM_LOCAL_ONLY', 'BLOOM_AI_CLOUD', 'BLOOM_BRIDGE_DISPATCH', 'BLOOM_SYNC_REMOTE',
    'BLOOM_EXTERNAL_MEDIA', 'BLOOM_PUSH_REMOTE', 'BLOOM_ALLOW_BILLING', 'BLOOM_MAX_USD',
    'BLOOM_AUDIENCE_AGE', 'BLOOM_DATA_CLASS', 'BLOOM_STRICT_ELIGIBILITY',
    'BLOOM_DISTRIBUTION_MODE', 'BLOOM_GLOBAL_DAILY_AI_LIMIT', 'BLOOM_PUSH_GRACE_WINDOW_MIN',
    'BLOOM_OPS_MAX_BYTES', 'CROSSREF_MAILTO'
  ]) {
    if (process.env[key] !== undefined) policyEnv[key] = process.env[key];
  }

  const workerEnv = {
    DB: d1,
    FREELLMAPI_URL: process.env.FREELLMAPI_URL || (loadVaultKeys ? 'http://127.0.0.1:3131/v1' : ''),
    FREELLMAPI_KEY: process.env.FREELLMAPI_KEY || vaultEnv.FREELLMAPI_UNIFIED_KEY || '',
    GEMINI_API_KEY: process.env.GEMINI_API_KEY || vaultEnv.GEMINI_API_KEY || '',
    GROQ_API_KEY: process.env.GROQ_API_KEY || vaultEnv.GROQ_API_KEY || '',
    ZAI_API_KEY: process.env.ZAI_API_KEY || vaultEnv.ZAI_API_KEY || '',
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || vaultEnv.OPENROUTER_API_KEY || '',
    COHERE_API_KEY: process.env.COHERE_API_KEY || vaultEnv.COHERE_API_KEY || '',
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || vaultEnv.TELEGRAM_BOT_TOKEN || '',
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || vaultEnv.VAPID_PUBLIC_KEY || '',
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || vaultEnv.VAPID_PRIVATE_KEY || '',
    VAPID_SUBJECT: process.env.VAPID_SUBJECT || vaultEnv.VAPID_SUBJECT || 'mailto:khaledwalid164@gmail.com',
    BLOOMDAY_ADMIN_TOKEN: adminToken || vaultEnv.BLOOMDAY_ADMIN_TOKEN || '',
    ...policyEnv,
    OTA_MANIFEST_JSON: (() => {
      try {
        const mf = path.join(publicDir, 'ota', 'manifest.json');
        return fs.existsSync(mf) ? fs.readFileSync(mf, 'utf8') : '';
      } catch { return ''; }
    })(),
    ...envOverrides
  };

  let schedulerTimer = null;
  if (startScheduler) {
    schedulerTimer = setInterval(() => {
      runDueNudges(workerEnv, { now: new Date() }).catch(() => {});
    }, 60 * 1000);
    if (schedulerTimer.unref) schedulerTimer.unref();
  }

  const faithService = createFaithService({
    faithDbPath: envOverrides.BLOOMDAY_FAITH_DB,
    englishDbPath: envOverrides.BLOOMDAY_ENGLISH_DB
  });
  const handleFaith = createFaithHttpHandler(faithService);
  const server = http.createServer(async (req, res) => {
    let urlObj;
    try { urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`); }
    catch {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: 'Bad URL' }));
      return;
    }

    try {
      if (!urlObj.pathname.startsWith('/api/')) {
        // URL parsing normalizes dot segments before we can reject them.
        return serveStatic(res, publicDir, req.url.split(/[?#]/, 1)[0]);
      }
      if (urlObj.pathname.startsWith('/api/faith/')) {
        return handleFaith(req, res, urlObj);
      }
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
      }
      const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(req.method || 'GET');
      const maxBodyBytes = urlObj.pathname.startsWith('/api/study/') || urlObj.pathname === '/api/transcribe'
        ? 9 * 1024 * 1024
        : 640 * 1024;
      const limit = urlObj.pathname === '/api/vault/push' ? 512 * 1024 : maxBodyBytes;
      const bodyBuf = hasBody ? await readRawBody(req, limit) : undefined;
      const webReq = new Request(urlObj.toString(), {
        method: req.method,
        headers,
        ...(hasBody && bodyBuf && bodyBuf.length ? { body: bodyBuf } : {})
      });
      const webRes = await workerEntry.fetch(webReq, workerEnv, {
        waitUntil(p) { Promise.resolve(p).catch(() => {}); }
      });
      const outBuf = Buffer.from(await webRes.arrayBuffer());
      const outHeaders = {};
      webRes.headers.forEach((val, key) => { outHeaders[key] = val; });
      outHeaders['Content-Length'] = outBuf.length;
      res.writeHead(webRes.status, outHeaders);
      res.end(outBuf);
    } catch (e) {
      const status = e?.status || 500;
      const payload = JSON.stringify({ ok: false, error: e?.message || 'Internal Error' });
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(payload) });
      res.end(payload);
    }
  });

  server.once('close', () => faithService.close());
  await new Promise(resolve => server.listen(port, host, resolve));
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const actualUrl = `http://${host}:${actualPort}`;

  return {
    server,
    db,
    port: actualPort,
    url: actualUrl,
    aiProviders: listConfiguredAiProviders(workerEnv),
    runLocalDueNudges: (opts) => runDueNudges(workerEnv, opts),
    close: () => new Promise(resolve => {
      if (schedulerTimer) clearInterval(schedulerTimer);
      server.close(() => {
        try { db.close(); } catch { /* ignore */ }
        resolve();
      });
    })
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createBloomDayServer({ loadVaultKeys: true, startScheduler: true }).then(({ url, aiProviders }) => {
    console.log(`BloomDay v7.0 running at ${url} (providers: ${aiProviders.join(', ') || 'local-fallback'})`);
  }).catch(err => {
    console.error('Failed to start BloomDay:', err);
    process.exit(1);
  });
}
