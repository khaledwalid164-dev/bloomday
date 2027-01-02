// Run explicitly with Node 22.13+ on Windows. No npm dependencies.
// BloomDay v10.0 Comprehensive E2E Suite (ar-390, en-390, ar-1280, en-1280) + 18+ mobile 390x844 screenshots.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile, rm, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, parse, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';

const candidate = dirname(dirname(fileURLToPath(import.meta.url)));
const repoRootDrive = parse(candidate).root;
const lab = process.env.BLOOMDAY_LAB_ROOT || resolve(candidate, '..', '..', 'BloomDay-Lab', 'run-20261227');
const braveCandidates = [
  process.env.BLOOMDAY_BROWSER_BIN,
  process.env.CHROME_BIN,
  join(repoRootDrive, 'Programs', 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'),
  process.env.PROGRAMFILES && join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
  process.env['PROGRAMFILES(X86)'] && join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].filter(Boolean);
const brave = braveCandidates.find(p => existsSync(p)) || braveCandidates[0] || 'chromium';
const cli = process.env.AGENT_BROWSER_CLI || resolve(candidate, '..', '..', 'bin', process.platform === 'win32' ? 'agent-browser.cmd' : 'agent-browser');
const tmp = process.env.BLOOMDAY_TMP_DIR || (existsSync(lab) ? join(lab, 'tmp') : join(tmpdir(), 'bloomday-space-e2e')), profile = join(tmp, 'space-e2e-profile');
const shotDir = join(tmp, 'v100', 'screenshots');
const db = join(tmp, 'space-e2e-db.sqlite');
const files = ['', '-wal', '-shm', '-journal'].map(s => db + s);
const output = process.env.BLOOMDAY_E2E_OUTPUT || (existsSync(lab) ? join(lab, 'results', 'candidate', 'space-ui-e2e.json') : join(tmp, 'space-ui-e2e.json'));
const report = { started: new Date(), version: '10.0.0', flows: {}, screenshots: [], externalRequests: [], consoleErrors: [], pageErrors: [], failures: [] };
const env = { SystemRoot: process.env.SystemRoot, PATH: process.env.PATH, TEMP: tmp, TMP: tmp,
  USERPROFILE: profile, HOME: profile, LOCALAPPDATA: profile, APPDATA: profile,
  AGENT_BROWSER_NO_VERSION_CHECK: '1', AGENT_BROWSER_PROFILE: profile,
  AGENT_BROWSER_SOCKET_DIR: join(profile,'sockets'), AGENT_BROWSER_EXECUTABLE_PATH: brave };
for (const k of ['DOWNLOAD_PATH','SCREENSHOT_DIR','FLOWS_DIR']) env['AGENT_BROWSER_'+k] = join(profile,k);
let browser, server, cdp, port, ownsProfile = false, ownsDb = false, usedAgent = false;

async function until(fn, label, ms = 20000) {
  const end = Date.now()+ms;
  do {
    const value = await fn();
    if (value) return value;
    await delay(80);
  } while (Date.now()<end);
  throw Error('Timeout: '+label);
}
const exited = child => child.exitCode !== null || child.signalCode !== null;
function start(binary, args, options = {}) {
  const child = spawn(binary, args, { cwd:candidate, env, windowsHide:true, stdio:'ignore', ...options });
  child.on('error', e => child.failure = e);
  return child;
}
function alive(child) {
  if (child.failure) throw child.failure;
  if (exited(child)) throw Error('Exited early: '+child.spawnfile+' '+child.exitCode);
}
async function stop(child) {
  if (!child?.pid || exited(child)) return;
  if (child.connected) child.send('stop', () => {});
  try { await until(()=>exited(child),'graceful exit',3000); }
  catch {
    const kill = start(join(env.SystemRoot,'System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F']);
    await until(()=>exited(kill) && exited(child),'terminate child tree',8000);
  }
}
async function agent(command) {
  const proc = start(join(env.SystemRoot,'System32','cmd.exe'),['/d','/c',cli,...command],
    { stdio:['ignore','pipe','pipe'] });
  let out = '';
  proc.stdout.on('data', chunk => out += chunk);
  proc.stderr.resume();
  let done = false;
  proc.on('close',()=>done=true);
  try {
    await until(()=>{ if (proc.failure) throw proc.failure; return done; },'agent-browser '+command.at(-1),20000);
    assert.equal(proc.exitCode,0,'agent-browser '+command.at(-1));
    return out.trim();
  } finally { await stop(proc); }
}

const boot = String.raw`
  import { createBloomDayServer } from './server/dev-server.mjs';
  globalThis.fetch = async () => { throw Error('Outbound server fetch disabled'); };
  const app = await createBloomDayServer({ host:'127.0.0.1', port:0, dbPath:process.argv[1],
    loadVaultKeys:false, startScheduler:false, adminToken:'' });
  process.once('message', async () => { await app.close(); process.disconnect(); });
  process.send(app.url);
`;

async function connect(url) {
  const socket = new WebSocket(url), pending = new Map(), pages = new Map();
  let seq = 0;
  await once(socket,'open',{signal:AbortSignal.timeout(10000)});
  function send(method,params={},sessionId,ms=30000) {
    return new Promise((resolve,reject)=>{
      if (socket.readyState!==WebSocket.OPEN) return reject(Error('CDP closed'));
      const id = ++seq;
      const timer = setTimeout(()=>{ pending.delete(id); reject(Error('CDP timeout '+method)); },ms);
      pending.set(id, msg=>{
        clearTimeout(timer);
        if (msg.error) reject(Error(method+' '+msg.error.message));
        else resolve(msg.result);
      });
      socket.send(JSON.stringify({id,method,params,sessionId}));
    });
  }
  socket.onclose = ()=>{
    for (const finish of pending.values()) finish({error:{message:'disconnected'}});
    pending.clear();
  };
  function external(raw) {
    const u = new URL(raw);
    return /^(https?|wss?|ftp):$/.test(u.protocol) && !['127.0.0.1','localhost','[::1]'].includes(u.hostname);
  }
  async function event({method,params:p,sessionId:s}) {
    if (method==='Target.attachedToTarget') {
      const {sessionId:id,targetInfo:t} = p;
      await send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]},id);
      await send('Network.enable',{},id);
      await send('Runtime.enable',{},id);
      if (t.type==='page') {
        await send('Page.enable',{},id);
        await send('Log.enable',{},id);
        pages.set(t.targetId,id);
      }
      await send('Runtime.runIfWaitingForDebugger',{},id);
    } else if (method==='Page.javascriptDialogOpening') {
      const accept=p.type==='confirm' && /Approve as one transaction|اعتماد كعملية واحدة/.test(p.message);
      if (!accept) report.failures.push('unexpected '+p.type);
      await send('Page.handleJavaScriptDialog',{accept},s);
    } else if (method==='Fetch.requestPaused') {
      const reqUrl = p.request.url;
      const bad = external(reqUrl);
      if (bad) {
        report.externalRequests.push(new URL(reqUrl).origin);
        await send('Fetch.failRequest',{requestId:p.requestId,errorReason:'BlockedByClient'},s);
      } else {
        const pathname = new URL(reqUrl).pathname;
        let mock = null;
        if (pathname === '/api/weather') {
          mock = { latitude:30.0444, longitude:31.2357, timezone:'Africa/Cairo',
            current:{ time:'2026-12-30T11:30', temperature_2m:24, apparent_temperature:23, relative_humidity_2m:48, weather_code:1, wind_speed_10m:11, is_day:1 },
            hourly:{ time:['2026-12-30T10:00','2026-12-30T14:00'], temperature_2m:[23,25], weather_code:[1,1], precipitation_probability:[0,0] },
            daily:{ time:['2026-12-30','2026-12-31'], weather_code:[1,2], temperature_2m_max:[26,24], temperature_2m_min:[16,15], precipitation_probability_max:[5,10] } };
        } else if (pathname === '/api/vault/pull') {
          mock = { ok:true, found:false, revision:0 };
        } else if (pathname === '/api/vault/push') {
          mock = { ok:true, revision:1, sha256:'' };
        } else if (pathname === '/api/ai') {
          mock = {
            ok:true, provider:'e2e-mock',
            reply:'**أهلًا ♡** ### جربي @#$ [مكرونة ألفريدو كريمية](bloom://kitchen/R61) أو [محول العملات](bloom://money/fx) أو [أفلام وكرتون](bloom://play/cartoon) `ok`',
            actions:[]
          };
        } else if (pathname === '/api/telemetry/heartbeat' || pathname === '/api/telemetry' || pathname === '/api/checkins/emotion' || pathname === '/api/profile/push' || pathname === '/api/profile/pull' || pathname === '/api/profile/understanding' || pathname === '/api/geocode' || pathname === '/api/sync/push' || pathname === '/api/sync/pull' || pathname === '/api/sync/ops' || pathname === '/api/feedback' || pathname === '/api/update/check' || pathname === '/api/ota/manifest') {
          mock = { ok:true, found:false, results:[], upToDate:true, version:'10.0.0' };
        } else if (pathname === '/api/study/ask') {
          mock = { ok:false, error:'no_cloud_key', fallback:'local' };
        }
        if (mock) {
          await send('Fetch.fulfillRequest',{requestId:p.requestId,responseCode:200,
            responseHeaders:[{name:'Content-Type',value:'application/json'}],
            body:Buffer.from(JSON.stringify(mock)).toString('base64')},s);
        } else {
          await send('Fetch.continueRequest',{requestId:p.requestId},s);
        }
      }
    } else if (method==='Network.webSocketCreated' && external(p.url)) {
      report.externalRequests.push(new URL(p.url).origin);
    } else if (method==='Runtime.exceptionThrown') {
      const d = p.exceptionDetails;
      report.pageErrors.push(d.exception?.description || d.text);
    } else if (method==='Runtime.consoleAPICalled' && ['error','assert'].includes(p.type)) {
      report.consoleErrors.push(p.args.map(a=>a.description ?? a.value).join(' '));
    } else if (method==='Log.entryAdded' && p.entry.level==='error') report.consoleErrors.push(p.entry.text);
  }
  socket.onmessage = ({data})=>{
    const m = JSON.parse(data);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    else event(m).catch(e=>report.failures.push(e.message));
  };
  try { await send('Target.setAutoAttach',{autoAttach:true,flatten:true,waitForDebuggerOnStart:true,
    filter:['page','service_worker','shared_worker','worker','iframe'].map(type=>({type}))}); } catch(e) { socket.close(); throw e; }
  return {send,pages,close:()=>socket.close()};
}

// Serialized into the page. Executes discrete steps so CDP can capture real mobile screenshots after each view.
async function exerciseStep(lang, phase, width, height) {
  const ar = lang==='ar', q = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)];
  const state = ()=>JSON.parse(localStorage.getItem('bloomday.v2'));
  const check = (value,msg)=>{ if (!value) throw Error(lang+' ['+phase+'] '+msg); };
  async function wait(fn,msg,ms=15000) {
    const end = performance.now()+ms;
    while (performance.now()<end) {
      const v = fn();
      if (v) return v;
      await new Promise(r=>setTimeout(r,60));
    }
    throw Error(lang+' ['+phase+'] timeout '+msg);
  }
  const visible = el=>el && el.getClientRects().length && el.checkVisibility({visibilityProperty:true}) && !el.closest('details:not([open]) > :not(summary)');
  const get = s=>wait(()=>visible(q(s)) && !q(s).disabled && q(s),s);
  const click = async s=>(await get(s)).click();
  async function fill(s,v) {
    const el = await get(s);
    el.value = String(v);
    check(el.value===String(v),'invalid value '+s);
    for (const type of ['input','change']) el.dispatchEvent(new Event(type,{bubbles:true}));
  }
  const shown = s=>all(s).filter(visible);
  const close = ()=>click('#sheetRoot [data-act=close]');
  const clean = ()=>{ const clone=document.body.cloneNode(true); clone.querySelectorAll('#readerHost,.mf-hope-card').forEach(el=>el.remove()); check(!/\b(?:Bloomie|Kareem)\b|(?<![\u0600-\u06FF])(?:بلومي|كريم)(?![\u0600-\u06FF])/iu.test(clone.innerText || clone.textContent || ''),'visible default name'); };
  const noCredits = (scopeSelector, label)=>{
    const root = q(scopeSelector) || document.body;
    const figLinks = [...root.querySelectorAll('figcaption a[href]')].filter(visible);
    check(figLinks.length===0, label+' figcaption credit link found');
    check(!/wikimedia\.org|creativecommons\.org|CC BY/i.test([...root.querySelectorAll('figcaption')].filter(visible).map(f=>f.textContent).join(' ')), label+' visible credit text');
  };
  const noCycle = ()=>{
    check(!/period tracker|متابعة الدورة|menstrual|تتبع الدورة|تتبّع الدورة|الدورة الشهرية/i.test(document.body.innerText) &&
      !shown('[data-act=wellnessOpen],#optionalSwitch,#cyLogToday,#scCycleSw').length,'cycle exposed');
  };
  async function audit(label) {
    await document.fonts.ready;
    const images=shown('img');
    for (const img of images) img.loading='eager';
    await wait(()=>images.every(i=>i.complete),label+' images');
    for (const img of images) check(img.naturalWidth>0 && img.getBoundingClientRect().width>0,label+' broken '+img.src);
    const root=document.documentElement;
    check(root.scrollWidth<=root.clientWidth,label+' overflow '+root.scrollWidth+'/'+root.clientWidth);
    clean();
    return images.length;
  }
  async function photos(selector,n) {
    await wait(()=>shown(selector).length===n,selector+' expected '+n+' got '+shown(selector).length);
    const count = await audit(selector);
    check(shown(selector).every(i=>i.naturalWidth>0 && i.src.startsWith(location.origin+'/images/') && i.src.endsWith('.webp')),selector+' local photos');
    return count;
  }
  async function tab(id) {
    await click('#nav [data-tab="'+id+'"]');
    await get('#page-'+id);
    clean();
  }
  async function space(id) {
    if (visible(q('[data-space-sec="overview"]'))) await click('[data-space-sec="overview"]');
    await click('[data-space-sec="'+id+'"]');
    await get(['study','printable'].includes(id)?'#sheetBody':'[data-space-sec=overview]');
    clean();
  }

  if (phase==='onboard') {
    await click('[data-ob-lang="'+lang+'"]');
    noCycle(); await audit('language'); await click('#obNext1');
    await fill('#obName','Sam');
    noCycle(); await audit('profile'); await click('#obNext2');
    const go = await get('#obGo');
    noCycle(); await audit('onboard');
    check(innerWidth===width && innerHeight===height,'viewport');
    await Promise.all(go.closest('.sheet').getAnimations().map(a=>a.finished));
    return wait(()=>{
      go.scrollIntoView({block:'center',behavior:'instant'});
      const r = go.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      return go.contains(document.elementFromPoint(x,y)) && {x,y};
    },'reachable #obGo');
  }
  if (phase==='seed') {
    await wait(()=>state()?.onboarded && document.documentElement.lang===lang,'onboarding');
    clean();
    return {ok:true};
  }
  if (phase==='inject') {
    const s = state(), text='Photosynthesis stores sunlight in chemical bonds.';
    const day=s.days['2025-01-03'] ??= {goals:[]};
    day.weather={temp:24}; day.review={...day.review,mood:4};
    s.studyNotebooks=[{id:'nb_e2e',title:'Science',sources:[{id:'src_e2e',title:'Leaves',text,textPreview:text}]}];
    s.profile = { ...(s.profile || {}), countryCode:'EG', city:'Cairo' };
    localStorage.setItem('bloomday.v2',JSON.stringify(s));
    return {ok:true};
  }
  if (phase==='today') {
    await wait(()=>document.readyState==='complete' && document.documentElement.lang===lang && q('#page-today') && !q('#obGo'),'app reload');
    await tab('today');
    check(document.documentElement.dir===(ar?'rtl':'ltr'),'direction');
    check(shown('#nav button').map(b=>b.dataset.tab).join()==='today,habits,ach,weekly,space','five tabs');
    check(shown('.topbar button').map(b=>b.id).join()==='btnLangTop,btnCalmCare,btnSyncPill,btnAi,btnSettings','five v9 topbar actions: '+shown('.topbar button').map(b=>b.id).join());
    check(!q('#dailyPicksCard') || !visible(q('#dailyPicksCard')),'dailyPicksCard removed in v9');
    noCycle();
    const hero=q('#hero').offsetHeight;
    check(hero>0 && hero<=480,'hero height '+hero);
    const steps = ar?8000:10000;
    await click('#btnAddGoalTop');
    await fill('#goalIn',ar?'مشي ٨٠٠٠ خطوة':'Walk 10,000 steps');
    await click('#addBtn');
    await wait(()=>Object.values(state().days).some(d=>d.goals?.some(g=>g.kind==='count' && +g.target===steps)),'steps '+steps);
    const images = await audit('today');
    return {hero,images};
  }
  if (phase==='settings') {
    await click('#btnSettings');
    const name=await get('#setAssistantName');
    check(!name.value && !name.hasAttribute('placeholder') && !state().assistantName,'blank assistant');
    check(shown('#menuShortcuts button').length===2,'settings top has exactly 2 shortcuts');
    check(!q('#uiMode') && !q('#setPicks'),'uiMode and setPicks removed');
    const images = await audit('settings');
    return {images};
  }
  if (phase==='privacy-reminders') {
    await close();
    await click('#btnSyncPill');
    await get('#remList');
    await get('#advPrivacyList');
    check(!q('#advPrivacyList').open,'advanced privacy collapsed by default');
    check(!q('#v10FaithAiSw'),'AI-hadith switch removed');
    check(!q('#syncConflictBanner'),'3-button conflict banner retired');
    q('#advPrivacyList').open = true;
    await get('#spLocalSw');
    await get('#consent_sync');
    for (const swId of ['consent_telemetry','custLockPrivSw','v10ShowRemTextSw','v10CheckinNudgeSw','v10Adult18Sw','pushBgSw','pushProSw']) {
      check(q('#'+swId)?.getAttribute('aria-checked')==='true', swId+' default ON');
    }
    check(state().consent?.telemetry===true && state().consent?.push===true && state().settings?.showReminderText===true && state().settings?.checkinNudges===true && state().profile?.isAdult18Plus===true && state().pushSettings?.enabled===true && state().pushSettings?.proactiveEnabled===true, 'all 7 defaults true in state');
    q('#advPrivacyList').open = false;
    const images = await audit('privacy-reminders');
    return {images};
  }
  if (phase==='calm-care') {
    await close();
    await click('#btnCalmCare');
    await get('#scCycleSw');
    check(q('#scCycleSw').getAttribute('aria-checked')==='false' && !state().wellness?.cycleEnabled,'period tracker default OFF');
    const txt = q('#sheetRoot').innerText;
    check(/راحة 5-4-3-2-1|5-4-3-2-1 Rest/i.test(txt) && !/تأريض/.test(txt),'calm renamed to 5-4-3-2-1 Rest');
    const restTab = all('#sheetRoot button').find(b=>/راحة 5-4-3-2-1|5-4-3-2-1 Rest/i.test(b.innerText));
    if (restTab) { restTab.click(); await wait(()=>all('#sheetRoot button').length>=5,'rest steps interactive'); }
    const refTab = all('#sheetRoot button').find(b=>/تهدئة الأفكار|Calmer Perspective|إعادة صياغة|Reframe/i.test(b.innerText));
    if (refTab) {
      refTab.click();
      await wait(()=>all('#sheetRoot .reframe-card').length>=1,'reframe cards rendered');
      const cards = all('#sheetRoot .reframe-card');
      for (let i=0;i<Math.min(6,cards.length);i++) {
        const a=cards[i].getBoundingClientRect();
        if (i+1<cards.length) {
          const b=cards[i+1].getBoundingClientRect();
          check(a.bottom <= b.top + 2, 'reframe cards do not overlap vertically');
        }
      }
    }
    const images = await audit('calm-care');
    return {images};
  }
  if (phase==='habits') {
    await close();
    await tab('habits');
    await get('#habComposerCard');
    await click('[data-hab-freq="weekdays"]');
    await wait(()=>all('[data-hf-day]').length===7,'7 weekday pills rendered');
    await click('[data-hab-freq="cycle_on_rest"]');
    await get('#hfOn'); await get('#hfRest');
    await fill('#habAddTitle', ar ? 'قراءة 10 صفحات' : 'Read 10 pages');
    await click('#habAddBtn');
    await wait(()=>(state().habitRules||[]).some(r=>/قراءة|Read/i.test(r.title||r.t||'')),'habit added via composer');
    await wait(()=>all('#habCatalogCard [data-hab-add]').length>=6 || (q('#habCatalogCard')?.innerText||'').length>80,'habits catalog loaded');
    const catData = await (await fetch('./data/habits-catalog.json')).json();
    check((catData.habits||[]).length>=63,'63+ habits catalog');
    check((catData.routines||[]).length>=6,'6+ starter routines');
    const images = await audit('habits');
    return {images,catalogCount:catData.habits.length,routineCount:catData.routines.length};
  }
  if (phase==='achievements') {
    await tab('ach');
    await wait(()=>all('#page-ach .ach-badge-card').length===64,'64 badges rendered got '+all('#page-ach .ach-badge-card').length);
    const txt = q('#page-ach').innerText;
    check(txt.includes(ar?'حديقة الإنجازات':'Bloom Garden'),'garden heading');
    check(txt.includes(ar?'نقطة':'pts') || /Bloom Points|نقطة|نقاط|pts/i.test(txt),'bloom points');
    check(all('#page-ach [data-ach-cat]').length===11,'all + 10 badge category pills');
    check(!!q('#page-ach [data-ach-cat="kitchen"]') && !!q('#page-ach [data-ach-cat="travel"]'),'kitchen & travel badge filters');
    const images = await audit('achievements');
    return {images,badges:64};
  }
  if (phase==='space-hub') {
    await tab('weekly');
    await audit('weekly');
    await tab('space');
    await photos('.bd-space-card img',8);
    const tiles=shown('#page-space [data-space-sec]');
    const secs = tiles.map(b=>b.dataset.spaceSec);
    check(tiles.length===8 && new Set(secs).size===8,'8 clean pillars got '+secs.join(','));
    check(!secs.includes('customize') && !secs.includes('roadmap') && !secs.includes('personal'),'removed customize/roadmap/personal tiles');
    check(new Set(shown('.bd-space-card img').map(i=>i.src)).size===8,'unique space cover photos');
    noCredits('#page-space','space-hub');
    const images = await audit('space-hub');
    return {images,pillars:secs};
  }
  if (phase==='kitchen') {
    await space('kitchen');
    await get('[data-k=cook]');
    const cards=()=>shown('#spaceTool [data-recipe]');
    check(cards().length===12,'12 first page');
    check(all('[data-k=tab]').length===4,'4 kitchen tabs');
    check(!!q('[data-k=category][value=stews_comfort]') && !!q('[data-k=category][value=grills_roasts]'),'culinary hearty filters');
    check(!q('[data-k=category][value=mains]'),'old mains filter removed');
    const {recipes}=await (await fetch('./data/recipes-bilingual.json')).json();
    check(recipes.length===470,'470 recipes in catalog got '+recipes.length);
    // Expand calorie breakdown right below first recipe photo
    await click('[data-recipe] details.k-kcal-breakdown summary');
    check(q('[data-recipe] details.k-kcal-breakdown').open,'k-kcal-breakdown expands under photo');
    check(/kcal/i.test(q('[data-recipe] details.k-kcal-breakdown').innerText),'kcal values visible');
    await click('[data-recipe] details.k-steps summary');
    check(q('[data-recipe] details.k-steps').open,'k-steps expands inside card');
    noCredits('#spaceTool','kitchen');
    const countryLeak = recipes.filter(r => /مصري|جزائري|مغربي|سعودي|هندي|بنغلاديشي|إيطالي|فرنسي|مكسيكي|\begyptian\b|\balgerian\b|\bmoroccan\b|\bindian\b|\bbangladeshi\b|\bfrench\b|\bitalian\b|\bmexican\b/i.test(r.title.ar+' '+r.title.en));
    check(countryLeak.length===0,'country leak in recipes: '+countryLeak.map(r=>r.recipeId).join(','));
    const menus = await (await fetch('./data/menu-drafts.json')).json();
    check(Array.isArray(menus) && menus.length>=6,'6 weekly plans');
    const links=[...q('#spaceTool').querySelectorAll('a.k-link')];
    check(links.length>0 && links.every(a=>a.href.startsWith('https://www.youtube.com/watch?v=')),'verified direct youtube links');
    check(!q('iframe') && !q('[data-cal]')?.checked,'no embeds or calories');
    const images = await photos('[data-recipe] img',12);
    return {images,recipeCount:recipes.length,ytLinksFirstPage:links.length,weeklyPlans:menus.length};
  }
  if (phase==='kitchen-diet') {
    await click('[data-k=tab][value=diet]');
    await get('#kCustomHost');
    await wait(()=>q('#kCustomHost').innerText.length>40,'diet builder rendered');
    const images = await audit('kitchen-diet');
    return {images};
  }
  if (phase==='kitchen-usda') {
    await click('[data-k=tab][value=usda]');
    await get('#uaSearchIn');
    await wait(()=>all('#uaResults article').length>=6 || (q('#uaResults')?.innerText||'').length>60,'arabic usda catalog rendered');
    const images = await audit('kitchen-usda');
    return {images};
  }
  if (phase==='travel') {
    await click('[data-k=tab][value=recipes]');
    await get('[data-k=cook]');
    await space('travel');
    await get('.bd-trv-query');
    const egPack = await (await fetch('./data/travel-EG.json')).json();
    check(Array.isArray(egPack.trips) && egPack.trips.length>=5,'EG trips available');
    check(egPack.trips.every(t=>t.schedule.flatMap(d=>d.stopIds).length<=15),'all EG trips <=15 stops');
    const imgs = Object.values(egPack.places||{}).map(p=>p.photoSrc).filter(Boolean);
    check(imgs.length===new Set(imgs).size,'unique landmark photos in EG');
    const multiBtn = all('#spaceTool button').find(b=>/متعددة المدن|Multi-city/i.test(b.innerText));
    if (multiBtn) multiBtn.click();
    await get('.bd-trv-card button');
    noCredits('#spaceTool','travel');
    const images = await audit('travel');
    await click('.bd-trv-card button');
    await get('.bd-trv-routes a[href^="https://www.google.com/maps/dir/"]');
    const stopsCount = shown('ol.bd-trv-timeline > li').length;
    check(stopsCount>=1,'trip stops rendered');
    await audit('travel-trip');
    return {images,stopsDay1:stopsCount};
  }
  if (phase==='style') {
    await space('outfit');
    await get('.st-card img');
    const looksData = await (await fetch('./data/outfits-v100.json')).json();
    check(looksData.looks.length===349,'349 hijabi outfit looks got '+looksData.looks.length);
    check(looksData.looks.every(l=>/^images\/outfits\/H\d{3}\.webp$/.test(l.photo)),'H001..H349 paths');
    check(shown('.st-card').length>=12,'lookbook cards rendered');
    check(shown('.st-swatch').length>=24,'4-band color swatches rendered');
    noCredits('#spaceTool','style');
    const images = await audit('style');
    return {images,looks:looksData.looks.length};
  }
  if (phase==='style-eval') {
    await click('[data-st-tab="evaluate"]');
    const blur = await get('#spaceTool [name=blur]');
    await get('#evColorWheel');
    await get('#evHexIn');
    await get('#evSyncWeatherBtn');
    check(blur.checked,'blur default ON');
    await click('#spaceTool [name=blur]');
    check(q('#stAskEval').disabled,'evaluate fails closed when blur off');
    await click('#spaceTool [name=blur]');
    const images = await audit('style-eval');
    return {images};
  }
  if (phase==='play') {
    await space('play');
    await get('.pl-card img');
    const ent = await (await fetch('./data/entertainment-v100.json')).json();
    check(ent.items.length===300,'300 entertainment titles got '+ent.items.length);
    noCredits('#spaceTool','play');
    const images = await audit('play');
    await click('[data-pl-tab="games"]');
    await wait(()=>all('[data-open-g],[data-play-game]').length>=8,'8 mini-games rendered got '+all('[data-open-g],[data-play-game]').length);
    await click('[data-pl-tab="library"]');
    await get('.pl-card img');
    return {images,titles:ent.items.length};
  }
  if (phase==='money') {
    await space('money');
    await get('#mAmountIn');
    check(q('#moneyFxBox') && !q('#moneyFxBox').open,'FX converter cleanly collapsed separately');
    await fill('#mAmountIn','85');
    await fill('#mNoteIn',ar?'قهوة':'Coffee');
    await click('#mAddBtn');
    await wait(()=>q('#spaceTool .m-total').innerText.includes('85'),'money quick-add updated total');
    await click('[data-m-mode="income"]');
    await fill('#mAmountIn','200');
    await fill('#mNoteIn',ar?'مكافأة':'Bonus');
    await click('#mAddBtn');
    await wait(()=>q('#mIncTotal').innerText.includes('200'),'income updated total');
    check(q('#mNetTotal').innerText.includes('115'),'net balance computed 200-85=115');
    check(all('#spaceTool svg').length>=2,'dual SVG donuts rendered');
    await fill('#mGoalIn','500');
    await click('#mGoalSave');
    await click('#mHideBtn');
    check(q('#spaceTool .m-total').innerText.includes('••••'),'hide toggle masks amounts');
    await click('#mHideBtn');
    await click('#mUndoBtn');
    await wait(()=>!q('#mIncTotal').innerText.includes('200'),'first undo removed latest income');
    await click('#mUndoBtn');
    await wait(()=>!q('#spaceTool .m-total').innerText.includes('85'),'second undo removed expense');
    q('#moneyFxBox').open = true;
    const swapBtn = q('#moneyFxBox button[data-m="swap"], #moneyFxBox .fx-swap-btn, #moneyFxBox [data-fx-swap]');
    if (swapBtn) { const r=swapBtn.getBoundingClientRect(); check(r.width>=44 && r.height>=44,'FX swap button >=44x44'); }
    q('#moneyFxBox').open = false;
    const images = await audit('money');
    return {images};
  }
  if (phase==='faith') {
    await space('faith');
    check(q('#optionalSwitch').getAttribute('aria-checked')==='false','faith default OFF');
    await click('#optionalSwitch');
    if (q('.faith-enable-btn')) await click('.faith-enable-btn');
    await get('#readerHost [data-faith-enabled=true]');
    check(shown('.mf-tabs button').length>=3 && shown('.mf-tabs button').length<=4,'3-4 clean faith tabs got '+shown('.mf-tabs button').length);
    await get('#mfBookPage');
    await click('#mfSetStartBtn');
    await click('#mfStartHereBtn');
    await click('#mfEndHereBtn');
    await click('#mfSetEndBtn');
    check(!!q('#mfSessionsCard'),'per-session reading log rendered');
    const hold = await (await fetch('/api/faith/support-match?emotion=stress&consent=1')).json();
    check(hold.supportMatchingEnabled===false && hold.matches.length===0,'R03 HOLD verified');
    const images = await audit('faith');
    return {images};
  }
  if (phase==='faith-hope') {
    await click('[data-mf-tab="bukhari"]');
    await wait(()=>all('.mf-hope-card').length>=10,'bukhari/muslim cards rendered');
    const first = q('.mf-hope-card');
    check(!!first.querySelector('.mf-ar-matn') && !!first.querySelector('.mf-ar-exp') && !!first.querySelector('.mf-en-matn') && !!first.querySelector('.mf-en-exp'),'4-block verbatim order');
    await click('[data-mf-tab="duas"]');
    await wait(()=>all('.mf-hope-card').length>=10,'authentic duas rendered');
    const images = await audit('faith-hope');
    return {images};
  }
  if (phase==='faith-apps') {
    await click('[data-mf-tab="apps"]');
    await wait(()=>all('[data-faith-app]').length===2,'2 Quran companion apps rendered');
    const images = await photos('[data-faith-app] img',2);
    return {images};
  }
  if (phase==='ai-deeplinks') {
    await click('#btnAi');
    await fill('#aiInput',ar?'عايز وصفة باستا كريمية':'Suggest a creamy pasta recipe');
    await click('#aiSendBtn');
    const pill = await get('.ai-deeplink-pill[data-bloom-route]');
    check(shown('.ai-deeplink-pill').length>=1,'AI deep link pills rendered');
    const aiText = q('#aiChatBox').innerText;
    check(!/[@#$*`]|###/.test(aiText),'AI output stripped stray symbols: '+aiText.slice(0,120));
    const images = await audit('ai-deeplinks');
    return {images,firstRoute:pill.dataset.bloomRoute,pillCount:shown('.ai-deeplink-pill').length};
  }
  if (phase==='ai-jump-and-print') {
    await click('.ai-deeplink-pill[data-bloom-route="bloom://kitchen/R61"]');
    await wait(()=>q('#spaceTool [data-recipe="R61"] details.k-steps')?.open,'AI deep link jumped to R61 with steps open');
    const origFetch = window.fetch;
    let trvFetches = 0;
    window.fetch = (...args) => { if (String(args[0]).includes('travel-')) trvFetches++; return origFetch(...args); };
    const { renderTravelStudio } = await import('/js/ui-space-travel.js');
    const dummy = document.createElement('div');
    renderTravelStudio(dummy, { lang, esc:s=>String(s), toast:()=>{}, findCountry:()=>({name:'Saudi Arabia'}), getCountryFlagHtml:()=>'', printText:()=>{}, onOpenAi:()=>{}, userCountry:'SA' });
    await new Promise(r=>setTimeout(r,200));
    window.fetch = origFetch;
    check(trvFetches===0,'SA got '+trvFetches+' travel fetches');
    await space('printable');
    await get('#a4PreviewFrame');
    check(!!q('#printDownloadPdfBtn') && !!q('#printSharePdfBtn'),'PDF Download & Share buttons present');
    await audit('print preview');
    const registration=await navigator.serviceWorker.ready;
    await wait(()=>registration.active?.state==='activated','SW activation');
    const original=window.print; let invoked=false; window.print=()=>{invoked=true;};
    try { await click('#printExportBtn'); } finally { window.print=original; }
    check(invoked && document.body.dataset.printing==='1' && q('#bloomPrintArea').textContent.trim(),'print content');
    return {ok:true,serviceWorker:registration.active.state,saTravelFetches:trvFetches};
  }
  throw Error('Unknown phase '+phase);
}

const PHASES = [
  'today','settings','privacy-reminders','calm-care','habits','achievements',
  'space-hub','kitchen','kitchen-diet','kitchen-usda','travel','style','style-eval','play','money','faith','faith-hope','faith-apps','ai-deeplinks','ai-jump-and-print'
];

async function flow(lang,origin,session,width,height) {
  const call=(method,params,timeout)=>cdp.send(method,params,session,timeout);
  const run=async phase=>{
    let result;
    for (let attempt=0; attempt<2; attempt++) {
      try {
        result=await call('Runtime.evaluate',{expression:'('+exerciseStep+')('+JSON.stringify(lang)+','+JSON.stringify(phase)+','+width+','+height+')',
          awaitPromise:true,returnByValue:true,userGesture:true},90000);
      } catch(e) {
        if (/navigated or closed/i.test(e.message) && attempt<1) { await ready(); await delay(300); continue; }
        throw Error(`[${phase}] `+e.message);
      }
      if (!result.exceptionDetails) break;
      const msg=result.exceptionDetails.exception?.description || result.exceptionDetails.text || '';
      if (/navigated or closed/i.test(msg) && attempt<1) { await ready(); await delay(300); continue; }
      throw Error(`[${phase}] `+msg);
    }
    if (result.exceptionDetails) throw Error(`[${phase}] `+(result.exceptionDetails.exception?.description || result.exceptionDetails.text));
    return result.result.value;
  };
  await call('Emulation.setDeviceMetricsOverride',{width,height,mobile:width===390,deviceScaleFactor:1});
  await call('Page.navigate',{url:origin+'/'});
  const ready=async()=>until(async()=>{
    try {
      const r=await call('Runtime.evaluate',{expression:'location.origin==='+JSON.stringify(origin)+' && document.readyState==="complete" && !!document.querySelector("#nav")'});
      return r.result?.value;
    } catch { return false; }
  },'page loaded');
  await ready();
  await delay(200);
  const point=await run('onboard');
  for (const type of ['mousePressed','mouseReleased']) await call('Input.dispatchMouseEvent',{...point,type,button:'left',clickCount:1});
  await run('seed');
  const {frameTree}=await call('Page.getFrameTree');
  const seed=await call('Page.addScriptToEvaluateOnNewDocument',{
    source:'if (window===top && location.origin==='+JSON.stringify(origin)+') ('+exerciseStep+')('+JSON.stringify(lang)+',"inject")'
  });
  await call('Page.reload',{ignoreCache:true});
  await until(async()=> {
    try { return (await call('Page.getFrameTree')).frameTree.frame.loaderId!==frameTree.frame.loaderId; }
    catch { return false; }
  },'new document');
  await ready();
  await delay(250);
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:seed.identifier});

  const out = { width, height, lang, images: 0, phases: {} };
  for (const ph of PHASES) {
    const res = await run(ph);
    out.phases[ph] = res;
    if (res?.images) out.images += res.images;
    if (lang === 'ar' && width === 390) {
      await delay(900);
      const { data: png } = await call('Page.captureScreenshot', { format: 'png' });
      const file = join(shotDir, `${ph === 'ai-jump-and-print' ? 'printable' : ph}.png`);
      await writeFile(file, Buffer.from(png, 'base64'));
      report.screenshots.push(file);
    }
  }
  const {data}=await call('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,paperWidth:210/25.4,paperHeight:297/25.4,
    marginLeft:0,marginRight:0,marginTop:0,marginBottom:0});
  const pdf=Buffer.from(data,'base64').toString('latin1');
  assert(pdf.startsWith('%PDF-') && pdf.includes('%%EOF'),'invalid PDF');
  out.pageCount=(pdf.match(/\/Type\s*\/Page\b/g)||[]).length;
  assert.equal(out.pageCount,1,'single A4 page');
  assert.match(pdf,/\/Type\s*\/Pages\b[^>]*\/Count\s+1\b/);
  const media=pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  assert(media && Math.abs(+media[1]-595.28)<3 && Math.abs(+media[2]-841.89)<3,'A4 dimensions');
  report.flows[lang+'-'+width] = out;
}

async function main() {
  assert(
    process.env.BLOOMDAY_E2E_ALLOW_ANY_CWD === '1'
      || [join(lab, 'candidate'), join(lab, 'worktree-v81'), resolve(candidate, '..', '..', 'projects', 'bloomday')]
        .some(p => p.toLowerCase() === candidate.toLowerCase())
      || existsSync(join(candidate, 'public', 'index.html')),
    'unexpected repository path'
  );
  await mkdir(tmp,{recursive:true});
  await mkdir(shotDir,{recursive:true});
  await rm(profile,{recursive:true,force:true}).catch(()=>{});
  await mkdir(profile);
  ownsProfile=true;
  await mkdir(env.AGENT_BROWSER_SOCKET_DIR);
  for (const file of files) {
    try { await lstat(file); await rm(file,{force:true}); }
    catch(e) { if (e.code!=='ENOENT') throw e; }
  }
  await writeFile(db,'',{flag:'wx'});
  ownsDb=true;
  server=start(process.execPath,['--input-type=module','-e',boot,db],{stdio:['ignore','ignore','pipe','ipc']});
  server.stderr.resume();
  let origin;
  server.once('message',url=>origin=url);
  await until(()=>{alive(server);return origin;},'server startup');
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  browser=start(brave,['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking',
    '--disable-sync','--disable-extensions','--disable-component-update','--disable-quic','--disable-default-apps',
    '--proxy-server=http://127.0.0.1:0','--proxy-bypass-list=127.0.0.1;localhost;[::1]',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank']);
  const endpoint=await until(async()=>{
    alive(browser);
    const raw=await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=> '');
    const [n,path]=raw.trim().split(/\r?\n/);
    if (/^\d+$/.test(n) && path?.startsWith('/devtools/browser/')) {
      port=n;
      return 'ws://127.0.0.1:'+port+path;
    }
  },'Brave DevTools');
  cdp=await connect(endpoint);
  report.browser=(await cdp.send('Browser.getVersion')).product;
  let activeSession=await until(()=>cdp.pages.values().next().value,'page attachment');
  for (const [width,height] of [[390,844],[1280,800]]) for (const lang of ['ar','en']) {
    try {
      if (lang==='en' || width!==390) {
        const { browserContextId } = await cdp.send('Target.createBrowserContext');
        const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
        activeSession = await until(async () => {
          for (const [tid, sid] of cdp.pages.entries()) if (tid === targetId) return sid;
          return null;
        }, 'target attachment');
      }
      await flow(lang,origin,activeSession,width,height);
    } catch(e) { console.error(lang,width,e.message); report.failures.push(lang+' '+width+' '+(e.stack||e.message)); }
  }
  const current=(await cdp.send('Page.getFrameTree',{},activeSession)).frameTree.frame.url;
  assert.equal(new URL(current).origin,origin);
  usedAgent=true;
  const started=performance.now();
  const snapshot=await agent(['--cdp',port,'snapshot','-i']);
  report.snapshot={ms:Math.round(performance.now()-started),characters:snapshot.length};
  assert(snapshot.length>0 && /button/i.test(snapshot),'no interactive snapshot');
}

if (!existsSync(brave)) {
  console.log('SKIP space-ui-e2e: browser binary not available:', brave);
} else {
try { await main(); }
catch(e) { report.failures.push(e.message); }
finally {
  async function cleanup(label,fn) {
    try { await fn(); } catch(e) { report.failures.push(label+' '+e.message); }
  }
  if (usedAgent) await cleanup('agent-browser',()=>agent(['close','--all']));
  if (cdp) {
    await cdp.send('Browser.close',{},undefined,2000).catch(()=>{});
    cdp.close();
  }
  await cleanup('Brave',()=>stop(browser));
  await cleanup('server',()=>stop(server));
  if (ownsDb) for (const f of files) await cleanup('DB',()=>rm(f,{force:true}));
  if (ownsProfile) await cleanup('profile',()=>rm(profile,{recursive:true,force:true,maxRetries:8,retryDelay:250}));
  report.finished=new Date();
  report.ok=['ar-390','en-390','ar-1280','en-1280'].every(l=>report.flows[l]?.pageCount===1) &&
    [report.externalRequests,report.consoleErrors,report.pageErrors,report.failures].every(a=>a.length===0);
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(report,null,2)+'\n');
  console.log(report.ok?'PASS':'FAIL',output);
  const runs=Object.values(report.flows);
  console.log(JSON.stringify({status:report.ok?'PASS':'FAIL',
    screenshots:report.screenshots.length,
    layouts:runs.map(r=>[r.lang,r.width,r.height]),
    imageChecks:runs.reduce((n,r)=>n+r.images,0),a4Pages:runs.map(r=>r.pageCount),
    externalRequests:report.externalRequests.length,consoleErrors:report.consoleErrors.length,
    pageErrors:report.pageErrors.length,failures:report.failures.length,
    firstFailures:report.failures.slice(0,4)}));
  if (!report.ok) process.exitCode=1;
}
}
