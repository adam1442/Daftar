# نسخهٔ اندروید

همان کدبیس وب/دسکتاپ با Tauri v2 Mobile. پوشهٔ `src-tauri/gen/android` در ریپو نیست و در CI ساخته می‌شود.

## دستورهای لازم پس از `tauri android init` (مرحلهٔ ۵)

```bash
npm ci
npx tauri android init
APP=src-tauri/gen/android/app
PKG=$APP/src/main/java/app/daftar/workspace
cp src-tauri/android/SharePlugin.kt src-tauri/android/MainActivity.kt "$PKG/"
cp src-tauri/android/proguard-daftar.pro "$APP/"
npx tauri icon branding/<source>.png   # فقط اگر آیکن‌های mipmap ساخته نشدند
npx tauri android build --apk          # universal
```

`identifier` برابر `app.daftar.workspace` است. اگر عوض شود، `package` فایل‌های Kotlin، قواعد ProGuard و رشتهٔ داخل
`src-tauri/src/share.rs` هم باید عوض شوند.

## تنظیمات پروژهٔ اندروید (بررسی/اعمال پس از init)

| مورد | مقدار |
| --- | --- |
| `android:windowSoftInputMode` روی `MainActivity` در `AndroidManifest.xml` | `adjustResize` (اضافه شود) |
| `android:configChanges` | مقدار قالب Tauri حفظ شود (چرخش نباید Activity را از نو بسازد) |
| مجوزها | `android.permission.INTERNET` (و `REQUEST_INSTALL_PACKAGES` که خودکار از پلاگین آپدیت merge می‌شود؛ `docs/UPDATES.md`). **`CAMERA` و مجوز storage اضافه نشود** (دوربین از intent سیستم و ذخیره از SAF است؛ اعلام CAMERA بدون اعطا، دوربین را خراب می‌کند) |
| `FileProvider` | قالب Tauri باید provider با authority برابر `${applicationId}.fileprovider` و `res/xml/file_paths.xml` شامل `<cache-path name="..." path="." />` داشته باشد؛ اگر نبود اضافه شود |
| `android:allowBackup` | `false` (توکن همگام‌سازی در IndexedDB است و نباید به پشتیبان ابری برود) |
| `usesCleartextTraffic` | `false` در release |
| رنگ پس‌زمینهٔ پنجره (`themes.xml`) | هم‌رنگ سطح برنامه، روشن و تیره (نوار وضعیت روی همین رنگ است؛ آیکن‌ها خوانا باشند) |
| `minSdk` | ۲۴ (در `tauri.conf.json`) |
| امضا | کلید امضای ثابت (secret در CI) تا آپدیت روی نسخهٔ قبلی نصب شود |

## رفتارهای ویژهٔ اندروید
- ذخیره: انتخابگر «ذخیره در» سیستم (`plugin-dialog` + `plugin-fs`)؛ شامل export ها.
- باز کردن/اشتراک: کپی در `cache/shared/` و `SharePlugin.kt` (پلاگین رسمی Tauri برای این کار وجود ندارد).
- دکمهٔ بازگشت: بستن دیالوگ/منو → سایدبار → صفحهٔ قبل → خروج (پس از ذخیره).
- چاپ/PDF و اعلان سیستمی در WebView اندروید نیست؛ چاپ پنهان است.
- کشیدن نوارهای تقویم/خط‌زمان فقط با ماوس است؛ روی لمس، ضربه ردیف را باز می‌کند تا تاریخ ویرایش شود.

## چک‌لیست دستی روی دستگاه
1. نوار وضعیت/ناوبری روی محتوا نیفتد؛ کیبورد مکان‌نما و نوار ابزار را نپوشاند (فارسی و انگلیسی).
2. سوایپ سایدبار در RTL و LTR؛ دکمه و ژست بازگشت.
3. منوی `/`، رنگ‌ها و منوی بلوک به‌صورت bottom sheet؛ کیبورد هنگام انتخاب رفتار درستی داشته باشد.
4. ذخیره، باز کردن و اشتراک پیوست (PDF، تصویر، فایل با نام فارسی)؛ export.
5. انتخاب فایل، گالری و دوربین.
6. تایپ و فوراً رفتن به پس‌زمینه و کشتن برنامه؛ متن بماند و همگام شود.
7. drag با نگه‌داشتن در درخت صفحه‌ها، برد، لیست و جدول؛ اسکرول معمولی خراب نشود.
8. باز شدن لینک‌های وب در مرورگر.
