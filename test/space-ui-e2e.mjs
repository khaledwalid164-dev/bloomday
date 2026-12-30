// Run explicitly with Node 22.13+ on Windows. No npm dependencies.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, rm, lstat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';

const candidate = dirname(dirname(fileURLToPath(import.meta.url)));
const lab = String.raw`E:\AI-Workspace\BloomDay-Lab\run-20261227`;
const brave = String.raw`E:\Programs\BraveSoftware\Brave-Browser\Application\brave.exe`;
const cli = String.raw`E:\AI-Workspace\bin\agent-browser.cmd`;
const tmp = join(lab, 'tmp'), profile = join(tmp, 'space-e2e-profile');
const db = join(tmp, 'space-e2e-db.sqlite');
const files = ['', '-wal', '-shm', '-journal'].map(s => db + s);
const output = join(lab, 'results', 'candidate', 'space-ui-e2e.json');
const report = { started: new Date(), flows: {}, externalRequests: [], consoleErrors: [], pageErrors: [], failures: [] };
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

// The CLI entry point enables the vault and scheduler. Spawn the exported factory instead.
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
        } else if (pathname === '/api/telemetry/heartbeat' || pathname === '/api/telemetry' || pathname === '/api/checkins/emotion' || pathname === '/api/profile/push' || pathname === '/api/profile/pull' || pathname === '/api/profile/understanding' || pathname === '/api/geocode' || pathname === '/api/sync/push' || pathname === '/api/sync/pull' || pathname === '/api/sync/ops' || pathname === '/api/feedback' || pathname === '/api/update/check' || pathname === '/api/ota/manifest') {
          mock = { ok:true, found:false, results:[], upToDate:true, version:'8.0.0' };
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

// Serialized into the page. All assertions below use the live app and its persisted state.
async function exercise(lang,phase,width,height) {
  const ar = lang==='ar', q = s=>document.querySelector(s), all = s=>[...document.querySelectorAll(s)];
  const state = ()=>JSON.parse(localStorage.getItem('bloomday.v2'));
  const check = (value,msg)=>{ if (!value) throw Error(lang+' '+msg); };
  async function wait(fn,msg) {
    const end = performance.now()+15000;
    while (performance.now()<end) {
      const v = fn();
      if (v) return v;
      await new Promise(r=>setTimeout(r,60));
    }
    throw Error(lang+' timeout '+msg);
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
  const clean = ()=>check(!/\b(?:Bloomie|Kareem)\b|(?<![\u0600-\u06FF])(?:بلومي|كريم)(?![\u0600-\u06FF])/iu.test(document.body.innerText),'visible default name');
  async function tab(id) {
    await click('#nav [data-tab="'+id+'"]');
    await get('#page-'+id);
    clean();
  }
  async function space(id) {
    if (visible(q('[data-space-sec="overview"]'))) {
      await click('[data-space-sec="overview"]');
    }
    await click('[data-space-sec="'+id+'"]');
    await get(['study','customize','printable'].includes(id)?'#sheetBody':'[data-space-sec=overview]');
    clean();
  }
  const shown = s=>all(s).filter(visible);
  const close = ()=>click('#sheetRoot [data-act=close]');
  const metrics={screens:0,images:0};
  async function audit(label) {
    await document.fonts.ready;
    const images=shown('img');
    for (const img of images) img.loading='eager';
    await wait(()=>images.every(i=>i.complete),label+' images');
    for (const img of images) check(img.naturalWidth>0 && img.getBoundingClientRect().width>0,label+' broken '+img.src);
    const root=document.documentElement;
    check(root.scrollWidth<=root.clientWidth,label+' overflow '+root.scrollWidth+'/'+root.clientWidth);
    clean();
    metrics.screens++;
    metrics.images+=images.length;
  }
  async function photos(selector,n) {
    await wait(()=>shown(selector).length===n,selector+' expected '+n);
    await audit(selector);
    check(shown(selector).every(i=>i.naturalWidth>0 && i.src.startsWith(location.origin+'/images/') && i.src.endsWith('.webp')),selector+' local photos');
    return n;
  }
  function noCycle() {
    check(!/period tracker|متابعة الدورة|menstrual|تتبع الدورة|تتبّع الدورة|الدورة الشهرية/i.test(document.body.innerText) &&
      !shown('[data-act=wellnessOpen],#optionalSwitch,#cyLogToday').length,'cycle exposed');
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
    return true;
  }
  if (phase==='inject') {
    const s = state(), text='Photosynthesis stores sunlight in chemical bonds.';
    const day=s.days['2025-01-03'] ??= {goals:[]};
    day.weather={temp:24}; day.review={...day.review,mood:4};
    s.studyNotebooks=[{id:'nb_e2e',title:'Science',sources:[{id:'src_e2e',title:'Leaves',text,textPreview:text}]}];
    localStorage.setItem('bloomday.v2',JSON.stringify(s));
    return true;
  }
  await wait(()=>document.readyState==='complete' && document.documentElement.lang===lang && q('#page-today') && !q('#obGo'),'app reload');
  await tab('today');
  check(document.documentElement.dir===(ar?'rtl':'ltr'),'direction');
  check(shown('#nav button').map(b=>b.dataset.tab).join()==='today,habits,ach,weekly,space','five tabs');
  check(shown('.topbar button').map(b=>b.id).join()==='btnLangTop,btnSyncPill,btnAi,btnSettings','four actions');
  noCycle();
  await photos('#dailyPicksCard article img',4);
  check(shown('#dailyPicksCard article').length===4,'four daily cards');
  metrics.hero=q('#hero').offsetHeight;
  check(metrics.hero>0 && metrics.hero<=480,'hero height '+metrics.hero);
  const steps = ar?8000:10000;
  await click('#btnAddGoalTop');
  await fill('#goalIn',ar?'مشي ٨٠٠٠ خطوة':'Walk 10,000 steps');
  await click('#addBtn');
  await wait(()=>Object.values(state().days).some(d=>d.goals?.some(g=>g.kind==='count' && +g.target===steps)) &&
    q('#goalList').innerText.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[,٬\s]/g,'').includes(String(steps)),'steps '+steps);
  await click('#btnSettings');
  const name=await get('#setAssistantName');
  check(!name.value && !name.hasAttribute('placeholder') && !state().assistantName,'blank assistant');
  check(document.body.dataset.uiMode==='studio','default studio');
  const goals=()=>JSON.stringify(Object.values(state().days).map(d=>d.goals));
  const savedGoals=goals();
  for (const mode of ['classic','studio']) {
    await fill('#uiMode',mode);
    check(document.body.dataset.uiMode===mode && state().settings.uiMode===mode && goals()===savedGoals,'mode '+mode);
    await audit(mode);
  }
  await close();
  await photos('#dailyPicksCard article img',4);
  await click('#btnSyncPill');
  check((await get('#spLocalSw')).getAttribute('aria-checked')==='false' && visible(q('#consent_sync')) &&
    visible(q('#consent_telemetry')) && (await get('#consent_sync')).getAttribute('aria-checked')==='true' &&
    shown('[role=dialog]').length===1 && shown('#sheetRoot [role=switch]').length===3 &&
    !q('#spAdult18Sw') && !q('#consent_weather') && !/Groq|OpenRouter|Google Gemini/i.test(q('#sheetRoot').innerText),'privacy drawer '+JSON.stringify([shown('[role=dialog]').length,shown('#sheetRoot [role=switch]').map(b=>b.id),q('#spLocalSw').ariaChecked]));
  await get('#spOpenDelModalBtn');
  await audit('privacy');
  await close();
  await tab('habits');
  await audit('habits');
  for (const mode of ['Light','Rest']) {
    const sel='#page-habits [data-act="toggle'+mode+'Day"]';
    for (const v of ['true','false']) {
      await click(sel);
      check(q(sel).getAttribute('aria-pressed')===v,mode+' toggle');
    }
  }
  await tab('ach');
  const ach=q('#page-ach');
  check(ach.innerText.includes(ar?'حديقة الإنجازات':'Bloom Garden') && shown('#page-ach .badges article').length>0,'garden and badges');
  check(shown('#page-ach tbody td').map(e=>e.innerText).join()==='1,4.0','mood weather '+ach.querySelector('tbody').innerText);
  check(ach.innerText.includes(ar?'حصاد السنة':'Year in Review') && shown('#page-ach ul li').length===12,'year months');
  await audit('achievements');
  await tab('weekly');
  await audit('weekly');
  const day = q('#wkStartSel').value==='1'?'0':'1';
  await fill('#wkStartSel',day);
  check(q('#wkStartSel').value===day && String(state().settings.weekStart)===day,'week start');
  await tab('space');
  await photos('.bd-space-card img',11);
  const tiles=shown('#page-space [data-space-sec]');
  const tileSrcs=shown('.bd-space-card img').map(i=>i.src);
  check(tiles.length===11 && new Set(tiles.map(b=>b.dataset.spaceSec)).size===11 &&
    new Set(tileSrcs).size===11 &&
    shown('.space-category').length===4 && shown('.bd-space-card').length===11 &&
    tiles.every(b=>b.closest('.space-category .bd-space-card')?.querySelectorAll('img').length===1),'Space tiles unique');
  await fill('#spaceSearchIn','travel');
  check(shown('.bd-space-card').length===1 && visible(q('[data-space-sec=travel]')),'search');
  await fill('#spaceSearchIn','');
  check(shown('.bd-space-card').length===11,'clear search');
  await space('personal');
  check((await get('#optionalSwitch')).getAttribute('aria-checked')==='false' && !state().wellness.cycleEnabled,'period default');
  check(q('#optionalLabel').innerText===(ar?'متابعة الدورة':'Period Tracker'),'period label');
  await audit('personal');
  const action=window.__bloomHandleBack();
  check(action==='space-overview','first back returned '+action);
  await get('#spaceSearchIn');
  check(window.__bloomHandleBack()==='today','second back');
  await get('#page-today');
  await tab('space');
  await space('travel');
  await get('.bd-trv-query');
  check(shown('.bd-trv-country').length===0,'no 4-country switcher');
  const duration=shown('.bd-trv-query ~ .bd-trv-row button').find(b=>b.innerText==='2');
  check(duration,'two-day filter'); duration.click();
  await click('.bd-trv-card button');
  const days=shown('#spaceTool .bd-trv-row button[aria-pressed]');
  check(days.length===2,'two-day program '+days.length);
  for (const button of days) {
    button.click();
    const stops=shown('ol.bd-trv-timeline > li');
    let end=0;
    check(stops.length>1,'ordered stops');
    check(shown('.bd-trv-route-strip li').length===stops.length,'route strip');
    check(!!q('#spaceTool .bd-trv-routes a[href^="https://www.google.com/maps/dir/"]'),'full day route link');
    for (const [i,stop] of stops.entries()) {
      const range=stop.querySelector('bdi').textContent.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).match(/\d\d:\d\d/g);
      const [a,b]=(range||[]).map(t=>Number(t.slice(0,2))*60+Number(t.slice(3)));
      check(a>=end && b>a && stop.querySelector('h3').innerText.startsWith((i+1)+' ·'),'stop time '+range);
      end=b;
    }
    await photos('.bd-trv-stop img',stops.length);
    await get('#spaceTool a[href^="https://www.google.com/maps/"]');
  }
  await click('[data-space-sec=overview]');
  check(shown('[data-space-recent]').map(b=>b.dataset.spaceRecent).join()==='travel,personal','recent pair');
  await space('kitchen');
  const cards=()=>shown('#spaceTool [data-recipe]');
  const more='[data-k=more]';
  await get('[data-k=cook]');
  check(cards().length===12,'12 first page');
  await photos('[data-recipe] img',12);
  for (let n=24;n<=60;n+=12) {
    await click(more);
    check(cards().length===n,'page '+n);
  }
  const {recipes}=await (await fetch('./data/recipes-bilingual.json')).json();
  const exact=list=>cards().map(c=>c.dataset.recipe).sort().join()===list.map(r=>r.recipeId).sort().join();
  check(!q(more) && exact(recipes) && new Set(cards().map(c=>c.dataset.recipe)).size===60,'catalog');
  const recipeImages=await photos('[data-recipe] img',60);
  for (const card of cards()) {
    const links=[...card.querySelectorAll('a.k-link')];
    check(links.length===2 && links[0].innerText.includes('عربي') && links[1].innerText.includes('EN') &&
      links.every(a=>a.href.startsWith('https://www.youtube.com/watch?v=')),'direct videos '+card.dataset.recipe);
    check(!/kcal|سعرات/i.test(card.innerText),'calories hidden');
  }
  check(!q('[data-k=tab][value=gallery]'),'no kitchen gallery dump tab');
  check(!/\b(EG|DZ|IN|BD|GL)\b|مصري|جزائري|بنغلاديشي|هندي/.test(q('#spaceTool').innerText.split('\n').slice(0,12).join(' ')),'no country filter chips');
  check(!q('iframe') && !q('[data-cal]').checked,'no embeds or calories');
  check(q('[data-k=cook]').innerText===(ar?'اطبخيها خطوة بخطوة':'Cook step-by-step'),'guide label');
  await click('[data-k=cook]');
  const timer=await get('.k-guide [role=timer]'), start=timer.textContent;
  check(/^\d+:\d\d$/.test(start),'clock');
  await click('[data-k=timer]');
  await wait(()=>q('.k-guide [role=timer]').textContent<start,'timer ticks');
  await audit('cooking');
  check(!q('iframe'),'no auto embed');
  await click('[data-k=close]');
  await click('[data-weights] summary');
  const grams=()=>parseFloat(q('[data-weights] mark').textContent);
  const before=grams(), portions=parseInt(q('[data-k=minus]').nextElementSibling.textContent);
  for(let i=0;i<portions;i++) await click('[data-k=plus]');
  check(before>0 && Math.abs(grams()-2*before)<0.11,'scaled grams');
  await click('[data-allergies] summary');
  await click('[data-k=exclude][value=milk]');
  for(let i=0;i<4 && q(more);i++) await click(more);
  check(cards().length>0 && cards().length<60 && exact(recipes.filter(r=>!r.allergenTags.includes('milk'))),'milk exclusion');
  await click('[data-k=tab][value=plans]');
  await get('[data-k=plan]');
  check(shown('[data-k=plan]').length===3 && shown('.k-grid article').length===7,'weekly plans');
  await audit('plans');
  await click('[data-k=tab][value=usda]');
  await fill('[data-food]','apple');
  const usdaRows=(await (await fetch('./data/usda-index.json')).json()).rows.length;
  check(usdaRows===7793 && /apple/i.test(q('[data-results]').innerText) && !/kcal|سعرات/i.test(q('[data-results]').innerText),'USDA matches');
  await audit('USDA');
  await click('[data-space-sec=overview]');
  check(shown('[data-space-recent]').map(b=>b.dataset.spaceRecent).join()==='kitchen,travel','recent eviction');
  await click('[data-space-recent=travel]');
  await get('.bd-trv-query');
  await space('money');
  await fill('#spaceTool [name=currency]','EGP');
  await fill('#spaceTool [name=quick]',ar?'قهوة ٨٥':'coffee 85');
  await click('#spaceTool form button');
  function summary(total,n) {
    const amount=s=>parseFloat(q('#spaceTool article '+s).innerText.match(/-?[\d.]+(?= EGP)/)?.[0]);
    check(amount('h3')===total && amount('p')===total && shown('#spaceTool li').length===n,'ledger and delta '+total+' '+q('#spaceTool').innerText.slice(0,160));
  }
  summary(85,1);
  await click('[data-do=hide]');
  check(['h3','article p','td','li'].every(s=>q('#spaceTool '+s).innerText.includes('••••') &&
    !/85/.test(q('#spaceTool '+s).innerText)),'masked amounts');
  await audit('masked');
  await click('[data-do=hide]');
  for (const [paste,total,n] of [['item,amount\nTea,10\nRice,20',115,2],['item\tamount\nBread\t7\nMilk\t8',130,3]]) {
    await click('#spaceTool details summary');
    await fill('[name=paste]',paste);
    await click('[data-do=import]');
    summary(total,n);
  }
  await click('[data-do=undo]');
  summary(115,2);
  await click('[data-do=receipt]');
  const file='#spaceTool input[type=file][accept="image/*"]';
  await get(file);
  await audit('receipt');
  await click('[data-do=fx]');
  await get('#spaceTool [name=rate]');
  await get('[data-do=swap]');
  await audit('FX');
  await space('outfit');
  await get(file);
  const blur='#spaceTool [name=blur]';
  check(q(blur).checked,'blur default');
  await click(blur);
  check(q(file).disabled && q('[data-action=ask]').disabled && !q('[data-preview] canvas'),'fail closed');
  await click(blur);
  await click('[data-action=add]');
  await fill('#spaceTool [data-pieces] > :last-child [name=piece]','outerwear');
  await click('#spaceTool [name=rain]');
  const feedback=q('#spaceTool output');
  check(feedback.querySelector('p')?.innerText && feedback.querySelector('strong')?.innerText &&
    !/body|weight|BMI|score|وزن|جسم|تقييم|\d+\s*(%|\/10)/iu.test(feedback.innerText),'outfit feedback');
  await audit('style');
  // Studio displays one strength. Verify both strengths and owned alternatives at their source.
  const {evaluateOutfit}=await import('/js/outfit-style.js');
  const look=evaluateOutfit({garments:[{category:'top',color:'ivory'},{category:'bottom',color:'navy'}],
    occasion:'casual',isRainy:true,wardrobe:[{id:'coat',category:'outerwear',color:'black'}]});
  check(look.strengths.length===2 && look.gentleTweak[lang] &&
    look.alternatives.some(a=>a.source==='owned_wardrobe' && a.item.id==='coat'),'owned wardrobe');
  await click('[data-action=palettes]');
  check(shown('#spaceTool article').length===24 && shown('#spaceTool article').every(a=>
    !a.querySelector('img') && /#[\da-f]{6}/i.test(a.innerText)),'sRGB clean swatch palettes');
  await space('faith');
  check(q('#optionalSwitch').getAttribute('aria-checked')==='false' && !q('#readerHost').childElementCount,'faith default');
  await click('#optionalSwitch');
  if (q('.faith-enable-btn')) await click('.faith-enable-btn');
  await get('#readerHost [data-faith-enabled=true]');
  const api=async route=>{
    const res=await fetch('/api/faith/'+route,{cache:'no-store'});
    check(res.ok,'faith '+route);
    return res.json();
  };
  await fill('.faith-form input:first-of-type',2);
  await fill('.faith-form input:nth-of-type(2)',255);
  await fill('.faith-form select','english_saheeh');
  await click('.faith-form button');
  const ayah=await api('ayah?surah=2&ayah=255&edition=english_saheeh');
  await get('[data-card-type=ayah] [data-edition=english_saheeh] .faith-english-text');
  check(ayah.found && ayah.reference.label==='2:255' && ayah.englishStatus==='verified' &&
    ayah.english.edition==='english_saheeh' && ayah.arabic.verbatim && ayah.english.translation &&
    q('.faith-arabic-text bdi').textContent===ayah.arabic.verbatim &&
    q('.faith-english-text').textContent===ayah.english.translation,'verified bilingual ayah');
  const notice=await get('.faith-external-tafsir[data-offline=false]');
  check(notice.querySelector('a').href===ayah.externalTafsir.url && /ibn-kathir/.test(ayah.externalTafsir.url) &&
    notice.innerText.includes(ayah.externalTafsir.externalLinkNotice[lang]),'Ibn Kathir external notice');
  await click('.faith-tabs button:nth-child(2)');
  await fill('.faith-form input',5457);
  await click('.faith-form button');
  await get('[data-card-type=hadith] [data-pairing-blocked=true]');
  check((await api('hadith?id=5457')).pairingBlocked===true && !q('.faith-english-text'),'blocked pairing');
  await click('.faith-tabs button:nth-child(5)');
  await click('.faith-support-consent');
  await click('.faith-shell > button.btn');
  const hold=await api('support-match?emotion=stress&consent=1');
  check(hold.supportMatchingEnabled===false && hold.matches.length===0 &&
    (await get('[data-support-enabled=false]')).innerText.includes('HOLD'),'R03 HOLD');
  await audit('faith');
  await space('study');
  await click('[data-study-tab=ask]');
  await fill('#studyAskIn','photosynthesis');
  await click('#studyAskBtn');
  await wait(()=>q('#studyAskBox .assistant')?.innerText.includes('Photosynthesis stores sunlight') &&
    q('#studyAskBox .study-cite')?.innerText==='[1]' && state().studyNotebooks[0].sources[0].title==='Leaves','BM25 quote and citation');
  await audit('study');
  await close();
  await space('roadmap');
  for (let i=1;i<=10;i++) await get('[data-rm-sw="F'+String(i).padStart(2,'0')+'"]');
  const seal='[data-road-form="F03"]', index=all('[data-capsule]').length;
  const capsule='[data-capsule="'+index+'"]';
  const marker='Secret capsule note 2026', message=marker+' '+lang+' '+crypto.randomUUID();
  const passphrase=crypto.randomUUID();
  const unlockAt=new Date(Date.now()+7*86400000).toISOString().slice(0,10)+'T12:00';
  await fill(seal+' [name=message]',message);
  await fill(seal+' [name=openAt]',unlockAt);
  await fill(seal+' [name=passphrase]',passphrase);
  await click(seal+' button');
  await get(capsule);
  const sealed=state().roadmapState.capsules[index];
  const envelope=JSON.parse(sealed.contentRef);
  check(sealed.protectionMode==='webcrypto' && sealed.status==='sealed' && Date.parse(sealed.openAt)>Date.now() &&
    envelope.alg==='AES-256-GCM' && envelope.ctB64,'F03 encrypted capsule');
  const checkStorage=()=>check(Object.entries(localStorage).every(([key,value])=>
    !key.includes(marker) && !value.includes(marker)),'F03 plaintext in localStorage');
  checkStorage();
  async function unlock(key) {
    await fill(capsule+' [name=passphrase]',key);
    await click(capsule+' [name=early]');
    check(q(capsule+' [name=early]').checked,'F03 early confirmation');
    await click(capsule+' button:not([data-delete-capsule])');
    return wait(()=>q(capsule+' output').textContent,'F03 unlock result');
  }
  const rejection=await unlock(passphrase+'-wrong');
  check(rejection===(ar?'عبارة المرور خاطئة أو الكبسولة تالفة.':'Incorrect passphrase or damaged capsule.') &&
    !document.body.innerText.includes(marker) && !q(seal+' [name=message]').value,'F03 wrong passphrase');
  checkStorage();
  check(await unlock(passphrase)===message && visible(q(capsule+' output')),'F03 verbatim message');
  checkStorage();
  const count=()=>state().habitRules?.length || 0, initial=count();
  await click('#spRmRoutineBtn');
  const added=count()-initial;
  check(added===3 && state().habitRules.slice(initial).every(r=>r.routineId && r.title),'starter routine');
  await click('#spRmYearBtn');
  const review=(await get('#spRmOut article.module-card')).innerText;
  check(/Unique completions|إنجازات فريدة/.test(review) && !/[{}]|object Object/.test(review),'year review');
  const sw='[data-rm-sw=F05]';
  await click(sw);
  check(!q('#spRmYearBtn') && q(sw).getAttribute('aria-checked')==='false','kill switch');
  await click(sw);
  await get('#spRmYearBtn');
  const pin='[data-rm-pin=F05]', title=q(pin).closest('.space-panel-h').querySelector('b').innerText;
  await audit('roadmap');
  await click(pin);
  await tab('today');
  check((await get('#pinnedModulesCard [data-sec=roadmap]')).innerText===title,'Today pin');
  await tab('space');
  await space('play');
  await get('[data-action=swap]');
  check(shown('#spaceTool article svg').length>=1,'five min pastel svg icon');
  const firstIdea=q('#spaceTool article h3').innerText;
  check(/5/.test(q('[data-action=timer]').innerText),'five minute timer');
  await click('[data-action=swap]');
  check(firstIdea!==q('#spaceTool article h3').innerText,'swap idea');
  await click('[data-action=timer]');
  check(q('#spaceTool [role=timer]').textContent==='5:00','five minute countdown');
  await click('[data-action=timer]');
  await audit('swap');
  await click('[data-action=games]');
  check(shown('#spaceTool article [data-action^=game]').length===9,'nine games');
  await click('[data-action=game0]');
  await fill('#spaceTool [name=attr]','living');
  await click('[data-action=question]');
  check(/Yes|No|نعم|لا/.test(q('[data-session] [role=status]').innerText),'interactive turn');
  const hobbyImages=shown('#spaceTool article:has(h4) svg').length;
  check(hobbyImages===16,'16 bespoke hobby SVGs');
  // Studio uses bespoke SVGs. Keep the curated hobby regression independently.
  const {FIVE_MINUTE_HOBBIES:hobbies,getRecommendations}=await import('/js/play-hobbies.js');
  check(hobbies.length===10 && hobbies.some(h=>h.imageId==='BD222') &&
    !hobbies.some(h=>h.imagePath.includes('BD218')),'direct hobby art');
  await Promise.all(hobbies.map(async h=>{
    const img=new Image();
    img.src=h.imagePath;
    await img.decode();
    check(img.naturalWidth>0 && img.currentSrc.endsWith(h.imageId+'.webp'),'curated '+h.imageId);
  }));
  const picks=optIn=>getRecommendations({category:'movie',tastePrefs:{optIn,maxMinutes:1}}).items;
  check(picks(false).length>0 && picks(true).length===0 && picks(false).length>0,'taste consent');
  await click('[data-action=recs]');
  const titleBefore=q('#spaceTool article h3').innerText;
  await click('[data-action=alternative]');
  check(titleBefore && q('#spaceTool article h3').innerText!==titleBefore && !state().recommendationState?.seenIds?.length,'private alternative');
  check(!q('[data-action=expansions]'),'no expansion photo dump tab');
  await click('[data-space-sec=overview]');
  await click('[data-space-sec=customize]');
  check((await get('#custWeekStart')).value===day,'week start preserved');
  await close();
  await click('[data-space-sec=printable]');
  await get('#a4PreviewFrame');
  await audit('print preview');
  clean();
  const registration=await navigator.serviceWorker.ready;
  await wait(()=>registration.active?.state==='activated','SW activation');
  await document.fonts.ready;
  // Keep the app's actual print DOM mounted until CDP delivers afterprint.
  const original=window.print;
  let invoked=false;
  window.print=()=>{invoked=true;};
  try { await click('#printExportBtn'); } finally { window.print=original; }
  check(invoked && document.body.dataset.printing==='1' && q('#bloomPrintArea').textContent.trim(),'print content');
  await document.fonts.ready;
  return {width,height,lang,dir:document.documentElement.dir,steps,weekStart:day,recipeImages,usdaRows,ledgerEGP:115,faith:'2:255 verified, 5457 blocked, R03 HOLD',
    study:'Leaves [1]',capsuleAlgorithm:envelope.alg,added,hobbyImages,...metrics,serviceWorker:registration.active.state};
}

async function flow(lang,origin,session,width,height) {
  const call=(method,params,timeout)=>cdp.send(method,params,session,timeout);
  const run=async phase=>{
    let result;
    for (let attempt=0; attempt<3; attempt++) {
      try {
        result=await call('Runtime.evaluate',{expression:'('+exercise+')('+JSON.stringify(lang)+','+JSON.stringify(phase)+','+width+','+height+')',
          awaitPromise:true,returnByValue:true,userGesture:true},90000);
      } catch(e) {
        if (/navigated or closed/i.test(e.message) && attempt<2) { await ready(); await new Promise(r=>setTimeout(r,300)); continue; }
        throw Error(`[${phase}] `+e.message);
      }
      if (!result.exceptionDetails) break;
      const msg=result.exceptionDetails.exception?.description || result.exceptionDetails.text || '';
      if (/navigated or closed/i.test(msg) && attempt<2) { await ready(); await new Promise(r=>setTimeout(r,300)); continue; }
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
  await new Promise(r=>setTimeout(r,200));
  const point=await run('onboard');
  for (const type of ['mousePressed','mouseReleased']) await call('Input.dispatchMouseEvent',{...point,type,button:'left',clickCount:1});
  await run('seed');
  const {frameTree}=await call('Page.getFrameTree');
  // pagehide saves the old S, so seed after that save and before the new app initializes.
  const seed=await call('Page.addScriptToEvaluateOnNewDocument',{
    source:'if (window===top && location.origin==='+JSON.stringify(origin)+') ('+exercise+')('+JSON.stringify(lang)+',"inject")'
  });
  await call('Page.reload',{ignoreCache:true});
  await until(async()=> {
    try { return (await call('Page.getFrameTree')).frameTree.frame.loaderId!==frameTree.frame.loaderId; }
    catch { return false; }
  },'new document');
  await ready();
  await new Promise(r=>setTimeout(r,250));
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:seed.identifier});
  const result=report.flows[lang+'-'+width]=await run('modules');
  const {data}=await call('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,paperWidth:210/25.4,paperHeight:297/25.4,
    marginLeft:0,marginRight:0,marginTop:0,marginBottom:0});
  const pdf=Buffer.from(data,'base64').toString('latin1');
  assert(pdf.startsWith('%PDF-') && pdf.includes('%%EOF'),'invalid PDF');
  result.pageCount=(pdf.match(/\/Type\s*\/Page\b/g)||[]).length;
  assert.equal(result.pageCount,1,'single A4 page');
  assert.match(pdf,/\/Type\s*\/Pages\b[^>]*\/Count\s+1\b/);
  const media=pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)/);
  assert(media && Math.abs(+media[1]-595.28)<3 && Math.abs(+media[2]-841.89)<3,'A4 dimensions');
}

async function main() {
  assert([join(lab,'candidate'),join(lab,'worktree-v81'),String.raw`E:\AI-Workspace\projects\bloomday`]
    .some(path=>path.toLowerCase()===candidate.toLowerCase()),'unexpected repository path');
  await mkdir(tmp,{recursive:true});
  await mkdir(profile); // Fail closed on an existing profile or concurrent run.
  ownsProfile=true;
  await mkdir(env.AGENT_BROWSER_SOCKET_DIR);
  for (const file of files) {
    try { await lstat(file); throw Error('Existing database file: '+file); }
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
        }, 'en target attachment');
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
    layouts:runs.map(r=>[r.lang,r.dir,r.width,r.height]),heroPx:runs.map(r=>r.hero),
    imageChecks:runs.reduce((n,r)=>n+r.images,0),a4Pages:runs.map(r=>r.pageCount),
    externalRequests:report.externalRequests.length,consoleErrors:report.consoleErrors.length,
    pageErrors:report.pageErrors.length,failures:report.failures.length,
    ...(report.ok?{brokenImages:0,horizontalOverflow:0,defaultAssistantNames:0}:{})}));
  if (!report.ok) process.exitCode=1;
}
