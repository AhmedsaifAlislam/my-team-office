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
    <footer className="h-[32px] border-t border-border-primary bg-bg-secondary px-4 flex items-center justify-between z-40 fixed bottom-0 left-0 right-0">
      <div className="flex items-center gap-4 text-[10px] uppercase tracking-wider font-medium">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          <span className="text-fg-secondary">خوادم AI: مستقرة</span>
        </div>
        <div className="h-3 w-px bg-border-primary" />
        <div className="flex items-center gap-1.5">
          <span className="text-fg-tertiary">الموظفون النشطون:</span>
          <span className="text-brand-primary">4</span>
        </div>
      </div>

      <div className="flex items-center gap-4 text-[10px] font-medium text-fg-tertiary">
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
