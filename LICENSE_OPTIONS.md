# License Options — BloomDay (Draft for Owner Decision)

> **OWNER DECISION REQUIRED — NO LICENSE GRANTED AUTOMATICALLY.**
>
> Public visibility on GitHub does **not** grant anyone permission to copy, modify, redistribute, or ship BloomDay. Until the repository owner selects a license, confirms ownership of all code and assets, and commits a canonical `LICENSE` file at the repository root, **all rights remain reserved by default** (`BD-32`).

This document compares four candidate licenses for **BloomDay's source code** and separates code licensing from **images, generated art, and fonts**.

---

## 1. Source Code License Comparison

| Criterion | `MIT` | `Apache-2.0` | `GPL-3.0-or-later` | Proprietary / All Rights Reserved |
|---|---|---|---|---|
| **Redistribution & reuse** | Very broad (commercial & non-commercial) | Very broad (commercial & non-commercial) | Allowed if derivatives stay GPL-3.0+ | No redistribution without written permission |
| **Explicit patent grant** | No explicit clause | **Yes** (plus patent retaliation) | **Yes** | N/A |
| **Trademark protection** | No explicit clause | **Yes** (does not license trademarks) | Partial | **Full** |
| **Copyleft (must open modifications)** | No | No | **Yes** (strong copyleft) | N/A (closed source) |
| **Google Play Store compatibility** | Easy (keep notice file) | Easy (keep LICENSE + NOTICE) | Possible, requires publishing full corresponding source + care with closed SDKs | Standard commercial Play Store model |
| **Compatibility with `CC BY-SA` images** | Compatible when images are stored as **separate asset files** with attribution & ShareAlike notice | Compatible when images are stored as separate asset files with attribution & ShareAlike notice | Strong alignment (still keep image attributions & notices separate) | Compatible only if `CC BY-SA` image adaptations remain under their own `CC BY-SA` terms in `ATTRIBUTIONS.md` |
| **Notice / compliance burden** | Minimal | Low (`NOTICE` + state changes) | Medium-high (source distribution obligations) | Low externally, requires explicit Terms/EULA |
| **Best fit when…** | Maximum community reuse with lowest friction | Permissive OSS plus clearer patent/trademark terms | Owner wants forks and commercial wrappers to remain open-source | Owner plans a closed-source product or separate paid offering |

### Quick Recommendation Notes (Non-Binding)
- **If open-source permissive:** `Apache-2.0` is generally stronger than `MIT` for consumer mobile apps because it includes an explicit patent grant and clarifies that trademarks/branding ("BloomDay" and associated branding/character assets) are not granted.
- **If copyleft:** `GPL-3.0-or-later` ensures community forks stay open, though you must audit any proprietary Android/Capacitor or third-party SDK dependencies before release.
- **If closed-source:** Keep a clear `All Rights Reserved` `LICENSE` stating that viewing the source does not grant reuse or Play Store redistribution rights.

*(Consult qualified legal counsel before finalizing licensing for commercial or multi-contributor distribution.)*

---

## 2. Separate Asset Licensing (Code License Does NOT Cover Third-Party Media)

A repository code license applies **only** to original source code owned or cleared by the repository owner. Third-party and generated assets remain governed by their own notices:

| Asset Group | Location | Current Status | Owner Action Required |
|---|---|---|---|
| **Curated Wikimedia / project thumbnails (96 WebP)** | `public/images/curated/` + `public/data/image-catalog.json` | Governed individually by `CC0`, `Public domain`, `CC BY*`, `CC BY-SA*`, or project-generated (`BD000`). Full ledger in `ATTRIBUTIONS.md`. | Review every **flagged** item (`مراجعة الهوية` / `مراجعة إضافية`) in `ATTRIBUTIONS.md` for trademarks, recognizable people, or third-party artwork. |
| **Excluded sensitive asset (`BD199`)** | NOT bundled | Intentionally excluded from `public/images/curated/` per `README-AR.txt`. | Keep excluded from default/public bundles. |
| **Raw 200 MB image archive** | Lab kit only (not in app/repo) | **Must NOT be committed or bundled** into PWA/APK/OTA. | Leave outside repo and release artifacts. |
| **Pre-existing UI & weather icons** | `public/images/*.webp`, `public/images/weather/*.webp` | Legacy provenance not yet formally documented in this kit. | Record creator/source/rights before relicensing publicly (`BD-32`). |
| **Bundled local fonts (`X19`)** | Local font files (when bundled offline) | Must verify license (e.g., SIL OFL 1.1) and ship font license text. | Verify before committing any `.woff2`/`.ttf` font files. |
| **Brand names & logos** | "BloomDay" name, character assets, store icons | Not automatically granted under open-source code licenses. | Decide brand/trademark terms separately. |

---

## 3. Owner Decision Checklist (`HOLD` until completed)

- [ ] Choose code license: `MIT` / `Apache-2.0` / `GPL-3.0-or-later` / `Proprietary`.
- [ ] Confirm no unattributed third-party code snippets were copied without compatible licenses.
- [ ] Review all flagged items listed in `ATTRIBUTIONS.md` and confirm legacy asset provenance (`public/images/*.webp`, `public/images/weather/*.webp`, local fonts).
- [ ] Decide contributor license rule (e.g., inbound=outbound DCO / CLA) in `CONTRIBUTING.md`.
- [ ] Commit final `LICENSE` (and `NOTICE` if `Apache-2.0`), then remove this draft banner or archive it as decision history.
