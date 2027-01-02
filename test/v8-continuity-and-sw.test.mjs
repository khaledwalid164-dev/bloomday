import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolveMediaUrl, CLOUD_MEDIA_ORIGIN } from '../public/js/asset-url.js';
import * as sync from '../public/js/sync-and-ai.js';
import { snoozeOccurrence, occurrenceId, projectDayOccurrences } from '../public/js/habits-engine.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url));
const origin = 'https://bloom.example';
const shell = 'bloomday-shell-v12.7.0';
function worker() {
  const handlers = {}, stores = new Map(), notifications = [], windows = [];
  const caches = {
    keys: async () => [...stores.keys()], delete: async k => stores.delete(k),
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return { async addAll(requests) {
        const rows = await Promise.all(requests.map(async req => {
          const res = await env.fetch(req.url);
          if (!res.ok) throw Error('precache failed');
          return ['.' + new URL(req.url).pathname, res];
        }));
        for (const [key,value] of rows) m.set(key,value);
      }, match: async k => m.get(k), put: async (k,v) => m.set(k,v),
        keys: async () => [...m.keys()], delete: async k => m.delete(k) };
    }
  };
  const self = { location: new URL('/sw.js', origin), addEventListener: (k,f) => handlers[k] = f,
    registration: { active: true, showNotification: async (title,opts) => notifications.push({title,...opts}) },
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: async url => windows.push(url) } };
  const env = { self, caches, URL, Request, fetch: async () => new Response('ok') };
  vm.runInNewContext(read('public/sw.js').toString(), env);
  async function fire(k, args = {}) {
    let work;
    handlers[k]({ waitUntil: p => work = p, respondWith: p => work = p, ...args });
    return work;
  }
  return { fire, stores, caches, env, notifications, windows };
}

test('neutral push masks JSON and raw text, click accepts only a single safe route', async () => {
  const {fire, notifications, windows} = worker();
  await fire('push', {data:{json:()=>({title:'private',body:'private',tag:'private',lang:'en'})}});
  await fire('push', {data:{json:()=>{throw Error()},text:()=> 'private'}});
  assert.equal(notifications[0].title, 'BloomDay');
  assert.equal(notifications[0].body, 'You have a reminder from BloomDay');
  assert.equal(notifications[1].body, 'عندك تذكير من BloomDay');
  assert.doesNotMatch(JSON.stringify(notifications), /private/);
  for (const url of ['https://evil.example','javascript:alert(1)','//evil.example','/api','/?open=a&open=b','/?open=x#z','/?open='+'a'.repeat(33),'/?open=today']) {
    await fire('notificationclick',{notification:{close(){},data:{url}}});
    assert.equal(windows.at(-1), url === '/?open=today' ? url : './');
  }
});

test('failed install preserves same-version and previous good shells, health gates cleanup', async () => {
  const {fire,caches,stores,env} = worker();
  const old = ['bloomday-shell-v7.2.0-usda','bloomday-gallery-v7','bloomday-media-v7'];
  for (const name of [...old,shell,'other']) await (await caches.open(name)).put('./index.html','good');
  env.fetch = async url => new Response('body',{status:url.endsWith('app.js') ? 404 : 200});
  await assert.rejects(fire('install'));
  for (const name of [...old,shell]) assert.equal(stores.get(name).get('./index.html'),'good');
  assert.ok(!stores.has(shell+'-staging'));
  env.fetch = async url => new Response(read('public/' + (new URL(url).pathname.slice(1) || 'index.html')));
  await fire('install');
  await fire('activate');
  assert.ok(old.every(k => stores.has(k)));
  await fire('message',{data:{type:'BLOOM_APP_HEALTHY',version:'12.7.0'}});
  assert.ok(old.every(k => !stores.has(k)));
  assert.ok(stores.has(shell) && stores.has('other'));
});

test('media and gallery exclude unsafe responses and serialize bounded eviction', async () => {
  const {fire,env,stores} = worker();
  for (const [folder,cap] of [['media1100',250],['gallery',420]]) {
    const get = (i,headers) => fire('fetch',{request:new Request(origin+'/images/'+folder+'/'+i+'.webp',{headers})});
    const cache = 'bloomday-'+(cap===250?'media':'gallery')+'-v12.7.0';
    for (const overrides of [{status:206},{redirected:true},...['Set-Cookie','Vary','Cache-Control','Cache-Control'].map((k,i)=>({headers:new Headers({[k]:['a=b','*','private','no-store'][i]})})) ,{}]) {
      env.fetch = async () => ({status:200,type:'basic',headers:new Headers(),clone:()=>1,...overrides});
      await get('bad',Object.keys(overrides).length ? {} : {Authorization:'test'});
      assert.equal(stores.get(cache)?.size || 0,0);
    }
    await Promise.all(Array.from({length:cap+8},(_,i)=>get(i)));
    assert.equal(stores.get(cache).size,cap);
  }
});

test('web, native and slim clients keep starters local and stream only catalog extras', () => {
  try {
    for (const [folder, first, last] of [['dishes','R170','R171'],['outfits','H100','H101'],['posters','E100','E101']]) {
      const core = 'images/' + folder + '/' + first + '.webp';
      const extra = 'images/' + folder + '/' + last + '.webp';
      for (const mode of ['web','native','slim']) {
        globalThis.Capacitor = { isNativePlatform: () => mode === 'native' };
        globalThis.BLOOM_MEDIA_REMOTE_FALLBACK = mode === 'slim';
        assert.equal(resolveMediaUrl('/' + core), './' + core);
        assert.equal(resolveMediaUrl('./' + extra), (mode === 'web' ? '.' : CLOUD_MEDIA_ORIGIN) + '/' + extra);
        assert.equal(resolveMediaUrl('images/hobbies/H101.webp'), './images/hobbies/H101.webp');
      }
    }
  } finally {
    delete globalThis.Capacitor;
    delete globalThis.BLOOM_MEDIA_REMOTE_FALLBACK;
  }
});

test('production CORS photos share a 250-entry LRU with local photos and game banks cache separately', async () => {
  const {fire, env, stores} = worker();
  let calls = 0;
  function response(type) {
    return {status:200, ok:true, type, headers:new Headers(), clone:()=>response(type)};
  }
  env.fetch = async req => {
    calls++;
    assert.equal(req.credentials, 'omit');
    return response(req.url.startsWith(CLOUD_MEDIA_ORIGIN) ? 'cors' : 'basic');
  };
  const first = new Request(CLOUD_MEDIA_ORIGIN + '/images/dishes/R171.webp');
  const get = request => fire('fetch', {request});
  await get(first);
  const next = new Request(origin + '/images/hobbies/test.webp');
  await get(next);
  for (let i = 0; i < 248; i++) await get(new Request(origin + '/images/travel/' + i + '.webp'));
  await get(first);
  await get(new Request(origin + '/images/posters/E101.webp'));
  assert.equal(calls, 251);
  const media = stores.get('bloomday-media-v12.7.0');
  assert.equal(media.size, 250);
  assert.ok(media.has(first) && !media.has(next));
  const bank = new Request(origin + '/data/games/trivia.json');
  await get(bank);
  await get(bank);
  assert.equal(calls, 252);
  assert.ok(stores.get(shell).has(bank));
  assert.equal(await get(new Request('https://other.example/images/dishes/R171.webp')), undefined);
});

const id = 'BD-TEST-ONLY-0001';
test('gzip round trips small and large vaults, rejects tampering and reads legacy raw v1', async () => {
  for (const obj of [{a:'يوم'},{a:'BloomDay'.repeat(60000)}]) {
    const e = await sync.encryptVaultPayload(id,obj);
    assert.equal(e.enc,'gzip');
    const {enc, ...stripped} = e;
    assert.equal(await sync.verifyBackupEnvelope(stripped),false);
    if (obj.a.length>400000) assert.ok(e.ct.length<10000);
    assert.deepEqual(await sync.decryptVaultPayload(id,e),obj);
    for (const k of ['iv','ct','sha256','updatedAt','aad','enc']) {
      const value = k==='updatedAt' ? e.updatedAt+1 : (e[k]?.startsWith('A')?'B':'A')+(e[k]||'').slice(1);
      await assert.rejects(sync.decryptVaultPayload(id,{...e,[k]:value}));
    }
  }
  const original = globalThis.CompressionStream;
  let legacy;
  try { globalThis.CompressionStream = undefined; legacy = await sync.encryptVaultPayload(id,{a:1}); }
  finally { globalThis.CompressionStream = original; }
  assert.equal(Object.keys(legacy).length,10);
  assert.deepEqual(await sync.decryptVaultPayload(id,legacy),{a:1});
});

test('merge preserves both edits, nested rows, privacy and deletion evidence on replay', () => {
  const a = {goals:[{id:'g',title:'one'},{id:'gone',rev:1}],habits:[{id:1}],ledgerState:{entries:[{id:'a'}]},settings:{faithEnabled:false,updatedAt:1}};
  const b = {goals:[{id:'g',title:'two',rev:2},{id:'new'}],tombstones:[{entity:'goal',id:'gone',rev:2}],habits:[{id:2}],ledgerState:{entries:[{id:'b'}]},settings:{faithEnabled:true,periodTracker:true,updatedAt:2,lang:'ar'}};
  const merge = sync.mergeVaultStatesNonDestructive;
  const m = merge(a,b);
  assert.deepEqual(m,merge(b,a));
  assert.deepEqual(m.goals.map(g=>g.id),['g','new']);
  assert.deepEqual(m.goals[0]._mergedFromConflictAt.title,['one','two']);
  assert.equal(m.habits.length,2);
  assert.equal(m.ledgerState.entries.length,2);
  assert.equal(m.settings.lang,'ar');
  assert.equal(m.settings.faithEnabled,false);
  assert.equal(m.settings.periodTracker,false);
  assert.deepEqual(merge(m,a).goals,m.goals);
});

test('nested collections keep deletion evidence and newer edits across devices', () => {
  const a = {days:{today:{goals:[{id:'old'}]}}, studyNotebooks:[{id:'n',pages:[{id:'p1'}]}],
    roadmapState:{capsules:[{id:'a'}]}, history:[{id:'old',updatedAt:3}],
    chatSessions:[{id:'c',messages:[{id:'a'}]}], memories:[{id:'m',rev:1}]};
  const b = {deletedGoalIds:['old'],studyNotebooks:[{id:'n',pages:[{id:'p2'}]}],
    roadmapState:{capsules:[{id:'b'}]}, tombstones:{history:[{id:'old',deletedAt:2}]},
    chatSessions:[{id:'c',messages:[{id:'b'}]}], memories:[{id:'m',rev:2,deleted:true}]};
  const merge = sync.mergeVaultStatesNonDestructive;
  const m = merge(a,b);
  assert.deepEqual(m,merge(b,a));
  assert.equal(m.days.today.goals.length,0);
  assert.equal(m.history.length,1);
  assert.equal(m.studyNotebooks[0].pages.length,2);
  assert.equal(m.roadmapState.capsules.length,2);
  assert.equal(m.chatSessions[0].messages.length,2);
  assert.deepEqual(merge(m,a).memories,[]);
  assert.equal(a.memories.length,1);
});

test('v8 telemetry only sends opted-in numeric section counters and no private text', async () => {
  let body;
  const input={syncId:id,localOnly:false,displayName:'private',notes:'private',
    sectionSeconds:{faith:4,ach:1,privacy:2,notes:3,assistant:'private'}};
  const fetchImpl=async (_,init)=>{body=JSON.parse(init.body);return Response.json({ok:true});};
  const opts={fetchImpl,consent:{telemetry:true}};
  assert.equal((await sync.sendDeveloperHeartbeat(input,'',{...opts,state:{consent:{telemetry:false}}})).blocked,true);
  assert.equal(body,undefined);
  assert.equal((await sync.sendDeveloperHeartbeat(input,'',opts)).ok,true);
  assert.deepEqual(body.sectionSeconds,{ach:1});
  assert.doesNotMatch(JSON.stringify(body),/private/);
});

test('vault push reports revision conflict without retry', async () => {
  let calls=0;
  const r = await sync.pushEncryptedVault({syncId:id,localOnly:false,consent:{sync:true}},'',{baseRevision:3,fetchImpl:async (_,init)=>{
    calls++;
    assert.equal(JSON.parse(init.body).baseRevision,3);
    return Response.json({serverRevision:4,serverUpdatedAt:99},{status:409});
  }});
  assert.deepEqual(r,{ok:false,status:409,conflict:true,serverRevision:4,serverUpdatedAt:99});
  assert.equal(calls,1);
});

test('recurring move retries collapse duplicate targets and retarget a single exception', () => {
  const rule={id:'r',period:'day',recurrence:{type:'daily'}}, dueDate='2026-01-02';
  const src={ruleId:'r',dueDate,id:occurrenceId('r','day',dueDate)};
  const first=snoozeOccurrence(rule,src,'2026-01-03');
  const retry=snoozeOccurrence(rule,src,'2026-01-03','move',{existingOccurrences:[...first.occurrences,...first.occurrences],tombstones:first.tombstones});
  assert.equal(retry.occurrences.length,1);
  const next=snoozeOccurrence(rule,src,'2026-01-04','move',{existingOccurrences:retry.occurrences,tombstones:first.tombstones});
  assert.equal(next.tombstones[0].id,first.tombstones[0].id);
  const chain=snoozeOccurrence(rule,first.occurrences[0],'2026-01-04','move',{tombstones:first.tombstones});
  const moves=[...first.tombstones,...chain.tombstones];
  assert.equal(projectDayOccurrences([rule],[],moves,'2026-01-03').occurrences.length,0);
  assert.equal(projectDayOccurrences([rule],[],moves,'2026-01-04').occurrences.length,1);
});

test('both batch launchers pin exact sibling bytes before execution', () => {
  for (const action of ['Install','Uninstall']) {
    const bat=read('windows/'+action+'-BloomDay.bat').toString();
    const hash=createHash('sha256').update(read('windows/'+action+'-BloomDay-Windows.ps1')).digest('hex');
    assert.equal(bat.match(/EXPECTED_SHA256=([a-f0-9]{64})/i)?.[1].toLowerCase(),hash);
    assert.match(bat,/Get-FileHash .*?-Algorithm SHA256[\s\S]+exit \/b [1-9][\s\S]+-ExecutionPolicy Bypass/i);
  }
});
