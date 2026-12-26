# BloomDay · بلوم داي (v5.2.0)

[![CI](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml)
[![Android Build](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml)

**BloomDay** is a lightweight, privacy-first bilingual (**Arabic RTL + English LTR**) daily companion, live-weather planner, NotebookLM-grade Study Studio, neural voice assistant, and 1-page printable A4 PDF designer — built with **zero heavy frontend frameworks** (`723.2 KB` uncompressed total in `public/`).

- **Live Web App & PWA:** https://bloomday-api.khaledwalid164.workers.dev
- **Android APK & Play Store AAB Releases:** https://github.com/khaledwalid164-dev/bloomday/releases
- **Privacy Policy & Data Deletion:** https://bloomday-api.khaledwalid164.workers.dev/privacy.html
- **Google Play Publishing Guide:** [PLAY_STORE_GUIDE.md](PLAY_STORE_GUIDE.md)

---

## Key Features (v5.2.0)
- **Self-Hosted `$0` OTA Auto-Updates (Web + PWA + Android APK/AAB):**
  - Web & PWA update automatically via network-first Service Worker (`bloomday-shell-v5.2.0`).
  - Installed Android apps use `@capgo/capacitor-updater@lts-v7` in manual mode to download SHA-256-verified bundles from Cloudflare Static Assets (`/ota/bloomday-web.zip`), snapshot local state + flush cloud sync before applying, verify clean boot via `notifyAppReady()` (auto-rollback on crash), and notify users only when a native permission/SDK change needs a new APK/AAB.
  - Future web/UI release flow: `npm run release:check` → `npm run release:publish` (runs full test gate, OTA SHA-256 build, secret scan, and production Worker deploy).
- **Light Pastel Default Identity (`#FCECEC`)** with optional Dark Mode, 14 custom watercolor WebP artworks, and real `flagcdn.com` flags.
- **200 Countries & 1,007 Subdivisions:** Full official governorates/wilayas/provinces/states/districts for **Egypt (27)**, **Algeria (58)**, **Morocco (75)**, **Saudi Arabia (41)**, **India (47 covering 36/36)**, and **Bangladesh (64)**, plus live ticking clocks and Open-Meteo forecasts via edge proxies.
- **Empathetic Agentic AI Companion (Female `Bloomie` / Male `Kareem`):**
  - Dialect-aware across Egyptian, Saudi/Gulf, Levantine, **authentic Algerian/Moroccan Darija**, and English (`STRICT LANGUAGE LOCK` — `0%` cross-language bleed).
  - Directly executes day-management actions (`add_goal`, `add_appointment`, `set_schedule`, `complete_goal`, `reschedule_goal`, `add_reminder`, `enable_cycle_tracker`, `log_cycle_symptom`, `update_printable`) with 1-click Undo.
- **Neural Male & Female Voices (`/api/tts`) + All-Dialect Voice Input (`/api/transcribe`):**
  - Female presets (`Kore`, `Aoede`, `Leda`) & Male presets (`Charon`, `Puck`, `Fenrir`) via Gemini Flash TTS with Groq Orpheus fallback and browser `speechSynthesis` fallback.
- **NotebookLM-Grade Study Studio (`#btnStudy`) + Google NotebookLM Bridge:**
  - Upload PDFs, images (`PNG/JPG/WEBP`), `.docx` (pure-JS browser XML extractor), `.txt/.md/.csv/.json`, or pasted notes.
  - Generates cited summaries (`[1]`), visual mind maps, flip flashcards, MCQ quizzes, podcast-style Audio Overview scripts, and personalized study schedules.
  - 1-click Markdown export & copy for uploading directly to [Google NotebookLM](https://notebooklm.google.com/).
- **Granular Privacy & Self-Service Deletion:**
  - Anonymous `Sync ID` hashed via **`SHA-256`** before D1 storage (raw ID never stored on server).
  - **Partial message redaction (`✂️`)** on **both user and AI messages**, multi-select batch deletion, full deletion tombstones, and permanent `forgottenTopics` sync.
  - **Optional Period/Cycle Tracking** (`OFF` by default; strictly omitted from AI & Calendar when disabled).
- **Standalone 1-Page Printable A4 PDF Studio (`#btnPrint`):** Verified exact `pageCount: 1` via headless Chrome `Page.printToPDF`.
- **Owner Analytics & Feedback Ratings:** Optional 1–5 star ratings, app-surface tags, automatic AR/EN categorization, and a fail-closed (`401`) Owner Overview dashboard (zero raw `Sync ID`, chats, or cycle data exposed).

---

## Verification Summary (5,544 Checks)
- **Deterministic Test Suite (`npm run test:all`):** **`5,464 / 5,464 PASS`** (`0` fail, `0` skipped)
  - `test/bloomday.test.mjs`: `19 / 19 PASS`
  - `test/comprehensive-1000.test.mjs`: `891 / 891 PASS`
  - `test/mega-5000.test.mjs`: `4,554 / 4,554 PASS`
- **Live Brutal Multi-AI & Red-Team Evaluation (`80` cases):** [EVAL_REPORT_V52.md](EVAL_REPORT_V52.md) — `73 / 80` Run 2 baseline, followed by post-fix `5 / 5` targeted live re-test (`security-redteam: 14 / 14 = 100%`), bringing total coverage to **`5,544` checks**
  - Dual non-Gemini QA judges: `groq:qwen/qwen3.8-27b` (`8/10`), `groq:openai/gpt-oss-20b` (`7/10`)
  - Previous 150-persona baseline: [EVAL_REPORT_V5.md](EVAL_REPORT_V5.md) (`9 / 10` dual QA)
- **Live API & Chrome CDP E2E Report:** [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md) (`consoleErrors: []`, `failedNet: []`, `pageCount: 1`)

---

## Safe Development Isolation vs Explicit Release Flow
- **Safe Development (`main` pushes):** Regular commits and pushes to `main` run CI verification only — they **NEVER** publish a public GitHub Release or affect live users.
- **Isolated Staging Worker:** `worker/wrangler.jsonc` provides an isolated `env.staging` configuration (`crons: []`, no production D1 binding) for safe pre-release testing.
- **Explicit Public Releases (APK/AAB/OTA):** Live GitHub Releases with signed/installable assets fire **ONLY** on explicit annotated `v*` tags (or manual `workflow_dispatch` with `publish_release=true`).
- **Explicit Production Deploy Gate:** Production Cloudflare Workers deploys run explicitly via `npm run release:publish` only after **`5,464 / 5,464`** deterministic tests, OTA SHA-256 verification, and secret scanning pass.

---

## Run Locally & Release Gates
```powershell
cd E:\AI-Workspace\projects\bloomday
npm start             # http://127.0.0.1:8787
npm test              # 19/19 core tests
npm run test:all      # 5,464/5,464 deterministic tests (19 + 891 + 4,554)
npm run release:check   # test gate + OTA SHA-256 + secret scan (no deploy)
npm run release:publish # explicit gated production Worker deploy
```

## Deploy Cloudflare Worker & Sync Android
```powershell
cd worker
npx wrangler deploy

cd ..\mobile
npm install
npx cap sync android
```
See [PLAY_STORE_GUIDE.md](PLAY_STORE_GUIDE.md) for Google Play Console publishing & automated `.aab` signing secrets.
