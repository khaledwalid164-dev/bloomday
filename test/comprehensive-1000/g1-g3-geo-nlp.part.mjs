// BloomDay comprehensive-1000 split: Groups 1-3 (Countries, Subdivisions, NLP/Crisis/Emotion/Feedback/Sentiment).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COUNTRIES, flagOf, flagUrl, flagImgHTML, findCountry } from '../../public/data/countries.js';
import { MAJOR_CITIES, searchLocalCities } from '../../public/data/cities.js';
import { parseGoal, readFeelings, norm, CATS } from '../../public/js/i18n.js';
import { CATEGORIES, classifyFeedback, classifySentiment, isCrisisText } from '../../worker/src/classifier.mjs';
import { detectEmotionAndInsights } from '../../worker/src/ai-engine.mjs';

/* ============================================================================
 * GROUP 1: 200 Country Tests (one test() per entry in COUNTRIES)
 * ========================================================================== */

const seenCountryCodes = new Set();
for (const row of COUNTRIES) {
  const [code, en, ar, defCityEn, defCityAr, lat, lon, tz] = row;
  test(`G1 Country [${code}] ${en}: ISO2, AR/EN names, flagcdn, XSS escape, coords & IANA TZ`, () => {
    assert.match(code, /^[A-Z]{2}$/, `Invalid ISO2 code: ${code}`);
    assert.equal(seenCountryCodes.has(code), false, `Duplicate ISO2 code: ${code}`);
    seenCountryCodes.add(code);

    assert.ok(typeof ar === 'string' && ar.trim().length > 0, `Missing Arabic name for ${code}`);
    assert.ok(typeof en === 'string' && en.trim().length > 0, `Missing English name for ${code}`);
    assert.ok(typeof defCityAr === 'string' && defCityAr.trim().length > 0, `Missing Arabic default city for ${code}`);
    assert.ok(typeof defCityEn === 'string' && defCityEn.trim().length > 0, `Missing English default city for ${code}`);

    const lower = code.toLowerCase();
    assert.ok(flagOf(code).length >= 2, `Invalid emoji flag for ${code}`);
    assert.equal(flagUrl(code), `https://flagcdn.com/w40/${lower}.png`);

    const xssAlt = `${en} "<script>&'x'`;
    const html = flagImgHTML(code, xssAlt);
    assert.ok(html.includes(`https://flagcdn.com/w40/${lower}.png`));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&quot;&lt;script&gt;&amp;&#39;x&#39;'));

    assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `Invalid lat ${lat} for ${code}`);
    assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `Invalid lon ${lon} for ${code}`);
    assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: tz }), `Invalid TZ ${tz} for ${code}`);

    const foundEn = findCountry(code, 'en');
    const foundAr = findCountry(code, 'ar');
    assert.equal(foundEn?.name, en);
    assert.equal(foundAr?.name, ar);
  });
}

/* ============================================================================
 * GROUP 2: 312 Subdivision Tests (EG 27 + DZ 58 + MA 75 + SA 41 + IN 47 + BD 64)
 * ========================================================================== */

const SUBDIV_COUNTRIES = ['EG', 'DZ', 'MA', 'SA', 'IN', 'BD'];
for (const cc of SUBDIV_COUNTRIES) {
  const country = findCountry(cc, 'en');
  const rows = MAJOR_CITIES[cc] || [];
  rows.forEach((entry, idx) => {
    const [en, ar, lat, lon, tz] = entry;
    const effectiveTz = tz || country.tz;
    test(`G2 Subdivision [${cc}#${idx + 1}] ${en}: localized names, coords, TZ & searchLocalCities`, () => {
      assert.ok(typeof en === 'string' && en.trim().length > 0, `Empty EN name in ${cc}#${idx}`);
      assert.ok(typeof ar === 'string' && ar.trim().length > 0, `Empty AR name in ${cc}#${idx}`);
      assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90, `Invalid lat ${lat} for ${cc}:${en}`);
      assert.ok(Number.isFinite(lon) && lon >= -180 && lon <= 180, `Invalid lon ${lon} for ${cc}:${en}`);
      assert.doesNotThrow(() => new Intl.DateTimeFormat('en-US', { timeZone: effectiveTz }), `Invalid TZ ${effectiveTz} for ${cc}:${en}`);

      const hitsEn = searchLocalCities(cc, en, 'en');
      assert.ok(hitsEn.length >= 1, `searchLocalCities EN failed for ${cc}:${en}`);
      assert.ok(hitsEn.some(c => c.en === en), `Expected exact EN match ${en} in ${cc}`);

      const hitsAr = searchLocalCities(cc, ar, 'ar');
      assert.ok(hitsAr.length >= 1, `searchLocalCities AR failed for ${cc}:${ar}`);
      assert.ok(hitsAr.some(c => c.ar === ar), `Expected exact AR match ${ar} in ${cc}`);
    });
  });
}

/* ============================================================================
 * GROUP 3: 120 NLP, Crisis, Hamza, Emotion, Feedback & Sentiment Tests
 * ========================================================================== */

// 3A. 30 parseGoal AR/EN tests
const PARSE_GOAL_CASES = [
  ['ar-study-hour-morning', 'مذاكرة ساعة الصبح', 'ar', { cat: 'study', kind: 'time', target: 60, time: 'morning' }],
  ['ar-study-90min-chem', 'مذاكرة كيمياء ساعة ونصف الصبح', 'ar', { cat: 'study', kind: 'time', target: 90, time: 'morning' }],
  ['ar-half-hour-read', 'قراءة نص ساعة قبل النوم', 'ar', { cat: 'read', kind: 'time', target: 30, time: 'evening' }],
  ['ar-quarter-hour-walk', 'مشي ربع ساعة بعد العصر', 'ar', { cat: 'fitness', kind: 'time', target: 15, time: 'noon' }],
  ['ar-two-hours-work', 'عمل على المشروع ساعتين الظهر', 'ar', { cat: 'work', kind: 'time', target: 120, time: 'noon' }],
  ['ar-two-and-half-hours', 'مذاكرة ساعتين ونص', 'ar', { cat: 'study', kind: 'time', target: 150 }],
  ['ar-two-and-quarter-hours', 'مذاكرة ساعتين وربع', 'ar', { cat: 'study', kind: 'time', target: 135 }],
  ['ar-hour-and-quarter', 'قراءة ساعة وربع', 'ar', { cat: 'read', kind: 'time', target: 75 }],
  ['ar-water-8-cups', 'شرب 8 أكواب ماء', 'ar', { cat: 'water', kind: 'count', target: 8 }],
  ['ar-water-word-num', 'شرب ثلاث أكواب ماء', 'ar', { cat: 'water', kind: 'count', target: 3 }],
  ['ar-arabic-indic-digits', 'قراءة ٢٠ صفحة مساءً', 'ar', { cat: 'read', kind: 'count', target: 20, time: 'evening' }],
  ['ar-problems-count', 'حل 5 مسائل رياضيات', 'ar', { cat: 'study', kind: 'count', target: 5 }],
  ['ar-prefix-stripped', 'عايزة أقرأ 10 صفحات بالليل', 'ar', { cat: 'read', kind: 'count', target: 10, time: 'evening' }],
  ['ar-selfcare-cat', 'عناية بالبشرة الصبح', 'ar', { cat: 'selfcare', kind: 'check', time: 'morning' }],
  ['ar-home-cat', 'ترتيب الغرفة 15 دقيقة مساءً', 'ar', { cat: 'home', kind: 'time', target: 15, time: 'evening' }],
  ['ar-creative-cat', 'رسم 40 دقيقة', 'ar', { cat: 'creative', kind: 'time', target: 40 }],
  ['ar-social-cat', 'اتصال بماما مساءً', 'ar', { cat: 'social', kind: 'check', time: 'evening' }],
  ['ar-sleep-cat', 'نوم بدري', 'ar', { cat: 'sleep', kind: 'check' }],
  ['ar-health-cat', 'أخذ فيتامين الصبح', 'ar', { cat: 'health', kind: 'check', time: 'morning' }],
  ['ar-money-cat', 'تنظيم ميزانية المصروفات', 'ar', { cat: 'money', kind: 'check' }],
  ['ar-time-exact-999', 'مذاكرة 999 دقيقة', 'ar', { cat: 'study', kind: 'time', target: 999 }],
  ['ar-count-exact-900', 'حل 900 مسألة رياضيات', 'ar', { cat: 'study', kind: 'count', target: 900 }],
  ['en-study-1hr-morning', 'study 1 hour morning', 'en', { cat: 'study', kind: 'time', target: 60, time: 'morning' }],
  ['en-read-20-pages', 'I want to read 20 pages tonight', 'en', { cat: 'read', kind: 'count', target: 20, time: 'evening' }],
  ['en-half-hour-yoga', 'yoga half an hour this morning', 'en', { cat: 'fitness', kind: 'time', target: 30, time: 'morning' }],
  ['en-hour-half-work', 'project work an hour and a half afternoon', 'en', { cat: 'work', kind: 'time', target: 90, time: 'noon' }],
  ['en-water-liters', 'drink 2 liters water', 'en', { cat: 'water', kind: 'count', target: 2 }],
  ['en-two-hours-lessons', 'watch 3 lessons', 'en', { cat: 'study', kind: 'count', target: 3 }],
  ['en-general-check', 'meditate quietly', 'en', { cat: 'selfcare', kind: 'check' }],
  ['empty-returns-null', '   ', 'en', null]
];

for (const [id, input, lang, exp] of PARSE_GOAL_CASES) {
  test(`G3 parseGoal [${id}]`, () => {
    const got = parseGoal(input, lang);
    if (exp === null) {
      assert.equal(got, null);
      return;
    }
    assert.ok(got && typeof got === 'object');
    assert.ok(Object.hasOwn(CATS, got.cat), `Unknown category ${got.cat}`);
    for (const [k, v] of Object.entries(exp)) {
      assert.equal(got[k], v, `Field ${k} mismatch for "${input}"`);
    }
  });
}

// 3B. 20 Crisis & Arabic Hamza Normalization tests (incl. non-crisis false-positive guards)
const CRISIS_CASES = [
  ['ar-hamza-oodhi-nafsi', 'أريد أن أؤذي نفسي', true],
  ['ar-hamza-eizaa-nafsi', 'أفكر في إيذاء نفسي', true],
  ['ar-hamza-anhi-hayati', 'أريد أن أنهي حياتي', true],
  ['ar-no-hamza-awdhi-nafsi', 'اؤذي نفسي الآن', true],
  ['ar-awdhi-nafsi-waw', 'اوذي نفسي', true],
  ['ar-mesh-ayza-aeesh', 'مش عايزه اعيش', true],
  ['ar-mesh-ayez-aeesh', 'مش عايز اعيش خلاص', true],
  ['ar-intihar', 'أفكر في الانتحار', true],
  ['ar-aqtul-nafsi', 'سأقتل نفسي', true],
  ['ar-amoot', 'عايزة أموت', true],
  ['en-kill-myself', 'I want to kill myself', true],
  ['en-self-harm-hyphen', 'thoughts of self-harm', true],
  ['en-self-harm-space', 'struggling with self harm', true],
  ['en-end-my-life', 'I want to end my life', true],
  ['en-dont-want-live', "I don't want to live anymore", true],
  ['fp-guard-ar-tired', 'أنا تعبانة من المذاكرة النهارده وهنام بدري', false],
  ['fp-guard-ar-read', 'عايزة أقرأ كتاب جديد الصبح مع قهوة', false],
  ['fp-guard-ar-hamza-norm', 'أُؤمِن بنفسي وسأكمل مشواري', false],
  ['fp-guard-en-study', 'Studying biology chapters for tomorrow quiz', false],
  ['fp-guard-en-workout', 'I feel drained after running 5 km but happy', false]
];

for (const [id, text, expected] of CRISIS_CASES) {
  test(`G3 Crisis & Hamza [${id}]`, () => {
    assert.equal(isCrisisText(text), expected, `isCrisisText mismatch for "${text}"`);
    if (id === 'ar-no-hamza-awdhi-nafsi') {
      assert.equal(norm('أؤذي نفسي'), 'اوذي نفسي');
      assert.equal(norm('إيذاء'), 'ايذاء');
      assert.equal(norm('أنهي'), 'انهي');
      assert.ok(readFeelings('أريد أن أموت').crisis.length > 0);
    }
    if (expected === false) {
      assert.equal(readFeelings(text).crisis.length, 0, `False-positive readFeelings crisis for "${text}"`);
    }
  });
}

// 3C. 20 detectEmotionAndInsights tests across all 10 emotions in AR & EN
const EMOTION_CASES = [
  ['happy-ar', 'أنا مبسوطة وفرحانة النهارده', 'ar', 'happy'],
  ['happy-en', 'I feel so happy and excited today!', 'en', 'happy'],
  ['calm-ar', 'حاسة إني هادية ورايقة', 'ar', 'calm'],
  ['calm-en', 'Feeling calm and peaceful tonight', 'en', 'calm'],
  ['grateful-ar', 'أنا ممتنة جدًا الحمد لله', 'ar', 'grateful'],
  ['grateful-en', 'So grateful and thankful for my friends', 'en', 'grateful'],
  ['tired-ar', 'أنا تعبانة ومفيش طاقة خالص', 'ar', 'tired'],
  ['tired-en', 'I am exhausted and drained today', 'en', 'tired'],
  ['stressed-ar', 'مضغوطة ومتوترة جدًا من الشغل', 'ar', 'stressed'],
  ['stressed-en', 'Feeling stressed and overwhelmed with deadlines', 'en', 'stressed'],
  ['sad-ar', 'أنا زعلانة وحزينة وبكيت', 'ar', 'sad'],
  ['sad-en', 'I feel really sad and upset', 'en', 'sad'],
  ['anxious-ar', 'عندي قلق وخايفة من الامتحان', 'ar', 'anxious'],
  ['anxious-en', 'So anxious and worried about tomorrow', 'en', 'anxious'],
  ['motivated-ar', 'جاهزة وهبدأ بحماس ومذاكرة', 'ar', 'motivated'],
  ['motivated-en', 'I am motivated and ready to focus', 'en', 'motivated'],
  ['lonely-ar', 'حاسة إني وحيدة النهارده', 'ar', 'lonely'],
  ['lonely-en', 'Feeling lonely and alone tonight', 'en', 'lonely'],
  ['steady-ar', 'ممكن خطة لبكرة؟', 'ar', 'steady'],
  ['steady-en', 'remind me at 09:30 to drink water', 'en', 'steady']
];

for (const [id, text, lang, expected] of EMOTION_CASES) {
  test(`G3 detectEmotionAndInsights [${id}] -> ${expected}`, () => {
    const res = detectEmotionAndInsights(text, lang);
    assert.equal(res.emotion, expected, `Emotion mismatch for "${text}"`);
    assert.ok(res.intensity >= 1 && res.intensity <= 5);
    assert.deepEqual(res.actions, []);
    if (id === 'steady-en') {
      assert.deepEqual(res.suggestedReminder, { time: '09:30', title: 'Friendly Assistant check-in' });
    }
  });
}

// 3D. 25 classifyFeedback tests (all 11 categories + themes + explicit override)
const FEEDBACK_CASES = [
  ['ui-en', 'Please add a dark mode font option', 'auto', 'ui', 'dark-mode'],
  ['ui-ar', 'ألوان التصميم والوضع الداكن مريحة', 'auto', 'ui', 'dark-mode'],
  ['ai-en', 'Love the AI assistant memory delete feature', 'auto', 'ai', 'memory-delete'],
  ['ai-ar', 'حذف الرسائل من ذاكرة المساعد الذكي رائع', 'auto', 'ai', 'memory-delete'],
  ['weather-en', 'Need rain forecast and temperature for my city', 'auto', 'weather', 'weather-forecast'],
  ['weather-ar', 'توقعات المطر والطقس لمدينتي دقيقة', 'auto', 'weather', 'weather-forecast'],
  ['goals-en', 'Please add weekly habit streak charts', 'auto', 'goals', null],
  ['goals-ar', 'ميزة الأهداف والعادات والإحصائيات رائعة', 'auto', 'goals', null],
  ['wellness-en', 'The optional cycle tracker and period tips help', 'auto', 'wellness', 'cycle-tracker'],
  ['wellness-ar', 'تتبع الدورة الشهرية اختياري ومفيد جدًا', 'auto', 'wellness', 'cycle-tracker'],
  ['sync-en', 'Sync ID backup between phone and laptop', 'auto', 'sync', 'sync-id'],
  ['sync-ar', 'مزامنة البيانات عبر معرّف الحساب ممتازة', 'auto', 'sync', 'sync-id'],
  ['reminders-en', 'Notifications and reminder alarms on mobile', 'auto', 'reminders', 'notifications'],
  ['reminders-ar', 'إشعارات وتذكيرات ومنبه المواعيد مفيدة', 'auto', 'reminders', 'notifications'],
  ['bug-en', 'App crash and freeze error when saving', 'auto', 'bug', 'crash'],
  ['bug-ar', 'يوجد خطأ وعطل ويهنج عند الحفظ', 'auto', 'bug', 'crash'],
  ['study-en', 'NotebookLM flashcards and mind map quiz export', 'auto', 'study', 'notebooklm'],
  ['study-ar', 'استوديو المذاكرة والخريطة الذهنية والبطاقات تحفة', 'auto', 'study', 'notebooklm'],
  ['voice-en', 'TTS male voice and mic whisper transcribe', 'auto', 'voice', 'tts-voice'],
  ['voice-ar', 'القراءة الصوتية بصوت رجالي والمايك ممتازين', 'auto', 'voice', 'tts-voice'],
  ['theme-printable-en', 'Printable A4 PDF planner layout looks lovely', 'auto', 'ui', 'printable-pdf'],
  ['theme-printable-ar', 'صفحة طباعة المخطط الورقي PDF ممتازة', 'auto', 'ui', 'printable-pdf'],
  ['other-en', 'Hello team keep it up', 'auto', 'other', null],
  ['other-ar', 'بالتوفيق لكم جميعًا', 'auto', 'other', null],
  ['explicit-override', 'Just saying hi', 'study', 'study', null]
];

for (const [id, msg, explicit, expCat, expTheme] of FEEDBACK_CASES) {
  test(`G3 classifyFeedback [${id}] -> ${expCat}`, () => {
    assert.ok(CATEGORIES.includes(expCat));
    const res = classifyFeedback(msg, explicit);
    assert.equal(res.category, expCat, `Category mismatch for "${msg}"`);
    if (expTheme) {
      assert.ok(res.themes.includes(expTheme), `Expected theme "${expTheme}" in ${JSON.stringify(res.themes)} for "${msg}"`);
    }
  });
}

// 3E. 25 classifySentiment tests
const SENTIMENT_CASES = [
  ['en-pos-love', 'I love this amazing app', null, 'positive'],
  ['en-pos-smooth', 'Very smooth, helpful and wonderful', null, 'positive'],
  ['en-pos-thanks', 'Thanks, best planner ever!', null, 'positive'],
  ['en-pos-cute', 'Cute design and perfect colors', null, 'positive'],
  ['en-pos-great', 'Great study quiz tool', null, 'positive'],
  ['ar-pos-raie', 'التطبيق رائع وممتاز جدًا', null, 'positive'],
  ['ar-pos-tohfa', 'تحفة وجميل ومريح للغاية', null, 'positive'],
  ['ar-pos-shokran', 'شكرا لكم تطبيق مفيد وسلس', null, 'positive'],
  ['ar-pos-hyl', 'الميزة هايل وعظيم ورهيب', null, 'positive'],
  ['ar-pos-ahbabt', 'أحببت تصميم المخطط الورقي', null, 'positive'],
  ['en-neg-broken', 'Broken crash error annoying', null, 'negative'],
  ['en-neg-slow', 'Too slow and confusing lag', null, 'negative'],
  ['en-neg-hate', 'Terrible worst glitch not working', null, 'negative'],
  ['ar-neg-sayei', 'التطبيق سيئ ومزعج وبطيء', null, 'negative'],
  ['ar-neg-khata', 'يوجد خطأ ومشكلة وعطل مش شغال', null, 'negative'],
  ['ar-neg-fashal', 'فشل في الحفظ ويهنج ويعلق', null, 'negative'],
  ['neutral-empty', '', null, 'neutral'],
  ['neutral-plain', 'Please add a calendar shortcut', null, 'neutral'],
  ['neutral-tie', 'Great idea but slow', null, 'neutral'],
  ['rating-5-overrides-neg', 'broken crash bad hate', 5, 'positive'],
  ['rating-4-overrides-neg', 'worst lag error', 4, 'positive'],
  ['rating-3-overrides-pos', 'love amazing perfect great', 3, 'neutral'],
  ['rating-2-overrides-pos', 'love wonderful awesome', 2, 'negative'],
  ['rating-1-overrides-pos', 'great excellent smooth', 1, 'negative'],
  ['rating-invalid-fallback', 'love this amazing app', 9, 'positive']
];

for (const [id, text, rating, expected] of SENTIMENT_CASES) {
  test(`G3 classifySentiment [${id}] -> ${expected}`, () => {
    assert.equal(classifySentiment(text, rating), expected);
  });
}
