"use client";

import { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client/api";
import { UnifiedChat } from "@/components/chat/UnifiedChat";
import { Button } from "@/components/ui/DesignSystem";
import type { ChatAgent } from "@/components/chat/UnifiedChat";

type ModelStatus = {
  freellm: {
    configured: boolean;
    reachable: boolean;
    baseUrl: string;
    model: string;
    modelCount: number;
  };
  gemini: { configured: boolean; model: string };
  ollama: { reachable: boolean; url: string; models: string[] };
  mode: "freellm" | "gemini" | "ollama" | "mock";
};

function ChatInner() {
  const searchParams = useSearchParams();
  const agentParam = searchParams.get("agent");
  const [agents, setAgents] = useState<ChatAgent[]>([]);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAgentId, setSelectedAgentId] = useState(agentParam || "agent-nour");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (agentParam) {
      setSelectedAgentId(agentParam);
    }
  }, [agentParam]);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [stateRes, agentsRes] = await Promise.all([
        api.state(),
        fetch("/api/agents", { cache: "no-store" }).then(r => r.json()),
      ]);
      setError(null);
      // Use agents from /api/agents for the chat agent list (matches sidebar/chatdock)
      if (agentsRes.agents) {
        setAgents(agentsRes.agents.map((a: any) => ({
          id: a.id,
          name: a.name,
          color: a.color || "#38bdf8",
          role: a.roleTitle,
          roleCode: a.roleCode,
          title: a.roleTitle,
          roleTitle: a.roleTitle,
          status: a.status,
        })));
      }
      setRefreshToken((t) => t + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    api
      .health()
      .then((data) => setModelStatus(data.model))
      .catch(() => setModelStatus(null));
  }, [refresh]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refresh();
    }, 9000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  if (loading) {
    return (
      <main className="flex min-h-[calc(100dvh-12rem)] flex-col items-center justify-center gap-4 bg-bg-primary text-fg-primary p-4">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-brand-secondary/30 bg-brand-secondary/10">
            <span className="font-sans text-sm font-black text-brand-secondary tracking-tight">MT</span>
          </div>
          <span className="font-sans text-2xl font-black text-brand-secondary tracking-wider">MY TEAM</span>
        </div>
        <p className="text-body-sm text-fg-secondary">
          {error ? `تعذر الاتصال: ${error}` : "جارٍ تحميل الدردشة..."}
        </p>
        {error ? (
          <Button variant="secondary" onClick={() => void refresh()}>
            إعادة المحاولة
          </Button>
        ) : null}
      </main>
    );
  }


  return (
    <main className="mx-auto flex h-full min-h-0 w-full max-w-full flex-1 flex-col gap-0 bg-bg-primary text-fg-primary overflow-hidden">
      {/* Main Content - Chat Full Width */}
      <div className="flex-1 min-h-0 min-w-0 overflow-hidden">
        <UnifiedChat
          agents={agents}
          initialAgentId={selectedAgentId}
          hideSidebarOnMobile={Boolean(agentParam)}
          onChanged={refresh}
          onNotify={() => {}}
        />
      </div>

    </main>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={
      <main className="flex min-h-full flex-col items-center justify-center gap-4 bg-bg-primary text-fg-primary p-4">
        <p className="text-body-sm text-fg-secondary">جارٍ التحميل...</p>
      </main>
    }>
      <ChatInner />
    </Suspense>
  );
}