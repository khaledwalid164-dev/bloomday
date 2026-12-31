import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildZipBuffer, walkFiles } from './build-ota-bundle.mjs';
import { isExtraMedia } from '../public/js/asset-url.js';

const root = path.resolve(import.meta.dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json')));
const files = [];
function add(source, rel = source) {
  const full = path.join(root, source);
  if (!fs.lstatSync(full).isFile()) throw new Error('Expected file: ' + source);
  files.push({ full, rel });
}
for (const name of ['BloomDay.cmd', 'BloomDay-Launcher.vbs', 'README-WINDOWS.md',
  'Install-BloomDay.bat', 'Uninstall-BloomDay.bat',
  'Install-BloomDay-Windows.ps1', 'Uninstall-BloomDay-Windows.ps1']) {
  add('windows/' + name, name);
}
add('store-assets/bloomday.ico', 'bloomday.ico');
add('package.json');
add('LICENSE');
add('ATTRIBUTIONS.md');
add('GALLERY_ATTRIBUTIONS.md');
const mediaPath = 'public/data/media-1100.json';
const media = JSON.parse(fs.readFileSync(path.join(root, mediaPath), 'utf8'));
const offline = new Set();
for (const { ids } of Object.values(media.sections)) {
  const candidates = ids.map(id => media.items[id].p).filter(p => p.startsWith('images/media1100/'));
  // Sample the middle of each quarter so adjacent subjects don't dominate.
  for (let i = 0; i < 4; i++) {
    offline.add(candidates[Math.floor((i + 0.5) * candidates.length / 4)]);
  }
}
if (offline.size !== 120) throw new Error('Expected four media files per section');
for (const dir of ['public', 'server', 'worker/src', 'worker/migrations']) {
  for (const { rel } of walkFiles(path.join(root, dir))) {
    if (dir === 'public' && isExtraMedia(rel)) continue;
    if (rel.startsWith('images/media1100/') && !offline.has(rel)) continue;
    if (/(^|\/)\.|\.(sqlite|db|dpapi|keystore|jks|pem|key)|ota\/bloomday-web\.zip/i.test(rel)) continue;
    if (dir !== 'public' && !rel.endsWith(dir === 'worker/migrations' ? '.sql' : '.mjs')) continue;
    add(dir + '/' + rel);
  }
}
const catalogPath = 'public/data/gallery-catalog.json';
const catalog = JSON.parse(fs.readFileSync(path.join(root, catalogPath), 'utf8'));
const packaged = new Set(files.map(({ rel }) => rel));
for (const rel of [mediaPath, ...Array.from(offline, p => 'public/' + p),
  catalogPath, ...Object.values(catalog.items).map(({ p }) => 'public/' + p),
  ...Object.values(catalog.curated).map(p => 'public/' + p)]) {
  if (!packaged.has(rel)) throw new Error('Missing offline asset: ' + rel);
}
// Snapshot both pairs so the bytes hashed are exactly those passed to the ZIP writer.
function buildVerifiedPackage() {
  const stage = fs.mkdtempSync(path.join(root, '.windows-stage-'));
  const staged = [];
  try {
    // Set the flag in the packaged module only, before any caller resolves URLs.
    const resolver = files.find(file => file.rel === 'public/js/asset-url.js');
    const source = fs.readFileSync(resolver.full, 'utf8');
    resolver.full = path.join(stage, 'asset-url.js');
    staged.push(resolver.full);
    fs.writeFileSync(resolver.full, 'globalThis.BLOOM_MEDIA_REMOTE_FALLBACK = true;\n' + source);
    for (const action of ['Install', 'Uninstall']) {
      const script = files.find(f => f.rel === action + '-BloomDay-Windows.ps1');
      const launcher = files.find(f => f.rel === action + '-BloomDay.bat');
      const bytes = fs.readFileSync(script.full);
      const hash = createHash('sha256').update(bytes).digest('hex').toUpperCase();
      const template = fs.readFileSync(launcher.full, 'utf8');
      const marker = /set "EXPECTED_SHA256=[a-f0-9]{64}"/gi;
      if (template.match(marker)?.length !== 1) throw new Error('Invalid launcher: ' + launcher.rel);
      const stamped = template.replace(marker, 'set "EXPECTED_SHA256=' + hash + '"');
      for (const [entry, data] of [[script, bytes], [launcher, stamped]]) {
        entry.full = path.join(stage, entry.rel);
        staged.push(entry.full);
        fs.writeFileSync(entry.full, data);
      }
      const actual = createHash('sha256').update(fs.readFileSync(script.full)).digest('hex').toUpperCase();
      if (!fs.readFileSync(launcher.full, 'utf8').includes('EXPECTED_SHA256=' + actual + '"')) {
        throw new Error('SHA-256 mismatch: ' + launcher.rel);
      }
    }
    return buildZipBuffer(files);
  } finally {
    for (const file of staged) fs.rmSync(file, { force: true });
    fs.rmdirSync(stage);
  }
}
const zip = buildVerifiedPackage();
if (zip.length >= 75_000_000) throw new Error('Windows package exceeds size limit');
const hash = createHash('sha256').update(zip).digest('hex');
const dir = path.join(root, 'dist-windows');
const name = 'BloomDay-v' + version + '-windows-portable.zip';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, name), zip);
fs.writeFileSync(path.join(dir, name + '.sha256'), hash + '  ' + name + '\n');
console.log(name, zip.length, 'bytes', files.length, 'files', hash);
