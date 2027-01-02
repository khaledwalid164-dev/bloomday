# Changelog

All notable releases and architectural milestones of **BloomDay** are recorded here.

## [v12.5.0] - 2027-01-02
### Fixed (Bug-Fix & Display/WCAG Closure Only)
- **Chunked Encrypted Vault (`BD-10`):** Added `worker/src/vault-chunks.mjs` + client `pushChunkedVaultEnvelope` for `>1.5 MiB` vaults with CAS commit, `304 ETag` before chunk reassembly, shrink-to-inline cleanup, TTL orphan GC, and safe `handleSyncDelete` purge.
- **Storage, Sync & Privacy (`BD-40`, `P0-03`, `BD-34`, `BD-67`, `P1-01`, `BD-56`):** Strict `parseCandidateState` schema validation preserving backup fallback, bounded 304+unsent retry, `reminders` ID-union, `Math.max(v)` preserving `theme: 'auto'`, `hideAmounts` privacy-wins & inline edit guard, 48h hourly weather slice without post-18:00 wrap, `studyNotebooks` stripped from scrubbed export, server cycle-enabled guard, and `periodStarts` check in `ota-updater.js`.
- **Money (`BD-38`, `BD-41`, `BD-15`, `BD-45`, `BD-46`):** O(1) delta undo in `spending-ledger.js` (dual-format read), durable income/undo tombstones, Arabic `٫`/`٬` decimal normalization, in-memory rollback on failed `saveNow()`, and `24×24` `#mRefundChk`.
- **Goals, Study & Roadmap (`BD-09`, `P0-05`, `P1-04`, `BD-27`, `BD-19`):** Split `defUpdatedAt`/`progressUpdatedAt`, repeating-goal template sync, `90m -> 1h 30m` normalization & zero-value validation, `_bdCtx.S` in `ui-roadmap-bindings.js`, 20-source water-filling study packing inside `<=12` chunks, and updated `studyUploadHint`.
- **Kitchen, Style, Travel, Data & WCAG (`P1-08`, `BD-29`, `BD-51`, `BD-52`, `BD-37`, `BD-17`, `BD-53`, `BD-54`, `P1-10`, `BD-58`, `BD-61`, `BD-65`, `BD-32`, `BD-30`, `BD-23`, `BD-14`, `BD-69`):** Arabic `غ` step scaling, anchored `بط` vegetarian filter, `showCalories` breakdown gating + serving count on Log button, structured empty diet plan, 4 corrected USDA rows (`R65`/`R69` split/`R76`/`R90`) + `R121 en` cleared, blank/uniform outfit rejection, lookbook weather context, `0` travel `mismatchedText`, `DZ-DNT-1D` & `IN-C5-5D` timing fixes, midnight-crossing formatting, hadith `58113` reclassified from `duas` -> `relief`, `Hidden Figures` -> `PG`, `472/472` `gallery-catalog.json` dims/bytes synced, `idx_push_updated_id` added, admin overview pagination + 6-min copy, portable CI tests, `tsconfig.json` UI coverage, and remaining `aria-allowed-attr`/`small24` fixes.

## [v12.4.0] - 2027-01-02
### Fixed
- Deep-audit P0-01..P0-06 and P1-01..P1-15 bug fixes, admin `is_online` filter, deterministic CRLF->LF OTA ZIP, WCAG contrast/ARIA fixes, and `<=360px` 6px topbar overflow fix (`a9fe9eb`).

## [v10.0.1] - 2026-12-30
### Added & Changed
- Completed 100/100 modest hijabi lookbook (`H001..H100.webp`) and 170/170 AR+EN kitchen YouTube links.
- Hardened Worker streaming bounded reads, D1 batching for `/api/sync/ops`, and privacy telemetry fixes (`9ab0b2f`).

## [v10.0.0] - 2026-12-30
### Added & Changed
- Deep personalized AI companion with `add_habit` + undo support and explicit opt-in gates.
- Masterpiece catalog expansion: 170 bilingual recipes, 60 hijabi studio looks, regional travel studio, 604-page Mushaf reader, 100 hope hadiths, 100 entertainment titles, 64 badges, and 6 A4 printable templates.
- Cross-platform version alignment (`package.json`, Android, iOS, Windows portable, OTA manifest) and 11.2k+ deterministic test coverage.
- **Wave 35 Refactor (#3):** Split `public/js/sync-and-ai.js` (`3,750L -> 1,788L`, -52.3%) into `sync-utils.js`, `sync-merge.js`, and `ai-memory-privacy.js` with zero circular imports and full SW precache coverage.

## [v9.0.0] - 2026-12-29
### Added & Changed
- Radical UX overhaul with 90 bilingual recipes, 82 travel cities across EG/DZ/IN/BD, 50 outfit looks, 68 entertainment titles, 40 badges, 63 habits, and `bloom://` AI deep links.

## [v8.1.0-preview] - 2026-12-28
### Added & Changed
- Calm 3-switch auto defaults, 200 local country flags, 60/60 exact dish photos with 120/120 direct YouTube links, single-country Travel with Wikidata routes, curated Space covers, and Faith starter.

## [v8.0.0] - 2026-12-28
### Added & Changed
- Restored Achievements & 5-tab photo UX, 1,100 `media1100` WebPs, 60 USDA recipes + 66 verified videos, 15-stop multi-city travel loops, and modular worker/app split (-35%).
- **Wave 34 Reliability (#1):** Honest IndexedDB durability verification, strict opt-in telemetry, 5-minute foreground heartbeat, and `#gTomorrow` `rid` deduplication.

## [v7.2.0] - 2026-12-27
### Added & Changed
- Resilient Gemini -> Groq TTS cascade, 1-click Windows `.bat` installer, scannable QR `/install` page, and macOS installation tab.
