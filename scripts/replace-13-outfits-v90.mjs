// Replaces ONLY the 13 rejected outfit looks (LOOK26,27,29,34,39,40,41,43,44,46,48,49,50)
// keeping the 37 visually-approved tasteful looks intact.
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
const FIX_SHEET = path.join(TMP, 'v90-outfits-fixes13.png');
const FULL_SHEET = path.join(TMP, 'v90-outfits-sheet.png');
const UA = 'BloomDayApp/9.0 (https://github.com/khaledwalid164-dev/bloomday)';

const REPLACE_IDS = ['LOOK26','LOOK27','LOOK29','LOOK34','LOOK39','LOOK40','LOOK41','LOOK43','LOOK44','LOOK46','LOOK48','LOOK49','LOOK50'];

const FREE_LIC = /\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4]\.0)?)\b/i;
const BAD_LIC = /\b(nc|nd|noncommercial|noderivatives|fair use)\b/i;
const BAD_TITLE = /(swim|bikini|lingerie|underwear|bra |panties|nude|topless|nsfw|fetish|latex|pvc|goth|leotard|bodysuit|baby|child|kid|toddler|infant|bear|teddy|doll|toy|band|concert|stage|mic |sing|music|festival|guitar|couple|pajama|pyjama|sleepwear|mask|selfie|street_crowd|motorbike|scooter|man |men |boy |male |guy |actor |minister|president|senat|parliament|election|mother and child|logo|icon|flag|map|diagram|poster|painting|drawing|sketch|sculpture|museum|archive|antique|vintage|18\d\d|19[0-8]\d|b&w|monochrome|protest|rally|march|sign|banner|food|fish|plate|dish|bridal shop window|display|rack|close-up|closeup)/i;

const CATS = [
  { occasion: 'evening', cat: 'Lakmé_Fashion_Week', max: 6 },
  { occasion: 'modest', cat: 'London_Modest_Fashion_Week', max: 5 },
  { occasion: 'evening', cat: 'Paris_Fashion_Week', max: 5 },
  { occasion: 'work', cat: 'Berlin_Fashion_Week', max: 5 },
  { occasion: 'evening', cat: 'Silk_sarees', max: 4 },
  { occasion: 'evening', cat: 'Handloom_sarees', max: 4 },
  { occasion: 'modest', cat: 'Kaftans', max: 4 },
  { occasion: 'modest', cat: 'Abayas', max: 4 },
  { occasion: 'work', cat: 'Women_wearing_blazers', max: 5 },
  { occasion: 'autumn', cat: 'Women_wearing_coats', max: 5 },
  { occasion: 'autumn', cat: 'Trench_coats', max: 5 }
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
  if (chromaSum / Math.max(1, pxCount) < 20) return null;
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

const data = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const replaceSet = new Set(REPLACE_IDS);
const usedUrls = new Set(data.looks.filter(l => !replaceSet.has(l.id)).map(l => l.sourceUrl).filter(Boolean));
const usedShas = new Set(data.looks.filter(l => !replaceSet.has(l.id)).map(l => l.sha256).filter(Boolean));
const usedStems = new Set();

const fresh = [];
for (const spec of CATS) {
  if (fresh.length >= REPLACE_IDS.length) break;
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&gcmtitle=Category:${encodeURIComponent(spec.cat)}&gcmtype=file&gcmsort=timestamp&gcmdir=desc&gcmlimit=50&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=720`;
  const j = await fetchJson(u);
  const pages = Object.values(j?.query?.pages || {});
  let added = 0;
  for (const p of pages) {
    if (fresh.length >= REPLACE_IDS.length || added >= spec.max) break;
    const title = String(p.title || '');
    if (BAD_TITLE.test(title)) continue;
    const stem = titleStem(title);
    if (stem.length >= 6 && usedStems.has(stem)) continue;
    const ii = p.imageinfo?.[0];
    if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
    const w = Number(ii.width || 0), h = Number(ii.height || 0);
    if (w < 460 || h < 620 || w / h < 0.45 || w / h > 0.85) continue;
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
        occAr, occEn, webp, sha, title,
        credit: String(meta.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80),
        license: lic,
        licenseUrl: safeHttps(meta.LicenseUrl?.value) || 'https://commons.wikimedia.org/wiki/Commons:Licensing',
        sourceUrl: srcUrl
      });
      added++;
      console.log(`FIX13 OK +${fresh.length}/13 (${spec.cat}): ${title.slice(0,55)}`);
    } catch {}
  }
  await sleep(180);
}

const byId = new Map(data.looks.map(l => [l.id, l]));
const fixList = [];
for (let i = 0; i < REPLACE_IDS.length; i++) {
  const id = REPLACE_IDS[i];
  const nf = fresh[i];
  if (!nf) continue;
  const num = Number(id.slice(4));
  fs.writeFileSync(path.join(OUT_IMG, `${id}.webp`), nf.webp);
  const updated = {
    id, photo: `images/outfits/${id}.webp`, occasion: nf.occasion, mood: nf.mood,
    ar: `إطلالة ${nf.occAr} #${num} — ${nf.swatches.slice(0, 2).map(s => s.ar).join(' و')}`,
    en: `${nf.occEn} Look #${num} — ${nf.swatches.slice(0, 2).map(s => s.en).join(' & ')}`,
    colors: nf.colors, swatches: nf.swatches, stylistNote: nf.stylistNote,
    credit: nf.credit, license: nf.license, licenseUrl: nf.licenseUrl, sourceUrl: nf.sourceUrl, sha256: nf.sha
  };
  byId.set(id, updated);
  fixList.push(updated);
}

const looks = data.looks.map(l => byId.get(l.id));
fs.writeFileSync(JSON_PATH, JSON.stringify({
  schema: 'bloomday.outfits.v9',
  total: looks.length,
  uniqueShaCount: new Set(looks.map(x => x.sha256)).size,
  looks
}, null, 2) + '\n');

// Build 13-fix mini sheet (7 cols x 2 rows)
const fw = 180, fh = 225, flh = 26, fcols = 7, frows = 2;
const fcomps = [];
for (let i = 0; i < fixList.length; i++) {
  const lk = fixList[i];
  const x = (i % fcols) * fw, y = Math.floor(i / fcols) * (fh + flh);
  const img = await sharp(path.join(ROOT, 'public', lk.photo)).resize(fw, fh, { fit: 'cover' }).toBuffer();
  const bars = lk.colors.slice(0, 4).map((c, j) => `<rect x="${j * (fw / 4)}" y="0" width="${fw / 4}" height="10" fill="${c}"/>`).join('');
  const svg = Buffer.from(`<svg width="${fw}" height="${flh}"><rect width="${fw}" height="${flh}" fill="#FFF5F7"/>${bars}<text x="5" y="22" font-family="Arial" font-size="11" fill="#5A3A46">${lk.id} ${lk.occasion}</text></svg>`);
  fcomps.push({ input: img, left: x, top: y }, { input: svg, left: x, top: y + fh });
}
await sharp({ create: { width: fcols * fw, height: frows * (fh + flh), channels: 4, background: '#FCECEC' } })
  .composite(fcomps).png().toFile(FIX_SHEET);

// Rebuild full 10x5 sheet
const cw = 150, ch = 188, lh = 26, cols = 10, rows = Math.ceil(looks.length / cols);
const comps = [];
for (let i = 0; i < looks.length; i++) {
  const lk = looks[i];
  const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
  const img = await sharp(path.join(ROOT, 'public', lk.photo)).resize(cw, ch, { fit: 'cover' }).toBuffer();
  const bars = lk.colors.slice(0, 4).map((c, j) => `<rect x="${j * (cw / 4)}" y="0" width="${cw / 4}" height="10" fill="${c}"/>`).join('');
  const svg = Buffer.from(`<svg width="${cw}" height="${lh}"><rect width="${cw}" height="${lh}" fill="#FFF5F7"/>${bars}<text x="5" y="22" font-family="Arial" font-size="10" fill="#5A3A46">${lk.id} ${lk.occasion}</text></svg>`);
  comps.push({ input: img, left: x, top: y }, { input: svg, left: x, top: y + ch });
}
await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
  .composite(comps).png().toFile(FULL_SHEET);

console.log(`OUTFITS13 DONE: replaced=${fixList.length}/13 | uniqueSha=${new Set(looks.map(x => x.sha256)).size}`);
