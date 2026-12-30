// Replaces weak BloomDay Space Hub covers (personal, money, printable, travel, outfit, kitchen)
// using Wikimedia Commons categorymembers + Wikipedia REST (NO CirrusSearch, 0 anti-bot bypass).
// Preserves Khaled-approved bespoke covers: assistant, study, play, faith.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'public/images/covers');
const JSON_PATH = path.join(ROOT, 'public/data/space-covers.json');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v90';
const SHEET_PATH = path.join(TMP, 'v90-space-covers-sheet.png');
const UA = 'BloomDayApp/9.0 (https://github.com/khaledwalid164-dev/bloomday)';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const FREE_LIC = /\b(cc0|public domain|pd|cc[- ]by(?:-sa)?(?:[- ][1-4]\.0)?)\b/i;
const BAD_LIC = /\b(nc|nd|noncommercial|noderivatives|fair use)\b/i;
const BAD_TITLE = /(logo|icon|flag|map|diagram|chart|stamp|enail|dab|cannabis|marijuana|weed|bundesarchiv|18\d\d|19[0-7]\d|b&w|monochrome|grave|war|gun|beer|wine|pork|bacon|cigarette|nude|bikini|lingerie|arak|alcohol|bottle)/i;

const TARGETS = {
  personal: {
    altAr: 'شموع هادئة وزيوت عطرية للعناية الشخصية والاسترخاء',
    altEn: 'Calm spa candles and essential oils for self-care and rest',
    wiki: ['Aromatherapy', 'Spa', 'Essential_oil', 'Scented_candle'],
    cats: ['Aromatherapy', 'Scented_candles', 'Spas']
  },
  money: {
    altAr: 'حصالة ادخار وردية لتنظيم المصروفات والميزانية بسهولة',
    altEn: 'Cute piggy bank for calm personal savings and budgeting',
    wiki: ['Piggy_bank', 'Personal_finance', 'Budget'],
    cats: ['Piggy_bank', 'Savings', 'Euro_banknotes']
  },
  printable: {
    altAr: 'مفكرة تخطيط ورقية منظمة مع أقلام ورسومات باستيل',
    altEn: 'Organized bullet journal planner spread with pens',
    wiki: ['Bullet_journal', 'Personal_organizer', 'Planner_(notebook)'],
    cats: ['Bullet_journals', 'Filofax', 'Stationery']
  },
  travel: {
    altAr: 'إطلالة ساحلية مشرقة على البحر الأحمر للاستكشاف والسفر',
    altEn: 'Bright sunny Red Sea coastal vista in Dahab for travel planning',
    wiki: ['Dahab', 'Santorini', 'Sharm_El_Sheikh', 'Amalfi_Coast'],
    cats: ['Dahab', 'Beaches_of_Egypt']
  },
  outfit: {
    altAr: 'تشكيلة ملابس أنيقة معلقة ومنسقة في متجر هادئ',
    altEn: 'Coordinated pastel outfits hanging neatly in a boutique',
    wiki: ['Capsule_wardrobe', 'Clothing_store', 'Boutique', 'Fashion_design'],
    cats: ['Clothing_racks', 'Boutiques', 'Wardrobes']
  },
  kitchen: {
    altAr: 'مائدة منزلية طازجة ومرتبة بالخضروات والأعشاب',
    altEn: 'Bright home-cooked mezze table spread with fresh herbs',
    wiki: ['Meze', 'Mediterranean_cuisine', 'Brunch', 'Tabbouleh'],
    cats: ['Meze', 'Brunch', 'Levantine_cuisine']
  }
};

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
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

async function tryWikiSummary(titles, usedShas) {
  for (const t of titles) {
    const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${t}`);
    const url = safeHttps(j?.originalimage?.source || j?.thumbnail?.source || '');
    if (!url || /\.(svg|gif)$/i.test(url)) continue;
    const buf = await fetchBuf(url);
    if (!buf || buf.length < 15000) continue;
    try {
      const meta = await sharp(buf).metadata();
      if ((meta.width || 0) < 500 || (meta.height || 0) < 320) continue;
      if ((meta.width / meta.height) < 1.05 || (meta.width / meta.height) > 2.4) continue;
      const webp = await sharp(buf).rotate().resize(640, 400, { fit: 'cover', position: 'centre' }).webp({ quality: 84 }).toBuffer();
      const sha = crypto.createHash('sha256').update(webp).digest('hex');
      if (usedShas.has(sha)) continue;
      return { webp, sha, credit: 'Wikimedia Commons via Wikipedia', license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', sourceUrl: `https://en.wikipedia.org/wiki/${t}`, title: t };
    } catch {}
  }
  return null;
}

async function tryCategories(cats, usedShas) {
  for (const cat of cats) {
    const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=categorymembers&gcmtitle=Category:${encodeURIComponent(cat)}&gcmtype=file&gcmlimit=25&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=960`;
    const data = await fetchJson(u);
    const pages = Object.values(data?.query?.pages || {});
    for (const p of pages) {
      const title = String(p.title || '');
      if (BAD_TITLE.test(title)) continue;
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
      const w = Number(ii.width || 0), h = Number(ii.height || 0);
      if (w < 640 || h < 400 || w / h < 1.1 || w / h > 2.1) continue;
      const meta = ii.extmetadata || {};
      const lic = String(meta.LicenseShortName?.value || '').replace(/<[^>]+>/g, '').trim();
      if (!FREE_LIC.test(lic) || BAD_LIC.test(lic)) continue;
      const imgUrl = safeHttps(ii.thumburl || ii.url);
      if (!imgUrl) continue;
      const buf = await fetchBuf(imgUrl);
      if (!buf || buf.length < 18000) continue;
      try {
        const webp = await sharp(buf).rotate().resize(640, 400, { fit: 'cover', position: 'centre' }).webp({ quality: 84 }).toBuffer();
        const sha = crypto.createHash('sha256').update(webp).digest('hex');
        if (usedShas.has(sha)) continue;
        return {
          webp, sha,
          credit: String(meta.Artist?.value || 'Wikimedia Commons').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 80),
          license: lic,
          licenseUrl: safeHttps(meta.LicenseUrl?.value) || 'https://commons.wikimedia.org/wiki/Commons:Licensing',
          sourceUrl: `https://commons.wikimedia.org/?curid=${p.pageid}`,
          title
        };
      } catch {}
    }
  }
  return null;
}

const existing = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const covers = { ...(existing.covers || existing) };
const usedShas = new Set();
const report = [];

for (const [key, spec] of Object.entries(TARGETS)) {
  const res = (await tryWikiSummary(spec.wiki, usedShas)) || (await tryCategories(spec.cats, usedShas));
  if (!res) {
    console.error(`WARN: failed ${key}`);
    report.push({ key, ok: false });
    continue;
  }
  usedShas.add(res.sha);
  fs.writeFileSync(path.join(OUT_DIR, `${key}.webp`), res.webp);
  covers[key] = {
    src: `images/covers/${key}.webp`,
    altAr: spec.altAr,
    altEn: spec.altEn,
    credit: res.credit,
    license: res.license,
    licenseUrl: res.licenseUrl,
    sourceUrl: res.sourceUrl,
    sha256: res.sha
  };
  report.push({ key, ok: true, bytes: res.webp.length, title: res.title });
  console.log(`COVER OK ${key}: ${res.webp.length}B | ${res.title}`);
}

fs.writeFileSync(JSON_PATH, JSON.stringify({ schema: 'bloomday.space-covers.v2', covers }, null, 2) + '\n');

const ORDER = ['assistant', 'study', 'faith', 'play', 'kitchen', 'outfit', 'money', 'printable', 'travel', 'personal'];
const cw = 320, ch = 200, labelH = 26, cols = 5, rows = 2;
const composites = [];
for (let i = 0; i < ORDER.length; i++) {
  const k = ORDER[i];
  const p = path.join(OUT_DIR, `${k}.webp`);
  if (!fs.existsSync(p)) continue;
  const img = await sharp(p).resize(cw, ch, { fit: 'cover' }).toBuffer();
  const x = (i % cols) * cw;
  const y = Math.floor(i / cols) * (ch + labelH);
  const labelSvg = Buffer.from(`<svg width="${cw}" height="${labelH}"><rect width="${cw}" height="${labelH}" fill="#FFF5F7"/><text x="10" y="18" font-family="Arial" font-size="14" font-weight="bold" fill="#5A3A46">${k}</text></svg>`);
  composites.push({ input: img, left: x, top: y }, { input: labelSvg, left: x, top: y + ch });
}
await sharp({ create: { width: cols * cw, height: rows * (ch + labelH), channels: 4, background: '#FCECEC' } })
  .composite(composites).png().toFile(SHEET_PATH);
console.log('SPACE COVERS DONE:', JSON.stringify(report));
