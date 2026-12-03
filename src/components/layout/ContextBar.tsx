'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

const ZONE_LABELS: Record<string, { label: string; icon: string }> = {
  '/': { label: 'خارطة المكتب', icon: '🏠' },
  '/boardroom': { label: 'قاعة الاجتماعات', icon: '🤝' },
  '/agents': { label: 'الموظفون', icon: '👥' },
  '/analytics': { label: 'الأداء والتقارير', icon: '📊' },
  '/agent': { label: 'مساحة العمل', icon: '💼' },
};

interface AgentContextInfo {
  name: string;
  energy: number;
  morale: number;
  modelId: string;
}

export function ContextBar() {
  const pathname = usePathname();
  const [agentInfo, setAgentInfo] = useState<AgentContextInfo | null>(null);
  const [clock, setClock] = useState<string | null>(null);

  useEffect(() => {
    const tick = () =>
      setClock(
        new Date().toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit', hour12: false }),
      );
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, []);

  // Find matching zone
  let currentZone = '/';
  for (const [path, info] of Object.entries(ZONE_LABELS)) {
    if (pathname === path || (path !== '/' && pathname.startsWith(path))) {
      currentZone = path;
      break;
    }
  }

  const zoneInfo = ZONE_LABELS[currentZone] || { label: 'غير معروف', icon: '❓' };

  // On an agent page (/agent/<agentId>), load that agent's live stats
  const agentId = pathname.match(/^\/agent\/([^/]+)/)?.[1] ?? null;

  useEffect(() => {
    let cancelled = false;

    if (!agentId) {
      setAgentInfo(null);
      return;
    }

    fetch('/api/agents', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const found = (data.agents ?? []).find((a: { id: string }) => a.id === agentId);
        if (found) {
          setAgentInfo({
            name: found.name,
            energy: found.energy,
            morale: found.morale,
            modelId: found.modelId,
          });
        } else {
          setAgentInfo(null);
        }
      })
      .catch(() => {
        if (!cancelled) setAgentInfo(null);
      });

    return () => {
      cancelled = true;
    };
  }, [agentId]);

  return (
    <div className="w-full h-[32px] border-b border-border-primary bg-bg-tertiary/50 px-4 flex items-center gap-3 text-[10px]">
      <div className="flex items-center gap-1.5 font-medium text-fg-tertiary min-w-0">
        <span className="uppercase tracking-wider flex-shrink-0">المنطقة الحالية:</span>
        <span className="flex items-center gap-1 text-fg-secondary bg-bg-secondary px-2 py-0.5 rounded flex-shrink-0">
          {zoneInfo.icon} {zoneInfo.label}
        </span>

        {agentId && agentInfo && (
          <>
            <span className="h-3 w-px bg-border-primary mx-1 flex-shrink-0" />
            <span className="text-fg-secondary font-medium truncate flex-shrink-0">
              👤 {agentInfo.name}
            </span>
            <span className="flex items-center gap-1 text-fg-tertiary flex-shrink-0">
              <span>⚡ طاقة:</span>
              <span className="text-fg-secondary tabular-nums">{agentInfo.energy}%</span>
            </span>
            <span className="flex items-center gap-1 text-fg-tertiary flex-shrink-0">
              <span>💚 معنويات:</span>
              <span className="text-fg-secondary tabular-nums">{agentInfo.morale}%</span>
            </span>
            <span className="flex items-center gap-1 text-fg-tertiary flex-shrink-0">
              <span>🤖 موديل:</span>
              <span className="text-fg-secondary">{agentInfo.modelId}</span>
            </span>
          </>
        )}
      </div>

      <div className="mr-auto flex items-center gap-2 text-fg-tertiary flex-shrink-0">
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-success" />
          مباشر
        </span>
        <span className="h-3 w-px bg-border-primary" />
        <span className="font-mono tabular-nums">
          {clock ?? '--:--'}
        </span>
      </div>
    </div>
  );
}
