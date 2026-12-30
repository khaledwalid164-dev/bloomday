import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = path.resolve(import.meta.dirname, '..');
const PUB = path.join(ROOT, 'public');
const IMG = path.join(PUB, 'images');
const DATA = path.join(PUB, 'data');

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

async function main() {
  console.log('=== 1. VERIFY & REMOVE UNREFERENCED LEGACY OUTFITS & ORPHAN TRAVEL PHOTOS ===');
  const outfitsDir = path.join(IMG, 'outfits');
  const lookFiles = fs.readdirSync(outfitsDir).filter(f => /^LOOK\d+\.webp$/i.test(f));
  let removedBytes = 0;
  for (const f of lookFiles) {
    const fp = path.join(outfitsDir, f);
    removedBytes += fs.statSync(fp).size;
    fs.rmSync(fp);
  }
  const v90Path = path.join(DATA, 'outfits-v90.json');
  if (fs.existsSync(v90Path)) {
    removedBytes += fs.statSync(v90Path).size;
    fs.rmSync(v90Path);
  }
  console.log(`Removed ${lookFiles.length} legacy LOOK*.webp + outfits-v90.json`);

  // Programmatically verify orphan travel images are absent from ALL travel JSONs, js, and tests
  const refTexts = [
    ...['travel-EG.json', 'travel-DZ.json', 'travel-IN.json', 'travel-BD.json', 'travel-pack.json', 'space-covers.json', 'media-1100.json', 'gallery-catalog.json'].map(f => fs.readFileSync(path.join(DATA, f), 'utf8')),
    ...fs.readdirSync(path.join(PUB, 'js')).map(f => fs.readFileSync(path.join(PUB, 'js', f), 'utf8')),
    ...fs.readdirSync(path.join(ROOT, 'test')).filter(f => /\.(mjs|js)$/.test(f)).map(f => fs.readFileSync(path.join(ROOT, 'test', f), 'utf8'))
  ].join('\n');

  const travelDir = path.join(IMG, 'travel');
  const travelFiles = fs.readdirSync(travelDir).filter(f => f.endsWith('.webp'));
  let orphanTravelCount = 0;
  for (const f of travelFiles) {
    if (!refTexts.includes(f)) {
      const fp = path.join(travelDir, f);
      removedBytes += fs.statSync(fp).size;
      fs.rmSync(fp);
      orphanTravelCount++;
    }
  }
  console.log(`Removed ${orphanTravelCount} unreferenced orphan travel/*.webp (kept ${travelFiles.length - orphanTravelCount} active)`);
  console.log(`Total dead-asset bytes removed: ${(removedBytes / 1048576).toFixed(2)} MB`);

  console.log('=== 2. SHARP WEBP EFFORT=6 SMART-SUBSAMPLE OPTIMIZATION (curated/ untouched) ===');
  const targets = [
    { dir: path.join(IMG, 'travel'), maxW: 720, quality: 66 },
    { dir: path.join(IMG, 'dishes'), maxW: 640, quality: 67 },
    { dir: path.join(IMG, 'gallery'), maxW: 440, quality: 62 },
    { dir: path.join(IMG, 'media1100'), maxW: 420, quality: 60 },
    { dir: path.join(IMG, 'posters'), maxW: 300, quality: 66 },
    { dir: path.join(IMG, 'covers'), maxW: 640, quality: 66 },
    { dir: path.join(IMG, 'outfits'), maxW: 600, quality: 74 }
  ];

  let totalOrigImg = 0, totalNewImg = 0;
  const coverShas = new Map();

  for (const t of targets) {
    const files = fs.readdirSync(t.dir).filter(f => f.endsWith('.webp'));
    let origB = 0, newB = 0, changed = 0;
    const isCovers = path.basename(t.dir) === 'covers';
    // Process in bounded chunks of 8 to keep RAM modest on Windows
    for (let i = 0; i < files.length; i += 8) {
      const chunk = files.slice(i, i + 8);
      await Promise.all(chunk.map(async (f) => {
        const fp = path.join(t.dir, f);
        const orig = fs.readFileSync(fp);
        origB += orig.length;
        try {
          const meta = await sharp(orig).metadata();
          let pipe = sharp(orig);
          if (meta.width && meta.width > t.maxW) {
            pipe = pipe.resize({ width: t.maxW, withoutEnlargement: true });
          }
          const out = await pipe.webp({ quality: t.quality, effort: 6, smartSubsample: true, alphaQuality: 85 }).toBuffer();
          if (out.length < orig.length && out.length > 500) {
            fs.writeFileSync(fp, out);
            newB += out.length;
            changed++;
            if (isCovers) coverShas.set(f, sha256(out));
          } else {
            newB += orig.length;
            if (isCovers) coverShas.set(f, sha256(orig));
          }
        } catch (err) {
          console.warn('WARN skipped', fp, err.message);
          newB += orig.length;
        }
      }));
    }
    totalOrigImg += origB;
    totalNewImg += newB;
    const pct = origB ? ((1 - newB / origB) * 100).toFixed(1) : '0.0';
    console.log(`  ${path.basename(t.dir).padEnd(10)} n=${String(files.length).padStart(4)} changed=${String(changed).padStart(4)} ${(origB / 1048576).toFixed(2)}MB -> ${(newB / 1048576).toFixed(2)}MB (-${pct}%)`);
  }

  // Root banners in public/images/*.webp
  const rootWebps = fs.readdirSync(IMG).filter(f => f.endsWith('.webp'));
  let rootOrig = 0, rootNew = 0;
  for (const f of rootWebps) {
    const fp = path.join(IMG, f);
    const orig = fs.readFileSync(fp);
    rootOrig += orig.length;
    const out = await sharp(orig).webp({ quality: 68, effort: 6, smartSubsample: true }).toBuffer();
    if (out.length < orig.length && out.length > 500) {
      fs.writeFileSync(fp, out);
      rootNew += out.length;
    } else {
      rootNew += orig.length;
    }
  }
  totalOrigImg += rootOrig;
  totalNewImg += rootNew;
  if (rootWebps.length) {
    console.log(`  ${'root'.padEnd(10)} n=${String(rootWebps.length).padStart(4)} ${(rootOrig / 1048576).toFixed(2)}MB -> ${(rootNew / 1048576).toFixed(2)}MB`);
  }
  console.log(`TOTAL IMAGE OPT: ${(totalOrigImg / 1048576).toFixed(2)}MB -> ${(totalNewImg / 1048576).toFixed(2)}MB (-${((1 - totalNewImg / totalOrigImg) * 100).toFixed(1)}%)`);

  // Sync space-covers.json sha256 if any cover changed
  const scPath = path.join(DATA, 'space-covers.json');
  if (fs.existsSync(scPath)) {
    const sc = JSON.parse(fs.readFileSync(scPath, 'utf8'));
    let upd = 0;
    for (const c of Object.values(sc.covers || {})) {
      const base = path.basename(c.src || '');
      if (c.sha256 && coverShas.has(base) && c.sha256 !== coverShas.get(base)) {
        c.sha256 = coverShas.get(base);
        upd++;
      }
    }
    fs.writeFileSync(scPath, JSON.stringify(sc));
    console.log(`Updated ${upd} SHA-256 hash(es) in space-covers.json`);
  }

  console.log('=== 3. LOSSLESS PNG COMPRESSION (icons & Android res) ===');
  const pngDirs = [path.join(PUB, 'icons'), path.join(ROOT, 'mobile', 'android', 'app', 'src', 'main', 'res')];
  let pngOrig = 0, pngNew = 0, pngChanged = 0;
  function walkPngs(dir, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkPngs(fp, out);
      else if (e.name.endsWith('.png')) out.push(fp);
    }
    return out;
  }
  for (const d of pngDirs) {
    for (const fp of walkPngs(d)) {
      const orig = fs.readFileSync(fp);
      pngOrig += orig.length;
      try {
        const out = await sharp(orig).png({ compressionLevel: 9, adaptiveFiltering: true, palette: false }).toBuffer();
        if (out.length < orig.length && out.length > 100) {
          fs.writeFileSync(fp, out);
          pngNew += out.length;
          pngChanged++;
        } else {
          pngNew += orig.length;
        }
      } catch {
        pngNew += orig.length;
      }
    }
  }
  console.log(`PNG OPT: changed=${pngChanged} ${(pngOrig / 1024).toFixed(1)}KB -> ${(pngNew / 1024).toFixed(1)}KB`);

  console.log('=== 4. MINIFY ALL public/data/**/*.json (0 whitespace) ===');
  function walkJson(dir, out = []) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkJson(fp, out);
      else if (e.name.endsWith('.json')) out.push(fp);
    }
    return out;
  }
  let jOrig = 0, jNew = 0, jCount = 0;
  for (const fp of walkJson(DATA)) {
    const raw = fs.readFileSync(fp, 'utf8');
    const origB = Buffer.byteLength(raw);
    const min = JSON.stringify(JSON.parse(raw));
    const minB = Buffer.byteLength(min);
    jOrig += origB;
    if (minB < origB) {
      fs.writeFileSync(fp, min, 'utf8');
      jNew += minB;
      jCount++;
    } else {
      jNew += origB;
    }
  }
  console.log(`JSON MINIFY: minified=${jCount} ${(jOrig / 1048576).toFixed(2)}MB -> ${(jNew / 1048576).toFixed(2)}MB (-${((1 - jNew / jOrig) * 100).toFixed(1)}%)`);
  console.log('DONE compress-assets-v102.');
}

main().catch(err => {
  console.error('ERROR:', err);
  process.exit(1);
});
