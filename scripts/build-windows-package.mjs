import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildZipBuffer, walkFiles } from './build-ota-bundle.mjs';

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
for (const dir of ['public', 'server', 'worker/src', 'worker/migrations']) {
  for (const { rel } of walkFiles(path.join(root, dir))) {
    if (/(^|\/)\.|\.(sqlite|db|dpapi|keystore|jks|pem|key)|ota\/bloomday-web\.zip/i.test(rel)) continue;
    if (dir !== 'public' && !rel.endsWith(dir === 'worker/migrations' ? '.sql' : '.mjs')) continue;
    add(dir + '/' + rel);
  }
}
const catalogPath = 'public/data/gallery-catalog.json';
const catalog = JSON.parse(fs.readFileSync(path.join(root, catalogPath), 'utf8'));
const packaged = new Set(files.map(({ rel }) => rel));
for (const rel of [catalogPath, ...Object.values(catalog.items).map(({ p }) => 'public/' + p),
  ...Object.values(catalog.curated).map(p => 'public/' + p)]) {
  if (!packaged.has(rel)) throw new Error('Missing offline asset: ' + rel);
}
const zip = buildZipBuffer(files);
const hash = createHash('sha256').update(zip).digest('hex');
const dir = path.join(root, 'dist-windows');
const name = 'BloomDay-v' + version + '-windows-portable.zip';
fs.mkdirSync(dir, { recursive: true });
fs.writeFileSync(path.join(dir, name), zip);
fs.writeFileSync(path.join(dir, name + '.sha256'), hash + '  ' + name + '\n');
console.log(name, zip.length, 'bytes', files.length, 'files', hash);
