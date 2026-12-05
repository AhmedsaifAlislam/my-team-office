export const APP_ROUTES = [
  { label: 'خارطة المكتب', href: '/', icon: '🏠' },
  { label: 'المحادثات', href: '/chat', icon: '💬' },
  { label: 'صندوق الوارد', href: '/inbox', icon: '📥' },
  { label: 'الطلبات', href: '/orders', icon: '🧾' },
  { label: 'المهام', href: '/tasks', icon: '📌' },
  { label: 'الذاكرة والمعرفة', href: '/memory', icon: '🧠' },
  { label: 'تفويضات الصلاحيات', href: '/capabilities', icon: '🛡️' },
  { label: 'غرفة الاجتماعات', href: '/boardroom', icon: '🤝' },
  { label: 'الموظفون', href: '/agents', icon: '👥' },
  { label: 'المكتب', href: '/office', icon: '🏢' },
  { label: 'الإدارة', href: '/manager', icon: '🧭' },
  { label: 'الأداء والتقارير', href: '/analytics', icon: '📊' },
];

export function getRouteInfo(pathname: string) {
  if (pathname.startsWith('/agent/')) return { label: 'مساحة عمل الموظف', icon: '💼' };
  const route = [...APP_ROUTES].sort((a, b) => b.href.length - a.href.length)
    .find((item) => item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(item.href + '/'));
  return route ? { label: route.label, icon: route.icon } : { label: 'غير معروف', icon: '❓' };
}
