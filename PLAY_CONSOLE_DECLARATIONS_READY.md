# BloomDay v12.7.0 · Google Play Console

[Install without a store](https://bloomday-api.khaledwalid164.workers.dev/install) includes an inline QR code for opening the page on a phone. Choose the Android APK or web app, use **Add to Home Screen** in Safari on iOS, or follow the macOS web app instructions. On Windows, extract the portable ZIP and run `Install-BloomDay.bat` for one-click installation. Google Play and App Store distribution are optional. Final `v12.7.0` OTA SHA-256 and byte count are published in `public/ota/manifest.json` and the `v12.7.0` GitHub Release.

For eligible cloud text-to-speech (TTS) requests, BloomDay can fall back from Gemini to Groq if Gemini is unavailable. Provider eligibility and privacy checks still apply.

Package `app.bloomday.companion` · versionCode `1270` · Developer Khaled Walid

Use these answers for the mixed-audience build described below. Before submission, compare the signed AAB and its live network traffic with the form, including third-party SDKs, provider retention and reporting. Hold submission if they differ.

Before submission, review the Arabic and English Play Store screenshots under `store-assets/screenshots/`. Strict TypeScript checks cover 32 modules (`0` errors). For live requests, verify that `dataClass` stays private without category opt-in, in local-only mode or with sensitive context. The optional 18+ toggle sets `audienceAge` to `adult_18_plus`. Otherwise it remains `minor_or_unknown` and Gemini stays blocked.

## App content

| Field | Entry |
|---|---|
| Privacy policy and deletion instructions | https://bloomday-api.khaledwalid164.workers.dev/privacy.html |
| Contact email | khaledwalid164@gmail.com |
| Contains ads | No |
| Account creation | No account creation |
| App access | All functionality is available without access restrictions requiring credentials |
| Target age groups | 13–15, 16–17, 18 and over |
| Category | Productivity |

### App access instructions

> Open BloomDay and choose Arabic or English. Continue through setup without signing in. Leave online options off and decline optional permissions. Create a habit, add a goal and view the daily plan offline. No username, password, payment, invitation or Sync ID is required. To review optional services, connect to the internet and enable each service separately in settings. Cloud AI depends on audience and provider eligibility.

## Data Safety

- Does the app collect or share required user data types? **Yes**, through optional network features.
- Is collected data encrypted in transit? **Yes**, HTTPS/TLS.
- Can users request deletion? **Yes**. Use the privacy URL above.
- Data sold **No**. Advertising or marketing **No**. Cross-app ad tracking **No**.
- For the rows below select **Collected**, **Optional**, **App functionality**. Select **Shared → No** only where the recipient acts solely as a service provider or the transfer qualifies for a Play exception. Verify this for every enabled provider. No sale alone does not establish this answer.

| Play data type | Feature and data | Processed ephemerally? | Additional purpose |
|---|---|---|---|
| Personal info → User IDs | Sync ID stored as a SHA-256 hash for device linking and deletion | No | Fraud prevention, security and compliance |
| Personal info → Name | Display name in the separate sync heartbeat | No | Analytics |
| Calendar → Calendar events | Appointments selected for sync | No | None |
| App activity → Other user-generated content | Synced goals, habits, notes and voluntary feedback or AI reports | No | None |
| App activity → App interactions | Feedback ratings, online status, last activity and visible seconds by allowed section | No | Analytics |
| Location → Approximate location | Country in telemetry and rounded city coordinates for weather | No for stored country | None |
| Messages → Other in-app messages | Prompts and context submitted to the cloud companion | No, unless verified as memory-only processing | Personalization |
| Device or other IDs | Push subscription endpoint or token for reminders | No | None |

Optional E2EE vault sync uses AES-256-GCM on device. The separate developer heartbeat links a hashed ID and short ID to display name, country, platform, app version, language and activity. Verify that local-only mode blocks it and that chat, memories, cycle, faith and financial content never appear in it.

Do not declare local-only cycle records, spending receipts or Faith Reader history as transmitted. If cloud transcription, image analysis or document upload is enabled, also select **Audio files → Voice or sound recordings**, **Photos and videos → Photos** or **Files and docs** for the applicable transfers. Use optional collection for app functionality. Confirm retention per route before selecting ephemeral processing. Excluding raw files from sync does not rule out a separate AI upload.

### Deletion text

> BloomDay works locally by default. Choose Erase this device to wipe local data and backups. If you enabled sync, choose Delete everywhere while you still have access to the linked device. Keep the deletion receipt and check its status. An offline request remains pending until it reaches the server. Contact khaledwalid164@gmail.com for help. Never email your Sync ID or private records.

## Target audience and content

> BloomDay is for teens and adults aged 13 and older. It is not directed to children under 13. Cloud AI is optional. The server blocks Gemini for minors and unknown audiences, including mixed deployments without explicit eligibility. Only eligible non-training services may process requests for users under 18. Otherwise the local companion remains available. A user opt-in cannot override these restrictions.

## Health apps

Select **Period Tracking** for the optional cycle feature. Include **Stress Management, Relaxation, Mental Acuity** if the shipped wellness tools provide those functions. Do not choose the no-health-features option.

> BloomDay offers optional local wellness, habit and menstrual cycle tracking for personal organization. Cycle tracking is off by default and records stay on the device. BloomDay is not a medical device. It does not diagnose, treat, cure or prevent any condition. Do not use it for contraception or medical decisions. Consult a qualified healthcare professional for medical advice.

## AI-generated content

> The optional cloud companion generates planning and study suggestions. Responses may be inaccurate. Users can review what will be sent, edit or delete remembered information, and report an unsafe response through in-app Feedback. Crisis-related prompts use a local safety fallback. The companion is not an emergency service. In immediate danger, contact local emergency services.

## English listing

**Title**

BloomDay — Daily Companion

**Short description**

Plan your day, track habits and organize study notes in Arabic or English.

**Full description**

Build a daily plan around your own routine. Add goals and appointments, check off habits and turn your schedule into a one-page printable plan. Keep study notes together and switch between English and Arabic whenever you like.

Start offline without an account. Choose live weather, device sync, push reminders or an eligible AI companion separately. You can edit assistant memory and report a response from inside the app. There are no ads and we never sell your data.

Optional cycle tracking stays on your device. BloomDay is not a medical device and does not diagnose or treat conditions. Consult a healthcare professional for medical advice.

Browse the optional Faith Reader manually. Automatic matching of Quran or Hadith passages to emotions remains disabled pending scholarly and clinical approval.

**What's new in 7.2.0**

Scan the QR code to open installation instructions on your phone. If Gemini is unavailable, eligible read-aloud requests can switch to Groq.

## النص العربي للمتجر

**العنوان**

بلوم داي — رفيقك اليومي

**الوصف المختصر**

نظّم يومك وتابع عاداتك واجمع ملاحظات الدراسة بالعربية أو الإنجليزية.

**الوصف الكامل**

ابدأ يومك بخطة تناسبك. أضف أهدافك ومواعيدك، وتابع عاداتك، واطبع جدولك في صفحة واحدة. اجمع ملاحظات الدراسة في مكان واحد وبدّل بين العربية والإنجليزية وقتما تشاء.

تعمل الأدوات الأساسية دون حساب أو اتصال بالإنترنت. يمكنك تفعيل الطقس المباشر والمزامنة والإشعارات ومساعد الذكاء الاصطناعي كلًّا على حدة حسب الأهلية. يمكنك تعديل ذاكرة المساعد والإبلاغ عن رد من داخل التطبيق. لا نعرض إعلانات ولا نبيع بياناتك.

تتبّع الدورة الشهرية اختياري وتبقى سجلاته على الجهاز. بلوم داي ليس جهازًا طبيًا ولا يشخّص الأمراض أو يعالجها. استشر مختصًا للرعاية الطبية.

يمكنك تصفّح القرآن والحديث يدويًا. تظل المطابقة التلقائية للآيات والأحاديث مع المشاعر معطّلة إلى حين موافقة المختصين الشرعيين والسريريين.

**الجديد في الإصدار 7.2.0**

امسحي رمز QR لفتح تعليمات التثبيت على هاتفك. عند تعذّر القراءة الصوتية عبر Gemini، يمكن تحويل الطلبات المؤهلة إلى Groq.

---

Release engineering covers Android, iOS, Windows and Web/PWA. Check the Blueprint tools in both languages. Target less than 1 MiB for the compressed initial screen without optional downloads. OTA size and SHA-256 are build-generated. Verify them against the distributed ZIP.

Reviewer reference · R03 = `approval_required_hold`. See Google's [Data Safety guidance](https://support.google.com/googleplay/android-developer/answer/10787469?hl=en) and [Health apps declaration](https://support.google.com/googleplay/android-developer/answer/14738291?hl=en).
