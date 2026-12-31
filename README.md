# دفتر (Daftar)

یادداشت‌برداری local-first به سبک Notion، فارسی و انگلیسی، برای ویندوز، اندروید و وب. صفحه‌های تو در تو، ویرایشگر بلوکی، دیتابیس (جدول، برد، لیست)، پیوست فایل و تصویر، جستجو، و همگام‌سازی اختیاری با ریپوی خصوصی گیت‌هاب. سرور واسطی وجود ندارد و داده‌ها روی دستگاه خودتان می‌مانند.

## دانلود و نصب

آخرین نسخه: **<https://github.com/adam1442/Daftar/releases/latest>**

برای بررسی سالم بودن دانلود، SHA-256 فایل را با `SHA256SUMS.txt` همان Release مقایسه کنید.

### ویندوز ۱۰ و ۱۱ (۶۴ بیتی)

1. فایل `Daftar-X.Y.Z-win-x64-portable.zip` را دانلود و در پوشه‌ای که اجازهٔ نوشتن دارید باز کنید (نه `Program Files`).
2. `Daftar.exe` را اجرا کنید؛ نصب لازم نیست.
3. اگر SmartScreen هشدار داد: «More info» و سپس «Run anyway» (برنامه امضای تجاری ندارد).
4. اگر پنجره باز نشد، `Install-WebView2-Runtime.exe` داخل همان پوشه را اجرا کنید.

داده‌ها در پوشهٔ `data` کنار برنامه‌اند (به‌خاطر `portable.flag`). برای انتقال یا پشتیبان‌گیری، کل پوشه را کپی کنید.

در PowerShell: `Get-FileHash .\Daftar-X.Y.Z-win-x64-portable.zip`

### اندروید ۷ به بالا

1. فایل `Daftar-X.Y.Z-android-universal.apk` را روی گوشی دانلود و باز کنید.
2. اجازهٔ «نصب از این منبع» را بدهید و «نصب» را بزنید. ممکن است Play Protect دربارهٔ برنامهٔ ناشناس هشدار دهد.
3. برنامه را حذف نکنید تا آپدیت کنید: نسخهٔ جدید روی قبلی نصب می‌شود. **حذف برنامه داده‌های آن را هم پاک می‌کند** (پیش از آن همگام‌سازی یا export کنید).

### به‌روزرسانی

«تنظیمات ← درباره ← بررسی به‌روزرسانی». برنامه روزی یک بار خودش هم بررسی می‌کند. جزئیات: [docs/UPDATES.md](docs/UPDATES.md).

## تنظیم همگام‌سازی

ریپوی یادداشت‌ها **جدا** از این ریپوی کد است و باید خصوصی باشد.

1. در گیت‌هاب یک ریپوی **Private** بسازید (می‌تواند کاملاً خالی باشد).
2. از Settings ‹ Developer settings ‹ Personal access tokens ‹ **Fine-grained tokens** یک توکن بسازید: «Only select repositories» فقط همان ریپو، و در Repository permissions فقط **Contents: Read and write**.
3. در برنامه: «تنظیمات ← همگام‌سازی گیت‌هاب»، `owner/name` و توکن را وارد کنید، «تست اتصال» و سپس «اتصال».
4. روی دستگاه دوم همین کار را تکرار کنید (بهتر است هر دستگاه توکن خودش را داشته باشد).

توکن فقط روی همان دستگاه ذخیره می‌شود. محدودیت‌ها و رفتار تعارض: [docs/SYNC.md](docs/SYNC.md).

## انتشار نسخهٔ جدید (برای نگه‌دارنده)

1. تغییرات را به `master` پوش کنید.
2. در گیت‌هاب: **Actions ← انتشار ← Run workflow**.
3. `version`: شمارهٔ تازه به شکل `X.Y.Z` (بزرگ‌تر از قبلی؛ minor و patch حداکثر ۹۹۹).
4. `changelog`: تغییرات در یک خط، جدا شده با `|`. مثال: `رفع خطای ذخیره | دکمهٔ جدید خروجی`
5. برای آزمایش بدون انتشار، `dry_run` را تیک بزنید (فایل‌ها در Artifacts همان اجرا می‌مانند).

workflow نسخه را در همهٔ فایل‌ها و `CHANGELOG.md` می‌نویسد، تست‌ها را اجرا می‌کند، ویندوز و اندروید را می‌سازد و فقط اگر هر دو موفق باشند کامیت، تگ `vX.Y.Z` و Release را می‌سازد. بعد از آن `git pull` کنید.

APK با کلید ثابتی امضا می‌شود که در secretهای `ANDROID_KEYSTORE_BASE64`، `ANDROID_KEYSTORE_PASSWORD` و `ANDROID_KEY_ALIAS` است. **از کلید پشتیبان امن داشته باشید و آن را عوض نکنید**، وگرنه آپدیت روی نسخهٔ نصب‌شده نصب نمی‌شود.

چک‌لیست تست دستی: [docs/TEST_CHECKLIST.md](docs/TEST_CHECKLIST.md).

## توسعه

`npm ci` ، `npm run dev` ، `npm run ci` ، `npm run tauri:dev` ، `npm run build` (خروجی تک‌فایلی `dist/index.html`). اندروید: [docs/ANDROID.md](docs/ANDROID.md)، دسکتاپ: [docs/DESKTOP.md](docs/DESKTOP.md).

## Shortcuts / میانبرها

| Action                           | Keys                  |
| -------------------------------- | --------------------- |
| Command palette / search         | Ctrl/Cmd+K            |
| Toggle sidebar                   | Ctrl/Cmd+\            |
| Shortcuts (searchable)           | Ctrl/Cmd+/ or ?       |
| Focus mode                       | Ctrl/Cmd+Shift+F      |
| Editor formatting, blocks, menus | see the in-app dialog |

## Architecture overview

`core/` (pure TS: model, repos, algorithms: search, io, templates, query, board) <- `store/` (Zustand + immer, optimistic writes) <- `features/` + `ui/` (React, Radix, CSS Modules) <- `app/`. See `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DESIGN.md`, `docs/SECURITY.md`, `docs/PERFORMANCE.md`, `docs/adr/`.

## How to extend

**Add a block**: create `features/editor/extensions/<name>.tsx` (TipTap node + NodeView), register it in `extensions/index.ts`, add a slash entry in `slash/catalog.ts`, teach `core/search/extract.ts` (searchable attrs) and `core/io/mdExport.ts` (`block()` switch) about it, add i18n keys in both catalogues.
**Add a property type**: add it to `PROP_TYPES` in `core/model/database.ts`, handle it in `core/query/{values,filter,sort,calc}.ts`, `core/database/coerce.ts`, `core/search/extract.ts#valueText`, `core/io/mdExport.ts#cellText`, `features/database/CellDisplay.tsx` + `editors/`, and `core/io/csv.ts` if it should be inferable.
**Add a view type**: extend `ViewType`, add a `new<Type>View` factory in `core/database/defaults.ts`, create `features/database/<type>/`, lazy-load it from `DatabaseView.tsx`, add it to the "+" menu and to `isDatabaseMeta` in `core/io/bundle.ts` (view type allow-list).
**Add a template**: add an id to `TEMPLATE_IDS`, a builder case and its keys in `core/templates/templates.ts`, and the `tpl.<id>.*` strings in `i18n/en.p5.ts` + `fa.p5.ts` (a unit test checks both catalogues).

License: MIT.
