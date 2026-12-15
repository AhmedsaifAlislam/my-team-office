'use client';

import { usePathname } from 'next/navigation';
import { getRouteInfo } from '@/lib/navigation';

export function NavBar() {
  const pathname = usePathname();
  const routeInfo = getRouteInfo(pathname);

  // Navigation links live only in Sidebar. This bar is a route-context strip,
  // so it must not render a second copy of APP_ROUTES at tablet/mobile widths.
  return (
    <nav
      aria-label="الموقع الحالي"
      className="w-full h-8 min-h-8 border-b border-border-primary bg-bg-secondary/50 px-2 sm:px-4 flex items-center gap-2 text-xs"
    >
      <div className="flex items-center gap-1.5 font-medium text-fg-tertiary min-w-0">
        <span className="uppercase flex-shrink-0">الموقع الحالي:</span>
        <span className="flex items-center gap-1 text-fg-secondary bg-bg-tertiary px-2 py-0.5 rounded min-w-0 truncate">
          {routeInfo.icon} {routeInfo.label}
        </span>
      </div>
    </nav>
  );
}
