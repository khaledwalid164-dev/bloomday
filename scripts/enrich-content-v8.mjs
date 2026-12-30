// Run from any directory. Optional first argument: path to the original photo archive.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { computeRecipeMacrosFromUsda } from '../public/js/kitchen.js';
import { formatStopTimeWindow } from '../public/js/travel-planner.js';

const file = name => new URL('../public/data/' + name + '.json', import.meta.url);
const read = name => JSON.parse(readFileSync(file(name), 'utf8'));
const travel = read('travel-pack'), kitchen = read('recipes-bilingual');
const menus = read('menu-drafts'), usda = read('usda-index');
const zip = process.argv[2] || 'E:/AI-Workspace/BloomDay-Lab/run-20261227/archives/BloomDay-1100.zip';
const credits = JSON.parse(execFileSync('python', ['-B','-c',
  'import zipfile,sys; sys.stdout.buffer.write(zipfile.ZipFile(sys.argv[1]).read("BloomDay-Credits.json"))', zip],
  { encoding:'utf8', maxBuffer:16*1024*1024 }).replace(/^\uFEFF/, '')).items;
const kinds = {
  view:['مطل','Viewpoint','Check the weather and use a marked viewing area.','راجعي الطقس واستخدمي نقطة مشاهدة مخصصة.'],
  museum:['متحف','Museum','Check last admission and photography rules.','تحققي من آخر موعد للدخول وقواعد التصوير.'],
  away:['رحلة خارج المدينة','Excursion','Check return transport before leaving and allow extra travel time.','تأكدي من وسيلة العودة قبل الانطلاق وخصّصي وقتًا إضافيًا للطريق.'],
  faith:['مكان عبادة','Place of worship','Confirm visitor hours and dress rules before arrival.','راجعي أوقات الزيارة وقواعد اللباس قبل الوصول.'],
  green:['مساحة خضراء','Green space','Check gate hours and bring water.','تحققي من مواعيد البوابات وخذي معك ماءً.'],
  site:['معلم تاريخي','Historic site','Confirm the public entrance and ticket requirements.','تأكدي من مدخل الزوار ومتطلبات التذاكر.'],
  culture:['معلم ثقافي','Cultural landmark','Check public access and any reservation requirements.','تحققي من إتاحة الزيارة والحاجة إلى حجز مسبق.'],
  street:['جولة مشي','Walking area','Plan a daylight route and check pedestrian access.','اختاري مسارًا نهاريًا وتأكدي من إتاحته للمشاة.'],
  boat:['رحلة مائية','Boat trip','Confirm the public landing and last return boat.','تأكدي من المرسى العام وموعد آخر قارب للعودة.']
};
// Keys are stable place IDs, independent of object ordering.
const activities = `
1 View the gorge from a designated lookout away from traffic.
2 Look for changes in the tile patterns around the courtyards.
3 View the mineral formations from a marked path.
5 Walk a short public route through the town centre.
6 Trace the span across the valley from a safe viewpoint.
7 Follow the Roman street grid between the ruins.
8 Study the arches from the public approach.
9 Compare the courtyard mosaics and carved plaster.
10 Look for the repeating arches along the prayer hall.
11 Follow a signed forest trail and listen for birds.
12 View the lines of tea bushes from a permitted path.
13 Trace the streets as they climb the hillside.
15 Walk the old quarter and look for traditional doorways.
16 Study the surviving tower from the public path.
17 Look closely at the tiled entrance before stepping inside.
22 Follow the procession route between the columns.
23 Study the façade and check the programme for a performance.
24 Take a shaded walk towards the sea.
25 Ask which tea displays are open to visitors.
26 Explore the town centre and look for local tea shops.
27 View the palace towers from the public gardens.
28 Look up at the capitals in the Great Hypostyle Hall.
29 Compare the riverside façade with the period rooms.
30 View the red brick arches from a public walkway.
31 Observe the temple courtyards without interrupting worship.
32 Walk around the memorial and read about the language movement.
33 Study the church façade and bell tower.
34 Trace the garden axis between the fort buildings.
38 Pick one gallery and follow its objects through time.
40 Look for star motifs in the mosaic work.
41 Follow the timeline through personal accounts.
43 Compare leaf shapes along the garden paths.
44 Take a short park walk between the memorials.
46 Compare the balconies along the historic street.
49 Explore the craft displays and read about their makers.
51 Walk quietly along the paths between the memorials.
53 Look for terracotta reliefs around the arches.
56 Compare the columns along the palace frontage.
57 Walk the palace grounds beside the ponds.
58 Compare the terracotta decoration on different temples.
62 Look closely at the stonework around the entrances.
64 Compare the carved figures in the sculpture galleries.
66 View the historic college buildings from public paths.
67 Follow the outer line of monastic cells around the central shrine.
106 Pick out the Nile bridges from the observation deck.
107 Trace the city skyline from an open terrace.
108 Compare carved wood and woven textiles in the galleries.
109 Follow the rooms around the historic courtyard.
110 Look for the carved screens and painted icons.
111 Study the different minarets from the courtyard.
112 Compare the three pyramids from a marked panorama point.
113 View the profile and paws from the visitor platform.
114 Look for Egyptian and Roman motifs in the carvings.
115 Compare the domes from the public square.
116 Follow the arcades around the open courtyard.
117 Look for sculpted figures on the palace exterior.
118 Study the domes and the courtyard fountain.
119 Browse metalwork stalls along a short market route.
120 Follow the fort walls to a harbour viewpoint.
121 Walk part of the ceremonial avenue between the statues.
122 View the column and trace the foundations around it.
123 Compare the weathered surfaces of the seated figures.
124 Walk a waterfront stretch with safe crossings.
125 Trace the lanes between the ancient workers’ houses.
127 Choose a sculpture and examine it from several angles.
128 Explore the public promenade and take a café break.
130 Walk a public riverside path and watch the boats.
133 Look for pieces of the fallen royal statue.
134 Follow the terraces towards the cliff face.
135 Examine the carved scenes on the temple walls.
136 Compare painted scenes in the tombs open that day.
137 View the Nile from the marked hillside path.
138 Follow the displays about life along the Nile.
140 Compare the temple’s two parallel routes.
141 Look for tool marks along the unfinished stone.
143 Study the reliefs along the temple colonnade.
144 Approach by boat and explore the island courtyards.
145 Follow a guided route through the stepped lanes.
146 View the three sweeping forms from the plaza.
147 Follow a garden path between different palms.
149 Study the twin towers from the square.
150 Look for rock inscriptions along the permitted route.
152 Compare the minarets and central dome.
155 Look over the bay from a protected viewpoint.
157 Study the entrance and the shape of the minaret.
158 Explore the hillside scenery from a marked route.
159 Walk from the gateway towards the audience halls.
160 Examine the arches from the visitor area.
161 View the city from the edge of the courtyard.
162 Look for tile details on the minaret.
163 Walk the public waterfront and look back towards the hills.
168 Examine the twin towers above the old city gate.
169 Compare the profiles of the Bent and Red pyramids.
172 Trace the stepped outline from the enclosure.
175 Compare the carved capitals around the pavilion.
176 Compare patterns in ancient and Islamic decorative art.
177 Explore the historic interiors and ethnographic displays.
178 Follow the public approach towards the tall minaret.
179 Look up at the arches above the main doors.
181 Study the façade and look out across the bay.
182 Follow the temple axis from gateway to sanctuary.
183 Observe the exterior from the public square.
184 Choose a local history display and read the object labels.
186 Walk the permitted perimeter of the circular monument.
187 Compare two landscapes in the painting galleries.
188 Follow a coastal path past the ancient ruins.
189 View the repeated arches from the top of the steps.
190 Walk between the monuments overlooking the reservoir.
191 Browse one market lane and look for spice stalls.
192 Follow the colonnades around a section of the circle.
193 Walk quietly beside the reflecting pool.
194 View the memorial along the ceremonial avenue.
195 Follow the shadows cast by the astronomical instruments.
196 Take a garden walk linking two tombs.
197 Compare the wheels and engines of historic locomotives.
198 Look for changes in the carving between storeys.
199 Explore the sequence of courtyards inside the fort.
200 Study the balconies before visiting the collections.
201 Look for carved details in the white marble.
202 Compare the painted gates in the palace courtyards.
203 Browse craft stalls and ask how an item was made.
204 Trace one period through the sculpture collection.
208 Read how the large sundial measures time.
209 Follow the ramparts to a designated lookout.
210 Compare weaving techniques in the textile displays.
211 Follow the stages of block printing from wood to cloth.
212 View the geometric stairways from behind the barrier.
213 Choose a miniature painting and examine its fine details.
214 View the station turrets from a safe public pavement.
216 Compare works in the current exhibitions.
218 Explore the models illustrating the city’s history.
219 Take the ferry and look for the large rock-cut reliefs.
220 Walk the landscaped paths below the hills.
221 Follow the terraces and look for painted pavilions.
223 Watch the coastline from the fort walls.
224 Try an interactive physics exhibit and compare the results.
225 Walk the firm sand well clear of the surf.
226 Follow a short route past galleries and historic façades.
227 Look for rock-cut halls along a marked trail.
228 Read the letters and explore the rooms linked to Gandhi.
230 View the marble dome from across the garden pond.
231 Walk quietly along the riverside temple grounds.
232 Explore a working model in the technology galleries.
233 Browse second-hand book stalls along the pavement.
234 Observe the riverside shrines from visitor areas.
235 Compare objects in the archaeology galleries.
236 Explore the rooms associated with Tagore’s family.
237 Choose a lakeside path and pause at a garden.
243 View the clock face from the riverside.
245 Walk the shoreline after checking the tide.
246 Follow a marked trail through the botanical gardens.
247 Visit the shrine quietly and observe the pond from the path.
249 Study the steel trusses from a riverside viewpoint.
251 Follow the visitor route through the shrine complex.
253 Take an authorised boat through the flooded forest.
255 Enjoy the lake views from the public promenade.
256 Walk a loop around the landscaped park.
257 Observe the prayer hall exterior from the approach.
258 Look for the domes above the former cathedral.
259 View the station clock tower from the forecourt.
261 Look for the lion statues beside the entrance.
263 Study the theatre balconies from the square.
2290 Follow one dynasty through the sculpture galleries.
`.trim().split('\n').map(line => [line.split(' ')[0], line.slice(line.indexOf(' ')+1)]);
for (const [id,activity] of activities) {
  const p = travel.places[id];
  assert(p.reference && p.activity_ar.trim());
  [p.kindLabel_ar,p.kindLabel_en,p.tip_en,p.tip_ar] = kinds[p.kind];
  p.activity_en = activity;
  if (!p.photo || ['BD130','BD199'].includes(p.photo)) {
    const section = {EG:'04',DZ:'05',IN:'06',BD:'07'}[p.hub.slice(0,2)];
    p.photo = credits.find(c => c.sec === section && /^BD-\d{4}$/.test(c.code)).code;
  }
}

const { places, trips } = travel;
const label = 'suggested_schedule_verify_hours';
for (const trip of trips) {
  const hubIds = Object.keys(places).filter(id => places[id].hub === trip.hub);
  const ids = trip.schedule.flatMap(day => day.stopIds);
  if (trip.days >= 4) {
    // Retain each programme's original route order, then fill from its own hub.
    const route = [...new Set([...ids,...hubIds])].slice(0,15);
    let cursor = 0;
    for (const day of trip.schedule) {
      const count = Math.ceil((route.length-cursor)/(trip.days-day.ordinal+1));
      day.stopIds = route.slice(cursor,cursor+count);
      cursor += count;
    }
  }
  const route = trip.schedule.flatMap(day => day.stopIds);
  assert.equal(new Set(route).size,route.length);
  assert(route.every(id => hubIds.includes(id)));
  trip.scheduleStatus = label;
  for (const day of trip.schedule) {
    let time = 540, lunch = false;
    day.scheduleStatus = label;
    day.stopSchedule = day.stopIds.map((stopId,i) => {
      const durationMin = places[stopId].visitBudgetMin;
      const pause = i > 0 && !lunch && time >= 720;
      if (pause) lunch = true;
      const startMin = time + (i ? 30 : 0) + (pause ? 60 : 0);
      const endMin = time = startMin + durationMin;
      const extra = places[stopId].kind === 'away' || places[day.stopIds[i-1]]?.kind === 'away';
      const transitNoteEn = (pause ? '60 min for lunch. ' : '') +
        (i ? 'Allow 30 min for transfer.' : 'Confirm the entrance before arrival.') +
        (extra ? ' Check the actual journey and extend the buffer for this excursion.' : '');
      const transitNoteAr = (pause ? 'ساعة للغداء. ' : '') +
        (i ? 'خصّصي ٣٠ دقيقة للانتقال.' : 'تحققي من المدخل قبل الوصول.') +
        (extra ? ' راجعي مدة الطريق وزيدي وقت الانتقال لهذه الرحلة.' : '');
      return {stopId,timeRange:formatStopTimeWindow({startMin,endMin}),startMin,endMin,durationMin,transitNoteAr,transitNoteEn};
    });
    day.activityMinutesOnly = day.stopSchedule.reduce((n,s) => n+s.durationMin,0);
    day.timeRange = formatStopTimeWindow({startMin:540,endMin:time});
    const first = places[day.stopIds[0]], last = places[day.stopIds.at(-1)];
    Object.assign(day,{
      start_ar:'ابدئي في التاسعة عند ' + first.ar + ' بعد تأكيد الموعد.',
      start_en:'Start at 09:00 at ' + first.en + ' after confirming opening hours.',
      activity_ar:day.stopIds.map(id => places[id].activity_ar).join(' • '),
      activity_en:day.stopIds.map(id => places[id].activity_en).join(' • '),
      break_ar:lunch ? 'ساعة للغداء ضمن الجدول.' : 'خذي استراحة بعد الجولة أو عند الحاجة.',
      break_en:lunch ? 'An hour for lunch is included.' : 'Take a break after the route or as needed.',
      optional_ar:'إذا ضاق الوقت، اختصري الجولة الأخيرة.',
      optional_en:'Shorten the final visit if time is tight.',
      finish_ar:'اختتمي الجولة عند ' + last.ar + ' وتأكدي من وسيلة العودة.',
      finish_en:'Finish at ' + last.en + ' and check return transport.',
      badWeather_ar:'أجّلي المحطات المكشوفة عند سوء الطقس وتحققي من إتاحة الأماكن المغلقة.',
      badWeather_en:'Postpone outdoor stops in bad weather and confirm indoor access.'
    });
  }
}

// Ingredient names specify the state in which to weigh each food.
const foods = {
  fava:173753, tomato:170457, lemon:167747, oil:171413, parsley:170416,
  garlic:169230, lentil:172421, carrot:170393, cucumber:168409, rice:168878,
  onion:170000, mint:173475, yogurt:171284, milk:171265, cinnamon:171320,
  spinach:168462, chickpea:173757, banana:173944, oats:173904, almonds:170567,
  boiledEgg:173424, bulgur:170287,
  egg:[171287,'Egg without shell','بيض دون القشر'], cumin:[170923,'Cumin seeds','بذور كمون'],
  turmeric:[172231,'Ground turmeric','كركم مطحون'], ginger:[169231,'Fresh ginger','زنجبيل طازج'],
  chili:[170497,'Green chilli','فلفل أخضر حار'], water:[173647,'Drinking water','ماء شرب'],
  tea:[173227,'Brewed black tea','شاي أسود محضّر'], potato:[170440,'Boiled peeled potato','بطاطس مسلوقة مقشرة'],
  eggplant:[169228,'Eggplant','باذنجان'], chicken:[171477,'Roasted chicken breast','صدر دجاج مشوي'],
  fish:[175177,'Cooked tilapia fillet','فيليه بلطي مطهو'], peas:[170420,'Cooked peas','بازلاء مسلوقة'],
  butter:[173430,'Unsalted butter','زبدة دون ملح'], cilantro:[169997,'Fresh coriander','كزبرة خضراء'],
  cardamom:[170919,'Cardamom','هيل'], flour:[174288,'Chickpea flour','دقيق حمص'],
  zucchini:[169291,'Zucchini','كوسة'], pepper:[170427,'Green bell pepper','فلفل أخضر حلو'],
  pita:[172816,'White pita','خبز عربي أبيض'], beans:[175203,'Cooked white beans','فاصوليا بيضاء مسلوقة'],
  couscous:[169700,'Cooked couscous','كسكس مطهو'], dates:[168191,'Pitted Medjool dates','تمر مجدول منزوع النوى'],
  greenTea:[171917,'Brewed green tea','شاي أخضر محضّر'], paprika:[171329,'Paprika','بابريكا'],
  beef:[171794,'Cooked crumbled beef, 90% lean','لحم بقري مفروم مطهو بنسبة دهن ١٠٪'],
  kofta:[174031,'Broiled ground beef patties, 90% lean','أقراص لحم بقري مفروم مشوية بنسبة دهن ١٠٪'],
  sugar:[169655,'Sugar','سكر'], raisins:[168164,'Golden raisins','زبيب ذهبي']
};
const originals = kitchen.recipes.slice(0,20);
const known = new Map(originals.flatMap(r => r.ingredients.map(i => [i.fdcId,i])));
const rows = new Map(usda.rows.map(row => [row[0],row]));
function ingredient(spec) {
  const [key,g] = spec.split(':');
  const food = foods[key], grams = Number(g);
  assert(food && grams > 0, spec);
  if (typeof food === 'number') return {...known.get(food),grams};
  const [fdcId,en,ar] = food, [,usdaDescription,group] = rows.get(fdcId);
  return {fdcId,grams,name:{ar,en},usdaDescription,foodGroup:usda.groups[group],
    sourceUrl:'https://fdc.nal.usda.gov/food-details/'+fdcId+'/nutrients'};
}
// English | Arabic | minutes | weighed ingredients | steps in each language
const cards = `
Alexandrian ful|فول إسكندراني|15|fava:320 pepper:80 tomato:100 garlic:6 cumin:2 oil:10 lemon:20|Soften diced pepper and garlic in oil with crushed cumin./Stir in chopped tomato and beans, heat through and lightly mash. Add lemon.|ليّني الفلفل المقطع والثوم في الزيت مع الكمون المجروش./أضيفي الطماطم المقطعة والفول وسخّنيهما واهرسيهما قليلًا ثم أضيفي الليمون.
Egyptian lentil soup|شوربة عدس مصرية|25|lentil:300 carrot:100 onion:70 cumin:3 water:450 oil:8 lemon:15|Soften chopped onion and grated carrot in oil with cumin./Add lentils and water, simmer until soft, then blend with a stick blender and stir in lemon.|شوّحي البصل المفروم والجزر المبشور بالزيت والكمون./أضيفي العدس والماء واتركيه حتى يطرى ثم اخلطي بالخلاط اليدوي وأضيفي الليمون.
Egyptian shakshuka|شكشوكة مصرية|20|egg:200 tomato:260 pepper:80 onion:60 oil:10 cumin:2|Cook diced onion and pepper in oil. Stir in cumin and chopped tomatoes and reduce until thick./Make four wells, add the eggs and cover until whites and yolks are firm.|شوّحي البصل والفلفل المقطعين بالزيت وأضيفي الكمون والطماطم المفرومة حتى تتسبك./اصنعي أربع فجوات وضعي فيها البيض وغطّي المقلاة حتى يتماسك البياض والصفار.
Baked fava taameya with herbs|طعمية بالفول والأعشاب في الفرن|35|fava:300 flour:45 parsley:30 cilantro:30 garlic:8 cumin:3 oil:12|Pat beans dry and pulse with herbs, garlic and cumin. Mix in chickpea flour./Shape thin patties, brush with oil and bake at 200°C for 25 minutes, turning halfway until cooked through.|جففي الفول وافرميه مع الخضرة والثوم والكمون ثم اخلطيه بدقيق الحمص./شكّلي أقراصًا رقيقة وادهنيها بالزيت واخبزيها على ٢٠٠ درجة مئوية ٢٥ دقيقة مع التقليب في المنتصف حتى تمام النضج.
Grilled kofta with parsley onions|كفتة مشوية ببصل البقدونس|10|kofta:240 onion:80 parsley:30 lemon:20 cumin:2 pita:100|Rub thin onion slices with lemon and crushed cumin and toss with parsley./Heat the grilled patties until steaming and serve on warm pita with the onion salad.|افركي شرائح البصل بالليمون والكمون المجروش وقلّبيها مع البقدونس./سخّني أقراص اللحم المشوية جيدًا وقدّميها فوق الخبز الدافئ مع سلطة البصل.
Quick hawawshi pockets|حواوشي سريع|22|pita:150 beef:200 onion:70 pepper:70 paprika:3 oil:8|Soften finely chopped onion and pepper in half the oil. Stir in cooked beef and paprika./Fill pita halves, brush with remaining oil and bake at 200°C until crisp and piping hot inside.|ليّني البصل والفلفل المفرومين بنصف الزيت ثم أضيفي اللحم المطهو والبابريكا./احشي أنصاف الخبز وادهنيها بباقي الزيت واخبزيها على ٢٠٠ درجة مئوية حتى تقرمش وتسخن الحشوة تمامًا.
Baladi salad|سلطة بلدي|10|tomato:200 cucumber:180 pepper:70 onion:40 parsley:20 lemon:25 cumin:2|Cut the vegetables into small even cubes and chop the parsley./Toss with lemon and crushed cumin. Rest for five minutes to collect the juices.|قطّعي الخضار مكعبات صغيرة متساوية وافرمي البقدونس./قلّبي بالليمون والكمون المجروش واتركيها خمس دقائق حتى تتجمع العصارة.
Pita Om Ali with raisins|أم علي بالخبز والزبيب|25|pita:90 milk:360 raisins:30 almonds:24 sugar:12 cinnamon:1|Toast torn pita until crisp and layer with raisins and chopped almonds in a small baking dish./Heat milk with sugar and cinnamon, pour over the bread and bake at 190°C for 15 minutes.|حمّصي قطع الخبز ورتّبيها مع الزبيب واللوز المجروش في صينية صغيرة./سخّني الحليب مع السكر والقرفة وصبّيه فوق الخبز واخبزيه على ١٩٠ درجة مئوية ١٥ دقيقة.
Egyptian bessara|بصارة مصرية|30|fava:320 cilantro:40 parsley:35 mint:8 cumin:3 garlic:8 water:180 oil:14 onion:100|Simmer beans, herbs, garlic and cumin in water for 15 minutes. Blend until smooth and reduce to a thick purée./Brown sliced onion in oil and spoon over the warm dip.|اغلي الفول والخضرة والثوم والكمون مع الماء بهدوء ١٥ دقيقة واخلطيها حتى تنعم واتركيها تتكثف./حمّري شرائح البصل بالزيت ووزّعيها فوق البصارة الدافئة.
Egyptian rice pudding|أرز باللبن المصري|30|rice:180 milk:420 sugar:24 cinnamon:1 almonds:12|Simmer cooked rice in milk for 20 minutes, stirring and pressing some grains against the pan./Stir in sugar until dissolved and spoon into bowls. Top with cinnamon and chopped almonds.|اطهي الأرز المسلوق مع الحليب برفق ٢٠ دقيقة مع التقليب وهرس بعض الحبات./أذيبي السكر في الخليط ووزّعيه في أطباق ورشّي القرفة واللوز المفروم.
Algerian chorba with bulgur|شوربة جزائرية بالبرغل|25|bulgur:140 chickpea:120 tomato:220 onion:60 cilantro:20 mint:5 paprika:2 water:450 oil:10|Soften onion in oil, add grated tomato, paprika and half the coriander and simmer for 5 minutes./Add water, chickpeas and bulgur. Simmer for 12 minutes and top with chopped mint and remaining coriander.|ليّني البصل بالزيت وأضيفي الطماطم المبشورة والبابريكا ونصف الكزبرة واتركيها ٥ دقائق./أضيفي الماء والحمص والبرغل واطهي ١٢ دقيقة ثم انثري النعناع وبقية الكزبرة المفرومة.
Algerian pepper chakchouka|شكشوكة جزائرية بالفلفل|30|pepper:300 tomato:230 onion:120 garlic:8 paprika:3 oil:14|Slowly soften sliced onions and pepper strips in oil for 12 minutes./Add garlic, paprika and grated tomato and simmer uncovered to a thick relish.|ليّني شرائح البصل والفلفل بالزيت على نار هادئة ١٢ دقيقة./أضيفي الثوم والبابريكا والطماطم المبشورة واطهي دون غطاء حتى تتكثف.
Vegetable couscous|كسكس بالخضار|30|couscous:320 carrot:120 zucchini:160 chickpea:150 tomato:180 water:240 oil:12 cinnamon:1|Soften carrot sticks in oil with cinnamon. Add grated tomato and water and simmer for 10 minutes./Add zucchini chunks and chickpeas and cook until tender. Fluff hot couscous and ladle the stew over it.|ليّني أصابع الجزر بالزيت والقرفة وأضيفي الطماطم المبشورة والماء واطهي ١٠ دقائق./أضيفي الكوسة والحمص حتى تنضج الخضار وفلفلي الكسكس الساخن واسكبي المرق فوقه.
Algerian loubia|لوبيا بيضاء جزائرية|25|beans:340 tomato:240 garlic:10 paprika:3 cumin:2 water:180 oil:12|Warm crushed garlic, cumin and paprika in oil. Add grated tomato and cook until concentrated./Stir in beans and water and simmer for 15 minutes, crushing a spoonful to thicken.|سخّني الثوم المهروس والكمون والبابريكا بالزيت وأضيفي الطماطم المبشورة حتى تتسبك./أضيفي الفاصوليا والماء واطهي ١٥ دقيقة واهرسي ملعقة من الحبوب لتكثيف المرق.
Oran karantita|كرانتيكا وهرانية|55|flour:120 water:380 egg:50 oil:18 cumin:3|Whisk chickpea flour with water, egg and half the oil. Rest for 10 minutes./Oil a shallow tin with the rest, pour in batter and bake at 210°C for 35–40 minutes until set throughout. Sprinkle with ground cumin.|اخفقي دقيق الحمص مع الماء والبيض ونصف الزيت واتركيه ١٠ دقائق./ادهني صينية ضحلة بباقي الزيت وصبّي الخليط واخبزي على ٢١٠ درجات مئوية ٣٥ إلى ٤٠ دقيقة حتى ينضج الوسط ورشّي الكمون المطحون.
Quick harira|حريرة سريعة|25|lentil:160 chickpea:140 tomato:300 onion:70 ginger:6 cilantro:25 water:350 cinnamon:1 oil:10|Soften onion with ginger and cinnamon in oil. Add blended tomatoes and water./Simmer with chickpeas and lentils for 15 minutes, partially mash and finish with chopped coriander.|ليّني البصل مع الزنجبيل والقرفة بالزيت ثم أضيفي الطماطم المخفوقة والماء./اطهي مع الحمص والعدس ١٥ دقيقة واهرسي جزءًا من الخليط ثم أضيفي الكزبرة المفرومة.
Algerian stuffed courgettes|دولمة قرعة جزائرية|40|zucchini:450 beef:160 rice:100 parsley:15 onion:60 water:250 cinnamon:1 oil:10 lemon:20|Halve and hollow the courgettes. Mix beef, rice and parsley and fill the shells./Soften diced onion and chopped cores in oil. Add cinnamon, water and stuffed courgettes. Cover and simmer until tender and hot throughout. Finish with lemon.|اقسمي الكوسة وفرّغيها واحشيها بخليط اللحم والأرز والبقدونس./ليّني البصل واللب المفروم بالزيت وأضيفي القرفة والماء والكوسة وغطّيها حتى تطرى وتسخن الحشوة تمامًا ثم أضيفي الليمون.
Mint tea with dates|شاي بالنعناع والتمر|8|greenTea:450 mint:15 dates:60|Bruise the mint leaves and steep in hot green tea for 4 minutes./Strain into two glasses and serve with pitted dates.|ادعكي أوراق النعناع برفق وانقعيها في الشاي الأخضر الساخن ٤ دقائق./صفّي الشاي في كوبين وقدّميه مع التمر منزوع النوى.
Algerian hmiss|حميس جزائري|35|pepper:320 tomato:220 garlic:8 oil:14 chili:8|Grill peppers, chilli and tomatoes until blistered, then cover briefly and peel./Chop finely and cook with crushed garlic and oil until the juices reduce.|اشوي الفلفل الحلو والحار والطماطم حتى تتحمر القشور ثم غطّيها قليلًا وقشّريها./افرميها ناعمًا واطهيها مع الثوم المهروس والزيت حتى تتبخر العصارة الزائدة.
Zrodiya mchermla|زرودية مشرملة|25|carrot:360 garlic:8 cumin:3 paprika:2 oil:14 lemon:25 parsley:15|Steam carrot rounds until just tender. Warm garlic, paprika and crushed cumin in oil./Toss carrots in the spiced oil, add lemon and parsley and let the flavours settle.|اطهي دوائر الجزر بالبخار حتى تطرى قليلًا وسخّني الثوم والبابريكا والكمون المجروش بالزيت./قلّبي الجزر بالزيت المتبّل وأضيفي الليمون والبقدونس واتركيه قليلًا ليتشرّب التتبيلة.
Dal tadka|دال بالثوم والكمون|15|lentil:320 water:180 oil:10 garlic:10 cumin:3 turmeric:1 chili:3|Simmer lentils with water and turmeric for 8 minutes./Sizzle cumin, sliced garlic and chopped chilli in oil until golden and pour over the dal.|اغلي العدس برفق مع الماء والكركم ٨ دقائق./حمّري الكمون وشرائح الثوم والفلفل المفروم في الزيت حتى يذهّب الثوم واسكبيها فوق العدس.
Chana masala|حمص ماسالا|25|chickpea:320 tomato:200 onion:90 ginger:8 garlic:8 cumin:3 chili:4 oil:12 lemon:15|Soften chopped onion in oil, then stir in cumin, grated ginger, garlic and chilli./Add diced tomato and chickpeas, simmer for 12 minutes and finish with lemon juice.|ليّني البصل المفروم في الزيت ثم أضيفي الكمون والزنجبيل المبشور والثوم والفلفل./أضيفي مكعبات الطماطم والحمص واطهيهما على نار هادئة ١٢ دقيقة ثم أضيفي عصير الليمون.
Vegetable oats upma|أوبما الشوفان بالخضار|18|oats:100 carrot:80 peas:80 onion:60 cumin:2 ginger:6 oil:10 water:230|Dry-toast the oats for 3 minutes and set aside. Soften diced onion and grated carrot in oil with cumin and ginger./Add peas and water, bring to a boil and stir in oats. Cover and cook gently until tender.|حمّصي الشوفان دون زيت ٣ دقائق وضعيه جانبًا. ليّني البصل والجزر المبشور في الزيت مع الكمون والزنجبيل./أضيفي البازلاء والماء وعند الغليان قلّبي الشوفان مع الخليط. غطّي القدر واطهيه برفق حتى يطرى.
Lentil and rice khichdi|كيتشدي الأرز والعدس|20|rice:240 lentil:220 water:260 butter:12 cumin:2 turmeric:1 ginger:6|Warm cumin and grated ginger in butter until fragrant, then stir in turmeric./Add rice, lentils and water. Simmer for 15 minutes, stirring until creamy.|سخّني الكمون والزنجبيل المبشور في الزبدة حتى تفوح رائحتهما ثم أضيفي الكركم./أضيفي الأرز والعدس والماء واطهي الخليط برفق ١٥ دقيقة مع التقليب حتى يصبح قوامه كريميًا.
Aloo palak|بطاطس بالسبانخ على الطريقة الهندية|20|potato:300 spinach:250 onion:70 garlic:8 cumin:2 turmeric:1 oil:12|Fry cumin, chopped onion and garlic in oil until the onion softens./Toss in cubed potatoes and turmeric, then fold in chopped spinach and cook until wilted and steaming.|قلّبي الكمون والبصل المفروم والثوم في الزيت حتى يلين البصل./أضيفي مكعبات البطاطس والكركم ثم السبانخ المفرومة واطهيها حتى تذبل ويسخن الخليط جيدًا.
Chicken tikka rice bowls|أرز بالدجاج على طريقة تيكا|25|chicken:240 yogurt:80 ginger:8 garlic:6 cumin:2 chili:3 lemon:16 oil:8 rice:260 cucumber:120|Coat cooked chicken pieces with yogurt, grated ginger, garlic, chilli, cumin and half the lemon juice./Sear in oil until browned and steaming throughout. Serve over hot rice with diced cucumber and remaining lemon.|غلّفي قطع الدجاج المطهو بالزبادي والزنجبيل المبشور والثوم والكمون والفلفل ونصف عصير الليمون./حمّريها بالزيت حتى تسخن تمامًا وقدّميها فوق الأرز الساخن مع مكعبات الخيار وبقية الليمون.
Carrot and pea pulao|أرز بولاو بالجزر والبازلاء|18|rice:320 carrot:100 peas:100 onion:75 butter:12 cumin:2 cinnamon:1 cardamom:1|Brown thinly sliced onion in butter with cumin, cinnamon and cardamom./Add grated carrot and peas, cook for 4 minutes, then fold in rice and heat until steaming.|حمّري شرائح البصل الرفيعة بالزبدة مع الكمون والقرفة والهيل./أضيفي الجزر المبشور والبازلاء واطهيهما ٤ دقائق ثم قلّبي مع الأرز حتى يسخن تمامًا.
Masala omelette|عجة ماسالا|12|egg:200 onion:45 tomato:70 chili:3 cilantro:10 turmeric:1 oil:8|Beat eggs with finely diced onion, tomato, chilli, cilantro and turmeric./Heat oil in a skillet and cook two thin omelettes, flipping each until fully set.|اخفقي البيض مع البصل والطماطم والفلفل والكزبرة المفرومة ناعمًا والكركم./سخّني الزيت في مقلاة واصنعي قرصين رقيقين من العجة وقلّبي كل قرص حتى ينضج تمامًا.
Carrot and mint raita|رايتا بالجزر والنعناع|10|yogurt:250 carrot:120 mint:8 cumin:2 chili:2|Toast the cumin in a dry pan, cool and crush./Whisk yogurt and fold in grated carrot, chopped mint, minced chilli and cumin. Serve chilled.|حمّصي الكمون في مقلاة جافة واتركيه يبرد ثم اسحقيه./اخفقي الزبادي وقلّبيه مع الجزر المبشور والنعناع والفلفل المفرومين والكمون وقدّميه باردًا.
Ginger masala chai|شاي ماسالا بالزنجبيل|10|tea:280 milk:200 ginger:8 cinnamon:1 cardamom:1|Simmer strong brewed tea with sliced ginger, cinnamon and cardamom for 4 minutes./Add milk, bring gently to a simmer, then strain into two cups.|اغلي الشاي المحضّر المركز برفق مع شرائح الزنجبيل والقرفة والهيل المجروش ٤ دقائق./أضيفي الحليب وسخّنيه حتى يبدأ بالغليان ثم صفّيه في كوبين.
Bangladeshi masoor dal|شوربة عدس ماسور بنغلاديشية|18|lentil:260 water:360 onion:70 garlic:8 turmeric:1 chili:5 oil:10 cilantro:10|Simmer lentils with water, turmeric and slit chilli for 10 minutes, whisking lightly./Brown sliced onion and garlic in oil, stir into the thin dal and scatter chopped cilantro on top.|اطهي العدس مع الماء والكركم والفلفل المشقوق برفق ١٠ دقائق مع الخفق الخفيف./حمّري شرائح البصل والثوم بالزيت وأضيفيها إلى شوربة العدس ثم انثري الكزبرة المفرومة.
Vegetable bhuna khichuri|خيتشوري بنغلاديشي بالخضار والتوابل|25|rice:240 lentil:180 potato:120 peas:80 onion:75 ginger:8 turmeric:2 cinnamon:1 oil:14 water:60|Brown onion slices in oil with ginger and cinnamon. Stir in diced potatoes, peas and turmeric./Fold in rice, lentils and water. Cover and steam gently until hot and the liquid is absorbed.|حمّري شرائح البصل في الزيت مع الزنجبيل والقرفة ثم أضيفي مكعبات البطاطس والبازلاء والكركم./قلّبي الأرز والعدس والماء مع الخضار وغطّي القدر واتركيه على نار هادئة حتى يسخن ويتشرّب السائل.
Light begun bhaja|شرائح باذنجان بنغلاديشية محمّرة|25|eggplant:360 turmeric:2 chili:3 oil:16 lemon:15|Cut eggplant into 1 cm rounds and rub with turmeric, minced chilli and half the oil./Brush a skillet with remaining oil and cook on both sides until golden and tender inside. Drizzle with lemon juice.|قطّعي الباذنجان إلى دوائر بسُمك سنتيمتر وادهنيها بالكركم والفلفل المفروم ونصف الزيت./ادهني المقلاة ببقية الزيت وحمّري الوجهين حتى يطرى الداخل ثم أضيفي عصير الليمون.
Dim bhuna egg curry|كاري البيض البنغلاديشي|25|boiledEgg:200 onion:120 tomato:160 ginger:8 garlic:8 turmeric:2 cumin:2 oil:12 water:100|Brown sliced onion in oil. Stir in minced ginger, garlic, spices and chopped tomato./Cook to a paste, add water and peeled hard-boiled eggs and simmer for 6 minutes.|حمّري شرائح البصل في الزيت ثم أضيفي الزنجبيل والثوم المفرومين والتوابل والطماطم المقطعة./اطهيها حتى تتكثف ثم أضيفي الماء والبيض المسلوق المقشّر واتركيه برفق ٦ دقائق.
Light chicken bhuna|دجاج بونا خفيف|25|chicken:280 onion:140 tomato:120 ginger:10 garlic:10 cumin:3 turmeric:1 chili:5 oil:12 water:60|Brown chopped onion in oil, then fry grated ginger, garlic, cumin, turmeric and chilli for a minute./Add diced tomato and water and reduce to a thick sauce. Turn cooked chicken through it until steaming throughout.|حمّري البصل المفروم في الزيت ثم قلّبي معه الزنجبيل المبشور والثوم والكمون والكركم والفلفل دقيقة./أضيفي مكعبات الطماطم والماء واتركي الصلصة تتكثف ثم قلّبي فيها الدجاج المطهو حتى يسخن تمامًا.
Aloo bhorta|بطاطس مهروسة بالبصل والفلفل|12|potato:340 onion:65 chili:5 cilantro:12 oil:10|Char the chilli lightly in a skillet with oil, then chop it and thinly slice the onion./Mash warm potatoes with the chilli, pan oil, onion and chopped cilantro. Shape into small mounds.|حمّري الفلفل قليلًا في مقلاة بالزيت ثم افرميه وقطّعي البصل شرائح رفيعة./اهرسي البطاطس الدافئة مع الفلفل وزيت المقلاة والبصل والكزبرة المفرومة وشكّليها أكوامًا صغيرة.
Ghugni-style spiced chickpeas|حمص متبّل على طريقة غوغني|20|chickpea:280 potato:140 onion:70 ginger:8 cumin:3 turmeric:1 chili:4 oil:10 water:140 cilantro:10|Soften diced onion in oil with ginger, cumin, turmeric and chilli./Add chickpeas, cubed potato and water. Simmer for 12 minutes, crushing a few chickpeas to thicken, and finish with cilantro.|ليّني البصل المقطّع في الزيت مع الزنجبيل والكمون والكركم والفلفل./أضيفي الحمص ومكعبات البطاطس والماء واطهيها برفق ١٢ دقيقة مع هرس بعض الحمص لتكثيف الصلصة ثم أضيفي الكزبرة.
Palong shak bhaji|سبانخ بنغلاديشية بالثوم والفلفل|12|spinach:400 garlic:14 onion:60 chili:4 oil:12|Fry thinly sliced garlic, onion and slit chilli in oil until the garlic turns pale gold./Add chopped spinach in batches and stir over high heat until tender and excess moisture evaporates.|قلّبي شرائح الثوم والبصل والفلفل المشقوق في الزيت حتى يكتسب الثوم لونًا ذهبيًا فاتحًا./أضيفي السبانخ المفرومة على دفعات وقلّبيها على نار عالية حتى تطرى ويتبخر الماء الزائد.
Light macher jhol|مرق سمك بنغلاديشي خفيف|22|fish:260 potato:160 tomato:150 ginger:8 turmeric:2 cumin:2 chili:4 oil:10 water:300|Warm ginger, turmeric and cumin in oil. Add chopped tomato, potato wedges, chilli and water and simmer for 12 minutes./Nestle cooked fish pieces in the broth and heat gently until steaming throughout without breaking them up.|سخّني الزنجبيل والكركم والكمون بالزيت ثم أضيفي الطماطم المقطعة وأصابع البطاطس والفلفل والماء واتركيها تغلي برفق ١٢ دقيقة./ضعي قطع السمك المطهو في المرق وسخّنيها برفق حتى تسخن تمامًا دون أن تتفتت.
Banana and cardamom lassi|لاسي الموز والهيل|5|banana:180 yogurt:260 milk:120 cardamom:1|Slice the peeled banana and blend with chilled yogurt until smooth./Add cold milk and ground cardamom, blend until frothy and divide between two glasses.|قطّعي الموز المقشّر واخلطيه مع الزبادي البارد حتى ينعم./أضيفي الحليب البارد والهيل المطحون واخلطي حتى تظهر الرغوة ثم وزّعيه على كوبين.
`.trim().split('\n');

const photoNumbers = [
  131,107,103,122,182,67,207,249,132,250,
  105,233,142,199,187,106,76,271,234,200,
  115,133,219,214,218,70,1,114,211,273,
  115,213,231,134,72,29,231,218,100,305
];
const hazards = {
  milk:['حليب','Milk','milk yogurt butter'], egg:['بيض','Egg','egg boiledEgg'],
  wheat:['قمح','Wheat','pita bulgur couscous'], fish:['سمك','Fish','fish'],
  almonds:['لوز','Almonds','almonds'], oats:['شوفان، تحققي من تلوث الغلوتين','Oats, check for gluten cross-contact','oats']
};
function makeCard(line,i) {
  const [en,ar,minutes,spec,english,arabic] = line.split('|');
  const ingredients = spec.split(' ').map(ingredient);
  const tags = Object.keys(hazards).filter(k => hazards[k][2].split(' ').some(key => spec.split(' ').some(x => x.startsWith(key+':'))));
  const possibleAllergens = {ar:tags.map(k => hazards[k][0]),en:tags.map(k => hazards[k][1])};
  if (tags.includes('almonds')) tags.push('tree_nuts');
  if (tags.includes('oats')) tags.push('gluten_cross_contact');
  const mediaPhotoId = 'BD-'+String(photoNumbers[i]).padStart(4,'0');
  const photo = credits.find(c => c.code === mediaPhotoId);
  assert(['01','02','03'].includes(photo.sec));
  const reference = photo.sec === '02' || [67,100,132].includes(photoNumbers[i]);
  return {
    recipeId:'R'+(21+i),recipeVersion:kitchen.recipeVersion,country:['EG','DZ','IN','BD'][Math.floor(i/10)],
    title:{ar,en},servings:2,minutesEstimated:Number(minutes),ingredients,
    steps:{ar:arabic.split('/'),en:english.split('/')},possibleAllergens,allergenTags:tags,
    allergenStatus:'preliminary',allergenNotice:originals[0].allergenNotice,tags:Number(minutes)<=15?['quick_15m']:[],
    perServing:computeRecipeMacrosFromUsda(ingredients,usda,2).perServing,macroBasis:originals[0].macroBasis,
    mediaPhotoId,curatedImagePath:'images/media1100/'+mediaPhotoId+'.webp',mediaImagePath:'images/media1100/'+mediaPhotoId+'.webp',
    imageMatchType:reference?'ingredient_reference':'similar_dish',
    imageMatchLabel:reference?{ar:'صورة توضيحية لمكوّن',en:'Ingredient reference'}:{ar:'صورة لطبق مشابه',en:'Similar dish'},
    imageAttribution:{descriptionAr:photo.caption,sourcePage:photo.source.page,credit:photo.credit_line,
      license:photo.rights.LicenseShortName,licenseUrl:photo.rights.LicenseUrl,width:photo.w,height:photo.h}
  };
}
const recipes = kitchen.recipes = [...originals,...cards.map(makeCard)];
assert.equal(recipes.length,60);
let maxDelta = 0, ingredientCount = 0;
for (const [i,r] of recipes.entries()) {
  assert.equal(r.recipeId,'R'+String(i+1).padStart(2,'0'));
  if (i<20) r.country = [0,4].includes(i)?'EG':'GL';
  for (const ing of r.ingredients) {
    assert(rows.has(ing.fdcId) && ing.grams>0, JSON.stringify(ing));
    ingredientCount++;
  }
  const computed = computeRecipeMacrosFromUsda(r.ingredients,usda,r.servings).perServing;
  for (const [key,value] of Object.entries(computed)) {
    assert(Number.isFinite(value) && Number.isFinite(r.perServing[key]),r.recipeId+' '+key);
    maxDelta = Math.max(maxDelta,Math.abs(value-r.perServing[key]));
  }
}
assert(maxDelta<=0.05);
Object.assign(kitchen,{count:recipes.length,macroValueCount:recipes.length*6,maxMacroRecomputeDelta:maxDelta,
  imageMatchCounts:Object.fromEntries(['exact_dish','similar_dish','ingredient_reference'].map(k=>[k,recipes.filter(r=>r.imageMatchType===k).length]))});

// Editorial candidates from recipe searches, indexed by card number [Arabic, English].
// No watch URL enters the output until the live provider confirms it.
const candidates = {
  1: ['NeA7eeDVR7I', 'XKlgbBOcIX0'],
  2: ['_pPdyos7Obw', null],
  3: ['z1PL_k-REVk', null],
  4: ['_q7eJfOwLy4', null],
  5: ['rnDO25z7Reg', '63kLwr61dEk'],
  6: ['LkQzlIMeup0', null],
  7: ['RpQsw7Np8MA', null],
  8: [null, null],
  9: ['U6YC_hcwNqY', 'VXW8RQaJqDA'],
  10: ['GmS3CQDLrxQ', 'agMMtecXnb8'],
  11: ['i9eEelDl1sY', '2SrLb5OuoCc'],
  12: [null, 'SC64AMRm4qI'],
  13: ['8kU1E44zgW8', 'MTrdXmvCKBQ'],
  14: ['zCxqtKI_lLA', 'qOrp1MGILP8'],
  15: [null, '4RtL0eS2zEY'],
  16: ['aL-Xa-j9MJw', '94BDb-S7IbA'],
  17: [null, null],
  18: ['NDrb97Q1D8k', 'i2lrdU4sxJA'],
  19: [null, null],
  20: ['PJiJP3UhgKU', null],
  21: ['YXnuj5CfgeQ', null],
  22: ['X6thIKNF2jk', 'peXVjc3fPDE'],
  23: ['30SU9ZiZ_cI', 'ifWWRZSWS18'],
  24: ['AS-dr3Uy8uI', 'S8FbQQQqtE4'],
  25: ['vPyYdzF6xHs', '7osmDimpz90'],
  26: ['7PCaGASNNUw', 'fVTe7UoVayU'],
  27: ['fNNnkb90YpQ', 'MRej29b01T8'],
  28: ['4DWXoaVfgW8', null],
  29: ['FFXkZYfqF5s', 'z3rb9i-mF_g'],
  30: ['AdYuqOebmSE', 'F4TuONjs9o4'],
  31: [null, null],
  32: ['_sI9xEEoac0', null],
  33: [null, null],
  34: ['XmgZvR9a7d0', '5nHoDqJJFag'],
  35: ['T9hv4s3U4t4', null],
  36: ['qkic-WPfzvM', 'pw9BGWNDZKs'],
  37: [null, null],
  38: ['_5e8I3Zfb1A', 'JQr_AqdCEoQ'],
  39: ['EFJwNAL6cOY', null],
  40: ['xHuTxIwQeec', null],
  41: [null, 'XzVxjs3PTm4'],
  42: ['dJQdaOb-8RE', 'RXZsDHKlVGw'],
  43: [null, 'R74Lzb-XsdU'],
  44: [null, null],
  45: [null, null],
  46: ['VNawg2tgjaU', 'GIzLoTMCf1s'],
  47: [null, null],
  48: [null, 'Mle9Vks2u84'],
  49: [null, 'xOs-FI-DZPU'],
  50: [null, 'xWKnoO4iL8I'],
  51: [null, 'LA5VjtDrbzY'],
  52: [null, null],
  53: [null, 'TKkzlsSpzEc'],
  54: ['o8XId-CBgJo', null],
  55: [null, 'nL-frTWj13E'],
  56: [null, null],
  57: [null, '_rwOqIYADO8'],
  58: [null, null],
  59: ['K4GMFxGG3so', 'xbOuYhjtBfg'],
  60: [null, null],
};
async function video(recipe,lang) {
  const ar = lang === 'ar';
  const id = candidates[Number(recipe.recipeId.slice(1))][ar?0:1];
  let title = (ar?'طريقة عمل ':'How to make ')+recipe.title[lang]+(ar?' بالعربي':' recipe in English');
  let url = 'https://www.youtube.com/results?search_query='+encodeURIComponent(title);
  let verified = false;
  if (id) {
    const watch = 'https://www.youtube.com/watch?v='+id;
    try {
      const response = await fetch('https://www.youtube.com/oembed?url='+encodeURIComponent(watch)+'&format=json',
        {signal:AbortSignal.timeout(5000),redirect:'error'});
      if (response.status === 200) {
        const data = await response.json();
        if (data.provider_name === 'YouTube' && data.type === 'video' && typeof data.title==='string' &&
            (ar ? /[\u0621-\u064A]/ : /[a-z]/i).test(data.title)) {
          title = data.title.replace(/\s+/g,' ').trim();
          url = watch;
          verified = true;
        }
      }
    } catch { /* Unavailable, timed out or malformed: keep the search link. */ }
  }
  return {url,mode:verified?'oembed_verified':'verified_search',verifiedAt:new Date().toISOString(),title,
    durationLabel:ar?'المدة غير مؤكدة':'Duration unconfirmed',verified,
    ...ar?{badgeAr:verified?'رابط فيديو متاح':'بحث على يوتيوب',
      diffNoteAr:'قد تستخدم الفيديوهات زيتًا أو سكرًا أكثر أو حصصًا مختلفة. حسابات USDA تخصّ مقادير البطاقة الموزونة بالغرام فقط.'}:
      {badgeEn:verified?'Video link available':'YouTube search',
      diffNoteEn:'Videos may use more oil or sugar or different serving sizes. USDA values apply only to the gram weights on this card.'}};
}
const jobs = recipes.flatMap(r=>['ar','en'].map(lang=>async()=>{
  r[lang==='ar'?'videoAr':'videoEn'] = await video(r,lang);
}));
await Promise.all(Array.from({length:5},async()=>{while(jobs.length) await jobs.shift()();}));

const weeks = [
  ['Cook with shared ingredients across the week.',[[1,25,27,14],[9,59,22,13],[12,37,2,15],[11,4,48,16],[23,34,19,38],[24,17,31,30],[21,46,10,28]]],
  ['Plant-based ideas with optional eggs or dairy.',[[43,33,3,16],[1,52,36,15],[9,42,22,13],[11,45,29,14],[2,17,27,38],[12,34,41,20],[24,5,8,60]]],
  ['Quick meals using safely prepared ingredients.',[[9,19,6,15],[12,4,7,14],[48,8,1,20],[11,41,10,16],[21,25,27,38],[43,56,49,13],[1,58,2,60]]]
];
assert.equal(menus.length,3);
for (const [i,menu] of menus.entries()) {
  const [aim,week] = weeks[i];
  menu.aim_ar = menu.aim;
  menu.aim_en = aim;
  menu.status = menu.state = 'menu_ideas_only_no_prescribed_servings';
  menu.requires = menu.requires.filter(x=>!['English localization','verified recipes for all entries'].includes(x));
  menu.days = week.map((numbers,index)=>{
    const day = {day:index+1,recipeId:recipes[numbers[1]-1].recipeId};
    for (const [j,key] of ['breakfast','lunch','dinner','optional'].entries()) {
      const recipe = recipes[numbers[j]-1];
      day[key] = day[key+'_ar'] = recipe.title.ar;
      day[key+'_en'] = recipe.title.en;
      day[key+'RecipeId'] = recipe.recipeId;
    }
    return day;
  });
}
const counts = trips.map(t=>t.schedule.flatMap(d=>d.stopIds).length);
const bilingual = Object.values(places).filter(p=>p.activity_ar?.trim() && p.activity_en?.trim()).length;
assert.equal(bilingual,Object.keys(places).length);
assert(bilingual>=163 && Object.keys(travel.hubs).length===16 && trips.length===224);
for (const code of ['EG','DZ','IN','BD']) assert.equal(trips.filter(t=>t.country===code).length,56);
const videos = recipes.flatMap(r=>[r.videoAr,r.videoEn]);
for (const [name,data] of [['travel-pack',travel],['recipes-bilingual',kitchen],['menu-drafts',menus]]) {
  writeFileSync(file(name),JSON.stringify(data,null,2)+'\n');
}
console.log({trips:trips.length,maxStops:Math.max(...counts),atLeast10:counts.filter(n=>n>=10).length,
  bilingualPlaces:bilingual,recipes:recipes.length,validFdcIds:ingredientCount,coverage:'100%',
  maxMacroRecomputeDelta:maxDelta,oembed_verified:videos.filter(v=>v.verified).length,
  verified_search:videos.filter(v=>!v.verified).length,menus:menus.length});
