// Node 24. Local files, injected HTTP responses and no database bindings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import worker from '../worker/src/index.mjs';
import { encryptVaultPayload, decryptVaultPayload } from '../public/js/vault-crypto.js';
import { sendDeveloperHeartbeat } from '../public/js/sync-and-ai.js';
import { loadGalleryCatalog, resolvePlacePhoto, renderPhotoFigureHtml } from '../public/js/travel-planner.js';
import { resolvePaletteReferences } from '../public/js/outfit-style.js';
import { resolvePlayActivityPhoto } from '../public/js/play-hobbies.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, 'public', path), 'utf8');
const pack = name => JSON.parse(read('data/' + name + '.json'));
const gallery = pack('gallery-catalog');
const images = pack('image-catalog');
// The builder also excludes duplicates already shipped in the curated directory.
const excluded = new Set([...gallery.excludedIds.filter(id => gallery.excludedReasons[id] !== 'curated'),
  ...images.excludedSensitiveIds, 'BD130', 'BD199']);
const get = (path, env = {}) => worker.fetch(new Request('https://offline.invalid' + path), env, {});

function checkWebP(path) {
  const buf = readFileSync(join(root, 'public', path));
  assert.equal(buf.toString('latin1', 0, 4), 'RIFF', path);
  assert.equal(buf.toString('latin1', 8, 12), 'WEBP', path);
  assert.equal(buf.readUInt32LE(4) + 8, buf.length, path);
  let pixels = false;
  for (let pos = 12; pos < buf.length;) {
    assert.ok(pos + 8 <= buf.length, path);
    const tag = buf.toString('latin1', pos, pos + 4);
    const length = buf.readUInt32LE(pos + 4);
    assert.ok(!['EXIF', 'XMP ', 'ICCP'].includes(tag), path + ' ' + tag);
    if (['VP8 ', 'VP8L'].includes(tag) && length) pixels = true;
    pos += 8 + length + (length % 2);
    assert.ok(pos <= buf.length, path);
  }
  assert.ok(pixels, path);
}

test('Every WebP has clean chunks, one catalog record, credit and an allowed license', t => {
  const licenses = /^(?:CC BY(?:-SA)? (?:1\.0|2\.0|2\.5|3\.0|4\.0)|CC0|Public domain|Generated for BloomDay)$/;
  for (const folder of ['curated', 'gallery']) {
    const dir = 'images/' + folder + '/';
    const files = readdirSync(join(root, 'public', dir), {recursive:true})
      .filter(name => /\.webp$/i.test(name)).map(name => dir + name.replaceAll('\\', '/'));
    assert.ok(files.length > 0);
    for (const path of files) checkWebP(path);
    const curated = folder === 'curated';
    const rows = curated ? images.items : Object.entries(gallery.items).map(([id, item]) =>
      ({...item, id, path:item.p, credit:item.cr, license:item.l}));
    assert.equal(rows.length, curated ? images.count : gallery.count);
    assert.deepEqual(rows.map(row => row.path).sort(), files.sort());
    for (const row of rows) {
      assert.match(row.id, /^(?:BD|X)\d{3}$/);
      assert.ok(!excluded.has(row.id), row.id);
      assert.doesNotMatch(JSON.stringify(row), /BD130|BD199|مراجعة إضافية/);
      assert.equal(row.path, dir + row.id + '.webp');
      assert.ok(typeof row.credit === 'string' && row.credit.trim(), row.id);
      assert.match(row.license, licenses, row.id);
      assert.ok(!row.riskFlag && !row.additionalReview, row.id);
    }
    if (curated) assert.deepEqual(gallery.curated, Object.fromEntries(rows.map(r => [r.id, r.path])));
    t.diagnostic(files.length + ' ' + folder + ' WebPs');
  }
});

test('Travel places, palette references and play photos resolve or are explicitly excluded', async t => {
  const catalog = await loadGalleryCatalog('data/gallery-catalog.json', async path => new Response(read(path)));
  const skipped = [];
  function check(id, asset) {
    assert.match(id, /^(?:BD|X)\d{3}$/);
    if (excluded.has(id)) {
      assert.ok(!asset, id);
      skipped.push(id);
      return;
    }
    assert.equal(asset?.id, id);
    assert.ok(asset.credit && asset.license, id);
    checkWebP(asset.src);
  }
  const places = Object.values(pack('travel-pack').places);
  const palettes = pack('palettes'), activities = pack('play-pack');
  assert.ok(places.length && palettes.length && activities.length);
  for (const place of places) {
    if (typeof place.photo === 'string' && /^images\/travel\/[A-Z]{2}-[A-Z0-9]+\.webp$/.test(place.photo)) {
      checkWebP(place.photo);
    } else {
      check(place.photo, resolvePlacePhoto(place, catalog));
    }
  }
  for (const palette of palettes) {
    assert.ok(palette.illustrativeReferences.length);
    const assets = resolvePaletteReferences(palette, catalog);
    for (const id of palette.illustrativeReferences) check(id, assets.find(a => a.id === id));
  }
  for (const activity of activities) check(activity.photo, resolvePlayActivityPhoto(activity, catalog));
  t.diagnostic('Excluded references (' + skipped.length + ') ' + skipped.join(', '));
});

test('Travel, outfit and play captions escape hostile metadata in both languages', () => {
  const payload = '<svg onload="alert(1)">&\'';
  const catalog = {curated:{}, items:{X001:{p:'images/gallery/X001.webp', a:payload, t:payload,
    cr:payload, l:payload, lu:'javascript:alert(1)', su:'data:text/html,bad'}}};
  for (const asset of [resolvePlacePhoto({photo:'X001'}, catalog),
    resolvePaletteReferences({illustrativeReferences:['X001']}, catalog)[0],
    resolvePlayActivityPhoto({photo:'X001'}, catalog)]) {
    for (const lang of ['ar','en']) {
      const html = renderPhotoFigureHtml(asset, {lang, labelAr:payload, labelEn:payload});
      assert.equal(html.split('&lt;svg onload=&quot;alert(1)&quot;&gt;&amp;&#39;').length - 1, 1);
      assert.doesNotMatch(html, /<svg|<figcaption|javascript:|data:text|href=/i);
      assert.equal(renderPhotoFigureHtml({...asset, src:payload}), '');
    }
  }
});

test('AES-256-GCM rejects wrong keys, altered ciphertext with a fresh checksum and altered AAD', async () => {
  const id = 'BD-TEST-ONLY-0001';
  const envelope = await encryptVaultPayload(id, {n:1});
  assert.equal(envelope.alg, 'AES-256-GCM');
  assert.deepEqual(await decryptVaultPayload(id, envelope), {n:1});
  await assert.rejects(decryptVaultPayload('BD-TEST-ONLY-0002', envelope), /Invalid vault or Sync ID/);
  const ct = Buffer.from(envelope.ct, 'base64');
  ct[0] ^= 1;
  const sha256 = createHash('sha256').update(ct).update(Buffer.from(envelope.iv, 'base64')).digest('hex');
  await assert.rejects(decryptVaultPayload(id, {...envelope, ct:ct.toString('base64'), sha256}), {name:'OperationError'});
  await assert.rejects(decryptVaultPayload(id, {...envelope, updatedAt:envelope.updatedAt + 1}), {name:'OperationError'});
});

test('Heartbeat strips private fields and section names, developer overview fails closed', async () => {
  const fields = ['chats','memories','notes','cycle','faith','finance'];
  const privateData = Object.fromEntries(fields.map(key => [key, 'private-marker']));
  let sent;
  await sendDeveloperHeartbeat({...privateData, syncId:'BD-TEST-ONLY-0001', localOnly:false,
    sectionSeconds:{...Object.fromEntries(fields.map(key => [key, 10])), travel:12}}, '',
  {consent:{sync:true, telemetry:true}, fetchImpl:async (_, opts) => {
    sent = JSON.parse(opts.body);
    return Response.json({ok:true});
  }});
  assert.equal((await sendDeveloperHeartbeat({syncId:'BD-TEST-ONLY-0001', localOnly:false}, '',
    {consent:{sync:true}, fetchImpl:async () => { throw new Error('must not fetch'); }})).blocked, true);
  assert.deepEqual(sent.sectionSeconds, {travel:12});
  assert.doesNotMatch(JSON.stringify(sent), /private-marker/);
  for (const key of fields) assert.ok(!Object.hasOwn(sent, key));
  for (const env of [{}, {BLOOMDAY_ADMIN_TOKEN:'offline-fixture'}]) {
    assert.equal((await get('/api/admin/developer-overview', env)).status, 401);
  }
});

test('FX rejects URL inputs locally and never invents missing or invalid rates', async t => {
  let rows = [];
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json(rows));
  const fx = async query => (await get('/api/fx?' + query, {BLOOM_LOCAL_ONLY:'false', BLOOM_EXTERNAL_MEDIA:'true'})).json();
  const unavailable = {ok:false, available:false, rates:{}};
  for (const query of ['base=https://localhost', 'symbols=EUR,127.0.0.1', 'base=USD%26url%3Dhttps://example.org']) {
    assert.deepEqual(await fx(query), unavailable);
  }
  assert.equal(mock.mock.callCount(), 0);
  const query = 'base=USD&symbols=EUR&url=https://example.org';
  for (const rate of [null, 0, -1, '1']) {
    rows = [{base:'USD', quote:'EUR', rate}];
    assert.deepEqual(await fx(query), unavailable);
  }
  rows = [{base:'USD', quote:'EUR', rate:0.9}];
  assert.deepEqual(await fx('base=USD&symbols=EUR,EGP'), unavailable);
  assert.deepEqual((await fx(query)).rates, {EUR:0.9});
  for (const call of mock.mock.calls) {
    assert.match(String(call.arguments[0]), /^https:\/\/api\.frankfurter\.dev\/v2\/rates\?base=USD&quotes=EUR(?:,EGP)?$/);
  }
});

test('Global browser security headers are enforced', () => {
  const headers = read('_headers').split(/\r?\n(?=\S)/)[0].split(/\r?\n/).map(line => line.trim());
  assert.equal(headers[0], '/*');
  for (const header of ['Permissions-Policy: camera=(), geolocation=()', 'X-Content-Type-Options: nosniff',
    'X-Frame-Options: SAMEORIGIN', 'Referrer-Policy: strict-origin-when-cross-origin']) {
    assert.ok(headers.includes(header), header);
  }
});

test('No credential patterns in install markup or JS/MJS sources', () => {
  const secret = /(?:AIza|gsk_|gh[pousr]_|github_pat_|sk-(?:or-v1-|proj-)?)[\w-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|AKIA[A-Z0-9]{16}|Bearer\s+[\w.-]{32,}/;
  function scan(dir) {
    for (const entry of readdirSync(dir, {withFileTypes:true})) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && !['.git','node_modules','.gradle','Pods','build','.wrangler'].includes(entry.name)) scan(path);
      if (entry.isFile() && /\.m?js$/i.test(entry.name)) assert.ok(!secret.test(readFileSync(path, 'utf8')), path);
    }
  }
  scan(root);
  assert.ok(!secret.test(read('install.html')), 'install.html');
});

test('Direct install has bilingual platform instructions and fixed GitHub assets', () => {
  const html = read('install.html');
  for (const [id, ar, en] of [
    ['android', /حمّلي ملف APK/, /Download APK/i],
    ['ios', /Safari[\s\S]*إضافة إلى الشاشة الرئيسية/, /Safari[\s\S]*Add to Home Screen/i],
    ['windows', /النسخة المحمولة/, /portable/i],
    ['web', /تطبيق ويب/, /Install web app/i]
  ]) {
    const block = html.split('id="' + id + '"')[1]?.split(/<\/(?:section|article)>/)[0];
    assert.ok(block, id);
    if (id === 'windows') assert.match(block, /Install-BloomDay\.bat/);
    for (const [lang, pattern] of [['ar',ar], ['en',en]]) {
      const labels = [...block.matchAll(/<(\w+)\b[^>]*lang="(ar|en)"[^>]*>(.*?)<\/\1>/gs)];
      assert.match(labels.filter(m => m[2] === lang).map(m => m[3]).join(' '), pattern);
    }
  }
  const mac = html.split('id="macos"')[1]?.split(/<\/(?:section|article)>/)[0];
  assert.match(mac || '', /macOS/i);
  assert.match(html, /<svg\b[^>]*aria-labelledby="scan"[^>]*>\s*(?:<rect\b[^>]*>\s*)?<path\b[^>]*d="[^"]{500,}"[^>]*>\s*<\/svg>\s*<figcaption id="scan">/i);
  const links = [...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
  const base = 'https://github.com/khaledwalid164-dev/bloomday/releases/download/v10.0.1/';
  const assets = [
    'BloomDay-v10.0.1-installable.apk', 'BloomDay-v10.0.1-windows-portable.zip',
    'BloomDay-v10.0.1-playstore.aab', 'BloomDay-v10.0.1-ios-simulator.zip',
    'BloomDay-v10.0.1-ota-web.zip', 'SHA256SUMS.txt'
  ];
  assert.deepEqual(links.filter(url => /releases\/download|\.apk|\.zip/i.test(url)).sort(), assets.map(a => base + a).sort());
  assert.doesNotMatch(html, /location\s*(?:\.\s*search|\[\s*['"]search['"]\s*\])|URLSearchParams/i);
  assert.doesNotMatch(html, /location\s*\.\s*href|document\.(?:URL|documentURI)|\.href\s*=|setAttribute\(\s*['"]href['"]/i);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=\s*['"]?(?:https?:|\/\/|data:)|fonts\.(?:googleapis|gstatic)\.com|(?:@import|url\()\s*['"]?(?:https?:)?\/\//i);
  assert.match(read('index.html'), /<link\b(?=[^>]*rel="apple-touch-icon")(?=[^>]*href="\/?icons\/apple-touch-icon\.png")[^>]*>/i);
});
