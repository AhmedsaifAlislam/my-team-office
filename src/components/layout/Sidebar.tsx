'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Badge } from '@/components/ui/DesignSystem';

interface SidebarAgent {
  id: string;
  name: string;
  roleTitle: string;
  status: string;
  color: string;
  isOnline: boolean;
}

const NAV_ITEMS = [
  { label: 'خارطة المكتب', href: '/', icon: '🏠' },
  { label: 'المحادثات', href: '/chat', icon: '💬' },
  { label: 'غرفة الاجتماعات', href: '/boardroom', icon: '🤝' },
  { label: 'الموظفون', href: '/agents', icon: '👥' },
  { label: 'الأداء والتقارير', href: '/analytics', icon: '📊' },
];

const AGENTS: SidebarAgent[] = [
  { id: 'agent-nour', name: 'نور', roleTitle: 'قائدة العمليات', status: 'working', color: '#8b5cf6', isOnline: true },
  { id: 'agent-khalifa', name: 'خليفة', roleTitle: 'مهندس الأنظمة', status: 'working', color: '#06b6d4', isOnline: true },
  { id: 'agent-zein', name: 'زين', roleTitle: 'كشافة الأفكار', status: 'chilling', color: '#f59e0b', isOnline: true },
  { id: 'agent-momen', name: 'مؤمن', roleTitle: 'مدقق التطبيقات', status: 'idle', color: '#22c55e', isOnline: true },
];

const STATUS_LABELS: Record<string, string> = {
  working: 'يعمل',
  discussing: 'في اجتماع',
  chilling: 'استراحة',
  idle: 'انتظار',
  offline: 'غير متصل',
};

export function Sidebar({ unreadChatCount = 0 }: { unreadChatCount?: number }) {
  const handleOpenChat = (agentId: string) => {
    window.dispatchEvent(new CustomEvent('open-chat-dock', { detail: { agentId } }));
  };
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);

  return (
    <aside
      dir="rtl"
      className={`relative shrink-0 border-l transition-all duration-150 flex flex-col ${compact ? 'w-16' : 'w-64'}`}
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Sidebar Header */}
      <div
        className="flex items-center justify-between px-3 py-3 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {!compact && (
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">MY TEAM</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              مكتب الوكلاء الافتراضي
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCompact((prev) => !prev)}
          className="px-2 py-1 text-xs rounded-md border"
          style={{ borderColor: 'var(--border-subtle)' }}
          title={compact ? 'توسيع القائمة' : 'تصغير القائمة'}
        >
          {compact ? '→' : '←'}
        </button>
      </div>

      {/* Main Navigation */}
      <nav className="p-2 space-y-1 flex-1 min-h-0 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => window.location.href = item.href}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors"
              style={{
                backgroundColor: isActive ? 'var(--accent-soft)' : 'transparent',
                color: isActive ? 'var(--accent-primary)' : 'var(--text-primary)',
              }}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span className="shrink-0">{item.icon}</span>
                <span className="truncate">{compact ? item.label.slice(0, 2) : item.label}</span>
              </span>
              {!compact && item.href === '/chat' && unreadChatCount > 0 && (
                <span
                  className="px-1.5 py-0.5 text-[10px] rounded-full"
                  style={{
                    backgroundColor: 'var(--accent-primary)',
                    color: '#ffffff',
                  }}
                >
                  {unreadChatCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Agents Section */}
      <div className="p-2 border-t flex-1 min-h-0 overflow-y-auto" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex items-center justify-between px-2 mb-1.5">
          {!compact && (
            <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              الفريق
            </span>
          )}
          <button
            type="button"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className="text-[11px] px-2 py-0.5 rounded border"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            {switcherOpen ? 'إغلاق' : 'قائمة سريعة'}
          </button>
        </div>

        <div className="space-y-1">
          {AGENTS.map((agent) => (
            <div
              key={agent.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
              style={{ backgroundColor: 'var(--bg-surface-elevated)' }}
            >
              <button
                type="button"
                onClick={() => window.location.href = `/agent/${agent.id}`}
                className="flex items-center gap-2 min-w-0 flex-1 text-right"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: agent.isOnline ? '#22c55e' : '#94a3b8' }}
                />
                {!compact && <span className="truncate font-medium">{agent.name}</span>}
              </button>

              {!compact && (
                <button
                  type="button"
                  onClick={() => handleOpenChat(agent.id)}
                  className="px-2 py-0.5 text-[11px] rounded border shrink-0"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  مراسلة
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Quick Switcher Popover */}
        {switcherOpen && (
          <div
            className="mt-2 p-2 rounded-xl border space-y-1.5 shadow-lg"
            style={{
              backgroundColor: 'var(--bg-surface-elevated)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="text-[11px] font-semibold px-1" style={{ color: 'var(--text-secondary)' }}>
              تبديل سريع وفتح محادثة
            </div>
            {AGENTS.map((agent) => (
              <div
                key={`pop-${agent.id}`}
                className="flex items-center justify-between gap-2 p-1.5 rounded-lg text-xs"
                style={{ backgroundColor: 'var(--bg-hover)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: agent.isOnline ? '#22c55e' : '#94a3b8' }}
                    />
                    <span className="font-medium truncate">{agent.name}</span>
                  </div>
                  <div className="text-[10px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {agent.roleTitle} • {STATUS_LABELS[agent.status] ?? agent.status}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleOpenChat(agent.id)}
                    className="px-2 py-1 text-[10px] rounded bg-blue-600 text-white"
                  >
                    شات
                  </button>
                  <button
                    type="button"
                    onClick={() => window.location.href = `/agent/${agent.id}`}
                    className="px-2 py-1 text-[10px] rounded border"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    ملف
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}