// BloomDay v12.0 — Slice 2A: Strict YouTube oEmbed Audit + Unique Dish-Relevant Search (AR & EN across all 530 dishes).
// Honesty invariant: ONLY sets verified: true, mode: 'oembed_verified' when:
//   1. https://www.youtube.com/oembed returns HTTP 200 (type=video, provider=YouTube)
//   2. Video title passes dish-relevance overlap check (NOT unrelated / compilation / Shorts / music / mukbang / ASMR)
//   3. videoId is globally UNIQUE per language across all 530 recipes!
// Saves incrementally to public/data/recipes-bilingual.json + checkpoint E:\AI-Workspace\tmp\v12-video-audit-state.json.

import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const STATE_PATH = 'E:\\AI-Workspace\\tmp\\v12-video-audit-state.json';
const AUDIT_ONLY = process.argv.includes('--audit-only');

const REJECTED = /#shorts?\b|\bshorts?\b|compilation|music video|official song|official audio|مجموعة وصفات|أغنية|اغنية|mukbang|asmr|challenge|تحدي|reaction|رياكشن|تقييم مطعم|تجربة مطعم|vlog|فلوق|eating show|podcast|بودكاست|live stream|بث مباشر/iu;
const HAS_ARABIC = /[\u0600-\u06FF]/;
const HAS_LATIN = /[A-Za-z]/;

const EN_STOP = new Set([
  'the','and','with','for','from','easy','quick','best','simple','homemade','classic','authentic','style',
  'recipe','recipes','make','how','cook','cooking','minute','minutes','mins','delicious','perfect','ultimate',
  'healthy','fresh','spicy','creamy','crispy','warm','soft','light','rich','sweet','savory','baked','fried',
  'grilled','roasted','slow','braised','simmered','dish','meal','bowl','bowls','pot','pan','skillet','oven',
  'in','on','of','to','a','an','your','at','home','by','super','very','most','ever','no','one','pot','way',
  ' Egyptian','egyptian','arabic','turkish','italian','indian','french','mediterranean'
]);

const AR_STOP = new Set([
  'طريقة','طريقه','عمل','وصفة','وصفه','وصفات','سهلة','سهله','سريعة','سريعه','احلى','أحلى','افضل','أفضل',
  'الذ','ألذ','بيت','بيتي','منزلي','منزلية','بالبيت','بدون','على','علي','مع','من','في','او','أو','عن',
  'الي','إلى','حتي','حتى','كل','بكل','اسرار','أسرار','المطاعم','المصري','المصرية','المصريه','الاصلي','الأصلي',
  'الأصلية','الاصليه','السريع','السريعة','بسرعة','سهله','خطوة','بخطوة','دقائق','دقيقة','لاول','مضمونة','ناجحة',
  'شيف','مطبخ','تكات','حركات','سر','اجمل','أجمل','اطيب','أطيب','لذيذ','لذيذة','طعم','رائع','تحفة'
]);

function normAr(str) {
  return String(str || '')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0600-\u06FFA-Za-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normEn(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTokens(title, lang) {
  if (lang === 'ar') {
    const toks = normAr(title).split(' ').filter(w => w.length >= 2);
    const out = [];
    for (const raw of toks) {
      if (AR_STOP.has(raw)) continue;
      let w = raw;
      if (w.startsWith('وال') && w.length >= 5) w = w.slice(3);
      else if (w.startsWith('بال') && w.length >= 5) w = w.slice(3);
      else if (w.startsWith('كال') && w.length >= 5) w = w.slice(3);
      else if (w.startsWith('ال') && w.length >= 4) w = w.slice(2);
      else if ((w.startsWith('ب') || w.startsWith('و') || w.startsWith('ل')) && w.length >= 5) w = w.slice(1);
      if (w.length >= 2 && !AR_STOP.has(w)) out.push(w);
    }
    return [...new Set(out)];
  }
  const toks = normEn(title).split(' ').filter(w => w.length >= 3 && !EN_STOP.has(w));
  return [...new Set(toks.map(w => w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w))];
}

// Common bilingual synonyms so real Arabic/English video titles match accurately (e.g. pizza/بيتزا, crepe/كريب, shawarma/شاورما)
const SYN_MAP = {
  // Arabic phonetic stems
  'كريب': ['كريب', 'crepe'],
  'بيتزا': ['بيتزا', 'pizza', 'بيزا'],
  'ساندوتش': ['ساندوتش', 'ساندويتش', 'سندوتش', 'سندويتش', 'ساندويش', 'sandwich', 'wrap', 'راب'],
  'راب': ['راب', 'wrap', 'رول', 'roll', 'ساندوتش', 'شاورما'],
  'شاورما': ['شاورما', 'shawarma', 'شاورمه'],
  'برجر': ['برجر', 'برغر', 'همبرجر', 'burger'],
  'فطير': ['فطير', 'فطيره', 'pie'],
  'مكرون': ['مكرونه', 'معكرونه', 'باستا', 'pasta', 'spaghetti'],
  'معكرون': ['مكرونه', 'معكرونه', 'باستا', 'pasta'],
  'ارز': ['ارز', 'رز', 'rice'],
  'رز': ['ارز', 'رز', 'rice'],
  'فراخ': ['دجاج', 'فراخ', 'chicken'],
  'دجاج': ['دجاج', 'فراخ', 'chicken'],
  'لحم': ['لحم', 'لحمه', 'beef', 'steak', 'meat'],
  'سمك': ['سمك', 'fish', 'فيليه'],
  'جمبر': ['جمبري', 'روبيان', 'shrimp', 'prawn'],
  'تونة': ['تونه', 'تونا', 'tuna'],
  'تونه': ['تونه', 'تونا', 'tuna'],
  'كفته': ['كفته', 'كفتة', 'kofta', 'kebab'],
  'فلافل': ['فلافل', 'طعميه', 'طعمية', 'falafel'],
  'طعميه': ['طعميه', 'طعمية', 'فلافل', 'falafel'],
  'حواوش': ['حواوشي', 'hawawshi'],
  'كبد': ['كبده', 'كبدة', 'liver'],
  'بطاط': ['بطاطس', 'بطاطا', 'potato'],
  'سبانخ': ['سبانخ', 'spinach'],
  'شوفان': ['شوفان', 'oat', 'oats'],
  'بيض': ['بيض', 'egg', 'eggs', 'اومليت'],
  'مشروم': ['مشروم', 'فطر', 'mushroom'],
  'فطر': ['مشروم', 'فطر', 'mushroom'],
  'فول': ['فول', 'ful', 'fava'],
  'حمص': ['حمص', 'hummus', 'chickpea'],
  'عدس': ['عدس', 'lentil'],
  'شورب': ['شوربه', 'شوربة', 'حساء', 'soup'],
  'سلط': ['سلطه', 'سلطة', 'salad'],
  'نوتيلا': ['نوتيلا', 'شوكولاته', 'nutella'],
  'لوتس': ['لوتس', 'بسكوف', 'lotus', 'biscoff'],
  'اوريو': ['اوريو', 'oreo'],
  'كنافه': ['كنافه', 'كنافة', 'kunafa'],
  'فستق': ['فستق', 'pistachio'],
  'فراول': ['فراوله', 'فراولة', 'strawberry'],
  'توت': ['توت', 'blueberry', 'berry'],
  'موز': ['موز', 'banana'],
  'شوكولات': ['شوكولاته', 'شكولاته', 'شيكولاته', 'chocolate'],
  'قهو': ['قهوه', 'قهوة', 'coffee', 'latte'],
  'شاي': ['شاي', 'tea', 'chai'],
  'ماتش': ['ماتشا', 'matcha'],
  'سموذ': ['سموذي', 'عصير', 'smoothie'],
  'كيك': ['كيك', 'كيكه', 'cake'],
  'كالزون': ['كالزوني', 'كالزون', 'calzone'],
  'فوكاتشي': ['فوكاتشيا', 'focaccia'],
  'بانين': ['بانيني', 'panini'],
  'حلوم': ['حلوم', 'حلومي', 'halloumi'],
  'سجق': ['سجق', 'سوجوك', 'sujuk', 'sausage'],
  'بيبرون': ['بيبروني', 'ببروني', 'pepperoni'],
  'زنجر': ['زنجر', 'كرانشي', 'zinger'],
  'باني': ['بانيه', 'باني', 'مقرمش', 'pane'],
  'طاووق': ['طاووق', 'شيش', 'tawook'],
  'سودان': ['سوداني', 'peanut'],
  // English equivalents
  'ful': ['ful', 'foul', 'fava'],
  'fava': ['fava', 'ful', 'foul'],
  'taameya': ['taameya', 'taamiya', 'falafel'],
  'falafel': ['falafel', 'taameya'],
  'koshari': ['koshari', 'koshary', 'kushari'],
  'mujadara': ['mujadara', 'mujaddara', 'mudardara'],
  'hawawshi': ['hawawshi', 'hawawshy'],
  'shawarma': ['shawarma', 'shawerma'],
  'kofta': ['kofta', 'kofte', 'kefta'],
  'sujuk': ['sujuk', 'sucuk', 'sausage'],
  'hotdog': ['hotdog', 'hot dog', 'sausage', 'frankfurter'],
  'biscoff': ['biscoff', 'lotus'],
  'lotus': ['lotus', 'biscoff'],
  'crepe': ['crepe', 'crepes'],
  'calzone': ['calzone'],
  'focaccia': ['focaccia'],
  'courgette': ['courgette', 'zucchini'],
  'zucchini': ['zucchini', 'courgette'],
  'eggplant': ['eggplant', 'aubergine'],
  'aubergine': ['aubergine', 'eggplant'],
  'garbanzo': ['chickpea', 'hummus'],
  'chickpea': ['chickpea', 'chana', 'hummus'],
  'chana': ['chana', 'chickpea'],
  'pane': ['pane', 'breaded', 'crispy', 'cutlet'],
  'toum': ['toum', 'garlic'],
  'tawook': ['tawook', 'tawouk', 'shish']
};

function scoreRelevance(recipeTitle, videoTitle, lang) {
  if (!videoTitle || REJECTED.test(videoTitle)) return { ok: false, score: 0, hits: 0 };
  if (lang === 'ar' && !HAS_ARABIC.test(videoTitle)) return { ok: false, score: 0, hits: 0 };
  if (lang === 'en' && (!HAS_LATIN.test(videoTitle) || HAS_ARABIC.test(videoTitle))) return { ok: false, score: 0, hits: 0 };

  const rToks = extractTokens(recipeTitle, lang);
  const vNorm = lang === 'ar' ? normAr(videoTitle) : normEn(videoTitle);
  const vToks = extractTokens(videoTitle, lang);
  if (!rToks.length) return { ok: false, score: 0, hits: 0 };

  let hits = 0;
  for (const rt of rToks) {
    let matched = vNorm.includes(rt) || vToks.some(vt => vt === rt || (rt.length >= 4 && (vt.includes(rt) || rt.includes(vt))));
    if (!matched) {
      for (const [k, syns] of Object.entries(SYN_MAP)) {
        if (rt.includes(k) || k === rt) {
          if (syns.some(s => vNorm.includes(s))) { matched = true; break; }
        }
      }
    }
    if (matched) hits++;
  }
  const ratio = hits / rToks.length;
  // Pass criteria:
  //   - For 1-token dish title: >= 1 hit
  //   - For 2-3 token dish title: >= 1 strong hit if >= 0.45, ideally >= 2 hits
  //   - For longer titles: >= 2 hits OR ratio >= 0.45
  const ok = (rToks.length <= 2 ? hits >= 1 : (hits >= 2 || ratio >= 0.45));
  return { ok, score: +(ratio * 2 + hits * 0.4).toFixed(3), hits, ratio: +ratio.toFixed(2) };
}

function extractVideoId(url) {
  const m = String(url || '').match(/[?&]v=([\w-]{11})/);
  return m ? m[1] : '';
}

async function fetchText(url, lang = 'en') {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(7000),
        headers: {
          'Accept-Language': lang === 'ar' ? 'ar-EG,ar;q=0.9,en;q=0.4' : 'en-US,en;q=0.9',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
        }
      });
      if (r.status === 200) return await r.text();
      if (r.status === 404 || r.status === 401 || r.status === 403 || r.status === 400) return '';
      await sleep(600 * (i + 1));
    } catch {
      await sleep(400 * (i + 1));
    }
  }
  return '';
}

async function verifyOembed(id) {
  const url = 'https://www.youtube.com/watch?v=' + id;
  const body = await fetchText('https://www.youtube.com/oembed?url=' + encodeURIComponent(url) + '&format=json');
  if (!body) return null;
  try {
    const j = JSON.parse(body);
    if (j.type !== 'video' || j.provider_name !== 'YouTube' || !j.title?.trim()) return null;
    if (REJECTED.test(j.title)) return null;
    return { url, videoId: id, title: String(j.title).trim().slice(0, 140), author: String(j.author_name || '').trim().slice(0, 80) };
  } catch { return null; }
}

function parseDur(txt) {
  if (!txt || typeof txt !== 'string') return 9999;
  const parts = txt.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return 9999;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

async function searchBestVideo(recipeTitle, lang, usedIds) {
  const cleanTitle = String(recipeTitle || '').replace(/[()«»]/g, ' ').replace(/\s+/g, ' ').trim();
  const shortTitle = cleanTitle.split(' ').slice(0, 4).join(' ');
  const queries = lang === 'ar'
    ? [`${cleanTitle} طريقة عمل`, `طريقة عمل ${shortTitle}`]
    : [`${cleanTitle} recipe`, `${shortTitle} easy recipe`];

  const tried = new Set();
  for (const q of [...new Set(queries)]) {
    const params = new URLSearchParams({ search_query: q, hl: lang, gl: lang === 'ar' ? 'EG' : 'US' });
    const html = await fetchText('https://www.youtube.com/results?' + params, lang);
    const split = html.split('var ytInitialData = ');
    if (split.length < 2) continue;
    let ytData;
    try { ytData = JSON.parse(split[1].split(';</script>')[0]); } catch { continue; }

    const cands = [];
    const visit = (node) => {
      if (!node || typeof node !== 'object') return;
      const v = node.videoRenderer;
      if (!v) {
        if (Array.isArray(node)) for (const x of node) visit(x);
        else for (const x of Object.values(node)) visit(x);
        return;
      }
      const p = v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url || '';
      const id = v.videoId;
      const durLabel = v.lengthText?.simpleText || '';
      const sec = parseDur(durLabel);
      const title = v.title?.runs?.map(t => t.text).join('') || '';
      if (!p.startsWith('/watch?') || !id || tried.has(id) || usedIds.has(id) || !title) return;
      if (sec < 45 || sec > 960) return; // avoid Shorts & >16min streams
      const rel = scoreRelevance(recipeTitle, title, lang);
      if (!rel.ok) return;
      tried.add(id);
      cands.push({ id, sec, durLabel, title, score: rel.score });
    };
    visit(ytData.contents);
    cands.sort((a, b) => (b.score - a.score) || (a.sec - b.sec));

    for (const c of cands.slice(0, 4)) {
      if (usedIds.has(c.id)) continue;
      const oe = await verifyOembed(c.id);
      if (!oe) continue;
      const oeRel = scoreRelevance(recipeTitle, oe.title, lang);
      if (!oeRel.ok) continue;
      usedIds.add(c.id);
      return {
        url: oe.url,
        title: oe.title,
        author: oe.author,
        verifiedAt: new Date().toISOString(),
        mode: 'oembed_verified',
        verified: true,
        durationSeconds: c.sec,
        durationLabel: c.durLabel,
        audioLang: lang,
        audioLangEvidence: 'metadata',
        subtitlesNote: lang === 'ar' ? 'تحقّقي من الترجمة أو سرعة التشغيل في يوتيوب.' : 'Check YouTube captions or playback speed.',
        diffNoteAr: 'قد تختلف المقادير والخطوات قليلًا عن بطاقة الوصفة.',
        diffNoteEn: 'Quantities and steps may vary slightly from the recipe card.'
      };
    }
  }
  return { mode: 'unavailable', url: '', verified: false };
}

const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true });
let state = { auditedAr: [], auditedEn: [], searchedAr: [], searchedEn: [] };
if (fs.existsSync(STATE_PATH)) {
  try { state = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8')); } catch {}
}
const auditedAr = new Set(state.auditedAr);
const auditedEn = new Set(state.auditedEn);
const searchedAr = new Set(state.searchedAr);
const searchedEn = new Set(state.searchedEn);

const saveState = () => {
  fs.writeFileSync(STATE_PATH, JSON.stringify({
    auditedAr: [...auditedAr], auditedEn: [...auditedEn],
    searchedAr: [...searchedAr], searchedEn: [...searchedEn]
  }));
  fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');
};

// PHASE 1: Audit ALL existing verified URLs via live oEmbed + relevance + dedup
const toAudit = data.recipes.filter(r =>
  (r.videoAr?.verified && !auditedAr.has(r.recipeId)) ||
  (r.videoEn?.verified && !auditedEn.has(r.recipeId))
);
console.log(`Phase 1 — Auditing ${toAudit.length} recipes with existing verified videos...`);

let keptAr = 0, rejectedAr = 0, keptEn = 0, rejectedEn = 0;
const AUDIT_CONC = 8;
for (let i = 0; i < toAudit.length; i += AUDIT_CONC) {
  const chunk = toAudit.slice(i, i + AUDIT_CONC);
  await Promise.all(chunk.map(async r => {
    if (r.videoAr?.verified && !auditedAr.has(r.recipeId)) {
      const id = extractVideoId(r.videoAr.url);
      const oe = id ? await verifyOembed(id) : null;
      const rel = oe ? scoreRelevance(r.title.ar, oe.title, 'ar') : { ok: false };
      if (oe && rel.ok) {
        r.videoAr = { ...r.videoAr, title: oe.title, author: oe.author, verifiedAt: new Date().toISOString(), mode: 'oembed_verified', verified: true };
        keptAr++;
      } else {
        r.videoAr = { mode: 'unavailable', url: '', verified: false };
        rejectedAr++;
      }
      auditedAr.add(r.recipeId);
    }
    if (r.videoEn?.verified && !auditedEn.has(r.recipeId)) {
      const id = extractVideoId(r.videoEn.url);
      const oe = id ? await verifyOembed(id) : null;
      const rel = oe ? scoreRelevance(r.title.en, oe.title, 'en') : { ok: false };
      if (oe && rel.ok) {
        r.videoEn = { ...r.videoEn, title: oe.title, author: oe.author, verifiedAt: new Date().toISOString(), mode: 'oembed_verified', verified: true };
        keptEn++;
      } else {
        r.videoEn = { mode: 'unavailable', url: '', verified: false };
        rejectedEn++;
      }
      auditedEn.add(r.recipeId);
    }
  }));
  saveState();
  if ((i + AUDIT_CONC) % 40 === 0 || i + AUDIT_CONC >= toAudit.length) {
    console.log(`Audit progress ${Math.min(i + AUDIT_CONC, toAudit.length)}/${toAudit.length} — AR kept=${keptAr} rej=${rejectedAr} | EN kept=${keptEn} rej=${rejectedEn}`);
  }
}

// Enforce strict uniqueness on kept videos (keep best relevance match per videoId)
for (const lang of ['ar', 'en']) {
  const field = lang === 'ar' ? 'videoAr' : 'videoEn';
  const buckets = new Map();
  for (const r of data.recipes) {
    const v = r[field];
    if (!v?.verified || v.mode !== 'oembed_verified') continue;
    const id = extractVideoId(v.url);
    if (!id) { r[field] = { mode: 'unavailable', url: '', verified: false }; continue; }
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id).push(r);
  }
  for (const [, recs] of buckets) {
    if (recs.length <= 1) continue;
    recs.sort((a, b) => scoreRelevance(b.title[lang], b[field].title, lang).score - scoreRelevance(a.title[lang], a[field].title, lang).score);
    for (const dup of recs.slice(1)) {
      dup[field] = { mode: 'unavailable', url: '', verified: false };
      if (lang === 'ar') searchedAr.delete(dup.recipeId);
      else searchedEn.delete(dup.recipeId);
    }
  }
}
saveState();

const usedAr = new Set(data.recipes.filter(r => r.videoAr?.verified && r.videoAr?.mode === 'oembed_verified').map(r => extractVideoId(r.videoAr.url)).filter(Boolean));
const usedEn = new Set(data.recipes.filter(r => r.videoEn?.verified && r.videoEn?.mode === 'oembed_verified').map(r => extractVideoId(r.videoEn.url)).filter(Boolean));
console.log(`After audit+dedup: AR=${usedAr.size}/${data.recipes.length}, EN=${usedEn.size}/${data.recipes.length}`);

if (AUDIT_ONLY) process.exit(0);

// PHASE 2: Search YouTube + oEmbed verify missing/rejected across ALL 530 recipes
const toSearch = data.recipes.filter(r =>
  (!r.videoAr?.verified && !searchedAr.has(r.recipeId)) ||
  (!r.videoEn?.verified && !searchedEn.has(r.recipeId))
);
console.log(`Phase 2 — Searching unique verified videos for ${toSearch.length} recipes...`);

// Prioritize new 60 dishes (R471..R530) first so pizzas/crepes/sandwiches definitely get rich coverage
toSearch.sort((a, b) => {
  const an = Number(a.recipeId.slice(1)), bn = Number(b.recipeId.slice(1));
  const aNew = an >= 471 ? 0 : 1, bNew = bn >= 471 ? 0 : 1;
  return (aNew - bNew) || (an - bn);
});

const SEARCH_CONC = 14;
let foundAr = 0, foundEn = 0;
for (let i = 0; i < toSearch.length; i += SEARCH_CONC) {
  const chunk = toSearch.slice(i, i + SEARCH_CONC);
  await Promise.all(chunk.map(async r => {
    await Promise.all([
      (!r.videoAr?.verified && !searchedAr.has(r.recipeId))
        ? searchBestVideo(r.title.ar, 'ar', usedAr).then(res => { r.videoAr = res; if (res.verified) foundAr++; searchedAr.add(r.recipeId); })
        : Promise.resolve(),
      (!r.videoEn?.verified && !searchedEn.has(r.recipeId))
        ? searchBestVideo(r.title.en, 'en', usedEn).then(res => { r.videoEn = res; if (res.verified) foundEn++; searchedEn.add(r.recipeId); })
        : Promise.resolve()
    ]);
  }));
  saveState();
  console.log(`Search progress ${Math.min(i + SEARCH_CONC, toSearch.length)}/${toSearch.length} — +AR=${foundAr} (total ${usedAr.size}), +EN=${foundEn} (total ${usedEn.size})`);
  await sleep(120);
}

const finalAr = data.recipes.filter(r => r.videoAr?.verified && r.videoAr?.mode === 'oembed_verified');
const finalEn = data.recipes.filter(r => r.videoEn?.verified && r.videoEn?.mode === 'oembed_verified');
const uniqAr = new Set(finalAr.map(r => extractVideoId(r.videoAr.url)));
const uniqEn = new Set(finalEn.map(r => extractVideoId(r.videoEn.url)));
console.log(JSON.stringify({
  phase: 'videos_complete',
  totalRecipes: data.recipes.length,
  verifiedAr: `${finalAr.length}/${data.recipes.length}`,
  uniqueAr: uniqAr.size,
  verifiedEn: `${finalEn.length}/${data.recipes.length}`,
  uniqueEn: uniqEn.size,
  new60Ar: `${finalAr.filter(r => Number(r.recipeId.slice(1)) >= 471).length}/60`,
  new60En: `${finalEn.filter(r => Number(r.recipeId.slice(1)) >= 471).length}/60`
}, null, 2));
