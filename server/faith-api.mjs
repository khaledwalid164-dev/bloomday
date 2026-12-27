// Read-only authenticated bilingual Faith corpus service for BloomDay (R01..R04, v3/sources.md).
// - Zero AI generation, rewriting, paraphrasing, completion, simplification, or machine translation.
// - Opens faith.sqlite (v2) and english.sqlite (v3) strictly READ-ONLY.
// - Verifies SHA-256 digest of every record before returning; hides/rejects on any mismatch.
// - Blocks ar_match=0 English hadith records (e.g. 5457, 65065) from automatic AR-EN pairing.
// - Keeps all publisher notices, versions, licenses, and original titles verbatim.
// - Emotional-support matching (R03) is strictly gated behind an externally signed scholar+clinical
//   approval manifest file; returns approval_required_hold when absent or invalid.
// - Off by default: zero proactive notifications, zero telemetry, zero query upload.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_FAITH_DB =
  process.env.BLOOMDAY_FAITH_DB ||
  'E:\\AI-Workspace\\BloomDay-Lab\\run-20261227\\kit\\BloomDay-Antigravity\\v2\\faith.sqlite';

export const DEFAULT_ENGLISH_DB =
  process.env.BLOOMDAY_ENGLISH_DB ||
  'E:\\AI-Workspace\\BloomDay-Lab\\run-20261227\\kit\\BloomDay-Antigravity\\v3\\english.sqlite';

export const ALLOWED_ENGLISH_EDITIONS = Object.freeze([
  'english_saheeh',
  'english_hilali_khan'
]);

const ARABIC_COMMENTARY_ORDER = Object.freeze([
  'arabic_moyassar',
  'arabic_mokhtasar',
  'arabic_seraj'
]);

const QURAN_KEY_RE = /^Q:([1-9]\d{0,2}):([1-9]\d{0,2})$/;
const HADITH_KEY_RE = /^H:([1-9]\d*)$/;

const DECOUPLED_SELF_CARE_HINT = Object.freeze({
  decoupledFromReligiousText: true,
  attributedToText: false,
  ar: 'فعل مساندة عام اختياري ومستقل تمامًا عن النص أعلاه: يمكنك أخذ نفس هادئ، أو فتح مساحة كتابة خاصة، أو التواصل مع شخص موثوق.',
  en: 'Optional general self-care action (completely independent of the religious text above): take a calm breath, open a private journal note, or reach out to a trusted person.'
});

const HELD_GRADE_NOTICE = Object.freeze({
  ar: 'محتجز ضمن التصفية الأولية المحافظة التي تقبل للمراجعة حقل «صحيح» المطابق تمامًا فقط. لا يصنّف BloomDay السجلات المحتجزة الأخرى بالضعف.',
  en: 'Held under the conservative initial review filter that accepts only records whose grade matches exactly "صحيح". BloomDay does not label other held records as weak.'
});

const PAIRING_BLOCKED_NOTICE = Object.freeze({
  ar: 'تم حجب الاقتران الآلي بين النص العربي والإنجليزي لأن ar_match=0؛ يُحتفظ بالأصلين منفصلين للمراجعة اليدوية من المالك فقط.',
  en: 'Automatic Arabic-English pairing is blocked because ar_match=0; both source originals are retained separately for manual owner review only.'
});

const EXTERNAL_TAFSIR_NOTICE = Object.freeze({
  ar: 'رابط خارجي فقط لتفسير ابن كثير المختصر بالإنجليزية على Quran.com. لا توجد نسخة محلية؛ الضغط يفتح الموقع الخارجي وينقل المرجع إليه.',
  en: 'External link only to abridged Ibn Kathir tafsir (English) on Quran.com. No offline copy is stored; clicking opens the external site and sends the verse reference to it.'
});

function computeDigest(fields) {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify(fields))
    .digest('hex');
}

function constantTimeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length || !/^[0-9a-f]+$/i.test(a) || !/^[0-9a-f]+$/i.test(b)) return false;
  return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

function verifyRowDigest(row, fields) {
  if (!row || typeof row.digest !== 'string') return false;
  return constantTimeHexEqual(computeDigest(fields), row.digest);
}

function escapeLike(input) {
  return input.replace(/[\\%_]/g, '\\$&');
}

function toPosInt(val) {
  if (typeof val === 'number') return Number.isInteger(val) && val > 0 ? val : null;
  if (typeof val === 'string' && /^[1-9]\d*$/.test(val.trim())) return Number(val.trim());
  return null;
}

function canonicalManifestPayload(manifest) {
  return JSON.stringify({
    version: manifest.version,
    issuedAt: manifest.issuedAt,
    expiresAt: manifest.expiresAt,
    scholarReviewer: manifest.scholarReviewer,
    clinicalReviewer: manifest.clinicalReviewer,
    entries: manifest.entries
  });
}

function openReadOnly(dbPath) {
  if (!dbPath || typeof dbPath !== 'string') {
    return { db: null, available: false, reason: 'path_not_configured' };
  }
  try {
    if (!fs.existsSync(dbPath)) {
      return { db: null, available: false, reason: 'corpus_file_missing' };
    }
    const db = new DatabaseSync(dbPath, { readOnly: true });
    return { db, available: true, reason: null };
  } catch (err) {
    return { db: null, available: false, reason: 'corpus_open_failed', errorCode: err?.code || 'ERR_OPEN' };
  }
}

function loadQuarantine(quarantinePath) {
  const map = new Map();
  if (!quarantinePath || !fs.existsSync(quarantinePath)) return map;
  try {
    const raw = JSON.parse(fs.readFileSync(quarantinePath, 'utf8'));
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (item && typeof item.recordId === 'string') {
          map.set(item.recordId, item);
        }
      }
    }
  } catch {
    // Ignore malformed quarantine file; start empty without modifying source DBs.
  }
  return map;
}

function saveQuarantine(quarantinePath, map) {
  if (!quarantinePath) return false;
  fs.mkdirSync(path.dirname(quarantinePath), { recursive: true });
  fs.writeFileSync(quarantinePath, JSON.stringify(Array.from(map.values()), null, 2), 'utf8');
  return true;
}

export function createFaithService(options = {}) {
  const faithDbPath = options.faithDbPath ?? DEFAULT_FAITH_DB;
  const englishDbPath = options.englishDbPath ?? DEFAULT_ENGLISH_DB;
  const approvalManifestPath = options.approvalManifestPath ?? process.env.BLOOMDAY_FAITH_APPROVAL_MANIFEST ?? null;
  const scholarPublicKeyPem = options.scholarPublicKeyPem ?? process.env.BLOOMDAY_FAITH_SCHOLAR_PUBKEY ?? null;
  const clinicalPublicKeyPem = options.clinicalPublicKeyPem ?? process.env.BLOOMDAY_FAITH_CLINICAL_PUBKEY ?? null;
  const quarantinePath = options.quarantinePath ?? null;
  const adminToken = options.adminToken ?? process.env.BLOOMDAY_FAITH_ADMIN_TOKEN ?? null;
  const reviewQueuePath = options.reviewQueuePath ?? (quarantinePath ? `${quarantinePath}.review-queue.json` : null);

  const faithState = openReadOnly(faithDbPath);
  const englishState = openReadOnly(englishDbPath);
  const quarantine = loadQuarantine(quarantinePath);
  const reviewQueue = [];
  if (reviewQueuePath && fs.existsSync(reviewQueuePath)) {
    try {
      const parsedQueue = JSON.parse(fs.readFileSync(reviewQueuePath, 'utf8'));
      if (Array.isArray(parsedQueue)) reviewQueue.push(...parsedQueue);
    } catch { /* ignore malformed review queue file */ }
  }

  const policy = Object.freeze({
    defaultEnabled: false,
    proactiveNotifications: false,
    telemetryEnabled: false,
    inferReligionFromProfile: false,
    uploadReligiousQueries: false,
    aiGenerationAllowed: false,
    machineTranslationAllowed: false,
    offlineIbnKathirAvailable: false,
    externalIbnKathirOnly: true
  });

  function readArMetadataMap() {
    const out = {};
    if (!faithState.db) return out;
    for (const row of faithState.db.prepare('SELECT source, version, credit, url, notice FROM metadata').all()) {
      out[row.source] = {
        source: row.source,
        version: row.version,
        credit: row.credit,
        url: row.url,
        notice: row.notice
      };
    }
    return out;
  }

  function readEnNoticesMap() {
    const out = {};
    if (!englishState.db) return out;
    for (const row of englishState.db.prepare('SELECT edition, notice FROM notices').all()) {
      out[row.edition] = {
        edition: row.edition,
        notice: row.notice
      };
    }
    return out;
  }

  function getStatus() {
    const counts = faithState.db
      ? {
          ayahs: faithState.db.prepare('SELECT COUNT(*) AS c FROM ayah').get().c,
          commentaries: faithState.db.prepare('SELECT COUNT(*) AS c FROM commentary').get().c,
          hadithTotal: faithState.db.prepare('SELECT COUNT(*) AS c FROM hadith').get().c,
          hadithEligibleForReview: faithState.db.prepare('SELECT COUNT(*) AS c FROM eligible_for_review').get().c
        }
      : null;
    if (counts) {
      counts.hadithHeld = counts.hadithTotal - counts.hadithEligibleForReview;
    }
    const englishCounts = englishState.db
      ? {
          meanings: englishState.db.prepare('SELECT COUNT(*) AS c FROM meanings').get().c,
          narrationsTotal: englishState.db.prepare('SELECT COUNT(*) AS c FROM narrations').get().c,
          narrationsArMatched: englishState.db.prepare('SELECT COUNT(*) AS c FROM narrations WHERE ar_match = 1').get().c,
          narrationsPairingBlocked: englishState.db.prepare('SELECT COUNT(*) AS c FROM narrations WHERE ar_match = 0').get().c
        }
      : null;

    return {
      available: faithState.available,
      arabicCorpus: { available: faithState.available, readOnly: true, reason: faithState.reason },
      englishCorpus: { available: englishState.available, readOnly: true, reason: englishState.reason },
      counts,
      englishCounts,
      quarantinedCount: quarantine.size,
      supportMatchingEnabled: false,
      supportMatchingReason: verifyApprovalManifest().valid ? 'manifest_present_consent_required' : 'approval_required_hold',
      policy
    };
  }

  function getCorpusNotices() {
    if (!faithState.available && !englishState.available) {
      return {
        available: false,
        reason: 'corpus_unavailable',
        arabicSources: [],
        englishSources: [],
        externalTafsir: {
          name: 'Tafsir Ibn Kathir (abridged, English)',
          provider: 'Quran.com',
          availableOffline: false,
          urlPattern: 'https://quran.com/{surah}:{ayah}/tafsirs/en-tafisr-ibn-kathir',
          externalLinkNotice: EXTERNAL_TAFSIR_NOTICE
        },
        policy
      };
    }

    const arabicSources = faithState.db
      ? faithState.db
          .prepare('SELECT source, version, credit, url, notice FROM metadata ORDER BY source')
          .all()
          .map((r) => ({ source: r.source, version: r.version, credit: r.credit, url: r.url, notice: r.notice }))
      : [];

    const englishSources = englishState.db
      ? englishState.db
          .prepare('SELECT edition, notice FROM notices ORDER BY edition')
          .all()
          .map((r) => ({ edition: r.edition, notice: r.notice }))
      : [];

    const blockedAutoPairingIds = englishState.db
      ? englishState.db.prepare('SELECT id FROM narrations WHERE ar_match = 0 ORDER BY id').all().map((r) => r.id)
      : [];

    const heldArabicHadithCount = faithState.db
      ? faithState.db.prepare('SELECT COUNT(*) AS c FROM hadith').get().c -
        faithState.db.prepare('SELECT COUNT(*) AS c FROM eligible_for_review').get().c
      : null;

    return {
      available: true,
      arabicAvailable: faithState.available,
      englishAvailable: englishState.available,
      arabicSources,
      englishSources,
      heldArabicHadithCount,
      heldNotice: HELD_GRADE_NOTICE,
      blockedAutoPairingIds,
      pairingBlockedNotice: PAIRING_BLOCKED_NOTICE,
      externalTafsir: {
        name: 'Tafsir Ibn Kathir (abridged, English)',
        provider: 'Quran.com',
        availableOffline: false,
        urlPattern: 'https://quran.com/{surah}:{ayah}/tafsirs/en-tafisr-ibn-kathir',
        externalLinkNotice: EXTERNAL_TAFSIR_NOTICE
      },
      policy
    };
  }

  function getAyahCard(surahInput, ayahInput, edition = null) {
    if (!faithState.available) {
      return { available: false, reason: faithState.reason || 'corpus_unavailable', policy };
    }
    const surah = toPosInt(surahInput);
    const ayah = toPosInt(ayahInput);
    if (!surah || !ayah || surah > 114) {
      return { available: true, found: false, reason: 'invalid_reference' };
    }
    const selectedEdition = edition && edition !== 'none' ? String(edition) : null;
    if (selectedEdition && !ALLOWED_ENGLISH_EDITIONS.includes(selectedEdition)) {
      return { available: true, found: false, reason: 'invalid_edition', allowedEditions: ALLOWED_ENGLISH_EDITIONS };
    }

    const key = `Q:${surah}:${ayah}`;
    if (quarantine.has(key)) {
      return {
        available: true,
        found: true,
        key,
        quarantined: true,
        reason: 'quarantined_for_owner_review',
        quarantine: quarantine.get(key)
      };
    }

    const ayahRow = faithState.db
      .prepare('SELECT s, a, original, digest FROM ayah WHERE s = ? AND a = ?')
      .get(surah, ayah);
    if (!ayahRow) {
      return { available: true, found: false, key, reason: 'reference_not_found' };
    }
    if (!verifyRowDigest(ayahRow, [ayahRow.s, ayahRow.a, ayahRow.original])) {
      return { available: true, found: false, key, integrityFailed: true, reason: 'integrity_failed' };
    }

    const commentaryRows = faithState.db
      .prepare('SELECT source, s, a, content, note, digest FROM commentary WHERE s = ? AND a = ? ORDER BY source')
      .all(surah, ayah);
    if (commentaryRows.length !== 3) {
      return { available: true, found: false, key, integrityFailed: true, reason: 'missing_commentary_references' };
    }

    const meta = readArMetadataMap();
    const bySource = {};
    for (const row of commentaryRows) {
      if (!verifyRowDigest(row, [row.source, row.s, row.a, row.content, row.note])) {
        return { available: true, found: false, key, integrityFailed: true, reason: 'integrity_failed', failedSource: row.source };
      }
      bySource[row.source] = {
        edition: row.source,
        content: row.content ?? '',
        empty: !(row.content && row.content.length > 0),
        footnote: row.note ?? '',
        url: `https://quranenc.com/ar/browse/${row.source}/${surah}#ayah-${ayah}`,
        publisher: meta[row.source] || null
      };
    }

    const commentaries = ARABIC_COMMENTARY_ORDER
      .filter((k) => Object.prototype.hasOwnProperty.call(bySource, k))
      .map((k) => bySource[k]);

    let english = null;
    let englishStatus = selectedEdition ? 'unavailable' : 'not_requested';
    if (selectedEdition) {
      if (!englishState.available) {
        englishStatus = 'english_corpus_unavailable';
      } else {
        const enRow = englishState.db
          .prepare('SELECT s, a, edition, translation, footnotes, source_url, external_tafsir, digest FROM meanings WHERE s = ? AND a = ? AND edition = ?')
          .get(surah, ayah, selectedEdition);
        if (!enRow) {
          englishStatus = 'not_found';
        } else if (
          !verifyRowDigest(enRow, [
            enRow.s,
            enRow.a,
            enRow.edition,
            enRow.translation,
            enRow.footnotes,
            enRow.source_url,
            enRow.external_tafsir
          ])
        ) {
          return {
            available: true,
            found: false,
            key,
            integrityFailed: true,
            reason: 'integrity_failed',
            failedSource: selectedEdition
          };
        } else {
          const enNotices = readEnNoticesMap();
          english = {
            edition: enRow.edition,
            translation: enRow.translation,
            footnotes: enRow.footnotes ?? '',
            footnotesEmpty: !(enRow.footnotes && enRow.footnotes.trim().length > 0),
            sourceUrl: enRow.source_url,
            publisher: enNotices[enRow.edition] || null
          };
          englishStatus = 'verified';
        }
      }
    }

    const tanzilMeta = meta.tanzil || {
      source: 'tanzil',
      version: '1.1',
      credit: 'Tanzil Project',
      url: 'https://tanzil.net/',
      notice: ''
    };

    const card = {
      available: true,
      found: true,
      type: 'ayah',
      key,
      surah,
      ayah,
      arabic: {
        verbatim: ayahRow.original,
        dir: 'rtl',
        digest: ayahRow.digest,
        source: tanzilMeta
      },
      reference: {
        key,
        surah,
        ayah,
        label: `${surah}:${ayah}`,
        sourceCredit: tanzilMeta.credit,
        version: tanzilMeta.version,
        url: tanzilMeta.url
      },
      copyText: ayahRow.original,
      copyReference: `${surah}:${ayah} — ${tanzilMeta.credit} v${tanzilMeta.version} (${tanzilMeta.url})`,
      commentaries,
      englishStatus,
      english,
      externalTafsir: {
        name: 'Tafsir Ibn Kathir (abridged, English)',
        provider: 'Quran.com',
        availableOffline: false,
        url: `https://quran.com/${surah}:${ayah}/tafsirs/en-tafisr-ibn-kathir`,
        externalLinkNotice: EXTERNAL_TAFSIR_NOTICE
      },
      selfCareHint: DECOUPLED_SELF_CARE_HINT,
      cardOrder: [
        'arabic',
        'reference',
        'arabic_moyassar',
        'arabic_mokhtasar_and_seraj',
        'english_meaning_and_own_footnotes',
        'external_ibn_kathir_link',
        'decoupled_self_care_hint'
      ],
      aiModified: false,
      recordDigest: computeDigest({
        key,
        ayahDigest: ayahRow.digest,
        commentaries: commentaries.map((c) => [c.edition, c.content, c.footnote]),
        english: english ? [english.edition, english.translation, english.footnotes] : null
      })
    };

    return card;
  }

  function getHadithCard(idInput, cardOptions = {}) {
    if (!faithState.available) {
      return { available: false, reason: faithState.reason || 'corpus_unavailable', policy };
    }
    const id = toPosInt(idInput);
    if (!id) {
      return { available: true, found: false, reason: 'invalid_reference' };
    }
    const key = `H:${id}`;
    if (quarantine.has(key)) {
      return {
        available: true,
        found: true,
        key,
        id,
        quarantined: true,
        reason: 'quarantined_for_owner_review',
        quarantine: quarantine.get(key)
      };
    }

    const row = faithState.db
      .prepare('SELECT id, title, hadith_text, explanation, word_meanings, benefits, grade, takhrij, link, digest FROM hadith WHERE id = ?')
      .get(id);
    if (!row) {
      return { available: true, found: false, key, id, reason: 'reference_not_found' };
    }
    if (
      !verifyRowDigest(row, [
        row.id,
        row.title,
        row.hadith_text,
        row.explanation,
        row.word_meanings,
        row.benefits,
        row.grade,
        row.takhrij,
        row.link
      ])
    ) {
      return { available: true, found: false, key, id, integrityFailed: true, reason: 'integrity_failed' };
    }

    const reviewEligible =
      row.grade === 'صحيح' &&
      typeof row.explanation === 'string' &&
      row.explanation.length > 0 &&
      typeof row.takhrij === 'string' &&
      row.takhrij.length > 0;

    let enRow = null;
    let pairingBlocked = false;
    let pairingReason = null;
    let englishIntegrityFailed = false;
    if (englishState.available) {
      const candidate = englishState.db
        .prepare('SELECT id, body, explanation, benefits, grade, takhrij, url, ar_match, digest FROM narrations WHERE id = ?')
        .get(id);
      if (candidate) {
        if (
          !verifyRowDigest(candidate, [
            candidate.id,
            candidate.body,
            candidate.explanation,
            candidate.benefits,
            candidate.grade,
            candidate.takhrij,
            candidate.url,
            candidate.ar_match
          ])
        ) {
          englishIntegrityFailed = true;
        } else if (candidate.ar_match !== 1) {
          pairingBlocked = true;
          pairingReason = 'ar_match_zero_mismatch';
        } else {
          enRow = candidate;
        }
      }
    }

    if (englishIntegrityFailed) {
      return { available: true, found: false, key, id, integrityFailed: true, reason: 'integrity_failed', failedSource: 'hadith-en' };
    }

    const meta = readArMetadataMap();
    const hadithMeta = meta.hadith || {
      source: 'hadith',
      version: 'v1.9.0',
      credit: 'HadeethEnc.com',
      url: 'https://hadeethenc.com/ar/home',
      notice: ''
    };
    const enNotices = readEnNoticesMap();
    const includeHeld = cardOptions.includeHeld === true;

    const held = !reviewEligible;
    const showArabic = reviewEligible || includeHeld;
    // Never auto-pair English when ar_match=0 OR when Arabic record is held outside exact-'صحيح'.
    const showEnglish = !pairingBlocked && reviewEligible && enRow !== null;

    if (held && !includeHeld) {
      return {
        available: true,
        found: true,
        type: 'hadith',
        key,
        id,
        held: true,
        reviewEligible: false,
        supportEligible: false,
        reason: 'held_for_review_grade_filter',
        heldNotice: HELD_GRADE_NOTICE,
        pairingBlocked,
        pairingReason,
        pairingNotice: pairingBlocked ? PAIRING_BLOCKED_NOTICE : null,
        arabic: null,
        english: null,
        source: hadithMeta,
        selfCareHint: DECOUPLED_SELF_CARE_HINT,
        aiModified: false
      };
    }

    return {
      available: true,
      found: true,
      type: 'hadith',
      key,
      id,
      held,
      reviewEligible,
      supportEligible: false,
      heldNotice: held ? HELD_GRADE_NOTICE : null,
      pairingBlocked,
      pairingReason,
      pairingNotice: pairingBlocked ? PAIRING_BLOCKED_NOTICE : null,
      arabic: showArabic
        ? {
            title: row.title,
            verbatim: row.hadith_text,
            dir: 'rtl',
            grade: row.grade,
            takhrij: row.takhrij,
            url: row.link,
            explanation: row.explanation,
            wordMeanings: row.word_meanings ?? '',
            benefits: row.benefits ?? '',
            digest: row.digest,
            source: hadithMeta
          }
        : null,
      english: showEnglish
        ? {
            verbatim: enRow.body,
            explanation: enRow.explanation,
            benefits: enRow.benefits ?? '',
            grade: enRow.grade,
            takhrij: enRow.takhrij,
            url: enRow.url,
            arMatch: enRow.ar_match,
            digest: enRow.digest,
            source: enNotices['hadith-en'] || { edition: 'hadith-en', notice: '' }
          }
        : null,
      copyText: showArabic ? row.hadith_text : '',
      copyReference: `${key} — ${row.takhrij} (${row.grade}) — ${hadithMeta.credit} ${hadithMeta.version} (${row.link})`,
      selfCareHint: DECOUPLED_SELF_CARE_HINT,
      cardOrder: [
        'arabic_matn',
        'grade_takhrij_url',
        'explanation',
        'word_meanings_and_benefits',
        'english_if_ar_match_and_eligible',
        'decoupled_self_care_hint'
      ],
      aiModified: false,
      recordDigest: computeDigest({
        key,
        hadithDigest: row.digest,
        englishDigest: showEnglish ? enRow.digest : null
      })
    };
  }

  const MAX_SEARCH_QUERY_LEN = 200;

  function searchLocalCorpus(query, lang = 'ar', limit = 20) {
    const cleanQuery = typeof query === 'string' ? query.trim() : '';
    if (!cleanQuery) {
      return { available: faithState.available, queryLength: 0, results: [], uploaded: false, aiRanked: false };
    }
    if (cleanQuery.length > MAX_SEARCH_QUERY_LEN) {
      return {
        available: faithState.available,
        queryLength: cleanQuery.length,
        maxQueryLength: MAX_SEARCH_QUERY_LEN,
        reason: 'query_too_long',
        results: [],
        uploaded: false,
        aiRanked: false
      };
    }
    const maxResults = Math.min(Math.max(toPosInt(limit) || 20, 1), 50);
    const searchLang = lang === 'en' ? 'en' : 'ar';
    const pattern = `%${escapeLike(cleanQuery)}%`;

    if (searchLang === 'ar' && !faithState.available) {
      return { available: false, reason: faithState.reason || 'corpus_unavailable', results: [], uploaded: false };
    }
    if (searchLang === 'en' && !englishState.available) {
      return { available: false, reason: englishState.reason || 'english_corpus_unavailable', results: [], uploaded: false };
    }

    const results = [];
    let integritySkipped = 0;
    let quarantinedSkipped = 0;

    if (searchLang === 'ar') {
      const ayahs = faithState.db
        .prepare("SELECT s, a, original, digest FROM ayah WHERE original LIKE ? ESCAPE '\\' ORDER BY s, a LIMIT ?")
        .all(pattern, maxResults * 2);
      for (const row of ayahs) {
        if (results.length >= maxResults) break;
        const key = `Q:${row.s}:${row.a}`;
        if (quarantine.has(key)) { quarantinedSkipped++; continue; }
        if (!verifyRowDigest(row, [row.s, row.a, row.original])) { integritySkipped++; continue; }
        results.push({ type: 'ayah', key, surah: row.s, ayah: row.a, verbatim: row.original, source: 'Tanzil Project v1.1' });
      }
      if (results.length < maxResults) {
        const hadiths = faithState.db
          .prepare("SELECT id, title, hadith_text, explanation, word_meanings, benefits, grade, takhrij, link, digest FROM eligible_for_review WHERE hadith_text LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' ORDER BY id LIMIT ?")
          .all(pattern, pattern, maxResults * 2);
        for (const row of hadiths) {
          if (results.length >= maxResults) break;
          const key = `H:${row.id}`;
          if (quarantine.has(key)) { quarantinedSkipped++; continue; }
          if (!verifyRowDigest(row, [row.id, row.title, row.hadith_text, row.explanation, row.word_meanings, row.benefits, row.grade, row.takhrij, row.link])) {
            integritySkipped++;
            continue;
          }
          results.push({
            type: 'hadith',
            key,
            id: row.id,
            title: row.title,
            verbatim: row.hadith_text,
            grade: row.grade,
            takhrij: row.takhrij,
            source: 'HadeethEnc.com v1.9.0'
          });
        }
      }
    } else {
      const meanings = englishState.db
        .prepare("SELECT s, a, edition, translation, footnotes, source_url, external_tafsir, digest FROM meanings WHERE translation LIKE ? ESCAPE '\\' ORDER BY s, a, edition LIMIT ?")
        .all(pattern, maxResults * 2);
      for (const row of meanings) {
        if (results.length >= maxResults) break;
        const key = `Q:${row.s}:${row.a}`;
        if (quarantine.has(key)) { quarantinedSkipped++; continue; }
        if (!verifyRowDigest(row, [row.s, row.a, row.edition, row.translation, row.footnotes, row.source_url, row.external_tafsir])) {
          integritySkipped++;
          continue;
        }
        results.push({
          type: 'ayah_meaning',
          key,
          surah: row.s,
          ayah: row.a,
          edition: row.edition,
          verbatim: row.translation,
          sourceUrl: row.source_url
        });
      }
      if (results.length < maxResults && faithState.available) {
        const narrations = englishState.db
          .prepare("SELECT id, body, explanation, benefits, grade, takhrij, url, ar_match, digest FROM narrations WHERE ar_match = 1 AND body LIKE ? ESCAPE '\\' ORDER BY id LIMIT ?")
          .all(pattern, maxResults * 2);
        for (const row of narrations) {
          if (results.length >= maxResults) break;
          const key = `H:${row.id}`;
          if (quarantine.has(key)) { quarantinedSkipped++; continue; }
          if (!verifyRowDigest(row, [row.id, row.body, row.explanation, row.benefits, row.grade, row.takhrij, row.url, row.ar_match])) {
            integritySkipped++;
            continue;
          }
          // Enforce v2 conservative exact-grade eligibility on English hadith hits too.
          const arEligible = faithState.db.prepare('SELECT id FROM eligible_for_review WHERE id = ?').get(row.id);
          if (!arEligible) continue;
          results.push({
            type: 'hadith_en',
            key,
            id: row.id,
            verbatim: row.body,
            grade: row.grade,
            takhrij: row.takhrij,
            url: row.url,
            arMatch: 1,
            source: 'HadeethEnc.com EN v1.25.0'
          });
        }
      }
    }

    return {
      available: true,
      lang: searchLang,
      count: results.length,
      integritySkipped,
      quarantinedSkipped,
      results,
      uploaded: false,
      aiRanked: false,
      telemetryRecorded: false
    };
  }

  function verifyApprovalManifest() {
    if (!approvalManifestPath || !fs.existsSync(approvalManifestPath)) {
      return { valid: false, reason: 'approval_required_hold' };
    }
    if (!scholarPublicKeyPem || !clinicalPublicKeyPem) {
      return { valid: false, reason: 'approval_required_hold' };
    }
    try {
      const manifest = JSON.parse(fs.readFileSync(approvalManifestPath, 'utf8'));
      if (
        !manifest ||
        typeof manifest.version !== 'string' ||
        typeof manifest.issuedAt !== 'string' ||
        typeof manifest.expiresAt !== 'string' ||
        typeof manifest.scholarReviewer !== 'string' ||
        typeof manifest.clinicalReviewer !== 'string' ||
        typeof manifest.scholarSignature !== 'string' ||
        typeof manifest.clinicalSignature !== 'string' ||
        !Array.isArray(manifest.entries)
      ) {
        return { valid: false, reason: 'approval_manifest_invalid' };
      }
      const nowMs = Date.now();
      const issuedMs = Date.parse(manifest.issuedAt);
      if (!Number.isFinite(issuedMs) || issuedMs > nowMs) {
        return { valid: false, reason: 'approval_manifest_invalid_issued_at' };
      }
      const exp = Date.parse(manifest.expiresAt);
      if (!Number.isFinite(exp) || exp <= nowMs) {
        return { valid: false, reason: 'approval_manifest_expired' };
      }
      const payload = Buffer.from(canonicalManifestPayload(manifest), 'utf8');
      const scholarOk = crypto.verify(
        null,
        payload,
        scholarPublicKeyPem,
        Buffer.from(manifest.scholarSignature, 'base64')
      );
      const clinicalOk = crypto.verify(
        null,
        payload,
        clinicalPublicKeyPem,
        Buffer.from(manifest.clinicalSignature, 'base64')
      );
      if (!scholarOk || !clinicalOk) {
        return { valid: false, reason: 'approval_signature_invalid' };
      }
      return { valid: true, manifest };
    } catch {
      return { valid: false, reason: 'approval_manifest_invalid' };
    }
  }

  function requestSupportMatch(emotion, reqOptions = {}) {
    if (reqOptions.urgent === true) {
      return {
        supportMatchingEnabled: false,
        reason: 'urgent_human_support_first',
        humanSupportFirst: true,
        matches: [],
        manualSearchAllowed: false,
        selfCareHint: DECOUPLED_SELF_CARE_HINT
      };
    }

    const check = verifyApprovalManifest();
    if (!check.valid) {
      return {
        supportMatchingEnabled: false,
        reason: check.reason,
        matches: [],
        manualSearchAllowed: true,
        notice: {
          ar: 'مطابقة الدعم العاطفي بالنصوص الدينية موقوفة (HOLD) لعدم توفر قائمة اعتماد خارجية موقعة من جهة شرعية ومختص سلامة نفسية. القراءة والبحث المباشر متاحان اختياريًا.',
          en: 'Emotional-support matching with religious texts is on HOLD: no externally signed scholar + clinical approval manifest is present. Direct manual reading and local search remain optionally available.'
        },
        selfCareHint: DECOUPLED_SELF_CARE_HINT
      };
    }

    if (reqOptions.explicitConsent !== true) {
      return {
        supportMatchingEnabled: false,
        reason: 'explicit_consent_required',
        matches: [],
        manualSearchAllowed: true
      };
    }

    const topic = typeof emotion === 'string' ? emotion.trim().toLowerCase() : '';
    const matches = [];
    for (const entry of check.manifest.entries) {
      if (!entry || entry.topic !== topic || !entry.reference || !entry.record_digest) continue;
      if (entry.expiresAt !== undefined && entry.expiresAt !== null) {
        const entryExp = Date.parse(entry.expiresAt);
        if (!Number.isFinite(entryExp) || entryExp <= Date.now()) continue;
      }
      if (Array.isArray(entry.exclusionContexts) && reqOptions.context && entry.exclusionContexts.includes(reqOptions.context)) continue;
      if (quarantine.has(entry.reference)) continue;

      let card = null;
      const qm = QURAN_KEY_RE.exec(entry.reference);
      const hm = HADITH_KEY_RE.exec(entry.reference);
      if (qm) card = getAyahCard(Number(qm[1]), Number(qm[2]), reqOptions.edition || null);
      else if (hm) card = getHadithCard(Number(hm[1]), { includeHeld: false });
      if (!card || !card.found || card.held || card.integrityFailed || card.quarantined) continue;
      if (card.recordDigest !== entry.record_digest) continue;

      matches.push({
        reference: entry.reference,
        approvalVersion: check.manifest.version,
        scholarReviewer: check.manifest.scholarReviewer,
        clinicalReviewer: check.manifest.clinicalReviewer,
        approvedNote: entry.note || null,
        record: card
      });
    }

    return {
      supportMatchingEnabled: true,
      reason: matches.length ? 'approved_manifest_match' : 'no_approved_match_for_topic',
      matches,
      manualSearchAllowed: true,
      selfCareHint: DECOUPLED_SELF_CARE_HINT
    };
  }

  function isAdminAuthorized(candidateToken) {
    if (typeof adminToken !== 'string' || !adminToken.trim()) return false;
    if (typeof candidateToken !== 'string' || !candidateToken) return false;
    const expectedBuf = Buffer.from(adminToken, 'utf8');
    const actualBuf = Buffer.from(candidateToken, 'utf8');
    if (expectedBuf.length !== actualBuf.length) return false;
    return crypto.timingSafeEqual(expectedBuf, actualBuf);
  }

  function submitReviewDraft(recordId, details = {}) {
    const cleanId = typeof recordId === 'string' ? recordId.trim() : '';
    if (!QURAN_KEY_RE.test(cleanId) && !HADITH_KEY_RE.test(cleanId)) {
      return { ok: false, reason: 'invalid_record_id' };
    }
    const entry = {
      recordId: cleanId,
      sourceVersion: typeof details.sourceVersion === 'string' ? details.sourceVersion.slice(0, 64) : null,
      reasonCode: typeof details.reasonCode === 'string' ? details.reasonCode.slice(0, 64) : 'reported_discrepancy',
      note: typeof details.note === 'string' ? details.note.slice(0, 400) : '',
      draftStatus: 'review_queue_pending_owner_approval',
      publisherAutoSend: false,
      userConversationAttached: false,
      sourceDbModified: false,
      createdAt: new Date().toISOString()
    };
    reviewQueue.push(entry);
    let persisted = false;
    if (reviewQueuePath) {
      fs.mkdirSync(path.dirname(reviewQueuePath), { recursive: true });
      fs.writeFileSync(reviewQueuePath, JSON.stringify(reviewQueue, null, 2), 'utf8');
      persisted = true;
    }
    return {
      ok: true,
      queuedForReview: true,
      quarantined: false,
      activeQuarantineMutated: false,
      persisted,
      sourceDbModified: false,
      publisherAutoSend: false,
      draft: entry
    };
  }

  function reportCorrectionDraft(recordId, details = {}) {
    const cleanId = typeof recordId === 'string' ? recordId.trim() : '';
    if (!QURAN_KEY_RE.test(cleanId) && !HADITH_KEY_RE.test(cleanId)) {
      return { ok: false, reason: 'invalid_record_id' };
    }
    const entry = {
      recordId: cleanId,
      sourceVersion: typeof details.sourceVersion === 'string' ? details.sourceVersion.slice(0, 64) : null,
      reasonCode: typeof details.reasonCode === 'string' ? details.reasonCode.slice(0, 64) : 'reported_discrepancy',
      note: typeof details.note === 'string' ? details.note.slice(0, 400) : '',
      draftStatus: 'local_quarantine_pending_owner_review',
      publisherAutoSend: false,
      userConversationAttached: false,
      sourceDbModified: false,
      createdAt: new Date().toISOString()
    };
    quarantine.set(cleanId, entry);
    const persisted = saveQuarantine(quarantinePath, quarantine);
    return {
      ok: true,
      quarantined: true,
      persisted,
      sourceDbModified: false,
      publisherAutoSend: false,
      draft: entry
    };
  }

  function listQuarantined() {
    return Array.from(quarantine.values());
  }

  function listReviewQueue() {
    return reviewQueue.slice();
  }

  function close() {
    try { faithState.db?.close(); } catch { /* noop */ }
    try { englishState.db?.close(); } catch { /* noop */ }
  }

  return {
    getStatus,
    getCorpusNotices,
    getAyahCard,
    getHadithCard,
    searchLocalCorpus,
    requestSupportMatch,
    submitReviewDraft,
    reportCorrectionDraft,
    isAdminAuthorized,
    listQuarantined,
    listReviewQueue,
    close
  };
}

let defaultService = null;
function getDefaultService() {
  if (!defaultService) defaultService = createFaithService();
  return defaultService;
}

export const getAyahCard = (surah, ayah, edition = null) => getDefaultService().getAyahCard(surah, ayah, edition);
export const getHadithCard = (id, options = {}) => getDefaultService().getHadithCard(id, options);
export const searchLocalCorpus = (query, lang = 'ar', limit = 20) => getDefaultService().searchLocalCorpus(query, lang, limit);
export const getCorpusNotices = () => getDefaultService().getCorpusNotices();
export const requestSupportMatch = (emotion, options = {}) => getDefaultService().requestSupportMatch(emotion, options);
export const reportCorrectionDraft = (recordId, details = {}) => getDefaultService().reportCorrectionDraft(recordId, details);

export function createFaithHttpHandler(service = getDefaultService()) {
  return function handleFaithRequest(req, res, url) {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    };
    const send = (status, body) => {
      res.writeHead(status, headers);
      res.end(JSON.stringify(body));
    };

    if (req.method === 'GET' && url.pathname === '/api/faith/status') {
      return send(200, service.getStatus());
    }
    if (req.method === 'GET' && url.pathname === '/api/faith/notices') {
      return send(200, service.getCorpusNotices());
    }
    if (req.method === 'GET' && url.pathname === '/api/faith/ayah') {
      const s = url.searchParams.get('surah');
      const a = url.searchParams.get('ayah');
      const ed = url.searchParams.get('edition');
      return send(200, service.getAyahCard(s, a, ed));
    }
    if (req.method === 'GET' && url.pathname === '/api/faith/hadith') {
      const id = url.searchParams.get('id');
      return send(200, service.getHadithCard(id));
    }
    if (req.method === 'GET' && url.pathname === '/api/faith/search') {
      const q = url.searchParams.get('q') || '';
      const lang = url.searchParams.get('lang') || 'ar';
      const limit = Number(url.searchParams.get('limit') || 20);
      const searchRes = service.searchLocalCorpus(q, lang, limit);
      return send(searchRes.reason === 'query_too_long' ? 400 : 200, searchRes);
    }
    if (req.method === 'GET' && url.pathname === '/api/faith/support-match') {
      const emotion = url.searchParams.get('emotion') || '';
      const urgent = url.searchParams.get('urgent') === '1';
      const consent = url.searchParams.get('consent') === '1';
      return send(200, service.requestSupportMatch(emotion, { urgent, explicitConsent: consent }));
    }
    if (req.method === 'POST' && url.pathname === '/api/faith/quarantine') {
      const chunks = [];
      let totalBytes = 0;
      let tooLarge = false;
      req.on('data', (chunk) => {
        if (tooLarge) return;
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > 4096) {
          tooLarge = true;
          return send(413, { ok: false, reason: 'payload_too_large', maxBytes: 4096 });
        }
        chunks.push(buf);
      });
      req.on('end', () => {
        if (tooLarge) return;
        try {
          const raw = Buffer.concat(chunks).toString('utf8');
          const body = raw ? JSON.parse(raw) : {};
          const authHeader = String(req.headers?.authorization || '');
          const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
          const candidateToken = bearerMatch
            ? bearerMatch[1].trim()
            : String(req.headers?.['x-faith-admin-token'] || req.headers?.['x-admin-token'] || '').trim();
          const authorized = typeof service.isAdminAuthorized === 'function' && service.isAdminAuthorized(candidateToken);
          const details = {
            sourceVersion: body.sourceVersion,
            reasonCode: body.reasonCode,
            note: body.note
          };
          const resBody = authorized
            ? service.reportCorrectionDraft(body.recordId, details)
            : (typeof service.submitReviewDraft === 'function'
                ? service.submitReviewDraft(body.recordId, details)
                : { ok: false, reason: 'admin_auth_required' });
          return send(resBody.ok ? (authorized ? 200 : 202) : 400, resBody);
        } catch {
          return send(400, { ok: false, reason: 'invalid_json' });
        }
      });
      return;
    }
    return send(404, { error: 'not_found' });
  };
}
