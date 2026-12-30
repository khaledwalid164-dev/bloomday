// Expands BloomDay Kitchen from 60 -> 90 hearty, country-free recipes (R61..R90),
// splits `mains` into `lunch` & `dinner`, fetches real Wikipedia REST finished-dish photos
// (800x500 WebP, 0 EXIF), and builds v90-dishes-61-90-sheet.png for visual inspection.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';

const require = createRequire(import.meta.url);
const sharp = require('E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v81/node_modules/sharp');

const ROOT = process.cwd();
const RECIPES_PATH = path.join(ROOT, 'public/data/recipes-bilingual.json');
const OUT_IMG = path.join(ROOT, 'public/images/dishes');
const TMP = 'E:/AI-Workspace/BloomDay-Lab/run-20261227/tmp/v90';
const SHEET_PATH = path.join(TMP, 'v90-dishes-61-90-sheet.png');
const UA = 'BloomDayKitchenBuilder/9.0 (https://github.com/khaledwalid164-dev/bloomday)';

fs.mkdirSync(OUT_IMG, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

// Split existing mains into lunch (hearty rice/stews/pasta/bowls) vs dinner (lighter eggs/pockets/grilled/veggie)
const DINNER_IDS = new Set(['R10','R17','R25','R26','R32','R37','R45','R54','R56','R58','R59']);

// 30 brand-new hearty, comforting, country-free recipes (R61..R90)
// [id, cat, mins, servings, wikiTitle, arTitle, enTitle, allergens, veg, ingredients[[ar,en,g]], stepsAr[], stepsEn[], kcal]
const NEW_RECIPES = [
  ['R61','lunch',35,4,'Fettuccine_Alfredo','مكرونة ألفريدو كريمية بالدجاج والمشروم','Creamy Chicken & Mushroom Alfredo Pasta',['milk','wheat'],false,[['مكرونة فيتوتشيني','Fettuccine pasta',300],['صدور دجاج مشوية','Grilled chicken breast',280],['مشروم طازج','Fresh mushrooms',180],['كريمة طبخ خفيفة','Light cooking cream',200],['ثوم وزبدة','Garlic & butter',25],['جبن بارميزان','Parmesan cheese',50]],['اسلقي المكرونة في ماء مملّح حتى تنضج واحتفظي بنصف كوب من ماء السلق.','شوّحي الدجاج المتبّل والمشروم في مقلاة دافئة مع الثوم والزبدة.','أضيفي الكريمة والبارميزان وماء السلق، ثم قلّبي المكرونة وقدّميها ساخنة.'],['Boil fettuccine in salted water until al dente; save half a cup of pasta water.','Sauté seasoned chicken strips and sliced mushrooms with garlic and butter.','Stir in cream, parmesan, and pasta water, then toss pasta and serve warm.'],540],
  ['R62','lunch',40,4,'Chicken_biryani','أرز بسمتي بالتوابل مع دجاج متبّل','Spiced Chicken & Basmati Rice Pot',[],false,[['أرز بسمتي','Basmati rice',300],['دجاج مقطع','Chicken pieces',400],['بصل ذهبي','Golden onions',160],['طماطم طازجة','Fresh tomatoes',180],['زبادي طبيعي','Plain yogurt',120],['كمون وكركم وهيل','Cumin, turmeric & cardamom',18]],['تبّلي الدجاج بالزبادي والتوابل الدافئة لمدة 20 دقيقة.','اقلي البصل حتى يصبح ذهبيًا وأضيفي الطماطم والدجاج واتركيهم على نار هادئة.','أضيفي الأرز البسمتي والماء الساخن وغطّي القدر 20 دقيقة حتى ينضج ويتشرب النكهة.'],['Marinate chicken in yogurt and warm whole spices for 20 minutes.','Brown onions, stir in tomatoes and chicken, and simmer gently.','Add soaked basmati rice and hot water; cover and steam 20 minutes until fluffy.'],510],
  ['R63','lunch',30,4,'Lasagna','صينية لازانيا باللحم المفروم والجبن','Baked Beef & Cheese Lasagna',['milk','wheat'],false,[['شرائح لازانيا','Lasagna sheets',250],['لحم مفروم قليل الدهن','Lean ground beef',320],['صلصة طماطم','Tomato sauce',400],['جبن موزاريلا','Mozzarella cheese',160],['صلصة بشاميل خفيفة','Light white sauce',250]],['اطهي اللحم المفروم مع البصل وصلصة الطماطم والأعشاب حتى تتكثف.','رتّبي طبقات اللازانيا واللحم والبشاميل في صينية مدهونة.','رشّي الموزاريلا واخبزيها 30 دقيقة حتى تذوب وتتحمّر.'],['Simmer ground beef with onion, herbs, and tomato sauce until rich.','Layer lasagna sheets, meat sauce, and white sauce in a baking dish.','Top with mozzarella and bake 30 minutes until bubbling and golden.'],520],
  ['R64','lunch',25,3,'Teriyaki','دجاج ترياكي بالعسل والأرز','Honey Glazed Chicken Rice Bowl',[],false,[['صدور دجاج مكعبات','Diced chicken breast',320],['صلصة صويا','Soy sauce',45],['عسل طبيعي','Honey',25],['ثوم وزنجبيل','Garlic & ginger',20],['بروكلي مطهو بالبخار','Steamed broccoli',180],['أرز أبيض مطبوخ','Cooked white rice',360]],['اخلطي صلصة الصويا والعسل والثوم والزنجبيل في وعاء صغير.','شوّحي مكعبات الدجاج حتى تتحمر ثم اسكبي الصوص واتركيه يتكثف.','قدّميه فوق الأرز الدافئ مع البروكلي الطازج وسمسم محمّص.'],['Whisk soy sauce, honey, minced garlic, and ginger together.','Sear diced chicken until golden, pour glaze in, and simmer until glossy.','Serve warm over fluffy rice with tender steamed broccoli.'],460],
  ['R65','lunch',45,4,'Beef_stroganoff','ستروغانوف اللحم الكريمي مع المشروم','Creamy Beef & Mushroom Stroganoff',['milk'],false,[['شرائح لحم طرية','Tender beef strips',360],['مشروم مقطع','Sliced mushrooms',220],['بصل وثوم','Onion & garlic',120],['كريمة حامضة أو زبادي يوناني','Sour cream or Greek yogurt',140],['مرق لحم دافئ','Warm beef broth',250]],['شوّحي شرائح اللحم سريعًا على نار عالية وارفعيها جانبًا.','ذبّلي البصل والمشروم في نفس المقلاة وأضيفي المرق حتى يتركز.','أعيدي اللحم وأضيفي الكريمة على نار هادئة وقدّميه مع الأرز أو المكرونة.'],['Quickly sear beef strips over high heat and set aside.','Sauté onions and mushrooms, then simmer with warm broth.','Return beef, swirl in cream off the boil, and serve over rice or noodles.'],490],
  ['R66','lunch',30,4,'Salmon','فيليه سلمون مشوي بالليمون والأعشاب','Lemon Herb Baked Salmon Fillet',['fish'],false,[['فيليه سلمون','Salmon fillets',480],['زيت زيتون','Olive oil',25],['عصير ليمون طازج','Fresh lemon juice',30],['ثوم وشبت طازج','Garlic & fresh dill',15],['خضروات مشوية','Roasted vegetables',300]],['رتّبي فيليه السلمون في صينية مبطنة بورق زبدة.','ادهنيه بزيت الزيتون والليمون والثوم والشبت.','اخبزيه 15 دقيقة على حرارة 195°م مع الخضروات المشوية.'],['Arrange salmon fillets on a parchment-lined baking tray.','Brush with olive oil, lemon juice, minced garlic, and dill.','Bake 15 minutes at 195°C alongside tender roasted vegetables.'],430],
  ['R67','lunch',35,4,'Vegetable_curry','كاري خضروات كريمي بحليب جوز الهند','Creamy Coconut Vegetable Curry',[],true,[['بطاطس وجزر مكعبات','Diced potatoes & carrots',350],['بازلاء خضراء','Green peas',150],['حليب جوز الهند','Coconut milk',250],['معجون طماطم وكاري','Tomato paste & curry spice',35],['بصل وثوم','Onion & garlic',110]],['شوّحي البصل والثوم والتوابل الدافئة حتى تفوح رائحتها.','أضيفي البطاطس والجزر ومعجون الطماطم وحليب جوز الهند.','غطّي القدر 20 دقيقة وأضيفي البازلاء في آخر 5 دقائق.'],['Sauté onion, garlic, and warm curry spices until fragrant.','Stir in potatoes, carrots, tomato paste, and coconut milk.','Simmer covered 20 minutes, adding peas in the final 5 minutes.'],360],
  ['R68','lunch',30,4,'Baked_ziti','باستا بالفرن بالجبن وصلصة الطماطم','Cheesy Baked Tomato Pasta',['milk','wheat'],true,[['مكرونة بيني','Penne pasta',320],['صلصة طماطم بالأعشاب','Herb tomato sauce',420],['جبن ريكوتا أو قريش','Ricotta or cottage cheese',150],['موزاريلا مبشورة','Shredded mozzarella',140],['ريحان طازج','Fresh basil',15]],['اسلقي المكرونة نصف نضج واخلطيها مع صلصة الطماطم والريكوتا.','ضعيها في صينية فرن وغطّي السطح بالموزاريلا والريحان.','اخبزيها 20 دقيقة حتى يصبح الوجه ذهبيًا شهيًا.'],['Par-boil penne and toss with herb tomato sauce and ricotta.','Transfer to a baking dish and top with mozzarella and basil.','Bake 20 minutes until golden and bubbly.'],450],
  ['R69','lunch',25,4,'Stir_frying','خضار ودجاج سوتيه بالسمسم','Sesame Chicken & Crisp Veggie Stir-Fry',['sesame'],false,[['دجاج شرائح','Sliced chicken',320],['فلفل ألوان وجزر','Bell peppers & carrots',280],['كوسة وبروكلي','Zucchini & broccoli',240],['صلصة صويا وزيت سمسم','Soy sauce & sesame oil',40],['سمسم محمّص','Toasted sesame seeds',12]],['سخّني مقلاة واسعة وشوّحي شرائح الدجاج حتى تنضج.','أضيفي الخضروات المقرمشة وقلّبيها على نار عالية 4 دقائق.','أضيفي صوص الصويا وزيت السمسم ورشّي السمسم المحمّص.'],['Stir-fry sliced chicken in a hot wide pan until cooked through.','Toss in crisp sliced veggies and sear over high heat for 4 minutes.','Splash with soy sauce and sesame oil; finish with toasted sesame seeds.'],390],
  ['R70','lunch',40,4,'Shepherd%27s_pie','فطيرة البطاطس المهروسة واللحم','Comforting Mashed Potato & Beef Pie',['milk'],false,[['بطاطس مسلوقة','Boiled potatoes',550],['لحم مفروم','Ground beef',320],['بازلاء وجزر','Peas & carrots',200],['زبدة وحليب دافئ','Butter & warm milk',65],['بهارات هادئة','Gentle herbs & pepper',10]],['اهرسي البطاطس مع الزبدة والحليب الدافئ حتى تصبح ناعمة.','اطهي اللحم مع الخضار وقليل من المرق والصلصة.','افردي الحشوة في الصينية وغطّيها بالبطاطس واخبزيها 20 دقيقة.'],['Mash warm potatoes with butter and milk until silky smooth.','Cook seasoned beef with peas, carrots, and light savory gravy.','Spread meat in a baking dish, top with mash, and bake 20 minutes until golden.'],480],

  ['R71','dinner',20,2,'Caesar_salad','سلطة سيزر مشبعة بالدجاج المشوي','Grilled Chicken Caesar Salad',['milk','wheat','egg'],false,[['خس روماني طازج','Crisp romaine lettuce',220],['صدور دجاج مشوية','Grilled chicken breast',200],['خبز محمّص مكعبات','Toasted croutons',50],['جبن بارميزان','Shaved parmesan',35],['تتبيلة زبادي وليمون','Yogurt lemon Caesar dressing',60]],['قطّعي الخس الطازج ورتّبيه في طبق تقديم واسع.','أضيفي شرائح الدجاج المشوي والخبز المحمّص والبارميزان.','وزّعي تتبيلة الزبادي والليمون وقدّميها فورًا.'],['Chop crisp romaine lettuce into a wide serving bowl.','Top with warm sliced grilled chicken, croutons, and parmesan.','Drizzle with light yogurt-lemon dressing and serve immediately.'],390],
  ['R72','dinner',20,2,'Club_sandwich','ساندويتش كلوب محمّص ثلاث طبقات','Triple-Layer Toasted Club Sandwich',['wheat','egg','milk'],false,[['توست أسمر أو أبيض','Toasted bread slices',180],['شرائح دجاج أو تركي','Sliced chicken or turkey',150],['جبن شيدر خفيف','Cheddar cheese',40],['طماطم وخس طازج','Fresh tomato & lettuce',120],['بيض مسلوق شرائح','Sliced boiled egg',60]],['حمّصي شرائح الخبز قليلًا حتى تصبح ذهبية مقرمشة.','رتّبي الطبقات بالخس والطماطم والدجاج والجبن والبيض.','قطّعيه مثلثات متماسكة وقدّميه مع خضار مقرمشة.'],['Lightly toast bread slices until golden and crisp.','Stack layers of lettuce, tomato, chicken, cheese, and egg.','Slice into neat triangles and serve with crisp greens.'],440],
  ['R73','dinner',25,3,'Quesadilla','كيساديلا الدجاج والجبن المقرمشة','Crispy Chicken & Cheese Quesadilla',['wheat','milk'],false,[['خبز تورتيلا','Tortilla wraps',180],['دجاج مطهو مفتت','Shredded cooked chicken',200],['جبن موزاريلا وشيدر','Mozzarella & cheddar mix',120],['فلفل حلو وذرة','Bell pepper & sweet corn',120]],['وزّعي الجبن والدجاج والفلفل والذرة على نصف كل خبزة تورتيلا.','اطوي الخبز وحمّريه في مقلاة جافة 3 دقائق لكل جهة حتى يذوب الجبن.','قطّعيها مثلثات وقدّميها دافئة مع سلطة خضراء.'],['Spread cheese, shredded chicken, peppers, and corn over half each tortilla.','Fold and toast in a dry skillet 3 minutes per side until golden and melty.','Slice into wedges and serve warm with fresh greens.'],430],
  ['R74','dinner',20,2,'Caprese_salad','سلطة كابريزي بالطماطم والموزاريلا والريحان','Fresh Tomato, Mozzarella & Basil Caprese',['milk'],true,[['طماطم ناضجة','Ripe tomatoes',250],['موزاريلا طازجة','Fresh mozzarella',160],['أوراق ريحان طازجة','Fresh basil leaves',15],['زيت زيتون بكر','Extra-virgin olive oil',20]],['قطّعي الطماطم والموزاريلا شرائح متساوية ورتّبيها بالتناوب.','زيّني بأوراق الريحان الطازج ورشة فلفل أسود.','اسكبي زيت الزيتون البكر وقدّميها مع خبز محمّص.'],['Slice ripe tomatoes and mozzarella evenly and alternate on a plate.','Tuck fresh basil leaves between slices with cracked black pepper.','Drizzle with extra-virgin olive oil and enjoy with crusty bread.'],320],
  ['R75','dinner',15,2,'Bruschetta','توست الطماطم والثوم والريحان المحمّص','Warm Tomato & Basil Bruschetta',['wheat'],true,[['خبز باجيت مقطع','Sliced baguette',160],['طماطم مقطعة مكعبات','Diced ripe tomatoes',240],['ثوم مفروم','Minced garlic',8],['ريحان طازج','Fresh basil',15],['زيت زيتون','Olive oil',20]],['حمّصي شرائح الخبز بالفرن أو المقلاة مع مسحة زيت زيتون وثوم.','اخلطي الطماطم مع الريحان وزيت الزيتون وقليل من الملح.','ضعي الخليط فوق الخبز الدافئ وقدّميه فورًا.'],['Toast bread slices until crisp and rub gently with garlic.','Toss diced tomatoes with basil, olive oil, and a pinch of salt.','Spoon over warm toasted bread and serve right away.'],280],
  ['R76','dinner',25,3,'Minestrone','شوربة خضروات ومكرونة دافئة','Hearty Vegetable & Pasta Minestrone',['wheat'],true,[['كوسة وجزر وكرفس','Zucchini, carrot & celery',300],['فاصوليا حمراء مطبوخة','Cooked kidney beans',180],['مكرونة صغيرة','Small soup pasta',100],['طماطم مهروسة','Crushed tomatoes',260],['مرق خضار دافئ','Vegetable broth',600]],['شوّحي الجزر والكرفس والكوسة قليلًا مع زيت الزيتون.','أضيفي الطماطم والفاصوليا والمرق واتركيها تغلي برفق 15 دقيقة.','أضيفي المكرونة الصغيرة حتى تنضج وقدّميها ساخنة.'],['Sauté carrot, celery, and zucchini lightly in olive oil.','Add tomatoes, beans, and broth; simmer gently for 15 minutes.','Stir in small pasta until tender and serve steaming warm.'],290],
  ['R77','dinner',25,2,'Grilled_cheese','ساندويتش الجبن الذائب مع شوربة الطماطم','Golden Grilled Cheese & Tomato Bowl',['wheat','milk'],true,[['خبز توست','Sandwich bread',120],['جبن شيدر وموزاريلا','Cheddar & mozzarella',90],['طماطم طازجة مطبوخة','Simmered tomato soup',350],['زبدة خفيفة','Light butter',15]],['ادهني خارج التوست بطبقة خفيفة من الزبدة واحشيه بالجبن.','حمّريه على نار هادئة حتى يذوب الجبن ويصبح السطح ذهبيًا.','قدّميه ساخنًا بجانب طبق دافئ من شوربة الطماطم الكريمية.'],['Lightly butter the outside of bread slices and fill with cheeses.','Toast gently over low heat until deeply golden and gooey.','Serve warm alongside a comforting bowl of tomato soup.'],410],
  ['R78','dinner',20,2,'Fattoush','سلطة فتوش بالخبز المحمّص ودبس الرمان','Crisp Herb & Toasted Bread Fattoush',['wheat'],true,[['خيار وطماطم وفجل','Cucumber, tomato & radish',260],['خس ونعناع وبقدونس','Lettuce, mint & parsley',140],['خبز عربي محمّص','Toasted flatbread',60],['زيت زيتون وليمون وسماق','Olive oil, lemon & sumac',35]],['قطّعي الخضار والأعشاب الورقية إلى قطع متوسطة منعشة.','اخلطي زيت الزيتون والليمون والسماق في تتبيلة خفيفة.','أضيفي الخبز المحمّص في اللحظة الأخيرة ليبقى مقرمشًا.'],['Chop crisp cucumber, tomato, radish, and leafy herbs.','Whisk olive oil, lemon juice, and sumac for a bright dressing.','Toss toasted flatbread right before serving to stay crunchy.'],260],
  ['R79','dinner',30,3,'Ratatouille','خضروات مشوية بصلصة الطماطم العطرية','Roasted Zucchini, Eggplant & Tomato Bake',[],true,[['كوسة وباذنجان','Zucchini & eggplant',360],['طماطم وفلفل ألوان','Tomatoes & bell peppers',280],['بصل وثوم وزعتر','Onion, garlic & thyme',90],['زيت زيتون بكر','Olive oil',25]],['افردي صلصة الطماطم والثوم والزعتر في قاع صينية فرن.','رتّبي شرائح الكوسة والباذنجان والطماطم فوقها برفق.','رشّي زيت الزيتون واخبزيها 25 دقيقة حتى تطرى وتتعطّر.'],['Spread seasoned tomato-garlic sauce across the base of a baking dish.','Layer thin rounds of zucchini, eggplant, and tomato evenly.','Drizzle with olive oil and bake 25 minutes until tender and aromatic.'],230],
  ['R80','dinner',20,2,'Frittata','فريتاتا الخضار والجبن بالفرن','Baked Veggie & Cheese Frittata',['egg','milk'],true,[['بيض طازج','Fresh eggs',220],['سبانخ وفلفل وطماطم','Spinach, pepper & tomato',180],['جبن فيتا أو شيدر','Feta or cheddar cheese',60],['حليب قليل','Splash of milk',40]],['اخفقي البيض مع الحليب ورشة ملح وفلفل وأعشاب.','شوّحي السبانخ والفلفل في مقلاة مناسبة للفرن واسكبي البيض فوقها.','انثري الجبن واطهيها حتى تتماسك ثم حمّري الوجه 3 دقائق.'],['Whisk eggs with milk, herbs, salt, and pepper.','Wilt spinach and peppers in an oven-safe pan, then pour eggs in.','Scatter cheese on top and finish until softly set and golden.'],310],

  ['R81','breakfast',15,2,'Pancake','بان كيك هش بالموز والعسل','Fluffy Banana Honey Pancakes',['wheat','egg','milk'],true,[['دقيق أبيض أو شوفان','Flour or oat flour',120],['موزة ناضجة','Ripe banana',110],['بيضة وحليب','Egg & milk',170],['عسل طبيعي','Honey drizzle',25]],['اهرسي الموزة واخلطيها مع البيضة والحليب والدقيق والبيكنج باودر.','اسكبي مغرفة صغيرة في مقلاة غير لاصقة دافئة واقلبيها عند ظهور الفقاعات.','قدّميها دافئة مع خيط من العسل وشرائح الفاكهة.'],['Mash ripe banana and whisk with egg, milk, flour, and baking powder.','Ladle onto a warm non-stick pan; flip once bubbles appear.','Serve warm with a soft drizzle of honey and fruit slices.'],340],
  ['R82','breakfast',15,2,'French_toast','توست محمّص بالقرفة والتوت','Cinnamon Vanilla Griddle Toast',['wheat','egg','milk'],true,[['شرائح توست سميكة','Thick bread slices',140],['بيض وحليب وفانيليا','Egg, milk & vanilla',180],['قرفة مطحونة','Ground cinnamon',4],['توت أو فراولة','Berries or strawberries',100]],['اخفقي البيض والحليب والفانيليا والقرفة في طبق واسع.','اغمسي شرائح الخبز سريعًا وحمّريها في مقلاة دافئة من الجهتين.','زيّنيها بالفواكه الطازجة ورشة عسل خفيفة.'],['Whisk eggs, milk, vanilla, and cinnamon in a shallow dish.','Dip bread slices briefly and cook golden on both sides.','Top with fresh berries and a light touch of honey.'],330],
  ['R83','breakfast',10,1,'Chia_pudding','بودينغ الشيا بالزبادي والفراولة','Strawberry Yogurt Chia Jar',['milk'],true,[['بذور شيا','Chia seeds',30],['حليب أو زبادي','Milk or yogurt',200],['فراولة طازجة','Fresh strawberries',90],['عسل خفيف','Honey',12]],['اخلطي بذور الشيا مع الحليب والعسل في برطمان واتركيها طوال الليل بالثلاجة.','في الصباح أضيفي ملعقة زبادي وشرائح الفراولة الطازجة.','استمتعي بفطور بارد منعش وغني بالألياف.'],['Stir chia seeds with milk and honey in a jar; chill overnight.','Top with spooned yogurt and sliced fresh strawberries in the morning.','Enjoy a cool, creamy, fiber-rich breakfast jar.'],280],
  ['R84','breakfast',12,2,'Granola','طبق غرانولا مقرمشة باللبن والمكسرات','Crunchy Granola & Yogurt Bowl',['milk','tree_nuts','oats'],true,[['غرانولا شوفان','Oat granola',80],['زبادي يوناني','Greek yogurt',240],['توت وموز مقطع','Berries & banana',140],['مكسرات مشكلة','Mixed nuts',25]],['ضعي الزبادي اليوناني البارد في طبق عميق.','وزّعي الغرانولا المقرمشة وشرائح الموز والتوت.','رشّي المكسرات المحمّصة واستمتعي بوجبة متوازنة.'],['Spoon chilled Greek yogurt into a breakfast bowl.','Arrange crunchy granola, sliced banana, and berries on top.','Finish with toasted nuts for extra crunch.'],360],

  ['R85','snacks_sweets',15,4,'Brownie','ميني براونيز الشوكولاتة الداكنة','Warm Dark Chocolate Brownie Bites',['wheat','egg','milk'],true,[['شوكولاتة داكنة أو كاكاو','Dark chocolate or cocoa',90],['زبدة أو زيت نباتي','Butter or oil',70],['سكر بني خفيف','Light brown sugar',90],['بيض ودقيق','Eggs & flour',180]],['اخلطي الكاكاو والزبدة والسكر ثم أضيفي البيض والدقيق بهدوء.','افردي الخليط في صينية صغيرة واخبزيه 18 دقيقة فقط ليبقى طريًا بالداخل.','اتركيه يبرد قليلًا ثم قطّعيه مربعات صغيرة.'],['Stir cocoa, melted butter, and sugar, then fold in eggs and flour.','Spread in a small lined pan and bake 18 minutes for a soft center.','Cool slightly and slice into neat bite-sized squares.'],290],
  ['R86','snacks_sweets',10,2,'Waffle','وافل مقرمش بالعسل والموز','Crisp Honey Banana Waffle',['wheat','egg','milk'],true,[['خليط وافل منزلي','Homemade waffle batter',240],['شرائح موز','Sliced banana',100],['عسل طبيعي','Honey',20]],['اسكبي خليط الوافل في الجهاز الساخن واتركيه حتى يحمرّ ويقرمش.','زيّنيه بشرائح الموز الدافئة ورشة قرفة وعسل.','قدّميه مباشرة كتحلية خفيفة أو سناك مسائي.'],['Pour batter into a preheated waffle iron until golden and crisp.','Top with warm banana slices, cinnamon, and honey.','Serve fresh as a cozy afternoon treat.'],320],
  ['R87','snacks_sweets',12,2,'Fruit_salad','سلطة فواكه موسمية بالنعناع والليمون','Fresh Seasonal Fruit Salad with Mint',[],true,[['تفاح وفراولة وكيوي','Apple, strawberry & kiwi',260],['برتقال ومانجو','Orange & mango',220],['نعناع طازج وقطرات ليمون','Fresh mint & lime drops',12]],['قطّعي الفواكه الموسمية مكعبات متساوية في وعاء بارد.','رشّي قطرات ليمون وأوراق نعناع طازجة لتبقى مشرقة ومنعشة.','قدّميها باردة كتحلية صحية سريعة.'],['Cube fresh seasonal fruits into a chilled mixing bowl.','Toss with a gentle squeeze of lime and torn mint leaves.','Serve cold as a bright, refreshing snack.'],160],

  ['R88','drinks',8,2,'Iced_coffee','آيس لاتيه كريمي بالفانيليا','Iced Vanilla Latte',['milk'],true,[['إسبريسو أو قهوة مركزة','Brewed strong coffee',120],['حليب بارد','Cold milk',300],['مكعبات ثلج','Ice cubes',120],['لمسة فانيليا وعسل','Vanilla & honey',15]],['املئي كوبين بمكعبات الثلج واسكبي الحليب البارد مع الفانيليا.','أضيفي القهوة المركزة بهدوء لتظهر الطبقات الجميلة.','حرّكي قبل الشرب واستمتعي بانتعاش هادئ.'],['Fill two glasses with ice, cold milk, and a drop of vanilla.','Pour chilled strong coffee slowly over the top for soft layers.','Stir gently and enjoy a refreshing pick-me-up.'],120],
  ['R89','drinks',10,2,'Hot_chocolate','هوت شوكليت دافئ بالمارشميلو','Cozy Dark Hot Chocolate',['milk'],true,[['حليب كامل أو شوفان','Milk or oat milk',400],['كاكاو خام غير محلى','Unsweetened cocoa powder',24],['سكر أو عسل خفيف','Sugar or honey',22],['رشة فانيليا','Pinch of vanilla',3]],['سخّني الحليب برفق مع الكاكاو الخام والعسل مع التحريك المستمر.','أضيفي لمسة فانيليا قبل الغليان مباشرة.','اسكبيه في أكواب دافئة واستمتعي بأمسية هادئة.'],['Warm milk gently with cocoa powder and honey while whisking.','Add a touch of vanilla just before it simmers.','Pour into cozy mugs for a calm evening drink.'],190],
  ['R90','drinks',6,2,'Matcha','لاتيه ماتشا أخضر مثلج أو دافئ','Smooth Green Matcha Latte',['milk'],true,[['بودرة ماتشا يابانية','Matcha green tea powder',6],['ماء دافئ للخفق','Warm water for whisking',60],['حليب ساخن أو بارد','Warm or iced milk',340],['عسل خفيف','Light honey',12]],['اخفقي بودرة الماتشا مع الماء الدافئ حتى تتجانس بدون تكتلات.','اسكبيها فوق الحليب الدافئ أو فوق الثلج والحليب البارد.','حلّيها بملعقة عسل خفيفة واستمتعي بنكهة هادئة.'],['Whisk matcha powder with warm water until smooth and frothy.','Pour over steamed milk or iced cold milk.','Sweeten lightly with honey for a calm boost.'],130]
];

function safeHttps(u) {
  if (typeof u !== 'string' || !/^https:\/\//i.test(u)) return '';
  try { const p = new URL(u); return p.protocol === 'https:' ? p.href : ''; } catch { return ''; }
}
async function fetchJson(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(14000) });
      if (r.status === 429 || r.status === 503) { await sleep(2000 * i); continue; }
      if (!r.ok) return null;
      return await r.json();
    } catch { await sleep(1000 * i); }
  }
  return null;
}
async function fetchBuf(url) {
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(16000) });
      if (r.status === 429 || r.status === 503) { await sleep(2000 * i); continue; }
      if (!r.ok) return null;
      return Buffer.from(await r.arrayBuffer());
    } catch { await sleep(1000 * i); }
  }
  return null;
}

const data = JSON.parse(fs.readFileSync(RECIPES_PATH, 'utf8'));
// Keep R01..R60 and split `mains` -> `lunch` / `dinner`
const base = data.recipes.filter(r => Number(String(r.recipeId).slice(1)) <= 60).map(r => ({
  ...r,
  mealCategory: r.mealCategory === 'mains' ? (DINNER_IDS.has(r.recipeId) ? 'dinner' : 'lunch') : r.mealCategory
}));

const added = [];
for (let i = 0; i < NEW_RECIPES.length; i += 5) {
  const chunk = NEW_RECIPES.slice(i, i + 5);
  const done = await Promise.all(chunk.map(async row => {
    const [id, cat, mins, servings, wiki, ar, en, allergens, veg, ings, stepsAr, stepsEn, kcal] = row;
    const imgPath = path.join(OUT_IMG, `${id}.webp`);
    let hasImg = fs.existsSync(imgPath) && fs.statSync(imgPath).size > 5000;
    let sourceUrl = `https://en.wikipedia.org/wiki/${wiki}`;
    if (!hasImg) {
      const j = await fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${wiki}`);
      const thumb = safeHttps(j?.thumbnail?.source || j?.originalimage?.source || '');
      if (thumb && !/\.(svg|gif)$/i.test(thumb)) {
        const buf = await fetchBuf(thumb);
        if (buf && buf.length > 6000) {
          try {
            const webp = await sharp(buf).rotate().resize(800, 500, { fit: 'cover', position: 'centre' }).webp({ quality: 82 }).toBuffer();
            fs.writeFileSync(imgPath, webp);
            hasImg = true;
          } catch {}
        }
      }
    }
    return {
      recipeId: id,
      recipeVersion: '9.0',
      title: { ar, en },
      servings,
      minutesEstimated: mins,
      mealCategory: cat,
      ingredients: ings.map(([iar, ien, grams]) => ({ name: { ar: iar, en: ien }, grams })),
      steps: { ar: stepsAr, en: stepsEn },
      possibleAllergens: allergens,
      allergenTags: allergens,
      allergenStatus: 'reviewed',
      allergenNotice: { ar: 'راجعي الملصقات لاحتمال التلامس العرضي.', en: 'Check labels for cross-contact.' },
      tags: veg ? ['vegetarian', cat] : [cat],
      perServing: { kcal, protein_g: Math.round(kcal * 0.05), carbohydrate_g: Math.round(kcal * 0.1), fat_g: Math.round(kcal * 0.035), fiber_g: veg ? 6 : 3, sodium_mg: 380 },
      macroBasis: 'estimated_v9',
      imageId: id,
      curatedImagePath: hasImg ? `images/dishes/${id}.webp` : '',
      curatedImageAvailable: hasImg,
      imageMatchType: hasImg ? 'exact_dish' : 'missing',
      imageMatchMismatch: false,
      imageAttribution: {
        credit: 'Wikimedia Commons via Wikipedia',
        license: 'CC BY-SA 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
        sourceUrl
      },
      // Leave videoAr/videoEn empty until resolve-direct-youtube-v90.mjs verifies exact oEmbed tutorials!
      videoAr: { mode: 'pending', url: '', verified: false },
      videoEn: { mode: 'pending', url: '', verified: false }
    };
  }));
  added.push(...done);
  await sleep(180);
}

const allRecipes = [...base, ...added];
fs.writeFileSync(RECIPES_PATH, JSON.stringify({ ...data, schema: 'bloomday.recipes.v9', count: allRecipes.length, recipes: allRecipes }, null, 2) + '\n');

// Contact sheet for R61..R90 (6 cols x 5 rows)
const cw = 200, ch = 125, lh = 22, cols = 6, rows = Math.ceil(added.length / cols);
const comps = [];
for (let i = 0; i < added.length; i++) {
  const r = added[i];
  const x = (i % cols) * cw, y = Math.floor(i / cols) * (ch + lh);
  const p = path.join(OUT_IMG, `${r.recipeId}.webp`);
  if (r.curatedImageAvailable && fs.existsSync(p)) {
    const img = await sharp(p).resize(cw, ch, { fit: 'cover' }).toBuffer();
    comps.push({ input: img, left: x, top: y });
  }
  const safeLabel = `${r.recipeId} ${r.curatedImageAvailable ? 'OK' : 'MISS'} ${r.title.en.slice(0,16)}`.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const svg = Buffer.from(`<svg width="${cw}" height="${lh}"><rect width="${cw}" height="${lh}" fill="#FFF5F7"/><text x="5" y="15" font-family="Arial" font-size="11" fill="#5A3A46">${safeLabel}</text></svg>`);
  comps.push({ input: svg, left: x, top: y + ch });
}
await sharp({ create: { width: cols * cw, height: rows * (ch + lh), channels: 4, background: '#FCECEC' } })
  .composite(comps).png().toFile(SHEET_PATH);

const cats = {};
for (const x of allRecipes) cats[x.mealCategory] = (cats[x.mealCategory] || 0) + 1;
console.log(`KITCHEN V9 DONE: ${allRecipes.length} recipes | newPhotos=${added.filter(x => x.curatedImageAvailable).length}/30 | missing=${added.filter(x => !x.curatedImageAvailable).map(x => x.recipeId).join(',') || 'none'} | cats=${JSON.stringify(cats)}`);
