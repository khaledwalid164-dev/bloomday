# BloomDay v7.1.0 — Release Decision

**Date:** 2026-12-28
**Tag / Version:** `v7.1.0` (`versionCode 710` / `CFBundleVersion 710`)
**Live URL & Direct Install:** `https://bloomday-api.khaledwalid164.workers.dev` · `https://bloomday-api.khaledwalid164.workers.dev/install`
**Cloudflare Worker Version ID:** `ff431b1f-3f80-423a-a0df-42bd47380cbb`

## Decision

- **Direct Zero-Store Release (`v7.1.0` Web/PWA, `/install`, Android APK, iOS Safari PWA + Simulator CI, Windows Portable with all 567 offline photos, OTA):** **GO** — `480,072+` assertions (`0` fail), `567/567` clean zero-EXIF WebPs, `21/21` strict TS, `582/582` i18n, `space-ui-e2e.mjs` `ok:true`, live CDP smoke test `0` errors, OpenCode `deepseek-v4.1-flash-free` security audit **`PASS`**, and `16/17` live production checks (`tts` returned transient upstream Gemini TTS `502` after passing `v7.0.0`).
- **Optional Store Submissions & `R03`:** remain **HOLD** on external human/platform actions only (`R03` scholarly+clinical sign-off, Play/App Store accounts, Apple `.ipa` cert, physical device testing `BD-31`).

## Rollback

- Git rollback bundle: `E:\AI-Workspace\backups\bloomday-v6.1.0-pre-v7.bundle` (and tag `v7.0.0` at `803f65aff523d0de32a909ad03ad17281ceef811`).
- Zero new D1 migrations in `v7.1.0` (schema remains at `0004_v7_vault_and_telemetry.sql`, rollback script verified).
