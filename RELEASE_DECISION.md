# BloomDay v12.5.0 — Release Decision

**Date:** 2027-01-02
**Tag / Version:** `v12.5.0` (`versionCode 1250` / `CFBundleVersion 1250`)
**Live App & Install Hub:** `https://bloomday-api.khaledwalid164.workers.dev` · `https://bloomday-api.khaledwalid164.workers.dev/install`
**Worker Version ID:** *(recorded post-deploy in release summary)*

## Decision

- **Bug-Fix & Display/WCAG Closure Release (`v12.5.0`):** Strict bug-fix-only release resolving all in-scope technical/display findings from `BloomDay-12.3.0-Deep-Audit-AR.zip`, `BloomDay-12.3.0-Readiness-AR.zip`, `BloomDay-11.1.1-Recheck-AR.zip`, and `Delta-71` (zero new features, zero default-setting/consent changes, zero manual Quran text edits).
- **Key v12.5.0 Technical Closures:** Resumable chunked encrypted vault upload (`>1.5 MiB`, D1 `sync_vault_chunks` with CAS + TTL GC + `304 ETag` before reassembly), strict `parseCandidateState` schema fallback (`BD-40`), O(1) delta undo + durable tombstones (`BD-38`/`BD-41`), Arabic decimal `toMinorUnits` (`BD-15`), `hideAmounts` privacy-wins & inline edit guard (`BD-46`/`BD-67`), `reminders` ID-union & `Math.max(v)` (`BD-34`), 48h weather slice (`BD-56`), 20-source water-filling study packing (`BD-19`), Arabic `غ` step scaling (`P1-08`), potato vegetarian regex (`BD-29`), blank outfit rejection (`BD-53`), `travel.mjs` 0 `mismatchedText`, `gallery-catalog.json` exact WebP dims/bytes (`BD-32`), `idx_push_updated_id` (`BD-30`), portable CI test paths (`BD-14`), and remaining WCAG `aria-allowed-attr`/`small24` fixes.
- **External Human Holds (honestly preserved):** `BD-62` / `R03` scholarly+clinical Mushaf/hadith certification, `BD-20` legal media redistribution sign-off, optional Play/App Store account submissions, Apple `.ipa` signing cert, and physical phone checks (`BD-31`).

## Backups & Rollback

- Local backup: `E:\AI-Workspace\backups\bloomday-v12.5.0-20270102` (plus prior `bloomday-v12.4.0-20270102`).
- Existing `0001..0004` migrations untouched; `0005_v11_indexes.sql` adds `idx_push_updated_id` idempotently; `sync_vault_chunks` uses isolated lazy table init (`worker/src/vault-chunks.mjs`).
