# BloomDay for Windows | بلوم داي لويندوز

Extract the entire ZIP. Double-click `BloomDay.cmd` to open the hosted app in Edge, Brave or Chrome. For per-user Desktop and Start Menu shortcuts, run the installer from PowerShell in the extracted folder. No administrator rights are required.

فكّ ضغط الملف بالكامل ثم افتح `BloomDay.cmd` لتشغيل النسخة المتصلة بالإنترنت. لإنشاء اختصارين على سطح المكتب وفي قائمة ابدأ، شغّل أمر التثبيت من داخل المجلد في PowerShell دون صلاحيات المسؤول.

```powershell
.\Install-BloomDay-Windows.ps1
.\Uninstall-BloomDay-Windows.ps1
```

The default folder is `%LOCALAPPDATA%\BloomDay`. Pass the same `-InstallDir "D:\Apps\BloomDay"` to both commands for a custom location. Uninstall keeps local data unless you add `-PurgeData`. Browser storage is separate.

المجلد الافتراضي هو `%LOCALAPPDATA%\BloomDay`. لتغيير المسار استخدم `-InstallDir` مع الأمرين. تحتفظ إزالة التثبيت بالبيانات المحلية ما لم تضف `-PurgeData`. بيانات المتصفح منفصلة.

Add `-OfflineLocal` to the installer or run `.\BloomDay.cmd -OfflineLocal` with Node.js 24+ on PATH. This starts a background server at `http://127.0.0.1:8787`. If unavailable, the launcher opens the hosted site. Local and hosted data are separate. Sign out of Windows to stop the server before removing local data.

للتشغيل المحلي أضف `-OfflineLocal` لأمر التثبيت أو التشغيل مع توفر Node.js 24 أو أحدث في PATH. إذا تعذّر تشغيل الخادم المحلي، يفتح التطبيق الموقع المتصل. بيانات النسختين منفصلة. سجّل الخروج من ويندوز لإيقاف الخادم قبل حذف البيانات المحلية.
