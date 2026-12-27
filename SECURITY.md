# Security Policy — BloomDay

## 1. Reporting a Vulnerability Privately

**Do NOT open a public GitHub Issue for security vulnerabilities, privacy leaks, or signing issues.**

Please submit vulnerability reports privately through:

- **GitHub Private Security Advisory:** `https://github.com/khaledwalid164-dev/bloomday/security/advisories/new`
- **Security and privacy email:** [khaledwalid164@gmail.com](mailto:khaledwalid164@gmail.com)

### What to Include in a Report
- Affected version / commit hash and component (Web PWA, Android APK/AAB, Worker, OTA bundle, CI workflow).
- Clear reproduction steps using **synthetic/dummy data only**.
- Expected vs. actual security or privacy impact (e.g., unauthorized outbound network call in local-only mode, privacy leak on lock screen, signature bypass, sync cross-profile leak).
- Suggested remediation if known.

### What NEVER to Include
- Real user `Sync ID`s or link tokens.
- Real cycle/health entries, study documents, voice recordings, or private notes.
- Production API keys, GitHub secrets, or Android `.keystore` files.

---

## 2. Supported Versions

| Version | Status | Notes |
|---|---|---|
| `6.0.0` (lab candidate) | Active hardening | Current target addressing `BD-01..BD-40` and `X01..X20` |
| `5.2.0` (legacy baseline) | Audit-only / superseded | Known findings tracked in the `BD` audit register; migrate after `v6.0` signed release |
| `< 5.2.0` | Unsupported | Upgrade once signed `v6.0` build passes device & store gates |

---

## 3. Core Security & Privacy Controls

- **Fail-closed local-only mode (`BD-21`, `BD-39`, `X19`):** `BLOOM_LOCAL_ONLY=true` and `BLOOM_EXTERNAL_MEDIA=false` block outbound weather/geocoding requests until explicitly opted in. Coordinates are rounded to city-level precision (1 decimal place, ~11 km) with a 30-minute local cache.
- **Strict Android release signing gate (`BD-08`):** `.github/workflows/build-android-apk.yml` separates debug test builds (`*-debug-TEST-ONLY.apk`) from signed release builds. Release jobs hard-fail if any of the four signing secrets is missing or if `apksigner` / `jarsigner` detects an unsigned or `Android Debug` certificate. Substitute keystores are never auto-generated.
- **Namespaced notifications & lock-screen privacy (`BD-26`, `X15`):** BloomDay schedules/reconciles only IDs in `[100000..199999]` (never `cancelAll()`) and masks notification titles/bodies when `privacyMode` or sensitive modules are active.
- **Metadata-stripped local images:** Curated WebP thumbnails under `public/images/curated/` are SHA-256 verified against the source index and stripped of all `EXIF`, `XMP`, and `ICCP` chunks via `scripts/curate-images.mjs`.
- **Android backups disabled:** `android:allowBackup="false"` in `AndroidManifest.xml` prevents unencrypted OS cloud backup extraction of local app state.
- **No secrets in client code:** Never place AI provider keys, Worker admin secrets, or signing keystores in `public/`, `mobile/`, or APK/AAB assets.

---

## 4. `$0` Local Security Verification

Run these checks locally with zero network keys or billing:

```bash
# JS syntax verification
node --check public/js/native-bridge.js
node --check public/js/weather.js
node --check scripts/curate-images.mjs

# Local test suite (uses synthetic data only)
BLOOM_LOCAL_ONLY=true BLOOM_EXTERNAL_MEDIA=false npm test
```

If an external check requires a real Android device, emulator, Play Console, or live Worker secret, record it as **HOLD / not executed** rather than simulating a pass.

---

## 5. Disclosure Expectations

The maintainer aims to acknowledge valid private reports promptly, triage severity (`P0` privacy/signing/auth, `P1` integrity/sync/notification, `P2` hardening), verify a minimal reproducible fix on synthetic data, and coordinate disclosure once a fixed release is ready. No formal SLA or bug bounty program is active unless published separately by the owner.
