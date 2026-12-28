// Curated image pipeline for BloomDay v6.0.
// Cross-checks kit/BloomDay-Images/assets.json, SHA256SUMS.txt,
// kit/BloomDay-Antigravity/reference/image-index.json, and food/illustrations.csv.
// Uses Python Pillow to bake orientation, strip ALL EXIF/XMP/ICC metadata,
// resize to max 512px WebP (quality=72), enforce < 5 MB budget, and emit
// public/data/image-catalog.json + ATTRIBUTIONS.md.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CANDIDATE_ROOT = path.resolve(__dirname, '..');
const siblingRoot = path.resolve(CANDIDATE_ROOT, '..');
const RUN_ROOT = process.env.BLOOMDAY_LAB_ROOT || (fs.existsSync(path.join(siblingRoot, 'kit'))
  ? siblingRoot : 'E:/AI-Workspace/BloomDay-Lab/run-20261227');
const KIT_IMAGES_DIR = path.join(RUN_ROOT, 'kit', 'BloomDay-Images');
const KIT_REF_INDEX = path.join(RUN_ROOT, 'kit', 'BloomDay-Antigravity', 'reference', 'image-index.json');
const KIT_FOOD_CSV = path.join(RUN_ROOT, 'kit', 'BloomDay-Antigravity', 'food', 'illustrations.csv');
const OUT_IMG_DIR = path.join(CANDIDATE_ROOT, 'public', 'images', 'curated');
const OUT_CATALOG_PATH = path.join(CANDIDATE_ROOT, 'public', 'data', 'image-catalog.json');
const OUT_ATTRIBUTIONS_PATH = path.join(CANDIDATE_ROOT, 'ATTRIBUTIONS.md');

const MAX_DIM = 512;
const WEBP_QUALITY = 72;
const MAX_TOTAL_BYTES = 5_000_000; // 5 MB hard cap

// Explicitly excluded sensitive images (README-AR.txt: do not show private care images publicly or prior to opt-in)
const EXCLUDED_SENSITIVE_IDS = ['BD199'];

// The archive labels the branded peanut butter jar as attribution-only.
const EXCLUDED_BRANDED_ID = 'BD130';
/** @type {Readonly<Record<string, string>>} */
export const RECIPE_IMAGE_OVERRIDES = Object.freeze({ R11: 'BD120', R15: 'BD122' });
const APPROVED_WELCOME_SHA256 = '65edc6054dcb7fd910141698a1142b970faf24fe0a82f63107a130b1bdab44a9';

// 10 hobbies from kit/BloomDay-Antigravity/06-Product.md
const HOBBY_MAP = {
  'mini-museum': ['BD168', 'BD167', 'BD172'],
  'arabic-calligraphy': ['BD212', 'BD165'],
  'colors-of-the-day': ['BD205', 'BD211', 'BD231'],
  'crafts-club': ['BD214', 'BD215', 'BD222', 'BD217', 'BD218', 'BD219'],
  'photo-reflection': ['BD239', 'BD242', 'BD243'],
  'instruments-and-arts': ['BD210', 'BD224', 'BD191'],
  'plant-buddy': ['BD206', 'BD207', 'BD208'],
  'short-reading': ['BD163', 'BD164', 'BD169'],
  'calm-and-sleep': ['BD200', 'BD252', 'BD273'],
  'movement-and-savings': ['BD185', 'BD264', 'BD183']
};

// Additional curated high-utility images across major categories
const EXTRA_IDS = [
  // Welcome (generated)
  'BD000',
  // Study & organization
  'BD178', 'BD173', 'BD166', 'BD171', 'BD175', 'BD261', 'BD263',
  // Fitness & movement
  'BD265', 'BD266', 'BD193', 'BD267',
  // Daily self-care & hygiene (BD199 intentionally excluded)
  'BD194', 'BD195', 'BD197', 'BD198', 'BD269',
  // Sleep & relaxation
  'BD201', 'BD202', 'BD270', 'BD271',
  // Savings
  'BD182',
  // Calm, nature, sky, mood, and Egyptian cities
  'BD232', 'BD233', 'BD234', 'BD235', 'BD237', 'BD244', 'BD245',
  'BD246', 'BD247', 'BD250', 'BD251', 'BD257', 'BD258',
  // Audio mixer and mechanical typewriter
  'BD260', 'BD181',
  // Popular regional staples & fruit
  'BD002', 'BD003', 'BD004', 'BD083', 'BD086', 'BD087', 'BD088'
];

// Dish-level reference photos for recipes where image depicts the dish itself vs single ingredient
const RECIPE_REFERENCE_IDS = new Set(['BD001', 'BD005', 'BD006', 'BD011', 'BD057', 'BD285']);

const CATEGORY_EN = {
  'البداية': 'Welcome',
  'الطبخ المصري والشامي': 'Egyptian & Levantine Food',
  'الوجبات العالمية': 'International Meals',
  'الفاكهة': 'Fruit',
  'الخضار والحبوب': 'Vegetables & Grains',
  'البروتين والمشروبات': 'Protein & Drinks',
  'التعلم والتنظيم': 'Study & Organization',
  'الفن والهوايات': 'Art & Hobbies',
  'الصوت والأجهزة': 'Audio & Devices',
  'الادخار': 'Savings',
  'الحركة والعناية': 'Movement & Self-Care',
  'العناية الخاصة': 'Private Care',
  'النوم والاسترخاء': 'Sleep & Relaxation',
  'العادات المنزلية': 'Home Habits',
  'الراحة والطقس': 'Calm & Weather'
};

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseFoodIllustrations(csvPath) {
  const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
    return obj;
  });
}

function parseSha256Sums(sumsPath) {
  const map = new Map();
  const lines = fs.readFileSync(sumsPath, 'utf8').split(/\r?\n/).filter(Boolean);
  for (const line of lines) {
    const m = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    if (m) map.set(m[2].replace(/\\/g, '/').trim(), m[1].toLowerCase());
  }
  return map;
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function isAllowedLicense(lic) {
  if (!lic) return false;
  if (lic === 'CC0' || lic === 'Public domain' || lic === 'مولّدة للمشروع') return true;
  if (/^CC BY(?:-SA)?\s+\d+(?:\.\d+)?$/.test(lic)) return true;
  return false;
}

function normalizeLicenseEn(lic) {
  if (lic === 'مولّدة للمشروع') return 'Generated for BloomDay';
  return lic;
}

function mdCell(val) {
  return String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function buildAltEn(entry, recipeRows = []) {
  const base = `${entry.topic} — ${CATEGORY_EN[entry.category] || 'Curated asset'}`;
  if (recipeRows.length > 0) {
    const ids = recipeRows.map((r) => r.recipeId).join(', ');
    return `${base} (illustrative photo for recipe ${ids})`;
  }
  if (entry.id === 'BD000') {
    return 'Welcome watercolor illustration of a smiling pink flower in a desk pot with checklist, water glass, berries, and purple headphones';
  }
  return `${base} (reference image)`;
}

function main() {
  const assetsRaw = fs.readFileSync(path.join(KIT_IMAGES_DIR, 'assets.json'), 'utf8');
  const refRaw = fs.readFileSync(KIT_REF_INDEX, 'utf8');
  const assets = JSON.parse(assetsRaw);
  const refIndex = JSON.parse(refRaw);

  if (assets.length !== refIndex.length) {
    throw new Error(`assets.json count (${assets.length}) != image-index.json count (${refIndex.length})`);
  }

  const refById = new Map(refIndex.map((x) => [x.id, x]));
  const assetById = new Map(assets.map((x) => [x.id, x]));
  const sumsMap = parseSha256Sums(path.join(KIT_IMAGES_DIR, 'SHA256SUMS.txt'));
  const recipeRows = parseFoodIllustrations(KIT_FOOD_CSV);

  // Verify 20/20 recipes R01..R20 exist and resolve to valid image IDs
  const recipeMap = {};
  const recipesByImgId = new Map();
  for (const row of recipeRows) {
    const rid = row.recipeId?.trim();
    const imgId = RECIPE_IMAGE_OVERRIDES[rid] ?? row.imageId?.trim();
    row.imageId = imgId;
    if (!rid || !imgId) continue;
    if (!assetById.has(imgId)) {
      throw new Error(`Recipe ${rid} references missing image ID ${imgId}`);
    }
    recipeMap[rid] = imgId;
    if (!recipesByImgId.has(imgId)) recipesByImgId.set(imgId, []);
    recipesByImgId.get(imgId).push(row);
  }
  for (let i = 1; i <= 20; i++) {
    const rid = `R${String(i).padStart(2, '0')}`;
    if (!recipeMap[rid]) throw new Error(`Missing required recipe mapping for ${rid}`);
  }

  // Build hobby reverse lookup
  const hobbiesByImgId = new Map();
  for (const [hobby, ids] of Object.entries(HOBBY_MAP)) {
    for (const id of ids) {
      if (!assetById.has(id)) throw new Error(`Hobby ${hobby} references missing image ID ${id}`);
      if (!hobbiesByImgId.has(id)) hobbiesByImgId.set(id, []);
      hobbiesByImgId.get(id).push(hobby);
    }
  }

  // Combine ordered unique selection
  const selectedSet = new Set();
  const orderedIds = [];
  const pushId = (id) => {
    if (EXCLUDED_SENSITIVE_IDS.includes(id)) {
      throw new Error(`Attempted to curate excluded sensitive image ID ${id}`);
    }
    if (!assetById.has(id)) throw new Error(`Selected image ID ${id} missing from assets.json`);
    if (!selectedSet.has(id)) {
      selectedSet.add(id);
      orderedIds.push(id);
    }
  };

  pushId('BD000');
  Object.values(recipeMap).forEach(pushId);
  Object.values(HOBBY_MAP).flat().forEach(pushId);
  EXTRA_IDS.forEach(pushId);

  // Cross-check SHA-256 and licenses on every selected source asset
  const jobs = [];
  for (const id of orderedIds) {
    const a = assetById.get(id);
    const r = refById.get(id);
    if (!r || a.sha256 !== r.sha256 || a.license !== r.license) {
      throw new Error(`Cross-check mismatch between assets.json and image-index.json for ${id}`);
    }
    const identityApprovedByOwner = id === 'BD000' && a.sha256 === APPROVED_WELCOME_SHA256
      && a.risk === 'مراجعة الهوية' && a.license === 'مولّدة للمشروع';
    const attributionOnly = id !== 'BD000' && id !== EXCLUDED_BRANDED_ID
      && a.risk === 'مراجعة النسبة' && a.license !== 'مولّدة للمشروع';
    if (!identityApprovedByOwner && !attributionOnly) {
      throw new Error(`Unapproved image selection: ${id}`);
    }
    if (!isAllowedLicense(a.license)) {
      throw new Error(`Disallowed or unknown license '${a.license}' for ${id}`);
    }
    const relPath = String(a.path || '').replace(/\\/g, '/');
    const srcPath = path.join(KIT_IMAGES_DIR, relPath);
    if (!fs.existsSync(srcPath)) throw new Error(`Source image file missing: ${srcPath}`);
    const actualSha = sha256File(srcPath);
    const expectedSum = sumsMap.get(relPath);
    if (actualSha !== a.sha256.toLowerCase()) {
      throw new Error(`SHA-256 mismatch vs assets.json for ${id}: ${actualSha} != ${a.sha256}`);
    }
    if (expectedSum && actualSha !== expectedSum) {
      throw new Error(`SHA-256 mismatch vs SHA256SUMS.txt for ${id}: ${actualSha} != ${expectedSum}`);
    }
    const dstPath = path.join(OUT_IMG_DIR, `${id}.webp`);
    jobs.push({ id, srcPath, dstPath, sourceSha256: actualSha, identityApprovedByOwner });
  }

  // Preserve existing assets when adding new selections.
  const previous = fs.existsSync(OUT_CATALOG_PATH)
    ? JSON.parse(fs.readFileSync(OUT_CATALOG_PATH, 'utf8')) : null;
  if (previous?.quality === WEBP_QUALITY && previous.maxDimensionPx === MAX_DIM) {
    const byId = new Map(previous.items.map(item => [item.id, item]));
    for (const job of jobs) {
      const old = byId.get(job.id);
      job.reuse = old?.sourceSha256 === job.sourceSha256 && fs.existsSync(job.dstPath)
        && sha256File(job.dstPath) === old.sha256;
    }
  }
  fs.mkdirSync(OUT_IMG_DIR, { recursive: true });
  fs.mkdirSync(path.dirname(OUT_CATALOG_PATH), { recursive: true });

  const pyScript = `
import json, sys, hashlib
from PIL import Image, ImageOps

jobs = json.loads(sys.stdin.read())
max_dim = ${MAX_DIM}
quality = ${WEBP_QUALITY}
results = {}

def has_webp_metadata_chunks(raw_bytes):
    # Parse RIFF WEBP chunks to confirm zero EXIF/XMP/ICCP chunks exist
    if len(raw_bytes) < 12 or raw_bytes[:4] != b'RIFF' or raw_bytes[8:12] != b'WEBP':
        raise RuntimeError('Output is not a valid WebP RIFF container')
    pos = 12
    found = []
    while pos + 8 <= len(raw_bytes):
        fourcc = raw_bytes[pos:pos+4].decode('ascii', errors='replace')
        size = int.from_bytes(raw_bytes[pos+4:pos+8], 'little')
        if fourcc in ('EXIF', 'XMP ', 'ICCP'):
            found.append(fourcc)
        pos += 8 + size + (size & 1)
    return found

def encode(job):
    with Image.open(job['srcPath']) as im:
        im = ImageOps.exif_transpose(im)
        has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
        target_mode = 'RGBA' if has_alpha else 'RGB'
        if im.mode != target_mode:
            im = im.convert(target_mode)
        w, h = im.size
        if max(w, h) > max_dim:
            im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
        # Copy raw pixel data into a brand-new image so zero EXIF/XMP/ICC/info metadata can survive
        clean = Image.new(target_mode, im.size)
        clean.putdata(list(im.getdata()))
        clean.save(job['dstPath'], format='WEBP', quality=quality, method=6)

for job in jobs:
    if not job.get('reuse'):
        encode(job)
    with open(job['dstPath'], 'rb') as f:
        data = f.read()
    meta_chunks = has_webp_metadata_chunks(data)
    if meta_chunks:
        raise RuntimeError(f"Metadata chunks survived in {job['id']}: {meta_chunks}")
    with Image.open(job['dstPath']) as verify:
        vw, vh = verify.size
        if verify.getexif():
            raise RuntimeError(f"EXIF survived in {job['id']}")
    results[job['id']] = {
        'width': vw,
        'height': vh,
        'bytes': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
        'metadataChunks': meta_chunks
    }

print(json.dumps(results))
`;

  const pyOut = execFileSync('python', ['-B', '-c', pyScript], {
    input: JSON.stringify(jobs),
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
    env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' }
  });
  const encoded = JSON.parse(pyOut);

  let totalBytes = 0;
  const items = [];

  for (const job of jobs) {
    const a = assetById.get(job.id);
    const enc = encoded[job.id];
    if (!enc) throw new Error(`Missing encoded metadata for ${job.id}`);
    totalBytes += enc.bytes;

    const rRows = recipesByImgId.get(job.id) || [];
    const matchType = rRows.length > 0 && RECIPE_REFERENCE_IDS.has(job.id)
      ? 'reference'
      : 'illustration';

    const risk = a.risk;
    const { identityApprovedByOwner } = job;
    const riskFlag = !identityApprovedByOwner && risk !== 'مراجعة النسبة';

    const recipeSuffix = rRows.length
      ? ` (توضيحية لوصفة ${rRows.map((x) => `${x.recipeId}: ${x.recipe}`).join('، ')})`
      : '';

    items.push({
      id: a.id,
      path: `images/curated/${a.id}.webp`,
      category: a.category,
      categoryEn: CATEGORY_EN[a.category] || 'Other',
      topic: a.topic,
      description: a.description,
      altAr: `${a.description}${recipeSuffix}`,
      altEn: buildAltEn(a, rRows),
      matchType,
      recipeIds: rRows.map((x) => x.recipeId),
      hobbies: hobbiesByImgId.get(a.id) || [],
      credit: a.credit || 'Unknown',
      license: normalizeLicenseEn(a.license),
      licenseRaw: a.license,
      licenseUrl: a.licenseUrl || '',
      sourceUrl: a.page || '',
      risk,
      riskFlag,
      ...(identityApprovedByOwner && { identityApprovedByOwner }),
      width: enc.width,
      height: enc.height,
      bytes: enc.bytes,
      sha256: enc.sha256,
      sourceSha256: job.sourceSha256
    });
  }

  if (totalBytes >= MAX_TOTAL_BYTES) {
    throw new Error(`Curated WebP total (${(totalBytes / (1024 * 1024)).toFixed(2)} MB) exceeded 5 MB budget!`);
  }

  const totalMB = Number((totalBytes / (1024 * 1024)).toFixed(2));
  const flaggedItems = items.filter(it => it.riskFlag);
  const riskAdditionalCount = flaggedItems.filter(it => it.risk === 'مراجعة إضافية').length;
  const riskIdentityCount = flaggedItems.filter(it => it.risk === 'مراجعة الهوية').length;
  const catalog = {
    schema: 1,
    generatedBy: 'scripts/curate-images.mjs',
    maxDimensionPx: MAX_DIM,
    format: 'webp',
    quality: WEBP_QUALITY,
    metadataStripped: true,
    sourceArchiveCrossChecked: true,
    count: items.length,
    totalBytes,
    totalMB,
    excludedSensitiveIds: EXCLUDED_SENSITIVE_IDS,
    recipeMap,
    hobbyMap: HOBBY_MAP,
    riskSummary: {
      attributionReview: items.filter(it => it.risk === 'مراجعة النسبة').length,
      ownerApprovedIdentity: items.filter(it => it.identityApprovedByOwner).length,
      additionalReviewFlagged: riskAdditionalCount,
      identityReviewFlagged: riskIdentityCount
    },
    items
  };

  fs.writeFileSync(OUT_CATALOG_PATH, JSON.stringify(catalog, null, 2) + '\n', 'utf8');

  // Generate ATTRIBUTIONS.md
  const licCounts = {};
  for (const it of items) {
    licCounts[it.license] = (licCounts[it.license] || 0) + 1;
  }

  // Only remove obsolete generated files after the new selection passes validation.
  for (const file of fs.readdirSync(OUT_IMG_DIR, { withFileTypes: true })) {
    if (file.isFile() && /^BD[0-9]{3}\.webp$/.test(file.name) && !selectedSet.has(file.name.slice(0, 5))) {
      fs.unlinkSync(path.join(OUT_IMG_DIR, file.name));
    }
  }

  const lines = [
    '# BloomDay Curated Image Attributions & Asset Ledger',
    '',
    '> **Modifications Notice (CC BY / CC BY-SA):** Every curated image listed below under `public/images/curated/` has been resized proportionally to at most **512 px** on its longest edge (never upscaled), orientation-baked from EXIF into pixels, **stripped of all EXIF, XMP, and ICC metadata chunks**, and transcoded to **WebP (`quality=72`, `method=6`)** by `scripts/curate-images.mjs`. No endorsements by original photographers, brands, or depicted persons are implied.',
    '',
    '## Summary',
    '',
    `- **Curated image count:** ${items.length} (subset of 286 archived assets — raw archive is NOT bundled)`,
    `- **Total curated size:** ${totalMB.toFixed(2)} MB (${totalBytes.toLocaleString('en-US')} bytes) — strictly below the 5 MB budget`,
    '- **Format & metadata:** WebP, max 512 px, quality 72, zero EXIF / XMP / ICC chunks verified via RIFF chunk parser',
    '- **Integrity verification:** Every selected source image SHA-256 verified against `assets.json`, `image-index.json`, and `SHA256SUMS.txt`',
    `- **Recipe coverage:** 20 / 20 recipes (\`R01..R20\`) mapped from \`food/illustrations.csv\` with R11 and R15 overrides (none claimed as \`exact_dish\`; labelled \`reference\` for matching dishes and \`illustration\` for single-ingredient illustrations)`,
    '- **Hobbies coverage:** 10 / 10 hobbies from `06-Product.md` covered',
    `- **Excluded sensitive assets:** ${EXCLUDED_SENSITIVE_IDS.map((id) => `\`${id}\``).join(', ')} (Private Care / Menstrual cup — intentionally excluded from default public bundle per \`README-AR.txt\`)`,
    `- **Flagged risk items requiring owner review before public store launch:** ${flaggedItems.length} (${riskIdentityCount} identity review, ${riskAdditionalCount} additional trademark/person/artwork review)`,
    '',
    '> **Reference Glossary:** Task and kit identifiers (`BD-01..40`, `X01..20`, `06-Product.md`, `README-AR.txt`) refer to BloomDay\'s external lab audit specifications and source archive kit documentation kept outside the app bundle.',
    '',
    '## License Breakdown',
    '',
    '| License | Count | Notes |',
    '|---|---|---|',
    ...Object.entries(licCounts).sort().map(([lic, cnt]) => {
      let note = 'Attribution required (keep credit, license link, and modifications notice).';
      if (lic === 'CC0') note = 'Public domain dedication.';
      else if (lic === 'Public domain') note = 'Public domain per Wikimedia Commons file page (verify locally).';
      else if (lic === 'Generated for BloomDay') note = 'Welcome watercolor supplied and approved by owner Khaled in `BloomDay-Bilingual.zip`.';
      else if (lic.startsWith('CC BY-SA')) note = 'ShareAlike applies to adapted versions of the image itself (kept as separate asset files; review compatibility alongside `LICENSE_OPTIONS.md`).';
      return `| ${mdCell(lic)} | ${cnt} | ${note} |`;
    }),
    '',
    '## Recipe Illustration Mapping (`R01..R20`)',
    '',
    '| Recipe ID | Recipe (AR) | Image ID | File | Match Type | License |',
    '|---|---|---|---|---|---|',
    ...recipeRows.map((r) => {
      const it = items.find((x) => x.id === r.imageId);
      return `| ${r.recipeId} | ${mdCell(r.recipe)} | \`${r.imageId}\` | \`images/curated/${r.imageId}.webp\` | \`${it ? it.matchType : 'illustration'}\` | ${mdCell(it ? it.license : r.license)} |`;
    }),
    '',
    '## Full Curated Asset Table',
    '',
    '| ID | File | Category | Topic | Match | Credit | License | Source URL | Risk | Size (KB) |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...items.map((it) => {
      const src = it.sourceUrl ? `[Commons](${it.sourceUrl})` : 'Generated (local)';
      const lic = it.licenseUrl ? `[${mdCell(it.license)}](${it.licenseUrl})` : mdCell(it.license);
      const review = it.identityApprovedByOwner ? `${it.risk} (owner approved)` : it.risk;
      return `| \`${it.id}\` | \`${it.path}\` | ${mdCell(it.categoryEn)} | ${mdCell(it.topic)} | \`${it.matchType}\` | ${mdCell(it.credit)} | ${lic} | ${src} | ${mdCell(review)} | ${(it.bytes / 1024).toFixed(1)} |`;
    }),
    '',
    '## Pre-Existing Legacy App Assets (Outside Curated Archive — Pending Owner Audit `BD-32`)',
    '',
    '- `public/images/bloomie-avatar.webp`, `calm-sanctuary.webp`, `companion-male.webp`, `print-hero.webp`, `study-hero.webp`, `trophy-bloom.webp`',
    '- `public/images/weather/*.webp` (bundled offline weather icons)',
    '- Local fonts (when bundled offline for `X19`) — verify OFL/license file accompanies every shipped font.',
    '',
    'Owner must record provenance and rights for these pre-existing files before publishing a public open-source license (`LICENSE_OPTIONS.md`).',
    ''
  ];

  fs.writeFileSync(OUT_ATTRIBUTIONS_PATH, lines.join('\n'), 'utf8');
  console.log(`CURATED_OK count=${items.length} bytes=${totalBytes} mb=${totalMB.toFixed(2)} recipes=20/20 hobbies=10/10 flagged=${flaggedItems.length}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
