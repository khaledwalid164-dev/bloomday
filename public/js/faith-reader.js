// Accessible Bilingual Faith Reader UI module for BloomDay (R01..R04, v3/sources.md).
// - Strictly OFF by default with instant hide/kill-switch.
// - Zero LLM/AI calls, zero proactive religious notifications, zero telemetry, zero query uploads.
// - Verbatim rendering ONLY via DOM textContent (never innerHTML on religious/external text).
// - Exact card order for Quran and Hadith + completely decoupled general self-care hint.

const ENABLED_STORAGE_KEY = 'bloomday_faith_enabled';
const EDITION_STORAGE_KEY = 'bloomday_faith_en_edition';

const LABELS = {
  ar: {
    sectionTitle: 'محتوى إيماني (اختياري)',
    offBanner: 'هذا القسم مغلق افتراضيًا. لا يُستنتج أي اختيار ديني من الاسم أو البلد، ولا توجد إشعارات دينية استباقية أو تتبع أو رفع لعمليات البحث أو توليد بالذكاء الاصطناعي.',
    enableBtn: 'إظهار القارئ الاختياري',
    hideBtn: 'إخفاء فورًا',
    langSwitch: 'English',
    ayahTab: 'آية قرآنية',
    hadithTab: 'حديث نبوي',
    searchTab: 'بحث محلي',
    noticesTab: 'المصادر والإشعارات',
    supportTab: 'دعم عاطفي (موقوف)',
    surahLabel: 'السورة',
    ayahLabel: 'الآية',
    hadithIdLabel: 'رقم الحديث',
    editionLabel: 'الترجمة الإنجليزية الاختيارية',
    editionNone: 'بدون ترجمة إنجليزية',
    editionSaheeh: 'Noor International — english_saheeh (v1.1.2-csv.1)',
    editionHilali: 'Al-Hilali & Khan — english_hilali_khan (v1.1.3-csv.1)',
    loadBtn: 'عرض النص الموثق',
    copyVerbatim: 'نسخ النص حرفيًا',
    copyRef: 'نسخ المرجع',
    copied: 'تم النسخ حرفيًا',
    moyassarHeading: 'التفسير الميسر (مجمع الملك فهد — V1.0.1)',
    moreTafsir: 'شروح منشورة أخرى (المختصر V1.0.0 + السراج V1.0.1) — ليست تلخيصًا للميسر',
    mokhtasarHeading: 'المختصر في تفسير القرآن الكريم (مركز تفسير — V1.0.0)',
    serajHeading: 'السراج في بيان غريب القرآن (V1.0.1)',
    serajBlank: 'لا يوجد مدخل منشور لهذه الآية في السراج؛ تُترك الخانة فارغة دون تخمين.',
    englishHeading: 'الترجمة الإنجليزية المختارة مع حواشيها فقط',
    footnotesHeading: 'الحواشي الأصلية لهذه الطبعة وحدها',
    footnotesBlank: 'لا توجد حواشٍ لهذه الآية في هذه الطبعة (تُترك فارغة).',
    externalTafsirHeading: 'تفسير إنجليزي خارجي (ابن كثير المختصر)',
    externalTafsirLink: 'فتح الآية في Quran.com (رابط خارجي فقط)',
    hadithTitleNote: 'العنوان الوصفي للناشر (منفصل عن متن الحديث):',
    gradeLabel: 'الحكم',
    takhrijLabel: 'التخريج',
    explanationHeading: 'شرح الموسوعة',
    wordsHeading: 'معاني الكلمات المنشورة',
    benefitsHeading: 'الفوائد المنشورة',
    enHadithHeading: 'النص الإنجليزي المطابق (HadeethEnc EN v1.25.0)',
    quarantineBtn: 'إبلاغ عن تصحيح وعزل المعرّف محليًا',
    quarantinedMsg: 'تم عزل المعرّف محليًا لمراجعة المالك دون تعديل قاعدة المصدر أو إرسال تلقائي.',
    selfCareTitle: 'فعل مساندة عام مستقل عن النص',
    searchPlaceholder: 'ابحث محليًا (لا يُرفع إلى أي خدمة)',
    searchBtn: 'بحث محلي',
    supportTitle: 'مطابقة الدعم العاطفي بالنصوص الدينية',
    supportConsentLabel: 'أوافق صراحةً على فحص مطابقة الدعم العاطفي',
    supportBtn: 'فحص حالة الاعتماد',
    unavailable: 'قاعدة النصوص المحلية غير متوفرة في هذه البيئة.',
    integrityError: 'تعذر التحقق من بصمة SHA-256 للسجل؛ تم حجبه لحماية سلامة النص.',
    loading: 'جارٍ التحقق المحلي من البصمة...',
    noMatch: 'لا توجد نتائج محلية مطابقة.',
    openSource: 'فتح المصدر الأصلي'
  },
  en: {
    sectionTitle: 'Faith Reader (Optional)',
    offBanner: 'This section is OFF by default. Religion is never inferred from name or country. Zero proactive religious notifications, zero telemetry, zero query uploads, and zero AI generation or rewriting.',
    enableBtn: 'Enable Optional Reader',
    hideBtn: 'Hide Immediately',
    langSwitch: 'العربية',
    ayahTab: 'Quran Ayah',
    hadithTab: 'Hadith',
    searchTab: 'Local Search',
    noticesTab: 'Sources & Notices',
    supportTab: 'Support Match (HOLD)',
    surahLabel: 'Surah',
    ayahLabel: 'Ayah',
    hadithIdLabel: 'Hadith ID',
    editionLabel: 'Optional English Meaning',
    editionNone: 'No English translation',
    editionSaheeh: 'Noor International — english_saheeh (v1.1.2-csv.1)',
    editionHilali: 'Al-Hilali & Khan — english_hilali_khan (v1.1.3-csv.1)',
    loadBtn: 'Load Verified Record',
    copyVerbatim: 'Copy verbatim text',
    copyRef: 'Copy reference',
    copied: 'Copied verbatim',
    moyassarHeading: 'Al-Muyassar (King Fahd Complex — V1.0.1)',
    moreTafsir: 'Other published works (Al-Mukhtasar V1.0.0 + Al-Siraj V1.0.1) — NOT an app summary of Al-Muyassar',
    mokhtasarHeading: 'Al-Mukhtasar (Tafsir Center — V1.0.0)',
    serajHeading: 'Al-Siraj Word Meanings (V1.0.1)',
    serajBlank: 'No published entry exists for this ayah in Al-Siraj; left blank intentionally.',
    englishHeading: 'Selected English Meaning (own footnotes only)',
    footnotesHeading: 'Verbatim Footnotes (this edition only)',
    footnotesBlank: 'No footnotes for this ayah in this edition (left blank).',
    externalTafsirHeading: 'External English Tafsir (Ibn Kathir abridged)',
    externalTafsirLink: 'Open ayah on Quran.com (external link only)',
    hadithTitleNote: 'Publisher descriptor title (separate from matn):',
    gradeLabel: 'Grade',
    takhrijLabel: 'Takhrij',
    explanationHeading: 'Published Explanation',
    wordsHeading: 'Published Word Meanings',
    benefitsHeading: 'Published Benefits',
    enHadithHeading: 'Matched English Narration (HadeethEnc EN v1.25.0)',
    quarantineBtn: 'Report correction & quarantine ID locally',
    quarantinedMsg: 'Record ID quarantined locally for owner review. Source DB unchanged; nothing sent automatically.',
    selfCareTitle: 'General optional self-care action (independent of text)',
    searchPlaceholder: 'Search locally (never uploaded)',
    searchBtn: 'Search Locally',
    supportTitle: 'Emotional-Support Religious Matching',
    supportConsentLabel: 'Explicitly consent to emotional-support match check',
    supportBtn: 'Check Approval Gate',
    unavailable: 'Local corpus database is unavailable in this environment.',
    integrityError: 'SHA-256 integrity verification failed; record hidden.',
    loading: 'Verifying local SHA-256 digest...',
    noMatch: 'No matching verified local records.',
    openSource: 'Open original source'
  }
};

function el(tag, attrs = {}, text = null) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') {
      for (const [dk, dv] of Object.entries(v)) node.dataset[dk] = String(dv);
    } else if (k.startsWith('on') && typeof v === 'function') {
      node.addEventListener(k.slice(2), v);
    } else {
      node.setAttribute(k, v === true ? '' : String(v));
    }
  }
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function makeCopyButton(text, label, copiedLabel) {
  const btn = el('button', { type: 'button', class: 'pill faith-copy-btn' }, label);
  btn.addEventListener('click', async () => {
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(text);
      btn.textContent = copiedLabel;
      setTimeout(() => { btn.textContent = label; }, 1400);
    } catch {
      btn.textContent = label;
    }
  });
  return btn;
}

function appendSelfCareHint(container, hint, lang, t) {
  const sep = el('hr', { class: 'faith-divider' });
  const box = el('aside', {
    class: 'faith-selfcare',
    'data-decoupled': 'true',
    'aria-label': t.selfCareTitle
  });
  box.append(
    el('small', { class: 'muted tiny' }, t.selfCareTitle),
    el('p', {}, hint ? (lang === 'en' ? hint.en : hint.ar) : '')
  );
  container.append(sep, box);
}

function makeSafeExternalLink(href, label) {
  let validHref = '#';
  try {
    const parsed = new URL(href);
    if (parsed.protocol === 'https:') validHref = parsed.toString();
  } catch {
    validHref = '#';
  }
  return el(
    'a',
    {
      href: validHref,
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
      referrerpolicy: 'no-referrer'
    },
    label
  );
}

export function renderAyahCard(data, { lang = 'ar', onQuarantine = null } = {}) {
  const t = LABELS[lang === 'en' ? 'en' : 'ar'];
  const card = el('article', { class: 'card faith-card', 'data-card-type': 'ayah' });

  if (!data || !data.available) {
    card.append(el('p', { class: 'muted' }, t.unavailable));
    return card;
  }
  if (data.integrityFailed) {
    card.append(el('p', { class: 'faith-alert', role: 'alert' }, t.integrityError));
    return card;
  }
  if (data.quarantined) {
    card.append(el('p', { class: 'faith-alert', role: 'status' }, `${data.key} — ${t.quarantinedMsg}`));
    return card;
  }
  if (!data.found) {
    card.append(el('p', { class: 'muted' }, t.noMatch));
    return card;
  }

  // 1. Verbatim Arabic (dir="rtl", <bdi>, literal copy button)
  const verseWrap = el('section', { class: 'faith-verbatim-block', 'aria-label': data.reference?.label || data.key });
  const verseP = el('p', { class: 'faith-arabic-text', dir: 'rtl', lang: 'ar' });
  const bdi = el('bdi', { dir: 'rtl' }, data.arabic.verbatim);
  verseP.append(bdi);
  const actions = el('div', { class: 'chips faith-actions' });
  actions.append(
    makeCopyButton(data.copyText, t.copyVerbatim, t.copied),
    makeCopyButton(data.copyReference, t.copyRef, t.copied)
  );
  if (onQuarantine) {
    const qBtn = el('button', { type: 'button', class: 'pill faith-quarantine-btn' }, t.quarantineBtn);
    qBtn.addEventListener('click', () => onQuarantine(data.key, data.arabic?.source?.version || '1.1'));
    actions.append(qBtn);
  }
  verseWrap.append(verseP, actions);
  card.append(verseWrap);

  // 2. Reference / Source / License Notice
  const refBox = el('section', { class: 'faith-ref-block tiny muted' });
  refBox.append(
    el('div', {}, `${data.reference.label} · ${data.reference.sourceCredit} v${data.reference.version} · `),
    makeSafeExternalLink(data.reference.url, data.reference.url)
  );
  if (data.arabic?.source?.notice) {
    const nd = el('details', { class: 'faith-notice-details' });
    nd.append(
      el('summary', {}, `${data.reference.sourceCredit} v${data.reference.version} notice`),
      el('pre', { class: 'faith-notice-pre', dir: 'ltr' }, data.arabic.source.notice)
    );
    refBox.append(nd);
  }
  card.append(refBox);

  // 3. Al-Muyassar
  const byEdition = Object.fromEntries((data.commentaries || []).map((c) => [c.edition, c]));
  if (byEdition.arabic_moyassar) {
    const moy = el('section', { class: 'faith-commentary', 'data-edition': 'arabic_moyassar' });
    moy.append(
      el('h4', {}, t.moyassarHeading),
      el('p', { dir: 'rtl', lang: 'ar' }, byEdition.arabic_moyassar.content),
      el('small', { class: 'muted tiny' }, `${byEdition.arabic_moyassar.publisher?.credit || 'QuranEnc.com'} · ${byEdition.arabic_moyassar.publisher?.version || 'V1.0.1'}`)
    );
    card.append(moy);
  }

  // 4. Expandable Al-Mukhtasar + Al-Siraj (keep blank blanks!)
  const more = el('details', { class: 'faith-expandable' });
  more.append(el('summary', {}, t.moreTafsir));
  if (byEdition.arabic_mokhtasar) {
    const mok = el('section', { class: 'faith-commentary', 'data-edition': 'arabic_mokhtasar' });
    mok.append(
      el('h4', {}, t.mokhtasarHeading),
      el('p', { dir: 'rtl', lang: 'ar' }, byEdition.arabic_mokhtasar.content),
      el('small', { class: 'muted tiny' }, `${byEdition.arabic_mokhtasar.publisher?.credit || 'QuranEnc.com'} · ${byEdition.arabic_mokhtasar.publisher?.version || 'V1.0.0'}`)
    );
    more.append(mok);
  }
  if (byEdition.arabic_seraj) {
    const ser = el('section', { class: 'faith-commentary', 'data-edition': 'arabic_seraj' });
    ser.append(el('h4', {}, t.serajHeading));
    if (byEdition.arabic_seraj.empty) {
      ser.append(el('p', { class: 'muted tiny' }, t.serajBlank));
    } else {
      ser.append(el('p', { dir: 'rtl', lang: 'ar' }, byEdition.arabic_seraj.content));
    }
    ser.append(el('small', { class: 'muted tiny' }, `${byEdition.arabic_seraj.publisher?.credit || 'QuranEnc.com'} · ${byEdition.arabic_seraj.publisher?.version || 'V1.0.1'}`));
    more.append(ser);
  }
  card.append(more);

  // 5. Optional English meaning + its OWN verbatim footnotes ONLY
  if (data.english) {
    const enBox = el('section', {
      class: 'faith-english-block',
      dir: 'ltr',
      lang: 'en',
      'data-edition': data.english.edition
    });
    enBox.append(
      el('h4', {}, `${t.englishHeading} — ${data.english.edition}`),
      el('p', { class: 'faith-english-text' }, data.english.translation),
      el('h5', { class: 'tiny muted' }, t.footnotesHeading)
    );
    if (data.english.footnotesEmpty) {
      enBox.append(el('p', { class: 'muted tiny' }, t.footnotesBlank));
    } else {
      enBox.append(el('pre', { class: 'faith-footnotes-pre' }, data.english.footnotes));
    }
    if (data.english.sourceUrl) {
      enBox.append(makeSafeExternalLink(data.english.sourceUrl, data.english.sourceUrl));
    }
    if (data.english.publisher?.notice) {
      const edNotice = el('details', { class: 'faith-notice-details' });
      edNotice.append(
        el('summary', {}, `${data.english.edition} publisher notice`),
        el('pre', { class: 'faith-notice-pre', dir: 'ltr' }, data.english.publisher.notice)
      );
      enBox.append(edNotice);
    }
    card.append(enBox);
  }

  // 6. External Ibn Kathir link with explicit external-link notice (ZERO offline copy!)
  if (data.externalTafsir?.url) {
    const extBox = el('section', { class: 'faith-external-tafsir', 'data-offline': 'false' });
    extBox.append(
      el('h4', {}, t.externalTafsirHeading),
      el('p', { class: 'muted tiny' }, lang === 'en' ? data.externalTafsir.externalLinkNotice.en : data.externalTafsir.externalLinkNotice.ar),
      makeSafeExternalLink(data.externalTafsir.url, `${t.externalTafsirLink} ↗`)
    );
    card.append(extBox);
  }

  // 7. Completely decoupled general self-care hint
  appendSelfCareHint(card, data.selfCareHint, lang, t);
  return card;
}

export function renderHadithCard(data, { lang = 'ar', onQuarantine = null } = {}) {
  const t = LABELS[lang === 'en' ? 'en' : 'ar'];
  const card = el('article', { class: 'card faith-card', 'data-card-type': 'hadith' });

  if (!data || !data.available) {
    card.append(el('p', { class: 'muted' }, t.unavailable));
    return card;
  }
  if (data.integrityFailed) {
    card.append(el('p', { class: 'faith-alert', role: 'alert' }, t.integrityError));
    return card;
  }
  if (data.quarantined) {
    card.append(el('p', { class: 'faith-alert', role: 'status' }, `${data.key} — ${t.quarantinedMsg}`));
    return card;
  }
  if (!data.found) {
    card.append(el('p', { class: 'muted' }, t.noMatch));
    return card;
  }

  if (data.pairingBlocked && data.pairingNotice) {
    card.append(
      el('p', { class: 'faith-alert', role: 'note', 'data-pairing-blocked': 'true' },
        lang === 'en' ? data.pairingNotice.en : data.pairingNotice.ar)
    );
  }
  if (data.held && data.heldNotice) {
    card.append(
      el('p', { class: 'faith-notice-banner', role: 'note', 'data-held': 'true' },
        lang === 'en' ? data.heldNotice.en : data.heldNotice.ar)
    );
  }

  if (data.arabic) {
    // 1. Verbatim Arabic matn (title kept separate!)
    const matn = el('section', { class: 'faith-verbatim-block' });
    if (data.arabic.title) {
      matn.append(el('small', { class: 'muted tiny' }, `${t.hadithTitleNote} ${data.arabic.title}`));
    }
    const p = el('p', { class: 'faith-arabic-text', dir: 'rtl', lang: 'ar' });
    p.append(el('bdi', { dir: 'rtl' }, data.arabic.verbatim));
    const actions = el('div', { class: 'chips faith-actions' });
    actions.append(
      makeCopyButton(data.copyText, t.copyVerbatim, t.copied),
      makeCopyButton(data.copyReference, t.copyRef, t.copied)
    );
    if (onQuarantine) {
      const qBtn = el('button', { type: 'button', class: 'pill faith-quarantine-btn' }, t.quarantineBtn);
      qBtn.addEventListener('click', () => onQuarantine(data.key, data.arabic?.source?.version || 'v1.9.0'));
      actions.append(qBtn);
    }
    matn.append(p, actions);
    card.append(matn);

    // 2. Grade / Takhrij / Link
    const meta = el('section', { class: 'faith-ref-block tiny muted' });
    meta.append(
      el('div', {}, `${data.key} · ${t.gradeLabel}: ${data.arabic.grade} · ${t.takhrijLabel}: ${data.arabic.takhrij}`),
      makeSafeExternalLink(data.arabic.url, data.arabic.url)
    );
    if (data.arabic?.source?.notice) {
      const nd = el('details', { class: 'faith-notice-details' });
      nd.append(
        el('summary', {}, `${data.arabic.source.credit} ${data.arabic.source.version} notice`),
        el('pre', { class: 'faith-notice-pre', dir: 'ltr' }, data.arabic.source.notice)
      );
      meta.append(nd);
    }
    card.append(meta);

    // 3. Explanation / word meanings / benefits
    const exp = el('section', { class: 'faith-commentary' });
    exp.append(el('h4', {}, t.explanationHeading), el('p', { dir: 'rtl', lang: 'ar' }, data.arabic.explanation));
    card.append(exp);
    if (data.arabic.wordMeanings) {
      const wm = el('section', { class: 'faith-commentary' });
      wm.append(el('h4', {}, t.wordsHeading), el('p', { dir: 'rtl', lang: 'ar' }, data.arabic.wordMeanings));
      card.append(wm);
    }
    if (data.arabic.benefits) {
      const bn = el('section', { class: 'faith-commentary' });
      bn.append(el('h4', {}, t.benefitsHeading), el('p', { dir: 'rtl', lang: 'ar' }, data.arabic.benefits));
      card.append(bn);
    }
  }

  // 4. Optional matched English narration (ONLY when ar_match=1 and reviewEligible!)
  if (data.english && !data.pairingBlocked) {
    const en = el('section', { class: 'faith-english-block', dir: 'ltr', lang: 'en' });
    en.append(
      el('h4', {}, t.enHadithHeading),
      el('p', { class: 'faith-english-text' }, data.english.verbatim),
      el('small', { class: 'muted tiny' }, `${t.gradeLabel}: ${data.english.grade} · ${t.takhrijLabel}: ${data.english.takhrij}`),
      el('p', {}, data.english.explanation),
      data.english.benefits ? el('p', { class: 'tiny muted' }, data.english.benefits) : el('span', {}),
      makeSafeExternalLink(data.english.url, data.english.url)
    );
    if (data.english.source?.notice) {
      const edNotice = el('details', { class: 'faith-notice-details' });
      edNotice.append(
        el('summary', {}, 'HadeethEnc EN v1.25.0 notice'),
        el('pre', { class: 'faith-notice-pre', dir: 'ltr' }, data.english.source.notice)
      );
      en.append(edNotice);
    }
    card.append(en);
  }

  // 5. Completely decoupled general self-care hint
  appendSelfCareHint(card, data.selfCareHint, lang, t);
  return card;
}

export function mountFaithReader(root, { apiBase = '/api/faith', initialLang = 'ar', fetcher = fetch } = {}) {
  if (!root) throw new Error('mountFaithReader requires a root element');

  let lang = initialLang === 'en' ? 'en' : 'ar';
  let enabled = false;
  let activeTab = 'ayah';
  let englishEdition = 'none';
  let abortCtrl = null;
  let storageOk = true;

  try {
    enabled = localStorage.getItem(ENABLED_STORAGE_KEY) === '1';
    englishEdition = localStorage.getItem(EDITION_STORAGE_KEY) || 'none';
  } catch {
    storageOk = false;
    enabled = false;
  }

  const persistEnabled = (value) => {
    enabled = value;
    if (!storageOk) return;
    try {
      if (value) localStorage.setItem(ENABLED_STORAGE_KEY, '1');
      else localStorage.removeItem(ENABLED_STORAGE_KEY);
    } catch { /* ignore */ }
  };

  const persistEdition = (value) => {
    englishEdition = value;
    if (!storageOk) return;
    try {
      localStorage.setItem(EDITION_STORAGE_KEY, value);
    } catch { /* ignore */ }
  };

  const cancelPending = () => {
    if (abortCtrl) {
      abortCtrl.abort();
      abortCtrl = null;
    }
  };

  let starterCache = null;
  async function loadStarterFallback() {
    if (starterCache) return starterCache;
    const res = await fetcher('data/faith-verbatim-starter.json', { method: 'GET', cache: 'force-cache', headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    starterCache = await res.json();
    return starterCache;
  }

  async function apiGet(subPath) {
    cancelPending();
    abortCtrl = new AbortController();
    try {
      const res = await fetcher(`${apiBase}${subPath}`, {
        method: 'GET',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        signal: abortCtrl.signal
      });
      const ct = res.headers?.get?.('content-type') || '';
      if (res.ok && ct.includes('application/json')) return res.json();
      if (res.status !== 404 && ct.includes('application/json')) throw new Error(`HTTP ${res.status}`);
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
    }
    const starter = await loadStarterFallback();
    if (!starter) throw new Error('Faith corpus unavailable');
    const parsed = new URL(`https://local.invalid${subPath}`);
    const p = parsed.pathname;
    if (p === '/notices') return starter.notices;
    if (p === '/support-match') return starter.supportMatch;
    if (p === '/ayah') {
      const key = `${parsed.searchParams.get('surah')}:${parsed.searchParams.get('ayah')}`;
      const ed = parsed.searchParams.get('edition') || 'none';
      const hit = starter.ayahs?.[key];
      return hit ? (hit[ed] || hit.none) : { available: true, found: false, key: `Q:${key}`, reason: 'not_in_preview_starter' };
    }
    if (p === '/hadith') {
      const id = String(parsed.searchParams.get('id') || '');
      const hit = starter.hadiths?.[id];
      return hit || { available: true, found: false, key: `H:${id}`, reason: 'not_in_preview_starter' };
    }
    if (p === '/search') {
      const q = (parsed.searchParams.get('q') || '').trim().toLowerCase();
      const sLang = parsed.searchParams.get('lang') === 'en' ? 'en' : 'ar';
      const results = [];
      for (const [k, obj] of Object.entries(starter.ayahs || {})) {
        const card = obj.english_saheeh || obj.none;
        const text = sLang === 'en' ? (card?.english?.translation || '') : (card?.arabic?.verbatim || '');
        if (!q || text.toLowerCase().includes(q)) results.push({ key: `Q:${k}`, source: sLang === 'en' ? 'english_saheeh' : 'tanzil', verbatim: text });
      }
      for (const [id, h] of Object.entries(starter.hadiths || {})) {
        const text = sLang === 'en' ? (h?.english?.matn || '') : (h?.arabic?.matn || '');
        if (text && (!q || text.toLowerCase().includes(q))) results.push({ key: `H:${id}`, source: 'hadeethenc', verbatim: text });
      }
      return { available: true, results: results.slice(0, 20), previewStarter: true };
    }
    throw new Error('Faith endpoint unavailable');
  }

  function render() {
    const t = LABELS[lang];
    root.replaceChildren();
    root.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr');
    root.setAttribute('lang', lang);

    const header = el('div', { class: 'card-h' });
    header.append(el('h2', {}, t.sectionTitle));
    const headBtns = el('div', { class: 'chips' });
    const langBtn = el('button', { type: 'button', class: 'pill' }, t.langSwitch);
    langBtn.addEventListener('click', () => { lang = lang === 'ar' ? 'en' : 'ar'; render(); });
    headBtns.append(langBtn);
    if (enabled) {
      const hideBtn = el('button', { type: 'button', class: 'pill faith-kill-switch' }, t.hideBtn);
      hideBtn.addEventListener('click', () => {
        cancelPending();
        persistEnabled(false);
        render();
      });
      headBtns.append(hideBtn);
    }
    header.append(headBtns);

    if (!enabled) {
      const gate = el('section', { class: 'card faith-off-gate', 'data-faith-enabled': 'false' });
      const enableBtn = el('button', { type: 'button', class: 'btn faith-enable-btn' }, t.enableBtn);
      enableBtn.addEventListener('click', () => {
        persistEnabled(true);
        render();
      });
      gate.append(header, el('p', { class: 'muted' }, t.offBanner), enableBtn);
      root.append(gate);
      return;
    }

    const shell = el('section', { class: 'card faith-shell', 'data-faith-enabled': 'true' });
    shell.append(header);

    const tabs = el('nav', { class: 'chips faith-tabs', role: 'tablist' });
    for (const [key, label] of [
      ['ayah', lang === 'ar' ? 'القرآن الكريم' : 'Quran'],
      ['hadith', lang === 'ar' ? 'أحاديث صحيحة' : 'Sahih Hadith'],
      ['search', lang === 'ar' ? 'بحث' : 'Search']
    ]) {
      const btn = el('button', {
        type: 'button',
        role: 'tab',
        class: activeTab === key ? 'pill faith-tab-active' : 'pill',
        'aria-selected': activeTab === key ? 'true' : 'false'
      }, label);
      btn.addEventListener('click', () => { activeTab = key; render(); });
      tabs.append(btn);
    }
    shell.append(tabs);

    const output = el('div', { class: 'faith-output', 'aria-live': 'polite' });

    const handleQuarantine = async (recordId, sourceVersion) => {
      try {
        await fetcher(`${apiBase}/quarantine`, {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ recordId, sourceVersion, reasonCode: 'reader_flag' })
        });
      } catch { /* local-only fallback still notifies */ }
      output.replaceChildren(el('p', { class: 'faith-alert', role: 'status' }, `${recordId} — ${t.quarantinedMsg}`));
    };

    const SURAH_LIST = [
      [1, 'الفاتحة', 'Al-Fatihah'], [2, 'البقرة', 'Al-Baqarah'], [3, 'آل عمران', 'Ali Imran'],
      [18, 'الكهف', 'Al-Kahf'], [36, 'يس', 'Ya-Sin'], [55, 'الرحمن', 'Ar-Rahman'],
      [67, 'الملك', 'Al-Mulk'], [93, 'الضحى', 'Ad-Duha'], [94, 'الشرح', 'Ash-Sharh'],
      [97, 'القدر', 'Al-Qadr'], [103, 'العصر', 'Al-Asr'], [108, 'الكوثر', 'Al-Kawthar'],
      [112, 'الإخلاص', 'Al-Ikhlas'], [113, 'الفلق', 'Al-Falaq'], [114, 'الناس', 'An-Nas']
    ];
    const QUICK_READS = [
      [1, 1, 'الفاتحة', 'Al-Fatihah'],
      [2, 255, 'آية الكرسي', 'Ayat Al-Kursi'],
      [2, 286, 'خواتيم البقرة', 'Al-Baqarah 2:286'],
      [94, 5, 'إن مع العسر يسرا', 'Ash-Sharh 94:5'],
      [112, 1, 'الإخلاص', 'Al-Ikhlas'],
      [113, 1, 'الفلق', 'Al-Falaq'],
      [114, 1, 'الناس', 'An-Nas']
    ];
    const QUICK_HADITHS = [1751, 2950, 2960, 2970, 2980, 3001, 3002, 3005, 3010, 3020];

    if (activeTab === 'ayah') {
      const quickBar = el('div', { class: 'chips faith-quick-chips', style: 'margin:8px 0' });
      const loadAyah = async (s, a, edVal) => {
        output.replaceChildren(el('p', { class: 'muted tiny' }, t.loading));
        try {
          const edParam = edVal && edVal !== 'none' ? `&edition=${encodeURIComponent(edVal)}` : '';
          const data = await apiGet(`/ayah?surah=${encodeURIComponent(s)}&ayah=${encodeURIComponent(a)}${edParam}`);
          output.replaceChildren(renderAyahCard(data, { lang, onQuarantine: handleQuarantine }));
        } catch (err) {
          if (err?.name !== 'AbortError') output.replaceChildren(el('p', { class: 'muted' }, t.unavailable));
        }
      };

      const form = el('form', { class: 'faith-form' });
      const surahSel = el('select', { 'aria-label': t.surahLabel });
      for (const [num, sAr, sEn] of SURAH_LIST) {
        const opt = el('option', { value: String(num) }, `${num}. ${lang === 'ar' ? sAr : sEn}`);
        if (num === 2) opt.selected = true;
        surahSel.append(opt);
      }
      const ayahIn = el('input', { type: 'number', min: 1, max: 286, value: '255', 'aria-label': t.ayahLabel });
      const edSel = el('select', { 'aria-label': t.editionLabel });
      for (const [val, lbl] of [
        ['none', t.editionNone],
        ['english_saheeh', t.editionSaheeh],
        ['english_hilali_khan', t.editionHilali]
      ]) {
        const opt = el('option', { value: val }, lbl);
        if (val === englishEdition) opt.selected = true;
        edSel.append(opt);
      }
      edSel.addEventListener('change', () => persistEdition(edSel.value));
      const submit = el('button', { type: 'submit', class: 'btn' }, t.loadBtn);
      form.append(surahSel, ayahIn, edSel, submit);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        await loadAyah(surahSel.value, ayahIn.value, edSel.value);
      });

      for (const [s, a, qAr, qEn] of QUICK_READS) {
        const chip = el('button', { type: 'button', class: 'pill faith-quick-btn' }, lang === 'ar' ? qAr : qEn);
        chip.addEventListener('click', () => {
          surahSel.value = String(s);
          ayahIn.value = String(a);
          void loadAyah(s, a, edSel.value);
        });
        quickBar.append(chip);
      }
      shell.append(quickBar, form, output);
    } else if (activeTab === 'hadith') {
      const quickH = el('div', { class: 'chips faith-quick-chips', style: 'margin:8px 0' });
      const form = el('form', { class: 'faith-form' });
      const idIn = el('input', { type: 'number', min: 1, value: '1751', 'aria-label': t.hadithIdLabel });
      const submit = el('button', { type: 'submit', class: 'btn' }, t.loadBtn);
      const loadHadith = async (idVal) => {
        output.replaceChildren(el('p', { class: 'muted tiny' }, t.loading));
        try {
          const data = await apiGet(`/hadith?id=${encodeURIComponent(idVal)}`);
          output.replaceChildren(renderHadithCard(data, { lang, onQuarantine: handleQuarantine }));
        } catch (err) {
          if (err?.name !== 'AbortError') output.replaceChildren(el('p', { class: 'muted' }, t.unavailable));
        }
      };
      QUICK_HADITHS.forEach((hid, idx) => {
        const chip = el('button', { type: 'button', class: 'pill faith-quick-btn' }, lang === 'ar' ? `حديث #${idx + 1}` : `Hadith #${idx + 1}`);
        chip.addEventListener('click', () => { idIn.value = String(hid); void loadHadith(hid); });
        quickH.append(chip);
      });
      form.append(idIn, submit);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        await loadHadith(idIn.value);
      });
      shell.append(quickH, form, output);
    } else if (activeTab === 'search') {
      const form = el('form', { class: 'faith-form' });
      const qIn = el('input', { type: 'search', maxlength: 200, placeholder: t.searchPlaceholder, 'aria-label': t.searchPlaceholder });
      const langSel = el('select', { 'aria-label': 'Search language' });
      langSel.append(el('option', { value: 'ar' }, 'العربية'), el('option', { value: 'en' }, 'English'));
      const submit = el('button', { type: 'submit', class: 'btn' }, t.searchBtn);
      form.append(qIn, langSel, submit);
      form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        output.replaceChildren(el('p', { class: 'muted tiny' }, t.loading));
        try {
          const data = await apiGet(`/search?q=${encodeURIComponent(qIn.value)}&lang=${encodeURIComponent(langSel.value)}&limit=20`);
          if (!data.available) {
            output.replaceChildren(el('p', { class: 'muted' }, t.unavailable));
            return;
          }
          if (!data.results?.length) {
            output.replaceChildren(el('p', { class: 'muted' }, t.noMatch));
            return;
          }
          const list = el('div', { class: 'faith-search-list' });
          for (const hit of data.results) {
            const item = el('article', { class: 'card faith-search-hit' });
            item.append(
              el('small', { class: 'muted tiny' }, `${hit.key} · ${hit.source || hit.edition || ''}`),
              el('p', { dir: langSel.value === 'ar' ? 'rtl' : 'ltr' }, hit.verbatim)
            );
            list.append(item);
          }
          output.replaceChildren(list);
        } catch (err) {
          if (err?.name !== 'AbortError') output.replaceChildren(el('p', { class: 'muted' }, t.unavailable));
        }
      });
      shell.append(form, output);
    }

    // Collapsed Sources & R03 HOLD Notice (keeps main tabs uncluttered while preserving full transparency)
    const metaDetails = el('details', { class: 'faith-meta-details', style: 'margin-top:12px' });
    metaDetails.append(el('summary', {}, lang === 'ar' ? 'المصادر الموثقة وحالة المطابقة العاطفية (R03)' : 'Verified Sources & Emotional-Match Gate (R03)'));
    const metaBody = el('div', { style: 'margin-top:8px;display:grid;gap:8px' });
    metaBody.append(el('p', { class: 'tiny muted' }, lang === 'ar'
      ? 'جميع النصوص تُعرض حرفيًا من قواعد موثقة مع بصمة SHA-256 بدون أي توليد ذكاء اصطناعي. ميزة المطابقة العاطفية التلقائية (R03) متوقفة حاليًا على approval_required_hold بانتظار اعتماد بشري مختص.'
      : 'All texts render verbatim from verified corpora with SHA-256 integrity checks and zero AI rewriting. Emotional-support auto-matching (R03) remains on approval_required_hold pending human review.'));
    metaDetails.append(metaBody);
    metaDetails.addEventListener('toggle', () => {
      if (!metaDetails.open || metaBody.dataset.loaded) return;
      metaBody.dataset.loaded = '1';
      apiGet('/notices').then(data => {
        for (const src of (data.arabicSources || [])) {
          const art = el('article', { class: 'card' });
          art.append(el('h4', {}, `${src.credit} — ${src.version}`), makeSafeExternalLink(src.url, src.url));
          metaBody.append(art);
        }
      }).catch(() => {});
    });
    shell.append(metaDetails);

    root.append(shell);
  }

  render();
  return {
    destroy() {
      cancelPending();
      root.replaceChildren();
    },
    disable() {
      cancelPending();
      persistEnabled(false);
      render();
    },
    isEnabled: () => enabled
  };
}
