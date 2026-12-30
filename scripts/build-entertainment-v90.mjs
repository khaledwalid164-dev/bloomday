// Builds BloomDay v9.0 Entertainment Library (68 titles: 26 modern cartoons, 18 English movies,
// 16 global anime, 8 books) with real Wikipedia REST poster thumbnails (300x440 WebP, 0 EXIF),
// bilingual summaries, and a visual contact sheet PNG.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const OUT_IMG = path.join(ROOT, 'public/images/posters');
const OUT_JSON = path.join(ROOT, 'public/data/entertainment-v90.json');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v90';
const SHEET_PATH = path.join(TMP, 'v90-posters-sheet.png');
const UA = 'BloomDayLibraryBuilder/1.0 (https://github.com/khaledwalid164-dev/bloomday)';

fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

// [id, kind, year, rating, runtimeOrPages, wikiTitle, arTitle, enTitle, arSummary, enSummary, genre]
const CATALOG = [
  // 26 Modern Global Animated Cartoons (special focus!)
  ['C01','cartoon',2024,'PG',96,'Inside_Out_2','قلباً وقالباً 2','Inside Out 2','مشاعر رايلي الجديدة تكبر معها في رحلة دافئة عن القلق والثقة بالنفس.','Riley navigates new teenage emotions in a heartfelt story about anxiety and self-acceptance.','family'],
  ['C02','cartoon',2024,'PG',102,'The_Wild_Robot','الروبوت البري','The Wild Robot','روبوتة تتعلم معنى الأمومة والتعاطف وهي تربي فرخ إوز في جزيرة برية.','A stranded robot discovers warmth and motherhood while raising an orphaned gosling.','adventure'],
  ['C03','cartoon',2024,'PG',85,'Flow_(2024_film)','تدفق','Flow','قطة وحيدة تتعاون مع حيوانات مختلفة للنجاة بعد فيضان عالمي مذهل بصريًا.','A brave cat learns to trust unlikely animal companions after a sweeping flood.','adventure'],
  ['C04','cartoon',2023,'PG',140,'Spider-Man:_Across_the_Spider-Verse','سبايدر مان: عبر عالم العنكبوت','Spider-Man: Across the Spider-Verse','مايلز وجوين يواجهان عوالم مذهلة فنياً في قصة عن الهوية والاختيار.','Miles and Gwen leap across dazzling animated universes exploring identity and duty.','action'],
  ['C05','cartoon',2023,'PG',101,'Elemental_(2023_film)','عناصر','Elemental','صداقة رقيقة بين عنصري النار والماء في مدينة تحتفي بالاختلاف والأحلام.','A fiery woman and gentle water guy discover how much they share in Element City.','heartwarming'],
  ['C06','cartoon',2022,'PG',102,'Puss_in_Boots:_The_Last_Wish','القط ذو الحذاء: الأمنية الأخيرة','Puss in Boots: The Last Wish','مغامرة مدهشة عن تقدير الحياة والتغلب على الخوف بأسلوب بصري أخاذ.','Puss embarks on an unforgettable quest that teaches him to cherish every moment.','adventure'],
  ['C07','cartoon',2022,'PG',100,'Turning_Red','الباندا الأحمر','Turning Red','مراهقة تتحول لباندا أحمر عملاق كلما انفعَلت، في قصة لطيفة عن العائلة.','A spirited teen turns into a giant red panda whenever she feels strong emotions.','comedy'],
  ['C08','cartoon',2021,'PG',102,'Encanto','إنكانتو','Encanto','ميرابل تكتشف أن قوتها الحقيقية ليست سحرية بل في فهم ولم شمل عائلتها.','Mirabel is the only Madrigal without magic, yet she becomes her family’s true heart.','musical'],
  ['C09','cartoon',2021,'PG',95,'Luca_(2021_film)','لوكا','Luca','صيف إيطالي دافئ عن صداقة حقيقية وشجاعة تجربة أشياء جديدة خارج المألوف.','Two young friends spend an unforgettable Italian summer of freedom and friendship.','heartwarming'],
  ['C10','cartoon',2020,'PG',100,'Soul_(2020_film)','الروح','Soul','موسيقي شغوف يكتشف أن جمال الحياة يكمن في تفاصيلها اليومية الصغيرة.','A jazz teacher discovers that life’s true spark lives inside everyday small moments.','heartwarming'],
  ['C11','cartoon',2019,'PG',96,'Klaus_(film)','كلاوس','Klaus','ساعي بريد أناني وصانع ألعاب هادئ يشعلان اللطف والأمل في بلدة متجمدة.','A selfish postman and a reclusive toymaker spark unexpected kindness in a frosty town.','family'],
  ['C12','cartoon',2017,'PG',105,'Coco_(2017_film)','كوكو','Coco','رحلة مليئة بالموسيقى والذكريات عن حب العائلة وتحقيق الشغف الفني.','A vibrant musical journey celebrating family roots, remembrance, and dreams.','musical'],
  ['C13','cartoon',2016,'PG',107,'Moana_(2016_film)','موانا','Moana','فتاة شجاعة تبحر لإنقاذ جزيرتها وتكتشف صوتها وهويتها الحقيقية.','A courageous islander sails across the ocean to save her people and find her path.','adventure'],
  ['C14','cartoon',2016,'PG',108,'Zootopia','زوتوبيا','Zootopia','أرنبة طموحة تكشف لغزًا في مدينة الحيوانات وتثبت أن المثابرة تصنع الفرق.','A determined bunny officer cracks a mystery in a bustling city where anyone can thrive.','comedy'],
  ['C15','cartoon',2015,'PG',95,'Inside_Out_(2015_film)','قلباً وقالباً','Inside Out','نظرة ذكية ومؤثرة إلى داخل عقلنا وكيف يساعدنا الحزن والفرح معًا.','An inventive peek inside a young girl’s mind showing why every emotion matters.','family'],
  ['C16','cartoon',2014,'PG',102,'Big_Hero_6_(film)','الأبطال الستة','Big Hero 6','روبوت طبي لطيف اسمه بايماكس يرافق فتى عبقري في تجاوز الفقد والابتكار.','An inflatable healthcare robot helps a young inventor heal and protect his city.','sci-fi'],
  ['C17','cartoon',2013,'PG',102,'Frozen_(2013_film)','ملكة الثلج','Frozen','أختان تثبتان أن الحب الصادق والتقبل يذيبان أي عزلة أو خوف.','Two sisters discover that love and understanding are stronger than any winter spell.','musical'],
  ['C18','cartoon',2010,'PG',100,'Tangled','رابونزل','Tangled','فتاة متفائلة تخرج من برجها أخيرًا لتشهد الفوانيس العائمة وتكتشف حلمها.','A curious princess leaves her tower to chase floating lanterns and find her freedom.','musical'],
  ['C19','cartoon',2009,'PG',96,'Up_(2009_film)','فوق','Up','رجل مسن يحقق حلم زوجته بالبالونات في رحلة دافئة عن الأمل والبدايات الجديدة.','A widower lifts his house with balloons on a touching adventure toward a lifelong dream.','heartwarming'],
  ['C20','cartoon',2008,'G',98,'WALL-E','وال-إي','WALL-E','روبوت صغير يعشق النبتات الخضراء يوقظ الإنسانية بحب وبساطة شاعرية.','A tiny trash-compacting robot sparks hope across the stars with pure devotion.','sci-fi'],
  ['C21','cartoon',2007,'G',111,'Ratatouille_(film)','الفأر الطباخ','Ratatouille','قصة ملهمة في مطابخ باريس تؤكد أن الشغف والموهبة قد يأتيان من أي مكان.','A gifted rat dreams of becoming a Paris chef in this joyous tribute to craft.','comedy'],
  ['C22','cartoon',2021,'PG',113,'The_Mitchells_vs._the_Machines','آل ميتشل ضد الآلات','The Mitchells vs. the Machines','عائلة غريبة ومضحكة تنقذ العالم بالحب والضحك في رحلة برية غير متوقعة.','A quirky family’s road trip turns into a hilarious mission to save humanity.','comedy'],
  ['C23','cartoon',2022,'PG',100,'The_Bad_Guys_(2022_film)','الأشرار','The Bad Guys','مجموعة طريفة تحاول إثبات قدرتها على التغيير وفعل الخير برفقة كوميديا سريعة.','A stylish crew of misfits attempts their hardest heist yet: becoming good citizens.','comedy'],
  ['C24','cartoon',2022,'PG',115,'The_Sea_Beast_(2022_film)','وحش البحر','The Sea Beast','فتاة ذكية تقلب الموازين وتكتشف أن الفهم والرحمة أقوى من الخوف والأساطير.','A young stowaway challenges centuries of fear on the high seas with empathy.','adventure'],
  ['C25','cartoon',2020,'PG',103,'Wolfwalkers','سائرو الذئاب','Wolfwalkers','تحفة فنية مرسومة يدويًا عن صداقة حرة في غابات أيرلندا الساحرة.','A hand-drawn Irish gem celebrating fierce friendship and wild nature.','fantasy'],
  ['C26','cartoon',2023,'PG',101,'Nimona_(film)','نيمونا','Nimona','قصة حيوية وجريئة عن تقبل الذات وكسر الصور النمطية بروح مرحة.','A lively shapeshifter helps a framed knight question rules and embrace who they are.','adventure'],

  // 18 Acclaimed English Movies (wholesome, uplifting, cozy, inspiring)
  ['M01','movie',2016,'PG-13',127,'Hidden_Figures','شخصيات خفية','Hidden Figures','ثلاث رياضيات عبقريات يصنعن التاريخ في ناسا بالإصرار والعلم والذكاء.','Three brilliant mathematicians break barriers to power humanity’s space journey.','inspiring'],
  ['M02','movie',2019,'PG',135,'Little_Women_(2019_film)','نساء صغيرات','Little Women','الأخوات مارش يحلمن ويكبرن معًا بدفء أدبي وتصوير سينمائي آسر.','The March sisters navigate ambition, sisterhood, and art with timeless warmth.','classic'],
  ['M03','movie',2013,'PG',114,'The_Secret_Life_of_Walter_Mitty_(2013_film)','الحياة السرية لوالتر ميتي','The Secret Life of Walter Mitty','موظف خجول يخرج من خياله إلى مغامرة حقيقية في آيسلندا وجبال الهيمالايا.','A daydreamer steps out of routine into sweeping real-world adventures.','adventure'],
  ['M04','movie',2015,'PG',121,'The_Intern_(2015_film)','المتدرب','The Intern','حكمة ولطف متدرب كبير السن تضفي هدوءًا وثقة على شركة ناشئة مزدحمة.','A gentle retired executive brings calm wisdom to a fast-paced fashion startup.','cozy'],
  ['M05','movie',2005,'PG',129,'Pride_%26_Prejudice_(2005_film)','كبرياء وتحامل','Pride & Prejudice','كلاسيكية إنجليزية هادئة بين الأرياف الخضراء والحوارات الذكية الدافئة.','Jane Austen’s beloved tale unfolds across lush English countryside and sharp wit.','classic'],
  ['M06','movie',2014,'PG',114,'Chef_(2014_film)','الشيف','Chef','طاهٍ يستعيد شغفه عبر شاحنة طعام وعلاقة دافئة مع ابنه في رحلة مبهجة.','A chef rediscovers joy and family connection through a road-tripping food truck.','cozy'],
  ['M07','movie',2016,'PG-13',128,'La_La_Land','لا لا لاند','La La Land','موسيقى وألوان حالمة عن الشغف والأحلام الفنية وثمن الاختيارات.','A radiant musical homage to dreamers chasing music and cinema in Los Angeles.','musical'],
  ['M08','movie',2017,'PG',104,'The_Greatest_Showman','أعظم رجل استعراض','The Greatest Showman','طاقة موسيقية مبهجة تحتفي بالطموح وتقبل الاختلاف والاحتفال بالحياة.','An exuberant musical celebration of ambition, belonging, and spectacle.','musical'],
  ['M09','movie',2019,'PG-13',130,'Knives_Out','إخراج السكاكين','Knives Out','لغز بوليسي ذكي وممتع في قصر دافئ مليء بالتفاصيل والمفاجآت.','A razor-sharp cozy whodunit set inside a grand manor with sparkling wit.','mystery'],
  ['M10','movie',2015,'PG-13',144,'The_Martian_(film)','المريخي','The Martian','علم وذكاء وتفاؤل في قصة بقاء مشوقة لمهندس يزرع البطاطس على المريخ.','Pure ingenuity, humor, and optimism drive an astronaut’s survival on Mars.','sci-fi'],
  ['M11','movie',2014,'PG-13',169,'Interstellar_(film)','بين النجوم','Interstellar','رحلة مذهلة عبر الفضاء والزمن تحركها رابطة الأبوة والعلم العميق.','A breathtaking sci-fi odyssey powered by cosmic science and a father’s promise.','sci-fi'],
  ['M12','movie',2021,'PG-13',111,'CODA_(2021_film)','كودا','CODA','فتاة ممزقة بين دعم عائلتها الصماء وحلمها بالغناء في قصة تلامس القلب.','The sole hearing member of a Deaf family chases music with tender honesty.','heartwarming'],
  ['M13','movie',2013,'PG',119,'Saving_Mr._Banks','إنقاذ السيد بانكس','Saving Mr. Banks','كواليس ولادة واحدة من أحب قصص الطفولة بين التمسك بالذكريات والتصالح.','Behind-the-scenes warmth exploring nostalgia, creative friction, and healing.','inspiring'],
  ['M14','movie',2018,'PG-13',120,'Crazy_Rich_Asians_(film)','أثرياء آسيويون مجانين','Crazy Rich Asians','كوميديا أنيقة مفعمة بالألوان والموسيقى والأزياء الفاخرة في سنغافورة.','A sparkling modern romance balancing family expectations and dazzling style.','comedy'],
  ['M15','movie',2015,'PG-13',111,'Brooklyn_(film)','بروكلين','Brooklyn','رحلة فتاة هادئة تبني بيتًا جديدًا لنفسها بشجاعة وحنين رقيق.','A luminous coming-of-age portrait of courage, homesickness, and belonging.','classic'],
  ['M16','movie',2017,'PG',113,'Wonder_(film)','عجيب','Wonder','تذكير رقيق بأن اللطف هو أجمل اختيار في كل موقف يومي.','A tender reminder that choosing kindness transforms schools and families alike.','heartwarming'],
  ['M17','movie',2022,'PG-13',120,'Mrs._Harris_Goes_to_Paris','السيدة هاريس تذهب إلى باريس','Mrs. Harris Goes to Paris','سيدة بسيطة تسافر إلى باريس لتحقيق حلم فستان فتُغيّر قلوب من حولها باللطف.','A widowed housekeeper chases a Paris couture dream and charms everyone she meets.','cozy'],
  ['M18','movie',2014,'PG',118,'Paddington_(film)','بادينغتون','Paddington','دب مهذب يعشق المربى ينشر الدفء والفكاهة البريطانية في لندن.','A polite marmalade-loving bear brings pure warmth and whimsy to rainy London.','cozy'],

  // 16 Global Anime Masterpieces
  ['A01','anime',2001,'PG',125,'Spirited_Away','المخطوفة','Spirited Away','تشيهيرو تكتشف شجاعتها وسط عالم أرواح مرسوم بدقة ساحرة.','Chihiro finds quiet courage inside a breathtaking, hand-painted spirit bathhouse.','fantasy'],
  ['A02','anime',2016,'PG',106,'Your_Name.','اسمك','Your Name.','رابطة عابرة للوقت بين شابين تحول السماء والذكريات إلى لوحة شاعرية.','Two strangers connected across time race to save what matters most.','heartwarming'],
  ['A03','anime',2022,'PG',122,'Suzume','سوزومي','Suzume','رحلة يابانية ساحرة لإغلاق أبواب الذكريات وشفاء جراح الماضي.','A heartfelt road trip across Japan closing mysterious doors to protect tomorrow.','adventure'],
  ['A04','anime',2004,'PG',119,'Howl%27s_Moving_Castle_(film)','قلعة هاول المتحركة','Howl’s Moving Castle','صوفي تتغلب على لعنة الشيخوخة بالطيبة وتكتشف سحر البيت المتحرك.','Sophie turns a quiet curse into strength inside a whimsical walking castle.','fantasy'],
  ['A05','anime',1989,'G',103,'Kiki%27s_Delivery_Service','كيكي لخدمة التوصيل','Kiki’s Delivery Service','ساحرة شابة تتعلم الاعتماد على النفس واستعادة شغفها في مدينة ساحلية دافئة.','A young witch opens a flying delivery service and learns how to beat creative burnout.','cozy'],
  ['A06','anime',1988,'G',86,'My_Neighbor_Totoro','جاري توتورو','My Neighbor Totoro','أيام ريفية هادئة تغمرها براءة الطفولة ودفء الطبيعة الخلابة.','Two sisters discover gentle forest spirits during a sunlit countryside summer.','cozy'],
  ['A07','anime',2016,'PG-13',130,'A_Silent_Voice_(film)','صوت صامت','A Silent Voice','قصة مؤثرة وصادقة عن الاعتذار والغفران وبناء الثقة بعد الألم.','A poignant, deeply empathetic drama about remorse, forgiveness, and friendship.','heartwarming'],
  ['A08','anime',2023,'PG-13',124,'The_Boy_and_the_Heron','الصبي ومالك الحزين','The Boy and the Heron','رحلة فلسفية وخيالية عميقة عن الحداد وبناء عالم أفضل من جديد.','A sweeping hand-animated meditation on grief, imagination, and moving forward.','fantasy'],
  ['A09','anime',2023,'PG',110,'Frieren:_Beyond_Journey%27s_End','فريرن: ما وراء نهاية الرحلة','Frieren: Beyond Journey’s End','جنية هادئة تتعلم قيمة اللحظات والذكريات بعد انتهاء المغامرة الكبرى.','An immortal mage learns to treasure fleeting memories after the quest ends.','fantasy'],
  ['A10','anime',2019,'PG-13',111,'Weathering_with_You','أغير الطقس معك','Weathering with You','أمطار طوكيو المضيئة تروي قصة أمل وإرادة في مواجهة تقلبات الطقس.','A luminous rain-soaked tale of hope and devotion above neon Tokyo skies.','heartwarming'],
  ['A11','anime',2012,'PG',117,'Ookami_Kodomo_no_Ame_to_Yuki','أطفال الذئب','Wolf Children','أم قوية تربي طفليها وسط الطبيعة بتضحية هادئة ومشاهد فصول السنة المبهرة.','A devoted mother raises two spirited children across quiet changing mountain seasons.','family'],
  ['A12','anime',1995,'G',111,'Whisper_of_the_Heart','همس القلب','Whisper of the Heart','فتاة تعشق الكتب والكتابة تكتشف شغفها الإبداعي في تلال طوكيو الدافئة.','A book-loving student discovers her creative voice over one golden summer.','cozy'],
  ['A13','anime',2008,'G',101,'Ponyo','بونيو','Ponyo','مغامرة مائية مليئة بالألوان والضحك عن صداقة بريئة تتحدى العاصفة.','A joyful hand-painted sea tale bursting with color, laughter, and childhood wonder.','family'],
  ['A14','anime',2010,'G',94,'Arrietty','آريتي','Arrietty','عالم مصغر ساحر تحت أرضية المنزل يفيض بتفاصيل الطبيعة واللطف.','A miniature borrower discovers quiet friendship in a sunlit garden house.','cozy'],
  ['A15','anime',2014,'PG',103,'When_Marnie_Was_There_(film)','عندما كانت مارني هناك','When Marnie Was There','لغز دافئ في قرية ساحلية يعلمنا قيمة الانتماء وحب الذات.','A dreamy coastal mystery about loneliness, family memory, and gentle belonging.','heartwarming'],
  ['A16','anime',2020,'PG',104,'Josee,_the_Tiger_and_the_Fish','جوزيه، النمر والسمك','Josee, the Tiger and the Fish','فنانة شابة تكسر مخاوفها وتخطو بثقة نحو البحر وأحلام الرسم.','An aspiring illustrator finds courage to step beyond fear and chase her art.','inspiring'],

  // 8 Global Books
  ['B01','book',1943,'G',96,'The_Little_Prince','الأمير الصغير','The Little Prince','حكاية شاعرية خالدة تذكرنا أن أجمل الأشياء لا تُرى إلا بالقلب.','A poetic fable reminding us that what is essential is invisible to the eye.','classic'],
  ['B02','book',1908,'G',320,'Anne_of_Green_Gables','آن في المرتفعات الخضراء','Anne of Green Gables','خيال واسع وتفاؤل معدي في ريف جزيرة الأمير إدوارد الأخضر.','An imaginative orphan fills a green island farm with warmth and wonder.','cozy'],
  ['B03','book',2018,'PG',320,'Atomic_Habits','العادات الذرية','Atomic Habits','خطوات عملية صغيرة تُحدث تغييرًا حقيقيًا مستدامًا في يومك.','Tiny repeatable habits that compound into calm, lasting daily growth.','growth'],
  ['B04','book',1988,'PG',163,'The_Alchemist_(novel)','الخيميائي','The Alchemist','رحلة رمزية عبر الصحراء عن الإصغاء للقلب واكتشاف الأسطورة الشخصية.','A luminous fable about following your curiosity across the desert.','inspiring'],
  ['B05','book',1911,'G',288,'The_Secret_Garden','الحديقة السرية','The Secret Garden','أطفال يحيون حديقة منسية فتُزهر معها أرواحهم وصحتهم.','A forgotten garden blooms again alongside the children who care for it.','classic'],
  ['B06','book',2021,'PG',240,'Before_the_Coffee_Gets_Cold','قبل أن تبرد القهوة','Before the Coffee Gets Cold','مقهى ياباني هادئ يمنح زبائنه فرصة لطيفة لقول كلمات مؤجلة.','A tiny Tokyo café lets guests revisit one quiet moment before their coffee cools.','cozy'],
  ['B07','book',1997,'PG',192,'Tuesdays_with_Morrie','ثلاثاء مع موري','Tuesdays with Morrie','حوارات دافئة وملهمة عن معنى الحياة والامتنان والعلاقات الصادقة.','Warm, timeless conversations about kindness, forgiveness, and living fully.','growth'],
  ['B08','book',2020,'PG',304,'The_Midnight_Library','مكتبة منتصف الليل','The Midnight Library','تأمل دافئ في الفرص والاختيارات وتقدير الحياة التي نملكها الآن.','A comforting tale about alternate paths and choosing to appreciate this life.','heartwarming']
];

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}

async function fetchJson(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
      if (r.status === 429 || r.status === 503) { await sleep(3000 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(1500 * i); }
  }
  return null;
}

async function fetchBuf(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(18000) });
      if (r.status === 429 || r.status === 503) { await sleep(3000 * i); continue; }
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1500 * i); }
  }
  return null;
}

async function processItem(row) {
  const [id, kind, year, rating, metric, wikiTitle, ar, en, summaryAr, summaryEn, genre] = row;
  const outPath = path.join(OUT_IMG, `${id}.webp`);
  const item = {
    id, kind, year, rating,
    ...(kind === 'book' ? { pages: metric } : { runtimeMin: metric }),
    genre,
    title: { ar, en },
    summary: { ar: summaryAr, en: summaryEn },
    wikiUrl: `https://en.wikipedia.org/wiki/${wikiTitle}`,
    poster: '',
    posterAvailable: false,
    posterSource: 'wikipedia-rest'
  };

  if (fs.existsSync(outPath) && fs.statSync(outPath).size > 4000) {
    item.poster = `images/posters/${id}.webp`;
    item.posterAvailable = true;
    return item;
  }

  const data = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${wikiTitle}`);
  const thumbUrl = safeHttps(data?.originalimage?.source || data?.thumbnail?.source || '');
  if (!thumbUrl) return item;

  const buf = await fetchBuf(thumbUrl);
  if (!buf || buf.length < 3000) return item;
  try {
    const webp = await sharp(buf).rotate().resize(300, 440, { fit: 'cover', position: 'centre' }).webp({ quality: 82 }).toBuffer();
    fs.writeFileSync(outPath, webp);
    item.poster = `images/posters/${id}.webp`;
    item.posterAvailable = true;
    item.sha256 = crypto.createHash('sha256').update(webp).digest('hex');
  } catch {}
  return item;
}

const results = [];
const CONCURRENCY = 5;
for (let i = 0; i < CATALOG.length; i += CONCURRENCY) {
  const batch = CATALOG.slice(i, i + CONCURRENCY);
  const done = await Promise.all(batch.map(processItem));
  results.push(...done);
  await sleep(200);
}

const okCount = results.filter(x => x.posterAvailable).length;
const missing = results.filter(x => !x.posterAvailable).map(x => `${x.id}:${x.title.en}`);
fs.writeFileSync(OUT_JSON, JSON.stringify({
  schema: 'bloomday.entertainment.v9',
  total: results.length,
  postersAvailable: okCount,
  counts: {
    cartoon: results.filter(x => x.kind === 'cartoon').length,
    movie: results.filter(x => x.kind === 'movie').length,
    anime: results.filter(x => x.kind === 'anime').length,
    book: results.filter(x => x.kind === 'book').length
  },
  items: results
}, null, 2) + '\n');

// Build contact sheet of all posters (10 cols x 7 rows)
const pw = 120, ph = 176, lh = 22, cols = 10, rows = Math.ceil(results.length / cols);
const comps = [];
for (let i = 0; i < results.length; i++) {
  const it = results[i];
  const x = (i % cols) * pw;
  const y = Math.floor(i / cols) * (ph + lh);
  if (it.posterAvailable) {
    const img = await sharp(path.join(OUT_IMG, `${it.id}.webp`)).resize(pw, ph, { fit: 'cover' }).toBuffer();
    comps.push({ input: img, left: x, top: y });
  }
  const svg = Buffer.from(`<svg width="${pw}" height="${lh}"><rect width="${pw}" height="${lh}" fill="#FFF5F7"/><text x="4" y="15" font-family="Arial" font-size="11" fill="#5A3A46">${it.id} ${it.posterAvailable ? 'OK' : 'MISS'}</text></svg>`);
  comps.push({ input: svg, left: x, top: y + ph });
}
await sharp({ create: { width: cols * pw, height: rows * (ph + lh), channels: 4, background: '#FCECEC' } })
  .composite(comps).png().toFile(SHEET_PATH);

console.log(`ENTERTAINMENT DONE: ${okCount}/${results.length} posters | missing=${missing.join(', ') || 'none'} | sheet=${SHEET_PATH}`);
