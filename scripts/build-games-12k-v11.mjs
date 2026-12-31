#!/usr/bin/env node
// BloomDay v11.0 — Generates 6 x 2,000 = 12,000 curated, zero-duplicate AR+EN game questions
// + expands public/data/play-pack.json from 40 -> 120 5-minute break activities with emojis.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GAMES_DIR = path.join(ROOT, 'public', 'data', 'games');
const PLAY_PACK_PATH = path.join(ROOT, 'public', 'data', 'play-pack.json');
const DIFF_LABELS = {
  ar: ['سهل', 'متوسط', 'صعب', 'بالغ الصعوبة'],
  en: ['Easy', 'Medium', 'Hard', 'Expert']
};
const PER_TIER = 500;

// Deterministic mulberry32 PRNG for reproducible builds
function makeRng(seed = 20261111) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = makeRng(20261111);
const randInt = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function shuffle(arr, r = rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a || 1; };
const lcm = (a, b) => Math.abs((a / gcd(a, b)) * b);
const isPrime = n => {
  if (n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  for (let i = 3; i * i <= n; i += 2) if (n % i === 0) return false;
  return true;
};
const nextPrime = n => { let k = Math.max(2, n + 1); while (!isPrime(k)) k++; return k; };
const prevPrime = n => { let k = n - 1; while (k >= 2 && !isPrime(k)) k--; return k; };
const fact = n => { let f = 1; for (let i = 2; i <= n; i++) f *= i; return f; };
const perm = (n, r) => { let v = 1; for (let i = 0; i < r; i++) v *= (n - i); return v; };
const comb = (n, r) => {
  if (r < 0 || r > n) return 0;
  r = Math.min(r, n - r);
  let v = 1;
  for (let i = 1; i <= r; i++) v = (v * (n - r + i)) / i;
  return Math.round(v);
};
const modPow = (base, exp, mod) => {
  let res = 1;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0) { if (e & 1) res = (res * b) % mod; b = (b * b) % mod; e >>= 1; }
  return res;
};
const divisors = n => {
  const out = [];
  for (let i = 1; i * i <= n; i++) if (n % i === 0) { out.push(i); if (i !== n / i) out.push(n / i); }
  return out.sort((a, b) => a - b);
};
const totient = n => {
  let result = n, m = n;
  for (let p = 2; p * p <= m; p++) if (m % p === 0) { while (m % p === 0) m /= p; result -= Math.floor(result / p); }
  if (m > 1) result -= Math.floor(result / m);
  return result;
};
const fracStr = (n, d) => {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(n, d);
  n /= g; d /= g;
  return d === 1 ? String(n) : `${n}/${d}`;
};
const cleanNum = v => {
  const r = Math.round(v * 1000) / 1000;
  return Number.isInteger(r) ? String(r) : String(r);
};

// Bank container with strict deduplication on qAr & qEn + 4 distinct options
function createBank(type) {
  const buckets = [[], [], [], []];
  const seenAr = new Set();
  const seenEn = new Set();
  const localRng = makeRng(type.split('').reduce((s, c) => s * 31 + c.charCodeAt(0), 777));

  function makeOpts(ansAr, ansEn, distractors) {
    const pairs = [[String(ansAr), String(ansEn)]];
    const usedAr = new Set([norm(ansAr)]);
    const usedEn = new Set([norm(ansEn)]);
    for (const [dAr, dEn] of distractors) {
      const a = String(dAr), e = String(dEn);
      if (!a.trim() || !e.trim()) continue;
      if (usedAr.has(norm(a)) || usedEn.has(norm(e))) continue;
      pairs.push([a, e]);
      usedAr.add(norm(a));
      usedEn.add(norm(e));
      if (pairs.length === 4) break;
    }
    if (pairs.length < 4) return null;
    const sh = shuffle(pairs, localRng);
    const ansIdx = sh.findIndex(([a, e]) => a === String(ansAr) && e === String(ansEn));
    return { optsAr: sh.map(x => x[0]), optsEn: sh.map(x => x[1]), ansIdx };
  }

  function add(diff, qAr, qEn, ansAr, ansEn, distractors, expAr, expEn) {
    if (buckets[diff].length >= PER_TIER) return false;
    const qa = String(qAr).trim(), qe = String(qEn).trim();
    const na = norm(qa), ne = norm(qe);
    if (!qa || !qe || !expAr || !expEn) return false;
    if (seenAr.has(na) || seenEn.has(ne)) return false;
    const built = makeOpts(ansAr, ansEn, distractors);
    if (!built || built.ansIdx < 0) return false;
    seenAr.add(na);
    seenEn.add(ne);
    buckets[diff].push([diff, qa, qe, built.optsAr, built.optsEn, built.ansIdx, String(expAr).trim(), String(expEn).trim()]);
    return true;
  }

  const count = d => buckets[d].length;
  const finalize = () => {
    for (let d = 0; d < 4; d++) {
      if (buckets[d].length !== PER_TIER) {
        throw new Error(`[${type}] tier ${d} has ${buckets[d].length}/${PER_TIER} items`);
      }
    }
    return { schema: 'bloomday.gamebank.v11', type, total: 2000, diffLabels: DIFF_LABELS, items: buckets.flat() };
  };
  return { add, count, finalize, seenAr, seenEn };
}

function numDistractors(ans, deltas = [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 10, -10, 6, -6, 7, -7, 8, -8, 12, -12], allowNeg = false) {
  const out = [];
  const candidates = shuffle(deltas, rng);
  for (const d of candidates) {
    const v = Math.round((ans + d) * 1000) / 1000;
    if (!allowNeg && v < 0) continue;
    if (v === ans) continue;
    out.push([cleanNum(v), cleanNum(v)]);
  }
  return out;
}

// ============================================================================
// 1. MATHS BANK (2,000 items = 500 x 4 tiers, 100% JS-computed & verified)
// ============================================================================
function buildMaths() {
  const bank = createBank('maths');
  const wpAr = ['تفاحة', 'كتابًا', 'قلمًا', 'زهرة', 'بطاقة', 'قطعة حلوى', 'نجمة', 'صدفة'];
  const wpEn = ['apples', 'books', 'pens', 'flowers', 'cards', 'cookies', 'stars', 'shells'];
  const tryLoop = (diff, quota, fn) => {
    let guard = 0;
    while (bank.count(diff) < quota && guard++ < quota * 40) fn();
  };

  // Tier 0 (Easy): 500
  tryLoop(0, 90, () => {
    const a = randInt(12, 95), b = randInt(8, 89), ans = a + b;
    bank.add(0, `ما ناتج: ${a} + ${b} ؟`, `What is ${a} + ${b}?`, ans, ans,
      numDistractors(ans, [1, -1, 2, -2, 10, -10, 5, -5, 9, -9, 11, -11]),
      `بجمع العشرات والآحاد: ${a} + ${b} = ${ans}.`, `Adding tens and ones: ${a} + ${b} = ${ans}.`);
  });
  tryLoop(0, 180, () => {
    const a = randInt(25, 130), b = randInt(7, a - 4), ans = a - b;
    bank.add(0, `ما ناتج: ${a} − ${b} ؟`, `What is ${a} − ${b}?`, ans, ans,
      numDistractors(ans, [1, -1, 2, -2, 10, -10, 3, -3, 5, -5, 9, -9]),
      `بطرح ${b} من ${a} نحصل على ${ans}.`, `Subtracting ${b} from ${a} gives ${ans}.`);
  });
  tryLoop(0, 270, () => {
    const a = randInt(2, 14), b = randInt(2, 12), ans = a * b;
    bank.add(0, `ما ناتج: ${a} × ${b} ؟`, `What is ${a} × ${b}?`, ans, ans,
      [[a * (b + 1), a * (b + 1)], [a * (b - 1), a * (b - 1)], [ans + b, ans + b], [ans - b, ans - b], ...numDistractors(ans, [2, -2, 4, -4, 6, -6, 10])],
      `ضرب ${a} في ${b} يعني جمع ${a} لنفسه ${b} مرات = ${ans}.`, `Multiplying ${a} by ${b} gives ${ans}.`);
  });
  tryLoop(0, 340, () => {
    const b = randInt(2, 12), q = randInt(3, 18), a = b * q;
    bank.add(0, `ما ناتج: ${a} ÷ ${b} ؟`, `What is ${a} ÷ ${b}?`, q, q,
      numDistractors(q, [1, -1, 2, -2, 3, -3, 4, 5]),
      `لأن ${b} × ${q} = ${a}، فإن ناتج القسمة هو ${q}.`, `Because ${b} × ${q} = ${a}, the quotient is ${q}.`);
  });
  tryLoop(0, 390, () => {
    const w = randInt(3, 18), h = randInt(2, 14), isArea = rng() < 0.5;
    if (isArea) {
      const ans = w * h;
      bank.add(0, `ما مساحة مستطيل طوله ${w} سم وعرضه ${h} سم؟ (سم²)`, `What is the area of a ${w} cm × ${h} cm rectangle? (cm²)`, ans, ans,
        [[2 * (w + h), 2 * (w + h)], [ans + w, ans + w], [Math.max(1, ans - h), Math.max(1, ans - h)], ...numDistractors(ans, [4, -4, 6, 8])],
        `مساحة المستطيل = الطول × العرض = ${w} × ${h} = ${ans} سم².`, `Rectangle area = length × width = ${w} × ${h} = ${ans} cm².`);
    } else {
      const ans = 2 * (w + h);
      bank.add(0, `ما محيط مستطيل طوله ${w} سم وعرضه ${h} سم؟ (سم)`, `What is the perimeter of a ${w} cm × ${h} cm rectangle? (cm)`, ans, ans,
        [[w + h, w + h], [w * h, w * h], ...numDistractors(ans, [2, -2, 4, -4, 6])],
        `المحيط = 2 × (${w} + ${h}) = ${ans} سم.`, `Perimeter = 2 × (${w} + ${h}) = ${ans} cm.`);
    }
  });
  tryLoop(0, 435, () => {
    const pct = pick([10, 20, 25, 50]);
    const mult = pct === 25 ? 4 : pct === 50 ? 2 : 10;
    const base = randInt(2, 24) * mult;
    const ans = (base * pct) / 100;
    bank.add(0, `كم يساوي ${pct}% من ${base} ؟`, `What is ${pct}% of ${base}?`, ans, ans,
      numDistractors(ans, [2, -2, 4, -4, 5, -5, 10, 1, -1]),
      `${pct}% × ${base} = ${base} × ${pct}/100 = ${ans}.`, `${pct}% of ${base} = ${base} × ${pct}/100 = ${ans}.`);
  });
  tryLoop(0, 500, () => {
    const i = randInt(0, wpAr.length - 1), a = randInt(12, 45), b = randInt(5, 29), c = randInt(2, Math.min(18, a + b - 2));
    const ans = a + b - c;
    bank.add(0, `معك ${a} ${wpAr[i]}، اشتريت ${b} ثم أعطيت صديقتك ${c}. كم تبقى معك؟`, `You had ${a} ${wpEn[i]}, bought ${b}, and gave away ${c}. How many remain?`, ans, ans,
      [[a + b + c, a + b + c], ...numDistractors(ans, [1, -1, 2, -2, 5, -5, 3, -3])],
      `${a} + ${b} − ${c} = ${ans}.`, `${a} + ${b} − ${c} = ${ans}.`);
  });

  // Tier 1 (Medium): 500
  tryLoop(1, 80, () => {
    const a = randInt(4, 24), b = randInt(2, 12), c = randInt(2, 12), kind = randInt(0, 2);
    if (kind === 0) {
      const ans = a + b * c;
      bank.add(1, `احسبي حسب ترتيب العمليات: ${a} + ${b} × ${c}`, `Evaluate using order of operations: ${a} + ${b} × ${c}`, ans, ans,
        [[(a + b) * c, (a + b) * c], [ans + b, ans + b], [ans - c, ans - c], ...numDistractors(ans, [2, -2, 4, -4, 10])],
        `ننفّذ الضرب أولاً: ${b} × ${c} = ${b * c}، ثم نضيف ${a} = ${ans}.`, `Multiply first: ${b} × ${c} = ${b * c}, then add ${a} = ${ans}.`);
    } else if (kind === 1) {
      const ans = (a + b) * c;
      bank.add(1, `ما قيمة: (${a} + ${b}) × ${c} ؟`, `What is (${a} + ${b}) × ${c}?`, ans, ans,
        [[a + b * c, a + b * c], [ans + c, ans + c], [ans - c, ans - c], ...numDistractors(ans, [4, -4, 6, 10])],
        `نبدأ بالأقواس: ${a} + ${b} = ${a + b}، ثم × ${c} = ${ans}.`, `Parentheses first: ${a} + ${b} = ${a + b}, then × ${c} = ${ans}.`);
    } else {
      const ans = a * b - c;
      bank.add(1, `احسبي: ${a} × ${b} − ${c}`, `Compute: ${a} × ${b} − ${c}`, ans, ans,
        [[a * Math.max(0, b - c), a * Math.max(0, b - c)], [ans + c, ans + c], ...numDistractors(ans, [2, -2, 3, -3, 5, 10])],
        `${a} × ${b} = ${a * b}، ثم نطرح ${c} = ${ans}.`, `${a} × ${b} = ${a * b}, then subtract ${c} = ${ans}.`);
    }
  });
  tryLoop(1, 150, () => {
    const n = randInt(11, 35);
    if (rng() < 0.5) {
      const ans = n * n;
      bank.add(1, `ما قيمة ${n}² (مربع العدد ${n})؟`, `What is ${n}² (the square of ${n})?`, ans, ans,
        [[n * 2, n * 2], [(n + 1) * (n + 1), (n + 1) * (n + 1)], [(n - 1) * (n - 1), (n - 1) * (n - 1)], ...numDistractors(ans, [10, -10, 4, -4, 20])],
        `${n}² = ${n} × ${n} = ${ans}.`, `${n}² = ${n} × ${n} = ${ans}.`);
    } else {
      const sq = n * n;
      bank.add(1, `ما قيمة √${sq} ؟`, `What is √${sq}?`, n, n,
        numDistractors(n, [1, -1, 2, -2, 3, -3, 5, 10]),
        `لأن ${n} × ${n} = ${sq}، إذن √${sq} = ${n}.`, `Since ${n} × ${n} = ${sq}, √${sq} = ${n}.`);
    }
  });
  tryLoop(1, 225, () => {
    const d1 = pick([2, 3, 4, 5, 6, 8, 10, 12]), d2 = pick([2, 3, 4, 5, 6, 8, 10, 12]);
    const n1 = randInt(1, d1 - 1), n2 = randInt(1, d2 - 1);
    const num = n1 * d2 + n2 * d1, den = d1 * d2;
    const g = gcd(num, den), rn = num / g, rd = den / g;
    const ans = fracStr(rn, rd);
    const ds = [
      [fracStr(n1 + n2, d1 + d2), fracStr(n1 + n2, d1 + d2)],
      [fracStr(rn + 1, rd), fracStr(rn + 1, rd)],
      [fracStr(Math.max(1, rn - 1), rd), fracStr(Math.max(1, rn - 1), rd)],
      [fracStr(rn, rd + 1), fracStr(rn, rd + 1)],
      [fracStr(rn + 2, rd + 1), fracStr(rn + 2, rd + 1)],
      [fracStr(rn + 1, Math.max(2, rd - 1)), fracStr(rn + 1, Math.max(2, rd - 1))]
    ];
    bank.add(1, `اجمعي وبسّطي: ${n1}/${d1} + ${n2}/${d2}`, `Add and simplify: ${n1}/${d1} + ${n2}/${d2}`, ans, ans, ds,
      `نوحد المقامين على ${den}: (${n1 * d2} + ${n2 * d1})/${den} = ${num}/${den} = ${ans}.`,
      `Common denominator ${den}: (${n1 * d2} + ${n2 * d1})/${den} = ${num}/${den} = ${ans}.`);
  });
  tryLoop(1, 300, () => {
    const pct = pick([5, 12, 15, 20, 25, 30, 35, 40, 45, 60, 75, 80]);
    const base = randInt(2, 18) * 20;
    const ans = (base * pct) / 100;
    if (!Number.isInteger(ans)) return;
    bank.add(1, `ما قيمة ${pct}% من ${base} ؟`, `What is ${pct}% of ${base}?`, ans, ans,
      numDistractors(ans, [2, -2, 4, -4, 5, -5, 10, -10, 6, -6]),
      `${base} × ${pct} ÷ 100 = ${ans}.`, `${base} × ${pct} ÷ 100 = ${ans}.`);
  });
  tryLoop(1, 370, () => {
    const a = randInt(2, 9), x = randInt(2, 22), b = randInt(3, 35), c = a * x + b;
    bank.add(1, `حلّي المعادلة: ${a}x + ${b} = ${c}، فما قيمة x؟`, `Solve for x: ${a}x + ${b} = ${c}`, x, x,
      numDistractors(x, [1, -1, 2, -2, 3, -3, 4, 5]),
      `نطرح ${b} فيصبح ${a}x = ${c - b}، ثم نقسم على ${a} فنجد x = ${x}.`, `Subtract ${b}: ${a}x = ${c - b}, divide by ${a}: x = ${x}.`);
  });
  tryLoop(1, 435, () => {
    const r1 = randInt(1, 6), r2 = randInt(1, 6);
    if (r1 === r2) return;
    const unit = randInt(3, 25), total = (r1 + r2) * unit, big = Math.max(r1, r2) * unit;
    bank.add(1, `قُسّم مبلغ ${total} بنسبة ${r1}:${r2}. ما قيمة النصيب الأكبر؟`, `Divide ${total} in the ratio ${r1}:${r2}. What is the larger share?`, big, big,
      [[Math.min(r1, r2) * unit, Math.min(r1, r2) * unit], [unit, unit], ...numDistractors(big, [unit, -unit, 5, -5, 10, 4])],
      `مجموع الأجزاء = ${r1 + r2}، قيمة الجزء = ${total} ÷ ${r1 + r2} = ${unit}، الأكبر = ${Math.max(r1, r2)} × ${unit} = ${big}.`,
      `Total parts = ${r1 + r2}, one part = ${unit}, larger share = ${Math.max(r1, r2)} × ${unit} = ${big}.`);
  });
  tryLoop(1, 500, () => {
    const speed = randInt(30, 110), hrs = pick([1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
    const dist = speed * hrs;
    if (!Number.isInteger(dist)) return;
    bank.add(1, `تسير سيارة بسرعة ${speed} كم/س لمدة ${hrs} ساعات. ما المسافة المقطوعة بالكيلومتر؟`, `A car travels at ${speed} km/h for ${hrs} hours. What distance (km) does it cover?`, dist, dist,
      [[Math.round(speed / hrs), Math.round(speed / hrs)], [dist + speed, dist + speed], ...numDistractors(dist, [10, -10, 15, -15, 20, -20, 30])],
      `المسافة = السرعة × الزمن = ${speed} × ${hrs} = ${dist} كم.`, `Distance = speed × time = ${speed} × ${hrs} = ${dist} km.`);
  });

  // Tier 2 (Hard): 500
  tryLoop(2, 65, () => {
    const n = randInt(4, 15);
    if (rng() < 0.5) {
      const ans = n * n * n;
      bank.add(2, `ما قيمة ${n}³ (مكعب العدد ${n})؟`, `What is ${n}³ (${n} cubed)?`, ans, ans,
        [[n * n, n * n], [ans + n * n, ans + n * n], [Math.max(1, ans - n * n), Math.max(1, ans - n * n)], ...numDistractors(ans, [10, -10, 20, 50, -30])],
        `${n}³ = ${n} × ${n} × ${n} = ${ans}.`, `${n}³ = ${n} × ${n} × ${n} = ${ans}.`);
    } else {
      const c = n * n * n;
      bank.add(2, `ما قيمة ∛${c} (الجذر التكعيبي)؟`, `What is ∛${c} (cube root)?`, n, n,
        numDistractors(n, [1, -1, 2, -2, 3, -3, 4]),
        `لأن ${n}³ = ${c}، إذن ∛${c} = ${n}.`, `Because ${n}³ = ${c}, ∛${c} = ${n}.`);
    }
  });
  tryLoop(2, 130, () => {
    const a = randInt(6, 48), b = randInt(6, 48);
    if (a === b) return;
    if (rng() < 0.5) {
      const ans = gcd(a, b);
      if (ans < 2) return;
      bank.add(2, `ما القاسم المشترك الأكبر (ق.م.أ) للعددين ${a} و ${b}؟`, `What is GCD(${a}, ${b})?`, ans, ans,
        numDistractors(ans, [1, -1, 2, -2, 3, 4, 6]),
        `أكبر عدد يقسم ${a} و${b} دون باقٍ هو ${ans}.`, `The largest integer dividing both ${a} and ${b} is ${ans}.`);
    } else {
      const ans = lcm(a, b);
      if (ans > 480) return;
      bank.add(2, `ما المضاعف المشترك الأصغر (م.م.أ) للعددين ${a} و ${b}؟`, `What is LCM(${a}, ${b})?`, ans, ans,
        [[a * b, a * b], [Math.round(ans / 2), Math.round(ans / 2)], [ans + a, ans + a], [ans + b, ans + b], ...numDistractors(ans, [12, -12, 6, -6])],
        `م.م.أ(${a}, ${b}) = (${a}×${b}) ÷ ق.م.أ(${a}, ${b}) = ${a * b} ÷ ${gcd(a, b)} = ${ans}.`,
        `LCM(${a}, ${b}) = (${a}×${b}) / GCD(${a}, ${b}) = ${ans}.`);
    }
  });
  tryLoop(2, 200, () => {
    const pct = pick([10, 15, 20, 25, 30, 40]);
    const orig = randInt(3, 25) * 20;
    const after = Math.round(orig * (1 - pct / 100));
    if (Math.abs(orig * (1 - pct / 100) - after) > 0.001) return;
    bank.add(2, `بعد خصم ${pct}% أصبح السعر ${after}. كم كان السعر الأصلي؟`, `After a ${pct}% discount, the price is ${after}. What was the original price?`, orig, orig,
      [[Math.round(after * (1 + pct / 100)), Math.round(after * (1 + pct / 100))], ...numDistractors(orig, [10, -10, 20, -20, 40, 50])],
      `السعر بعد الخصم = ${100 - pct}% من الأصلي، إذن الأصلي = ${after} ÷ ${(100 - pct) / 100} = ${orig}.`,
      `Sale price is ${100 - pct}% of original, so original = ${after} / ${(100 - pct) / 100} = ${orig}.`);
  });
  tryLoop(2, 270, () => {
    const n = randInt(5, 11), r = randInt(2, Math.min(4, n - 1));
    if (rng() < 0.5) {
      const ans = comb(n, r);
      bank.add(2, `كم عدد التوافيق C(${n}, ${r})؟`, `What is the combination C(${n}, ${r})?`, ans, ans,
        [[perm(n, r), perm(n, r)], [comb(n, r - 1), comb(n, r - 1)], ...numDistractors(ans, [2, -2, 5, -5, 10, -10, 4])],
        `C(${n},${r}) = ${n}! ÷ (${r}! × ${n - r}!) = ${ans}.`, `C(${n},${r}) = ${n}! / (${r}! × ${n - r}!) = ${ans}.`);
    } else {
      if (n > 8 || r > 3) return;
      const ans = perm(n, r);
      bank.add(2, `كم عدد التباديل P(${n}, ${r})؟`, `What is the permutation P(${n}, ${r})?`, ans, ans,
        [[comb(n, r), comb(n, r)], [n * r, n * r], ...numDistractors(ans, [6, -6, 12, -12, 10, -10, 4])],
        `P(${n},${r}) = ${n}! ÷ ${n - r}! = ${ans}.`, `P(${n},${r}) = ${n}! / ${n - r}! = ${ans}.`);
    }
  });
  tryLoop(2, 340, () => {
    const triples = [[3, 4, 5], [5, 12, 13], [8, 15, 17], [7, 24, 25], [9, 40, 41], [6, 8, 10], [12, 16, 20], [10, 24, 26], [15, 20, 25], [9, 12, 15], [14, 48, 50], [16, 30, 34]];
    const [a, b, c] = pick(triples), k = randInt(1, 5);
    const sa = a * k, sb = b * k, sc = c * k;
    bank.add(2, `مثلث قائم ضلعاه القائمان ${sa} و ${sb}. ما طول الوتر؟`, `A right triangle has legs ${sa} and ${sb}. What is the hypotenuse?`, sc, sc,
      [[sa + sb, sa + sb], ...numDistractors(sc, [1, -1, 2, -2, 3, 4, 5])],
      `بنظرية فيثاغورس: √(${sa}² + ${sb}²) = √(${sa * sa + sb * sb}) = ${sc}.`, `By Pythagoras: √(${sa}² + ${sb}²) = √(${sa * sa + sb * sb}) = ${sc}.`);
  });
  tryLoop(2, 410, () => {
    const lo = randInt(10, 120), hi = lo + randInt(15, 45);
    let cnt = 0; for (let i = lo; i <= hi; i++) if (isPrime(i)) cnt++;
    bank.add(2, `كم عددًا أوليًا يقع بين ${lo} و ${hi} (شاملًا الطرفين)؟`, `How many prime numbers are between ${lo} and ${hi} inclusive?`, cnt, cnt,
      numDistractors(cnt, [1, -1, 2, -2, 3, -3, 4]),
      `بعد فحص كل عدد في الفترة [${lo}, ${hi}] نجد ${cnt} أعداد أولية.`, `Counting primes in [${lo}, ${hi}] gives ${cnt}.`);
  });
  tryLoop(2, 460, () => {
    const a = randInt(4, 10), c = randInt(1, a - 1), x = randInt(-6, 15), b = randInt(1, 20), d = (a - c) * x + b;
    bank.add(2, `حلّي: ${a}x + ${b} = ${c}x + ${d}، فما قيمة x؟`, `Solve for x: ${a}x + ${b} = ${c}x + ${d}`, x, x,
      numDistractors(x, [1, -1, 2, -2, 3, -3, 4, -4], true),
      `نجمع الحدود: (${a}−${c})x = ${d}−${b} ⇒ ${a - c}x = ${d - b} ⇒ x = ${x}.`,
      `(${a}−${c})x = ${d}−${b} ⇒ ${a - c}x = ${d - b} ⇒ x = ${x}.`);
  });
  tryLoop(2, 500, () => {
    const sides = randInt(5, 24);
    const ans = (sides - 2) * 180;
    bank.add(2, `ما مجموع الزوايا الداخلية لمضلع منتظم ذي ${sides} ضلعًا (بالدرجات)؟`, `What is the sum of interior angles of a ${sides}-sided polygon (degrees)?`, ans, ans,
      [[sides * 180, sides * 180], [(sides - 1) * 180, (sides - 1) * 180], [(sides - 3) * 180, (sides - 3) * 180], [ans + 90, ans + 90], [ans - 90, ans - 90]],
      `المجموع = (n − 2) × 180° = (${sides} − 2) × 180° = ${ans}°.`, `Sum = (n − 2) × 180° = (${sides} − 2) × 180° = ${ans}°.`);
  });

  // Tier 3 (Expert): 500
  tryLoop(3, 85, () => {
    const base = randInt(2, 13), exp = randInt(5, 19), mod = pick([5, 7, 9, 11, 13, 17, 19, 23]);
    if (base % mod === 0) return;
    const ans = modPow(base, exp, mod);
    const ds = []; for (let i = 0; i < mod; i++) if (i !== ans) ds.push([i, i]);
    bank.add(3, `ما باقي قسمة ${base}^${exp} على ${mod}؟ (mod ${mod})`, `Compute ${base}^${exp} mod ${mod}:`, ans, ans, shuffle(ds, rng).slice(0, 8),
      `باستخدام الحساب المعياري والرفع السريع للأس نجد ${base}^${exp} ≡ ${ans} (mod ${mod}).`,
      `Using modular exponentiation: ${base}^${exp} ≡ ${ans} (mod ${mod}).`);
  });
  tryLoop(3, 155, () => {
    const r1 = randInt(-9, 12), r2 = randInt(-9, 12);
    if (r1 === r2 || r1 === 0 || r2 === 0) return;
    const sum = r1 + r2, prod = r1 * r2;
    const bTerm = -sum === 0 ? '' : (-sum > 0 ? `+ ${-sum}x` : `− ${sum}x`);
    const cTerm = prod > 0 ? `+ ${prod}` : `− ${-prod}`;
    const eq = `x² ${bTerm} ${cTerm} = 0`.replace(/\s+/g, ' ');
    if (rng() < 0.5) {
      bank.add(3, `ما مجموع جذري المعادلة: ${eq} ؟`, `What is the sum of the roots of ${eq}?`, sum, sum,
        [[-sum, -sum], [prod, prod], ...numDistractors(sum, [1, -1, 2, -2, 3, -3, 4], true)],
        `حسب صيغ فييتا، مجموع الجذرين = −b/a = ${sum}.`, `By Vieta's formulas, sum of roots = −b/a = ${sum}.`);
    } else {
      const disc = sum * sum - 4 * prod;
      bank.add(3, `ما قيمة المميّز Δ للمعادلة: ${eq} ؟`, `What is the discriminant Δ of ${eq}?`, disc, disc,
        [[sum * sum + 4 * prod, sum * sum + 4 * prod], [Math.abs(sum * sum - 2 * prod), Math.abs(sum * sum - 2 * prod)], ...numDistractors(disc, [4, -4, 8, -8, 12, 16], true)],
        `المميّز Δ = b² − 4ac = (${-sum})² − 4(${prod}) = ${disc}.`, `Discriminant Δ = b² − 4ac = (${-sum})² − 4(${prod}) = ${disc}.`);
    }
  });
  tryLoop(3, 225, () => {
    const n = randInt(12, 180);
    if (rng() < 0.5) {
      const ans = totient(n);
      bank.add(3, `ما قيمة دالة أويلر φ(${n})؟ (عدد الأعداد ≤ ${n} الأولية معه نسبيًا)`, `What is Euler's totient φ(${n})?`, ans, ans,
        numDistractors(ans, [2, -2, 4, -4, 6, -6, 8, 1, -1]),
        `بتطبيق φ(n) = n ∏(1 − 1/p) على العوامل الأولية للعدد ${n} نحصل على ${ans}.`,
        `Applying φ(n) = n ∏(1 − 1/p) for ${n} yields ${ans}.`);
    } else {
      const ds = divisors(n), ans = ds.length;
      bank.add(3, `كم عدد القواسم الموجبة للعدد ${n}؟`, `How many positive divisors does ${n} have?`, ans, ans,
        numDistractors(ans, [1, -1, 2, -2, 3, -3, 4]),
        `القواسم الموجبة للعدد ${n} هي {${ds.slice(0, 14).join(', ')}${ds.length > 14 ? '…' : ''}} وعددها ${ans}.`,
        `Positive divisors of ${n}: ${ans} total.`);
    }
  });
  tryLoop(3, 290, () => {
    const a1 = randInt(2, 18), d = randInt(2, 11), n = randInt(8, 30);
    const an = a1 + (n - 1) * d;
    const sum = (n * (a1 + an)) / 2;
    bank.add(3, `ما مجموع أول ${n} حدًا من متتالية حسابية حدّها الأول ${a1} وأساسها ${d}؟`, `Sum of the first ${n} terms of an arithmetic series with a₁ = ${a1}, d = ${d}:`, sum, sum,
      [[n * a1 + n * d, n * a1 + n * d], [sum + n, sum + n], [sum - n, sum - n], [sum + an, sum + an], [sum - an, sum - an], ...numDistractors(sum, [10, -10, 20, -20])],
      `الحد الأخير aₙ = ${an}، والمجموع Sₙ = n(a₁+aₙ)/2 = ${n}(${a1}+${an})/2 = ${sum}.`,
      `Last term aₙ = ${an}, Sₙ = n(a₁+aₙ)/2 = ${n}(${a1}+${an})/2 = ${sum}.`);
  });
  tryLoop(3, 355, () => {
    const a = randInt(-9, 12), b = randInt(-9, 12), c = randInt(-9, 12), d = randInt(-9, 12);
    if (a === 0 || d === 0) return;
    const det = a * d - b * c;
    bank.add(3, `ما محدد المصفوفة [[${a}, ${b}], [${c}, ${d}]]؟`, `What is the determinant of [[${a}, ${b}], [${c}, ${d}]]?`, det, det,
      [[a * d + b * c, a * d + b * c], [b * c - a * d, b * c - a * d], ...numDistractors(det, [1, -1, 2, -2, 4, -4, 6], true)],
      `det = (${a}×${d}) − (${b}×${c}) = ${a * d} − (${b * c}) = ${det}.`,
      `det = (${a}×${d}) − (${b}×${c}) = ${a * d} − (${b * c}) = ${det}.`);
  });
  tryLoop(3, 415, () => {
    const n = randInt(25, 255);
    if (rng() < 0.5) {
      const bin = n.toString(2);
      bank.add(3, `حوّلي العدد الثنائي (${bin})₂ إلى النظام العشري:`, `Convert binary (${bin})₂ to decimal:`, n, n,
        numDistractors(n, [1, -1, 2, -2, 4, -4, 8, -8, 16]),
        `بجمع قوى العدد 2 للخانات التي قيمتها 1 في ${bin} نحصل على ${n}.`,
        `Summing the active powers of 2 in ${bin} yields ${n}.`);
    } else {
      const hex = n.toString(16).toUpperCase();
      bank.add(3, `حوّلي العدد الست عشري (0x${hex}) إلى النظام العشري:`, `Convert hexadecimal 0x${hex} to decimal:`, n, n,
        numDistractors(n, [1, -1, 10, -10, 16, -16, 6, -6]),
        `0x${hex} = ${parseInt(hex[0], 16)}×16 + ${parseInt(hex[1] || '0', 16)} = ${n}.`,
        `0x${hex} in base 10 equals ${n}.`);
    }
  });
  tryLoop(3, 460, () => {
    const base = randInt(2, 9), exp = randInt(2, 6), val = Math.pow(base, exp);
    if (val > 25000) return;
    bank.add(3, `ما قيمة log_${base}(${val}) ؟`, `Evaluate log_${base}(${val}):`, exp, exp,
      numDistractors(exp, [1, -1, 2, -2, 3, 4]),
      `لأن ${base}^${exp} = ${val}، إذن log_${base}(${val}) = ${exp}.`,
      `Because ${base}^${exp} = ${val}, log_${base}(${val}) = ${exp}.`);
  });
  tryLoop(3, 500, () => {
    const a = randInt(2, 12), b = randInt(2, 12);
    if (a === b) return;
    const g = gcd(a * b, a + b), rn = (a * b) / g, rd = (a + b) / g;
    const ans = fracStr(rn, rd);
    bank.add(3, `تُنجز آلة عملاً في ${a} ساعات وأخرى في ${b} ساعات. بكم ساعة ينجزانه معًا؟`, `Pipe A fills a tank in ${a} h and Pipe B in ${b} h. Together, how many hours?`, ans, ans,
      [[fracStr(a + b, 2), fracStr(a + b, 2)], [fracStr(a + b, 1), fracStr(a + b, 1)], [fracStr(rn + 1, rd), fracStr(rn + 1, rd)], [fracStr(rn, rd + 1), fracStr(rn, rd + 1)], [fracStr(Math.max(1, rn - 1), rd), fracStr(Math.max(1, rn - 1), rd)]],
      `الزمن المشترك = (a×b)/(a+b) = ${a * b}/${a + b} = ${ans} ساعة.`,
      `Combined time = (a×b)/(a+b) = ${a * b}/${a + b} = ${ans} hours.`);
  });

  return bank.finalize();
}

export { ROOT, GAMES_DIR, PLAY_PACK_PATH, DIFF_LABELS, PER_TIER, rng, randInt, pick, shuffle, norm, gcd, lcm, isPrime, nextPrime, prevPrime, fact, perm, comb, modPow, divisors, totient, fracStr, cleanNum, createBank, numDistractors, buildMaths };

// ============================================================================
// 2. PATTERN BANK (2,000 items = 500 x 4 tiers, 100% JS-computed & verified)
// ============================================================================
const AR_ALPHA = ['أ','ب','ت','ث','ج','ح','خ','د','ذ','ر','ز','س','ش','ص','ض','ط','ظ','ع','غ','ف','ق','ك','ل','م','ن','ه','و','ي'];
const EN_ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const SYM_SETS = [
  ['🔴','🔵','🟢','🟡','🟣','🟠'],
  ['🌸','🌷','🌻','🌼','🌺','🍀'],
  ['⭐','🌙','☀️','☁️','❄️','⚡'],
  ['🍎','🍋','🍇','🍓','🥝','🍑'],
  ['◆','●','▲','■','★','♥'],
  ['🐱','🐶','🐰','🦊','🐼','🐸'],
  ['🎵','🎨','📚','🎲','🧩','✏️'],
  ['🌊','🔥','🌿','⛰️','🌪️','🌈']
];

function buildPattern() {
  const bank = createBank('pattern');
  const seqQ = (arr) => ({
    ar: `أكملي النمط: ${arr.join(' · ')} · ؟`,
    en: `Complete the pattern: ${arr.join(' · ')} · ?`
  });
  const tryLoop = (diff, quota, fn) => {
    let g = 0;
    while (bank.count(diff) < quota && g++ < quota * 50) fn();
  };

  // Tier 0 (Easy): 500
  tryLoop(0, 140, () => {
    const start = randInt(1, 55), step = randInt(2, 12) * (rng() < 0.72 ? 1 : -1);
    const terms = [0, 1, 2, 3].map(i => start + i * step);
    const ans = start + 4 * step;
    if (ans < 0) return;
    const q = seqQ(terms);
    const dirAr = step > 0 ? `بزيادة +${step}` : `بطرح ${-step}`;
    const dirEn = step > 0 ? `add ${step}` : `subtract ${-step}`;
    bank.add(0, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, Math.abs(step), -Math.abs(step), 3, -3]),
      `متتالية حسابية (${dirAr} كل مرة): ${terms[3]} ${step > 0 ? '+' : '−'} ${Math.abs(step)} = ${ans}.`,
      `Arithmetic sequence (${dirEn} each step): ${terms[3]} ${step > 0 ? '+' : '−'} ${Math.abs(step)} = ${ans}.`);
  });
  tryLoop(0, 210, () => {
    const start = randInt(1, 9), mult = pick([2, 3, 4]);
    const terms = [0, 1, 2, 3].map(i => start * Math.pow(mult, i));
    const ans = start * Math.pow(mult, 4);
    if (ans > 5000) return;
    const q = seqQ(terms);
    bank.add(0, q.ar, q.en, ans, ans,
      [[terms[3] + mult, terms[3] + mult], [terms[3] * (mult - 1), terms[3] * (mult - 1)], [ans + terms[3], ans + terms[3]], ...numDistractors(ans, [2, -2, 4, -4, 6, 8])],
      `نضرب كل حد في ${mult}: ${terms[3]} × ${mult} = ${ans}.`,
      `Multiply each term by ${mult}: ${terms[3]} × ${mult} = ${ans}.`);
  });
  tryLoop(0, 290, () => {
    const set = pick(SYM_SETS);
    const len = pick([2, 3, 4]);
    const cycle = shuffle(set, rng).slice(0, len);
    const show = len === 2 ? 5 : len === 3 ? 6 : 7;
    const terms = Array.from({ length: show }, (_, i) => cycle[i % len]);
    const ans = cycle[show % len];
    const dist = set.filter(s => s !== ans).slice(0, 5).map(s => [s, s]);
    const q = seqQ(terms);
    bank.add(0, q.ar, q.en, ans, ans, dist,
      `يتكرر النمط (${cycle.join(' · ')}) كل ${len} عناصر، لذا العنصر التالي هو ${ans}.`,
      `The cycle (${cycle.join(' · ')}) repeats every ${len} items, so the next item is ${ans}.`);
  });
  tryLoop(0, 390, () => {
    const step = pick([1, 2, 3]), start = randInt(0, EN_ALPHA.length - 1 - 4 * step);
    const rev = rng() < 0.35;
    const idxs = [0, 1, 2, 3, 4].map(i => rev ? start + (4 - i) * step : start + i * step);
    const terms = idxs.slice(0, 4).map(i => EN_ALPHA[i]);
    const ans = EN_ALPHA[idxs[4]];
    const dist = EN_ALPHA.filter(c => c !== ans && !terms.includes(c)).slice(Math.max(0, idxs[4] - 6), Math.max(0, idxs[4] - 6) + 8).map(c => [c, c]);
    if (dist.length < 3) return;
    const q = seqQ(terms);
    bank.add(0, q.ar, q.en, ans, ans, shuffle(dist, rng),
      `تقفز الحروف الإنجليزية بمقدار ${rev ? '−' : '+'}${step} في الترتيب الأبجدي، فالحرف التالي ${ans}.`,
      `English letters step by ${rev ? '−' : '+'}${step} in the alphabet, giving ${ans}.`);
  });
  tryLoop(0, 500, () => {
    const step = pick([1, 2, 3]), start = randInt(0, AR_ALPHA.length - 1 - 4 * step);
    const idxs = [0, 1, 2, 3, 4].map(i => start + i * step);
    const terms = idxs.slice(0, 4).map(i => AR_ALPHA[i]);
    const ans = AR_ALPHA[idxs[4]];
    const dist = shuffle(AR_ALPHA.filter(c => c !== ans && !terms.includes(c)), rng).slice(0, 6).map(c => [c, c]);
    const q = seqQ(terms);
    bank.add(0, q.ar, q.en, ans, ans, dist,
      `تتقدم الحروف العربية بمقدار +${step} في الترتيب الهجائي، فالتالي هو «${ans}».`,
      `Arabic letters advance by +${step} in alphabetical order, giving "${ans}".`);
  });

  // Tier 1 (Medium): 500
  tryLoop(1, 100, () => {
    const a0 = randInt(1, 30), d0 = randInt(1, 6), dd = randInt(1, 4);
    const terms = [a0];
    for (let i = 0; i < 4; i++) terms.push(terms[i] + d0 + i * dd);
    const show = terms.slice(0, 4), ans = terms[4];
    const q = seqQ(show);
    const diffs = [d0, d0 + dd, d0 + 2 * dd, d0 + 3 * dd];
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, dd, -dd, 4, -4]),
      `الفروق تتزايد بمقدار +${dd}: (${diffs.slice(0, 3).map(x => '+' + x).join('، ')})، فالتالي +${diffs[3]} = ${ans}.`,
      `Differences grow by +${dd} (${diffs.slice(0, 3).map(x => '+' + x).join(', ')}), so next add +${diffs[3]} = ${ans}.`);
  });
  tryLoop(1, 190, () => {
    const a = randInt(1, 14), b = randInt(a, 18);
    const terms = [a, b];
    for (let i = 2; i < 6; i++) terms.push(terms[i - 1] + terms[i - 2]);
    const show = terms.slice(0, 5), ans = terms[5];
    const q = seqQ(show);
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 5, -5, 4]),
      `قاعدة فيبوناتشي (كل حد = مجموع الحدين السابقين): ${show[3]} + ${show[4]} = ${ans}.`,
      `Fibonacci-like rule (each term = sum of previous two): ${show[3]} + ${show[4]} = ${ans}.`);
  });
  tryLoop(1, 280, () => {
    const start = randInt(2, 35), addA = randInt(2, 11), subB = randInt(1, addA - 1);
    const terms = [start];
    for (let i = 0; i < 5; i++) terms.push(terms[i] + (i % 2 === 0 ? addA : -subB));
    const show = terms.slice(0, 5), ans = terms[5];
    if (ans < 0) return;
    const q = seqQ(show);
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, addA, -subB, 3, 4]),
      `نمط متناوب (+${addA} ثم −${subB}): الخطوة الأخيرة −${subB} ⇒ ${ans}.`,
      `Alternating rule (+${addA}, −${subB}): last step is −${subB} ⇒ ${ans}.`);
  });
  tryLoop(1, 360, () => {
    const s1 = randInt(1, 25), d1 = randInt(2, 7), s2 = randInt(10, 40), d2 = randInt(-6, 7);
    if (d2 === 0 || d1 === d2) return;
    const terms = [s1, s2, s1 + d1, s2 + d2, s1 + 2 * d1, s2 + 2 * d2];
    const ans = s1 + 3 * d1;
    if (terms.some(x => x < 0) || ans < 0) return;
    const q = seqQ(terms);
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, d1, -d1, 3, -3]),
      `سلسلتان متداخلتان: الحدود الفردية (+${d1}) هي ${s1}, ${s1 + d1}, ${s1 + 2 * d1} ⇒ ${ans}.`,
      `Two interleaved streams: odd positions step by +${d1} (${s1}, ${s1 + d1}, ${s1 + 2 * d1}) ⇒ ${ans}.`);
  });
  tryLoop(1, 430, () => {
    const base = randInt(1, 14), c = randInt(-5, 18), p = rng() < 0.7 ? 2 : 3;
    const terms = [0, 1, 2, 3, 4].map(i => Math.pow(base + i, p) + c);
    const ans = terms[4];
    const show = terms.slice(0, 4);
    const q = seqQ(show);
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 4, -4, 6, 8]),
      `القاعدة n^${p}${c >= 0 ? ' + ' + c : ' − ' + (-c)} بدءًا من n=${base} ⇒ (${base + 4})^${p}${c >= 0 ? '+' + c : c} = ${ans}.`,
      `Rule n^${p}${c >= 0 ? ' + ' + c : ' − ' + (-c)} starting at n=${base} ⇒ (${base + 4})^${p}${c >= 0 ? '+' + c : c} = ${ans}.`);
  });
  tryLoop(1, 500, () => {
    const start = randInt(1, 20), step = pick([0.25, 0.5, 0.75, 1.2, 1.5, 0.4, 0.6, 2.5]);
    const terms = [0, 1, 2, 3].map(i => cleanNum(start + i * step));
    const ansNum = Math.round((start + 4 * step) * 1000) / 1000;
    const ans = cleanNum(ansNum);
    const q = seqQ(terms);
    bank.add(1, q.ar, q.en, ans, ans, numDistractors(ansNum, [step, -step, 0.5, -0.5, 1, -1, 0.25, -0.25, 2]),
      `متتالية عشرية بزيادة ثابتة +${step}: ${terms[3]} + ${step} = ${ans}.`,
      `Decimal sequence adding +${step} each time: ${terms[3]} + ${step} = ${ans}.`);
  });

  // Tier 2 (Hard): 500
  tryLoop(2, 95, () => {
    const a = randInt(1, 4), b = randInt(-3, 5), c = randInt(-4, 15), n0 = randInt(1, 5);
    const f = n => a * n * n + b * n + c;
    const show = [0, 1, 2, 3, 4].map(i => f(n0 + i));
    const ans = f(n0 + 5);
    const q = seqQ(show);
    const signB = b === 0 ? '' : b > 0 ? `+${b}n` : `${b}n`;
    const signC = c === 0 ? '' : c > 0 ? `+${c}` : `${c}`;
    bank.add(2, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 4, -4, 6]),
      `حد عام تربيعي f(n) = ${a}n²${signB}${signC} (الفرق الثاني ثابت = ${2 * a}) ⇒ ${ans}.`,
      `Quadratic rule f(n) = ${a}n²${signB}${signC} (constant 2nd diff = ${2 * a}) ⇒ ${ans}.`);
  });
  tryLoop(2, 180, () => {
    const start = randInt(1, 7), m = pick([2, 3]), add = randInt(1, 9) * (rng() < 0.7 ? 1 : -1);
    const terms = [start];
    for (let i = 0; i < 4; i++) terms.push(terms[i] * m + add);
    if (terms.some(x => x < 0 || x > 5000)) return;
    const show = terms.slice(0, 4), ans = terms[4];
    const q = seqQ(show);
    const addTxt = add >= 0 ? `+ ${add}` : `− ${-add}`;
    bank.add(2, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, m, -m, Math.abs(add), 4]),
      `قاعدة تتابعية xₙ₊₁ = ${m}xₙ ${addTxt}: ${m}×${show[3]} ${addTxt} = ${ans}.`,
      `Affine recurrence xₙ₊₁ = ${m}xₙ ${addTxt}: ${m}×${show[3]} ${addTxt} = ${ans}.`);
  });
  tryLoop(2, 250, () => {
    const offset = randInt(-6, 15), idx0 = randInt(0, 22);
    const primes = [];
    let p = 2; while (primes.length < 40) { if (isPrime(p)) primes.push(p); p++; }
    const show = [0, 1, 2, 3, 4].map(i => primes[idx0 + i] + offset);
    const ans = primes[idx0 + 5] + offset;
    if (show[0] < 0) return;
    const q = seqQ(show);
    const rule = offset === 0 ? 'الأعداد الأولية المتتالية' : `الأعداد الأولية ${offset > 0 ? '+' : '−'} ${Math.abs(offset)}`;
    const ruleEn = offset === 0 ? 'consecutive primes' : `primes ${offset > 0 ? '+' : '−'} ${Math.abs(offset)}`;
    bank.add(2, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 4, -4]),
      `النمط هو ${rule}: العدد الأولي التالي هو ${primes[idx0 + 5]} ⇒ ${ans}.`,
      `Pattern uses ${ruleEn}: next prime is ${primes[idx0 + 5]} ⇒ ${ans}.`);
  });
  tryLoop(2, 325, () => {
    const a = randInt(1, 5), b = randInt(1, 5), c = randInt(1, 6);
    const t = [a, b, c];
    for (let i = 3; i < 6; i++) t.push(t[i - 1] + t[i - 2] + t[i - 3]);
    const show = t.slice(0, 5), ans = t[5];
    const q = seqQ(show);
    bank.add(2, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 5, -5]),
      `نمط تريبوناتشي (كل حد = مجموع الحدود الثلاثة السابقة): ${show[2]}+${show[3]}+${show[4]} = ${ans}.`,
      `Tribonacci rule (sum of previous 3 terms): ${show[2]}+${show[3]}+${show[4]} = ${ans}.`);
  });
  tryLoop(2, 405, () => {
    const start = randInt(1, 11), step = randInt(2, 9), mod = pick([7, 8, 9, 10, 11, 12]);
    if (gcd(step, mod) !== 1) return;
    const terms = [0, 1, 2, 3, 4, 5].map(i => (start + i * step) % mod);
    const show = terms.slice(0, 5), ans = terms[5];
    const ds = []; for (let v = 0; v < mod; v++) if (v !== ans) ds.push([v, v]);
    const q = seqQ(show);
    bank.add(2, q.ar, q.en, ans, ans, shuffle(ds, rng).slice(0, 6),
      `حساب دائري (mod ${mod}) بزيادة +${step}: (${show[4]} + ${step}) mod ${mod} = ${ans}.`,
      `Clock arithmetic (mod ${mod}) adding +${step}: (${show[4]} + ${step}) mod ${mod} = ${ans}.`);
  });
  tryLoop(2, 460, () => {
    const n0 = randInt(1, 8), dn = randInt(1, 4), d0 = randInt(2, 9), dd = randInt(1, 4);
    const terms = [0, 1, 2, 3].map(i => `${n0 + i * dn}/${d0 + i * dd}`);
    const ans = `${n0 + 4 * dn}/${d0 + 4 * dd}`;
    const ds = [
      [`${n0 + 4 * dn + 1}/${d0 + 4 * dd}`, `${n0 + 4 * dn + 1}/${d0 + 4 * dd}`],
      [`${n0 + 4 * dn}/${d0 + 4 * dd + 1}`, `${n0 + 4 * dn}/${d0 + 4 * dd + 1}`],
      [`${n0 + 3 * dn}/${d0 + 4 * dd}`, `${n0 + 3 * dn}/${d0 + 4 * dd}`],
      [`${n0 + 4 * dn}/${d0 + 3 * dd}`, `${n0 + 4 * dn}/${d0 + 3 * dd}`],
      [`${n0 + 4 * dn + dn}/${d0 + 4 * dd + dd}`, `${n0 + 4 * dn + dn}/${d0 + 4 * dd + dd}`]
    ];
    const q = seqQ(terms);
    bank.add(2, q.ar, q.en, ans, ans, ds,
      `البسط يزيد +${dn} والمقام يزيد +${dd} (قبل الاختصار) ⇒ ${ans}.`,
      `Numerator increases by +${dn} and denominator by +${dd} (unreduced) ⇒ ${ans}.`);
  });
  tryLoop(2, 500, () => {
    const mult = pick([2, 3]), add = randInt(2, 9);
    const start = randInt(1, 8);
    const terms = [start];
    for (let i = 0; i < 5; i++) terms.push(i % 2 === 0 ? terms[i] * mult : terms[i] + add);
    const show = terms.slice(0, 5), ans = terms[5];
    const q = seqQ(show);
    bank.add(2, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, add, mult, -3, 5]),
      `قاعدة متناوبة (×${mult} ثم +${add}): الخطوة الأخيرة ×${mult} ⇒ ${ans}.`,
      `Alternating (×${mult}, then +${add}): final step ×${mult} ⇒ ${ans}.`);
  });

  // Tier 3 (Expert): 500
  tryLoop(3, 100, () => {
    const a = randInt(1, 2), b = randInt(-3, 3), c = randInt(-4, 4), d = randInt(-5, 10), n0 = randInt(1, 4);
    const f = n => a * n * n * n + b * n * n + c * n + d;
    const show = [0, 1, 2, 3, 4].map(i => f(n0 + i));
    const ans = f(n0 + 5);
    const q = seqQ(show);
    bank.add(3, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 6, -6, 10], true),
      `متتالية تكعيبية f(n) = ${a}n³ + (${b})n² + (${c})n + (${d}) ⇒ f(${n0 + 5}) = ${ans}.`,
      `Cubic rule f(n) = ${a}n³ + (${b})n² + (${c})n + (${d}) ⇒ f(${n0 + 5}) = ${ans}.`, );
  });
  tryLoop(3, 195, () => {
    const p = pick([2, 3]), qv = pick([-1, 1, 2]), a = randInt(1, 4), b = randInt(a, 7);
    const t = [a, b];
    for (let i = 2; i < 6; i++) t.push(p * t[i - 1] + qv * t[i - 2]);
    if (t.some(x => Math.abs(x) > 3000 || x < 0)) return;
    const show = t.slice(0, 5), ans = t[5];
    const q = seqQ(show);
    bank.add(3, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 5, -5, 4]),
      `تتابعية خطية من الرتبة الثانية: xₙ = ${p}xₙ₋₁ ${qv >= 0 ? '+ ' + qv : '− ' + (-qv)}xₙ₋₂ ⇒ ${ans}.`,
      `Second-order linear recurrence xₙ = ${p}xₙ₋₁ ${qv >= 0 ? '+ ' + qv : '− ' + (-qv)}xₙ₋₂ ⇒ ${ans}.`);
  });
  tryLoop(3, 275, () => {
    const b1 = pick([2, 3]), k = randInt(1, 4), sign = rng() < 0.5 ? 1 : -1;
    const n0 = randInt(1, 3);
    const f = n => Math.pow(b1, n) + sign * k * n;
    const show = [0, 1, 2, 3, 4].map(i => f(n0 + i));
    const ans = f(n0 + 5);
    if (show.some(x => x < 0) || ans < 0 || ans > 5000) return;
    const q = seqQ(show);
    bank.add(3, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, k, -k, 4, -4, 6]),
      `الصيغة العامة: ${b1}^n ${sign > 0 ? '+' : '−'} ${k}n بدءًا من n=${n0} ⇒ ${ans}.`,
      `Closed form: ${b1}^n ${sign > 0 ? '+' : '−'} ${k}n starting at n=${n0} ⇒ ${ans}.`);
  });
  tryLoop(3, 355, () => {
    const base = randInt(1, 5), multStart = randInt(1, 3), inc = randInt(1, 2);
    const t = [base];
    for (let i = 0; i < 4; i++) t.push(t[i] * (multStart + i * inc) + 1);
    if (t[4] > 20000) return;
    const show = t.slice(0, 4), ans = t[4];
    const q = seqQ(show);
    bank.add(3, q.ar, q.en, ans, ans, numDistractors(ans, [1, -1, 2, -2, 3, -3, 5, -5, 10]),
      `كل حد يُضرب في (${multStart}+${inc}·i) ثم يُضاف 1: ${show[3]}×${multStart + 3 * inc}+1 = ${ans}.`,
      `Multiply by (${multStart}+${inc}·i) then add 1: ${show[3]}×${multStart + 3 * inc}+1 = ${ans}.`);
  });
  tryLoop(3, 430, () => {
    const sIdx = randInt(0, 14), lStep = randInt(1, 4), nStart = randInt(1, 10), nInc = randInt(1, 4);
    const terms = [0, 1, 2, 3].map(i => `${EN_ALPHA[sIdx + i * lStep]}${nStart + i * nInc + i * (i + 1) / 2}`);
    const i = 4;
    if (sIdx + i * lStep >= EN_ALPHA.length) return;
    const aL = EN_ALPHA[sIdx + i * lStep], aN = nStart + i * nInc + i * (i + 1) / 2;
    const ans = `${aL}${aN}`;
    const ds = [
      [`${EN_ALPHA[Math.max(0, sIdx + i * lStep - 1)]}${aN}`, `${EN_ALPHA[Math.max(0, sIdx + i * lStep - 1)]}${aN}`],
      [`${aL}${aN + 1}`, `${aL}${aN + 1}`],
      [`${aL}${aN - 1}`, `${aL}${aN - 1}`],
      [`${aL}${aN - i}`, `${aL}${aN - i}`],
      [`${EN_ALPHA[Math.min(25, sIdx + i * lStep + 1)]}${aN}`, `${EN_ALPHA[Math.min(25, sIdx + i * lStep + 1)]}${aN}`]
    ];
    const q = seqQ(terms);
    bank.add(3, q.ar, q.en, ans, ans, ds,
      `الحروف تقفز +${lStep} والأرقام تتبع فرقًا متزايدًا (nᵢ = ${nStart} + ${nInc}i + i(i+1)/2) ⇒ ${ans}.`,
      `Letters step +${lStep}, numbers follow ${nStart} + ${nInc}i + i(i+1)/2 ⇒ ${ans}.`);
  });
  tryLoop(3, 500, () => {
    const mod = pick([11, 13, 17, 19, 23]), shift = randInt(0, mod - 1), n0 = randInt(1, 5);
    const f = n => (n * n + shift) % mod;
    const show = [0, 1, 2, 3, 4].map(i => f(n0 + i));
    const ans = f(n0 + 5);
    const ds = []; for (let v = 0; v < mod; v++) if (v !== ans) ds.push([v, v]);
    const q = seqQ(show);
    bank.add(3, q.ar, q.en, ans, ans, shuffle(ds, rng).slice(0, 6),
      `مربعات معيارية (n² + ${shift}) mod ${mod} بدءًا من n=${n0} ⇒ ${ans}.`,
      `Modular squares (n² + ${shift}) mod ${mod} starting at n=${n0} ⇒ ${ans}.`);
  });

  return bank.finalize();
}

// ============================================================================
// 3. ODD-ONE-OUT BANK (2,000 items = 500 x 4 tiers, curated unambiguous sets)
// ============================================================================
const ODD_CATS = [
  // Format: { id, g (supergroup), d (tier 0..3), ar (label), en (label), items: [[ar,en], ...] }
  { id: 'citrus', g: 'food', d: 1, ar: 'حمضيات', en: 'citrus fruits', items: [['برتقالة','Orange'],['ليمونة','Lemon'],['جريب فروت','Grapefruit'],['يوسفي','Tangerine'],['لايم','Lime'],['بوملي','Pomelo'],['كليمنتين','Clementine']] },
  { id: 'berries', g: 'food', d: 1, ar: 'توتيات', en: 'berries', items: [['فراولة','Strawberry'],['توت أزرق','Blueberry'],['توت العليق','Raspberry'],['توت أسود','Blackberry'],['كرانبري','Cranberry'],['كشمش','Currant']] },
  { id: 'rootveg', g: 'food', d: 1, ar: 'خضروات جذرية', en: 'root vegetables', items: [['جزر','Carrot'],['بطاطس','Potato'],['فجل','Radish'],['شمندر','Beetroot'],['لفت','Turnip'],['بطاطا حلوة','Sweet potato'],['زنجبيل','Ginger']] },
  { id: 'leafy', g: 'food', d: 1, ar: 'ورقيات خضراء', en: 'leafy greens', items: [['سبانخ','Spinach'],['خس','Lettuce'],['جرجير','Arugula'],['كيل','Kale'],['ملفوف','Cabbage'],['سلق','Swiss chard'],['بقدونس','Parsley']] },
  { id: 'nuts', g: 'food', d: 1, ar: 'مكسرات', en: 'nuts', items: [['لوز','Almond'],['جوز','Walnut'],['فستق','Pistachio'],['كاجو','Cashew'],['بندق','Hazelnut'],['جوز البقان','Pecan'],['مكاديميا','Macadamia']] },
  { id: 'grains', g: 'food', d: 0, ar: 'حبوب غذائية', en: 'grains', items: [['قمح','Wheat'],['أرز','Rice'],['شوفان','Oats'],['شعير','Barley'],['ذرة','Corn'],['كينوا','Quinoa'],['جاودار','Rye']] },
  { id: 'spices', g: 'food', d: 1, ar: 'توابل', en: 'spices', items: [['قرفة','Cinnamon'],['كمون','Cumin'],['كركم','Turmeric'],['هيل','Cardamom'],['قرنفل','Clove'],['فلفل أسود','Black pepper'],['زعفران','Saffron']] },
  { id: 'mammals', g: 'animal', d: 0, ar: 'ثدييات', en: 'mammals', items: [['أسد','Lion'],['فيل','Elephant'],['دلفين','Dolphin'],['حوت','Whale'],['خفاش','Bat'],['حصان','Horse'],['دب','Bear'],['زرافة','Giraffe']] },
  { id: 'reptiles', g: 'animal', d: 1, ar: 'زواحف', en: 'reptiles', items: [['تمساح','Crocodile'],['سحلية','Lizard'],['ثعبان','Snake'],['سلحفاة','Turtle'],['حرباء','Chameleon'],['إغوانا','Iguana'],['ورل','Monitor lizard']] },
  { id: 'amphib', g: 'animal', d: 1, ar: 'برمائيات', en: 'amphibians', items: [['ضفدع','Frog'],['سمندل','Salamander'],['سمندل الماء','Newt'],['علجوم','Toad'],['أكسولوتل','Axolotl']] },
  { id: 'raptors', g: 'animal', d: 2, ar: 'طيور جارحة', en: 'birds of prey', items: [['نسر','Eagle'],['صقر','Falcon'],['باز','Hawk'],['بومة','Owl'],['عقاب','Osprey'],['باشق','Kestrel'],['كندور','Condor']] },
  { id: 'flightless', g: 'animal', d: 2, ar: 'طيور لا تطير', en: 'flightless birds', items: [['نعامة','Ostrich'],['بطريق','Penguin'],['كيوي','Kiwi'],['إيمو','Emu'],['كاسواري','Cassowary'],['ريا','Rhea']] },
  { id: 'insects', g: 'animal', d: 0, ar: 'حشرات', en: 'insects', items: [['نملة','Ant'],['نحلة','Bee'],['فراشة','Butterfly'],['دعسوقة','Ladybug'],['جندب','Grasshopper'],['يعسوب','Dragonfly'],['خنفساء','Beetle']] },
  { id: 'marine_invert', g: 'animal', d: 2, ar: 'لافقاريات بحرية', en: 'marine invertebrates', items: [['أخطبوط','Octopus'],['قنديل البحر','Jellyfish'],['نجم البحر','Starfish'],['حبار','Squid'],['مرجان','Coral'],['قنفذ البحر','Sea urchin']] },
  { id: 'bigcats', g: 'animal', d: 1, ar: 'سنوريات كبرى', en: 'big cats', items: [['أسد','Lion'],['نمر','Tiger'],['فهد','Cheetah'],['يغور','Jaguar'],['نمر الثلج','Snow leopard'],['بوما','Cougar']] },
  { id: 'colors_warm', g: 'art', d: 0, ar: 'ألوان دافئة', en: 'warm colors', items: [['أحمر','Red'],['برتقالي','Orange'],['أصفر','Yellow'],['قرمزي','Crimson'],['ذهبي','Gold'],['مرجاني','Coral']] },
  { id: 'colors_cool', g: 'art', d: 0, ar: 'ألوان باردة', en: 'cool colors', items: [['أزرق','Blue'],['أخضر','Green'],['بنفسجي','Violet'],['نيلي','Indigo'],['فيروزي','Turquoise'],['سماوي','Cyan']] },
  { id: 'strings', g: 'music', d: 1, ar: 'آلات وترية', en: 'string instruments', items: [['كمان','Violin'],['تشيلو','Cello'],['عود','Oud'],['غيتار','Guitar'],['قيثارة','Harp'],['قانون','Qanun'],['كونترباص','Double bass']] },
  { id: 'brass', g: 'music', d: 2, ar: 'آلات نحاسية', en: 'brass instruments', items: [['بوق','Trumpet'],['ترومبون','Trombone'],['توبا','Tuba'],['هورن فرنسي','French horn'],['كورنيت','Cornet']] },
  { id: 'woodwind', g: 'music', d: 2, ar: 'آلات نفخ خشبية', en: 'woodwind instruments', items: [['فلوت','Flute'],['كلارينيت','Clarinet'],['أوبوا','Oboe'],['باصون','Bassoon'],['ناي','Nay'],['ساكسفون','Saxophone']] },
  { id: 'percussion', g: 'music', d: 1, ar: 'آلات إيقاعية', en: 'percussion instruments', items: [['طبلة','Drum'],['دف','Tambourine'],['إكسيلوفون','Xylophone'],['صنوج','Cymbals'],['ماريمبا','Marimba'],['مثلث موسيقي','Triangle']] },
  { id: 'rocky_planets', g: 'space', d: 1, ar: 'كواكب صخرية', en: 'rocky planets', items: [['عطارد','Mercury'],['الزهرة','Venus'],['الأرض','Earth'],['المريخ','Mars']] },
  { id: 'gas_giants', g: 'space', d: 1, ar: 'كواكب غازية/جليدية عملاقة', en: 'giant planets', items: [['المشتري','Jupiter'],['زحل','Saturn'],['أورانوس','Uranus'],['نبتون','Neptune']] },
  { id: 'dwarf_planets', g: 'space', d: 2, ar: 'كواكب قزمة', en: 'dwarf planets', items: [['بلوتو','Pluto'],['سيريس','Ceres'],['إيريس','Eris'],['هاوميا','Haumea'],['ماكيماكي','Makemake']] },
  { id: 'noble_gas', g: 'chem', d: 2, ar: 'غازات نبيلة', en: 'noble gases', items: [['هيليوم','Helium'],['نيون','Neon'],['أرغون','Argon'],['كريبتون','Krypton'],['زينون','Xenon'],['رادون','Radon']] },
  { id: 'alkali', g: 'chem', d: 2, ar: 'فلزات قلوية', en: 'alkali metals', items: [['ليثيوم','Lithium'],['صوديوم','Sodium'],['بوتاسيوم','Potassium'],['روبيديوم','Rubidium'],['سيزيوم','Cesium']] },
  { id: 'halogens', g: 'chem', d: 2, ar: 'هالوجينات', en: 'halogens', items: [['فلور','Fluorine'],['كلور','Chlorine'],['بروم','Bromine'],['يود','Iodine'],['أستاتين','Astatine']] },
  { id: 'metalloids', g: 'chem', d: 3, ar: 'أشباه فلزات', en: 'metalloids', items: [['بورون','Boron'],['سيليكون','Silicon'],['جرمانيوم','Germanium'],['زرنيخ','Arsenic'],['تيلوريوم','Tellurium'],['أنتيمون','Antimony']] },
  { id: 'precious', g: 'chem', d: 1, ar: 'معادن ثمينة', en: 'precious metals', items: [['ذهب','Gold'],['فضة','Silver'],['بلاتين','Platinum'],['بالاديوم','Palladium'],['روديوم','Rhodium']] },
  { id: 'digestive', g: 'body', d: 1, ar: 'أعضاء الجهاز الهضمي', en: 'digestive organs', items: [['معدة','Stomach'],['كبد','Liver'],['مرارة','Gallbladder'],['أمعاء دقيقة','Small intestine'],['مريء','Esophagus'],['بنكرياس','Pancreas']] },
  { id: 'respiratory', g: 'body', d: 1, ar: 'أعضاء الجهاز التنفسي', en: 'respiratory organs', items: [['رئتان','Lungs'],['قصبة هوائية','Trachea'],['حنجرة','Larynx'],['شعب هوائية','Bronchi'],['حجاب حاجز','Diaphragm'],['بلعوم','Pharynx']] },
  { id: 'nervous', g: 'body', d: 2, ar: 'مكوّنات الجهاز العصبي', en: 'nervous system parts', items: [['مخ','Brain'],['مخيخ','Cerebellum'],['نخاع شوكي','Spinal cord'],['عصبون','Neuron'],['جذع الدماغ','Brainstem']] },
  { id: 'fat_vit', g: 'body', d: 2, ar: 'فيتامينات ذائبة في الدهون', en: 'fat-soluble vitamins', items: [['فيتامين A','Vitamin A'],['فيتامين D','Vitamin D'],['فيتامين E','Vitamin E'],['فيتامين K','Vitamin K']] },
  { id: 'water_vit', g: 'body', d: 2, ar: 'فيتامينات ذائبة في الماء', en: 'water-soluble vitamins', items: [['فيتامين C','Vitamin C'],['فيتامين B1','Vitamin B1'],['فيتامين B6','Vitamin B6'],['فيتامين B12','Vitamin B12'],['حمض الفوليك','Folate']] },
  { id: 'arab_gulf', g: 'geo', d: 1, ar: 'عواصم الخليج العربي', en: 'Gulf capitals', items: [['الرياض','Riyadh'],['أبوظبي','Abu Dhabi'],['الدوحة','Doha'],['الكويت','Kuwait City'],['المنامة','Manama'],['مسقط','Muscat']] },
  { id: 'arab_levant', g: 'geo', d: 1, ar: 'عواصم بلاد الشام ومصر', en: 'Levant/Egypt capitals', items: [['القاهرة','Cairo'],['عمّان','Amman'],['بيروت','Beirut'],['دمشق','Damascus'],['القدس','Jerusalem']] },
  { id: 'eu_caps', g: 'geo', d: 0, ar: 'عواصم أوروبية', en: 'European capitals', items: [['باريس','Paris'],['روما','Rome'],['مدريد','Madrid'],['برلين','Berlin'],['فيينا','Vienna'],['أثينا','Athens'],['لشبونة','Lisbon'],['براغ','Prague']] },
  { id: 'asia_caps', g: 'geo', d: 0, ar: 'عواصم آسيوية', en: 'Asian capitals', items: [['طوكيو','Tokyo'],['سيول','Seoul'],['بكين','Beijing'],['بانكوك','Bangkok'],['جاكرتا','Jakarta'],['نيودلهي','New Delhi'],['أنقرة','Ankara']] },
  { id: 'landlocked', g: 'geo', d: 3, ar: 'دول غير ساحلية', en: 'landlocked countries', items: [['سويسرا','Switzerland'],['النمسا','Austria'],['نيبال','Nepal'],['منغوليا','Mongolia'],['بوليفيا','Bolivia'],['تشاد','Chad'],['إثيوبيا','Ethiopia']] },
  { id: 'oceans', g: 'geo', d: 0, ar: 'محيطات', en: 'oceans', items: [['المحيط الهادئ','Pacific Ocean'],['المحيط الأطلسي','Atlantic Ocean'],['المحيط الهندي','Indian Ocean'],['المحيط المتجمد الشمالي','Arctic Ocean'],['المحيط الجنوبي','Southern Ocean']] },
  { id: 'deserts', g: 'geo', d: 1, ar: 'صحارٍ كبرى', en: 'major deserts', items: [['الصحراء الكبرى','Sahara'],['الربع الخالي','Rub al Khali'],['غوبي','Gobi'],['أتاكاما','Atacama'],['كالاهاري','Kalahari'],['موهافي','Mojave']] },
  { id: 'shapes2d', g: 'math', d: 0, ar: 'أشكال ثنائية الأبعاد', en: '2D shapes', items: [['مثلث','Triangle'],['مربع','Square'],['دائرة','Circle'],['خماسي','Pentagon'],['سداسي','Hexagon'],['معيّن','Rhombus'],['شبه منحرف','Trapezoid']] },
  { id: 'shapes3d', g: 'math', d: 0, ar: 'مجسمات ثلاثية الأبعاد', en: '3D solids', items: [['مكعب','Cube'],['كرة','Sphere'],['أسطوانة','Cylinder'],['مخروط','Cone'],['هرم','Pyramid'],['منشور','Prism']] },
  { id: 'si_base', g: 'sci', d: 2, ar: 'وحدات SI أساسية', en: 'SI base units', items: [['متر','Meter'],['كيلوغرام','Kilogram'],['ثانية','Second'],['أمبير','Ampere'],['كلفن','Kelvin'],['مول','Mole'],['كانديلا','Candela']] },
  { id: 'si_derived', g: 'sci', d: 2, ar: 'وحدات SI مشتقة', en: 'SI derived units', items: [['نيوتن','Newton'],['جول','Joule'],['واط','Watt'],['باسكال','Pascal'],['هيرتز','Hertz'],['فولت','Volt'],['أوم','Ohm']] },
  { id: 'rocks_ign', g: 'sci', d: 3, ar: 'صخور نارية', en: 'igneous rocks', items: [['غرانيت','Granite'],['بازلت','Basalt'],['أوبسيديان','Obsidian'],['خفاف','Pumice'],['جابرو','Gabbro']] },
  { id: 'rocks_sed', g: 'sci', d: 3, ar: 'صخور رسوبية', en: 'sedimentary rocks', items: [['حجر جيري','Limestone'],['حجر رملي','Sandstone'],['طباشير','Chalk'],['طفل صفحي','Shale'],['فحم حجري','Coal']] },
  { id: 'romance', g: 'lang', d: 2, ar: 'لغات رومانسية', en: 'Romance languages', items: [['فرنسية','French'],['إسبانية','Spanish'],['إيطالية','Italian'],['برتغالية','Portuguese'],['رومانية','Romanian']] },
  { id: 'semitic', g: 'lang', d: 2, ar: 'لغات سامية', en: 'Semitic languages', items: [['عربية','Arabic'],['آرامية','Aramaic'],['أمهرية','Amharic'],['عبرية','Hebrew'],['مالطية','Maltese']] },
  { id: 'germanic', g: 'lang', d: 2, ar: 'لغات جرمانية', en: 'Germanic languages', items: [['إنجليزية','English'],['ألمانية','German'],['هولندية','Dutch'],['سويدية','Swedish'],['نرويجية','Norwegian'],['دنماركية','Danish']] },
  { id: 'tools', g: 'obj', d: 0, ar: 'أدوات يدوية', en: 'hand tools', items: [['مطرقة','Hammer'],['مفك','Screwdriver'],['منشار','Saw'],['كماشة','Pliers'],['إزميل','Chisel'],['مثقاب','Drill'],['مبرد','File']] },
  { id: 'vehicles_air', g: 'obj', d: 0, ar: 'وسائل نقل جوية', en: 'air vehicles', items: [['طائرة','Airplane'],['مروحية','Helicopter'],['منطاد','Hot air balloon'],['شراعية','Glider'],['طائرة مسيّرة','Drone']] },
  { id: 'vehicles_sea', g: 'obj', d: 0, ar: 'وسائل نقل بحرية', en: 'water vehicles', items: [['سفينة','Ship'],['غواصة','Submarine'],['قارب شراعي','Sailboat'],['كاياك','Kayak'],['عبّارة','Ferry'],['يخت','Yacht']] },
  { id: 'gems', g: 'obj', d: 1, ar: 'أحجار كريمة', en: 'gemstones', items: [['ألماس','Diamond'],['زمرد','Emerald'],['ياقوت أحمر','Ruby'],['صفير','Sapphire'],['جمشت','Amethyst'],['أوبال','Opal'],['فيروز','Turquoise']] },
  { id: 'fabrics', g: 'obj', d: 1, ar: 'أقمشة طبيعية', en: 'natural fabrics', items: [['قطن','Cotton'],['كتان','Linen'],['حرير','Silk'],['صوف','Wool'],['كشمير','Cashmere'],['خيزران','Bamboo fabric']] },
  { id: 'sports_racket', g: 'sport', d: 1, ar: 'رياضات المضرب', en: 'racket sports', items: [['تنس','Tennis'],['ريشة طائرة','Badminton'],['اسكواش','Squash'],['تنس طاولة','Table tennis'],['بادل','Padel']] },
  { id: 'sports_water', g: 'sport', d: 0, ar: 'رياضات مائية', en: 'water sports', items: [['سباحة','Swimming'],['تجديف','Rowing'],['ركوب الأمواج','Surfing'],['غطس','Diving'],['كرة الماء','Water polo'],['إبحار','Sailing']] },
  { id: 'sports_winter', g: 'sport', d: 1, ar: 'رياضات شتوية', en: 'winter sports', items: [['تزلج جليدي','Ice skating'],['هوكي الجليد','Ice hockey'],['تزلج منحدرات','Alpine skiing'],['لوح التزلج','Snowboarding'],['كيرلنغ','Curling']] },
  { id: 'weather', g: 'nat', d: 0, ar: 'ظواهر جوية', en: 'weather phenomena', items: [['مطر','Rain'],['ثلج','Snow'],['ضباب','Fog'],['برق','Lightning'],['بَرَد','Hail'],['إعصار','Tornado'],['ندى','Dew']] },
  { id: 'trees_evergreen', g: 'nat', d: 2, ar: 'أشجار دائمة الخضرة', en: 'evergreen trees', items: [['صنوبر','Pine'],['أرز','Cedar'],['سرو','Cypress'],['نخيل','Palm'],['زيتون','Olive'],['شوكران','Hemlock']] },
  { id: 'prof_med', g: 'work', d: 0, ar: 'مهن طبية', en: 'medical professions', items: [['طبيب','Doctor'],['ممرض','Nurse'],['صيدلي','Pharmacist'],['طبيب أسنان','Dentist'],['جراح','Surgeon'],['مسعف','Paramedic']] },
  { id: 'prof_art', g: 'work', d: 0, ar: 'مهن فنية', en: 'creative professions', items: [['رسام','Painter'],['نحات','Sculptor'],['مصور','Photographer'],['موسيقي','Musician'],['مهندس معماري','Architect'],['مصمم أزياء','Fashion designer']] },
  { id: 'jup_moons', g: 'space', d: 3, ar: 'أقمار المشتري الجاليلية', en: 'Galilean moons of Jupiter', items: [['أوروبا','Europa'],['غانيميد','Ganymede'],['كاليستو','Callisto'],['آيو','Io']] },
  { id: 'sat_moons', g: 'space', d: 3, ar: 'أقمار زحل', en: 'moons of Saturn', items: [['تيتان','Titan'],['إنسيلادوس','Enceladus'],['ريا','Rhea'],['ديوني','Dione'],['ميماس','Mimas'],['إيابيتوس','Iapetus']] },
  { id: 'lit_tragedy', g: 'lit', d: 3, ar: 'تراجيديات شكسبير', en: 'Shakespeare tragedies', items: [['هاملت','Hamlet'],['ماكبث','Macbeth'],['عطيل','Othello'],['الملك لير','King Lear'],['روميو وجولييت','Romeo and Juliet']] },
  { id: 'lit_comedy', g: 'lit', d: 3, ar: 'كوميديات شكسبير', en: 'Shakespeare comedies', items: [['حلم ليلة صيف','A Midsummer Night\'s Dream'],['الليلة الثانية عشرة','Twelfth Night'],['تاجر البندقية','The Merchant of Venice'],['كما تشاء','As You Like It'],['العاصفة','The Tempest']] },
  { id: 'renaissance_art', g: 'art', d: 3, ar: 'فنانو عصر النهضة', en: 'Renaissance artists', items: [['ليوناردو دا فينشي','Leonardo da Vinci'],['مايكل أنجلو','Michelangelo'],['رافائيل','Raphael'],['بوتيتشيلي','Botticelli'],['تيتيان','Titian']] },
  { id: 'impressionists', g: 'art', d: 3, ar: 'فنانون انطباعيون', en: 'Impressionist painters', items: [['كلود مونيه','Claude Monet'],['رينوار','Renoir'],['ديغا','Degas'],['بيسارو','Pissarro'],['سيسلي','Sisley'],['موريسوت','Morisot']] },
  { id: 'greek_phil', g: 'hist', d: 3, ar: 'فلاسفة اليونان القدماء', en: 'ancient Greek philosophers', items: [['سقراط','Socrates'],['أفلاطون','Plato'],['أرسطو','Aristotle'],['أبيقور','Epicurus'],['طاليس','Thales'],['هيراقليطس','Heraclitus']] },
  { id: 'arab_scholars', g: 'hist', d: 3, ar: 'علماء العصر الذهبي الإسلامي', en: 'Golden Age scholars', items: [['الخوارزمي','Al-Khwarizmi'],['ابن الهيثم','Ibn al-Haytham'],['ابن سينا','Ibn Sina'],['البيروني','Al-Biruni'],['ابن خلدون','Ibn Khaldun'],['الرازي','Al-Razi']] },
  { id: 'sciences', g: 'sci', d: 0, ar: 'علوم طبيعية', en: 'natural sciences', items: [['فيزياء','Physics'],['كيمياء','Chemistry'],['أحياء','Biology'],['فلك','Astronomy'],['جيولوجيا','Geology'],['بيئة','Ecology']] }
];

function buildOdd() {
  const bank = createBank('odd');
  const tryLoop = (diff, quota, fn) => {
    let g = 0;
    while (bank.count(diff) < quota && g++ < quota * 60) fn();
  };

  // Numeric odd-one-out generators (strictly verified mathematical properties!)
  const addNumericOdd = (diff, labelAr, labelEn, genIn, genOut, expFnAr, expFnEn) => {
    const ins = [];
    const seen = new Set();
    let tries = 0;
    while (ins.length < 3 && tries++ < 80) {
      const v = genIn();
      if (!seen.has(v)) { seen.add(v); ins.push(v); }
    }
    if (ins.length < 3) return false;
    let out = null; tries = 0;
    while (out === null && tries++ < 80) {
      const v = genOut();
      if (!seen.has(v)) out = v;
    }
    if (out === null) return false;
    const all = shuffle([...ins, out], rng);
    const qAr = `أي عنصر مختلف؟ ${all.join(' · ')}`;
    const qEn = `Which one is the odd one out? ${all.join(' · ')}`;
    return bank.add(diff, qAr, qEn, out, out, ins.map(x => [x, x]), expFnAr(out, ins), expFnEn(out, ins));
  };

  const makeCatOdd = (diff, sameGroup) => {
    const mainPool = ODD_CATS.filter(c => sameGroup ? c.d <= diff + 1 : c.d <= Math.max(1, diff));
    if (!mainPool.length) return;
    const catA = pick(mainPool);
    const bPool = ODD_CATS.filter(c => c.id !== catA.id && (sameGroup ? c.g === catA.g : c.g !== catA.g));
    if (!bPool.length) return;
    const catB = pick(bPool);
    // Avoid overlapping items by normalized EN/AR label
    const aKeys = new Set(catA.items.map(x => norm(x[1])));
    const bClean = catB.items.filter(x => !aKeys.has(norm(x[1])) && !catA.items.some(a => norm(a[0]) === norm(x[0])));
    if (!bClean.length) return;
    const three = shuffle(catA.items, rng).slice(0, 3);
    const odd = pick(bClean);
    const order = shuffle([...three, odd], rng);
    const qAr = `أي عنصر مختلف؟ ${order.map(x => x[0]).join(' · ')}`;
    const qEn = `Which one is the odd one out? ${order.map(x => x[1]).join(' · ')}`;
    bank.add(diff, qAr, qEn, odd[0], odd[1], three.map(x => [x[0], x[1]]),
      `«${odd[0]}» من فئة (${catB.ar})، بينما الثلاثة الأخرى من (${catA.ar}).`,
      `"${odd[1]}" belongs to ${catB.en}, while the other three are ${catA.en}.`);
  };

  // Tier 0 (Easy): 350 cross-group category + 150 simple even/odd/multiple
  tryLoop(0, 350, () => makeCatOdd(0, false));
  tryLoop(0, 425, () => addNumericOdd(0, 'أعداد زوجية', 'even', () => randInt(1, 90) * 2, () => randInt(1, 90) * 2 + 1,
    o => `العدد ${o} فردي، بينما الأعداد الثلاثة الأخرى زوجية.`, o => `${o} is odd, while the other three are even.`));
  tryLoop(0, 500, () => {
    const m = pick([3, 4, 5, 6, 7, 8, 9, 10]);
    addNumericOdd(0, `مضاعفات ${m}`, `multiples of ${m}`, () => randInt(2, 18) * m, () => randInt(2, 18) * m + randInt(1, m - 1),
      o => `العدد ${o} ليس من مضاعفات ${m}، بخلاف الثلاثة الأخرى.`, o => `${o} is not a multiple of ${m}, unlike the other three.`);
  });

  // Tier 1 (Medium): 320 same-supergroup sibling category + 180 squares/primes/divisors
  tryLoop(1, 320, () => makeCatOdd(1, true));
  tryLoop(1, 410, () => addNumericOdd(1, 'مربعات كاملة', 'perfect squares', () => { const n = randInt(2, 18); return n * n; },
    () => { const n = randInt(2, 18); return n * n + randInt(1, 2); },
    o => `${o} ليس مربعًا كاملًا، بينما الثلاثة الأخرى مربعات كاملة.`, o => `${o} is not a perfect square, unlike the other three.`));
  tryLoop(1, 500, () => addNumericOdd(1, 'أعداد أولية', 'primes', () => { let k = randInt(5, 97); while (!isPrime(k)) k++; return k; },
    () => { let k = randInt(6, 99); while (isPrime(k)) k++; return k; },
    o => `${o} عدد مركّب (يقبل القسمة على غير 1 ونفسه)، بينما الثلاثة الأخرى أولية.`, o => `${o} is composite, while the other three are prime.`));

  // Tier 2 (Hard): 300 sibling taxonomy (higher tiers) + 200 cubes/triangular/fibonacci/mod
  tryLoop(2, 300, () => makeCatOdd(2, true));
  const fibSet = new Set([1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377]);
  const fibArr = [...fibSet];
  tryLoop(2, 360, () => addNumericOdd(2, 'أعداد فيبوناتشي', 'Fibonacci', () => pick(fibArr),
    () => { let v = randInt(4, 200); while (fibSet.has(v)) v++; return v; },
    o => `${o} ليس من متتالية فيبوناتشي، بخلاف الثلاثة الأخرى.`, o => `${o} is not a Fibonacci number, unlike the other three.`));
  const triArr = Array.from({ length: 22 }, (_, i) => ((i + 1) * (i + 2)) / 2);
  const triSet = new Set(triArr);
  tryLoop(2, 430, () => addNumericOdd(2, 'أعداد مثلثية', 'triangular', () => pick(triArr),
    () => { let v = randInt(4, 230); while (triSet.has(v)) v++; return v; },
    o => `${o} ليس عددًا مثلثيًا n(n+1)/2، بخلاف الثلاثة الأخرى.`, o => `${o} is not a triangular number n(n+1)/2, unlike the other three.`));
  tryLoop(2, 500, () => {
    const mod = pick([5, 6, 7, 8, 9, 11]), rem = randInt(1, mod - 1);
    addNumericOdd(2, `باقي القسمة ${rem}`, `≡ ${rem} (mod ${mod})`, () => randInt(1, 25) * mod + rem,
      () => randInt(1, 25) * mod + ((rem + randInt(1, mod - 1)) % mod),
      o => `باقي قسمة ${o} على ${mod} يساوي ${o % mod} ≠ ${rem}.`, o => `${o} mod ${mod} = ${o % mod}, whereas the other three leave remainder ${rem}.`);
  });

  // Tier 3 (Expert): 250 hardest sibling taxonomy + 250 deep number theory (palindrome, semiprime, abundant, cubes, digit-sum)
  tryLoop(3, 250, () => {
    const highCats = ODD_CATS.filter(c => c.d >= 2);
    const catA = pick(highCats);
    const bPool = ODD_CATS.filter(c => c.id !== catA.id && c.g === catA.g);
    if (!bPool.length) return;
    const catB = pick(bPool);
    const aKeys = new Set(catA.items.map(x => norm(x[1])));
    const bClean = catB.items.filter(x => !aKeys.has(norm(x[1])));
    if (!bClean.length) return;
    const three = shuffle(catA.items, rng).slice(0, 3), odd = pick(bClean), order = shuffle([...three, odd], rng);
    bank.add(3, `أي عنصر مختلف؟ ${order.map(x => x[0]).join(' · ')}`, `Which one is the odd one out? ${order.map(x => x[1]).join(' · ')}`,
      odd[0], odd[1], three.map(x => [x[0], x[1]]),
      `«${odd[0]}» ينتمي إلى (${catB.ar})، بينما الثلاثة الأخرى ضمن (${catA.ar}).`,
      `"${odd[1]}" belongs to ${catB.en}, while the other three are ${catA.en}.`);
  });
  const isPal = n => { const s = String(n); return s === s.split('').reverse().join(''); };
  tryLoop(3, 315, () => addNumericOdd(3, 'متناظر', 'palindromic',
    () => { const a = randInt(1, 9), b = randInt(0, 9); return a * 101 + b * 10; },
    () => { let v = randInt(102, 989); while (isPal(v)) v++; return v; },
    o => `${o} ليس عددًا متناظرًا (باليندروم)، بخلاف الثلاثة الأخرى.`, o => `${o} is not a palindrome, unlike the other three.`));
  const cubeArr = Array.from({ length: 12 }, (_, i) => Math.pow(i + 2, 3));
  const cubeSet = new Set(cubeArr);
  tryLoop(3, 375, () => addNumericOdd(3, 'مكعبات كاملة', 'perfect cubes', () => pick(cubeArr),
    () => { let v = randInt(9, 1700); while (cubeSet.has(v)) v++; return v; },
    o => `${o} ليس مكعبًا كاملًا، بينما الثلاثة الأخرى مكعبات كاملة.`, o => `${o} is not a perfect cube, unlike the other three.`));
  const digitSum = n => String(n).split('').reduce((s, d) => s + Number(d), 0);
  tryLoop(3, 440, () => {
    const target = randInt(7, 19);
    addNumericOdd(3, `مجموع أرقام ${target}`, `digit sum ${target}`,
      () => { let v = randInt(19, 999); while (digitSum(v) !== target) v++; return v; },
      () => { let v = randInt(20, 999); while (digitSum(v) === target) v++; return v; },
      o => `مجموع أرقام ${o} هو ${digitSum(o)}، بينما مجموع أرقام الثلاثة الأخرى = ${target}.`,
      o => `The digit sum of ${o} is ${digitSum(o)}, while the other three sum to ${target}.`);
  });
  const isSemi = n => { let cnt = 0, m = n; for (let p = 2; p * p <= m; p++) while (m % p === 0) { cnt++; m /= p; } if (m > 1) cnt++; return cnt === 2; };
  tryLoop(3, 500, () => addNumericOdd(3, 'شبه أولي', 'semiprime',
    () => { let v = randInt(4, 150); while (!isSemi(v)) v++; return v; },
    () => { let v = randInt(5, 150); while (isSemi(v)) v++; return v; },
    o => `${o} ليس عددًا شبه أولي (حاصل ضرب عددين أوليين)، بخلاف الثلاثة الأخرى.`,
    o => `${o} is not a semiprime (product of exactly two primes), unlike the other three.`));

  return bank.finalize();
}

// ============================================================================
