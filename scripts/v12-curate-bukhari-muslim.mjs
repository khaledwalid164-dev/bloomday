// BloomDay v12.0 — Verbatim Sahih al-Bukhari & Sahih Muslim Concise Hadith Curator
// Strictly ZERO AI modification: copies verbatim Arabic & English text + simple explanations
// from existing verified public/data/faith-bukhari-muslim.json and the official public
// HadeethEnc API (https://hadeethenc.com/api/v1/).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'public', 'data', 'faith-bukhari-muslim.json');
const API_BASE = 'https://hadeethenc.com/api/v1';

const TARGET_TOTAL = 180;
const MIN_TOTAL = 100;
const MAX_HADITH_AR_LEN = 360;
const MIN_HADITH_AR_LEN = 35;
const MAX_HADITH_EN_LEN = 620;
const MAX_EXP_AR_LEN = 950;
const MAX_EXP_EN_LEN = 1350;
const CONCURRENCY = 8;

const CATEGORY_IDS = [
  282, // الأخلاق الحميدة
  277, // فضائل الأعمال الصالحة
  278, // فضائل الذكر
  280, // فضائل أعمال القلوب
  273, // فضائل بر الوالدين
  274, // فضائل صلة الأرحام
  279, // فضل الدعاء
  272, // فضائل القرآن الكريم
  300, // فوائد ذكر الله عز وجل
  302, // الأذكار المطلقة
  307, // الأذكار التي تقال في أوقات الشدة
  321, // التوبة
  297, // آداب عيادة المريض
  511, // صدقة التطوع
  650, // تواضعه صلى الله عليه وسلم
  652, // رفقه صلى الله عليه وسلم
  653, // عفوه صلى الله عليه وسلم
  281, // فضائل أعمال الجوارح
  286, // آداب السلام والاستئذان
  284, // آداب العالم والمتعلم
  287, // آداب الكلام والصمت
  39,  // فضل العناية بالقرآن
  311, // آداب الدعاء
  269, // الرقائق والمواعظ (filtered strictly)
  265, // الفضائل (filtered strictly)
  266, // فقه الأخلاق (filtered strictly)
  268, // فقه الأدعية والأذكار (filtered strictly)
  301, // أذكار الصباح والمساء
  308, // الأذكار للأمور العارضة
  312, // أسباب إجابة الدعاء
  275, // فضائل آل البيت
  303, // أذكار الدخول والخروج من المنزل
  306, // أذكار المسجد
  40,  // فضائل السور والآيات
  31,  // آداب قراءة القرآن وحملته
  295  // آداب الزيارة والاستئذان
];

// Explicit exclusion list for narrative episodes, warnings, technical rulings, or near-duplicates
const EXCLUDE_IDS = new Set([
  5440, 5541, 4243, 58193, 66271, 3754, 3420, 3130, 10996, 65013, 5830, 2989,
  3633, 65022, 5735, 6141, 3466, 3415, 65820, 6765, 8946, 10971, 5331, 65009,
  3053, 5445, 3667, 4719, 6829, 8342, 3136, 5942, 8877, 8878, 3581, 8902, 5020,
  3479, 5734, 65018, 65815, 65816, 3734, 10861, 6212, 8268, 5912, 6216, 3463,
  10968, 3757, 3718, 8349, 8350, 8351, 8352, 8354, 3556, 3418, 65001, 11295,
  3157, 3367, 4244, 3745, 5907, 4928, 3773, 5735, 5384, 3706, 6218, 3342, 4240
]);

const THEMES = [
  {
    id: 'sincerity',
    ar: 'الإخلاص والنية',
    en: 'Sincerity & Intention',
    re: /(?:نية|نيات|إخلاص|مخلص|خالص|وجه الله|ابتغاء|الصدق|صادق|الأمانة|أمين|تقوى|التقوى|إحسان|الإحسان|الورع|توكل|التوكل|يقين|اليقين|آمنت بالله|استقم|عمل يبتغى)/
  },
  {
    id: 'calm',
    ar: 'الطمأنينة والصبر',
    en: 'Calm & Patience',
    re: /(?:صبر|الصبر|صابر|سكينة|السكينة|طمأنينة|يطمئن|لا تحزن|الهم|الهموم|حزن|كرب|كربة|فرج|يسر|يسروا|ولا تعسروا|بشروا|شوكة|ابتلاء|بلاء|خير له|الرضا|يرضى|رضوان|بشر|اطمأن|عسر|معسر|الشدة|رجاء|حسن الظن|أمل|يدمع|محزونون)/
  },
  {
    id: 'character',
    ar: 'حسن الخلق والرحمة',
    en: 'Character & Mercy',
    re: /(?:خلق|الأخلاق|رحم|رحمة|ارحم|يرحم|رفق|الرفق|رفيق|حليم|حلم|لين|حياء|الحياء|تواضع|تبسم|بوجه طلق|كلمة طيبة|أدب|عفو|صفح|غضب|لا تغضب|أحسنكم|سمحا|الأناة|لا يفرك|الخير كله|الشق|شق عليهم)/
  },
  {
    id: 'dhikr',
    ar: 'الذكر والشكر',
    en: 'Dhikr & Gratitude',
    re: /(?:ذكر|الذكر|يذكر الله|سبحان|الحمد لله|الله أكبر|لا إله إلا الله|شكر|الشكر|استغفر|الاستغفار|توبة|التوبة|تسبيح|تحميد|تكبير|تهليل|صلوا علي|يصلي علي|لسانه|أحب الكلام|الباقيات|حمد|حامدا)/
  },
  {
    id: 'knowledge',
    ar: 'العلم والعمل',
    en: 'Knowledge & Action',
    re: /(?:علم|العلم|تعلم|يعلم|فقه|قرآن|القرآن|اقرؤوا|خيركم|أحب الأعمال|أدومها|حكمة|نافع|طالب|تلاوة|حفظ|موعظة|نصيحة|سورة|الكتاب|يدل على خير|دل على خير|عمل|العمل|خطوة|سبيل)/
  },
  {
    id: 'kindness',
    ar: 'البر والتعاون',
    en: 'Kindness & Cooperation',
    re: /(?:البر|والديه|أمه|أبيه|صلة|الرحم|أخيه|أخاه|الجار|جاره|تعاون|عون|أعان|صدقة|الصدقة|يتيم|مسكين|ضعيف|تراحم|أطعم|السلام|أفشوا|المسلم أخو|خير الناس|نفع الناس|معروف|عاد أخاه|مريضا|أحب لأخيه|تحابوا|المؤمن للمؤمن|دعوة المرء|أقسط|المقسطين)/
  }
];

// Iconic beloved Jawami' al-Kalim patterns promoted to the very top 40+ cards
const BELOVED_PATTERNS = [
  /لا يرحم الناس لا يرحمه الله|من لا يرحم لا يرحم|الراحمون يرحمهم/,
  /تحقرن من المعروف شيئا|بوجه طلق/,
  /كل معروف صدقة/,
  /الرفق لا يكون في شيء إلا زانه|من يحرم الرفق يحرم الخير|إن الله رفيق يحب الرفق/,
  /يسروا ولا تعسروا|بشروا ولا تنفروا/,
  /إن الدين يسر/,
  /ما نقصت صدقة من مال/,
  /ليس الشديد بالصرعة/,
  /لا تغضب/,
  /الكلمة الطيبة صدقة|فليقل خيرا أو ليصمت/,
  /رحم الله رجلا سمحا/,
  /إن الله كتب الإحسان على كل شيء/,
  /من دل على خير فله مثل أجر فاعله/,
  /لا يؤمن أحدكم حتى يحب لأخيه/,
  /المسلم من سلم المسلمون/,
  /المؤمن للمؤمن كالبنيان/,
  /عجبا لأمر المؤمن/,
  /خيركم من تعلم القرآن وعلمه/,
  /اقرؤوا القرآن فإنه يأتي يوم القيامة شفيعا/,
  /سبحان الله وبحمده|أحب الكلام إلى الله/,
  /لأن أقول سبحان الله/,
  /إن الله ليرضى عن العبد/,
  /اتق الله حيثما كنت/,
  /آمنت بالله ثم استقم/,
  /دعوة المرء المسلم لأخيه بظهر الغيب/,
  /لا تدخلون الجنة حتى تؤمنوا|أفشوا السلام بينكم/,
  /إذا أحب الرجل أخاه فليخبره/,
  /من كان في حاجة أخيه|الله في عون العبد|من نفس عن مؤمن|فلينفس عن معسر/,
  /أحب الأعمال إلى الله أدومها/,
  /ما يصيب المسلم من نصب|حتى الشوكة يشاكها/,
  /الحياء لا يأتي إلا بخير|الحياء من الإيمان/,
  /إن فيك خصلتين يحبهما الله/,
  /إذا مات الإنسان انقطع عنه عمله/,
  /إذا عاد أخاه المسلم لم يزل في خرفة الجنة/,
  /الدين النصيحة/,
  /إن المقسطين عند الله على منابر من نور/,
  /البر حسن الخلق/,
  /أكمل المؤمنين إيمانا أحسنهم خلقا|إن من خياركم أحاسنكم أخلاقا/,
  /لا يفرك مؤمن مؤمنة/,
  /خيركم خيركم لأهله/,
  /المؤمن القوي خير وأحب/,
  /كان النبي صلى الله عليه وسلم يذكر الله على كل أحيانه/,
  /بر الوالدين|أحق الناس بحسن صحابتي|الجنة تحت|الوالد أوسط|رغم أنفه.*أدرك أبويه/,
  /من سره أن يبسط له في رزقه|فليصل رحمه/,
  /إن العين تدمع والقلب يحزن/,
  /لا تحاسدوا|كونوا عباد الله إخوانا/,
  /من سلك طريقا يلتمس فيه علما/,
  /تبسمك في وجه أخيك/,
  /ألا أخبركم بأهل الجنة.*كل هين لين|حرم على النار كل هين لين/,
  /ما تواضع أحد لله إلا رفعه/,
  /الحمد لله الذي أطعمنا وسقانا/,
  /إن الله طيب لا يقبل إلا طيبا/,
  /ما من مسلم يغرس غرسا/,
  /إنما الأعمال بالنيات/,
  /المتشبع بما لم يعط|الكلمة الطيبة/,
  /أحب الناس إلى الله أنفعهم/,
  /خير الناس أنفعهم/,
  /من لا يشكر الناس لا يشكر الله/,
  /استعن بالله ولا تعجز/,
  /لا يؤمن أحدكم حتى أكون أحب/,
  /من يرد الله به خيرا يفقهه في الدين/,
  /طعام الاثنين كافي الثلاثة/,
  /بلى فجدي نخلك/,
  /اللهم من ولي من أمر أمتي شيئا فرفق/,
  /إنما بعثت لأتمم/,
  /من كان يؤمن بالله واليوم الآخر فليكرم جاره|فليكرم ضيفه|فليصل رحمه/,
  /ما زال جبريل يوصيني بالجار/,
  /أحب الأعمال إلى الله.*الصلاة على وقتها|بر الوالدين/,
  /إن في الليل لساعة/,
  /الأرواح جنود مجندة/,
  /الساعي على الأرملة والمسكين/,
  /أنا وكافل اليتيم/,
  /إنما يرحم الله من عباده الرحماء/,
  /من صبر على/,
  /لا ينظر إلى صوركم وأموالكم/,
  /يبسط يده بالليل ليتوب|يا أيها الناس توبوا إلى الله|من تاب قبل أن تطلع|لو لم تذنبوا/,
  /يحسن بالله الظن/,
  /قد أفلح من أسلم|ليس الغنى عن كثرة العرض|انظروا إلى من أسفل منكم/,
  /أين المتحابون بجلالي|من عال جاريتين|نعمتان مغبون/,
  /أذهب الباس رب الناس|سبق المفردون/,
  /لا إله إلا الله العظيم الحليم|عند الكرب/,
  /إذا تقرب العبد إلي شبرا|اللهم أعط منفقا خلفا/,
  /يحب العبد التقي الغني الخفي|لا يستر عبد عبدا/,
  /الماهر بالقرآن|تطعم الطعام وتقرأ السلام|فأسمع بكاء الصبي/,
  /مثل الذي يذكر ربه|من قال لا إله إلا الله وحده/,
  /قبضت صفيه.*احتسب|أحب لأخيه ما يحب لنفسه/,
  /البر حسن الخلق|حسن الخلق/
];

// Exclude long stories, narrative episodes, judicial/oath rulings, warfare, ritual technicalities, harsh warnings
const EXCLUDE_STORY_OR_LEGAL_RE = new RegExp([
  // Narrative stories
  'بينما', 'بينا ', 'انطلق ثلاثة', 'مر رجل', 'كان فيمن كان قبلكم', 'ممن كان قبلكم',
  'فيما مضى', 'رجل ممن كان قبلكم', 'جاءنا رجل', 'فخر عليه جراد', 'يغتسل عريانا',
  'أربع من كن فيه', 'منافقا', 'خصلة من النفاق', 'اليهود ولا النصارى', 'أهل الكتاب',
  'أضيقه', 'يغزو جيش', 'يخسف بأولهم', 'تسعة أسياف', 'مؤتة', 'صفيحة يمانية',
  'مجالس الصعدات', 'كخ كخ', 'لا نأكل الصدقة', 'خليفة يحثي المال',
  // Oaths, vows, legal/judicial rulings, fiqh minutiae
  'من حلف على يمين', 'فليات التقوى', 'حنث', 'لا تحلفوا بالطواغي', 'لا تحلفوا بآبائكم',
  'الذهب بالذهب', 'والبر بالبر', 'والفضة بالفضة', 'ربا', 'الحدود', 'حدا على أحد',
  'رجم', 'الزنا', 'الجلد', 'جلد', 'سرقة', 'القصاص', 'الدية', 'جزية', 'غنائم', 'سبي',
  'الطلاق', 'طالق', 'لعان', 'أبصروها', 'هلال بن أمية', 'أرضعيه', 'أرضعتكما',
  'عشر رضعات', 'رضعات معلومات', 'المتعة', 'عام أوطاس', 'نكاح', 'وليمة', 'أولم', 'عرس',
  'لا يستنجي', 'ثلاثة أحجار', 'الحيض', 'النفاس', 'الجنابة', 'المذي', 'المني', 'الاحتلام',
  'البول', 'غائط', 'الخلاء', 'الحشوش', 'مضمض', 'استنثر', 'توضأ عند كل صلاة',
  'إذا أقيمت الصلاة فلا صلاة', 'يسبح على ظهر راحلته', 'لم أسمع أحدا منهم يقرأ',
  'الدواب تمر', 'يرفعون أبصارهم', 'فليضع كفيه', 'ضع كفيك وارفع مرفقيك', 'يلعق', 'بلعق الأصابع',
  'قضاء الحاجة', 'جنازة', 'كفن', 'غسل الميت', 'لقنوا موتاكم', 'عذاب القبر', 'تفتنون في القبور',
  'الدجال', 'الأسياف', 'قتال', 'جهاد', 'المجاهدين', 'نساء المجاهدين', 'خلف الخارج',
  'غزوة', 'تيمم', 'خفين', 'فليلبس', 'بعرفات', 'أحرم', 'محرم', 'صلاة الأوابين', 'ترمض الفصال',
  'استفتاح', 'يستفتح الصلاة', 'قراءة النبي', 'كانت مدا', 'سجود السهو', 'تشهد',
  'لا يزال قلب الكبير', 'لا يأتي زمان إلا والذي بعده شر', 'اسمعوا وأطيعوا', 'السمع والطاعة',
  'بطانتان', 'أمارة', 'إمارة', 'إنك ضعيف وإنها أمانة', 'أمراؤكم', 'خزي وندامة',
  'فإنها ملعونة', 'خذوا ما عليها ودعوها', 'لا تدع تمثالا', 'طمسته', 'طمث', 'شرب الخمر',
  'مسكر', 'الخمر', 'الكلب', 'كلبا', 'حمار', 'خنزير', 'مملوكا', 'مملوك', 'العبد المملوك',
  'المكاتب', 'جارية', 'فرض للمهاجرين', 'ديوان', 'أربعة آلاف',
  'دماء', 'قتل', 'تقتل', 'قاتل', 'اللعن', 'العن', 'جهنم', 'النار مثوى', 'يعذب', 'عذبته',
  'إبليس', 'يطيف به', 'جعل آدم', 'صورة آدم', 'خلقت الملائكة', 'من مارج', 'الأقدار',
  'مقادير الخلائق', 'خمسين ألف سنة', 'أبناء الدجال', 'مفاتح الغيب', 'يأجوج', 'مأجوج',
  'بما كان وبما هو كائن', 'لا تكتبوا عني', 'فليمحه', 'كذب علي متعمدا', 'ادعى إلى غير أبيه',
  'كرب لذلك وتربد وجهه', 'تفيض جبهته عرقا', 'قارورة', 'تسلت العرق', 'ديباجا',
  'ثلاث خلفات', 'عظام سمان', 'لبث بمكة عشر سنين', 'كان زكريا نجارا', 'الكريم ابن الكريم',
  'مرضعا في الجنة', 'قول علي', 'قول عمر', 'قول ابن', 'ما كنت لأقيم حدا',
  'يجثو بين يدي الرحمن', 'للخصومة يوم القيامة', 'أخنث', 'أخنع اسم',
  'يأتيهم باللحم', 'ذكروا اسم الله', 'الرؤيا يحبها', 'الرجلين من أصحاب النبي',
  'أبو جمعة الأنصاري', 'تبر عندنا', 'يحبسني', 'انتهيت إلى رسول الله', 'بكرسي حسبت قوائمه',
  'علم الرمي', 'فليس منا أو فقد عصى', 'من ودعهم الجمعات', 'ليختمن الله على قلوبهم',
  'إن الكافر إذا عمل حسنة', 'إنه لم يقل يوما رب اغفر لي', 'أهل النار', 'الربا',
  'أبو مسعود', 'فقلت لا أضرب', 'لأن يأخذ أحدكم حبله', 'آنيته أكثر من عدد نجوم',
  'تسمى ملك الأملاك', 'الخصومة', 'قاضيا', 'الحاكم', 'الشفعة', 'الرهن',
  'الوقف', 'الوصية', 'الميراث', 'فرائض', 'الخراج', 'الحج والعمرة',
  'الذبيحة', 'الأضحية', 'العقيقة', 'الصيد', 'الكفارة',
  'التشهد', 'قصر الصلاة', 'الجمع بين', 'صلاة الخوف', 'صلاة الكسوف',
  'الإيلاء', 'الفدية', 'الخلع', 'العدة', 'المهر', 'الشغار', 'التسري', 'الوطء', 'الجماع',
  'قبيحا', 'فاحشا', 'بذيا', 'شتم', 'الغيبة', 'التجسس', 'بئس', 'المتعال', 'الأخرس',
  'الأبرص', 'الأعمى والأقرع', 'ثلاثة في بني إسرائيل', 'رجل كان قبلكم', 'امرأة بغيا',
  'في كلب', 'امرأة دخلت النار في هرة', 'قردة', 'خنازير', 'صفر ولا هامة', 'عدوى', 'طيرة', 'شؤم',
  'الكلب الأسود', 'السحر', 'الكاهن', 'المنجم', 'التطير', 'القسامة',
  'الملاعنة', 'المغارم', 'النذور', 'الأيمان', 'شهادة الزور', 'الرشوة',
  'الغلول', 'الاحتكار', 'النجش', 'الميسر', 'القمار', 'المعازف', 'التصوير',
  'المصورين', 'الوشم', 'النمص', 'الفلج', 'الواصلة', 'إسبال', 'المسبل',
  'الخنزير', 'الميتة', 'السباع', 'ذي ناب', 'مخلب', 'الجلالة', 'آنية الذهب',
  'الخصاء', 'المخاط', 'البصاق', 'التثاؤب', 'السعوط', 'الحجامة',
  'اكتوى', 'الكي بالنار', 'النفث', 'الجان', 'الشيطان يبول', 'الشيطان يبيت', 'خياشيمه',
  'أفخاذ', 'عورة', 'الثوب', 'الإزار', 'اللحية', 'الشارب', 'الخضاب',
  'الأظافر', 'العانة', 'الإبط', 'الختان', 'الكبائر', 'أكبر الكبائر',
  'الموبقات', 'لعن الله', 'من تشبه', 'ليس منا من لطم', 'شق الجيوب', 'النياحة',
  'الدعوة بدعوى الجاهلية', 'مرتد', 'الردة', 'المنكر', 'النكير',
  'عذبوا', 'يقطعون', 'عجلوا بالجنازة', 'لا تبكوا على', 'الميت يعذب',
  'قال الله عز وجل العز إزاري'
].join('|'));

// Extra check for narrative-story sentence density
const STORY_OPEN_RE = /^(?:عن [^:]{1,60}قال:\s*)?(?:بينما|بينا|خرجنا|خرج رجل|انطلق|كان رجل|دخل رجل|جاء رجل|مر رجل|أتى رجل|سافر|بعث النبي|قدم علينا|أقبل)/;

const stripTashkeel = (s) => String(s || '').replace(/[\u064B-\u065F\u0670\u0640\u06D6-\u06ED]/g, '');
const cleanStr = (s) => String(s || '').replace(/\uFEFF/g, '').trim();
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function isStrictSahihBukhariOrMuslim(grade, takhrij) {
  const g = stripTashkeel(cleanStr(grade));
  if (g !== 'صحيح') return false;
  const tk = stripTashkeel(cleanStr(takhrij));
  if (/الأدب المفرد|خلق أفعال العباد|التاريخ الكبير|جزء القراءة|ضعيف|حسن/.test(tk)) return false;
  return /(?:متفق عليه|رواه البخاري|رواه مسلم|البخاري ومسلم|أخرجه البخاري|أخرجه مسلم)/.test(tk);
}

function isCleanConciseSaying(item) {
  const hadithAr = cleanStr(item.hadithAr);
  const explanationAr = cleanStr(item.explanationAr);
  const hadithEn = cleanStr(item.hadithEn);
  const explanationEn = cleanStr(item.explanationEn);
  const titleAr = cleanStr(item.titleAr);

  if (!hadithAr || !explanationAr || !hadithEn || !explanationEn) return false;
  if (EXCLUDE_IDS.has(Number(item.id))) return false;
  if (item.aiModified !== false) return false;
  if (!isStrictSahihBukhariOrMuslim(item.grade, item.takhrij)) return false;

  if (hadithAr.length < MIN_HADITH_AR_LEN || hadithAr.length > MAX_HADITH_AR_LEN) return false;
  if (hadithEn.length > MAX_HADITH_EN_LEN) return false;
  if (explanationAr.length > MAX_EXP_AR_LEN || explanationEn.length > MAX_EXP_EN_LEN) return false;

  const plain = stripTashkeel(`${titleAr} ${hadithAr}`);
  const plainHadith = stripTashkeel(hadithAr);
  const plainExp = stripTashkeel(explanationAr);

  if (EXCLUDE_STORY_OR_LEGAL_RE.test(plain)) return false;
  if (STORY_OPEN_RE.test(plainHadith)) return false;
  if (/بينما|بينا |انطلق ثلاثة|مر رجل|كان فيمن كان قبلكم/.test(plainExp)) return false;

  // Reject multi-turn narrative stories (too many speaker transitions)
  const turns = (plainHadith.match(/(?:فقال|فقلت|فقالت|فقالوا|فأتى|فذهب|فخرج|فرجع|فدخل|فبكى)/g) || []).length;
  if (turns >= 3) return false;

  // Reject Quranic-verse-abrogation or companion-only quotes (must contain Prophetic attribution)
  if (!/(?:النبي|رسول الله|مرفوعا|قال الله|صلى الله عليه وسلم|ﷺ)/.test(plainHadith)) return false;

  // Reject overly technical English legal markers
  if (/\b(?:retaliation|apostasy|stoning|flogging|fornication|menstruation|breastfeed|temporary marriage|ransom|booty|tribute|usury|ablution stones|oath|expiation|divorce|hypocrite)\b/i.test(`${hadithEn} ${explanationEn}`)) {
    return false;
  }

  return true;
}

function dedupeKeyFor(hadithAr) {
  const plain = stripTashkeel(hadithAr);
  // Extract core saying inside « » or after قال: when available to merge duplicate narrations of same hadith
  const qMatch = plain.match(/[«"]([^»"]+)[»"]/);
  const core = qMatch ? qMatch[1] : plain.replace(/^.*?(?:يقول|قال)\s*:?\s*/, '');
  const norm = core.replace(/[^\u0621-\u064A]/g, '');
  return norm.slice(0, 48);
}

function scoreItem(item) {
  const plain = stripTashkeel(`${item.titleAr || ''} ${item.hadithAr || ''} ${item.explanationAr || ''}`);
  const plainCore = stripTashkeel(`${item.titleAr || ''} ${item.hadithAr || ''}`);
  const tk = stripTashkeel(item.takhrij || '');
  let bestTheme = null;
  let bestHits = 0;

  for (const th of THEMES) {
    const coreMatch = plainCore.match(new RegExp(th.re.source, 'g'));
    const expMatch = plain.match(new RegExp(th.re.source, 'g'));
    const titleBoost = th.re.test(stripTashkeel(item.titleAr || '')) ? 3 : 0;
    const sc = (coreMatch ? coreMatch.length * 2 : 0) + (expMatch ? Math.min(3, expMatch.length) : 0) + titleBoost;
    if (sc > bestHits) {
      bestHits = sc;
      bestTheme = th.id;
    }
  }
  if (!bestTheme) {
    // Deterministic fallback across balanced categories based on content cues
    if (/الله|الجنة|الدنيا|الغنى|الأمل|كرب/.test(plainCore)) bestTheme = 'calm';
    else if (/عمل|صدق|نية|قلب|تقى|إيمان/.test(plainCore)) bestTheme = 'sincerity';
    else if (/علم|قرآن|كتاب|آية|سورة/.test(plainCore)) bestTheme = 'knowledge';
    else if (/توب|غفر|حمد|ذكر|سبح|شكر/.test(plainCore)) bestTheme = 'dhikr';
    else if (/أخ|جار|ناس|سلام|أنفق|معروف/.test(plainCore)) bestTheme = 'kindness';
    else bestTheme = 'character';
  }

  let belovedHits = 0;
  for (const re of BELOVED_PATTERNS) {
    if (re.test(plainCore)) belovedHits++;
  }

  const len = item.hadithAr.length;
  const elen = item.explanationAr.length;
  const bothSahih = /متفق عليه|البخاري ومسلم|رواه البخاري.*مسلم|رواه مسلم.*البخاري/.test(tk);

  const score =
    belovedHits * 50 +
    (bothSahih ? 22 : 8) +
    bestHits * 4 +
    (len <= 180 ? 18 : len <= 240 ? 12 : len <= 300 ? 6 : 2) +
    (elen <= 420 ? 10 : elen <= 650 ? 5 : 1) +
    (item.explanationEn.length <= 700 ? 4 : 0);

  return { theme: bestTheme, themeHits: bestHits, belovedHits, score, bothSahih };
}

async function fetchJson(url, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i === retries) return null;
      await new Promise((r) => setTimeout(r, 350 * (i + 1)));
    }
  }
  return null;
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let idx = 0;
  async function worker() {
    while (idx < items.length) {
      const cur = idx++;
      results[cur] = await fn(items[cur], cur);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker));
  return results;
}

async function main() {
  const existing = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8'));
  const existingItems = Array.isArray(existing.items) ? existing.items : [];
  console.log(`Loaded existing dataset: ${existingItems.length} items`);

  const poolById = new Map();
  let keptFromExisting = 0;

  for (const it of existingItems) {
    const normalized = {
      id: Number(it.id),
      grade: cleanStr(it.grade),
      gradeEn: cleanStr(it.gradeEn),
      takhrij: cleanStr(it.takhrij),
      takhrijEn: cleanStr(it.takhrijEn),
      titleAr: cleanStr(it.titleAr),
      hadithAr: cleanStr(it.hadithAr),
      explanationAr: cleanStr(it.explanationAr),
      hadithEn: cleanStr(it.hadithEn),
      explanationEn: cleanStr(it.explanationEn),
      urlAr: cleanStr(it.urlAr) || `https://hadeethenc.com/ar/browse/hadith/${it.id}`,
      urlEn: cleanStr(it.urlEn) || `https://hadeethenc.com/en/browse/hadith/${it.id}`,
      digest: cleanStr(it.digest) || sha256(cleanStr(it.hadithAr)),
      digestEn: cleanStr(it.digestEn) || sha256(cleanStr(it.hadithEn)),
      source: 'hadeethenc.com',
      aiModified: false
    };
    if (isCleanConciseSaying(normalized)) {
      poolById.set(normalized.id, normalized);
      keptFromExisting++;
    }
  }
  console.log(`Kept clean concise sayings from existing file: ${keptFromExisting}/${existingItems.length}`);

  // Fetch uplifting candidate list from HadeethEnc public API
  const candidateMeta = new Map();
  await mapPool(CATEGORY_IDS, 6, async (cid) => {
    for (let page = 1; page <= 4; page++) {
      const url = `${API_BASE}/hadeeths/list/?language=ar&category_id=${cid}&page=${page}&per_page=100`;
      const json = await fetchJson(url);
      if (!json || !Array.isArray(json.data) || !json.data.length) break;
      for (const row of json.data) {
        const id = Number(row.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        if (poolById.has(id)) continue;
        if (Array.isArray(row.translations) && !row.translations.includes('en')) continue;
        if (!candidateMeta.has(id)) {
          candidateMeta.set(id, { id, title: cleanStr(row.title) });
        }
      }
      const lastPage = Number(json.meta?.last_page || 1);
      if (page >= lastPage) break;
    }
  });

  // Pre-filter candidate titles to avoid unnecessary /one/ calls on obvious stories/legal items
  const toFetch = [];
  for (const meta of candidateMeta.values()) {
    if (EXCLUDE_IDS.has(meta.id)) continue;
    const plainTitle = stripTashkeel(meta.title);
    if (plainTitle.length > 320) continue;
    if (EXCLUDE_STORY_OR_LEGAL_RE.test(plainTitle)) continue;
    if (STORY_OPEN_RE.test(plainTitle)) continue;
    toFetch.push(meta);
  }
  console.log(`Discovered ${candidateMeta.size} new EN-translated IDs -> fetching ${toFetch.length} promising candidates from hadeethenc.com API...`);

  let fetchedOk = 0;
  let fetchedPassed = 0;
  await mapPool(toFetch, CONCURRENCY, async (meta) => {
    const ar = await fetchJson(`${API_BASE}/hadeeths/one/?language=ar&id=${meta.id}`);
    if (!ar || !isStrictSahihBukhariOrMuslim(ar.grade, ar.attribution)) return;

    const arItemCheck = {
      id: meta.id,
      grade: cleanStr(ar.grade),
      takhrij: cleanStr(ar.attribution),
      titleAr: cleanStr(ar.title),
      hadithAr: cleanStr(ar.hadeeth),
      explanationAr: cleanStr(ar.explanation)
    };
    if (
      !arItemCheck.hadithAr ||
      !arItemCheck.explanationAr ||
      arItemCheck.hadithAr.length < MIN_HADITH_AR_LEN ||
      arItemCheck.hadithAr.length > MAX_HADITH_AR_LEN ||
      arItemCheck.explanationAr.length > MAX_EXP_AR_LEN
    ) return;
    if (EXCLUDE_STORY_OR_LEGAL_RE.test(stripTashkeel(`${arItemCheck.titleAr} ${arItemCheck.hadithAr}`))) return;

    const en = await fetchJson(`${API_BASE}/hadeeths/one/?language=en&id=${meta.id}`);
    if (!en || Number(en.id) !== meta.id) return;
    fetchedOk++;

    const full = {
      id: meta.id,
      grade: arItemCheck.grade,
      gradeEn: cleanStr(en.grade),
      takhrij: arItemCheck.takhrij,
      takhrijEn: cleanStr(en.attribution),
      titleAr: arItemCheck.titleAr,
      hadithAr: arItemCheck.hadithAr,
      explanationAr: arItemCheck.explanationAr,
      hadithEn: cleanStr(en.hadeeth),
      explanationEn: cleanStr(en.explanation),
      urlAr: `https://hadeethenc.com/ar/browse/hadith/${meta.id}`,
      urlEn: `https://hadeethenc.com/en/browse/hadith/${meta.id}`,
      digest: sha256(arItemCheck.hadithAr),
      digestEn: sha256(cleanStr(en.hadeeth)),
      source: 'hadeethenc.com',
      aiModified: false
    };

    if (isCleanConciseSaying(full)) {
      poolById.set(full.id, full);
      fetchedPassed++;
    }
  });

  console.log(`Fetched EN pairs: ${fetchedOk}, passed strict clean filter: ${fetchedPassed}, total pool: ${poolById.size}`);

  // Score, deduplicate, and pick top 180 (ensuring all 6 themes are well represented while
  // placing the very best beloved Jawami' al-Kalim sayings in the first 40+ positions!)
  const scoredAll = [...poolById.values()]
    .map((item) => ({ item, meta: scoreItem(item) }))
    .sort((a, b) => (b.meta.score - a.meta.score) || (a.item.hadithAr.length - b.item.hadithAr.length) || (a.item.id - b.item.id));

  const deduped = [];
  const seenKeys = new Set();
  const seenTitleKeys = new Set();
  for (const entry of scoredAll) {
    const k = dedupeKeyFor(entry.item.hadithAr);
    const tk = stripTashkeel(entry.item.titleAr).replace(/[^\u0621-\u064A]/g, '').slice(0, 42);
    if ((k.length >= 16 && seenKeys.has(k)) || (tk.length >= 16 && seenTitleKeys.has(tk))) continue;
    if (k.length >= 16) seenKeys.add(k);
    if (tk.length >= 16) seenTitleKeys.add(tk);
    deduped.push(entry);
  }
  console.log(`After deduplication: ${deduped.length} unique clean concise Sahih sayings`);

  if (deduped.length < MIN_TOTAL) {
    throw new Error(`Insufficient clean concise Bukhari/Muslim sayings: ${deduped.length} < ${MIN_TOTAL}`);
  }

  // Pick up to TARGET_TOTAL:
  // First lock in the top 50 highest-scoring beloved Jawami' al-Kalim sayings,
  // then round-robin fill remaining slots to keep balanced theme coverage,
  // then top up by score if any theme ran short.
  const picked = [];
  const pickedIds = new Set();

  const TOP_LEAD = Math.min(50, deduped.length, TARGET_TOTAL);
  for (let i = 0; i < TOP_LEAD; i++) {
    const e = deduped[i];
    picked.push(e);
    pickedIds.add(e.item.id);
  }

  const perThemeTarget = Math.ceil(TARGET_TOTAL / THEMES.length);
  const themeCounts = Object.fromEntries(THEMES.map((t) => [t.id, 0]));
  for (const e of picked) themeCounts[e.meta.theme]++;

  let progressed = true;
  while (picked.length < TARGET_TOTAL && progressed) {
    progressed = false;
    for (const th of THEMES) {
      if (picked.length >= TARGET_TOTAL) break;
      if (themeCounts[th.id] >= perThemeTarget) continue;
      const next = deduped.find((e) => !pickedIds.has(e.item.id) && e.meta.theme === th.id);
      if (next) {
        picked.push(next);
        pickedIds.add(next.item.id);
        themeCounts[th.id]++;
        progressed = true;
      }
    }
  }

  if (picked.length < TARGET_TOTAL) {
    for (const e of deduped) {
      if (picked.length >= TARGET_TOTAL) break;
      if (pickedIds.has(e.item.id)) continue;
      picked.push(e);
      pickedIds.add(e.item.id);
      themeCounts[e.meta.theme]++;
    }
  }

  // Final output order: strictly by beloved/clarity score descending so the first 40+ cards
  // are ALWAYS the most iconic, concise, uplifting Jawami' al-Kalim sayings!
  picked.sort((a, b) => (b.meta.score - a.meta.score) || (a.item.hadithAr.length - b.item.hadithAr.length) || (a.item.id - b.item.id));

  const finalItems = picked.map(({ item, meta }) => ({
    id: item.id,
    theme: meta.theme,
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
    digest: item.digest,
    digestEn: item.digestEn,
    source: 'hadeethenc.com',
    aiModified: false
  }));

  // Hard integrity verification before writing
  for (const x of finalItems) {
    if (x.aiModified !== false) throw new Error(`aiModified violation on ${x.id}`);
    if (!x.hadithAr || !x.explanationAr || !x.hadithEn || !x.explanationEn) {
      throw new Error(`Missing 4-block field on ${x.id}`);
    }
    if (!isStrictSahihBukhariOrMuslim(x.grade, x.takhrij)) {
      throw new Error(`Non-Bukhari/Muslim violation on ${x.id}: ${x.grade} | ${x.takhrij}`);
    }
    if (x.hadithAr.length > MAX_HADITH_AR_LEN) {
      throw new Error(`Length > ${MAX_HADITH_AR_LEN} on ${x.id}: ${x.hadithAr.length}`);
    }
  }

  const out = {
    schema: 'bloomday.faith-bukhari-muslim.v12',
    source: 'hadeethenc.com',
    aiModified: false,
    total: finalItems.length,
    themes: THEMES.map((t) => ({
      id: t.id,
      ar: t.ar,
      en: t.en,
      count: finalItems.filter((x) => x.theme === t.id).length
    })),
    items: finalItems
  };

  fs.writeFileSync(OUT_FILE, JSON.stringify(out, null, 2) + '\n', 'utf8');
  console.log(`\nSaved ${finalItems.length} verbatim concise Bukhari/Muslim sayings to ${OUT_FILE}`);
  console.log('Theme breakdown:', out.themes.map((t) => `${t.id}=${t.count}`).join(', '));
  console.log('\nTop 25 preview:');
  for (const [i, x] of finalItems.slice(0, 25).entries()) {
    console.log(`${String(i + 1).padStart(2, ' ')}. [${x.id}] (${x.theme}, len=${x.hadithAr.length}, ${x.takhrij}) ${x.titleAr.slice(0, 75)}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
