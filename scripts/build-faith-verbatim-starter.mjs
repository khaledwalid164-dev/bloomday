// Exports a compact, read-only, verbatim Faith starter JSON from local faith.sqlite + english.sqlite
// via server/faith-api.mjs so Cloudflare static previews can display authentic verified records
// when /api/faith is unavailable. ZERO AI generation; R03 stays strictly on approval_required_hold.

import fs from 'node:fs';
import path from 'node:path';
import { createFaithService, DEFAULT_FAITH_DB, DEFAULT_ENGLISH_DB } from '../server/faith-api.mjs';

const OUT = path.resolve('public/data/faith-verbatim-starter.json');
const AYAH_REFS = [[1, 1], [2, 255], [2, 286], [94, 5], [94, 6], [112, 1]];
const HADITH_CANDIDATES = [1751, 1752, 2762, 3001, 3002, 3005, 3010, 3020, 3050, 3100, 3110, 3200, 3300, 3400];

const service = createFaithService({ faithDbPath: DEFAULT_FAITH_DB, englishDbPath: DEFAULT_ENGLISH_DB });
try {
  const notices = service.getCorpusNotices();
  const ayahs = {};
  for (const [s, a] of AYAH_REFS) {
    const base = service.getAyahCard(s, a, null);
    const saheeh = service.getAyahCard(s, a, 'english_saheeh');
    const hilali = service.getAyahCard(s, a, 'english_hilali_khan');
    if (base.found && !base.integrityFailed) {
      ayahs[`${s}:${a}`] = {
        none: base,
        english_saheeh: saheeh.found && !saheeh.integrityFailed ? saheeh : base,
        english_hilali_khan: hilali.found && !hilali.integrityFailed ? hilali : base,
      };
    }
  }
  const hadiths = {};
  // Probe verified sahih + ar_match=1 IDs using service.getHadithCard
  for (const id of HADITH_CANDIDATES) {
    if (Object.keys(hadiths).length >= 5) break;
    const h = service.getHadithCard(id);
    if (h.found && !h.integrityFailed && h.reviewEligible) {
      hadiths[String(id)] = h;
    }
  }
  const supportMatch = service.requestSupportMatch('stress', { consent: false });
  const payload = {
    schema: 'bloomday.faith-verbatim-starter.v1',
    generatedFrom: 'faith.sqlite + english.sqlite (read-only via server/faith-api.mjs)',
    aiModified: false,
    note: 'Verbatim starter snapshot for static preview fallback when /api/faith is absent. Full corpus remains read-only in faith.sqlite/english.sqlite.',
    notices,
    ayahs,
    hadiths,
    supportMatch,
  };
  fs.writeFileSync(OUT, JSON.stringify(payload, null, 2) + '\n');
  console.log('FAITH STARTER WRITTEN:', {
    bytes: fs.statSync(OUT).size,
    ayahs: Object.keys(ayahs),
    hadiths: Object.keys(hadiths),
    supportMatchReason: supportMatch.reason,
    supportMatchingEnabled: supportMatch.supportMatchingEnabled,
  });
} finally {
  service.close?.();
}
