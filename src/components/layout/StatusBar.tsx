'use client';

import { useEffect, useState } from 'react';

interface StatusAgent {
  id: string;
  status: string;
}

interface HealthState {
  ok: boolean;
  database: 'ok' | 'unavailable';
}

export function StatusBar({ agents = [] }: { agents?: StatusAgent[] }) {
  const [time, setTime] = useState<Date | null>(null);
  const [health, setHealth] = useState<HealthState | null>(null);

  useEffect(() => {
    const tick = () => setTime(new Date());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let active = true;
    const loadHealth = async () => {
      try {
        const response = await fetch('/api/health', { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));
        if (active) setHealth({ ok: response.ok && data.ok === true, database: data.database === 'ok' ? 'ok' : 'unavailable' });
      } catch {
        if (active) setHealth({ ok: false, database: 'unavailable' });
      }
    };
    void loadHealth();
    const timer = window.setInterval(() => void loadHealth(), 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const formattedTime = time
    ? time.toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
        timeZone: 'Africa/Cairo',
      })
    : '--:--:--';
  const activeAgents = agents.filter((agent) => !['offline', 'inactive'].includes(agent.status.toLowerCase())).length;

  return (
    <footer className="h-8 min-h-8 shrink-0 border-t border-border-primary bg-bg-secondary px-2 sm:px-4 flex items-center justify-between gap-2 z-40 overflow-hidden">
      <div className="flex min-w-0 items-center gap-2 sm:gap-4 text-[9px] sm:text-[10px] font-medium whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${health?.ok ? 'bg-success' : health ? 'bg-error' : 'bg-fg-tertiary'}`} />
          <span className="text-fg-secondary">{health?.ok ? 'الخدمة متصلة' : health ? 'تعذر الاتصال' : 'جارٍ الفحص'}</span>
        </div>
        <div className="hidden md:block h-3 w-px bg-border-primary" />
        <div className="hidden md:flex items-center gap-1.5">
          <span className="text-fg-tertiary">الموظفون النشطون:</span>
          <span className="text-brand-primary tabular-nums">{activeAgents}</span>
        </div>
      </div>

      <div className="hidden sm:flex min-w-0 items-center gap-2 sm:gap-4 text-[9px] sm:text-[10px] font-medium text-fg-tertiary whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <span>قاعدة البيانات:</span>
          <span className={health?.database === 'ok' ? 'text-success' : health ? 'text-error' : 'text-fg-secondary'}>
            {health?.database === 'ok' ? 'متصلة' : health ? 'غير متاحة' : 'جارٍ الفحص'}
          </span>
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
