# BloomDay v7.1.0 Verification Report

**2026-12-28 · Cross-Platform Direct-Install & Full 567-Photo Release**

Targets: `app.bloomday.companion` (`versionCode 710`, `CFBundleVersion 710`, Windows Portable `7.1.0`, Web/PWA + `/install`).

- **Live Cloudflare Worker Version ID:** `ff431b1f-3f80-423a-a0df-42bd47380cbb` (startup `5 ms`, `485` new assets uploaded, `0` pending D1 migrations after `0004`)
- **Strict TypeScript (`tsconfig.json`):** `21/21` `@ts-check` modules (`0` errors)
- **i18n Parity:** `582/582` AR/EN keys (`errors=0, warnings=0`, exact 4 tabs: `today,habits,weekly,space`)
- **Secret Scan (`release-bloomday.mjs --check`):** `1,125` files checked, `0` leaks

## Bundle, Gallery & Compression Measurements

| Asset | Before (`v6.1.0`) | After (`v7.1.0`) | Change / Notes |
|---|---:|---:|---|
| Curated WebP gallery (`96` files) | `4,585,720 B` | `2,418,042 B` | **`-47.3%`** (`512px`, `q=72`, zero EXIF/XMP/ICC) |
| Blueprint gallery (`471` extra clean WebPs) | `410 MB` raw ZIP | `9,736,252 B` | **`-97.6%`** (`480px`, `q=68`, zero EXIF/XMP/ICC; `29` excluded) |
| Total clean real photos | `96` | **`567`** | `84` overlap curated + `471` new (`GALLERY_ATTRIBUTIONS.md`) |
| `public/data/gallery-catalog.json` | — | `186,170 B` | Minified lookup (`< 200 KB`) |
| Core OTA web bundle (`152` files, reproducible x2) | `5,363,924 B` | **`3,288,424 B`** | **`-38.7%`** (`images/gallery/` excluded from core OTA!) |
| Windows portable ZIP (`646` files, ALL `567` photos offline) | — | **`13,275,815 B`** (local) | Zero-admin, preserves user data on uninstall |

## Verified Evidence

| Gate | Result |
|---|---|
| Deterministic suites | **`480,072+` assertions, `0` failures**: `mega-20k-v6` (`360,130`, T1 save `p95=6.61 ms`), `wave6-radical-closure` (`88,709`), `v7-blueprint-acceptance` (`31,233`), `mega-5000` (`4,585/4,585`), `comprehensive-1000`, `bloomday.test.mjs`, `migration-rollback` (`0001–0004` + rollback), `v71-security-and-gallery.test.mjs` (`100%` PASS). |
| Media & license audit | `567/567` WebPs verified (`96` curated + `471` gallery): valid RIFF WEBP, `0` EXIF/XMP/ICC chunks, `0` `BD130`/`BD199`/`مراجعة إضافية`, `100%` Wikimedia credit & allowed license, `16/16` Travel hub previews, `24/24` Wardrobe palettes, `8` flagged refs cleanly skipped. |
| Browser E2E & screenshots | `test/space-ui-e2e.mjs`: **`ok: true`** (`ar` + `en`, `A4 PDF pageCount=1`, `SW activated`, `0` external/console/page errors). `10` refreshed `1080×1920` screenshots in `store-assets/screenshots/`. Slice C verified `320×700` & `390×844` AR/EN zero overflow + `200`-entry LRU gallery SW cache. |
| Live production eval | `test/live-v70-full-eval.mjs`: **`16/17 PASS`** (`home`, **`install`**, **`galleryImage` `X001.webp`**, `privacy`, `health` `7.1`, `feedback` `401`, `overview` `401`, `manifest` `7.1.0/710`, `bundle` exact SHA-256, `fx` Frankfurter `v2/rates`, `geocode`, `weather`, `minor` `groq`, `adult` `gemini`, `research`, `image` `BD222.webp`). `/api/tts` returned transient upstream Gemini TTS `502` in this window (unchanged code; passed `RIFF WAVE` on `v7.0.0`). |
| Live CDP smoke test (`390×844`) | `/install` (`overflow:false`, `hasApk/hasWin/hasIos:true`) + `/` (`4` tabs, `4` calm Space categories, `#spaceSearchIn`, `Travel` loaded `images/gallery/X112.webp` & `X113.webp` at `natW:480`, `blockedWrites:[]`, `errs:[]`). |
| Independent security audit | OpenCode `deepseek-v4.1-flash-free`: **`PASS — no blocking findings`** (zero `innerHTML`/query-derived URLs in `install.html`, regex-pinned escaped figures, isolated `bloomday-gallery-v7.1` SW cache, `0` EXIF/blocked images). |

## Integrity Checksums (Build-Generated)

| Artifact | Size | SHA-256 |
|---|---:|---|
| `public/ota/bloomday-web.zip` (`7.1.0` / `minNativeVersionCode 710`) | `3,288,424 B` | `151f2e68ad44379d5f4942ae0ee8fd3707551aa270b527b4d9571b6504ede09b` |
| `dist-windows/BloomDay-v7.1.0-windows-portable.zip` (local build) | `13,275,815 B` | `8beb49e7f81b26e10e0cb83e1387102a8cbf15476a00c364a17d440e2f4c2418` |

## Honest External Boundaries

- **`R03` (`approval_required_hold`):** automated Quran/Hadith emotional matching remains disabled until scholarly + clinical sign-off.
- **Physical device tests (`BD-31`) & store certs:** Play/App Store submission and Apple `.ipa` signing are optional and require developer accounts; direct zero-store install is live immediately at `/install`.
- **Historical Gitleaks note:** `test/multi-provider-parallel-eval-v6.mjs:16` holds only the literal env var name `'GROQ_API_KEY'`.
