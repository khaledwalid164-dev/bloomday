// Zero-dependency deterministic/reproducible OTA Web Bundle packager for BloomDay v5.1.0+.
// Builds a spec-compliant DEFLATE ZIP archive of `public/` (strictly excluding `ota/`)
// with fixed DOS epoch timestamp (1980-01-01 00:00:00), sorted normalized POSIX paths,
// and fixed external file attributes so repeated builds yield byte-identical SHA-256 (X18).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
// Allow a verification build without replacing the tracked release manifest.
const OTA_DIR = process.env.BLOOMDAY_OTA_DIR
  ? path.resolve(ROOT, process.env.BLOOMDAY_OTA_DIR)
  : path.join(PUBLIC_DIR, 'ota');
const BUNDLE_NAME = 'bloomday-web.zip';
const BUNDLE_URL = 'https://bloomday-api.khaledwalid164.workers.dev/ota/bloomday-web.zip';
const RELEASE_URL = 'https://github.com/khaledwalid164-dev/bloomday/releases/latest';

// Deterministic ZIP constants (1980-01-01 00:00:00 UTC)
export const FIXED_DOS_TIME = 0x0000;
export const FIXED_DOS_DATE = ((1980 - 1980) << 9) | (1 << 5) | 1; // 0x0021
export const FIXED_EXTERNAL_ATTR = 0x00000000;

// Standard IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function normalizePosixPath(relPath) {
  return String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+/g, '/');
}

function compareCodeUnits(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function walkFiles(dir, baseDir = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = normalizePosixPath(path.relative(baseDir, full));
    if (!rel) continue;
    // Strictly skip ota/ to prevent recursive bundling!
    if (rel === 'ota' || rel.startsWith('ota/')) continue;
    // Skip Cloudflare Static Assets _headers metadata from Capacitor/OTA ZIP
    if (rel === '_headers') continue;
    if (entry.isDirectory()) {
      walkFiles(full, baseDir, out);
    } else if (entry.isFile()) {
      out.push({ full, rel });
    }
  }
  return out.sort((a, b) => compareCodeUnits(a.rel, b.rel));
}

// Collapse CSS whitespace tokens only. Preserve strings, URLs, license notices,
// and inline comments that separate tokens (e.g. .a/**/.b). Escaped identifiers
// can consume a following space, so leave stylesheets containing escapes intact.
export function compactCss(css) {
  if (css.includes('\\')) return css;
  const tokens = /"[^"]*"|'[^']*'|url\((?:"[^"]*"|'[^']*'|[^'")])*\)|\/\*[\s\S]*?\*\/|[ \r\n\t\f]+/gi;
  return css.replace(tokens, (token, i) => {
    if (/^[ \r\n\t\f]/.test(token)) return ' ';
    if (!token.startsWith('/*') || token.startsWith('/*!')) return token;
    const end = i + token.length;
    if (!i || end === css.length || /[ \r\n\t\f]/.test(css[i - 1] + css[end])) return '';
    return token;
  });
}

const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.svg', '.txt', '.xml', '.webmanifest', '.json', '.md']);

export function buildZipBuffer(entries) {
  const sorted = entries
    .map((e) => ({ full: e.full, rel: normalizePosixPath(e.rel) }))
    .sort((a, b) => compareCodeUnits(a.rel, b.rel));

  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const dosTime = FIXED_DOS_TIME;
  const dosDate = FIXED_DOS_DATE;

  for (const { full, rel } of sorted) {
    const nameBuf = Buffer.from(rel, 'utf8');
    const rawFile = fs.readFileSync(full);
    const ext = path.posix.extname(rel).toLowerCase();
    const normalizedFile = TEXT_EXTS.has(ext)
      ? Buffer.from(rawFile.toString('utf8').replace(/\r\n/g, '\n'), 'utf8')
      : rawFile;
    let raw = normalizedFile;
    if (rel.endsWith('.css')) {
      raw = Buffer.from(compactCss(normalizedFile.toString('utf8')), 'utf8');
    } else if (rel.endsWith('.json')) {
      try {
        const min = Buffer.from(JSON.stringify(JSON.parse(normalizedFile.toString('utf8'))), 'utf8');
        if (min.length < normalizedFile.length) raw = min;
      } catch { raw = normalizedFile; }
    }
    const crc = crc32(raw);
    const deflated = zlib.deflateRawSync(raw, { level: 9, memLevel: 9 });
    const useDeflate = deflated.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const body = useDeflate ? deflated : raw;

    // Local file header (30 bytes + filename)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);      // version needed
    lh.writeUInt16LE(0x0800, 6);  // UTF-8 filename flag
    lh.writeUInt16LE(method, 8);
    lh.writeUInt16LE(dosTime, 10);
    lh.writeUInt16LE(dosDate, 12);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(raw.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);
    localParts.push(lh, nameBuf, body);

    // Central directory entry (46 bytes + filename)
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);                   // version made by (fixed DOS/FAT)
    ch.writeUInt16LE(20, 6);                   // version needed
    ch.writeUInt16LE(0x0800, 8);               // UTF-8 filename flag
    ch.writeUInt16LE(method, 10);
    ch.writeUInt16LE(dosTime, 12);
    ch.writeUInt16LE(dosDate, 14);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(body.length, 20);
    ch.writeUInt32LE(raw.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt16LE(0, 30);                   // extra len
    ch.writeUInt16LE(0, 32);                   // comment len
    ch.writeUInt16LE(0, 34);                   // disk start
    ch.writeUInt16LE(0, 36);                   // internal attr
    ch.writeUInt32LE(FIXED_EXTERNAL_ATTR, 38); // fixed external attr
    ch.writeUInt32LE(offset, 42);
    centralParts.push(ch, nameBuf);

    offset += lh.length + nameBuf.length + body.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

function readMinNativeVersionCode() {
  try {
    const gradle = fs.readFileSync(path.join(ROOT, 'mobile', 'android', 'app', 'build.gradle'), 'utf8');
    const m = gradle.match(/versionCode\s+(\d+)/);
    return m ? Number(m[1]) : 510;
  } catch {
    return 510;
  }
}

function resolveReleasedAt() {
  const sde = process.env.SOURCE_DATE_EPOCH;
  if (sde && /^\d+$/.test(sde.trim())) {
    return new Date(Number(sde.trim()) * 1000).toISOString();
  }
  return new Date().toISOString();
}

function signManifestEd25519(manifest) {
  let rawKey = process.env.BLOOMDAY_OTA_ED25519_PRIVATE_KEY || '';
  const keyFile = process.env.BLOOMDAY_OTA_ED25519_PRIVATE_KEY_FILE || '';
  if (!rawKey && keyFile) {
    rawKey = fs.readFileSync(path.resolve(keyFile), 'utf8');
  }
  const trimmed = rawKey.trim();
  if (!trimmed) return false;
  const keyInput = trimmed.startsWith('-----BEGIN')
    ? crypto.createPrivateKey({ key: trimmed, format: 'pem' })
    : crypto.createPrivateKey({ key: Buffer.from(trimmed, 'base64'), format: 'der', type: 'pkcs8' });
  const canonical = `bloomday-ota-v1|${manifest.version}|${manifest.minNativeVersionCode}|${manifest.sha256}|${manifest.sizeBytes}`;
  manifest.sigEd25519 = crypto.sign(null, Buffer.from(canonical, 'utf8'), keyInput).toString('base64');
  return true;
}

export function buildOtaBundle({ dryRun = false } = {}) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const version = String(pkg.version || '5.1.0');
  const minNativeVersionCode = readMinNativeVersionCode();

  // Keep the shared walker inclusive for offline Windows packages.
  let files = walkFiles(PUBLIC_DIR).filter(({ rel, full }) =>
    !rel.startsWith('images/media1100/') &&
    // Curated photos remain in full native/desktop installs and load on demand in OTA.
    !rel.startsWith('images/curated/') &&
    !rel.startsWith('images/gallery/') &&
    !rel.startsWith('images/dishes/') &&
    !rel.startsWith('images/covers/') &&
    !rel.startsWith('images/flags/') &&
    !rel.startsWith('images/outfits/') &&
    !rel.startsWith('images/posters/') &&
    !rel.startsWith('images/travel/') &&
    !rel.startsWith('images/apps/') &&
    !rel.startsWith('data/games/') &&
    !rel.startsWith('data/mushaf/') &&
    rel !== 'data/entertainment-v90.json' &&
    rel !== 'data/entertainment-v100.json' &&
    rel !== 'data/outfits-v100.json' &&
    rel !== 'data/usda-ar-catalog.json' &&
    rel !== 'data/faith-100-hope.json' &&
    !/^data\/travel-(?:EG|DZ|IN|BD)\.json$/.test(rel) &&
    rel !== 'data/faith-verbatim-starter.json' &&
    (rel !== 'data/gallery-catalog.json' || fs.statSync(full).size <= 200_000));
  let zipBuf = buildZipBuffer(files);
  if (zipBuf.length > 3_750_000 && files.some(({ rel }) => rel === 'data/media-1100.json')) {
    files = files.filter(({ rel }) => rel !== 'data/media-1100.json');
    zipBuf = buildZipBuffer(files);
  }
  if (zipBuf.length > 3_750_000) throw new Error('Core OTA exceeds size limit');
  const zipPath = path.join(OTA_DIR, BUNDLE_NAME);

  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const manifest = {
    schema: 1,
    version,
    minNativeVersionCode,
    bundleUrl: BUNDLE_URL,
    sha256,
    sizeBytes: zipBuf.length,
    fileCount: files.length,
    releasedAt: resolveReleasedAt(),
    releaseUrl: RELEASE_URL,
    reproducible: true,
    dosTimestamp: '1980-01-01T00:00:00Z',
    notes: {
      ar: 'تحديث تلقائي آمن لـ BloomDay مع حفظ كامل لبياناتكِ ومزامنة فورية.',
      en: 'Safe automatic BloomDay update with full data preservation and instant sync.'
    }
  };
  const signed = signManifestEd25519(manifest);
  const manifestPath = path.join(OTA_DIR, 'manifest.json');
  if (!dryRun) {
    fs.mkdirSync(OTA_DIR, { recursive: true });
    fs.writeFileSync(zipPath, zipBuf);
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  }

  console.log(`OTA_BUILT version=${version} minNative=${minNativeVersionCode} files=${files.length} bytes=${zipBuf.length} sha256=${sha256} signed=${signed}`);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildOtaBundle({ dryRun: process.argv.includes('--dry-run') });
}
