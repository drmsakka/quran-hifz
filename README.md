# حفظ القرآن — المرحلة الأولى (المصحف + مشغّل التكرار)

## الملفات
- `index.html` — التطبيق كاملاً (واجهة + منطق)
- `data/quran.json` — نص مصحف المدينة (حفص) من بيانات مجمع الملك فهد UthmanicHafs v3.0
- `fonts/hafs.ttf` — خط KFGQPC HAFS Uthmanic Script v3.0
- `data/mushaf.json` + `fonts/qcf/` — صفحات مصحف المدينة سطراً بسطر (١٥ سطراً): خطوط صفحات مجمع الملك فهد QCF V1 وسطورها من قاعدة بيانات quran.com (github.com/quran/quran.com-images). يُعاد بناؤها بـ `python3 tools/build_mushaf.py <مسار quran.com-images>`
- `sw.js` + `manifest.webmanifest` + `icons/` — التثبيت والعمل دون إنترنت

## التشغيل على الجوال
يحتاج التطبيق رابط HTTPS ليُثبَّت ويعمل دون إنترنت. أسهل طريقة: GitHub Pages
1. أنشئ مستودعاً جديداً (مثلاً `quran-hifz`) وارفع محتويات هذا المجلد إلى جذره.
2. Settings ← Pages ← Source: `main` / root ← Save.
3. افتح الرابط في Chrome على الأندرويد ← القائمة ⋮ ← «تثبيت التطبيق» (أو من الإعدادات داخل التطبيق).

بديل: Netlify Drop (اسحب المجلد إلى app.netlify.com/drop من الحاسوب).

## التحديث
عند تعديل أي ملف، غيّر `VERSION` في `sw.js` ليصل التحديث للأجهزة المثبَّت عليها التطبيق.
