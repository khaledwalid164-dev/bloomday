// BloomDay v10.0 — Reproducible Entertainment 100 Builder (42 Cartoons, 32 Movies, 18 Anime, 8 Books).
// Merges entertainment-v90.json (68 base) + NEW_32 posters + 100 deep AR/EN summaries + 92 verified YouTube official trailers.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/worktree-v81';
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v100';
const BASE_PATH = path.join(ROOT, 'public/data/entertainment-v90.json');
const OUT_PATH = path.join(ROOT, 'public/data/entertainment-v100.json');
const POSTER_DIR = path.join(ROOT, 'public/images/posters');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function main() {
  const base = JSON.parse(fs.readFileSync(BASE_PATH, 'utf8'));
  const { CARTOON_SUMMARIES } = await import(pathToFileURL(path.join(TMP, 'summaries-cartoons.mjs')).href);
  const { MOVIE_SUMMARIES } = await import(pathToFileURL(path.join(TMP, 'summaries-movies.mjs')).href);
  const { ANIME_BOOK_SUMMARIES } = await import(pathToFileURL(path.join(TMP, 'summaries-anime-books.mjs')).href);
  const { NEW_32 } = await import(pathToFileURL(path.join(TMP, 'fetch-new-posters.mjs')).href);
  const trailers = JSON.parse(fs.readFileSync(path.join(TMP, 'trailers-v100.json'), 'utf8'));

  const summaries = { ...CARTOON_SUMMARIES, ...MOVIE_SUMMARIES, ...ANIME_BOOK_SUMMARIES };
  const newItems = NEW_32.map(([id, kind, year, rating, runtimeMin, wikiSlug, ar, en, genre]) => ({
    id,
    kind,
    year,
    rating,
    runtimeMin,
    genre,
    title: { ar, en },
    summary: { ar: '', en: '' },
    wikiUrl: `https://en.wikipedia.org/wiki/${wikiSlug}`,
    poster: `images/posters/${id}.webp`,
    posterAvailable: true,
    posterSource: 'wikipedia-rest'
  }));

  const combined = [...base.items, ...newItems];
  const seenShas = new Set();
  const seenIds = new Set();
  let trailersCount = 0;

  const items = combined.map((it) => {
    if (seenIds.has(it.id)) throw new Error(`Duplicate entertainment id: ${it.id}`);
    seenIds.add(it.id);

    const posterRel = it.poster || `images/posters/${it.id}.webp`;
    const posterAbs = path.join(ROOT, 'public', posterRel);
    if (!fs.existsSync(posterAbs)) throw new Error(`Missing poster file: ${posterAbs}`);
    const posterBuf = fs.readFileSync(posterAbs);
    const hash = sha256(posterBuf);
    if (seenShas.has(hash)) throw new Error(`Duplicate poster SHA-256 on ${it.id}`);
    seenShas.add(hash);

    const deep = summaries[it.id];
    if (!deep || !deep.ar || !deep.en) throw new Error(`Missing deep bilingual summary for ${it.id}`);
    const summaryAr = String(deep.ar).trim();
    const summaryEn = String(deep.en).trim();

    const out = {
      ...it,
      poster: posterRel,
      posterAvailable: true,
      posterSha256: hash,
      summary: { ar: summaryAr, en: summaryEn }
    };

    if (it.kind !== 'book') {
      const tr = trailers[it.id];
      if (!tr || tr.verified !== true || !/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/.test(tr.url)) {
        throw new Error(`Missing or unverified YouTube trailer for ${it.id}`);
      }
      out.trailer = {
        url: tr.url,
        title: String(tr.title || '').trim(),
        author: String(tr.author || '').trim(),
        durationLabel: String(tr.durationLabel || '').trim(),
        durationSeconds: Number(tr.durationSeconds || 0),
        verified: true,
        mode: tr.mode || 'oembed_verified',
        verifiedAt: tr.verifiedAt || new Date().toISOString()
      };
      trailersCount++;
    }
    return out;
  });

  const counts = {
    cartoon: items.filter(x => x.kind === 'cartoon').length,
    movie: items.filter(x => x.kind === 'movie').length,
    anime: items.filter(x => x.kind === 'anime').length,
    book: items.filter(x => x.kind === 'book').length
  };
  if (items.length !== 100) throw new Error(`Expected 100 items, got ${items.length}`);
  if (counts.cartoon !== 42 || counts.movie !== 32 || counts.anime !== 18 || counts.book !== 8) {
    throw new Error(`Unexpected kind counts: ${JSON.stringify(counts)}`);
  }
  if (trailersCount !== 92) throw new Error(`Expected 92 verified trailers, got ${trailersCount}`);

  const doc = {
    schema: 'bloomday.entertainment.v10',
    generatedAt: new Date().toISOString(),
    total: items.length,
    counts,
    trailersVerified: trailersCount,
    uniquePosters: seenShas.size,
    items
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  console.log('WROTE', OUT_PATH, JSON.stringify({ total: items.length, counts, trailersVerified: trailersCount, uniquePosters: seenShas.size }));
}

main().catch((err) => { console.error(err); process.exit(1); });
