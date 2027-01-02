// @ts-check
/**
 * BloomDay v12.0 — 84 Distinct Bilingual Badges across 10 Categories & 4 Difficulty Tiers.
 * Pure ESM, zero side effects, browser & Node.js safe.
 * All icon IDs verified against public/index.html SVG sprite sheet.
 */

export const BADGE_CATEGORIES = [
  { id: 'habits', en: 'Habits', ar: 'العادات' },
  { id: 'streaks', en: 'Streaks', ar: 'الاستمرارية' },
  { id: 'wellness', en: 'Self-Care', ar: 'العناية' },
  { id: 'mind', en: 'Mindfulness', ar: 'الهدوء' },
  { id: 'study', en: 'Study', ar: 'الدراسة' },
  { id: 'home', en: 'Home & Life', ar: 'البيت والحياة' },
  { id: 'play', en: 'Play & Create', ar: 'اللعب والإبداع' },
  { id: 'kitchen', en: 'Kitchen', ar: 'المطبخ' },
  { id: 'travel', en: 'Travel', ar: 'السفر' },
  { id: 'savings', en: 'Milestones', ar: 'المحطات' }
];

export const BADGE_TIERS = {
  bronze: { id: 'bronze', ar: 'برونزي', en: 'Bronze', color: '#A97142', bg: 'rgba(169,113,66,.14)', rank: 1 },
  silver: { id: 'silver', ar: 'فضي', en: 'Silver', color: '#5F6C82', bg: 'rgba(122,134,154,.16)', rank: 2 },
  gold: { id: 'gold', ar: 'ذهبي', en: 'Gold', color: '#A87410', bg: 'rgba(197,139,27,.18)', rank: 3 },
  diamond: { id: 'diamond', ar: 'ماسي', en: 'Diamond', color: '#5B4BC4', bg: 'rgba(106,90,205,.16)', rank: 4 }
};

/**
 * @typedef {{
 *   id: string,
 *   category: string,
 *   tier: 'bronze'|'silver'|'gold'|'diamond',
 *   metric: string,
 *   target: number,
 *   ar: string,
 *   en: string,
 *   desc: { ar: string, en: string },
 *   ic: string,
 *   c: string
 * }} BadgeDefV12
 */

/** @type {BadgeDefV12[]} */
export const BADGES_V12 = [
  // 1. Habits & Completion (12)
  { id: 'first', category: 'habits', tier: 'bronze', metric: 'done', target: 1, ar: 'أول خطوة', en: 'First step', desc: { ar: 'أنجزتِ أول هدف لكِ', en: 'Complete your first goal' }, ic: 'i-sprout', c: '#5E7A3C' },
  { id: 'd10', category: 'habits', tier: 'bronze', metric: 'done', target: 10, ar: 'عشرة إنجازات', en: 'Ten done', desc: { ar: 'أنجزتِ 10 أهداف', en: 'Complete 10 goals' }, ic: 'i-flower', c: '#B8506C' },
  { id: 'full1', category: 'habits', tier: 'bronze', metric: 'full', target: 1, ar: 'يوم كامل', en: 'A full day', desc: { ar: 'أنهيتِ كل أهداف يوم واحد', en: 'Finish every goal in a day' }, ic: 'i-sun', c: '#9A6B2A' },
  { id: 'd50', category: 'habits', tier: 'silver', metric: 'done', target: 50, ar: 'خمسون إنجازًا', en: 'Fifty done', desc: { ar: 'أنجزتِ 50 هدفًا', en: 'Complete 50 goals' }, ic: 'i-tulip', c: '#B0607A' },
  { id: 'd100', category: 'habits', tier: 'silver', metric: 'done', target: 100, ar: 'المئة الأولى', en: 'First hundred', desc: { ar: 'أنجزتِ 100 هدف', en: 'Complete 100 goals' }, ic: 'i-star', c: '#9A6B2A' },
  { id: 'full7', category: 'habits', tier: 'silver', metric: 'full', target: 7, ar: 'أسبوع مكتمل', en: 'Seven full days', desc: { ar: 'أنهيتِ كل أهداف 7 أيام', en: 'Complete all goals on 7 days' }, ic: 'i-crown', c: '#9A6B2A' },
  { id: 'd250', category: 'habits', tier: 'gold', metric: 'done', target: 250, ar: 'ملهمة الاستمرار', en: 'Steady force', desc: { ar: 'أنجزتِ 250 هدفًا', en: 'Complete 250 goals' }, ic: 'i-crown', c: '#A87410' },
  { id: 'd500', category: 'habits', tier: 'gold', metric: 'done', target: 500, ar: 'نادي الخمسمئة', en: 'Five hundred club', desc: { ar: 'أنجزتِ 500 هدف', en: 'Complete 500 goals' }, ic: 'i-star', c: '#7B3F52' },
  { id: 'full30', category: 'habits', tier: 'gold', metric: 'full', target: 30, ar: 'ثلاثون يومًا كاملًا', en: 'Thirty full days', desc: { ar: 'أنهيتِ كل أهداف 30 يومًا', en: '30 fully completed days' }, ic: 'i-sun', c: '#A87410' },
  { id: 'd1000', category: 'habits', tier: 'diamond', metric: 'done', target: 1000, ar: 'ألفية الإزهار', en: 'Thousand blooms', desc: { ar: 'أنجزتِ 1000 هدف موثّق', en: 'Complete 1000 verified goals' }, ic: 'i-castle', c: '#5B4BC4' },
  { id: 'full60', category: 'habits', tier: 'diamond', metric: 'full', target: 60, ar: 'ستون يومًا كاملًا', en: 'Sixty full days', desc: { ar: 'أنهيتِ كل أهداف 60 يومًا', en: '60 fully completed days' }, ic: 'i-princess', c: '#5B4BC4' },
  { id: 'full100', category: 'habits', tier: 'diamond', metric: 'full', target: 100, ar: 'مئوية الإتقان', en: 'Hundred full days', desc: { ar: 'أنهيتِ كل أهداف 100 يوم', en: '100 fully completed days' }, ic: 'i-crown', c: '#5B4BC4' },

  // 2. Streaks & Resilience (10)
  { id: 's3', category: 'streaks', tier: 'bronze', metric: 'bestStreak', target: 3, ar: 'ثلاثة متتالية', en: 'Three in a row', desc: { ar: '3 أيام نشطة متتابعة', en: '3 consecutive active days' }, ic: 'i-spark', c: '#B8506C' },
  { id: 's7', category: 'streaks', tier: 'bronze', metric: 'bestStreak', target: 7, ar: 'أسبوع من الثبات', en: 'A week steady', desc: { ar: '7 أيام نشطة متتابعة', en: '7 consecutive active days' }, ic: 'i-moon', c: '#6F5C9A' },
  { id: 'back', category: 'streaks', tier: 'bronze', metric: 'comeback', target: 1, ar: 'عودة أجمل', en: 'Lovely comeback', desc: { ar: 'رجعتِ بعد أيام هادئة وأكملتِ', en: 'Return after quiet days' }, ic: 'i-bow', c: '#B76B58' },
  { id: 's14', category: 'streaks', tier: 'silver', metric: 'bestStreak', target: 14, ar: 'أسبوعان متألقان', en: 'Two bright weeks', desc: { ar: '14 يومًا نشطة متتابعة', en: '14 consecutive active days' }, ic: 'i-star', c: '#6F5C9A' },
  { id: 's30', category: 'streaks', tier: 'silver', metric: 'bestStreak', target: 30, ar: 'شهر من الجمال', en: 'A month of bloom', desc: { ar: '30 يومًا نشطة متتابعة', en: '30 consecutive active days' }, ic: 'i-castle', c: '#6F5C9A' },
  { id: 'early10', category: 'streaks', tier: 'silver', metric: 'early', target: 10, ar: 'طائر الصباح', en: 'Early bird', desc: { ar: '10 أهداف أنجزتِها باكرًا', en: '10 early-morning wins' }, ic: 'i-sun', c: '#9A6B2A' },
  { id: 's60', category: 'streaks', tier: 'gold', metric: 'bestStreak', target: 60, ar: 'شهران من الثبات', en: 'Sixty-day streak', desc: { ar: '60 يومًا نشطة متتابعة', en: '60 consecutive active days' }, ic: 'i-castle', c: '#A87410' },
  { id: 's100', category: 'streaks', tier: 'gold', metric: 'bestStreak', target: 100, ar: 'مئوية الاستمرارية', en: 'Century streak', desc: { ar: '100 يوم متواصلة', en: '100 consecutive active days' }, ic: 'i-crown', c: '#A87410' },
  { id: 's180', category: 'streaks', tier: 'diamond', metric: 'bestStreak', target: 180, ar: 'نصف عام متألق', en: 'Half-year streak', desc: { ar: '180 يومًا نشطة متتابعة', en: '180 consecutive active days' }, ic: 'i-star', c: '#5B4BC4' },
  { id: 's365', category: 'streaks', tier: 'diamond', metric: 'bestStreak', target: 365, ar: 'سنة كاملة من الثبات', en: 'Full-year legend', desc: { ar: '365 يومًا نشطة متتابعة', en: '365 consecutive active days' }, ic: 'i-princess', c: '#5B4BC4' },

  // 3. Self-Care & Wellness (10)
  { id: 'self5', category: 'wellness', tier: 'bronze', metric: 'cat:selfcare', target: 5, ar: 'وقت لنفسي', en: 'Self-care bloom', desc: { ar: '5 أهداف عناية بالنفس', en: '5 self-care goals done' }, ic: 'i-flower', c: '#B0506A' },
  { id: 'water7', category: 'wellness', tier: 'bronze', metric: 'cat:water', target: 7, ar: 'واحة الماء', en: 'Water oasis', desc: { ar: '7 أهداف ماء منجزة', en: '7 water goals done' }, ic: 'i-cloud', c: '#6E7FB5' },
  { id: 'fit5', category: 'wellness', tier: 'bronze', metric: 'cat:fitness', target: 5, ar: 'طاقة متجددة', en: 'Gentle mover', desc: { ar: '5 أنشطة حركة ومشي', en: '5 movement goals done' }, ic: 'i-spark', c: '#5E7A3C' },
  { id: 'self20', category: 'wellness', tier: 'silver', metric: 'cat:selfcare', target: 20, ar: 'ملكة الهدوء', en: 'Calm queen', desc: { ar: '20 هدف عناية بالنفس', en: '20 self-care goals done' }, ic: 'i-crown', c: '#B0506A' },
  { id: 'water30', category: 'wellness', tier: 'silver', metric: 'cat:water', target: 30, ar: 'نبع النشاط', en: 'Pure hydration', desc: { ar: '30 هدف ماء منجز', en: '30 water goals done' }, ic: 'i-cloud', c: '#5B72B0' },
  { id: 'sleep14', category: 'wellness', tier: 'silver', metric: 'cat:sleep', target: 14, ar: 'نوم هانئ', en: 'Restful fortnight', desc: { ar: '14 هدف نوم مريح', en: '14 restful sleep wins' }, ic: 'i-moon', c: '#6F5C9A' },
  { id: 'fit30', category: 'wellness', tier: 'gold', metric: 'cat:fitness', target: 30, ar: 'نبض الحيوية', en: 'Active spirit', desc: { ar: '30 نشاط حركة ومشي', en: '30 movement goals done' }, ic: 'i-spark', c: '#5E7A3C' },
  { id: 'health30', category: 'wellness', tier: 'gold', metric: 'cat:health', target: 30, ar: 'توازن الجسد', en: 'Vibrant health', desc: { ar: '30 هدف صحة متوازن', en: '30 balanced health goals' }, ic: 'i-sprout', c: '#5E7A3C' },
  { id: 'water90', category: 'wellness', tier: 'gold', metric: 'cat:water', target: 90, ar: 'نهر الحياة', en: 'Hydration hero', desc: { ar: '90 هدف ماء منجز', en: '90 water goals done' }, ic: 'i-cloud', c: '#4860A0' },
  { id: 'self100', category: 'wellness', tier: 'diamond', metric: 'cat:selfcare', target: 100, ar: 'حديقة العناية الكبرى', en: 'Self-care sanctuary', desc: { ar: '100 هدف عناية بالنفس', en: '100 self-care goals done' }, ic: 'i-castle', c: '#5B4BC4' },

  // 4. Reflection & Mindfulness (9)
  { id: 'rev1', category: 'mind', tier: 'bronze', metric: 'reviews', target: 1, ar: 'صوت صادق', en: 'Honest voice', desc: { ar: 'قيّمتِ يومك لأول مرة', en: 'Review your day once' }, ic: 'i-envelope', c: '#B0607A' },
  { id: 'calm5', category: 'mind', tier: 'bronze', metric: 'calmSessions', target: 5, ar: 'نَفَس عميق', en: 'Deep breath', desc: { ar: '5 جلسات هدوء وتنفس', en: '5 calm breathing sessions' }, ic: 'i-cloud', c: '#6E7FB5' },
  { id: 'rev7', category: 'mind', tier: 'silver', metric: 'reviews', target: 7, ar: 'كاتبة يومياتها', en: 'Journal keeper', desc: { ar: 'قيّمتِ 7 أيام', en: 'Review 7 days' }, ic: 'i-heart', c: '#B8506C' },
  { id: 'rev30', category: 'mind', tier: 'silver', metric: 'reviews', target: 30, ar: 'حافظة الذكريات', en: 'Memory weaver', desc: { ar: 'قيّمتِ 30 يومًا', en: 'Review 30 days' }, ic: 'i-envelope', c: '#8F475C' },
  { id: 'calm15', category: 'mind', tier: 'silver', metric: 'calmSessions', target: 15, ar: 'واحة سكون', en: 'Quiet oasis', desc: { ar: '15 جلسة هدوء وتأمل', en: '15 calm sessions' }, ic: 'i-moon', c: '#6F5C9A' },
  { id: 'calm25', category: 'mind', tier: 'gold', metric: 'calmSessions', target: 25, ar: 'قلب مطمئن', en: 'Steady serenity', desc: { ar: '25 جلسة هدوء وتنفس', en: '25 calm sessions' }, ic: 'i-flower', c: '#A87410' },
  { id: 'rev60', category: 'mind', tier: 'gold', metric: 'reviews', target: 60, ar: 'رفيقة التأمل', en: 'Reflective soul', desc: { ar: 'قيّمتِ 60 يومًا بصدق', en: 'Review 60 days' }, ic: 'i-heart', c: '#A87410' },
  { id: 'calm50', category: 'mind', tier: 'diamond', metric: 'calmSessions', target: 50, ar: 'سيّدة السكينة', en: 'Master of calm', desc: { ar: '50 جلسة هدوء وتنفس', en: '50 calm sessions' }, ic: 'i-princess', c: '#5B4BC4' },
  { id: 'rev100', category: 'mind', tier: 'diamond', metric: 'reviews', target: 100, ar: 'أرشيف الحكمة', en: 'Wisdom journal', desc: { ar: 'قيّمتِ 100 يوم', en: 'Review 100 days' }, ic: 'i-crown', c: '#5B4BC4' },

  // 5. Study & Growth (9)
  { id: 'study5', category: 'study', tier: 'bronze', metric: 'studySessions', target: 5, ar: 'خطوات علم', en: 'Curious mind', desc: { ar: '5 جلسات مذاكرة منجزة', en: '5 study sessions done' }, ic: 'i-spark', c: '#6E7FB5' },
  { id: 'read5', category: 'study', tier: 'bronze', metric: 'cat:read', target: 5, ar: 'قارئة شغوفة', en: 'Book lover', desc: { ar: '5 جلسات قراءة منجزة', en: '5 reading sessions done' }, ic: 'i-flower', c: '#B0607A' },
  { id: 'study20', category: 'study', tier: 'silver', metric: 'studySessions', target: 20, ar: 'نجمة الدراسة', en: 'Study star', desc: { ar: '20 جلسة مذاكرة منجزة', en: '20 study sessions done' }, ic: 'i-star', c: '#6F5C9A' },
  { id: 'read20', category: 'study', tier: 'silver', metric: 'cat:read', target: 20, ar: 'مكتبة حية', en: 'Avid reader', desc: { ar: '20 جلسة قراءة منجزة', en: '20 reading sessions done' }, ic: 'i-tulip', c: '#8F475C' },
  { id: 'work15', category: 'study', tier: 'silver', metric: 'cat:work', target: 15, ar: 'إنجاز متقن', en: 'Focused pro', desc: { ar: '15 مهمة عمل وإنتاجية', en: '15 work goals done' }, ic: 'i-star', c: '#5E7A3C' },
  { id: 'study50', category: 'study', tier: 'gold', metric: 'studySessions', target: 50, ar: 'باحثة مجتهدة', en: 'Dedicated scholar', desc: { ar: '50 جلسة مذاكرة منجزة', en: '50 study sessions done' }, ic: 'i-crown', c: '#A87410' },
  { id: 'read50', category: 'study', tier: 'gold', metric: 'cat:read', target: 50, ar: 'صديقة الكتب', en: 'Library muse', desc: { ar: '50 جلسة قراءة منجزة', en: '50 reading sessions done' }, ic: 'i-crown', c: '#8F475C' },
  { id: 'study100', category: 'study', tier: 'diamond', metric: 'studySessions', target: 100, ar: 'عالمة متفوقة', en: 'Grand scholar', desc: { ar: '100 جلسة مذاكرة منجزة', en: '100 study sessions done' }, ic: 'i-castle', c: '#5B4BC4' },
  { id: 'work60', category: 'study', tier: 'diamond', metric: 'cat:work', target: 60, ar: 'قائدة الإنجاز', en: 'Productivity lead', desc: { ar: '60 مهمة عمل مكتملة', en: '60 work goals completed' }, ic: 'i-princess', c: '#5B4BC4' },

  // 6. Home & Life (7)
  { id: 'home5', category: 'home', tier: 'bronze', metric: 'cat:home', target: 5, ar: 'بيت دافئ', en: 'Cozy home', desc: { ar: '5 مهام ترتيب ومنزل', en: '5 home tasks done' }, ic: 'i-tulip', c: '#B76B58' },
  { id: 'social5', category: 'home', tier: 'bronze', metric: 'cat:social', target: 5, ar: 'قلب ودود', en: 'Warm heart', desc: { ar: '5 لحظات تواصل ولطف', en: '5 social kindness goals' }, ic: 'i-heart', c: '#B8506C' },
  { id: 'home20', category: 'home', tier: 'silver', metric: 'cat:home', target: 20, ar: 'مملكة مرتبة', en: 'Tidy sanctuary', desc: { ar: '20 مهمة ترتيب ومنزل', en: '20 home tasks done' }, ic: 'i-castle', c: '#B0607A' },
  { id: 'social20', category: 'home', tier: 'silver', metric: 'cat:social', target: 20, ar: 'جسر المودة', en: 'Kindness bridge', desc: { ar: '20 لحظة تواصل ولطف', en: '20 warm social moments' }, ic: 'i-heart', c: '#B8506C' },
  { id: 'home50', category: 'home', tier: 'gold', metric: 'cat:home', target: 50, ar: 'بيت السكينة', en: 'Serene home', desc: { ar: '50 مهمة منزلية منجزة', en: '50 home tasks done' }, ic: 'i-castle', c: '#A87410' },
  { id: 'social50', category: 'home', tier: 'gold', metric: 'cat:social', target: 50, ar: 'روح الألفة', en: 'Beloved friend', desc: { ar: '50 لحظة تواصل جميلة', en: '50 social warmth wins' }, ic: 'i-bow', c: '#A87410' },
  { id: 'home100', category: 'home', tier: 'diamond', metric: 'cat:home', target: 100, ar: 'قصر النظام والدفء', en: 'Palace of warmth', desc: { ar: '100 مهمة منزلية منجزة', en: '100 home tasks completed' }, ic: 'i-princess', c: '#5B4BC4' },

  // 7. Play & Creativity (7)
  { id: 'creat5', category: 'play', tier: 'bronze', metric: 'cat:creative', target: 5, ar: 'ريشة مبدعة', en: 'Creative spark', desc: { ar: '5 أهداف إبداع وهوايات', en: '5 creative goals done' }, ic: 'i-spark', c: '#B8506C' },
  { id: 'play5', category: 'play', tier: 'bronze', metric: 'playSessions', target: 5, ar: 'وقت للمرح', en: 'Joyful break', desc: { ar: '5 لحظات لعب واسترخاء', en: '5 play moments enjoyed' }, ic: 'i-bow', c: '#C98296' },
  { id: 'creat20', category: 'play', tier: 'silver', metric: 'cat:creative', target: 20, ar: 'فنانة اليوم', en: 'Daily artist', desc: { ar: '20 هدف إبداع وهوايات', en: '20 creative goals done' }, ic: 'i-star', c: '#9A6B2A' },
  { id: 'play20', category: 'play', tier: 'silver', metric: 'playSessions', target: 20, ar: 'بهجة متجددة', en: 'Playful heart', desc: { ar: '20 نشاط لعب وهواية', en: '20 play activities done' }, ic: 'i-flower', c: '#B0607A' },
  { id: 'creat50', category: 'play', tier: 'gold', metric: 'cat:creative', target: 50, ar: 'روح الإبداع', en: 'Creative soul', desc: { ar: '50 نشاطًا إبداعيًا وهواية', en: '50 creative hobby sessions' }, ic: 'i-spark', c: '#A87410' },
  { id: 'gen50', category: 'play', tier: 'gold', metric: 'cat:general', target: 50, ar: 'تنوع رائع', en: 'Life explorer', desc: { ar: '50 هدفًا متنوعًا منجزًا', en: '50 varied daily goals done' }, ic: 'i-tulip', c: '#A87410' },
  { id: 'creat100', category: 'play', tier: 'diamond', metric: 'cat:creative', target: 100, ar: 'ملهمة الفنون', en: 'Artisan muse', desc: { ar: '100 نشاط إبداعي مكتمل', en: '100 creative wins completed' }, ic: 'i-crown', c: '#5B4BC4' },

  // 8. Kitchen & Nourishment (7)
  { id: 'cook3', category: 'kitchen', tier: 'bronze', metric: 'cookedRecipes', target: 3, ar: 'بداية شهيّة', en: 'Tasty start', desc: { ar: 'جرّبتِ 3 وصفات منزلية', en: 'Cook 3 homemade recipes' }, ic: 'i-sprout', c: '#5E7A3C' },
  { id: 'cook7', category: 'kitchen', tier: 'bronze', metric: 'cookedRecipes', target: 7, ar: 'نكهة الأسبوع', en: 'Weekly flavor', desc: { ar: 'حضّرتِ 7 وصفات منزلية', en: 'Cook 7 homemade recipes' }, ic: 'i-flower', c: '#B76B58' },
  { id: 'cook15', category: 'kitchen', tier: 'silver', metric: 'cookedRecipes', target: 15, ar: 'شيف البيت', en: 'Home chef', desc: { ar: 'حضّرتِ 15 وصفة منزلية', en: 'Cook 15 homemade recipes' }, ic: 'i-star', c: '#B76B58' },
  { id: 'meal20', category: 'kitchen', tier: 'silver', metric: 'cat:general', target: 20, ar: 'خطوات متنوعة', en: 'All-rounder', desc: { ar: '20 هدفًا يوميًا متنوعًا', en: '20 everyday wins completed' }, ic: 'i-bow', c: '#C98296' },
  { id: 'cook30', category: 'kitchen', tier: 'gold', metric: 'cookedRecipes', target: 30, ar: 'ملكة المطبخ', en: 'Kitchen queen', desc: { ar: 'حضّرتِ 30 وصفة منزلية', en: 'Cook 30 homemade recipes' }, ic: 'i-crown', c: '#A87410' },
  { id: 'cook50', category: 'kitchen', tier: 'gold', metric: 'cookedRecipes', target: 50, ar: 'سفيرة النكهات', en: 'Flavor artisan', desc: { ar: 'حضّرتِ 50 وصفة منزلية', en: 'Cook 50 homemade recipes' }, ic: 'i-tulip', c: '#A87410' },
  { id: 'cook100', category: 'kitchen', tier: 'diamond', metric: 'cookedRecipes', target: 100, ar: 'أسطورة المطبخ الدافئ', en: 'Culinary legend', desc: { ar: 'حضّرتِ 100 وصفة منزلية', en: 'Cook 100 homemade recipes' }, ic: 'i-castle', c: '#5B4BC4' },

  // 9. Travel & Discovery (6)
  { id: 'trip1', category: 'travel', tier: 'bronze', metric: 'tripsCount', target: 1, ar: 'أول رحلة', en: 'First trip', desc: { ar: 'خططتِ لأول رحلة أو مشوار', en: 'Plan your first trip' }, ic: 'i-sun', c: '#6E7FB5' },
  { id: 'lv3', category: 'travel', tier: 'bronze', metric: 'level', target: 3, ar: 'نجمة صاعدة', en: 'Rising star', desc: { ar: 'وصلتِ للمستوى 3', en: 'Reach level 3' }, ic: 'i-star', c: '#6E7FB5' },
  { id: 'trip3', category: 'travel', tier: 'silver', metric: 'tripsCount', target: 3, ar: 'مستكشفة لطيفة', en: 'Curious traveler', desc: { ar: 'خططتِ لـ 3 رحلات', en: 'Plan 3 trips' }, ic: 'i-cloud', c: '#5B72B0' },
  { id: 'lv5', category: 'travel', tier: 'silver', metric: 'level', target: 5, ar: 'أميرة الرحلة', en: 'Journey princess', desc: { ar: 'وصلتِ للمستوى 5', en: 'Reach level 5' }, ic: 'i-princess', c: '#9A6B2A' },
  { id: 'trip7', category: 'travel', tier: 'gold', metric: 'tripsCount', target: 7, ar: 'رحّالة ملهمة', en: 'World explorer', desc: { ar: 'خططتِ لـ 7 رحلات', en: 'Plan 7 trips' }, ic: 'i-star', c: '#A87410' },
  { id: 'trip15', category: 'travel', tier: 'diamond', metric: 'tripsCount', target: 15, ar: 'سفيرة الاستكشاف', en: 'Voyage legend', desc: { ar: 'خططتِ لـ 15 رحلة', en: 'Plan 15 trips' }, ic: 'i-castle', c: '#5B4BC4' },

  // 10. Savings & Grand Milestones (7)
  { id: 'money5', category: 'savings', tier: 'bronze', metric: 'cat:money', target: 5, ar: 'خطوة ادخار', en: 'Mindful saver', desc: { ar: '5 أهداف مالية منجزة', en: '5 mindful money goals' }, ic: 'i-sprout', c: '#5E7A3C' },
  { id: 'lv10', category: 'savings', tier: 'bronze', metric: 'level', target: 10, ar: 'نجمة العاشرة', en: 'Level 10 luminary', desc: { ar: 'وصلتِ للمستوى 10', en: 'Reach level 10' }, ic: 'i-star', c: '#A97142' },
  { id: 'money20', category: 'savings', tier: 'silver', metric: 'cat:money', target: 20, ar: 'وعي مالي', en: 'Smart planner', desc: { ar: '20 هدفًا ماليًا منجزًا', en: '20 financial goals done' }, ic: 'i-tulip', c: '#5E7A3C' },
  { id: 'fin_log5', category: 'savings', tier: 'silver', metric: 'savingsEntries', target: 5, ar: 'دفتر التوازن', en: 'Balanced ledger', desc: { ar: 'سجّلتِ 5 حركات مالية أو ادخارية', en: 'Log 5 ledger or savings entries' }, ic: 'i-envelope', c: '#5F6C82' },
  { id: 'money60', category: 'savings', tier: 'gold', metric: 'cat:money', target: 60, ar: 'حارسة الوفرة', en: 'Financial guardian', desc: { ar: '60 هدفًا ماليًا وادخاريًا', en: '60 mindful money goals' }, ic: 'i-crown', c: '#A87410' },
  { id: 'lv20', category: 'savings', tier: 'gold', metric: 'level', target: 20, ar: 'أميرة العشرين', en: 'Level 20 sovereign', desc: { ar: 'وصلتِ للمستوى 20', en: 'Reach level 20' }, ic: 'i-crown', c: '#A87410' },
  { id: 'lv30', category: 'savings', tier: 'diamond', metric: 'level', target: 30, ar: 'تاج القصر الأعظم', en: 'Level 30 legend', desc: { ar: 'وصلتِ للمستوى 30', en: 'Reach level 30' }, ic: 'i-castle', c: '#5B4BC4' }
];

const BADGE_BY_ID = new Map(BADGES_V12.map(b => [b.id, b]));

/** @param {string} id */
export function getBadgeByIdV12(id) {
  return BADGE_BY_ID.get(id) || null;
}

/** @param {unknown} v */
function nonNegInt(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Derive missing aggregate counts safely from raw BloomDay state.
 * @param {Record<string, any>} state
 */
function deriveCountsFromState(state) {
  const cat = /** @type {Record<string, number>} */ ({});
  let done = 0;
  let full = 0;
  let reviews = 0;
  let early = 0;
  let calmFromGoals = 0;
  let cookFromGoals = 0;
  let playFromGoals = 0;
  const days = state?.days && typeof state.days === 'object' ? state.days : {};
  for (const [k, d] of Object.entries(days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !d || typeof d !== 'object') continue;
    const gs = Array.isArray(d.goals) ? d.goals : [];
    const doneGoals = gs.filter((/** @type {{done?:boolean}|null|undefined} */ g) => g && g.done);
    done += doneGoals.length;
    if (gs.length > 0 && doneGoals.length === gs.length) full++;
    if (d.review && d.review.at) reviews++;
    for (const g of doneGoals) {
      const c = String(g.cat || 'general');
      cat[c] = (cat[c] || 0) + 1;
      if (g.doneH != null && Number(g.doneH) >= 4 && Number(g.doneH) < 9) early++;
      const tLow = String(g.t || '').toLowerCase();
      if (/تنفس|تأمل|هدوء|breath|meditat|calm/.test(tLow)) calmFromGoals++;
      if (/طبخ|وصف|طهو|وجبة|recipe|cook|meal/.test(tLow)) cookFromGoals++;
      if (/لعب|لعبة|رسم|هواية|game|play|hobby/.test(tLow)) playFromGoals++;
    }
  }
  const habitEvents = Array.isArray(state?.habitEvents) ? state.habitEvents : [];
  const undoneIds = new Set(habitEvents.filter(e => e?.type === 'undo' && e.reversesEventId).map(e => String(e.reversesEventId)));
  const habitCompleted = habitEvents.filter(e => e?.type === 'complete' && !undoneIds.has(e.id)).length;

  const kitchenLogs = Array.isArray(state?.kitchenState?.logs) ? state.kitchenState.logs.length : 0;
  const cookedRecipes = Math.max(kitchenLogs, cookFromGoals);

  const studyLogs = (Array.isArray(state?.studyNotebooks) ? state.studyNotebooks : []).reduce((acc, nb) => {
    const sess = Array.isArray(nb?.sessions) ? nb.sessions.length : 0;
    return acc + sess;
  }, 0);
  const studySessions = Math.max(cat.study || 0, studyLogs);

  const calmLogs = Array.isArray(state?.wellness?.calmSessions)
    ? state.wellness.calmSessions.length
    : nonNegInt(state?.calmCount);
  const calmSessions = Math.max(calmLogs, calmFromGoals);

  const playLogs = Array.isArray(state?.playState?.history)
    ? state.playState.history.length
    : Array.isArray(state?.playState?.logs)
      ? state.playState.logs.length
      : nonNegInt(state?.playState?.completed);
  const playSessions = Math.max(playLogs, playFromGoals, cat.creative || 0);

  const tripsCount = Array.isArray(state?.roadmapState?.trips)
    ? state.roadmapState.trips.length
    : Array.isArray(state?.trips)
      ? state.trips.length
      : 0;

  const ledgerCount = Array.isArray(state?.ledgerState?.entries) ? state.ledgerState.entries.length : 0;
  const incomeCount = Array.isArray(state?.incomeEntries) ? state.incomeEntries.length : 0;
  const savingsEntries = ledgerCount + incomeCount;

  return {
    done: done + habitCompleted,
    full,
    reviews,
    early,
    cat,
    studySessions,
    cookedRecipes,
    calmSessions,
    playSessions,
    tripsCount,
    savingsEntries
  };
}

/**
 * Compute live numeric progress for any badge in BADGES_V12.
 * Safe when called with partial stats (e.g. `app.js` `totals()`) or raw `state`.
 * @param {Partial<BadgeDefV12> & { id?: string, metric?: string, target?: number }} badge
 * @param {Record<string, any>} [stats={}]
 * @param {Record<string, any>} [state={}]
 * @returns {number}
 */
export function computeBadgeCurrentV12(badge, stats = {}, state = {}) {
  if (!badge || typeof badge !== 'object') return 0;
  const def = badge.id ? BADGE_BY_ID.get(badge.id) : null;
  const metric = badge.metric || def?.metric || '';
  const derived = deriveCountsFromState(state);

  const done = Math.max(nonNegInt(stats.totalCompleted ?? stats.completedGoals ?? stats.done), derived.done);
  const full = Math.max(nonNegInt(stats.full), derived.full);
  const reviews = Math.max(nonNegInt(stats.reviews), derived.reviews);
  const early = Math.max(nonNegInt(stats.early), derived.early);
  const bestStreak = Math.max(nonNegInt(stats.bestStreak), nonNegInt(stats.activeStreak ?? stats.streak));
  const earnedCount = Object.values(state?.badges || {}).filter(Boolean).length;
  const bloomPoints = done * 10 + earnedCount * 25 + bestStreak * 5;
  const gardenLevel = Math.max(1, Math.floor(bloomPoints / 120) + 1);
  const statsLevel = nonNegInt(stats.level ?? stats.xp?.level);
  const level = Math.max(statsLevel, gardenLevel);

  const catMap = { ...derived.cat, ...(stats.cat && typeof stats.cat === 'object' ? stats.cat : {}) };

  if (metric === 'done' || badge.id === 'first' || /^d\d+$/.test(badge.id || '')) return done;
  if (metric === 'full' || (badge.id || '').startsWith('full')) return full;
  if (metric === 'bestStreak' || /^s\d+$/.test(badge.id || '')) return bestStreak;
  if (metric === 'reviews' || (badge.id || '').startsWith('rev')) return reviews;
  if (metric === 'early' || (badge.id || '').startsWith('early')) return early;
  if (metric === 'comeback' || badge.id === 'back') return (stats.comeback || state?.badges?.back) ? 1 : 0;
  if (metric === 'level' || /^lv\d+$/.test(badge.id || '')) return level;
  if (metric === 'studySessions') return Math.max(nonNegInt(stats.studySessions), derived.studySessions);
  if (metric === 'cookedRecipes') return Math.max(nonNegInt(stats.cookedRecipes), derived.cookedRecipes);
  if (metric === 'calmSessions') return Math.max(nonNegInt(stats.calmSessions), derived.calmSessions);
  if (metric === 'playSessions') return Math.max(nonNegInt(stats.playSessions), derived.playSessions);
  if (metric === 'tripsCount') return Math.max(nonNegInt(stats.tripsCount), derived.tripsCount);
  if (metric === 'savingsEntries') return Math.max(nonNegInt(stats.savingsEntries), derived.savingsEntries);

  if (metric.startsWith('cat:')) {
    const key = metric.slice(4);
    return nonNegInt(catMap[key]);
  }
  return 0;
}

/**
 * Infer a difficulty tier for legacy badges missing `.tier`.
 * @param {{ id?: string, tier?: string, target?: number }} badge
 * @returns {'bronze'|'silver'|'gold'|'diamond'}
 */
export function inferBadgeTier(badge) {
  if (badge?.tier && Object.hasOwn(BADGE_TIERS, badge.tier)) {
    return /** @type {'bronze'|'silver'|'gold'|'diamond'} */ (badge.tier);
  }
  const known = badge?.id ? BADGE_BY_ID.get(badge.id) : null;
  if (known) return known.tier;
  const tgt = Number(badge?.target || 1);
  if (tgt >= 100) return 'diamond';
  if (tgt >= 30) return 'gold';
  if (tgt >= 10) return 'silver';
  return 'bronze';
}
