import type { enUpdate } from './en.update';

export const faUpdate: Record<keyof typeof enUpdate, string> = {
  'update.version': 'نسخهٔ {value}',
  'update.check': 'بررسی به‌روزرسانی',
  'update.checking': 'در حال بررسی…',
  'update.current': 'آخرین نسخه را دارید.',
  'update.available': 'نسخهٔ {value} منتشر شده است.',
  'update.notes': 'تغییرات نسخهٔ جدید',
  'update.noNotes': 'توضیحی برای این نسخه نوشته نشده است.',
  'update.install': 'به‌روزرسانی',
  'update.install.hint':
    'ابتدا تغییرات شما ذخیره می‌شود. در ویندوز برنامه دوباره اجرا می‌شود و در اندروید سیستم از شما تأیید می‌گیرد.',
  'update.browser': 'دریافت با مرورگر',
  'update.missing':
    'فایل مخصوص این دستگاه هنوز در این نسخه قرار نگرفته است. بعداً دوباره بررسی کنید.',
  'update.downloading': 'در حال دریافت…',
  'update.downloadingValue': 'در حال دریافت… {value}',
  'update.installing': 'در حال نصب…',
  'update.ready': 'به‌روزرسانی دریافت و بررسی شد.',
  'update.installNow': 'نصب',
  'update.permission':
    'در صفحه‌ای که باز شد اجازهٔ نصب برنامه را به دفتر بدهید، سپس برگردید و «نصب» را بزنید.',
  'update.toast': 'نسخهٔ جدید دفتر منتشر شده است: {value}',
  'update.toast.view': 'مشاهده',
  'update.error.offline': 'ارتباط با گیت‌هاب برقرار نشد. اتصال اینترنت را بررسی کنید.',
  'update.error.rateLimit': 'سقف درخواست گیت‌هاب پر شده است. یک ساعت دیگر دوباره تلاش کنید.',
  'update.error.server': 'پاسخ گیت‌هاب قابل استفاده نبود. بعداً تلاش کنید.',
  'update.error.network': 'دریافت فایل ناموفق بود. اتصال را بررسی و دوباره تلاش کنید.',
  'update.error.notFound': 'فایل به‌روزرسانی در گیت‌هاب پیدا نشد.',
  'update.error.checksum': 'فایل دریافت‌شده خراب یا دستکاری شده است و نصب نشد.',
  'update.error.package': 'بستهٔ به‌روزرسانی معتبر نیست و چیزی تغییر نکرد.',
  'update.error.notPortable':
    'این نسخه قابل‌حمل (portable) نیست. نسخهٔ جدید را با مرورگر دریافت کنید.',
  'update.error.permission':
    'دفتر اجازهٔ نوشتن در پوشهٔ خود را ندارد. آن را به پوشهٔ دیگری ببرید یا دستی دریافت کنید.',
  'update.error.busy': 'یک به‌روزرسانی در حال انجام است.',
  'update.error.unsupported': 'به‌روزرسانی داخل برنامه روی این سیستم پشتیبانی نمی‌شود.',
  'update.error.apply': 'نصب ناموفق بود و نسخهٔ قبلی حفظ شد.',
  'update.error.install': 'نصب‌کنندهٔ سیستم باز نشد. فایل را با مرورگر دریافت کنید.',
  'update.error.save': 'تغییرات شما ذخیره نشد؛ به همین دلیل به‌روزرسانی آغاز نشد.',
};
