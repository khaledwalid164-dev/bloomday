// BloomDay v7.1.0 Automated Release Gate & Deploy Verification Script
// Usage:
//   node scripts/release-bloomday.mjs --check
//   node scripts/release-bloomday.mjs --publish
// Zero external dependencies. 100% pure ESM.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LIVE_BASE = 'https://bloomday-api.khaledwalid164.workers.dev';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist-android', 'ota', 'build', '.gradle']);
const TEXT_EXTS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.json', '.jsonc', '.toml',
  '.yml', '.yaml', '.html', '.css', '.md', '.gradle', '.txt', '.sh', '.ps1', '.env'
]);

const SECRET_PATTERNS = [
  { name: 'Google API key', re: /AIza[0-9A-Za-z_-]{20}/ },
  { name: 'Groq API key', re: /gsk_[0-9A-Za-z]{20}/ },
  { name: 'OpenRouter API key', re: /sk-or-v1-[0-9A-Za-z_-]+/ },
  { name: 'GitHub PAT (classic)', re: /ghp_[0-9A-Za-z]{20}/ },
  { name: 'GitHub OAuth token', re: /gho_[0-9A-Za-z]{20}/ },
  { name: 'Private key block', re: /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/ }
];

function runStep(label, cmd, args, cwd = ROOT) {
  console.log(`\n==> ${label}`);
  const isCmdShim = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cmd);
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: isCmdShim
  });
  if (res.error) {
    console.error(`FAIL [${label}]: ${res.error.message}`);
    return false;
  }
  if (res.status !== 0) {
    console.error(`FAIL [${label}]: exited with code ${res.status}`);
    return false;
  }
  console.log(`PASS [${label}]`);
  return true;
}

function verifyOtaIntegrity() {
  console.log('\n==> Verify OTA bundle SHA-256 & manifest metadata');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const zipPath = path.join(ROOT, 'public', 'ota', 'bloomday-web.zip');
  const manifestPath = path.join(ROOT, 'public', 'ota', 'manifest.json');
  if (!fs.existsSync(zipPath)) {
    console.error(`FAIL: Missing ${zipPath}`);
    return { ok: false, manifest: null };
  }
  if (!fs.existsSync(manifestPath)) {
    console.error(`FAIL: Missing ${manifestPath}`);
    return { ok: false, manifest: null };
  }
  const zipBuf = fs.readFileSync(zipPath);
  const actualSha = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  if (String(manifest.sha256 || '').toLowerCase() !== actualSha) {
    console.error(`FAIL: SHA-256 mismatch (manifest=${manifest.sha256}, actual=${actualSha})`);
    return { ok: false, manifest };
  }
  if (Number(manifest.sizeBytes) !== zipBuf.length) {
    console.error(`FAIL: Size mismatch (manifest=${manifest.sizeBytes}, actual=${zipBuf.length})`);
    return { ok: false, manifest };
  }
  if (String(manifest.version) !== String(pkg.version)) {
    console.error(`FAIL: Version mismatch (manifest=${manifest.version}, package.json=${pkg.version})`);
    return { ok: false, manifest };
  }
  console.log(`PASS [OTA Integrity] version=${manifest.version} bytes=${zipBuf.length} sha256=${actualSha}`);
  return { ok: true, manifest };
}

function walkRepoFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRepoFiles(full, out);
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function scanForSecrets() {
  console.log('\n==> Scan source files for leaked secrets');
  const selfPath = path.resolve(fileURLToPath(import.meta.url));
  const files = walkRepoFiles(ROOT);
  const hits = [];
  for (const full of files) {
    if (path.resolve(full) === selfPath) continue;
    const ext = path.extname(full).toLowerCase();
    const base = path.basename(full).toLowerCase();
    if (!TEXT_EXTS.has(ext) && !base.startsWith('.env')) continue;
    let stat;
    try {
      stat = fs.statSync(full);
      if (stat.size > 2 * 1024 * 1024) continue;
    } catch {
      continue;
    }
    const content = fs.readFileSync(full, 'utf8');
    const rel = path.relative(ROOT, full).replace(/\\/g, '/');
    for (const pat of SECRET_PATTERNS) {
      if (pat.re.test(content)) {
        hits.push(`${rel} matched [${pat.name}]`);
      }
    }
  }
  if (hits.length > 0) {
    console.error('FAIL [Secret Scan]:');
    for (const h of hits) console.error(`  - ${h}`);
    return false;
  }
  console.log(`PASS [Secret Scan] checked ${files.length} files, 0 leaks detected`);
  return true;
}

function runCheck() {
  const nodeBin = process.execPath;
  if (!runStep('i18n parity', nodeBin, ['scripts/check-i18n-parity.mjs'])) return { ok: false };
  if (!runStep('build:ota bundle', nodeBin, ['scripts/build-ota-bundle.mjs'])) return { ok: false };
  const ota = verifyOtaIntegrity();
  if (!ota.ok) return { ok: false };
  const faithDb = path.resolve(ROOT, '..', 'kit', 'BloomDay-Antigravity', 'v2', 'faith.sqlite');
  const englishDb = path.resolve(ROOT, '..', 'kit', 'BloomDay-Antigravity', 'v3', 'english.sqlite');
  const suites = [
    'test/migration-rollback.test.mjs',
    'test/wave6-radical-closure.test.mjs',
    'test/v7-blueprint-acceptance.test.mjs',
    'test/v71-security-and-gallery.test.mjs'
  ];
  if (fs.existsSync(faithDb) && fs.existsSync(englishDb)) {
    suites.unshift('test/integrated-v2-v3.test.mjs');
  } else {
    console.log('SKIP [test/integrated-v2-v3.test.mjs] requires both v2/faith.sqlite and v3/english.sqlite in ../kit/BloomDay-Antigravity');
  }
  if (!runStep('migration rollback, Wave 6, v7 Blueprint and available integration tests', nodeBin, ['--test', ...suites])) return { ok: false };
  if (!runStep('npm test (test/bloomday.test.mjs)', nodeBin, ['--test', 'test/bloomday.test.mjs'])) return { ok: false };
  if (!runStep('comprehensive-1000 suite', nodeBin, ['--test', 'test/comprehensive-1000.test.mjs'])) return { ok: false };
  const megaPath = path.join(ROOT, 'test', 'mega-5000.test.mjs');
  if (fs.existsSync(megaPath)) {
    if (!runStep('mega-5000 suite', nodeBin, ['--test', 'test/mega-5000.test.mjs'])) return { ok: false };
  } else {
    console.log('\nSKIP [mega-5000 suite]: test/mega-5000.test.mjs not present');
  }
  if (!scanForSecrets()) return { ok: false };
  return { ok: true, manifest: ota.manifest };
}

async function verifyLiveDeployment(expectedManifest) {
  console.log('\n==> Verify live deployment endpoints');
  const healthRes = await fetch(`${LIVE_BASE}/api/health`, {
    method: 'GET',
    signal: AbortSignal.timeout(15000)
  });
  if (!healthRes.ok) {
    console.error(`FAIL [/api/health]: HTTP ${healthRes.status}`);
    return false;
  }
  console.log(`PASS [/api/health]: HTTP ${healthRes.status}`);

  const manRes = await fetch(`${LIVE_BASE}/api/ota/manifest`, {
    method: 'GET',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000)
  });
  if (!manRes.ok) {
    console.error(`FAIL [/api/ota/manifest]: HTTP ${manRes.status}`);
    return false;
  }
  const liveMan = await manRes.json().catch(() => ({}));
  if (expectedManifest) {
    if (String(liveMan.version) !== String(expectedManifest.version) || String(liveMan.sha256).toLowerCase() !== String(expectedManifest.sha256).toLowerCase()) {
      console.error(`FAIL [/api/ota/manifest]: mismatch live=(${liveMan.version}, ${liveMan.sha256}) vs local=(${expectedManifest.version}, ${expectedManifest.sha256})`);
      return false;
    }
  }
  console.log(`PASS [/api/ota/manifest]: version=${liveMan.version} sha256=${liveMan.sha256}`);

  const zipHead = await fetch(`${LIVE_BASE}/ota/bloomday-web.zip`, {
    method: 'HEAD',
    signal: AbortSignal.timeout(15000)
  });
  if (!zipHead.ok) {
    console.error(`FAIL [HEAD /ota/bloomday-web.zip]: HTTP ${zipHead.status}`);
    return false;
  }
  console.log(`PASS [HEAD /ota/bloomday-web.zip]: HTTP ${zipHead.status}`);
  return true;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const doPublish = args.has('--publish');
  const doCheck = args.has('--check') || !doPublish;

  if (doCheck || doPublish) {
    const check = runCheck();
    if (!check.ok) {
      console.error('\nRELEASE GATE FAILED.');
      process.exit(1);
    }
    if (!doPublish) {
      console.log('\nRELEASE GATE CHECK PASSED.');
      process.exit(0);
    }

    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const deployed = runStep('wrangler deploy (worker/)', npxBin, ['wrangler', 'deploy'], path.join(ROOT, 'worker'));
    if (!deployed) {
      console.error('\nPUBLISH FAILED during wrangler deploy.');
      process.exit(1);
    }

    const liveOk = await verifyLiveDeployment(check.manifest);
    if (!liveOk) {
      console.error('\nPUBLISH VERIFICATION FAILED.');
      process.exit(1);
    }
    console.log('\nRELEASE PUBLISHED & VERIFIED LIVE.');
    process.exit(0);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('RELEASE SCRIPT ERROR:', err?.message || err);
    process.exit(1);
  });
}
