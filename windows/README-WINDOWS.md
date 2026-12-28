# BloomDay for Windows | بلوم داي لويندوز

فكّي ضغط ملف ZIP بالكامل، ثم انقري مرتين على `Install-BloomDay.bat` لإنشاء اختصارات سطح المكتب وقائمة ابدأ. لا تحتاجين إلى صلاحيات المسؤول أو كتابة أوامر.

للإزالة، انقري مرتين على `Uninstall-BloomDay.bat` من المجلد الذي فككتِ ضغطه. تُحفظ بياناتكِ تلقائيًا.

Extract the entire ZIP, then double-click `Install-BloomDay.bat` to create Desktop and Start menu shortcuts. No admin rights or commands needed.

To uninstall, double-click `Uninstall-BloomDay.bat` in the extracted folder. It keeps your data by default.

## Optional offline mode | التشغيل المحلي الاختياري

Add `-OfflineLocal` to the installer or run `.\BloomDay.cmd -OfflineLocal` with Node.js 24+ on PATH. This starts a background server at `http://127.0.0.1:8787`. If unavailable, the launcher opens the hosted site. Local and hosted data are separate. Sign out of Windows to stop the server before removing local data.

للتشغيل المحلي أضف `-OfflineLocal` لأمر التثبيت أو التشغيل مع توفر Node.js 24 أو أحدث في PATH. إذا تعذّر تشغيل الخادم المحلي، يفتح التطبيق الموقع المتصل. بيانات النسختين منفصلة. سجّل الخروج من ويندوز لإيقاف الخادم قبل حذف البيانات المحلية.
