# BloomDay v12.6.1 — Release Decision

**Date:** 2027-01-02
**Tag / Version:** `v12.6.1` (`versionCode 1261` / `CFBundleVersion 1261`)
**Live App & Install Hub:** `https://bloomday-api.khaledwalid164.workers.dev` · `https://bloomday-api.khaledwalid164.workers.dev/install`
**Worker Version ID:** *(recorded post-deploy in release summary)*

## Decision

- **Zero-Bug Technical Closure Release (`v12.6.0`):** Strict bug-fix-only release closing the remaining verified technical, data-physics, WCAG, cross-browser navigation, and static-type issues found after `v12.5.0` (zero new features, zero UI redesigns, zero default-setting/consent changes, zero manual Quran text edits).
- **Key v12.6.0 Technical Closures:** `BD-53` `ui-style-evaluator.js` `ReferenceError: result` -> `out` + `ask.disabled = true`, `ui-unified-composer.js` `parseSmartTask` string `lang`, `ui-space-money.js` `Boolean(mAr)` + `spending-ledger.js` `createReceiptDraft` `isRefund` forwarding, `ui-space-kitchen.js` `servingScale` clamping, `play-games-engine.js` WCAG `role="tab"` `aria-selected`, `BD-48` reload-safe user-activation `pushHistoryGuard`, `BD-58`/`BD-59` 6 remaining Tiger Hill trips + 585 legs standardized to `haversine * 1.25` + `0` mode mismatches + walking directions URL enforcement, and `BD-13` `tsc -p tsconfig.json --noEmit` reduced **`390 -> 0` errors** (`0` suppressions).
- **External Human Holds (honestly preserved):** `BD-62` / `R03` scholarly+clinical Mushaf/hadith certification, `BD-20` legal media redistribution sign-off, optional Play/App Store account submissions, Apple `.ipa` signing cert, receipt OCR engine, and physical phone checks (`BD-31`).

## Backups & Rollback

- Local backup: `E:\AI-Workspace\backups\bloomday-v12.6.1-20270102` (plus prior `bloomday-v12.6.0-20270102`, `bloomday-v12.5.0-20270102` & `bloomday-v12.4.0-20270102`).
- Existing `0001..0005` migrations untouched; `sync_vault_chunks` uses isolated lazy table init (`worker/src/vault-chunks.mjs`).
