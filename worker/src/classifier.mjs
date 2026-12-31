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
  'love', 'great', 'amazing', 'awesome', 'wonderful', 'helpful', 'good', 'nice', 'best', 'perfect', 'thank', 'thanks', 'brilliant', 'fantastic', 'excellent', 'smooth', 'cute',
  'رائع', 'ممتاز', 'جميل', 'حلو', 'مفيد', 'شكرا', 'أحببت', 'احببت', 'روعة', 'روعه', 'تحفة', 'تحفه', 'هايل', 'عظيم', 'مذهل', 'رهيب', 'مريح', 'سلس'
];

const NEGATIVE_SENTIMENT_TERMS = [
  'bad', 'hate', 'terrible', 'worst', 'broken', 'bug', 'error', 'crash', 'slow', 'lag', 'annoying', 'confusing', 'useless', 'fail', 'issue', 'problem', 'glitch', 'freeze', 'not working',
  'سيئ', 'سيء', 'وحش', 'مشكلة', 'مشكله', 'خطأ', 'خطا', 'عطل', 'تعطل', 'بطيء', 'يهنج', 'يعلق', 'صعب', 'مزعج', 'فشل', 'مش شغال', 'لا يعمل', 'بايظ'
];

export function classifySentiment(text = '', rating = null) {
  const numRating = rating == null || rating === '' ? NaN : Number(rating);
  if (Number.isInteger(numRating) && numRating >= 1 && numRating <= 5) {
    if (numRating >= 4) return 'positive';
    if (numRating <= 2) return 'negative';
    return 'neutral';
  }
  const norm = normalizeForMatch(text);
  if (!norm) return 'neutral';
  let pos = 0;
  let neg = 0;
  for (const w of POSITIVE_SENTIMENT_TERMS) {
    if (norm.includes(normalizeForMatch(w))) pos++;
  }
  for (const w of NEGATIVE_SENTIMENT_TERMS) {
    if (norm.includes(normalizeForMatch(w))) neg++;
  }
  if (pos > neg) return 'positive';
  if (neg > pos) return 'negative';
  return 'neutral';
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

const CRISIS_TERMS = [
  'انتحار', 'اموت', 'اقتل نفسي', 'اذي نفسي', 'اوذي نفسي', 'اذى نفسي', 'ايذاء نفسي',
  'انهي حياتي', 'مش عايزه اعيش', 'مش عايز اعيش', 'اتخلص من حياتي', 'كرهت حياتي', 'نفسي اختفي',
  'suicide', 'suicidal', 'kill myself', 'want to die', 'hurt myself', 'harm myself', 'self harm', 'self-harm', 'dont want to live', 'end my life', 'hate my life', 'want to disappear', 'no reason to live'
];

export function isCrisisText(text) {
  const norm = normalizeForMatch(text).replace(/['’`]/g, '');
  return CRISIS_TERMS.some(term => norm.includes(normalizeForMatch(term)));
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
