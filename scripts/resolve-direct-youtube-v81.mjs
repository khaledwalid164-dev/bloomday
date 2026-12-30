// Run from the repository root. By default, verify all existing assignments.
// --discover R08 ar "سلطة الكينوا بالفاصوليا" prints candidates for manual review.
// --curation file.json accepts reviewed records keyed like R08ar, with id,
// title, author, duration (seconds), langs (audio or ASR codes) and cc (tracks).
// --output path.json writes only the verified per-recipe video fields.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { setTimeout as pause } from 'node:timers/promises';

const args = process.argv.slice(2);
const option = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const read = async path => JSON.parse(await readFile(path, 'utf8'));
const { recipes } = await read('public/data/recipes-bilingual.json');
const direct = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})$/;
const normalize = s => s.normalize('NFC').replace(/\s+/g, ' ').trim();
const rejected = /#shorts?\b|compilation|music video|official song|مجموعة وصفات|أغنية/iu;

async function request(url, lang = 'en') {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(20000),
        headers: { 'Accept-Language': lang, 'User-Agent': 'BloomDayRecipeCurator/1.0' }
      });
      if (response.status === 200) return await response.text();
      if (response.status !== 429 && response.status < 500) {
        throw new RangeError('YouTube HTTP ' + response.status);
      }
      await response.body?.cancel();
      await pause(Math.max(Number(response.headers.get('retry-after')) || 0, 3 ** (attempt + 1)) * 1000);
    } catch (error) {
      if (error instanceof RangeError || attempt === 3) throw error;
      await pause(1000 * 2 ** attempt);
    }
  }
  throw new Error('YouTube retry limit reached');
}

async function oembed(id) {
  assert.match(id, /^[\w-]{11}$/);
  const url = 'https://www.youtube.com/watch?v=' + id;
  const body = await request('https://www.youtube.com/oembed?url=' + encodeURIComponent(url) + '&format=json');
  const { title, author_name: author, type, provider_name: provider } = JSON.parse(body);
  assert(type === 'video' && provider === 'YouTube' && title?.trim() && author?.trim(), id);
  assert(!rejected.test(title), title);
  return { url, title, author, verifiedAt: new Date().toISOString() };
}

async function discover(recipe, lang, query) {
  assert(recipe && ['ar', 'en'].includes(lang));
  const params = new URLSearchParams({
    search_query: query || recipe.title[lang] + (lang === 'ar' ? ' طريقة عمل' : ' recipe'),
    hl: lang, gl: lang === 'ar' ? 'EG' : 'US'
  });
  const html = await request('https://www.youtube.com/results?' + params, lang);
  const data = JSON.parse(html.split('var ytInitialData = ')[1].split(';</script>')[0]);
  const results = new Map();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    const video = node.videoRenderer;
    if (!video) return Object.values(node).forEach(visit);
    const path = video.navigationEndpoint?.commandMetadata?.webCommandMetadata?.url;
    const duration = video.lengthText?.simpleText?.split(':').reduce((n, s) => n * 60 + Number(s), 0);
    const title = video.title?.runs?.map(t => t.text).join('');
    if (!path?.startsWith('/watch?') || !title || rejected.test(title) ||
        !(duration >= 60 && duration <= 1800)) return;
    results.set(video.videoId, { duration, searchTitle: title });
  }
  visit(data.contents);
  for (const [id, metadata] of results) {
    try {
      console.log(JSON.stringify({ id, ...metadata, ...await oembed(id) }));
    } catch (error) { console.error(id, error.message); }
    await pause(400);
  }
}

function notes(lang, evidence, id) {
  const ar = lang === 'ar';
  const difference = {
    R08: ['قد يختلف نوع الفاصوليا أو تُحذف الأفوكادو.', 'Bean variety and avocado may differ.'],
    R10: ['قد تُقدّم البطاطا والحمص كسلطة أو وعاء.', 'Serving style varies between salad and bowl.'],
    R11: ['قد يضاف الموز أو يتغير نوع التوت.', 'Fruit may vary or include banana.'],
    R16: ['قد يضاف الزيتون.', 'The video may include olives.'],
    R24: ['قد يُضاف الحمص إلى الفول.', 'The falafel may also contain chickpeas.'],
    R29: ['قد تختلف الأعشاب والقوام.', 'Herbs and consistency may vary.'],
    R38: ['يُقدّم التمر حسب الرغبة.', 'Dates are an optional accompaniment.'],
    R57: ['قد تختلف بهارات الحمص والبطاطس.', 'Chickpea and potato seasonings may differ.'],
    R60: ['قد تختلف كمية الهيل أو يُحذف.', 'Cardamom may vary or be omitted.']
  }[id];
  const subtitle = evidence === 'metadata'
    ? ['يمكن اختيار مسار الصوت إن توفر. تحقّقي من الترجمة في يوتيوب.', 'Check audio tracks and captions on YouTube.']
    : ['اللغة تقديرية من بيانات الفيديو. تحقّقي من الصوت والترجمة في يوتيوب.', 'Language inferred from listing. Check audio and captions on YouTube.'];
  return {
    audioLang: lang, audioLangEvidence: evidence, subtitlesNote: subtitle[ar ? 0 : 1],
    diffNoteAr: [difference?.[0], 'قد تختلف الحصص والزيت. سعرات USDA تخصّ مقادير البطاقة.'].filter(Boolean).join(' '),
    diffNoteEn: [difference?.[1], 'Portions and oil may vary. USDA calories use the card quantities.'].filter(Boolean).join(' ')
  };
}

async function resolve() {
  const curation = option('--curation') ? await read(option('--curation')) : {};
  const output = {}, seen = new Set();
  assert.equal(recipes.length, 60);
  for (const recipe of recipes) {
    const key = recipe.recipeId;
    output[key] = {};
    for (const [lang, field] of [['ar', 'videoAr'], ['en', 'videoEn']]) {
      const candidate = curation[key + lang] ?? recipe[field];
      const id = candidate.id ?? candidate.url?.match(direct)?.[1];
      assert(id && !seen.has(id), key + lang + ' missing or duplicated');
      const seconds = Number(candidate.duration ?? candidate.durationSeconds);
      assert(Number.isInteger(seconds) && seconds >= 60 && seconds <= 1800, key + lang);
      const live = await oembed(id);
      assert.equal(normalize(live.title), normalize(candidate.title), key + lang + ' title changed');
      assert.equal(normalize(live.author), normalize(candidate.author), key + lang + ' channel changed');
      const evidence = candidate.audioLangEvidence ??
        (candidate.langs?.some(l => l.split('-')[0] === lang) ? 'metadata' : 'listing');
      output[key][field] = {
        ...live, mode: 'oembed_verified', verified: true, durationSeconds: seconds,
        durationLabel: Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'),
        ...notes(lang, evidence, key)
      };
      seen.add(id);
      await pause(350);
    }
    console.log(key, seen.size);
  }
  assert.equal(seen.size, 120);
  if (option('--output')) await writeFile(option('--output'), JSON.stringify(output, null, 2) + '\n');
  console.log('Verified', seen.size, 'unique direct YouTube videos');
}

if (args[0] === '--discover') {
  await discover(recipes.find(r => r.recipeId === args[1]), args[2], args.slice(3).join(' '));
} else {
  await resolve();
}
