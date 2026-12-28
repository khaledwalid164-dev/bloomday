import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createBloomDayServer } from '../server/dev-server.mjs';
import { projectDayOccurrences } from '../public/js/habits-engine.js';

const browser = ['BraveSoftware/Brave-Browser/Application/brave.exe','Google/Chrome/Application/chrome.exe']
  .map(name => 'C:/Program Files/' + name).find(existsSync);
assert(browser, 'Brave or Chrome is required');
const instant = Date.parse('2026-04-15T07:30:00Z');
const date = n => new Date(instant - n * 86400000).toISOString().slice(0,10);

function demo(lang) {
  const t = (ar,en) => lang === 'ar' ? ar : en;
  const goals = [t('نزهة صباحية','Morning walk'), t('قراءة عشر صفحات','Read ten pages'),
    t('مراجعة دورة الماء','Review the water cycle'), t('رسم زهرة','Sketch a flower')]
    .map((title,i) => ({id:'g'+i,t:title,cat:['sport','read','study','general'][i],
      kind:'check', target:1, count:+(i<2), done:i<2}));
  const days = {}, habitEvents = [];
  const habitRules = [t('شاي','Tea'), t('قراءة','Read'), t('ري النباتات','Water plants')]
    .map((title,i) => ({id:'h'+i,title,cat:goals[i].cat,kind:'check',target:1,
      startDate:date(7),rev:1,recurrence:{type:'daily'}}));
  for(let n=7;n>=0;n--) {
    days[date(n)] = {goals: n ? goals.map(g=>({...g,id:g.id+'-'+n,done:true,count:1})) : goals};
    const {occurrences} = projectDayOccurrences(habitRules,[],[],date(n),'Africa/Cairo');
    for(const o of occurrences.slice(0,n ? 3 : 1)) habitEvents.push({
      id:'ev'+o.id, occurrenceId:o.id,ruleId:o.ruleId,dueDate:date(n),type:'complete',
      delta:1,appliedAt:instant-n*86400000-3600000,deviceId:'demo'
    });
  }
  const title=t('دورة الماء','The water cycle');
  const summary=t('تنتقل المياه بين الأرض والهواء في دورة مستمرة تحركها حرارة الشمس.',
    'Water moves between the ground and the air in a continuous cycle powered by sunlight.');
  const keyPoints=[t('التبخر يحوّل الماء إلى بخار.','Evaporation turns water into vapor.'),
    t('يتكثف البخار ليكوّن السحب.','Vapor condenses into clouds.'),
    t('يعود الماء إلى الأرض مع المطر.','Rain brings water back to Earth.')];
  return {v:5,lang,name:t('نور','Noor'),onboarded:true,localOnly:true,created:date(7),
    profile:{cityDisplay:t('القاهرة','Cairo')},settings:{theme:'light',fontSize:'sm',reduceMotion:true,
      cardOrder:['hero','goals','ring','energy','pinned','sug','msg','finish']},
    days,habitRules,habitEvents,routines:[{id:'morning',title:t('صباح هادئ','Quiet morning'),steps:habitRules.map(r=>r.title)}],
    weatherCache:{current:{temp:24,code:1,isDay:true,feelsLike:24,humidity:45,wind:9},daily:[],hourly:[]},
    aiChat:[t('كيف أبدأ المراجعة؟','How can I start reviewing?'),
      t('ابدئي برسم سحابة، ثم تتبعي رحلة قطرة ماء.','Start with a cloud and trace the journey of one raindrop.')]
      .map((text,i)=>({id:'m'+i,text,role:i?'assistant':'user',sessionId:'default',ts:instant-60000+i*1000})),
    studyNotebooks:[{id:'water',title,sources:[{id:'s1',kind:'text',title,text:summary+' '+keyPoints.join(' ')}],
      analysis:{summary,keyPoints,flashcards:[{front:t('كيف تتشكل السحب؟','How do clouds form?'),back:keyPoints[1]}]}}],
    printable:{priorities:goals.slice(0,3).map(g=>({text:g.t,done:g.done}))}};
}

async function connect(dir, child) {
  let port;
  for(let i=0;i<150 && child.exitCode===null;i++){
    try { port=Number((await readFile(join(dir,'DevToolsActivePort'),'utf8')).split('\n')[0]); } catch {}
    if(port) break;
    await wait(100);
  }
  assert(port,'No DevTools port, browser exit '+child.exitCode);
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  // Attach only to the isolated blank page.
  const socket=new WebSocket(pages.find(p=>p.type==='page' && p.url==='about:blank').webSocketDebuggerUrl);
  await once(socket,'open');
  let id=0;
  const pending=new Map();
  socket.onmessage=({data})=>{
    const msg=JSON.parse(data);
    if(msg.method==='Runtime.exceptionThrown') console.warn(msg.params.exceptionDetails.exception?.description);
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  };
  function call(method,params={}) {
    return new Promise((resolve,reject)=>{
      const key=++id;
      const timer=setTimeout(()=>reject(Error('Timeout: '+method)),15000);
      pending.set(key,msg=>{
        clearTimeout(timer);
        if(msg.error) reject(Error(msg.error.message));
        else resolve(msg.result);
      });
      socket.send(JSON.stringify({id:key,method,params}));
    });
  }
  return call;
}

const dir=await mkdtemp('E:/AI-Workspace/tmp/bloomday-play-');
let server,child,call;
try {
  server=await createBloomDayServer({port:0,host:'127.0.0.1',dbPath:join(dir,'demo.sqlite')});
  child=spawn(browser,['--headless=new','--remote-debugging-port=0','--user-data-dir='+dir,
    '--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions',
    '--disable-default-apps','--no-first-run','--no-default-browser-check','--disable-gpu',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--proxy-server=127.0.0.1:1',
    '--proxy-bypass-list=127.0.0.1','--in-process-gpu',
    ...(process.env.BLOOMDAY_ISOLATED_CAPTURE==='1'?['--no-sandbox']:[]),'about:blank'],
    {windowsHide:true,stdio:'ignore',env:{...process.env,TMP:dir,TEMP:dir}});
  // The managed Windows workspace denies separate GPU subprocesses.
  call=await connect(dir,child);
  console.log(await call('Browser.getVersion').then(r=>r.product));
  await call('Page.enable');
  await call('Runtime.enable');
  await call('Network.enable');
  await call('Network.setBypassServiceWorker',{bypass:true});
  await call('Network.setBlockedURLs',{urls:['https://*','http://*/api/*','ws://*','wss://*']});
  await call('Emulation.setDeviceMetricsOverride',{width:360,height:640,deviceScaleFactor:3,mobile:true});
  await call('Emulation.setTimezoneOverride',{timezoneId:'Africa/Cairo'});
  await call('Emulation.setScrollbarsHidden',{hidden:true});
  async function run(expression) {
    const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }
  async function ready(selector) {
    for(let i=0;i<100;i++){
      if(await run('!!document.querySelector('+JSON.stringify(selector)+')')) return;
      await wait(60);
    }
    throw Error(selector+' missing: '+await run('document.body.innerText.slice(0,350)'));
  }
  async function click(selector) {
    await ready(selector);
    await run('document.querySelector('+JSON.stringify(selector)+').click()');
    await wait(250);
  }
  for(const lang of ['ar','en']){
    const folder=new URL('../store-assets/screenshots/'+lang+'/',import.meta.url);
    await mkdir(folder,{recursive:true});
    const {identifier}=await call('Page.addScriptToEvaluateOnNewDocument',{source:
      'delete Navigator.prototype.serviceWorker;'+
      'const OriginalDate=Date; window.Date=class extends OriginalDate {constructor(...a){super(...(a.length?a:['+instant+']))} static now(){return '+instant+'}};'+
      'localStorage.setItem("bloomday.v2",'+JSON.stringify(JSON.stringify(demo(lang)))+');'});
    async function home(){
      await call('Page.navigate',{url:server.url+'/?demoLang='+lang});
      await wait(450);
      await ready('html[lang='+lang+'][dir='+(lang==='ar'?'rtl':'ltr')+'] #weatherToggleBtn');
    }
    async function shot(name,selector,offset=0){
      await ready(selector);
      await run('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:"start",behavior:"instant"})');
      if(offset) await run('window.scrollBy(0,-'+offset+')');
      await wait(450);
      await run('Promise.all([document.fonts.ready,...Array.from(document.images).filter(i=>i.getBoundingClientRect().top<640 && i.getBoundingClientRect().bottom>0).map(i=>i.decode())]).then(()=>true)');
      const {data}=await call('Page.captureScreenshot',{format:'png',fromSurface:true});
      const path=new URL(name+'.png',folder);
      await writeFile(path,Buffer.from(data,'base64'));
      const png=await readFile(path);
      assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(8),13);
      assert.equal(png.toString('ascii',12,16),'IHDR');
      assert.equal(png.readUInt32BE(16),1080);
      assert.equal(png.readUInt32BE(20),1920);
      assert(png.length>20480 && png.length<2000000);
      console.log(lang,name,'1080x1920',png.length);
    }
    await home();
    await shot('01-today-weather','#hero',10);
    await click('#nav button[data-tab=habits]');
    await shot('02-habits-routines','#page-habits section:has([data-hab-toggle])',16);
    await click('#btnStudy');
    await ready('.study-summary-text');
    await shot('03-companion-study','.field:has(#studyGoalIn)');
    await home();
    await click('[data-tab=space]');
    await click('[data-space-sec=kitchen]');
    await ready('#spKitAskBtn');
    await click('[data-space-sec=overview]');
    await click('[data-space-sec=play]');
    const puzzle='article:has(img[src*="BD222"])';
    await shot('04-space-kitchen-hobbies',puzzle+' ~ '+puzzle,12);
    await click('[data-space-sec=overview]');
    await click('[data-space-sec=privacy]');
    await shot('05-printable-privacy','.space-panel:has(#spLocalSw[aria-checked=true])',14);
    await call('Page.removeScriptToEvaluateOnNewDocument',{identifier});
  }
} finally {
  if(child && child.exitCode===null){
    const exited=once(child,'exit');
    if(call) await call('Browser.close').catch(()=>child.kill());
    else child.kill();
    await exited;
  }
  await server?.close();
  await rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});
}
