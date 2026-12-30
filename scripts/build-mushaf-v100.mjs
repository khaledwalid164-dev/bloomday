// Builds BloomDay v10.0 complete 604-page Madani Uthmani Mushaf in 12 lazy-loaded chunks
// (public/data/mushaf/p01.json..p12.json) + index.json (114 Surahs + 30 Juz start pages).
// Source: api.alquran.cloud/v1/quran/quran-uthmani (verbatim Uthmani text, ZERO AI modification).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = path.resolve('public/data/mushaf');
fs.mkdirSync(OUT_DIR, { recursive: true });

console.log('Fetching full Uthmani Quran (6,236 ayahs, 604 pages)...');
const res = await fetch('https://api.alquran.cloud/v1/quran/quran-uthmani', {
  signal: AbortSignal.timeout(45000),
  headers: { 'User-Agent': 'BloomDayMushafBuilder/10.0' }
});
if (!res.ok) throw new Error(`AlQuran Cloud HTTP ${res.status}`);
const payload = await res.json();
const surahsRaw = payload?.data?.surahs || [];
if (surahsRaw.length !== 114) throw new Error(`Expected 114 surahs, got ${surahsRaw.length}`);

/** @type {Map<number, any[]>} */
const pages = new Map();
const surahIndex = [];
const juzStart = new Map();
let totalAyahs = 0;

for (const s of surahsRaw) {
  let startPage = 605;
  for (const a of s.ayahs || []) {
    const pg = Number(a.page);
    if (!Number.isInteger(pg) || pg < 1 || pg > 604) throw new Error(`Invalid page ${pg} in surah ${s.number}:${a.numberInSurah}`);
    if (pg < startPage) startPage = pg;
    if (!juzStart.has(a.juz)) juzStart.set(Number(a.juz), pg);
    if (!pages.has(pg)) pages.set(pg, []);
    pages.get(pg).push({
      s: Number(s.number),
      sn: s.name,
      a: Number(a.numberInSurah),
      j: Number(a.juz),
      t: String(a.text).replace(/^\uFEFF/, '')
    });
    totalAyahs++;
  }
  surahIndex.push({
    n: Number(s.number),
    ar: s.name,
    en: s.englishName,
    tr: s.englishNameTranslation,
    revelation: s.revelationType,
    ayahs: (s.ayahs || []).length,
    startPage
  });
}

if (pages.size !== 604) throw new Error(`Expected 604 pages, got ${pages.size}`);
if (totalAyahs !== 6236) throw new Error(`Expected 6236 ayahs, got ${totalAyahs}`);

// 12 chunks: ~51 pages each (p01 = 1..51, ..., p12 = 562..604)
const CHUNK_SIZE = 51;
const chunksMeta = [];
for (let c = 1; c <= 12; c++) {
  const from = (c - 1) * CHUNK_SIZE + 1;
  const to = Math.min(604, c * CHUNK_SIZE);
  const obj = {};
  for (let p = from; p <= to; p++) obj[String(p)] = pages.get(p);
  const fname = `p${String(c).padStart(2, '0')}.json`;
  const raw = JSON.stringify({ chunk: c, from, to, pages: obj });
  fs.writeFileSync(path.join(OUT_DIR, fname), raw);
  const sha = crypto.createHash('sha256').update(raw).digest('hex');
  chunksMeta.push({ file: fname, from, to, bytes: Buffer.byteLength(raw), sha256: sha });
}

const juzIndex = [...juzStart.entries()].sort((a, b) => a[0] - b[0]).map(([j, startPage]) => ({ j, startPage }));
const index = {
  schema: 'bloomday.mushaf.v10',
  edition: 'quran-uthmani',
  source: 'https://api.alquran.cloud/v1/quran/quran-uthmani',
  aiModified: false,
  totalPages: 604,
  totalSurahs: 114,
  totalAyahs: 6236,
  chunkSize: CHUNK_SIZE,
  chunks: chunksMeta,
  juz: juzIndex,
  surahs: surahIndex
};
fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify(index));
console.log('MUSHAF V10 DONE:', {
  totalPages: pages.size,
  totalAyahs,
  chunks: chunksMeta.length,
  totalMB: (chunksMeta.reduce((s, x) => s + x.bytes, 0) / 1048576).toFixed(2),
  page1Count: pages.get(1).length,
  page604Surahs: [...new Set(pages.get(604).map(x => x.s))]
});
