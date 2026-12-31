# Changelog

## 0.0.3 - 2026-12-31

- رفع گیر کردن نسخهٔ اندروید روی صفحهٔ شروع
- نمایش پیام خطا و دکمهٔ تلاش دوباره اگر برنامه اجرا نشود
- رفع استایل‌های ویرایشگر که در برنامهٔ نصبی مسدود می‌شدند
- رفع پس‌زمینهٔ شفاف نوار کناری در WebView قدیمی و جای راهنمای خوشامد روی گوشی

## 0.0.2 - 2026-12-31

- رفع خطای مهم: روی گوشی و پنجره‌های باریک، محتوای صفحه دیده نمی‌شد

## 0.0.1 - 2026-12-31

- اولین انتشار رسمی دفتر برای ویندوز و اندروید
- صفحه‌های تو در تو و ویرایشگر بلوکی با پشتیبانی کامل فارسی و راست‌به‌چپ
- دیتابیس با نمای جدول، برد و لیست
- پیوست تصویر و فایل تا ۲۵ مگابایت
- همگام‌سازی با ریپوی خصوصی گیت‌هاب
- نسخهٔ قابل‌حمل ویندوز بدون نیاز به نصب
- رابط سازگار با گوشی در اندروید
- به‌روزرسانی از داخل برنامه
- تاریخچهٔ نسخه‌ها، پشتیبان خودکار و درون‌ریزی و برون‌بری

## Development before the first official release

- In-app update (Windows portable and Android): version in Settings › About, daily and manual check, release
  notes, download with SHA-256 verification and one-button install (docs/UPDATES.md).
- Android app (Tauri v2 Mobile, same codebase; docs/ANDROID.md): save, open and share attachments, back
  button, immediate save and sync when leaving the app.
- Phone and tablet layout: swipe drawer, editor toolbar above the keyboard, bottom-sheet menus, full-screen
  dialogs, 44px touch targets, long-press drag that does not fight scrolling, pinch zoom in the graph.
- GitHub sync: notes, databases, attachments and history in your own private repository, automatic, with
  conflict copies (docs/SYNC.md).
- Attach any file (button, slash menu, drag and drop, paste); attachment cards with save, remove and safe preview.
- Images: full-screen view, download, camera button on touch devices.
- Fixed: `src/app/` was missing from the repository (ignored by `.gitignore`); the app shell was rebuilt.

## Phase 6B
- Editor blocks: columns, table of contents, math (KaTeX), Mermaid diagrams, manual bookmarks, date mentions.
- Tabs, split view, per-tab history, recent-pages switcher, mention hover preview.
- Version history with block diff and safe restore (Dexie v6 `snapshots`).
- Reminders, notification centre, My Day, Quick Capture; typewriter/dim/word-goal writing modes.

## 1.0.0 - phase 5 (release candidate)
### Added
- Command palette (Ctrl/Cmd+K): actions, templates, recents, full-text results with highlighted snippets; Persian-aware search (yeh/kaf, harakat, ZWNJ, tatweel, digits) over titles, body text and database row properties, indexed in a Web Worker and persisted.
- Export: whole workspace `.daftar.json` (zod-validated, versioned), Markdown (+assets) zip, database CSV. Import: `.daftar.json`, Markdown files/folders, CSV (column-type preview), Notion export zip with a conversion report; transactional, merge/duplicate choice.
- Automatic daily backups (last 5) with restore UI; optional File System Access folder auto-save.
- Templates: Meeting notes, Weekly plan, Project tracker (Board), Reading list, Journal (fa/en).
- Covers (theme-aware gradients + upload), icon search and recents, page options (full width, small text, lock, word count, copy link, duplicate, export), focus mode, print stylesheet, 4-step welcome tour, searchable shortcuts dialog.
- Error boundaries per feature with local diagnostics export; safe mode for unreadable/corrupt data with raw export.
- CSP, DOMPurify on paste/import, URL allow-list for imported content; CI workflow, bundle budget and perf seed scripts.
### Fixed
- `generateNKeysBetween` produced linearly growing keys and overflowed the stack for large imports.
