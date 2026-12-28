# BloomDay v7.0.0 — Release Decision

**Date:** 2026-12-28
**Tag / Version:** `v7.0.0` (`versionCode 700` / `CFBundleVersion 700`)
**Cloudflare Worker:** `https://bloomday-api.khaledwalid164.workers.dev` (Version ID `17649cc4-4a9d-430b-836b-7092bdcc214a`, D1 `0004_v7_vault_and_telemetry.sql` applied remotely)

## Decision

- **Technical Cross-Platform Release (`v7.0.0` Web/PWA, OTA, Worker, Windows Portable, Signed Android CI, Unsigned iOS Simulator CI):** **GO** — all local gates, strict TypeScript (`21/21`), reproducible OTA (`-39.6%`), `480,057+` deterministic assertions, `space-ui-e2e.mjs` (`ar`+`en`), `15/15` live production checks, and OpenCode security audit (`PASS`) passed.
- **Public Store Submissions & Sensitive Feature `R03`:** **CONDITIONAL / HOLD** on external human/platform actions only:
  1. `R03` (automatic Quran/Hadith emotional matching): remains `approval_required_hold` until independent scholarly and clinical approval is granted.
  2. Google Play Console upload & physical device validation (`BD-31`): requires owner account submission and on-device testing.
  3. Apple App Store `.ipa` signing & submission: requires Apple Developer certificate and provisioning profile (GitHub Actions emits an unsigned iOS Simulator archive).
  4. Inaccessible external ChatGPT share link (`6b322a0d-a218-8010-af3b-c8afdb23623d`): returned HTTP `401`/`404`; all non-image Blueprint docs/JSONs were extracted cleanly from `E:\AI-Workspace\BloomDay-Lab\run-20261227\archives\BloomDay-Blueprint.zip`.

## Rollback

- Pre-v7 Git bundle: `E:\AI-Workspace\backups\bloomday-v6.1.0-pre-v7.bundle` (`v6.1.0`, commit `e20f13934fc53bb1ef450b8975966e1c2d78426e`).
- D1 rollback SQL: `worker/migrations-rollback/0004_v7_vault_and_telemetry_rollback.sql` (verified preserving all `0001–0003` rows with exact SHA-256).
