"use client";

import { useCallback, useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "@/lib/client/api";
import { UnifiedChat } from "@/components/chat/UnifiedChat";
import { Button, Badge } from "@/components/ui/DesignSystem";
import { ModeToggle } from "@/components/ui/ModeToggle";
import type { OfficeState } from "@/lib/types";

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
  const [state, setState] = useState<OfficeState | null>(null);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState(agentParam || "ops");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    if (agentParam) {
      setSelectedAgentId(agentParam);
    }
  }, [agentParam]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await api.state();
      setState(data.state);
      setError(null);
      setRefreshToken((t) => t + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setRefreshing(false);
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

  if (!state) {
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

  const pendingApprovals = state.approvals.filter((a) => a.status === "pending").length;
  const needsReview = state.orders.filter((o) => o.status === "needs_review").length;
  const newInbox = state.inbox.filter((i) => i.status === "new").length;

  return (
    <main className="mx-auto flex h-full min-h-0 w-full max-w-full flex-col gap-0 px-4 py-4 bg-bg-primary text-fg-primary">
      {/* Header */}
      <header className="flex items-center justify-between gap-4 px-4 py-4 border-b border-border-primary bg-bg-secondary/50 backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-brand-secondary/30 bg-brand-secondary/10 shadow-glow-violet/20">
            <span className="font-sans text-sm font-black text-brand-secondary tracking-tight">MT</span>
          </div>
          <div>
            <h1 className="text-lg font-black leading-tight text-fg-primary tracking-tight">
              MY TEAM <span className="text-fg-tertiary">/</span>
              <span className="text-brand-secondary">الدردشة والمساعد</span>
            </h1>
            <p className="text-[11px] text-fg-tertiary tracking-tight">
              التواصل مع الفريق • مساعد ذكي
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden md:flex items-center gap-2">
            <Badge variant={newInbox ? "primary" : "default"}>📥 {newInbox}</Badge>
            <Badge variant={needsReview ? "primary" : "default"}>🧾 {needsReview}</Badge>
            <Badge variant={pendingApprovals ? "primary" : "default"}>🛡️ {pendingApprovals}</Badge>
          </div>
          <ModeToggle />
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void refresh()}
            disabled={refreshing}
          >
            {refreshing ? "..." : "↻"}
          </Button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="flex items-center gap-1 px-4 py-2 border-b border-border-primary/50 bg-bg-secondary/40">
        <button
          type="button"
          onClick={() => window.location.href = "/"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-fg-primary"
          title="العودة للرئيسية"
        >
          <span>←</span>
          <span>الرئيسية</span>
        </button>
        <div className="divider-vertical mx-2 h-6" />
        <span className="text-sm font-medium text-fg-secondary px-2">المكتب:</span>
        <button
          type="button"
          onClick={() => window.location.href = "/office"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-brand-primary hover:border-brand-primary/30"
        >
          <span>🏢</span>
          <span>غرفة العمليات</span>
        </button>
        <button
          type="button"
          onClick={() => window.location.href = "/manager"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-brand-secondary hover:border-brand-secondary/30"
        >
          <span>👑</span>
          <span>نور</span>
        </button>
        <button
          type="button"
          onClick={() => window.location.href = "/agent"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-brand-primary hover:border-brand-primary/30"
        >
          <span>💻</span>
          <span>خليفة</span>
        </button>
        <button
          type="button"
          onClick={() => window.location.href = "/inbox"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-brand-secondary hover:border-brand-secondary/30"
        >
          <span>📥</span>
          <span>الوارد</span>
        </button>
        <button
          type="button"
          onClick={() => window.location.href = "/orders"}
          className="btn btn-sm btn-ghost text-fg-tertiary hover:text-brand-primary hover:border-brand-primary/30"
        >
          <span>📋</span>
          <span>الطلبات</span>
        </button>
      </nav>

      {/* Main Content - Chat Full Width */}
      <div className="flex-1 min-h-0">
        <UnifiedChat
          agents={state.agents}
          initialAgentId={selectedAgentId}
          onChanged={refresh}
          onNotify={() => {}}
        />
      </div>

      {/* Footer Status Bar */}
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-border-primary/40 bg-bg-secondary/50 rounded-xl">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-fg-secondary">FreeLLM:</span>
          <span className="text-fg-primary">
            {modelStatus?.freellm.configured
              ? modelStatus.freellm.reachable
                ? modelStatus.freellm.model
                : "غير متاح"
              : "غير مفعّل"}
          </span>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-fg-secondary">Gemini:</span>
          <span className="text-fg-primary">{modelStatus?.gemini.configured ? modelStatus.gemini.model : "غير مفعّل"}</span>
          <span className="text-fg-secondary">Ollama:</span>
          <span className="text-fg-primary">
            {modelStatus?.ollama.reachable ? `${modelStatus.ollama.models.length} نماذج` : "غير متصل"}
          </span>
          <span className="font-bold text-brand-secondary">النمط: {modelStatus?.mode ?? "mock"}</span>
        </div>
      </footer>
    </main>
  );
}

export default function ChatPage() {
  return (
    <Suspense fallback={
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg-primary text-fg-primary p-4">
        <p className="text-body-sm text-fg-secondary">جارٍ التحميل...</p>
      </main>
    }>
      <ChatInner />
    </Suspense>
  );
}
