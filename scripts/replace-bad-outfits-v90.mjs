// Keeps the 26 visually-verified tasteful, modest, colorful outfit photos from outfits-v90.json
// and replaces ONLY the 24 rejected ones (faces/latex/painting/food/duplicate) with clean
// full-color modest fashion, coats, blazers, dresses, and folded garment flat-lays.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const OUT_IMG = path.join(ROOT, 'public/images/outfits');
const JSON_PATH = path.join(ROOT, 'public/data/outfits-v90.json');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v90';
const SHEET_PATH = path.join(TMP, 'v90-outfits-sheet.png');
const UA = 'BloomDayApp/9.0 (https://github.com/khaledwalid164-dev/bloomday)';

const KEEP_IDS = new Set([
  'LOOK05','LOOK06','LOOK07','LOOK08','LOOK17',
  'LOOK21','LOOK22','LOOK23','LOOK24','LOOK30',
  'LOOK35','LOOK36','LOOK37','LOOK38','LOOK39','LOOK40',
  'LOOK41','LOOK42','LOOK43','LOOK44','LOOK45','LOOK46','LOOK47','LOOK48','LOOK49','LOOK50'
]);

const FREE_LIC = /\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4]\.0)?)\b/i;
const BAD_LIC = /\b(nc|nd|noncommercial|noderivatives|fair use)\b/i;
const BAD_TITLE = /(nude|bikini|lingerie|swim|underwear|bra |panties|topless|nsfw|fetish|latex|pvc|goth|bondage|leotard|bodysuit|corset|tattoo|punk|drag|pride|cosplay|halloween|costume|mask|logo|icon|flag|map|diagram|poster|painting|drawing|sketch|illustration|sculpture|statue|doll|museum|archive|historic|antique|vintage|18\d\d|19[0-8]\d|b&w|monochrome|funeral|military|army|uniform|police|soldier|hospital|protest|rally|march|sign|banner|food|fish|plate|meal|dish|rice|recipe|kitchen|portrait|headshot|selfie|man |men |boy |male |guy |actor |minister|president|senat|parliament|election|magazine|book|blouse diagram|pallu)/i;

const REPLACE_CATS = [
  { occasion: 'evening', cat: 'Lakmé_Fashion_Week', max: 10 },
  { occasion: 'modest', cat: 'London_Modest_Fashion_Week', max: 8 },
  { occasion: 'campus', cat: 'Anarkali_salwar_suits', max: 6 },
  { occasion: 'evening', cat: 'Lehenga', max: 6 },
  { occasion: 'modest', cat: 'Muslim_women_in_fashion', max: 6 },
  { occasion: 'autumn', cat: 'Trench_coats', max: 6 },
  { occasion: 'winter', cat: 'Winter_fashion', max: 6 },
  { occasion: 'casual', cat: 'Women_wearing_skirts', max: 6 },
  { occasion: 'work', cat: 'Women_wearing_trousers', max: 6 },
  { occasion: 'casual', cat: 'Sweaters', max: 6 },
  { occasion: 'summer', cat: 'Maxi_dresses', max: 6 },
  { occasion: 'picnic', cat: 'Silk_sarees', max: 6 },
  { occasion: 'evening', cat: 'Handloom_sarees', max: 6 },
  { occasion: 'casual', cat: 'Fashion_shows', max: 8 }
];

const OCCASION_LABELS = {
  casual: ['يومي أنيق', 'Everyday Chic'],
  work: ['عمل ومقابلات', 'Work & Meetings'],
  modest: ['محتشم وهادئ', 'Modest & Calm'],
  campus: ['جامعة ودراسة', 'Campus & Study'],
  evening: ['مساء ومناسبات', 'Evening & Events'],
  autumn: ['خريفي دافئ', 'Warm Autumn'],
  winter: ['شتوي أنيق', 'Cozy Winter'],
  summer: ['صيفي خفيف', 'Breezy Summer'],
  picnic: ['نزهة وربيع', 'Picnic & Spring']
};

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}
function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}
function colorDist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
function colorLabel(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d < 22) return max < 58 ? ['أسود', 'Black'] : max > 220 ? ['أبيض', 'White'] : ['رمادي', 'Grey'];
  const h = (((max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 6) % 6) * 60;
  if (h < 18 || h >= 342) return min > 125 ? ['وردي', 'Blush Pink'] : ['نبيتي/أحمر', 'Berry Red'];
  if (h < 48) return min > 140 ? ['بيج/كريمي', 'Cream Beige'] : max < 185 ? ['بني/جملي', 'Camel Brown'] : ['خوخي/رملي', 'Warm Sand'];
  if (h < 72) return ['خردلي/ذهبي', 'Soft Gold'];
  if (h < 162) return min > 120 ? ['مريمي', 'Sage'] : ['زيتوني/أخضر', 'Olive Green'];
  if (h < 200) return ['فيروزي هادئ', 'Soft Teal'];
  if (h < 258) return max < 120 ? ['كحلي', 'Navy'] : ['أزرق/جينز', 'Denim Blue'];
  return h < 312 ? ['لافندر/بنفسجي', 'Lavender'] : ['وردي هادئ', 'Dusty Rose'];
}

async function analyzePalette(webpBuf) {
  const { data, info } = await sharp(webpBuf)
    .extract({ left: 120, top: 170, width: 360, height: 500 })
    .resize(45, 62, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let chromaSum = 0, pxCount = 0;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    chromaSum += Math.max(r, g, b) - Math.min(r, g, b);
    pxCount++;
    const key = `${Math.floor(r / 28) * 28},${Math.floor(g / 28) * 28},${Math.floor(b / 28) * 28}`;
    const cur = buckets.get(key) || { rgb: [0, 0, 0], count: 0 };
    cur.rgb[0] += r; cur.rgb[1] += g; cur.rgb[2] += b; cur.count += 1;
    buckets.set(key, cur);
  }
  const avgChroma = chromaSum / Math.max(1, pxCount);
  if (avgChroma < 20) return null;
  const ranked = [...buckets.values()].map(b => ({ rgb: b.rgb.map(v => v / b.count), count: b.count })).sort((a, b) => b.count - a.count);
  const chosen = [];
  for (const cand of ranked) {
    if (chosen.every(c => colorDist(c.rgb, cand.rgb) >= 48)) { chosen.push(cand); if (chosen.length >= 4) break; }
  }
  for (const cand of ranked) {
    if (chosen.length >= 3) break;
    if (chosen.every(c => colorDist(c.rgb, cand.rgb) >= 24)) chosen.push(cand);
  }
  return chosen.map(c => {
    const hex = rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]);
    const [ar, en] = colorLabel(hex);
    return { hex, ar, en };
  });
}

function buildNote(occasion, swatches) {
  const nAr = swatches.slice(0, 3).map(s => s.ar).join(' + ');
  const nEn = swatches.slice(0, 3).map(s => s.en).join(' + ');
  const [occAr, occEn] = OCCASION_LABELS[occasion] || ['يومي أنيق', 'Everyday Chic'];
  return {
    ar: `تنسيق ${occAr} متوازن يجمع (${nAr}). أضيفي حقيبة وحذاءً بدرجة محايدة أو مطابقة لإبراز التناغم.`,
    en: `Balanced ${occEn.toLowerCase()} outfit pairing (${nEn}). Finish with a neutral or tone-matching bag and shoes.`
  };
}

function titleStem(t) {
  return t.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_\-\s]*(0?\d+|cropped|copy|front|side|back)$/i, '').slice(0, 20).toLowerCase();
}
async function fetchJson(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(14000) });
      if (r.status === 429 || r.status === 503) { await sleep(2000 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(1200 * i); }
  }
  return null;
}
async function fetchBuf(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(16000) });
      if (r.status === 429 || r.status === 503) { await sleep(2000 * i); continue; }
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1200 * i); }
  }
  return null;
}

const current = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const kept = (current.looks || []).filter(l => KEEP_IDS.has(l.id));
const usedUrls = new Set(kept.map(l => l.sourceUrl).filter(Boolean));
const usedShas = new Set(kept.map(l => l.sha256).filter(Boolean));
const usedStems = new Set();

const fresh = [];
const need = 50 - kept.length;
console.log(`Keeping ${kept.length} clean looks, fetching ${need} replacements...`);

for (const spec of REPLACE_CATS) {
  if (fresh.length >= need) break;
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&gcmtitle=Category:${encodeURIComponent(spec.cat)}&gcmtype=file&gcmsort=timestamp&gcmdir=desc&gcmlimit=45&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=720`;
  const data = await fetchJson(u);
  const pages = Object.values(data?.query?.pages || {});
  let added = 0;
  for (const p of pages) {
    if (fresh.length >= need || added >= spec.max) break;
    const title = String(p.title || '');
    if (BAD_TITLE.test(title)) continue;
    const stem = titleStem(title);
    if (stem.length >= 6 && usedStems.has(stem)) continue;
    const ii = p.imageinfo?.[0];
    if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
    const w = Number(ii.width || 0), h = Number(ii.height || 0);
    if (w < 460 || h < 620) continue;
    const ratio = w / h;
    if (ratio < 0.45 || ratio > 0.85) continue;
    const meta = ii.extmetadata || {};
    const lic = String(meta.LicenseShortName?.value || '').replace(/<[^>]+>/g, '').trim();
    if (!FREE_LIC.test(lic) || BAD_LIC.test(lic)) continue;
    const srcUrl = `https://commons.wikimedia.org/?curid=${p.pageid}`;
    const imgUrl = safeHttps(ii.thumburl || ii.url);
    if (!imgUrl || usedUrls.has(srcUrl) || usedUrls.has(imgUrl)) continue;
    const buf = await fetchBuf(imgUrl);
    if (!buf || buf.length < 22000) continue;
    try {
      const webp = await sharp(buf).rotate().resize(600, 750, { fit: 'cover', position: 'top' }).webp({ quality: 82 }).toBuffer();
      const sha = crypto.createHash('sha256').update(webp).digest('hex');
      if (usedShas.has(sha)) continue;
      const swatches = await analyzePalette(webp);
      if (!swatches) continue;
      usedUrls.add(srcUrl); usedUrls.add(imgUrl); usedShas.add(sha); usedStems.add(stem);
      const [occAr, occEn] = OCCASION_LABELS[spec.occasion];
      const bright = swatches.reduce((acc, s) => acc + (parseInt(s.hex.slice(1,3),16)+parseInt(s.hex.slice(3,5),16)+parseInt(s.hex.slice(5,7),16))/3, 0) / Math.max(1, swatches.length);
      fresh.push({
        occasion: spec.occasion, mood: bright >= 140 ? 'light' : 'deep',
        colors: swatches.map(s => s.hex), swatches, stylistNote: buildNote(spec.occasion, swatches),
        occAr, occEn, webp, sha,
        credit: String(meta.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80),
        license: lic,
        licenseUrl: safeHttps(meta.LicenseUrl?.value) || 'https://commons.wikimedia.org/wiki/Commons:Licensing',
        sourceUrl: srcUrl
      });
      added++;
      console.log(`REPLACE OK +${fresh.length}/${need} (${spec.cat}): ${title.slice(0,48)}`);
    } catch {}
  }
  await sleep(180);
}

// Re-index all 50 cleanly into LOOK01..LOOK50 (keeping temp buffers in memory before overwriting files)
const finalBuffers = [];
const finalLooks = [];
let idx = 1;
for (const old of kept) {
  const buf = fs.readFileSync(path.join(ROOT, 'public', old.photo));
  const id = `LOOK${String(idx).padStart(2, '0')}`;
  finalBuffers.push([id, buf]);
  finalLooks.push({ ...old, id, photo: `images/outfits/${id}.webp` });
  idx++;
}
for (const nf of fresh) {
  const id = `LOOK${String(idx).padStart(2, '0')}`;
  finalBuffers.push([id, nf.webp]);
  finalLooks.push({
    id, photo: `images/outfits/${id}.webp`, occasion: nf.occasion, mood: nf.mood,
    ar: `إطلالة ${nf.occAr} #${idx} — ${nf.swatches.slice(0, 2).map(s => s.ar).join(' و')}`,
    en: `${nf.occEn} Look #${idx} — ${nf.swatches.slice(0, 2).map(s => s.en).join(' & ')}`,
    colors: nf.colors, swatches: nf.swatches, stylistNote: nf.stylistNote,
    credit: nf.credit, license: nf.license, licenseUrl: nf.licenseUrl, sourceUrl: nf.sourceUrl, sha256: nf.sha
  });
  idx++;
}
for (const [id, buf] of finalBuffers) fs.writeFileSync(path.join(OUT_IMG, `${id}.webp`), buf);
fs.writeFileSync(JSON_PATH, JSON.stringify({ schema: 'bloomday.outfits.v9', total: finalLooks.length, uniqueShaCount: new Set(finalLooks.map(x => x.sha256)).size, looks: finalLooks }, null, 2) + '\n');

// Build contact sheet (10x5)
const cw = 150, ch = 188, lh = 26, cols = 10, rows = Math.max(1, Math.ceil(finalLooks.length / cols));
const comps = [];
for (let i = 0; i < finalLooks.length; i++) {
  const lk = finalLooks[i];
  const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
  const img = await sharp(path.join(ROOT, 'public', lk.photo)).resize(cw, ch, { fit: 'cover' }).toBuffer();
  comps.push({ input: img, left: x, top: y });
  const bars = lk.colors.slice(0, 4).map((c, j) => `<rect x="${j * (cw / 4)}" y="0" width="${cw / 4}" height="10" fill="${c}"/>`).join('');
  const svg = Buffer.from(`<svg width="${cw}" height="${lh}"><rect width="${cw}" height="${lh}" fill="#FFF5F7"/>${bars}<text x="5" y="22" font-family="Arial" font-size="10" fill="#5A3A46">${lk.id} ${lk.occasion}</text></svg>`);
  comps.push({ input: svg, left: x, top: y + ch });
}
await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
  .composite(comps).png().toFile(SHEET_PATH);

console.log(`OUTFITS REPLACED DONE: ${finalLooks.length}/50 | uniqueSha=${new Set(finalLooks.map(x => x.sha256)).size}`);
