"use client";

import { useEffect } from "react";
import { useChatDock } from "@/context/ChatDockContext";
import { DockedChatWindow } from "./DockedChatWindow";
import type { ChatAgent } from "./UnifiedChat";

interface ChatDockProps {
  agents: ChatAgent[];
}

export function ChatDock({ agents }: ChatDockProps) {
  const { openWindows, closeChat, toggleMinimize, bringToFront, openChat } = useChatDock();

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

  return (
    <div className="fixed bottom-16 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-row-reverse gap-2 overflow-x-auto pointer-events-none">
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