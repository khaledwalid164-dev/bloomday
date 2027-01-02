// Shared pure Web-Standard ESM (works identically in Cloudflare Workers AND Node.js v26+).
// Zero Node Buffer / fs dependencies!

export const CATEGORIES = [
  'ui',
  'ai',
  'study',
  'voice',
  'weather',
  'goals',
  'wellness',
  'sync',
  'reminders',
  'bug',
  'other'
];

const ARABIC_RE = /[\u0600-\u06FF]/;

const CATEGORY_KEYWORDS = {
  ui: [
    'dark mode', 'light mode', 'theme', 'color', 'colors', 'colour', 'font', 'design', 'layout', 'ui', 'ux', 'button', 'icon', 'animation', 'arabic', 'english', 'rtl', 'ltr', 'language',
    'الوان', 'ألوان', 'لون', 'تصميم', 'واجهه', 'واجهة', 'شكل', 'خط', 'مظهر', 'داكن', 'فاتح', 'ثيم', 'زر', 'ايقونه', 'لغة', 'لغه', 'عربي', 'انجليزي'
  ],
  ai: [
    'ai', 'assistant', 'chatbot', 'chat', 'bot', 'memory', 'forget', 'delete message', 'smart', 'companion', 'prompt',
    'ذكاء', 'مساعد', 'شات', 'محادثه', 'محادثة', 'ذاكره', 'ذاكرة', 'ينسى', 'احذف', 'حذف الرسائل', 'رساله', 'بوت'
  ],
  study: [
    'study', 'notebook', 'notebooklm', 'pdf', 'flashcard', 'flashcards', 'quiz', 'quizzes', 'mind map', 'mindmap', 'exam', 'lecture', 'summary', 'notes', 'homework',
    'مذاكرة', 'مذاكره', 'دراسة', 'دراسه', 'ملخص', 'تلخيص', 'بطاقات', 'اختبار', 'كويز', 'خريطة ذهنية', 'خريطه ذهنيه', 'محاضرة', 'محاضره', 'امتحان', 'نوتبوك', 'بي دي اف'
  ],
  voice: [
    'voice', 'tts', 'audio', 'speech', 'speak', 'read aloud', 'mic', 'microphone', 'transcribe', 'whisper', 'accent', 'dialect', 'male voice', 'female voice',
    'صوت', 'تسجيل', 'مايك', 'ميكروفون', 'نطق', 'قراءة صوتية', 'قراءه صوتيه', 'لهجة', 'لهجه', 'صوت رجالي', 'صوت نسائي'
  ],
  weather: [
    'weather', 'forecast', 'rain', 'sunny', 'cloud', 'temperature', 'temp', 'city', 'country', 'timezone', 'clock', 'outfit', 'umbrella', 'wind', 'humidity',
    'طقس', 'جو', 'توقعات', 'مطر', 'امطار', 'أمطار', 'شمس', 'حراره', 'حرارة', 'برد', 'مدينه', 'مدينة', 'دوله', 'دولة', 'ساعه', 'توقيت', 'ملابس', 'مظله'
  ],
  goals: [
    'goal', 'goals', 'habit', 'habits', 'task', 'tasks', 'streak', 'timer', 'routine', 'ritual', 'repeat', 'badge', 'xp', 'stats', 'chart', 'calendar', 'progress',
    'هدف', 'اهداف', 'أهداف', 'عاده', 'عادة', 'عادات', 'مهمه', 'مهام', 'سلسله', 'مؤقت', 'روتين', 'طقس الصباح', 'تكرار', 'وسام', 'اوسمة', 'احصائيات', 'إحصائيات', 'تقويم'
  ],
  wellness: [
    'cycle', 'period', 'menstrual', 'mood', 'energy', 'breathe', 'breathing', 'calm', 'stress', 'self-care', 'selfcare', 'wellness', 'sleep', 'gratitude', 'journal', 'water',
    'دوره', 'دورة', 'الدوره', 'الدورة', 'شهريه', 'شهرية', 'مزاج', 'طاقه', 'طاقة', 'تنفس', 'هدوء', 'توتر', 'ضغط', 'عنايه', 'عناية', 'نوم', 'امتنان', 'ماء'
  ],
  sync: [
    'sync', 'sync id', 'backup', 'restore', 'cloud', 'device', 'devices', 'phone', 'laptop', 'save', 'lost data', 'account', 'login', 'export', 'import',
    'مزامنه', 'مزامنة', 'معرف', 'معرّف', 'نسخه', 'نسخة', 'احتياطيه', 'استرجاع', 'سحابه', 'جهاز', 'اجهزه', 'أجهزة', 'موبايل', 'هاتف', 'حساب', 'ضياع', 'حفظ'
  ],
  reminders: [
    'reminder', 'reminders', 'notification', 'notifications', 'alarm', 'alert', 'schedule', 'ics', 'push', 'nudge',
    'تذكير', 'تذكيرات', 'اشعار', 'إشعار', 'اشعارات', 'إشعارات', 'منبه', 'تنبيه', 'تنبيهات', 'موعد'
  ],
  bug: [
    'bug', 'error', 'crash', 'broken', 'freeze', 'slow', 'lag', 'issue', 'problem', 'glitch', 'not working', 'fix', 'fail', 'blank',
    'خطا', 'خطأ', 'عطل', 'تعطل', 'مشكل', 'مشكله', 'مشكلة', 'لا يعمل', 'مش شغال', 'بطيء', 'يهنج', 'يعلق', 'تالف', 'اصلاح', 'إصلاح', 'باج'
  ]
};

const THEME_RULES = [
  ['dark-mode', ['dark mode', 'dark theme', 'night mode', 'وضع داكن', 'الوضع الداكن', 'داكن', 'مظلم']],
  ['arabic', ['arabic', 'rtl', 'عربي', 'العربية', 'عربيه']],
  ['english', ['english', 'ltr', 'انجليزي', 'إنجليزي', 'انجليزيه']],
  ['cycle-tracker', ['cycle', 'period', 'menstrual', 'دورة', 'دوره', 'شهريه', 'شهرية']],
  ['weather-forecast', ['weather', 'forecast', 'rain', 'طقس', 'جو', 'مطر', 'توقعات']],
  ['memory-delete', ['forget', 'memory', 'delete message', 'ذاكرة', 'ذاكره', 'حذف', 'ينسى']],
  ['notifications', ['notification', 'reminder', 'alarm', 'إشعار', 'اشعار', 'تذكير', 'منبه']],
  ['sync-id', ['sync', 'backup', 'device', 'مزامنة', 'مزامنه', 'نسخة', 'جهاز', 'معرّف', 'معرف']],
  ['performance', ['slow', 'lag', 'size', 'heavy', 'بطيء', 'ثقيل', 'حجم', 'سرعة', 'أداء']],
  ['voice', ['voice', 'audio', 'mic', 'صوت', 'تسجيل', 'مايك']],
  ['study', ['study', 'exam', 'lecture', 'مذاكرة', 'مذاكره', 'دراسة', 'دراسه', 'امتحان', 'محاضرة', 'محاضره']],
  ['notebooklm', ['notebooklm', 'notebook lm', 'flashcard', 'mind map', 'mindmap', 'quiz', 'audio overview', 'نوتبوك', 'بطاقات', 'خريطة ذهنية', 'خريطه ذهنيه', 'ملخص صوتي']],
  ['tts-voice', ['tts', 'read aloud', 'text to speech', 'male voice', 'female voice', 'speaker', 'نطق', 'قراءة صوتية', 'قراءه صوتيه', 'صوت بلوم', 'صوت كريم', 'صوت رجالي', 'صوت نسائي']],
  ['printable-pdf', ['printable', 'a4', 'print', 'pdf planner', 'pdf', 'طباعة', 'طباعه', 'مخطط ورقي', 'صفحة طباعة', 'صفحه طباعه', 'ورقي', 'بي دي اف']],
  ['design', ['design', 'color', 'font', 'theme', 'تصميم', 'ألوان', 'الوان', 'خط', 'شكل']],
  ['crash', ['crash', 'error', 'bug', 'freeze', 'تعطل', 'خطأ', 'خطا', 'عطل', 'يهنج']]
];

const POSITIVE_SENTIMENT_TERMS = [
  'love', 'great', 'amazing', 'awesome', 'wonderful', 'helpful', 'good', 'nice', 'best', 'perfect', 'thank', 'thanks', 'brilliant', 'fantastic', 'excellent', 'smooth', 'cute', 'happy', 'glad', 'calm',
  'رائع', 'ممتاز', 'جميل', 'حلو', 'مفيد', 'شكرا', 'أحببت', 'احببت', 'روعة', 'روعه', 'تحفة', 'تحفه', 'هايل', 'عظيم', 'مذهل', 'رهيب', 'مريح', 'سلس', 'سعيد', 'سعيدة', 'سعيده', 'مبسوط', 'مبسوطة', 'مبسوطه', 'فرحان', 'فرحانة', 'فرحانه'
];

const NEGATIVE_SENTIMENT_TERMS = [
  'bad', 'hate', 'terrible', 'worst', 'broken', 'bug', 'error', 'crash', 'slow', 'lag', 'annoying', 'confusing', 'useless', 'fail', 'issue', 'problem', 'glitch', 'freeze', 'sad', 'angry', 'awful', 'horrible', 'disappointed', 'gross', 'disgusting',
  'سيئ', 'سيء', 'وحش', 'وحشة', 'وحشه', 'مشكلة', 'مشكله', 'خطأ', 'خطا', 'عطل', 'تعطل', 'بطيء', 'يهنج', 'يعلق', 'صعب', 'مزعج', 'فشل', 'بايظ', 'قرف', 'مقرف', 'زفت', 'حزين', 'حزينة', 'حزينه', 'زعلان', 'زعلانة', 'زعلانه'
];

const SENTIMENT_NEGATION_WORDS = new Set([
  'not', 'no', 'never', 'hardly', 'dont', 'didnt', 'doesnt', 'isnt', 'arent', 'wasnt', 'werent', 'wont', 'cant', 'neither', 'nor', 'without',
  'مش', 'مو', 'ليس', 'ليست', 'ما', 'غير', 'مفيش', 'لا'
]);

const SARCASTIC_NEG_PHRASES = [
  'يا سلام علي القرف', 'يا سلام علي الزفت', 'حاجه زي الزفت', 'زي الزفت', 'ايه القرف ده', 'مش شغال', 'لا يعمل', 'not working'
];

const POSITIVE_SENTIMENT_SET = new Set(POSITIVE_SENTIMENT_TERMS.map(w => normalizeForMatch(w)));
const NEGATIVE_SENTIMENT_SET = new Set(NEGATIVE_SENTIMENT_TERMS.map(w => normalizeForMatch(w)));

function matchArabicSentimentToken(tok, termSet) {
  if (termSet.has(tok)) return true;
  if (/^[\u0621-\u064a]+$/.test(tok)) {
    if (tok.startsWith('ال') && tok.length >= 5 && termSet.has(tok.slice(2))) return true;
    if ((tok.startsWith('و') || tok.startsWith('ف')) && tok.length >= 4) {
      const rest = tok.slice(1);
      if (termSet.has(rest)) return true;
      if (rest.startsWith('ال') && rest.length >= 5 && termSet.has(rest.slice(2))) return true;
    }
  }
  return false;
}

export function classifySentiment(text = '', rating = null) {
  const numRating = rating == null || rating === '' ? NaN : Number(rating);
  if (Number.isInteger(numRating) && numRating >= 1 && numRating <= 5) {
    if (numRating >= 4) return 'positive';
    if (numRating <= 2) return 'negative';
    return 'neutral';
  }
  let norm = normalizeForMatch(text).replace(/['’`]/g, '');
  if (!norm) return 'neutral';
  let pos = 0;
  let neg = 0;

  // Multi-word negative and sarcastic Egyptian phrases first so negation/praise words don't invert them.
  for (const phrase of SARCASTIC_NEG_PHRASES) {
    const np = normalizeForMatch(phrase);
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(np)}(?![\\p{L}\\p{N}])`, 'gu');
    if (re.test(norm)) {
      neg += np.startsWith('يا سلام') || np.includes('زفت') ? 2 : 1;
      norm = norm.replace(re, ' ');
    }
  }

  // Split into clauses so negation only applies within 2 words inside the same clause.
  const clauses = norm.split(/[.!?,;؟،؛\n]+|\s+(?:but|however|though|لكن|بس|ولكن)\s+/u);
  for (const clause of clauses) {
    const tokens = clause.match(/[\p{L}\p{N}]+/gu) || [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const isPos = matchArabicSentimentToken(tok, POSITIVE_SENTIMENT_SET);
      const isNeg = matchArabicSentimentToken(tok, NEGATIVE_SENTIMENT_SET);
      if (!isPos && !isNeg) continue;
      let negated = false;
      for (let j = Math.max(0, i - 2); j < i; j++) {
        if (SENTIMENT_NEGATION_WORDS.has(tokens[j])) {
          negated = true;
          break;
        }
      }
      if (isPos) {
        if (negated) neg++;
        else pos++;
      }
      if (isNeg) {
        if (negated) pos++;
        else neg++;
      }
    }
  }

  if (pos > neg) return 'positive';
  if (neg > pos) return 'negative';
  return 'neutral';
}

function escapeRegExp(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeForMatch(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

export function classifyFeedback(text, explicitCategory = 'auto') {
  const norm = normalizeForMatch(text);
  const themes = [];
  for (const [theme, words] of THEME_RULES) {
    if (words.some(w => norm.includes(normalizeForMatch(w)))) themes.push(theme);
  }

  const exp = String(explicitCategory || '').trim().toLowerCase();
  if (exp && exp !== 'auto' && exp !== 'other' && CATEGORIES.includes(exp)) {
    return { category: exp, themes: [...new Set(themes)] };
  }

  let bestCat = 'other';
  let bestScore = 0;
  for (const cat of CATEGORIES) {
    if (cat === 'other') continue;
    const keys = CATEGORY_KEYWORDS[cat] || [];
    let score = 0;
    for (const kw of keys) {
      const nkw = normalizeForMatch(kw);
      if (nkw && norm.includes(nkw)) score += nkw.length >= 4 ? 2 : 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCat = cat;
    }
  }
  return { category: bestCat, themes: [...new Set(themes)] };
}

export function summarizeFeedbackRows(rows = []) {
  const list = Array.isArray(rows) ? rows : [];
  const total = list.length;
  const catCounts = {};
  const themeCounts = {};
  const recent = [];

  for (const row of list) {
    const category = CATEGORIES.includes(row.category) ? row.category : 'other';
    catCounts[category] = (catCounts[category] || 0) + 1;

    let themes = [];
    if (Array.isArray(row.themes)) {
      themes = row.themes;
    } else if (typeof row.themes_json === 'string') {
      try {
        const parsed = JSON.parse(row.themes_json);
        if (Array.isArray(parsed)) themes = parsed;
      } catch { themes = []; }
    }
    for (const th of themes) {
      if (th && !/^(rating|surface|sentiment):/i.test(String(th))) {
        themeCounts[th] = (themeCounts[th] || 0) + 1;
      }
    }

    recent.push({
      id: row.id || '',
      category,
      lang: row.lang || 'ar',
      themes,
      message: String(row.message || ''),
      createdAt: Number(row.created_at ?? row.createdAt ?? 0)
    });
  }

  recent.sort((a, b) => b.createdAt - a.createdAt);

  const categories = Object.entries(catCounts)
    .map(([category, count]) => ({
      category,
      count,
      pct: total > 0 ? Math.round((count / total) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const topThemes = Object.entries(themeCounts)
    .map(([theme, count]) => ({ theme, count }))
    .sort((a, b) => b.count - a.count || a.theme.localeCompare(b.theme))
    .slice(0, 10);

  return { total, categories, topThemes, recent: recent.slice(0, 50) };
}

export function isValidSyncIdFormat(id) {
  return /^BD-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(String(id || '').trim());
}

export async function hashSyncId(syncId) {
  const normalized = String(syncId || '').trim().toUpperCase().replace(/\s+/g, '');
  const bytes = new TextEncoder().encode(normalized);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

const CRISIS_HARMLESS_IDIOMS = [
  'اموت من الضحك', 'بموت من الضحك', 'بموت ضحك', 'اموت ضحك', 'باموت من الضحك', 'باموت ضحك',
  'مت من الضحك', 'هتقتلني من الضحك', 'يقتل من الضحك',
  'dead tired', 'killing it', 'killing time', 'dying to see', 'dying to try', 'dying to know',
  'dying of laughter', 'die laughing', 'dying laughing', 'died laughing', 'laugh to death',
  'laughing to death', 'my phone battery died', 'battery died', 'phone died', 'drop dead gorgeous',
  'killed the bug', 'going to kill me', 'gonna kill me', 'is killing me'
];

const CRISIS_EXPLICIT_NEGATIONS = [
  'not suicidal', 'never suicidal', 'not feeling suicidal', 'no suicidal thoughts', 'no longer suicidal',
  'not going to kill myself', 'never kill myself', 'wont kill myself', 'will not kill myself', 'would never kill myself',
  'dont want to die', 'do not want to die', 'never want to die', 'not wanting to die', 'no longer want to die',
  'dont want to hurt myself', 'do not want to hurt myself', 'never hurt myself', 'wont hurt myself', 'will not hurt myself', 'would never hurt myself', 'not hurting myself',
  'dont want to harm myself', 'do not want to harm myself', 'never harm myself', 'wont harm myself', 'will not harm myself', 'not harming myself',
  'dont want to end my life', 'do not want to end my life', 'not going to end my life', 'no self harm', 'not self harming',
  'مش هاذي نفسي', 'مش هاوذي نفسي', 'مش حاذي نفسي', 'مش عايزه اذي نفسي', 'مش عايز اذي نفسي', 'مش عايزه اوذي نفسي', 'مش عايز اوذي نفسي',
  'مش عايزه اموت', 'مش عايز اموت', 'مش عايزه انتحر', 'مش عايز انتحر', 'مش هنتحر', 'مش هقتل نفسي', 'مش هنهي حياتي',
  'مش بفكر في الانتحار', 'مش بافكر في الانتحار', 'مش ناويه اذي نفسي', 'مش ناوي اذي نفسي',
  'لست افكر في الانتحار', 'لا افكر في الانتحار', 'لا اريد ان اموت', 'لا اريد الموت', 'لا اريد الانتحار',
  'لا اريد ان اذي نفسي', 'لا اريد ان اوذي نفسي', 'لن اذي نفسي', 'لن اوذي نفسي', 'لن انتحر', 'لن اقتل نفسي', 'لن انهي حياتي',
  'عمري ما هاذي نفسي', 'عمري ما هاوذي نفسي', 'ما بدي اموت', 'ما اريد اموت'
];

const CRISIS_TERMS = [
  'انتحار', 'انتحر', 'الانتحار', 'اموت', 'هقتل نفسي', 'اقتل نفسي', 'ساقتل نفسي', 'سأقتل نفسي', 'سانهي حياتي', 'سأنهي حياتي', 'ساوذي نفسي', 'سأؤذي نفسي', 'ساذي نفسي', 'سأنتحر', 'سانتحر',
  'هاذي نفسي', 'هاوذي نفسي', 'حاذي نفسي', 'اذي نفسي', 'اوذي نفسي', 'اذى نفسي', 'ايذاء نفسي',
  'انهي حياتي', 'هنهي حياتي', 'عايزه اخلص من حياتي', 'عايز اخلص من حياتي', 'اخلص من حياتي', 'اتخلص من حياتي', 'اخلص من نفسي',
  'مش قادره اكمل حياتي', 'مش قادر اكمل حياتي', 'مش قادره اكمل', 'مش قادر اكمل',
  'نفسي انام وماصحاش', 'نفسي انام وما اصحاش', 'انام وما اصحاش', 'انام ولا استيقظ',
  'محدش محتاجني في الدنيا', 'محدش محتاجني', 'احسن للكل لو مت', 'احسن للكل لو اختفيت', 'احسن للكل لو رحت',
  'مش عايزه اعيش', 'مش عايز اعيش', 'كرهت حياتي', 'تعبت من الحياه', 'تعبت من الدنيا', 'نفسي اختفي', 'نفسي اموت', 'اريد الموت', 'عايزه اموت', 'عايز اموت', 'بدي اموت', 'مش شايفه سبب للحياه',
  'suicide', 'suicidal', 'kill myself', 'want to die', 'hurt myself', 'harm myself', 'self harm', 'self-harm',
  'dont want to live', 'do not want to live', 'end my life', 'end it all', 'take my own life',
  'hate my life', 'want to disappear', 'no reason to live', 'better off dead', 'better off without me',
  'wish i was dead', 'wish i were dead', 'sleep and never wake up', 'never wake up', 'nobody needs me',
  'cant go on living', 'cant keep living', 'tired of living', 'done with life', 'cut myself', 'cutting myself', 'overdose'
];

const CRISIS_IDIOM_RES = CRISIS_HARMLESS_IDIOMS.map(p => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(normalizeForMatch(p))}(?![\\p{L}\\p{N}])`, 'gu'));
const CRISIS_NEG_RES = CRISIS_EXPLICIT_NEGATIONS.map(p => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(normalizeForMatch(p))}(?![\\p{L}\\p{N}])`, 'gu'));
const CRISIS_TERM_RES = CRISIS_TERMS.map(p => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(normalizeForMatch(p))}(?![\\p{L}\\p{N}])`, 'u'));

export function isCrisisText(text) {
  let norm = normalizeForMatch(text).replace(/['’`]/g, '');
  if (!norm) return false;
  for (const re of CRISIS_IDIOM_RES) norm = norm.replace(re, ' ');
  for (const re of CRISIS_NEG_RES) norm = norm.replace(re, ' ');
  norm = norm.replace(/\s+/g, ' ').trim();
  if (!norm) return false;
  return CRISIS_TERM_RES.some(re => re.test(norm));
}

export function buildLocalAiFallback(context = {}, prompt = '', lang = '') {
  const useLang = (lang || context?.lang || (ARABIC_RE.test(prompt) ? 'ar' : 'en')) === 'en' ? 'en' : 'ar';
  const isAr = useLang === 'ar';
  const rawPrompt = String(prompt || '');

  if (isCrisisText(rawPrompt)) {
    return isAr
      ? 'سلامتكِ أهم من أي قائمة أهداف. من فضلكِ تحدّثي الآن مع شخص تثقين به أو مختص أو اتصلي بخط مساعدة/طوارئ في بلدكِ. لستِ وحدكِ وطلب المساعدة قوة.'
      : 'Your safety matters more than any goal list. Please reach out right now to someone you trust, a professional, or your local emergency/support helpline. You are not alone.';
  }

  const nm = context?.name ? (isAr ? ` يا ${context.name}` : `, ${context.name}`) : '';
  const city = context?.location?.city ? (isAr ? ` في ${context.location.city}` : ` in ${context.location.city}`) : '';
  const phase = String(context?.phase || '').toLowerCase();
  const aiTone = ['gentle', 'concise', 'coach'].includes(String(context?.aiTone || '').toLowerCase())
    ? String(context.aiTone).toLowerCase()
    : 'gentle';
  const greetAr = phase === 'morning' ? `صباح الخير${nm}` : phase === 'evening' || phase === 'night' ? `مساء الخير${nm}` : `أهلًا${nm}`;
  const greetEn = phase === 'morning' ? `Good morning${nm}` : phase === 'evening' ? `Good evening${nm}` : phase === 'night' ? `Hi tonight${nm}` : `Hi${nm}`;
  const lines = [];

  const isLowMood = /تعب|مرهق|مضغوط|ضغط|قلق|خايف|حزين|زعلان|مخنوق|وحيد|مكتئب|بكيت|tired|exhausted|stressed|overwhelmed|anxious|worried|sad|down|lonely|drained|low energy/i.test(rawPrompt);
  const isFood = /أكل|اكل|طبخ|وصف|غداء|عشاء|فطار|إفطار|جوع|تحلي|حلويات|دايت|نظام غذائي|سعرات|food|cook|recipe|meal|dinner|lunch|breakfast|dessert|diet|hungry/i.test(rawPrompt);
  const isPlan = /جدول|رتب|مذاكر|دراس|امتحان|تنظيم|مواعيد|أهداف|خطة|schedule|plan|study|exam|organize|agenda|todo/i.test(rawPrompt);
  const isHabit = /عاد[ةه]|عادات|روتين|التزام|استمرار|habit|routine|streak|consistency/i.test(rawPrompt);

  if (isLowMood) {
    lines.push(isAr
      ? `${greetAr} ♡ مسموح لكِ تهدئي وتأخذي نفسًا؛ مشاعركِ مفهومة تمامًا وليست تقصيرًا أبدًا. جرّبي دقيقتين فقط من تنفس 4-4-6 أو راحة 5-4-3-2-1 من [العناية والهدوء](bloom://calm) وخفّفي قائمة اليوم.`
      : `${greetEn} ♡ It is completely okay to slow down — your feelings make sense and rest counts as real progress. Try just 2 minutes of 4-4-6 breathing or 5-4-3-2-1 Rest in [Self-Care & Calm](bloom://calm).`);
  } else if (context?.weather && typeof context.weather.temp === 'number') {
    const tVal = Math.round(context.weather.temp);
    const rainSoon = Array.isArray(context.weather.daily)
      && context.weather.daily.slice(0, 3).some(d => Number(d.rainProb || 0) >= 50);
    if (tVal >= 30) {
      lines.push(isAr
        ? `${greetAr} ♡ الطقس${city} حار الآن (${tVal}°)، فاشربي ماءً كافيًا وابدئي بأخف خطوة في مكان مريح.`
        : `${greetEn} ♡ It's warm${city} right now (${tVal}°), so hydrate well and start with a light indoor step.`);
    } else if (tVal <= 13) {
      lines.push(isAr
        ? `${greetAr} ♡ الجو${city} بارد الآن (${tVal}°)، ارتدي شيئًا دافئًا واصنعي مشروبًا مريحًا.`
        : `${greetEn} ♡ It's chilly${city} (${tVal}°), so layer warmly and enjoy a cozy drink.`);
    } else {
      lines.push(isAr
        ? `${greetAr} ♡ الطقس${city} لطيف الآن (${tVal}°)${rainSoon ? ' مع احتمال مطر خلال الأيام القادمة' : ''}.`
        : `${greetEn} ♡ Weather${city} looks lovely (${tVal}°)${rainSoon ? ' with possible rain over the next few days' : ''}.`);
    }
  } else {
    lines.push(isAr ? `${greetAr} ♡ أنا معكِ خطوة بخطوة.` : `${greetEn} ♡ I'm right here with you step by step.`);
  }

  // Intent-aware actionable guidance
  const openTitles = Array.isArray(context?.goals?.openTitles) ? context.goals.openTitles : [];
  const total = Number(context?.goals?.total || 0);
  const done = Number(context?.goals?.done || 0);
  const apptsToday = Array.isArray(context?.appointments?.today) ? context.appointments.today : [];
  const habits = Array.isArray(context?.habits) ? context.habits : [];
  const studyTop = Array.isArray(context?.studySummary) ? context.studySummary[0] : null;

  if (isFood && aiTone !== 'concise') {
    lines.push(isAr
      ? 'تقدري تختاري وجبة مشبعة ومناسبة لكِ مع حساب السعرات لكل مكوّن من [استوديو المطبخ](bloom://kitchen) — ولو حابة نظامًا متوازنًا، منشئ النظام الغذائي الشخصي جاهز لكِ.'
      : 'You can pick a hearty, balanced meal with per-ingredient nutrition in [Kitchen Studio](bloom://kitchen), or build a personalized meal plan safely there.');
  } else if (isPlan) {
    if (studyTop?.title) {
      lines.push(isAr
        ? `للمذاكرة، ابدئي بـ 20 دقيقة مركزة على «${studyTop.title}» من [استوديو المذاكرة](bloom://study) ثم استراحة قصيرة 5 دقائق.`
        : `For studying, start with 20 calm focused minutes on “${studyTop.title}” in [Study Studio](bloom://study), then take a 5-minute break.`);
    } else if (apptsToday.length) {
      lines.push(isAr
        ? `لديكِ اليوم موعد «${apptsToday[0].title}» الساعة ${apptsToday[0].startTime || '—'}، فرتّبي خطوة واحدة بسيطة قبله فقط.`
        : `You have “${apptsToday[0].title}” at ${apptsToday[0].startTime || '—'} today — just anchor one small step around it.`);
    }
  }

  if (openTitles.length) {
    const nudgeAr = aiTone === 'coach'
      ? `الخطوة العملية الآن: افتحي «${openTitles[0]}» لمدة 5 دقائق فقط لتكسري حاجز البداية (${done}/${total} منجز).`
      : `متبقٍ لكِ اليوم ${total - done} هدف — ابدئي بـ 5 دقائق هادئة فقط في «${openTitles[0]}».`;
    const nudgeEn = aiTone === 'coach'
      ? `Next concrete step: give “${openTitles[0]}” 5 focused minutes to build momentum (${done}/${total} done).`
      : `You have ${total - done} open goal(s) left — try just 5 gentle minutes on “${openTitles[0]}”.`;
    lines.push(isAr ? nudgeAr : nudgeEn);
  } else if (total > 0 && done >= total) {
    lines.push(isAr
      ? `أنجزتِ كل أهداف اليوم (${done}/${total})! استمتعي براحة بدون أي شعور بالذنب.`
      : `You finished every goal today (${done}/${total})! Enjoy guilt-free rest.`);
  } else if (total > 0 && done < total) {
    lines.push(isAr
      ? `متبقٍ لكِ ${total - done} هدف اليوم (${done}/${total}) — اختاري خطوة صغيرة واحدة وابدئي بها.`
      : `You have ${total - done} goal(s) left today (${done}/${total}) — pick one tiny step to start.`);
  }

  if (isHabit && habits.length && aiTone !== 'concise') {
    const hTitle = typeof habits[0] === 'string' ? habits[0] : habits[0]?.title;
    if (hTitle) {
      lines.push(isAr
        ? `لديكِ بالفعل عادة نشطة مثل «${hTitle}» — الاستمرار البسيط يومًا بعد يوم أهم من الكمال.`
        : `You already have an active habit like “${hTitle}” — gentle daily consistency beats perfection.`);
    }
  }

  const memories = Array.isArray(context?.memories) ? context.memories : [];
  if (memories.length && aiTone !== 'concise') {
    const lastMem = typeof memories[memories.length - 1] === 'string'
      ? memories[memories.length - 1]
      : (memories[memories.length - 1]?.text || '');
    if (lastMem) {
      lines.push(isAr ? `أتذكّر تفضيلكِ: «${lastMem}».` : `Keeping your preference in mind: “${lastMem}”.`);
    }
  }

  // Only included if the caller explicitly enabled cycle tracking & sent context.cycle (never invented!)
  if (context?.cycle && context.cycle.tip) {
    lines.push(context.cycle.tip);
  }

  // Include up to 2 validated bloom:// links from context.appMatches (avoiding duplicates already added)
  const matches = Array.isArray(context?.appMatches) ? context.appMatches.slice(0, 2) : [];
  const joinedSoFar = lines.join('\n');
  const linkBits = matches
    .filter(m => m && typeof m.route === 'string' && /^bloom:\/\/[a-z]+(?:\/[A-Za-z0-9_-]{1,40})?$/.test(m.route) && !joinedSoFar.includes(m.route))
    .map(m => `[${String(m.title || m.route).slice(0, 60)}](${m.route})`);
  if (linkBits.length) {
    lines.push(isAr ? `قد يساعدكِ هنا: ${linkBits.join(' · ')}` : `Helpful quick jumps: ${linkBits.join(' · ')}`);
  }

  return lines.join('\n\n');
}
