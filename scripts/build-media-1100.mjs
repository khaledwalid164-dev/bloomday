import { spawnSync } from 'node:child_process';

const python = String.raw`
import hashlib, html, io, json, re, zipfile
from pathlib import Path
from urllib.parse import unquote, urlsplit
from PIL import Image, ImageOps, __version__

if __version__ != '12.0.0':
    raise RuntimeError('Expected Pillow 12.0.0')
labels = 'Kitchen & Recipes|Nutrition & Ingredients|Water & Drinks|Egypt Travel|Algeria Travel|India Travel|Bangladesh Travel|Habits & Progress|Study & Review|Visual Science|Personal Care|Wardrobe & Colors|Money & Currencies|Walking & Fitness|Sleep & Calm|Arts & Hobbies|Games & Play|Weather & Seasons|Faith & Reading|Voice & Assistant|Balcony Garden|Pet Care|Sky Journal|Birding Log|Zero Waste|Home Reset|Photo School|Music Practice|Errands Planner|Home DIY'.split('|')
public = Path('public')
folder = public / 'images/media1100'
archive = Path('E:/AI-Workspace/BloomDay-Lab/run-20261227/archives/BloomDay-1100.zip')

def keys(url, digest):
    if url:
        yield url
        page = urlsplit(url)
        if page.hostname == 'commons.wikimedia.org':
            path = unquote(page.path).replace('_', ' ')
            if path.startswith('/wiki/File:'):
                yield path
    if digest:
        yield digest

existing = {}
for name in ('image', 'gallery'):
    rows = json.loads((public / f'data/{name}-catalog.json').read_bytes())['items']
    for r in rows if isinstance(rows, list) else rows.values():
        path = r.get('path') or r['p']
        if Path(path).stem in ('BD130', 'BD199'):
            continue
        for key in keys(r.get('sourceUrl') or r.get('su'), r.get('decoded_rgb_sha256')):
            existing.setdefault(key, path)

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
        clean.save(output, 'WEBP', quality=quality, method=5)
        return output.getvalue()

def cell(value):
    return html.escape(value, quote=False).replace('|', '&#124;').replace('\n', ' ')

with zipfile.ZipFile(archive) as z:
    rows = json.loads(z.read('BloomDay-Credits.json').decode('utf-8-sig'))['items']
    rows.sort(key=lambda r: r['code'])
    if [r['code'] for r in rows] != [f'BD-{i:04}' for i in range(1, 1101)]:
        raise ValueError('Expected BD-0001 through BD-1100 exactly once')
    sections, items, pending = {}, {}, {}
    heading = '## BloomDay-1100 Media Library'
    credits = [heading, '', 'Wikimedia Commons photographs, resized and converted to WebP. Each image retains its listed license. Reused images link to their existing local files.', '',
               '| Code | Photo | Creator | License | Local image |', '|---|---|---|---|---|']
    for r in rows:
        code, sec, src, rights = r['code'], r['sec'], r['source'], r['rights']
        section = sections.setdefault(sec, dict(ar=r['section'], en=labels[int(sec)-1], ids=[]))
        if section['ar'] != r['section']:
            raise ValueError('Inconsistent section ' + sec)
        section['ids'].append(code)
        candidates = [*keys(src['page'], r['integrity']['decoded_rgb_sha256']), src['original']]
        path = next((existing[k] for k in candidates if k in existing), None)
        if path:
            w, h = verify((public / path).read_bytes(), code)
        else:
            path = f'images/media1100/{code}.webp'
            pending[code] = r
            w = h = 0
        artist = rights.get('Artist') or rights.get('Credit') or 'Unknown'
        lic, lu = rights['LicenseShortName'], rights['LicenseUrl']
        su = 'https://commons.wikimedia.org/?curid=' + str(int(src['page_id']))
        # Store CC paths relative to their fixed HTTPS host. Keep other links absolute.
        items[code] = dict(p=path,w=w,h=h,s=sec,ar=r['ar'],cap=r['caption'],cr=artist,
                           l=lic,lu=lu.removeprefix('https://creativecommons.org'),su=su)
        credits.append(f"| {code} | [{cell(src['title'])}](<{src['page']}>) | {cell(artist)} | [{cell(lic)}](<{lu}>) | [{Path(path).stem}](public/{path}) |")
    if set(sections) != {f'{i:02}' for i in range(1,31)}:
        raise ValueError('Expected 30 sections')
    for dim, quality in [(480,64), (420,60)]:
        outputs = {}
        for code, r in pending.items():
            raw = z.read(r['file'])
            if hashlib.sha256(raw).hexdigest() != r['integrity']['optimized_file_sha256']:
                raise ValueError('Source checksum mismatch ' + code)
            data = encode(raw, dim, quality)
            w,h = verify(data, code)
            items[code].update(w=w,h=h)
            outputs[code] = data
        total = sum(map(len, outputs.values()))
        if total <= 24_000_000:
            break
    else:
        raise ValueError('Media exceeds 24 MB')
    largest = max(map(len, outputs.values()))
    if largest >= 150_000:
        raise ValueError('Individual WebP exceeds limit')

catalog = dict(schema=1,version='8.0.0',count=len(rows),uniqueWebpCount=len(outputs),
               dedupedCount=len(rows)-len(outputs),totalBytes=total,sections=sections,items=items)
payload = json.dumps(catalog, ensure_ascii=False, separators=(',',':')).encode()
folder.mkdir(parents=True, exist_ok=True)
for code, data in outputs.items():
    (folder / (code + '.webp')).write_bytes(data)
for old in folder.glob('BD-????.webp'):
    if re.fullmatch(r'BD-[0-9]{4}', old.stem) and old.stem not in outputs:
        old.unlink()
(public / 'data/media-1100.json').write_bytes(payload)
doc = Path('GALLERY_ATTRIBUTIONS.md')
prefix = doc.read_bytes().split(heading.encode(), 1)[0].rstrip()
doc.write_bytes(prefix + b'\n\n' + '\n'.join(credits).encode() + b'\n')
print(len(items), 'indexed,', len(outputs), 'new,', len(rows)-len(outputs), 'reused,',
      total, 'bytes, largest', largest, 'catalog', len(payload), 'metadata chunks 0', dim, quality)
`;
const result = spawnSync('python', ['-B', '-X', 'utf8', '-c', python], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
