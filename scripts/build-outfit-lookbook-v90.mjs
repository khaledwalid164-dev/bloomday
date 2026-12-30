// Builds BloomDay v9.0 Outfit Lookbook: 50 distinct MODERN FULL-COLOR fashion/outfit photos
// (LOOK01..LOOK50, 600x750 WebP, 0 EXIF, 50/50 unique SHA-256) using newest Wikimedia Commons
// fashion week / modest fashion / ethnic elegance categories (NO CirrusSearch, NO anti-bot bypass).
// Enforces pixel color-saturation gate (rejects B&W/sepia/engravings) and title-prefix burst dedupe.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const OUT_IMG = path.join(ROOT, 'public/images/outfits');
const OUT_JSON = path.join(ROOT, 'public/data/outfits-v90.json');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v90';
const SHEET_PATH = path.join(TMP, 'v90-outfits-sheet.png');
const UA = 'BloomDayApp/9.0 (https://github.com/khaledwalid164-dev/bloomday)';

// Clean previous bad draft images
if (fs.existsSync(OUT_IMG)) fs.rmSync(OUT_IMG, { recursive: true, force: true });
fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const FREE_LIC = /\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4]\.0)?)\b/i;
const BAD_LIC = /\b(nc|nd|noncommercial|noderivatives|fair use)\b/i;
const BAD_TITLE = /(nude|bikini|lingerie|swimsuit|underwear|bra |panties|topless|nsfw|fetish|logo|icon|flag|map|diagram|poster|painting|drawing|sketch|illustration|sculpture|statue|doll|mannequin|museum|18\d\d|19[0-9]\d|black.?and.?white|monochrome|funeral|military|army|uniform|police|soldier|hospital|cosplay|halloween|costume|mask|protest|demonstration|rally|march|sign|banner|strike|pdf|svg|logo|award|trophy|card|sheet music|book|magazine cover|grave|memorial|president|senat|parliament|minister|election|drag queen|pride parade)/i;

const CATS = [
  { occasion: 'evening', cat: 'Paris_Fashion_Week', max: 8 },
  { occasion: 'casual', cat: 'London_Fashion_Week', max: 6 },
  { occasion: 'work', cat: 'Berlin_Fashion_Week', max: 7 },
  { occasion: 'modest', cat: 'Modest_fashion', max: 7 },
  { occasion: 'modest', cat: 'Kaftans', max: 6 },
  { occasion: 'modest', cat: 'Abayas', max: 5 },
  { occasion: 'evening', cat: 'Saris', max: 7 },
  { occasion: 'campus', cat: 'Shalwar_kameez', max: 6 },
  { occasion: 'autumn', cat: 'Women_wearing_coats', max: 6 },
  { occasion: 'casual', cat: 'New_York_Fashion_Week_2022', max: 8 },
  { occasion: 'evening', cat: 'Fashion_in_2025', max: 6 },
  { occasion: 'work', cat: 'Fashion_in_2022', max: 6 },
  { occasion: 'casual', cat: 'Jakarta_Fashion_Week', max: 4 },
  { occasion: 'evening', cat: 'New_York_Fashion_Week_2021', max: 5 }
];

const OCCASION_LABELS = {
  casual: ['يومي أنيق', 'Everyday Chic'],
  work: ['عمل ومقابلات', 'Work & Meetings'],
  modest: ['محتشم وهادئ', 'Modest & Calm'],
  campus: ['جامعة ودراسة', 'Campus & Study'],
  evening: ['مساء ومناسبات', 'Evening & Events'],
  autumn: ['خريفي دافئ', 'Warm Autumn']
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

async function analyzeAndExtractPalette(webpBuf) {
  const { data, info } = await sharp(webpBuf)
    .extract({ left: 120, top: 170, width: 360, height: 500 })
    .resize(45, 62, { fit: 'fill' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let chromaSum = 0;
  let pxCount = 0;
  const buckets = new Map();
  for (let i = 0; i < data.length; i += info.channels) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    chromaSum += chroma;
    pxCount++;
    const key = `${Math.floor(r / 28) * 28},${Math.floor(g / 28) * 28},${Math.floor(b / 28) * 28}`;
    const cur = buckets.get(key) || { rgb: [0, 0, 0], count: 0 };
    cur.rgb[0] += r; cur.rgb[1] += g; cur.rgb[2] += b; cur.count += 1;
    buckets.set(key, cur);
  }
  const avgChroma = chromaSum / Math.max(1, pxCount);
  if (avgChroma < 16) return null; // Reject B&W, grayscale, sepia, line-art

  const ranked = [...buckets.values()].map(b => ({ rgb: b.rgb.map(v => v / b.count), count: b.count })).sort((a, b) => b.count - a.count);
  const chosen = [];
  for (const cand of ranked) {
    if (chosen.every(c => colorDist(c.rgb, cand.rgb) >= 48)) { chosen.push(cand); if (chosen.length >= 4) break; }
  }
  for (const cand of ranked) {
    if (chosen.length >= 3) break;
    if (chosen.every(c => colorDist(c.rgb, cand.rgb) >= 24)) chosen.push(cand);
  }
  const swatches = chosen.map(c => {
    const hex = rgbToHex(c.rgb[0], c.rgb[1], c.rgb[2]);
    const [ar, en] = colorLabel(hex);
    return { hex, ar, en };
  });
  return { avgChroma, swatches };
}

function buildStylistNote(occasion, swatches) {
  const namesAr = swatches.slice(0, 3).map(s => s.ar).join(' + ');
  const namesEn = swatches.slice(0, 3).map(s => s.en).join(' + ');
  const warm = swatches.filter(s => parseInt(s.hex.slice(1,3),16) >= parseInt(s.hex.slice(5,7),16) + 14).length >= Math.ceil(swatches.length / 2);
  const accAr = warm ? 'أضيفي إكسسوارًا ذهبيًا هادئًا أو حقيبة بيج/عسلية.' : 'نسّقيه مع لمسة فضية ناعمة أو حذاء أبيض/كحلي.';
  const accEn = warm ? 'Pair with soft gold jewelry or a warm tan bag.' : 'Balance with subtle silver accents or crisp ivory/navy shoes.';
  const [occAr, occEn] = OCCASION_LABELS[occasion] || ['يومي أنيق', 'Everyday Chic'];
  return {
    ar: `تنسيق ${occAr} يجمع (${namesAr}). ${accAr}`,
    en: `Balanced ${occEn.toLowerCase()} pairing (${namesEn}). ${accEn}`
  };
}

function titleStem(t) {
  return t.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/[_\-\s]*(0?\d+|cropped|copy|front|side|back)$/i, '').slice(0, 22).toLowerCase();
}

async function fetchJson(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (r.status === 429 || r.status === 503) { await sleep(2500 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(1500 * i); }
  }
  return null;
}
async function fetchBuf(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(18000) });
      if (r.status === 429 || r.status === 503) { await sleep(2500 * i); continue; }
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1500 * i); }
  }
  return null;
}

const TARGET = 50;
const usedUrls = new Set();
const usedShas = new Set();
const usedStems = new Set();
const looks = [];

for (const spec of CATS) {
  if (looks.length >= TARGET) break;
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&gcmtitle=Category:${encodeURIComponent(spec.cat)}&gcmtype=file&gcmsort=timestamp&gcmdir=desc&gcmlimit=45&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=720`;
  const data = await fetchJson(u);
  const pages = Object.values(data?.query?.pages || {});
  let added = 0;
  for (const p of pages) {
    if (looks.length >= TARGET || added >= spec.max) break;
    const title = String(p.title || '');
    if (BAD_TITLE.test(title)) continue;
    const stem = titleStem(title);
    if (stem.length >= 6 && usedStems.has(stem)) continue;
    const ii = p.imageinfo?.[0];
    if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
    const w = Number(ii.width || 0), h = Number(ii.height || 0);
    if (w < 500 || h < 620) continue;
    const ratio = w / h;
    if (ratio < 0.5 || ratio > 0.92) continue;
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
      const pal = await analyzeAndExtractPalette(webp);
      if (!pal) continue; // B&W rejected!
      const { swatches } = pal;
      const idx = looks.length + 1;
      const id = `LOOK${String(idx).padStart(2, '0')}`;
      const comment = buildStylistNote(spec.occasion, swatches);
      const [occAr, occEn] = OCCASION_LABELS[spec.occasion];
      const brightness = swatches.reduce((acc, s) => acc + (parseInt(s.hex.slice(1,3),16)+parseInt(s.hex.slice(3,5),16)+parseInt(s.hex.slice(5,7),16))/3, 0) / Math.max(1, swatches.length);
      const mood = brightness >= 140 ? 'light' : 'deep';
      fs.writeFileSync(path.join(OUT_IMG, `${id}.webp`), webp);
      usedUrls.add(srcUrl); usedUrls.add(imgUrl); usedShas.add(sha); usedStems.add(stem);
      looks.push({
        id, photo: `images/outfits/${id}.webp`, occasion: spec.occasion, mood,
        ar: `إطلالة ${occAr} #${idx} — ${swatches.slice(0, 2).map(s => s.ar).join(' و')}`,
        en: `${occEn} Look #${idx} — ${swatches.slice(0, 2).map(s => s.en).join(' & ')}`,
        colors: swatches.map(s => s.hex), swatches, stylistNote: comment,
        credit: String(meta.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80),
        license: lic,
        licenseUrl: safeHttps(meta.LicenseUrl?.value) || 'https://commons.wikimedia.org/wiki/Commons:Licensing',
        sourceUrl: srcUrl, sha256: sha
      });
      added++;
      console.log(`OUTFIT OK ${id} (${spec.cat} chroma=${Math.round(pal.avgChroma)}): ${swatches.map(s => s.hex).join(',')}`);
    } catch {}
  }
  console.log(`CAT ${spec.cat}: +${added} (total=${looks.length})`);
  await sleep(200);
}

fs.writeFileSync(OUT_JSON, JSON.stringify({ schema: 'bloomday.outfits.v9', total: looks.length, uniqueShaCount: usedShas.size, looks }, null, 2) + '\n');

const cw = 150, ch = 188, lh = 26, cols = 10, rows = Math.max(1, Math.ceil(looks.length / cols));
const comps = [];
for (let i = 0; i < looks.length; i++) {
  const lk = looks[i];
  const x = (i % cols) * cw;
  const y = Math.floor(i / cols) * (ch + lh);
  const img = await sharp(path.join(ROOT, 'public', lk.photo)).resize(cw, ch, { fit: 'cover' }).toBuffer();
  comps.push({ input: img, left: x, top: y });
  const bars = lk.colors.slice(0, 4).map((c, j) => `<rect x="${j * (cw / 4)}" y="0" width="${cw / 4}" height="10" fill="${c}"/>`).join('');
  const svg = Buffer.from(`<svg width="${cw}" height="${lh}"><rect width="${cw}" height="${lh}" fill="#FFF5F7"/>${bars}<text x="5" y="22" font-family="Arial" font-size="10" fill="#5A3A46">${lk.id} ${lk.occasion}</text></svg>`);
  comps.push({ input: svg, left: x, top: y + ch });
}
await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
  .composite(comps).png().toFile(SHEET_PATH);

console.log(`OUTFITS DONE: ${looks.length}/${TARGET} | uniqueSha=${usedShas.size}`);
