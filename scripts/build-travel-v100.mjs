// Builds BloomDay v10.0 Travel Library:
// 4 countries (EG, DZ, IN, BD) x 5 geographically coherent regional clusters = 20 clusters
// 66 curated tourist-worthy cities (industrial/filler towns dropped)
// 200 unique iconic landmarks (10 per cluster), EVERY place with its OWN unique 800x450 WebP photo
//   (zero EXIF, verified 100% unique SHA-256 across EVERY file in public/images/travel/*.webp)
// Nearest-neighbor / shortest-open-path city routing inside every cluster (zero absurd jumps!)
// 1-5 days, <= 10 stops per trip, exact title<->days match, numeric startMin/endMin (0..1435),
// full country names in mapsQuery, rich per-stop guidance, realistic 2026 local-currency budgetEstimate.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_IMG = path.join(ROOT, 'public/images/travel');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v100';
const CACHE_PATH = path.join(TMP, 'wiki-cache.json');
const UA = 'BloomDayTravelBuilder/10.0 (https://github.com/khaledwalid164-dev/bloomday; educational itinerary app)';

fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const COUNTRY_META = {
  EG: { ar: 'مصر', en: 'Egypt', currency: 'EGP', tz: 'Africa/Cairo' },
  DZ: { ar: 'الجزائر', en: 'Algeria', currency: 'DZD', tz: 'Africa/Algiers' },
  IN: { ar: 'الهند', en: 'India', currency: 'INR', tz: 'Asia/Kolkata' },
  BD: { ar: 'بنغلاديش', en: 'Bangladesh', currency: 'BDT', tz: 'Asia/Dhaka' }
};

// Budget tiers (mid-range domestic 2026 per-person estimates, excluding international flights)
const BUDGET_BASE = {
  EG: { stay: 2200, food: 650, local: 380, ticket: 320, kmRate: 2.2, round: 100, noteAr: 'تقدير تقريبي لعام 2026 للفرد (إقامة متوسطة، طعام، مواصلات محلية وبين المدن وتذاكر دخول محلية؛ قد تختلف تذاكر الزوار الدوليين).', noteEn: 'Approximate 2026 per-person estimate (mid-range stay, meals, local/intercity transit & domestic tickets; international visitor entry fees are higher).' },
  DZ: { stay: 7200, food: 2100, local: 1300, ticket: 600, kmRate: 8.0, round: 500, noteAr: 'تقدير تقريبي لعام 2026 للفرد (إقامة متوسطة، وجبات، مواصلات وتذاكر؛ تشمل رحلات الصحراء العميقة تقدير جولات رباعية أو طيران داخلي).', noteEn: 'Approximate 2026 per-person estimate (mid-range stay, meals, transit & entry fees; deep-desert trips factor approximate 4×4 or regional flight share).' },
  IN: { stay: 3200, food: 950, local: 680, ticket: 450, kmRate: 3.4, round: 100, noteAr: 'تقدير تقريبي لعام 2026 للفرد (فنادق متوسطة، وجبات محلية، تنقلات وتذاكر؛ قد تختلف أسعار دخول المواقع للزوار الدوليين).', noteEn: 'Approximate 2026 per-person estimate (mid-range hotels, local meals, rail/road/flight share & entry fees; foreign tourist monument fees differ).' },
  BD: { stay: 3000, food: 850, local: 650, ticket: 400, kmRate: 3.0, round: 100, noteAr: 'تقدير تقريبي لعام 2026 للفرد (إقامة متوسطة، وجبات، مواصلات وقوارب وتذاكر دخول داخلية تقريبية).', noteEn: 'Approximate 2026 per-person estimate (mid-range stay, local meals, road/boat transit & approximate entry fees).' }
};

// Category-specific rich content templates (tailored with landmark + city + hours!)
const CAT_COPY = {
  heritage: {
    howAr: (lm, city) => `ابدئي بجولة صباحية في ${lm} قبل ارتفاع الحرارة، وخصّصي وقتًا لتأمّل التفاصيل المعمارية والتقاط صور هادئة في أرجاء ${city}.`,
    howEn: (lm, city) => `Begin early at ${lm} before midday heat rises, taking unhurried time for architectural details and calm photography around ${city}.`,
    actsAr: ['استكشاف المعالم المعمارية والتاريخية', 'التقاط صور للزوايا والواجهات', 'تعرّف على قصة المكان من اللوحات الإرشادية', 'استراحة قصيرة في مقهى تراثي قريب'],
    actsEn: ['Architectural and heritage walk', 'Detail and wide-angle photography', 'Read site story plaques and layout', 'Short break at a nearby local café'],
    tipAr: 'ارتدي حذاءً مريحًا للمشي وأحضري غطاء رأس وماءً في الأيام المشمسة.',
    tipEn: 'Wear comfortable walking shoes, carry water, and bring sun protection on bright days.',
    entryAr: 'راجعي مواعيد الفتح الرسمية وأسعار التذاكر قبل التوجّه؛ يُفضّل الحجز المبكر في المواسم المزدحمة.',
    entryEn: 'Confirm official opening hours and ticket prices before visiting; book ahead in peak seasons.'
  },
  museum: {
    howAr: (lm, city) => `تجوّلي داخل قاعات ${lm} بخطى هادئة واجمعي بين القطع الأثرية الرئيسة والاستراحة في الحديقة أو المقهى داخل ${city}.`,
    howEn: (lm, city) => `Move calmly through the key galleries of ${lm}, pairing highlight artifacts with a brief rest stop nearby in ${city}.`,
    actsAr: ['زيارة القاعات الأثرية والفنية الرئيسة', 'الاستعانة بخريطة المتحف أو الدليل الصوتي', 'توثيق القطع المسموح بتصويرها دون فلاش', 'تصفّح قسم الكتب والهدايا التذكارية'],
    actsEn: ['Walk the main curated galleries', 'Use the gallery map or audio guide', 'No-flash photos where permitted', 'Browse museum shop and heritage notes'],
    tipAr: 'تحقّقي من سياسة التصوير والحقائب عند المدخل، ويفضّل البدء عند الافتتاح.',
    tipEn: 'Check camera and bag rules at the gate and arrive right as doors open for quieter halls.',
    entryAr: 'تختلف أسعار التذاكر بين المقيمين والزوار الدوليين؛ تحقّقي من البوابة الرسمية قبل الزيارة.',
    entryEn: 'Entry fees may differ for residents and international visitors; verify official gate rates.'
  },
  bazaar: {
    howAr: (lm, city) => `استمتعي بأجواء ${lm} بين الحرف اليدوية والروائح المحلية في ${city}، وتوقّفي لتذوّق مشروب دافئ في جلسة هادئة.`,
    howEn: (lm, city) => `Soak in the colors, crafts, and scents of ${lm} in ${city}, pausing for a relaxed cup of tea or local sweet.`,
    actsAr: ['التجول بين متاجر الحرف اليدوية المحلية', 'تذوّق شاي أو حلوى تقليدية في مقهى قديم', 'تصوير الممرات والفوانيس عند الغسق', 'شراء تذكارات خفيفة من ورش موثوقة'],
    actsEn: ['Browse artisan craft alleys', 'Sample traditional tea or sweets', 'Golden-hour lane photography', 'Pick light souvenirs from local workshops'],
    tipAr: 'احتفظي بأغراضكِ قريبة وابتسمي عند التفاوض الودّي على الأسعار في الأسواق الشعبية.',
    tipEn: 'Keep belongings secure and enjoy polite, unhurried bargaining with artisan stalls.',
    entryAr: 'الدخول للأسواق والممشى مفتوح غالبًا مجانًا؛ تحقّقي من مواعيد إغلاق الورش أيام العطلات.',
    entryEn: 'Market walkways are generally free to enter; check artisan stall hours on weekly holidays.'
  },
  beach: {
    howAr: (lm, city) => `خصّصي ساعات الصباح أو ما قبل الغروب للاستمتاع بمياه ${lm} الصافية وأجواء الاسترخاء على ساحل ${city}.`,
    howEn: (lm, city) => `Plan morning or late-afternoon hours at ${lm} to enjoy clear water, gentle breezes, and easy coastal views near ${city}.`,
    actsAr: ['السباحة أو الاسترخاء بجانب البحر', 'نزهة مشي على الرمال وقت الغروب', 'السنوركلينج ومشاهدة المياه الصافية إن أُتيح', 'تناول غداء بحري خفيف قرب الساحل'],
    actsEn: ['Relax or swim in calm coastal water', 'Barefoot sunset shoreline walk', 'Snorkeling where sea conditions permit', 'Fresh local seafood lunch nearby'],
    tipAr: 'استخدمي واقيًا للشمس صديقًا للشعاب المرجانية وتابعي حالة الرياح والمد والجزر.',
    tipEn: 'Pack reef-safe sunscreen, water shoes if rocky, and check local wind and tide reports.',
    entryAr: 'بعض الشواطئ عامة وبعضها برسوم دخول أو حجز قارب؛ راجعي المنظّم المحلي قبل المغادرة.',
    entryEn: 'Some beaches are public while reserves or boat transfers require permits or entry fees.'
  },
  nature: {
    howAr: (lm, city) => `تأمّلي هدوء الطبيعة في ${lm} حول ${city}، وتنقّلي على المسارات المحددة للاستمتاع بالهواء النقي والمناظر المفتوحة.`,
    howEn: (lm, city) => `Slow down along marked paths at ${lm} near ${city} to enjoy crisp air, wide viewpoints, and calm natural scenery.`,
    actsAr: ['المشي على المسارات الطبيعية المحدّدة', 'مشاهدة الطيور والمناظر البانورامية', 'التقاط صور للغروب أو الشلالات', 'جلسة هدوء وتناول وجبة خفيفة دون ترك أثر'],
    actsEn: ['Walk designated scenic trails', 'Spot local birds and open vistas', 'Landscape and golden-hour photos', 'Leave-no-trace picnic break'],
    tipAr: 'أحضري سترة خفيفة وماءً كافيًا، وتحقّقي من حالة الطقس وتوقيت الغروب قبل الدخول.',
    tipEn: 'Bring layers and plenty of water, and check trail weather and sunset times ahead.',
    entryAr: 'قد تشترط المحميات الطبيعية رسوم دخول أو مرافقًا محليًا؛ راجعي إدارة المحمية مسبقًا.',
    entryEn: 'National parks and reserves may require conservation fees or licensed local guides.'
  },
  waterfront: {
    howAr: (lm, city) => `استمتعي بنسمات المساء في ${lm}، فهي مثالية لمشية مريحة ومشاهدة انعكاس الأضواء على الماء في ${city}.`,
    howEn: (lm, city) => `Time your visit to ${lm} for late afternoon or early evening breezes, ideal for an easy promenade stroll in ${city}.`,
    actsAr: ['نزهة هادئة بمحاذاة الماء', 'جولة قارب قصيرة إن توفّرت بالمرسى', 'تصوير الغروب وانعكاس السماء على المياه', 'استراحة في مطعم أو مقهى بإطلالة بحرية'],
    actsEn: ['Easy waterside promenade walk', 'Optional short harbor or river boat ride', 'Sunset reflection photography', 'Café stop overlooking the water'],
    tipAr: 'أفضل إضاءة للتصوير تكون قبل الغروب بنصف ساعة وحتى بداية المساء.',
    tipEn: 'Best light for photos runs from 30 minutes before sunset into early dusk.',
    entryAr: 'الممشى العام مفتوح مجانًا غالبًا، بينما تُدفع أجور القوارب والجلسات البحرية حسب الاختيار.',
    entryEn: 'Promenades are usually free to walk; boat rides and cafés are priced separately.'
  },
  desert: {
    howAr: (lm, city) => `انطلقي بصحبة دليل مرخّص لاكتشاف تكوينات ${lm} الساحرة قرب ${city} واستمتعي بصمت الصحراء وتدرّجات الرمال.`,
    howEn: (lm, city) => `Explore ${lm} near ${city} with a licensed local guide to experience sculpted desert vistas, silence, and shifting light.`,
    actsAr: ['استكشاف الكثبان أو الصخور مع مرشد محلي', 'مشاهدة شروق أو غروب بانورامي واسع', 'شرب شاي تقليدي دافئ وقت الاستراحة', 'تصوير الألوان والتكوينات الجيولوجية'],
    actsEn: ['Guided dune or canyon exploration', 'Wide-horizon sunrise or sunset watch', 'Traditional desert tea stop', 'Geological and dune-shadow photography'],
    tipAr: 'لا تدخلي المسارات الصحراوية دون دليل محلي وإمدادات ماء واتصال مناسب، وخذ معكِ ملابس دافئة لليل.',
    tipEn: 'Travel desert routes only with licensed guides, spare water, and warm evening layers.',
    entryAr: 'قد تتطلب المناطق الصحراوية والمحميات تصاريح مسبقة أو سيارة دفع رباعي؛ تحقّقي عبر منظم مرخّص.',
    entryEn: 'Desert parks and oases often require permits and 4×4 guides; confirm via licensed operators.'
  },
  garden: {
    howAr: (lm, city) => `خذي استراحة خضراء مريحة داخل ${lm} في ${city}، بعيدًا عن ضجيج الشوارع، مع مساحات مفتوحة للظل والمشي.`,
    howEn: (lm, city) => `Take a calm green pause inside ${lm} in ${city}, enjoying shaded paths, open lawns, and peaceful city views.`,
    actsAr: ['المشي تحت الأشجار والممرات المزهرة', 'جلسة قراءة أو قهوة هادئة في الظل', 'تصوير الإطلالات المرتفعة أو النباتات النادرة', 'نزهة خفيفة وقت العصر مع العائلة'],
    actsEn: ['Stroll shaded botanical avenues', 'Calm coffee or reading break', 'Capture views and seasonal flora', 'Relaxed late-afternoon outing'],
    tipAr: 'الصباح الباكر وأوقات العصر هي الألطف للاستمتاع بالمساحات الخضراء في ${city}.',
    tipEn: 'Early morning or late afternoon offers the most comfortable breeze and light.',
    entryAr: 'تحقّقي من رسوم الدخول الرمزية ومواعيد الإغلاق المسائي للحدائق العامة والمنتزهات.',
    entryEn: 'Check modest gate fees and evening closing times before visiting parks or gardens.'
  },
  mountain: {
    howAr: (lm, city) => `اصعدي مبكرًا إلى ${lm} للاستمتاع بالسحب والهواء الجبلي العليل وإطلالات بانورامية نادرة فوق ${city}.`,
    howEn: (lm, city) => `Head up early to ${lm} for cool mountain air, sweeping ridge views, and shifting clouds above ${city}.`,
    actsAr: ['مراقبة الإطلالات البانورامية والغيوم', 'جولة مشي متدرّجة على المسارات الآمنة', 'تذوّق مشروب ساخن أو شاي محلي فوق المرتفع', 'التقاط صور واسعة للمناظر الجبلية'],
    actsEn: ['Take in panoramic ridge and cloud views', 'Gentle hike along marked safe trails', 'Warm local tea break at the viewpoint', 'Wide-angle mountain photography'],
    tipAr: 'احملي سترة مقاومة للريح وحذاءً ثابتًا، فقد تنخفض الحرارة سريعًا فوق المرتفعات.',
    tipEn: 'Bring a windproof layer and sturdy shoes—ridge temperatures drop quickly after dusk.',
    entryAr: 'بعض القمم ومناطق التلفريك أو القطارات الجبلية تتطلب تذاكر؛ راجعي الطقس وحالة الطريق أولًا.',
    entryEn: 'Viewpoints, parks, or scenic rail routes may require tickets; verify road weather first.'
  }
};

// Complete 4 x 5 = 20 regional clusters, 66 curated cities, 200 unique iconic landmarks!
// Landmark tuple: [idSuffix (no hyphen!), wikiTitles[], commonsQuery, ar, en, kindAr, kindEn, cat, hours, fallbackLat, fallbackLon]
const CLUSTERS = {
  EG: [
    {
      id: 'EG-C1', ar: 'القاهرة الكبرى والفيوم', en: 'Greater Cairo & Fayoum', gateway: 'EG-CAI', tier: 1.0,
      cities: [
        ['EG-CAI', 'القاهرة', 'Cairo', 30.0444, 31.2357, [
          ['CAIP1', ['Khan_el-Khalili'], 'Khan el Khalili Cairo bazaar', 'خان الخليلي', 'Khan el-Khalili', 'بازار تاريخي', 'Historic Bazaar', 'bazaar', 2.5, 30.0475, 31.2622],
          ['CAIP2', ['Egyptian_Museum'], 'Egyptian Museum Tahrir Cairo', 'المتحف المصري بالتحرير', 'Egyptian Museum', 'متحف أثري', 'Museum', 'museum', 3.0, 30.0478, 31.2336],
          ['CAIP3', ['Al-Azhar_Park'], 'Al-Azhar Park Cairo', 'حديقة الأزهر', 'Al-Azhar Park', 'حديقة بانورامية', 'City Park', 'garden', 2.0, 30.0406, 31.2647],
          ['CAIP4', ['Cairo_Citadel', 'Mosque_of_Muhammad_Ali'], 'Cairo Citadel Saladin Egypt', 'قلعة صلاح الدين الأيوبي', 'Citadel of Saladin', 'قلعة تاريخية', 'Historic Citadel', 'heritage', 2.5, 30.0299, 31.2611]
        ]],
        ['EG-GIZ', 'الجيزة', 'Giza', 30.0131, 31.2089, [
          ['GIZP1', ['Great_Pyramid_of_Giza'], 'Great Pyramid Giza Sphinx Egypt', 'أهرامات الجيزة وأبو الهول', 'Giza Pyramids & Sphinx', 'أثر عالمي', 'World Wonder', 'heritage', 3.5, 29.9792, 31.1342],
          ['GIZP2', ['Grand_Egyptian_Museum'], 'Grand Egyptian Museum Giza', 'المتحف المصري الكبير', 'Grand Egyptian Museum', 'متحف عالمي', 'Museum', 'museum', 3.0, 29.9946, 31.1197],
          ['GIZP3', ['Saqqara', 'Pyramid_of_Djoser'], 'Saqqara Step Pyramid Djoser Egypt', 'هرم سقارة المدرج', 'Saqqara Step Pyramid', 'موقع أثري', 'Ancient Site', 'heritage', 2.5, 29.8713, 31.2164]
        ]],
        ['EG-FYM', 'الفيوم', 'Fayoum', 29.3084, 30.8428, [
          ['FYMP1', ['Wadi_El_Rayan'], 'Wadi El Rayan waterfalls Fayoum', 'شلالات وادي الريان', 'Wadi El Rayan Waterfalls', 'محمية وشلالات', 'Waterfalls Reserve', 'nature', 3.0, 29.1932, 30.4024],
          ['FYMP2', ['Tunis_Village', 'Lake_Qarun', 'Faiyum'], 'Tunis village Fayoum pottery Egypt', 'قرية تونس للفخار', 'Tunis Village', 'قرية فنية', 'Artisan Village', 'bazaar', 2.5, 29.3831, 30.5067],
          ['FYMP3', ['Wadi_El_Hitan'], 'Wadi El Hitan Whale Valley Egypt', 'وادي الحيتان', 'Wadi El Hitan', 'تراث عالمي', 'UNESCO Valley', 'desert', 3.0, 29.2722, 30.0442]
        ]]
      ]
    },
    {
      id: 'EG-C2', ar: 'الأقصر وأسوان ووادي النيل', en: 'Luxor–Aswan & Nile Valley', gateway: 'EG-LXR', tier: 1.15,
      cities: [
        ['EG-LXR', 'الأقصر', 'Luxor', 25.6872, 32.6396, [
          ['LXRP1', ['Karnak'], 'Karnak Temple Luxor columns', 'معابد الكرنك', 'Karnak Temple Complex', 'معبد أثري', 'Temple Complex', 'heritage', 3.0, 25.7188, 32.6573],
          ['LXRP2', ['Valley_of_the_Kings'], 'Valley of the Kings Luxor Egypt', 'وادي الملوك', 'Valley of the Kings', 'آثار فرعونية', 'Royal Tombs', 'heritage', 3.0, 25.7402, 32.6014],
          ['LXRP3', ['Luxor_Temple'], 'Luxor Temple night facade', 'معبد الأقصر', 'Luxor Temple', 'معبد أثري', 'Ancient Temple', 'heritage', 2.0, 25.6995, 32.6390],
          ['LXRP4', ['Mortuary_Temple_of_Hatshepsut'], 'Hatshepsut Temple Deir el-Bahari Luxor', 'معبد حتشبسوت', 'Temple of Hatshepsut', 'معبد جنائزي', 'Cliff Temple', 'heritage', 2.5, 25.7380, 32.6065]
        ]],
        ['EG-ASW', 'أسوان', 'Aswan', 24.0889, 32.8998, [
          ['ASWP1', ['Philae'], 'Philae Temple Aswan island', 'معبد فيلة', 'Philae Temple', 'معبد جزيرة', 'Island Temple', 'heritage', 2.5, 24.0253, 32.8842],
          ['ASWP2', ['Elephantine'], 'Elephantine Island Aswan Nile', 'جزيرة إلفنتين', 'Elephantine Island', 'جزيرة نوبية', 'River Island', 'waterfront', 2.0, 24.0894, 32.8878],
          ['ASWP3', ['Aswan_Dam'], 'Aswan High Dam Lake Nasser', 'السد العالي', 'Aswan High Dam', 'معلم هندسي', 'Landmark Dam', 'waterfront', 1.5, 23.9701, 32.8775],
          ['ASWP4', ['Nubian_Museum'], 'Nubian Museum Aswan Egypt', 'المتحف النوبي', 'Nubian Museum', 'متحف ثقافي', 'Cultural Museum', 'museum', 2.0, 24.0793, 32.8886]
        ]],
        ['EG-ABS', 'أبو سمبل', 'Abu Simbel', 22.3372, 31.6258, [
          ['ABSP1', ['Abu_Simbel'], 'Abu Simbel Great Temple facade', 'معبد أبو سمبل الكبير', 'Abu Simbel Great Temple', 'تراث عالمي', 'UNESCO Temple', 'heritage', 3.0, 22.3372, 31.6258],
          ['ABSP2', ['Nefertari', 'Hathor_temple_at_Abu_Simbel'], 'Temple of Hathor Nefertari Abu Simbel', 'معبد نفرتاري الصغير', 'Temple of Nefertari', 'معبد أثري', 'Rock Temple', 'heritage', 1.5, 22.3378, 31.6255]
        ]]
      ]
    },
    {
      id: 'EG-C3', ar: 'الإسكندرية والساحل الشمالي وسيوة', en: 'Alexandria, North Coast & Siwa', gateway: 'EG-ALX', tier: 1.05,
      cities: [
        ['EG-ALX', 'الإسكندرية', 'Alexandria', 31.2001, 29.9187, [
          ['ALXP1', ['Bibliotheca_Alexandrina'], 'Bibliotheca Alexandrina exterior', 'مكتبة الإسكندرية', 'Bibliotheca Alexandrina', 'مكتبة ومعرض', 'Library & Culture', 'museum', 2.5, 31.2089, 29.9092],
          ['ALXP2', ['Citadel_of_Qaitbay'], 'Citadel of Qaitbay Alexandria', 'قلعة قايتباي', 'Citadel of Qaitbay', 'قلعة بحرية', 'Sea Citadel', 'heritage', 2.0, 31.2139, 29.8856],
          ['ALXP3', ['Montaza_Palace'], 'Montaza Palace Alexandria gardens', 'حدائق قصر المنتزه', 'Montaza Palace Gardens', 'حدائق وقصر', 'Palace Gardens', 'garden', 2.5, 31.2886, 30.0156]
        ]],
        ['EG-ALM', 'العلمين', 'El Alamein', 30.8300, 28.9550, [
          ['ALMP1', ['El_Alamein', 'New_Alamein'], 'New Alamein City Egypt coast', 'كورنيش وبحيرات العلمين', 'El Alamein Corniche', 'واجهة ساحلية', 'Coastal Promenade', 'waterfront', 2.5, 30.8505, 28.9186],
          ['ALMP2', ['El_Alamein_War_Cemetery', 'El_Alamein_Military_Museum'], 'El Alamein War Memorial museum Egypt', 'متحف ونصب العلمين التاريخي', 'El Alamein Heritage Memorial', 'متحف ونصب', 'Historic Memorial', 'museum', 2.0, 30.8300, 28.9550]
        ]],
        ['EG-MUH', 'مرسى مطروح', 'Marsa Matrouh', 31.3543, 27.2373, [
          ['MUHP1', ['Ageeba_Beach', 'Marsa_Matruh'], 'Agiba Beach Marsa Matruh Egypt', 'شاطئ عجيبة', 'Ageeba Beach', 'شاطئ طبيعي', 'Scenic Beach', 'beach', 3.0, 31.4167, 27.0086],
          ['MUHP2', ['Rommel%27s_Beach', 'Marsa_Matruh'], 'Marsa Matruh turquoise sea lagoon', 'خليج وشاطئ روميل', 'Rommel’s Bay & Cove', 'خليج وشاطئ', 'Turquoise Cove', 'beach', 2.5, 31.3647, 27.2464]
        ]],
        ['EG-SIW', 'واحة سيوة', 'Siwa', 29.2032, 25.5195, [
          ['SIWP1', ['Shali'], 'Shali Fortress Siwa Oasis', 'قلعة شالي القديمة', 'Shali Fortress', 'أثر طيني', 'Mudbrick Citadel', 'desert', 2.0, 29.2031, 25.5195],
          ['SIWP2', ['Siwa_Oasis', 'Cleopatra%27s_Bath'], 'Cleopatra Spring Siwa Oasis Egypt', 'عين كليوباترا', 'Cleopatra Spring', 'عين طبيعية', 'Natural Spring', 'nature', 2.0, 29.1930, 25.5390],
          ['SIWP3', ['Oracle_of_Amun', 'Siwa_Oasis'], 'Temple of the Oracle Amun Siwa', 'معبد وحي آمون', 'Oracle Temple of Amun', 'أثر تاريخي', 'Oasis Temple', 'heritage', 2.0, 29.2044, 25.5453]
        ]]
      ]
    },
    {
      id: 'EG-C4', ar: 'جنوب سيناء', en: 'South Sinai', gateway: 'EG-SSH', tier: 1.25,
      cities: [
        ['EG-SSH', 'شرم الشيخ', 'Sharm El Sheikh', 27.9158, 34.3299, [
          ['SSHP1', ['Ras_Muhammad_National_Park'], 'Ras Mohammed National Park Egypt', 'محمية رأس محمد', 'Ras Mohammed National Park', 'محمية بحرية', 'Marine Park', 'beach', 3.5, 27.7289, 34.2533],
          ['SSHP2', ['Naama_Bay'], 'Naama Bay Sharm El Sheikh', 'خليج نعمة', 'Naama Bay', 'خليج وكورنيش', 'Bay Promenade', 'waterfront', 2.0, 27.9102, 34.3299],
          ['SSHP3', ['Tiran_Island', 'Strait_of_Tiran'], 'Tiran Island Red Sea reef', 'شعاب جزيرة تيران', 'Tiran Island Reefs', 'شعاب مرجانية', 'Coral Reefs', 'beach', 3.0, 27.9589, 34.5586]
        ]],
        ['EG-DHB', 'دهب', 'Dahab', 28.5091, 34.5136, [
          ['DHBP1', ['Blue_Hole_(Red_Sea)'], 'Blue Hole Dahab Red Sea', 'البلو هول بدهب', 'Dahab Blue Hole', 'شعاب وسنوركل', 'Reef & Snorkel', 'beach', 3.0, 28.5724, 34.5372],
          ['DHBP2', ['Dahab'], 'Dahab Red Sea promenade beach', 'ممشى دهب والمنارة', 'Dahab Lighthouse Promenade', 'ممشى بحري', 'Seaside Walk', 'waterfront', 2.0, 28.4992, 34.5162],
          ['DHBP3', ['Abu_Galum', 'Gulf_of_Aqaba'], 'Ras Abu Galum Dahab lagoon', 'محمية أبو جالوم', 'Ras Abu Galum Reserve', 'محمية ساحلية', 'Coastal Reserve', 'nature', 3.0, 28.6367, 34.5819]
        ]],
        ['EG-STC', 'سانت كاترين', 'St. Catherine', 28.5559, 33.9756, [
          ['STCP1', ['Saint_Catherine%27s_Monastery'], 'Saint Catherine Monastery Sinai', 'دير سانت كاترين', 'Saint Catherine’s Monastery', 'تراث عالمي', 'UNESCO Heritage', 'heritage', 2.5, 28.5559, 33.9756],
          ['STCP2', ['Mount_Sinai'], 'Mount Sinai Egypt sunrise summit', 'قمة جبل موسى', 'Mount Sinai', 'مسار جبلي', 'Mountain Peak', 'mountain', 3.5, 28.5392, 33.9750]
        ]],
        ['EG-NWB', 'نويبع', 'Nuweiba', 29.0468, 34.6634, [
          ['NWBP1', ['Colored_Canyon'], 'Colored Canyon Sinai Egypt', 'الوادي الملون', 'Colored Canyon', 'وادي صخري', 'Desert Canyon', 'desert', 3.0, 29.1156, 34.6331],
          ['NWBP2', ['Nuweiba'], 'Nuweiba Sinai beach castle coast', 'قلعة وساحل نويبع', 'Nuweiba Coast & Fort', 'ساحل هادئ', 'Quiet Coast', 'beach', 2.5, 29.0358, 34.6636]
        ]]
      ]
    },
    {
      id: 'EG-C5', ar: 'البحر الأحمر', en: 'Red Sea', gateway: 'EG-HRG', tier: 1.25,
      cities: [
        ['EG-HRG', 'الغردقة', 'Hurghada', 27.2579, 33.8116, [
          ['HRGP1', ['Giftun'], 'Giftun Island Hurghada turquoise beach', 'جزيرة الجفتون', 'Giftun Island', 'جزيرة وشاطئ', 'Island Beach', 'beach', 3.5, 27.2167, 33.9333],
          ['HRGP2', ['Hurghada'], 'Hurghada Marina boulevard boats', 'مارينا الغردقة', 'Hurghada Marina', 'مرسى وممشى', 'Harbor Marina', 'waterfront', 2.0, 27.2248, 33.8414],
          ['HRGP3', ['Hurghada_Grand_Aquarium', 'Red_Sea_Governorate'], 'Al Mina Mosque Hurghada Egypt', 'مسجد الميناء والمرفأ القديم', 'El Mina Mosque & Harbor', 'معلم معماري', 'Harbor Landmark', 'heritage', 1.5, 27.2275, 33.8439]
        ]],
        ['EG-ELG', 'الجونة', 'El Gouna', 27.3949, 33.6782, [
          ['ELGP1', ['El_Gouna'], 'El Gouna Abu Tig Marina Egypt', 'مارينا أبو تيج بالجونة', 'Abu Tig Marina', 'مرسى وبحيرات', 'Marina & Lagoons', 'waterfront', 2.5, 27.4050, 33.6811],
          ['ELGP2', ['El_Gouna', 'El_Gouna_Film_Festival'], 'El Gouna beach lagoon pier Egypt', 'شاطئ وممشى الزيتونة', 'Zeytouna Beach & Pier', 'شاطئ وممشى', 'Lagoon Beach', 'beach', 2.5, 27.4021, 33.6890],
          ['ELGP3', ['El_Gouna'], 'El Gouna Downtown Kafr Egypt', 'وسط مدينة كفر الجونة', 'Kafr El Gouna Downtown', 'ساحة ومقاهي', 'Town Center', 'bazaar', 2.0, 27.3921, 33.6793]
        ]],
        ['EG-MRM', 'مرسى علم', 'Marsa Alam', 25.0676, 34.8790, [
          ['MRMP1', ['Wadi_el-Gemal_National_Park'], 'Wadi El Gemal National Park Egypt', 'محمية وادي الجمال', 'Wadi El Gemal National Park', 'محمية طبيعية', 'National Park', 'nature', 3.5, 24.6667, 35.0667],
          ['MRMP2', ['Abu_Dabbab_Bay', 'Marsa_Alam'], 'Abu Dabbab Bay Marsa Alam sea', 'خليج أبو دباب', 'Abu Dabbab Bay', 'خليج وسلاحف', 'Turtle Bay', 'beach', 3.0, 25.3383, 34.7383],
          ['MRMP3', ['Dolphin_House_Reef', 'Red_Sea', 'Marsa_Alam'], 'Marsa Alam Red Sea coral reef', 'شعاب صمداي للدلافين', 'Samadai Dolphin Reef', 'محمية بحرية', 'Reef Reserve', 'beach', 3.0, 24.9833, 34.9833],
          ['MRMP4', ['Port_Ghalib'], 'Port Ghalib marina Egypt', 'مارينا بورت غالب', 'Port Ghalib Marina', 'مرسى ساحلي', 'Marina Walk', 'waterfront', 2.0, 25.5333, 34.6333]
        ]]
      ]
    }
  ],
  DZ: [
    {
      id: 'DZ-C1', ar: 'الجزائر العاصمة والساحل المتوسطي', en: 'Algiers & Mediterranean Coast', gateway: 'DZ-ALG', tier: 1.0,
      cities: [
        ['DZ-ALG', 'الجزائر العاصمة', 'Algiers', 36.7538, 3.0588, [
          ['ALGP1', ['Casbah_of_Algiers'], 'Casbah of Algiers old streets', 'قصبة الجزائر', 'Casbah of Algiers', 'تراث عالمي', 'UNESCO Quarter', 'heritage', 3.0, 36.7850, 3.0600],
          ['ALGP2', ['Maqam_Echahid'], 'Maqam Echahid Algiers monument', 'مقام الشهيد', 'Martyrs’ Memorial', 'معلم وطني', 'Monument', 'heritage', 1.5, 36.7458, 3.0697],
          ['ALGP3', ['Botanical_Garden_Hamma'], 'Jardin d Essai Hamma Algiers', 'حديقة التجارب الحامة', 'Hamma Botanical Garden', 'حديقة نباتية', 'Botanical Garden', 'garden', 2.5, 36.7483, 3.0764]
        ]],
        ['DZ-TIP', 'تيبازة', 'Tipaza', 36.5897, 2.4475, [
          ['TIPP1', ['Tipasa'], 'Tipasa Roman ruins Algeria sea', 'الآثار الرومانية بتيبازة', 'Tipasa Coastal Ruins', 'تراث عالمي', 'Sea Ruins', 'heritage', 3.0, 36.5936, 2.4414],
          ['TIPP2', ['Royal_Mausoleum_of_Mauretania'], 'Royal Mausoleum of Mauretania Algeria', 'الضريح الملكي الموريتاني', 'Royal Mausoleum of Mauretania', 'معلم أثري', 'Monument', 'heritage', 1.5, 36.5747, 2.5536]
        ]],
        ['DZ-BLD', 'البليدة', 'Blida', 36.4700, 2.8300, [
          ['BLDP1', ['Chrea_National_Park'], 'Chrea National Park cedar Algeria', 'مرتفعات الشريعة', 'Chréa National Park', 'محمية جبلية', 'Mountain Park', 'mountain', 3.0, 36.4258, 2.8767],
          ['BLDP2', ['Chiffa'], 'Gorges de la Chiffa Blida Algeria', 'مضيق الشفة والشلالات', 'Chiffa Gorge', 'وادي طبيعي', 'Scenic Gorge', 'nature', 2.0, 36.4333, 2.7500]
        ]],
        ['DZ-BJA', 'بجاية', 'Béjaïa', 36.7509, 5.0567, [
          ['BJAP1', ['Yemma_Gouraya'], 'Yemma Gouraya Bejaia Algeria', 'قمة يما قورايا', 'Yemma Gouraya Peak', 'جبل وإطلالة', 'Mountain Peak', 'mountain', 3.0, 36.7717, 5.0928],
          ['BJAP2', ['Cap_Carbon'], 'Cap Carbon lighthouse Bejaia', 'كاب كاربون', 'Cap Carbon Lighthouse', 'جرف ومنارة', 'Sea Cliff', 'nature', 2.0, 36.7764, 5.1072],
          ['BJAP3', ['B%C3%A9ja%C3%AFa'], 'Bejaia Algeria coast harbor', 'ميناء وسواحل بجاية', 'Béjaïa Waterfront', 'ميناء وساحل', 'Coastal Harbor', 'waterfront', 2.0, 36.7509, 5.0567]
        ]]
      ]
    },
    {
      id: 'DZ-C2', ar: 'الساحل الغربي والتراث الأندلسي', en: 'West Coast & Heritage', gateway: 'DZ-ORN', tier: 1.0,
      cities: [
        ['DZ-ORN', 'وهران', 'Oran', 35.6969, -0.6331, [
          ['ORNP1', ['Fort_of_Santa_Cruz,_Oran'], 'Fort Santa Cruz Oran Algeria', 'قلعة سانتا كروز', 'Santa Cruz Fortress', 'قلعة جبلية', 'Hilltop Fort', 'heritage', 2.5, 35.7097, -0.6644],
          ['ORNP2', ['Chapel_of_Santa_Cruz', 'Murdjadjo'], 'Chapel Santa Cruz Oran view', 'مرتفع مرجاجو والإطلالة', 'Murdjadjo Ridge Lookout', 'إطلالة بانورامية', 'Panoramic Ridge', 'mountain', 2.0, 35.7092, -0.6647],
          ['ORNP3', ['Oran'], 'Oran Algeria front de mer seafront', 'كورنيش وهران', 'Oran Waterfront', 'كورنيش وبحر', 'Seafront', 'waterfront', 2.0, 35.7041, -0.6489],
          ['ORNP4', ['Palais_du_Bey_(Oran)', 'Bey%27s_Palace,_Oran', 'Oran'], 'Bey Palace Oran Algeria', 'قصر الباي بوهران', 'Palace of the Bey', 'قصر تاريخي', 'Historic Palace', 'museum', 2.0, 35.7048, -0.6518]
        ]],
        ['DZ-TLM', 'تلمسان', 'Tlemcen', 34.8783, -1.3150, [
          ['TLMP1', ['Mansourah,_Tlemcen'], 'Mansourah minaret ruins Tlemcen', 'أطلال المنصورة', 'Mansourah Ruins', 'آثار تاريخية', 'Historic Ruins', 'heritage', 2.0, 34.8706, -1.3414],
          ['TLMP2', ['Tlemcen_National_Park'], 'Tlemcen National Park Lalla Setti', 'الحديقة الوطنية تلمسان', 'Tlemcen National Park', 'محمية طبيعية', 'Nature Park', 'nature', 3.0, 34.8622, -1.3094],
          ['TLMP3', ['Great_Mosque_of_Tlemcen'], 'Great Mosque of Tlemcen Algeria', 'المسجد الكبير بتلمسان', 'Great Mosque of Tlemcen', 'معلم معماري', 'Historic Mosque', 'heritage', 1.5, 34.8825, -1.3106]
        ]],
        ['DZ-MOS', 'مستغانم', 'Mostaganem', 35.9311, 0.0892, [
          ['MOSP1', ['Mostaganem'], 'Mostaganem Algeria coast', 'ساحل وكورنيش مستغانم', 'Mostaganem Corniche', 'ساحل وممشى', 'Coastal Walk', 'waterfront', 2.5, 35.9311, 0.0892],
          ['MOSP2', ['Mostaganem_Province'], 'Les Sablettes beach Mostaganem Algeria', 'شاطئ الصابلات مستغانم', 'Les Sablettes Beach', 'شاطئ رملي', 'Sandy Beach', 'beach', 2.5, 35.9480, 0.0680],
          ['MOSP3', ['Mostaganem', 'Mostaganem_Province'], 'Salamandre Mostaganem port Algeria', 'ممشى ومرفأ سلامندر', 'Salamandre Promenade', 'مرفأ بحري', 'Seaside Port', 'waterfront', 2.0, 35.9150, 0.0480]
        ]]
      ]
    },
    {
      id: 'DZ-C3', ar: 'الساحل الشرقي والجسور المعلّقة', en: 'East Coast & Bridges', gateway: 'DZ-CZL', tier: 1.0,
      cities: [
        ['DZ-CZL', 'قسنطينة', 'Constantine', 36.3650, 6.6147, [
          ['CZLP1', ['Sidi_M%27Cid_Bridge'], 'Sidi M Cid Bridge Constantine', 'جسر سيدي مسيد', 'Sidi M’Cid Bridge', 'جسر معلق', 'Suspension Bridge', 'heritage', 2.0, 36.3728, 6.6142],
          ['CZLP2', ['Palace_of_Ahmed_Bey'], 'Palace of Ahmed Bey Constantine', 'قصر أحمد باي', 'Ahmed Bey Palace', 'قصر عثماني', 'Historic Palace', 'museum', 2.0, 36.3676, 6.6119],
          ['CZLP3', ['Rhummel_River', 'El_Kantara_Bridge_(Constantine)'], 'Constantine Rhummel gorge bridges Algeria', 'مضيق وادي الرمال', 'Rhummel Gorge Viewpoint', 'وادي وجسور', 'Canyon View', 'nature', 2.0, 36.3688, 6.6189]
        ]],
        ['DZ-ANN', 'عنابة', 'Annaba', 36.9000, 7.7667, [
          ['ANNP1', ['Hippo_Regius'], 'Hippo Regius ruins Annaba Algeria', 'آثار هيبون التاريخية', 'Hippo Regius Ruins', 'مدينة أثرية', 'Ancient City', 'heritage', 2.5, 36.8819, 7.7447],
          ['ANNP2', ['Basilica_of_St_Augustine'], 'Basilica Saint Augustine Annaba hill', 'هضبة البازيليك البانورامية', 'Basilica Hill & Panorama', 'معلم تاريخي', 'Hilltop Landmark', 'heritage', 1.5, 36.8814, 7.7422],
          ['ANNP3', ['Annaba'], 'Annaba Algeria beach corniche', 'شاطئ وكورنيش عنابة', 'Annaba Corniche', 'شاطئ وكورنيش', 'Beachfront', 'beach', 2.5, 36.9150, 7.7667]
        ]],
        ['DZ-SKI', 'سكيكدة', 'Skikda', 36.8762, 6.9092, [
          ['SKIP1', ['Skikda'], 'Skikda Algeria harbor town', 'ميناء ووسط سكيكدة', 'Skikda Waterfront', 'ميناء وساحل', 'Coastal Town', 'waterfront', 2.0, 36.8762, 6.9092],
          ['SKIP2', ['Collo'], 'Collo Algeria turquoise bay peninsula', 'شبه جزيرة القل', 'Collo Peninsula', 'شواطئ وخلجان', 'Bay & Coves', 'beach', 3.0, 37.0056, 6.5719]
        ]],
        ['DZ-JIJ', 'جيجل', 'Jijel', 36.8206, 5.7667, [
          ['JIJP1', ['Taza_National_Park'], 'Taza National Park caves Jijel', 'كهوف وحديقة تازة', 'Taza National Park', 'محمية وكهوف', 'Coastal Park', 'nature', 3.0, 36.6800, 5.6100],
          ['JIJP2', ['Jijel'], 'Jijel Algeria corniche coast', 'كورنيش وجزر جيجل', 'Jijel Corniche', 'ساحل وصخور', 'Scenic Coast', 'beach', 2.5, 36.8206, 5.7667]
        ]]
      ]
    },
    {
      id: 'DZ-C4', ar: 'واحات الصحراء', en: 'Sahara Oases', gateway: 'DZ-BKS', tier: 1.15,
      cities: [
        ['DZ-BKS', 'بسكرة', 'Biskra', 34.8500, 5.7333, [
          ['BKSP1', ['Biskra'], 'Biskra palm oasis Algeria', 'بساتين نخيل بسكرة', 'Biskra Palm Groves', 'واحة نخيل', 'Palm Oasis', 'nature', 2.5, 34.8500, 5.7333],
          ['BKSP2', ['El_Kantara,_Algeria'], 'El Kantara gorge Biskra Algeria', 'مضيق القنطرة', 'El Kantara Desert Gate', 'مضيق طبيعي', 'Desert Pass', 'desert', 2.0, 35.2239, 5.7061],
          ['BKSP3', ['Ghoufi'], 'Ghoufi canyon balconies Algeria', 'شرفات غوفي الصخرية', 'Ghoufi Canyon Balconies', 'وادي تراثي', 'Oasis Canyon', 'desert', 3.0, 35.0489, 6.1681]
        ]],
        ['DZ-GHR', 'غرداية', 'Ghardaïa', 32.4909, 3.6735, [
          ['GHRP1', ['M%27zab'], 'Mzab Valley Ghardaia Algeria', 'قصور وادي مزاب', 'M’zab Valley', 'تراث عالمي', 'UNESCO Oasis', 'heritage', 3.0, 32.4900, 3.6700],
          ['GHRP2', ['Gharda%C3%AFa'], 'Ghardaia market square Algeria', 'سوق وساحة غرداية', 'Ghardaïa Market Square', 'سوق تقليدي', 'Oasis Bazaar', 'bazaar', 2.0, 32.4892, 3.6735],
          ['GHRP3', ['Beni_Isguen'], 'Beni Isguen Ghardaia Algeria', 'واحة بني يزقن', 'Beni Isguen Walled Town', 'قرية تاريخية', 'Historic Ksar', 'heritage', 2.5, 32.4733, 3.6967],
          ['GHRP4', ['El_Atteuf'], 'El Atteuf Mzab Algeria', 'بلدة العطف العتيقة', 'El Atteuf Old Town', 'بلدة تراثية', 'Old Oasis Town', 'heritage', 2.0, 32.4775, 3.7486]
        ]],
        ['DZ-TIM', 'تيميمون', 'Timimoun', 29.2639, 0.2306, [
          ['TIMP1', ['Timimoun'], 'Timimoun red oasis architecture Algeria', 'الواحة الحمراء تيميمون', 'Timimoun Red Ksar', 'واحة حمراء', 'Red Oasis', 'desert', 3.0, 29.2639, 0.2306],
          ['TIMP2', ['Sebkha_de_Timimoun', 'Gourara'], 'Timimoun Sahara dunes sebkha Algeria', 'سبخة وكثبان تيميمون', 'Sebkha & Dunes', 'صحراء وكثبان', 'Salt Flats & Dunes', 'desert', 3.0, 29.2800, 0.1600],
          ['TIMP3', ['Foggara', 'Timimoun'], 'oasis palm grove Algeria foggara', 'بساتين النخيل والفغارة', 'Palmeraie & Foggara Canals', 'تراث مائي', 'Oasis Irrigation', 'nature', 2.0, 29.2520, 0.2150]
        ]]
      ]
    },
    {
      id: 'DZ-C5', ar: 'أعماق الصحراء الكبرى', en: 'Deep Desert', gateway: 'DZ-TMN', tier: 1.45,
      cities: [
        ['DZ-TMN', 'تمنراست', 'Tamanrasset', 22.7850, 5.5228, [
          ['TMNP1', ['Hoggar_Mountains'], 'Hoggar Mountains Algeria desert', 'جبال الهقار', 'Hoggar Mountains', 'سلسلة جبلية', 'Highland Desert', 'desert', 3.5, 23.2833, 5.5333],
          ['TMNP2', ['Assekrem'], 'Assekrem sunrise Hoggar Algeria', 'هضبة أسكرم عند الشروق', 'Assekrem Plateau', 'قمة بانورامية', 'Sunrise Plateau', 'mountain', 3.0, 23.2719, 5.6319],
          ['TMNP3', ['Tamanrasset'], 'Tamanrasset Algeria desert town', 'سوق تمنراست التقليدي', 'Tamanrasset Market', 'مدينة وسوق', 'Oasis Market', 'bazaar', 2.0, 22.7850, 5.5228],
          ['TMNP4', ['Mount_Ilaman', 'Tahat'], 'Mount Tahat Hoggar Algeria', 'قمة جبال تاهات وإيلامان', 'Tahat & Ilaman Peaks', 'قمة بركانية', 'Volcanic Peak', 'mountain', 3.5, 23.2889, 5.5333],
          ['TMNP5', ['Abalessa'], 'Tin Hinan tomb Abalessa Algeria', 'ضريح تينهنان بأباليسا', 'Tin Hinan Monument', 'معلم أثري', 'Historic Tomb', 'heritage', 2.0, 22.8856, 4.8556]
        ]],
        ['DZ-DNT', 'جانت', 'Djanet', 24.5542, 9.4840, [
          ['DNTP1', ['Tassili_n%27Ajjer'], 'Tassili n Ajjer rock formations Algeria', 'هضبة طاسيلي ناجر', 'Tassili n’Ajjer', 'تراث عالمي', 'UNESCO Park', 'desert', 3.5, 25.1667, 8.1667],
          ['DNTP2', ['Sefar'], 'Sefar Tassili rock art Algeria', 'مدينة سيفار الصخرية', 'Sefar Rock Citadel', 'تشكيلات صخرية', 'Rock Art Site', 'desert', 3.5, 24.6639, 9.6039],
          ['DNTP3', ['Essendilene'], 'Essendilene canyon oasis Djanet Algeria', 'وادي وواحة إسنديلن', 'Essendilene Oasis Canyon', 'واحة ووادي', 'Oasis Canyon', 'nature', 3.0, 25.4300, 9.2100],
          ['DNTP4', ['Erg_Admer'], 'Erg Admer sand dunes Djanet Algeria', 'كثبان عرق أدمر الذهبية', 'Erg Admer Dunes', 'كثبان ذهبية', 'Golden Dunes', 'desert', 3.0, 24.4800, 9.3200],
          ['DNTP5', ['Djanet'], 'Djanet oasis palm trees Algeria', 'واحة جانت وبساتينها', 'Djanet Oasis', 'واحة صحراوية', 'Desert Oasis', 'nature', 2.0, 24.5542, 9.4840]
        ]]
      ]
    }
  ],
  IN: [
    {
      id: 'IN-C1', ar: 'المثلث الذهبي وراجستان', en: 'Golden Triangle & Rajasthan', gateway: 'IN-DEL', tier: 1.15,
      cities: [
        ['IN-DEL', 'دلهي', 'Delhi', 28.6139, 77.2090, [
          ['DELP1', ['Red_Fort'], 'Red Fort Delhi India facade', 'القلعة الحمراء', 'Red Fort', 'تراث عالمي', 'UNESCO Fort', 'heritage', 2.5, 28.6562, 77.2410],
          ['DELP2', ['Humayun%27s_Tomb'], 'Humayun Tomb Delhi garden', 'ضريح همايون', 'Humayun’s Tomb', 'حدائق وآثار', 'Heritage Garden', 'garden', 2.0, 28.5933, 77.2507]
        ]],
        ['IN-AGR', 'أغرا', 'Agra', 27.1767, 78.0081, [
          ['AGRP1', ['Taj_Mahal'], 'Taj Mahal Agra reflection India', 'تاج محل', 'Taj Mahal', 'أثر عالمي', 'World Wonder', 'heritage', 3.0, 27.1751, 78.0421],
          ['AGRP2', ['Agra_Fort'], 'Agra Fort red sandstone India', 'قلعة أغرا', 'Agra Fort', 'قلعة تاريخية', 'Historic Fort', 'heritage', 2.0, 27.1795, 78.0211]
        ]],
        ['IN-JAI', 'جايبور', 'Jaipur', 26.9124, 75.7873, [
          ['JAIP1', ['Hawa_Mahal'], 'Hawa Mahal Jaipur pink facade', 'هاوا محل (قصر الرياح)', 'Hawa Mahal', 'قصر تاريخي', 'Pink Palace', 'heritage', 1.5, 26.9239, 75.8267],
          ['JAIP2', ['Amber_Fort'], 'Amber Fort Jaipur Amer lake', 'قلعة عامر', 'Amber Fort', 'قلعة جبلية', 'Hill Fort', 'heritage', 3.0, 26.9855, 75.8513]
        ]],
        ['IN-JOD', 'جودبور', 'Jodhpur', 26.2389, 73.0243, [
          ['JODP1', ['Mehrangarh'], 'Mehrangarh Fort Jodhpur blue city', 'قلعة مهرانجاره', 'Mehrangarh Fort', 'قلعة شاهقة', 'Citadel Fort', 'heritage', 3.0, 26.2979, 73.0189],
          ['JODP2', ['Umaid_Bhawan_Palace'], 'Umaid Bhawan Palace Jodhpur India', 'قصر أوميد بهاوان', 'Umaid Bhawan Palace', 'قصر ومتحف', 'Royal Palace', 'museum', 2.0, 26.2809, 73.0470]
        ]],
        ['IN-UDR', 'أودايبور', 'Udaipur', 24.5854, 73.7125, [
          ['UDRP1', ['Lake_Pichola'], 'Lake Pichola Udaipur sunset boat', 'بحيرة بيكولا', 'Lake Pichola', 'بحيرة وقصور', 'Lakefront', 'waterfront', 2.5, 24.5719, 73.6790],
          ['UDRP2', ['City_Palace,_Udaipur'], 'City Palace Udaipur lake India', 'قصر مدينة أودايبور', 'City Palace Udaipur', 'قصر ملكي', 'Palace Complex', 'museum', 2.5, 24.5764, 73.6835]
        ]]
      ]
    },
    {
      id: 'IN-C2', ar: 'قنوات كيرالا وتلال الشاي', en: 'Kerala Backwaters', gateway: 'IN-COK', tier: 1.15,
      cities: [
        ['IN-COK', 'كوتشي', 'Kochi', 9.9312, 76.2673, [
          ['COKP1', ['Fort_Kochi'], 'Fort Kochi heritage street Kerala', 'فورت كوتشي', 'Fort Kochi', 'حي ساحلي', 'Coastal Quarter', 'heritage', 2.5, 9.9658, 76.2421],
          ['COKP2', ['Chinese_fishing_nets'], 'Chinese fishing nets Fort Kochi sunset', 'شباك الصيد التقليدية', 'Chinese Fishing Nets', 'معلم بحري', 'Historic Harbor', 'waterfront', 1.5, 9.9689, 76.2426],
          ['COKP3', ['Mattancherry_Palace'], 'Mattancherry Palace Kochi Kerala', 'قصر ماتانشيري', 'Mattancherry Palace', 'قصر ومتحف', 'Heritage Museum', 'museum', 1.5, 9.9581, 76.2594]
        ]],
        ['IN-MUN', 'مونار', 'Munnar', 10.0889, 77.0595, [
          ['MUNP1', ['Munnar'], 'Munnar tea plantations Kerala hills', 'مزارع الشاي في مونار', 'Munnar Tea Gardens', 'جبال وشاي', 'Tea Hills', 'mountain', 3.0, 10.0889, 77.0595],
          ['MUNP2', ['Eravikulam_National_Park'], 'Eravikulam National Park Munnar', 'محمية إيرافيكولام', 'Eravikulam National Park', 'محمية جبلية', 'National Park', 'nature', 3.0, 10.1667, 77.0333],
          ['MUNP3', ['Mattupetty_Dam'], 'Mattupetty Dam lake Munnar Kerala', 'سد وبحيرة ماتوبيتي', 'Mattupetty Dam & Lake', 'بحيرة وجبال', 'Mountain Lake', 'waterfront', 2.0, 10.1069, 77.1244],
          ['MUNP4', ['Top_Station'], 'Top Station Munnar cloud viewpoint', 'قمة توب ستيشن', 'Top Station Viewpoint', 'إطلالة سحابية', 'Cloud Ridge', 'mountain', 2.0, 10.1258, 77.2469]
        ]],
        ['IN-ALL', 'أليبي', 'Alleppey', 9.4981, 76.3388, [
          ['ALLP1', ['Kerala_backwaters'], 'Alleppey Kerala backwaters houseboat', 'قنوات أليبي المائية', 'Alleppey Backwaters', 'قوارب وقنوات', 'Backwaters Cruise', 'waterfront', 3.5, 9.4981, 76.3388],
          ['ALLP2', ['Alappuzha_Beach'], 'Alappuzha Beach old pier Kerala', 'شاطئ ومرفأ أليبي', 'Alleppey Beach & Pier', 'شاطئ ومرفأ', 'Beach & Pier', 'beach', 2.0, 9.4926, 76.3177],
          ['ALLP3', ['Vembanad'], 'Vembanad Lake Kerala palm lagoon', 'بحيرة فيمباناد', 'Vembanad Lake', 'بحيرة طبيعية', 'Lagoon Lake', 'nature', 2.5, 9.5916, 76.4044]
        ]]
      ]
    },
    {
      id: 'IN-C3', ar: 'الساحل الغربي وآثار هامبي', en: 'West Coast & Ruins', gateway: 'IN-BOM', tier: 1.25,
      cities: [
        ['IN-BOM', 'مومباي', 'Mumbai', 19.0760, 72.8777, [
          ['BOMP1', ['Gateway_of_India'], 'Gateway of India Mumbai harbor', 'بوابة الهند', 'Gateway of India', 'معلم بحري', 'Historic Arch', 'heritage', 1.5, 18.9220, 72.8347],
          ['BOMP2', ['Marine_Drive,_Mumbai'], 'Marine Drive Mumbai bay promenade', 'مارين درايف', 'Marine Drive Promenade', 'كورنيش بحري', 'Bay Promenade', 'waterfront', 2.0, 18.9430, 72.8235],
          ['BOMP3', ['Chhatrapati_Shivaji_Terminus'], 'Chhatrapati Shivaji Terminus Mumbai', 'محطة شاتراباتي شيفاجي التاريخية', 'Chhatrapati Shivaji Terminus', 'تراث عالمي', 'UNESCO Heritage', 'heritage', 1.5, 18.9400, 72.8356]
        ]],
        ['IN-GOA', 'غوا', 'Goa', 15.2993, 74.1240, [
          ['GOAP1', ['Palolem_Beach'], 'Palolem Beach Goa palm bay', 'شاطئ بالوليم', 'Palolem Beach', 'شاطئ استوائي', 'Palm Beach', 'beach', 3.0, 15.0100, 74.0233],
          ['GOAP2', ['Old_Goa'], 'Old Goa heritage architecture India', 'البلدة القديمة غوا', 'Old Goa Heritage', 'تراث عالمي', 'UNESCO Quarter', 'heritage', 2.5, 15.5009, 73.9116],
          ['GOAP3', ['Chapora_Fort'], 'Chapora Fort Goa cliff view', 'قلعة شابورا البحرية', 'Chapora Fort', 'قلعة ساحلية', 'Cliff Fort', 'heritage', 1.5, 15.6061, 73.7364],
          ['GOAP4', ['Dudhsagar_Falls'], 'Dudhsagar Falls Goa India', 'شلالات دودهساغار', 'Dudhsagar Waterfalls', 'شلالات وغابة', 'Forest Waterfall', 'nature', 3.5, 15.3144, 74.3144]
        ]],
        ['IN-HMP', 'هامبي', 'Hampi', 15.3350, 76.4600, [
          ['HMPP1', ['Hampi'], 'Hampi ruins Karnataka boulders India', 'آثار هامبي الحجرية', 'Hampi Stone Ruins', 'تراث عالمي', 'UNESCO Ruins', 'heritage', 3.5, 15.3350, 76.4600],
          ['HMPP2', ['Virupaksha_Temple,_Hampi'], 'Hampi bazaar historic complex Karnataka', 'مجمع وسوق هامبي الأثري', 'Hampi Historic Complex', 'موقع تراثي', 'Heritage Complex', 'heritage', 2.0, 15.3350, 76.4590],
          ['HMPP3', ['Vittala_Temple', 'Tungabhadra_River'], 'Vittala stone chariot Hampi India', 'فناء العربة الحجرية بهامبي', 'Vittala Courtyard & Chariot', 'تحفة معمارية', 'Stone Monument', 'heritage', 2.5, 15.3418, 76.4750]
        ]]
      ]
    },
    {
      id: 'IN-C4', ar: 'تراث الشمال وتلال الهيمالايا', en: 'North Heritage & Hills', gateway: 'IN-AMR', tier: 1.05,
      cities: [
        ['IN-AMR', 'أمريتسار', 'Amritsar', 31.6340, 74.8723, [
          ['AMRP1', ['Golden_Temple'], 'Golden Temple Amritsar pool India', 'المعبد الذهبي بأمريتسار', 'Golden Temple Complex', 'معلم ثقافي', 'Historic Complex', 'heritage', 2.5, 31.6200, 74.8765],
          ['AMRP2', ['Jallianwala_Bagh'], 'Jallianwala Bagh memorial Amritsar', 'حديقة جاليانوالا', 'Jallianwala Bagh', 'حديقة تذكارية', 'Memorial Garden', 'garden', 1.5, 31.6206, 74.8801],
          ['AMRP3', ['Wagah'], 'Wagah border ceremony Amritsar India', 'ساحة واغاه الحدودية', 'Wagah Border Promenade', 'معلم ثقافي', 'Cultural Plaza', 'waterfront', 2.0, 31.6047, 74.5731]
        ]],
        ['IN-SML', 'شيملا', 'Shimla', 31.1048, 77.1734, [
          ['SMLP1', ['The_Ridge,_Shimla'], 'The Ridge Shimla Himachal India', 'ممشى ذا ريدج شيملا', 'The Ridge Shimla', 'ممشى جبلي', 'Hill Promenade', 'mountain', 2.5, 31.1044, 77.1753],
          ['SMLP2', ['Mall_Road,_Shimla'], 'Mall Road Shimla town hills', 'شارع مول رود شيملا', 'Mall Road Shimla', 'سوق وممشى', 'Hill Bazaar', 'bazaar', 2.0, 31.1036, 77.1724],
          ['SMLP3', ['Kalka%E2%80%93Shimla_Railway'], 'Kalka Shimla railway bridge train', 'قطار شيملا الجبلي', 'Kalka–Shimla Railway', 'تراث عالمي', 'Mountain Rail', 'mountain', 3.0, 31.1041, 77.1636],
          ['SMLP4', ['Jakhoo'], 'Jakhoo hill pine forest Shimla', 'تلة وغابة جاخو', 'Jakhoo Hilltop Forest', 'غابة وإطلالة', 'Forest Ridge', 'nature', 2.0, 31.1011, 77.1844]
        ]],
        ['IN-RSH', 'ريشيكيش', 'Rishikesh', 30.0869, 78.2676, [
          ['RSHP1', ['Lakshman_Jhula'], 'Lakshman Jhula bridge Rishikesh river', 'جسر لاكشمان جولا', 'Lakshman Jhula', 'جسر معلق', 'River Bridge', 'waterfront', 2.0, 30.1258, 78.3292],
          ['RSHP2', ['Ram_Jhula'], 'Ram Jhula Rishikesh Ganges view', 'جسر رام جولا', 'Ram Jhula Crossing', 'جسر نهري', 'Footbridge', 'waterfront', 1.5, 30.1235, 78.3137],
          ['RSHP3', ['Triveni_Ghat'], 'Triveni Ghat Rishikesh river evening', 'ضفة تريفيني النهرية', 'Triveni Riverfront', 'ضفة نهرية', 'Riverfront Steps', 'waterfront', 2.0, 30.1051, 78.2994]
        ]]
      ]
    },
    {
      id: 'IN-C5', ar: 'ثقافة الشرق وتلال الشاي', en: 'East Culture & Tea', gateway: 'IN-CCU', tier: 1.1,
      cities: [
        ['IN-CCU', 'كولكاتا', 'Kolkata', 22.5726, 88.3639, [
          ['CCUP1', ['Victoria_Memorial,_Kolkata'], 'Victoria Memorial Kolkata India', 'نصب فيكتوريا التذكاري', 'Victoria Memorial', 'متحف وحديقة', 'Museum & Garden', 'museum', 2.5, 22.5448, 88.3426],
          ['CCUP2', ['Howrah_Bridge'], 'Howrah Bridge Kolkata Hooghly river', 'جسر هاوراه', 'Howrah Bridge', 'جسر تاريخي', 'River Bridge', 'waterfront', 1.5, 22.5851, 88.3468],
          ['CCUP3', ['Indian_Museum'], 'Indian Museum Kolkata facade', 'المتحف الهندي', 'Indian Museum Kolkata', 'متحف عريق', 'Museum', 'museum', 2.5, 22.5579, 88.3511],
          ['CCUP4', ['Prinsep_Ghat'], 'Prinsep Ghat Kolkata Hooghly sunset', 'ضفة برينسيب غات', 'Prinsep Ghat', 'ممشى نهري', 'River Promenade', 'waterfront', 1.5, 22.5553, 88.3324]
        ]],
        ['IN-DAR', 'دارجيلينغ', 'Darjeeling', 27.0410, 88.2663, [
          ['DARP1', ['Darjeeling_Himalayan_Railway'], 'Darjeeling Himalayan Railway steam train', 'قطار الهيمالايا دارجيلينغ', 'Darjeeling Toy Train', 'تراث عالمي', 'Mountain Rail', 'mountain', 3.0, 27.0436, 88.2624],
          ['DARP2', ['Tiger_Hill,_Darjeeling'], 'Tiger Hill Darjeeling sunrise mountains', 'قمة تايغر هيل', 'Tiger Hill Sunrise', 'قمة وإطلالة', 'Sunrise Peak', 'mountain', 2.5, 26.9936, 88.2889],
          ['DARP3', ['Darjeeling_tea', 'Happy_Valley_Tea_Estate'], 'Darjeeling tea estate green hills', 'مزارع وتلال دارجيلينغ', 'Darjeeling Tea Estates', 'مزارع شاي', 'Tea Gardens', 'nature', 2.5, 27.0528, 88.2500]
        ]],
        ['IN-VAR', 'فاراناسي', 'Varanasi', 25.3176, 82.9739, [
          ['VARP1', ['Ghats_in_Varanasi'], 'Varanasi ghats Ganges river boats', 'ضفاف غانغا التاريخية', 'Varanasi River Ghats', 'ضفاف تاريخية', 'River Ghats', 'waterfront', 2.5, 25.3075, 83.0104],
          ['VARP2', ['Sarnath'], 'Sarnath Dhamek Stupa Varanasi India', 'حديقة سارناث الأثرية', 'Sarnath Archaeological Park', 'آثار وحديقة', 'Heritage Park', 'heritage', 2.5, 25.3811, 83.0214],
          ['VARP3', ['Ramnagar_Fort'], 'Ramnagar Fort Varanasi river India', 'قلعة رامناغار', 'Ramnagar Fort', 'قلعة نهرية', 'River Fort', 'heritage', 2.0, 25.2697, 83.0258]
        ]]
      ]
    }
  ],
  BD: [
    {
      id: 'BD-C1', ar: 'تراث دكا وسونارغاون', en: 'Dhaka Heritage', gateway: 'BD-DAC', tier: 1.0,
      cities: [
        ['BD-DAC', 'دكا', 'Dhaka', 23.8103, 90.4125, [
          ['DACP1', ['Lalbagh_Fort'], 'Lalbagh Fort Dhaka Bangladesh', 'قلعة لالباغ', 'Lalbagh Fort', 'قلعة تاريخية', 'Historic Fort', 'heritage', 2.0, 23.7196, 90.3881],
          ['DACP2', ['Ahsan_Manzil'], 'Ahsan Manzil pink palace Dhaka', 'قصر إحسان منزل', 'Ahsan Manzil', 'قصر ومتحف', 'Pink Palace', 'museum', 2.0, 23.7086, 90.4060],
          ['DACP3', ['Hatirjheel'], 'Hatirjheel lake bridge Dhaka evening', 'بحيرة هاتيرجيل', 'Hatirjheel Waterfront', 'بحيرة وممشى', 'Lake Promenade', 'waterfront', 1.5, 23.7689, 90.4090],
          ['DACP4', ['Jatiya_Sangsad_Bhaban'], 'Jatiya Sangsad Bhaban Dhaka Parliament', 'مبنى البرلمان الوطني', 'National Parliament Building', 'تحفة معمارية', 'Modern Architecture', 'heritage', 1.5, 23.7623, 90.3786]
        ]],
        ['BD-SNL', 'سونارغاون', 'Sonargaon', 23.6460, 90.5989, [
          ['SNLP1', ['Panam_Nagar'], 'Panam Nagar Sonargaon Bangladesh', 'مدينة بانام التاريخية', 'Panam City', 'مدينة أثرية', 'Historic Street', 'heritage', 2.5, 23.6517, 90.6011],
          ['SNLP2', ['Sonargaon'], 'Sonargaon Folk Art Museum Bangladesh', 'متحف الفنون الشعبية بسونارغاون', 'Sonargaon Folk Art Museum', 'متحف وحديقة', 'Folk Museum', 'museum', 2.0, 23.6458, 90.5989],
          ['SNLP3', ['Goaldi_Mosque'], 'Goaldi Mosque Sonargaon Bangladesh', 'مسجد غوالدي التاريخي', 'Goaldi Historic Mosque', 'مسجد أثري', 'Historic Mosque', 'heritage', 1.5, 23.6556, 90.6069]
        ]],
        ['BD-TKL', 'تانغايل', 'Tangail', 24.2513, 89.9167, [
          ['TKLP1', ['Tangail_saree'], 'Tangail handloom weaving Bangladesh', 'قرى نسيج تانغايل', 'Tangail Handloom Villages', 'حرف وتراث', 'Craft Village', 'bazaar', 2.5, 24.2360, 89.9120],
          ['TKLP2', ['Mohera_Zamindar_Bari'], 'Mohera Zamindar Bari Tangail Bangladesh', 'قصر موهيرا التراثي', 'Mohera Heritage Mansion', 'قصر وحديقة', 'Heritage Mansion', 'museum', 2.0, 24.1394, 90.0258],
          ['TKLP3', ['Atia_Mosque'], 'Atia Mosque Tangail Bangladesh', 'مسجد آتيا التاريخي', 'Atia Heritage Mosque', 'معلم معماري', 'Historic Mosque', 'heritage', 1.5, 24.1972, 89.9125]
        ]]
      ]
    },
    {
      id: 'BD-C2', ar: 'الساحل وتلال شيتاغونغ', en: 'Coast & Hill Tracts', gateway: 'BD-CGP', tier: 1.2,
      cities: [
        ['BD-CGP', 'شيتاغونغ', 'Chattogram', 22.3569, 91.7832, [
          ['CGPP1', ['Patenga'], 'Patenga Beach Chattogram Bangladesh', 'شاطئ باتينغا', 'Patenga Beach', 'شاطئ بحري', 'Sea Beach', 'beach', 2.0, 22.2358, 91.7917],
          ['CGPP2', ['Foy%27s_Lake'], 'Foys Lake Chittagong Bangladesh', 'بحيرة فويز', 'Foy’s Lake', 'بحيرة وحدائق', 'Hill Lake', 'waterfront', 2.5, 22.3694, 91.7942],
          ['CGPP3', ['Chittagong_War_Cemetery'], 'Chittagong War Cemetery garden Bangladesh', 'تلة وحدائق شيتاغونغ التراثية', 'Chattogram Heritage Garden', 'حديقة تذكارية', 'Memorial Garden', 'garden', 1.5, 22.3586, 91.8158]
        ]],
        ['BD-BND', 'باندربان', 'Bandarban', 22.1953, 92.2184, [
          ['BNDP1', ['Nilachal'], 'Nilachal Bandarban clouds Bangladesh', 'إطلالة نيلاشال الجبلية', 'Nilachal Cloud Viewpoint', 'قمة وإطلالة', 'Mountain View', 'mountain', 2.5, 22.1642, 92.2131],
          ['BNDP2', ['Nilgiri_(Bandarban)'], 'Nilgiri Bandarban hill clouds', 'مرتفعات نيلغيري الجبلية', 'Nilgiri Mountain Ridge', 'مرتفع جبلي', 'Cloud Ridge', 'mountain', 3.0, 21.9114, 92.3264]
        ]],
        ['BD-CXB', 'كوكس بازار', 'Cox’s Bazar', 21.4272, 92.0058, [
          ['CXBP1', ['Cox%27s_Bazar_Beach'], 'Coxs Bazar sea beach sunset Bangladesh', 'شاطئ كوكس بازار', 'Cox’s Bazar Beach', 'أطول شاطئ طبيعي', 'Sea Beach', 'beach', 3.5, 21.4272, 91.9700],
          ['CXBP2', ['Inani_Beach'], 'Inani Beach rocks Coxs Bazar Bangladesh', 'شاطئ إيناني المرجاني', 'Inani Beach', 'شاطئ صخري', 'Coral Beach', 'beach', 2.5, 21.2194, 92.0497],
          ['CXBP3', ['Himchari_National_Park'], 'Himchari waterfall hill Coxs Bazar', 'هيمتشاري والشلال', 'Himchari Cliff & Falls', 'محمية وشلال', 'Cliff Park', 'nature', 2.0, 21.3564, 92.0258]
        ]],
        ['BD-STM', 'جزيرة سانت مارتن', 'Saint Martin’s Island', 20.6279, 92.3231, [
          ['STMP1', ['St._Martin%27s_Island'], 'Saint Martins Island Bangladesh coral', 'جزيرة سانت مارتن', 'Saint Martin’s Island', 'جزيرة مرجانية', 'Coral Island', 'beach', 3.5, 20.6279, 92.3231],
          ['STMP2', ['Chera_Dwip'], 'Chera Dwip Saint Martin Bangladesh', 'جزيرة تشيرا دويب المرجانية', 'Chera Dwip Islet', 'شعاب ومياه صافية', 'Reef Islet', 'beach', 2.5, 20.5789, 92.3389]
        ]]
      ]
    },
    {
      id: 'BD-C3', ar: 'حدائق الشاي والشلالات', en: 'Tea & Waterfalls', gateway: 'BD-SYL', tier: 1.05,
      cities: [
        ['BD-SYL', 'سيلهيت', 'Sylhet', 24.8949, 91.8687, [
          ['SYLP1', ['Ratargul_Swamp_Forest'], 'Ratargul Swamp Forest Sylhet boat', 'غابة راترغول المائية', 'Ratargul Swamp Forest', 'غابة قوارب', 'Swamp Forest', 'nature', 3.0, 25.0114, 91.9258],
          ['SYLP2', ['Lalakhal'], 'Lalakhal emerald river Sylhet Bangladesh', 'نهر لالاخال الزمردي', 'Lalakhal River', 'نهر وتلال', 'Emerald River', 'waterfront', 2.5, 25.1097, 92.1825],
          ['SYLP3', ['Keane_Bridge'], 'Keane Bridge Surma river Sylhet', 'جسر كين وكورنيش سورما', 'Keane Bridge & Riverfront', 'جسر وكورنيش', 'Historic Bridge', 'waterfront', 1.5, 24.8886, 91.8683]
        ]],
        ['BD-SMG', 'سريمانغال', 'Sreemangal', 24.3065, 91.7296, [
          ['SMGP1', ['Lawachara_National_Park'], 'Lawachara National Park Sreemangal', 'محمية لاواتشارا المطيرة', 'Lawachara Rainforest', 'محمية استوائية', 'Rainforest Park', 'nature', 3.0, 24.3264, 91.7875],
          ['SMGP2', ['Madhabpur_Lake'], 'Madhabpur Lake tea garden Sreemangal', 'بحيرة مادهاببور وسط الشاي', 'Madhabpur Tea Lake', 'بحيرة وشاي', 'Tea Lake', 'waterfront', 2.5, 24.2650, 91.8550],
          ['SMGP3', ['Hum_Hum_waterfall', 'Ham_Ham_Waterfall'], 'Hum Hum waterfall Sreemangal Bangladesh', 'شلال هام هام', 'Hum Hum Waterfall', 'شلال غابي', 'Jungle Waterfall', 'nature', 3.0, 24.2656, 91.9081]
        ]],
        ['BD-JFL', 'جافلونغ', 'Jaflong', 25.1636, 92.0175, [
          ['JFLP1', ['Jaflong'], 'Jaflong river stones Sylhet Bangladesh', 'نهر وأحجار جافلونغ', 'Jaflong Stone River', 'نهر وجبال', 'Mountain River', 'nature', 2.5, 25.1636, 92.0175],
          ['JFLP2', ['Bisnakandi', 'Bichnakandi'], 'Bisnakandi Sylhet river hills', 'وادي ومجاري بيشناكاندي', 'Bichnakandi Valley', 'وادي مائي', 'Valley Streams', 'nature', 2.5, 25.1711, 91.8947],
          ['JFLP3', ['Tamabil'], 'Tamabil Sylhet Meghalaya hills Bangladesh', 'إطلالة تامابيل الجبلية', 'Tamabil Viewpoint', 'إطلالة حدودية', 'Hill Viewpoint', 'mountain', 1.5, 25.1750, 92.0369],
          ['JFLP4', ['Pantumai', 'Panthumai'], 'Panthumai waterfall Sylhet Bangladesh', 'شلال بانثوماي', 'Panthumai Waterfall', 'شلال جبلي', 'Border Waterfall', 'nature', 2.0, 25.1742, 91.9469]
        ]]
      ]
    },
    {
      id: 'BD-C4', ar: 'غابات المانغروف والمساجد التاريخية', en: 'Mangroves & Mosques', gateway: 'BD-KHL', tier: 1.2,
      cities: [
        ['BD-KHL', 'خولنا', 'Khulna', 22.8456, 89.5403, [
          ['KHLP1', ['Khan_Jahan_Ali_Bridge', 'Rupsha_Bridge'], 'Rupsha Bridge Khulna river Bangladesh', 'جسر وكورنيش روبشا', 'Rupsha Bridge & Walk', 'جسر نهري', 'River Bridge', 'waterfront', 1.5, 22.7778, 89.5833],
          ['KHLP2', ['Rabindra_Complex'], 'Rabindra Complex Dakkhindihi Khulna', 'بيت التراث الأدبي بخولنا', 'Dakkhindihi Heritage House', 'متحف وحديقة', 'Literary House', 'museum', 2.0, 22.9711, 89.4767],
          ['KHLP3', ['Khulna'], 'Khulna Bangladesh river boats', 'كورنيش خولنا النهري', 'Khulna River Promenade', 'ممشى نهري', 'Riverfront', 'waterfront', 1.5, 22.8150, 89.5660]
        ]],
        ['BD-BGT', 'باغيرهات', 'Bagerhat', 22.6516, 89.7859, [
          ['BGTP1', ['Mosque_City_of_Bagerhat', 'Bagerhat'], 'Historic Mosque City Bagerhat Bangladesh', 'مدينة باغيرهات التاريخية', 'Historic Bagerhat City', 'تراث عالمي', 'UNESCO City', 'heritage', 2.5, 22.6744, 89.7417],
          ['BGTP2', ['Sixty_Dome_Mosque'], 'Sixty Dome Mosque Bagerhat Bangladesh', 'مسجد الستين قبة', 'Sixty Dome Mosque', 'تراث عالمي', 'UNESCO Mosque', 'heritage', 2.5, 22.6744, 89.7417],
          ['BGTP3', ['Nine_Dome_Mosque'], 'Nine Dome Mosque Bagerhat Bangladesh', 'مسجد التسع قباب', 'Nine Dome Mosque', 'معلم تاريخي', 'Historic Mosque', 'heritage', 1.5, 22.6606, 89.7564],
          ['BGTP4', ['Tomb_of_Khan_Jahan_Ali'], 'Khan Jahan Ali tomb Bagerhat lake', 'مجمع خان جهان التراثي', 'Khan Jahan Heritage Complex', 'مجمع أثري', 'Heritage Site', 'heritage', 1.5, 22.6611, 89.7586]
        ]],
        ['BD-SND', 'سونداربانس', 'Sundarbans', 21.9497, 89.1833, [
          ['SNDP1', ['Sundarbans'], 'Sundarbans mangrove forest boat Bangladesh', 'غابات سونداربانس المانغروف', 'Sundarbans Mangrove Reserve', 'تراث عالمي', 'UNESCO Mangrove', 'nature', 4.0, 21.9497, 89.1833],
          ['SNDP2', ['Karamjal'], 'Karamjal Sundarbans wooden trail Bangladesh', 'ممشى كرمجال الطبيعي', 'Karamjal Wildlife Trail', 'مسار بيئي', 'Eco Trail', 'nature', 2.5, 22.4278, 89.5892],
          ['SNDP3', ['Katka_Beach', 'Sundarbans_National_Park'], 'Katka beach forest Sundarbans Bangladesh', 'غابة وشاطئ كوتكا', 'Kotka Forest & Beach', 'غابة وشاطئ', 'Wild Coast', 'beach', 3.0, 21.8492, 89.7844]
        ]]
      ]
    },
    {
      id: 'BD-C5', ar: 'الشمال الأثري العريق', en: 'Ancient North', gateway: 'BD-RJH', tier: 1.0,
      cities: [
        ['BD-RJH', 'راجشاهي', 'Rajshahi', 24.3745, 88.6042, [
          ['RJHP1', ['Varendra_Research_Museum'], 'Varendra Research Museum Rajshahi', 'متحف فاريندرا للأبحاث', 'Varendra Research Museum', 'متحف أثري', 'Archaeology Museum', 'museum', 2.0, 24.3683, 88.5872],
          ['RJHP2', ['Puthia_Temple_Complex'], 'Puthia Temple Complex Rajshahi terracotta', 'مجمع بوثيا الطيني التراثي', 'Puthia Terracotta Complex', 'آثار طينية', 'Heritage Complex', 'heritage', 2.5, 24.3622, 88.8392],
          ['RJHP3', ['Padma_River'], 'Padma River sunset Rajshahi Bangladesh', 'كورنيش نهر بادما', 'Padma Riverfront', 'كورنيش نهري', 'River Promenade', 'waterfront', 2.0, 24.3600, 88.5980]
        ]],
        ['BD-PHP', 'باهاربور', 'Paharpur', 25.0311, 88.9767, [
          ['PHPP1', ['Somapura_Mahavihara'], 'Somapura Mahavihara Paharpur Bangladesh', 'باهاربور (سومابورا)', 'Somapura Mahavihara', 'تراث عالمي', 'UNESCO Ruins', 'heritage', 3.0, 25.0311, 88.9767],
          ['PHPP2', ['Jagaddala_Mahavihara'], 'Jagaddala Mahavihara Naogaon Bangladesh', 'موقع جاغادالا الأثري', 'Jagaddala Historic Site', 'موقع أثري', 'Archaeological Site', 'heritage', 2.0, 25.1342, 88.8981],
          ['PHPP3', ['Halud_Vihara'], 'Halud Vihara Naogaon Bangladesh', 'أطلال هالود فيهارا', 'Halud Vihara Ruins', 'أطلال قديمة', 'Ancient Mound', 'heritage', 1.5, 24.9339, 88.9694]
        ]],
        ['BD-MHS', 'ماهاستانغاره', 'Mahasthangarh', 24.9611, 89.3428, [
          ['MHSP1', ['Mahasthangarh'], 'Mahasthangarh Bogra ruins Bangladesh', 'قلعة ماهاستانغاره الأثرية', 'Mahasthangarh Citadel', 'أقدم مدينة أثرية', 'Ancient Citadel', 'heritage', 3.0, 24.9611, 89.3428],
          ['MHSP2', ['Gokul_Medh'], 'Gokul Medh Bogura Bangladesh', 'تل غوكول ميد الأثري', 'Gokul Medh Mound', 'معلم أثري', 'Brick Mound', 'heritage', 1.5, 24.9403, 89.3364],
          ['MHSP3', ['Vasubihar'], 'Vasubihar Bogra archaeology Bangladesh', 'موقع فاسوبيهار الأثري', 'Vasubihar Ruins', 'آثار تاريخية', 'Ancient Ruins', 'heritage', 2.0, 24.9806, 89.3056],
          ['MHSP4', ['Karatoya_River'], 'Karatoya River Mahasthangarh Bangladesh', 'ضفاف كاراتويا الأثرية', 'Karatoya Riverbank', 'نهر وتراث', 'Historic Riverbank', 'waterfront', 1.5, 24.9628, 89.3492]
        ]]
      ]
    }
  ]
};

// Bad filename keywords for Wikimedia Commons image search filtering
const BAD_IMG_RE = /(?:^|[^a-z])(map|locator|location|flag|coat|arms|seal|emblem|logo|icon|stamp|coin|banknote|signature|diagram|chart|plan|schema|poster|plaque|drawing|sketch|cartoon|engraving|etching|painting|lithograph|illustration|watermark|collage|montage|book|cover|page|pdf|svg|banner|crest|insignia|menu|ticket|card)(?:[^a-z]|$)/i;

function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = d => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}

function canonicalImgUrl(u) {
  try {
    const p = new URL(u.startsWith('//') ? 'https:' + u : u);
    return p.hostname + p.pathname.replace(/\/\d+px-/, '/').replace(/\/lossy-page1-\d+px-/, '/');
  } catch { return u; }
}

function isGoodPhotoUrl(u, title = '') {
  if (!u) return false;
  const full = u.startsWith('//') ? 'https:' + u : u;
  // Reject non-Commons fair-use/en-wiki uploads (usually logos/posters/book covers)
  if (/\/wikipedia\/en\//i.test(full)) return false;
  if (/\.(svg|gif|tiff?|pdf|webm|ogv|mp4)(?:\?|\/|$)/i.test(decodeURIComponent(full))) return false;
  if (/\.(svg|gif|tiff?|pdf|webm|ogv|mp4)$/i.test(title)) return false;
  const decoded = decodeURIComponent(full) + ' ' + title;
  if (BAD_IMG_RE.test(decoded)) return false;
  if (/(?:18\d\d|19[0-6]\d|postcard|gravure|black.?and.?white|old.?photo)/i.test(title)) return false;
  return true;
}

function loadCache() {
  try { return JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8')); } catch { return { wiki: {}, media: {}, commons: {}, cat: {}, chosen: {} }; }
}
const CACHE = loadCache();
CACHE.media ||= {};
CACHE.wiki ||= {};
CACHE.commons ||= {};
CACHE.cat ||= {};
CACHE.chosen ||= {};
let cacheDirty = false;
function saveCache() {
  if (cacheDirty) { fs.writeFileSync(CACHE_PATH, JSON.stringify(CACHE, null, 2)); cacheDirty = false; }
}

async function wikiMediaList(title) {
  if (Object.hasOwn(CACHE.media, title)) return CACHE.media[title];
  const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/media-list/${title}`);
  const out = [];
  if (Array.isArray(j?.items)) {
    for (const it of j.items) {
      if (it.type !== 'image' || !it.srcset?.length) continue;
      if (!isGoodPhotoUrl(it.srcset[0]?.src || '', it.title || '')) continue;
      // Pick best srcset >= 800px if available, otherwise largest
      const srcs = it.srcset.map(s => ({
        url: safeHttps(s.src?.startsWith('//') ? 'https:' + s.src : s.src),
        w: Number((s.src?.match(/\/(\d+)px-/) || [])[1] || 0)
      })).filter(s => s.url && isGoodPhotoUrl(s.url, it.title || ''));
      if (!srcs.length) continue;
      const best = srcs.find(s => s.w >= 800 && s.w <= 1600) || srcs[srcs.length - 1];
      if (best.w > 0 && best.w < 480) continue;
      out.push({ title: it.title || '', url: best.url, w: best.w });
    }
  }
  CACHE.media[title] = out;
  cacheDirty = true;
  await sleep(100);
  return out;
}

let cirrusCooldownUntil = 0;
async function fetchJson(url, retries = 3) {
  for (let i = 1; i <= retries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status === 503) { await sleep(1500 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(800 * i); }
  }
  return null;
}

async function fetchBuf(url, retries = 3) {
  for (let i = 1; i <= retries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/*' }, signal: AbortSignal.timeout(12000) });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status === 503) { await sleep(1800 * i); continue; }
      if (!r.ok) return null;
      const ct = r.headers.get('content-type') || '';
      if (!ct.startsWith('image/') || ct.includes('svg') || ct.includes('gif')) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(800 * i); }
  }
  return null;
}

async function wikiSummary(title) {
  if (Object.hasOwn(CACHE.wiki, title)) return CACHE.wiki[title];
  const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${title}`);
  const out = j ? {
    title: j.title,
    type: j.type,
    coordinates: j.coordinates || null,
    original: safeHttps(j.originalimage?.source || ''),
    originalW: j.originalimage?.width || 0,
    originalH: j.originalimage?.height || 0,
    thumb: safeHttps(j.thumbnail?.source || ''),
    thumbW: j.thumbnail?.width || 0,
    thumbH: j.thumbnail?.height || 0,
    pageid: j.pageid || null
  } : null;
  CACHE.wiki[title] = out;
  cacheDirty = true;
  await sleep(140);
  return out;
}

async function commonsSearch(query) {
  if (Object.hasOwn(CACHE.commons, query)) return CACHE.commons[query];
  if (Date.now() < cirrusCooldownUntil) return [];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=20&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=960&format=json&gsrsearch=${encodeURIComponent(query + ' filetype:bitmap')}`;
  const j = await fetchJson(url, 1);
  if (!j || j.error) { cirrusCooldownUntil = Date.now() + 20000; return []; }
  const pages = Object.values(j?.query?.pages || {})
    .sort((a, b) => (a.index || 99) - (b.index || 99))
    .map(p => {
      const ii = p.imageinfo?.[0];
      if (!ii) return null;
      if (!/^image\/(jpeg|png|webp)$/.test(ii.mime || '')) return null;
      const w = ii.width || 0, h = ii.height || 0;
      if (w < 500 || h < 300) return null;
      const ratio = w / h;
      if (ratio < 0.65 || ratio > 2.6) return null;
      const imgUrl = safeHttps(ii.thumburl || ii.url || '');
      if (!isGoodPhotoUrl(imgUrl, p.title || '')) return null;
      return { title: p.title || '', url: imgUrl, w, h, score: (ratio >= 1.2 && ratio <= 2.1 ? 10 : 0) + (w >= 900 ? 4 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  CACHE.commons[query] = pages;
  cacheDirty = true;
  await sleep(160);
  return pages;
}

async function commonsCategoryImages(categoryName) {
  const key = categoryName.replace(/^Category:/i, '');
  if (Object.hasOwn(CACHE.cat, key)) return CACHE.cat[key];
  const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=${encodeURIComponent('Category:' + key)}&gcmtype=file&gcmlimit=20&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=960&format=json`;
  const j = await fetchJson(url);
  const pages = Object.values(j?.query?.pages || {})
    .map(p => {
      const ii = p.imageinfo?.[0];
      if (!ii || !/^image\/(jpeg|png|webp)$/.test(ii.mime || '')) return null;
      const w = ii.width || 0, h = ii.height || 0;
      if (w < 500 || h < 300) return null;
      const ratio = w / h;
      if (ratio < 0.65 || ratio > 2.6) return null;
      const imgUrl = safeHttps(ii.thumburl || ii.url || '');
      if (!isGoodPhotoUrl(imgUrl, p.title || '')) return null;
      return { title: p.title || '', url: imgUrl, w, h, score: (ratio >= 1.2 && ratio <= 2.1 ? 10 : 0) + (w >= 900 ? 4 : 0) };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
  CACHE.cat[key] = pages;
  cacheDirty = true;
  await sleep(160);
  return pages;
}

async function encodeWebp800x450(buf) {
  // Check input dimensions and avoid tiny/portrait-strip/corrupt/blank images
  const meta = await sharp(buf, { failOn: 'none' }).metadata();
  if (!meta.width || !meta.height || meta.width < 450 || meta.height < 260) return null;
  const ratio = meta.width / meta.height;
  if (ratio < 0.72 || ratio > 2.55) return null;
  const webp = await sharp(buf, { failOn: 'none' })
    .rotate()
    .resize(800, 450, { fit: 'cover', position: 'attention' })
    .webp({ quality: 82, effort: 4 })
    .toBuffer(); // sharp strips EXIF by default when not calling .withMetadata()
  if (webp.length < 4000) return null;
  const outMeta = await sharp(webp).metadata();
  if (outMeta.width !== 800 || outMeta.height !== 450 || outMeta.exif) return null;
  const sha = crypto.createHash('sha256').update(webp).digest('hex');
  return { webp, sha };
}

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

// Compute optimal open path starting at gateway city (for <=5 cities, exact best route prevents ANY zigzag!)
function orderCitiesOptimally(cityRecords, gatewayHub) {
  const gwIdx = Math.max(0, cityRecords.findIndex(c => c.hub === gatewayHub));
  const start = cityRecords[gwIdx];
  const rest = cityRecords.filter((_, i) => i !== gwIdx);
  if (rest.length <= 1) return [start, ...rest];
  let best = null, bestDist = Infinity;
  function permute(prefix, rem, dist) {
    if (dist >= bestDist) return;
    if (!rem.length) { best = prefix; bestDist = dist; return; }
    const last = prefix[prefix.length - 1];
    for (let i = 0; i < rem.length; i++) {
      const nxt = rem[i];
      const leg = haversineKm(last.centroidLat, last.centroidLon, nxt.centroidLat, nxt.centroidLon);
      permute([...prefix, nxt], rem.filter((_, j) => j !== i), dist + leg);
    }
  }
  permute([start], rest, 0);
  return best || [start, ...rest];
}

// Order places within a city by nearest-neighbor haversine starting from anchor
function orderPlacesNN(places, startLat, startLon) {
  const rem = [...places];
  const out = [];
  let curLat = startLat, curLon = startLon;
  while (rem.length) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < rem.length; i++) {
      const d = haversineKm(curLat, curLon, rem[i].lat, rem[i].lon);
      if (d < bd) { bd = d; bi = i; }
    }
    const [p] = rem.splice(bi, 1);
    out.push(p);
    curLat = p.lat; curLon = p.lon;
  }
  return out;
}

// Select n stops balanced across cities in cluster order (preserving city route order with 0 backtracks!)
function pickBalancedStops(orderedCityRecords, targetCount) {
  const active = orderedCityRecords.map(c => ({ ...c, taken: 0 }));
  // Give every city at least 1 stop first if targetCount >= number of cities
  const buckets = active.map(() => []);
  let remaining = targetCount;
  // Pass 1: allocate evenly in round-robin preserving city limits
  let idx = 0, safety = 0;
  while (remaining > 0 && safety < 200) {
    safety++;
    const c = active[idx % active.length];
    if (c.taken < c.places.length) {
      buckets[idx % active.length].push(c.places[c.taken]);
      c.taken++;
      remaining--;
    }
    idx++;
  }
  // Flatten in city-route order (NO zigzagging between cities!)
  return buckets.flat();
}

// Build realistic day title with EXACT days count match
function formatTripTitle(cc, cluster, days, cityNamesAr, cityNamesEn, kind) {
  const daysAr = days === 1 ? 'يوم واحد' : days === 2 ? 'يومان' : `${days} أيام`;
  const daysEn = days === 1 ? '1 day' : `${days} days`;
  const citiesAr = cityNamesAr.join(' · ');
  const citiesEn = cityNamesEn.join(' · ');
  if (kind === 'full') {
    return {
      ar: `جولة ${cluster.ar} الكاملة (${daysAr}) — ${citiesAr}`,
      en: `Full ${cluster.en} Loop (${daysEn}) — ${citiesEn}`
    };
  }
  if (kind === 'deep') {
    return {
      ar: `استكشاف ${cluster.ar} المتوازن (${daysAr}) — ${citiesAr}`,
      en: `Balanced ${cluster.en} Escape (${daysEn}) — ${citiesEn}`
    };
  }
  if (kind === 'compact') {
    return {
      ar: `أبرز معالم ${cluster.ar} (${daysAr}) — ${citiesAr}`,
      en: `${cluster.en} Highlights (${daysEn}) — ${citiesEn}`
    };
  }
  if (kind === 'weekend') {
    return {
      ar: `عطلة نهاية الأسبوع: ${cluster.ar} (${daysAr}) — ${citiesAr}`,
      en: `Weekend in ${cluster.en} (${daysEn}) — ${citiesEn}`
    };
  }
  return {
    ar: `يوم مميز في ${citiesAr} (${daysAr})`,
    en: `A Day in ${citiesEn} (${daysEn})`
  };
}

// Honest transit note based on real haversine km between consecutive stops
function buildTransit(prev, curr) {
  if (!prev) return { transitMode: 'walk', transitMinutes: 0, transitNoteAr: '', transitNoteEn: '' };
  const km = haversineKm(prev.lat, prev.lon, curr.lat, curr.lon);
  const sameCity = prev.hub === curr.hub;
  if (sameCity && km < 2.2) {
    const mins = Math.max(10, Math.min(30, Math.round(km * 14 + 6)));
    return {
      transitMode: 'walk',
      transitMinutes: mins,
      transitNoteAr: `مشي مريح (~${mins} دقيقة، ${km.toFixed(1)} كم)`,
      transitNoteEn: `Easy walk (~${mins} min, ${km.toFixed(1)} km)`
    };
  }
  if (sameCity) {
    const mins = Math.max(15, Math.min(50, Math.round(km * 2.8 + 12)));
    return {
      transitMode: 'drive',
      transitMinutes: mins,
      transitNoteAr: `انتقال محلي (~${mins} دقيقة، ${km.toFixed(1)} كم)`,
      transitNoteEn: `Local transfer (~${mins} min, ${km.toFixed(1)} km)`
    };
  }
  // Cross-city within same regional cluster
  if (km < 90) {
    const mins = Math.max(40, Math.min(90, Math.round(km * 1.15 + 20)));
    return {
      transitMode: 'drive',
      transitMinutes: mins,
      transitNoteAr: `انتقال إلى ${curr.cityAr} (~${(mins / 60).toFixed(1)} ساعة، ${Math.round(km)} كم تقريبًا)`,
      transitNoteEn: `Transfer to ${curr.cityEn} (~${(mins / 60).toFixed(1)}h, ~${Math.round(km)} km)`
    };
  }
  if (km < 260) {
    const hrs = Math.max(1.5, Math.min(4.5, Math.round((km / 65) * 2) / 2));
    return {
      transitMode: 'drive',
      transitMinutes: Math.min(120, Math.round(hrs * 45)),
      transitNoteAr: `رحلة برية إلى ${curr.cityAr} (~${hrs} ساعة، ${Math.round(km)} كم)`,
      transitNoteEn: `Scenic drive/rail to ${curr.cityEn} (~${hrs}h, ~${Math.round(km)} km)`
    };
  }
  // Longer desert/regional flight or overnight train legs (honestly labeled!)
  const isFlightHelpful = km >= 380;
  return {
    transitMode: 'drive',
    transitMinutes: 90,
    transitNoteAr: isFlightHelpful
      ? `انتقال إقليمي إلى ${curr.cityAr} (~${Math.round(km)} كم — يُنصح بطيران داخلي أو قطار ليلي/رحلة 4×4 منظّمة)`
      : `انتقال إلى ${curr.cityAr} (~${Math.round(km)} كم — طريق بري أو قطار سريع)`,
    transitNoteEn: isFlightHelpful
      ? `Regional transfer to ${curr.cityEn} (~${Math.round(km)} km — regional flight, sleeper train, or guided 4×4 advised)`
      : `Overland leg to ${curr.cityEn} (~${Math.round(km)} km — road or rail)`
  };
}

function buildDay(ordinal, stopPlaces) {
  let cursorMin = 9 * 60; // 09:00
  // If a day has intercity travel + multiple long stops, ensure endMin <= 1410 (< 1440)
  const stopSchedule = [];
  let activityMinutesOnly = 0;
  for (let i = 0; i < stopPlaces.length; i++) {
    const p = stopPlaces[i];
    const prev = i > 0 ? stopPlaces[i - 1] : null;
    const transit = buildTransit(prev, p);
    if (i > 0) cursorMin += transit.transitMinutes + 5;
    let dur = Math.round(p.hoursRecommended * 60);
    // Keep strictly within day window (endMin <= 1410 = 23:30)
    if (cursorMin + dur > 1400) {
      dur = Math.max(60, 1400 - cursorMin);
    }
    const startMin = cursorMin;
    const endMin = cursorMin + dur;
    const fmt = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    const start = fmt(startMin), end = fmt(endMin);
    stopSchedule.push({
      stopId: p.id,
      start,
      end,
      startMin,
      endMin,
      timeRange: `${start}–${end}`,
      durationMin: dur,
      transitMode: transit.transitMode,
      transitMinutes: transit.transitMinutes,
      transitNoteAr: transit.transitNoteAr,
      transitNoteEn: transit.transitNoteEn
    });
    cursorMin = endMin;
    activityMinutesOnly += dur;
  }
  return {
    ordinal,
    stopIds: stopPlaces.map(p => p.id),
    activityMinutesOnly,
    stopSchedule,
    badWeather_ar: 'في حال الأمطار أو الحرارة الشديدة، ابدئي بالمتاحف أو المعالم الداخلية أو المقاهي المغطاة القريبة ثم عودي للجولة الخارجية.',
    badWeather_en: 'If weather shifts, swap outdoor walks for nearby museums, covered bazaars, or calm indoor cafés first.'
  };
}

// Compute max consecutive city jump in a trip
function calcTripDistances(tripPlaces) {
  let maxCityKm = 0, totalKm = 0;
  let prevCity = null;
  for (const p of tripPlaces) {
    if (prevCity && prevCity.hub !== p.hub) {
      const km = haversineKm(prevCity.lat, prevCity.lon, p.lat, p.lon);
      totalKm += km;
      if (km > maxCityKm) maxCityKm = km;
    }
    prevCity = p;
  }
  return { maxCityKm: Number(maxCityKm.toFixed(1)), totalKm: Number(totalKm.toFixed(1)) };
}

function buildBudget(cc, cluster, days, stopPlaces, totalIntercityKm) {
  const b = BUDGET_BASE[cc];
  const r = b.round;
  const roundTo = v => Math.max(r, Math.round(v / r) * r);
  const nights = Math.max(0, days - 1);
  const stay = roundTo(nights * b.stay * cluster.tier);
  const food = roundTo(days * b.food * (cluster.tier > 1.2 ? 1.15 : 1.0));
  const flightAdj = totalIntercityKm >= 400 ? b.kmRate * totalIntercityKm * 1.65 : b.kmRate * totalIntercityKm;
  const transport = roundTo(days * b.local + flightAdj);
  const tickets = roundTo(Math.max(1, stopPlaces.filter(p => p.cat !== 'waterfront' && p.cat !== 'bazaar').length) * b.ticket * (cluster.tier >= 1.25 ? 1.25 : 1.0));
  const mid = stay + food + transport + tickets;
  const totalMin = roundTo(mid * 0.8);
  const totalMax = roundTo(mid * 1.25);
  return {
    currency: COUNTRY_META[cc].currency,
    totalMin,
    totalMax,
    perPerson: true,
    isEstimate: true,
    estimateLabelAr: 'تقدير تقريبي (2026)',
    estimateLabelEn: 'Approximate estimate (2026)',
    breakdown: { stay, food, transport, tickets },
    rationaleAr: b.noteAr,
    rationaleEn: b.noteEn
  };
}

// Fetch a guaranteed UNIQUE 800x450 WebP photo for one landmark
async function acquireUniquePlacePhoto(placeId, def, usedUrls, usedShas) {
  const [, wikiTitles, commonsQ, , lmEn] = def;
  const targetFile = path.join(OUT_IMG, `${placeId}.webp`);

  // Always check Wikipedia summary for verified coordinates (hits cache instantaneously if already fetched!)
  let coords = null;
  let coordSource = 'fallback_gazetteer';
  const candidates = [];

  for (const wt of wikiTitles) {
    const info = await wikiSummary(wt);
    if (!info) continue;
    if (!coords && info.coordinates && Number.isFinite(info.coordinates.lat) && Number.isFinite(info.coordinates.lon)) {
      coords = { lat: Number(info.coordinates.lat.toFixed(4)), lon: Number(info.coordinates.lon.toFixed(4)) };
      coordSource = 'wikipedia_rest';
    }
    const urls = [];
    if (info.original && info.originalW >= 500 && info.originalH >= 300) {
      urls.push(info.thumb && info.thumbW >= 500 ? info.thumb.replace(/\/\d+px-/, '/960px-') : info.original);
      if (info.original !== urls[0]) urls.push(info.original);
    } else if (info.thumb && info.thumbW >= 320) {
      urls.push(info.thumb.replace(/\/\d+px-/, '/960px-'));
    }
    for (const u of urls) {
      if (isGoodPhotoUrl(u, info.title)) candidates.push({ url: u, source: `wiki:${wt}` });
    }
  }

  // Reuse valid already-downloaded 800x450 WebP if SHA is unique (huge speedup across re-runs!)
  if (fs.existsSync(targetFile) && fs.statSync(targetFile).size > 4000) {
    try {
      const buf = fs.readFileSync(targetFile);
      const m = await sharp(buf).metadata();
      const sha = crypto.createHash('sha256').update(buf).digest('hex');
      if (m.width === 800 && m.height === 450 && !m.exif && !usedShas.has(sha)) {
        usedShas.add(sha);
        if (CACHE.chosen?.[placeId]) usedUrls.add(canonicalImgUrl(CACHE.chosen[placeId]));
        return { coords, coordSource, photoFile: `${placeId}.webp`, sha, source: 'reused', url: CACHE.chosen?.[placeId] || '' };
      }
    } catch {}
  }

  // Record chosen URL on every successful download
  const commit = (url, source, enc) => {
    fs.writeFileSync(targetFile, enc.webp);
    usedUrls.add(canonicalImgUrl(url));
    usedShas.add(enc.sha);
    CACHE.chosen[placeId] = url;
    cacheDirty = true;
    return { coords, coordSource, photoFile: `${placeId}.webp`, sha: enc.sha, source, url };
  };

  // Try Wikipedia summary lead candidates first
  for (const cand of candidates) {
    const canon = canonicalImgUrl(cand.url);
    if (usedUrls.has(canon)) continue;
    const buf = await fetchBuf(cand.url);
    if (!buf || buf.length < 6000) continue;
    const enc = await encodeWebp800x450(buf);
    if (!enc || usedShas.has(enc.sha)) continue;
    return commit(cand.url, cand.source, enc);
  }

  // Fallback 1: Wikipedia article media-list (rich curated photos, zero CirrusSearch throttling!)
  for (const wt of wikiTitles) {
    const media = await wikiMediaList(wt);
    for (const m of media.slice(0, 14)) {
      const canon = canonicalImgUrl(m.url);
      if (usedUrls.has(canon)) continue;
      const buf = await fetchBuf(m.url);
      if (!buf || buf.length < 6000) continue;
      const enc = await encodeWebp800x450(buf);
      if (!enc || usedShas.has(enc.sha)) continue;
      return commit(m.url, `media:${wt}`, enc);
    }
  }

  // Fallback 2: Wikimedia Commons category members
  for (const wt of wikiTitles) {
    const decodedWt = decodeURIComponent(wt);
    const catHits = await commonsCategoryImages(decodedWt);
    for (const hit of catHits.slice(0, 12)) {
      const canon = canonicalImgUrl(hit.url);
      if (usedUrls.has(canon)) continue;
      const buf = await fetchBuf(hit.url);
      if (!buf || buf.length < 6000) continue;
      const enc = await encodeWebp800x450(buf);
      if (!enc || usedShas.has(enc.sha)) continue;
      return commit(hit.url, `cat:${wt}`, enc);
    }
  }

  // Fallback 3: Wikimedia Commons search (skip silently if CirrusSearch is busy)
  const searches = [commonsQ];
  for (const q of searches) {
    const hits = await commonsSearch(q);
    for (const hit of hits.slice(0, 12)) {
      const canon = canonicalImgUrl(hit.url);
      if (usedUrls.has(canon)) continue;
      const buf = await fetchBuf(hit.url);
      if (!buf || buf.length < 6000) continue;
      const enc = await encodeWebp800x450(buf);
      if (!enc || usedShas.has(enc.sha)) continue;
      return commit(hit.url, `commons:${q}`, enc);
    }
  }

  // Check existing file only if we don't fail, otherwise log and throw summary at end
  return { coords, coordSource, photoFile: null, sha: null, source: 'MISSING', url: '' };
}

async function main() {
  const onlyArg = process.argv.find(a => a.startsWith('--country='));
  const targetCountries = onlyArg ? [onlyArg.split('=')[1].toUpperCase()] : ['EG', 'DZ', 'IN', 'BD'];

  // Collect all active placeIds & hubIds across full spec
  const activeHubIds = new Set();
  const activePlaceIds = new Set();
  for (const cc of ['EG', 'DZ', 'IN', 'BD']) {
    for (const cl of CLUSTERS[cc]) {
      for (const [hubCode, , , , , landmarks] of cl.cities) {
        activeHubIds.add(hubCode);
        for (const lm of landmarks) activePlaceIds.add(`${cc}-${lm[0]}`);
      }
    }
  }

  // Remove stale dropped-city/old webp files so public/images/travel/ has zero orphans or duplicates!
  const existingFiles = fs.readdirSync(OUT_IMG).filter(f => f.endsWith('.webp'));
  let removed = 0;
  for (const f of existingFiles) {
    const base = f.replace(/\.webp$/, '');
    if (!activePlaceIds.has(base) && !activeHubIds.has(base)) {
      fs.unlinkSync(path.join(OUT_IMG, f));
      removed++;
    }
  }
  console.log(`Cleaned ${removed} dropped/orphan travel webp files.`);

  // Seed usedShas with kept active hub city images (so NO new place photo can ever collide with a city image!)
  const usedUrls = new Set();
  const usedShas = new Set();
  for (const hub of activeHubIds) {
    const p = path.join(OUT_IMG, `${hub}.webp`);
    if (fs.existsSync(p)) {
      usedShas.add(sha256File(p));
    }
  }

  const allHubs = {};
  const allPlaces = {};
  const allTrips = [];
  const allClustersMeta = [];
  const clusterStats = [];
  const photoSources = [];
  const missingPhotos = [];

  for (const cc of targetCountries) {
    const meta = COUNTRY_META[cc];
    const cHubs = {};
    const cPlaces = {};
    const cTrips = [];
    const cClustersMeta = [];

    for (const cl of CLUSTERS[cc]) {
      // Collect tasks for all 10 landmarks in this cluster
      const rawCityRecords = [];
      for (const [hubCode, cityAr, cityEn, hubLat, hubLon, landmarks] of cl.cities) {
        cHubs[hubCode] = { ar: cityAr, en: cityEn, tz: meta.tz, country: cc, countryAr: meta.ar, countryEn: meta.en, clusterId: cl.id, lat: hubLat, lon: hubLon };
        allHubs[hubCode] = cHubs[hubCode];
        rawCityRecords.push({ hub: hubCode, cityAr, cityEn, hubLat, hubLon, landmarks });
      }

      // Fetch unique photos + real coordinates sequentially/politely in small batches (2 concurrent) to prevent SHA race & 429s
      const cityRecords = [];
      for (const cr of rawCityRecords) {
        const builtPlaces = [];
        for (const lm of cr.landmarks) {
          const [suffix, , , lmAr, lmEn, kindAr, kindEn, cat, hours, fLat, fLon] = lm;
          const placeId = `${cc}-${suffix}`;
          const res = await acquireUniquePlacePhoto(placeId, lm, usedUrls, usedShas);
          if (!res.photoFile) {
            missingPhotos.push({ placeId, lmEn, cityEn: cr.cityEn, wikiTitles: lm[1] });
            console.log(`  [${placeId}] MISSING PHOTO (${lmEn} | ${lm[1].join(', ')})`);
            continue;
          }
          const lat = res.coords ? res.coords.lat : fLat;
          const lon = res.coords ? res.coords.lon : fLon;
          const copy = CAT_COPY[cat] || CAT_COPY.heritage;
          const place = {
            id: placeId,
            hub: cr.hub,
            clusterId: cl.id,
            country: cc,
            cityAr: cr.cityAr,
            cityEn: cr.cityEn,
            countryAr: meta.ar,
            countryEn: meta.en,
            ar: lmAr,
            en: lmEn,
            kindLabel_ar: kindAr,
            kindLabel_en: kindEn,
            cat,
            lat,
            lon,
            articleLatitude: lat,
            articleLongitude: lon,
            coordinateSource: res.coordSource,
            hoursRecommended: hours,
            durationMin: Math.round(hours * 60),
            photo: `images/travel/${placeId}.webp`,
            photoSrc: `images/travel/${placeId}.webp`,
            activity_ar: `اقضي نحو ${hours} ساعة في استكشاف ${lmAr} (${cr.cityAr}). ${copy.howAr(lmAr, cr.cityAr)}`,
            activity_en: `Spend about ${hours}h exploring ${lmEn} (${cr.cityEn}). ${copy.howEn(lmEn, cr.cityEn)}`,
            howToEnjoy_ar: copy.howAr(lmAr, cr.cityAr),
            howToEnjoy_en: copy.howEn(lmEn, cr.cityEn),
            activities_ar: copy.actsAr,
            activities_en: copy.actsEn,
            tip_ar: `${copy.tipAr} (${cr.cityAr})`,
            tip_en: `${copy.tipEn} (${cr.cityEn})`,
            entryNote_ar: copy.entryAr,
            entryNote_en: copy.entryEn,
            mapsQuery: `${lmEn}, ${cr.cityEn}, ${meta.en}`
          };
          cPlaces[placeId] = place;
          allPlaces[placeId] = place;
          builtPlaces.push(place);
          photoSources.push({ cc, clusterId: cl.id, placeId, label: lmEn, city: cr.cityEn, source: res.source, imgPath: path.join(OUT_IMG, `${placeId}.webp`) });
          console.log(`  [${placeId}] OK (${res.source}, coord=${res.coordSource})`);
          saveCache();
        }
        const centroidLat = builtPlaces.reduce((s, p) => s + p.lat, 0) / builtPlaces.length;
        const centroidLon = builtPlaces.reduce((s, p) => s + p.lon, 0) / builtPlaces.length;
        const orderedPlaces = orderPlacesNN(builtPlaces, centroidLat, centroidLon);
        cityRecords.push({ hub: cr.hub, cityAr: cr.cityAr, cityEn: cr.cityEn, centroidLat, centroidLon, places: orderedPlaces });
      }

      // Compute optimal non-zigzag city route starting from gateway!
      const orderedCities = orderCitiesOptimally(cityRecords, cl.gateway);
      const cityRouteIds = orderedCities.map(c => c.hub);
      const legsKm = [];
      for (let i = 1; i < orderedCities.length; i++) {
        const prev = orderedCities[i - 1], curr = orderedCities[i];
        legsKm.push({ from: prev.cityEn, to: curr.cityEn, km: Number(haversineKm(prev.centroidLat, prev.centroidLon, curr.centroidLat, curr.centroidLon).toFixed(1)) });
      }
      const maxLegKm = legsKm.length ? Math.max(...legsKm.map(l => l.km)) : 0;
      const clMeta = {
        id: cl.id,
        country: cc,
        ar: cl.ar,
        en: cl.en,
        cityIds: cityRouteIds,
        cityNamesEn: orderedCities.map(c => c.cityEn),
        cityNamesAr: orderedCities.map(c => c.cityAr),
        placeCount: orderedCities.reduce((s, c) => s + c.places.length, 0),
        maxConsecutiveCityKm: maxLegKm,
        legsKm
      };
      cClustersMeta.push(clMeta);
      allClustersMeta.push(clMeta);
      clusterStats.push(clMeta);

      // Update hub centroid coordinates to real landmark centroids
      for (const c of orderedCities) {
        cHubs[c.hub].lat = Number(c.centroidLat.toFixed(4));
        cHubs[c.hub].lon = Number(c.centroidLon.toFixed(4));
      }

      // Build 4 coherent multi-day cluster trips (5d/10s, 4d/8s, 3d/6s, 2d/4s)
      const plans = [
        { slug: '5D', days: 5, stops: 10, kind: 'full' },
        { slug: '4D', days: 4, stops: 8, kind: 'deep' },
        { slug: '3D', days: 3, stops: 6, kind: 'compact' },
        { slug: '2D', days: 2, stops: 4, kind: 'weekend' }
      ];
      for (const plan of plans) {
        const stopPlaces = pickBalancedStops(orderedCities, plan.stops);
        // Distribute sequentially across `plan.days` days (2 stops per day!)
        const perDay = Math.ceil(stopPlaces.length / plan.days);
        const schedule = [];
        for (let d = 0; d < plan.days; d++) {
          const slice = stopPlaces.slice(d * perDay, (d + 1) * perDay);
          if (slice.length) schedule.push(buildDay(d + 1, slice));
        }
        const actualDays = schedule.length;
        const uniqueCitiesAr = [...new Set(stopPlaces.map(p => p.cityAr))];
        const uniqueCitiesEn = [...new Set(stopPlaces.map(p => p.cityEn))];
        const title = formatTripTitle(cc, cl, actualDays, uniqueCitiesAr, uniqueCitiesEn, plan.kind);
        const dists = calcTripDistances(stopPlaces);
        const budgetEstimate = buildBudget(cc, cl, actualDays, stopPlaces, dists.totalKm);
        const trip = {
          id: `${cl.id}-${plan.slug}`,
          country: cc,
          clusterId: cl.id,
          clusterAr: cl.ar,
          clusterEn: cl.en,
          hub: stopPlaces[0].hub,
          multiCity: uniqueCitiesEn.length >= 2,
          citiesCount: uniqueCitiesEn.length,
          stopCount: stopPlaces.length,
          maxConsecutiveCityKm: dists.maxCityKm,
          totalIntercityKm: dists.totalKm,
          days: actualDays,
          title_ar: title.ar,
          title_en: title.en,
          cover: stopPlaces[0].photo,
          coverSrc: stopPlaces[0].photoSrc,
          budgetEstimate,
          status: 'verified_v10',
          schedule
        };
        cTrips.push(trip);
        allTrips.push(trip);
      }

      // Build 1-day city focus trip for every city in the cluster
      for (const c of orderedCities) {
        if (!c.places.length) continue;
        const stopPlaces = c.places.slice(0, Math.min(4, c.places.length));
        const schedule = [buildDay(1, stopPlaces)];
        const title = formatTripTitle(cc, cl, 1, [c.cityAr], [c.cityEn], 'city');
        const budgetEstimate = buildBudget(cc, cl, 1, stopPlaces, 0);
        const trip = {
          id: `${c.hub}-1D`,
          country: cc,
          clusterId: cl.id,
          clusterAr: cl.ar,
          clusterEn: cl.en,
          hub: c.hub,
          multiCity: false,
          citiesCount: 1,
          stopCount: stopPlaces.length,
          maxConsecutiveCityKm: 0,
          totalIntercityKm: 0,
          days: 1,
          title_ar: title.ar,
          title_en: title.en,
          cover: stopPlaces[0].photo,
          coverSrc: stopPlaces[0].photoSrc,
          budgetEstimate,
          status: 'verified_v10',
          schedule
        };
        cTrips.push(trip);
        allTrips.push(trip);
      }

      saveCache();
    }

    const countryOut = {
      schema: 'bloomday.travel-country.v10',
      country: cc,
      currency: meta.currency,
      clusterCount: cClustersMeta.length,
      cityCount: Object.keys(cHubs).length,
      placeCount: Object.keys(cPlaces).length,
      tripCount: cTrips.length,
      multiCityCount: cTrips.filter(t => t.multiCity).length,
      clusters: cClustersMeta,
      hubs: cHubs,
      places: cPlaces,
      trips: cTrips
    };
    fs.writeFileSync(path.join(ROOT, `public/data/travel-${cc}.json`), JSON.stringify(countryOut, null, 2) + '\n');
    console.log(`SAVED travel-${cc}.json: ${countryOut.clusterCount} clusters | ${countryOut.cityCount} cities | ${countryOut.placeCount} landmarks | ${countryOut.tripCount} trips`);
  }

  saveCache();

  if (missingPhotos.length) {
    console.error(`\nMISSING PHOTOS (${missingPhotos.length}):`);
    for (const m of missingPhotos) console.error(`  - ${m.placeId}: ${m.lmEn} (${m.cityEn}) wiki=[${m.wikiTitles.join(',')}]`);
    process.exit(2);
  }

  // Save unified travel-pack.json (only when building all 4 countries)
  if (targetCountries.length === 4) {
    fs.writeFileSync(path.join(ROOT, 'public/data/travel-pack.json'), JSON.stringify({
      schema: 'bloomday.travel-pack.v10',
      countries: ['EG', 'DZ', 'IN', 'BD'],
      supportedCountries: ['EG', 'DZ', 'IN', 'BD'],
      clusterCount: allClustersMeta.length,
      hubCount: Object.keys(allHubs).length,
      placeCount: Object.keys(allPlaces).length,
      tripCount: allTrips.length,
      clusters: allClustersMeta,
      hubs: allHubs,
      places: allPlaces,
      trips: allTrips
    }) + '\n');
  }

  // Ensure every single place photo & city photo across public/images/travel/ is 100% unique SHA-256!
  const allFilesNow = fs.readdirSync(OUT_IMG).filter(f => f.endsWith('.webp')).sort();
  const shaMap = new Map();
  const dups = [];
  for (const f of allFilesNow) {
    const h = sha256File(path.join(OUT_IMG, f));
    if (shaMap.has(h)) dups.push([f, shaMap.get(h)]);
    else shaMap.set(h, f);
  }
  console.log(`SHA AUDIT (all public/images/travel/*.webp): files=${allFilesNow.length} | unique=${shaMap.size} | dups=${dups.length}`);
  if (dups.length) {
    console.error('DUPLICATES FOUND:', dups);
    process.exit(1);
  }

  // Build per-country contact sheets (10 cols x 5 rows = 50 landmarks per country) for full visual verification!
  for (const cc of targetCountries) {
    const items = photoSources.filter(x => x.cc === cc);
    const cw = 200, ch = 112, lh = 34, cols = 10, rows = Math.max(1, Math.ceil(items.length / cols));
    const comps = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const img = await sharp(it.imgPath).resize(cw, ch, { fit: 'cover' }).toBuffer();
      const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const svg = Buffer.from(
        `<svg width="${cw}" height="${lh}" xmlns="http://www.w3.org/2000/svg">` +
        `<rect width="${cw}" height="${lh}" fill="#FFF5F7"/>` +
        `<text x="4" y="13" font-family="Arial" font-size="10" font-weight="bold" fill="#432833">${esc(it.placeId)} · ${esc(it.city.slice(0, 14))}</text>` +
        `<text x="4" y="27" font-family="Arial" font-size="9" fill="#6E4B5A">${esc(it.label.slice(0, 28))}</text>` +
        `</svg>`
      );
      comps.push({ input: img, left: x, top: y }, { input: svg, left: x, top: y + ch });
    }
    const sheetPath = path.join(TMP, `travel-landmarks-${cc}.png`);
    await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
      .composite(comps).png().toFile(sheetPath);
    console.log(`CONTACT SHEET: ${sheetPath} (${items.length} landmarks)`);
  }

  console.log('\n=== MAX CONSECUTIVE-CITY HAVERSINE KM PER CLUSTER ===');
  for (const s of clusterStats) {
    console.log(`${s.id} (${s.en}): route=[${s.cityNamesEn.join(' -> ')}] | maxLeg=${s.maxConsecutiveCityKm} km | legs=${s.legsKm.map(l => `${l.from}->${l.to}:${l.km}km`).join(', ')}`);
  }
}

main().catch(err => { console.error(err); saveCache(); process.exit(1); });
