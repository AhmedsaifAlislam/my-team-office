'use client';

import { useEffect, useState } from 'react';

export function StatusBar() {
  const [time, setTime] = useState<Date | null>(null);

  useEffect(() => {
    setTime(new Date());
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const formattedTime = time
    ? time.toLocaleTimeString('ar-SA', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
    : '--:--:--';

  return (
    <footer className="h-8 min-h-8 shrink-0 border-t border-border-primary bg-bg-secondary px-2 sm:px-4 flex items-center justify-between gap-2 z-40 overflow-hidden">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4 text-[9px] sm:text-[10px] uppercase tracking-wider font-medium whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          <span className="text-fg-secondary">خوادم AI: مستقرة</span>
        </div>
        <div className="hidden md:block h-3 w-px bg-border-primary" />
        <div className="hidden md:flex items-center gap-1.5">
          <span className="text-fg-tertiary">الموظفون النشطون:</span>
          <span className="text-brand-primary">4</span>
        </div>
      </div>

      <div className="hidden sm:flex min-w-0 items-center gap-2 sm:gap-4 text-[9px] sm:text-[10px] font-medium text-fg-tertiary whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span>قاعدة البيانات:</span>
          <span className="text-fg-secondary">SQLite v3.x</span>
        </div>
        <div className="h-3 w-px bg-border-primary" />
        <div className="flex items-center gap-1.5 tabular-nums">
          <span className="text-fg-secondary">{formattedTime}</span>
          <span>(توقيت القاهرة)</span>
        </div>
      </div>
    </footer>
  );
}
