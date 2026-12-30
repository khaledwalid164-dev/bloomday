// @ts-check
import {
  loadWardrobePalettes, resolvePaletteReferences, blurTopFaceRegionCanvas, evaluateOutfit,
  GARMENT_CATEGORIES, PATTERN_TYPES, OCCASION_PROFILES, COLOR_PALETTE
} from './outfit-style.js';
import {
  loadPlayPack, pickNextMicroActivity, GAME_CATALOG, createGameSession, applyGameAction,
  FIVE_MINUTE_HOBBIES, LOCAL_RECOMMENDATION_CATALOG, getRecommendations, recordRecommendationAction
} from './play-hobbies.js';
import { loadUnifiedMediaCatalog, getSectionPhotos, resolveAnyPhotoAsset } from './media-1100.js';

/** @typedef {import('./media-1100.js').Asset} Photo */
/** @typedef {Awaited<ReturnType<typeof loadUnifiedMediaCatalog>>} Catalog */
/** @typedef {{id:string,minutes:number,energy:string,ar:string,en:string,photo:string}} Activity */
/** @typedef {{id:string,ar:string,en:string,colors:string[],occasion:string,illustrativeReferences?:string[]}} Palette */
/** @typedef {{lang:string,esc:(s:string)=>string,toast:(s:string)=>void,saveNow:(triggerCloud?:boolean)=>unknown,
 * state:{recentActivityIds?:string[],recommendationState?:ReturnType<typeof recordRecommendationAction>,playAlternatives?:Record<string,number>},
 * getWeatherSummary?:()=>{temp?:number,tempC?:number,isRainy?:boolean}|null,onOpenAi?:(prompt:string)=>unknown}} Context */

const grid='display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:1rem';
/** @param {HTMLElement} container @param {Context} ctx */
function studio(container,ctx) {
  /** @type {'ar'|'en'} */
  const lang=ctx.lang==='ar'?'ar':'en';
  const {esc}=ctx;
  /** @param {string} ar @param {string} en */
  const t=(ar,en)=>lang==='ar'?ar:en;
  const root=document.createElement('section');
  root.className='space-panel space-stack';
  root.dir=lang==='ar'?'rtl':'ltr';
  root.innerHTML='<nav class="btn-row-wrap"></nav><div class="space-stack"></div>';
  container.replaceChildren(root);
  const panel=/** @type {HTMLElement} */(root.lastElementChild);
  /** @param {string} id @param {string} label */
  const button=(id,label)=>`<button type="button" class="btn soft sm" data-action="${esc(id)}">${esc(label)}</button>`;
  /** @param {string} id */
  const btn=id=>/** @type {HTMLButtonElement} */(root.querySelector(`[data-action="${id}"]`));
  /** @param {string} name */
  const field=name=>/** @type {HTMLInputElement} */(panel.querySelector(`[name="${name}"]`));
  /** @param {string} name @param {string} label @param {readonly string[]} values @param {string} [selected] @param {string[]} [labels] */
  const select=(name,label,values,selected='',labels=[])=>`<label>${esc(label)} <select name="${name}">${values.map((v,i)=>
    `<option value="${esc(v)}"${selected===v?' selected':''}>${esc(labels[i]||v.replaceAll('_',' '))}</option>`).join('')}</select></label>`;
  /** @param {string} url @param {string} label */
  const link=(url,label)=>/^https:\/\/[^/\s]/i.test(url)?
    `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`:esc(label);
  /** @param {Photo|null|undefined} asset @param {string} [label] */
  function photo(asset,label='') {
    if (!asset) return '';
    return `<figure style="margin:0"><img loading="lazy" decoding="async" style="width:100%;aspect-ratio:3/2;object-fit:cover;border-radius:12px"
      src="${esc(asset.src)}" alt="${esc(t(asset.altAr,asset.altEn))}"><figcaption>${esc(label)}
      <small>${link(asset.sourceUrl,asset.credit||'Wikimedia Commons')} · ${link(asset.licenseUrl,asset.license)}</small></figcaption></figure>`;
  }
  let cleanup=()=>{};
  /** @param {Record<string,[string,()=>void|(()=>void)]>} pages */
  function tabs(pages) {
    const keys=Object.keys(pages);
    /** @type {string} */
    let current='';
    /** @param {string} key */
    function open(key) {
      if (current===key) return;
      cleanup();
      current=key;
      panel.replaceChildren();
      for (const id of keys) {
        btn(id).className=id===key?'btn sm':'btn soft sm';
        btn(id).setAttribute('aria-pressed',String(id===key));
      }
      cleanup=pages[key][1]()||(()=>{});
    }
    if (root.firstElementChild) root.firstElementChild.innerHTML=keys.map(key=>button(key,pages[key][0])).join('');
    keys.forEach(key=>{btn(key).onclick=()=>open(key);});
    open(keys[0]);
  }
  return {lang,t,panel,button,btn,field,select,photo,tabs,esc,link};
}

/** @param {File} file */
async function protectedPreview(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || !file.size || file.size>10*1024*1024) throw Error();
  const bitmap=await createImageBitmap(file);
  const canvas=document.createElement('canvas');
  try {
    const scale=Math.min(1,1280/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.round(bitmap.width*scale);
    canvas.height=Math.round(bitmap.height*scale);
    canvas.style.maxWidth='100%';
    const pen=canvas.getContext('2d');
    if (!pen) throw Error();
    pen.drawImage(bitmap,0,0,canvas.width,canvas.height);
    if (blurTopFaceRegionCanvas(canvas,0.28)!==true) throw Error();
    return canvas;
  } catch (error) {
    canvas.width=0;
    throw error;
  } finally { bitmap.close(); }
}

/** @param {string} hex @returns {[string,string]} */
function colorName(hex) {
  const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const max=Math.max(r,g,b), min=Math.min(r,g,b), d=max-min;
  if (d<24) return max<60?['أسود','Black']:max>220?['أبيض','White']:['رمادي','Grey'];
  const h=((max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)+6)%6*60;
  if (h<16 || h>=345) return min>130?['وردي','Pink']:['أحمر','Red'];
  if (h<50) return min>145?['بيج','Beige']:max<195?['بني','Brown']:['برتقالي','Orange'];
  if (h<70) return ['أصفر','Yellow'];
  if (h<160) return ['أخضر','Green'];
  if (h<195) return ['فيروزي','Teal'];
  if (h<255) return ['أزرق','Blue'];
  return h<310?['بنفسجي','Purple']:['وردي','Pink'];
}

/** @param {HTMLElement} container @param {Context} ctx */
export function renderStyleStudio(container,ctx) {
  const {lang,t,panel,button,btn,field,select,photo,tabs,esc}=studio(container,ctx);
  tabs({evaluate:[t('تقييم إطلالة','Evaluate Outfit'),evaluate],palettes:[t('٢٤ لوحة ألوان','24 Palettes'),palettes]});
  function evaluate() {
    const weather=ctx.getWeatherSummary?.();
    const temp=Number(weather?.tempC??weather?.temp);
    panel.innerHTML=`<label><input name="blur" type="checkbox" checked> ${t('تمويه أعلى ٢٨٪ من الصورة','Blur top 28% of photo')}</label>
      <p>${t('التمويه لا يكتشف الوجوه. الصورة محلية والتقييم يعتمد على اختياراتك فقط.','Band blur cannot detect faces. The photo stays here. Feedback uses your selections only.')}</p>
      <label>${t('صورة الإطلالة كاملة','Full outfit photo')} <input name="photo" type="file" accept="image/*" capture="environment"></label>
      <div data-preview role="status"></div>${button('clear',t('إزالة الصورة','Remove photo'))}
      <div data-pieces class="space-stack"></div>${button('add',t('قطعة أخرى','Add piece'))}
      <div class="btn-row-wrap">${select('occasion',t('المناسبة','Occasion'),Object.keys(OCCASION_PROFILES),'casual',
        lang==='ar'?['جامعة','عمل','رسمي','يومي','رياضة','طريق ممطر','منزل']:[])}
      <label>${t('الحرارة','Temperature')} °C <input name="temp" type="number" min="-60" max="60" value="${Number.isFinite(temp)?temp:''}"></label>
      <label><input type="checkbox" name="rain" ${weather?.isRainy?'checked':''}> ${t('مطر','Rain')}</label></div>
      <output aria-live="polite"></output>${button('ask',t('مناقشة مع المساعد','Ask AI'))}`;
    const pieces=/** @type {HTMLElement} */(panel.querySelector('[data-pieces]'));
    const preview=/** @type {HTMLElement} */(panel.querySelector('[data-preview]'));
    const output=/** @type {HTMLOutputElement} */(panel.querySelector('output'));
    const file=field('photo'), blur=field('blur'), ask=btn('ask');
    let blocked=false, generation=0;
    function garments() {
      return Array.from(pieces.children,row=>{
        const [category,color,pattern]=row.querySelectorAll('select');
        return {category:category.value,color:color.value,pattern:pattern.value};
      });
    }
    function feedback() {
      ask.disabled=blocked || !ctx.onOpenAi;
      output.textContent='';
      if (blocked) return;
      const result=evaluateOutfit({garments:garments(),occasion:field('occasion').value,locale:lang,
        weatherTempC:field('temp').value===''?null:Number(field('temp').value),isRainy:field('rain').checked});
      output.innerHTML=`<p>${esc(result.strengths[0]?.[lang]||result.summary[lang])}</p><strong>${esc(result.gentleTweak[lang])}</strong>`;
    }
    /** @param {string} category @param {string} color */
    function piece(category,color) {
      const row=document.createElement('div');
      row.className='btn-row-wrap';
      row.innerHTML=select('piece',t('قطعة','Piece'),GARMENT_CATEGORIES,category,
        lang==='ar'?'بلوزة بنطال فستان معطف حجاب حذاء حقيبة إكسسوار زيّ تريكو رياضة'.split(' '):[])+
        select('color',t('لون','Color'),Object.keys(COLOR_PALETTE),color,
          lang==='ar'?'أسود أبيض سكري عاجي رمادي رمادي فحمي بيج كريمي جملي عسلي بني كحلي جينز أزرق سماوي فيروزي أخضر زيتوني مريمي نبيتي أحمر مرجاني وردي زهري لافندر بنفسجي خردلي أصفر برتقالي ذهبي فضي'.split(' '):[])+
        select('pattern',t('نقشة','Pattern'),PATTERN_TYPES,'solid',lang==='ar'?'سادة مخطط كاروهات زهور هندسي منقّط بارز مطبوع'.split(' '):[])+button('remove',t('إزالة','Remove'));
      row.querySelector('button')?.addEventListener('click',()=>{if(pieces.childElementCount>1) row.remove(); feedback();});
      pieces.append(row);
    }
    function clear() {
      generation++;
      file.value='';
      const canvas=preview.querySelector('canvas');
      if (canvas) canvas.width=0;
      preview.replaceChildren();
    }
    btn('clear').onclick=()=>{clear(); blocked=false; feedback();};
    blur.onchange=()=>{
      clear();
      file.disabled=!blur.checked;
      blocked=!blur.checked;
      if (blocked) preview.textContent=t('فعّلي التمويه لاستخدام الصور','Enable blur to use photos');
      feedback();
    };
    file.onchange=async()=>{
      const image=file.files?.[0];
      clear();
      const token=generation;
      blocked=true;
      feedback();
      try {
        if (!image || !blur.checked) throw Error();
        const canvas=await protectedPreview(image);
        if (token!==generation || !blur.checked || !panel.contains(preview)) {canvas.width=0; return;}
        preview.append(canvas);
        blocked=false;
        feedback();
      } catch {
        if (token===generation) {
          blocked=true;
          preview.textContent=t('تعذر التمويه بأمان. تم حظر المعاينة والتقييم. أزيلي الصورة للمتابعة يدويًا.',
            'Blur failed. Preview and review blocked. Remove the photo to continue manually.');
          feedback();
        }
      }
    };
    ask.onclick=()=>{if(!blocked) ctx.onOpenAi?.(t('اقترحي تغييرًا واحدًا لتنسيق ألوان الملابس فقط ','Suggest one clothing color adjustment only ')+JSON.stringify({garments:garments()}));};
    btn('add').onclick=()=>{piece('accessory','camel'); feedback();};
    piece('top','ivory');
    piece('bottom','navy');
    const edit=/** @param {Event} e */ e=>{if(e.target!==file && e.target!==blur) feedback();};
    panel.addEventListener('input',edit);
    feedback();
    return ()=>{clear(); panel.removeEventListener('input',edit);};
  }

  function palettes() {
    let active=true;
    panel.textContent=t('تحميل اللوحات…','Loading palettes…');
    Promise.all([loadWardrobePalettes(),loadUnifiedMediaCatalog()]).then(([data,catalog])=>{
      /** @type {Palette[]} */
      const all=data;
      if (!active) return;
      const photos=getSectionPhotos('12',catalog,64);
      const occasions=[...new Set(all.map(p=>p.occasion))];
      const names=['Work','Campus','Evening','Picnic','Everyday','Meetup','Cold','Meeting','Travel','Walk','Event','Visit','Morning','Lecture','Autumn','Lunch','Commute','Winter','Night out'];
      panel.innerHTML=`<div class="btn-row-wrap">${select('occasion',t('المناسبة','Occasion'),['',...occasions],'',[t('الكل','All'),...(lang==='ar'?occasions:names)])}
        ${select('mood',t('المزاج','Mood'),['','light','deep'],'',[t('الكل','All'),t('فاتح','Light'),t('عميق','Deep')])}</div><div style="${grid}"></div>`;
      function draw() {
        const cards=all.map((p,i)=>{
          const colors=p.colors.filter(c=>/^#[0-9a-f]{6}$/i.test(c));
          const mood=colors.reduce((n,c)=>n+[1,3,5].reduce((v,k)=>v+parseInt(c.slice(k,k+2),16),0),0)>=colors.length*420?'light':'deep';
          if ((field('mood').value && field('mood').value!==mood) || (field('occasion').value && field('occasion').value!==p.occasion)) return '';
          const refs=resolvePaletteReferences(p,/** @type {import('./travel-planner.js').GalleryCatalog} */(catalog.gallery||{}));
          const images=photos.filter((_,j)=>j%all.length===i);
          if (!images.length && refs.length) images.push(refs[0]);
          return `<article class="space-stack"><h3>${esc(p[lang])}</h3><div style="display:flex">${colors.map(c=>
            `<div style="flex:1"><div style="height:3rem;background:${c}"></div>${esc(t(...colorName(c)))}<br><small>${c}</small></div>`).join('')}</div>
            ${photo(images[0],t('صورة مرجعية للخامة والتنسيق','Illustrative fabric and styling reference'))}
            <details><summary>${t('صور إضافية','More references')}</summary>${images.slice(1).map(a=>photo(a)).join('')}</details></article>`;
        }).join('');
        if (panel.lastElementChild) panel.lastElementChild.innerHTML=cards||esc(t('لا توجد لوحات مطابقة','No matching palettes'));
      }
      field('occasion').onchange=field('mood').onchange=draw;
      draw();
    }).catch(()=>{if(active) panel.textContent=t('تعذر تحميل اللوحات','Palettes unavailable');});
    return ()=>{active=false;};
  }
}


/** @param {HTMLElement} container @param {Context} ctx */
export async function renderPlayStudio(container,ctx) {
  const {lang,t,panel,button,btn,field,select,photo,tabs,esc,link}=studio(container,ctx);
  const {state}=ctx;
  panel.textContent=t('تحميل الأفكار…','Loading ideas…');
  /** @type {[Activity[],Catalog]} */
  const [activities,catalog]=await Promise.all([loadPlayPack().catch(()=>[]),loadUnifiedMediaCatalog()]);
  const art=getSectionPhotos('16',catalog,43), play=getSectionPhotos('17',catalog,28);
  tabs({
    five:[t('عندي 5 دقايق','5-Min Break'),five],games:[t('ألعاب وهوايات','Games & Hobbies'),games],
    recs:[t('كتب وأفلام','Books & Movies'),recs],expansions:[t('١٠ إضافات قادمة','10 Expansion Packs'),expansions]
  });

  function five() {
    /** @param {Activity} a */
    function card(a) {
      const i=activities.indexOf(a);
      return `<article>${photo(resolveAnyPhotoAsset(a.photo,catalog)||play[i%play.length])}
        <h3>${esc(a[lang])}</h3><small>${esc(String(a.minutes))} ${t('دقائق','min')}</small></article>`;
    }
    panel.innerHTML=`<div style="max-width:30rem;margin:auto"></div><div class="btn-row-wrap">${button('swap',t('غيريها','Swap'))}
      ${button('timer',t('ابدئي مؤقت 5 د','Start 5-min timer'))}<output role="timer"></output></div>
      <details><summary>${t('كل الأفكار','All ideas')} (${activities.length})</summary><div style="${grid}">${activities.map(card).join('')}</div></details>`;
    const clock=/** @type {HTMLOutputElement} */(panel.querySelector('output'));
    let timer=0;
    function stop() {window.clearInterval(timer); timer=0; clock.textContent=''; btn('timer').textContent=t('ابدئي مؤقت 5 د','Start 5-min timer');}
    function swap() {
      stop();
      const recentIds=state.recentActivityIds||[];
      const item=pickNextMicroActivity(activities,{maxMinutes:5,recentIds});
      if (!container.contains(panel)) return;
      if (!item) {panel.textContent=t('الأفكار غير متاحة','Ideas unavailable');return;}
      state.recentActivityIds=[...recentIds,item.id].slice(-7);
      if(panel.firstElementChild) panel.firstElementChild.innerHTML=card(item);
      ctx.saveNow(false);
    }
    btn('swap').onclick=swap;
    btn('timer').onclick=()=>{
      if(timer) return stop();
      const end=Date.now()+300000;
      btn('timer').textContent=t('إيقاف','Stop');
      function tick() {
        if (!clock.isConnected) {window.clearInterval(timer); return;}
        const left=Math.max(0,Math.ceil((end-Date.now())/1000));
        if (!left) {stop(); ctx.toast(t('انتهت الدقائق الخمس','Five minutes are up')); return;}
        clock.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0');
      }
      timer=window.setInterval(tick,1000);
      tick();
    };
    swap();
    return ()=>window.clearInterval(timer);
  }

  function games() {
    // The base catalog has six engines. Use the quiz engine for three extra local decks.
    const extras=[
      [t('حساب سريع','Quick maths'),['7 + 8','15'],['12 × 3','36'],['45 − 17','28']],
      [t('الرقم المختلف','Odd one out'),['2 · 4 · 7 · 8','7'],['5 · 10 · 12 · 15','12'],['1 · 4 · 9 · 12','12']],
      [t('أكملي النمط','Pattern maker'),['A B A B …','A'],['X Y Y X Y …','Y'],['C B A C B …','A']]
    ];
    /** @type {Array<{title:string,summary:string,id:Parameters<typeof createGameSession>[0],cards?:{question:string,answer:string,hint:string}[]}>} */
    const choices=GAME_CATALOG.map(g=>({title:g.title[lang],summary:g.summary[lang],id:g.id}));
    for (const [name,...pairs] of extras) choices.push({title:String(name),summary:t('ثلاث جولات قصيرة','Three short rounds'),id:'quiz_battle',
      cards:pairs.map(([question,answer])=>({question,answer,hint:t('راجعي النمط أو العملية','Check the sequence or operation')}))});
    /** @type {string[][]} */
    const hobbies=FIVE_MINUTE_HOBBIES.map(h=>[h.title[lang],h.exercise[lang]]);
    hobbies.push(
      [t('الخرز','Beading'),t('رتّبي ست خرزات في نمط متكرر.','Lay six beads in a repeating pattern.')],
      [t('الخياطة','Sewing'),t('جرّبي صف غرز على قصاصة قماش.','Sew a short running stitch on scrap cloth.')],
      [t('الزهور','Floristry'),t('نسّقي ثلاثة سيقان بأطوال مختلفة.','Arrange three stems at different heights.')],
      [t('الكولاج','Collage'),t('كوّني منظرًا من ثلاث قصاصات.','Make a landscape from three paper scraps.')],
      [t('النسيج','Weaving'),t('انسجي أربعة أشرطة ورقية.','Weave four strips of paper together.')],
      [t('الطباعة','Printmaking'),t('اطبعي ملمس ورقة شجر بقلم رصاص.','Make a pencil rubbing of a leaf.')]
    );
    const indices=[0,33,34,1,4,5,35,22,41,32,12,17,29,40,15,28];
    panel.innerHTML=`<div data-session tabindex="-1" class="space-stack"></div><div style="${grid}">${choices.map((g,i)=>
      `<article>${photo(play[i])}<h3>${esc(g.title)}</h3><p>${esc(g.summary)}</p>${button('game'+i,t('ابدئي','Start'))}</article>`).join('')}</div>
      <h3>${t('هوايات','Hobbies')} · ${hobbies.length}</h3><div style="${grid}">${hobbies.map(([title,exercise],i)=>
      `<article>${photo(art[indices[i]])}<h4>${esc(title)}</h4><p>${esc(exercise)}</p></article>`).join('')}</div>`;
    const box=/** @type {HTMLElement} */(panel.firstElementChild);
    /** @type {Record<string,string>} */
    const prompts={seq_fib:'2, 3, 5, 8, 13, …',seq_double:'3, 6, 12, 24, …',
      order_cups:t('B قبل A وC بعد A. ما الأول؟','B before A, C after A. Which comes first?'),
      draw_leaf:t('ارسمي ورقة بظل جانبي','Draw a leaf shaded on one side'),
      draw_mug:t('ارسمي كوبًا بثلاثة خطوط','Draw a mug in three strokes'),
      draw_window:t('ارسمي منظر النافذة بمربعات','Sketch a window view using boxes')};
    choices.forEach((game,i)=>{btn('game'+i).onclick=()=>{
      const {id,cards,title}=game;
      let session=createGameSession(id,{locale:lang,cards,maxRounds:cards?.length});
      /** @param {Parameters<typeof applyGameAction>[1]} action */
      function move(action) {
        const result=applyGameAction(session,action);
        session=result.session;
        draw(result.hint?.[lang] ?? ('answer' in result && typeof result.answer==='boolean'? (result.answer?t('نعم','Yes'):t('لا','No')):
          'correct' in result && typeof result.correct==='boolean'?(result.correct?t('صحيح','Correct'):t('إجابة غير صحيحة','Incorrect')):''));
      }
      function draw(message='') {
        const s=session.state, active=session.status==='active';
        const quiz=s.deck?.[s.currentIndex];
        const prompt=quiz?[quiz.question[lang],...quiz.options].join(' · '):
          s.lines?s.lines.map(/** @param {{text:string|{ar:string,en:string}}} l */ l=>typeof l.text==='string'?l.text:l.text[lang]).join(' '):
          prompts[s.promptId||s.puzzleOrder?.[s.currentIndex]]||game.summary;
        box.innerHTML=`<h3>${esc(title)}</h3><p role="status">${esc(session.a11y.liveAnnouncement)} ${esc(message)}</p>
          <p>${esc(prompt)}</p>${active?`<form class="btn-row-wrap"><label>${t('دورك','Your turn')} <input name="move" maxlength="300" required></label>
          <button type="submit" class="btn sm">${t('تأكيد','Submit')}</button></form>
          ${id==='20_questions'?select('attr',t('هل هو','Is it'),['living','indoor','handheld','kitchen','round','edible'],'',
            lang==='ar'?['حي','بالمنزل','محمول','بالمطبخ','مستدير','يؤكل']:[])+button('question',t('اسألي','Ask')):''}
          ${button('hint',t('تلميح','Hint'))}`:''}
          <div class="btn-row-wrap">${button('back',t('تراجع','Undo'))}${button('ai',t('العب مع المساعد','Play with AI'))}</div>`;
        btn('back').disabled=!session.canUndo;
        btn('back').onclick=()=>move({type:'undo'});
        btn('ai').disabled=!ctx.onOpenAi;
        btn('ai').onclick=()=>ctx.onOpenAi?.(t('العبي معي جولة من ','Play one round with me of ')+title);
        if (!active) return;
        btn('hint').onclick=()=>move({type:'hint'});
        if(id==='20_questions') btn('question').onclick=()=>move({type:'ask',attr:field('attr').value});
        box.querySelector('form')?.addEventListener('submit',e=>{
          e.preventDefault();
          const value=field('move').value.trim();
          if (value) move({type:id==='story_together'?'turn':id==='drawing_challenge'?'complete':
            id==='20_questions'||id==='word_guess'?'guess':'answer',value});
        });
      }
      if(id==='word_guess') move({type:'hint'}); else draw();
      box.focus();
    };});
  }

  function recs() {
    panel.innerHTML=`<div class="btn-row-wrap">${select('kind',t('النوع','Type'),['book','movie'],'book',[t('كتب','Books'),t('أفلام','Movies')])}
      ${select('rating',t('التصنيف الأقصى','Maximum rating'),['G','PG','PG-13'],'PG-13')}</div><article></article>`;
    const box=/** @type {HTMLElement} */(panel.lastElementChild);
    function refresh() {
      const category=field('kind').value==='book'?'book':'movie';
      const ageRatingMax=field('rating').value;
      const prefs=state.recommendationState;
      const key=category+'-'+ageRatingMax;
      const positions=state.playAlternatives??={};
      const found=getRecommendations({category,ageRatingMax,locale:lang,catalog:[...LOCAL_RECOMMENDATION_CATALOG],
        seenIds:prefs?.seenIds,excludedIds:prefs?.excludedIds});
      const count=found.items.length;
      const index=count?(positions[key]||0)%count:0;
      const item=found.items[index];
      if(!item) {box.textContent=t('لا توجد اقتراحات أخرى بهذا التصنيف','No more matches for this rating');return;}
      const m=item.metadata;
      box.innerHTML=`<h3>${link(item.sourceLink||'',item.title[lang])}</h3>
        <small>${esc(m.ageRating)} · ${esc(String(m.pages||m.runtimeMin))} ${m.pages?t('صفحة','pages'):t('دقيقة','min')}</small>
        <p>${esc(item.reason[lang])} · ${esc((m.subgenre||'').replaceAll('_',' '))}</p>
        <div class="btn-row-wrap">${button('seen',t('شاهدته بالفعل','Already seen'))}${button('not_my_taste',t('مش ذوقي','Not my taste'))}
        ${button('alternative',t('بديل','Alternative'))}</div>`;
      for(const action of /** @type {const} */(['seen','not_my_taste'])) btn(action).onclick=()=>{
        state.recommendationState=recordRecommendationAction(prefs||{},{itemId:item.id,action});
        positions[key]=0;
        refresh(); ctx.saveNow(false);
      };
      btn('alternative').disabled=count<2;
      btn('alternative').onclick=()=>{positions[key]=(index+1)%count; refresh(); ctx.saveNow(false);};
    }
    field('kind').onchange=field('rating').onchange=refresh;
    refresh();
  }

  function expansions() {
    const packs=[
      [t('حديقة الشرفة','Balcony Garden'),t('افحصي رطوبة تربة أصيص واحد.','Check the soil moisture of one pot.')],
      [t('رعاية الحيوان','Pet Care'),t('اغسلي وعاء الماء واملئيه.','Wash and refill a water bowl.')],
      [t('يوميات السماء','Sky Journal'),t('ارسمي شكل سحابة وسجلي الوقت.','Sketch a cloud and note the time.')],
      [t('سجل الطيور','Birding Log'),t('استمعي لدقيقة وصفي نداء طائر.','Listen for a minute and describe a bird call.')],
      [t('بلا هدر','Zero Waste'),t('اختاري عبوة لإعادة استخدامها.','Find a new use for an empty jar.')],
      [t('ترتيب المنزل','Home Reset'),t('أعيدي خمس قطع لأماكنها.','Put five things back in place.')],
      [t('تعلم التصوير','Photo School'),t('جربي صورتين لنفس الشيء من زاويتين.','Frame one object from two angles.')],
      [t('تمرين موسيقي','Music Practice'),t('صفقي أربع نبضات منتظمة ثم كرريها.','Clap four steady beats and repeat.')],
      [t('تخطيط المشاوير','Errands Planner'),t('اجمعي مشوارين قريبين في جولة.','Pair two nearby stops in one trip.')],
      [t('أشغال منزلية','Home DIY'),t('قيسي رفًا قبل ترتيب الصناديق.','Measure a shelf before arranging boxes.')]
    ];
    panel.innerHTML=`<div style="${grid}">${packs.map(([name],i)=>{
      const images=getSectionPhotos(String(21+i),catalog,10);
      return `<article><h3>${21+i} · ${esc(name)}</h3>${photo(images[0])}
        <details><summary>Wikimedia Commons · ${images.length}</summary>${images.slice(1).map(a=>photo(a)).join('')}</details>
        ${button('task'+i,t('مهمة صغيرة اليوم','Small task today'))}<p role="status"></p></article>`;
    }).join('')}</div>`;
    packs.forEach(([,task],i)=>{const b=btn('task'+i); b.onclick=()=>{if(b.nextElementSibling)b.nextElementSibling.textContent=task;};});
  }
}

/** @param {string} lang @param {boolean} style */
async function spotlight(lang,style) {
  /** @type {[(Activity|Palette)[],Catalog]} */
  const [items,catalog]=await Promise.all([style?loadWardrobePalettes():loadPlayPack(),loadUnifiedMediaCatalog()]);
  if(!items.length) throw Error('Empty spotlight pack');
  const now=new Date();
  const day=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000;
  const item=items[day%items.length], ar=lang==='ar';
  const images=getSectionPhotos(style?'12':'17',catalog,64);
  const photo=('photo' in item && resolveAnyPhotoAsset(item.photo,catalog))||images[day%images.length];
  return {id:item.id,title:ar?item.ar:item.en,subtitle:'minutes' in item?item.minutes+(ar?' دقائق':' min'):item.colors.join(' · '),
    photoSrc:photo?.src||'',photoAlt:(ar?photo?.altAr:photo?.altEn)||''};
}

/** @param {string} lang */
export function pickSpotlightStyleCard(lang) {return spotlight(lang,true);}
/** @param {string} lang */
export function pickSpotlightPlayCard(lang) {return spotlight(lang,false);}



