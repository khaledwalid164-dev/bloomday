// Fetches all ISO-2 country flags listed in public/data/countries.js from flagcdn.com/w40/
// and converts them via sharp into crisp 40x28 offline WebPs (0 EXIF) under public/images/flags/.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const sharp = createRequire(import.meta.url)('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');
const { COUNTRIES } = await import('../public/data/countries.js');
const OUT_DIR = path.resolve('public/images/flags');
fs.mkdirSync(OUT_DIR, { recursive: true });

const codes = [...new Set(COUNTRIES.map(c => String((Array.isArray(c) ? c[0] : c?.code) || '').toLowerCase()).filter(c => /^[a-z]{2}$/.test(c)))].sort();
let ok = 0, cached = 0;
const failed = [];

async function fetchOne(code) {
  const out = path.join(OUT_DIR, `${code}.webp`);
  if (fs.existsSync(out) && fs.statSync(out).size >= 150) {
    cached++; ok++; return;
  }
  const url = `https://flagcdn.com/w40/${code}.png`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'BloomDayFlagPack/1.0' } });
      if (!res.ok) {
        if (attempt < 3) { await sleep(600 * attempt); continue; }
        failed.push(`${code}:HTTP_${res.status}`); return;
      }
      const raw = Buffer.from(await res.arrayBuffer());
      const buf = await sharp(raw).resize(40, 28, { fit: 'cover' }).webp({ quality: 86 }).toBuffer();
      fs.writeFileSync(out, buf);
      ok++; return;
    } catch (err) {
      if (attempt < 3) { await sleep(600 * attempt); continue; }
      failed.push(`${code}:${err.message}`);
    }
  }
}

let idx = 0;
async function worker() {
  while (idx < codes.length) {
    const code = codes[idx++];
    await fetchOne(code);
  }
}
await Promise.all(Array.from({ length: 8 }, worker));

const totalBytes = fs.readdirSync(OUT_DIR).filter(f => f.endsWith('.webp')).reduce((s, f) => s + fs.statSync(path.join(OUT_DIR, f)).size, 0);
console.log('FLAGS DONE:', JSON.stringify({ total: codes.length, ok, cached, failed, totalKB: Math.round(totalBytes / 1024) }));
if (failed.length > 5) process.exitCode = 1;
