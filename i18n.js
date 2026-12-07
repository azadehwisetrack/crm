// Shown in the profile page: lets you check that the newest files are really the ones running.
export const BUILD = '2026-12-06 · d';

export const t = {
  appName: 'CRM نوآوران شریف',
  login: 'ورود', email: 'ایمیل', password: 'رمز عبور', logout: 'خروج',
  loginFailed: 'ایمیل یا رمز عبور درست نیست.',
  noProfile: 'این حساب فعال نیست یا هنوز دسترسی برایش تعریف نشده است. با مدیر تماس بگیرید.',
  noAccess: 'دسترسی این حساب به بخش‌های برنامه هنوز تعریف نشده است. با مدیر تماس بگیرید.',
  notFound: 'صفحه پیدا نشد.',
  networkError: 'ارتباط با سرور برقرار نشد. اینترنت یا فیلترشکن را بررسی کنید.',
  forbidden: 'دسترسی به این بخش مجاز نیست.',
  duplicate: 'این مقدار قبلاً ثبت شده است.',
  invalidValue: 'مقدار واردشده مجاز نیست.',
  unexpected: 'خطای غیرمنتظره رخ داد.',
};

export const NAV = [['/dashboard', 'داشبورد', 'dashboard'], ['/accounts', 'اکانت‌ها', 'building'], ['/persons', 'اشخاص', 'users'], ['/tasks', 'کارها', 'tasks'], ['/plan', 'برنامهٔ روز', 'calendar'], ['/settings', 'تنظیمات', 'gear', true]]; // [path, label, icon, adminOnly]

// Sales status of a product on an account (stored in opportunities.stage).
export const STAGE_LABELS = { New: 'بالقوه', 'In progress': 'در جریان', Won: 'پیروزی', Lost: 'شکست', Pending: 'در انتظار' };
export const STAGE_CHOICES = ['New', 'In progress', 'Won', 'Lost'];

// Menus an admin can switch on/off per user (settings and profile are separate: settings = admin only, profile = everyone).
export const MENUS = [['dashboard', 'داشبورد'], ['accounts', 'اکانت‌ها'], ['persons', 'اشخاص'], ['tasks', 'کارها'], ['plan', 'برنامهٔ روز']];
export const menuOfPath = (p) => (p.startsWith('/dashboard') ? 'dashboard' : p.startsWith('/account') ? 'accounts' : p.startsWith('/persons') ? 'persons' : p.startsWith('/tasks') ? 'tasks' : p.startsWith('/plan') ? 'plan' : null);
