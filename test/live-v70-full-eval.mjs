// Explicit post-deploy probe. No sync, heartbeat, study, feedback or user writes.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const origin = 'https://bloomday-api.khaledwalid164.workers.dev';
const adult = {dataClass:'public', audienceAge:'adult_18_plus'};
const minor = {dataClass:'public', audienceAge:'minor_or_unknown'};
const postRoutes = new Set(['/api/ai','/api/research/public','/api/tts']);

async function request(path, payload, status = 200) {
  const body = JSON.stringify(payload);
  assert.ok(path.startsWith('/') && !path.startsWith('//') && !/syncid/i.test(path + (body || '')));
  if (body) assert.ok(postRoutes.has(path));
  const response = await fetch(origin + path, {
    method:body ? 'POST' : 'GET', body, redirect:'error', cache:'no-store',
    headers:body ? {'content-type':'application/json'} : {}, signal:AbortSignal.timeout(90000)
  });
  assert.equal(response.status, status, path + ' HTTP ' + response.status);
  return response;
}
const json = async (path, payload) => (await request(path,payload)).json();
async function chat(context, allowedProviders) {
  const allowed = Array.isArray(allowedProviders) ? new Set(allowedProviders) : new Set([allowedProviders]);
  const r = await json('/api/ai',{...context,lang:'en',prompt:'Suggest one short reading routine.'});
  assert.ok(r.ok === true && allowed.has(r.source), `Expected one of [${[...allowed].join(',')}], got ${r.source}`);
  assert.notEqual(r.source, 'local-fallback', 'Must serve live AI provider, not local-fallback');
}

let published;
const checks = {
  async home() {
    const r = await request('/');
    assert.match(await r.text(), /BloomDay/i);
    assert.equal(r.headers.get('permissions-policy'),'camera=(), geolocation=()');
  },
  async install() {
    const options = {redirect:'manual', cache:'no-store', signal:AbortSignal.timeout(90000)};
    let r = await fetch(origin + '/install', options);
    if (r.status === 404) r = await fetch(origin + '/install.html', options);
    if (r.status === 307) {
      const target = new URL(r.headers.get('location'), origin);
      assert.equal(target.origin, origin);
      assert.ok(['/install', '/install.html'].includes(target.pathname) && !target.search);
      r = await request(target.pathname);
    }
    assert.equal(r.status, 200);
    const html = await r.text();
    for (const [id, pattern] of [['android', /Android[\s\S]*APK/i], ['ios', /Safari[\s\S]*Add to Home Screen/i],
      ['windows', /Windows[\s\S]*portable/i], ['macos', /macOS/i]]) {
      const section = html.split('id="' + id + '"')[1]?.split(/<\/(?:section|article)>/)[0];
      assert.ok(section && pattern.test(section), 'Missing install instructions for ' + id);
      if (id === 'windows') assert.match(section, /Install-BloomDay\.bat/);
    }
    assert.match(html, /<svg\b[^>]*aria-labelledby="scan"[^>]*>\s*(?:<rect\b[^>]*>\s*)?<path\b[^>]*d="[^"]{500,}"[^>]*>\s*<\/svg>\s*<figcaption id="scan">/i);
    const base = 'https://github.com/khaledwalid164-dev/bloomday/releases/download/v12.0.0/';
    const links = [...html.matchAll(/\bhref\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
    for (const asset of ['BloomDay-v12.0.0-installable.apk', 'BloomDay-v12.0.0-windows-portable.zip']) {
      assert.ok(links.includes(base + asset), 'Missing release link for ' + asset);
    }
  },
  async galleryImage() {
    const r = await request('/images/gallery/X001.webp');
    assert.match(r.headers.get('content-type') || '', /^image\/webp\b/i);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
    assert.equal(bytes.toString('latin1', 8, 12), 'WEBP');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  },
  async media1100Image() {
    const r = await request('/images/media1100/BD-0001.webp');
    assert.match(r.headers.get('content-type') || '', /^image\/webp\b/i);
    const bytes = Buffer.from(await r.arrayBuffer());
    assert.equal(bytes.toString('latin1', 0, 4), 'RIFF');
    assert.equal(bytes.toString('latin1', 8, 12), 'WEBP');
    assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  },
  async privacy() {
    const response = await fetch(origin + '/privacy.html', {
      method:'GET', redirect:'follow', cache:'no-store', signal:AbortSignal.timeout(90000)
    });
    assert.equal(response.status, 200, '/privacy.html HTTP ' + response.status);
    assert.ok(response.url.startsWith(origin + '/privacy'), 'unexpected redirect ' + response.url);
    const html = await response.text();
    for (const pattern of [/v12\.0\.0/, /vault/i, /AES-256-GCM/, /end-to-end encryption/i,
      /developer telemetry/i, /visible seconds/i, /never includes chats, memories/i]) {
      assert.ok(pattern.test(html), 'Missing notice ' + pattern);
    }
  },
  async health() {
    const h = await json('/api/health');
    assert.equal(h.version,'10.0');
    for (const flag of ['ok','e2eeVault','developerTelemetryScoped','fxRates']) assert.equal(h[flag],true,flag);
  },
  feedback: () => request('/api/admin/feedback-summary',undefined,401),
  overview: () => request('/api/admin/developer-overview',undefined,401),
  async manifest() {
    const r = await request('/api/ota/manifest');
    published = await r.json();
    assert.match(r.headers.get('cache-control') || '', /(?:^|,)\s*no-store\s*(?:,|$)/i);
    assert.equal(published.version,'12.0.0');
    assert.equal(published.minNativeVersionCode,1200);
    assert.match(published.sha256,/^[a-f0-9]{64}$/);
    assert.ok(Number.isSafeInteger(published.sizeBytes) && published.sizeBytes > 0);
    const local = JSON.parse(readFileSync(new URL('../public/ota/manifest.json',import.meta.url),'utf8'));
    assert.equal(published.sha256,local.sha256);
    assert.equal(published.sizeBytes,local.sizeBytes);
  },
  async bundle() {
    const bytes = Buffer.from(await (await request('/ota/bloomday-web.zip')).arrayBuffer());
    assert.ok(published,'Manifest unavailable');
    assert.equal(bytes.length,published.sizeBytes);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),published.sha256);
  },
  async fx() {
    const r = await json('/api/fx?base=USD&symbols=EGP,EUR');
    assert.ok(r.ok === true && r.base === 'USD');
    for (const code of ['EGP','EUR']) assert.ok(Number.isFinite(r.rates?.[code]) && r.rates[code]>0,code);
  },
  async geocode() {
    const {results} = await json('/api/geocode?q=Cairo&lang=ar');
    assert.ok(Array.isArray(results) && results.length);
  },
  async weather() {
    const {daily} = await json('/api/weather?lat=30.0&lon=31.2&tz=Africa/Cairo');
    assert.ok(Array.isArray(daily) && daily.length >= 5);
  },
  minor: () => chat(minor, ['groq', 'openrouter', 'zai', 'cohere', 'freellmapi']),
  adult: () => chat(adult, ['gemini', 'groq', 'openrouter', 'zai', 'cohere', 'freellmapi']),
  async research() {
    const r = await json('/api/research/public',{topic:'general',query:'Pomodoro technique',lang:'en'});
    assert.ok(r.ok === true && Array.isArray(r.items) && r.items.length);
  },
  async tts() {
    const r = await json('/api/tts',{...adult,lang:'ar',gender:'female',text:'صباح الخير'});
    assert.ok(r.ok === true && typeof r.audioBase64 === 'string');
    const bytes = Buffer.from(r.audioBase64,'base64');
    assert.ok(bytes.length > 44 && bytes.toString('latin1',0,4)==='RIFF' && bytes.toString('latin1',8,12)==='WAVE');
  },
  async image() {
    const r = await request('/images/curated/BD222.webp');
    assert.match(r.headers.get('content-type') || '', /^image\/webp\b/i);
    assert.equal(Buffer.from(await r.arrayBuffer()).toString('latin1',8,12),'WEBP');
  },
  async ttsOversize413() {
    await request('/api/tts', { ...adult, lang: 'en', text: 'A'.repeat(1300) }, 413);
  },
  async aiOversize413() {
    await request('/api/ai', { ...adult, lang: 'en', prompt: 'X'.repeat(70 * 1024) }, 413);
  },
  async botProbe404() {
    await request('/.env', undefined, 404);
  }
};

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const [name, check] of Object.entries(checks)) {
    try {
      await check();
      console.log('PASS',name);
    } catch (error) {
      console.error('FAIL',name,error.message.slice(0,120));
      process.exitCode = 1;
    }
  }
}
