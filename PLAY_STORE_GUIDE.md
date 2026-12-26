# دليل نشر BloomDay v5.0 على Google Play وباقي المتاجر

كل الجزء التقني **جاهز ومبني تلقائيًا بالكامل** (`targetSdkVersion = 36`, `compileSdkVersion = 36`, `AGP 8.9.1`, Gradle `8.11.1`, أيقونات BloomDay بجميع المقاسات، Splash Screens، صلاحيات الميكروفون والإشعارات، Offline-First Bundle، رابط سياسة الخصوصية داخل التطبيق، وملف `.aab` و`.apk` مبنيان عبر GitHub Actions).

---

## 1. التنزيل والتثبيت الفوري مجانًا ($0 — متاح الآن!)
- **ملف Android APK جاهز للتثبيت المباشر على أي هاتف:**  
  https://github.com/khaledwalid164-dev/bloomday/releases/tag/v5.0.0
  1. افتحي/افتح الرابط من الهاتف → حمّل **`BloomDay-v5.0.0-installable.apk`**.
  2. وافق على «التثبيت من مصادر غير معروفة» وافتح التطبيق مباشرةً.
- **PWA بدون متجر (Android & iOS):**  
  https://bloomday-api.khaledwalid164.workers.dev ← «إضافة إلى الشاشة الرئيسية».
- **تطبيق سطح المكتب (Windows):**  
  شغّل `Start-BloomDay-App.ps1`.
- **متاجر Android مجانية (رسوم مطوّر $0):**  
  **Samsung Galaxy Store** و**Amazon Appstore** تقبلان رفع APK/AAB مباشرةً بدون رسوم تسجيل.

---

## 2. نشر BloomDay على Google Play Console (الخطوات الـ 3 الوحيدة المتبقية)

### الخطوة 1: إنشاء حساب Google Play Developer
- ادخل إلى https://play.google.com/console/ (رسوم **مرة واحدة $25** فقط — يطلب Google التحقق من الهوية).

### الخطوة 2: إنشاء مفتاح التوقيع الخاص بك (Keystore) مرة واحدة وتفعيل التوقيع التلقائي
> **لا تشارك ملف `.keystore` أو كلمات المرور أبدًا في Git أو الشات.**

نفّذ محليًا (بعد تثبيت JDK) أو من أي جهاز موثوق:
```bash
keytool -genkey -v -keystore bloomday-upload.keystore -alias bloomday-key -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 bloomday-upload.keystore > bloomday-upload.keystore.b64
```
ثم أضف هذه الأسرار الأربعة في **GitHub Repo → Settings → Secrets and variables → Actions**:
1. `ANDROID_KEYSTORE_BASE64` (محتوى الملف `.b64`)
2. `ANDROID_KEYSTORE_PASSWORD`
3. `ANDROID_KEY_ALIAS` (`bloomday-key`)
4. `ANDROID_KEY_PASSWORD`

بعدها شغّل Workflow **`Build BloomDay Android APK & AAB`** من تبويب **Actions → Run workflow** ليُنتج لك **`BloomDay-v5.0.0-playstore.aab` موقّعًا وجاهزًا للرفع**!

### الخطوة 3: تعبئة بيانات المتجر واختبار 14 يومًا (شرط الحسابات الشخصية الجديدة)
- **Privacy Policy URL (جاهز ويعمل حيًّا):**  
  `https://bloomday-api.khaledwalid164.workers.dev/privacy.html`
- **Store Assets (جاهزة في مجلد `store-assets/`):**
  - App Icon: `store-assets/icon-512.png` (`512×512`)
  - Feature Graphic: `store-assets/feature-graphic-1024x500.png` (`1024×500`)
- **Application ID / Version:** `app.bloomday.companion` · `versionCode 500` · `versionName 5.0.0` · `targetSdk 36`
- **Closed Testing (للحسابات الشخصية الجديدة):** ارفع `.aab` في مسار **Closed Testing** وادعُ **20 مختبرًا نشطًا لمدة 14 يومًا متواصلة** (أو استخدم حساب Organization لتجاوز هذا الشرط) ثم اضغط **Apply for Production**.

---

## 3. إجابات نموذج Data Safety (جاهزة للنسخ في Play Console)
| السؤال | الإجابة |
|---|---|
| Does your app collect or share any required user data types? | **Yes** (optional cloud sync & AI requests — **zero** sharing with advertisers, **zero** selling) |
| Account creation / Email / Password | **No** (anonymous random `Sync ID`, hashed via `SHA-256`) |
| Data encrypted in transit | **Yes** (HTTPS/TLS everywhere) |
| Can users request data deletion? | **Yes** (in-app partial/full deletion + `https://bloomday-api.khaledwalid164.workers.dev/privacy.html` + `bloomday@khaled.app`) |
| Optional health/cycle data | Collected **only** if user voluntarily turns ON optional Period Tracking; **OFF** by default; never sold or shared |
| Audio (`RECORD_AUDIO`) | Ephemeral only for voice-to-text transcription when user presses the mic button |
| Files / Photos (Study Studio) | Ephemeral multimodal AI processing only; raw binary blobs are stripped before cloud sync |

## 4. وصف المتجر الجاهز (Store Listing Copy)
- **App Name:** `BloomDay — Daily Companion`
- **Short Description (EN):** `Gentle bilingual daily goals, live weather, AI friend, Study Studio & 1-page PDF.`
- **Short Description (AR):** `رفيقتك اليومية: أهدافك، الطقس الحي، مساعد ذكي، استوديو مذاكرة وPDF في صفحة واحدة.`
- **Category:** Lifestyle / Productivity
- **Content Rating:** Everyone / PEGI 3 (no ads, no gambling, no user-to-user public chat).
