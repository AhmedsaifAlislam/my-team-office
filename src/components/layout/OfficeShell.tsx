"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { TopBar } from "@/components/layout/TopBar";
import { ContextBar } from "@/components/layout/ContextBar";
import { NavBar } from "@/components/layout/NavBar";
import { StatusBar } from "@/components/layout/StatusBar";
import { AutonomousHeartbeat } from "@/components/layout/AutonomousHeartbeat";
import { Sidebar } from "@/components/layout/Sidebar";
import { ChatDockProvider } from "@/context/ChatDockContext";
import { ChatDock } from "@/components/chat/ChatDock";
import type { ChatAgent } from "@/components/chat/UnifiedChat";

interface AgentApiRecord {
  id: string;
  name: string;
  roleTitle: string;
  roleCode: string;
  status: string;
  color: string;
}

export function OfficeShell({ children }: { children: React.ReactNode }) {
  const [agents, setAgents] = useState<ChatAgent[]>([]);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);
  const pathname = usePathname();
  const isLoginPage = pathname === "/login";

  const loadAgents = useCallback(async (signal?: AbortSignal) => {
    if (isLoginPage) return;
    try {
      const response = await fetch("/api/agents", {
        cache: "no-store",
        signal,
      });
      if (!response.ok) return;

      const data = (await response.json()) as { agents?: AgentApiRecord[] };
      const nextAgents = (data.agents ?? []).map((agent) => ({
        id: agent.id,
        name: agent.name,
        color: agent.color || "#38bdf8",
        role: agent.roleTitle,
        roleCode: agent.roleCode,
        title: agent.roleTitle,
        roleTitle: agent.roleTitle,
        status: agent.status,
      }));

      setAgents(nextAgents);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      console.error("[office-shell] Failed to load agent directory:", error);
    }
  }, [isLoginPage]);

  useEffect(() => {
    if (isLoginPage) return;
    const controller = new AbortController();
    void loadAgents(controller.signal);
    const interval = window.setInterval(() => void loadAgents(controller.signal), 30000);

    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [loadAgents, isLoginPage]);

  const sidebarAgents = agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    roleTitle: agent.roleTitle ?? agent.title ?? agent.role ?? "",
    status: agent.status,
    color: agent.color,
  }));

  if (isLoginPage) {
    return <>{children}</>;
  }

  return (
    <>
      <AutonomousHeartbeat />
      <ChatDockProvider>
        <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden">
          <div className="relative z-40 w-full shrink-0" inert={mobileSidebarOpen}>
            <TopBar onMenuClick={() => setMobileSidebarOpen(true)} />
            <ContextBar />
            <NavBar />
          </div>

          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            {mobileSidebarOpen && (
              <button
                type="button"
                className="fixed inset-0 z-[60] bg-black/55 sm:hidden"
                onClick={closeMobileSidebar}
                aria-label="إغلاق القائمة الرئيسية"
                aria-hidden="true"
                tabIndex={-1}
              />
            )}
            <Sidebar
              unreadChatCount={0}
              agents={sidebarAgents}
              mobileOpen={mobileSidebarOpen}
              onClose={closeMobileSidebar}
            />
            <main
              inert={mobileSidebarOpen}
              className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain"
            >
              {children}
            </main>
          </div>

          <div className="relative z-40 shrink-0" inert={mobileSidebarOpen}>
            <StatusBar agents={agents} />
          </div>
        </div>
        <div inert={mobileSidebarOpen}>
          <ChatDock agents={agents} />
        </div>
      </ChatDockProvider>
    </>
  );
}
