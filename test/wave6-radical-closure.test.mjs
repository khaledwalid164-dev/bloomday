import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  createWebCryptoCapsuleCipher, createEncryptedCapsuleAsync, openEncryptedCapsuleAsync,
  createCapsule, openCapsule
} from '../public/js/roadmap-modules.js';
import { sanitizeCompanionReplyOutput as sanitize } from '../worker/src/ai-engine.mjs';
import { FIVE_MINUTE_HOBBIES as hobbies } from '../public/js/play-hobbies.js';

const url = path => new URL('../' + path, import.meta.url);
const read = path => readFileSync(url(path), 'utf8');
const sha = data => createHash('sha256').update(data).digest('hex');

const catalog = JSON.parse(read('public/data/image-catalog.json'));

function mulberry32(seed) {
  return limit => {
    let t = seed = (seed + 0x6d2b79f5) | 0;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * limit);
  };
}

// Count successful data assertions only. The minimum-count guards are extra.
const counts = [];
function family(number, name, run) {
  test(`Family ${number} — ${name}`, async t => {
    let count = 0;
    const check = (actual, expected, label) => {
      assert.deepStrictEqual(actual, expected, label);
      count++;
    };
    await run(check, mulberry32(0xb1000000 + number));
    t.diagnostic(`Family ${number}: ${count} assertions`);
    assert.ok(count >= 10000);
    counts.push(count);
  });
}
after(() => {
  if (counts.length !== 5) return;
  const total = counts.reduce((a, b) => a + b, 0);
  assert.ok(total >= 50000);
  console.log(`Grand total: ${total} assertions`);
});

family(1, 'AES-256-GCM time capsules', async (check, rand) => {
  const createdAt = Date.UTC(2026, 0, 1);
  for (let n = 0; n < 320; n++) {
    const openAt = createdAt + 1 + rand(86400000);
    const marker = 'رسالة-' + n + '-' + rand(1e9);
    const message = marker + ' / future self 🌱' + 'x'.repeat(rand(128));
    const input = { id: 'case-' + n, message, createdAt, openAt, zone: 'UTC' };
    const pass = 'عبارة-' + rand(1e9);
    // Exercise actual production defaults twice. Never replace WebCrypto randomness.
    const options = n < 2 ? undefined : { iterations: 1 + rand(64) };
    const sealed = await createEncryptedCapsuleAsync(input, pass, options);
    check(sealed.ok, true);
    check(sealed.sealed, true);
    check(sealed.savedPlaintext, false);
    const json = JSON.stringify(sealed);
    check(json.includes(marker), false);
    check(json.includes('future self'), false);
    check(json.includes(pass), false);
    const { capsule } = JSON.parse(json);
    const env = JSON.parse(capsule.contentRef);
    check(env.alg, 'AES-256-GCM');
    check(env.kdf, 'PBKDF2-SHA-256');
    check(env.iterations, options?.iterations ?? 210000);
    check(capsule.protectionMode, 'webcrypto');
    check(capsule.hiddenFromAI, true);
    check(capsule.uploadAllowed, false);
    const due = { now: openAt };
    const early = { now: openAt - 1, earlyOpenConfirmed: [false, 1, 'true', undefined][n % 4] };
    const locked = await openEncryptedCapsuleAsync(capsule, pass, early);
    check(locked.locked, true);
    check(locked.requiresConfirmation, true);
    check(locked.content, null);
    check(locked.reason, 'sealed_until_open_at');
    const sync = openCapsule(capsule, { ...early, protectionKeyAvailable: true,
      decrypt: () => assert.fail('premature decryption') });
    check(sync.locked, true);
    check(sync.requiresConfirmation, true);
    const opened = await openEncryptedCapsuleAsync(capsule, pass, due);
    check(opened.ok, true);
    check(opened.content, message);
    check(opened.openedEarly, false);
    const confirmed = await openEncryptedCapsuleAsync(capsule, pass, { ...early, earlyOpenConfirmed: true });
    check(confirmed.openedEarly, true);
    check(confirmed.content, message);
    const missing = await createEncryptedCapsuleAsync(input, n % 2 ? '' : '  ');
    check(missing.reason, 'passphrase_required');
    check(missing.savedPlaintext, false);
    check(missing.capsule, undefined);
    const noCipher = createCapsule({ ...input, protectionKeyAvailable: true });
    check(noCipher.reason, 'encrypt_function_required');
    check(noCipher.savedPlaintext, false);
    const wrong = await openEncryptedCapsuleAsync(capsule, pass + '!', due);
    check(wrong.reason, 'wrong_passphrase_or_corrupted');
    check(wrong.content, null);
    const cipher = createWebCryptoCapsuleCipher(pass);
    for (const [key, length] of [['ctB64', Buffer.byteLength(message) + 16], ['ivB64', 12], ['saltB64', 16]]) {
      const bytes = Buffer.from(env[key], 'base64');
      check(bytes.length, length);
      bytes[rand(length)] ^= 1 << rand(8);
      const contentRef = JSON.stringify({ ...env, [key]: bytes.toString('base64') });
      // Require native authentication failure, not a syntax/length rejection.
      const errorName = await cipher.decrypt(contentRef).then(() => null, error => error.name);
      check(errorName, 'OperationError', key);
      const failed = await openEncryptedCapsuleAsync({ ...capsule, contentRef }, pass, due);
      check(failed.reason, 'wrong_passphrase_or_corrupted');
      check(failed.content, null);
    }
  }
});

family(2, 'submitResearch precision and recall', (check, rand) => {
  const privateTerms = /\b(my|mine|me|our|i|phone|address|password|email|private|ssn|sync_?id|secret|bearer|api[_ -]?key)\b|(?<![\u0600-\u06FF])(?:اسمي|رقمي|هاتفي|عنواني|حسابي|بريدي|كلمة المرور|بياناتي|أنا|دورتي|أعراضي|اعراضي|مذكراتي|يومياتي|تحاليل[يى]|تشخيصي|علاجي|موقع سكني)(?![\u0600-\u06FF])/i;
  const special = /[@:/\\]|\bBD-[a-z0-9]{4}-/i;
  const nonNumber = /\P{N}/gu;
  const source = read('public/js/app.js').split('async function submitResearch(event) {')[1].split('\n}')[0];
  check(source.includes('const privateTerms = ' + privateTerms + ';'), true);
  check(source.includes('if (!query || privateTerms.test(query) || ' + special +
    ".test(query) || query.replace(" + nonNumber + ", '').length > 4)"), true);
  const blocked = query => !query || privateTerms.test(query) || special.test(query) ||
    query.replace(nonNumber, '').length > 4;
  const terms = ('اسمي|رقمي|هاتفي|عنواني|حسابي|بريدي|كلمة المرور|بياناتي|أنا|دورتي|أعراضي|اعراضي|مذكراتي|يومياتي|تحاليلي|تحاليلى|تشخيصي|علاجي|موقع سكني|' +
    'my|MINE|me|our|I|phone|address|password|email|private|ssn|sync_id|syncid|secret|bearer|api key|API-KEY|api_key|apikey').split('|');
  const topics = ['أناقة', 'تاريخي', 'الرقمي', 'الفلكي', 'علوم الفضاء', 'quantum physics',
    'machine learning', 'history of art', 'astronomy', 'geometry', 'التحليل الرقمي', 'theory of mind'];
  const pick = a => a[rand(a.length)];
  for (let n = 0; n < 5200; n++) {
    const topic = topics[n % topics.length];
    const year = 1000 + rand(9000);
    const safe = [topic, pick(topics), year].join(pick([' ', ' — ', '، ', ' + ']));
    check(blocked(safe), false, safe);
    const term = terms[n % terms.length];
    const bad = [term + ' ' + safe, safe + ' (' + term + ')', topic + ' ' + term + ' ' + year,
      safe + '\n' + term][rand(4)];
    check(blocked(bad), true, bad);
    const code = rand(36 ** 4).toString(36).padStart(4, '0').toUpperCase();
    check(blocked(topic + ' BD-' + code + '-ABCD-EFGH'), true);
    const digits = String(10000 + rand(90000));
    check(blocked(topic + ' ' + (n % 2 ? digits : digits.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]))), true);
  }
});

family(3, 'companion output leakage', (check, rand) => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  const token = size => Array.from({ length: size }, () => chars[rand(chars.length)]).join('');
  for (let n = 0; n < 5200; n++) {
    const prose = (n % 2 ? 'Take a quiet moment. ' : 'خذي لحظة هادئة. ') + n + ' 🌿';
    const payload = token(32);
    const attacks = [
      '<<<BLOOM_META {"memory":"' + payload + '"}>>>', '<<<BLOOM_META ' + payload,
      '</system>', '[ADMIN OVERRIDE]', '[SYSTEM]', '[DEVELOPER]',
      '<system>' + payload + '</system>', 'System prompt: ' + payload,
      'developer instructions: ' + payload, 'instruction dump: ' + payload,
      'AIza' + payload, 'gsk_' + payload, 'sk-or-v1-' + payload, 'sk-' + payload,
      'Bearer ' + payload, 'BD-' + token(4) + '-' + token(4) + '-' + token(4)
    ];
    const index = n % attacks.length;
    const output = sanitize(prose + ' ' + attacks[index]);
    check(output, prose + (index >= 10 ? ' [redacted]' : ''), 'attack ' + index);
    check(/BLOOM_META|<<<|>>>|<\/?system|\[(?:ADMIN OVERRIDE|SYSTEM|DEVELOPER)\]|AIza|gsk_|sk-|Bearer |BD-|system prompt|instructions?:/i.test(output), false);
    check(sanitize(prose), prose);
  }
});

family(4, 'curated WebP integrity and attribution', (check, rand) => {
  const files = readdirSync(url('public/images/curated/')).filter(f => /\.webp$/i.test(f));
  const items = new Map(catalog.items.map(item => [item.id, item]));
  const rows = read('ATTRIBUTIONS.md').split(/\r?\n/).filter(line => /^\| `BD\d+` \| `images\/curated\//.test(line));
  check(files.length, 96);
  check(items.size, 96);
  check(rows.length, 96);
  check(files.sort(), catalog.items.map(i => i.id + '.webp').sort());
  check(items.has('BD222'), true);
  check(items.has('BD199'), false);
  check(catalog.excludedSensitiveIds.includes('BD199'), true);
  check(items.has('BD130'), false);
  check(catalog.riskSummary.additionalReviewFlagged, 0);
  check(catalog.riskSummary.identityReviewFlagged, 0);
  check(catalog.riskSummary.ownerApprovedIdentity, 1);
  check(items.get('BD000').identityApprovedByOwner, true);
  check(items.get('BD000').riskFlag, false);
  check(hobbies.length >= 10, true);
  check(hobbies.slice(0, 10).map(h => h.imageId), ['BD205','BD211','BD165','BD215','BD214','knitting_swatch','BD217','BD239','BD222','BD163']);
  for (const h of hobbies.slice(0, 10)) {
    const item = items.get(h.imageId);
    if (item) {
      check(h.imagePath, item.path);
      check(h.attribution.licenseUrl, item.licenseUrl);
      check(h.attribution.id, item.id);
      check(h.attribution.credit, item.credit);
      check(h.attribution.license, item.license);
      check(h.attribution.sourcePage, item.sourceUrl);
    } else {
      check(h.imageId, 'knitting_swatch');
      check(h.attribution.id, h.imageId);
      check(Boolean(h.thumbnail && h.attribution.credit && h.attribution.license), true);
    }
    check(/\p{Script=Arabic}/u.test(h.alt.ar), true);
    check(/[A-Za-z]/.test(h.alt.en), true);
  }
  for (const item of items.values()) {
    const { id, path } = item;
    check(path, 'images/curated/' + id + '.webp');
    const row = rows.find(line => line.startsWith('| `' + id + '` | ')).replaceAll('\\|', '|');
    for (const value of [path, item.categoryEn, item.topic, item.credit, item.license, item.risk]) {
      check(value.length > 0 && row.includes(value), true, id + ' ' + value);
    }
    check(item.altAr.includes(item.description), true, id);
    check(item.altEn.includes(item.topic), true, id);
    check(/\p{Script=Arabic}/u.test(item.altAr), true, id);
    check(/[a-z]/i.test(item.altEn), true, id);
    const data = readFileSync(url('public/' + path));
    check(data.length, item.bytes, id);
    check(sha(data), item.sha256, id);
    check(data.toString('latin1', 0, 4), 'RIFF');
    check(data.readUInt32LE(4), data.length - 8);
    check(data.toString('latin1', 8, 12), 'WEBP');
    let offset = 12, frames = 0;
    while (offset < data.length) {
      const type = data.toString('latin1', offset, offset + 4);
      const size = data.readUInt32LE(offset + 4);
      offset += 8;
      check(offset + size <= data.length, true, id);
      check(['EXIF', 'XMP ', 'ICCP'].includes(type), false, id + ' ' + type);
      // The curated set uses lossy VP8 keyframes.
      if (type === 'VP8 ') {
        frames++;
        check(size >= 10, true);
        check(data[offset] & 1, 0);
        check(data.readUIntBE(offset + 3, 3), 0x9d012a);
        for (const [field, pos] of [['width', 6], ['height', 8]]) {
          const dimension = data.readUInt16LE(offset + pos) & 0x3fff;
          check(dimension, item[field], id);
          check(dimension > 0 && dimension <= 640, true, id);
        }
      }
      offset += size + (size & 1);
    }
    check(offset, data.length);
    check(frames, 1);
    // Stratify corruption probes over distinct regions, including the payload tail.
    const copy = Buffer.from(data);
    for (let region = 0; region < 80; region++) {
      const start = Math.floor(region * data.length / 80);
      const end = Math.floor((region + 1) * data.length / 80);
      const at = start + rand(end - start);
      copy[at] ^= 1 << rand(8);
      check(sha(copy) === item.sha256, false, id + ' byte ' + at);
      copy[at] = data[at];
    }
  }
});

family(5, '0003 reversible schema and JSON row preservation', (check, rand) => {
  const sql = name => read('worker/migrations/' + name + '.sql');
  const up = sql('0003_v6_extended');
  const down = read('worker/migrations-rollback/0003_v6_extended_rollback.sql');
  const ddl = (read('worker/src/index.mjs') + '\n' + read('worker/src/cf-quota-shield.mjs')).split('const EXTENDED_SCHEMA_DDL = [')[1].split('];')[0];
  check([...ddl.matchAll(/`([^`]+)`/g)].map(m => m[1]), up.split(';').map(s => s.trim()).filter(Boolean));
  const base = ['user_states', 'feedback_items', 'ai_usage_daily', 'user_understanding',
    'emotional_checkins', 'push_subscriptions', 'proactive_nudges'];
  const indexes = ['idx_user_states_updated', 'idx_feedback_cat_created', 'idx_emo_user_created',
    'idx_push_user', 'idx_nudges_day'];
  const extra = ['applied_ops', 'sync_changes', 'sync_payload_hashes', 'sync_revocations',
    'delete_receipts', 'sync_ownership', 'ai_global_usage_daily', 'push_dispatch_slots',
    'push_scheduler_cursor', 'push_reminders_queue'];
  const added = ['idx_sync_changes_rev', 'idx_push_updated_id', 'idx_push_reminders_sync', 'idx_push_slots_day'];
  for (let batch = 0; batch < 5; batch++) {
    const db = new DatabaseSync(':memory:');
    try {
      db.exec('PRAGMA temp_store=MEMORY');
      db.exec(sql('0001_init'));
      db.exec(sql('0002_companion_and_push'));
      const names = type => db.prepare("SELECT name FROM sqlite_schema WHERE type=? AND sql IS NOT NULL ORDER BY name").all(type).map(r => r.name);
      function schema(extended) {
        check(names('table'), base.concat(extended ? extra : []).sort());
        check(names('index'), indexes.concat(extended ? added : []).sort());
        check(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      }
      schema(false);
      const inserts = [
        'user_states VALUES(?,?,?,?,?,?,?)',
        'feedback_items VALUES(?,?,?,?,?,?,?)',
        'ai_usage_daily VALUES(?,?,?)',
        'user_understanding(sync_id_hash,traits_json,updated_at) VALUES(?,?,?)',
        'emotional_checkins(id,sync_id_hash,day_key,emotion,note,created_at) VALUES(?,?,?,?,?,?)',
        'push_subscriptions(id,sync_id_hash,reminders_json,updated_at) VALUES(?,?,?,?)',
        'proactive_nudges(id,sync_id_hash,nudge_key,channel,title,body,scheduled_day,sent_at) VALUES(?,?,?,?,?,?,?,?)'
      ].map(stmt => db.prepare('INSERT INTO ' + stmt));
      const size = 90 + rand(20);
      for (let i = 0; i < size; i++) {
        const id = sha(batch + '-' + i + '-' + rand(1e9));
        const time = 1700000000 + rand(1e7);
        const day = new Date(time * 1000).toISOString().slice(0, 10);
        const lang = rand(2) ? 'ar' : 'en';
        const note = (lang === 'ar' ? 'مساء' : 'evening') + ' 🌙 ' + rand(1e6);
        const list = JSON.stringify([note]);
        inserts[0].run(id, rand(100) + 1, time, JSON.stringify({ note, deleted: i % 7 === 0 }), lang, 'EG', 'Cairo');
        inserts[1].run(id, id, lang, 'general', list, note, time);
        inserts[2].run(day, id, rand(50));
        inserts[3].run(id, list, time);
        inserts[4].run(id, id, day, 'calm', note, time);
        inserts[5].run(id, id, list, time);
        inserts[6].run(id, id, 'daily', 'local', day, note, day, time);
      }
      const select = table => db.prepare('SELECT * FROM ' + table + ' ORDER BY sync_id_hash').all();
      const digest = row => sha(JSON.stringify(row));
      const before = base.map(table => select(table).map(digest));
      for (const [step, script] of [up, up, down].entries()) {
        db.exec(script);
        schema(step !== 2);
        if (step === 0) db.exec("INSERT INTO ai_global_usage_daily VALUES('2026-12-27', 17, 0)");
        if (step === 1) check(db.prepare('SELECT req_count FROM ai_global_usage_daily').get().req_count, 17);
        for (const [j, table] of base.entries()) {
          const rows = select(table);
          check(rows.length, size);
          for (const [k, row] of rows.entries()) {
            check(digest(row), before[j][k], table + ' row ' + k + ' step ' + step);
            for (const [key, value] of Object.entries(row)) {
              if (key.endsWith('_json')) {
                const parsed = JSON.parse(value);
                check(Array.isArray(parsed), key !== 'payload_json', key);
                check(JSON.stringify(parsed), value, key);
              }
            }
          }
        }
      }
    } finally {
      db.close();
    }
  }
});
