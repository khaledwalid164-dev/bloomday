# BloomDay · بلوم داي (v10.0.0)

[![CI](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/ci.yml)
[![Android Build](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml/badge.svg)](https://github.com/khaledwalid164-dev/bloomday/actions/workflows/build-android-apk.yml)

BloomDay is an Arabic and English daily planner for Android and the web. Plan a day, track recurring habits, organize study notes and print an A4 schedule. Core features work offline after installation, without an account.

[Web app](https://bloomday-api.khaledwalid164.workers.dev) · [Privacy and deletion](https://bloomday-api.khaledwalid164.workers.dev/privacy.html) · [Android releases](https://github.com/khaledwalid164-dev/bloomday/releases) · [Security](SECURITY.md)

[Install without a store](https://bloomday-api.khaledwalid164.workers.dev/install) includes an inline QR code for opening the page on a phone. Choose the Android APK or web app, use **Add to Home Screen** in Safari on iOS, or follow the macOS web app instructions. On Windows, extract the portable ZIP and run `Install-BloomDay.bat` for one-click installation. Google Play and App Store distribution are optional. The final v10.0.0 OTA SHA-256 and byte count are generated at release build time.

For eligible cloud text-to-speech (TTS) requests, BloomDay can fall back from Gemini to Groq if Gemini is unavailable. Provider eligibility and privacy checks still apply.

## What stays on the device

Local-only mode is the default. Cycle tracking, the spending ledger and the optional Faith Reader stay on the device. Wellness tools are for personal tracking and do not diagnose conditions.

- **Optional E2EE sync** encrypts selected state on the device with AES-256-GCM. Keep the Sync ID private and available for recovery. The server stores a SHA-256 hash of the Sync ID. Use **Erase this device** for a local wipe or **Delete everywhere** for synced data. Check the deletion receipt before assuming remote deletion succeeded.
- **Weather** uses rounded city coordinates. **Push** requires a separate subscription.
- **Cloud AI** requires opt-in and provider eligibility. Gemini is blocked for minor or unknown audiences. Review the outgoing content, edit remembered details and report unsafe replies through feedback.

## Content review

The v10.0.0 gallery adds credited photos to travel, outfit and play suggestions. See the [gallery credits](GALLERY_ATTRIBUTIONS.md). The catalog reports `additionalReviewFlagged=0`, `identityReviewFlagged=0` and `ownerApprovedIdentity=1`. BD000 has owner approval (`identityApprovedByOwner=true`, `riskFlag=false`). BD130 and BD199 are excluded. Zero flags describe the review queue, not a guarantee of legal clearance.

R03 remains on **`approval_required_hold`**. Automated emotional matching of Quran or Hadith passages stays disabled pending both scholarly and clinical approval. Manual reading is separate.

## Blueprint tools and privacy

The ledger keeps missing FX conversions separate and deduplicates approvals. Travel plans cover Egypt, Algeria, India and Bangladesh. Review transit time before opening public stops in Google Maps. Wardrobe includes 24 palettes and a local upper-image blur. Check the preview yourself because the blur does not detect faces. Play offers 40 short activities with a seven-item history. Kitchen hides calories by default.

With sync enabled, a separate developer heartbeat can include display name, a hashed identifier and short ID, country, activity time, online status, platform, app version, language and visible seconds for allowed sections. It excludes chat, memories, cycle and faith records and financial details. Local-only mode blocks it.

## Development and release

Run `npm start` from the repository root with Node.js 26+ and open http://127.1.0.1:8787. After integrating all slices, use `npm run test:all` and `npm run release:check` before considering publication. See the [verification report](VERIFICATION_REPORT.md) for the scope of current evidence.

The Android release pipeline targets `app.bloomday.companion`, versionName `10.0.0`, versionCode `1000`. Use the signed release AAB for Play and a signed APK for direct installation. Debug builds are test-only. Verify signing and device behavior before distribution. See the [publishing guide](PLAY_STORE_GUIDE.md) and [Play Console declarations](PLAY_CONSOLE_DECLARATIONS_READY.md).

Strict TypeScript checks cover 21 JavaScript modules through JSDoc and `@ts-check`. Live cloud requests carry `dataClass` and `audienceAge`. Only non-sensitive content with category opt-in and local-only mode off qualifies as public. The optional 18+ toggle sets the audience flag. Gemini also requires provider eligibility. Review Arabic and English Play Store screenshots under `store-assets/screenshots/`.

For web updates, `scripts/build-ota-bundle.mjs` generates `public/ota/bloomday-web.zip` and writes its SHA-256 and byte count to `public/ota/manifest.json`. Use the manifest from the same build as the ZIP. Native changes require a new signed Android build.

### Release checks

- Target Android, Capacitor iOS, Windows and Web/PWA. Verify native signing and installation separately for each platform.
- Run `node --test test/v7-blueprint-acceptance.test.mjs test/v71-security-and-gallery.test.mjs test/migration-rollback.test.mjs` offline. Run `node test/live-v70-full-eval.mjs` only after deploying the matching build. Its 17 checks include the install page and a gallery WebP. It sends anonymous public probes without a Sync ID.
- Target **under 1 MiB transferred on first screen** excluding optional downloads. Compare cold-cache traces before and after Brotli or gzip, then retest offline saves, accessibility and both languages.

## License

The [MIT License](LICENSE) covers BloomDay source code. See [media credits](ATTRIBUTIONS.md) for individual licenses. Quran and Hadith texts retain Tanzil and Ahmed-Fawaz terms. Tafsir links are external.
