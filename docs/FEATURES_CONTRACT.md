# قرارداد مشترک مراحل

تغییر ندهید، مگر با ثبت دلیل در `docs/AGENT_PROGRESS.md`.

## پیوست‌ها
- همان جدول `assets` برای همهٔ انواع فایل استفاده می‌شود.
- نود جدید TipTap: `fileAttachment { assetId, name, size, mime }` (تصاویر همان نود `image`).
- حداکثر حجم هر فایل ۲۵ مگابایت.

## ساختار ریپوی خصوصی یادداشت‌ها
ریپویی که کاربر در تنظیمات وارد می‌کند (با ریپوی کد فرق دارد).

```
manifest.json                      { "format": "daftar-sync", "schema": 1 }
pages/<pageId>.json
databases/<pageId>.json
assets/<assetId>.bin
assets/<assetId>.json              (متادیتا)
history/<pageId>/<snapshotId>.json
```

JSON با ترتیب ثابت کلیدها، تا diff تمیز باشد. جدول‌های مشتق‌شده (`links`، `relations`، `searchIndex`) و `backups` همگام نمی‌شوند و پس از دریافت دوباره ساخته می‌شوند.

## انتشار و آپدیت
- نسخه به شکل `X.Y.Z` و تگ `vX.Y.Z`، یکسان در `package.json`، `tauri.conf.json`، `Cargo.toml` و `Cargo.lock`.
- فایل‌های هر Release:
  - `Daftar-X.Y.Z-win-x64-portable.zip`
  - `Daftar-X.Y.Z-android-universal.apk`
  - `SHA256SUMS.txt`
- برنامه آخرین نسخه را از `https://api.github.com/repos/adam1442/Daftar/releases/latest` می‌خواند، بدون توکن.
