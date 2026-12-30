# Changelog

All notable releases and architectural milestones of **BloomDay** are recorded here.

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
