"use client";

import { useCallback, useEffect, useState } from "react";

interface ActivityItem {
  id: string;
  agentId: string;
  zone: string;
  kind: string;
  summary: string;
  riskLevel: string;
  createdAt: string | number;
}

const ZONE_LABELS: Record<string, string> = {
  desk: "🏠 المكتب",
  boardroom: "🤝 قاعة الاجتماعات",
  cafeteria: "☕ الكافيتريا",
  lazy_room: "🛋️ اللايزي روم",
  desks: "🏠 المكتب",
  meeting: "🤝 قاعة الاجتماعات",
  lounge: "🛋️ اللايزي روم",
};

export function AgentActivityTab({
  agentId,
  refreshKey = 0,
}: {
  agentId: string;
  refreshKey?: number;
}) {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadActivities = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/agents/activities?agentId=${encodeURIComponent(agentId)}&limit=30`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data.ok && Array.isArray(data.activities)) {
        setItems(data.activities);
      } else if (Array.isArray(data.events)) {
        // Fallback mapping if events was returned
        setItems(
          data.events.map((e: any) => ({
            id: e.id,
            agentId: e.agentId,
            zone: e.zone,
            kind: e.eventType || e.kind || 'autonomous_tick',
            summary: e.summary,
            riskLevel: e.payloadJson ? JSON.parse(e.payloadJson).riskLevel || 'low' : 'low',
            createdAt: e.createdAt,
          }))
        );
      }
    } finally {
      setLoading(false);
    }
  }, [agentId]);

  useEffect(() => {
    loadActivities();
  }, [loadActivities, refreshKey]);

  if (loading && items.length === 0) {
    return <div className="p-4 text-sm text-fg-tertiary">جاري تحميل سجل النشاط...</div>;
  }

  if (items.length === 0) {
    return <div className="p-4 text-sm text-fg-tertiary">لا توجد أنشطة مسجلة لهذا الموظف بعد.</div>;
  }

  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-sm text-fg-primary">سجل النشاط ({items.length})</h3>
        <button
          type="button"
          onClick={loadActivities}
          className="text-xs px-2.5 py-1 rounded bg-bg-tertiary hover:bg-bg-tertiary/80 text-fg-secondary"
        >
          تحديث
        </button>
      </div>

      {items.map((act) => {
        const dt = new Date(act.createdAt);
        const timeText = Number.isNaN(dt.getTime())
          ? String(act.createdAt)
          : dt.toLocaleString("ar-EG", { dateStyle: "medium", timeStyle: "short" });

        return (
          <div
            key={act.id}
            className="rounded-lg border border-border-primary bg-bg-tertiary/60 p-3 flex flex-col gap-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-fg-primary font-medium">{act.summary}</span>
              <span className="px-2 py-0.5 rounded bg-brand-primary/15 text-brand-primary shrink-0">
                {act.kind}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-fg-tertiary">
              <span>{ZONE_LABELS[act.zone] ?? act.zone}</span>
              <span>•</span>
              <span>{timeText}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
