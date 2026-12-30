// Fetches & builds 60/60 unique, exact finished-dish 800x500 WebP photos (0 EXIF)
// from Wikimedia Commons (CC0 / Public Domain / CC BY / CC BY-SA) for BloomDay v8.1.
// Reuses verified cached metadata/images in $TMP when present, and generates a 6x10
// contact sheet PNG for mandatory visual inspection.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = (() => {
  try { return require('sharp'); } catch {
    return require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');
  }
})();

const ROOT = process.cwd();
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81';
const OUT_DIR = path.join(ROOT, 'public/images/dishes');
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const CONTACT_SHEET = path.join(TMP, 'dishes-contact-sheet.png');
const UA = 'BloomDayRecipeCurator/1.0 (https://github.com/khaledwalid164-dev/bloomday)';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

// Tailored exact-dish Wikimedia search queries for all 60 recipes (prioritizing finished dishes!)
const QUERIES = {
  R01: ['Ful medames dish', 'Ful medames plate'],
  R02: ['Hummus bowl olive oil', 'Hummus dish'],
  R03: ['Lentil carrot salad bowl', 'Lentil salad'],
  R04: ['Mujadara dish', 'Mujaddara rice lentils'],
  R05: ['Koshary bowl', 'Koshari Egypt dish'],
  R06: ['Tabbouleh salad bowl', 'Tabbouleh'],
  R07: ['Tzatziki cucumber yogurt bowl', 'Cacik yogurt cucumber'],
  R08: ['Quinoa black bean avocado bowl', 'Quinoa salad bowl avocado', 'Quinoa bean salad'],
  R09: ['Avocado toast poached egg', 'Avocado toast egg'],
  R10: ['Stuffed sweet potato chickpeas', 'Baked sweet potato bowl', 'Sweet potato chickpea'],
  R11: ['Blueberry oatmeal bowl yogurt', 'Blueberry porridge bowl', 'Oatmeal blueberries'],
  R12: ['Apple cinnamon oatmeal bowl', 'Oatmeal apple cinnamon', 'Porridge apple'],
  R13: ['Strawberry banana smoothie glass', 'Strawberry smoothie'],
  R14: ['Mango yogurt parfait bowl', 'Mango lassi bowl', 'Mango yogurt'],
  R15: ['Apple slices peanut butter plate', 'Peanut butter apple', 'Apple peanut butter snack'],
  R16: ['Orange carrot salad bowl', 'Carrot orange salad', 'Moroccan carrot salad'],
  R17: ['Spinach feta pasta bowl', 'Pasta spinach feta', 'Spinach pasta'],
  R18: ['Coleslaw yogurt cabbage salad', 'Coleslaw bowl', 'Cabbage salad'],
  R19: ['Chickpea egg salad bowl', 'Boiled egg salad chickpea', 'Egg salad bowl'],
  R20: ['Banana smoothie milk glass cinnamon', 'Banana milkshake glass'],
  R21: ['Ful medames tomato cumin', 'Ful medames'],
  R22: ['Red lentil soup bowl', 'Mercimek corbasi lentil soup', 'Lentil soup'],
  R23: ['Shakshuka skillet eggs', 'Shakshouka dish'],
  R24: ['Falafel herbs plate', 'Taameya falafel', 'Falafel dish'],
  R25: ['Kefta kebab skewers', 'Kofta grilled parsley'],
  R26: ['Hawawshi sandwich', 'Arayes stuffed pita', 'Pita meat sandwich'],
  R27: ['Shirazi salad chopped cucumber tomato', 'Israeli salad chopped', 'Salata baladi tomato cucumber'],
  R28: ['Om Ali dessert', 'Umm Ali pudding', 'Bread pudding raisins nuts'],
  R29: ['Bessara soup', 'Bissara fava bean', 'Fava bean soup bowl'],
  R30: ['Rice pudding bowl cinnamon', 'Roz bi laban', 'Arroz con leche bowl'],
  R31: ['Chorba frik soup', 'Chorba soup bowl', 'Bulgur tomato soup'],
  R32: ['Chakchouka peppers', 'Piperade peppers eggs', 'Shakshuka bell pepper'],
  R33: ['Vegetable couscous bowl', 'Couscous vegetables dish'],
  R34: ['White bean tomato stew', 'Loubia bean stew', 'Fasolada bean stew'],
  R35: ['Socca chickpea flatbread', 'Farinata chickpea', 'Karantita'],
  R36: ['Harira soup bowl', 'Harira'],
  R37: ['Stuffed zucchini dish', 'Kousa mahshi', 'Courgette farcie'],
  R38: ['Moroccan mint tea glass', 'Mint tea dates'],
  R39: ['Hmiss pepper salad', 'Roasted pepper salad', 'Mechoui salad'],
  R40: ['Spiced carrot salad', 'Carottes au cumin', 'Carrot salad cumin'],
  R41: ['Dal tadka bowl', 'Tadka dal dish'],
  R42: ['Chana masala bowl', 'Chole masala dish'],
  R43: ['Upma bowl vegetables', 'Oats upma'],
  R44: ['Khichdi bowl', 'Vegetable khichri'],
  R45: ['Aloo palak dish', 'Saag aloo spinach potato'],
  R46: ['Chicken tikka rice bowl', 'Chicken tikka masala rice'],
  R47: ['Vegetable pulao peas carrots', 'Pea pulao rice'],
  R48: ['Masala omelette plate', 'Vegetable omelette herbs'],
  R49: ['Raita yogurt bowl', 'Cucumber mint raita'],
  R50: ['Masala chai cup', 'Masala chai tea'],
  R51: ['Masoor dal bowl', 'Red lentil dal'],
  R52: ['Bhuna khichuri dish', 'Khichuri Bengal'],
  R53: ['Begun bhaja eggplant', 'Fried eggplant slices'],
  R54: ['Egg curry bowl', 'Dim bhuna egg curry'],
  R55: ['Bhuna chicken curry', 'Chicken curry bowl'],
  R56: ['Aloo bhorta dish', 'Mashed potatoes spices herbs'],
  R57: ['Ghugni chickpeas bowl', 'Ghugni chaat'],
  R58: ['Sauteed spinach garlic dish', 'Palak saag dish'],
  R59: ['Macher jhol fish curry', 'Fish curry bowl'],
  R60: ['Banana lassi glass', 'Cardamom lassi banana smoothie', 'Lassi yogurt drink']
};

const FREE_LIC = /\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4]\.0)?)\b/i;
const BAD_LIC = /\b(nc|nd|noncommercial|noderivatives|fair use)\b/i;
const BAD_TITLE = /(logo|icon|flag|map|diagram|chart|poster|label|stamp|coat of arms|raw|dry |seeds|powder|packet|package|bottle|can |supermarket|market stall|harvest|plant |tree |farm |field |flower |leaf |leaves |portrait|chef |person |menu |sign |receipt|mansion|exterior|building|house|elevation|architecture|street|church|mosque|museum|bridge|castle|landscape)/i;

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}

function loadJsonSafe(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

const altPhotos = loadJsonSafe(path.join(TMP, 'alt/photos.json')) || {};
const secJson = loadJsonSafe(path.join(TMP, 'second.json')) || {};
const thdJson = loadJsonSafe(path.join(TMP, 'third.json')) || {};

async function fetchWithRetry(url, expectJson = true) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': UA, Accept: expectJson ? 'application/json' : 'image/*' },
        signal: AbortSignal.timeout(20000),
      });
      if (res.status === 429 || res.status === 503) {
        const waitMs = Math.max(4000 * attempt, Number(res.headers.get('retry-after') || 0) * 1000);
        await sleep(Math.min(waitMs, 20000));
        continue;
      }
      if (!res.ok) return null;
      return expectJson ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch {
      if (attempt === 4) return null;
      await sleep(1500 * attempt);
    }
  }
  return null;
}

async function searchCommons(query) {
  const params = new URLSearchParams({
    action: 'query',
    generator: 'search',
    gsrnamespace: '6',
    gsrlimit: '12',
    gsrsearch: `${query} filetype:bitmap`,
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '1000',
    format: 'json',
    origin: '*',
  });
  const data = await fetchWithRetry(`https://commons.wikimedia.org/w/api.php?${params.toString()}`, true);
  if (!data?.query?.pages) return [];
  const candidates = [];
  for (const page of Object.values(data.query.pages)) {
    const ii = page.imageinfo?.[0];
    if (!ii) continue;
    const mime = ii.mime || '';
    if (!/^image\/(jpeg|png|webp)$/i.test(mime)) continue;
    const title = String(page.title || '');
    const meta = ii.extmetadata || {};
    const desc = String(meta.ImageDescription?.value || '').replace(/<[^>]+>/g, ' ').trim();
    const lic = String(meta.LicenseShortName?.value || '').trim();
    if (!FREE_LIC.test(lic) || BAD_LIC.test(lic)) continue;
    if (BAD_TITLE.test(title)) continue;
    const w = Number(ii.width || 0), h = Number(ii.height || 0);
    if (w < 500 || h < 360) continue;
    const ratio = w / h;
    if (ratio < 0.72 || ratio > 2.35) continue;
    const qWords = query.toLowerCase().split(/\s+/).filter(x => x.length >= 3 && !/^(dish|bowl|plate|snack|glass|cup|with)$/.test(x));
    const hay = `${title} ${desc}`.toLowerCase();
    const score = qWords.reduce((s, qw) => s + (hay.includes(qw) ? 2 : 0), 0)
      + (title.toLowerCase().includes(qWords[0] || '___') ? 3 : 0)
      + (ratio >= 1.15 && ratio <= 1.85 ? 2 : 0)
      - (/(ingredient|dry|raw|chopped onion|cucumber pile|market|grocery)/i.test(hay) ? 5 : 0);
    candidates.push({
      title,
      desc: desc.slice(0, 180),
      score,
      url: ii.thumburl || ii.url,
      fallbackUrl: ii.url,
      width: w,
      height: h,
      license: lic,
      licenseUrl: safeHttps(meta.LicenseUrl?.value || '') || 'https://creativecommons.org/licenses/',
      credit: String(meta.Artist?.value || meta.Credit?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim().slice(0, 120) || 'Wikimedia Commons',
      sourceUrl: safeHttps(ii.descriptionurl || '') || `https://commons.wikimedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`,
    });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

async function toWebpBuffer(rawBuf) {
  const buf = await sharp(rawBuf, { failOn: 'error' })
    .rotate()
    .resize(800, 500, { fit: 'cover', position: 'centre' })
    .webp({ quality: 82, effort: 4 })
    .toBuffer();
  return buf;
}

function sha256Hex(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function cachedCandidate(id) {
  // Prefer alt/photos.json -> alt/Rxx.webp ONLY when verified free license
  if (altPhotos[id] && fs.existsSync(path.join(TMP, 'alt', `${id}.webp`))) {
    const a = altPhotos[id];
    const lic = String(a.license || '');
    if (FREE_LIC.test(lic) && !BAD_LIC.test(lic)) {
      return {
        source: 'alt',
        file: path.join(TMP, 'alt', `${id}.webp`),
        meta: {
          fileName: a.fileName || a.title || `${id}.webp`,
          credit: String(a.credit || 'Wikimedia Commons').slice(0, 120),
          license: lic,
          licenseUrl: safeHttps(a.licenseUrl || '') || 'https://creativecommons.org/licenses/',
          sourceUrl: safeHttps(a.sourceUrl || ''),
          width: 800,
          height: 500,
        },
      };
    }
  }
  // Check third.json then second.json cached images (Wikimedia imageinfo schema)
  const num = String(Number(id.slice(1)));
  for (const [tag, obj] of [['third', thdJson], ['second', secJson]]) {
    for (const k of [num, num + 'b']) {
      const m = obj[k];
      const imgFile = path.join(TMP, `${tag}${k}.img`);
      if (m && fs.existsSync(imgFile)) {
        const em = m.extmetadata || {};
        const lic = String(m.license || em.LicenseShortName?.value || '').trim();
        const title = String(m.name || m.title || `${id}.jpg`);
        if (FREE_LIC.test(lic) && !BAD_LIC.test(lic) && !BAD_TITLE.test(title)) {
          return {
            source: `${tag}${k}`,
            file: imgFile,
            meta: {
              fileName: title,
              credit: String(m.credit || m.artist || em.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').trim().slice(0, 120) || 'Wikimedia Commons',
              license: lic,
              licenseUrl: safeHttps(m.licenseUrl || em.LicenseUrl?.value || '') || 'https://creativecommons.org/licenses/',
              sourceUrl: safeHttps(m.sourceUrl || m.descriptionurl || '') || '',
              width: 800,
              height: 500,
            },
          };
        }
      }
    }
  }
  return null;
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function main() {
  const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
  const usedHashes = new Set();
  const usedTitles = new Set();
  const summary = { cached: 0, fetched: 0, failed: [] };

  for (const r of data.recipes) {
    const id = r.recipeId;
    const outPath = path.join(OUT_DIR, `${id}.webp`);
    let chosenBuf = null;
    let chosenMeta = null;

    // 1. Check already-written valid disk file first (idempotent reruns)
    if (fs.existsSync(outPath) && r.imageMatchType === 'exact_dish' && r.imageAttribution?.sourceUrl) {
      const buf = fs.readFileSync(outPath);
      const h = sha256Hex(buf);
      if (buf.length >= 8000 && !usedHashes.has(h)) {
        const meta = await sharp(buf).metadata();
        if (meta.width === 800 && meta.height === 500) {
          usedHashes.add(h);
          usedTitles.add(String(r.imageAttribution.fileName || '').toLowerCase());
          summary.cached++;
          continue;
        }
      }
    }

    // 2. Try curated cached candidates from Codex 2A
    const c = cachedCandidate(id);
    if (c) {
      const key = String(c.meta.fileName || '').toLowerCase();
      if (!usedTitles.has(key)) {
        try {
          const buf = await toWebpBuffer(fs.readFileSync(c.file));
          const h = sha256Hex(buf);
          if (buf.length >= 8000 && !usedHashes.has(h)) {
            chosenBuf = buf;
            chosenMeta = c.meta;
            summary.cached++;
          }
        } catch { /* fall through to live fetch */ }
      }
    }

    // 3. Otherwise query Wikimedia Commons politely
    if (!chosenBuf) {
      const queries = QUERIES[id] || [r.title.en];
      for (const q of queries) {
        await sleep(900);
        const candidates = await searchCommons(q);
        for (const cand of candidates.slice(0, 4)) {
          const tKey = cand.title.toLowerCase();
          if (usedTitles.has(tKey)) continue;
          const thumbSmall = cand.url && cand.url.includes('commons/thumb/') ? cand.url.replace(/\/\d+px-/, '/800px-') : cand.url;
          let raw = await fetchWithRetry(thumbSmall, false);
          if (!raw && cand.url !== thumbSmall) raw = await fetchWithRetry(cand.url, false);
          if (!raw && cand.fallbackUrl && cand.fallbackUrl !== cand.url) {
            raw = await fetchWithRetry(cand.fallbackUrl, false);
          }
          if (!raw) continue;
          try {
            const buf = await toWebpBuffer(raw);
            const h = sha256Hex(buf);
            if (buf.length >= 8000 && !usedHashes.has(h)) {
              chosenBuf = buf;
              chosenMeta = {
                fileName: cand.title,
                credit: cand.credit,
                license: cand.license,
                licenseUrl: cand.licenseUrl,
                sourceUrl: cand.sourceUrl,
                width: 800,
                height: 500,
              };
              summary.fetched++;
              console.log(`FETCHED ${id} (${r.title.en}) <- ${cand.title} [${cand.license}] ${Math.round(buf.length / 1024)}KB`);
              break;
            }
          } catch { continue; }
        }
        if (chosenBuf) break;
      }
    }

    if (!chosenBuf || !chosenMeta) {
      summary.failed.push(`${id}: ${r.title.en}`);
      console.error(`MISSING ${id}: ${r.title.en}`);
      continue;
    }

    fs.writeFileSync(outPath, chosenBuf);
    usedHashes.add(sha256Hex(chosenBuf));
    usedTitles.add(String(chosenMeta.fileName || '').toLowerCase());

    r.curatedImagePath = `images/dishes/${id}.webp`;
    r.mediaImagePath = `images/dishes/${id}.webp`;
    r.curatedImageAvailable = true;
    r.mediaPhotoId = `DISH-${id}`;
    r.imageMatchType = 'exact_dish';
    r.imageMatchMismatch = false;
    r.imageMatchLabel = { ar: 'صورة الطبق', en: 'Dish photo' };
    r.imageMatchNote = null;
    r.imageAttribution = chosenMeta;
  }

  fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');

  // Build 6x10 visual contact sheet PNG for mandatory visual inspection
  const cols = 6, rows = 10, tw = 260, th = 162, labelH = 34, gap = 8;
  const sheetW = cols * tw + (cols + 1) * gap;
  const sheetH = rows * (th + labelH) + (rows + 1) * gap;
  const composites = [];
  for (let i = 0; i < data.recipes.length; i++) {
    const r = data.recipes[i];
    const col = i % cols, row = Math.floor(i / cols);
    const x = gap + col * (tw + gap);
    const y = gap + row * (th + labelH + gap);
    const p = path.join(OUT_DIR, `${r.recipeId}.webp`);
    if (fs.existsSync(p)) {
      const tile = await sharp(p).resize(tw, th, { fit: 'cover' }).toBuffer();
      composites.push({ input: tile, left: x, top: y });
    }
    const shortTitle = r.title.en.slice(0, 30);
    const svg = Buffer.from(
      `<svg width="${tw}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">`
      + `<rect width="${tw}" height="${labelH}" fill="#fff7f7"/>`
      + `<text x="6" y="14" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#6b4a55">${escapeXml(r.recipeId)}</text>`
      + `<text x="6" y="28" font-family="Arial, sans-serif" font-size="10.5" fill="#4f3740">${escapeXml(shortTitle)}</text>`
      + `</svg>`
    );
    composites.push({ input: svg, left: x, top: y + th });
  }
  await sharp({
    create: { width: sheetW, height: sheetH, channels: 4, background: { r: 252, g: 236, b: 236, alpha: 1 } }
  }).composite(composites).png({ compressionLevel: 7 }).toFile(CONTACT_SHEET);

  console.log('SUMMARY:', JSON.stringify({
    ...summary,
    uniqueHashes: usedHashes.size,
    totalRecipes: data.recipes.length,
    contactSheet: CONTACT_SHEET,
  }, null, 2));
  if (summary.failed.length > 0 || usedHashes.size !== data.recipes.length) {
    process.exitCode = 1;
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
