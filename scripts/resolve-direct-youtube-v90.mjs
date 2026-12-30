// Resolves shortest direct oEmbed-verified YouTube cooking tutorials (<= 12 min)
// for BloomDay v9.0 recipes R61..R90 using YouTube's ytInitialData JSON walker (proven in v8.1).
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const REJECTED = /#shorts?\b|compilation|music video|official song|مجموعة وصفات|أغنية|mukbang|asmr/iu;

async function fetchText(url, lang = 'en') {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, {
        signal: AbortSignal.timeout(16000),
        headers: { 'Accept-Language': lang, 'User-Agent': 'BloomDayRecipeCurator/9.0' }
      });
      if (r.status === 200) return await r.text();
      if (r.status !== 429 && r.status < 500) return '';
      await sleep(2500 * (i + 1));
    } catch { await sleep(1500 * (i + 1)); }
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
    cands.push({ id: v.videoId, sec, durLabel, title });
  }
  visit(data.contents);
  cands.sort((a, b) => a.sec - b.sec);

  for (const c of cands.slice(0, 4)) {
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
const targets = data.recipes.filter(r => !r.videoAr?.verified || !r.videoEn?.verified);
console.log(`Resolving YouTube ytInitialData for ${targets.length} recipes...`);

for (let i = 0; i < targets.length; i += 3) {
  const chunk = targets.slice(i, i + 3);
  await Promise.all(chunk.map(async r => {
    if (!r.videoAr?.verified) r.videoAr = await findShortest(`طريقة عمل ${r.title.ar}`, 'ar');
    if (!r.videoEn?.verified) r.videoEn = await findShortest(`${r.title.en} easy recipe`, 'en');
  }));
  await sleep(250);
}

fs.writeFileSync(RECIPES_PATH, JSON.stringify(data, null, 2) + '\n');
console.log(`YOUTUBE V9 DONE: AR=${data.recipes.filter(r => r.videoAr?.verified).length}/${data.recipes.length} | EN=${data.recipes.filter(r => r.videoEn?.verified).length}/${data.recipes.length}`);
