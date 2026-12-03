"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useChatDock } from "@/context/ChatDockContext";
import { DockedChatWindow } from "./DockedChatWindow";
import type { ChatAgent } from "./UnifiedChat";

interface ChatDockProps {
  agents: ChatAgent[];
}

export function ChatDock({ agents: initialAgents }: ChatDockProps) {
  const pathname = usePathname();
  const [agents, setAgents] = useState<ChatAgent[]>(initialAgents);
  const { openWindows, closeChat, toggleMinimize, bringToFront, openChat } = useChatDock();

  useEffect(() => {
    let active = true;
    fetch("/api/agents", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error("team unavailable")))
      .then((data) => {
        if (active && Array.isArray(data.agents)) {
          setAgents(data.agents.map((agent: ChatAgent) => ({ ...agent, role: agent.roleTitle ?? agent.role, title: agent.roleTitle ?? agent.title })));
        }
      })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  // Listen for open-chat-dock events from Sidebar or other components
  useEffect(() => {
    const handleOpenChat = (event: CustomEvent<{ agentId: string }>) => {
      openChat(event.detail.agentId);
    };
    window.addEventListener('open-chat-dock', handleOpenChat as EventListener);
    return () => window.removeEventListener('open-chat-dock', handleOpenChat as EventListener);
  }, [openChat]);

  if (pathname === "/chat" || openWindows.length === 0) return null;

  // Sort by zIndex so highest is on top
  const sortedWindows = [...openWindows].sort((a, b) => a.zIndex - b.zIndex);

  return (
    <div className="fixed bottom-10 left-4 right-4 z-50 flex flex-row-reverse items-end gap-2 pointer-events-none overflow-x-auto">
      {sortedWindows.map((window) => {
        const agent = agents.find(a => a.id === window.agentId);
        if (!agent) return null;

        return (
          <div key={window.agentId} className="pointer-events-auto flex flex-col-reverse" style={{ zIndex: window.zIndex }}>
            <DockedChatWindow
              agent={agent}
              onClose={() => closeChat(window.agentId)}
              onMinimize={() => toggleMinimize(window.agentId)}
              minimized={window.minimized}
              zIndex={window.zIndex}
              bringToFront={() => bringToFront(window.agentId)}
            />
          </div>
        );
      })}
    </div>
  );
}