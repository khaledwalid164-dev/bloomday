import fs from 'node:fs';
import path from 'node:path';
import { isExtraMedia } from '../../public/js/asset-url.js';
import { walkFiles } from '../../scripts/build-ota-bundle.mjs';

const mobile = path.resolve(import.meta.dirname, '..');
const source = path.resolve(mobile, '../public');
const output = path.join(mobile, 'www-slim');
// Only discard our generated directory, never follow a junction into public/.
if (fs.existsSync(output)) {
  if (fs.realpathSync(output) !== path.join(fs.realpathSync(mobile), 'www-slim')) {
    throw new Error('Unexpected native staging location');
  }
  fs.rmSync(output, { recursive: true });
}
let copied = 0;
let omitted = 0;
// The shared walker already excludes recursive OTA archives and _headers.
for (const { full, rel } of walkFiles(source)) {
  if (isExtraMedia(rel)) {
    omitted++;
    continue;
  }
  const target = path.join(output, rel);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(full, target);
  copied++;
}
console.log(`Native offline bundle: ${copied} files, ${omitted} on-demand images`);
