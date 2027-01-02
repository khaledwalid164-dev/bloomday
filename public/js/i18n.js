// Bilingual i18n, NLP goal parser (AR + EN merged), feelings lexicon, badges, rituals & dynamic-TZ date helpers.
// 100% Node.js-safe (zero top-level window/document access).
import {
  normalizeNumbers,
  normText,
  splitInputClauses,
  categorizeText,
  detectDialect,
  parseSmartTask,
  parseQuickInput,
  detectMood,
  readFeelingsSafe
} from './quantity-parser.js';

export { normalizeNumbers, detectDialect, parseSmartTask, parseQuickInput, detectMood };

export const T = {
  ar: {
    brandSub: 'رحلتي نحو نسخة أجمل مني',
    navToday: 'اليوم', navStats: 'إحصائياتي', navCal: 'تقويمي', navAch: 'إنجازاتي',
    calmLabel: 'تنفس وهدوء', remindersLabel: 'التذكيرات', aiLabel: 'المساعد الذكي', settingsLabel: 'الإعدادات',
    newGoal: 'هدف جديد', sugTitle: 'اقتراحات اليوم لكِ', goalsTitle: 'أهدافي اليوم',
    footerFeedback: 'اقترحي فكرة أو تعديل',
    dayJourney: 'اليوم رقم {n} في رحلتك',
    leftInDay: 'باقي {t} على نهاية اليوم',
    streakDays: '{n} أيام متتالية', streakDay: 'يوم واحد متتالي',
    todayProgress: 'إنجاز اليوم', yourProgress: 'تقدّمك اليوم',
    completedOf: '{d} من {n} أهداف مكتملة',
    addFirstGoal: 'ابدئي بإضافة هدفك الأول',
    levelShort: 'المستوى {lv} · {name}',
    myEnergy: '🌸 طاقتي',
    pointsToNext: 'باقي {p} نقطة للمستوى «{n}»',
    topLevel: 'وصلتِ لأعلى مستوى!',
    energyTitle: 'كيف طاقتك الآن؟', energySub: 'تساعدني أختار لكِ أنسب خطة',
    noGoalsToday: 'لا أهداف لليوم بعد', noGoalsDay: 'لا أهداف في هذا اليوم',
    noGoalsSub: 'اختاري من الاقتراحات أو اكتبي ما في بالك — وأنا أفهمك.',
    msgTitle: 'رسالة اليوم لكِ', askAiBtn: 'اسألي مساعد BloomDay',
    finishTitle: 'ختام اليوم',
    reviewedText: 'قيّمتِ يومك اليوم ✓ — يمكنك قراءة التقرير أو تعديل تقييمك.',
    viewReport: 'عرض تقرير اليوم', editReview: 'تعديل التقييم',
    reviewPrompt: 'في آخر اليوم، صحّحي ما أنجزتِه واكتبي كيف كان يومك — وسأعطيك تقريرًا يفهمك.',
    reviewFirstPrompt: 'سجّلي أهدافك أولًا، وفي آخر اليوم قيّميه معي.',
    reviewBtn: 'قيّمي يومي', yesterdayUnreviewed: 'لم تقيّمي أمس بعد.', reviewNow: 'قيّميه الآن',
    daily: 'يوميًا', note: 'ملاحظة',
    groupMorning: 'الصباح', groupNoon: 'منتصف اليوم', groupEvening: 'المساء', groupAnytime: 'في أي وقت',
    forecastShow: '5 أيام', forecastHide: 'إخفاء', feelsLike: 'تشعر كأنها {t}°',
    humidity: 'رطوبة {h}%', wind: 'رياح {w} كم/س', rainChance: 'احتمال مطر {p}%',
    weatherLoading: 'جارٍ تحديث الطقس…', weatherUnavailable: 'الطقس غير متاح الآن (لا يوجد اتصال)',
    changeLocation: 'تغيير الدولة والمدينة',
    countryCount: '{n} دولة',
    majorCitiesTitle: 'أشهر المدن في {country}',
    liveNowPreview: 'الوقت والطقس الآن في {city}',
    citySearchHint: 'اختاري مدينة كبرى أو اكتبي اسم أي مدينة أخرى للبحث الحي…',
    weatherPlanBtn: 'خططي يومي حسب الطقس',
    localTimeNow: 'الوقت المحلي الآن',
    saved_local: 'اتحفظ على الجهاز', waiting_sync: 'في انتظار المزامنة',
    syncedTime: 'تمت المزامنة • الوقت', needs_review: 'في تعديلين محتاجين مراجعتك',
    storage_full: 'التغيير لم يُحفظ. راجعي المساحة',
    attachment_pending: 'النص محفوظ، الصورة لسه بترفع',
    verified_backup: 'آخر نسخة تم التحقق منها • التاريخ',
    synced: 'متزامن', localOnly: 'محلي', syncing: 'جارٍ المزامنة…',
    close: 'إغلاق', done: 'تم', save: 'حفظ', cancel: 'إلغاء', add: 'أضيفي',
    obTitle1: 'أهلًا بكِ في BloomDay ♡',
    obSub1: 'اختاري لغتك المفضّلة أولًا — يمكنكِ تغييرها في أي وقت.',
    obHaveId: 'لديّ معرّف مزامنة (Sync ID) سابق',
    obRestorePlaceholder: 'مثال: BD-XXXX-XXXX-XXXX',
    obRestoreBtn: 'استرجاع حسابي',
    obTitle2: 'عرّفيني عليكِ',
    obSub2: 'لأخصّص لكِ الوقت والطقس والاقتراحات بدقة.',
    obNameLabel: 'بماذا أناديكِ؟', obNamePh: 'مثال: سلمى',
    obCountryLabel: 'الدولة', obCountrySearch: 'ابحثي عن دولتك…',
    obCityLabel: 'المدينة', obCitySearch: 'اكتبي اسم مدينتك للبحث…',
    obTzPreview: 'المنطقة الزمنية: {tz}',
    obTitle3: 'مساحتك جاهزة تقريبًا',
    obSub3: 'احتفظي بهذا المعرّف لفتح بياناتك ومزامنتها على أي جهاز بدون ضياع.',
    obCopyId: 'نسخ المعرّف', obCopied: 'تم نسخ المعرّف ♡',
    obCycleOptTitle: 'ميزة إضافية: متتبع الدورة اللطيف',
    obCycleOptSub: 'اختياري تمامًا — يبقى مخفيًا إلا إذا اخترتِ تفعيله.',
    obBack: 'رجوع', obNext: 'التالي', obStart: 'ابدئي رحلتك',
    aiTitle: 'المساعد · رفيقكِ الذكي',
    aiSub: 'تسمعكِ وتفهم مشاعركِ ووقتكِ وطقس مدينتكِ — كصديقة حقيقية بجانبكِ ♡',
    aiLiveBadge: 'ذكاء حي متصل',
    aiLocalBadge: 'وضع محلي دافئ',
    aiQuick1: 'خططي يومي حسب الطقس', aiQuick2: 'طاقتي منخفضة اليوم',
    aiQuick3: 'ما توقعات الأيام القادمة؟', aiQuick4: 'اقتراح مساء هادئ',
    aiPlaceholder: 'احكيلي اللي في بالك أو اسأليني أي حاجة…',
    aiSend: 'إرسال', aiThinking: 'المساعد يفكّر معكِ…',
    aiVoiceStart: 'تحدثي بصوتك', aiVoiceStop: 'إيقاف المايك',
    aiSpeak: 'استمعي للرد',
    aiAddSuggestedRem: 'أضيفي التذكير ({time})',
    aiAddedRem: 'تم حفظ التذكير ومزامنته للتنبيهات ♡',
    aiToneLabel: 'أسلوب المساعد الآن: {tone}',
    aiLearnedTitle: 'ما فهمه المساعد عنكِ',
    aiDelMsg: 'حذف هذه الرسالة من ذاكرة المساعد',
    aiMsgDeleted: 'تم حذف الرسالة ولن يتذكرها المساعد',
    aiMemoryTitle: 'ما يعرفه المساعد عنكِ',
    aiMemoryEmpty: 'لا توجد ملاحظات محفوظة بعد. يمكنك إضافة أي تفضيل أو حذفه بحرية.',
    aiMemoryPh: 'أضيفي تفضيلًا (مثل: أفضّل المذاكرة صباحًا)',
    aiMemoryAdd: 'حفظ', aiMemoryClear: 'مسح كل ذاكرة الشات',
    aiMemoryClearConfirm: 'اضغطي مرة أخرى للمسح',
    aiMemoryCleared: 'تم مسح المحادثة وذاكرة المساعد نهائيًا',
    aiMemoryRemoved: 'تم حذف المعلومة ولن يستخدمها المساعد',
    aiPrivacyNote: 'أي رسالة أو معلومة تحذفينها تتوقف عن الظهور للمساعد فورًا وعلى كل أجهزتك المتزامنة.',
    pushBgTitle: 'إشعارات الخلفية حتى والتطبيق مقفول',
    pushBgSub: 'تصلكِ تذكيراتكِ ورسائل المساعد على شاشة جهازكِ أو هاتفكِ',
    pushProactiveTitle: 'رسائل اطمئنان استباقية لطيفة',
    pushProactiveSub: 'رسالة دافئة تلقائية وسط اليوم حسب حالتكِ',
    pushQuietLabel: 'ساعات الهدوء (بدون إشعارات):',
    pushTestBtn: 'جرّبي إشعار الآن',
    pushTestOk: 'وصل الإشعار التجريبي! ♡',
    pushTestFail: 'فعّلي إشعارات الخلفية أو اربطي تيليجرام أولًا.',
    pushSubOk: 'تم تفعيل إشعارات الخلفية بنجاح ♡',
    pushSubFail: 'تعذّر تفعيل إشعارات الخلفية في هذا المتصفح — يمكنكِ استخدام تيليجرام أو ملف التقويم.',
    tgTitle: 'تنبيهات تيليجرام (اختياري)',
    tgHint: 'اكتبي Chat ID الخاص بكِ في تيليجرام لو تحبّي تصلكِ رسائل المساعد هناك أيضًا.',
    tgSave: 'حفظ تيليجرام',
    installShort: 'تثبيت',
    installGuide: 'دليل التثبيت والتنزيل',
    spaceSearch: 'عايزة تعملي إيه؟',
    spaceRecent: 'آخر أداتين',
    howGuide: 'إزاي؟',
    installAppBtn: 'تثبيت كتطبيق',
    installIosTitle: 'تثبيت BloomDay على iPhone',
    installIosStep1: '1. اضغطي أيقونة المشاركة (Share) أسفل متصفح Safari.',
    installIosStep2: '2. اختاري «إضافة إلى الشاشة الرئيسية» (Add to Home Screen) ثم Add.',
    installOk: 'تم تثبيت BloomDay كتطبيق ♡',
    cycleTitle: 'متابعة الدورة', cycleDayBadge: 'يوم {d} · {p}',
    cycleLogToday: 'تسجيل بداية اليوم', cycleLogDate: 'تاريخ بداية الدورة',
    cycleLength: 'طول الدورة (أيام)', periodLength: 'مدة الدورة (أيام)',
    cycleNext: 'التوقع القادم: {date} (بعد {n} يوم)',
    cycleHistory: 'التواريخ المسجّلة', cycleEmpty: 'سجّلي تاريخ بداية آخر دورة لعرض نصائح لطيفة مخصّصة.',
    cycleNote: 'هذه التوقعات إرشادية وليست طبية.',
    remTitle: 'التذكيرات الذكية', remSub: 'تنبيهات لطيفة حسب وقت مدينتك والطقس.',
    remEnableBrowser: 'تفعيل إشعارات المتصفح', remBrowserOn: 'إشعارات المتصفح مفعّلة ✓',
    remBrowserOff: 'الإشعارات محظورة من المتصفح — يمكنكِ إضافة التذكير لتقويم الهاتف.',
    remAdd: 'إضافة تذكير', remNamePh: 'مثال: شرب كوب ماء أو مراجعة', remIcs: 'لتقويم الهاتف (.ics)',
    fbTitle: 'اقترحي تعديل أو إضافة', fbSub: 'أفكارك تساعدنا نطوّر BloomDay ليكون أقرب لاحتياجك.',
    fbCategory: 'النوع (تلقائي أو اختاري)', fbAuto: 'تصنيف تلقائي ذكي',
    fbPh: 'اكتبي الفكرة أو الميزة أو المشكلة التي واجهتك…',
    fbSend: 'إرسال الاقتراح', fbThanks: 'وصل اقتراحك وتم تصنيفه ضمن «{cat}» ♡ شكرًا لكِ!',
    fbOffline: 'تم حفظ اقتراحك محليًا وسيُرسل عند توفر الاتصال ♡',
    ownerTitle: 'لوحة أفكار المستخدمين (للمالك)',
    ownerTokenLabel: 'رمز المالك (BLOOMDAY_ADMIN_TOKEN)',
    ownerLoad: 'عرض التصنيفات', ownerTotal: 'إجمالي المقترحات: {n}',
    ownerEmpty: 'لا توجد مقترحات مسجّلة بعد.', ownerAuthErr: 'رمز المالك غير صحيح أو غير مضبوط على الخادم.',
    setTitle: 'الإعدادات', setLang: 'اللغة', setName: 'اسمك', setLocation: 'الدولة والمدينة',
    setTheme: 'المظهر', themeAuto: 'تلقائي', themeLight: 'فاتح', themeDark: 'داكن',
    setOptional: 'خيارات إضافية', setCycleToggle: 'متابعة الدورة اللطيفة',
    setCycleSub: 'ميزة اختيارية لعرض نصائح وتنبيهات مخصّصة في اليوم والتقويم',
    setSyncTitle: 'المزامنة بين الأجهزة', setSyncSub: 'استخدمي هذا المعرّف على هاتفك أو جهازك الثاني لتبقى كل تغييراتك محفوظة ومتزامنة.',
    setSyncNow: 'مزامنة الآن', setLinkLabel: 'ربط جهاز بمعرّف آخر', setLinkBtn: 'ربط ودمج',
    setSyncOk: 'تمت المزامنة بنجاح ♡', setSyncFail: 'تعذرت المزامنة الآن — بياناتك محفوظة محليًا.',
    setBadId: 'صيغة المعرّف غير صحيحة (مثال: BD-XXXX-XXXX-XXXX)',
    setDataTitle: 'النسخ الاحتياطي والبيانات', setExport: 'نسخة احتياطية JSON', setImport: 'استرجاع نسخة',
    setReset: 'مسح كل البيانات', setResetConfirm: 'اضغطي مرة أخرى للتأكيد',
    gratitudeLabel: 'شيء واحد صغير ممتنّة له اليوم (اختياري)',
    gratitudePh: 'مثال: كوب قهوة دافئ أو رسالة من صديقة…',
    addGoalSheet: 'اكتبي هدفك بكلماتك، أو اختاري شيئًا جاهزًا من الشريط.',
    addGoalPh: 'مثال: قراءة 20 صفحة بعد العصر',
    parseHint: 'اكتبي بحرية — أفهم الكمية والوقت والنوع تلقائيًا. مثال: «مذاكرة كيمياء ساعة ونصف الصبح»',
    repeatDaily: 'كرّريه كل يوم', readyTitle: 'أو اختاري شيئًا جاهزًا', all: 'الكل',
    statsWeek: 'أسبوع', statsMonth: 'شهر', statsYear: 'سنة',
    statsAvg: 'متوسط الإنجاز', statsActive: 'أيام نشطة', statsDone: 'أهداف منجزة', statsBest: 'أفضل يوم',
    statsNoData: 'لا توجد بيانات بعد', statsNoDataSub: 'أضيفي أهدافك اليوم، وبعد أول يوم ستبدأ الرسوم في الظهور هنا.',
    statsDailyChart: 'نسبة الإنجاز اليومية', statsMonthlyChart: 'متوسط الإنجاز في كل شهر',
    statsInsights: 'ما الذي يقوله يومك؟', statsHabits: 'قوة العادات', statsByCat: 'حسب المجال',
    statsByDow: 'حسب أيام الأسبوع', statsWhen: 'متى تنجزين؟',
    calTab: 'تقويم', gridTab: 'شبكة', calAvg: 'متوسط الشهر', calFull: '{n} أيام شبه مكتملة',
    calHint: 'اضغطي على أي يوم لتعديل أهدافه أو تقييمه.',
    less: 'أقل', more: 'أكثر', reviewed: 'تم التقييم', cycleDot: 'دورة',
    achTitle: 'أوسمتي', achPoints: '10 نقاط لكل هدف منجز، و30 ليوم كامل، و8 لكل تقييم.',
    revDone: 'أرسلي تقييمي', revHowMood: 'كيف كان مزاجك؟', revFeel: 'هل شعرتِ بشيء من هذه؟',
    revWrite: 'اكتبي ما تشائين عن يومك', revWritePh: 'مثال: ذاكرت كويس بس تعبت بعد العصر…',
    revCarry: 'ما رأيك أن نحمل هذه إلى غد؟',
    goalName: 'اسم الهدف', goalTarget: 'المطلوب', goalDoneSoFar: 'المنجز حتى الآن',
    goalNote: 'ملاحظة (اختياري)', goalPushTomorrow: 'أجّليه لغد', goalDelete: 'حذف الهدف',
    goalDeleted: 'تم حذف الهدف', undo: 'تراجع',
    ritualApplied: 'أضفتُ طقس «{name}» لأهدافك ♡',
    changeBtn: 'تغيير',
    selectedCountry: 'الدولة المختارة',
    selectedCity: 'المدينة المختارة',
    allGovsHint: 'كل المحافظات والمدن متاحة بالبحث الفوري',
    viewList: 'قائمة',
    viewTimeline: 'جدول زمني',
    newAppt: 'موعد جديد',
    apptTitle: 'عنوان الموعد',
    apptStart: 'وقت البدء',
    apptEnd: 'وقت الانتهاء',
    apptLoc: 'المكان (اختياري)',
    apptRem: 'التنبيه قبل (دقائق)',
    apptAdded: 'تم إضافة الموعد لجدولكِ ♡',
    apptDeleted: 'تم حذف الموعد',
    apptEmpty: 'لا توجد مواعيد مسجّلة اليوم بعد',
    apptIcs: 'إضافة للتقويم (.ics)',
    focusStart: 'ابدئي التركيز',
    focusTitle: 'جلسة تركيز هادئة',
    focusDone: 'أحسنتِ! انتهت جلسة التركيز ♡',
    focusPause: 'إيقاف مؤقت',
    focusResume: 'استئناف',
    focusMinutes: '{m} دقيقة',
    wellnessMenu: 'متابعة الدورة',
    wellnessSub: 'ميزة اختيارية لطيفة لفهم طاقتكِ وأعراضكِ',
    periodBannerOff: 'متابعة الدورة غير مفعّلة حاليًا — تبقى مخفية تمامًا حتى تفعّليها.',
    periodEnableNow: 'تفعيل متابعة الدورة',
    periodSymptomsTitle: 'كيف تشعرين اليوم؟',
    periodFlowTitle: 'درجة التدفق',
    periodAskAi: 'اسألي المساعد عن يومي والدورة',
    periodDisable: 'إيقاف وإخفاء الميزة',
    periodScheduleLabel: 'نصيحة لتنظيم جدولكِ اليوم',
    dialectAuto: 'تلقائي',
    dialectEG: 'مصري',
    dialectSA: 'سعودي / خليجي',
    dialectLEV: 'شامي',
    dialectMAG: 'مغاربي',
    dialectEN: 'إنجليزي',
    voiceRecording: 'جارٍ التسجيل… تحدّثي بحرية',
    voiceTranscribing: 'جارٍ تحويل صوتكِ إلى نص…',
    voiceStopSend: 'إيقاف وإرسال',
    voiceFailed: 'تعذّر فهم الصوت الآن — جرّبي مرة أخرى أو اكتبي رسالتكِ.',
    aiActionApplied: 'تم تطبيق التعديل في يومكِ ♡',
    aiActionUndo: 'تراجع',
    aiActionUndone: 'تم التراجع عن التعديل',
    printBtn: 'طباعة PDF',
    printStudioTitle: 'استوديو المخطط الورقي A4',
    printStudioSub: 'صفحة واحدة أنيقة مصمّمة بالذكاء الاصطناعي لطباعتها أو حفظها PDF.',
    printSyncToday: 'مزامنة أهداف اليوم',
    printExportPdf: 'حفظ / طباعة صفحة A4',
    printThemeRose: 'وردي ناعم',
    printThemeSage: 'أخضر مريمية',
    printThemeLavender: 'لافندر هادئ',
    printThemeInk: 'موفّر للحبر',
    printLayoutDaily: 'يومي متوازن',
    printLayoutStudy: 'مذاكرة وتركيز',
    printLayoutWellness: 'راحة وعناية',
    printLayoutMinimal: 'هادئ وبسيط',
    printWater: 'الماء (8 قطرات)',
    printMood: 'تقييم المزاج',
    printGratitude: 'أسطر الامتنان',
    printWeather: 'حالة الطقس',
    printCycle: 'مربع الدورة والطاقة',
    printQuick1: 'خلّي التصميم هادئ وموفّر للحبر',
    printQuick2: 'رتّبي جدولي لجلسات مذاكرة',
    printQuick3: 'حوّلي القالب لنمط أخضر مريمية',
    printQuick4: 'أضيفي اقتباس صباحي ملهم',
    printSinglePageNote: 'مضبوطة تلقائيًا لتُطبع في صفحة A4 واحدة فقط بدون تجاوز.',
    printChatPh: 'اطلبي من المساعد تعديل المخطط (مثال: غيّري الألوان للافندر وأضيفي أهدافي)…',
    printAiWelcome: 'أهلًا بكِ في استوديو المخطط الورقي ♡ أقدر أغيّر التصميم والألوان والأولويات والجدول فورًا — جرّبي أي طلب!',
    studyBtn: 'استوديو المذاكرة',
    studyTitle: 'استوديو المذاكرة الذكي',
    studySub: 'ارفعِي ملفاتكِ أو الصقي ملاحظاتكِ لتحويلها إلى ملخّصات وخرائط ذهنية وبطاقات واختبارات وملف NotebookLM.',
    studyBadge: 'مذاكرة AI',
    studyUpload: 'رفع ملفات (PDF / صور / DOCX / نصوص)',
    studyUploadHint: 'حتى 20 مصدرًا (تُدمج في 12 حزمة) · بحد أقصى 6 ميجابايت للملف · يدعم PDF وPNG/JPG/WEBP وDOCX وTXT/MD/CSV/JSON',
    studyPasteLabel: 'أو الصقي نصًا أو ملاحظات محاضرة',
    studyPastePh: 'الصقي ملخّص درس أو فقرة هنا…',
    studyGoalLabel: 'هدفكِ من هذه الجلسة',
    studyGoalPh: 'مثال: الاستعداد لاختبار الكيمياء خلال يومين',
    studyAnalyze: 'حلّلي المصادر وأنشئي الدفتر',
    studyAnalyzing: 'جارٍ تحليل المصادر وتجهيز الملخّص والبطاقات…',
    studyNoSources: 'أضيفي ملفًا واحدًا على الأقل أو الصقي نصًا لبدء التحليل.',
    studyTabSummary: 'الملخّص',
    studyTabAsk: 'اسألي مصادركِ',
    studyTabCards: 'البطاقات والاختبار',
    studyTabAudio: 'ملخّص صوتي',
    studyTabPlan: 'خطة المذاكرة',
    studyMindMap: 'الخريطة الذهنية',
    studyKeyPoints: 'أهم النقاط',
    studyFlashcards: 'البطاقات التعليمية',
    studyFlipHint: 'اضغطي على البطاقة لعرض الإجابة',
    studyQuiz: 'اختبار سريع',
    studyQuizScore: 'نتيجتكِ: {s} من {n}',
    studyAudioTitle: 'حلقة ملخّص صوتي (Audio Overview)',
    studyAudioPlay: 'تشغيل الملخّص الصوتي',
    studyAudioStop: 'إيقاف الصوت',
    studyAskPh: 'اسألي سؤالًا من داخل مصادركِ…',
    studyAskBtn: 'اسألي',
    studyPlanTitle: 'خطة مذاكرة مخصّصة',
    studyApplyPlan: 'أضيفي الخطة لأهدافي',
    studyApplyPdf: 'إرسال للطباعة PDF',
    studyNotebookLmTitle: 'جاهز لـ Google NotebookLM',
    studyNotebookLmHint: 'صدّري هذا الدفتر كملف Markdown منظّم أو انسخي المصادر وافتحي NotebookLM مباشرة.',
    studyExportMd: 'تصدير Markdown (.md)',
    studyCopySources: 'نسخ النصوص والمصادر',
    studyOpenNotebookLm: 'فتح Google NotebookLM',
    studySavedTitle: 'دفاتري المحفوظة',
    studyEmptySaved: 'لا توجد دفاتر مذاكرة محفوظة بعد.',
    studyDeleted: 'تم حذف دفتر المذاكرة',
    studySubject: 'المادة',
    studyDifficulty: 'المستوى',
    studyTags: 'الوسوم',
    studyEstMins: '{m} د',
    studyFilterAll: 'الكل',
    studyDifficulties: {
      beginner: 'مبتدئ',
      intermediate: 'متوسط',
      advanced: 'متقدم'
    },
    studyDomains: {
      stem: 'علوم وهندسة',
      medicine: 'طب وصحة',
      cs_tech: 'برمجة وتقنية',
      languages: 'لغات',
      humanities: 'علوم إنسانية',
      business: 'أعمال واقتصاد',
      law: 'قانون',
      islamic_studies: 'دراسات إسلامية',
      arts: 'فنون وتصميم',
      general: 'عام'
    },
    aiRedactBtn: 'حذف جزء',
    aiRedactTitle: 'حذف جزء محدّد من الرسالة',
    aiRedactHint: 'اختاري أو اكتبي الجملة التي تريدين إزالتها فقط — مع إبقاء باقي الرسالة.',
    aiRedactCustomPh: 'اكتبي أو الصقي النص المراد حذفه بدقة…',
    aiRedactApply: 'تطبيق الحذف الجزئي',
    aiRedactForget: 'إضافة الجزء المحذوف لقائمة النسيان الدائم',
    aiRedactedOk: 'تم حذف الجزء المحدّد وتحديث الذاكرة ♡',
    aiMultiSelect: 'تحديد متعدد',
    aiMultiCancel: 'إلغاء التحديد',
    aiDeleteSelected: 'حذف المحدّد ({n})',
    voiceGenderLabel: 'نوع الصوت',
    voiceFemale: 'أنثوي',
    voiceMale: 'رجالي',
    voicePresetLabel: 'اختيار الصوت المفضّل',
    voiceTestBtn: 'تجربة الصوت',
    voicePlaying: 'جارٍ التشغيل…',
    voiceStop: 'إيقاف',
    voiceFallbackNote: 'إذا تعذّر تشغيل الصوت مؤقتًا، سيُستخدم صوت المتصفح تلقائيًا.',
    companionStyleLabel: 'شخصية المساعد الذكي',
    companionFemale: 'رفيقة ذكية أنثوية دافئة',
    companionMale: 'رفيق ذكي هادئ وداعم',
    companionSettingsTitle: 'تخصيص الرفيق والصوت',
    fbRatingLabel: 'تقييمكِ للتجربة',
    fbSurfaceLabel: 'الجزء الذي يتعلق به الاقتراح',
    fbSurfaces: {
      general: 'عام',
      chat: 'المحادثة والرفيق',
      study: 'استوديو المذاكرة',
      print: 'الطباعة A4',
      weather: 'الطقس والموقع',
      cycle: 'متابعة الدورة',
      voice: 'الصوت والمايك',
      timeline: 'الجدول والمواعيد'
    },
    ownerUsers: 'المستخدمون النشطون',
    ownerAvgRating: 'متوسط التقييم',
    ownerSentiment: 'المشاعر العامة',
    ownerEmotions: 'أكثر الحالات شيوعًا',
    ownerAiToday: 'استخدام الذكاء اليوم',
    ownerVoices: 'الأصوات المستخدمة',
    ownerExportJson: 'تصدير JSON',
    ownerExportCsv: 'تصدير CSV',
    updateReadyBanner: 'يتوفر تحديث جديد ({v}) — بياناتكِ محفوظة بالكامل',
    updateNowBtn: 'تحديث الآن',
    updateNativeBanner: 'يتوفر إصدار جديد من التطبيق ({v}) يتطلب تحديث APK/المتجر',
    updateDownloadBtn: 'تحميل التحديث',
    updateChecking: 'جارٍ فحص التحديثات…',
    updateLatest: 'أنتِ على أحدث إصدار ({v}) ✓',
    updateCheckBtn: 'فحص التحديثات الآن',
    updateVersionLbl: 'الإصدار والتحديثات',
    fbCatNames: {
      ui: 'التصميم والواجهة', ai: 'المساعد الذكي', weather: 'الطقس والوقت', goals: 'الأهداف والعادات',
      wellness: 'العناية والدورة', sync: 'المزامنة والحساب', reminders: 'التذكيرات والإشعارات',
      bug: 'أخطاء ومشاكل', other: 'أفكار عامة'
    },
    // L1: 4-tab navigation & accessible labels (BD-37)
    drawerPrivacy: 'الخصوصية والمزامنة',
    drawerNameHint: 'اختاري اسمًا للمساعد (اختياري)',
    drawerMode: 'طريقة العرض',
    drawerClassic: 'كلاسيكي v5.2',
    drawerStudio: 'الاستوديو الكامل v10.0',
    drawerPicks: 'اختيارات اليوم في الاستوديو',
    drawerVoice: 'أهلًا بكِ، أتمنى لكِ يومًا هادئًا.',
    drawerCare: 'العناية الشخصية',
    drawerAuto: 'المزامنة المشفّرة التلقائية بين أجهزتك',
    drawerMetrics: 'مشاركة إحصاءات الاستخدام الأساسية لتحسين التطبيق',
    drawerTelemetryNote: 'ملاحظة: محادثاتك وملاحظاتك وبياناتك الشخصية لا تُشارك أبدًا.',
    drawerBackup: 'إنشاء نسخة محلية والتحقق منها',
    drawerVerified: 'تم التحقق من النسخة',
    drawerFailed: 'تعذّر التحقق من النسخة',
    drawerNote: 'خصوصيتك بيدكِ — اختاري ما يناسبكِ ببساطة، وتقدرين تغيّرين أي خيار في أي وقت.',
    drawerLocal: 'العمل دون إنترنت فقط (على هذا الجهاز)',
    drawerSafety: 'الخصوصية والأمان',
    drawerErase: 'مسح الجهاز أو الحذف من كل مكان',
    drawerLock: 'إخفاء تفاصيل الإشعارات على شاشة القفل',
    drawerLink: 'معرّف المزامنة وربط جهاز آخر',
    drawerExport: 'تصدير نسخة منقحة دون المحادثات والبيانات الحساسة',
    tabAch: "إنجازاتي",
    smartMerge: "دمج ذكي بدون حذف",
    keepMine: "الاحتفاظ بنسختي",
    loadLatest: "تحميل الأحدث",
    conflictRetry: "تعذّر تحميل النسخة. حاولي تاني.",
    backupFailed: "تعذّر الحفظ الاحتياطي. تعديلاتك كما هي.",
    backAgain: "اضغطي مرة أخرى للخروج",
    pickHeading: "اختيارات اليوم",
    pickSwap: "بديل",
    pickOpen: "افتح",
    pickMeal: "وجبة",
    pickStyle: "ألوان الإطلالة",
    pickPlay: "لعب 5 دقائق",
    pickTrip: "رحلة اليوم",
    hubLearn: "أتعلم",
    hubCare: "أعتني بنفسي",
    hubManage: "أدير يومي",
    hubExplore: "أستكشف",
    hubRecent: "مؤخرًا",
    hubBack: "رجوع إلى مساحتي",
    hubStudy: "المذاكرة",
    hubStudySub: "دفاتر وبحث في مصادرك",
    hubFaith: "القارئ الإيماني",
    hubFaithSub: "قراءة اختيارية",
    hubRoadmap: "خططي",
    hubRoadmapSub: "امتحانات وكبسولة زمنية وأدوات إضافية",
    hubKitchen: "المطبخ",
    hubKitchenSub: "530 وصفة وفيديو",
    hubOutfit: "إطلالتي",
    hubOutfitSub: "100 إطلالة محتشمة كاملة",
    hubPersonal: "العناية الشخصية",
    hubPersonalSub: "تنفّس وراحة وخيارات خاصة",
    hubMoney: "أموالي",
    hubMoneySub: "المصروفات والإيصالات وأسعار الصرف",
    hubPrintable: "مخططي الورقي",
    hubPrintableSub: "صفحة A4 واحدة",
    hubCustomize: "التخصيص",
    hubCustomizeSub: "التجربة والإعدادات والخصوصية",
    hubTravel: "السفر",
    hubTravelSub: "خطط وبرامج سياحية لبلدك",
    hubPlay: "وقتي",
    hubPlaySub: "(أفلام، هوايات، ألعاب)",
    hubCycle: "متابعة الدورة",
    hubCool: "طقس بارد",
    hubWarm: "طقس دافئ",
    hubMild: "طقس معتدل",
    hubFailed: "تعذر فتح المحتوى. حاولي مرة أخرى.",
    hubMenu: "القائمة والتثبيت والإعدادات",
    hubLang: "التبديل إلى الإنجليزية",
    drawerFieldAssistant: "اسم المساعد (اختياري)",
    drawerFieldClear: "مسح",
    drawerFieldTone: "أسلوب الرد",
    drawerFieldGentle: "لطيف",
    drawerFieldConcise: "مختصر",
    drawerFieldCoach: "مشجع",
    drawerFieldWeekStart: "بداية الأسبوع",
    drawerFieldCycleSync: "مزامنة بيانات الدورة",
    drawerFieldForget: "حذف عبارة نهائيًا + عدم التعلّم",
    drawerFieldPhrase: "عبارة لحذفها من كل السجلات…",
    drawerFieldPurge: "حذف نهائي",
    drawerFieldReporting: "الإبلاغ عن ردود الذكاء الاصطناعي",
    drawerFieldDescribe: "وصفي الرد غير المناسب أو المشكلة…",
    drawerFieldReport: "إبلاغ",
    drawerFieldPolicy: "سياسة الخصوصية وحذف البيانات",
    drawerFieldReported: "تم تسجيل البلاغ ✓",
    drawerFieldCopyError: "تعذّر النسخ",
    drawerFieldRevoked: "تم إلغاء هذا المعرّف نهائيًا.",
    drawerFieldInvalidFile: "ملف غير صالح",
    hubAssistant: "المساعد",
    tabToday: 'اليوم',
    tabHabits: 'عاداتي',
    tabWeekly: 'أسبوعي',
    tabSpace: 'مساحتي',
    navAriaLabel: 'التنقل الرئيسي',
    timerAriaLabel: 'مؤقت التركيز',
    // Light / rest days, scoped edits, recurrence & honest stats (BD-09..16, BD-33..34, BD-37)
    lightDayLabel: 'يوم خفيف',
    lightDayToggle: 'تفعيل وضع اليوم الخفيف',
    lightDayTargetLabel: 'هدف بديل لليوم الخفيف',
    restDayLabel: 'يوم راحة',
    restDayToggle: 'تحديد كيوم راحة معلن',
    habitScopeToday: 'اليوم فقط',
    habitScopeFromDate: 'من اليوم فصاعدًا',
    habitScopeStop: 'إيقاف السلسلة',
    habitFreqDaily: 'يوميًا',
    habitFreqEveryN: 'كل {n} أيام',
    habitFreqWeekdays: 'أيام محددة',
    habitFreqWeeklyQuota: '{n} مرات أسبوعيًا',
    habitFreqMonthlyQuota: '{n} مرات شهريًا',
    habitFreqCycle: '{on} أيام ثم {rest} راحة',
    habitFreqLastDay: 'آخر يوم في الشهر',
    weekStartLabel: 'بداية الأسبوع',
    calendarNumberSystemLabel: 'نظام الأرقام',
    remainingOneItem: 'باقي خطوة واحدة لإتمام اليوم',
    streakConsecutiveLabel: 'أيام متتالية',
    streakFlexibleLabel: 'مواظبة مرنة',
    weeklyPlannedLabel: 'مخطط',
    weeklyLoggedLabel: 'مسجل',
    weeklyUnknownLabel: 'غير مسجل',
    weeklyRestLabel: 'راحة',
    qtyConfirmTitle: 'تأكيد الكمية والوحدة',
    qtyAmbiguousHint: 'الرقم قد يحتمل أكثر من قراءة — اختاري القيمة الصحيحة قبل الحفظ.',
    qtyApplyBtn: 'اعتماد القيمة',
    ritualAlreadyAdded: 'أُضيف هذا الروتين اليوم بالفعل.',
    ritualAddSecondSession: 'إضافة جلسة ثانية صريحة',
    snoozeMergeOption: 'دمج التقدم مع استحقاق الغد',
    snoozeExtraSessionOption: 'إضافة كجلسة إضافية منفصلة',
    // Sync states
    syncStateLocal: 'على الجهاز',
    syncStateWaiting: 'بانتظار الاتصال',
    syncStateNeedsReview: 'تحتاج مراجعة',
    syncStateSynced: 'تمت المزامنة',
    syncStateUpdatedAt: 'آخر تحديث: {time}',
    // Erase local vs delete-all
    dataEraseLocalTitle: 'مسح النسخة المحلية فقط',
    dataEraseLocalDesc: 'يحذف البيانات من هذا الجهاز فقط مع إمكانية الاسترجاع لاحقًا.',
    dataEraseLocalBtn: 'مسح من هذا الجهاز',
    dataDeleteAllTitle: 'حذف شامل لكل البيانات',
    dataDeleteAllDesc: 'يحذف بياناتك محليًا ويطلب حذف النسخة المتزامنة نهائيًا.',
    dataDeleteAllBtn: 'حذف الكل نهائيًا',
    dataDeleteAllConfirm: 'تأكيد الحذف النهائي',
    dataDeleteAllDone: 'تم تنفيذ الحذف الشامل.',
    // Study capability notices (BD-36, X09)
    studyCapNoticeTitle: 'حدود وقدرات استوديو المذاكرة',
    studyCapLocalOnly: 'تُعالج الملفات محليًا على جهازك افتراضيًا قبل أي مشاركة صريحة.',
    studyCapTailPreserved: 'تم الاحتفاظ بنهاية النص عبر فهرسة الأجزاء دون قص صامت.',
    studyCapPagesIndexed: 'الصفحات المفهرسة: {n}',
    studyCapMissingPages: 'صفحات تحتاج إعادة إرفاق: {n}',
    studyCapArchivePrompt: 'بلغتِ الحد المقترح للدفاتر — يمكنكِ أرشفة دفتر قديم أو تصديره قبل الإضافة.',
    studyCapBinaryAttachNote: 'الملفات الثنائية الأصلية تُحفظ على الجهاز عند اختياركِ وتحتاج إعادة إرفاق على جهاز آخر.',
    // Faith reader notices (L1)
    faithReaderTitle: 'القارئ الإيماني',
    faithSourceUnavailable: 'النص الموثق غير متوفر حاليًا دون مصدر معتمد.',
    faithVerifySourceNote: 'يُعرض النص فقط عند توفر مصدر موثق قابل للمراجعة.',
    faithOfflineFallback: 'غير متاح دون اتصال حاليًا — لا تُعرض نصوص غير موثقة.',
    // Nutrition & conversational kitchen (K1)
    kitchenTitle: 'المطبخ الحواري والتغذية',
    kitchenAllergyFilter: 'المحظورات والحساسية أولًا',
    kitchenMatchExact: 'صورة مطابقة للطبق',
    kitchenMatchSimilar: 'صورة مرجعية مشابهة',
    kitchenMatchIngredient: 'صورة مكوّن فقط',
    kitchenWhyShown: 'ليه ظهر لي؟',
    kitchenResetPrefs: 'تصفير تفضيلات المطبخ',
    kitchenPlannedVsEaten: 'المخطط منفصل عن المأكول',
    kitchenServingsLabel: 'عدد الحصص: {n}',
    kitchenShoppingList: 'قائمة التسوق',
    kitchenTimerStart: 'بدء مؤقت الخطوة',
    // Interactive spending ledger (M1)
    ledgerTitle: 'دفتر الإنفاق التفاعلي',
    ledgerAddEntry: 'إضافة عملية',
    ledgerReviewRequired: 'بانتظار مراجعتكِ قبل الاعتماد',
    ledgerCurrencySelect: 'اختيار العملة يدويًا',
    ledgerLocalOnlyNotice: 'تبقى الإيصالات وتفاصيل الإنفاق على جهازكِ فقط ولا تُرفع تلقائيًا.',
    ledgerSplitLabel: 'مشاركة فاتورة',
    ledgerRefundLabel: 'مرتجع / استرداد',
    ledgerDuplicateWarning: 'تنبيه: قد تكون هذه العملية مكررة — لن يُحذف شيء تلقائيًا.',
    ledgerApproveBtn: 'اعتماد العملية',
    ledgerExcludeBtn: 'استبعاد البند',
    ledgerMonthlySummary: 'الملخص الشهري',
    ledgerComparePrevMonth: 'مقارنة بنفس عدد أيام الشهر الماضي',
    ledgerTopCategory: 'أعلى فئة',
    ledgerFixedVsVariable: 'ثابت مقابل متغير',
    ledgerEvidenceLabel: 'الدليل والمصدر',
    // Outfit style opinion (V1)
    outfitTitle: 'رأي في الإطلالة',
    outfitUploadHint: 'أضيفي صورة ملابس مفروشة أو من اختياركِ مع قص اختياري للوجه والخلفية.',
    outfitCropPrivacyNote: 'تُحفظ الصورة مؤقتًا فقط للتحليل وتُحذف فور الإلغاء.',
    outfitOccasionLabel: 'المناسبة والطقس',
    outfitStrengthsTitle: 'نقطتا قوة',
    outfitOneTweakTitle: 'تعديل واحد مقترح',
    outfitWardrobeSuggestions: 'اقتراحات من خزانتكِ',
    outfitManualPickFallback: 'اختيار القطع يدويًا متاح دائمًا عند غياب الرؤية.',
    outfitNoBodyJudgmentNote: 'التنسيق يركّز على القطع والألوان فقط دون أي تقييم للشكل أو العمر أو البشرة.',
    // Play, hobbies & recommendations (P1)
    playTitle: 'اللعب والهوايات والتوصيات',
    playTwentyQuestions: 'عشرون سؤالًا',
    playWordGuess: 'تخمين كلمة',
    playLogicPuzzle: 'ألغاز منطقية',
    playStoryBuilder: 'بناء قصة',
    playDrawChallenge: 'تحدي رسم',
    playNotebookQuiz: 'اختبار من دفتر مختار',
    playResumeBtn: 'استئناف',
    playSkipBtn: 'تخطي',
    playHintBtn: 'تلميح',
    hobbiesTitle: 'الهوايات',
    hobbyExerciseBtn: 'تمرين مقترح',
    recsTitle: 'توصيات عند الطلب',
    recsWatchedBtn: 'شاهدته / قرأته',
    recsNotMyTasteBtn: 'مش ذوقي',
    recsSaveBtn: 'حفظ',
    recsOfflineCatalogNote: 'تُعرض البيانات فقط من فهرس موثق مخزن أو يُعلن عن نقص الشبكة.',
    // Roadmap labels F01–F10
    f01Label: 'الامتحانات',
    f02Label: 'السفر',
    f03Label: 'كبسولة الزمن',
    f04Label: 'لوحة الأحلام',
    f05Label: 'مراجعة السنة',
    f06Label: 'زميلة المذاكرة',
    f07Label: 'مدرّب المهارات',
    f08Label: 'خزانة الملابس',
    f09Label: 'الادخار',
    f10Label: 'مكتبة الروتين العالمية',
    // C01: Assistant customization — ZERO suggested assistant names!
    assistantCustomTitle: 'تخصيص المساعد',
    assistantNameLabel: 'الاسم الذي تختارينه للمساعد',
    assistantNamePh: 'اكتبي الاسم الذي تفضّلينه أو اتركيه فارغًا',
    assistantNameClear: 'إزالة الاسم المخصّص',
    assistantNoPresetNamesNote: 'لا نختار أو نقترح أسماء جاهزة — التسمية اختياركِ الكامل.',
    assistantToneLabel: 'أسلوب الرد',
    assistantToneBrief: 'مختصر ومباشر',
    assistantToneCalm: 'هادئ',
    assistantToneCoach: 'توجيهي',
    assistantToneSilent: 'صامت عند الطلب',
    assistantToneCurious: 'أسئلة استكشافية',
    assistantReplyLangLabel: 'لغة الرد المستقلة',
    assistantDialectLabel: 'اللهجة المفضّلة للرد',
    assistantDialectNoCountryNote: 'فهم اللهجة لا يُستخدم لاستنتاج دولتكِ أو عملتكِ تلقائيًا.',
    assistantMoodFeedbackWrong: 'هذا التفسير غير صحيح — احذفيه من التوصيات'
  },
  en: {
    brandSub: 'My journey to a lovelier me',
    navToday: 'Today', navStats: 'Stats', navCal: 'Calendar', navAch: 'Badges',
    calmLabel: 'Calm & Breathe', remindersLabel: 'Reminders', aiLabel: 'AI Companion', settingsLabel: 'Settings',
    newGoal: 'New goal', sugTitle: "Today's suggestions", goalsTitle: 'My goals today',
    footerFeedback: 'Suggest an idea or change',
    dayJourney: 'Day {n} of your journey',
    leftInDay: '{t} left today',
    streakDays: '{n}-day streak', streakDay: '1-day streak',
    todayProgress: "today's progress", yourProgress: 'Your progress today',
    completedOf: '{d} of {n} goals complete',
    addFirstGoal: 'Start by adding your first goal',
    levelShort: 'Level {lv} · {name}',
    myEnergy: '🌸 My energy',
    pointsToNext: '{p} pts to “{n}”',
    topLevel: 'Top level reached!',
    energyTitle: "How's your energy right now?", energySub: 'Helps me tailor a gentle plan',
    noGoalsToday: 'No goals for today yet', noGoalsDay: 'No goals on this day',
    noGoalsSub: 'Pick from suggestions or write in your own words.',
    msgTitle: "Today's message", askAiBtn: 'Ask BloomDay AI',
    finishTitle: "Day's close",
    reviewedText: 'Reviewed today ✓ — read your report or edit anytime.',
    viewReport: "View today's report", editReview: 'Edit review',
    reviewPrompt: "At the end of the day, check off what you did and share how it went — I'll write a kind report.",
    reviewFirstPrompt: 'Log your goals first, then review your day with me.',
    reviewBtn: 'Review my day', yesterdayUnreviewed: "You haven't reviewed yesterday yet.", reviewNow: 'Review now',
    daily: 'daily', note: 'note',
    groupMorning: 'Morning', groupNoon: 'Midday', groupEvening: 'Evening', groupAnytime: 'Anytime',
    forecastShow: '5 days', forecastHide: 'Hide', feelsLike: 'Feels like {t}°',
    humidity: 'Humidity {h}%', wind: 'Wind {w} km/h', rainChance: 'Rain {p}%',
    weatherLoading: 'Updating weather…', weatherUnavailable: 'Weather unavailable offline',
    changeLocation: 'Change country & city',
    countryCount: '{n} countries',
    majorCitiesTitle: 'Major cities in {country}',
    liveNowPreview: 'Live time & weather in {city}',
    citySearchHint: 'Pick a major city or type any city/town for live search…',
    weatherPlanBtn: 'Weather-smart plan',
    localTimeNow: 'Local time now',
    saved_local: 'Saved on this device', waiting_sync: 'Waiting to sync',
    syncedTime: 'Synced • time', needs_review: 'Two edits need review',
    storage_full: 'Change not saved. Check storage',
    attachment_pending: 'Text saved. Photo pending',
    verified_backup: 'Last verified backup • date',
    synced: 'Synced', localOnly: 'Local', syncing: 'Syncing…',
    close: 'Close', done: 'Done', save: 'Save', cancel: 'Cancel', add: 'Add',
    obTitle1: 'Welcome to BloomDay ♡',
    obSub1: 'Choose your language first — you can switch anytime.',
    obHaveId: 'I already have a Sync ID',
    obRestorePlaceholder: 'e.g. BD-XXXX-XXXX-XXXX',
    obRestoreBtn: 'Restore my account',
    obTitle2: 'Tell me about you',
    obSub2: 'So I can match your local time, live weather, and daily tips.',
    obNameLabel: 'What should I call you?', obNamePh: 'e.g. Maya',
    obCountryLabel: 'Country', obCountrySearch: 'Search your country…',
    obCityLabel: 'City', obCitySearch: 'Type your city to search…',
    obTzPreview: 'Timezone: {tz}',
    obTitle3: 'Almost ready!',
    obSub3: 'Keep this Sync ID to safely sync your BloomDay across any device.',
    obCopyId: 'Copy ID', obCopied: 'Sync ID copied ♡',
    obCycleOptTitle: 'Optional: Gentle cycle tracking',
    obCycleOptSub: 'Completely optional — stays hidden unless turned on.',
    obBack: 'Back', obNext: 'Next', obStart: 'Start my journey',
    aiTitle: 'Assistant · Your Companion',
    aiSub: 'Listens warmly, understands your feelings, time, and city weather — like a real friend ♡',
    aiLiveBadge: 'Live AI connected',
    aiLocalBadge: 'Cozy offline mode',
    aiQuick1: 'Plan my day with the weather', aiQuick2: 'I feel low energy today',
    aiQuick3: 'What should I prep next 3 days?', aiQuick4: 'Calm evening idea',
    aiPlaceholder: 'Share what is on your mind or talk freely…',
    aiSend: 'Send', aiThinking: 'Assistant is thinking…',
    aiVoiceStart: 'Speak by voice', aiVoiceStop: 'Stop mic',
    aiSpeak: 'Listen to reply',
    aiAddSuggestedRem: 'Add reminder ({time})',
    aiAddedRem: 'Reminder saved & synced for push alerts ♡',
    aiToneLabel: 'Current tone: {tone}',
    aiLearnedTitle: 'What Assistant understands',
    aiDelMsg: 'Delete this message from AI memory',
    aiMsgDeleted: 'Message deleted — Assistant will forget it',
    aiMemoryTitle: 'What Assistant remembers',
    aiMemoryEmpty: 'No saved notes yet. Add or delete any preference anytime.',
    aiMemoryPh: 'Add a preference (e.g. I study best in the morning)',
    aiMemoryAdd: 'Save', aiMemoryClear: 'Clear chat & AI memory',
    aiMemoryClearConfirm: 'Tap again to clear',
    aiMemoryCleared: 'Chat & AI memory permanently cleared',
    aiMemoryRemoved: 'Memory removed — Assistant stopped using it',
    aiPrivacyNote: 'Anything you delete is removed immediately from Assistant across all synced devices.',
    pushBgTitle: 'Background push even when closed',
    pushBgSub: 'Get reminders & gentle check-ins right on your phone or PC',
    pushProactiveTitle: 'Proactive caring check-ins',
    pushProactiveSub: 'One soft mid-day note tuned to how you’ve been feeling',
    pushQuietLabel: 'Quiet hours (no alerts):',
    pushTestBtn: 'Send test notification',
    pushTestOk: 'Test notification sent! ♡',
    pushTestFail: 'Enable background push or link Telegram first.',
    pushSubOk: 'Background notifications enabled ♡',
    pushSubFail: 'Push is unavailable in this browser — try Telegram alerts or .ics export.',
    tgTitle: 'Telegram Alerts (Optional)',
    tgHint: 'Enter your Telegram Chat ID if you also want Assistant check-ins on Telegram.',
    tgSave: 'Save Telegram',
    installShort: 'Install',
    installGuide: 'Installation guide and downloads',
    spaceSearch: 'What would you like to do?',
    spaceRecent: 'Recent',
    howGuide: 'How?',
    installAppBtn: 'Install as App',
    installIosTitle: 'Install BloomDay on iPhone',
    installIosStep1: '1. Tap the Share button at the bottom of Safari.',
    installIosStep2: '2. Choose “Add to Home Screen” and tap Add.',
    installOk: 'BloomDay installed as an app ♡',
    cycleTitle: 'Cycle Tracker', cycleDayBadge: 'Day {d} · {p}',
    cycleLogToday: 'Log period start today', cycleLogDate: 'Period start date',
    cycleLength: 'Cycle length (days)', periodLength: 'Period length (days)',
    cycleNext: 'Next estimate: {date} (in {n}d)',
    cycleHistory: 'Logged start dates', cycleEmpty: 'Log your last period start for gentle phase-aware tips.',
    cycleNote: 'Estimates are informational, not medical advice.',
    remTitle: 'Smart Reminders', remSub: 'Gentle nudges tuned to your city clock & weather.',
    remEnableBrowser: 'Enable browser notifications', remBrowserOn: 'Browser notifications enabled ✓',
    remBrowserOff: 'Notifications blocked — you can export to your phone calendar.',
    remAdd: 'Add reminder', remNamePh: 'e.g. Sip water or evening stretch', remIcs: 'Add to calendar (.ics)',
    fbTitle: 'Suggest an idea or change', fbSub: 'Your requests shape what we build next in BloomDay.',
    fbCategory: 'Category (auto or pick)', fbAuto: 'Smart auto-classify',
    fbPh: 'Share an idea, tweak, or bug you noticed…',
    fbSend: 'Submit idea', fbThanks: 'Received and grouped under “{cat}” ♡ Thank you!',
    fbOffline: 'Saved offline — will send once back online ♡',
    ownerTitle: 'Owner Feedback Insights',
    ownerTokenLabel: 'Admin token (BLOOMDAY_ADMIN_TOKEN)',
    ownerLoad: 'Load summary', ownerTotal: 'Total requests: {n}',
    ownerEmpty: 'No feedback submitted yet.', ownerAuthErr: 'Invalid or unconfigured admin token.',
    setTitle: 'Settings', setLang: 'Language', setName: 'Your name', setLocation: 'Country & city',
    setTheme: 'Appearance', themeAuto: 'Auto', themeLight: 'Light', themeDark: 'Dark',
    setOptional: 'Optional features', setCycleToggle: 'Gentle cycle tracking',
    setCycleSub: 'Optional self-care toggle adding soft tips & subtle calendar dots',
    setSyncTitle: 'Cross-device sync', setSyncSub: 'Use this ID on another phone or laptop to stay seamlessly synced.',
    setSyncNow: 'Sync now', setLinkLabel: 'Link another device ID', setLinkBtn: 'Link & merge',
    setSyncOk: 'Synced cleanly ♡', setSyncFail: 'Could not sync now — kept safely locally.',
    setBadId: 'Invalid Sync ID format (e.g. BD-XXXX-XXXX-XXXX)',
    setDataTitle: 'Backup & data', setExport: 'Export JSON backup', setImport: 'Restore backup',
    setReset: 'Erase all data', setResetConfirm: 'Tap again to confirm',
    gratitudeLabel: 'One small thing you are grateful for (optional)',
    gratitudePh: 'e.g. warm tea or a kind text…',
    addGoalSheet: 'Write freely in your own words, or tap a ready-made idea.',
    addGoalPh: 'e.g. read 20 pages this afternoon',
    parseHint: 'Write freely — I detect amount, time, and category automatically (Arabic & English).',
    repeatDaily: 'Repeat daily', readyTitle: 'Or pick something ready-made', all: 'All',
    statsWeek: 'Week', statsMonth: 'Month', statsYear: 'Year',
    statsAvg: 'Average', statsActive: 'Active days', statsDone: 'Goals done', statsBest: 'Best day',
    statsNoData: 'No data yet', statsNoDataSub: 'Add goals today and your charts will bloom here.',
    statsDailyChart: 'Daily completion rate', statsMonthlyChart: 'Monthly average',
    statsInsights: 'What your days say', statsHabits: 'Habit strength', statsByCat: 'By category',
    statsByDow: 'By weekday', statsWhen: 'When you finish',
    calTab: 'Calendar', gridTab: 'Grid', calAvg: 'Month avg', calFull: '{n} near-full days',
    calHint: 'Tap any day to view or edit goals.',
    less: 'Less', more: 'More', reviewed: 'Reviewed', cycleDot: 'Cycle',
    achTitle: 'My badges', achPoints: '10 pts per goal, 30 for a full day, 8 per review.',
    revDone: 'Submit review', revHowMood: 'How was your mood?', revFeel: 'Did you feel any of these?',
    revWrite: 'Write whatever you like about today', revWritePh: 'e.g. focused well but felt tired at noon…',
    revCarry: 'Carry these over to tomorrow?',
    goalName: 'Goal name', goalTarget: 'Target', goalDoneSoFar: 'Done so far',
    goalNote: 'Note (optional)', goalPushTomorrow: 'Move to tomorrow', goalDelete: 'Delete goal',
    goalDeleted: 'Goal deleted', undo: 'Undo',
    ritualApplied: 'Added “{name}” ritual ♡',
    changeBtn: 'Change',
    selectedCountry: 'Selected country',
    selectedCity: 'Selected city',
    allGovsHint: 'All governorates & cities are available via live search',
    viewList: 'List',
    viewTimeline: 'Timeline',
    newAppt: 'New appointment',
    apptTitle: 'Appointment title',
    apptStart: 'Start time',
    apptEnd: 'End time',
    apptLoc: 'Location (optional)',
    apptRem: 'Remind before (mins)',
    apptAdded: 'Appointment added to your timeline ♡',
    apptDeleted: 'Appointment deleted',
    apptEmpty: 'No appointments scheduled for today yet',
    apptIcs: 'Add to calendar (.ics)',
    focusStart: 'Start focus',
    focusTitle: 'Calm Focus Session',
    focusDone: 'Lovely work! Focus session complete ♡',
    focusPause: 'Pause',
    focusResume: 'Resume',
    focusMinutes: '{m} min',
    wellnessMenu: 'Cycle Tracker',
    wellnessSub: 'Gentle optional view for energy & symptoms',
    periodBannerOff: 'Cycle tracking is currently off — it stays completely hidden unless you enable it.',
    periodEnableNow: 'Enable cycle tracking',
    periodSymptomsTitle: 'How are you feeling today?',
    periodFlowTitle: 'Flow level',
    periodAskAi: 'Ask Assistant about today & my cycle',
    periodDisable: 'Turn off & hide feature',
    periodScheduleLabel: 'Gentle scheduling tip',
    dialectAuto: 'Auto',
    dialectEG: 'Egyptian',
    dialectSA: 'Saudi / Gulf',
    dialectLEV: 'Levantine',
    dialectMAG: 'Maghrebi',
    dialectEN: 'English',
    voiceRecording: 'Recording… speak freely',
    voiceTranscribing: 'Transcribing your voice…',
    voiceStopSend: 'Stop & send',
    voiceFailed: 'Could not transcribe audio right now — please retry or type your message.',
    aiActionApplied: 'Updated your day ♡',
    aiActionUndo: 'Undo',
    aiActionUndone: 'Change undone',
    printBtn: 'Print PDF',
    printStudioTitle: 'A4 Printable Planner Studio',
    printStudioSub: 'One airy AI-co-designed sheet ready to print or save as PDF.',
    printSyncToday: "Sync today's goals",
    printExportPdf: 'Save / Print 1-Page A4',
    printThemeRose: 'Soft Rose',
    printThemeSage: 'Sage',
    printThemeLavender: 'Lavender',
    printThemeInk: 'Ink Saver',
    printLayoutDaily: 'Balanced Daily',
    printLayoutStudy: 'Study & Focus',
    printLayoutWellness: 'Calm Wellness',
    printLayoutMinimal: 'Minimal',
    printWater: 'Water (8 droplets)',
    printMood: 'Mood tracker',
    printGratitude: 'Gratitude lines',
    printWeather: 'Live weather badge',
    printCycle: 'Cycle & energy box',
    printQuick1: 'Switch to clean ink-saver minimal',
    printQuick2: 'Arrange my schedule for study blocks',
    printQuick3: 'Use a calm sage theme',
    printQuick4: 'Add a gentle morning quote',
    printSinglePageNote: 'Fitted automatically to print on strictly 1 A4 page with zero overflow.',
    printChatPh: 'Ask Assistant to adjust your planner (e.g. lavender theme & sync today)…',
    printAiWelcome: 'Welcome to your A4 Printable Studio ♡ I can instantly tweak themes, layouts, priorities, and blocks — just ask!',
    studyBtn: 'Study Studio',
    studyTitle: 'Smart Study Studio',
    studySub: 'Upload files or paste notes to generate cited summaries, mind maps, flashcards, quizzes & NotebookLM exports.',
    studyBadge: 'AI Study',
    studyUpload: 'Upload files (PDF / Images / DOCX / Text)',
    studyUploadHint: 'Up to 20 sources (packed into 12 chunks) · Max 6 MB per file · Supports PDF, PNG/JPG/WEBP, DOCX & TXT/MD/CSV/JSON',
    studyPasteLabel: 'Or paste text or lecture notes',
    studyPastePh: 'Paste a lesson summary or paragraph here…',
    studyGoalLabel: 'Your goal for this session',
    studyGoalPh: 'e.g. Prepare for my chemistry exam in 2 days',
    studyAnalyze: 'Analyze sources & build notebook',
    studyAnalyzing: 'Analyzing sources and building your summary & cards…',
    studyNoSources: 'Add at least one file or paste text to start analyzing.',
    studyTabSummary: 'Summary',
    studyTabAsk: 'Ask Sources',
    studyTabCards: 'Cards & Quiz',
    studyTabAudio: 'Audio Overview',
    studyTabPlan: 'Study Plan',
    studyMindMap: 'Mind Map',
    studyKeyPoints: 'Key Points',
    studyFlashcards: 'Flashcards',
    studyFlipHint: 'Tap a card to flip for the answer',
    studyQuiz: 'Quick Quiz',
    studyQuizScore: 'Your score: {s} of {n}',
    studyAudioTitle: 'Audio Overview Script',
    studyAudioPlay: 'Play Audio Overview',
    studyAudioStop: 'Stop audio',
    studyAskPh: 'Ask a question grounded in your sources…',
    studyAskBtn: 'Ask',
    studyPlanTitle: 'Personalized Study Plan',
    studyApplyPlan: 'Add plan to my goals',
    studyApplyPdf: 'Send to Print PDF',
    studyNotebookLmTitle: 'Ready for Google NotebookLM',
    studyNotebookLmHint: 'Export this notebook as structured Markdown or copy your sources to open directly in NotebookLM.',
    studyExportMd: 'Export Markdown (.md)',
    studyCopySources: 'Copy sources text',
    studyOpenNotebookLm: 'Open Google NotebookLM',
    studySavedTitle: 'Saved Notebooks',
    studyEmptySaved: 'No saved study notebooks yet.',
    studyDeleted: 'Study notebook deleted',
    studySubject: 'Subject',
    studyDifficulty: 'Difficulty',
    studyTags: 'Tags',
    studyEstMins: '{m} min',
    studyFilterAll: 'All',
    studyDifficulties: {
      beginner: 'Beginner',
      intermediate: 'Intermediate',
      advanced: 'Advanced'
    },
    studyDomains: {
      stem: 'STEM',
      medicine: 'Medicine',
      cs_tech: 'CS & Tech',
      languages: 'Languages',
      humanities: 'Humanities',
      business: 'Business',
      law: 'Law',
      islamic_studies: 'Islamic Studies',
      arts: 'Arts',
      general: 'General'
    },
    aiRedactBtn: 'Redact part',
    aiRedactTitle: 'Redact a specific part of this message',
    aiRedactHint: 'Pick or type only the snippet you want removed — keeping the rest of the message intact.',
    aiRedactCustomPh: 'Type or paste the exact snippet to remove…',
    aiRedactApply: 'Apply redaction',
    aiRedactForget: 'Add removed snippet to permanent forget list',
    aiRedactedOk: 'Snippet removed & memory updated ♡',
    aiMultiSelect: 'Multi-select',
    aiMultiCancel: 'Cancel selection',
    aiDeleteSelected: 'Delete selected ({n})',
    voiceGenderLabel: 'Voice gender',
    voiceFemale: 'Female',
    voiceMale: 'Male',
    voicePresetLabel: 'Preferred voice',
    voiceTestBtn: 'Preview voice',
    voicePlaying: 'Playing…',
    voiceStop: 'Stop',
    voiceFallbackNote: 'If voice playback is temporarily unavailable, your browser voice plays automatically.',
    companionStyleLabel: 'Companion persona',
    companionFemale: 'Warm female companion',
    companionMale: 'Calm supportive male companion',
    companionSettingsTitle: 'Companion & Voice Preferences',
    fbRatingLabel: 'Rate your experience',
    fbSurfaceLabel: 'Feature area',
    fbSurfaces: {
      general: 'General',
      chat: 'AI Chat & Companion',
      study: 'Study Studio',
      print: 'Printable A4',
      weather: 'Weather & Location',
      cycle: 'Cycle Tracker',
      voice: 'Voice & Mic',
      timeline: 'Timeline & Schedule'
    },
    ownerUsers: 'Active users',
    ownerAvgRating: 'Average rating',
    ownerSentiment: 'Sentiment split',
    ownerEmotions: 'Top emotions',
    ownerAiToday: 'AI calls today',
    ownerVoices: 'Voice usage',
    ownerExportJson: 'Export JSON',
    ownerExportCsv: 'Export CSV',
    updateReadyBanner: 'Update ready ({v}) — all your data is safely preserved',
    updateNowBtn: 'Update now',
    updateNativeBanner: 'A newer app release ({v}) requires updating the APK/Store build',
    updateDownloadBtn: 'Download update',
    updateChecking: 'Checking for updates…',
    updateLatest: 'You are on the latest version ({v}) ✓',
    updateCheckBtn: 'Check for updates',
    updateVersionLbl: 'Version & Updates',
    fbCatNames: {
      ui: 'Design & UI', ai: 'AI Companion', weather: 'Weather & Clock', goals: 'Goals & Habits',
      wellness: 'Wellness & Cycle', sync: 'Sync & Account', reminders: 'Reminders & Alerts',
      bug: 'Bugs & Fixes', other: 'General Ideas'
    },
    // L1: 4-tab navigation & accessible labels (BD-37)
    drawerPrivacy: 'Privacy & Sync',
    drawerNameHint: 'Choose a name (optional)',
    drawerMode: 'Layout',
    drawerClassic: 'Classic v5.2',
    drawerStudio: 'Full Studio v10.0',
    drawerPicks: 'Daily Picks in Studio',
    drawerVoice: 'Hello, wishing you a calm day.',
    drawerCare: 'Personal Care',
    drawerAuto: 'Auto-sync end-to-end encrypted vault',
    drawerMetrics: 'Share basic usage stats to improve the app',
    drawerTelemetryNote: 'Note: your chats, notes, and personal data are never shared.',
    drawerBackup: 'Create and verify local backup',
    drawerVerified: 'Backup verified',
    drawerFailed: 'Backup verification failed',
    drawerNote: 'You are in charge of your privacy — simple choices, and you can change them anytime.',
    drawerLocal: 'Offline / This device only',
    drawerSafety: 'Privacy & safety',
    drawerErase: 'Erase device or delete everywhere',
    drawerLock: 'Hide reminder details on lock screen',
    drawerLink: 'Sync ID & link another device',
    drawerExport: 'Export a redacted backup without chats or sensitive data',
    tabAch: "Achievements",
    smartMerge: "Smart Merge",
    keepMine: "Keep Mine",
    loadLatest: "Load Latest",
    conflictRetry: "Couldn’t load this version. Try again.",
    backupFailed: "Backup failed. Your edits are unchanged.",
    backAgain: "Press Back again to exit",
    pickHeading: "Daily Picks",
    pickSwap: "Swap",
    pickOpen: "Open",
    pickMeal: "Meal",
    pickStyle: "Outfit palette",
    pickPlay: "5-Min Play",
    pickTrip: "Trip spotlight",
    hubLearn: "Learn",
    hubCare: "Care",
    hubManage: "Manage",
    hubExplore: "Explore",
    hubRecent: "Recent",
    hubBack: "Back to Space",
    hubStudy: "Study",
    hubStudySub: "Notebooks & grounded search",
    hubFaith: "Faith Reader",
    hubFaithSub: "Optional reading",
    hubRoadmap: "Roadmap",
    hubRoadmapSub: "Exams, time capsule & more",
    hubKitchen: "Kitchen",
    hubKitchenSub: "530 recipes & videos",
    hubOutfit: "Style",
    hubOutfitSub: "100 full-body modest looks",
    hubPersonal: "Personal Care",
    hubPersonalSub: "Breathing, rest & private options",
    hubMoney: "Money",
    hubMoneySub: "Expenses, receipts & live FX",
    hubPrintable: "Printable Planner",
    hubPrintableSub: "One A4 page",
    hubCustomize: "Customize",
    hubCustomizeSub: "Experience, settings & privacy",
    hubTravel: "Travel",
    hubTravelSub: "Curated routes in your country",
    hubPlay: "My Time",
    hubPlaySub: "(Movies, Hobbies, Games)",
    hubCycle: "Period Tracker",
    hubCool: "Cool",
    hubWarm: "Warm",
    hubMild: "Mild",
    hubFailed: "Couldn’t load this content. Try again.",
    hubMenu: "Menu, install & settings",
    hubLang: "Switch to Arabic",
    drawerFieldAssistant: "Assistant name (optional)",
    drawerFieldClear: "Clear",
    drawerFieldTone: "Tone",
    drawerFieldGentle: "Gentle",
    drawerFieldConcise: "Concise",
    drawerFieldCoach: "Coach",
    drawerFieldWeekStart: "Week Start",
    drawerFieldCycleSync: "Sensitive Cycle Sync",
    drawerFieldForget: "Hard Delete Phrase & Do-Not-Learn",
    drawerFieldPhrase: "Phrase to purge everywhere…",
    drawerFieldPurge: "Purge",
    drawerFieldReporting: "AI Output Safety Reporting",
    drawerFieldDescribe: "Describe the AI output issue…",
    drawerFieldReport: "Report",
    drawerFieldPolicy: "Privacy Policy & Data Deletion",
    drawerFieldReported: "Report saved ✓",
    drawerFieldCopyError: "Could not copy",
    drawerFieldRevoked: "This Sync ID was permanently revoked.",
    drawerFieldInvalidFile: "Invalid backup file",
    hubAssistant: "Assistant",
    tabToday: 'Today',
    tabHabits: 'Habits',
    tabWeekly: 'Week',
    tabSpace: 'Space',
    navAriaLabel: 'Primary navigation',
    timerAriaLabel: 'Focus timer',
    // Light / rest days, scoped edits, recurrence & honest stats (BD-09..16, BD-33..34, BD-37)
    lightDayLabel: 'Light day',
    lightDayToggle: 'Enable light day mode',
    lightDayTargetLabel: 'Alternative light-day target',
    restDayLabel: 'Rest day',
    restDayToggle: 'Mark as declared rest day',
    habitScopeToday: 'Today only',
    habitScopeFromDate: 'From today onward',
    habitScopeStop: 'Stop series',
    habitFreqDaily: 'Daily',
    habitFreqEveryN: 'Every {n} days',
    habitFreqWeekdays: 'Selected weekdays',
    habitFreqWeeklyQuota: '{n}× per week',
    habitFreqMonthlyQuota: '{n}× per month',
    habitFreqCycle: '{on} days on, {rest} rest',
    habitFreqLastDay: 'Last day of month',
    weekStartLabel: 'Week starts on',
    calendarNumberSystemLabel: 'Number system',
    remainingOneItem: '1 item left to finish today',
    streakConsecutiveLabel: 'Consecutive days',
    streakFlexibleLabel: 'Flexible consistency',
    weeklyPlannedLabel: 'Planned',
    weeklyLoggedLabel: 'Logged',
    weeklyUnknownLabel: 'Not logged',
    weeklyRestLabel: 'Rest',
    qtyConfirmTitle: 'Confirm quantity & unit',
    qtyAmbiguousHint: 'This number could mean more than one value — choose the intended amount before saving.',
    qtyApplyBtn: 'Apply value',
    ritualAlreadyAdded: 'This ritual was already added today.',
    ritualAddSecondSession: 'Add an explicit second session',
    snoozeMergeOption: "Merge progress into tomorrow's occurrence",
    snoozeExtraSessionOption: 'Add as a separate extra session',
    // Sync states
    syncStateLocal: 'On device',
    syncStateWaiting: 'Waiting to connect',
    syncStateNeedsReview: 'Needs review',
    syncStateSynced: 'Synced',
    syncStateUpdatedAt: 'Last updated: {time}',
    // Erase local vs delete-all
    dataEraseLocalTitle: 'Erase local device copy',
    dataEraseLocalDesc: 'Removes data from this device only; synced backup can be restored later.',
    dataEraseLocalBtn: 'Erase this device',
    dataDeleteAllTitle: 'Delete all data permanently',
    dataDeleteAllDesc: 'Removes data locally and submits permanent deletion for synced copies.',
    dataDeleteAllBtn: 'Delete all permanently',
    dataDeleteAllConfirm: 'Confirm permanent deletion',
    dataDeleteAllDone: 'Permanent deletion completed.',
    // Study capability notices (BD-36, X09)
    studyCapNoticeTitle: 'Study Studio limits & capabilities',
    studyCapLocalOnly: 'Files are processed locally on your device by default unless you explicitly opt in.',
    studyCapTailPreserved: 'Full text tail is preserved via chunk indexing with zero silent truncation.',
    studyCapPagesIndexed: 'Indexed pages: {n}',
    studyCapMissingPages: 'Pages needing re-attachment: {n}',
    studyCapArchivePrompt: 'You reached the recommended notebook limit — archive or export an older notebook before adding another.',
    studyCapBinaryAttachNote: 'Original binary files stay on this device when opted in and need re-attachment on another device.',
    // Faith reader notices (L1)
    faithReaderTitle: 'Faith Reader',
    faithSourceUnavailable: 'Verified text is currently unavailable without an approved source.',
    faithVerifySourceNote: 'Text is displayed only when backed by a reviewable verified source.',
    faithOfflineFallback: 'Unavailable offline — unverified text is never displayed.',
    // Nutrition & conversational kitchen (K1)
    kitchenTitle: 'Conversational Kitchen & Nutrition',
    kitchenAllergyFilter: 'Restrictions & allergies first',
    kitchenMatchExact: 'Exact dish photo',
    kitchenMatchSimilar: 'Similar reference photo',
    kitchenMatchIngredient: 'Ingredient photo only',
    kitchenWhyShown: 'Why am I seeing this?',
    kitchenResetPrefs: 'Reset kitchen preferences',
    kitchenPlannedVsEaten: 'Planned meals stay separate from eaten meals',
    kitchenServingsLabel: 'Servings: {n}',
    kitchenShoppingList: 'Shopping list',
    kitchenTimerStart: 'Start step timer',
    // Interactive spending ledger (M1)
    ledgerTitle: 'Interactive Spending Ledger',
    ledgerAddEntry: 'Add entry',
    ledgerReviewRequired: 'Waiting for your review before posting',
    ledgerCurrencySelect: 'Select currency manually',
    ledgerLocalOnlyNotice: 'Receipts and spending details stay local on your device and are never uploaded automatically.',
    ledgerSplitLabel: 'Split bill',
    ledgerRefundLabel: 'Refund / return',
    ledgerDuplicateWarning: 'Notice: this entry looks similar to an existing one — nothing is deleted automatically.',
    ledgerApproveBtn: 'Approve entry',
    ledgerExcludeBtn: 'Exclude line item',
    ledgerMonthlySummary: 'Monthly summary',
    ledgerComparePrevMonth: 'Compared against the same day count last month',
    ledgerTopCategory: 'Top category',
    ledgerFixedVsVariable: 'Fixed vs variable',
    ledgerEvidenceLabel: 'Evidence & source',
    // Outfit style opinion (V1)
    outfitTitle: 'Outfit Feedback',
    outfitUploadHint: 'Add a flat-lay or optional worn photo with optional face and background crop.',
    outfitCropPrivacyNote: 'Photos are held temporarily for review only and deleted on cancel.',
    outfitOccasionLabel: 'Occasion & weather',
    outfitStrengthsTitle: 'Two strengths',
    outfitOneTweakTitle: 'One suggested tweak',
    outfitWardrobeSuggestions: 'Ideas from your wardrobe',
    outfitManualPickFallback: 'Manual piece selection is always available when vision is unavailable.',
    outfitNoBodyJudgmentNote: 'Feedback covers garments and colors only — never body shape, age, or skin tone.',
    // Play, hobbies & recommendations (P1)
    playTitle: 'Play, Hobbies & Recommendations',
    playTwentyQuestions: 'Twenty Questions',
    playWordGuess: 'Word Guess',
    playLogicPuzzle: 'Logic Puzzles',
    playStoryBuilder: 'Story Builder',
    playDrawChallenge: 'Drawing Challenge',
    playNotebookQuiz: 'Quiz from Selected Notebook',
    playResumeBtn: 'Resume',
    playSkipBtn: 'Skip',
    playHintBtn: 'Hint',
    hobbiesTitle: 'Hobbies',
    hobbyExerciseBtn: 'Suggested practice',
    recsTitle: 'On-Demand Recommendations',
    recsWatchedBtn: 'Watched / Read',
    recsNotMyTasteBtn: 'Not my taste',
    recsSaveBtn: 'Save',
    recsOfflineCatalogNote: 'Only verified cached catalog data is shown; otherwise missing connectivity is reported.',
    // Roadmap labels F01–F10
    f01Label: 'Exams',
    f02Label: 'Travel',
    f03Label: 'Time Capsule',
    f04Label: 'Vision Board',
    f05Label: 'Year in Review',
    f06Label: 'Study Buddy',
    f07Label: 'Skill Coach',
    f08Label: 'Wardrobe',
    f09Label: 'Savings',
    f10Label: 'Global Routine Library',
    // C01: Assistant customization — ZERO suggested assistant names!
    assistantCustomTitle: 'Assistant Customization',
    assistantNameLabel: 'Name you choose for the assistant',
    assistantNamePh: 'Enter your preferred name or leave blank',
    assistantNameClear: 'Clear custom name',
    assistantNoPresetNamesNote: 'No preset or suggested names are provided — naming is completely your choice.',
    assistantToneLabel: 'Response style',
    assistantToneBrief: 'Brief & direct',
    assistantToneCalm: 'Calm',
    assistantToneCoach: 'Coaching',
    assistantToneSilent: 'Silent when requested',
    assistantToneCurious: 'Curious questions',
    assistantReplyLangLabel: 'Independent reply language',
    assistantDialectLabel: 'Preferred reply dialect',
    assistantDialectNoCountryNote: 'Dialect understanding is never used to infer your country or currency automatically.',
    assistantMoodFeedbackWrong: 'This interpretation is wrong — remove it from suggestions'
  }
};

export function t(lang, key, vars = {}) {
  const dict = T[lang === 'en' ? 'en' : 'ar'];
  let str = dict?.[key] ?? T.en?.[key] ?? key;
  if (typeof str !== 'string') return str;
  for (const [k, v] of Object.entries(vars)) {
    str = str.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return str;
}

export function applyLang(lang) {
  if (typeof document === 'undefined') return;
  const isAr = lang !== 'en';
  document.documentElement.lang = isAr ? 'ar' : 'en';
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  document.documentElement.style.setProperty(
    '--font-body',
    isAr ? "'Tajawal','Noto Sans Arabic','Segoe UI',Tahoma,Arial,sans-serif" : "'Nunito','Segoe UI',Tahoma,Arial,sans-serif"
  );
  document.documentElement.style.setProperty(
    '--font-head',
    isAr ? "'Baloo Bhaijaan 2','Tajawal','Noto Sans Arabic','Segoe UI',Tahoma,sans-serif" : "'Quicksand','Nunito','Segoe UI',Tahoma,sans-serif"
  );
  document.title = isAr ? 'BloomDay · بلوم داي' : 'BloomDay';
}

export const CATS = {
  study: { n: { ar: 'دراسة', en: 'Study' }, ar: 'دراسة', en: 'Study', ic: 'c-study', tint: 'rgba(217,154,168,.30)', fg: '#A5566C' },
  read: { n: { ar: 'قراءة', en: 'Reading' }, ar: 'قراءة', en: 'Reading', ic: 'c-read', tint: 'rgba(216,193,232,.55)', fg: '#7B5C99' },
  water: { n: { ar: 'ماء', en: 'Water' }, ar: 'ماء', en: 'Water', ic: 'c-water', tint: 'rgba(216,193,232,.40)', fg: '#6E7FB5' },
  fitness: { n: { ar: 'رياضة', en: 'Fitness' }, ar: 'رياضة', en: 'Fitness', ic: 'c-fitness', tint: 'rgba(216,193,232,.55)', fg: '#7B5C99' },
  selfcare: { n: { ar: 'عناية بالنفس', en: 'Self-care' }, ar: 'عناية بالنفس', en: 'Self-care', ic: 'c-selfcare', tint: 'rgba(232,163,176,.32)', fg: '#B8506C' },
  home: { n: { ar: 'بيت وترتيب', en: 'Home & tidying' }, ar: 'بيت وترتيب', en: 'Home & tidying', ic: 'c-home', tint: 'rgba(241,182,168,.50)', fg: '#B76B58' },
  work: { n: { ar: 'عمل ومشاريع', en: 'Work & projects' }, ar: 'عمل ومشاريع', en: 'Work & projects', ic: 'c-work', tint: 'rgba(230,183,122,.38)', fg: '#9A6B2A' },
  creative: { n: { ar: 'إبداع', en: 'Creativity' }, ar: 'إبداع', en: 'Creativity', ic: 'c-creative', tint: 'rgba(184,196,154,.50)', fg: '#5E7A3C' },
  social: { n: { ar: 'علاقات', en: 'Relationships' }, ar: 'علاقات', en: 'Relationships', ic: 'c-social', tint: 'rgba(241,182,168,.45)', fg: '#B0607A' },
  sleep: { n: { ar: 'نوم وراحة', en: 'Sleep & rest' }, ar: 'نوم وراحة', en: 'Sleep & rest', ic: 'c-sleep', tint: 'rgba(216,193,232,.45)', fg: '#6F5C9A' },
  health: { n: { ar: 'صحة', en: 'Health' }, ar: 'صحة', en: 'Health', ic: 'c-health', tint: 'rgba(232,163,176,.30)', fg: '#B0506A' },
  money: { n: { ar: 'مال', en: 'Money' }, ar: 'مال', en: 'Money', ic: 'c-money', tint: 'rgba(230,183,122,.36)', fg: '#8E6A22' },
  general: { n: { ar: 'أخرى', en: 'Other' }, ar: 'أخرى', en: 'Other', ic: 'c-general', tint: 'rgba(217,154,168,.22)', fg: '#A5566C' }
};

export const MOODS = [
  { v: 1, e: '😔', ar: 'صعب', en: 'Hard' },
  { v: 2, e: '😐', ar: 'عادي', en: 'Okay' },
  { v: 3, e: '🙂', ar: 'كويس', en: 'Good' },
  { v: 4, e: '😊', ar: 'جميل', en: 'Lovely' },
  { v: 5, e: '🥰', ar: 'رائع', en: 'Amazing' }
];

export const ENERGY = [
  { v: 1, e: '🌙', ar: 'منهكة', en: 'Drained', reply: { ar: 'نبدأ بلطف اليوم. اختاري هدفًا أو اثنين فقط، والباقي إضافة.', en: "Let's be gentle today. Pick one or two tiny wins — anything more is a bonus." } },
  { v: 2, e: '☁️', ar: 'هادئة', en: 'Calm', reply: { ar: 'هادئة؟ جميل. نمشي بهدوء وبدون ضغط.', en: "Feeling calm? Lovely. We'll move softly without pressure." } },
  { v: 3, e: '🌸', ar: 'عادية', en: 'Normal', reply: { ar: 'يوم عادي وجميل — خطوة خطوة.', en: 'A balanced day — step by step.' } },
  { v: 4, e: '☀️', ar: 'نشيطة', en: 'Energetic', reply: { ar: 'نشيطة! استغلي طاقتك في أهم هدف أولًا.', en: 'Energetic! Tackle your favorite important goal first.' } },
  { v: 5, e: '⭐', ar: 'متحمسة', en: 'Excited', reply: { ar: 'طاقتك عالية! وقت ممتاز لهدف كبير.', en: 'High energy! A wonderful time for a big goal.' } }
];

export const LEVELS = [
  { xp: 0, ar: 'برعمة', en: 'Sprout' }, { xp: 60, ar: 'زهرة', en: 'Blossom' },
  { xp: 160, ar: 'نجمة', en: 'Star' }, { xp: 320, ar: 'فراشة', en: 'Butterfly' },
  { xp: 560, ar: 'أميرة', en: 'Princess' }, { xp: 900, ar: 'أميرة القلعة', en: 'Castle Princess' },
  { xp: 1400, ar: 'ملكة الورد', en: 'Rose Queen' }, { xp: 2100, ar: 'ملكة النجوم', en: 'Star Queen' },
  { xp: 3000, ar: 'ملكة القمر', en: 'Moon Queen' }, { xp: 4200, ar: 'ملكة القصر', en: 'Palace Queen' }
];

export const BADGES = [
  // Habits & Consistency (8)
  { id: 'first', category: 'habits', target: 1, ar: 'أول خطوة', en: 'First step', desc: { ar: 'أنجزتِ أول هدف لكِ', en: 'Completed your first goal' }, ic: 'i-sprout', c: '#5E7A3C', test: x => x.tt.done >= 1 },
  { id: 'd10', category: 'habits', target: 10, ar: 'عشرة إنجازات', en: 'Ten done', desc: { ar: 'أنجزتِ 10 أهداف', en: 'Completed 10 goals' }, ic: 'i-flower', c: '#B8506C', test: x => x.tt.done >= 10 },
  { id: 'd25', category: 'habits', target: 25, ar: 'ربع المئة', en: 'Quarter century', desc: { ar: 'أنجزتِ 25 هدفًا', en: 'Completed 25 goals' }, ic: 'i-flower', c: '#C98296', test: x => x.tt.done >= 25 },
  { id: 'd50', category: 'habits', target: 50, ar: 'خمسون إنجازًا', en: 'Fifty done', desc: { ar: 'أنجزتِ 50 هدفًا', en: 'Completed 50 goals' }, ic: 'i-tulip', c: '#B0607A', test: x => x.tt.done >= 50 },
  { id: 'd100', category: 'habits', target: 100, ar: 'المئة الأولى', en: 'First hundred', desc: { ar: 'أنجزتِ 100 هدف', en: 'Completed 100 goals' }, ic: 'i-star', c: '#9A6B2A', test: x => x.tt.done >= 100 },
  { id: 'd250', category: 'habits', target: 250, ar: 'ملهمة الاستمرار', en: 'Steady force', desc: { ar: 'أنجزتِ 250 هدفًا', en: 'Completed 250 goals' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.tt.done >= 250 },
  { id: 'full1', category: 'habits', target: 1, ar: 'يوم كامل', en: 'A full day', desc: { ar: 'أنهيتِ كل أهداف يوم واحد', en: 'Finished every goal in a day' }, ic: 'i-sun', c: '#9A6B2A', test: x => x.tt.full >= 1 },
  { id: 'full5', category: 'habits', target: 5, ar: 'خمسة أيام كاملة', en: 'Five full days', desc: { ar: 'أيام أنجزتِ فيها كل شيء', en: 'Completed all goals 5 times' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.tt.full >= 5 },
  // Streaks & Resilience (6)
  { id: 's3', category: 'streaks', target: 3, ar: 'ثلاثة متتالية', en: 'Three in a row', desc: { ar: 'ثلاثة أيام نشطة متتابعة', en: '3 consecutive active days' }, ic: 'i-spark', c: '#B8506C', test: x => x.best >= 3 },
  { id: 's7', category: 'streaks', target: 7, ar: 'أسبوع من الثبات', en: 'A week steady', desc: { ar: 'سبعة أيام نشطة متتابعة', en: '7 consecutive active days' }, ic: 'i-moon', c: '#6F5C9A', test: x => x.best >= 7 },
  { id: 's14', category: 'streaks', target: 14, ar: 'أسبوعان متألقان', en: 'Two bright weeks', desc: { ar: '14 يومًا نشطة متتابعة', en: '14 consecutive active days' }, ic: 'i-star', c: '#6F5C9A', test: x => x.best >= 14 },
  { id: 's30', category: 'streaks', target: 30, ar: 'شهر من الجمال', en: 'A month of bloom', desc: { ar: 'ثلاثون يومًا نشطة متتابعة', en: '30 consecutive active days' }, ic: 'i-castle', c: '#6F5C9A', test: x => x.best >= 30 },
  { id: 'back', category: 'streaks', target: 1, ar: 'عودة أجمل', en: 'Lovely comeback', desc: { ar: 'رجعتِ بعد أيام هادئة وأكملتِ', en: 'Returned after quiet days' }, ic: 'i-bow', c: '#B76B58', test: x => x.comeback },
  { id: 'early', category: 'streaks', target: 5, ar: 'طائر الصباح', en: 'Early bird', desc: { ar: '5 أهداف أنجزتِها باكرًا', en: '5 early-morning wins' }, ic: 'i-sun', c: '#9A6B2A', test: x => x.tt.early >= 5 },
  // Self-Care & Wellness (6)
  { id: 'self', category: 'wellness', target: 5, ar: 'وقت لنفسي', en: 'Self-care bloom', desc: { ar: '5 أهداف عناية بالنفس', en: '5 self-care goals done' }, ic: 'i-flower', c: '#B0506A', test: x => (x.cat.selfcare || 0) >= 5 },
  { id: 'self20', category: 'wellness', target: 20, ar: 'ملكة الهدوء', en: 'Calm queen', desc: { ar: '20 هدف عناية بالنفس', en: '20 self-care goals done' }, ic: 'i-crown', c: '#B0506A', test: x => (x.cat.selfcare || 0) >= 20 },
  { id: 'water', category: 'wellness', target: 7, ar: 'واحة الماء', en: 'Water oasis', desc: { ar: '7 أهداف ماء منجزة', en: '7 water goals done' }, ic: 'i-cloud', c: '#6E7FB5', test: x => (x.cat.water || 0) >= 7 },
  { id: 'water30', category: 'wellness', target: 30, ar: 'نبع النشاط', en: 'Pure hydration', desc: { ar: '30 هدف ماء منجز', en: '30 water goals done' }, ic: 'i-cloud', c: '#5B72B0', test: x => (x.cat.water || 0) >= 30 },
  { id: 'sleep5', category: 'wellness', target: 5, ar: 'نوم هانئ', en: 'Restful nights', desc: { ar: '5 أهداف نوم مريحة', en: '5 restful sleep wins' }, ic: 'i-moon', c: '#6F5C9A', test: x => (x.cat.sleep || 0) >= 5 },
  { id: 'fit5', category: 'wellness', target: 5, ar: 'طاقة متجددة', en: 'Gentle mover', desc: { ar: '5 أنشطة حركة ومشي', en: '5 movement goals done' }, ic: 'i-spark', c: '#5E7A3C', test: x => (x.cat.fitness || 0) >= 5 },
  // Reflection & Mindfulness (4)
  { id: 'rev1', category: 'mind', target: 1, ar: 'صوت صادق', en: 'Honest voice', desc: { ar: 'قيّمتِ يومك لأول مرة', en: 'Reviewed your day once' }, ic: 'i-envelope', c: '#B0607A', test: x => x.tt.reviews >= 1 },
  { id: 'rev7', category: 'mind', target: 7, ar: 'كاتبة يومياتها', en: 'Journal keeper', desc: { ar: 'قيّمتِ 7 أيام', en: 'Reviewed 7 days' }, ic: 'i-heart', c: '#B8506C', test: x => x.tt.reviews >= 7 },
  { id: 'rev30', category: 'mind', target: 30, ar: 'حافظة الذكريات', en: 'Memory weaver', desc: { ar: 'قيّمتِ 30 يومًا', en: 'Reviewed 30 days' }, ic: 'i-book', c: '#8F475C', test: x => x.tt.reviews >= 30 },
  { id: 'full15', category: 'mind', target: 15, ar: 'توازن ذهبي', en: 'Golden balance', desc: { ar: '15 يومًا مكتمل الأهداف', en: '15 full days completed' }, ic: 'i-sun', c: '#9A6B2A', test: x => x.tt.full >= 15 },
  // Study & Growth (5)
  { id: 'study5', category: 'study', target: 5, ar: 'خطوات علم', en: 'Curious mind', desc: { ar: '5 مهام مذاكرة منجزة', en: '5 study goals done' }, ic: 'i-spark', c: '#6E7FB5', test: x => (x.cat.study || 0) >= 5 },
  { id: 'study20', category: 'study', target: 20, ar: 'نجمة الدراسة', en: 'Study star', desc: { ar: '20 مهمة مذاكرة منجزة', en: '20 study goals done' }, ic: 'i-star', c: '#6F5C9A', test: x => (x.cat.study || 0) >= 20 },
  { id: 'read5', category: 'study', target: 5, ar: 'قارئة شغوفة', en: 'Book lover', desc: { ar: '5 جلسات قراءة منجزة', en: '5 reading goals done' }, ic: 'i-flower', c: '#B0607A', test: x => (x.cat.read || 0) >= 5 },
  { id: 'read20', category: 'study', target: 20, ar: 'مكتبة حية', en: 'Avid reader', desc: { ar: '20 جلسة قراءة منجزة', en: '20 reading goals done' }, ic: 'i-crown', c: '#8F475C', test: x => (x.cat.read || 0) >= 20 },
  { id: 'work10', category: 'study', target: 10, ar: 'إنجاز متقن', en: 'Focused pro', desc: { ar: '10 مهام عمل وإنتاجية', en: '10 work goals done' }, ic: 'i-star', c: '#5E7A3C', test: x => (x.cat.work || 0) >= 10 },
  // Home & Life (4)
  { id: 'home5', category: 'home', target: 5, ar: 'بيت دافئ', en: 'Cozy home', desc: { ar: '5 مهام ترتيب ومنزل', en: '5 home tasks done' }, ic: 'i-tulip', c: '#B76B58', test: x => (x.cat.home || 0) >= 5 },
  { id: 'home20', category: 'home', target: 20, ar: 'مملكة مرتبة', en: 'Tidy sanctuary', desc: { ar: '20 مهمة ترتيب ومنزل', en: '20 home tasks done' }, ic: 'i-castle', c: '#B0607A', test: x => (x.cat.home || 0) >= 20 },
  { id: 'social5', category: 'home', target: 5, ar: 'قلب ودود', en: 'Warm heart', desc: { ar: '5 لحظات تواصل ولطف', en: '5 social kindness goals' }, ic: 'i-heart', c: '#B8506C', test: x => (x.cat.social || 0) >= 5 },
  { id: 'health10', category: 'home', target: 10, ar: 'عافية مشرقة', en: 'Bright health', desc: { ar: '10 أهداف صحة متوازنة', en: '10 health goals done' }, ic: 'i-sprout', c: '#5E7A3C', test: x => (x.cat.health || 0) >= 10 },
  // Creative & Kitchen/Play (4)
  { id: 'creat5', category: 'play', target: 5, ar: 'ريشة مبدعة', en: 'Creative spark', desc: { ar: '5 أهداف إبداع وهوايات', en: '5 creative goals done' }, ic: 'i-spark', c: '#B8506C', test: x => (x.cat.creative || 0) >= 5 },
  { id: 'creat15', category: 'play', target: 15, ar: 'فنانة اليوم', en: 'Daily artist', desc: { ar: '15 هدف إبداع وهوايات', en: '15 creative goals done' }, ic: 'i-star', c: '#9A6B2A', test: x => (x.cat.creative || 0) >= 15 },
  { id: 'gen10', category: 'kitchen', target: 10, ar: 'خطوات متنوعة', en: 'All-rounder', desc: { ar: '10 أهداف يومية متنوعة', en: '10 general daily goals' }, ic: 'i-bow', c: '#C98296', test: x => (x.cat.general || 0) >= 10 },
  { id: 'lv3', category: 'travel', target: 3, ar: 'نجمة صاعدة', en: 'Rising star', desc: { ar: 'وصلتِ للمستوى الثالث', en: 'Reached level 3' }, ic: 'i-star', c: '#6E7FB5', test: x => x.xp.level >= 3 },
  // Savings & Milestones (3)
  { id: 'money5', category: 'savings', target: 5, ar: 'خطوة ادخار', en: 'Mindful saver', desc: { ar: '5 أهداف مالية منجزة', en: '5 mindful money goals' }, ic: 'i-sprout', c: '#5E7A3C', test: x => (x.cat.money || 0) >= 5 },
  { id: 'lv5', category: 'savings', target: 5, ar: 'أميرة', en: 'Princess', desc: { ar: 'وصلتِ للمستوى الخامس', en: 'Reached level 5' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.xp.level >= 5 },
  { id: 'lv8', category: 'savings', target: 8, ar: 'ملكة القصر', en: 'Royal bloom', desc: { ar: 'وصلتِ للمستوى الثامن', en: 'Reached level 8' }, ic: 'i-castle', c: '#6F5C9A', test: x => x.xp.level >= 8 },
  // BloomDay v10.0 Expansion (+24 diverse tiered badges -> 64 total!)
  { id: 'd365', category: 'habits', target: 365, ar: 'سنة من النور', en: 'Year of bloom', desc: { ar: 'أنجزتِ 365 هدفًا', en: 'Completed 365 goals' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.tt.done >= 365 },
  { id: 'd500', category: 'habits', target: 500, ar: 'أسطورة الإنجاز', en: 'Five hundred club', desc: { ar: 'أنجزتِ 500 هدف', en: 'Completed 500 goals' }, ic: 'i-star', c: '#7B3F52', test: x => x.tt.done >= 500 },
  { id: 'full30', category: 'habits', target: 30, ar: 'ثلاثون يومًا كاملًا', en: 'Thirty full days', desc: { ar: 'أنهيتِ كل أهداف 30 يومًا', en: '30 fully completed days' }, ic: 'i-sun', c: '#9A6B2A', test: x => x.tt.full >= 30 },
  { id: 's60', category: 'streaks', target: 60, ar: 'شهرَان من الثبات', en: 'Sixty-day streak', desc: { ar: '60 يومًا نشطة متتابعة', en: '60 consecutive active days' }, ic: 'i-castle', c: '#6F5C9A', test: x => x.best >= 60 },
  { id: 's100', category: 'streaks', target: 100, ar: 'مئوية الاستمرارية', en: 'Century streak', desc: { ar: '100 يوم متواصلة من اللطف', en: '100 consecutive active days' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.best >= 100 },
  { id: 'early20', category: 'streaks', target: 20, ar: 'فراشة الفجر', en: 'Dawn riser', desc: { ar: '20 هدفًا أنجزتِها باكرًا', en: '20 early-morning wins' }, ic: 'i-sun', c: '#E6B77A', test: x => x.tt.early >= 20 },
  { id: 'self50', category: 'wellness', target: 50, ar: 'حديقة العناية', en: 'Self-care garden', desc: { ar: '50 هدف عناية بالنفس', en: '50 self-care goals done' }, ic: 'i-flower', c: '#B0506A', test: x => (x.cat.selfcare || 0) >= 50 },
  { id: 'water60', category: 'wellness', target: 60, ar: 'نهر الحياة', en: 'Hydration hero', desc: { ar: '60 هدف ماء منجز', en: '60 water goals done' }, ic: 'i-cloud', c: '#5B72B0', test: x => (x.cat.water || 0) >= 60 },
  { id: 'sleep20', category: 'wellness', target: 20, ar: 'سكون الليل', en: 'Deep rest', desc: { ar: '20 ليلة نوم مريح', en: '20 restful sleep goals' }, ic: 'i-moon', c: '#6F5C9A', test: x => (x.cat.sleep || 0) >= 20 },
  { id: 'fit20', category: 'wellness', target: 20, ar: 'نبض الحيوية', en: 'Active spirit', desc: { ar: '20 نشاط حركة ومشي', en: '20 movement goals done' }, ic: 'i-spark', c: '#5E7A3C', test: x => (x.cat.fitness || 0) >= 20 },
  { id: 'fit50', category: 'wellness', target: 50, ar: 'رياضية ملهمة', en: 'Movement champion', desc: { ar: '50 نشاط رياضي أو مشي', en: '50 active movement goals' }, ic: 'i-crown', c: '#5E7A3C', test: x => (x.cat.fitness || 0) >= 50 },
  { id: 'rev60', category: 'mind', target: 60, ar: 'رفيقة التأمل', en: 'Reflective soul', desc: { ar: 'قيّمتِ 60 يومًا بصدق', en: 'Reviewed 60 days' }, ic: 'i-heart', c: '#B8506C', test: x => x.tt.reviews >= 60 },
  { id: 'rev100', category: 'mind', target: 100, ar: 'أرشيف الحكمة', en: 'Wisdom journal', desc: { ar: 'قيّمتِ 100 يوم', en: 'Reviewed 100 days' }, ic: 'i-book', c: '#7B3F52', test: x => x.tt.reviews >= 100 },
  { id: 'study50', category: 'study', target: 50, ar: 'باحثة مجتهدة', en: 'Dedicated scholar', desc: { ar: '50 جلسة مذاكرة منجزة', en: '50 study goals done' }, ic: 'i-star', c: '#6E7FB5', test: x => (x.cat.study || 0) >= 50 },
  { id: 'read50', category: 'study', target: 50, ar: 'صديقة الكتب', en: 'Library muse', desc: { ar: '50 جلسة قراءة منجزة', en: '50 reading sessions done' }, ic: 'i-crown', c: '#8F475C', test: x => (x.cat.read || 0) >= 50 },
  { id: 'work30', category: 'study', target: 30, ar: 'قائدة إنجاز', en: 'Productivity lead', desc: { ar: '30 مهمة عمل مكتملة', en: '30 work goals completed' }, ic: 'i-spark', c: '#5E7A3C', test: x => (x.cat.work || 0) >= 30 },
  { id: 'home50', category: 'home', target: 50, ar: 'بيت السكينة', en: 'Serene home', desc: { ar: '50 مهمة منزلية منجزة', en: '50 home tasks done' }, ic: 'i-castle', c: '#B76B58', test: x => (x.cat.home || 0) >= 50 },
  { id: 'social20', category: 'home', target: 20, ar: 'جسر المودة', en: 'Kindness bridge', desc: { ar: '20 لحظة تواصل ولطف', en: '20 warm social moments' }, ic: 'i-heart', c: '#B8506C', test: x => (x.cat.social || 0) >= 20 },
  { id: 'health30', category: 'home', target: 30, ar: 'توازن الجسد', en: 'Vibrant health', desc: { ar: '30 هدف صحة متوازن', en: '30 balanced health goals' }, ic: 'i-sprout', c: '#5E7A3C', test: x => (x.cat.health || 0) >= 30 },
  { id: 'creat30', category: 'play', target: 30, ar: 'روح الإبداع', en: 'Creative soul', desc: { ar: '30 نشاطًا إبداعيًا وهواية', en: '30 creative hobby sessions' }, ic: 'i-spark', c: '#B8506C', test: x => (x.cat.creative || 0) >= 30 },
  { id: 'gen30', category: 'kitchen', target: 30, ar: 'تنوع رائع', en: 'Life explorer', desc: { ar: '30 هدفًا متنوعًا منجزًا', en: '30 general goals completed' }, ic: 'i-bow', c: '#C98296', test: x => (x.cat.general || 0) >= 30 },
  { id: 'money20', category: 'savings', target: 20, ar: 'وعي مالي', en: 'Smart planner', desc: { ar: '20 هدفًا ماليًا وادخاريًا', en: '20 financial goals done' }, ic: 'i-star', c: '#5E7A3C', test: x => (x.cat.money || 0) >= 20 },
  { id: 'lv10', category: 'savings', target: 10, ar: 'نجمة العاشرة', en: 'Level ten luminary', desc: { ar: 'وصلتِ للمستوى العاشر', en: 'Reached level 10' }, ic: 'i-crown', c: '#9A6B2A', test: x => x.xp.level >= 10 },
  { id: 'lv15', category: 'savings', target: 15, ar: 'تاج الإزهار', en: 'Crown of bloom', desc: { ar: 'وصلتِ للمستوى الخامس عشر', en: 'Reached level 15' }, ic: 'i-castle', c: '#7B3F52', test: x => x.xp.level >= 15 }
];

export const LIB = {
  ar: {
    'دراسة': ['مذاكرة ساعة', 'مراجعة 30 دقيقة', 'حل 10 مسائل', 'تلخيص درس', 'تسليم الواجب', 'مذاكرة 25 دقيقة تركيز', 'حضور محاضرة', 'بطاقات استذكار 20 دقيقة', 'مراجعة ملاحظات الأمس'],
    'قراءة': ['قراءة 20 صفحة', 'قراءة 10 صفحات', 'قراءة مقال معرفي', 'قراءة ورد قبل النوم', 'تلخيص فصل من كتاب'],
    'صحة': ['شرب الماء 8 أكواب', 'رياضة 30 دقيقة', 'مشي 20 دقيقة', 'نوم مبكر', 'تمدد 10 دقائق', 'وجبة صحية متوازنة', 'صعود الدرج 10 دقائق', 'تنفس عميق 5 دقائق'],
    'عناية': ['عناية بالبشرة', 'تأمل 10 دقائق', 'وقت لنفسي 20 دقيقة', 'اكتبي 3 أشياء ممتنة لها', 'عناية بالشعر', 'استحمام دافئ', 'فصل الشاشات قبل النوم 30 دقيقة'],
    'بيت': ['ترتيب المكان 15 دقيقة', 'غسيل الملابس', 'تحضير وجبة منزلية', 'ترتيب الحقيبة', 'تنظيف سطح المكتب', 'سقي النباتات'],
    'عمل': ['مشروع شخصي 45 دقيقة', 'الرد على الرسائل', 'تخطيط الغد 5 دقائق', 'ترتيب الملفات', 'إنهاء أهم مهمة أولًا', 'مراجعة الميزانية 10 دقائق'],
    'علاقات': ['مكالمة مع صديقة', 'وقت مع العائلة', 'رسالة شكر لشخص', 'تفقّد شخص قريب', 'مشاركة وجبة عائلية'],
    'إبداع': ['رسم 20 دقيقة', 'كتابة يوميات 10 دقائق', 'تعلّم شيء جديد 15 دقيقة', 'تجربة وصفة جديدة', 'التقاط صورة جميلة', 'هواية يدوية 20 دقيقة'],
    'مال وراحة': ['تسجيل مصاريف اليوم', 'مراجعة الادّخار الأسبوعي', 'قيلولة هادئة 20 دقيقة', 'استراحة شاي دافئ 10 دقائق']
  },
  en: {
    Study: ['Study for an hour', 'Review for 30 minutes', 'Solve 10 problems', 'Summarize a lesson', 'Submit homework', '25 minutes focused study', 'Review flashcards 20 min', 'Review yesterday notes'],
    Reading: ['Read 20 pages', 'Read 10 pages', 'Read a useful article', 'Read before bed', 'Summarize one chapter'],
    Health: ['Drink 8 cups of water', 'Exercise for 30 minutes', 'Walk for 20 minutes', 'Sleep early', 'Stretch for 10 minutes', 'Balanced healthy meal', '10 min stair walk', '5 min deep breathing'],
    'Self-care': ['Skincare', 'Meditate for 10 minutes', '20 minutes for yourself', "Write 3 things you're grateful for", 'Hair care', 'Warm shower', 'Screen-free 30 min before bed'],
    Home: ['Tidy up for 15 minutes', 'Laundry', 'Prepare a home meal', 'Pack your bag', 'Clear the desk', 'Water the plants'],
    Work: ['Personal project for 45 minutes', 'Reply to messages', 'Plan tomorrow for 5 minutes', 'Organize files', 'Finish top priority first', '10 min budget check'],
    Relationships: ['Call a friend', 'Time with family', 'Send a thank-you message', 'Check in on someone close', 'Share a family meal'],
    Creativity: ['Draw for 20 minutes', 'Journal for 10 minutes', 'Learn something new for 15 minutes', 'Try a new recipe', 'Frame one pretty photo', '20 min hands-on hobby'],
    'Money & Rest': ['Log today expenses', 'Weekly savings check', 'Calm 20-min power nap', '10-min warm tea break']
  }
};

export const V11_LABELS = {
  ar: {
    calmReframeTitle: 'تهدئة الأفكار',
    pdfDownload: 'حفظ PDF',
    pdfShare: 'مشاركة PDF',
    liveSources: 'مصادر حيّة من الإنترنت',
    loadedMore: '+{n} عنصرًا جديدًا',
    goalModeFlex: 'موزّع على مدار اليوم',
    goalModeCountdown: 'مؤقت تنازلي متواصل'
  },
  en: {
    calmReframeTitle: 'Calmer Perspective',
    pdfDownload: 'Save PDF',
    pdfShare: 'Share PDF',
    liveSources: 'Live web sources',
    loadedMore: '+{n} more loaded',
    goalModeFlex: 'Spread across the day',
    goalModeCountdown: 'Continuous countdown timer'
  }
};

export const RITUALS = {
  ar: [
    { id: 'morning-glow', name: '☀️ طقس الصباح', desc: 'بداية لطيفة (Fabulous)', time: 'morning', goals: ['شرب 2 كوب ماء الصبح', 'عناية بالبشرة الصبح', 'تمدد 5 دقائق الصبح'] },
    { id: 'focus-sprint', name: '🎯 جلسة تركيز', desc: 'مذاكرة بلا تشتت', time: 'noon', goals: ['مذاكرة 25 دقيقة تركيز', 'شرب كوب ماء', 'مراجعة سريعة 10 دقائق'] },
    { id: 'cozy-evening', name: '🌙 تهدئة المساء', desc: 'قبل النوم', time: 'evening', goals: ['ترتيب المكان 10 دقائق مساءً', 'تخطيط الغد 5 دقائق مساءً', 'نوم مبكر'] }
  ],
  en: [
    { id: 'morning-glow', name: '☀️ Morning Glow', desc: 'Gentle start', time: 'morning', goals: ['Drink 2 cups of water morning', 'Skincare morning', 'Stretch 5 minutes morning'] },
    { id: 'focus-sprint', name: '🎯 Focus Sprint', desc: 'Calm focus', time: 'noon', goals: ['25 minutes focused study', 'Drink 1 cup of water', 'Review for 10 minutes'] },
    { id: 'cozy-evening', name: '🌙 Cozy Evening', desc: 'Wind-down', time: 'evening', goals: ['Tidy up 10 minutes evening', 'Plan tomorrow 5 minutes evening', 'Sleep early'] }
  ]
};

export const REV_TAGS = {
  ar: ['مرهقة', 'ضغط', 'تشتت', 'كسل', 'حزينة', 'مريضة', 'فخورة'],
  en: ['Exhausted', 'Stressed', 'Distracted', 'Unmotivated', 'Sad', 'Sick', 'Proud']
};

export const GRATITUDE_PROMPTS = {
  ar: ['لحظة بسيطة أسعدتك اليوم', 'شيء فعلتِه لنفسك ولو صغير', 'شخص أو رسالة لطيفة مرّت بكِ'],
  en: ['One small moment that made you smile', 'Something kind you did for yourself', 'A person or message you appreciated']
};

export const MONTHS = {
  ar: ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
};
export const DOW = {
  ar: ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'],
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
};
export const DOW_SAT = {
  ar: ['السبت', 'الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة'],
  en: ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
};
export const DOW_SHORT_SAT = {
  ar: ['سبت', 'أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة'],
  en: ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']
};
export const BIN_NAMES = {
  ar: ['الصباح', 'الظهيرة', 'المساء', 'الليل'],
  en: ['the morning', 'the afternoon', 'the evening', 'the night']
};

/* ============ Text Normalization & Bilingual NLP Parser ============ */
export function norm(s) {
  return normText(s);
}

export function catOf(text) {
  return categorizeText(text);
}

const AR_UNITS = [
  { re: '(?:دقيقه|دقايق|دقائق|دقيقتين|د)', kind: 'time', mult: 1, base: 'دقيقة' },
  { re: '(?:ساعه|ساعات|ساعتين|س)', kind: 'time', mult: 60, base: 'دقيقة' },
  { re: '(?:صفحه|صفحات|صفحتين)', kind: 'count', base: 'صفحة', dual: 'صفحتان', pl: 'صفحات' },
  { re: '(?:كوب|اكواب|كوبين|كبايه|كبايات)', kind: 'count', base: 'كوب', dual: 'كوبان', pl: 'أكواب' },
  { re: '(?:مساله|مسائل|مسايل|مسالتين)', kind: 'count', base: 'مسألة', dual: 'مسألتان', pl: 'مسائل' },
  { re: '(?:تمرين|تمارين|تمرينين)', kind: 'count', base: 'تمرين', dual: 'تمرينان', pl: 'تمارين' },
  { re: '(?:درس|دروس|درسين)', kind: 'count', base: 'درس', dual: 'درسان', pl: 'دروس' },
  { re: '(?:فصل|فصول|فصلين)', kind: 'count', base: 'فصل', dual: 'فصلان', pl: 'فصول' },
  { re: '(?:محاضره|محاضرات|محاضرتين)', kind: 'count', base: 'محاضرة', dual: 'محاضرتان', pl: 'محاضرات' },
  { re: '(?:خطوه|خطوات)', kind: 'count', base: 'خطوة', dual: 'خطوتان', pl: 'خطوات' },
  { re: '(?:مره|مرات|مرتين)', kind: 'count', base: 'مرة', dual: 'مرتان', pl: 'مرات' },
  { re: '(?:لتر|لترات|لترين)', kind: 'count', base: 'لتر', dual: 'لتران', pl: 'لترات' },
  { re: '(?:مل|مليلتر|ملليتر)', kind: 'count', base: 'مل', dual: 'مل', pl: 'مل' }
];
const EN_UNITS = [
  { re: '(?:minute|minutes|min|mins)', kind: 'time', mult: 1, base: 'minute' },
  { re: '(?:hour|hours|hr|hrs)', kind: 'time', mult: 60, base: 'minute' },
  { re: '(?:page|pages)', kind: 'count', base: 'page', dual: 'pages', pl: 'pages' },
  { re: '(?:cup|cups|glass|glasses)', kind: 'count', base: 'cup', dual: 'cups', pl: 'cups' },
  { re: '(?:problem|problems)', kind: 'count', base: 'problem', dual: 'problems', pl: 'problems' },
  { re: '(?:exercise|exercises)', kind: 'count', base: 'exercise', dual: 'exercises', pl: 'exercises' },
  { re: '(?:lesson|lessons)', kind: 'count', base: 'lesson', dual: 'lessons', pl: 'lessons' },
  { re: '(?:chapter|chapters)', kind: 'count', base: 'chapter', dual: 'chapters', pl: 'chapters' },
  { re: '(?:step|steps)', kind: 'count', base: 'step', dual: 'steps', pl: 'steps' },
  { re: '(?:time|times)', kind: 'count', base: 'time', dual: 'times', pl: 'times' },
  { re: '(?:liter|liters|litre|litres)', kind: 'count', base: 'liter', dual: 'liters', pl: 'liters' },
  { re: '(?:ml|mL|milliliter|milliliters)', kind: 'count', base: 'mL', dual: 'mL', pl: 'mL' }
];

const UNIT_MAP = {};
for (const u of [...AR_UNITS, ...EN_UNITS]) {
  if (u.kind === 'count') UNIT_MAP[u.base] = u;
}

export function unitLabel(n, base, lang = 'ar') {
  if (!base) return '';
  if (base === 'cup' && lang === 'ar') return unitLabel(n, 'كوب', 'ar');
  if (base === 'page' && lang === 'ar') return unitLabel(n, 'صفحة', 'ar');
  if ((base === 'mL' || base === 'ml') && lang === 'ar') return 'مل';
  if (base === 'مل' && lang === 'en') return 'mL';
  if (base === 'liter' && lang === 'ar') return unitLabel(n, 'لتر', 'ar');
  if (base === 'لتر' && lang === 'en') return n === 1 ? 'liter' : 'liters';
  if (base === 'كوب' && lang === 'en') return n === 1 ? 'cup' : 'cups';
  if (base === 'صفحة' && lang === 'en') return n === 1 ? 'page' : 'pages';
  const u = UNIT_MAP[base];
  if (!u) return base;
  if (!Number.isInteger(n)) return u.base;
  if (n === 1) return u.base;
  if (n === 2) return u.dual;
  if (n >= 3 && n <= 10) return u.pl;
  return u.base;
}

export function minText(m, lang = 'ar') {
  m = Math.round(m);
  if (lang === 'en') {
    if (m < 60) return m === 1 ? '1 minute' : `${m} minutes`;
    const h = Math.floor(m / 60), r = m % 60;
    const hs = h === 1 ? '1 hour' : `${h} hours`;
    return r ? `${hs} ${r} min` : hs;
  }
  if (m < 60) return m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتان' : m <= 10 ? `${m} دقائق` : `${m} دقيقة`;
  const h = Math.floor(m / 60), r = m % 60;
  const hs = h === 1 ? 'ساعة' : h === 2 ? 'ساعتان' : `${h} ساعات`;
  return r ? `${hs} و${r} دقيقة` : hs;
}

export function targetText(g, lang = 'ar') {
  if (!g) return '';
  if (g.kind === 'time') return minText(g.target, lang);
  if (g.kind === 'count') return `${g.target} ${unitLabel(g.target, g.unit, lang)}`;
  return '';
}

export function progText(g, elapsedMin = 0, lang = 'ar') {
  if (!g) return '';
  if (g.kind === 'count') {
    const c = Math.min(g.count || 0, g.target);
    return lang === 'en' ? `${c} of ${g.target} ${unitLabel(g.target, g.unit, 'en')}` : `${c} من ${g.target} ${unitLabel(g.target, g.unit, 'ar')}`;
  }
  if (g.kind === 'time') {
    const c = Math.min(Math.floor((g.count || 0) + (elapsedMin || 0)), g.target);
    return lang === 'en' ? `${c} of ${g.target}m` : `${c} من ${g.target} د`;
  }
  return '';
}

export function timeLabel(v, lang = 'ar') {
  const ar = { morning: 'صباحًا', noon: 'ظهرًا', evening: 'مساءً', night: 'ليلًا' };
  const en = { morning: 'morning', noon: 'midday', evening: 'evening', night: 'night' };
  return (lang === 'en' ? en : ar)[v] || '';
}

export function splitInput(raw) {
  return splitInputClauses(raw);
}

export function parseGoal(raw, uiLang = 'ar') {
  return parseSmartTask(raw, uiLang);
}

export function readFeelings(text) {
  return readFeelingsSafe(text);
}

/* ============ Dynamic Timezone Date/Time Helpers (No hardcoded TZ!) ============ */
export function nowParts(tz = 'UTC') {
  const d = new Date();
  let fmt = null;
  try {
    fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz || 'UTC',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23'
    });
  } catch {
    fmt = null;
  }
  if (fmt) {
    const p = {};
    for (const x of fmt.formatToParts(d)) p[x.type] = x.value;
    return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second };
  }
  return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

export const pad = n => String(n).padStart(2, '0');
export const K = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
export const parseK = k => { const [y, m, d] = String(k).split('-').map(Number); return { y, m, d }; };
export const toUTC = k => { const { y, m, d } = parseK(k); return Date.UTC(y, m - 1, d); };
export const fromUTC = ts => { const dt = new Date(ts); return K(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()); };
export const addDays = (k, n) => fromUTC(toUTC(k) + n * 864e5);
export const dowOf = k => new Date(toUTC(k)).getUTCDay();
export const satIdx = k => (dowOf(k) + 1) % 7;
export const weekDayIdx = (k, startDow = 0) => {
  const ws = ((Math.trunc(Number(startDow ?? 0)) % 7) + 7) % 7;
  return (dowOf(k) - ws + 7) % 7;
};
export const diffDays = (a, b) => Math.round((toUTC(a) - toUTC(b)) / 864e5);
export const weekStart = (k, startDow = 0) => addDays(k, -weekDayIdx(k, startDow));
export const dowOrder = (lang = 'ar', startDow = 0) => {
  const L = lang === 'en' ? 'en' : 'ar';
  const ws = ((Math.trunc(Number(startDow ?? 0)) % 7) + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => DOW[L][(ws + i) % 7]);
};
export const dowShortOrder = (lang = 'ar', startDow = 0) => {
  const L = lang === 'en' ? 'en' : 'ar';
  const base = L === 'en'
    ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
    : ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const ws = ((Math.trunc(Number(startDow ?? 0)) % 7) + 7) % 7;
  return Array.from({ length: 7 }, (_, i) => base[(ws + i) % 7]);
};
export function toWesternDigits(str) {
  return String(str ?? '')
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 0x06F0))
    .replace(/٫/g, '.');
}
export function formatLocalizedNumber(value, lang = 'ar', opts = {}) {
  const locale = opts.arabicIndic ? 'ar-EG-u-nu-arab' : (lang === 'en' ? 'en-US' : 'ar-EG-u-nu-latn');
  try {
    const out = new Intl.NumberFormat(locale, opts.intlOptions || undefined).format(Number(value));
    return opts.arabicIndic ? out : toWesternDigits(out);
  } catch {
    return toWesternDigits(String(value));
  }
}
export function formatLocalizedTime(p, lang = 'ar', opts = {}) {
  const hour12 = opts.hour12 !== false;
  const numSys = opts.arabicIndic ? 'arab' : 'latn';
  if (!hour12) {
    const raw = `${pad(p.h)}:${pad(p.mi)}`;
    return numSys === 'arab' ? raw.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]) : toWesternDigits(raw);
  }
  const c = fmtClock(p, lang);
  const tOut = numSys === 'arab' ? c.t.replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[+d]) : toWesternDigits(c.t);
  return `${tOut} ${c.ap}`;
}
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const todayKey = (tz = 'UTC') => { const p = nowParts(tz); return K(p.y, p.mo, p.d); };

export function fmtDate(k, lang = 'ar') {
  const { y, m, d } = parseK(k);
  const L = lang === 'en' ? 'en' : 'ar';
  const sep = L === 'ar' ? '، ' : ', ';
  return `${DOW[L][dowOf(k)]}${sep}${d} ${MONTHS[L][m - 1]} ${y}`;
}
export function fmtDateShort(k, lang = 'ar') {
  const { m, d } = parseK(k);
  const L = lang === 'en' ? 'en' : 'ar';
  return `${d} ${MONTHS[L][m - 1]}`;
}
export function fmtClock(p, lang = 'ar') {
  const h12 = p.h % 12 || 12;
  return { t: `${h12}:${pad(p.mi)}`, s: pad(p.s), ap: lang === 'en' ? (p.h < 12 ? 'AM' : 'PM') : (p.h < 12 ? 'ص' : 'م') };
}
export function phaseOf(h) { return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'noon' : h >= 17 && h < 20 ? 'evening' : 'night'; }
export function greetOf(h, lang = 'ar') {
  if (lang === 'en') return h >= 5 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Lovely afternoon' : h >= 17 && h < 22 ? 'Good evening' : 'Quiet night';
  return h >= 5 && h < 12 ? 'صباح الخير' : h >= 12 && h < 17 ? 'نهارك سعيد' : h >= 17 && h < 22 ? 'مساء الخير' : 'ليلة هادئة';
}
export function periodOfHour(h, lang = 'ar') {
  if (lang === 'en') return h >= 5 && h < 12 ? 'in the morning' : h >= 12 && h < 17 ? 'at noon' : h >= 17 && h < 21 ? 'in the evening' : 'at night';
  return h >= 5 && h < 12 ? 'صباحًا' : h >= 12 && h < 17 ? 'ظهرًا' : h >= 17 && h < 21 ? 'مساءً' : 'ليلًا';
}
export function binOfHour(h) { return h >= 5 && h < 12 ? 0 : h >= 12 && h < 17 ? 1 : h >= 17 && h < 21 ? 2 : 3; }
export function durText(sec, lang = 'ar') {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (lang === 'en') return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${Math.max(m, 0)}m`;
  if (h > 0) return m > 0 ? `${h} س و${m} د` : `${h} س`;
  return `${Math.max(m, 0)} د`;
}
