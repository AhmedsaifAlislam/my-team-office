"use client";

import { createContext, useContext, useState, useCallback, useMemo, useRef, ReactNode } from "react";

export interface DockedChatWindow {
  agentId: string;
  minimized: boolean;
  zIndex: number;
}

interface ChatDockContextType {
  openWindows: DockedChatWindow[];
  maxOpenWindows: number;
  openChat: (agentId: string) => void;
  closeChat: (agentId: string) => void;
  toggleMinimize: (agentId: string) => void;
  bringToFront: (agentId: string) => void;
  isOpen: (agentId: string) => boolean;
}

const ChatDockContext = createContext<ChatDockContextType | null>(null);

export function ChatDockProvider({ children, maxOpenWindows = 4 }: { children: ReactNode; maxOpenWindows?: number }) {
  const [openWindows, setOpenWindows] = useState<DockedChatWindow[]>([]);
  const zIndexCounterRef = useRef(100);

  const isOpen = useCallback((agentId: string) => {
    return openWindows.some(w => w.agentId === agentId);
  }, [openWindows]);

  const bringToFront = useCallback((agentId: string) => {
    setOpenWindows(prev => {
      const window = prev.find(w => w.agentId === agentId);
      if (!window) return prev;
      const nextZ = ++zIndexCounterRef.current;
      return prev.map(w => w.agentId === agentId ? { ...w, zIndex: nextZ, minimized: false } : w);
    });
  }, []);

  const openChat = useCallback((agentId: string) => {
    setOpenWindows(prev => {
      const existing = prev.find(w => w.agentId === agentId);
      if (existing) {
        // Already open - bring to front and unminimize
        const nextZ = ++zIndexCounterRef.current;
        return prev.map(w => w.agentId === agentId ? { ...w, zIndex: nextZ, minimized: false } : w);
      }

      // Check if we need to remove oldest to make room
      const trimmed = prev.length >= maxOpenWindows 
        ? prev.slice(prev.length - maxOpenWindows + 1) 
        : prev;

      const nextZ = ++zIndexCounterRef.current;
      return [...trimmed, { agentId, minimized: false, zIndex: nextZ }];
    });
  }, [maxOpenWindows]);

  const closeChat = useCallback((agentId: string) => {
    setOpenWindows(prev => prev.filter(w => w.agentId !== agentId));
  }, []);

  const toggleMinimize = useCallback((agentId: string) => {
    setOpenWindows(prev => prev.map(w => 
      w.agentId === agentId ? { ...w, minimized: !w.minimized } : w
    ));
  }, []);

  const value = useMemo(() => ({
    openWindows,
    maxOpenWindows,
    openChat,
    closeChat,
    toggleMinimize,
    bringToFront,
    isOpen,
  }), [openWindows, maxOpenWindows, openChat, closeChat, toggleMinimize, bringToFront, isOpen]);

  return (
    <ChatDockContext.Provider value={value}>
      {children}
    </ChatDockContext.Provider>
  );
}

export function useChatDock() {
  const context = useContext(ChatDockContext);
  if (!context) {
    throw new Error("useChatDock must be used within a ChatDockProvider");
  }
  return context;
}