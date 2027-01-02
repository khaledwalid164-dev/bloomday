## v12.7.0 (Build 1270) — 2027-01-02
- **Security & Privacy (B1):** Enforced `ownershipProof` across sync/ops/pull/vault/understanding/push (including raw `sha256:` IDs); Web Push SSRF allowlist + `redirect: 'error'` before VAPID JWT signing; blocked silent E2EE downgrade & moved `syncId` to headers; pinned Ed25519 OTA manifest signing & removed `objects.githubusercontent.com` wildcard; fail-closed revocation (`503`) + `payload_sha256` dedup; random 16B per-vault v2 PBKDF2 salt; strict CSPRNG IDs; `tasteProfile`/`mushafProgress`/`syncId` AI privacy gating; coalesced `ensureExtendedSchema`, true LRU rate limiting & `/api/admin/*` throttling + non-wildcard CORS.
- **Active Receipt Photo OCR:** Added `POST /api/money/receipt-ocr` (`worker/src/receipt-ocr.mjs`, PII-scrubbed card/IBAN/email/phone) and wired `#mPhotoIn` with EXIF-stripped JPEG compression, local `TextDetector` prefill, bilingual **Scan Receipt** button, and duplicate-receipt detection.
- **Free-Tier Stability & Data (B2):** Real-schema `0006_v127_perf_and_missing_tables.sql` + rollback; bounded `Intl.DateTimeFormat` cache & hourly non-idle retention in `push-scheduler.mjs`; fixed 66 recipes (`170893` -> `171287`) & 21 desserts (`5g` -> `50g` egg); filled 31 missing Arabic habit titles, 2 `null` IDs, `3x_week`/`monthly_quota` rules; `catalog-meta.json` (309B); `sw.js` bounded 120-entry LRU & zero write-amp on media hits.
- **CRDT, Parser, XSS, Lazy Load & Rust/Kani (B3):** Associative/commutative/idempotent `NaN`-proof `sync-merge.js`; O(n) `quantity-parser.js` (Arabic/EN fractions, bidi strip); escaped `goalRow` `g.id` & delegated image fallbacks (zero inline `onerror`); `__proto__`-safe ledger, EU decimals, currency symbols, O(n) duplicate check, FX/date guards, Games studio cleanup, sandboxed print iframe; lazy-loaded Space studios; `crates/bloomday-core` Rust + Kani harnesses + tuned Semgrep & Rust CI workflows.
- **Arabic AI, RAG & UX (B4):** Rebuilt `isCrisisText` (EN/AR/Egyptian colloquial + future `س` prefix + idiom/negation filters) & `classifySentiment` (word boundaries + negation window + sarcasm); deterministic Arabic RAG normalizer/stemmer; guest-mode RAM-only chat; `maxExternalAttempts=4`; dark-mode WCAG AA contrast; AR↔EN filter/view state preservation.

# Changelog

All notable releases and architectural milestones of **BloomDay** are recorded here.

## [v12.6.1] - 2027-01-02
### Fixed (Red-Team, Multimodal & Privacy Hardening — Zero Feature/Setting Changes)
- **Live Outfit Vision Restored (`V-01` P0):** Replaced deprecated `gemini-2.5-flash` default in `worker/src/outfit-vision.mjs` with active `gemini-3.1-flash-lite` (verified HTTP `200` on real `H001.webp`/`H030.webp` and synthetic garments).
- **Security & Privacy (`V-02`, `V-03`, `V-04`, `V-09`, `V-10`, ReDoS):** Passed `{ userName: context?.name }` into `sanitizeSearchQuery` (`worker/src/index.mjs:199`); added PNG/JPEG/WEBP magic-bytes validation rejecting SVG-as-PNG on `/api/outfit/vision`; enforced `403 Invalid ownershipProof` in `handleSyncPush` when a different proof collides with stored `sync_ownership`; expanded `safePublicUrl` in `live-web-search.mjs` to block `0.0.0.0`, `172.16-31.*`, `[::1]`, `[::ffff:*]`, `fc/fd/fe80`; replaced unbounded `request.text()` in `handleTranscribe` JSON branch with `readBoundedText`; replaced polynomial ArXiv `<id>` regex with linear `O(n)` `extractXmlTag`.
- **Accuracy & AI Self-Awareness (`V-05`, `V-06`, `V-07`, `V-08`, `V-11`):** Mapped unlabelled negative CSV refunds (`-50`) to `'income'` in `parseFinanceCsv`; added canonical 12-route `bloom://` list to `ai-engine.mjs` preventing invalid `bloom://entertainment` links; stripped `javascript:`/`data:`/`vbscript:` markdown schemes in `parseAiDeepLinks`; synced stale counts (`200` travel itineraries, `530` recipes, `145` hadiths, `84` badges, `v12.6`); added honest `truncated: true` & `omittedSources` in `normalizeStudySourcesWithMeta`.
- **Regression Suite:** Added `test/v12-6-1-redteam-hardening.test.mjs` (registered in `.github/workflows/architecture-guard.yml`).

## [v12.6.0] - 2027-01-02
### Fixed (Zero-Bug Technical Closure Only — Zero Feature/Consent Changes)
- **Runtime Crashes & Logic Bugs (`BD-53`, Composer, Money, Kitchen):** Fixed `ReferenceError: result` -> `out` + `ask.disabled = true` + `extractionRejected` catch guard in `ui-style-evaluator.js`; fixed `parseSmartTask(raw, opts.lang || 'ar')` string arg in `ui-unified-composer.js`; fixed `qtyMatch === QTY_AR_UNIT_RE` (`Boolean(mAr)`) in `ui-space-money.js`; forwarded `isRefund` in `spending-ledger.js` `createReceiptDraft`; clamped optional Diet Builder `servingScale` to `[0.5, 50]` in `ui-space-kitchen.js`.
- **WCAG & Cross-Browser Navigation (`BD-48`):** Replaced invalid `aria-pressed` with `aria-selected` on `role="tab"` buttons in `play-games-engine.js` (`0` violations across `public/`); upgraded `pushHistoryGuard` in `ui-nav-stack.js` with a capped, single-shot user-activation upgrade listener (reload-safe, detached on click/`dispose`) so Firefox `go_back` exits sub-sections cleanly without growing history stack.
- **Travel Physics & Mode Integrity (`BD-58`, `BD-59`):** Moved Tiger Hill Sunrise (`IN-DARP2`) to Stop 1 `05:00–07:30` in all 6 remaining trips (`IN-C5-4D`, `IN-C5-3D`, `IN-C5-2D`, `IN-DAR-1D`, `IN-V11-6D-05`, `IN-V11-4D-10`); standardized all 585 travel legs to `haversine * 1.25` (0 stale `legKm`, 0 walk `>3.5km`/`>7.5km/h`, 0 drive `>160km/h`, 0 overlaps, 0 `recommendedTravelMode` mismatches, mirrored 1:1 in `travel-pack.json`, recomputed intercity totals on 3 reordered trips); enforced `travelmode=walking` in `travel-planner.js` `buildDayDirectionsUrls` when all legs are walk/walking.
- **Zero Static Type Diagnostics (`BD-13`):** Resolved all 390 `tsc -p tsconfig.json --noEmit` errors across 28 `@ts-check` modules (`390 -> 0` with `0` `@ts-ignore`/`@ts-expect-error`, preserving all CI line budgets).
- **Regression Suite:** Added `test/v12-6-zero-bug-closure.test.mjs` (registered in `.github/workflows/architecture-guard.yml`).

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
