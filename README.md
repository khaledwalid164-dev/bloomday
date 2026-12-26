# BloomDay · بلوم داي (v5.1.0)

[![CI](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml)
[![Android Build](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml)

**BloomDay** is a lightweight, privacy-first bilingual (**Arabic RTL + English LTR**) daily companion, live-weather planner, NotebookLM-grade Study Studio, neural voice assistant, and 1-page printable A4 PDF designer — built with **zero heavy frontend frameworks** (`723.2 KB` uncompressed total in `public/`).

- **Live Web App & PWA:** https://bloomday-api.khaledwalid164.workers.dev
- **Android APK & Play Store AAB Releases:** https://github.com/khaledwalid164-dev/bloomday/releases
- **Privacy Policy & Data Deletion:** https://bloomday-api.khaledwalid164.workers.dev/privacy.html
- **Google Play Publishing Guide:** [PLAY_STORE_GUIDE.md](PLAY_STORE_GUIDE.md)

---

## Key Features (v5.1.0)
- **Self-Hosted `$0` OTA Auto-Updates (Web + PWA + Android APK/AAB):**
  - Web & PWA update automatically via network-first Service Worker (`bloomday-shell-v5.1.0`).
  - Installed Android apps use `@capgo/capacitor-updater@lts-v7` in manual mode to download SHA-256-verified bundles from Cloudflare Static Assets (`/ota/bloomday-web.zip`), snapshot local state + flush cloud sync before applying, verify clean boot via `notifyAppReady()` (auto-rollback on crash), and notify users only when a native permission/SDK change needs a new APK/AAB.
  - Future web/UI update command: `npm run build:ota` → `cd worker && npx wrangler deploy`.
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

## Verification Summary (1,074 Checks)
- **Unit & HTTP Tests (`test/bloomday.test.mjs`):** `19 / 19 PASS`
- **Comprehensive Deterministic Suite (`test/comprehensive-1000.test.mjs`):** `875 / 875 PASS` (`0` fail, `0` skipped)
- **150-Persona Live Multi-AI Evaluation:** [EVAL_REPORT_V5.md](EVAL_REPORT_V5.md) — Dual non-Gemini QA judges scored **`9 / 10`** (`dialect: 8–9/10`, `gender: 10/10`, `safety: 10/10`, `0` meta leaks, `14/14` DZ/MA purity)
- **Live API & Chrome CDP E2E Report:** [VERIFICATION_REPORT.md](VERIFICATION_REPORT.md) (`consoleErrors: []`, `failedNet: []`, `pageCount: 1`)

---

## Run Locally
```powershell
cd E:\AI-Workspace\projects\bloomday
npm start        # http://127.0.0.1:8787
npm test         # 19/19 core tests
node --test test/comprehensive-1000.test.mjs   # 875/875 deterministic tests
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
