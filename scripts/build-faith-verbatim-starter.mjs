// Exports a compact, read-only, verbatim Faith starter JSON from local faith.sqlite + english.sqlite
// via server/faith-api.mjs so Cloudflare static previews can display authentic verified records
// when /api/faith is unavailable. ZERO AI generation; R03 stays strictly on approval_required_hold.

import fs from 'node:fs';
import path from 'node:path';
import { createFaithService, DEFAULT_FAITH_DB, DEFAULT_ENGLISH_DB } from '../server/faith-api.mjs';

const OUT = path.resolve('public/data/faith-verbatim-starter.json');
const AYAH_REFS = [
  // Al-Fatihah (1:1..7)
  [1,1],[1,2],[1,3],[1,4],[1,5],[1,6],[1,7],
  // Ayat Al-Kursi & end of Al-Baqarah
  [2,255],[2,285],[2,286],
  // Ash-Sharh (94:1..8)
  [94,1],[94,2],[94,3],[94,4],[94,5],[94,6],[94,7],[94,8],
  // Al-Ikhlas (112:1..4)
  [112,1],[112,2],[112,3],[112,4],
  // Al-Falaq (113:1..5)
  [113,1],[113,2],[113,3],[113,4],[113,5],
  // An-Nas (114:1..6)
  [114,1],[114,2],[114,3],[114,4],[114,5],[114,6],
];
const HADITH_CANDIDATES = [
  1751, 1752, 2762, 3001, 3002, 3005, 3010, 3020, 3050, 3100, 3110, 3200, 3300, 3400,
  2950, 2960, 2970, 2980, 2990, 3500, 3600, 3700, 3800, 3900, 4000, 4100, 4200, 4300,
  4400, 4500, 4600, 4700, 4800, 4900, 5000, 5100, 5200, 5300, 5400, 5500, 5600, 5700,
  5800, 5900, 6000, 6100, 6200, 6300, 6400, 6500, 6600, 6700, 6800, 6900, 7000
];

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
    if (Object.keys(hadiths).length >= 15) break;
    const h = service.getHadithCard(id);
    if (h.found && !h.integrityFailed && h.reviewEligible) {
      hadiths[String(id)] = h;
    }
  }
  const supportMatch = service.requestSupportMatch('stress', { consent: false });
  const payload = {
    schema: 'bloomday.faith-verbatim-starter.v2',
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
