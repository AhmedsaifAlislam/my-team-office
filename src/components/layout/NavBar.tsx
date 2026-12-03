'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { APP_ROUTES, getRouteInfo } from '@/lib/navigation';

export function NavBar() {
  const pathname = usePathname();

  const routeInfo = getRouteInfo(pathname);

  return (
    <nav className="w-full h-8 min-h-8 border-b border-border-primary bg-bg-secondary/50 px-2 sm:px-4 flex items-center gap-2 text-xs">
      <div className="hidden lg:flex items-center gap-1.5 font-medium text-fg-tertiary min-w-0">
        <span className="uppercase tracking-wider flex-shrink-0">الموقع الحالي:</span>
        <span className="flex items-center gap-1 text-fg-secondary bg-bg-tertiary px-2 py-0.5 rounded flex-shrink-0">
          {routeInfo.icon} {routeInfo.label}
        </span>
      </div>
      <div className="flex lg:hidden w-full min-w-0 items-center gap-1 overflow-x-auto whitespace-nowrap">
        {APP_ROUTES.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 rounded px-2 py-1 transition-colors ${isActive ? 'bg-bg-accent text-brand-primary' : 'text-fg-secondary hover:bg-bg-tertiary'}`}
            >
              <span className="ml-1">{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
