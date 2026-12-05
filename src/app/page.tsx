'use client';

import React, { useEffect, useState } from 'react';
import {
  OfficeMap,
  type OfficeAgentItem,
  type OfficeDeskItem,
} from '@/components/office/OfficeMap';
import { useChatDock } from '@/context/ChatDockContext';

export default function HomePage() {
  const [agents, setAgents] = useState<OfficeAgentItem[]>([]);
  const [desks, setDesks] = useState<OfficeDeskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const { openChat } = useChatDock();

  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState('');
  const [newModel, setNewModel] = useState('auto');
  const [adding, setAdding] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);

  const loadOfficeData = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/agents', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as {
          agents: OfficeAgentItem[];
          desks: OfficeDeskItem[];
        };
        setAgents(data.agents ?? []);
        setDesks(data.desks ?? []);
      }
    } catch (err) {
      console.error('Failed to load office data:', err);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadOfficeData();
  }, []);

  // تحديث خفيف لمواقع/حالات الموظفين على الخريطة دون إعادة تحميل الصفحة.
  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === 'visible') void loadOfficeData(true);
    };
    const interval = window.setInterval(refreshIfVisible, 60_000);
    document.addEventListener('visibilitychange', refreshIfVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, []);

  const handleAddAgentAndDesk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newRole.trim()) return;
    setAdding(true);
    try {
      const res = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          roleTitle: newRole.trim(),
          modelId: newModel.trim() || 'auto',
        }),
      });
      if (res.ok) {
        setNewName('');
        setNewRole('');
        await loadOfficeData();
      }
    } finally {
      setAdding(false);
    }
  };

  const handleMoveAgent = async (agentId: string, targetZone: string, position?: { x: number; y: number }) => {
    const statusMap: Record<string, string> = {
      desk: 'working',
      boardroom: 'discussing',
      cafeteria: 'chilling',
      lazy_room: 'chilling',
    };

    try {
      const res = await fetch('/api/zones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          agentId,
          zone: targetZone,
          status: statusMap[targetZone] ?? 'idle',
          ...(position ?? {}),
        }),
      });

      if (res.ok) {
        setMoveError(null);
        // Keep OfficeMap mounted so SVG position transitions can animate.
        await loadOfficeData(true);
      } else {
        const result = await res.json().catch(() => ({}));
        setMoveError(result.error || 'تعذر نقل الموظف إلى الموقع المحدد');
      }
    } catch (err) {
      console.error('Failed to move agent:', err);
      setMoveError(err instanceof Error ? err.message : 'تعذر الاتصال أثناء نقل الموظف');
    }
  };

  const handleOpenChat = (agentId: string) => {
    openChat(agentId);
  };

  return (
    <div className="container mx-auto p-4 md:p-6 space-y-6">
      {moveError && (
        <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-300">
          {moveError}
        </div>
      )}
      {loading ? (
        <div className="rounded-2xl border border-border-primary bg-bg-secondary p-20 text-center text-sm text-fg-tertiary animate-pulse">
          <div className="flex flex-col items-center gap-4">
            <div className="h-12 w-12 rounded-full border-4 border-brand-primary/30 border-t-brand-primary animate-spin" />
            جاري تهيئة البيئة المكتبية وتحميل الموظفين...
          </div>
        </div>
      ) : (
        <OfficeMap
          agents={agents}
          desks={desks}
          onMoveAgent={handleMoveAgent}
          onOpenChat={handleOpenChat}
        />
      )}

      {/* إضافة موظف جديد */}
      <section className="rounded-2xl border border-border-primary bg-bg-secondary p-6 shadow-lg">
        <div className="mb-4">
          <h2 className="text-base font-bold text-fg-primary">
            تعيين موظف جديد (Hire New AI Agent)
          </h2>
          <p className="text-xs text-fg-tertiary mt-1">سيتم تخصيص مكتب أيزومترك جديد تلقائياً فور الإضافة</p>
        </div>
        <form
          onSubmit={handleAddAgentAndDesk}
          className="grid grid-cols-1 gap-4 md:grid-cols-4"
        >
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-fg-tertiary mr-1">اسم الموظف</label>
            <input
              type="text"
              placeholder="مثال: يوسف، مريم..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="input w-full"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-fg-tertiary mr-1">الدور الوظيفي</label>
            <input
              type="text"
              placeholder="مثال: محلل بيانات، كاتب محتوى..."
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="input w-full"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-fg-tertiary mr-1">موديل الذكاء الاصطناعي</label>
            <input
              type="text"
              placeholder="افتراضي: auto"
              value={newModel}
              onChange={(e) => setNewModel(e.target.value)}
              className="input w-full"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={adding || !newName.trim() || !newRole.trim()}
              className="btn btn-primary w-full"
            >
              {adding ? 'جاري التعيين وتجهيز المكتب...' : '+ تعيين الموظف'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
