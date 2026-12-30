// Resolves shortest direct oEmbed-verified YouTube cooking tutorials (<= 12 min)
// strictly for BloomDay v10.0 recipes R91..R170 using YouTube's ytInitialData JSON walker (proven in v8.1 / v9.0).
// Preserves R01..R90 untouched and leaves any unverified video honestly as unavailable.
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const REJECTED = /#shorts?\b|compilation|music video|official song|مجموعة وصفات|أغنية|mukbang|asmr|challenge|تحدي/iu;
const HAS_ARABIC = /[\u0600-\u06FF]/;
const HAS_LATIN = /[A-Za-z]/;

async function fetchText(url, lang = 'en') {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(9000),
        headers: { 'Accept-Language': lang, 'User-Agent': 'BloomDayRecipeCurator/10.0' }
      });
      if (r.status === 200) return await r.text();
      if (r.status !== 429 && r.status < 500) return '';
      await sleep(900 * (i + 1));
    } catch { await sleep(500 * (i + 1)); }
  }
  return '';
}

async function verifyOembed(id) {
  const url = 'https://www.youtube.com/watch?v=' + id;
  const body = await fetchText('https://www.youtube.com/oembed?url=' + encodeURIComponent(url) + '&format=json');
  if (!body) return null;
  try {
    const { title, author_name: author, type, provider_name: provider } = JSON.parse(body);
    if (type !== 'video' || provider !== 'YouTube' || !title?.trim() || REJECTED.test(title)) return null;
    return { url, title: String(title).trim().slice(0, 120), author: String(author || '').trim().slice(0, 80) };
  } catch { return null; }
}

function parseDur(txt) {
  if (!txt || typeof txt !== 'string') return 9999;
  const parts = txt.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return 9999;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

async function findShortest(query, lang) {
  const params = new URLSearchParams({ search_query: query, hl: lang, gl: lang === 'ar' ? 'EG' : 'US' });
  const html = await fetchText('https://www.youtube.com/results?' + params, lang);
  const split = html.split('var ytInitialData = ');
  if (split.length < 2) return { mode: 'unavailable', url: '', verified: false };
  let data;
  try { data = JSON.parse(split[1].split(';</script>')[0]); } catch { return { mode: 'unavailable', url: '', verified: false }; }

  const cands = [];
  const seen = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    const v = node.videoRenderer;
    if (!v) { Object.values(node).forEach(visit); return; }
    const p = v.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url || '';
    const durLabel = v.lengthText?.simpleText || '';
    const sec = parseDur(durLabel);
    const title = v.title?.runs?.map(t => t.text).join('') || '';
    if (!p.startsWith('/watch?') || !v.videoId || seen.has(v.videoId) || !title || REJECTED.test(title)) return;
    if (sec < 50 || sec > 720) return; // <= 12 min
    seen.add(v.videoId);
    const langMatch = lang === 'ar' ? HAS_ARABIC.test(title) : HAS_LATIN.test(title) && !HAS_ARABIC.test(title);
    cands.push({ id: v.videoId, sec, durLabel, title, langMatch });
  }
  visit(data.contents);
  cands.sort((a, b) => (a.langMatch !== b.langMatch ? (a.langMatch ? -1 : 1) : a.sec - b.sec));

  for (const c of cands.slice(0, 3)) {
    const oe = await verifyOembed(c.id);
    if (oe) {
      return {
        ...oe,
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
const targets = data.recipes.filter(r => {
  const n = Number(String(r.recipeId).slice(1));
  return n >= 91 && (!r.videoAr?.verified || !r.videoEn?.verified);
});
console.log(`Resolving YouTube ytInitialData for ${targets.length} v10.0 recipes (R91..R170)...`);

for (let i = 0; i < targets.length; i += 8) {
  const chunk = targets.slice(i, i + 8);
  await Promise.all(chunk.map(async r => {
    const [arRes, enRes] = await Promise.all([
      !r.videoAr?.verified ? findShortest(`طريقة عمل ${r.title.ar}`, 'ar') : Promise.resolve(r.videoAr),
      !r.videoEn?.verified ? findShortest(`${r.title.en} easy recipe`, 'en') : Promise.resolve(r.videoEn)
    ]);
    r.videoAr = arRes;
    r.videoEn = enRes;
  }));
  // Checkpoint after each batch so progress is preserved
  fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');
  console.log(`Batch done: ${Math.min(i + 8, targets.length)}/${targets.length}`);
  await sleep(120);
}

// Single fast retry pass strictly for any unavailable videos with shorter dish queries
const retryTargets = data.recipes.filter(r => Number(String(r.recipeId).slice(1)) >= 91 && (!r.videoAr?.verified || !r.videoEn?.verified));
if (retryTargets.length) {
  console.log(`Retrying ${retryTargets.length} recipes with shorter queries...`);
  for (let i = 0; i < retryTargets.length; i += 8) {
    const chunk = retryTargets.slice(i, i + 8);
    await Promise.all(chunk.map(async r => {
      if (!r.videoAr?.verified) r.videoAr = await findShortest(`وصفة ${r.title.ar.split(' ').slice(0, 3).join(' ')}`, 'ar');
      if (!r.videoEn?.verified) r.videoEn = await findShortest(`${r.title.en.split(' ').slice(0, 3).join(' ')} recipe`, 'en');
    }));
    fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');
    await sleep(150);
  }
}

const v10 = data.recipes.filter(r => Number(String(r.recipeId).slice(1)) >= 91);
const allAr = data.recipes.filter(r => r.videoAr?.verified).length;
const allEn = data.recipes.filter(r => r.videoEn?.verified).length;
const v10Ar = v10.filter(r => r.videoAr?.verified).length;
const v10En = v10.filter(r => r.videoEn?.verified).length;
console.log(JSON.stringify({
  totalRecipes: data.recipes.length,
  v10VerifiedAr: `${v10Ar}/${v10.length}`,
  v10VerifiedEn: `${v10En}/${v10.length}`,
  allVerifiedAr: `${allAr}/${data.recipes.length}`,
  allVerifiedEn: `${allEn}/${data.recipes.length}`,
  v10MissingAr: v10.filter(r => !r.videoAr?.verified).map(r => r.recipeId),
  v10MissingEn: v10.filter(r => !r.videoEn?.verified).map(r => r.recipeId)
}, null, 2));
