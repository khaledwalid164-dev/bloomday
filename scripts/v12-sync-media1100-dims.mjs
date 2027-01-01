import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public');
const JSON_PATH = path.join(PUB, 'data', 'media-1100.json');

function webpDims(buf) {
  if (buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    return {
      w: 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16)),
      h: 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16))
    };
  }
  if (chunk === 'VP8 ') {
    return {
      w: buf.readUInt16LE(26) & 0x3fff,
      h: buf.readUInt16LE(28) & 0x3fff
    };
  }
  if (chunk === 'VP8L') {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  return null;
}

const data = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
let total = 0, updated = 0, missing = 0, badHeader = 0;

for (const item of Object.values(data.items || {})) {
  total++;
  const rel = String(item.p || '').replace(/^\.?\//, '');
  const fp = path.join(PUB, rel);
  if (!fs.existsSync(fp)) { missing++; continue; }
  const dims = webpDims(fs.readFileSync(fp));
  if (!dims) { badHeader++; continue; }
  if (item.w !== dims.w || item.h !== dims.h) {
    item.w = dims.w;
    item.h = dims.h;
    updated++;
  }
}

fs.writeFileSync(JSON_PATH, JSON.stringify(data), 'utf8');
console.log(JSON.stringify({ total, updated, missing, badHeader }));
if (missing > 0 || badHeader > 0) process.exit(1);
