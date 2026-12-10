# MatiX TV — برنامه‌ی Google TV / Android TV

## ساخت APK با GitHub
1. در github.com یک مخزن (Repository) جدید بساز.
2. محتوای همین پوشه را آپلود کن (Add file ← Upload files).
3. **مهم:** پوشه‌ی `.github` چون با نقطه شروع می‌شود «مخفی» است و ممکن است آپلود نشود.
   اگر در مخزن مسیر `.github/workflows/build-apk.yml` را نمی‌بینی:
   Add file ← Create new file ← در کادر نام دقیقاً بنویس: `.github/workflows/build-apk.yml`
   ← محتوای فایل `ONLY-IF-GITHUB-FOLDER-MISSING/build-apk.yml` را داخلش paste کن ← Commit.
4. تب Actions ← «Build APK» ← بعد از چند دقیقه سبز شد، روی آن بزن، پایین صفحه Artifacts ← MatiX-TV-apk.
5. داخل zip فایل `app-release.apk` (یا `app-debug.apk`) است. روی فلش بریز و با Files by Google روی تلویزیون نصب کن.
