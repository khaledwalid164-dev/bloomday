// Run explicitly after deployment. Never contact production during node --test.
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const origin = 'https://bloomday-api.khaledwalid164.workers.dev';
const minor = { dataClass:'public', audienceAge:'minor_or_unknown' };
const adult = { dataClass:'public', audienceAge:'adult_18_plus' };
const policy = 'camera=(), geolocation=()';
const nonempty = value => Array.isArray(value) && value.length > 0;
function requireCheck(condition, message) {
  if (!condition) throw Error(message);
}

async function request(path, payload, status=200) {
  const body = payload && JSON.stringify(payload);
  requireCheck(path.startsWith('/') && !path.startsWith('//') && !/syncid/i.test(path + (body || '')), 'Unsafe request');
  const response = await fetch(origin + path, {
    redirect:'error', cache:'no-store', signal:AbortSignal.timeout(90000),
    method:body ? 'POST' : 'GET', body,
    headers:body ? {'content-type':'application/json'} : {}
  });
  requireCheck(response.status === status, path+' HTTP '+response.status);
  return response;
}
async function json(path, payload) {
  return (await request(path,payload)).json();
}
function header(response, key, expected) {
  requireCheck(response.headers.get(key) === expected, key);
}
async function manifest() {
  return JSON.parse(await readFile(new URL('../public/ota/manifest.json',import.meta.url),'utf8'));
}
async function chat(context, lang, prompt, providers) {
  const result = await json('/api/ai',{...context,lang,prompt});
  requireCheck(result.ok === true && providers.includes(result.source), 'Expected live provider');
  return result.source;
}
let studyReadOnly = false;
const checks = [
  ['home', async()=>{
    const r=await request('/');
    header(r,'permissions-policy',policy);
    header(r,'x-content-type-options','nosniff');
    header(r,'x-frame-options','SAMEORIGIN');
    header(r,'referrer-policy','strict-origin-when-cross-origin');
  }],
  ['privacy', async()=>{
    const r=await request('/privacy.html');
    header(r,'permissions-policy',policy);
    const html=await r.text();
    requireCheck(html.includes('v6.1.0') && html.includes('khaledwalid164@gmail.com') &&
      !html.includes('bloomday@khaled.app'),'Privacy version or contact');
  }],
  ['health', async()=>{
    const h=await json('/api/health');
    requireCheck(h.ok===true && h.version==='6.1' && h.permissionsPolicy===true,'Health flags');
    // Both study handlers currently increment ai_global_usage_daily even for anonymous requests.
    studyReadOnly = h.db===false || h.anonymousStudyReadOnly===true;
  }],
  ['admin', async()=>{ await request('/api/admin/feedback-summary',undefined,401); }],
  ['manifest', async()=>{
    const m=await json('/api/ota/manifest');
    const local=await manifest();
    requireCheck(m.version==='6.1.0' && m.minNativeVersionCode===610 &&
      /^[a-f0-9]{64}$/.test(m.sha256) && m.sha256===local.sha256,'OTA metadata');
  }],
  ['bundle', async()=>{
    const m=await manifest();
    const bytes=Buffer.from(await (await request('/ota/bloomday-web.zip')).arrayBuffer());
    requireCheck(bytes.length===m.sizeBytes,'Bundle size');
    requireCheck(createHash('sha256').update(bytes).digest('hex')===m.sha256,'Bundle SHA-256');
  }],
  ['hobby', async()=>{
    const r=await request('/images/curated/BD222.webp');
    requireCheck(r.headers.get('content-type')?.split(';')[0]==='image/webp','WebP MIME');
  }],
  ['geocode', async()=>{
    requireCheck(nonempty((await json('/api/geocode?q=Cairo&lang=ar')).results),'No Cairo results');
  }],
  ['weather', async()=>{
    const w=await json('/api/weather?lat=30.0&lon=31.2&tz=Africa/Cairo');
    requireCheck(Array.isArray(w.daily) && w.daily.length>=5,'Short forecast');
  }],
  ['minor AI', ()=>chat(minor,'ar','اقترحي طريقة بسيطة لتنظيم وقت القراءة.',['groq','openrouter'])],
  ['adult AI', ()=>chat(adult,'en','Suggest a short reading routine.',
    ['gemini','groq','openrouter','freellmapi','cohere','zai','workers-ai','cloudflare'])],
  ['research', async()=>{
    const r=await json('/api/research/public',{topic:'general',query:'Pomodoro technique',lang:'en'});
    requireCheck(r.ok===true && nonempty(r.items),'No research items');
  }],
  ['study', async()=>{
    requireCheck(studyReadOnly,'Blocked: anonymous study may write D1 quota counters');
    const input={...minor,lang:'en',sources:[{id:'s1',kind:'text',title:'Water cycle',mimeType:'text/plain',
      text:'Sunlight heats water and causes evaporation. Liquid water turns into water vapor. As the vapor cools it condenses into tiny droplets that form clouds. Rain carries water back to the ground.'}]};
    const [a,q]=await Promise.all([
      json('/api/study/analyze',{...input,goal:'Make flashcards about evaporation and condensation.'}),
      json('/api/study/ask',{...input,question:'What causes evaporation? Cite source [1] in your answer.'})
    ]);
    requireCheck(a.ok===true && nonempty(a.analysis?.flashcards ?? a.flashcards),'No flashcards');
    requireCheck(q.ok===true && typeof q.answer==='string' && q.answer.includes('[1]'),'Missing citation');
  }],
  ['speech', async()=>{
    const r=await json('/api/tts',{...adult,lang:'ar',gender:'female',text:'صباح الخير، لنبدأ القراءة.'});
    requireCheck(r.ok===true && typeof r.audioBase64==='string' &&
      Buffer.from(r.audioBase64,'base64').subarray(0,4).equals(Buffer.from('RIFF')),'Missing RIFF audio');
  }]
];

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const results=[];
  for (const [name,check] of checks) {
    try {
      const source=await check();
      results.push({name,status:'PASS',source});
    } catch (error) {
      results.push({name,status:'FAIL',reason:error.message.slice(0,120)});
    }
  }
  const passed=results.filter(r=>r.status==='PASS').length;
  console.log(JSON.stringify({passed,total:checks.length,results},null,2));
  process.exitCode=passed===14 && checks.length===14 ? 0 : 1;
}
