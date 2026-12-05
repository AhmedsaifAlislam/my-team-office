"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { Card, CardHeader, CardTitle, CardContent, Badge, Button } from "@/components/ui/DesignSystem";
import type { OfficeAgentItem } from "@/components/office/OfficeMap";
import { getAgentWindowRegistry } from "./windowRegistry";

export interface OfficeWindow {
  id: string;
  title: string;
  icon: string;
  description: string;
  component: React.ReactNode;
  defaultVisible: boolean;
  defaultOrder: number;
}

export interface WindowState {
  visible: boolean;
  order: number;
  collapsed: boolean;
}

// Renderer maps registry metadata to concrete, data-backed React windows.
function getAgentWindows(agent: OfficeAgentItem): OfficeWindow[] {
  return getAgentWindowRegistry().map((definition) => ({
    ...definition,
    component: definition.id === "quick-actions"
      ? <QuickActionsWindow agent={agent} />
      : definition.id === "stats-overview"
        ? <StatsOverviewWindow agent={agent} />
        : <RecentActivityWindow agent={agent} />,
  }));
}

// Real activity window: data comes from the canonical activity-events API.
function RecentActivityWindow({ agent }: { agent: OfficeAgentItem }) {
  const [events, setEvents] = useState<Array<{ id: string; summary: string; eventType: string; createdAt: string }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetch(`/api/agents/activities?agentId=${encodeURIComponent(agent.id)}&limit=8`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("activity unavailable")))
      .then((data) => { if (active) setEvents(data.events ?? []); })
      .catch(() => { if (active) setEvents([]); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [agent.id]);

  if (loading) return <p className="text-xs text-fg-tertiary">جارٍ تحميل النشاط...</p>;
  if (!events.length) return <p className="text-xs text-fg-tertiary">لا توجد أحداث مسجلة حتى الآن.</p>;

  return (
    <div className="space-y-2">
      {events.map((event) => (
        <div key={event.id} className="rounded-lg border border-border-primary bg-bg-tertiary/40 p-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-brand-primary">{event.eventType}</span>
            <span className="text-[10px] text-fg-tertiary">{new Date(event.createdAt).toLocaleString("ar-EG")}</span>
          </div>
          <p className="mt-1 text-xs text-fg-primary">{event.summary}</p>
        </div>
      ))}
    </div>
  );
}

// Window Components
function QuickActionsWindow({ agent }: { agent: OfficeAgentItem }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        variant="ghost"
        size="sm"
        className="h-20 flex flex-col gap-1 justify-center text-xs"
        onClick={() => window.dispatchEvent(new CustomEvent("open-chat-dock", { detail: { agentId: agent.id } }))}
      >
        <span className="text-2xl">💬</span>
        <span>فتح محادثة</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-20 flex flex-col gap-1 justify-center text-xs"
        onClick={() => window.dispatchEvent(new Event("agent-data-refresh"))}
      >
        <span className="text-2xl">🔄</span>
        <span>تحديث البيانات</span>
      </Button>
    </div>
  );
}

function StatsOverviewWindow({ agent }: { agent: OfficeAgentItem }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="الطاقة" value={`${agent.energy}%`} color="emerald" icon="⚡" />
        <StatCard label="المعنويات" value={`${agent.morale}%`} color="amber" icon="💪" />
        <StatCard label="الحالة" value={agent.status} color="blue" icon="📍" />
      </div>
      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border-primary">
        <StatCard label="الموديل" value={agent.modelId.split("/").pop() ?? agent.modelId} color="purple" icon="🤖" />
        <StatCard label="المنطقة" value={agent.zone} color="cyan" icon="🏢" />
      </div>
    </div>
  );
}

function StatCard({ label, value, color, icon }: { label: string; value: string; color: string; icon: string }) {
  const colorMap: Record<string, string> = {
    emerald: "bg-status-success-bg border-status-success-border text-status-success-fg",
    amber: "bg-status-warning-bg border-status-warning-border text-status-warning-fg",
    blue: "bg-status-info-bg border-status-info-border text-status-info-fg",
    purple: "bg-status-processing-bg border-status-processing-border text-status-processing-fg",
    cyan: "bg-status-info-bg border-status-info-border text-status-info-fg",
  };

  return (
    <div className={`p-3 rounded-xl border ${colorMap[color] ?? colorMap.blue}`}>
      <div className="flex items-center justify-between">
        <span className="text-2xl">{icon}</span>
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="text-lg font-bold mt-1 text-fg-primary">{value}</p>
    </div>
  );
}

// Main Office Windows Component
export function AgentOfficeWindows({ agent }: { agent: OfficeAgentItem }) {
  const [windowStates, setWindowStates] = useState<Record<string, WindowState>>({});
  const [initialized, setInitialized] = useState(false);
  const [draggedWindowId, setDraggedWindowId] = useState<string | null>(null);
  const [dragOverWindowId, setDragOverWindowId] = useState<string | null>(null);

  const windows = useMemo(() => getAgentWindows(agent), [agent.id, agent.name, agent.roleTitle, agent.energy, agent.morale, agent.status, agent.zone, agent.modelId, agent.color]);
  const windowDefinitions = useMemo(() => getAgentWindowRegistry(), []);

  // Load persisted preferences from SQLite; defaults remain available for new windows.
  useEffect(() => {
    let active = true;
    setInitialized(false);
    fetch(`/api/agents/${encodeURIComponent(agent.id)}/windows`, { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("تعذر تحميل الإعدادات")))
      .then((data) => {
        if (!active) return;
        const stored = Object.fromEntries(
          (data.preferences ?? []).map((item: WindowState & { windowId: string }) => [item.windowId, item])
        ) as Record<string, WindowState>;
        const initialStates: Record<string, WindowState> = {};
        windowDefinitions.forEach((window) => {
          initialStates[window.id] = {
            visible: stored[window.id]?.visible ?? window.defaultVisible,
            order: stored[window.id]?.order ?? window.defaultOrder,
            collapsed: stored[window.id]?.collapsed ?? false,
          };
        });
        setWindowStates(initialStates);
        setInitialized(true);
      })
      .catch(() => {
        if (!active) return;
        const defaults: Record<string, WindowState> = {};
        windows.forEach((window) => {
          defaults[window.id] = { visible: window.defaultVisible, order: window.defaultOrder, collapsed: false };
        });
        setWindowStates(defaults);
        setInitialized(true);
      });
    return () => { active = false; };
  }, [agent.id, windowDefinitions]);

  // Persist every user-visible window preference in SQLite.
  useEffect(() => {
    if (!initialized) return;
    const preferences = Object.entries(windowStates).map(([windowId, state]) => ({
      windowId, visible: state.visible, order: state.order, collapsed: state.collapsed,
    }));
    const controller = new AbortController();
    fetch(`/api/agents/${encodeURIComponent(agent.id)}/windows`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ preferences }),
      signal: controller.signal,
    }).catch(() => undefined);
    return () => controller.abort();
  }, [agent.id, windowStates, initialized]);

  const toggleVisibility = useCallback((windowId: string) => {
    setWindowStates((prev) => ({
      ...prev,
      [windowId]: { ...prev[windowId], visible: !prev[windowId].visible },
    }));
  }, []);

  const toggleCollapsed = useCallback((windowId: string) => {
    setWindowStates((prev) => ({
      ...prev,
      [windowId]: { ...prev[windowId], collapsed: !prev[windowId].collapsed },
    }));
  }, []);

  const moveUp = useCallback((windowId: string) => {
    setWindowStates((prev) => {
      const current = prev[windowId];
      if (!current || current.order === 0) return prev;
      
      const newOrder = current.order - 1;
      const otherId = Object.entries(prev).find(([_, v]) => v.order === newOrder)?.[0];
      
      const next = { ...prev };
      next[windowId] = { ...current, order: newOrder };
      if (otherId) {
        next[otherId] = { ...next[otherId], order: current.order };
      }
      return next;
    });
  }, []);

  const moveDown = useCallback((windowId: string) => {
    setWindowStates((prev) => {
      const current = prev[windowId];
      const maxOrder = Math.max(...Object.values(prev).map((v) => v.order));
      if (!current || current.order === maxOrder) return prev;
      
      const newOrder = current.order + 1;
      const otherId = Object.entries(prev).find(([_, v]) => v.order === newOrder)?.[0];
      
      const next = { ...prev };
      next[windowId] = { ...current, order: newOrder };
      if (otherId) {
        next[otherId] = { ...next[otherId], order: current.order };
      }
      return next;
    });
  }, []);
  const handleWindowDrop = useCallback((targetWindowId: string) => {
    const sourceWindowId = draggedWindowId;
    setDraggedWindowId(null);
    setDragOverWindowId(null);
    if (!sourceWindowId || sourceWindowId === targetWindowId) return;

    setWindowStates((prev) => {
      const source = prev[sourceWindowId];
      const target = prev[targetWindowId];
      if (!source || !target) return prev;

      const sourceOrder = source.order;
      const targetOrder = target.order;
      const next = { ...prev };

      for (const [id, state] of Object.entries(prev)) {
        if (id === sourceWindowId || id === targetWindowId) continue;
        if (sourceOrder < targetOrder && state.order > sourceOrder && state.order <= targetOrder) {
          next[id] = { ...state, order: state.order - 1 };
        } else if (sourceOrder > targetOrder && state.order >= targetOrder && state.order < sourceOrder) {
          next[id] = { ...state, order: state.order + 1 };
        }
      }

      next[sourceWindowId] = { ...source, order: targetOrder };
      return next;
    });
  }, [draggedWindowId]);


  const resetToDefaults = useCallback(() => {
    const defaults: Record<string, WindowState> = {};
    windowDefinitions.forEach((w) => {
      defaults[w.id] = {
        visible: w.defaultVisible,
        order: w.defaultOrder,
        collapsed: false,
      };
    });
    setWindowStates(defaults);
  }, [windowDefinitions]);

  // Sort windows by order
  const sortedWindows = [...windows].sort((a, b) => 
    (windowStates[a.id]?.order ?? a.defaultOrder) - (windowStates[b.id]?.order ?? b.defaultOrder)
  );

  const visibleWindows = sortedWindows.filter((w) => windowStates[w.id]?.visible ?? w.defaultVisible);
  const hiddenWindows = sortedWindows.filter((w) => !(windowStates[w.id]?.visible ?? w.defaultVisible));

  if (!initialized) {
    return (
      <Card variant="outlined" className="animate-pulse-slow">
        <CardContent className="space-y-4 p-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 bg-bg-tertiary/50 rounded-lg border border-border-primary" />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-fg-secondary">نوافذ المكتب</span>
          <span className="text-[10px] text-fg-tertiary">اسحب المقبض لترتيب النوافذ</span>
          <Badge variant="office" size="sm">{visibleWindows.length} مرئية</Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={resetToDefaults} title="إعادة تعيين للترتيب الافتراضي">
            ↺
          </Button>
        </div>
      </div>

      {/* Visible Windows */}
      <div className="space-y-3" id="office-windows-container">
        {visibleWindows.length === 0 ? (
          <div className="text-center py-8 text-fg-tertiary">
            <p className="text-sm">لا توجد نوافذ مرئية</p>
            <p className="text-[11px] mt-1">استخدم القائمة أدناه لإظهار النوافذ</p>
          </div>
        ) : (
          visibleWindows.map((window) => {
            const state = windowStates[window.id] ?? { visible: true, order: window.defaultOrder, collapsed: false };
            return (
              <div
                key={window.id}
                className={`relative rounded-xl transition-colors ${dragOverWindowId === window.id ? 'ring-2 ring-brand-primary/60' : ''} ${draggedWindowId === window.id ? 'opacity-50' : ''}`}
                data-window-id={window.id}
                onDragOver={(event) => { event.preventDefault(); setDragOverWindowId(window.id); }}
                onDragLeave={() => setDragOverWindowId((current) => current === window.id ? null : current)}
                onDrop={(event) => { event.preventDefault(); handleWindowDrop(window.id); }}
              >
                <Card variant="outlined" className="overflow-hidden">
                  <CardHeader className="flex items-center justify-between p-3 bg-bg-tertiary/50 border-b border-border-primary">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span
                        draggable
                        onDragStart={(event) => {
                          setDraggedWindowId(window.id);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', window.id);
                        }}
                        onDragEnd={() => { setDraggedWindowId(null); setDragOverWindowId(null); }}
                        className="cursor-grab active:cursor-grabbing select-none text-fg-tertiary px-1"
                        title="اسحب لإعادة الترتيب"
                        aria-label={`اسحب نافذة ${window.title} لإعادة ترتيبها`}
                      >
                        ⠿
                      </span>
                      <span className="text-lg">{window.icon}</span>
                      <CardTitle className="text-sm truncate">{window.title}</CardTitle>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleCollapsed(window.id)}
                        title={state.collapsed ? "توسيع" : "طي"}
                        className="p-1"
                      >
                        {state.collapsed ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => moveUp(window.id)}
                        disabled={state.order === 0}
                        title="رفع لأعلى"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                        </svg>
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => moveDown(window.id)}
                        disabled={state.order === Math.max(...Object.values(windowStates).map((v) => v.order))}
                        title="خفض لأسفل"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                        </svg>
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleVisibility(window.id)}
                        title="إخفاء النافذة"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </Button>
                    </div>
                  </CardHeader>
                  {!state.collapsed && (
                    <CardContent className="p-3">
                      {window.component}
                    </CardContent>
                  )}
                </Card>
              </div>
            );
          })
        )}
      </div>

      {/* Hidden Windows Panel */}
      {hiddenWindows.length > 0 && (
        <details className="group">
          <summary className="flex items-center justify-between p-3 rounded-lg border border-border-primary bg-bg-tertiary/50 cursor-pointer">
            <div className="flex items-center gap-2">
              <span className="text-lg">📦</span>
              <span className="text-sm font-medium text-fg-secondary">نوافذ مخفية ({hiddenWindows.length})</span>
            </div>
            <svg className="w-4 h-4 text-fg-tertiary group-open:rotate-180 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </summary>
          <div className="mt-2 space-y-2">
            {hiddenWindows.map((window) => (
              <div key={window.id} className="flex items-center justify-between p-2 rounded-lg border border-border-primary bg-bg-tertiary/50">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-lg">{window.icon}</span>
                  <span className="text-sm truncate">{window.title}</span>
                  <span className="text-[11px] text-fg-tertiary">{window.description}</span>
                </div>
                <Button variant="primary" size="sm" onClick={() => toggleVisibility(window.id)}>
                  إظهار
                </Button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}