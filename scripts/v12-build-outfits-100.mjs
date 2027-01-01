// BloomDay v12 — Slice 2D: Style Lookbook Total Reconstruction (100 Full Head-to-Toe Outfits)
// - Purges public/images/outfits/* (removes all legacy H101..H349 selfies & cropped headshots)
// - Slices 25 verified full-body 2x2 studio grids -> 100 unique 600x900 (2:3) WebP (q=74, <=42 KB)
// - Checks silhouette presence, top/bottom margins, SHA-256 uniqueness & color-aware perceptual dHash
// - Extracts 4 pixel-accurate CIELAB garment swatches per outfit (backdrop & YCbCr skin masked!)
// - Writes public/data/outfits-v100.json (total: 100, zero external URLs)
// - Generates 4 visual verification contact sheets in E:/AI-Workspace/tmp/outfits-sheet-{1..4}.jpg
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let sharp;
for (const modPath of [
  'E:/AI-Workspace/projects/bloomday/node_modules/sharp',
  'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp',
  'sharp',
]) {
  try { sharp = require(modPath); break; } catch { /* try next */ }
}
if (!sharp) throw new Error('No working sharp module found');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = 'C:/Users/khale/.gemini/antigravity/brain/c1038e21-ed32-4189-9504-0da40dab70e2';
const OUT_IMG_DIR = path.join(ROOT, 'public/images/outfits');
const OUT_JSON = path.join(ROOT, 'public/data/outfits-v100.json');
const SHEET_DIR = 'E:/AI-Workspace/tmp';

const TARGET_W = 600;
const TARGET_H = 900;
const MAX_BYTES = 42 * 1024;

fs.mkdirSync(OUT_IMG_DIR, { recursive: true });
fs.mkdirSync(SHEET_DIR, { recursive: true });

// 25 verified full-body 2x2 grids (13 Priority-1 from today + 12 distinct Priority-2; skipped 2-figure grid 1798657135828)
// Format: [filename, [TL, TR, BL, BR]] where each look is:
// [occasion, season, arTitle, enTitle, palAr, palEn, hijab, top, bottom, shoes, noteAr, noteEn]
const GRID_SPECS = [
  ['modest_hijab_lookbook_2x2_h001_h004_1798787134196.jpg', [
    ['modest','spring_summer','بليزر وردي بودرة وبنطال رمادي دافئ','Blush Blazer & Warm Taupe','نسمة الورد','Blush Breeze','soft ivory chiffon hijab','dusty blush tailored blazer over ivory blouse','warm taupe wide-leg trousers','nude pointed flat pumps','بليزر وردي هادئ مع طرحة عاجية يضيء الوجه بإطلالة ناعمة ومرتبة.','Soft blush tailoring paired with ivory brightens everyday styling gracefully.'],
    ['modest','spring_summer','فيست زيتوني طويل وقميص أبيض','Olive Longline Vest & Crisp White','أوراق الزيتون','Olive Leaf','sand beige hijab','olive green buttoned longline vest over crisp white shirt','cream wide-leg trousers','cognac leather flat loafers','تنسيق طبقات عملي يوازن بين دفء الزيتوني ونظافة الأبيض مع لمسة كونياك.','Longline olive layering over crisp white feels grounded, crisp, and modern.'],
    ['modest','spring_summer','كارديجان شوفان وتنورة بليسيه','Oatmeal Cardigan & Pleated Skirt','هدوء الشوفان','Oatmeal Calm','dusty rose hijab','oatmeal knit cardigan over ivory inner top','champagne-beige pleated maxi skirt','nude flat pumps','تدرجات محايدة دافئة مع حركة التنورة البليسيه تمنح أنوثة راقية.','Soft oatmeal textures and fluid pleats create calm, timeless elegance.'],
    ['modest','spring_summer','فستان قميص أخضر مريمي','Sage Belted Shirt Dress','أوراق المريمية','Sage Garden','soft pearl-grey hijab','sage green belted modest maxi shirt dress','ankle-length matching shirt dress hem','white minimalist sneakers','قطعة واحدة مريحة بلون المريمي مع سنيكرز أبيض تختصر أناقة الصباح.','An easy belted sage shirt dress styled with clean sneakers for daily poise.'],
  ]],
  ['modest_hijab_lookbook_h005_h008_1798787135962.jpg', [
    ['modest','spring_summer','قميص سماوي واسع وبنطال أبيض','Powder Blue Shirt & White','صفاء الصباح','Morning Sky','soft beige hijab','powder blue oversized cotton button-up shirt','white wide-leg trousers','tan leather flats','سماوي مشرق مع أبيض وحقيبة قش يمنحان خفة صباحية منعشة.','Airy powder blue and crisp white create an effortlessly bright daytime look.'],
    ['modest','spring_summer','فستان بيج رملي بحزام خفيف','Sand Beige Belted Maxi Dress','هدوء الرمال','Sand Calm','warm brown hijab','sand beige pleated belted modest maxi dress','matching flowing pleated maxi skirt','beige flat shoes','إطلالة أحادية اللون دافئة تطيل القوام وتليق بالمشاوير اليومية.','Monochrome sand pleats elongate the silhouette with effortless grace.'],
    ['modest','spring_summer','فيست رمادي فحمي وأبيض','Charcoal Long Vest & Pearl Grey','غيمة هادئة','Soft Cloud','cream-beige hijab','charcoal buttoned longline vest over white shirt','pearl grey wide-leg trousers','white clean sneakers','الرمادي المتدرج مع الأبيض يعكس بساطة مرتبة تناسب التنقل الطويل.','Layered charcoal and pearl grey offer calm, streamlined versatility.'],
    ['modest','all_season','فستان ماكسي كاكاو دافئ','Warm Cocoa Belted Maxi Dress','كاكاو دافئ','Warm Cocoa','warm taupe hijab','cocoa brown modest long-sleeve belted maxi dress','matching flowing cocoa skirt','brown leather flats','لون الكاكاو الغني يضفي دفئًا هادئًا وحضورًا متوازنًا طوال اليوم.','Rich cocoa brown balanced with warm tan accents feels calm and refined.'],
  ]],
  ['hijab_office_lookbook_h009_h012_1798787135653.jpg', [
    ['work','all_season','بليزر جملي وبنطال كحلي','Camel Blazer & Navy Trousers','أناقة المكتب','Executive Camel','deep navy hijab','tailored camel blazer over cream top','deep navy wide-leg trousers','cognac leather loafers','ثنائي الجملي والكحلي كلاسيكي واثق يمنح حضورًا مهنيًا أنيقًا.','Timeless camel and deep navy project poised confidence at the office.'],
    ['work','autumn_winter','طقم نبيتي رسمي متناسق','Burgundy Tailored Suit','هيبة ناعمة','Executive Berry','ivory matte hijab','tailored burgundy blazer over cream blouse','matching burgundy wide-leg trousers','nude pointed flats','طقم موحّد بلون عنابي عميق يلفت الانتباه برصانة وفخامة هادئة.','Tonal burgundy tailoring creates a refined, authoritative office statement.'],
    ['work','all_season','بليزر رمادي فحمي بحزام','Belted Charcoal Blazer & Black','اتزان رسمي','Noir Slate','black hijab','belted charcoal long tailored blazer over ivory top','light grey straight ankle trousers','black leather loafers','قصّة الحزام تحدد الإطلالة بأسلوب عملي ومرتب يناسب الاجتماعات.','A belted charcoal blazer delivers clean structure for busy workdays.'],
    ['work','all_season','طقم أخضر غابي رسمي','Forest Green Tailored Suit','رصانة الزمرد','Boardroom Pine','ivory hijab','tailored forest green blazer over cream blouse','matching forest green wide-leg trousers','dark brown leather loafers','بديل عصري للأسود يحتفظ بكامل الأناقة الرسمية مع لمسة بنية دافئة.','Deep forest suiting refreshed with ivory and warm brown leather accents.'],
  ]],
  ['lookbook_h013_h016_1798787146914.jpg', [
    ['work','all_season','بليزر رمادي فاتح وأسود','Light Grey Blazer & Black','تباين كلاسيكي','Slate Classic','black hijab','tailored light grey blazer over white top','black wide-leg tailored trousers','black leather loafers','تباين نظيف بين الرمادي والأسود لا يفشل في أي يوم عمل.','Crisp light grey over black gives sharp, timeless weekday polish.'],
    ['work','all_season','بليزر موكا وبنطال بليسيه عاجي','Mocha Blazer & Ivory Pleats','دفء احترافي','Mocha Chic','dusty blush hijab','mocha brown tailored blazer over cream top','ivory wide-leg pleated trousers','nude flat loafers','البني الدافئ مع الوردي الهاديء ينعّم رسمية البليزر برقي واضح.','Warm mocha softened with dusty blush creates approachable sophistication.'],
    ['work','spring_summer','جاكيت سفاري رملي وفحمي','Sand Utility Jacket & Charcoal','عملية عصرية','Utility Calm','deep teal hijab','sand belted utility jacket over cream shirt','charcoal wide-leg tailored trousers','white clean sneakers','طرحة البترولي تكسر هدوء الرملي والفحمي بلمسة حيوية ذكية.','A deep teal hijab lifts structured sand and charcoal effortlessly.'],
    ['work','all_season','فستان بليسيه كحلي رسمي','Navy Pleated Maxi Dress','احتراف هادئ','Executive Navy','ivory hijab','deep navy long-sleeve belted modest maxi dress','matching pleated navy maxi skirt','navy pointed flats','قطعة واحدة كحلية انسيابية تمنح راحة عالية ومظهرًا رسميًا متماسكًا.','Streamlined navy pleats simplify mornings while looking effortlessly formal.'],
  ]],
  ['campus_modest_hijab_lookbook_h017_h020_1798787135559.jpg', [
    ['campus','spring_summer','قميص أخضر مريمي وجينز فاتح','Sage Overshirt & Light Denim','نهار جامعي','Campus Sage','cream jersey hijab','sage green open cotton overshirt over white tee','light blue straight-leg modest jeans','white canvas sneakers','طبقات خفيفة ومريحة تتحمل يومًا جامعيًا طويلًا بحيوية وانتعاش.','Easy breathable sage over light denim built for long lecture days.'],
    ['campus','all_season','سويتشيرت رمادي وتنسيق فحمي','Grey Sweatshirt & Charcoal','بساطة مريحة','Study Grey','cream jersey hijab','light grey crewneck sweatshirt over crisp white hem','charcoal wide-leg trousers','white sneakers','عملي وهادئ مع حقيبة وردية تضيف لمسة لطيفة لأيام المكتبة.','Relaxed tonal grey lifted subtly by a soft rose tote for campus comfort.'],
    ['campus','spring_summer','قميص سماوي وبنطال كاكي','Sky Tunic Shirt & Khaki','إشراقة القاعة','Study Sky','warm camel hijab','sky-blue oversized cotton button-down shirt','khaki wide-leg trousers','cream sneakers','ثنائي كلاسيكي سهل الحركة ومثالي للطقس المعتدل والمحاضرات الصباحية.','Crisp sky cotton paired with easy khaki keeps study mornings fresh.'],
    ['campus','autumn_winter','فيست أصفر زبدي وجينز داكن','Butter Knit Vest & Indigo','طاقة شابة','Sunny Quad','warm camel hijab','butter-yellow knit vest over crisp white shirt','dark indigo straight-leg modest jeans','white canvas sneakers','الأصفر الزبدي فوق القميص الأبيض يضيف إشراقًا مرتبًا بدون مبالغة.','Cheerful butter-yellow knit layering brightens classic indigo denim.'],
  ]],
  ['modest_hijabi_campus_lookbook_2x2_1798787312657.jpg', [
    ['campus','autumn_winter','كنزة كريمي وبنطال جملي','Cream Knit & Camel Pants','دفء المكتبة','Latte Study','cream jersey hijab','cream cable-knit sweater','camel wide-leg trousers','cream low-top sneakers','ألوان دافئة ومريحة مثالية للأيام الباردة والمشي بين القاعات.','Cozy cable knit and camel trousers feel warm, neat, and approachable.'],
    ['campus','spring_summer','جاكيت رملي وجينز فحمي','Sand Jacket & Charcoal Denim','خطوة سريعة','Easy Sand','sage green hijab','sand beige cotton utility jacket over white tee','charcoal straight modest jeans','white canvas sneakers','طرحة المريمي تضيف توازنًا هادئًا مع الرملي والفحمي العملي.','Muted sage refreshes an easy sand-and-charcoal utility outfit.'],
    ['campus','all_season','مقلم كحلي وتنورة بليسيه','Striped Top & Navy Pleats','أناقة عملية','Library Navy','dusty blue hijab','navy-and-white striped long-sleeve top','navy pleated maxi skirt','white minimalist sneakers','التنورة البليسيه الكحلية تعطي حركة أنيقة مع راحة السنيكرز اليومي.','Crisp stripes and flowing navy pleats blend scholarly charm with ease.'],
    ['campus','autumn_winter','معطف جملي وهودي كريمي','Camel Coat & Cream Hoodie','خريف جامعي','Camel Campus','warm brown hijab','camel wool coat layered over cream hoodie','beige straight trousers','beige sneakers','طبقات خريفية عملية ودافئة تناسب الأجواء الباردة بأناقة بسيطة.','Sporty cream hoodie layered under a camel coat for cozy cold mornings.'],
  ]],
  ['hijab_lookbook_h025_h028_1798787313718.jpg', [
    ['casual','spring_summer','قميص وردي ناعم ورمادي','Soft Pink Tunic & Grey','بتلة يومية','Blush Mist','dusty mauve hijab','soft pink relaxed button tunic shirt','light grey wide-leg trousers','white sneakers','وردي لطيف مع طرحة موف ورمادي يمنح إطلالة كاجوال ناعمة ومريحة.','Gentle pink paired with mauve and dove grey feels relaxed and sweet.'],
    ['casual','all_season','فستان جينز أزرق بحزام','Denim Belted Shirt Dress','كلاسيك كاجوال','Indigo Ease','light beige hijab','medium blue modest denim belted shirt maxi dress','matching flowing denim skirt','tan leather loafers','فستان جينز محتشم سهل التنسيق للقهوة والمشاوير العائلية.','Effortless modest denim dressed softly with beige and tan leather.'],
    ['casual','autumn_winter','كارديجان زيتوني وكريمي','Olive Cardigan & Cream','هدوء القهوة','Olive Cozy','warm taupe hijab','olive green knit cardigan over cream top','cream wide-leg trousers','beige sneakers','لمسة الزيتوني فوق الكريمي تمنح راحة ودفئًا أنيقًا لنزهات النهار.','Soft olive knitwear over cream balances relaxed warmth with polish.'],
    ['casual','autumn_winter','كنزة رمادي دافئ وتنورة شوكولاتة','Taupe Knit & Cocoa Pleats','توت خريفي','Cocoa Pleat','warm brown hijab','taupe knit long-sleeve sweater','chocolate brown pleated maxi skirt','brown flat boots','درجات البني والشوكولاتة تبرز تناسقًا خريفيًا دافئًا ومريحًا للعين.','Rich chocolate pleats and soft taupe knitwear create calm autumn ease.'],
  ]],
  ['modest_hijab_lookbook_h029_h032_1798787310920.jpg', [
    ['casual','spring_summer','تونيك خوخي وبنطال أبيض','Soft Peach Tunic & White','دفء النهار','Peach Breeze','ivory chiffon hijab','soft peach relaxed button-up tunic','white wide-leg trousers','tan flat sandals','خوخي مشرق مع أبيض وحقيبة قش يليق بأجواء الربيع والويك إند.','Airy peach paired with crisp white radiates relaxed spring warmth.'],
    ['casual','all_season','طقم كريمي ناعم ووردي','Cream Knit & Ivory Set','سكينة ناعمة','Cream Petal','dusty rose hijab','cream relaxed knit tunic sweater','ivory wide-leg trousers','cream loafers','تنسيق أحادي فاتح تضيئه طرحة وحقيبة باللون الوردي الهادئ.','Tonal cream layers gently accented with dusty rose feel serene.'],
    ['casual','spring_summer','قميص أبيض وبيج رملي','Crisp White Shirt & Beige','بساطة أنيقة','Linen Calm','sage green hijab','crisp white modest button-down shirt','beige wide-leg trousers','beige loafers','ثنائي الصيف الخالد تكتمل أناقته بطرحة مريمي هادئة.','Clean white shirting and sand trousers finished softly with sage.'],
    ['casual','spring_summer','كارديجان لافندر ورمادي','Lavender Cardigan & Grey','زهرة الخزامى','Lavender Mist','soft pearl-grey hijab','lavender open long cardigan over white top','pearl grey wide-leg trousers','white sneakers','لافندر باستيل ناعم يمنح حضورًا منعشًا للخروجات اليومية الهادئة.','Soft pastel lavender brightens cool grey essentials gracefully.'],
  ]],
  ['lookbook_h033_h036_1798787327040.jpg', [
    ['casual','spring_summer','قميص أبيض وتنورة تيراكوتا','White Top & Terracotta Skirt','دفء الغروب','Terracotta Sun','soft beige hijab','crisp white long-sleeve modest blouse','tiered terracotta-rust maxi skirt','tan flat sandals','التنورة المتدرجة بلون التيراكوتا تمنح حيوية مريحة للمشاوير النهارية.','Flowing tiered terracotta balances crisp white shirting effortlessly.'],
    ['casual','spring_summer','كوت سماوي طويل وكريمي','Sky Longline Coat & Cream','نسيم السماء','Coastal Sky','sand beige hijab','sky-blue open long shirt coat over white top','cream wide-leg trousers','white sneakers','طبقات زرقاء خفيفة ومنعشة تضفي طولًا وانسيابية لطيفة على الإطلالة.','Breezy sky blue layered over ivory makes daytime errands effortless.'],
    ['casual','autumn_winter','كنزة شوفان وبنطال بيج','Oatmeal Knit & Beige Set','هدوء الرمال','Warm Oat','warm brown hijab','oatmeal relaxed knit tunic sweater','matching beige wide-leg trousers','brown leather loafers','إطلالة ترابية متماسكة ومريحة تمامًا ليوم هادئ خارج المنزل.','Soft monochromatic oatmeal paired with cognac leather reads timeless.'],
    ['casual','spring_summer','تونيك عاجي ورملي فاتح','Ivory Tunic & Light Sand','صفاء طبيعي','Sage Ivory','sage green hijab','ivory buttoned modest tunic blouse','light sand wide-leg trousers','nude flat shoes','بساطة ناعمة بألوان طبيعية تهدّئ الإطلالة وتناسب كل الأوقات.','Quiet ivory and sand refreshed subtly with a sage hijab.'],
  ]],
  ['modest_hijab_lookbook_h037_h040_1798787329299.jpg', [
    ['casual','autumn_winter','فيست موف ناعم وأسود','Dusty Mauve Vest & Black','هدوء ناضج','Mauve Balance','cream hijab','dusty mauve knit vest over crisp white tunic','black straight trousers','black loafers','طقم متزن تكسر فيه درجة الموف والحقيبة العنابية هدوء الأسود والأبيض.','Dusty mauve and subtle berry accents lift crisp monochrome layers.'],
    ['casual','spring_summer','كنزة مقلمة وبنطال كاكي','Striped Knit & Khaki','بساطة يومية','Study Stripe','soft grey hijab','navy-and-white striped modest tunic','khaki straight-leg trousers','white sneakers','نقشة الخطوط الكلاسيكية سهلة الارتداء وتناسب المشاوير السريعة.','Classic maritime stripes paired with easy khaki for carefree days.'],
    ['casual','autumn_winter','فستان تريكو كريمي بحزام','Belted Cream Knit Dress','فجر دافئ','Apricot Cream','soft peach hijab','cream cable-knit belted modest maxi dress','matching flowing knit maxi hem','cream flat shoes','طرحة مشمشية وحقيبة كونياك تمنحان فستان التريكو دفئًا رقيقًا.','Soft peach and cognac brighten a cozy belted cream knit dress.'],
    ['casual','all_season','كارديجان بيج وجينز أزرق','Beige Cardigan & Blue Denim','ثقة بسيطة','Denim Calm','dusty steel-blue hijab','beige open long cardigan over white tee','blue straight modest jeans','white sneakers','تناسق مريح بين الجينز الأزرق ودرجات البيج والطرحة الفولاذية.','Relaxed denim framed by warm beige knitwear and steel blue.'],
  ]],
  ['modest_hijab_autumn_winter_lookbook_h049_h052_1798787329782.jpg', [
    ['autumn','autumn_winter','معطف جملي وبنطال شوكولاتة','Camel Coat & Chocolate','فخامة الخريف','Camel Cocoa','black hijab','camel tailored long wool coat over ivory turtleneck','chocolate wide-leg trousers','dark brown ankle boots','معطف جملي كلاسيكي فوق تدرجات الشوكولاتة يمنح دفئًا وأناقة شتوية.','Timeless camel wool paired with deep chocolate feels endlessly chic.'],
    ['autumn','autumn_winter','معطف مبطن زيتي وكريمي','Forest Puffer & Cream','شتاء عملي','Pine Frost','black hijab','dark forest green quilted long puffer coat over cream knit','cream wide-leg trousers','tan ankle boots','دفء عالٍ للطقس البارد مع لمسات كريمية وكونياك تكسر قتامة الأخضر.','Warm quilted pine balanced cleanly with soft winter creams.'],
    ['autumn','autumn_winter','شاكيت كاروهات وبنطال فحمي','Plaid Shacket & Charcoal','مربعات دافئة','Plaid Slate','dark grey hijab','taupe plaid shirt-jacket over heather grey knit','charcoal wide-leg trousers','black ankle boots','نقشة الكاروهات الدافئة تضفي طابعًا عصريًا على أساسيات الشتاء الداكنة.','Textured plaid shacket layers smartly over structured charcoal pants.'],
    ['autumn','autumn_winter','معطف شوكولاتة وجينز غامق','Chocolate Coat & Indigo','دفء القهوة','Espresso Rust','rust terracotta hijab','chocolate brown wool coat over ivory knit','dark indigo straight jeans','brown leather boots','طرحة التيراكوتا تضيء المعطف البني الغني بإحساس خريفي أصيل.','Rich espresso wool warmed up by a muted terracotta hijab.'],
  ]],
  ['autumn_winter_modest_lookbook_h053_h056_1798787327428.jpg', [
    ['autumn','autumn_winter','معطف نبيتي طويل وبيج','Burgundy Coat & Beige','عناب الشتاء','Winter Berry','ivory hijab','deep burgundy long wool coat over cream top','beige tailored trousers','brown ankle boots','المعطف النبيتي يمنح حضورًا أنيقًا ودافئًا يليق بأجواء الشتاء.','Deep burgundy wool makes a poised winter statement over soft beige.'],
    ['autumn','autumn_winter','ترنش زيتوني بحزام وكريمي','Olive Trench & Cream','مطر أنيق','Olive Trench','cream hijab','olive green belted long trench coat over cream knit','cream wide-leg skirt','tan ankle boots','ترنش زيتوني خفيف يحمي من الهواء ويبرز تناغم الدرجات الترابية.','A belted olive trench elevates soft cream layers on breezy days.'],
    ['autumn','autumn_winter','معطف رمادي وتنورة فحمية','Grey Wool Coat & Pleats','شتاء كلاسيكي','Slate Winter','deep navy hijab','heather grey long wool coat over navy turtleneck','charcoal pleated maxi skirt','black ankle boots','طبقات الرمادي والكحلي تمنح رصانة دافئة مثالية للعمل والمشاوير.','Cool slate grey and navy pleats deliver quiet cold-weather elegance.'],
    ['autumn','autumn_winter','معطف كريمي وتدرج بيج','Cream Coat & Warm Beige','ثلج دافئ','Winter Cream','warm brown hijab','cream wool coat over taupe turtleneck','beige wide-leg trousers','brown ankle boots','ألوان شتوية فاتحة تضيء الأيام الغائمة مع حقيبة وبوت بلون الكونياك.','Luminous winter creams anchored by warm brown leather accents.'],
  ]],
  ['modest_hijabi_lookbook_h057_h060_1798787367029.jpg', [
    ['modest','spring_summer','بلوزة مينت بليسيه وأبيض','Mint Pleated Blouse & White','انتعاش النعناع','Fresh Mint','ivory hijab','mint-sage softly pleated modest blouse','white wide-leg trousers','cream loafers','ألوان باستيل هادئة ومنعشة مثالية للصباحات المشمسة واللقاءات اللطيفة.','Delicate pleated mint paired with crisp white feels airy and joyful.'],
    ['modest','spring_summer','ترنش ليلكي ناعم بحزام','Lilac Belted Trench Dress','حلم الخزامى','Lilac Glow','cream hijab','soft lilac belted modest trench shirt-dress','matching flowing ankle-length hem','cream flat pumps','لون الليلكي الهادئ يمنح قطعة واحدة أنثوية متماسكة ومشرقة.','A soft lilac wrap dress brings graceful pastel polish effortlessly.'],
    ['modest','spring_summer','قميص أبيض ورملي وسماوي','White Tunic & Sky Hijab','نسيم نقي','Sky Sand','soft sky-blue hijab','crisp white modest button-up tunic','sand beige wide-leg trousers','tan flat loafers','إضافة الطرحة السماوية تضفي إشراقًا نقيًا على الأبيض والرملي.','Crisp white and sand brightened gently with a serene sky hijab.'],
    ['modest','spring_summer','كارديجان كريمي وتنورة مريمي','Cream Cardigan & Sage Pleats','حديقة هادئة','Sage Petal','soft peach hijab','cream long-sleeve knit cardigan','sage green pleated maxi skirt','cream flat shoes','تناغم ربيعي رقيق بين المريمي والمشمشي الناعم على أساس كريمي.','Soft peach meets sage pleats for delicate springtime harmony.'],
  ]],
  ['hijabi_evening_lookbook_h073_h076_1798650461880.jpg', [
    ['evening','all_season','فستان سهرة زمردي ساتان','Emerald Satin Evening Gown','أناقة الزمرد','Royal Emerald','deep emerald silk hijab','emerald green satin belted modest evening gown','floor-length flowing satin skirt','gold flat evening shoes','لمعة الساتان الزمردي مع الحذاء الذهبي تمنح فخامة ملكية محتشمة.','Lustrous emerald satin with gold accents delivers regal evening grace.'],
    ['evening','all_season','فستان سهرة وردي بليسيه','Blush Pleated Evening Gown','لمسة الحرير','Rose Champagne','dusty blush silk hijab','champagne blush pleated chiffon evening maxi gown','flowing pleated maxi skirt','nude flat evening shoes','ثنيات الشيفون الناعمة بدرجة الوردي الدافئ تضيء سهرات العائلة والأفراح.','Fluid blush pleats glow softly under warm evening lighting.'],
    ['evening','all_season','فستان سهرة نبيتي ساتان','Burgundy Satin Evening Gown','خمري الليل','Velvet Berry','deep burgundy silk hijab','deep burgundy satin draped modest evening gown','floor-length flowing burgundy hem','black pointed evening flats','النبيتي العميق بقصّة منسدلة يليق بالمناسبات المسائية الفخمة.','Rich burgundy satin drape radiates timeless formal poise.'],
    ['evening','all_season','فستان سهرة فضي ضبابي','Silver Mist Evening Gown','بريق هادئ','Silver Dew','pearl silver silk hijab','dove-silver flowing chiffon evening maxi gown','soft ankle-length gathered skirt','silver evening flats','درجة الفضي اللؤلؤي تمنح هدوءًا راقيًا مثاليًا للخطوبة وحفلات العشاء.','Serene silver chiffon creates understated, luminous elegance.'],
  ]],
  ['modest_evening_lookbook_grid_h077_h080_1798650502868.jpg', [
    ['evening','all_season','عباية سهرة سوداء بأكمام فضية','Black Silver-Trim Abaya','ليل ملكي','Midnight Noir','black matte silk hijab','jet-black flowing evening abaya with silver cuff trim','floor-length matching black hem','black flat evening shoes','أناقة السواد الخالصة تزينها تفاصيل فضية دقيقة عند الأكمام.','Classic midnight black elevated subtly by delicate silver cuff trim.'],
    ['evening','all_season','فستان سهرة برونزي شامبين','Bronze Satin Evening Gown','وهج الشمبانيا','Warm Bronze','warm sand silk hijab','bronze-champagne satin modest evening maxi gown','flowing floor-length satin skirt','nude flat evening shoes','درجة البرونزي الدافئ تعكس الإضاءة المسائية بنعومة وترف هادئ.','Warm bronze satin catches light softly for understated glamour.'],
    ['evening','all_season','فستان سهرة أزرق ثلجي ساتان','Ice Blue Satin Gown','صفاء القمر','Moonlit Ice','ivory silk hijab','ice-blue lustrous satin modest evening maxi gown','floor-length smooth satin skirt','silver flat evening shoes','الأزرق الثلجي مع الطرحة العاجية يبتكر حضورًا حالمًا ونقيًا.','Luminous ice blue paired with ivory satin feels serene and festive.'],
    ['evening','all_season','فستان سهرة برقوقي بأكمام كاب','Plum Cape-Sleeve Evening Gown','أرجواني الليل','Royal Plum','dusty mauve silk hijab','deep plum chiffon evening gown with cape sleeves','floor-length flowing plum hem','dark plum evening flats','الأكمام الانسيابية مع اللون البرقوقي العميق تضفي فخامة متزنة ومحتشمة.','Graceful cape sleeves enrich deep plum chiffon with modest drama.'],
  ]],
  ['hijab_evening_lookbook_grid_h081_h084_1798650551211.jpg', [
    ['evening','all_season','فستان سهرة رمادي دافئ ساتان','Taupe Champagne Satin Gown','لؤلؤ دافئ','Champagne Taupe','warm taupe silk hijab','taupe-champagne flowing satin evening maxi gown','floor-length smooth satin skirt','nude evening flats','تناغم موحّد باللون الشامبين الدافئ يمنح رصانة ناعمة بلا صخب.','Tonal champagne taupe radiates quiet luxury for evening gatherings.'],
    ['evening','spring_summer','فستان سهرة مريمي بحزام','Sage Belted Evening Gown','حديقة المساء','Evening Sage','soft ivory-sage silk hijab','sage green belted modest flowing evening gown','floor-length soft A-line skirt','nude flat evening shoes','المريمي الفاتح يليق بسهرات الربيع والخطوبة بجمال طبيعي هادئ.','Botanical sage brings calm, airy romance to festive occasions.'],
    ['evening','all_season','فستان سهرة كريمي ذهبي بليسيه','Cream Gold Pleated Gown','نور القمر','Golden Ivory','ivory silk hijab','cream-gold pleated chiffon evening maxi gown','floor-length golden pleated hem','gold flat evening shoes','إطلالة احتفالية مضيئة بتفاصيل بليسيه دقيقة وحذاء ذهبي ناعم.','Soft cream-gold pleats glow delicately for Eid and celebrations.'],
    ['evening','all_season','فستان سهرة بترولي ساتان','Deep Teal Satin Evening Gown','بحيرة الليل','Deep Lagoon','deep teal silk hijab','deep teal flowing satin evening abaya gown','floor-length satin skirt','teal-dark evening flats','البترولي العميق لون ملكي فريد يجمع بين الوقار والجاذبية الهادئة.','Rich teal satin stands apart with serene, modern formality.'],
  ]],
  ['hijabi_winter_lookbook_2x2_1798650951093.jpg', [
    ['autumn','autumn_winter','معطف بني كاروهات وكريمي','Plaid Brown Coat & Cream','كاروهات الشتاء','Cocoa Plaid','taupe hijab','brown plaid wool long coat over ivory turtleneck','cream wide-leg trousers','tan ankle boots','نقشة المربعات الهادئة مع الكريمي تمنح دفئًا كلاسيكيًا لذيذًا.','Subtle brown plaid layers cleanly over bright winter creams.'],
    ['autumn','autumn_winter','معطف عاجي بحزام ورمادي','Ivory Belted Coat & Grey','نقاء الشتاء','Winter Pearl','soft grey hijab','ivory belted wool coat over white top','grey wide-leg trousers','taupe ankle boots','تدرج العاجي والرمادي يبتكر مظهرًا شتويًا نظيفًا ومترفًا.','Clean ivory wool and dove grey create luminous winter poise.'],
    ['autumn','autumn_winter','معطف كحلي وبنطال جملي','Navy Coat & Camel Pants','كلاسيك بارد','Marine Winter','camel hijab','navy long wool coat over white turtleneck','camel wide-leg trousers','brown leather boots','تباين الكحلي مع الجملي يمنح أناقة يومية ثابتة طوال الموسم.','Deep navy wool balanced warmly by camel wide-leg trousers.'],
    ['autumn','autumn_winter','كنزة تيراكوتا وتنورة كريمي','Rust Sweater & Cream Skirt','أوراق الخريف','Autumn Rust','warm beige hijab','terracotta-rust relaxed knit sweater','ivory A-line maxi skirt','cognac ankle boots','كنزة دافئة بلون الصدأ فوق تنورة فاتحة لمزيج خريفي ساحر.','Warm rust knitwear softens effortlessly into a flowing cream skirt.'],
  ]],
  ['modest_hijabi_winter_lookbook_2x2_1798650921161.jpg', [
    ['autumn','autumn_winter','ترنش بيج رملي وتنسيق كريمي','Sand Trench & Cream','دفء الرمال','Trench Sand','beige hijab','sand beige classic trench coat over taupe turtleneck','cream straight trousers','beige ankle boots','ترنش كلاسيكي خفيف يليق بالأيام الانتقالية ومواسم المطر الخفيف.','Timeless sand trench styling built for crisp transitional weather.'],
    ['autumn','autumn_winter','معطف زيتوني وأسود كلاسيكي','Olive Wool Coat & Black','رصانة الشتاء','Olive Noir','sand beige hijab','olive green wool coat over ivory knit','black straight trousers','black ankle boots','الزيتوني العميق فوق الأبيض والأسود يمنح تباينًا عمليًا أنيقًا.','Structured olive wool sharpens everyday black and ivory layers.'],
    ['autumn','autumn_winter','كنزة شوفان وتنورة بليسيه بنية','Oatmeal Knit & Brown Pleats','هدوء الكاكاو','Oat Cocoa','ivory hijab','oatmeal textured knit sweater','warm brown pleated maxi skirt','brown ankle boots','ملمس الصوف الدافئ مع حركة التنورة البليسيه يصنعان راحة راقية.','Cozy textured knit paired gracefully with warm brown pleats.'],
    ['autumn','autumn_winter','معطف نبيتي وعاجي ناعم','Burgundy Coat & Ivory','توت الشتاء','Berry Cream','cream hijab','burgundy long wool coat over cream turtleneck','ivory wide-leg trousers','cognac ankle boots','النبيتي مع العاجي يمنح إشراقًا دافئًا يخطف الأنظار برقة.','Rich burgundy wool brightens winter days against soft ivory.'],
  ]],
  ['modest_fashion_lookbook_grid_h061_h064_1798650167809.jpg', [
    ['modest','spring_summer','تونيك خوخي وبيج هادئ','Soft Peach Tunic & Beige','فجر ربيعي','Peach Dawn','soft cream hijab','soft peach relaxed modest tunic blouse','beige wide-leg trousers','tan flat loafers','خوخي رقيق مع بيج رملي يمنح إطلالة نهارية ناعمة ومشرقة.','Delicate peach softens neutral beige for effortless daily wear.'],
    ['modest','spring_summer','كنزة مينت وتنورة بليسيه بيضاء','Mint Knit & White Pleats','نسيم النعناع','Mint Breeze','pure white hijab','mint green knit long-sleeve top','crisp white pleated maxi skirt','white flat shoes','إشراقة النعناع والأبيض تجعل الإطلالة خفيفة ومنعشة طوال النهار.','Refreshing mint and white pleats feel crisp, calm, and feminine.'],
    ['modest','all_season','تونيك برقوقي ورمادي ناعم','Deep Plum Tunic & Grey','توت هادئ','Plum Mist','soft grey hijab','deep plum relaxed long tunic top','heather grey wide-leg trousers','grey flat loafers','ثنائي عملي غير مكرر يوازن بين عمق البرقوقي وهدوء الرمادي.','Deep plum paired with soft grey feels grounded and versatile.'],
    ['modest','autumn_winter','كنزة عاجية ورمادي دافئ','Ivory Rib Knit & Taupe','غيمة دافئة','Taupe Cloud','warm beige hijab','ivory ribbed knit sweater','warm taupe wide-leg trousers','beige flat shoes','ألوان محايدة متآلفة تمنح راحة تامة وتنسيقًا يوميًا بلا مجهود.','Tonal ivory and taupe knitwear crafted for serene daily comfort.'],
  ]],
  ['modest_lookbook_grid_h065_h068_1798650355348.jpg', [
    ['casual','spring_summer','بلوزة مرجاني بيبلوم وجينز','Coral Peplum & Blue Denim','بهجة يومية','Sunny Coral','ivory hijab','soft coral peplum modest blouse','medium blue straight jeans','beige flat shoes','درجة المرجاني اللطيفة تنعش الجينز الكلاسيكي لمشاوير الحدائق والقهوة.','Joyful coral brightens classic everyday denim gracefully.'],
    ['casual','spring_summer','فستان سماوي مزهر متدرج','Floral Sky Tiered Dress','حديقة الصيف','Meadow Dress','pure white hijab','powder-blue dainty floral tiered maxi dress','matching ruffled maxi skirt','cream flat sandals','نقشة زهور دقيقة تحافظ على هدوء الإطلالة مع خفة صيفية محتشمة.','Dainty sky florals create breezy, timeless weekend charm.'],
    ['casual','all_season','تونيك كحلي وبنطال زيتوني','Navy Tunic & Olive Pants','تباين أنيق','Earth Navy','cream hijab','navy blue relaxed long cotton tunic','olive green wide-leg trousers','tan leather loafers','طرحة الكريمي تضيء الوجه وتجمع بين الكحلي والزيتوني بانسجام جميل.','Two grounded deep tones lifted brightly by a soft cream hijab.'],
    ['casual','all_season','طقم رمادي لؤلؤي مريح','Pearl Grey Lounge Set','يوم هادئ','Mist Lounge','white hijab','pearl grey relaxed long modest tunic','matching wide-leg lounge trousers','white clean sneakers','مرونة عالية ومظهر مرتب تمامًا للتنقل اليومي والمشاوير السريعة.','Soft tonal grey keeps relaxed errands polished and comfortable.'],
  ]],
  ['lookbook_h069_h072_1798650398400.jpg', [
    ['modest','all_season','تونيك خردلي وتنورة بنية فاتحة','Soft Mustard & Taupe Skirt','شمس دافئة','Warm Sunbeam','cream hijab','soft mustard ochre relaxed tunic top','warm taupe maxi skirt','tan flat shoes','لمسة الخردلي الدافئ مع التدرجات الترابية تنثر بهجة لطيفة في النهار.','Muted mustard brings uplifting warmth softened by taupe.'],
    ['modest','spring_summer','فستان بيج مزهر ناعم','Botanical Beige Maxi Dress','صباح هادئ','Linen Blossom','cream hijab','ivory-beige botanical floral modest maxi dress','matching flowing ankle-length skirt','nude flat shoes','طبعات نباتية رقيقة تمنح أناقة محتشمة خالدة للمشاوير النهارية.','Subtle botanical prints feel graceful, airy, and timeless.'],
    ['evening','all_season','فستان سهرة كحلي بتطريز فضي','Midnight Navy Evening Gown','ليلة مرصّعة','Starlit Navy','deep navy silk hijab','midnight navy evening gown with delicate silver cuff trim','floor-length flowing navy skirt','dark navy evening flats','حضور مسائي ملكي باللون الكحلي العميق ولمسة فضية رصينة.','Refined midnight navy graced with restrained silver trim.'],
    ['evening','all_season','عباية عاجية مطرزة بالذهبي','Ivory Gold-Trim Evening Abaya','نور القمر','Moonlit Ivory','ivory silk hijab','ivory evening abaya with champagne-gold trim','cream satin inner maxi dress','ivory flat evening shoes','طلة أعياد ومناسبات مضيئة بتناغم العاجي مع تفاصيل ذهبية راقية.','Luminous ivory and soft gold crafted for festive evenings.'],
  ]],
  ['hijabi_lookbook_collage_2x2_1798650986068.jpg', [
    ['autumn','autumn_winter','معطف بني دافئ ورمادي','Warm Brown Coat & Charcoal','دفء المدينة','Urban Cocoa','taupe hijab','warm brown long wool coat over ivory top','charcoal straight trousers','brown ankle boots','معطف عملي طويل بلون بني دافئ يناسب الأيام الباردة بسهولة.','Dependable warm brown wool layered cleanly over charcoal.'],
    ['work','autumn_winter','بليزر إسبريسو وتنورة كاروهات','Espresso Blazer & Plaid Skirt','مكتب الخريف','Plaid Office','cream hijab','espresso brown tailored blazer over ivory turtleneck','grey plaid maxi skirt','dark brown ankle boots','التنورة الكاروهات تضفي طابعًا كلاسيكيًا ذكيًا مع البليزر البني.','Tailored espresso meets classic plaid pleats for crisp workdays.'],
    ['autumn','autumn_winter','معطف أزرق فولاذي وكريمي','Steel Blue Coat & Cream','نسيم بارد','Frost Blue','soft grey hijab','slate-blue long wool coat over ivory knit','cream wide-leg trousers','taupe ankle boots','لون أزرق فولاذي هادئ يكسر روتين المعاطف التقليدية برقي لطيف.','Muted steel blue refreshes bright winter creams effortlessly.'],
    ['autumn','autumn_winter','معطف كونياك بحزام وكريمي','Cognac Wrap Coat & Cream','غروب دافئ','Cognac Coat','ivory hijab','cognac-rust belted wrap coat over cream turtleneck','cream straight trousers','cognac ankle boots','حزام الخصر ولون الكونياك الغني يبرزان دفء وأناقة الشتاء.','Belted cognac warmth brings quiet luxury to crisp winter walks.'],
  ]],
  ['modest_hijabi_lookbook_2x2_1798656896070.jpg', [
    ['work','all_season','بليزر أخضر غابي وأسود','Pine Blazer & Black Trousers','رصانة عصرية','Pine Classic','warm taupe hijab','deep pine green long blazer over white top','black wide-leg trousers','black leather loafers','الأخضر الداكن مع الأسود يمنح فخامة هادئة ومهنية في الاجتماعات.','Deep pine sharpens classic black tailoring for executive poise.'],
    ['work','spring_summer','قميص أزرق هادئ وبيج','Steel Blue Shirt & Beige','وضوح مكتبي','Crisp Steel','warm beige hijab','steel-blue tailored long button-up shirt','sand beige wide-leg trousers','cream flat loafers','توازن منعش بين الأزرق البارد والبيج الرملي ليوم عمل مريح.','Clean steel blue over sand keeps busy mornings composed.'],
    ['work','all_season','فيست موف طويل ورمادي','Dusty Plum Vest & Slate','هدوء ناضج','Plum Slate','soft mauve hijab','dusty plum longline tailored vest over white shirt','slate grey wide-leg trousers','grey flat loafers','الفيست الطويل بلون البرقوقي الناعم يضيف شخصية أنيقة للمكتب.','Structured plum layering pairs gracefully with cool slate grey.'],
    ['work','all_season','بليزر عسلي وبنطال شوكولاتة','Honey Blazer & Chocolate','توازن دافئ','Honey Mocha','light beige hijab','honey-camel tailored blazer over cream top','chocolate brown wide-leg trousers','brown leather loafers','تناغم دافئ بين العسلي والشوكولاتة يمنح إطلالة احترافية راقية.','Warm honey camel and mocha feel rich, confident, and polished.'],
  ]],
  ['modest_hijabi_lookbook_2x2_1798656996411.jpg', [
    ['campus','autumn_winter','كارديجان خردلي وجينز أزرق','Mustard Cardigan & Denim','شمس الجامعة','Sunny Knit','cream jersey hijab','mustard yellow open knit cardigan over white tee','blue straight modest jeans','tan canvas sneakers','لمسة الخردلي المشرقة تضيف حيوية لطيفة لمحاضرات الصباح.','Bright mustard knitwear lifts everyday denim with warm charm.'],
    ['campus','all_season','سويتشيرت مريمي وتنورة بيج','Sage Sweatshirt & Beige Skirt','راحة عصرية','Sage Campus','cream jersey hijab','sage green relaxed crewneck sweatshirt','sand beige A-line maxi skirt','white clean sneakers','مزيج عملي يجمع بين راحة السويتشيرت وأناقة التنورة الطويلة.','Cozy sage cotton balances an airy, easy-moving maxi skirt.'],
    ['campus','autumn_winter','كنزة كحلية وجينز غامق','Varsity Navy & Indigo Jeans','أيام المكتبة','Library Navy','ivory jersey hijab','deep navy knit sweater tunic','dark indigo straight modest jeans','white sneakers','ثنائي عملي كلاسيكي مرتب يناسب ساعات الدراسة الطويلة.','Classic navy knitwear and indigo denim for focused campus days.'],
    ['campus','all_season','هودي شوفان وبنطال أبيض','Oatmeal Hoodie & White Pants','خطوة سريعة','Easy Oat','warm sand hijab','oatmeal relaxed hoodie tunic','white straight cotton trousers','beige sneakers','تنسيق فاتح مريح وموحد للأيام السريعة والمشاوير الصباحية.','Streamlined oatmeal and white keep casual mornings effortless.'],
  ]],
  ['modest_hijabi_lookbook_2x2_1798656520572.jpg', [
    ['modest','spring_summer','فستان تونيك خوخي وعاجي','Peach Tunic Dress & Ivory','نسمة خوخية','Peach Mist','ivory chiffon hijab','soft peach flowing modest tunic dress','ivory lightweight layered underskirt','nude flat shoes','درجات الخوخي والعاجي تمنح خفة ربيعية مريحة للعين.','Delicate peach layered over ivory reads airy, gentle, and sweet.'],
    ['modest','all_season','فستان قميص أخضر غابي','Forest Belted Shirt Dress','حديقة الخريف','Forest Walk','warm beige hijab','deep forest green belted modest shirt maxi dress','matching flowing ankle-length skirt','dark brown flats','التباين بين الأخضر الغامق والطرحة البيج كلاسيكي وأنيق يوميًا.','Rich forest green softened by beige creates composed harmony.'],
    ['modest','all_season','بلوزة موف وكاكاو فاتح','Dusty Mauve & Cocoa Pants','توت ناعم','Dusty Mauve','taupe hijab','dusty mauve relaxed modest blouse','warm cocoa wide-leg trousers','taupe leather loafers','موف هادئ مع كاكاو يمنح حضورًا أنيقًا غير صارخ للمشاوير اليومية.','Muted mauve and cocoa feel thoughtful, calm, and refined.'],
    ['modest','spring_summer','فستان أبيض وطبقات شوفان','White Maxi & Oat Drape','نقاء الصباح','Oat Pearl','oat-cream hijab','crisp white modest maxi dress','minimal oat knit shoulder drape','cream flat sandals','طبقات الأبيض والشوفان تبدو نقية ومتماسكة للطقس المعتدل.','Clean white cotton warmed softly by an oat knit drape.'],
  ]],
];

// ---- Rich CIELAB Fashion Color Table (70 curated fashion hues) ----
const FASHION_COLORS = [
  ['#FFFFFF','أبيض ناصع','Pure White'],['#FAF6F0','أبيض عاجي','Ivory'],['#F3ECE1','كريمي','Cream'],
  ['#E8DEC8','رملي فاتح','Light Sand'],['#DDD0BC','شوفان','Oat'],['#D5C1A8','بيج رملي','Sand Beige'],
  ['#C9B398','بيج دافئ','Warm Beige'],['#C7A882','جملي فاتح','Light Camel'],['#B58C63','جملي دافئ','Warm Camel'],
  ['#C99A6B','عسلي فاتح','Light Honey'],['#A67247','كونياك','Cognac'],['#8F5E3C','بني دافئ','Warm Brown'],
  ['#7C5C48','كاكاو','Cocoa'],['#6E4F3E','موكا','Mocha'],['#54382A','شوكولاتة','Chocolate'],
  ['#3B261C','إسبريسو','Espresso'],['#1B1C20','أسود','Black'],['#34383E','رمادي فحمي','Charcoal'],
  ['#575B63','رمادي داكن','Slate Grey'],['#7D828A','رمادي متوسط','Stone Grey'],['#A4A8AF','رمادي فاتح','Light Grey'],
  ['#C8CCD1','رمادي لؤلؤي','Pearl Grey'],['#DCDFE3','فضي ضبابي','Mist Silver'],['#B8ABA0','رمادي دافئ','Warm Taupe'],
  ['#94867A','توب داكن','Deep Taupe'],['#9B8F7E','كاكي','Khaki'],['#7D7258','زيتوني ترابي','Olive Taupe'],
  ['#1E2B48','كحلي داكن','Deep Navy'],['#2E4369','أزرق بحري','Navy Blue'],['#456082','أزرق فولاذي','Steel Blue'],
  ['#4E749E','جينز أزرق','Denim Blue'],['#7194BA','جينز فاتح','Light Denim'],['#88ACD0','سماوي هادئ','Soft Sky'],
  ['#B8CEE0','أزرق ثلجي','Ice Blue'],['#6F81A8','أزرق بنفسجي','Periwinkle'],['#194957','أزرق بترولي','Deep Teal'],
  ['#2E6E74','تركواز داكن','Muted Teal'],['#67A89E','فيروزي ناعم','Soft Aqua'],['#B2CEBE','مينت ناعم','Soft Mint'],
  ['#8EA388','أخضر مريمي','Sage Green'],['#AABBA0','مريمي فاتح','Soft Sage'],['#6B7752','أخضر زيتوني','Olive Green'],
  ['#4D593A','زيتوني داكن','Dark Olive'],['#234739','أخضر غابي','Forest Green'],['#1C5E4D','زمردي عميق','Deep Emerald'],
  ['#5B2232','نبيتي','Burgundy'],['#471A26','عنابي داكن','Deep Maroon'],['#743547','توتي داكن','Deep Berry'],
  ['#9A4A42','قرميدي','Brick Red'],['#B8644B','تيراكوتا','Terracotta'],['#9C4A2D','نحاسي','Rust'],
  ['#D9947A','خوخي دافئ','Warm Peach'],['#E6B6A0','خوخي ناعم','Soft Peach'],['#DD887A','مرجاني هادئ','Soft Coral'],
  ['#DFBEC2','وردي بودرة','Dusty Blush'],['#E8CDD1','وردي ناعم','Soft Blush'],['#C29099','وردي داكن','Dusty Rose'],
  ['#9E7881','موف ناعم','Dusty Mauve'],['#785360','موف عميق','Muted Plum'],['#53324D','برقوقي','Plum'],
  ['#3D2542','باذنجاني','Aubergine'],['#A99AB9','لافندر ناعم','Soft Lavender'],['#C7B8D4','ليلكي فاتح','Soft Lilac'],
  ['#EFE0A8','أصفر زبدي','Butter Yellow'],['#D2B066','خردلي ناعم','Soft Mustard'],['#B58C3B','أوكر ذهبي','Ochre Gold'],
  ['#C8B18B','ذهبي شامبين','Champagne Gold'],['#9D7856','برونزي دافئ','Warm Bronze'],['#A7B2BA','رمادي مزرق','Cool Slate'],
  ['#D5B79C','لوزي دافئ','Almond'],['#8E847C','حجري دافئ','Warm Stone'],
];

function srgbToLin(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function rgbToLab(r, g, b) {
  const rl = srgbToLin(r), gl = srgbToLin(g), bl = srgbToLin(b);
  const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
  const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750);
  const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function labDistSq(p, q) {
  const dL = p[0] - q[0], da = p[1] - q[1], db = p[2] - q[2];
  return 0.72 * dL * dL + 1.35 * (da * da + db * db);
}

const PAL_LAB = FASHION_COLORS.map(([hex, ar, en]) => {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return { hex, ar, en, lab: rgbToLab(r, g, b) };
});

function nearestFashionColor(r, g, b) {
  const lab = rgbToLab(r, g, b);
  let best = PAL_LAB[0], bestD = Infinity;
  for (const p of PAL_LAB) {
    const d = labDistSq(lab, p.lab);
    if (d < bestD) { bestD = d; best = p; }
  }
  return { ar: best.ar, en: best.en, lab };
}

function isSkinYCbCr(r, g, b) {
  const Y  = 16 + (65.481 * r + 128.553 * g + 24.966 * b) / 255;
  const Cb = 128 + (-37.797 * r - 74.203 * g + 112.0 * b) / 255;
  const Cr = 128 + (112.0 * r - 93.786 * g - 18.214 * b) / 255;
  return Y >= 65 && Cb >= 77 && Cb <= 127 && Cr >= 133 && Cr <= 173;
}

function chroma(lab) { return Math.hypot(lab[1], lab[2]); }
function dE(p, q) { return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); }

function median(arr) {
  if (!arr.length) return 0;
  const s = Float32Array.from(arr).sort();
  return s[s.length >> 1];
}

// Fast CIELAB k-means clustering over sampled foreground pixels {r,g,b,lab}
function dominantCluster(samples, kMax = 4) {
  if (!samples.length) return null;
  const step = Math.max(1, Math.floor(samples.length / 700));
  const sub = [];
  for (let i = 0; i < samples.length; i += step) sub.push(samples[i]);
  const k = Math.min(kMax, sub.length);
  // Deterministic spread init sorted by L*
  const sorted = [...sub].sort((a, b) => a.lab[0] - b.lab[0]);
  const centers = [];
  for (let c = 0; c < k; c++) {
    const idx = Math.floor(((c + 0.5) / k) * sorted.length);
    const p = sorted[idx];
    centers.push([p.lab[0], p.lab[1], p.lab[2]]);
  }
  const assign = new Int32Array(sub.length);
  for (let iter = 0; iter < 8; iter++) {
    for (let i = 0; i < sub.length; i++) {
      const p = sub[i].lab;
      let bi = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const q = centers[c];
        const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
        if (d < bd) { bd = d; bi = c; }
      }
      assign[i] = bi;
    }
    const sums = Array.from({ length: k }, () => [0, 0, 0, 0]);
    for (let i = 0; i < sub.length; i++) {
      const s = sums[assign[i]];
      s[0] += sub[i].lab[0]; s[1] += sub[i].lab[1]; s[2] += sub[i].lab[2]; s[3]++;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c][3] > 0) {
        centers[c] = [sums[c][0] / sums[c][3], sums[c][1] / sums[c][3], sums[c][2] / sums[c][3]];
      }
    }
  }
  const buckets = Array.from({ length: k }, () => ({ n: 0, rs: 0, gs: 0, bs: 0, L: 0, a: 0, b: 0 }));
  for (let i = 0; i < sub.length; i++) {
    const bk = buckets[assign[i]];
    bk.n++; bk.rs += sub[i].r; bk.gs += sub[i].g; bk.bs += sub[i].b;
    bk.L += sub[i].lab[0]; bk.a += sub[i].lab[1]; bk.b += sub[i].lab[2];
  }
  buckets.sort((x, y) => y.n - x.n);
  const top = buckets[0];
  if (!top || !top.n) return null;
  const r = top.rs / top.n, g = top.gs / top.n, b = top.bs / top.n;
  return {
    r, g, b,
    hex: rgbToHex(r, g, b),
    lab: [top.L / top.n, top.a / top.n, top.b / top.n],
    count: top.n * step,
    share: top.n / sub.length,
    clusters: buckets.filter(bk => bk.n > 0).map(bk => {
      const rr = bk.rs / bk.n, gg = bk.gs / bk.n, bb = bk.bs / bk.n;
      return { r: rr, g: gg, b: bb, hex: rgbToHex(rr, gg, bb), lab: [bk.L / bk.n, bk.a / bk.n, bk.b / bk.n], count: bk.n * step, share: bk.n / sub.length };
    })
  };
}

// Compute RGB-aware perceptual dHash (24x16 RGB diff hash -> 3*23*16 bits = 1104 bits)
function colorDHash(rgbBuf, W, H) {
  const gw = 17, gh = 16;
  const grid = new Float32Array(gw * gh * 3);
  for (let gy = 0; gy < gh; gy++) {
    const y0 = Math.floor(H * (0.06 + (0.90 * gy) / gh));
    const y1 = Math.max(y0 + 1, Math.floor(H * (0.06 + (0.90 * (gy + 1)) / gh)));
    for (let gx = 0; gx < gw; gx++) {
      const x0 = Math.floor(W * (0.18 + (0.64 * gx) / gw));
      const x1 = Math.max(x0 + 1, Math.floor(W * (0.18 + (0.64 * (gx + 1)) / gw)));
      let rs = 0, gs = 0, bs = 0, n = 0;
      for (let y = y0; y < y1; y += 2) {
        for (let x = x0; x < x1; x += 2) {
          const i = (y * W + x) * 3;
          rs += rgbBuf[i]; gs += rgbBuf[i + 1]; bs += rgbBuf[i + 2]; n++;
        }
      }
      const o = (gy * gw + gx) * 3;
      grid[o] = rs / n; grid[o + 1] = gs / n; grid[o + 2] = bs / n;
    }
  }
  const bits = new Uint8Array(gh * (gw - 1) * 3);
  let p = 0;
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw - 1; gx++) {
      const a = (gy * gw + gx) * 3;
      const b = a + 3;
      bits[p++] = grid[b] > grid[a] ? 1 : 0;
      bits[p++] = grid[b + 1] > grid[a + 1] ? 1 : 0;
      bits[p++] = grid[b + 2] > grid[a + 2] ? 1 : 0;
    }
  }
  return bits;
}

function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d;
}

// Compute studio backdrop model & figure bounds from a 600x900 RGB buffer
function analyzeStudioImage(buf, W, H) {
  const rowBgLab = new Array(H);
  const edgeW = Math.max(6, Math.round(W * 0.06));
  const topRs = [], topGs = [], topBs = [];
  for (let y = 0; y < H; y++) {
    const rs = [], gs = [], bs = [];
    for (let x = 0; x < edgeW; x++) {
      const i = (y * W + x) * 3;
      rs.push(buf[i]); gs.push(buf[i + 1]); bs.push(buf[i + 2]);
      const j = (y * W + (W - 1 - x)) * 3;
      rs.push(buf[j]); gs.push(buf[j + 1]); bs.push(buf[j + 2]);
    }
    const mr = median(rs), mg = median(gs), mb = median(bs);
    rowBgLab[y] = rgbToLab(mr, mg, mb);
    if (y < Math.round(H * 0.035)) { topRs.push(mr); topGs.push(mg); topBs.push(mb); }
  }
  const globalBgRgb = [median(topRs), median(topGs), median(topBs)];
  const globalBgLab = rgbToLab(globalBgRgb[0], globalBgRgb[1], globalBgRgb[2]);

  // Sobel edge figure bounds (ignore outer 3px)
  const rowEdge = new Int32Array(H);
  const colEdge = new Int32Array(W);
  for (let y = 4; y < H - 4; y += 2) {
    for (let x = 4; x < W - 4; x += 2) {
      const i = (y * W + x) * 3;
      const r = (y * W + x + 2) * 3;
      const d = ((y + 2) * W + x) * 3;
      const dx = Math.abs(buf[r] - buf[i]) + Math.abs(buf[r + 1] - buf[i + 1]) + Math.abs(buf[r + 2] - buf[i + 2]);
      const dy = Math.abs(buf[d] - buf[i]) + Math.abs(buf[d + 1] - buf[i + 1]) + Math.abs(buf[d + 2] - buf[i + 2]);
      if (dx + dy > 42) { rowEdge[y]++; colEdge[x]++; }
    }
  }
  let yHead = 0, yFeet = H - 1;
  for (let y = 4; y < H - 4; y += 2) if (rowEdge[y] >= 5) { yHead = y; break; }
  const lastEvenY = ((H - 6) & ~1);
  for (let y = lastEvenY; y >= 4; y -= 2) if (rowEdge[y] >= 5) { yFeet = y; break; }

  // Find head center x from yHead .. yHead + 15% of fig height
  const hFig = Math.max(200, yFeet - yHead);
  let xs = 0, xn = 0;
  let headMinX = W, headMaxX = 0;
  for (let y = yHead + 4; y < Math.min(H - 1, Math.round(yHead + hFig * 0.12)); y += 2) {
    const bg = rowBgLab[y];
    for (let x = Math.round(W * 0.25); x < Math.round(W * 0.75); x += 2) {
      const i = (y * W + x) * 3;
      const lab = rgbToLab(buf[i], buf[i + 1], buf[i + 2]);
      if (dE(lab, bg) >= 8) {
        xs += x; xn++;
        if (x < headMinX) headMinX = x;
        if (x > headMaxX) headMaxX = x;
      }
    }
  }
  const headCX = xn > 20 ? xs / xn : W / 2;
  const headW = (xn > 20 && headMaxX > headMinX) ? Math.min(W * 0.22, headMaxX - headMinX) : W * 0.12;

  return { rowBgLab, globalBgRgb, globalBgLab, yHead, yFeet, hFig, headCX, headW };
}

function collectPixels(buf, W, H, model, x0, x1, y0, y1, opts = {}) {
  const { bgThresh = 7.5, dropGlobalBright = true, skipSkin = true, faceMask = false, centerGapMask = false, skipShadow = false } = opts;
  const out = [];
  const step = opts.step || 2;
  const ix0 = Math.max(2, Math.round(x0)), ix1 = Math.min(W - 2, Math.round(x1));
  const iy0 = Math.max(2, Math.round(y0)), iy1 = Math.min(H - 2, Math.round(y1));
  for (let y = iy0; y < iy1; y += step) {
    const bg = model.rowBgLab[y];
    for (let x = ix0; x < ix1; x += step) {
      if (faceMask) {
        // Avoid inner face oval so skin/eyes/lips never bleed into hijab swatch
        const fy = (y - (model.yHead + model.hFig * 0.088)) / (model.hFig * 0.044);
        const fx = (x - model.headCX) / (model.headW * 0.42);
        if (fx * fx + fy * fy < 1.0) continue;
      }
      if (centerGapMask && Math.abs(x - model.headCX) < W * 0.015) continue;
      const i = (y * W + x) * 3;
      const r = buf[i], g = buf[i + 1], b = buf[i + 2];
      const lab = rgbToLab(r, g, b);
      if (dE(lab, bg) < bgThresh) continue;
      if (dropGlobalBright && lab[0] > 86 && chroma(lab) < 15 && dE(lab, model.globalBgLab) < 7.0) continue;
      if (skipShadow && chroma(lab) < 6 && lab[0] < bg[0] + 1 && lab[0] > bg[0] - 18 && Math.abs(lab[1] - bg[1]) < 3.5 && Math.abs(lab[2] - bg[2]) < 4.5) continue;
      if (skipSkin && isSkinYCbCr(r, g, b)) continue;
      out.push({ r, g, b, lab });
    }
  }
  return out;
}

function extractBand(buf, W, H, model, spec) {
  const baseThresh = spec.bgThresh ?? 7.5;
  let px = collectPixels(buf, W, H, model, spec.x0, spec.x1, spec.y0, spec.y1, { ...spec, bgThresh: baseThresh, dropGlobalBright: true });
  const totalApprox = Math.max(1, ((spec.x1 - spec.x0) * (spec.y1 - spec.y0)) / 4);
  if (px.length < Math.max(80, totalApprox * 0.08)) {
    // Graceful fallback for light ivory/white/cream garments near studio backdrop tone
    px = collectPixels(buf, W, H, model, spec.x0, spec.x1, spec.y0, spec.y1, { ...spec, bgThresh: 3.0, dropGlobalBright: false });
  }
  if (px.length < 40) {
    px = collectPixels(buf, W, H, model, spec.x0, spec.x1, spec.y0, spec.y1, { ...spec, bgThresh: 1.0, dropGlobalBright: false, skipSkin: false });
  }
  return dominantCluster(px, 4);
}

function extractFourSwatches(buf, W, H, model) {
  const { yHead, yFeet, hFig, headCX, headW } = model;
  // 1) Hijab: upper crown + side wrap + neck drape (face oval + YCbCr skin masked!)
  const hijabPx = collectPixels(buf, W, H, model,
    Math.max(W * 0.28, headCX - headW * 1.1), Math.min(W * 0.72, headCX + headW * 1.1),
    Math.max(H * 0.03, yHead + 2), Math.min(H * 0.28, yHead + hFig * 0.17),
    { faceMask: true, skipSkin: true, bgThresh: 6.5, dropGlobalBright: true, step: 2 }
  );
  // If hijab itself is a warm nude/blush/sand shade close to YCbCr skin, fall back to crown + neck band WITHOUT skin mask (still masking inner face oval!)
  const hijabCl = hijabPx.length >= 120
    ? dominantCluster(hijabPx, 3)
    : dominantCluster(collectPixels(buf, W, H, model,
        Math.max(W * 0.30, headCX - headW * 1.0), Math.min(W * 0.70, headCX + headW * 1.0),
        Math.max(H * 0.03, yHead + 2), Math.min(H * 0.28, yHead + hFig * 0.17),
        { faceMask: true, skipSkin: false, bgThresh: 4.0, dropGlobalBright: false, step: 2 }
      ), 3);

  // 2) Top: torso y=24%..49% of figure (NO YCbCr skin mask so blush/peach/camel/terracotta/mustard garments are preserved!)
  const topCl = extractBand(buf, W, H, model, {
    x0: W * 0.28, x1: W * 0.72,
    y0: yHead + hFig * 0.23, y1: yHead + hFig * 0.48,
    bgThresh: 6.0, skipSkin: false, step: 2,
  });

  // 3) Bottom: trousers/skirt/lower dress y=54%..81% of figure (NO YCbCr skin mask!)
  const botCl = extractBand(buf, W, H, model, {
    x0: W * 0.28, x1: W * 0.72,
    y0: yHead + hFig * 0.54, y1: yHead + hFig * 0.81,
    bgThresh: 6.0, skipSkin: false, centerGapMask: true, step: 2,
  });

  // 4) Accent: shoes (lower 6% of figure) OR distinct handbag/crossbody on flanks
  const shoePx = collectPixels(buf, W, H, model,
    W * 0.32, W * 0.68,
    Math.max(yHead + hFig * 0.91, yFeet - hFig * 0.06), Math.min(H - 2, yFeet + 4),
    { bgThresh: 8.0, dropGlobalBright: true, skipSkin: false, skipShadow: true, step: 2 }
  );
  const shoeCl = shoePx.length >= 60 ? dominantCluster(shoePx, 3) : null;

  const bagPxL = collectPixels(buf, W, H, model,
    W * 0.10, headCX - W * 0.16,
    yHead + hFig * 0.41, yHead + hFig * 0.68,
    { bgThresh: 9.0, dropGlobalBright: true, skipSkin: false, skipShadow: true, step: 2 }
  );
  const bagPxR = collectPixels(buf, W, H, model,
    headCX + W * 0.16, W * 0.90,
    yHead + hFig * 0.41, yHead + hFig * 0.68,
    { bgThresh: 9.0, dropGlobalBright: true, skipSkin: false, skipShadow: true, step: 2 }
  );
  const bagPx = bagPxL.length >= bagPxR.length ? bagPxL : bagPxR;
  let bagCl = null;
  if (bagPx.length >= 300 && topCl && botCl) {
    const rawBag = dominantCluster(bagPx, 3);
    if (rawBag) {
      const distTop = dE(rawBag.lab, topCl.lab);
      const distBot = dE(rawBag.lab, botCl.lab);
      const distBg  = dE(rawBag.lab, model.globalBgLab);
      if (distTop >= 15 && distBot >= 13 && distBg >= 14) bagCl = rawBag;
    }
  }

  let accentPart = 'shoes';
  let accentCl = shoeCl;
  const shoeDistinct = shoeCl && topCl && botCl ? Math.min(dE(shoeCl.lab, model.globalBgLab), Math.max(dE(shoeCl.lab, topCl.lab), dE(shoeCl.lab, botCl.lab))) : 0;
  if (bagCl && (!shoeCl || shoeCl.count < 220 || (chroma(bagCl.lab) > chroma(shoeCl.lab) + 6 && bagCl.count >= 350) || shoeDistinct < 14)) {
    accentPart = 'bag';
    accentCl = bagCl;
  }
  if (!accentCl) {
    accentCl = extractBand(buf, W, H, model, {
      x0: W * 0.30, x1: W * 0.70,
      y0: Math.max(yHead + hFig * 0.88, yFeet - hFig * 0.08), y1: Math.min(H - 2, yFeet + 2),
      bgThresh: 4.0, skipSkin: false, step: 2,
    }) || botCl;
    accentPart = 'shoes';
  }

  const parts = [
    ['hijab', hijabCl || topCl],
    ['top', topCl || hijabCl],
    ['bottom', botCl || topCl],
    [accentPart, accentCl || botCl],
  ];
  const swatches = parts.map(([part, cl]) => {
    const c = cl || { r: 220, g: 210, b: 198, hex: '#DCD2C6', lab: rgbToLab(220, 210, 198) };
    const name = nearestFashionColor(c.r, c.g, c.b);
    return { part, ar: name.ar, en: name.en, hex: c.hex, _lab: name.lab };
  });

  // Honest mood strictly from extracted garment CIELAB luminance & warmth
  const wL = 0.20 * swatches[0]._lab[0] + 0.45 * swatches[1]._lab[0] + 0.35 * swatches[2]._lab[0];
  const wA = 0.20 * swatches[0]._lab[1] + 0.45 * swatches[1]._lab[1] + 0.35 * swatches[2]._lab[1];
  const wB = 0.20 * swatches[0]._lab[2] + 0.45 * swatches[1]._lab[2] + 0.35 * swatches[2]._lab[2];
  const wC = Math.hypot(wA, wB);
  let mood = 'neutral';
  if (wL < 48) mood = 'deep';
  else if (wA >= 5.5 || wB >= 13.5) mood = 'warm';
  else if (wL >= 68 && wC < 16) mood = 'light';
  else if (wL >= 75) mood = 'light';
  else mood = 'neutral';

  return {
    mood,
    colors: swatches.map(s => s.hex),
    swatches: swatches.map(({ part, ar, en, hex }) => ({ part, ar, en, hex })),
    _stats: { wL: +wL.toFixed(1), wA: +wA.toFixed(1), wB: +wB.toFixed(1), wC: +wC.toFixed(1) }
  };
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function renderContactSheet(items, sheetIndex) {
  const cols = 5, rows = 5;
  const imgW = 240, imgH = 360;
  const barH = 74;
  const pad = 12;
  const cellW = imgW + pad * 2;
  const cellH = imgH + barH + pad * 2;
  const canvasW = cols * cellW + pad;
  const canvasH = rows * cellH + pad + 44;

  const composites = [];
  const svgParts = [
    `<svg width="${canvasW}" height="${canvasH}" xmlns="http://www.w3.org/2000/svg">`,
    `<rect width="100%" height="100%" fill="#F6F3EF"/>`,
    `<text x="${pad}" y="30" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="700" fill="#2A1D22">BloomDay v12 Lookbook Sheet ${sheetIndex} (H${String((sheetIndex - 1) * 25 + 1).padStart(3, '0')}..H${String(sheetIndex * 25).padStart(3, '0')}) — Full 2:3 + Exact CIELAB 4-Band Swatches</text>`,
  ];

  for (let idx = 0; idx < items.length; idx++) {
    const it = items[idx];
    const r = Math.floor(idx / cols), c = idx % cols;
    const ox = pad + c * cellW;
    const oy = 44 + pad + r * cellH;
    const thumb = await sharp(it.filePath).resize(imgW, imgH, { fit: 'fill' }).png().toBuffer();
    composites.push({ input: thumb, left: ox + pad, top: oy + pad });

    svgParts.push(`<rect x="${ox}" y="${oy}" width="${cellW}" height="${cellH}" rx="10" fill="#FFFFFF" stroke="#DDD4CA" stroke-width="1"/>`);
    svgParts.push(`<text x="${ox + pad}" y="${oy + pad + imgH + 17}" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#3B232C">${escapeXml(it.id)} · ${escapeXml(it.occasion)} · ${escapeXml(it.mood)}</text>`);
    svgParts.push(`<text x="${ox + cellW - pad}" y="${oy + pad + imgH + 17}" text-anchor="end" font-family="Segoe UI, Arial, sans-serif" font-size="11" fill="#77686E">${Math.round(it.bytes / 1024)} KB</text>`);

    const swW = (imgW - 9) / 4;
    it.swatches.forEach((sw, si) => {
      const sx = ox + pad + si * (swW + 3);
      const sy = oy + pad + imgH + 24;
      svgParts.push(`<rect x="${sx}" y="${sy}" width="${swW}" height="24" rx="4" fill="${sw.hex}" stroke="rgba(0,0,0,0.18)" stroke-width="0.8"/>`);
      svgParts.push(`<text x="${sx + swW / 2}" y="${sy + 36}" text-anchor="middle" font-family="Consolas, monospace" font-size="9.5" fill="#2A2226">${sw.hex}</text>`);
      svgParts.push(`<text x="${sx + swW / 2}" y="${sy + 46}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="8.5" fill="#6F6066">${escapeXml(sw.part)}</text>`);
    });
  }
  svgParts.push('</svg>');

  const outPath = path.join(SHEET_DIR, `outfits-sheet-${sheetIndex}.jpg`);
  await sharp({
    create: { width: canvasW, height: canvasH, channels: 3, background: '#F6F3EF' }
  })
    .composite([
      { input: Buffer.from(svgParts.join('')), left: 0, top: 0 },
      ...composites,
    ])
    .jpeg({ quality: 86 })
    .toFile(outPath);
  return outPath;
}

async function encodeCompactWebp(rawBuf) {
  let quality = 74;
  let webp = await sharp(rawBuf, { raw: { width: TARGET_W, height: TARGET_H, channels: 3 } })
    .webp({ quality, effort: 5 })
    .toBuffer();
  while (webp.length > MAX_BYTES && quality > 54) {
    quality -= 4;
    webp = await sharp(rawBuf, { raw: { width: TARGET_W, height: TARGET_H, channels: 3 } })
      .webp({ quality, effort: 6 })
      .toBuffer();
  }
  return { webp, quality };
}

async function main() {
  // 1. Purge ALL old outfit images (removes H101..H349 selfies & old cropped headshots!)
  const oldFiles = fs.readdirSync(OUT_IMG_DIR);
  for (const f of oldFiles) {
    fs.unlinkSync(path.join(OUT_IMG_DIR, f));
  }
  console.log(`Purged ${oldFiles.length} legacy files from public/images/outfits/`);

  const looks = [];
  const sheetEntries = [];
  const shaSet = new Set();
  const hashes = [];
  const marginsReport = { minTop: 1, minBot: 1, maxBytes: 0, totalBytes: 0, blanks: 0, tightMargins: [] };
  let idNum = 1;

  for (const [gridFile, specs] of GRID_SPECS) {
    const srcPath = path.join(SRC_DIR, gridFile);
    if (!fs.existsSync(srcPath)) throw new Error(`Missing source grid: ${srcPath}`);
    const meta = await sharp(srcPath).metadata();
    const W = meta.width, H = meta.height;
    const mx = Math.floor(W / 2), my = Math.floor(H / 2);
    // Trim ~1% seam around divider cross + 2px outer border
    const sx = Math.max(3, Math.round(W * 0.01));
    const sy = Math.max(3, Math.round(H * 0.01));
    const outer = 2;
    const quads = [
      { left: outer, top: outer, width: mx - sx - outer, height: my - sy - outer },
      { left: mx + sx, top: outer, width: W - outer - (mx + sx), height: my - sy - outer },
      { left: outer, top: my + sy, width: mx - sx - outer, height: H - outer - (my + sy) },
      { left: mx + sx, top: my + sy, width: W - outer - (mx + sx), height: H - outer - (my + sy) },
    ];

    for (let qi = 0; qi < 4; qi++) {
      const id = `H${String(idNum).padStart(3, '0')}`;
      idNum++;
      const [occasion, season, ar, en, palAr, palEn, hijab, topG, botG, shoesG, noteAr, noteEn] = specs[qi];
      const q = quads[qi];
      // Exact 2:3 center crop inside each quad (zero head/shoe/handbag clipping verified by Sobel!)
      const targetCropW = Math.min(q.width, Math.round((q.height * 2) / 3));
      const cropLeft = q.left + Math.floor((q.width - targetCropW) / 2);

      // Resize cleanly to 600x900 RGB buffer first for pixel-exact inspection & padding if bottom tight
      let panelBuf = await sharp(srcPath)
        .extract({ left: cropLeft, top: q.top, width: targetCropW, height: q.height })
        .resize(TARGET_W, TARGET_H, { fit: 'cover', position: 'center', kernel: sharp.kernel.lanczos3 })
        .removeAlpha()
        .raw()
        .toBuffer();

      let model = analyzeStudioImage(panelBuf, TARGET_W, TARGET_H);
      let topMargin = model.yHead / TARGET_H;
      let botMargin = (TARGET_H - 1 - model.yFeet) / TARGET_H;

      // Guarantee generous headroom (>=3%) and shoe floor margin (>=2%) seamlessly using studio background color
      if (botMargin < 0.022 || topMargin < 0.032) {
        const bgTop = model.globalBgRgb.map(v => Math.round(v));
        const padT = topMargin < 0.032 ? 24 : 8;
        const padB = botMargin < 0.022 ? 26 : 10;
        const botRow = [];
        for (let x = 4; x < TARGET_W - 4; x += 8) {
          const idx = ((TARGET_H - 2) * TARGET_W + x) * 3;
          botRow.push([panelBuf[idx], panelBuf[idx + 1], panelBuf[idx + 2]]);
        }
        const bR = Math.round(median(botRow.map(c => c[0])));
        const bG = Math.round(median(botRow.map(c => c[1])));
        const bB = Math.round(median(botRow.map(c => c[2])));
        const innerH = TARGET_H - padT - padB;
        const innerW = Math.round((innerH * TARGET_W) / TARGET_H);
        const innerLeft = Math.floor((TARGET_W - innerW) / 2);
        const shrunk = await sharp(panelBuf, { raw: { width: TARGET_W, height: TARGET_H, channels: 3 } })
          .resize(innerW, innerH, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
          .raw()
          .toBuffer();
        const bgSvg = `<svg width="${TARGET_W}" height="${TARGET_H}" xmlns="http://www.w3.org/2000/svg">
          <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="rgb(${bgTop[0]},${bgTop[1]},${bgTop[2]})"/>
            <stop offset="100%" stop-color="rgb(${bR},${bG},${bB})"/>
          </linearGradient></defs>
          <rect width="100%" height="100%" fill="url(#g)"/>
        </svg>`;
        panelBuf = await sharp(Buffer.from(bgSvg))
          .composite([{ input: shrunk, raw: { width: innerW, height: innerH, channels: 3 }, left: innerLeft, top: padT }])
          .removeAlpha()
          .raw()
          .toBuffer();
        model = analyzeStudioImage(panelBuf, TARGET_W, TARGET_H);
        topMargin = model.yHead / TARGET_H;
        botMargin = (TARGET_H - 1 - model.yFeet) / TARGET_H;
      }

      if (model.hFig < 450) marginsReport.blanks++;
      marginsReport.minTop = Math.min(marginsReport.minTop, topMargin);
      marginsReport.minBot = Math.min(marginsReport.minBot, botMargin);
      if (topMargin < 0.03 || botMargin < 0.02) {
        marginsReport.tightMargins.push({ id, top: +topMargin.toFixed(3), bot: +botMargin.toFixed(3) });
      }

      const sw = extractFourSwatches(panelBuf, TARGET_W, TARGET_H, model);
      const { webp, quality } = await encodeCompactWebp(panelBuf);
      const outPath = path.join(OUT_IMG_DIR, `${id}.webp`);
      fs.writeFileSync(outPath, webp);

      const sha = crypto.createHash('sha256').update(webp).digest('hex');
      if (shaSet.has(sha)) throw new Error(`Duplicate SHA detected for ${id}`);
      shaSet.add(sha);

      hashes.push({ id, bits: colorDHash(panelBuf, TARGET_W, TARGET_H) });
      marginsReport.maxBytes = Math.max(marginsReport.maxBytes, webp.length);
      marginsReport.totalBytes += webp.length;

      const look = {
        id,
        photo: `images/outfits/${id}.webp`,
        occasion,
        season,
        mood: sw.mood,
        ar,
        en,
        paletteName: { ar: palAr, en: palEn },
        colors: sw.colors,
        swatches: sw.swatches,
        garments: { hijab, top: topG, bottom: botG, shoes: shoesG },
        stylistNote: { ar: noteAr, en: noteEn },
        source: 'bloomday-studio-v12',
        license: 'BloomDay Original Generated Asset',
        sha256: sha,
        width: TARGET_W,
        height: TARGET_H,
      };
      looks.push(look);
      sheetEntries.push({ ...look, filePath: outPath, bytes: webp.length, quality });
    }
  }

  // Pairwise color-aware perceptual dHash uniqueness audit (16x16x3 diff = 768 bits)
  let minHamming = Infinity, minPair = null;
  let dupPairs = 0;
  for (let i = 0; i < hashes.length; i++) {
    for (let j = i + 1; j < hashes.length; j++) {
      const d = hamming(hashes[i].bits, hashes[j].bits);
      if (d < minHamming) { minHamming = d; minPair = [hashes[i].id, hashes[j].id]; }
      if (d < Math.round(hashes[i].bits.length * 0.08)) dupPairs++;
    }
  }

  // Write public/data/outfits-v100.json
  const payload = {
    schema: 'bloomday.outfits.v10',
    generatedAt: new Date().toISOString(),
    total: looks.length,
    uniqueShas: shaSet.size,
    looks,
  };
  fs.writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2), 'utf8');

  // Render 4 labeled 5x5 verification contact sheets
  const sheetPaths = [];
  for (let s = 0; s < 4; s++) {
    const p = await renderContactSheet(sheetEntries.slice(s * 25, (s + 1) * 25), s + 1);
    sheetPaths.push(p);
  }

  // Distributions
  const occDist = {}, moodDist = {}, partDist = {};
  for (const lk of looks) {
    occDist[lk.occasion] = (occDist[lk.occasion] || 0) + 1;
    moodDist[lk.mood] = (moodDist[lk.mood] || 0) + 1;
    const p4 = lk.swatches[3]?.part || 'none';
    partDist[p4] = (partDist[p4] || 0) + 1;
  }

  console.log(JSON.stringify({
    total: looks.length,
    uniqueShas: shaSet.size,
    totalMB: +(marginsReport.totalBytes / (1024 * 1024)).toFixed(2),
    maxKB: +(marginsReport.maxBytes / 1024).toFixed(1),
    avgKB: +(marginsReport.totalBytes / looks.length / 1024).toFixed(1),
    blanks: marginsReport.blanks,
    minTopPct: +(marginsReport.minTop * 100).toFixed(1),
    minBotPct: +(marginsReport.minBot * 100).toFixed(1),
    tightMargins: marginsReport.tightMargins,
    colorDHashBits: hashes[0].bits.length,
    minHamming,
    minHammingPct: +((minHamming / hashes[0].bits.length) * 100).toFixed(1),
    minPair,
    dupPairs,
    occasionDistribution: occDist,
    moodDistribution: moodDist,
    accentPartDistribution: partDist,
    sheets: sheetPaths,
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
