"use client";

import { useCallback, useEffect, useState } from "react";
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

  const loadAgents = useCallback(async () => {
    try {
      const response = await fetch("/api/agents", { cache: "no-store" });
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
      console.error("[office-shell] Failed to load agent directory:", error);
    }
  }, []);

  useEffect(() => {
    void loadAgents();
    const interval = window.setInterval(() => void loadAgents(), 30000);
    return () => window.clearInterval(interval);
  }, [loadAgents]);

  const sidebarAgents = agents.map((agent) => ({
    id: agent.id,
    name: agent.name,
    roleTitle: agent.roleTitle ?? agent.title ?? agent.role ?? "",
    status: agent.status,
    color: agent.color,
  }));

  return (
    <>
      <AutonomousHeartbeat />
      <ChatDockProvider>
        <div className="sticky top-0 z-40 w-full shrink-0" inert={mobileSidebarOpen} aria-hidden={mobileSidebarOpen}>
          <TopBar onMenuClick={() => setMobileSidebarOpen(true)} />
          <ContextBar />
          <NavBar />
        </div>
        <div className="flex-1 flex min-h-0 relative overflow-hidden">
          {mobileSidebarOpen && <button type="button" tabIndex={-1} aria-hidden="true" className="fixed inset-0 z-[60] bg-black/55 sm:hidden" onClick={() => setMobileSidebarOpen(false)} />}
          <Sidebar unreadChatCount={0} agents={sidebarAgents} mobileOpen={mobileSidebarOpen} onClose={() => setMobileSidebarOpen(false)} />
          <main inert={mobileSidebarOpen} aria-hidden={mobileSidebarOpen} className="flex-1 min-w-0 min-h-0 h-full flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain">
            {children}
          </main>
        </div>
        <div className="contents" inert={mobileSidebarOpen} aria-hidden={mobileSidebarOpen}>
          <StatusBar agents={agents} />
          <ChatDock agents={agents} />
        </div>
      </ChatDockProvider>
    </>
  );
}