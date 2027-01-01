// BloomDay v12.0 — Polite, bounded YouTube verification boost (prioritizes R471..R530).
// Note: DuckDuckGo HTML (html.duckduckgo.com/html/) returned HTTP 202 anti-bot challenge during probe;
// per policy we do NOT bypass bot challenges. We instead use polite direct YouTube public search
// (low concurrency, spacing, 16s timeout, immediate abort on 429/challenge) + live oEmbed verification.
// ONLY updates videoAr/videoEn on previously unverified/unavailable entries in recipes-bilingual.json.

import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { setTimeout as sleep } from 'node:timers/promises';

dns.setDefaultResultOrder('ipv4first');

const WORKTREE = 'E:\\AI-Workspace\\worktrees\\bloomday-v12-overhaul';
const RECIPES_PATH = path.join(WORKTREE, 'public', 'data', 'recipes-bilingual.json');
const MAX_MS = Number(process.env.BOOST_MAX_MS || 125_000);
const CONCURRENCY = Number(process.env.BOOST_CONC || 5);
const POLITE_DELAY_MS = Number(process.env.BOOST_DELAY_MS || 450);
const FETCH_TIMEOUT_MS = 16_000;
const START_MS = Date.now();
const DEADLINE_MS = START_MS + MAX_MS;

const REJECTED = /#shorts?\b|\bshorts?\b|compilation|music video|official song|official audio|مجموعة وصفات|أغنية|اغنية|mukbang|asmr|challenge|تحدي|reaction|رياكشن|تقييم مطعم|تجربة مطعم|vlog|فلوق|eating show|podcast|بودكاست|live stream|بث مباشر|tiktok|تيك توك|reels|ريلز|prank|مقلب|unboxing|trailer/iu;
const CAPTCHA_RE = /unusual traffic|sorry\/index|recaptcha|g-recaptcha|our systems have detected/i;
const HAS_ARABIC = /[\u0600-\u06FF]/;
const HAS_LATIN = /[A-Za-z]/;

const EN_STOP = new Set([
  'the','and','with','for','from','easy','quick','best','simple','homemade','classic','authentic','style',
  'recipe','recipes','make','how','cook','cooking','minute','minutes','mins','delicious','perfect','ultimate',
  'healthy','fresh','spicy','creamy','crispy','crunchy','super','warm','soft','light','rich','sweet','savory',
  'baked','fried','grilled','roasted','slow','braised','simmered','dish','meal','bowl','bowls','pot','pan',
  'skillet','oven','in','on','of','to','a','an','your','at','home','by','very','most','ever','no','one','way',
  'egyptian','arabic','turkish','italian','indian','french','mediterranean','pocket','sub','thin','crust',
  'stuffed','melted','melt','style','high','protein','three','layer','layers','classic','luxury','deluxe'
]);

const AR_STOP = new Set([
  'طريقة','طريقه','عمل','وصفة','وصفه','وصفات','سهلة','سهله','سريعة','سريعه','احلى','أحلى','افضل','أفضل',
  'الذ','ألذ','بيت','بيتي','منزلي','منزلية','بالبيت','بدون','على','علي','مع','من','في','او','أو','عن',
  'الي','إلى','حتي','حتى','كل','بكل','اسرار','أسرار','المطاعم','المصري','المصرية','المصريه','الاصلي','الأصلي',
  'الأصلية','الاصليه','السريع','السريعة','بسرعة','خطوة','بخطوة','دقائق','دقيقة','لاول','مضمونة','ناجحة',
  'شيف','مطبخ','تكات','حركات','سر','اجمل','أجمل','اطيب','أطيب','لذيذ','لذيذة','طعم','رائع','تحفة',
  'فاخرة','فاخره','فاخر','كريمية','كريميه','مقرمش','مقرمشة','مقرمشه','سايحة','سايحه','المذابة','المذابه',
  'عالي','البروتين','بروتين','ثلاث','طبقات','كلاسيك','سوبر','كرانشي','بخبز','خبز','بلدي','الألوان','الوان',
  'عشاق','اللحوم','المدخن','مدخن'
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
    .replace(/['’]/g, '')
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

const SYN_MAP = {
  'كريب': ['كريب', 'كريپ', 'crepe'],
  'بيتزا': ['بيتزا', 'بيزا', 'pizza'],
  'ساندوتش': ['ساندوتش', 'ساندويتش', 'سندوتش', 'سندويتش', 'ساندويش', 'سندويش', 'sandwich', 'راب', 'wrap', 'صندويش'],
  'راب': ['راب', 'wrap', 'رول', 'roll', 'ساندوتش', 'ساندويتش', 'سندوتش'],
  'شاورما': ['شاورما', 'شاورمه', 'shawarma'],
  'برجر': ['برجر', 'برغر', 'همبرجر', 'سماش', 'burger'],
  'سماش': ['سماش', 'smash'],
  'فطير': ['فطير', 'فطيره'],
  'فراخ': ['دجاج', 'فراخ'],
  'دجاج': ['دجاج', 'فراخ'],
  'لحم': ['لحم', 'لحمه', 'ستيك', 'مفروم', 'بيف'],
  'مفروم': ['مفروم', 'لحمه', 'لحم'],
  'تونة': ['تونه', 'تونا', 'tuna'],
  'تونه': ['تونه', 'تونا', 'tuna'],
  'افوكادو': ['افوكادو', 'avocado'],
  'كفتة': ['كفته', 'كفتة'],
  'كفته': ['كفته', 'كفتة'],
  'فلافل': ['فلافل', 'طعميه', 'طعمية'],
  'طعميه': ['طعميه', 'طعمية', 'فلافل'],
  'حواوشي': ['حواوشي', 'حواوش'],
  'حواوش': ['حواوشي', 'حواوش'],
  'مشروم': ['مشروم', 'فطر', 'ماشروم'],
  'فطر': ['مشروم', 'فطر', 'ماشروم'],
  'نوتيلا': ['نوتيلا', 'شوكولاته', 'شيكولاته'],
  'لوتس': ['لوتس', 'بسكوف'],
  'اوريو': ['اوريو', 'oreo'],
  'كنافه': ['كنافه', 'كنافة'],
  'فستق': ['فستق', 'بستاشيو'],
  'فراوله': ['فراوله', 'فراولة'],
  'شوكولاته': ['شوكولاته', 'شكولاته', 'شيكولاته', 'شوكولاتة', 'كاكاو'],
  'بيضاء': ['بيضاء', 'بيضا', 'وايت'],
  'هوت': ['هوت', 'سوسيس', 'نقانق', 'سجق'],
  'دوج': ['دوج', 'سوسيس', 'نقانق'],
  'حلوم': ['حلوم', 'حلومي'],
  'حلومي': ['حلوم', 'حلومي'],
  'بيستو': ['بيستو', 'ريحان'],
  'ريحان': ['ريحان', 'بيستو'],
  'سجق': ['سجق', 'سوجوك', 'سوسيس'],
  'فوكاتشيا': ['فوكاتشيا', 'فوكاتشا'],
  'كابريزي': ['كابريزي', 'موتزاريلا', 'ريحان'],
  'بريوش': ['بريوش', 'توست'],
  'باجيت': ['باجيت', 'فينو', 'فرنسي'],
  'رومي': ['رومي', 'تركي', 'تيركي'],
  'سويسري': ['سويسري', 'ايمنتال', 'شيدر', 'جبن'],
  'ثوميه': ['ثوميه', 'توميه', 'ثوم', 'توم'],
  'توميه': ['ثوميه', 'توميه', 'ثوم', 'توم'],
  'طاووق': ['طاووق', 'شيش'],
  'سوداني': ['سوداني', 'فول'],
  'زنجر': ['زنجر', 'كرانشي', 'مقرمش'],
  'بانيني': ['بانيني', 'ساندوتش', 'ساندويتش'],
  'اسكالوب': ['اسكالوب', 'بانيه', 'باني'],
  'فيلي': ['فيلي', 'ستيك', 'تشيز'],
  'الفريدو': ['الفريدو', 'وايت صوص'],
  'ترافل': ['ترافل', 'كمأ'],
  'شيباتا': ['شيباتا', 'شباتا'],
  'ميت': ['ميت', 'لحوم', 'لحم', 'سجق', 'بيبروني'],
  'لوفرز': ['لوفرز', 'عشاق', 'لحوم'],
  'ساوردو': ['ساوردو', 'ساور دو', 'توست'],
  'رول': ['رول', 'راب', 'ساندوتش', 'ساندويتش'],
  'كلوب': ['كلوب', 'ساندوتش', 'ساندويتش'],
  'توست': ['توست', 'ساندوتش', 'خبز'],
  'جبن': ['جبن', 'جبنه', 'شيدر', 'موتزاريلا', 'تشيز'],
  'جبنه': ['جبن', 'جبنه', 'شيدر', 'موتزاريلا', 'تشيز'],
  'شيدر': ['شيدر', 'جبن', 'جبنه'],
  'حمص': ['حمص', 'طحينه'],
  'طحينه': ['طحينه', 'طحينة'],
  'خضار': ['خضار', 'خضروات'],
  'سيزر': ['سيزر', 'قيصر'],
  'بيض': ['بيض', 'اومليت'],
  'موز': ['موز'],
  'قرفه': ['قرفه', 'قرفة'],
  'زبدة': ['زبده', 'زبدة'],
  'زبده': ['زبده', 'زبدة'],
  // EN synonyms
  'hotdog': ['hotdog', 'hot dog', 'sausage', 'frankfurter', 'wiener'],
  'biscoff': ['biscoff', 'lotus'],
  'lotus': ['lotus', 'biscoff'],
  'shawarma': ['shawarma', 'shawerma'],
  'kofta': ['kofta', 'kofte', 'kefta'],
  'tawook': ['tawook', 'tawouk', 'shish'],
  'toum': ['toum', 'garlic'],
  'pita': ['pita', 'flatbread', 'wrap', 'sandwich'],
  'sub': ['sub', 'sandwich', 'hoagie', 'roll', 'wrap'],
  'hawawshi': ['hawawshi', 'hawawshy'],
  'liver': ['liver', 'kebda'],
  'alexandrian': ['alexandrian', 'egyptian', 'eskandarani', 'kebda'],
  'ciabatta': ['ciabatta', 'sandwich', 'bun', 'bread'],
  'escalope': ['escalope', 'scallopini', 'cutlet', 'breaded'],
  'focaccia': ['focaccia'],
  'brioche': ['brioche', 'bread', 'toast', 'sandwich'],
  'sourdough': ['sourdough', 'toast', 'sandwich'],
  'baguette': ['baguette', 'sandwich', 'sub'],
  'panini': ['panini', 'sandwich', 'grilled'],
  'halloumi': ['halloumi', 'haloumi'],
  'kunafa': ['kunafa', 'knafeh', 'kataifi'],
  'chive': ['chive', 'chives', 'herb', 'scallion'],
  'veggie': ['veggie', 'vegetable', 'vegetarian'],
  'zinger': ['zinger'],
  'crepe': ['crepe', 'crepes'],
  'pizza': ['pizza', 'pizzas'],
  'calzone': ['calzone', 'calzones'],
  'zaatar': ['zaatar', 'zatar', 'thyme'],
  'alfredo': ['alfredo', 'white sauce'],
  'philly': ['philly', 'philadelphia', 'cheesesteak'],
  'cheesesteak': ['cheesesteak', 'cheese steak', 'steak']
};

// Required anchor words: if recipe title has one of these dish types, video title MUST match it
const ANCHORS_EN = ['pizza', 'crepe', 'calzone', 'focaccia', 'burger', 'shawarma', 'hawawshi', 'falafel', 'panini', 'kofta', 'tawook', 'toast'];
const ANCHORS_AR = ['بيتزا', 'كريب', 'برجر', 'شاورما', 'حواوشي', 'فلافل', 'بانيني', 'كفته', 'طاووق', 'توست', 'فوكاتشيا', 'باجيت', 'بريوش', 'كلوب'];

function matchToken(rt, vNorm, vToks) {
  if (vNorm.includes(rt)) return true;
  if (vToks.some(vt => vt === rt || (rt.length >= 4 && (vt.includes(rt) || rt.includes(vt))))) return true;
  for (const [k, syns] of Object.entries(SYN_MAP)) {
    if (rt === k || (rt.length >= 4 && rt.includes(k))) {
      if (syns.some(s => vNorm.includes(s))) return true;
    }
  }
  return false;
}

function scoreRelevance(recipeTitle, videoTitle, lang) {
  if (!videoTitle || REJECTED.test(videoTitle)) return { ok: false, score: 0, hits: 0 };
  if (lang === 'ar' && !HAS_ARABIC.test(videoTitle)) return { ok: false, score: 0, hits: 0 };
  if (lang === 'en' && (!HAS_LATIN.test(videoTitle) || HAS_ARABIC.test(videoTitle))) return { ok: false, score: 0, hits: 0 };

  const rToks = extractTokens(recipeTitle, lang);
  const vNorm = lang === 'ar' ? normAr(videoTitle) : normEn(videoTitle);
  const vToks = extractTokens(videoTitle, lang);
  if (!rToks.length) return { ok: false, score: 0, hits: 0 };

  // Enforce dish-type anchor if present in recipe title
  const anchors = lang === 'ar' ? ANCHORS_AR : ANCHORS_EN;
  for (const a of anchors) {
    if (rToks.some(rt => rt === a || rt.includes(a))) {
      if (!matchToken(a, vNorm, vToks)) {
        return { ok: false, score: 0, hits: 0, reason: 'missing_anchor:' + a };
      }
    }
  }

  let hits = 0;
  for (const rt of rToks) {
    if (matchToken(rt, vNorm, vToks)) hits++;
  }
  const ratio = hits / rToks.length;
  const ok = rToks.length <= 1 ? hits >= 1 : (hits >= 2 && ratio >= 0.45);
  return { ok, score: +(ratio * 2 + hits * 0.4).toFixed(3), hits, ratio: +ratio.toFixed(2) };
}

function extractVideoId(url) {
  const m = String(url || '').match(/[?&]v=([\w-]{11})/);
  return m ? m[1] : '';
}

let throttled = false;
let stopReason = '';

async function fetchText(url, lang = 'en') {
  if (throttled || Date.now() > DEADLINE_MS - 3000) return '';
  const remaining = Math.max(2500, Math.min(FETCH_TIMEOUT_MS, DEADLINE_MS - Date.now() - 1000));
  try {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(remaining),
      headers: {
        'Accept-Language': lang === 'ar' ? 'ar-EG,ar;q=0.9,en;q=0.4' : 'en-US,en;q=0.9',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      }
    });
    if (r.status === 429) {
      throttled = true;
      stopReason = 'http_429';
      return '';
    }
    if (r.status !== 200) return '';
    const txt = await r.text();
    if (CAPTCHA_RE.test(txt.slice(0, 15000))) {
      throttled = true;
      stopReason = 'captcha_or_unusual_traffic';
      return '';
    }
    return txt;
  } catch {
    return '';
  }
}

async function verifyOembed(id) {
  const url = 'https://www.youtube.com/watch?v=' + id;
  const body = await fetchText('https://www.youtube.com/oembed?url=' + encodeURIComponent(url) + '&format=json');
  if (!body) return null;
  try {
    const j = JSON.parse(body);
    if (j.type !== 'video' || j.provider_name !== 'YouTube' || !j.title?.trim()) return null;
    if (REJECTED.test(j.title)) return null;
    return {
      url,
      videoId: id,
      title: String(j.title).trim().slice(0, 140),
      author: String(j.author_name || '').trim().slice(0, 80)
    };
  } catch {
    return null;
  }
}

function parseDur(txt) {
  if (!txt || typeof txt !== 'string') return 9999;
  const parts = txt.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return 9999;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

function buildQueries(recipeTitle, lang) {
  const clean = String(recipeTitle || '').replace(/[()«»&]/g, ' ').replace(/\s+/g, ' ').trim();
  const toks = extractTokens(clean, lang);
  const coreShort = toks.slice(0, 3).join(' ');
  if (lang === 'ar') {
    const q1 = `طريقة عمل ${clean}`;
    const q2 = coreShort && coreShort !== clean ? `طريقة عمل ${coreShort}` : `${clean} وصفة`;
    return [...new Set([q1, q2])];
  }
  const q1 = `${clean} recipe`;
  const q2 = coreShort ? `${coreShort} recipe` : `homemade ${clean}`;
  return [...new Set([q1, q2])];
}

async function findVerifiedVideo(recipeTitle, lang, usedIds) {
  const queries = buildQueries(recipeTitle, lang);
  const tried = new Set();

  for (const q of queries) {
    if (throttled || Date.now() > DEADLINE_MS - 4000) return null;
    const params = new URLSearchParams({ search_query: q, hl: lang, gl: lang === 'ar' ? 'EG' : 'US' });
    const html = await fetchText('https://www.youtube.com/results?' + params, lang);
    if (!html) continue;

    const split = html.split('var ytInitialData = ');
    if (split.length < 2) continue;
    let ytData;
    try {
      ytData = JSON.parse(split[1].split(';</script>')[0]);
    } catch {
      continue;
    }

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
      if (sec < 45 || sec > 1200) return;
      const rel = scoreRelevance(recipeTitle, title, lang);
      if (!rel.ok) return;
      tried.add(id);
      cands.push({ id, sec, durLabel, title, score: rel.score });
    };
    visit(ytData.contents);
    cands.sort((a, b) => (b.score - a.score) || (a.sec - b.sec));

    for (const c of cands.slice(0, 3)) {
      if (throttled || Date.now() > DEADLINE_MS - 2500) return null;
      if (usedIds.has(c.id)) continue;
      const oe = await verifyOembed(c.id);
      if (!oe) continue;
      const oeRel = scoreRelevance(recipeTitle, oe.title, lang);
      if (!oeRel.ok) continue;
      if (usedIds.has(c.id)) continue;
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
    await sleep(POLITE_DELAY_MS);
  }
  return null;
}

function saveDataAtomic(data) {
  const tmp = RECIPES_PATH + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, RECIPES_PATH);
}

const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));

// Global uniqueness across BOTH videoAr and videoEn
const usedIds = new Set();
for (const r of data.recipes) {
  for (const field of ['videoAr', 'videoEn']) {
    if (r[field]?.verified) {
      const id = extractVideoId(r[field].url);
      if (id) usedIds.add(id);
    }
  }
}

// Build work queue: ALL missing R471..R530 first (alternating AR/EN), then R001..R470
const isNew60 = r => Number(r.recipeId.slice(1)) >= 471;
const queueNew = [];
const queueOld = [];
for (const r of data.recipes) {
  const target = isNew60(r) ? queueNew : queueOld;
  if (!r.videoAr?.verified) target.push({ recipe: r, lang: 'ar', field: 'videoAr' });
  if (!r.videoEn?.verified) target.push({ recipe: r, lang: 'en', field: 'videoEn' });
}
const queue = [...queueNew, ...queueOld];

console.log(JSON.stringify({
  phase: 'start',
  totalUsedIds: usedIds.size,
  new60MissingSlots: queueNew.length,
  oldMissingSlots: queueOld.length,
  maxMs: MAX_MS,
  concurrency: CONCURRENCY
}));

let idx = 0;
let attempted = 0;
let addedAr = 0;
let addedEn = 0;
let dirty = 0;
let lastSaveAt = Date.now();

async function worker(wid) {
  await sleep(wid * 220);
  while (true) {
    if (throttled || Date.now() > DEADLINE_MS - 4000) break;
    const myIdx = idx++;
    if (myIdx >= queue.length) break;
    const task = queue[myIdx];
    if (task.recipe[task.field]?.verified) continue;
    attempted++;
    const title = task.recipe.title[task.lang];
    const hit = await findVerifiedVideo(title, task.lang, usedIds);
    if (hit) {
      task.recipe[task.field] = hit;
      if (task.lang === 'ar') addedAr++;
      else addedEn++;
      dirty++;
      console.log(`[+${task.lang.toUpperCase()}] ${task.recipe.recipeId} "${title}" -> ${hit.url} | "${hit.title}"`);
      if (dirty >= 3 || Date.now() - lastSaveAt > 12_000) {
        saveDataAtomic(data);
        dirty = 0;
        lastSaveAt = Date.now();
      }
    } else {
      console.log(`[--${task.lang.toUpperCase()}] ${task.recipe.recipeId} "${title}"`);
    }
    await sleep(POLITE_DELAY_MS);
  }
}

await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => worker(i)));
if (dirty > 0) saveDataAtomic(data);

// Final audit for duplicates & exact counts
const seen = new Map();
let dups = 0;
let arV = 0, enV = 0, nArV = 0, nEnV = 0;
for (const r of data.recipes) {
  const n60 = isNew60(r);
  if (r.videoAr?.verified && r.videoAr?.mode === 'oembed_verified') {
    arV++;
    if (n60) nArV++;
    const id = extractVideoId(r.videoAr.url);
    if (seen.has(id)) dups++; else seen.set(id, `${r.recipeId}:videoAr`);
  }
  if (r.videoEn?.verified && r.videoEn?.mode === 'oembed_verified') {
    enV++;
    if (n60) nEnV++;
    const id = extractVideoId(r.videoEn.url);
    if (seen.has(id)) dups++; else seen.set(id, `${r.recipeId}:videoEn`);
  }
}

console.log(JSON.stringify({
  phase: 'done',
  elapsedSec: +((Date.now() - START_MS) / 1000).toFixed(1),
  throttled,
  stopReason: stopReason || 'deadline_or_complete',
  attempted,
  addedAr,
  addedEn,
  verifiedAr: `${arV}/530`,
  verifiedEn: `${enV}/530`,
  new60Ar: `${nArV}/60`,
  new60En: `${nEnV}/60`,
  globalUniqueIds: seen.size,
  duplicates: dups
}, null, 2));
