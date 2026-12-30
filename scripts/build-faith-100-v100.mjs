// Exports 100 verbatim, verified Sahih/Hasan ar_match=1 Hadiths & Prophetic Duas
// focused strictly on hope, relief from hardship, trust in Allah, patience & comforting prayers.
// Source: read-only local faith.sqlite + english.sqlite (HadeethEnc AR/EN) — ZERO AI generation!
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_FAITH_DB, DEFAULT_ENGLISH_DB } from '../server/faith-api.mjs';

const OUT = path.resolve('public/data/faith-100-hope.json');
const fdb = new DatabaseSync(DEFAULT_FAITH_DB, { readOnly: true });
const edb = new DatabaseSync(DEFAULT_ENGLISH_DB, { readOnly: true });

try {
  const enRows = edb.prepare('SELECT id, body, explanation, benefits, grade, takhrij, url FROM narrations WHERE ar_match = 1').all();
  const enMap = new Map(enRows.map(r => [Number(r.id), r]));

  const arRows = fdb.prepare(`
    SELECT id, title, hadith_text, explanation, word_meanings, benefits, grade, takhrij, link
    FROM hadith
    WHERE (grade LIKE '%صحيح%' OR grade LIKE '%متفق%' OR grade LIKE '%حسن%')
  `).all();

  const buckets = [
    { id: 'duas', ar: 'أدعية مأثورة', en: 'Prophetic Duas', re: /اللهم إني|اللهم اغفر|اللهم أعني|يا حي يا قيوم|لا إله إلا أنت سبحانك|اللهم ارحمني|اللهم آت|سل الله العافية|من قال|دعوة|يدعو|الدعاء|استغفر|اللهم إنا نسألك|ربنا آتنا/ },
    { id: 'relief', ar: 'الفرج وتيسير الأمور', en: 'Relief & Ease', re: /فرّج|كرب|كربة|هم|حزن|غم|يسّر|اليسر|عسر|تنفس|أزال|نصر|تيسير|مخرج|ضيق|شدة|شفاء|مرض/ },
    { id: 'hope', ar: 'الرحمة والتفاؤل والأمل', en: 'Mercy & Optimism', re: /رحمة|أرحم|بشر|البشارة|الفأل|يبشر|مغفرة|يغفر|توبة|التائب|ظن عبدي|حسن الظن|أحب|يحب|الجنة|أجر|نعيم|فرح|سعة/ },
    { id: 'trust', ar: 'التوكل والمعية والرزق', en: 'Trust & Provision', re: /توكل|يتوكلون|رزق|الرزق|معكم|معه|حفظ|احفظ الله|يكل|الطير|كفى|نصرة|معية|استعنت|فاستعن بالله|لو أنكم/ },
    { id: 'patience', ar: 'الصبر والطمأنينة والسكينة', en: 'Patience & Calm', re: /صبر|الصبر|صابر|سكينة|طمأنينة|ابتلاء|بلاء|شوكة|همٍّ ولا نصب|عجبًا لأمر المؤمن|خير له|كفّر الله|يكفّر|رضا|رضي|اطمئن/ }
  ];

  // Filter out harsh/punishment/war/fiqh-ritual texts so every card brings genuine comfort & spiritual hope
  const excludeRe = /رجم|قتل|جلد|حد|طلاق|لعان|حجَّ|عمرة|كفن|حيض|نفاس|بيع|ربا|سوق|خيل|كلب|حمار|غنائم|جزية|سبي|ميت|قبر|جهنم|النار عذابًا|يعذب/;

  /** @type {any[]} */
  const scored = [];
  for (const r of arRows) {
    const id = Number(r.id);
    const en = enMap.get(id);
    if (!en || !r.hadith_text?.trim() || !r.explanation?.trim() || !en.body?.trim() || !en.explanation?.trim()) continue;
    if (r.hadith_text.length > 900 || en.body.length > 1100) continue; // concise readable cards
    const fullAr = `${r.title || ''} ${r.hadith_text || ''}`;
    if (excludeRe.test(fullAr)) continue;
    let bestCat = null;
    let score = 0;
    for (const b of buckets) {
      const m = fullAr.match(new RegExp(b.re.source, 'g'));
      if (m && m.length > 0) {
        const s = m.length + (b.re.test(r.title || '') ? 2 : 0);
        if (s > score) { score = s; bestCat = b.id; }
      }
    }
    if (!bestCat) continue;
    if (/صحيح|متفق/.test(r.grade)) score += 2;
    if (r.hadith_text.length >= 45 && r.hadith_text.length <= 420) score += 2;
    scored.push({
      id,
      category: bestCat,
      score,
      grade: String(r.grade || '').trim(),
      takhrij: String(r.takhrij || '').trim(),
      titleAr: String(r.title || '').trim(),
      hadithAr: String(r.hadith_text).trim(),
      explanationAr: String(r.explanation).trim(),
      hadithEn: String(en.body).trim(),
      explanationEn: String(en.explanation).trim(),
      sourceUrlAr: String(r.link || `https://hadeethenc.com/ar/browse/hadith/${id}`),
      sourceUrlEn: String(en.url || `https://hadeethenc.com/en/browse/hadith/${id}`),
      sha256: crypto.createHash('sha256').update(`${id}|${r.hadith_text}|${en.body}`).digest('hex').slice(0, 16)
    });
  }

  // Balance ~20 per category across the 5 comfort themes = 100 total
  const chosen = [];
  const usedIds = new Set();
  for (const b of buckets) {
    const pool = scored.filter(x => x.category === b.id && !usedIds.has(x.id)).sort((a, z) => z.score - a.score);
    for (const item of pool.slice(0, 20)) {
      chosen.push(item);
      usedIds.add(item.id);
    }
  }
  if (chosen.length < 100) {
    const rest = scored.filter(x => !usedIds.has(x.id)).sort((a, z) => z.score - a.score);
    for (const item of rest) {
      if (chosen.length >= 100) break;
      chosen.push(item);
      usedIds.add(item.id);
    }
  }

  const out = {
    schema: 'bloomday.faith-100-hope.v10',
    source: 'HadeethEnc AR + EN (local read-only faith.sqlite + english.sqlite, ar_match=1)',
    aiModified: false,
    total: chosen.length,
    categories: buckets.map(b => ({ id: b.id, ar: b.ar, en: b.en, count: chosen.filter(x => x.category === b.id).length })),
    items: chosen
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 2) + '\n');
  console.log('FAITH 100 DONE:', { total: chosen.length, bytes: fs.statSync(OUT).size, categories: out.categories });
} finally {
  fdb.close();
  edb.close();
}
