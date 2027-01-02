# BloomDay v12.6.1 Verification Report

**2027-01-02 · Zero-Bug Technical Closure Release (`Android · iOS · Windows · Web/PWA`)**

Targets: `app.bloomday.companion` (`versionCode 1261`, `CFBundleVersion 1261`, Windows Portable `12.6.1`, `/install`).

- **Strict Scope:** Bug fixes, runtime/logic fixes, data-physics integrity, static TypeScript/JSDoc fixes (`390 -> 0` errors), cross-browser history guard, and WCAG fixes ONLY. Zero new UI features, zero default-consent/setting changes, zero manual Quran text edits.
- **Automated Verification Gates:** `tsc -p tsconfig.json --noEmit` (`0 errors`, `0` `@ts-ignore`/`@ts-expect-error`), `release:publish` (`i18n parity 670/670`, deterministic OTA ZIP, `migration-rollback`, `wave6-radical-closure`, `v7-blueprint-acceptance`, `v71-security-and-gallery`, `bloomday.test.mjs`, `comprehensive-1000`, `mega-5000`, secret scan `0 leaks`), `v12-1..v12-6`, `w35..w38`, `architecture-audit` (`0 cycles, 0 P0`), `gitleaks` (`0 leaks`), `deep_audit_12_3` auditors, `live-v70-full-eval`, and `agent-browser` AR/EN × 320px/390px live QA.
- **Exact checksums, CI run links, and live Worker Version ID:** verified and attached at publish time for tag `v12.6.1` (never hard-coded ahead of build).

## Honest External Boundaries

- **`BD-62` / `R03` (`approval_required_hold`):** scholarly + clinical certification for Mushaf edition / Yusuf 39 & 41 / automated faith matching remains a human-only gate.
- **`BD-20`:** legal redistribution sign-off for third-party photos remains a human review item.
- **Physical devices / stores (`BD-31`):** Play Console AAB upload, signed Apple `.ipa`, physical Xiaomi/iPhone hardware tests, battery, and real push delivery remain human/device-side checks.

---

## Historical v7.2.0 Baseline (Archived)

Targets: `app.bloomday.companion` (`versionCode 720`, `CFBundleVersion 720`, Windows Portable `7.2.0` with 1-click `Install-BloomDay.bat`, `/install` with real ISO/IEC 18004 inline SVG QR code).

- **Live Cloudflare Worker Version ID:** `c6f05283-93c9-4a49-a50f-d51a628d2e20` (startup `6 ms`, `0` pending D1 migrations after `0004`)
- **Live Production Eval:** **`17/17 PASS`** (`home`, `install`, `galleryImage`, `privacy`, `health 7.2`, `feedback 401`, `overview 401`, `manifest 7.2.0/720`, `bundle`, `fx` Frankfurter `v2/rates`, `geocode`, `weather`, `minor groq`, `adult gemini`, `research`, **`tts 200 RIFF WAVE`**, `image BD222.webp`) — **0** synthetic prod D1 user writes!
- **Strict TypeScript (`tsconfig.json`):** `21/21` `@ts-check` modules (`0` errors)
- **i18n Parity:** `582/582` AR/EN keys (`errors=0, warnings=0`, exact `4` tabs: `today,habits,weekly,space`)
- **Secret Scan (`release-bloomday.mjs --check`):** `2,075` files checked, `0` leaks

## Bundle, Gallery & Integrity Checksums

| Artifact | Size | SHA-256 / Notes |
|---|---:|---|
| Curated WebP gallery (`96` files) | `2,418,042 B` | `-47.3%` vs `v6.1.0`, `0` EXIF/XMP/ICC |
| Blueprint gallery (`471` clean WebPs) | `9,736,252 B` | `-97.6%` vs `410 MB` raw ZIP, `0` EXIF/XMP/ICC, `29` excluded (`567` total!) |
| `public/ota/bloomday-web.zip` (`7.2.0` / `minNative 720`) | `3,290,230 B` | `b6bb69b745d3006aca5a3517f61aad078604c9ae1a9106d109c601c72708dbfc` (`-38.7%`, reproducible x2) |
| `dist-windows/BloomDay-v7.2.0-windows-portable.zip` (`648` files) | `13,278,832 B` | `70c62446c0eb00aca00997d86988c683fd052d16f2ccbfb80991782b147e7e40` (`Install-BloomDay.bat` + `Uninstall-BloomDay.bat` + ALL `567` offline photos) |

## Verified Evidence

| Gate | Result |
|---|---|
| Deterministic suites | **`480,072+` assertions, `0` failures**: `mega-20k-v6` (`360,130`, T1 save **`p95=5.92 ms`**), `wave6-radical-closure` (`88,709`), `v7-blueprint-acceptance` (`31,233`), `mega-5000` (`4,585/4,585`), `v71-security-and-gallery` (`9/9` incl. QR + `v7.2.0` install links + `macOS` + `Install-BloomDay.bat`), `bloomday`, `comprehensive-1000`, `migration-rollback`. |
| Resilient TTS cascade | Gemini TTS retry (`350ms`) → Groq Orpheus (`fahad`/`noura` AR, `troy`/`autumn` EN) → Groq PlayAI → graceful `useBrowserSpeech:true`; isolated single breaker report per provider so Study/Transcribe stay unaffected. |
| Browser E2E & live QR CDP | `space-ui-e2e.mjs` **`PASS`** (`ar`+`en`, `A4 PDF pageCount=1`, `0` errors); `/install` verified `16/16` Chromium checks (`320×700` & `390×844` AR/EN, `4` OS tabs: `android, ios, windows, macos`, real scannable ISO/IEC 18004 inline SVG QR, `0` overflow, `0` tap-target defects, `0` query-derived URLs). |

## Honest External Boundaries

- **`R03` (`approval_required_hold`):** automated Quran/Hadith emotional matching remains disabled pending independent scholarly + clinical sign-off.
- **Optional store submissions / physical devices (`BD-31`):** direct zero-store `/install` works immediately without Play/App Store; uploading AAB to Play Console, signing an Apple `.ipa`, and testing on physical phones remain optional owner actions.
- **Prior OpenCode audit note:** `v7.1.0` received **`PASS — no blocking findings`** from OpenCode `deepseek-v4.1-flash-free`; the follow-up `v7.2.0` OpenCode run hit its `180s` timeout (all `v7.2.0` security checks passed inside `v71-security-and-gallery.test.mjs` and `release-bloomday.mjs --check`).
