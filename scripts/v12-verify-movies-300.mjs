#!/usr/bin/env node
/**
 * BloomDay v12 — Slice 2B: Movies, Cartoons & Anime 300 Total Overhaul
 *
 * Verifies and repairs public/data/entertainment-v100.json:
 *   1. Deduplicates broken/duplicate/mashed entries (E160, E240, E256, E297) & fixes E158 kind / E179 / E214 titles.
 *   2. Resolves real English Wikipedia film/anime/documentary pages + Wikidata QIDs (no disambigs or wrong subjects).
 *   3. Cross-checks REAL release year & runtimeMin via Wikipedia wikitext infobox, REST summary, and Wikidata (P577/P580, P2047).
 *   4. Fetches REAL portrait posters (missing, bad aspect ratio, replaced, or changed wikiUrl) from Wikipedia infobox image,
 *      Wikipedia pageimages/images, Wikidata P18/P3383, or keyless iTunes Search API fallback; converts to 300x440 WebP via Pillow.
 *   5. Generates rich spoiler-free bilingual AR/EN summaries (>= 220 chars each) & unique lessons grounded in Wikipedia extracts
 *      via FreeLLMAPI (127.0.0.1:3131) & Groq (openai/gpt-oss-120b, qwen/qwen3.8-27b). ASCII digits 0-9 only! Zero boilerplate!
 *   6. Resolves & oEmbed-verifies official YouTube trailers for all 292 non-book items via YouTube HTML ytInitialData + oEmbed.
 *
 * Usage:
 *   node scripts/v12-verify-movies-300.mjs [--phase=all|wiki|posters|summaries|trailers|verify]
 *
 * Never prints API secrets. Stores resumable cache outside the worktree (or via V12_CACHE_DIR).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DATA_PATH = path.join(ROOT, 'public', 'data', 'entertainment-v100.json');
const POSTERS_DIR = path.join(ROOT, 'public', 'images', 'posters');
const CACHE_DIR = process.env.V12_CACHE_DIR || path.join(process.env.TEMP || ROOT, 'bloomday-v12-movies-cache');
const CACHE_PATH = path.join(CACHE_DIR, 'cache.json');
const TMP_IMG_DIR = path.join(CACHE_DIR, 'tmp-imgs');
const UA = 'BloomDayCatalogVerifier/1.2 (educational-local-build; contact: local)';

fs.mkdirSync(CACHE_DIR, { recursive: true });
fs.mkdirSync(TMP_IMG_DIR, { recursive: true });

const phaseArg = (process.argv.find(a => a.startsWith('--phase=')) || '--phase=all').split('=')[1];
const FORCE_POSTERS = process.argv.includes('--force-posters');
const FORCE_SUMMARIES = process.argv.includes('--force-summaries');
const FORCE_TRAILERS = process.argv.includes('--force-trailers');
const ONLY_IDS = (process.argv.find(a => a.startsWith('--ids=')) || '').replace('--ids=', '').split(',').filter(Boolean);

// Deduplication & broken-title replacements
const REPLACEMENTS = {
  E160: {
    kind: 'anime',
    year: 1986,
    rating: 'PG',
    runtimeMin: 124,
    genre: 'adventure',
    genres: ['adventure', 'anime', 'family'],
    title: { ar: 'قلعة في السماء', en: 'Castle in the Sky' },
    wikiTitle: 'Castle_in_the_Sky',
  },
  E240: {
    kind: 'cartoon',
    year: 2015,
    rating: 'PG',
    runtimeMin: 85,
    genre: 'comedy',
    genres: ['comedy', 'family', 'adventure'],
    title: { ar: 'فيلم شون ذا شيب', en: 'Shaun the Sheep Movie' },
    wikiTitle: 'Shaun_the_Sheep_Movie',
  },
  E256: {
    kind: 'cartoon',
    year: 2020,
    rating: 'PG',
    runtimeMin: 90,
    genre: 'comedy',
    genres: ['comedy', 'family', 'adventure'],
    title: { ar: 'عائلة ويلوبي', en: 'The Willoughbys' },
    wikiTitle: 'The_Willoughbys_(film)',
  },
  E297: {
    kind: 'anime',
    year: 1984,
    rating: 'PG',
    runtimeMin: 117,
    genre: 'adventure',
    genres: ['anime', 'adventure', 'sci-fi'],
    title: { ar: 'ناوسيكا أميرة وادي الرياح', en: 'Nausicaä of the Valley of the Wind' },
    wikiTitle: 'Nausica%C3%A4_of_the_Valley_of_the_Wind_(film)',
  },
};

// Kind / title metadata corrections on real existing items
const METADATA_PATCHES = {
  E158: { kind: 'cartoon' }, // Treasure Planet is Walt Disney Animation Studios, not anime
  E179: { title: { ar: 'كوكبنا', en: 'Our Planet' } },
  E214: { title: { ar: 'كود جيرل', en: 'CodeGirl' } },
};

// Explicit Wikipedia article titles for ambiguous / bare / disambig titles
const WIKI_OVERRIDES = {
  M13: 'Saving_Mr._Banks',
  M17: 'Mrs._Harris_Goes_to_Paris',
  A11: 'Wolf_Children',
  A16: 'Josee,_the_Tiger_and_the_Fish_(2020_film)',
  E101: 'Apollo_13_(film)',
  E102: 'The_Imitation_Game',
  E103: 'The_Theory_of_Everything_(2014_film)',
  E104: 'First_Man_(film)',
  E105: 'The_Right_Stuff_(film)',
  E106: 'The_Man_Who_Knew_Infinity_(film)',
  E107: 'The_Social_Network',
  E108: 'Contact_(1997_American_film)',
  E109: 'Gravity_(2013_film)',
  E110: 'Space_Cowboys',
  E111: 'Cast_Away',
  E112: 'Into_the_Wild_(film)',
  E113: 'Everest_(2015_film)',
  E114: 'Free_Solo',
  E115: 'Chasing_Ice',
  E116: 'The_Dawn_Wall_(film)',
  E117: 'The_Great_Debaters',
  E118: 'The_Flight_of_the_Phoenix_(1965_film)',
  E119: 'The_Last_Starfighter',
  E120: 'The_Iron_Giant',
  E121: 'The_Secret_of_Kells',
  E122: 'Moon_(2009_film)',
  E123: 'Arrival_(film)',
  E125: 'Ultraman:_Rising',
  E126: 'Spellbound_(2024_film)',
  E127: 'Leo_(2023_animated_film)',
  E130: 'Strange_World_(film)',
  E132: 'Over_the_Moon_(2020_film)',
  E135: 'The_Breadwinner_(2017_film)',
  E140: 'Cars_(film)',
  E144: 'Mulan_(1998_film)',
  E146: 'The_Lion_King',
  E147: 'Look_Back_(2024_film)',
  E148: 'Dr._Stone',
  E149: 'A_Place_Further_than_the_Universe',
  E150: 'Keep_Your_Hands_Off_Eizouken!',
  E151: 'Haikyu!!',
  E152: 'Mob_Psycho_100',
  E153: 'Barakamon',
  E154: 'Space_Brothers_(manga)',
  E158: 'Treasure_Planet',
  E159: 'Children_of_the_Sea_(film)',
  E160: 'Castle_in_the_Sky',
  E161: 'Temple_Grandin_(film)',
  E162: 'Lion_(2016_film)',
  E165: 'Pay_It_Forward_(film)',
  E166: 'Moneyball_(film)',
  E168: 'Life_of_Pi_(film)',
  E171: 'Something_the_Lord_Made',
  E172: 'The_Blind_Side_(film)',
  E173: 'A_Million_Miles_Away_(film)',
  E174: 'True_Spirit_(film)',
  E175: 'The_Aeronauts_(film)',
  E176: "The_King's_Speech",
  E177: 'Slumdog_Millionaire',
  E178: 'Hunt_for_the_Wilderpeople',
  E179: 'Our_Planet',
  E180: 'Unknown_(film_series)',
  E181: 'The_Eagle_Huntress',
  E182: 'Maiden_(2018_film)',
  E183: 'Living_on_One_Dollar',
  E184: 'Racing_Extinction',
  E185: 'Eddie_the_Eagle_(film)',
  E186: 'Cool_Runnings',
  E187: 'Secretariat_(film)',
  E188: 'Miracle_(2004_film)',
  E189: 'Remember_the_Titans',
  E190: 'Rudy_(film)',
  E192: 'Science_Fair_(film)',
  E193: 'Good_Night_Oppy',
  E194: 'David_Attenborough:_A_Life_on_Our_Planet',
  E195: "Won't_You_Be_My_Neighbor%3F_(film)",
  E196: 'Jane_(2017_film)',
  E197: 'Alice_in_Wonderland_(2010_film)',
  E198: 'Enola_Holmes_(film)',
  E199: 'Enola_Holmes_2',
  E200: 'National_Treasure_(film)',
  E202: 'Wonka_(film)',
  E203: 'Holes_(film)',
  E204: 'The_Jungle_Book_(2016_film)',
  E205: 'Whale_Rider',
  E206: 'Akeelah_and_the_Bee',
  E207: 'Mia_and_the_White_Lion',
  E208: 'The_Wolf_and_the_Lion_(2021_film)',
  E209: 'Marcel_the_Shell_with_Shoes_On_(2021_film)',
  E210: 'Matilda_(1996_film)',
  E211: 'Bridge_of_Spies_(film)',
  E212: 'Lincoln_(film)',
  E213: 'The_Biggest_Little_Farm',
  E214: 'CodeGirl',
  E215: 'Inventing_Tomorrow',
  E216: 'Catching_the_Sun_(film)',
  E217: 'He_Named_Me_Malala',
  E218: 'Dream_Big:_Engineering_Our_World',
  E219: 'Wish_(film)',
  E220: 'Missing_Link_(2019_film)',
  E221: 'Ralph_Breaks_the_Internet',
  E222: 'Ernest_%26_Celestine',
  E223: 'Ballerina_(2016_film)',
  E224: 'The_Prophet_(2014_film)',
  E225: 'Epic_(2013_film)',
  E226: 'Rise_of_the_Guardians',
  E227: 'Despicable_Me_(film)',
  E229: 'Cloudy_with_a_Chance_of_Meatballs_(film)',
  E230: 'Wallace_%26_Gromit:_The_Curse_of_the_Were-Rabbit',
  E232: 'Spirit:_Stallion_of_the_Cimarron',
  E233: 'Atlantis:_The_Lost_Empire',
  E234: 'Chicken_Run',
  E235: "The_Emperor's_New_Groove",
  E236: 'The_Prince_of_Egypt',
  E237: 'The_Hunchback_of_Notre_Dame_(1996_film)',
  E239: "Ron's_Gone_Wrong",
  E240: 'Shaun_the_Sheep_Movie',
  E241: 'Teenage_Mutant_Ninja_Turtles:_Mutant_Mayhem',
  E242: 'Despicable_Me_4',
  E243: 'The_Garfield_Movie',
  E244: 'Transformers_One',
  E246: 'Lightyear_(film)',
  E247: 'Spirit_Untamed',
  E248: 'Wish_Dragon',
  E249: 'Extinct_(film)',
  E250: 'Luck_(2022_film)',
  E251: 'DC_League_of_Super-Pets',
  E252: "My_Father's_Dragon_(2022_film)",
  E253: 'Ruby_Gillman,_Teenage_Kraken',
  E254: 'Mars_Express_(film)',
  E255: 'Apollo_10_1%E2%81%842:_A_Space_Age_Childhood',
  E256: 'The_Willoughbys_(film)',
  E257: 'Spies_in_Disguise',
  E258: 'Smallfoot',
  E259: 'Early_Man_(film)',
  E260: 'Ferdinand_(film)',
  E261: 'The_Lego_Batman_Movie',
  E262: 'Sing_(2016_American_film)',
  E264: 'Storks_(film)',
  E265: 'The_Peanuts_Movie',
  E266: 'Home_(2015_film)',
  E267: 'The_Lego_Movie',
  E268: 'Mr._Peabody_%26_Sherman',
  E269: 'The_Boxtrolls',
  E270: 'Turbo_(2013_film)',
  E271: 'ParaNorman',
  E272: 'The_Adventures_of_Tintin_(film)',
  E273: 'Arthur_Christmas',
  E274: 'Rio_(2011_film)',
  E275: 'Megamind',
  E276: 'Fantastic_Mr._Fox_(film)',
  E277: '9_(2009_animated_film)',
  E278: 'Bolt_(2008_film)',
  E279: 'The_Tale_of_Despereaux_(film)',
  E280: "Surf's_Up_(film)",
  E281: 'Over_the_Hedge_(film)',
  E282: 'Robots_(2005_film)',
  E283: 'The_Polar_Express_(film)',
  E284: 'Jimmy_Neutron:_Boy_Genius',
  E285: 'Tarzan_(1999_film)',
  E286: "A_Bug's_Life",
  E287: 'The_Remarkable_Life_of_Ibelin',
  E288: 'Robot_Dreams_(film)',
  E289: 'The_Summit_of_the_Gods_(film)',
  E290: 'I_Lost_My_Body',
  E291: 'Mirai_(2018_film)',
  E292: 'The_Girl_Who_Leapt_Through_Time_(2006_film)',
  E293: 'Summer_Wars',
  E294: 'Miss_Hokusai',
  E295: 'Liz_and_the_Blue_Bird',
  E296: "Mary_and_the_Witch's_Flower",
  E297: 'Nausica%C3%A4_of_the_Valley_of_the_Wind_(film)',
  E298: 'Togo_(film)',
  E299: 'The_Space_Between_Us_(film)',
  E300: 'The_Chorus_(2004_film)',
};

// Known anime/TV series where runtimeMin is episode duration (~23-25 min)
const TV_SERIES_IDS = new Set(['A09', 'E148', 'E149', 'E150', 'E151', 'E152', 'E153', 'E154', 'E179', 'E180']);
// Ground-truth overrides for anime TV premiere years & edge-case titles where Wikipedia infobox mixes manga/source years
const VERIFIED_FACTS_PIN = {
  E102: { year: 2014, runtimeMin: 114 }, // The Imitation Game theatrical runtime
  E116: { year: 2017, runtimeMin: 100 }, // The Dawn Wall (2017 doc)
  E148: { year: 2019, runtimeMin: 24 },  // Dr. Stone anime TV premiere
  E151: { year: 2014, runtimeMin: 24 },  // Haikyu!! anime TV premiere
  E152: { year: 2016, runtimeMin: 24 },  // Mob Psycho 100 anime TV premiere
  E153: { year: 2014, runtimeMin: 24 },  // Barakamon anime TV premiere
  E154: { year: 2012, runtimeMin: 24 },  // Space Brothers anime TV premiere
  E195: { year: 2018, runtimeMin: 94 },  // Won't You Be My Neighbor? (2018 doc)
  E208: { year: 2021, runtimeMin: 99 },  // The Wolf and the Lion (2021 film)
  E215: { year: 2018, runtimeMin: 87 },  // Inventing Tomorrow (2018 doc)
  E216: { year: 2015, runtimeMin: 75 },  // Catching the Sun (2015 doc)
  E225: { year: 2013, runtimeMin: 102 }, // Epic (2013 animated film)
  E240: { year: 2015, runtimeMin: 85 },  // Shaun the Sheep Movie (2015 UK theatrical)
  E242: { year: 2024, runtimeMin: 94 },  // Despicable Me 4
  E294: { year: 2015, runtimeMin: 90 },  // Miss Hokusai (2015 film)
};
// Known bad-aspect-ratio/logo/replaced/wrong-subject-risk posters detected by Pillow + wiki audit
const BAD_POSTER_IDS = new Set([
  'E103', 'E108', 'E109', 'E113', 'E116', 'E118', 'E121', 'E148', 'E149', 'E152', 'E160', 'E162',
  'E176', 'E177', 'E179', 'E185', 'E195', 'E202', 'E208', 'E209', 'E212', 'E214', 'E215', 'E216',
  'E225', 'E227', 'E230', 'E234', 'E240', 'E242', 'E255', 'E256', 'E262', 'E273', 'E291', 'E297', 'E300',
]);

const BOILERPLATE_RE = /عمل ملهم|دون أي مبتذلات|رومانسية فارغة|كل رحلة ناضجة تعلّمنا/;
const ARABIC_DIGIT_MAP = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9','۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };
const toAsciiDigits = s => typeof s === 'string' ? s.replace(/[٠-٩۰-۹]/g, ch => ARABIC_DIGIT_MAP[ch] || ch) : s;

function deepAsciiDigits(obj) {
  if (typeof obj === 'string') return toAsciiDigits(obj);
  if (Array.isArray(obj)) return obj.map(deepAsciiDigits);
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[k] = deepAsciiDigits(v);
    return out;
  }
  return obj;
}

function loadCache() {
  try { return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')); }
  catch { return { wiki: {}, trailers: {}, posters: {}, summaries: {} }; }
}
function saveCache(cache) {
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2), 'utf8');
}

async function fetchWithRetry(url, opts = {}, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url, {
        ...opts,
        signal: opts.signal || AbortSignal.timeout(opts.timeoutMs || 15000),
        headers: { 'User-Agent': UA, ...(opts.headers || {}) },
      });
      if (r.status === 429 || r.status >= 500) {
        const wait = Number(r.headers.get('retry-after')) * 1000 || 1200 * (i + 1);
        await sleep(Math.min(wait, 6000));
        continue;
      }
      return r;
    } catch (e) {
      if (i === retries - 1) throw e;
      await sleep(700 * (i + 1));
    }
  }
  throw new Error('fetch retries exhausted: ' + url);
}

async function fetchJson(url, opts = {}) {
  const r = await fetchWithRetry(url, opts);
  if (!r.ok) return { _status: r.status, _ok: false };
  const j = await r.json();
  return { ...j, _status: r.status, _ok: true };
}

async function mapPool(arr, concurrency, fn) {
  const results = new Array(arr.length);
  let idx = 0;
  async function worker() {
    while (idx < arr.length) {
      const i = idx++;
      results[i] = await fn(arr[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, arr.length) }, () => worker()));
  return results;
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function wikiTitleFromUrl(url) {
  if (!url) return '';
  const m = url.match(/\/wiki\/(.+)$/);
  return m ? decodeURIComponent(m[1]).replace(/ /g, '_') : '';
}

function wikiUrlFromTitle(title) {
  return 'https://en.wikipedia.org/wiki/' + encodeURIComponent(String(title).replace(/ /g, '_')).replace(/%2F/g, '/').replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%21/g, '!').replace(/%27/g, "'").replace(/%28/g, '(').replace(/%29/g, ')');
}

function parseInfoboxYear(wikitext, extract = '') {
  // Prefer {{Film date|...|YYYY|...}}
  const relBlock = wikitext.match(/\|\s*(?:released|first_aired|airdate)\s*=\s*([^\n]*(?:\n(?!\s*\|)[^\n]*){0,12})/i);
  if (relBlock) {
    const rb = relBlock[1];
    const fd = rb.match(/\{\{\s*[Ff]ilm\s*date\s*\|([^}]+)\}\}/);
    if (fd) {
      const years = [...fd[1].matchAll(/\b(19[2-9]\d|20[0-2]\d)\b/g)].map(m => Number(m[1])).filter(y => y <= 2026);
      if (years.length) return Math.min(...years);
    }
    const sd = rb.match(/\{\{\s*[Ss]tart\s*date\s*\|(\d{4})/i);
    if (sd) {
      const y = Number(sd[1]);
      if (y >= 1920 && y <= 2026) return y;
    }
    const plain = [...rb.matchAll(/\b(19[2-9]\d|20[0-2]\d)\b/g)].map(m => Number(m[1])).filter(y => y <= 2026);
    if (plain.length) return Math.min(...plain);
  }
  const exMatch = extract.match(/\b(?:is|was)\s+(?:a|an)\s+(19[2-9]\d|20[0-2]\d)\b/i);
  if (exMatch) return Number(exMatch[1]);
  return null;
}

function parseInfoboxRuntime(wikitext, isSeries = false) {
  const rtBlock = wikitext.match(/\|\s*(?:runtime|running_time)\s*=\s*([^\n]*(?:\n(?!\s*\|)[^\n]*){0,8})/i);
  if (!rtBlock) return null;
  const raw = rtBlock[1].replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[\s\S]*?<\/ref>/gi, '').replace(/<ref[^>]*\/>/gi, '');
  // Check hours + minutes first
  const hm = raw.match(/(\d+)\s*(?:hours?|hrs?|h)\s*(?:and\s*)?(\d+)?\s*(?:minutes?|mins?|m)?/i);
  if (hm && Number(hm[1]) >= 1 && Number(hm[1]) <= 6) {
    const mins = Number(hm[1]) * 60 + (hm[2] ? Number(hm[2]) : 0);
    if (mins >= 20 && mins <= 360) return mins;
  }
  // Check plain minutes
  const minMatches = [...raw.matchAll(/(\d{2,3})\s*(?:minutes?|mins?|min\.?|&nbsp;min)/gi)].map(m => Number(m[1]));
  if (minMatches.length) {
    // For theatrical films ignore tiny extras/shorts unless whole film is short
    const valid = minMatches.filter(n => n >= (isSeries ? 15 : 40) && n <= 360);
    if (valid.length) return valid[0];
  }
  const bare = raw.match(/^\s*(\d{2,3})\b/);
  if (bare) {
    const n = Number(bare[1]);
    if (n >= (isSeries ? 15 : 40) && n <= 360) return n;
  }
  return null;
}

function parseInfoboxImage(wikitext) {
  const m = wikitext.match(/\|\s*image\s*=\s*([^\n|]+)/i);
  if (!m) return null;
  let val = m[1].replace(/<!--[\s\S]*?-->/g, '').trim();
  val = val.replace(/^\[\[(?:File|Image):/i, '').replace(/\|.*$/, '').replace(/\]\]$/, '').trim();
  val = val.replace(/^(?:File|Image):/i, '').trim();
  if (!val || /\.(svg|ogg|ogv|webm|gif)$/i.test(val) || /\{\{/.test(val)) return null;
  return val;
}

function parseWikidataYear(claims) {
  if (!claims) return null;
  const props = ['P577', 'P580'];
  for (const p of props) {
    const arr = claims[p];
    if (!Array.isArray(arr) || !arr.length) continue;
    const years = [];
    for (const c of arr) {
      const t = c?.mainsnak?.datavalue?.value?.time;
      const m = t && t.match(/\+(\d{4})-/);
      if (m) {
        const y = Number(m[1]);
        if (y >= 1920 && y <= 2026) years.push(y);
      }
    }
    if (years.length) return Math.min(...years);
  }
  return null;
}

function parseWikidataRuntime(claims) {
  const arr = claims?.P2047;
  if (!Array.isArray(arr) || !arr.length) return null;
  for (const c of arr) {
    const v = c?.mainsnak?.datavalue?.value;
    if (!v || v.amount == null) continue;
    const num = Math.abs(parseFloat(v.amount));
    const unit = String(v.unit || '');
    let mins = null;
    if (unit.endsWith('Q7727')) mins = num; // minute
    else if (unit.endsWith('Q25235')) mins = num * 60; // hour
    else if (unit.endsWith('Q11574')) mins = num / 60; // second
    else if (num >= 20 && num <= 360) mins = num;
    if (mins && mins >= 18 && mins <= 360) return Math.round(mins);
  }
  return null;
}

function parseWikidataPoster(claims) {
  for (const p of ['P3383', 'P18']) {
    const arr = claims?.[p];
    if (Array.isArray(arr) && arr.length) {
      const v = arr[0]?.mainsnak?.datavalue?.value;
      if (typeof v === 'string' && !/\.(svg|gif|pdf)$/i.test(v)) return v;
    }
  }
  return null;
}

function isFilmPage(pageTitle, extract, categories = []) {
  const txt = `${pageTitle} ${extract}`.toLowerCase();
  const cats = categories.join(' ').toLowerCase();
  if (extract.toLowerCase().includes('may refer to:')) return false;
  if (/\b(film|animated|documentary|anime|manga|television series|tv series|docuseries|motion picture|directed by|written by|produced by)\b/.test(txt)) return true;
  if (/\b(films|anime|television series|documentaries)\b/.test(cats)) return true;
  return false;
}

async function fetchWikiPageBundle(titleOrEncoded) {
  const decoded = decodeURIComponent(titleOrEncoded).replace(/_/g, ' ');
  const apiUrl = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query',
    titles: decoded,
    redirects: '1',
    prop: 'revisions|pageprops|pageimages|categories',
    rvprop: 'content',
    rvslots: 'main',
    rvsection: '0',
    piprop: 'original|thumbnail',
    pithumbsize: '500',
    cllimit: '20',
    format: 'json',
    formatversion: '2',
  });
  const q = await fetchJson(apiUrl);
  const page = q?.query?.pages?.[0];
  if (!page || page.missing) return null;

  const wikitext = page.revisions?.[0]?.slots?.main?.content || '';
  const qid = page.pageprops?.wikibase_item || null;
  const categories = (page.categories || []).map(c => c.title || '');
  const restUrl = 'https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(page.title.replace(/ /g, '_'));
  const rest = await fetchJson(restUrl);
  const extract = rest?._ok ? (rest.extract || '') : '';
  const pageimage = page.thumbnail?.source || page.original?.source || (rest?._ok ? rest.thumbnail?.source : null) || null;
  const infoboxImg = parseInfoboxImage(wikitext);

  let wdYear = null, wdRuntime = null, wdPoster = null;
  if (qid) {
    const wd = await fetchJson('https://www.wikidata.org/w/api.php?' + new URLSearchParams({
      action: 'wbgetentities', ids: qid, props: 'claims', format: 'json',
    }));
    const claims = wd?.entities?.[qid]?.claims;
    wdYear = parseWikidataYear(claims);
    wdRuntime = parseWikidataRuntime(claims);
    wdPoster = parseWikidataPoster(claims);
  }

  return {
    title: page.title,
    wikiUrl: wikiUrlFromTitle(page.title),
    qid,
    extract,
    description: rest?.description || '',
    categories,
    isFilm: isFilmPage(page.title, extract, categories),
    infoboxYear: parseInfoboxYear(wikitext, extract),
    infoboxRuntime: parseInfoboxRuntime(wikitext, /\b(series|anime|manga|television|docuseries)\b/i.test(`${extract} ${categories.join(' ')}`)),
    wdYear,
    wdRuntime,
    infoboxImg,
    pageimage,
    wdPoster,
    isTVSeries: /\b(television series|docuseries|anime television|manga series)\b/i.test(`${rest?.description || ''} ${extract.slice(0, 260)}`),
  };
}

async function batchWikiRevisions(titles) {
  // Batch up to 20 titles per MediaWiki API call; returns Map<requestedLower, pageObj>
  const out = new Map();
  for (let i = 0; i < titles.length; i += 20) {
    const chunk = titles.slice(i, i + 20);
    const apiUrl = 'https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
      action: 'query',
      titles: chunk.join('|'),
      redirects: '1',
      prop: 'revisions|pageprops|pageimages',
      rvprop: 'content',
      rvslots: 'main',
      rvsection: '0',
      piprop: 'thumbnail',
      pithumbsize: '500',
      pilimit: '50',
      format: 'json',
      formatversion: '2',
    });
    try {
      const q = await fetchJson(apiUrl, { timeoutMs: 25000 });
      const normMap = new Map();
      for (const n of q?.query?.normalized || []) normMap.set(n.from, n.to);
      const redirMap = new Map();
      for (const r of q?.query?.redirects || []) redirMap.set(r.from, r.to);
      const pageMap = new Map();
      for (const p of q?.query?.pages || []) {
        if (!p.missing) pageMap.set(p.title, p);
      }
      for (const req of chunk) {
        let t = normMap.get(req) || req;
        // follow redirect chain
        for (let k = 0; k < 5 && redirMap.has(t); k++) t = redirMap.get(t);
        const p = pageMap.get(t);
        if (p) out.set(req.toLowerCase(), p);
      }
      console.log(`  [WikiBatch] ${Math.min(i + 20, titles.length)}/${titles.length} queried (${out.size} resolved)`);
    } catch (e) {
      console.log(`  [WikiBatch ERR] chunk ${i}: ${e.message}`);
    }
    await sleep(150);
  }
  return out;
}

async function batchWikidataClaims(qids) {
  const uniq = [...new Set(qids.filter(Boolean))];
  const out = new Map();
  for (let i = 0; i < uniq.length; i += 45) {
    const chunk = uniq.slice(i, i + 45);
    try {
      const wd = await fetchJson('https://www.wikidata.org/w/api.php?' + new URLSearchParams({
        action: 'wbgetentities', ids: chunk.join('|'), props: 'claims', format: 'json',
      }), { timeoutMs: 25000 });
      for (const [id, ent] of Object.entries(wd?.entities || {})) {
        if (ent?.claims) out.set(id, ent.claims);
      }
      console.log(`  [WikidataBatch] ${Math.min(i + 45, uniq.length)}/${uniq.length} fetched`);
    } catch (e) {
      console.log(`  [WikidataBatch ERR] chunk ${i}: ${e.message}`);
    }
    await sleep(150);
  }
  return out;
}

async function resolveMissingWikiItem(item) {
  const base = item.title.en;
  const sq = await fetchJson('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', list: 'search', srsearch: `${base} film OR documentary OR anime`, srlimit: '5', format: 'json',
  }), { timeoutMs: 12000 });
  for (const hit of sq?.query?.search || []) {
    try {
      const b = await fetchWikiPageBundle(hit.title);
      if (b && b.isFilm) return b;
    } catch {}
  }
  return null;
}

async function fetchImageFileUrl(filename) {
  const clean = filename.replace(/^(?:File|Image):/i, '').trim();
  const res = await fetchJson('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query',
    titles: 'File:' + clean,
    prop: 'imageinfo',
    iiprop: 'url|size|mime',
    iiurlwidth: '500',
    format: 'json',
    formatversion: '2',
  }));
  const ii = res?.query?.pages?.[0]?.imageinfo?.[0];
  if (!ii) return null;
  if (!/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) return null;
  return { url: ii.thumburl || ii.url, origUrl: ii.url, width: ii.width, height: ii.height, mime: ii.mime };
}

async function fetchCommonsFallback(filename) {
  const clean = filename.replace(/^(?:File|Image):/i, '').trim();
  const res = await fetchJson('https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query',
    titles: 'File:' + clean,
    prop: 'imageinfo',
    iiprop: 'url|size|mime',
    iiurlwidth: '500',
    format: 'json',
    formatversion: '2',
  }));
  const ii = res?.query?.pages?.[0]?.imageinfo?.[0];
  if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) return null;
  return { url: ii.thumburl || ii.url, origUrl: ii.url, width: ii.width, height: ii.height, mime: ii.mime };
}

async function findWikiPageImagesPoster(pageTitle) {
  const res = await fetchJson('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
    action: 'query',
    titles: pageTitle,
    prop: 'images',
    imlimit: '30',
    format: 'json',
    formatversion: '2',
  }));
  const imgs = (res?.query?.pages?.[0]?.images || []).map(x => x.title)
    .filter(t => /\.(jpe?g|png|webp)$/i.test(t) && !/(logo|icon|commons|flag|star|disambig|edit|wikinews|signature|map)/i.test(t));
  // Prioritize poster / theatrical / cover / key visual
  imgs.sort((a, b) => {
    const sc = s => (/(poster|theatrical|key.?visual|cover|dvd|blu.?ray|promo)/i.test(s) ? 10 : 0);
    return sc(b) - sc(a);
  });
  for (const title of imgs.slice(0, 6)) {
    const info = await fetchImageFileUrl(title);
    if (!info) continue;
    const r = info.height / info.width;
    if (info.width >= 180 && r >= 1.1 && r <= 1.9) return { ...info, source: 'wikipedia-images' };
  }
  return null;
}

async function findItunesPoster(titleEn, year) {
  const q = encodeURIComponent(titleEn);
  const res = await fetchJson(`https://itunes.apple.com/search?term=${q}&media=movie&entity=movie&limit=8&country=US`);
  const results = res?.results || [];
  const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const target = norm(titleEn);
  let best = null, bestScore = -1;
  for (const r of results) {
    const tn = norm(r.trackName || r.collectionName);
    const ry = r.releaseDate ? Number(r.releaseDate.slice(0, 4)) : 0;
    let sc = 0;
    if (tn === target) sc += 100;
    else if (tn.includes(target) || target.includes(tn)) sc += 50;
    else continue;
    if (year && ry) {
      const diff = Math.abs(ry - year);
      if (diff === 0) sc += 40;
      else if (diff <= 1) sc += 25;
      else if (diff <= 2) sc += 5;
      else sc -= 30;
    }
    if (r.artworkUrl100 && sc > bestScore) {
      bestScore = sc;
      best = r;
    }
  }
  if (!best || bestScore < 40) return null;
  const hi = best.artworkUrl100.replace(/100x100bb/i, '600x900bb');
  return { url: hi, origUrl: hi, width: 600, height: 900, mime: 'image/jpeg', source: 'itunes-poster' };
}

async function batchImageFileUrls(filenames) {
  const cleanList = [...new Set(filenames.filter(Boolean).map(f => f.replace(/^(?:File|Image):/i, '').trim()))];
  const out = new Map();
  for (let i = 0; i < cleanList.length; i += 25) {
    const chunk = cleanList.slice(i, i + 25);
    try {
      const res = await fetchJson('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({
        action: 'query',
        titles: chunk.map(f => 'File:' + f).join('|'),
        prop: 'imageinfo',
        iiprop: 'url|size|mime',
        iiurlwidth: '500',
        format: 'json',
        formatversion: '2',
      }), { timeoutMs: 20000 });
      const norm = new Map((res?.query?.normalized || []).map(n => [n.to, n.from]));
      for (const p of res?.query?.pages || []) {
        const ii = p.imageinfo?.[0];
        if (!ii || !/^image\/(jpeg|png|webp)$/i.test(ii.mime || '')) continue;
        const entry = { url: ii.thumburl || ii.url, origUrl: ii.url, width: ii.width, height: ii.height, mime: ii.mime };
        const rawKey = (norm.get(p.title) || p.title).replace(/^File:/i, '').toLowerCase();
        out.set(rawKey, entry);
        out.set(p.title.replace(/^File:/i, '').toLowerCase(), entry);
      }
    } catch {}
    await sleep(150);
  }
  return out;
}

async function findPosterCandidate(item, wiki, batchImgMap = null) {
  // 1) Batched Wikipedia infobox image (exact theatrical poster, zero extra HTTP!)
  if (wiki?.infoboxImg && batchImgMap) {
    const k = wiki.infoboxImg.replace(/^(?:File|Image):/i, '').trim().replace(/_/g, ' ').toLowerCase();
    const info = batchImgMap.get(k) || batchImgMap.get(wiki.infoboxImg.replace(/^(?:File|Image):/i, '').trim().toLowerCase());
    if (info && info.width >= 180) {
      const r = info.height / info.width;
      if (r >= 1.05 && r <= 1.95) return { ...info, source: 'wikipedia-infobox' };
    }
  }
  // 2) iTunes official theatrical poster (fast, keyless, 600x900 high-res, zero wiki 429!)
  try {
    const it = await findItunesPoster(item.title.en, item.year);
    if (it) return it;
  } catch {}
  // 3) Single Wikipedia infobox lookup / Commons fallback
  const tried = new Set();
  const check = async (name, source) => {
    if (!name || tried.has(name)) return null;
    tried.add(name);
    try {
      const info = (await fetchImageFileUrl(name)) || (await fetchCommonsFallback(name));
      if (!info) return null;
      const r = info.height / info.width;
      if (info.width >= 180 && r >= 1.05 && r <= 1.95) return { ...info, source };
    } catch {}
    return null;
  };
  if (wiki?.infoboxImg) {
    const hit = await check(wiki.infoboxImg, 'wikipedia-infobox');
    if (hit) return hit;
  }
  if (wiki?.wdPoster) {
    const hit = await check(wiki.wdPoster, 'wikidata-poster');
    if (hit) return hit;
  }
  if (wiki?.title) {
    try {
      const hit = await findWikiPageImagesPoster(wiki.title);
      if (hit) return hit;
    } catch {}
  }
  if (wiki?.pageimage && !/\.svg/i.test(wiki.pageimage)) {
    return { url: wiki.pageimage, origUrl: wiki.pageimage, source: 'wikipedia-pageimage' };
  }
  return null;
}

function convertImagesBatchPython(jobs) {
  if (!jobs.length) return {};
  const py = `
import json, sys, os
from PIL import Image, ImageOps
jobs = json.loads(sys.stdin.read())
out = {}
for j in jobs:
    src, dst = j['src'], j['dst']
    try:
        im = Image.open(src)
        im = ImageOps.exif_transpose(im).convert('RGB')
        w, h = im.size
        if w < 120 or h < 120:
            out[j['id']] = {'ok': False, 'err': f'too small {w}x{h}'}
            continue
        ratio = h / w
        if ratio < 0.95 and not j.get('allowLandscape'):
            out[j['id']] = {'ok': False, 'err': f'landscape {w}x{h} r={ratio:.2f}'}
            continue
        fitted = ImageOps.fit(im, (300, 440), method=Image.Resampling.LANCZOS, centering=(0.5, 0.35))
        fitted.save(dst, format='WEBP', quality=78, method=6)
        sz = os.path.getsize(dst)
        if sz < 3072:
            fitted.save(dst, format='WEBP', quality=92, method=6)
            sz = os.path.getsize(dst)
        out[j['id']] = {'ok': sz >= 3072, 'size': sz, 'srcW': w, 'srcH': h, 'width': 300, 'height': 440}
    except Exception as e:
        out[j['id']] = {'ok': False, 'err': str(e)}
print(json.dumps(out))
`;
  const stdout = execFileSync('python', ['-c', py], { input: JSON.stringify(jobs), encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
  return JSON.parse(stdout.trim());
}

function inspectAllPostersPython(items) {
  const payload = items.map(x => ({ id: x.id, path: path.join(ROOT, 'public', x.poster || `images/posters/${x.id}.webp`) }));
  const py = `
import json, sys, os
from PIL import Image
items = json.loads(sys.stdin.read())
out = {}
for it in items:
    p = it['path']
    if not os.path.exists(p):
        out[it['id']] = {'ok': False, 'reason': 'missing'}
        continue
    sz = os.path.getsize(p)
    try:
        im = Image.open(p)
        w, h = im.size
        r = h / w if w else 0
        ok = (im.format == 'WEBP' and sz >= 3072 and w >= 180 and 1.05 <= r <= 2.2)
        out[it['id']] = {'ok': ok, 'format': im.format, 'width': w, 'height': h, 'size': sz, 'ratio': round(r, 2)}
    except Exception as e:
        out[it['id']] = {'ok': False, 'reason': str(e)}
print(json.dumps(out))
`;
  return JSON.parse(execFileSync('python', ['-c', py], { input: JSON.stringify(payload), encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }).trim());
}

// LLM summary generation
function cleanJsonText(txt) {
  let s = String(txt || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const a = s.indexOf('[');
  const o = s.indexOf('{');
  let start = -1, end = -1;
  if (a !== -1 && (o === -1 || a < o)) {
    start = a; end = s.lastIndexOf(']');
  } else if (o !== -1) {
    start = o; end = s.lastIndexOf('}');
  }
  if (start !== -1 && end > start) s = s.slice(start, end + 1);
  return s;
}

async function callLLM(messages, providerIndex = 0) {
  const groqKey = process.env.GROQ_API_KEY;
  const freeKey = process.env.FREELLMAPI_UNIFIED_KEY;
  const routes = [];
  if (groqKey) routes.push({ name: 'groq-qwen', url: 'https://api.groq.com/openai/v1/chat/completions', key: groqKey, model: 'qwen/qwen3.8-27b', extra: { reasoning_format: 'hidden' } });
  if (groqKey) routes.push({ name: 'groq-oss120b', url: 'https://api.groq.com/openai/v1/chat/completions', key: groqKey, model: 'openai/gpt-oss-120b', extra: { reasoning_effort: 'low' } });
  if (groqKey) routes.push({ name: 'groq-oss20b', url: 'https://api.groq.com/openai/v1/chat/completions', key: groqKey, model: 'openai/gpt-oss-20b', extra: { reasoning_effort: 'low' } });
  if (freeKey) routes.push({ name: 'freellm-qwen', url: 'http://127.0.0.1:3131/v1/chat/completions', key: freeKey, model: 'qwen-3.8-27b', extra: {} });
  if (!routes.length) throw new Error('No LLM API keys configured in env (load FREELLMAPI_UNIFIED_KEY / GROQ_API_KEY via use-vault-secret.ps1).');

  let lastErr = null;
  for (let attempt = 0; attempt < routes.length * 3; attempt++) {
    const r = routes[(providerIndex + attempt) % routes.length];
    try {
      const resp = await fetch(r.url, {
        method: 'POST',
        signal: AbortSignal.timeout(45000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${r.key}` },
        body: JSON.stringify({
          model: r.model,
          messages,
          temperature: 0.4,
          max_tokens: 3400,
          ...r.extra,
        }),
      });
      if (resp.status === 429) {
        const body = await resp.text().catch(() => '');
        const m = body.match(/try again in ([0-9.]+)\s*(ms|s)/i);
        const waitMs = m ? (m[2].toLowerCase() === 'ms' ? Number(m[1]) : Number(m[1]) * 1000) + 400 : 3500;
        lastErr = new Error(`${r.name} 429 (${body.slice(0, 120)})`);
        await sleep(Math.min(Math.max(waitMs, 1000), 10000));
        continue;
      }
      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        lastErr = new Error(`${r.name} HTTP ${resp.status}: ${body.slice(0, 120)}`);
        await sleep(800);
        continue;
      }
      const data = await resp.json();
      const content = data?.choices?.[0]?.message?.content;
      if (content && content.trim()) {
        // verify it actually contains a JSON array before returning!
        try {
          const parsed = JSON.parse(cleanJsonText(content));
          if (Array.isArray(parsed) && parsed.length) return { content, route: r.name, parsed };
        } catch (je) {
          lastErr = new Error(`${r.name} bad JSON: ${je.message}`);
          continue;
        }
      }
      lastErr = new Error(`${r.name} empty/non-array content`);
    } catch (e) {
      lastErr = new Error(`${r.name}: ${e.message}`);
      await sleep(700);
    }
  }
  throw lastErr || new Error('All LLM routes failed');
}

function isGoodSummary(item) {
  const ar = (item.summary?.ar || '').trim();
  const en = (item.summary?.en || '').trim();
  if (ar.length < 220 || en.length < 220) return false;
  if (BOILERPLATE_RE.test(ar) || BOILERPLATE_RE.test(en)) return false;
  if (/[٠-٩۰-۹]/.test(ar) || /[٠-٩۰-۹]/.test(en)) return false;
  return true;
}

async function generateSummaryBatch(batch, wikiMap, providerIndex) {
  const input = batch.map(item => ({
    id: item.id,
    title_en: item.title.en,
    title_ar: item.title.ar,
    kind: item.kind,
    year: item.year,
    runtimeMin: item.runtimeMin,
    wikipedia_facts: (wikiMap[item.id]?.extract || '').slice(0, 500),
  }));
  const sys = `You are a bilingual Arabic/English film & animation editor writing inspiring, spoiler-free, factual catalog descriptions for BloomDay.
STRICT RULES:
- Return ONLY a valid JSON array of objects, one per input id, with exact keys: id, summary_ar, summary_en, lesson_ar, lesson_en.
- Ground EVERY factual detail strictly in wikipedia_facts and the provided year/runtime. Never invent cast, plot twists, or years.
- summary_ar: 3 to 4 fluent modern Arabic sentences, 270 to 430 characters, vivid, warm, respectful, family-friendly, spoiler-free. NO boilerplate phrases like "عمل ملهم" or "دون أي مبتذلات" or "رومانسية فارغة".
- summary_en: 3 to 4 engaging natural, grammatically crisp English sentences, 270 to 430 characters, vivid, warm, respectful, family-friendly, spoiler-free. Focus on courage, curiosity, science, teamwork, or heart.
- lesson_ar & lesson_en: 1 unique meaningful takeaway sentence (45-120 chars), specific to THIS story (no generic filler!).
- Use Western ASCII digits 0123456789 ONLY everywhere (NEVER Arabic-Indic digits ١٢٣).
- Do NOT include markdown fences or commentary outside the JSON array.`;

  const { route, parsed } = await callLLM([
    { role: 'system', content: sys },
    { role: 'user', content: JSON.stringify(input) },
  ], providerIndex);

  if (!Array.isArray(parsed)) throw new Error(`Expected JSON array from ${route}`);
  return { parsed, route };
}

// YouTube trailer search & oEmbed verification
const TRAILER_BAD_RE = /\b(reaction|review|explained|ending|full\s+movie|full\s+episode|soundtrack|ost|score|music\s+video|official\s+song|lyrics|parody|spoof|mashup|fan\s*made|fan\s*trailer|concept\s+trailer|honest\s+trailer|pitch\s+meeting|interview|behind\s+the\s+scenes|making\s+of|bloopers|recap|essay|amv|edit|tiktok|#shorts?|gameplay|walkthrough|clips?\s+compilation|scene\s+pack|how\s+it\s+should\s+have\s+ended|cast|red\s+carpet|premiere|award\s+speech|q\s*&\s*a)\b/i;
const TRAILER_GOOD_RE = /\b(official\s+trailer|theatrical\s+trailer|trailer|teaser|official\s+preview|official\s+pv|pv|promo|first\s+look)\b/i;
const OFFICIAL_CHANNEL_RE = /(pixar|disney|dreamworks|a24|netflix|warner\s*bros|sony\s*pictures|universal|focus\s*features|searchlight|rotten\s*tomatoes|movieclips|gkids|studio\s*ghibli|crunchyroll|aniplex|toho|paramount|apple\s*tv|prime\s*video|amazon|mgm|lionsgate|national\s*geographic|imax|hbo|ifc|neon|bouncer|mubi|aardman|illumination|cartoon\s*saloon|laika|fox|20th\s*century|miramax|magnolia|shout|funimation|viz|pbs|bbc|discovery|youtube\s*movies|fandango)/i;

const STOP_WORDS = new Set(['the','a','an','of','and','in','on','to','for','with','at','by','from','or','is','it','as','vs','part']);
function titleTokens(s) {
  return (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !STOP_WORDS.has(w) && (w.length >= 2 || /^\d+$/.test(w)));
}

function parseDurSec(txt) {
  if (!txt || typeof txt !== 'string') return 0;
  const parts = txt.split(':').map(Number);
  if (parts.some(n => !Number.isFinite(n))) return 0;
  return parts.reduce((acc, v) => acc * 60 + v, 0);
}

function extractYtCandidates(html) {
  const m = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});<\/script>/);
  if (!m) return [];
  let data;
  try { data = JSON.parse(m[1]); } catch { return []; }
  const out = [];
  const seen = new Set();
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (node.videoRenderer && node.videoRenderer.videoId) {
      const v = node.videoRenderer;
      const id = v.videoId;
      if (!seen.has(id)) {
        seen.add(id);
        const title = (v.title?.runs || []).map(r => r.text).join('').trim() || v.title?.simpleText || '';
        const author = (v.ownerText?.runs || []).map(r => r.text).join('').trim() || '';
        const durLabel = v.lengthText?.simpleText || '';
        out.push({ id, title, author, durationLabel: durLabel, durationSeconds: parseDurSec(durLabel) });
      }
      return;
    }
    if (Array.isArray(node)) for (const x of node) walk(x);
    else for (const v of Object.values(node)) walk(v);
  };
  walk(data);
  return out;
}

function scoreTrailerCandidate(cand, item) {
  const t = (cand.title || '').toLowerCase();
  if (!t || !TRAILER_GOOD_RE.test(t) || TRAILER_BAD_RE.test(t)) return -999;
  const dur = cand.durationSeconds;
  if (dur > 0 && (dur < 25 || dur > 360)) return -500;

  const targetToks = titleTokens(item.title.en);
  const candToks = new Set(titleTokens(cand.title));
  if (!targetToks.length) return -999;
  let hits = 0;
  for (const w of targetToks) {
    if (candToks.has(w) || t.includes(w)) hits++;
  }
  const ratio = hits / targetToks.length;
  if (targetToks.length === 1 ? ratio < 1 : ratio < 0.65) return -400;

  let sc = ratio * 100;
  if (/\bofficial\s+(?:theatrical\s+|us\s+|uk\s+)?trailer\b/i.test(t)) sc += 35;
  else if (/\btheatrical\s+trailer\b/i.test(t)) sc += 25;
  else if (/\btrailer\b/i.test(t)) sc += 15;
  if (OFFICIAL_CHANNEL_RE.test(cand.author || '')) sc += 30;
  if (dur >= 55 && dur <= 220) sc += 20;

  // Penalize remake year mismatches (e.g. searching 1994 Lion King and getting 2019 trailer)
  const yearsInTitle = [...t.matchAll(/\b(19[5-9]\d|20[0-2]\d)\b/g)].map(m => Number(m[1]));
  if (yearsInTitle.length && item.year) {
    if (yearsInTitle.includes(item.year) || yearsInTitle.includes(item.year + 1) || yearsInTitle.includes(item.year - 1)) sc += 30;
    else sc -= 45;
  }
  // Penal sequel mismatch if target has no sequel number/digit and candidate says 2/3/4/5/part 2
  const targetNorm = item.title.en.toLowerCase();
  for (const seq of ['2', '3', '4', '5']) {
    if (!targetNorm.includes(seq) && new RegExp(`\\b${seq}\\b`).test(t.replace(/\b(19|20)\d{2}\b/g, '').replace(/trailer\s*#?\s*\d+/gi, ''))) {
      // ignore e.g. "HD 2" or date
      if (new RegExp(`${targetToks[targetToks.length - 1]}\\s+${seq}\\b`).test(t)) sc -= 60;
    }
  }
  return sc;
}

async function verifyYoutubeOembed(videoId, item) {
  const url = `https://www.youtube.com/watch?v=${videoId}`;
  const oe = await fetchJson(`https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`);
  if (!oe._ok || oe.type !== 'video' || !oe.title) return null;
  if (TRAILER_BAD_RE.test(oe.title)) return null;
  // Require reasonable title match for new matches
  const targetToks = titleTokens(item.title.en);
  const tLow = oe.title.toLowerCase();
  const hits = targetToks.filter(w => tLow.includes(w)).length;
  if (targetToks.length && hits / targetToks.length < 0.5) return null;
  return {
    url,
    title: toAsciiDigits(String(oe.title).trim().slice(0, 140)),
    author: toAsciiDigits(String(oe.author_name || '').trim().slice(0, 80)),
  };
}

async function findTrailerForItem(item, cache) {
  if (item.kind === 'book') return null;

  // Re-verify existing trailer first unless forced
  if (!FORCE_TRAILERS && item.trailer?.verified && item.trailer?.url?.includes('watch?v=')) {
    const vid = item.trailer.url.match(/v=([A-Za-z0-9_-]{11})/)?.[1];
    if (vid) {
      const cacheKey = `${item.id}:${vid}`;
      if (cache.trailers[cacheKey]?.verified) return cache.trailers[cacheKey];
      const oe = await verifyYoutubeOembed(vid, item);
      if (oe) {
        const res = {
          url: oe.url,
          title: oe.title,
          author: oe.author || item.trailer.author || '',
          durationLabel: item.trailer.durationLabel || '',
          durationSeconds: item.trailer.durationSeconds || 0,
          verified: true,
          mode: 'oembed_verified',
          verifiedAt: new Date().toISOString(),
        };
        cache.trailers[cacheKey] = res;
        return res;
      }
    }
  }

  const queries = [
    `${item.title.en} ${item.year || ''} official trailer`.trim(),
    `${item.title.en} ${item.kind === 'anime' ? 'anime ' : ''}trailer ${item.year || ''}`.trim(),
    `${item.title.en} official trailer`,
  ];
  for (const q of queries) {
    try {
      const r = await fetchWithRetry(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, {
        headers: { 'Accept-Language': 'en-US,en;q=0.9' },
        timeoutMs: 12000,
      });
      if (!r.ok) continue;
      const html = await r.text();
      const cands = extractYtCandidates(html)
        .map(c => ({ ...c, _score: scoreTrailerCandidate(c, item) }))
        .filter(c => c._score >= 80)
        .sort((a, b) => b._score - a._score);

      for (const c of cands.slice(0, 4)) {
        const oe = await verifyYoutubeOembed(c.id, item);
        if (oe) {
          const res = {
            url: oe.url,
            title: oe.title,
            author: oe.author || c.author || '',
            durationLabel: c.durationLabel || '',
            durationSeconds: c.durationSeconds || 0,
            verified: true,
            mode: 'oembed_verified',
            verifiedAt: new Date().toISOString(),
          };
          cache.trailers[`${item.id}:${c.id}`] = res;
          return res;
        }
      }
    } catch {}
    await sleep(250);
  }
  return { verified: false, mode: 'unavailable', reason: 'no_matching_oembed_trailer' };
}

async function main() {
  const data = JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'));
  const cache = loadCache();
  const items = data.items;
  const runAll = phaseArg === 'all';
  const changedWikiIds = new Set();
  const replacedIds = new Set();
  const yearChanges = [];
  const runtimeChanges = [];

  // Phase 0: Deduplicate & patch metadata + normalize digits
  for (const item of items) {
    if (REPLACEMENTS[item.id] && item.title?.en !== REPLACEMENTS[item.id].title.en) {
      const rep = REPLACEMENTS[item.id];
      console.log(`[REPLACE] ${item.id}: "${item.title.en}" -> "${rep.title.en}"`);
      item.kind = rep.kind;
      item.year = rep.year;
      item.rating = rep.rating;
      item.runtimeMin = rep.runtimeMin;
      item.genre = rep.genre;
      item.genres = rep.genres;
      item.title = rep.title;
      item.summary = { ar: '', en: '' };
      item.lesson = { ar: '', en: '' };
      item.wikiUrl = wikiUrlFromTitle(rep.wikiTitle);
      item.posterAvailable = false;
      item.trailer = undefined;
      delete cache.wiki[item.id];
      delete cache.summaries[item.id];
      replacedIds.add(item.id);
      changedWikiIds.add(item.id);
    }
    if (METADATA_PATCHES[item.id]) {
      const p = METADATA_PATCHES[item.id];
      if (p.kind) item.kind = p.kind;
      if (p.title) {
        if (item.title.en !== p.title.en) replacedIds.add(item.id);
        item.title = p.title;
      }
    }
  }

  const targetFilter = item => !ONLY_IDS.length || ONLY_IDS.includes(item.id);

  // Phase 1: Batched Wikipedia + Wikidata verification (Year, Runtime, canonical wikiUrl)
  if (runAll || phaseArg === 'wiki') {
    console.log('\n=== PHASE 1: Batched Wikipedia & Wikidata verification ===');
    const wikiTargets = items.filter(x => x.kind !== 'book' && targetFilter(x));
    const needFetch = wikiTargets.filter(it => ONLY_IDS.length || !(cache.wiki[it.id]?.title && cache.wiki[it.id]?.extract));
    if (needFetch.length) {
      const reqByItem = new Map();
      const allTitles = [];
      for (const it of needFetch) {
        const raw = WIKI_OVERRIDES[it.id] || wikiTitleFromUrl(it.wikiUrl) || it.title.en;
        const t = decodeURIComponent(raw).replace(/_/g, ' ');
        reqByItem.set(it.id, t);
        allTitles.push(t);
      }
      const pageMap = await batchWikiRevisions(allTitles);
      // Fetch REST summaries concurrently (fast ~70ms each!)
      const bundles = [];
      const missed = [];
      let sumDone = 0;
      await mapPool(needFetch, 6, async it => {
        const reqT = reqByItem.get(it.id);
        const page = pageMap.get(reqT.toLowerCase());
        if (!page) {
          missed.push(it);
          return;
        }
        const wikitext = page.revisions?.[0]?.slots?.main?.content || '';
        const qid = page.pageprops?.wikibase_item || null;
        let extract = '', description = '', restThumb = null;
        try {
          const rest = await fetchJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(page.title.replace(/ /g, '_')), { timeoutMs: 10000 });
          if (rest._ok) {
            extract = rest.extract || '';
            description = rest.description || '';
            restThumb = rest.thumbnail?.source || null;
          }
        } catch {}
        const isFilm = isFilmPage(page.title, extract, []);
        const rec = {
          id: it.id,
          title: page.title,
          wikiUrl: wikiUrlFromTitle(page.title),
          qid,
          extract,
          description,
          isFilm,
          infoboxYear: parseInfoboxYear(wikitext, extract),
          infoboxRuntime: parseInfoboxRuntime(wikitext, /\b(series|anime|manga|television|docuseries)\b/i.test(`${description} ${extract.slice(0, 260)}`)),
          wdYear: null,
          wdRuntime: null,
          infoboxImg: parseInfoboxImage(wikitext),
          pageimage: page.thumbnail?.source || restThumb || null,
          wdPoster: null,
          isTVSeries: /\b(television series|docuseries|anime television|manga series)\b/i.test(`${description} ${extract.slice(0, 260)}`),
        };
        if (!rec.isFilm && !WIKI_OVERRIDES[it.id]) {
          missed.push(it);
        } else {
          bundles.push(rec);
          cache.wiki[it.id] = rec;
        }
        if (++sumDone % 60 === 0) console.log(`  [RestSummary] ${sumDone}/${needFetch.length}`);
      });

      // Fallback search for missed or non-film items
      if (missed.length) {
        console.log(`  [FallbackSearch] Resolving ${missed.length} missed/non-film items...`);
        for (const it of missed) {
          try {
            const b = await resolveMissingWikiItem(it);
            if (b) {
              b.id = it.id;
              cache.wiki[it.id] = b;
              bundles.push(b);
              console.log(`    resolved ${it.id} (${it.title.en}) -> ${b.title}`);
            } else {
              console.log(`    [WIKI MISS] ${it.id}: ${it.title.en}`);
            }
          } catch (e) {
            console.log(`    [WIKI ERR] ${it.id}: ${e.message}`);
          }
        }
      }

      // Batched Wikidata lookup for all QIDs (45 per call!)
      const claimsMap = await batchWikidataClaims(bundles.map(b => b.qid));
      for (const b of bundles) {
        const claims = claimsMap.get(b.qid);
        if (claims) {
          b.wdYear = parseWikidataYear(claims);
          b.wdRuntime = parseWikidataRuntime(claims);
          b.wdPoster = parseWikidataPoster(claims);
        }
        cache.wiki[b.id] = b;
      }
      saveCache(cache);
    }

    // Apply verified Wikipedia + Wikidata fields to items
    for (const item of wikiTargets) {
      const oldWiki = item.wikiUrl;
      const oldYear = item.year;
      const oldRt = item.runtimeMin;
      const wiki = cache.wiki[item.id];
      const pin = VERIFIED_FACTS_PIN[item.id];
      if (wiki) {
        if (wiki.wikiUrl && wiki.wikiUrl !== oldWiki) {
          item.wikiUrl = wiki.wikiUrl;
          changedWikiIds.add(item.id);
        }
        const isSeries = TV_SERIES_IDS.has(item.id) || wiki.isTVSeries;
        const realYear = pin?.year || (wiki.infoboxYear && wiki.wdYear && Math.abs(wiki.infoboxYear - wiki.wdYear) > 10 ? wiki.wdYear : (wiki.infoboxYear || wiki.wdYear || null));
        if (realYear && realYear !== oldYear) {
          const isLegacyE = item.id.startsWith('E');
          if (pin?.year || isLegacyE || oldYear === 2024 || Math.abs(realYear - oldYear) <= 2) {
            item.year = realYear;
            yearChanges.push(`${item.id} (${item.title.en}): ${oldYear} -> ${realYear}`);
          }
        }
        const realRt = pin?.runtimeMin || wiki.infoboxRuntime || wiki.wdRuntime || null;
        if (realRt && realRt !== oldRt) {
          if (!pin?.runtimeMin && isSeries && realRt > 65 && oldRt >= 18 && oldRt <= 60) {
            // keep episode runtime for anime/TV series
          } else {
            item.runtimeMin = realRt;
            runtimeChanges.push(`${item.id} (${item.title.en}): ${oldRt} -> ${realRt}`);
          }
        }
      } else if (pin) {
        if (pin.year && pin.year !== oldYear) { item.year = pin.year; yearChanges.push(`${item.id}: ${oldYear} -> ${pin.year}`); }
        if (pin.runtimeMin && pin.runtimeMin !== oldRt) { item.runtimeMin = pin.runtimeMin; runtimeChanges.push(`${item.id}: ${oldRt} -> ${pin.runtimeMin}`); }
      }
    }
    console.log(`Year fixes: ${yearChanges.length} | Runtime fixes: ${runtimeChanges.length} | Wiki URL changed: ${changedWikiIds.size}`);
    for (const c of yearChanges) console.log('  YEAR:', c);
    for (const c of runtimeChanges.slice(0, 60)) console.log('  RT:', c);
    if (runtimeChanges.length > 60) console.log(`  ... and ${runtimeChanges.length - 60} more runtime fixes`);
  }

  // Phase 2: Posters (missing + bad aspect ratio + replaced + wikiUrl changed)
  if (runAll || phaseArg === 'posters') {
    console.log('\n=== PHASE 2: Poster verification & real portrait fetch ===');
    const diskStatus = inspectAllPostersPython(items);
    const needPoster = items.filter(item => {
      if (!targetFilter(item)) return false;
      if (FORCE_POSTERS) return true;
      if (replacedIds.has(item.id)) return true;
      if (BAD_POSTER_IDS.has(item.id)) return true;
      if (changedWikiIds.has(item.id) && item.id.startsWith('E')) return true;
      const st = diskStatus[item.id];
      return !st || !st.ok || !item.posterAvailable;
    });
    console.log(`Posters to fetch/rebuild: ${needPoster.length}`);

    const convertJobs = [];
    const fetchedMeta = {};
    // Batch-resolve Wikipedia infobox image URLs in 1-2 HTTP calls!
    const infoboxFiles = needPoster.map(it => cache.wiki[it.id]?.infoboxImg).filter(Boolean);
    const batchImgMap = infoboxFiles.length ? await batchImageFileUrls(infoboxFiles) : new Map();
    console.log(`  Batched infobox imageinfo resolved: ${batchImgMap.size} entries`);
    let done = 0;
    await mapPool(needPoster, 3, async item => {
      const wiki = cache.wiki[item.id];
      let cand = null;
      try {
        cand = await findPosterCandidate(item, wiki, batchImgMap);
      } catch (e) {
        console.log(`  [POSTER FIND ERR] ${item.id}: ${e.message}`);
      }
      if (cand) {
        try {
          const resp = await fetchWithRetry(cand.url, { timeoutMs: 15000 });
          if (resp.ok) {
            const buf = Buffer.from(await resp.arrayBuffer());
            if (buf.length >= 2000) {
              const ext = /png/i.test(cand.mime || '') ? '.png' : /\.webp/i.test(cand.url) ? '.webp' : '.jpg';
              const tmp = path.join(TMP_IMG_DIR, `${item.id}${ext}`);
              fs.writeFileSync(tmp, buf);
              convertJobs.push({ id: item.id, src: tmp, dst: path.join(POSTERS_DIR, `${item.id}.webp`), allowLandscape: false });
              fetchedMeta[item.id] = { source: cand.source, sourceUrl: cand.origUrl || cand.url };
            }
          }
        } catch (e) {
          console.log(`  [IMG DL ERR] ${item.id}: ${e.message}`);
        }
      }
      if (!fetchedMeta[item.id]) {
        console.log(`  [POSTER MISS] ${item.id}: ${item.title.en} (${item.year})`);
      }
      if (++done % 25 === 0) console.log(`  Poster download progress: ${done}/${needPoster.length}`);
    });

    // Convert downloaded posters in one Pillow batch
    const convRes = convertImagesBatchPython(convertJobs);
    let okCount = 0;
    for (const job of convertJobs) {
      const r = convRes[job.id];
      if (r?.ok) {
        const item = items.find(x => x.id === job.id);
        item.poster = `images/posters/${item.id}.webp`;
        item.posterAvailable = true;
        item.posterSource = fetchedMeta[job.id].source;
        item.posterSha256 = sha256File(job.dst);
        item.width = 300;
        item.height = 440;
        item.posterAttribution = {
          credit: fetchedMeta[job.id].source.startsWith('itunes') ? 'Apple iTunes Catalog' : 'Wikipedia / Wikimedia',
          license: 'Fair-Use/Catalog Reference',
          sourceUrl: item.wikiUrl || fetchedMeta[job.id].sourceUrl,
        };
        okCount++;
      } else {
        console.log(`  [CONVERT FAIL] ${job.id}: ${r?.err}`);
      }
      try { fs.unlinkSync(job.src); } catch {}
    }

    // Also retry any convert-failed or missed items using iTunes fallback directly!
    const stillBad = items.filter(item => {
      if (!needPoster.some(n => n.id === item.id)) return false;
      const r = convRes[item.id];
      return !r || !r.ok;
    });
    if (stillBad.length) {
      console.log(`  Retrying ${stillBad.length} missed/landscape posters via iTunes Search API...`);
      const retryJobs = [];
      const retryMeta = {};
      for (const item of stillBad) {
        const it = await findItunesPoster(item.title.en, item.year);
        if (it) {
          try {
            const resp = await fetchWithRetry(it.url, { timeoutMs: 15000 });
            if (resp.ok) {
              const buf = Buffer.from(await resp.arrayBuffer());
              if (buf.length >= 2000) {
                const tmp = path.join(TMP_IMG_DIR, `${item.id}_it.jpg`);
                fs.writeFileSync(tmp, buf);
                retryJobs.push({ id: item.id, src: tmp, dst: path.join(POSTERS_DIR, `${item.id}.webp`), allowLandscape: false });
                retryMeta[item.id] = { source: 'itunes-poster', sourceUrl: it.url };
              }
            }
          } catch {}
        }
      }
      const rRes = convertImagesBatchPython(retryJobs);
      for (const job of retryJobs) {
        const r = rRes[job.id];
        if (r?.ok) {
          const item = items.find(x => x.id === job.id);
          item.poster = `images/posters/${item.id}.webp`;
          item.posterAvailable = true;
          item.posterSource = 'itunes-poster';
          item.posterSha256 = sha256File(job.dst);
          item.width = 300;
          item.height = 440;
          item.posterAttribution = { credit: 'Apple iTunes Catalog', license: 'Fair-Use/Catalog Reference', sourceUrl: retryMeta[job.id].sourceUrl };
          okCount++;
          console.log(`  [ITUNES OK] ${item.id}: ${item.title.en}`);
        }
        try { fs.unlinkSync(job.src); } catch {}
      }
    }
    console.log(`Posters fetched & converted: ${okCount}/${needPoster.length}`);
  }

  // Phase 3: Rich Bilingual Descriptions (>= 220 chars AR & EN, ZERO boilerplate)
  if (runAll || phaseArg === 'summaries') {
    console.log('\n=== PHASE 3: Rich bilingual summaries & lessons ===');
    // Apply cached summaries first if valid
    for (const item of items) {
      if (!targetFilter(item)) continue;
      const cs = cache.summaries[item.id];
      if (!FORCE_SUMMARIES && cs && !isGoodSummary(item)) {
        item.summary = { ar: toAsciiDigits(cs.summary_ar), en: toAsciiDigits(cs.summary_en) };
        if (cs.lesson_ar && cs.lesson_en) item.lesson = { ar: toAsciiDigits(cs.lesson_ar), en: toAsciiDigits(cs.lesson_en) };
      }
    }
    const needSum = items.filter(x => targetFilter(x) && (FORCE_SUMMARIES || !isGoodSummary(x)));
    console.log(`Items needing rich bilingual summaries: ${needSum.length}`);

    const batches = [];
    for (let i = 0; i < needSum.length; i += 3) batches.push(needSum.slice(i, i + 3));
    let done = 0;
    await mapPool(batches, 1, async (batch, bIdx) => {
      try {
        const { parsed, route } = await generateSummaryBatch(batch, cache.wiki, bIdx);
        let okInBatch = 0;
        for (const rec of parsed) {
          const item = batch.find(x => x.id === rec.id);
          if (!item) continue;
          const ar = toAsciiDigits(String(rec.summary_ar || '').trim());
          const en = toAsciiDigits(String(rec.summary_en || '').trim());
          const lar = toAsciiDigits(String(rec.lesson_ar || '').trim());
          const len = toAsciiDigits(String(rec.lesson_en || '').trim());
          if (ar.length >= 220 && en.length >= 220 && !BOILERPLATE_RE.test(ar)) {
            item.summary = { ar, en };
            if (lar.length >= 20 && len.length >= 20 && !BOILERPLATE_RE.test(lar)) {
              item.lesson = { ar: lar, en: len };
            }
            cache.summaries[item.id] = { summary_ar: ar, summary_en: en, lesson_ar: lar, lesson_en: len, route };
            okInBatch++;
          } else if (ar.length >= 160 && en.length >= 160 && !BOILERPLATE_RE.test(ar)) {
            console.log(`    [TOO SHORT] ${item.id}: ar=${ar.length} en=${en.length}`);
          }
        }
        saveCache(cache);
        console.log(`  [BATCH ${bIdx+1}/${batches.length}] ${route} -> ${okInBatch}/${batch.length} saved`);
      } catch (e) {
        console.log(`  [BATCH ${bIdx+1}/${batches.length} ERR]: ${e.message}`);
      }
      await sleep(1800);
    });

    // Retry any remaining short/boilerplate items individually in small batches of 2
    const retrySum = items.filter(x => targetFilter(x) && !isGoodSummary(x));
    if (retrySum.length) {
      console.log(`  Retrying ${retrySum.length} items that were short/missing/boilerplate...`);
      for (let i = 0; i < retrySum.length; i += 2) {
        const b = retrySum.slice(i, i + 2);
        try {
          const { parsed, route } = await generateSummaryBatch(b, cache.wiki, i + 1);
          for (const rec of parsed) {
            const item = b.find(x => x.id === rec.id);
            if (!item) continue;
            const ar = toAsciiDigits(String(rec.summary_ar || '').trim());
            const en = toAsciiDigits(String(rec.summary_en || '').trim());
            const lar = toAsciiDigits(String(rec.lesson_ar || '').trim());
            const len = toAsciiDigits(String(rec.lesson_en || '').trim());
            if (ar.length >= 200 && en.length >= 200 && !BOILERPLATE_RE.test(ar)) {
              item.summary = { ar, en };
              if (lar && len) item.lesson = { ar: lar, en: len };
              cache.summaries[item.id] = { summary_ar: ar, summary_en: en, lesson_ar: lar, lesson_en: len, route };
            }
          }
        } catch (e) {
          console.log(`  [RETRY ERR ${b.map(x => x.id).join(',')}]: ${e.message}`);
        }
      }
      saveCache(cache);
    }
  }

  // Phase 4: Official YouTube trailers (oEmbed verified)
  if (runAll || phaseArg === 'trailers') {
    console.log('\n=== PHASE 4: YouTube official trailer resolution & oEmbed verification ===');
    const trTargets = items.filter(x => x.kind !== 'book' && targetFilter(x));
    let done = 0, okTr = 0;
    await mapPool(trTargets, 5, async item => {
      const tr = await findTrailerForItem(item, cache);
      if (tr) {
        item.trailer = tr;
        if (tr.verified) okTr++;
      }
      if (++done % 40 === 0 || done === trTargets.length) {
        saveCache(cache);
        console.log(`  Trailers progress: ${done}/${trTargets.length} (verified so far: ${okTr})`);
      }
    });
    saveCache(cache);
    console.log(`Verified trailers: ${okTr}/${trTargets.length}`);
  }

  // Normalize all Arabic-Indic digits to Western ASCII digits globally
  data.items = deepAsciiDigits(items);

  // Recalculate top-level metadata
  const counts = {};
  for (const x of data.items) counts[x.kind] = (counts[x.kind] || 0) + 1;
  data.total = data.items.length;
  data.counts = counts;
  data.trailersVerified = data.items.filter(x => x.trailer?.verified).length;
  data.uniquePosters = new Set(data.items.filter(x => x.posterSha256).map(x => x.posterSha256)).size;
  data.generatedAt = new Date().toISOString();

  if (phaseArg !== 'verify') {
    fs.writeFileSync(DATA_PATH, JSON.stringify(data, null, 2) + '\n', 'utf8');
  }

  // Final Verification Report
  console.log('\n================ FINAL VERIFICATION REPORT ================');
  const diskFinal = inspectAllPostersPython(data.items);
  const validPosters = data.items.filter(x => x.posterAvailable && diskFinal[x.id]?.ok).length;
  const missingPosters = data.items.filter(x => !x.posterAvailable || !diskFinal[x.id]?.ok).map(x => `${x.id}:${x.title.en}:${diskFinal[x.id]?.reason || `${diskFinal[x.id]?.width}x${diskFinal[x.id]?.height}:${diskFinal[x.id]?.size}B`}`);
  const boilerRem = data.items.filter(x => BOILERPLATE_RE.test(x.summary?.ar || '') || BOILERPLATE_RE.test(x.summary?.en || ''));
  const shortAr = data.items.filter(x => (x.summary?.ar || '').length < 220);
  const shortEn = data.items.filter(x => (x.summary?.en || '').length < 220);
  const avgAr = Math.round(data.items.reduce((s, x) => s + (x.summary?.ar || '').length, 0) / data.items.length);
  const avgEn = Math.round(data.items.reduce((s, x) => s + (x.summary?.en || '').length, 0) / data.items.length);
  const badDigits = data.items.filter(x => /[٠-٩۰-۹]/.test(JSON.stringify(x)));
  const trOk = data.items.filter(x => x.trailer?.verified).length;
  const trMiss = data.items.filter(x => x.kind !== 'book' && !x.trailer?.verified).map(x => `${x.id}:${x.title.en}`);
  const dupTitles = [];
  const seenTitles = new Map();
  for (const x of data.items) {
    const k = x.title.en.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seenTitles.has(k)) dupTitles.push(`${seenTitles.get(k)} == ${x.id} (${x.title.en})`);
    else seenTitles.set(k, x.id);
  }
  const dupShas = [];
  const seenSha = new Map();
  for (const x of data.items) {
    if (x.posterSha256) {
      if (seenSha.has(x.posterSha256)) dupShas.push(`${seenSha.get(x.posterSha256)} == ${x.id}`);
      else seenSha.set(x.posterSha256, x.id);
    }
  }

  console.log(`Total items: ${data.items.length} | Counts: ${JSON.stringify(counts)}`);
  console.log(`Posters valid portrait WebP (>=3KB): ${validPosters}/300 (unique SHA: ${data.uniquePosters})`);
  if (missingPosters.length) console.log('  Missing/bad posters:', missingPosters);
  if (dupShas.length) console.log('  Duplicate poster SHAs:', dupShas);
  if (dupTitles.length) console.log('  Duplicate titles:', dupTitles);
  console.log(`Boilerplate remaining: ${boilerRem.length}`);
  if (boilerRem.length) console.log('  Boilerplate IDs:', boilerRem.map(x => x.id));
  console.log(`Short AR (<220): ${shortAr.length} | Short EN (<220): ${shortEn.length}`);
  if (shortAr.length) console.log('  Short AR:', shortAr.map(x => `${x.id}(${(x.summary?.ar||'').length})`));
  if (shortEn.length) console.log('  Short EN:', shortEn.map(x => `${x.id}(${(x.summary?.en||'').length})`));
  console.log(`Avg summary length — AR: ${avgAr} chars | EN: ${avgEn} chars`);
  console.log(`Arabic-Indic digits remaining: ${badDigits.length}`);
  console.log(`Trailers verified (oEmbed): ${trOk}/292 non-book items (${data.items.filter(x=>x.kind==='book').length} books skipped)`);
  if (trMiss.length) console.log(`  Unavailable trailers (${trMiss.length}):`, trMiss.slice(0, 25));

  console.log('\n--- SPOT CHECKS ---');
  for (const id of ['E102', 'E103', 'E160', 'E176', 'E177', 'E240', 'E256', 'E262', 'E297']) {
    const x = data.items.find(i => i.id === id);
    if (!x) continue;
    console.log(JSON.stringify({
      id: x.id, en: x.title.en, ar: x.title.ar, kind: x.kind, year: x.year, runtimeMin: x.runtimeMin,
      wikiUrl: x.wikiUrl, posterAvailable: x.posterAvailable, posterSource: x.posterSource,
      posterDims: diskFinal[x.id], arLen: x.summary?.ar?.length, enLen: x.summary?.en?.length,
      trailer: x.trailer?.verified ? `${x.trailer.url} | ${x.trailer.title} (${x.trailer.durationLabel})` : x.trailer,
    }, null, 2));
  }
}

main().catch(err => { console.error(err); process.exit(1); });
