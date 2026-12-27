# Contributing to BloomDay

Thank you for your interest in improving **BloomDay**.

> **Licensing Notice (`BD-32`):** No open-source license has been finalized yet — see [LICENSE_OPTIONS.md](LICENSE_OPTIONS.md). By submitting suggestions or pull requests prior to the owner committing a canonical `LICENSE` file, please confirm you hold the rights to your contribution and understand that redistribution terms await the owner's license decision.

---

## 1. Security & Privacy First (Non-Negotiable)

Before opening any issue or pull request:

- **NEVER** post real `Sync ID`s, personal schedules, cycle/health logs, study documents, tokens, `.env` files, or Android `.keystore` files in public issues, PRs, screenshots, or test fixtures.
- **NEVER** commit the raw 200 MB image archive — only curated, EXIF-stripped thumbnails generated via `scripts/curate-images.mjs` belong in `public/images/curated/`.
- **NEVER** auto-generate a substitute Android release keystore in CI or scripts (`BD-08`).
- Report security vulnerabilities privately via [SECURITY.md](SECURITY.md) — **not** in public GitHub Issues.

---

## 2. Local `$0` Lab Test Setup (No Secrets, No Paid APIs)

BloomDay's local verification runs completely offline with zero API keys or billing required:

### Prerequisites
- Node.js `>= 22` (tested locally on Node `v26.13.1`)
- Python 3 + `Pillow` (only needed when regenerating curated WebP thumbnails via `scripts/curate-images.mjs`)
- Java 21 + Android SDK 36 (only needed for local Android builds; emulator/physical device required for `connectedDebugAndroidTest`)

### Example Local Config (Zero Secrets)
Set fail-closed flags in your shell when running local checks:

```powershell
# Windows PowerShell 5.1
$env:BLOOM_LOCAL_ONLY = 'true'
$env:BLOOM_EXTERNAL_MEDIA = 'false'
$env:PYTHONDONTWRITEBYTECODE = '1'
```

```bash
# macOS / Linux / Git Bash
export BLOOM_LOCAL_ONLY=true
export BLOOM_EXTERNAL_MEDIA=false
export PYTHONDONTWRITEBYTECODE=1
```

### Verification Commands
```bash
# Syntax checks
node --check public/js/native-bridge.js
node --check public/js/weather.js
node --check scripts/curate-images.mjs

# Unit & integration tests (zero secrets required)
npm test

# Full suite (only if running full regression wave)
npm run test:all

# Regenerate curated image thumbnails + catalog + ATTRIBUTIONS.md
# (requires the local BloomDay-Images kit sibling directory)
node scripts/curate-images.mjs
```

> **Note:** Real-device Android checks (`./gradlew connectedDebugAndroidTest`), live network/provider checks, and Play Console submission checks require external devices or accounts. Always report those honestly as **not executed / HOLD** when running locally offline.

---

## 3. Engineering Guardrails

- **Local-only default (`BD-21`, `BD-39`, `X19`):** New network features must be strictly opt-in and fail closed when `BLOOM_LOCAL_ONLY=true`. Zero outbound calls to Open-Meteo, CDNs, fonts, or AI providers before explicit user opt-in.
- **Notification namespacing (`BD-26`, `X15`):** All BloomDay Capacitor local notification IDs must remain inside `[100000..199999]` using `reconcileOwnedNotifications` in `public/js/native-bridge.js`. Never call `cancelAll()` or cancel foreign module IDs.
- **Android package identity (`BD-31`):** Keep `applicationId` and `androidTest` assertions aligned to `app.bloomday.companion`.
- **Accessibility & Bilingual Parity (`BD-29`, `BD-37`, `BD-38`):** Keep Arabic (`RTL`) and English (`LTR`) strings, accessible labels, focus management, and WCAG contrast (`>= 4.5:1` for normal text) in sync.
- **Image curation & licensing (`BD-32`):** Run `scripts/curate-images.mjs` to strip EXIF/XMP/ICC chunks, verify SHA-256 checksums, keep curated size `< 12 MB`, and update `ATTRIBUTIONS.md`. Never mark a single-ingredient illustration as `exact_dish`.

---

## 4. Pull Request Checklist

- [ ] Linked to a specific issue/ID (e.g., `BD-08`, `BD-26`, `X15`).
- [ ] Minimal, focused diff — no unrelated refactors or leftover temp files.
- [ ] Zero secrets, personal data, keystores, or raw media archives added.
- [ ] Relevant local `$0` verification commands run and output summarized accurately.
- [ ] Any unrun device, emulator, Play Console, or live-network checks explicitly marked **HOLD / not run**.
- [ ] Documentation (`ATTRIBUTIONS.md`, `PLAY_STORE_GUIDE.md`, etc.) updated when behavior changes.
