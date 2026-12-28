# BloomDay v7.0.0 verification report

**2026-12-28 · Cross-Platform Release Candidate (Android, iOS, Windows & Web/PWA)**

The Android target is `app.bloomday.companion`, `versionCode 700`. iOS Simulator target is `app.bloomday.companion` (`CFBundleShortVersionString=7.0.0`, `CFBundleVersion=700`, unsigned Simulator archive in CI — App Store `.ipa` requires an Apple Developer certificate). Windows target is the zero-admin standalone portable package (`BloomDay-v7.0.0-windows-portable.zip`).

- **Live Cloudflare Worker Version ID:** `17649cc4-4a9d-430b-836b-7092bdcc214a` (D1 migration `0004_v7_vault_and_telemetry.sql` applied remotely)
- **Strict TypeScript (`tsconfig.json`):** `21/21` `@ts-check` modules (`0` errors)
- **i18n Parity:** `577/577` AR/EN keys (`errors=0, warnings=0`, exact 4 tabs: `today,habits,weekly,space`)
- **Secret Scan (`scripts/release-bloomday.mjs --check`):** `635` files checked, `0` leaks

## Compression & bundle measurements

| Asset | Before (`v6.1.0`) | After (`v7.0.0`) | Change |
|---|---:|---:|---:|
| Curated WebP gallery (`96` files) | `4,585,720 B` | `2,418,042 B` | **`-47.3%`** |
| `public/data/recipes-bilingual.json` | `93,131 B` | `66,594 B` | **`-28.5%`** |
| `public/` (excluding `ota/`) | `7,196,747 B` | `5,293,521 B` | **`-26.4%`** |
| OTA web bundle (`150` files, reproducible x2) | `5,363,924 B` | `3,239,426 B` | **`-39.6%`** (`-2.12 MB`) |
| 5 lazy Blueprint JSON packs (on demand) | — | `247,330 B` | lazy-loaded |
| Windows portable ZIP (`171` files) | — | `3,393,551 B` | deterministic |

## Evidence & remaining boundaries

| Area | Verified evidence (`v7.0.0`) | Remaining external boundary |
|---|---|---|
| Deterministic suites | **`480,057+` assertions, `0` failures**: `mega-20k-v6` (`360,115`, T1 save `p95=9.06 ms`), `wave6-radical-closure` (`88,709`), `v7-blueprint-acceptance` (`31,233`), `mega-5000` (`4,584/4,584`), `comprehensive-1000`, `bloomday.test.mjs`, `migration-rollback` (`0001–0004` + `0004` rollback preserving legacy SHA-256). | Run Node 24 in GitHub Actions CI (`ubuntu-latest`, `macos-latest`, `windows-latest`). |
| Live production eval | `test/live-v70-full-eval.mjs`: **`15/15 PASS`** (`/`, `/privacy` `307->200`, `/api/health` `7.0` with `e2eeVault`/`developerTelemetryScoped`/`fxRates`, `/api/admin/feedback-summary` `401`, `/api/admin/developer-overview` `401`, `/api/ota/manifest` `7.0.0/700`, `/ota/bloomday-web.zip` exact size+SHA-256, `/api/fx` Frankfurter `v2/rates` live `EGP=53.884, EUR=0.9351`, `/api/geocode`, `/api/weather`, minor AI `groq`, adult AI `gemini`, `/api/research/public`, `/api/tts` `RIFF WAVE`, `BD222.webp`). Zero synthetic user D1 writes. | Monitor live provider rate limits (`cohere`, `ovhcloud`, `llm7`, `zai`) on free tiers. |
| Browser E2E & screenshots | `test/space-ui-e2e.mjs`: **`ok: true`** (`ar` + `en`, `20` recipe images, `7,793` USDA rows, `ledgerEGP: 115`, `2:255 verified / 5457 blocked / R03 HOLD`, `AES-256-GCM`, `10` hobby images incl. `BD222.webp`, `serviceWorker: activated`, `A4 PDF pageCount=1`, `0` external/console/page errors). `10` refreshed `1080×1920` AR+EN screenshots in `store-assets/screenshots/`. Live CDP smoke test on `390×844` passed (`0` console/page errors, `0` overflow, `4` tabs, `0` cloud writes). | Physical Android/iOS device testing (`BD-31`). |
| Security & privacy audit | OpenCode `deepseek-v4.1-flash-free`: **`PASS`** (PBKDF2-SHA256 `210k`, fresh 96-bit IV, `AAD=updatedAt`, strict telemetry allowlist, fail-closed `401`, SSRF-safe Frankfurter `v2` proxy never fabricating `0`/`1`). | Historical Gitleaks note at `test/multi-provider-parallel-eval-v6.mjs:16` is strictly the env var name literal `'GROQ_API_KEY'` (zero secret value). |
| Faith Reader (`R03`) | **`approval_required_hold`** — automated Quran/Hadith emotional matching stays disabled. | Requires independent scholarly and clinical sign-off. |
| Store distribution | Signed Android AAB+APK built via `BD-08` hard guards in GitHub Actions; iOS Simulator zip built on `macos-latest`; Windows portable ZIP built on `windows-latest`. | Google Play Console & Apple Developer App Store account submission and Apple `.ipa` signing certificates. |

## OTA & Windows build-generated integrity

| Artifact | Size | SHA-256 |
|---|---:|---|
| `public/ota/bloomday-web.zip` (`7.0.0` / `minNativeVersionCode 700`) | `3,239,426 B` | `2f9472bfddfd696e6ba76ce846efb0b41c3cc6b779badea528b37fe8e8628e05` |
| `dist-windows/BloomDay-v7.0.0-windows-portable.zip` (`171` files) | `3,393,551 B` | `94e2fbd62013cedd5ae4c307f6dfb6c9a8ce1fe8080300f434ab510f75be992b` |
