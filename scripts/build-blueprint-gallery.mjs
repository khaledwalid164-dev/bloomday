import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const config = {
  lab: 'E:/AI-Workspace/BloomDay-Lab/run-20261227',
  generatedBy: 'scripts/build-blueprint-gallery.mjs',
};

const python = String.raw`
import hashlib, io, json, re, sys, zipfile
from collections import Counter
from pathlib import Path
from PIL import Image, ImageOps

config = json.load(sys.stdin)
lab = Path(config['lab'])
blueprint = lab / 'blueprint/BloomDay'
public = Path('public')
gallery = public / 'images/gallery'
catalog = json.loads((public / 'data/image-catalog.json').read_bytes())
curated = {row['id']: row['path'] for row in catalog['items']}
existing = {p.stem for p in (public / 'images/curated').glob('*.webp')}
if (set(curated) != existing or len(curated) != catalog['count']
        or any(p != f'images/curated/{i}.webp' for i, p in curated.items())):
    raise ValueError('Curated catalog and files disagree')

def exclusion(row):
    # Reviewed facade, Holger Uwe Schmitt, CC BY-SA 4.0. Re-review any replacement.
    reviewed = (row['id'] == 'BD229' and row.get('sha256') ==
                '506af50808176a5d52dbaca8ee887ba2a0a4d59540d017f98822c94710e29f5c')
    if row['risk'] == 'مراجعة إضافية' and not reviewed:
        return 'additionalReview'
    if row['id'] in ('BD130', 'BD199'):
        return 'blockedId'
    if row['id'] in curated:
        return 'curated'
    if not (row.get('credit') or '').strip():
        return 'missingCredit'
    if not re.fullmatch(r'CC0|Public domain|CC BY(?:-SA)?(?: [1-4]\.\d)?|مولّدة للمشروع',
                        (row.get('license') or '').strip()):
        return 'missingOrDisallowedLicense'

def verify(data, photo):
    if (data[:4] != b'RIFF' or data[8:12] != b'WEBP'
            or int.from_bytes(data[4:8], 'little') + 8 != len(data)):
        raise ValueError(f'{photo}: invalid WebP')
    pos = 12
    while pos < len(data):
        if pos + 8 > len(data) or data[pos:pos+4] in (b'EXIF', b'XMP ', b'ICCP'):
            raise ValueError(f'{photo}: truncated chunk or forbidden metadata')
        size = int.from_bytes(data[pos+4:pos+8], 'little')
        pos += 8 + size + (size & 1)
    with Image.open(io.BytesIO(data)) as check:
        check.load()
        if pos != len(data) or check.getexif():
            raise ValueError(f'{photo}: malformed chunks or EXIF')
        return check.size

def encode(raw, dim, quality):
    with Image.open(io.BytesIO(raw)) as original:
        im = ImageOps.exif_transpose(original)
        mode = 'RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB'
        im = im.convert(mode)
        im.thumbnail((dim, dim), Image.Resampling.LANCZOS)
        clean = Image.new(mode, im.size)
        clean.paste(im)
        output = io.BytesIO()
        clean.save(output, 'WEBP', quality=quality, method=6)
        return output.getvalue()

with zipfile.ZipFile(lab / 'archives/BloomDay-Blueprint.zip') as archive:
    def manifest(name):
        data = (blueprint / name).read_bytes()
        if data != archive.read('BloomDay/' + name):
            raise ValueError('Archive differs from local ' + name)
        return data

    sums = {}
    for line in manifest('SHA256SUMS.txt').decode('utf-8-sig').splitlines():
        digest, name = line.split('  ', 1)
        if name in sums:
            raise ValueError('Duplicate checksum: ' + name)
        sums[name] = digest
    source = manifest('Catalog/photos.json')
    if hashlib.sha256(source).hexdigest() != sums['Catalog/photos.json']:
        raise ValueError('Catalog SHA-256 mismatch')
    rows = json.loads(source)
    if len(rows) != 584 or len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Unexpected Blueprint inventory')
    excluded, eligible = {}, []
    for row in rows:
        photo = row['id']
        if not re.fullmatch(r'(BD|X)[0-9]{3}', photo) or Path(row['path']).stem != photo:
            raise ValueError('Invalid image ID or path')
        reason = exclusion(row)
        if reason:
            excluded[photo] = reason
        else:
            eligible.append(row)

    # Hold only compressed outputs until the entire batch passes verification.
    for dim, quality in [(480, 68), (420, 64)]:
        outputs, items = {}, {}
        for row in eligible:
            photo, name = row['id'], row['path']
            raw = archive.read('BloomDay/' + name)
            digest = hashlib.sha256(raw).hexdigest()
            if digest != sums[name] or (row.get('sha256') and digest != row['sha256']):
                raise ValueError(f'{photo}: source SHA-256 mismatch')
            data = encode(raw, dim, quality)
            w, h = verify(data, photo)
            outputs[photo] = data
            items[photo] = dict(p=f'images/gallery/{photo}.webp', w=w, h=h, b=len(data),
                c=row['category'], t=row['topic'], a=row['description'], cr=row['credit'],
                l=row['license'], lu=row.get('licenseUrl') or '', su=row.get('page') or row.get('source') or '')
        total = sum(map(len, outputs.values()))
        if total <= 18_000_000:
            break
    else:
        raise ValueError(f'Gallery still exceeds budget: {total} bytes')

result = dict(schema=1, generatedBy=config['generatedBy'], maxDim=dim, quality=quality,
    count=len(items), curatedCount=len(curated), totalCleanPhotos=len(items)+len(curated),
    totalBytes=total, excludedIds=list(excluded), excludedReasons=excluded,
    items=items, curated=curated)
payload = json.dumps(result, ensure_ascii=False, separators=(',', ':')).encode()
lines = ['# BloomDay Blueprint gallery credits', '',
    f'All {len(items)} images were orientation-corrected and resized to at most {dim} px, '
    f'encoded as WebP at quality {quality}, and stripped of EXIF, XMP and ICC metadata. '
    'These modifications apply to CC BY and CC BY-SA works. Adaptations of CC BY-SA '
    'works retain the corresponding ShareAlike license linked below.', '',
    '| ID | Category | Topic | Credit | License | Source URL | KB (1,000 bytes) |',
    '| --- | --- | --- | --- | --- | --- | ---: |']
for photo, item in items.items():
    license = item['l']
    if item['lu']:
        license = f"[{license}](<{item['lu']}>)"
    cells = [photo, item['c'], item['t'], item['cr'], license, item['su'], f"{item['b']/1000:.3f}"]
    lines.append('| ' + ' | '.join(' '.join(c.splitlines()).replace('|', r'\|') for c in cells) + ' |')

gallery.mkdir(exist_ok=True)
for path in gallery.glob('*.webp'):
    if path.stem not in outputs:
        raise ValueError(f'Unexpected stale gallery file: {path}')
for photo, data in outputs.items():
    (gallery / f'{photo}.webp').write_bytes(data)
(public / 'data/gallery-catalog.json').write_bytes(payload)
Path('GALLERY_ATTRIBUTIONS.md').write_bytes(('\n'.join(lines) + '\n').encode())
print(f'Gallery={len(items)} curated={len(curated)} total={len(items)+len(curated)} '
      f'bytes={total} catalog={len(payload)} maxDim={dim} quality={quality} excluded={Counter(excluded.values())}')
`;

const child = spawnSync('python', ['-B', '-X', 'utf8', '-c', python], {
  cwd: resolve(import.meta.dirname, '..'),
  input: JSON.stringify(config),
  stdio: ['pipe', 'inherit', 'inherit'],
});
if (child.error) throw child.error;
process.exitCode = child.status ?? 1;
