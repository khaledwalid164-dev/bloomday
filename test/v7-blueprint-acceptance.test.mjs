// Node 24, offline. Seed the cases, never the production encryption nonce.
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import worker from '../worker/src/index.mjs';
import { deriveVaultKey, encryptVaultPayload, decryptVaultPayload, verifyBackupEnvelope } from '../public/js/vault-crypto.js';
import { ALLOWED_TELEMETRY_SECTIONS, CONTINUITY_STATES, sendDeveloperHeartbeat } from '../public/js/sync-and-ai.js';
import { reconcileMoneySummary, toMinorUnits, formatMinorUnits } from '../public/js/spending-ledger.js';
import { convertCurrencyExact } from '../public/js/fx-converter.js';
import { filterTrips, buildMapsSearchUrl, buildDayDirectionsUrl } from '../public/js/travel-planner.js';
import { blurTopFaceRegionCanvas } from '../public/js/outfit-style.js';
import { pickNextMicroActivity } from '../public/js/play-hobbies.js';
import { formatMealSummaryRespectingCalories as summary } from '../public/js/kitchen.js';

const read = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
const pack = name => JSON.parse(read('data/' + name + '.json'));
function family(name, minimum, run) {
  test(name, async t => {
    let count = 0, seed = 0x700000 + name.charCodeAt(0);
    const rand = max => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % max;
    const checks = {};
    for (const key of ['equal','deepEqual','ok','match','rejects','throws']) {
      checks[key] = (...args) => { count++; return assert[key](...args); };
    }
    await run(checks, rand);
    t.diagnostic(count + ' assertions');
    assert.ok(count >= minimum, name + ' fell below its assertion budget');
  });
}

family('1. E2EE vault and authentication', 6000, async (a, rand) => {
  for (let i = 0; i < 12; i++) {
    const id = 'BD-TEST-KEYS-' + String(i).padStart(4, '0');
    const rows = Array.from({length:128}, (_, j) => ({
      name: 'private-name-' + i + '-' + j + '-' + rand(1e8),
      note: 'ملاحظة خاصة ' + j + '/' + rand(1e8)
    }));
    const e = await encryptVaultPayload(id, {rows});
    const wire = JSON.stringify(e);
    const copy = await decryptVaultPayload(' ' + id.toLowerCase() + ' ', JSON.parse(wire));
    a.equal(e.alg, 'AES-256-GCM');
    a.equal(e.kdf, 'PBKDF2-SHA256-210k');
    a.equal(wire.includes(id), false);
    a.equal(copy.rows.length, rows.length);
    for (const [j, row] of rows.entries()) {
      a.equal(copy.rows[j].name, row.name);
      a.equal(copy.rows[j].note, row.note);
      a.equal(wire.includes(row.name), false);
      a.equal(wire.includes(row.note), false);
    }
    const wrong = 'BD-TEST-FAIL-0000';
    await a.rejects(decryptVaultPayload(wrong, e), /Invalid vault or Sync ID/);
    const key = await deriveVaultKey(id);
    a.equal(key.algorithm.length, 256);
    a.equal(key.extractable, false);
    const raw = Buffer.from(JSON.stringify({rows}));
    const legacyIv = crypto.getRandomValues(new Uint8Array(12));
    const legacyCt = Buffer.from(await crypto.subtle.encrypt({
      name:'AES-GCM', iv:legacyIv, additionalData:Buffer.from(String(e.updatedAt))
    }, key, raw));
    function digest(ct, iv, meta) {
      return createHash('sha256').update(ct).update(iv).update(meta).digest('hex');
    }
    const v1Salt = createHash('sha256').update('bloomday-vault-v1:' + id.trim().toUpperCase()).digest().toString('base64');
    const legacy = {v:1, alg:e.alg, kdf:e.kdf, schemaVersion:7, salt:v1Salt,
      updatedAt:e.updatedAt, iv:Buffer.from(legacyIv).toString('base64'),
      ct:legacyCt.toString('base64'), sha256:digest(legacyCt, legacyIv, '')};
    a.equal(Object.keys(legacy).length, 9);
    a.equal(legacy.enc, undefined);
    a.deepEqual(await decryptVaultPayload(id, legacy), {rows});
    a.equal(e.enc, typeof CompressionStream === 'function' && typeof DecompressionStream === 'function'
      ? 'gzip' : undefined);
    if (e.enc === 'gzip') a.ok(Buffer.from(e.ct,'base64').length < legacyCt.length);
    const wrongKey = await deriveVaultKey(wrong);
    for (const envelope of [legacy, e]) {
      const gzip = envelope.enc === 'gzip';
      const isV1 = envelope.v === 1;
      const meta = time => isV1 ? (gzip ? time + ':gzip' : '') : (gzip ? time + ':v2:gzip' : time + ':v2');
      const digestMeta = time => isV1 ? meta(time) : `${meta(time)}:${envelope.saltB64}`;
      const envKey = isV1 ? key : await deriveVaultKey(id, Buffer.from(envelope.saltB64, 'base64'));
      const envWrongKey = isV1 ? wrongKey : await deriveVaultKey(wrong, Buffer.from(envelope.saltB64, 'base64'));
      const iv = Buffer.from(envelope.iv,'base64'), ct = Buffer.from(envelope.ct,'base64');
      const params = {name:'AES-GCM', iv, additionalData:Buffer.from(meta(e.updatedAt) || String(e.updatedAt))};
      const bytes = Buffer.from(await crypto.subtle.decrypt(params, envKey, ct));
      a.deepEqual(JSON.parse((gzip ? gunzipSync(bytes) : bytes).toString()), {rows});
      await a.rejects(crypto.subtle.decrypt(params, envWrongKey, ct), {name:'OperationError'});
      for (const field of ['ct','iv','updatedAt']) {
        const changed = {...envelope};
        if (field === 'updatedAt') changed.updatedAt++;
        else {
          const data = Buffer.from(changed[field],'base64');
          data[rand(data.length)] ^= 1;
          changed[field] = data.toString('base64');
        }
        if (gzip || !isV1 || field !== 'updatedAt') a.equal(await verifyBackupEnvelope(changed), false);
        // Recompute the public digest so rejection must come from GCM authentication.
        changed.sha256 = digest(Buffer.from(changed.ct,'base64'), Buffer.from(changed.iv,'base64'), digestMeta(changed.updatedAt));
        a.equal(await verifyBackupEnvelope(changed), true);
        await a.rejects(decryptVaultPayload(id, changed), {name:'OperationError'});
      }
    }
  }
});

family('2. Developer telemetry scope and admin isolation', 3000, async (a, rand) => {
  const allowed = 'today habits weekly space study companion kitchen money travel style play printable ach fx outfit palettes ideas roadmap customize'.split(' ');
  a.deepEqual(ALLOWED_TELEMETRY_SECTIONS, allowed);
  const forbidden = 'faith cycle wellness spending finance privacy chat assistant private'.split(' ');
  for (const section of forbidden) a.equal(ALLOWED_TELEMETRY_SECTIONS.includes(section), false);
  for (const env of [{}, {BLOOMDAY_ADMIN_TOKEN:'offline-fixture'}]) {
    const r = await worker.fetch(new Request('https://offline.invalid/api/admin/developer-overview'), env, {});
    a.equal(r.status, 401);
    a.equal((await r.json()).ok, false);
  }
  const syncId = 'BD-TEST-ONLY-0001';
  const privateFields = [...forbidden,'memory','notes','aiChat','aiMemories'];
  for (let i = 0; i < 360; i++) {
    const key = allowed[i % allowed.length], n = rand(5000);
    const secret = 'private-' + i;
    const input = {syncId, localOnly:false, displayName:' Test '+i+' ', countryCode:'eg',
      ...Object.fromEntries(privateFields.map(k => [k, secret])),
      sectionSeconds:{...Object.fromEntries(privateFields.map(k => [k,n])), [key]:n+0.5}};
    let sent, calls = 0;
    const fetchImpl = async (url, opts) => {
      calls++;
      sent = JSON.parse(opts.body);
      return Response.json({ok:true});
    };
    const options = {fetchImpl, consent:{sync:true, telemetry:true}};
    a.equal((await sendDeveloperHeartbeat(input, '', options)).ok, true);
    a.deepEqual(sent.sectionSeconds, {[key]:n});
    a.equal(Object.hasOwn(sent, 'displayName'), false);
    a.equal(sent.countryCode, 'EG');
    a.match(sent.syncId, /^sha256:[a-f0-9]{64}$/);
    a.equal(JSON.stringify(sent).includes(secret), false);
    a.deepEqual(Object.keys(sent).sort(), ['appVersion','countryCode','isOnline','lang','platform','sectionSeconds','syncId']);
    a.equal((await sendDeveloperHeartbeat({...input,localOnly:true}, '', options)).blocked, true);
    a.equal((await sendDeveloperHeartbeat(input, '', {fetchImpl,consent:{sync:true}})).blocked, true);
    a.equal((await sendDeveloperHeartbeat(input, '', {fetchImpl,consent:{telemetry:false}})).blocked, true);
    a.equal(calls, 1);
  }
});

// Exact synthetic money-example.json values embedded for CI.
const example = {
  "status": "synthetic_illustration_only",
  "base": "EGP",
  "period": "2026-11",
  "ratesAreFakeDoNotServe": true,
  "fx": {
    "USD_EGP": "40.00",
    "DZD_EGP": null
  },
  "receipt": {
    "approvedId": "A2",
    "currency": "EGP",
    "unit": "minor",
    "lines": [
      {
        "label": "صنف ١",
        "qty": 2,
        "each": 3500
      },
      {
        "label": "صنف ٢",
        "qty": 1,
        "each": 4500
      }
    ],
    "discount": 500,
    "taxExclusive": 1000,
    "total": 12000,
    "disputedDraftId": "A6",
    "readTotalOnDisputedDraft": 13000
  },
  "ledger": [
    {"id":"A1","date":"2026-11-02","kind":"income","currency":"EGP","minorUnits":250000,"category_ar":"دخل","approved":true,"scale":2},
    {"id":"A2","date":"2026-11-03","kind":"expense","currency":"EGP","minorUnits":12000,"category_ar":"بقالة","approved":true,"scale":2},
    {"id":"A3","date":"2026-11-03","kind":"expense","currency":"EGP","minorUnits":4500,"category_ar":"مواصلات","approved":true,"scale":2},
    {"id":"A4","date":"2026-11-04","kind":"transfer","currency":"EGP","minorUnits":30000,"category_ar":"بين حسابين مملوكين","approved":true,"scale":2},
    {"id":"A5","date":"2026-11-04","kind":"refund","currency":"EGP","minorUnits":2000,"category_ar":"بقالة","approved":true,"scale":2,"refundOf":"A2"},
    {"id":"A6","date":"2026-11-04","kind":"expense","currency":"EGP","minorUnits":13000,"category_ar":"بقالة","approved":false,"scale":2},
    {"id":"A7","date":"2026-11-05","kind":"expense","currency":"USD","minorUnits":250,"category_ar":"كتب","approved":true,"scale":2},
    {"id":"A8","date":"2026-11-05","kind":"expense","currency":"DZD","minorUnits":18000,"category_ar":"مواصلات","approved":true,"scale":2}
  ],
  "expectedMinorEGP": {
    "income": 250000,
    "grossExpenseWithKnownFX": 26500,
    "refund": 2000,
    "netExpenseWithKnownFX": 24500,
    "netFlowWithKnownFX": 225500,
    "categoriesAfterRefund": {
      "بقالة": 10000,
      "مواصلات": 4500,
      "كتب": 10000
    },
    "notConverted": [
      {
        "id": "A8",
        "amountMinor": 18000,
        "currency": "DZD"
      }
    ],
    "pending": [
      "A6"
    ],
    "transfers": [
      "A4"
    ],
    "afterRemovingApprovalOfA7": 14500
  }
};
family('3. Blueprint ledger and duplicate approvals', 3000, (a, rand) => {
  const expected = {...example.expectedMinorEGP, receiptCalculatedMinor:12000, disputedDifferenceMinor:1000};
  a.deepEqual(reconcileMoneySummary(example), expected);
  for (let i = 0; i < 300; i++) {
    const ledger = structuredClone(example.ledger);
    for (let j = ledger.length-1; j > 0; j--) {
      const k = rand(j+1);
      [ledger[j],ledger[k]] = [ledger[k],ledger[j]];
    }
    const row = ledger.filter(r => r.approved)[i%7];
    row.approvalId = 'tap-' + i;
    ledger.push({...row, id:'retry-' + i});
    const result = reconcileMoneySummary({...example, ledger});
    for (const [key,value] of Object.entries(expected)) a.deepEqual(result[key], value, key);
    const minor = rand(900000)+1000;
    a.equal(formatMinorUnits(minor,'JPY'), String(minor));
    a.equal(toMinorUnits(String(minor),'JPY'), minor);
    a.throws(() => toMinorUnits(minor+'.1','JPY'), /decimal/);
    a.equal(formatMinorUnits(minor,'KWD'), (minor/1000).toFixed(3));
    a.equal(toMinorUnits((minor/1000).toFixed(3),'KWD'), minor);
  }
});

family('4. FX cross rates, missing rates and rounding', 3000, (a, rand) => {
  const input = {from:'EUR', to:'EGP', rates:{EUR:2,EGP:4}};
  a.equal(convertCurrencyExact({...input,amount:100}).converted, 200);
  for (let i = 0; i < 500; i++) {
    const amount = rand(10000)+1, src = rand(50)+1, dst = rand(50)+1;
    const r = convertCurrencyExact({...input, amount, rates:{EUR:src,EGP:dst}, fetchedAt:100, nowMs:100+86400000+i});
    a.equal(r.convertedMinor, Math.floor((amount*dst*200+src)/(2*src)));
    a.equal(r.rate, dst/src);
    a.equal(r.stale, i>0);
    const bad = convertCurrencyExact({...input,amount,rates:i%2 ? {EUR:src} : {EGP:dst}});
    a.equal(bad.ok,false);
    a.equal(bad.rate,null);
    a.equal(bad.convertedMinor,null);
    const sign = i%2 ? -1 : 1;
    a.equal(convertCurrencyExact({amount:sign*amount+'.005',from:'USD',to:'EUR',manualRate:1}).convertedMinor,sign*(amount*100+1));
    a.equal(convertCurrencyExact({amount:amount+'.0005',from:'USD',to:'KWD',manualRate:1}).convertedMinor,amount*1000+1);
  }
});

family('5. Travel, public directions and time windows', 3000, (a, rand) => {
  const data = pack('travel-pack');
  const countries = ['EG','DZ','IN','BD'];
  a.deepEqual([...data.countries].sort(), [...countries].sort());
  for (let i = 0; i < 350; i++) {
    const country = countries[i%4];
    const trips = filterTrips(data, {country});
    a.ok(trips.length > 0);
    a.ok(trips.every(t => t.country === country));
    const trip = trips[rand(trips.length)];
    const name = data.hubs[trip.hub].ar + ' & Café #'+i;
    const home = {name:'Address '+i, [i%2 ? 'private' : 'isHome']:true};
    a.equal(buildMapsSearchUrl(home),null);
    a.equal(buildMapsSearchUrl({name,address:home.name}), 'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(name));
    const url = new URL(buildDayDirectionsUrl([home,name,'A & B',home,'Museum']));
    a.equal(url.searchParams.get('api'),'1');
    a.equal(url.searchParams.get('origin'),name);
    a.equal(url.searchParams.get('waypoints'),'A & B');
    a.equal(url.searchParams.get('destination'),'Museum');
    a.equal(decodeURIComponent(url.href).includes(home.name),false);
    const hours = 1+rand(10);
    const fixture = {trips:[{...trip,days:2,schedule:[1,2].map(ordinal => ({ordinal,activityMinutesOnly:hours*60}))}]};
    const check = (arrivalHour, departureHour) => filterTrips(fixture,{arrivalHour,departureHour})[0];
    a.equal(check(24-hours,hours).feasible,true);
    a.deepEqual(check(25-hours,hours).warnings,['day_1_insufficient_time']);
    a.deepEqual(check(24-hours,hours-1).warnings,['day_2_insufficient_time']);
  }
});

family('6. Wardrobe, local blur, play history and hidden calories', 3000, (a, rand) => {
  const palettes = pack('palettes'), play = pack('play-pack');
  a.equal(palettes.length,24);
  a.equal(new Set(palettes.map(p=>p.id)).size,24);
  a.ok(play.length >= 120);
  a.equal(new Set(play.map(p=>p.id)).size, play.length);
  for (const p of palettes) {
    a.ok(p.ar && p.en && p.colors.length >= 2);
    for (const color of p.colors) a.match(color,/^#[\da-f]{6}$/i);
  }
  for (const item of play) {
    a.ok(item.ar && item.en && item.minutes > 0);
    a.equal(item.requiresNetwork,false);
    a.equal(item.requiresUpload,false);
  }
  for (let i=0; i<350; i++) {
    const height = rand(1000)+1, width = rand(800)+1;
    const calls = [];
    const ctx = {filter:'none',save(){},resetTransform(){},beginPath(){},clip(){},
      rect(...args){calls.push(args);},drawImage(){calls.push(this.filter);},restore(){calls.push('restored');}};
    a.equal(blurTopFaceRegionCanvas({width,height,getContext:()=>({})}),false);
    a.equal(blurTopFaceRegionCanvas({width,height,getContext:()=>ctx},0.25),true);
    a.deepEqual(calls[0],[0,0,width,Math.ceil(height/4)]);
    a.match(calls[1],/^blur\(\d+px\)$/);
    a.equal(calls[2],'restored');
    const eight = Array.from({length:8},(_,j)=>play[(i+j)%40]);
    const recentIds = eight.map(x=>x.id);
    a.equal(pickNextMicroActivity(eight,{recentIds}).id,recentIds[0]);
    a.equal(pickNextMicroActivity(eight.slice(1),{recentIds}).id,recentIds[1]);
    const kcal = rand(500)+500, protein_g = rand(40)+1;
    const meal = {name:'Soup '+kcal+' kcal',kcal,protein_g};
    const hidden = summary(meal);
    a.equal(hidden,summary({...meal,kcal:kcal+100},{hideCalories:true}));
    a.equal(hidden.includes(String(kcal)),false);
    a.match(hidden,new RegExp('protein '+protein_g+' g'));
    a.ok(summary(meal,{hideCalories:false}).includes(kcal+' kcal'));
  }
});

// Import the real state migrator and its dependencies without booting the DOM.
async function loadMigrator() {
  const app = new URL('../public/js/app.js',import.meta.url);
  const source = read('js/app.js');
  const end = source.indexOf('let S = defState();');
  assert.ok(end > source.indexOf('function migrate(o)'));
  const prefix = source.slice(0,end).replace(/from '([.][^']+)'/g, (_,path) => "from '"+new URL(path,app).href+"'");
  return (await import('data:text/javascript;base64,'+Buffer.from(prefix+'\nexport {migrate};').toString('base64'))).migrate;
}

family('7. State continuity, bilingual status and verified backups', 3000, async (a, rand) => {
  const migrate = await loadMigrator();
  const keys = 'saved_local waiting_sync synced needs_review storage_full attachment_pending verified_backup'.split(' ');
  a.deepEqual(Object.keys(CONTINUITY_STATES).sort(),keys.sort());
  for (const {ar,en} of Object.values(CONTINUITY_STATES)) {
    a.match(ar,/\p{Script=Arabic}/u);
    a.match(en,/[A-Za-z]/);
  }
  // Follow an actual 0002 → 0003 → 0004 database through both upgrades.
  const db = new DatabaseSync(':memory:');
  try {
    const apply = name => db.exec(read('../worker/migrations/' + name + '.sql'));
    apply('0001_init');
    apply('0002_companion_and_push');
    const insert = db.prepare('INSERT INTO user_states(sync_id_hash,updated_at,payload_json) VALUES (?,?,?)');
    const originals = Array.from({length:300}, (_,i) => JSON.stringify({i,note:rand(1e9),deleted:i%3===0}));
    originals.forEach((raw,i)=>insert.run('fixture-'+i,i,raw));
    for (const step of ['0003_v6_extended','0004_v7_vault_and_telemetry']) {
      apply(step);
      const rows = db.prepare('SELECT payload_json FROM user_states ORDER BY updated_at').all();
      a.equal(rows.length,originals.length);
      rows.forEach((row,i)=>a.equal(row.payload_json,originals[i]));
    }
  } finally { db.close(); }
  // Local schema 3/4/5 spans two prior formats. Vault schema is separately versioned.
  const id = 'BD-TEST-SAVE-0001';
  for (let i=0; i<10; i++) {
    const records = Array.from({length:64},(_,j)=>({id:i+'-'+j,text:'entry '+rand(1e9)}));
    const old = {v:3,syncId:id,habitEvents:records,deletedGoalIds:records.map(r=>r.id),
      settings:{theme:'auto'},days:{today:{records}},lang:i%2?'en':'ar'};
    const current = migrate(old);
    a.equal(current.settings.theme,'light');
    const previous = {...old,v:4,settings:{theme:'light'}};
    const next = migrate(JSON.parse(JSON.stringify(previous)));
    a.equal(next.v,6);
    a.equal(next.syncId,id);
    a.equal(next.localOnly,false);
    const optedOut = migrate({...previous, localOnly:true, _userSetLocalOnly:true});
    a.equal(optedOut.localOnly,true);
    a.equal(next.lang,old.lang);
    const envelope = await encryptVaultPayload(id,next);
    a.equal(await verifyBackupEnvelope(envelope),true);
    for (const field of Object.keys(envelope)) {
      const broken = {...envelope};
      delete broken[field];
      a.equal(await verifyBackupEnvelope(broken),false);
    }
    const restored = await decryptVaultPayload(id,envelope);
    for (const [j,r] of records.entries()) {
      a.deepEqual(current.habitEvents[j],r);
      a.deepEqual(next.habitEvents[j],r);
      a.deepEqual(restored.habitEvents[j],r);
      a.deepEqual(restored.days.today.records[j],r);
      a.equal(restored.deletedGoalIds[j],r.id);
    }
  }
});
