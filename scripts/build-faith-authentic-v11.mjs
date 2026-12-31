// Builds BloomDay v11.0 100% verbatim authentic Faith JSON datasets:
//   1. public/data/faith-bukhari-muslim.json  (150-200 Sahih al-Bukhari & Sahih Muslim, ar_match=1)
//   2. public/data/faith-duas-authentic.json  (50+ genuine Quranic & Prophetic Sahih Duas, 0 walima!)
// Source: strictly read-only local faith.sqlite (Tanzil Uthmani 1.1 + HadeethEnc AR + Al-Muyassar)
//         and english.sqlite (HadeethEnc EN + Sahih International). ZERO AI-authored/rewritten text!
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const FAITH_DB = process.env.BLOOMDAY_FAITH_DB || 'E:/AI-Workspace/BloomDay-Lab/run-20261227/kit/BloomDay-Antigravity/v2/faith.sqlite';
const ENGLISH_DB = process.env.BLOOMDAY_ENGLISH_DB || 'E:/AI-Workspace/BloomDay-Lab/run-20261227/kit/BloomDay-Antigravity/v3/english.sqlite';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT_BM = path.join(ROOT, 'public/data/faith-bukhari-muslim.json');
const OUT_DUAS = path.join(ROOT, 'public/data/faith-duas-authentic.json');
const MUSHAF_INDEX = path.join(ROOT, 'public/data/mushaf/index.json');

const stripTashkeel = (s) => String(s || '').replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '');
const cleanText = (s) => String(s || '').replace(/\uFEFF/g, '').trim();
const sha16 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex').slice(0, 16);

const SURAH_NAMES = new Map();
if (fs.existsSync(MUSHAF_INDEX)) {
  const idx = JSON.parse(fs.readFileSync(MUSHAF_INDEX, 'utf8'));
  for (const s of idx.surahs || []) SURAH_NAMES.set(Number(s.n), s);
}

const fdb = new DatabaseSync(FAITH_DB, { readOnly: true });
const edb = new DatabaseSync(ENGLISH_DB, { readOnly: true });

try {
  const enRows = edb.prepare(`
    SELECT id, body, explanation, grade, takhrij, url, digest
    FROM narrations
    WHERE ar_match = 1
  `).all();
  const enMap = new Map(enRows.map((r) => [Number(r.id), r]));

  // ---------------------------------------------------------------------------
  // 1. Sahih al-Bukhari & Sahih Muslim (strict SQL filter + ar_match=1)
  // ---------------------------------------------------------------------------
  const bmRaw = fdb.prepare(`
    SELECT id, title, hadith_text, explanation, grade, takhrij, link, digest
    FROM hadith
    WHERE grade LIKE '%صحيح%'
      AND (takhrij LIKE '%البخاري%' OR takhrij LIKE '%مسلم%')
  `).all();

  const THEMES = [
    {
      id: 'sincerity',
      ar: 'الإخلاص والنية',
      en: 'Sincerity & Intention',
      re: /(?:نية|نيات|الأعمال بالني|إخلاص|مخلص|خالص|رياء|السمعة|مراءاة|وجه الله|ابتغاء|الصدق|صادق|الأمانة|أمين|تقوى|التقوى|إحسان|الإحسان|الورع|توكل|التوكل|يقين|اليقين|يراك)/
    },
    {
      id: 'calm',
      ar: 'الطمأنينة والصبر',
      en: 'Calm & Patience',
      re: /(?:صبر|الصبر|صابر|سكينة|السكينة|طمأنينة|يطمئن|لا تحزن|الهم|الهموم|حزن|كرب|فرج|يسر|شوكة|ابتلاء|بلاء|خير له|الرضا|يرضى|رضوان|بشر|اطمأن|عسر|الشدة|الراحة|رجاء|حسن الظن|أمل)/
    },
    {
      id: 'character',
      ar: 'حسن الخلق والرحمة',
      en: 'Character & Mercy',
      re: /(?:خلق|الأخلاق|رحمة|ارحم|يرحم|رفق|الرفق|حليم|حلم|لين|حياء|الحياء|تواضع|تبسم|كلمة طيبة|أدب|عفو|صفح|غضب|لا تغضب|حسن الخلق|أحسنكم|يسروا|ولا تعسروا)/
    },
    {
      id: 'dhikr',
      ar: 'الذكر والشكر',
      en: 'Dhikr & Gratitude',
      re: /(?:ذكر|الذكر|سبحان|الحمد لله|الله أكبر|لا إله إلا الله|شكر|الشكر|استغفر|توبة|التوبة|تسبيح|تحميد|تكبير|تهليل|صلوا علي|يصلي علي|لسانه|الباقيات)/
    },
    {
      id: 'knowledge',
      ar: 'العلم والعمل',
      en: 'Knowledge & Action',
      re: /(?:علم|العلم|تعلم|يعلم|فقه|قرآن|القرآن|اقرؤوا|خيركم|أحب الأعمال|أدومها|استقم|حكمة|نافع|طالب|تلاوة|حفظ|موعظة|نصيحة)/
    },
    {
      id: 'kindness',
      ar: 'البر والتعاون',
      en: 'Kindness & Cooperation',
      re: /(?:البر|والديه|أمه|أبيه|صلة|الرحم|أخيه|أخاه|الجار|تعاون|عون|أعان|الصدقة|يتيم|مسكين|ضعيف|تراحم|أطعم|السلام|إفشاء|المسلم أخو|خير الناس|نفع الناس|معروف)/
    }
  ];

  // Exclude harsh punishments, warfare, ritual impurity, funerals, or wedding-feast rules
  const EXCLUDE_BM_RE = /وليمة|أولم|عرس|رجم|قتل|جلد|الحدود|طلاق|لعان|حيض|نفاس|غسل الميت|جنازة|كفن|ربا|شرب الخمر|سرقة|كلب|حمار|سبي|غنائم|جزية|قتال|غزوة|دماء|الزنا|جهنم|يعذب في القبر|الحيضة|الاستنجاء|المذي|المني|الجنابة|الاحتلام|اللعن|العن|بول|غائط|دبر|الجمرة|الطاعون|الخبث|الحشوش|الخلاء|تخيير الصبي|فصرع عنه|لا تأمرن على اثنين/;

  const bmCandidates = [];
  const seenBody = new Set();

  for (const r of bmRaw) {
    const id = Number(r.id);
    const en = enMap.get(id);
    if (!en) continue;
    if (cleanText(r.grade) !== 'صحيح') continue;
    const hadithAr = cleanText(r.hadith_text);
    const explanationAr = cleanText(r.explanation);
    const hadithEn = cleanText(en.body);
    const explanationEn = cleanText(en.explanation);
    const titleAr = cleanText(r.title);
    const takhrij = cleanText(r.takhrij);
    if (!hadithAr || !explanationAr || !hadithEn || !explanationEn) continue;
    if (hadithAr.length < 35 || hadithAr.length > 680 || hadithEn.length > 950) continue;
    const plain = stripTashkeel(`${titleAr} ${hadithAr}`);
    if (EXCLUDE_BM_RE.test(plain)) continue;

    // Deduplicate identical matn cores
    const dedupeKey = stripTashkeel(hadithAr).replace(/[^\u0600-\u06FF]/g, '').slice(0, 72);
    if (seenBody.has(dedupeKey)) continue;

    // Score each theme
    let bestTheme = null;
    let bestScore = 0;
    const themeHits = {};
    for (const th of THEMES) {
      const m = plain.match(new RegExp(th.re.source, 'g'));
      const titleBoost = th.re.test(stripTashkeel(titleAr)) ? 2 : 0;
      const sc = (m ? m.length : 0) + titleBoost;
      themeHits[th.id] = sc;
      if (sc > bestScore) { bestScore = sc; bestTheme = th.id; }
    }
    if (!bestTheme || bestScore <= 0) continue;

    // Prefer short, crystal-clear, comforting narrations with concise explanations
    const clarityScore =
      bestScore * 3 +
      (hadithAr.length <= 280 ? 5 : hadithAr.length <= 450 ? 3 : 1) +
      (explanationAr.length <= 650 ? 3 : explanationAr.length <= 1050 ? 1 : 0) +
      (/رواه البخاري|رواه مسلم/.test(takhrij) ? 2 : 0);

    seenBody.add(dedupeKey);
    bmCandidates.push({
      id,
      theme: bestTheme,
      themeHits,
      clarityScore,
      grade: cleanText(r.grade),
      gradeEn: cleanText(en.grade),
      takhrij,
      takhrijEn: cleanText(en.takhrij),
      titleAr,
      hadithAr,
      explanationAr,
      hadithEn,
      explanationEn,
      urlAr: cleanText(r.link) || `https://hadeethenc.com/ar/browse/hadith/${id}`,
      urlEn: cleanText(en.url) || `https://hadeethenc.com/en/browse/hadith/${id}`,
      digestAr: cleanText(r.digest),
      digestEn: cleanText(en.digest),
      sha256: sha16(`${id}|${hadithAr}|${hadithEn}`),
      aiModified: false
    });
  }

  // Balance 30 per theme (target 180 total, strictly within 150-200)
  const TARGET_BM = 180;
  const PER_THEME = 30;
  const chosenBm = [];
  const usedBmIds = new Set();

  // Fill rarest themes first so sincerity gets maximum clean picks
  const themeOrder = [...THEMES].sort((a, b) => {
    const ca = bmCandidates.filter((x) => x.themeHits[a.id] > 0).length;
    const cb = bmCandidates.filter((x) => x.themeHits[b.id] > 0).length;
    return ca - cb;
  });

  for (const th of themeOrder) {
    const pool = bmCandidates
      .filter((x) => !usedBmIds.has(x.id) && x.themeHits[th.id] > 0)
      .sort((a, b) => (b.themeHits[th.id] - a.themeHits[th.id]) || (b.clarityScore - a.clarityScore) || (a.hadithAr.length - b.hadithAr.length));
    let taken = 0;
    for (const item of pool) {
      if (taken >= PER_THEME) break;
      chosenBm.push({
        id: item.id,
        theme: th.id,
        grade: item.grade,
        gradeEn: item.gradeEn,
        takhrij: item.takhrij,
        takhrijEn: item.takhrijEn,
        titleAr: item.titleAr,
        hadithAr: item.hadithAr,
        explanationAr: item.explanationAr,
        hadithEn: item.hadithEn,
        explanationEn: item.explanationEn,
        urlAr: item.urlAr,
        urlEn: item.urlEn,
        digest: item.digestAr || item.sha256,
        digestEn: item.digestEn,
        aiModified: false
      });
      usedBmIds.add(item.id);
      taken++;
    }
  }

  if (chosenBm.length < TARGET_BM) {
    const extras = bmCandidates
      .filter((x) => !usedBmIds.has(x.id))
      .sort((a, b) => (b.clarityScore - a.clarityScore) || (a.hadithAr.length - b.hadithAr.length));
    for (const item of extras) {
      if (chosenBm.length >= TARGET_BM) break;
      chosenBm.push({
        id: item.id,
        theme: item.theme,
        grade: item.grade,
        gradeEn: item.gradeEn,
        takhrij: item.takhrij,
        takhrijEn: item.takhrijEn,
        titleAr: item.titleAr,
        hadithAr: item.hadithAr,
        explanationAr: item.explanationAr,
        hadithEn: item.hadithEn,
        explanationEn: item.explanationEn,
        urlAr: item.urlAr,
        urlEn: item.urlEn,
        digest: item.digestAr || item.sha256,
        digestEn: item.digestEn,
        aiModified: false
      });
      usedBmIds.add(item.id);
    }
  }

  if (chosenBm.length < 150 || chosenBm.length > 200) {
    throw new Error(`Expected 150-200 Bukhari/Muslim entries, got ${chosenBm.length}`);
  }

  // Sort deterministically by theme order then id
  const themeRank = new Map(THEMES.map((t, i) => [t.id, i]));
  chosenBm.sort((a, b) => (themeRank.get(a.theme) - themeRank.get(b.theme)) || (a.id - b.id));

  const bmOut = {
    schema: 'bloomday.faith-bukhari-muslim.v11',
    source: 'HadeethEnc AR/EN (local read-only faith.sqlite + english.sqlite, ar_match=1, Sahih al-Bukhari & Sahih Muslim)',
    aiModified: false,
    total: chosenBm.length,
    themes: THEMES.map((t) => ({
      id: t.id,
      ar: t.ar,
      en: t.en,
      count: chosenBm.filter((x) => x.theme === t.id).length
    })),
    items: chosenBm
  };
  fs.writeFileSync(OUT_BM, JSON.stringify(bmOut, null, 2) + '\n', 'utf8');

  // ---------------------------------------------------------------------------
  // 2. Authentic Quranic & Prophetic Duas (50+, ZERO وليمة / أولم / عرس!)
  // ---------------------------------------------------------------------------
  const duaOutItems = [];

  // Part A: Authentic Quranic ربنا / رَبِّ supplications verbatim from faith.sqlite ayah table
  // Paired verbatim with arabic_moyassar (AR) & english_saheeh (EN) — zero AI text!
  const QURAN_DUA_REFS = [
    [2, 128], [2, 201], [2, 250], [2, 286],
    [3, 8], [3, 9], [3, 16], [3, 53], [3, 147], [3, 193], [3, 194],
    [7, 23], [7, 47], [7, 89], [7, 126],
    [10, 85], [14, 40], [14, 41], [18, 10],
    [20, 45], [20, 114], [21, 87], [21, 89],
    [23, 109], [25, 65], [25, 74], [28, 16], [28, 24],
    [40, 7], [40, 8], [59, 10], [60, 4], [60, 5], [66, 8]
  ];

  const stmtAyah = fdb.prepare('SELECT s, a, original, digest FROM ayah WHERE s = ? AND a = ?');
  const stmtMoy = fdb.prepare("SELECT content, digest FROM commentary WHERE source = 'arabic_moyassar' AND s = ? AND a = ?");
  const stmtEnQ = edb.prepare("SELECT translation, source_url, digest FROM meanings WHERE edition = 'english_saheeh' AND s = ? AND a = ?");

  for (const [s, a] of QURAN_DUA_REFS) {
    const arRow = stmtAyah.get(s, a);
    const moyRow = stmtMoy.get(s, a);
    const enRow = stmtEnQ.get(s, a);
    if (!arRow || !enRow) continue;
    const surah = SURAH_NAMES.get(s);
    const surahAr = surah ? surah.ar : `سورة ${s}`;
    const surahEn = surah ? surah.en : `Surah ${s}`;
    const textAr = cleanText(arRow.original);
    const expAr = cleanText(moyRow?.content || '');
    const textEn = cleanText(enRow.translation);
    duaOutItems.push({
      id: `q-${s}-${a}`,
      sourceType: 'quran',
      category: 'quran',
      refAr: `${surahAr}: ${a}`,
      refEn: `Quran ${surahEn} ${s}:${a}`,
      grade: 'القرآن الكريم',
      gradeEn: 'Holy Quran',
      takhrij: `${surahAr} — آية ${a}`,
      takhrijEn: `${surahEn} ${s}:${a} (Sahih International)`,
      textAr,
      explanationAr: expAr,
      textEn,
      explanationEn: '',
      urlAr: `https://quran.com/${s}/${a}`,
      urlEn: cleanText(enRow.source_url) || `https://quran.com/${s}/${a}`,
      digest: cleanText(arRow.digest),
      digestEn: cleanText(enRow.digest),
      aiModified: false
    });
  }

  // Part B: Genuine Prophetic Sahih Duas from faith.sqlite + english.sqlite (ar_match=1)
  const duaRaw = fdb.prepare(`
    SELECT id, title, hadith_text, explanation, grade, takhrij, link, digest
    FROM hadith
    WHERE grade LIKE '%صحيح%'
      AND (takhrij LIKE '%البخاري%' OR takhrij LIKE '%مسلم%'
        OR takhrij LIKE '%أبي داود%' OR takhrij LIKE '%أبو داود%'
        OR takhrij LIKE '%الترمذي%')
  `).all();

  const DUA_INCLUDE_RE = /(?:كان يدعو|الدعاء|اللهم|ربنا|أعوذ|استغفار|استغفر|سيد الاستغفار|يا حي يا قيوم)/;
  // Strictly exclude wedding-feast (وليمة / أولم / عرس) & cursing/funeral/fiqh non-supplications
  const DUA_EXCLUDE_RE = /وليمة|أولم|عرس|دعوة الطعام|العن|اللعن|يلعن|ابن فلان|رجم|قتل|جلد|حيض|نفاس|غسل الميت|جنازة|لعان|بيع|ربا|شرب الخمر|سرقة|البأس حين يلحم|المرأتين من أزواج|تأخذون بالوحي|تخيير الصبي|فصرع عنه|الحشوش|الخلاء|أقاتل|فاشقق عليه|من ولي من أمر أمتي/;
  const seenDua = new Set();
  const propheticDuas = [];

  for (const r of duaRaw) {
    const id = Number(r.id);
    const en = enMap.get(id);
    if (!en) continue;
    if (cleanText(r.grade) !== 'صحيح') continue;
    const titleAr = cleanText(r.title);
    const textAr = cleanText(r.hadith_text);
    const expAr = cleanText(r.explanation);
    const textEn = cleanText(en.body);
    const expEn = cleanText(en.explanation);
    const takhrij = cleanText(r.takhrij);
    if (!textAr || !expAr || !textEn || !expEn) continue;
    if (textAr.length > 720 || textEn.length > 980) continue;

    const plain = stripTashkeel(`${titleAr} ${textAr}`);
    if (!DUA_INCLUDE_RE.test(plain)) continue;
    if (DUA_EXCLUDE_RE.test(plain)) continue;

    // Must actually look like a direct prophetic supplication / remembrance or virtue of du'a
    const isDirectDua = /(?:اللهم |أعوذ بك|أعوذ بالله|ربنا |سيد الاستغفار|سبحان الله وبحمده|لا إله إلا الله|الدعاء هو العبادة|الدعاء لا يرد|أقرب ما يكون العبد من ربه وهو ساجد)/.test(plain);
    if (!isDirectDua) continue;

    // Deduplicate near-identical prophetic duas (e.g. duplicate wording entries)
    const sig = stripTashkeel(textAr).replace(/[^\u0600-\u06FF]/g, '');
    const shortSig = sig.includes('منوليمنأمرأمتي') ? 'man-waliya'
      : sig.includes('العجزوالكسل') ? 'ajz-kasal'
      : sig.includes('اشفسعدا') ? 'ishfi-sad'
      : sig.slice(0, 65);
    if (seenDua.has(shortSig)) continue;
    seenDua.add(shortSig);

    const isRefuge = /أعوذ/.test(plain);
    const cat = isRefuge ? 'protection' : 'prophetic';
    const prio =
      (/البخاري|مسلم/.test(takhrij) ? 5 : 2) +
      (textAr.length <= 360 ? 3 : 1) +
      (/اللهم إني أسألك|اللهم اغفر|اللهم أعني|سيد الاستغفار|أعوذ بك/.test(plain) ? 3 : 0);

    propheticDuas.push({
      prio,
      id: `h-${id}`,
      hadithId: id,
      sourceType: 'hadith',
      category: cat,
      refAr: titleAr.length <= 80 ? titleAr : cleanText(r.takhrij),
      refEn: cleanText(en.takhrij),
      grade: cleanText(r.grade),
      gradeEn: cleanText(en.grade),
      takhrij,
      takhrijEn: cleanText(en.takhrij),
      textAr,
      explanationAr: expAr,
      textEn,
      explanationEn: expEn,
      urlAr: cleanText(r.link) || `https://hadeethenc.com/ar/browse/hadith/${id}`,
      urlEn: cleanText(en.url) || `https://hadeethenc.com/en/browse/hadith/${id}`,
      digest: cleanText(r.digest) || sha16(`${id}|${textAr}|${textEn}`),
      digestEn: cleanText(en.digest),
      aiModified: false
    });
  }

  propheticDuas.sort((a, b) => (b.prio - a.prio) || (a.textAr.length - b.textAr.length));
  for (const d of propheticDuas) {
    const { prio, ...clean } = d;
    duaOutItems.push(clean);
  }

  // Hard verification gates before writing!
  const duaSerialized = JSON.stringify(duaOutItems);
  const duaPlainCheck = stripTashkeel(duaSerialized);
  if (/وليمة|أولم|عرس/.test(duaPlainCheck)) {
    throw new Error('FORBIDDEN wedding-feast word (وليمة|أولم|عرس) detected in faith-duas-authentic.json!');
  }
  if (duaOutItems.length < 50) {
    throw new Error(`Expected 50+ authentic duas, got ${duaOutItems.length}`);
  }
  if (duaOutItems.some((x) => x.aiModified !== false) || chosenBm.some((x) => x.aiModified !== false)) {
    throw new Error('aiModified must strictly be false for all entries!');
  }

  const duaCategories = [
    { id: 'quran', ar: 'أدعية قرآنية', en: 'Quranic Duas' },
    { id: 'prophetic', ar: 'أدعية نبوية جامعة', en: 'Prophetic Duas' },
    { id: 'protection', ar: 'الاستعاذة والحفظ', en: 'Refuge & Protection' }
  ].map((c) => ({ ...c, count: duaOutItems.filter((x) => x.category === c.id).length }));

  const duasOut = {
    schema: 'bloomday.faith-duas-authentic.v11',
    source: 'Tanzil Quran Uthmani 1.1 + Al-Tafsir Al-Muyassar + Sahih International + HadeethEnc AR/EN (local read-only faith.sqlite + english.sqlite)',
    aiModified: false,
    total: duaOutItems.length,
    categories: duaCategories,
    items: duaOutItems
  };
  fs.writeFileSync(OUT_DUAS, JSON.stringify(duasOut, null, 2) + '\n', 'utf8');

  console.log('BUKHARI_MUSLIM_DONE:', {
    total: bmOut.total,
    bytes: fs.statSync(OUT_BM).size,
    themes: bmOut.themes
  });
  console.log('AUTHENTIC_DUAS_DONE:', {
    total: duasOut.total,
    bytes: fs.statSync(OUT_DUAS).size,
    categories: duasOut.categories,
    walimaCheck: /وليمة|أولم|عرس/.test(duaPlainCheck) ? 'FAIL' : 'PASS (0 matches)'
  });
} finally {
  fdb.close();
  edb.close();
}
