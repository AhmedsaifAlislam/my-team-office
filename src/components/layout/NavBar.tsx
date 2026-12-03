'use client';

import { usePathname } from 'next/navigation';
import { getRouteInfo } from '@/lib/navigation';

export function NavBar() {
  const pathname = usePathname();

  const routeInfo = getRouteInfo(pathname);

  return (
    <nav className="w-full h-[32px] border-b border-border-primary bg-bg-secondary/50 px-4 flex items-center gap-2 text-xs">
      <div className="flex items-center gap-1.5 font-medium text-fg-tertiary min-w-0">
        <span className="uppercase tracking-wider flex-shrink-0">الموقع الحالي:</span>
        <span className="flex items-center gap-1 text-fg-secondary bg-bg-tertiary px-2 py-0.5 rounded flex-shrink-0">
          {routeInfo.icon} {routeInfo.label}
        </span>
      </div>
    </nav>
  );
}
