"use client";

import { useEffect, useState } from "react";
import { useChatDock } from "@/context/ChatDockContext";
import { DockedChatWindow } from "./DockedChatWindow";
import type { ChatAgent } from "./UnifiedChat";

interface ChatDockProps {
  agents: ChatAgent[];
}

export function ChatDock({ agents: initialAgents }: ChatDockProps) {
  const [agents, setAgents] = useState<ChatAgent[]>(initialAgents);
  const { openWindows, closeChat, toggleMinimize, bringToFront, openChat } = useChatDock();

  // Sync agents from props
  useEffect(() => {
    setAgents(initialAgents);
  }, [initialAgents]);

  // Listen for open-chat-dock events from Sidebar or other components
  useEffect(() => {
    const handleOpenChat = (event: CustomEvent<{ agentId: string }>) => {
      openChat(event.detail.agentId);
    };
    window.addEventListener('open-chat-dock', handleOpenChat as EventListener);
    return () => window.removeEventListener('open-chat-dock', handleOpenChat as EventListener);
  }, [openChat]);

  if (openWindows.length === 0) return null;

  // Sort by zIndex so highest is on top
  const sortedWindows = [...openWindows].sort((a, b) => a.zIndex - b.zIndex);

  // Leave space for sidebar (256px + 10px margin = 266px from right)
  const sidebarWidth = 266;

  return (
    <div className="fixed bottom-16 left-4 z-50 w-[min(calc(100vw-2rem),calc(4*22rem))] max-w-[calc(4*22rem)] pointer-events-none" style={{ maxWidth: `calc(100vw - ${sidebarWidth}px)` }}>
      <div dir="rtl" className="pointer-events-auto flex w-full max-w-full flex-nowrap gap-2 overflow-x-auto overflow-y-hidden justify-end">
        {sortedWindows.map((window) => {
          const agent = agents.find(a => a.id === window.agentId);
          if (!agent) return null;

          return (
            <div key={window.agentId} className="pointer-events-auto flex shrink-0 flex-col-reverse" style={{ zIndex: window.zIndex }}>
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
    </div>
  );
}