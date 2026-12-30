// BloomDay v10.0 — 100 Modest Hijabi Full-Length Studio Outfits (H001..H100.webp, 600x840)
// Generated via FREE HuggingFace Space FLUX.1-schnell (0 Cloudflare Workers AI neurons!).
// Cost guard: Cloudflare Workers AI bulk runs are intentionally disabled unless explicitly opted in.
// Extracts 4 garment-band HEX swatches per look via sharp and writes public/data/outfits-v100.json
// plus 4 labeled 5x5 contact sheets in tmp/v100/hijab-*.png for mandatory visual inspection.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_IMG_DIR = path.join(ROOT, 'public/images/outfits');
const OUT_JSON = path.join(ROOT, 'public/data/outfits-v100.json');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v100';

// Cloudflare Workers AI intentionally disabled here to protect the shared 10,000 neurons/day free tier.
// Requires explicit BLOOM_ALLOW_CF_AI_BULK=1 if anyone ever re-enables a CF backend.
const HF_TOKEN = process.env.HF_TOKEN || '';

const SMOKE_ONLY = process.argv.includes('--smoke');
const EXISTING_ONLY = process.argv.includes('--existing-only');
const REGEN_ARG = process.argv.find(a => a.startsWith('--regen='));
const REGEN_IDS = REGEN_ARG ? new Set(REGEN_ARG.slice(8).split(',').map(s => s.trim().toUpperCase()).filter(Boolean)) : null;

fs.mkdirSync(OUT_IMG_DIR, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

// 100 distinct full head-to-toe modest hijabi outfits:
// [occasion, mood, arTitle, enTitle, palAr, palEn, hijabColor, topGarment, bottomGarment, shoes, noteAr, noteEn]
const LOOK_SPECS = [
  // MODEST (20)
  ['modest','light','طقم عاجي ووردي بودرة','Ivory & Blush Everyday','نسمة الورد','Blush Breeze','soft ivory chiffon hijab','loose blush pink linen tunic blouse','wide-leg ivory palazzo trousers','cream leather flat loafers','تنسيق نهاري ناعم ومريح يضيء الإطلالة بانسجام هادئ.','Soft daytime pairing that feels bright, airy, and harmonious.'],
  ['modest','neutral','بيج رملي وطرحة كريمية','Warm Sand & Cream','هدوء الرمال','Sand Calm','warm cream jersey hijab','relaxed beige cotton shirt dress with thin fabric belt','matching long beige pleated skirt','nude flat ballet shoes','تدرج لوني واحد يطيل القوام ويعطي مظهرًا مرتبًا بدون جهد.','Monochromatic warm neutrals elongate the silhouette effortlessly.'],
  ['modest','deep','زيتوني عميق وسكري','Deep Olive & Off-White','أوراق الزيتون','Olive Leaf','off-white modal hijab','flowy olive green modest maxi tunic','off-white wide-leg linen pants','tan leather flat sandals','الزيتوني مع السكري يمنح أناقة يومية دافئة وسهلة التنسيق.','Olive paired with off-white gives relaxed, grounded everyday polish.'],
  ['modest','warm','تيراكوتا وبيج فاتح','Terracotta & Soft Beige','دفء الغروب','Terracotta Sunset','soft beige chiffon hijab','terracotta burnt clay long modest blouse','cream wide-leg tailored trousers','cognac flat leather loafers','لون التيراكوتا يضيف حيوية لطيفة مع هدوء البيج الفاتح.','Warm terracotta adds gentle glow balanced by soft beige trousers.'],
  ['modest','light','سماوي هادئ وأبيض ناصع','Powder Blue & White','صفاء الصباح','Morning Sky','crisp white chiffon hijab','powder blue loose cotton button-up tunic','white flowing ankle-length A-line skirt','white minimalist sneakers','إطلالة صباحية منعشة مثالية للمشاوير اليومية والطقس المعتدل.','Crisp morning colors ideal for errands and mild sunny days.'],
  ['modest','neutral','رمادي فاتح وعاجي','Dove Grey & Ivory','غيمة هادئة','Soft Cloud','ivory silk-matte hijab','light dove grey long modest cardigan over white inner top','straight loose charcoal-grey ankle trousers','silver-grey flat mules','ألوان محايدة متزنة تناسب التنقل اليومي وتقبل أي حقيبة.','Balanced cool neutrals pair effortlessly with almost any bag.'],
  ['modest','deep','كحلي وأبيض مائل للعاجي','Navy & Warm Ivory','أناقة البحر','Marine Classic','warm ivory chiffon hijab','navy blue loose modest tunic top','ivory wide-leg cotton trousers','navy suede flat loafers','ثنائي كلاسيكي راقٍ لا يبهت ويليق بجميع الفصول.','Timeless marine pairing that works gracefully across seasons.'],
  ['modest','warm','خردلي ناعم وكريمي','Soft Mustard & Cream','شمس دافئة','Warm Sunbeam','cream cotton hijab','soft mustard yellow flowy maxi shirt','cream wide-leg trousers','light brown flat loafers','لمسة الخردلي تضفي طاقة إيجابية دون مبالغة.','Muted mustard brings uplifting warmth softened by cream.'],
  ['modest','light','لافندر فاتح ورمادي لؤلؤي','Soft Lavender & Pearl','زهرة الخزامى','Lavender Mist','pearl grey chiffon hijab','pale lavender loose pleated blouse','pearl white flowing maxi skirt','ivory flat ballet flats','درجة اللافندر الناعمة تمنح حضورًا أنثويًا هادئًا.','Gentle lavender creates a serene, feminine daytime balance.'],
  ['modest','deep','نبيتي هادئ وبيج','Muted Burgundy & Beige','عناب دافئ','Berry Calm','warm beige modal hijab','muted burgundy modest long-sleeve maxi dress','layered beige lightweight scarf drape','dark tan ankle flat boots','النبيتي الهادئ يعطي فخامة لطيفة للمشاوير اليومية.','Deep berry balanced with beige feels cozy yet refined.'],
  ['modest','neutral','جملي فاتح وأبيض','Camel & Pure White','القهوة بالحليب','Café au Lait','pure white chiffon hijab','light camel long modest duster vest over white tunic','white wide-leg linen trousers','camel flat leather sandals','تدرجات القهوة الفاتحة تبرز نظافة وأناقة الإطلالة.','Classic latte tones highlight clean, effortless tailoring.'],
  ['modest','light','أخضر مريمي وأبيض سكري','Sage Green & Cream','أوراق المريمية','Sage Garden','cream chiffon hijab','sage green loose ruffled-cuff blouse','cream ankle-length pleated skirt','soft beige flat loafers','المريمي مع الكريمي يمنح إحساسًا طبيعيًا مريحًا للعين.','Botanical sage and cream create a calm, refreshing look.'],
  ['modest','warm','خوخي باهت وعاجي','Soft Peach & Ivory','فجر ربيعي','Peach Dawn','ivory chiffon hijab','pastel peach flowing tunic dress','ivory lightweight layered underskirt','nude flat loafers','أجواء ربيعية لطيفة تناسب النهار والمشي الهادئ.','Delicate peach tones ideal for bright spring mornings.'],
  ['modest','deep','أخضر غابات وجملي','Forest Green & Camel','حديقة الخريف','Forest Walk','soft camel modal hijab','deep forest green modest shirt dress','thin matching green waist tie','dark brown flat oxford shoes','التباين بين الأخضر الغامق والجملي كلاسيكي وراقٍ.','Forest green anchored by camel gives rich, composed warmth.'],
  ['modest','neutral','طوبي ناعم وكاكاو فاتح','Dusty Mauve & Cocoa','توت خريفي','Dusty Mauve','light taupe hijab','dusty mauve long modest blouse','soft cocoa wide-leg trousers','taupe leather flat loafers','موف هادئ غير صارخ يناسب الذوق الهادئ واليومي.','Muted mauve and cocoa feel thoughtful and understated.'],
  ['modest','light','أبيض لؤلؤي وسكري','Pearl White & Oat','نقاء الصباح','Oat Pearl','oat-cream modal hijab','textured white cotton modest maxi dress','minimal oat knit shoulder drape','cream flat leather sandals','طبقات من الأبيض والسكري تبدو نقية ومتماسكة.','Tonal ivory and oat textures read calm and effortless.'],
  ['modest','warm','مرجاني هادئ وكريمي','Soft Coral & Cream','نسيم الصيف','Coral Breeze','warm cream chiffon hijab','soft coral modest button-down tunic','cream wide-leg flowing pants','beige espadrille flats','درجة المرجاني اللطيفة تنعش البشرة وتبهج اليوم.','Soft coral brightens the outfit while staying balanced.'],
  ['modest','deep','أزرق بترولي ورمادي فاتح','Deep Teal & Mist Grey','بحيرة هادئة','Deep Lagoon','light mist grey hijab','deep teal flowing modest wrap-front blouse','mist grey pleated maxi skirt','black flat leather loafers','البترولي لون غني وهادئ يتكامل مع الرمادي الفاتح.','Rich teal paired with soft grey feels crisp and composed.'],
  ['modest','neutral','شوكولاتة بالحليب وعاجي','Milk Chocolate & Ivory','كاكاو دافئ','Warm Cocoa','ivory cotton hijab','soft milk-chocolate modest maxi shirt dress','cream long vest layer','brown leather flat sandals','الألوان الترابية المريحة تمنح ثقة وهدوءًا طوال اليوم.','Comforting earth tones built for relaxed all-day wear.'],
  ['modest','light','وردي باهت ورمادي فاتح','Dusty Rose & Dove Grey','بتلة ناعمة','Rose Petal','light grey chiffon hijab','dusty rose modest long-sleeve blouse','dove grey flowing maxi skirt','blush-nude flat loafers','ثنائي رومانسي ناعم يناسب اللقاءات العائلية والنهارية.','Delicate rose and grey suited for calm daytime gatherings.'],

  // WORK (18)
  ['work','neutral','بليزر بيج وطقم عاجي','Beige Blazer & Ivory Set','أناقة المكتب','Office Ivory','warm taupe silk-matte hijab','tailored beige oversized long blazer over ivory blouse','ivory straight wide-leg dress trousers','nude pointed flat loafers','طقم عملي رسمي بخطوط نظيفة ومريحة لساعات العمل الطويلة.','Clean tailored lines ideal for focused, comfortable workdays.'],
  ['work','deep','بليزر كحلي وبنطال رمادي','Navy Blazer & Grey Trousers','احتراف هادئ','Executive Navy','soft grey modal hijab','long navy blue modest blazer over crisp white tunic','light grey wide-leg tailored pants','navy flat leather loafers','الكحلي والرمادي يمنحان حضورًا واثقًا ومهنيًا في الاجتماعات.','Sharp navy and grey deliver confident meeting-ready poise.'],
  ['work','deep','أسود ملكي وعاجي','Classic Black & Ivory','تباين كلاسيكي','Noir Ivory','ivory matte chiffon hijab','long tailored black modest blazer over ivory silk tunic','black wide-leg pleated trousers','black leather flat loafers','أساس خزانة العمل الذي لا يفشل أبدًا.','A timeless monochrome foundation for polished office days.'],
  ['work','neutral','رمادي فحمي ووردي هادئ','Charcoal & Soft Blush','اتزان رسمي','Balanced Rose','soft blush chiffon hijab','charcoal tailored longline vest over crisp blush shirt','charcoal wide-leg dress trousers','black pointed flat mules','لمسة الوردي تكسر حدة الرمادي بأناقة لطيفة.','Subtle blush softens structured charcoal for approachable polish.'],
  ['work','warm','جملي وقميص أبيض ناصع','Camel Blazer & Crisp White','فخامة كلاسيكية','Camel Tailored','warm cream chiffon hijab','tailored camel long blazer over white modest shirt','cream wide-leg tailored trousers','tan leather flat loafers','الجملي مع الأبيض يعكس ذوقًا عمليًا راقيًا في أي مكتب.','Camel over crisp white radiates effortless boardroom warmth.'],
  ['work','deep','زيتوني رسمي وبيج','Structured Olive & Beige','عمل هادئ','Boardroom Olive','beige chiffon hijab','tailored olive green longline blazer over cream top','beige straight wide-leg trousers','brown flat leather loafers','بديل عصري للبليزر الأسود مع احتفاظ كامل بالرسمية.','A fresh, sophisticated alternative to standard black suiting.'],
  ['work','light','أزرق جليدي ورمادي لؤلؤي','Ice Blue Shirt & Pearl Grey','صفاء رسمي','Crisp Sky','pearl grey matte hijab','structured ice blue long modest button shirt','pearl grey wide-leg tailored trousers','grey suede flat loafers','مظهر نظيف ومرتب يبعث على الهدوء والتركيز.','Fresh tailoring that feels crisp, calm, and put-together.'],
  ['work','deep','نبيتي أنيق وكريمي','Burgundy Suit & Cream','هيبة ناعمة','Executive Berry','cream silk-matte hijab','tailored burgundy long modest blazer over cream blouse','matching burgundy wide-leg trousers','nude leather flat loafers','طقم موحّد بلون عميق يمنح أناقة مميزة للمناسبات الرسمية.','Tonal burgundy tailoring makes a refined formal impression.'],
  ['work','neutral','بني إسبرسو وعاجي','Espresso Blazer & Ivory','دفء احترافي','Espresso Chic','ivory chiffon hijab','tailored espresso brown long blazer over ivory tunic','ivory wide-leg tailored dress pants','brown flat leather loafers','الإسبرسو بديل ناعم وأكثر دفئًا من الأسود الكلاسيكي.','Rich espresso softens office contrast compared to stark black.'],
  ['work','light','كريمي متناسق بالكامل','All-Cream Tailored Suit','أناقة فاتحة','Soft Alabaster','soft cream silk-matte hijab','tailored cream longline blazer over white modest shirt','cream wide-leg pleated trousers','beige flat leather loafers','تنسيق فاتح موحد يمنح حضورًا مشرقًا ومترفًا بهدوء.','All-cream suiting projects calm, radiant confidence.'],
  ['work','neutral','تنورة بليسيه رمادي وبليزر أسود','Grey Pleated Skirt & Blazer','خطوط انسيابية','Pleated Poise','light grey modal hijab','cropped-free long black blazer over white high-neck tunic','ankle-length charcoal pleated skirt','black leather flat loafers','التنورة البليسيه تضفي حركة أنيقة مع رسمية البليزر.','Flowing pleats add graceful motion under a structured blazer.'],
  ['work','warm','تيراكوتا رسمي وعاجي','Clay Suit & Soft Ivory','ثقة دافئة','Clay Executive','ivory chiffon hijab','muted terracotta long tailored blazer over ivory tunic','cream wide-leg office trousers','tan leather flat loafers','لون دافئ غير تقليدي يعبر عن ذوق واثق ومتوازن.','Muted clay adds personality without sacrificing professionalism.'],
  ['work','deep','أخضر زمردي هادئ وأسود','Pine Blazer & Black','رصانة عصرية','Pine Classic','muted stone grey hijab','deep pine green long modest blazer over white shirt','black straight wide-leg dress pants','black flat leather loafers','الأخضر الغامق مع الأسود يمنح فخامة هادئة ومميزة.','Deep pine lifts classic black workwear subtly.'],
  ['work','light','قميص مقلم أزرق وبيج','Striped Blue Tunic & Beige','إشراقة مكتبية','Pinstripe Calm','warm beige cotton hijab','blue-and-white vertical striped long cotton tunic shirt','beige wide-leg tailored trousers','cream flat loafers','التقليمات العمودية تعطي حيوية لطيفة وطولًا متناسقًا.','Subtle vertical stripes create a crisp, elongating office look.'],
  ['work','neutral','موف ترابي وبنطال رمادي','Dusty Plum & Slate Grey','هدوء ناضج','Plum Slate','soft mauve chiffon hijab','longline dusty plum modest vest over white shirt','slate grey wide-leg trousers','taupe flat loafers','تركيبة لونية ناضجة مريحة للعين ومناسبة للعروض الرسمية.','Composed plum and slate read confident and approachable.'],
  ['work','warm','بيج عسلي وشوكولاتة','Honey Beige & Chocolate','توازن دافئ','Honey Mocha','light honey-beige hijab','honey beige long tailored blazer over cream tunic','chocolate brown wide-leg trousers','brown leather flat loafers','تناغم دافئ بين البيج العسلي والبني الغني.','Warm honey and mocha deliver serene seasonal sophistication.'],
  ['work','deep','بترولي رسمي وعاجي','Teal Blazer & Ivory','وضوح وأناقة','Teal Tailored','ivory modal hijab','structured deep teal long blazer over white top','ivory straight wide-leg trousers','navy flat loafers','البترولي يبرز جمال الإطلالة الرسمية برقي لطيف.','Clean teal tailoring offers modern elegance for workdays.'],
  ['work','neutral','فستان قميص رسمي رمادي','Tailored Grey Shirt Dress','بساطة عملية','Minimal Slate','charcoal-grey chiffon hijab','structured dove-grey modest maxi shirt dress with belt','hidden matching ankle-length underskirt','black flat loafers','قطعة واحدة أنيقة تختصر وقت الصباح دون التنازل عن الرسمية.','A single structured piece simplifies busy mornings effortlessly.'],

  // CAMPUS (16)
  ['campus','light','جاكيت جينز فاتح وفستان أبيض','Light Denim & White Maxi','نهار جامعي','Campus Sky','soft sky-blue cotton hijab','light blue loose longline denim jacket','white cotton modest maxi dress','white canvas sneakers','تنسيق عملي وخفيف يتحمل يومًا جامعيًا طويلًا بانتعاش.','Easy, breathable layers built for busy campus days.'],
  ['campus','neutral','قميص مخطط وبنطال كاكي','Striped Shirt & Khaki','بساطة مريحة','Study Stripe','beige jersey hijab','navy-and-white striped oversized cotton tunic shirt','loose khaki wide-leg cargo trousers','cream low-top sneakers','إطلالة عملية بجيوب مريحة وحركة سهلة بين القاعات.','Relaxed stripes and wide trousers keep movement effortless.'],
  ['campus','warm','كارديجان خردلي وجينز أزرق','Mustard Knit & Denim','طاقة شابة','Sunny Quad','cream cotton hijab','soft mustard longline knit cardigan over white tee','loose modest straight-leg blue jeans','tan canvas sneakers','لون مشرق ومحبب يضيف بهجة للمحاضرات الصباحية.','Cheerful mustard knitwear brings warmth to study mornings.'],
  ['campus','light','سويتشيرت مريمي وتنورة بيج','Sage Sweatshirt & Skirt','راحة عصرية','Sage Campus','cream jersey hijab','oversized sage green modest cotton sweatshirt','flowing beige A-line maxi skirt','white clean sneakers','دمج مريح بين الطابع الرياضي الناعم والأناقة المحتشمة.','Cozy sweatshirt balanced with a graceful flowing maxi skirt.'],
  ['campus','deep','كحلي جامعي وجينز غامق','Varsity Navy & Cream','كلاسيك يومي','Library Navy','soft ivory jersey hijab','loose navy knitted sweater tunic','wide-leg dark indigo modest jeans','white minimalist sneakers','مظهر مرتب ومريح مثالي لأيام المكتبة والمشاريع.','Classic knit and indigo denim for long library sessions.'],
  ['campus','neutral','بيج رياضي وأبيض','Beige Hoodie Tunic & White','خطوة سريعة','Easy Sand','warm sand jersey hijab','longline beige modest cotton hoodie tunic','loose white straight cotton trousers','beige running sneakers','عملي تمامًا للأيام السريعة مع مظهر منظم وموحد.','Streamlined neutral layering for fast-paced mornings.'],
  ['campus','warm','تيراكوتا خفيف ودينيم أزرق','Rust Tunic & Vintage Denim','ألوان الخريف','Autumn Campus','soft cream cotton hijab','muted rust long flannel modest tunic shirt','relaxed modest light-blue denim trousers','brown lace-up sneakers','قطن خفيف دافئ يليق بالأجواء المعتدلة والباردة قليلًا.','Soft rust flannel feels cozy for breezy autumn walks.'],
  ['campus','light','وردي بودرة وجينز أبيض','Blush Cardigan & Ivory','لطافة جامعية','Blush Study','blush cotton jersey hijab','light pink long knit cardigan over white tunic','loose cream straight-leg trousers','white canvas flats','إطلالة لطيفة ومرتبة بلمسة وردية هادئة.','Soft pastel knit keeps casual days bright and neat.'],
  ['campus','deep','زيتوني كاجوال وبنطال أسود','Olive Overshirt & Black','عملية عصرية','Olive Utility','dark taupe jersey hijab','olive green oversized modest cotton overshirt over white top','loose black wide-leg twill pants','black canvas sneakers','مثالي لأيام المعامل والمشاريع بفضل خفته ومتانته.','Durable, breathable layers made for full lecture schedules.'],
  ['campus','neutral','رمادي دافئ وتنورة جينز','Heather Grey & Denim Skirt','أناقة عملية','Denim Calm','light grey jersey hijab','soft heather-grey long modest knit tunic','long blue denim A-line maxi skirt','white clean sneakers','التنورة الجينز الطويلة سهلة الحركة ومناسبة لكل الفصول.','A long denim skirt pairs seamlessly with soft knits.'],
  ['campus','light','قميص أزرق باهت وتنورة كريمي','Blue Oxford & Cream Skirt','ترتيب هادئ','Oxford Breeze','white cotton hijab','oversized sky-blue Oxford long modest shirt','cream cotton ankle-length skirt','nude flat sneakers','مظهر جامعي كلاسيكي يعطي انطباعًا منظمًا وهادئًا.','Classic Oxford cotton offers crisp comfort all morning.'],
  ['campus','warm','أحمر طوبي خفيف وبيج','Soft Brick Knit & Beige','حيوية هادئة','Brick Study','warm ivory jersey hijab','soft brick-red long knit sweater over white hem layer','beige loose wide-leg trousers','tan canvas sneakers','لون غني ولطيف يليق بأغلب درجات البشرة.','Grounded brick red adds cozy energy to cool days.'],
  ['campus','neutral','قميص كتان أبيض وكاكي','White Linen & Khaki','صيف مريح','Linen Day','soft sand cotton hijab','relaxed white linen long modest button shirt','loose khaki cotton palazzo pants','tan flat sandals','خامات طبيعية تتنفس وتناسب الأيام الدافئة جدًا.','Breathable natural linen made for warm sunny schedules.'],
  ['campus','light','لافندر كاجوال وجينز فاتح','Lavender Tee Tunic & Denim','نسيم ربيعي','Lilac Walk','soft grey jersey hijab','loose lavender modest long cotton tunic','wide-leg light blue modest jeans','white sneakers','ألوان مبهجة وخفيفة لحضور مريح وحيوي.','Fresh lilac brightens relaxed denim effortlessly.'],
  ['campus','deep','أخضر غامق وقميص أبيض','Hunter Knit Vest & White','ستايل مكتبي لطيف','Scholar Green','ivory cotton hijab','deep green long modest knit vest over white cotton shirt','straight beige cotton trousers','brown flat loafers','تنسيق الطبقات يعطي طابعًا جامعيًا أنيقًا ومميزًا.','Smart vest layering evokes classic scholarly charm.'],
  ['campus','warm','جملي كاجوال وأسود','Camel Overshirt & Black','ثقة بسيطة','Camel Street','warm beige jersey hijab','soft camel long cotton overshirt over ivory tee','loose black wide-leg trousers','cream sneakers','ثلاثة ألوان أساسية تجعل التنسيق سهلًا وسريعًا كل يوم.','Three reliable tones for effortless grab-and-go mornings.'],

  // CASUAL (16)
  ['casual','light','فستان كتان سماوي وحقيبة قش','Sky Linen Maxi Dress','نسيم الشاطئ','Coastal Blue','crisp white chiffon hijab','flowy sky-blue modest linen maxi dress','subtle white waist drawstring','tan flat leather sandals','فستان واسع يتنفس مع الهواء ويمنح خفة مثالية للويك إند.','Flowing sky linen made for breezy sunny weekends.'],
  ['casual','neutral','طقم كتان رملي مريح','Sand Linen Lounge Set','سكينة الصيف','Desert Linen','warm cream modal hijab','relaxed sand linen long tunic top','matching sand wide-leg linen pants','cream flat slide sandals','الراحة القصوى بأناقة مرتبة تناسب الخروجات الهادئة.','Relaxed matching linen feels calm, cool, and cohesive.'],
  ['casual','warm','فستان أصفر زبدي وكريمي','Butter Yellow Maxi & Cream','شمس لطيفة','Butter Glow','ivory chiffon hijab','soft butter-yellow modest tiered maxi dress','white lightweight cotton underskirt','nude flat sandals','درجة الأصفر الهادئة تنثر إشراقًا دافئًا بدون صخب.','Soft butter yellow feels cheerful and sun-washed.'],
  ['casual','light','بلوزة مطرزة ناعمة وأبيض','Embroidered Tunic & White','رقة ريفية','Garden Stitch','off-white cotton hijab','cream modest tunic with delicate pastel floral embroidery','wide-leg soft white linen trousers','beige flat loafers','تفاصيل التطريز تضيف شخصية جميلة على إطلالة بسيطة.','Delicate embroidery elevates crisp white essentials.'],
  ['casual','deep','فستان جينز كحلي وحزام خفيف','Indigo Denim Maxi Dress','كلاسيك كاجوال','Indigo Ease','warm sand cotton hijab','loose modest indigo denim maxi dress','simple soft braided waist tie','white minimalist sneakers','مناسب للقهوة والمشاوير العائلية في كل الأوقات.','Easy indigo denim ready for coffee dates and family time.'],
  ['casual','neutral','كارديجان شوفان وأبيض','Oatmeal Knit & White','هدوء القهوة','Oatmeal Cozy','ivory modal hijab','soft oatmeal long open cardigan over white top','loose cream wide-leg knit trousers','taupe suede flat mules','طقم مريح ناعم مثالي لجلسات القراءة والهدوء.','Soft oatmeal layers crafted for slow cozy afternoons.'],
  ['casual','warm','تونيك مشمشي وبيج','Apricot Tunic & Beige','دفء النهار','Apricot Breeze','cream chiffon hijab','flowy apricot modest tunic blouse','beige wide-leg linen trousers','tan flat leather sandals','المشمشي لون رقيق يمنح مظهرًا مشرقًا ومبهجًا.','Warm apricot pairs softly with neutral linen.'],
  ['casual','light','أبيض ونعناع بارد','Mint Green & Crisp White','انتعاش النعناع','Fresh Mint','white modal hijab','cool mint green loose cotton maxi blouse','white flowing ankle-length pleated skirt','cream flat ballet shoes','مثالي للطقس المشمس بفضل برودة اللون ونقائه.','Crisp mint keeps warm days feeling fresh and light.'],
  ['casual','deep','توت داكن ورمادي','Plum Tunic & Soft Grey','مساء خفيف','Twilight Plum','light grey chiffon hijab','deep plum relaxed modest tunic top','soft grey wide-leg linen pants','silver-grey flat loafers','إطلالة لطيفة تجمع بين العمق والبساطة اليومية.','Deep plum softens into casual ease with pale grey.'],
  ['casual','neutral','كريمي وموكا فاتح','Cream & Light Mocha','توازن ناعم','Mocha Mist','light mocha chiffon hijab','relaxed cream long cotton blouse','soft mocha flowing wide-leg trousers','nude flat leather loafers','تناغم ترابي لطيف يريح العين ويناسب كل مكان.','Effortless cream and mocha suit almost any casual plan.'],
  ['casual','warm','تونيك مرجاني وجينز فاتح','Coral Tunic & Light Denim','بهجة يومية','Sunny Coral','warm ivory cotton hijab','soft coral modest cotton peplum tunic','wide-leg light blue modest jeans','white canvas sneakers','اختيار مرح ومشرق للنزهات والحدائق.','Joyful coral brightens classic denim for park walks.'],
  ['casual','light','فستان أزرق مزهر هادئ','Floral Sky Maxi Dress','حديقة الصيف','Meadow Dress','white chiffon hijab','modest long-sleeve light blue small floral maxi dress','airy matching ruffled hem','cream flat sandals','نقشة زهور دقيقة غير مزدحمة تحافظ على هدوء الإطلالة.','Dainty florals on sky blue keep styling light and sweet.'],
  ['casual','deep','كحلي وأخضر زيتوني','Navy Tunic & Olive Pants','تباين أنيق','Earth Navy','warm cream modal hijab','relaxed navy cotton long tunic','loose olive green wide-leg trousers','tan leather loafers','جمع متزن بين لونين عميقين مع طرحة فاتحة تضيء الوجه.','Two deep classics brightened gently with a cream hijab.'],
  ['casual','neutral','طقم قطني رمادي لؤلؤي','Pearl Grey Cozy Set','يوم هادئ','Mist Lounge','white jersey hijab','relaxed pearl grey long modest tunic','matching wide-leg pearl grey cotton pants','white clean sneakers','مرونة عالية ومظهر مرتب تمامًا للتنقل اليومي.','Soft tonal grey keeps relaxed errands looking refined.'],
  ['casual','warm','خردلي مطفأ وبني فاتح','Ochre Tunic & Warm Tan','لمسة ريفية','Ochre Field','cream cotton hijab','muted ochre loose modest cotton blouse','light brown flowing maxi skirt','tan flat sandals','ألوان طبيعية دافئة تناسب التصوير والخروجات النهارية.','Earthy ochre brings sunlit charm to casual strolls.'],
  ['casual','light','فستان بيج مزهر ناعم','Soft Beige Floral Dress','صباح هادئ','Linen Blossom','beige chiffon hijab','modest ivory-beige maxi dress with subtle botanical print','loose puffed wrist cuffs','nude flat ballet shoes','فستان خفيف يحقق التوازن بين الرقة والاحتشام التام.','Gentle botanical prints offer timeless weekend grace.'],

  // EVENING (15)
  ['evening','deep','فستان سهرة كحلي مطرز','Midnight Navy Embroidered Gown','ليلة مرصّعة','Starlit Navy','navy matte silk hijab','modest midnight navy flowing maxi evening gown with delicate silver sleeve trim','floor-length pleated navy satin drape','silver flat evening mules','فخامة كلاسيكية راقية تناسب السهرات وحفلات العشاء.','Refined midnight satin with restrained shimmer for evenings.'],
  ['evening','light','عباية عاجية مطرزة بالذهبي','Ivory & Gold Trim Abaya','نور القمر','Moonlit Ivory','ivory silk-matte hijab','flowing ivory modest evening abaya with delicate champagne gold piping','matching cream satin inner maxi dress','gold flat evening loafers','طلة احتفالية ناعمة ومضيئة للسهرات العائلية والأعياد.','Luminous ivory and soft gold for festive gatherings.'],
  ['evening','deep','زمردي ملكي وحقيبة ذهبية','Emerald Satin Evening Gown','أناقة الزمرد','Royal Emerald','deep emerald silk-matte hijab','modest emerald green flowing satin maxi gown','delicate matching waist sash','gold flat pointed evening shoes','لون الزمرد يمنح حضورًا ملوكيًا دافئًا بدون مبالغة.','Lustrous emerald delivers regal poise with modest drape.'],
  ['evening','light','وردي شمبانيا انسيابي','Champagne Rose Evening Dress','لمسة الحرير','Rose Champagne','champagne rose silk hijab','modest dusty champagne-pink pleated maxi evening dress','delicate tonal flowing sleeves','nude satin flat shoes','نعومة الحرير الوردي تضفي إشراقة حالمة على المناسبات.','Soft rose champagne glows gently under warm evening light.'],
  ['evening','deep','نبيتي مخملي فاخر','Velvet Burgundy Gown','خمري الليل','Velvet Berry','burgundy silk-matte hijab','modest deep burgundy flowing evening gown','soft tonal satin cuff detailing','black flat pointed evening mules','مثالي لسهرات الشتاء والخريف بإحساس دافئ وفخم.','Rich berry drape designed for poised autumn evenings.'],
  ['evening','neutral','فضي ضبابي وطرحة عاجية','Mist Silver Pleated Gown','بريق هادئ','Silver Dew','soft pearl silver silk hijab','modest pale silver-grey pleated chiffon maxi gown','subtle beaded neckline trim','silver flat ballet shoes','لمعة هادئة ومصقولة تليق بحفلات الخطوبة والعشاء.','Understated silver pleats offer serene formal radiance.'],
  ['evening','deep','أسود ملكي ولمسة ذهبية','Noir Gold-Trimmed Abaya','فخامة الليل','Gilded Noir','black silk-matte hijab','flowing black modest evening abaya with understated gold border cuffs','matching black matte satin inner dress','gold flat pointed evening shoes','أيقونة أناقة السهرة التي تجمع البساطة والفخامة.','Minimalist black elevated with quiet gold detailing.'],
  ['evening','warm','برونزي دافئ وكريمي','Warm Bronze Satin Dress','توهج الغروب','Bronze Glow','warm champagne chiffon hijab','modest muted bronze flowing satin maxi dress','gentle wide bell cuffs','tan metallic flat sandals','درجة دافئة راقية تبرز الإطلالة تحت الإضاءة المسائية.','Muted bronze reflects evening lighting with quiet grace.'],
  ['evening','light','أزرق سماوي ساتان','Serene Ice-Blue Gown','سماء المساء','Ice Satin','pearl white silk hijab','modest pale ice-blue flowing satin maxi evening dress','subtle pleated bodice drape','silver flat evening shoes','رقة سماوية هادئة مثالية لحفلات النهار والمساء المبكر.','Delicate ice blue suits daytime receptions effortlessly.'],
  ['evening','deep','بنفسجي باذنجاني فاخر','Deep Aubergine Gown','ملكية المساء','Royal Plum','soft mauve silk hijab','modest deep aubergine flowing chiffon evening dress','long layered matching drape sleeves','nude flat pointed mules','درجة عميقة غير تقليدية تعكس ذوقًا فنيًا هادئًا.','Deep aubergine offers timeless, distinctive evening charm.'],
  ['evening','neutral','رمادي دافئ ساتان وتطريز','Warm Taupe Satin Gown','هدوء لؤلؤي','Pearl Taupe','taupe silk-matte hijab','modest warm taupe flowing satin maxi evening gown','minimal tonal pearl cuff accents','nude flat evening loafers','فخامة صامتة وألوان راقية تمنح راحة وثقة عالية.','Quiet-luxury taupe tones for effortless evening elegance.'],
  ['evening','light','أخضر فستقي حالم','Pistachio Silk Evening Dress','ربيع المساء','Pistachio Silk','cream silk chiffon hijab','modest soft pistachio green flowing maxi evening dress','gentle draped sash belt','gold flat ballet shoes','لون منعش ناعم يبرز إشراقة الإطلالة في حفلات الصيف.','Fresh pistachio silk shines brightly at spring celebrations.'],
  ['evening','warm','ذهبي مطفأ وعاجي','Muted Champagne Gold Gown','ذهب هادئ','Soft Gold','ivory silk-matte hijab','modest pale champagne-gold flowing pleated maxi dress','clean minimalist wrist cuffs','nude flat evening mules','تألق ناعم غير لامع يليق بأجمل المناسبات الخاصة.','Subtle champagne pleating feels festive yet composed.'],
  ['evening','deep','بترولي مخملي مسائي','Peacock Teal Evening Abaya','بريق البحر','Evening Lagoon','deep teal silk hijab','modest flowing deep teal evening abaya over satin inner gown','delicate tonal braided sleeve trim','silver flat pointed shoes','انسيابية جميلة تعطي حضورًا هادئًا ولافتًا.','Deep lagoon teal glows gracefully in soft lighting.'],
  ['evening','light','خوخي وردي لؤلؤي','Pearl Peach Evening Dress','فجر الحرير','Peach Silk','ivory silk chiffon hijab','modest pastel peach flowing layered evening maxi dress','soft tonal satin ribbon waist','cream flat evening shoes','نعومة ساحرة مثالية للأعياد والاجتماعات الاحتفالية.','Airy peach silk tailored for joyful evening gatherings.'],

  // AUTUMN / WINTER (15)
  ['autumn','warm','معطف جملي وكريمي صوف','Camel Wool Coat & Cream','كلاسيك الشتاء','Winter Camel','warm cream wool-blend hijab','long tailored camel wool trench coat over cream turtleneck tunic','wide-leg ivory wool trousers','brown flat leather ankle boots','أيقونة الشتاء الأنيقة التي تجمع الدفء بالبساطة.','The quintessential winter coat layered over luminous ivory.'],
  ['autumn','neutral','معطف رمادي فحمي ووشاح بيج','Charcoal Coat & Beige Knit','دفء المدينة','Urban Wool','soft beige knit hijab','long charcoal wool modest coat over cream ribbed sweater','loose black tailored winter trousers','black flat chelsea boots','طبقات عملية دافئة تناسب الرياح وأيام العمل الباردة.','Structured charcoal wool built for crisp winter commutes.'],
  ['autumn','deep','معطف بني شوكولاتة وعاجي','Chocolate Coat & Ivory','كاكاو الشتاء','Cocoa Winter','ivory cashmere-feel hijab','long espresso brown wool coat over beige knit tunic','cream wide-leg corduroy trousers','dark brown flat ankle boots','دفء بصري غني يليق بأمسيات الخريف والشتاء.','Rich chocolate wool balanced with soft corduroy neutrals.'],
  ['autumn','warm','ترنش كوت بيج وسكني','Beige Trench & Espresso','أمطار الخريف','Autumn Trench','warm taupe modal hijab','classic long beige modest trench coat over brown ribbed knit','wide-leg cream winter trousers','tan flat ankle boots','خيار مثالي لأيام الخريف المتقلبة والأمطار الخفيفة.','Timeless trench tailoring suited for breezy autumn days.'],
  ['autumn','deep','معطف زيتوني طويل وأسود','Olive Long Coat & Black','غابة الخريف','Olive Winter','soft sand knit hijab','long olive green wool modest coat over white turtleneck','loose black wide-leg winter pants','black flat leather boots','طول محتشم ودافئ يحافظ على أناقة الحركة بالشتاء.','Earthy olive wool over monochrome layers feels polished.'],
  ['autumn','neutral','كنزة صوف شوفان وتنورة بني','Oatmeal Sweater & Brown Skirt','دفء القهوة','Latte Knit','cream cotton-wool hijab','chunky oatmeal long modest knit sweater','ankle-length soft brown wool pleated skirt','tan flat ankle boots','خامات شتوية ناعمة تمنح مظهرًا دافئًا ومريحًا.','Cozy knitwear meets graceful wool pleats for chilly days.'],
  ['autumn','deep','معطف نبيتي طويل وكريمي','Burgundy Wool Coat & Cream','خريف دافئ','Berry Coat','warm beige wool hijab','long burgundy tailored modest coat over ivory sweater','cream straight wide-leg winter trousers','brown flat chelsea boots','إضافة لونية غنية تكسر رتابة معاطف الشتاء الداكنة.','Deep berry outerwear brightens winter neutral staples.'],
  ['autumn','warm','معطف كاروهات بني وبيج','Plaid Wool Coat & Beige','سحر الخريف','Heritage Plaid','soft cream modal hijab','long brown-and-beige subtle plaid wool coat over cream tunic','beige wide-leg winter trousers','cognac flat ankle boots','نقشة الكاروهات الهادئة تمنح طابعًا كلاسيكيًا محببًا.','Subtle heritage plaid adds cozy seasonal character.'],
  ['autumn','light','معطف كريمي طويل ورمادي','Winter Cream Coat & Grey','ثلج دافئ','Snow Cream','light grey wool-blend hijab','long ivory-cream belted wool coat over soft grey knit','wide-leg dove-grey winter trousers','taupe flat ankle boots','إطلالة شتوية مضيئة تبرز جمال الألوان الفاتحة في البرد.','Luminous winter white brings serenity to overcast days.'],
  ['autumn','deep','معطف كحلي طويل وبني','Navy Wool Coat & Camel','رصانة الشتاء','Navy Camel','warm camel knit hijab','long navy blue tailored wool coat over ivory sweater','wide-leg camel corduroy trousers','dark brown flat boots','دمج الكحلي بالجملي يمنح فخامة كلاسيكية متوازنة.','Navy and camel pair harmoniously through every cold spell.'],
  ['autumn','warm','بلوفر تيراكوتا وتنورة كوردروي','Rust Knit & Corduroy Skirt','أوراق الخريف','Autumn Rust','beige modal hijab','long loose rust-terracotta modest wool sweater','cream wide-leg corduroy maxi skirt','tan flat leather loafers','ملمس الكوردروي مع الصوف يعطي عمقًا دافئًا ومحببًا.','Rich autumn textures layer warmly without added bulk.'],
  ['autumn','neutral','معطف تاوب وقميص أبيض','Taupe Coat & Crisp White','ببساطة راقية','Taupe Chill','off-white chiffon-wool hijab','long warm taupe belted modest coat over white tunic','loose grey tailored winter pants','taupe flat leather boots','درجة التاوب الوسطية تليق بجميع الإكسسوارات والشتاء.','Versatile taupe anchors both warm and cool winter layers.'],
  ['autumn','deep','جاكيت جلد مطفي بني وتنورة','Chocolate Coat & Plaid Skirt','طابع دافئ','Cocoa Plaid','soft sand modal hijab','long modest dark-brown wool-tweed jacket over cream top','brown-taupe subtle plaid A-line maxi skirt','dark brown flat ankle boots','مزيج متزن ومحتشم يعطي طابعًا عصريًا دافئًا للخريف.','Tweed warmth and subtle pleats for crisp autumn outings.'],
  ['autumn','light','معطف أزرق جليدي وكريمي','Dusty Blue Coat & Cream','نسيم الشتاء','Frost Blue','pearl white knit hijab','long muted dusty-blue modest wool coat over white sweater','cream wide-leg winter trousers','light grey flat ankle boots','الأزرق الشتوي الهادئ يمنح تميزًا ناعمًا في الأيام الباردة.','Soft dusty blue refreshes classic cold-weather styling.'],
  ['autumn','warm','كارديجان قرفة طويل وكريمي','Cinnamon Maxi Knit & Cream','دفء القرفة','Cinnamon Cozy','ivory cotton-wool hijab','long cinnamon-brown belted modest knit cardigan over cream tunic','wide-leg cream cotton-wool trousers','tan suede flat ankle boots','مثالي لأمسيات الخريف الهادئة وجلسات الشاي الدافئ.','Cozy cinnamon knits made for quiet tea-filled evenings.']
];

const COLOR_AR = {
  ivory: 'عاجي', cream: 'كريمي', beige: 'بيج', blush: 'وردي بودرة', olive: 'زيتوني',
  navy: 'كحلي', black: 'أسود', white: 'أبيض', grey: 'رمادي', camel: 'جملي',
  brown: 'بني', burgundy: 'نبيتي', sage: 'مريمي', teal: 'بترولي', coral: 'مرجاني',
  mustard: 'خردلي', lavender: 'لافندر', peach: 'خوخي', rust: 'تيراكوتا', plum: 'بنفسجي',
  emerald: 'زمردي', silver: 'فضي', gold: 'ذهبي', denim: 'جينز', taupe: 'تاوب'
};

const toHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

async function extractSwatches(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const w = info.width, h = info.height, ch = info.channels;
  const bands = [
    { part: 'hijab', ar: 'الحجاب', en: 'Hijab', y0: 0.08, y1: 0.22 },
    { part: 'top', ar: 'العلوي', en: 'Top', y0: 0.28, y1: 0.50 },
    { part: 'bottom', ar: 'السفلي', en: 'Bottom', y0: 0.55, y1: 0.78 },
    { part: 'shoes', ar: 'الحذاء', en: 'Shoes', y0: 0.84, y1: 0.96 }
  ];
  return bands.map(b => {
    const xStart = Math.round(w * 0.32), xEnd = Math.round(w * 0.68);
    const yStart = Math.round(h * b.y0), yEnd = Math.round(h * b.y1);
    let r = 0, g = 0, bl = 0, n = 0;
    for (let y = yStart; y < yEnd; y += 2) {
      for (let x = xStart; x < xEnd; x += 2) {
        const i = (y * w + x) * ch;
        if (data[i + 3] < 200) continue;
        r += data[i]; g += data[i + 1]; bl += data[i + 2]; n++;
      }
    }
    return { part: b.part, ar: b.ar, en: b.en, hex: n ? toHex(r / n, g / n, bl / n) : '#D99AA8' };
  });
}

function buildPrompt(spec, idx) {
  const [occ, , , enTitle, , , hijab, top, bottom, shoes] = spec;
  const seasonHint = occ === 'autumn' ? 'autumn-winter modest fashion' : occ === 'evening' ? 'refined modest eveningwear' : occ === 'work' ? 'polished modest officewear' : occ === 'campus' ? 'youthful casual modest wear' : 'effortless modest fashion';
  const backTone = idx % 2 === 0 ? 'soft warm cream seamless studio backdrop' : 'clean light beige architectural studio wall';
  return `Full-length head-to-toe editorial studio fashion lookbook photo of a graceful Muslim woman mannequin-style distant shot wearing ${hijab}, ${top}, ${bottom}, and ${shoes}, standing on studio floor with wide empty margin above head and below both shoes, facing forward, natural softbox lighting, ${seasonHint}, ${enTitle}, ${backTone}, crisp fabric drape, completely modest opaque loose clothing, photorealistic editorial photography, sharp natural proportions, zero text, zero watermark, zero logo, zero frame.`;
}

async function generateHfSpaceFlux(prompt) {
  const hdr = { 'Content-Type': 'application/json', ...(HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {}) };
  const callRes = await fetch('https://black-forest-labs-flux-1-schnell.hf.space/gradio_api/call/infer', {
    method: 'POST',
    headers: hdr,
    body: JSON.stringify({ data: [prompt, 0, true, 576, 800, 4] }),
    signal: AbortSignal.timeout(30000)
  });
  if (!callRes.ok) throw new Error(`HF Space call HTTP ${callRes.status}`);
  const { event_id } = await callRes.json();
  if (!event_id) throw new Error('HF Space missing event_id');
  const sseRes = await fetch(`https://black-forest-labs-flux-1-schnell.hf.space/gradio_api/call/infer/${event_id}`, {
    headers: HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {},
    signal: AbortSignal.timeout(90000)
  });
  if (!sseRes.ok) throw new Error(`HF Space SSE HTTP ${sseRes.status}`);
  const txt = await sseRes.text();
  if (/event:\s*error/.test(txt)) throw new Error(`HF Space error: ${txt.slice(0, 180)}`);
  const match = txt.match(/data:\s*(\[[\s\S]*?\])\s*(?:\r?\n|$)/);
  if (!match) throw new Error(`HF Space no data payload: ${txt.slice(0, 180)}`);
  const arr = JSON.parse(match[1]);
  const fileUrl = arr?.[0]?.url;
  if (!fileUrl) throw new Error('HF Space missing image URL');
  const imgRes = await fetch(fileUrl, {
    headers: HF_TOKEN ? { Authorization: `Bearer ${HF_TOKEN}` } : {},
    signal: AbortSignal.timeout(30000)
  });
  if (!imgRes.ok) throw new Error(`HF Space download HTTP ${imgRes.status}`);
  return Buffer.from(await imgRes.arrayBuffer());
}

async function generateOne(id, spec, idx, force = false) {
  const outPath = path.join(OUT_IMG_DIR, `${id}.webp`);
  if (!force && fs.existsSync(outPath) && fs.statSync(outPath).size > 3000) {
    return { id, cached: true, outPath };
  }
  const prompt = buildPrompt(spec, idx);
  let lastErr;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const rawBuf = await generateHfSpaceFlux(prompt);
      const provider = 'hf-space-flux-1-schnell';
      if (!rawBuf || rawBuf.length < 2000) throw new Error('Empty image buffer');
      await sharp(rawBuf)
        .rotate()
        .resize(600, 840, { fit: 'cover', position: 'top' })
        .webp({ quality: 76, effort: 4 })
        .toFile(outPath);
      return { id, cached: false, provider, outPath };
    } catch (e) {
      lastErr = e;
      await sleep(3000 * attempt);
    }
  }
  throw new Error(`Failed ${id}: ${lastErr?.message || lastErr}`);
}

async function buildContactSheets(looks) {
  const cw = 200, ch = 280, lh = 28, cols = 5, rows = 5;
  for (let g = 0; g < 4; g++) {
    const slice = looks.slice(g * 25, (g + 1) * 25);
    if (!slice.length) continue;
    const comps = [];
    for (let i = 0; i < slice.length; i++) {
      const lk = slice[i];
      const imgPath = path.join(ROOT, 'public', lk.photo);
      const buf = await sharp(imgPath).resize(cw, ch, { fit: 'cover' }).toBuffer();
      const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const svg = Buffer.from(
        `<svg width="${cw}" height="${lh}" xmlns="http://www.w3.org/2000/svg">` +
        `<rect width="${cw}" height="${lh}" fill="#FFF5F7"/>` +
        `<text x="6" y="18" font-family="Arial" font-size="11" font-weight="bold" fill="#432833">${esc(lk.id)} · ${esc(lk.occasion)} · ${esc(lk.en.slice(0, 18))}</text>` +
        `</svg>`
      );
      comps.push({ input: buf, left: x, top: y }, { input: svg, left: x, top: y + ch });
    }
    const start = String(g * 25 + 1).padStart(2, '0');
    const end = String(Math.min(100, (g + 1) * 25)).padStart(2, '0');
    const sheetPath = path.join(TMP, `hijab-${start}-${end}.png`);
    await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
      .composite(comps).png().toFile(sheetPath);
    console.log(`SHEET: ${sheetPath}`);
  }
}

async function main() {
  if (LOOK_SPECS.length !== 100) throw new Error(`Expected 100 specs, got ${LOOK_SPECS.length}`);
  if (SMOKE_ONLY) {
    const r = await generateOne('H001', LOOK_SPECS[0], 0, true);
    const sz = fs.statSync(r.outPath).size;
    console.log('SMOKE OK:', r.id, r.provider, sz, 'bytes');
    return;
  }

  const jobs = LOOK_SPECS.map((spec, idx) => ({
    id: `H${String(idx + 1).padStart(3, '0')}`,
    spec,
    idx,
    force: REGEN_IDS ? REGEN_IDS.has(`H${String(idx + 1).padStart(3, '0')}`) : false
  }));
  const targetJobs = REGEN_IDS ? jobs.filter(j => j.force) : (EXISTING_ONLY ? [] : jobs);
  const conc = 1;
  let done = 0, genCount = 0;

  for (let i = 0; i < targetJobs.length; i += conc) {
    const batch = targetJobs.slice(i, i + conc);
    const res = await Promise.all(batch.map(j => generateOne(j.id, j.spec, j.idx, j.force)));
    for (const r of res) { done++; if (!r.cached) genCount++; }
    if (done % 10 === 0 || done === targetJobs.length) {
      console.log(`Progress: ${done}/${targetJobs.length} (newly generated=${genCount})`);
    }
  }

  // Re-classify visually matching autumn/evening sets so all 6 tabs are richly populated
  const AUTUMN_OVERRIDE = new Set(['H032','H036','H041','H050','H054','H060']);
  const EVENING_OVERRIDE = new Set(['H010','H020','H028','H057']);

  // Build outfits-v100.json with sharp-extracted swatches + SHA-256
  const looks = [];
  const shas = new Set();
  for (let idx = 0; idx < LOOK_SPECS.length; idx++) {
    const id = `H${String(idx + 1).padStart(3, '0')}`;
    const [baseOcc, mood, ar, en, palAr, palEn, hijab, top, bottom, shoes, noteAr, noteEn] = LOOK_SPECS[idx];
    const rel = `images/outfits/${id}.webp`;
    const abs = path.join(ROOT, 'public', rel);
    if (!fs.existsSync(abs)) { if (EXISTING_ONLY) continue; throw new Error(`Missing ${abs}`); }
    const occasion = AUTUMN_OVERRIDE.has(id) ? 'autumn' : EVENING_OVERRIDE.has(id) ? 'evening' : baseOcc;
    const buf = fs.readFileSync(abs);
    const sha = crypto.createHash('sha256').update(buf).digest('hex');
    if (shas.has(sha)) throw new Error(`Duplicate image SHA on ${id}`);
    shas.add(sha);
    const swatches = await extractSwatches(buf);
    const season = occasion === 'autumn' ? 'autumn_winter' : occasion === 'evening' ? 'all_season' : 'spring_summer';
    looks.push({
      id,
      photo: rel,
      occasion,
      season,
      mood,
      ar,
      en,
      paletteName: { ar: palAr, en: palEn },
      colors: swatches.map(s => s.hex),
      swatches,
      garments: { hijab, top, bottom, shoes },
      stylistNote: { ar: noteAr, en: noteEn },
      source: 'bloomday-studio-v10',
      license: 'BloomDay Original Generated Asset',
      sha256: sha
    });
  }

  const out = {
    schema: 'bloomday.outfits.v10',
    generatedAt: new Date().toISOString(),
    total: looks.length,
    uniqueShas: shas.size,
    looks
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(out, null, 2) + '\n', 'utf8');
  await buildContactSheets(looks);
  console.log('DONE outfits-v100.json:', { total: looks.length, uniqueShas: shas.size });
}

main().catch(err => { console.error(err); process.exit(1); });
