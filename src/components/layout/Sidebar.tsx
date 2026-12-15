'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { getCanonicalAgentId, type TeamMember } from '@/lib/team';
import { APP_ROUTES } from '@/lib/navigation';

interface SidebarAgent {
  id: string;
  name: string;
  roleTitle: string;
  status: string;
  color: string;
}

const STATUS_LABELS: Record<string, string> = {
  working: 'يعمل',
  discussing: 'في اجتماع',
  chilling: 'استراحة',
  idle: 'انتظار',
  offline: 'غير متصل',
};

export function Sidebar({ unreadChatCount = 0, agents: agentsProp = [], mobileOpen = false, onClose }: { unreadChatCount?: number; agents?: SidebarAgent[]; mobileOpen?: boolean; onClose?: () => void }) {
  const [localTeam, setLocalTeam] = useState<TeamMember[]>([]);
  const [useLocalTeam, setUseLocalTeam] = useState(false);

  // If agents are passed from parent (OfficeShell), use them; otherwise fetch locally
  useEffect(() => {
    if (agentsProp.length > 0) {
      setUseLocalTeam(false);
      return;
    }
    setUseLocalTeam(true);
    let active = true;
    fetch('/api/agents', { cache: 'no-store' })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('team unavailable')))
      .then((data) => {
        if (active && Array.isArray(data.agents)) {
          setLocalTeam(data.agents.map((agent: TeamMember) => ({
            id: agent.id, name: agent.name, roleTitle: agent.roleTitle,
            roleCode: agent.roleCode, color: agent.color, status: agent.status,
          })));
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, [agentsProp.length]);

  const agents = useLocalTeam ? localTeam : agentsProp;

  const handleOpenChat = (agentId: string) => {
    window.dispatchEvent(new CustomEvent('open-chat-dock', { detail: { agentId } }));
    onClose?.();
  };
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const drawerRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => { onCloseRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!mobileOpen) return;

    previousFocusRef.current = document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const getFocusable = () => Array.from(
      drawerRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    ).filter((element) => element.getClientRects().length > 0);

    getFocusable()[0]?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = getFocusable();
      if (focusable.length === 0) {
        event.preventDefault();
        drawerRef.current?.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || !drawerRef.current?.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (active === last || !drawerRef.current?.contains(active))) {
        event.preventDefault();
        first.focus();
      }
    };

    const desktop = window.matchMedia('(min-width: 640px)');
    const closeOnDesktop = () => { if (desktop.matches) onCloseRef.current?.(); };
    document.addEventListener('keydown', handleKeyDown);
    desktop.addEventListener('change', closeOnDesktop);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      desktop.removeEventListener('change', closeOnDesktop);
      document.body.style.overflow = previousOverflow;
      if (previousFocusRef.current?.isConnected) previousFocusRef.current.focus();
      previousFocusRef.current = null;
    };
  }, [mobileOpen]);

  return (
    <aside
      ref={drawerRef}
      tabIndex={mobileOpen ? -1 : undefined}
      dir="rtl"
      className={mobileOpen ? "office-sidebar fixed inset-y-0 right-0 z-[70] h-dvh w-[min(18rem,85vw)] max-w-[85vw] shrink-0 border-l shadow-2xl flex flex-col overflow-y-auto overscroll-contain" : "office-sidebar hidden sm:flex h-full min-h-0 self-stretch shrink-0 border-l transition-all duration-150 flex-col overflow-y-auto overscroll-contain " + (compact ? "w-14 xl:w-16" : "w-52 lg:w-56 xl:w-64")}
      role={mobileOpen ? 'dialog' : undefined}
      aria-modal={mobileOpen ? true : undefined}
      aria-label={mobileOpen ? 'القائمة الرئيسية' : undefined}
      style={{
        display: mobileOpen ? 'flex' : undefined,
        width: mobileOpen ? 'min(18rem, 85vw)' : compact ? '64px' : 'clamp(13rem, 18vw, 16rem)',
        flexBasis: mobileOpen ? 'min(18rem, 85vw)' : compact ? '64px' : 'clamp(13rem, 18vw, 16rem)',
        height: mobileOpen ? '100dvh' : '100%',
        maxHeight: mobileOpen ? '100dvh' : '100%',
        top: mobileOpen ? 0 : undefined,
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        backgroundColor: 'var(--bg-secondary)',
        borderColor: 'var(--border-primary)',
      }}
    >
      {/* Sidebar Header */}
      <div
        className="flex items-center justify-between px-3 py-3 border-b"
        style={{ borderColor: 'var(--border-primary)' }}
      >
        {mobileOpen && <button type="button" onClick={onClose} className="sm:hidden px-2 py-1 text-xs rounded-md border border-border-primary" aria-label="إغلاق القائمة">✕</button>}
        {!compact && (
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate">MY TEAM</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--fg-tertiary)' }}>
              مكتب الوكلاء الافتراضي
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setCompact((prev) => !prev)}
          className="px-2 py-1 text-xs rounded-md border"
          style={{ borderColor: 'var(--border-primary)' }}
          title={compact ? 'توسيع القائمة' : 'تصغير القائمة'}
        >
          {compact ? '→' : '←'}
        </button>
      </div>

      {/* Main Navigation */}
      <nav className="p-2 space-y-1 flex-none">
        {APP_ROUTES.map((item) => {
          const isActive = pathname === item.href || (item.href !== '/' && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-colors"
              style={{
                backgroundColor: isActive ? 'var(--bg-accent)' : 'transparent',
                color: isActive ? 'var(--brand-primary)' : 'var(--fg-primary)',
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
                    backgroundColor: 'var(--brand-primary)',
                    color: '#ffffff',
                  }}
                >
                  {unreadChatCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Agents Section */}
      <div className="p-2 border-t flex-none" style={{ borderColor: 'var(--border-primary)' }}>
        <div className="flex items-center justify-between px-2 mb-1.5">
          {!compact && (
            <span className="text-[11px] font-medium" style={{ color: 'var(--fg-tertiary)' }}>
              الفريق
            </span>
          )}
          <button
            type="button"
            onClick={() => setSwitcherOpen((prev) => !prev)}
            className="text-[11px] px-2 py-0.5 rounded border"
            style={{ borderColor: 'var(--border-primary)', color: 'var(--fg-secondary)' }}
          >
            {switcherOpen ? 'إغلاق' : 'قائمة سريعة'}
          </button>
        </div>

        <div className="space-y-1">
          {agents.length === 0 ? (
            <p className="px-2 py-3 text-[11px]" style={{ color: 'var(--fg-tertiary)' }}>لا يوجد موظفون مسجلون</p>
          ) : agents.map((agent) => (
            <div
              key={agent.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs"
              style={{ backgroundColor: 'var(--bg-tertiary)' }}
            >
              <Link
                href={`/agent/${getCanonicalAgentId(agent)}`}
                onClick={onClose}
                className="flex items-center gap-2 min-w-0 flex-1 text-right"
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: agent.status === 'offline' ? '#94a3b8' : agent.color }}
                />
                {!compact && <span className="truncate font-medium">{agent.name}</span>}
              </Link>

              <button
                type="button"
                onClick={() => handleOpenChat(agent.id)}
                aria-label={`مراسلة ${agent.name}`}
                title={`مراسلة ${agent.name}`}
                className={`rounded border shrink-0 ${compact ? 'w-8 h-8 text-sm' : 'px-2 py-0.5 text-[11px]'}`}
                style={{
                  borderColor: 'var(--border-secondary)',
                  color: 'var(--fg-secondary)',
                }}
              >
                {compact ? '💬' : 'مراسلة'}
              </button>
            </div>
          ))}
        </div>

        {/* Quick Switcher Popover */}
        {switcherOpen && (
          <div
            className="mt-2 p-2 rounded-xl border space-y-1.5 shadow-lg"
            style={{
              backgroundColor: 'var(--bg-tertiary)',
              borderColor: 'var(--border-secondary)',
            }}
          >
            <div className="text-[11px] font-semibold px-1" style={{ color: 'var(--fg-secondary)' }}>
              تبديل سريع وفتح محادثة
            </div>
            {agents.map((agent) => (
              <div
                key={`pop-${agent.id}`}
                className="flex items-center justify-between gap-2 p-1.5 rounded-lg text-xs"
                style={{ backgroundColor: 'var(--bg-hover)' }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1">
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: agent.status === 'offline' ? '#94a3b8' : agent.color }}
                    />
                    <Link href={`/agent/${getCanonicalAgentId(agent)}`} onClick={onClose} className="font-medium truncate hover:underline">{agent.name}</Link>
                  </div>
                  <div className="text-[10px] truncate" style={{ color: 'var(--fg-tertiary)' }}>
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
                  <Link
                    href={`/agent/${getCanonicalAgentId(agent)}`}
                    onClick={onClose}
                    className="px-2 py-1 text-[10px] rounded border"
                    style={{ borderColor: 'var(--border-primary)' }}
                  >
                    ملف
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}