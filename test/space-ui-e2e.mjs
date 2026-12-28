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
    } else if (method==='Fetch.requestPaused') {
      const bad = external(p.request.url);
      if (bad) report.externalRequests.push(new URL(p.request.url).origin);
      await send(bad?'Fetch.failRequest':'Fetch.continueRequest',
        bad?{requestId:p.requestId,errorReason:'BlockedByClient'}:{requestId:p.requestId},s);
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
async function exercise(lang,phase) {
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
  const visible = el=>el && el.getClientRects().length && getComputedStyle(el).visibility==='visible';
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
    await get(id==='overview' ? '[data-space-sec="kitchen"]' : '[data-space-sec="overview"]');
    clean();
  }
  async function photos(n) {
    const imgs = all('#page-space article.module-card img.space-photo');
    check(imgs.length===n,'image count '+imgs.length);
    imgs.forEach(i=>i.loading='eager');
    await wait(()=>imgs.every(i=>i.complete && i.naturalWidth>0 && i.src.startsWith(location.origin+'/images/curated/') && i.src.endsWith('.webp')),'curated WebP '+n);
    return imgs.length;
  }
  if (phase==='onboard') {
    await click('[data-ob-lang="'+lang+'"]');
    await click('#obNext1');
    await fill('#obName','Sam');
    await click('#obNext2');
    const go = await get('#obGo');
    check(innerWidth===320 && innerHeight===640,'viewport');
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
    s.studyNotebooks=[{id:'nb_e2e',title:'Science',sources:[{id:'src_e2e',title:'Leaves',text,textPreview:text}]}];
    localStorage.setItem('bloomday.v2',JSON.stringify(s));
    return true;
  }
  await wait(()=>document.readyState==='complete' && document.documentElement.lang===lang && q('#page-today') && !q('#obGo'),'app reload');
  await tab('today');
  const steps = ar?8000:10000;
  await click('#btnAddGoalTop');
  await fill('#goalIn',ar?'مشي ٨٠٠٠ خطوة':'Walk 10,000 steps');
  await click('#addBtn');
  await wait(()=>Object.values(state().days).some(d=>d.goals?.some(g=>g.kind==='count' && +g.target===steps)) &&
    q('#goalList').innerText.replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[,٬\s]/g,'').includes(String(steps)),'steps '+steps);
  await tab('habits');
  for (const mode of ['Light','Rest']) {
    const sel='#page-habits [data-act="toggle'+mode+'Day"]';
    for (const v of ['true','false']) {
      await click(sel);
      check(q(sel).getAttribute('aria-pressed')===v,mode+' toggle');
    }
  }
  await tab('weekly');
  const day = q('#wkStartSel').value==='1'?'0':'1';
  await fill('#wkStartSel',day);
  check(q('#wkStartSel').value===day && String(state().settings.weekStart)===day,'week start');
  await tab('space');
  await space('kitchen');
  const ids = ()=>all('[data-portions]').map(i=>i.dataset.portions).sort();
  await wait(()=>ids().length===20 && q('#spFood').closest('label').innerText.includes('7793'),'20 recipes and USDA 7793');
  const data = await (await fetch('./data/recipes-bilingual.json')).json();
  const recipes = data.recipes || data;
  const exact = list=>JSON.stringify(ids())===JSON.stringify(list.map(r=>r.recipeId).sort());
  check(exact(recipes) && new Set(ids()).size===20,'recipe catalog');
  const recipeImages = await photos(20);
  await fill('#spFood','apple');
  check(q('#spFoods p b') && /apple/i.test(q('#spFoods').innerText),'USDA matches');
  check(q('#spKitCalSw').getAttribute('aria-checked')==='false' &&
    !/kcal|سعرات/i.test(q('#spFoods').innerText+all('#page-space article').map(e=>e.innerText).join('')),'calories hidden');
  const first=q('[data-portions]'), servings=+first.value;
  const grams=()=>parseFloat(q('[data-portions]').closest('article').querySelector('li').innerText.split('·').at(-1));
  const before=grams();
  await fill('[data-portions]',servings*2);
  check(before>0 && Math.abs(grams()-2*before)<0.11,'scaled grams');
  await click('[data-exclude=milk]');
  check(ids().length>0 && ids().length<20 && exact(recipes.filter(r=>!r.allergenTags.includes('milk'))),'milk exclusion');
  await space('spending');
  async function expense(mode,text,total) {
    await fill('#spExpense [name=mode]',mode);
    await fill('#spExpense [name=currency]','EGP');
    // Keep entries inside the comparable period even on the 31st of a longer month.
    const date='#spExpense [name=date]';
    await fill(date,q(date).value.slice(0,8)+'01');
    await fill('#spExpInp',text);
    await click('#spExpAddBtn');
    await click('#spApprove');
    summary(total);
  }
  function summary(total) {
    const el=q('#spExpense + section'), line=el.querySelector('div')?.innerText || '';
    const amounts = [...el.innerText.matchAll(/(-?\d+(?:\.\d+)?)\s*EGP/g)].map(m=>Number(m[1]));
    check(line.includes('Δ') && amounts.join(',')===[total,total,0,total].join(','),'monthly and MoM '+total+' '+amounts);
  }
  await expense('text',ar?'قهوة ٨٥':'coffee 85',85);
  await expense('table','item,amount\nTea,10\nRice,20',115);
  await expense('table','item\tamount\nBread\t7\nMilk\t8',130);
  await click('#spExpUndoBtn');
  summary(115);
  check(all('#page-space article').length===2,'ledger undo');
  await space('outfit');
  await fill('#spOutfitOcc',all('#spOutfitOcc option').find(o=>!o.selected).value);
  for (const category of ['top','bottom','outerwear']) {
    await fill('#spGarment',category);
    await click(category==='outerwear'?'[data-wear=wardrobe]':'[data-wear=items]');
  }
  if (!q('#spRain').checked) await click('#spRain');
  const outfit=q('#page-space article'), feedback=outfit.innerText;
  check([...outfit.querySelectorAll('p')].filter(p=>p.innerText.startsWith('✓')).length===2 &&
    outfit.querySelectorAll('b').length===1 && outfit.querySelector('b').nextSibling.textContent.trim() &&
    /From your wardrobe|من خزانتك/.test(feedback) && !/body|weight|BMI|score|وزن|جسم|تقييم|\d+\s*(%|\/10)/iu.test(feedback),'outfit feedback');
  await space('faith');
  check(q('#spFaithSw').getAttribute('aria-checked')==='false' && !q('#spFaithRoot'),'faith default');
  await click('#spFaithSw');
  if (q('.faith-enable-btn')) await click('.faith-enable-btn');
  await get('#spFaithRoot [data-faith-enabled=true]');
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
  await space('study');
  await fill('#spStudyBm25Q','photosynthesis');
  await click('#spStudyBm25Btn');
  check((await get('#spStudyBm25Out article q')).textContent.includes('Photosynthesis stores sunlight') &&
    /Leaves.*\[1\]/.test(q('#spStudyBm25Out article b').innerText),'BM25 quote and citation');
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
  await click(pin);
  await tab('today');
  check((await get('#pinnedModulesCard [data-sec=roadmap]')).innerText===title,'Today pin');
  await tab('space');
  await space('play');
  await click('[data-play-game="20_questions"]');
  await click('[data-ask=living]');
  check(/Living\?\s*(Yes|No)|حي؟\s*(نعم|لا)/.test(q('#spPlayOut').innerText),'interactive turn');
  const hobbyImages=await photos(10);
  const grid='#page-space article.module-card ';
  const direct=q(grid+'img[src*="BD222.webp"]');
  check(direct?.naturalWidth>0 && direct.currentSrc.includes('BD222.webp'),'BD222 direct hobby image');
  check(!q(grid+'img[src*="BD218.webp"]') && !all(grid+'img').some(img=>img.currentSrc.includes('BD218.webp')),
    'unexpected BD218 hobby fallback');
  const taste='#spRecs [name=taste]', genre='#spRecs [name=genre]';
  check(!q(taste).checked && q(genre).disabled,'recommendations opt-in default');
  await click(taste);
  await get(genre);
  await click('#spRecs button');
  await get('#spRecs output p b');
  await click(taste);
  check(q(genre).disabled && !q('#spRecs output').textContent,'opt out');
  await space('privacy');
  check(q('#spLocalSw').getAttribute('aria-checked')==='true' && all('[data-con-key]').length>0,'local privacy');
  await get('#spOpenDelModalBtn');
  await space('customize');
  const name=await get('#custAssistantName');
  check(!name.value && !name.hasAttribute('placeholder') && !state().assistantName && q('#custWeekStart').value===day,'C01');
  await space('printable');
  await click('#page-space [data-act=printOpen]');
  await get('#a4PreviewFrame');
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
  return {steps,weekStart:day,recipeImages,usdaRows:7793,ledgerEGP:115,faith:'2:255 verified, 5457 blocked, R03 HOLD',
    study:'Leaves [1]',capsuleAlgorithm:envelope.alg,added,hobbyImages,hobbyImage:'BD222.webp',serviceWorker:registration.active.state};
}

async function flow(lang,origin,session) {
  const call=(method,params,timeout)=>cdp.send(method,params,session,timeout);
  const run=async phase=>{
    let result;
    for (let attempt=0; attempt<3; attempt++) {
      try {
        result=await call('Runtime.evaluate',{expression:'('+exercise+')('+JSON.stringify(lang)+','+JSON.stringify(phase)+')',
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
  await call('Emulation.setDeviceMetricsOverride',{width:320,height:640,mobile:true,deviceScaleFactor:1});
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
  const result=report.flows[lang]=await run('modules');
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
  assert.equal(candidate.toLowerCase(),join(lab,'candidate').toLowerCase());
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
  for (const lang of ['ar','en']) {
    try {
      if (lang==='en') {
        const { browserContextId } = await cdp.send('Target.createBrowserContext');
        const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
        activeSession = await until(async () => {
          for (const [tid, sid] of cdp.pages.entries()) if (tid === targetId) return sid;
          return null;
        }, 'en target attachment');
      }
      await flow(lang,origin,activeSession);
    } catch(e) { report.failures.push(lang+' '+(e.stack||e.message)); }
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
  report.ok=['ar','en'].every(l=>report.flows[l]?.pageCount===1) &&
    [report.externalRequests,report.consoleErrors,report.pageErrors,report.failures].every(a=>a.length===0);
  await mkdir(dirname(output),{recursive:true});
  await writeFile(output,JSON.stringify(report,null,2)+'\n');
  console.log(report.ok?'PASS':'FAIL',output);
  if (!report.ok) process.exitCode=1;
}
