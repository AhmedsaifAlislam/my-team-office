"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { OfficeScene } from "@/components/office/OfficeScene";
import { InboxPanel } from "@/components/panels/InboxPanel";
import { OrdersPanel } from "@/components/panels/OrdersPanel";
import { ChatPanel } from "@/components/panels/ChatPanel";
import { BriefPanel } from "@/components/panels/BriefPanel";
import { NourPanel } from "@/components/panels/NourPanel";
import { KhalifaPanel } from "@/components/panels/KhalifaPanel";
import { Chip, Led } from "@/components/ui/Pixel";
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

type Toast = { id: number; text: string; tone: "ok" | "err" };

export function OfficeApp() {
  const [state, setState] = useState<OfficeState | null>(null);
  const [modelStatus, setModelStatus] = useState<ModelStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedAgentId, setSelectedAgentId] = useState("ops");
  const [lastNonManagerAgentId, setLastNonManagerAgentId] = useState("sultan");
  const [activeScreen, setActiveScreen] = useState<"office" | "manager" | "last_agent">("office");
  const [showChat, setShowChat] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [refreshToken, setRefreshToken] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const notify = useCallback((text: string, tone: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id));
    }, 4200);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await api.state();
      setState(data.state);
      setError(null);
      setRefreshToken((token) => token + 1);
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
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg-primary text-fg-primary p-4">
        <div className="flex items-center gap-3">
          <Led tone="cyan" />
          <span className="font-sans text-2xl font-black text-brand-primary tracking-wider">MY TEAM</span>
        </div>
        <p className="text-body-sm text-fg-secondary">
          {error ? `تعذر الاتصال بالمكتب: ${error}` : "جارٍ تجهيز غرفة العمليات..."}
        </p>
        {error ? (
          <button type="button" className="btn btn-primary" onClick={() => void refresh()}>
            إعادة المحاولة
          </button>
        ) : null}
      </main>
    );
  }

  const pendingApprovals = state.approvals.filter((a) => a.status === "pending").length;
  const needsReview = state.orders.filter((o) => o.status === "needs_review").length;
  const newInbox = state.inbox.filter((i) => i.status === "new").length;

  const handleSelectAgent = (agentId: string) => {
    setSelectedAgentId(agentId);
    if (agentId !== "ops" && agentId) {
      setLastNonManagerAgentId(agentId);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-full flex-col gap-0 px-4 py-4 bg-bg-primary text-fg-primary">
      {/* الهيدر العلوي - نظيف ومهني */}
      <header className="flex items-center justify-between gap-4 px-4 py-4 border-b border-border-primary bg-bg-secondary/50 backdrop-blur">
        {/* الجانب الأيمن: اللوجو والعنوان */}
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-brand-primary/30 bg-brand-primary/10 shadow-glow-cyan/20">
            <span className="font-sans text-sm font-black text-brand-primary tracking-tight">MT</span>
          </div>
          <div>
            <h1 className="text-lg font-black leading-tight text-fg-primary tracking-tight">
              MY TEAM <span className="text-fg-tertiary">/</span>
              <span className="text-brand-primary">غرفة عمليات السلطان</span>
            </h1>
            <p className="text-[11px] text-fg-tertiary tracking-tight">
              مكتب افتراضي ذكي manages Messenger → استخراج → مراجعة → ERP
            </p>
          </div>
        </div>

        {/* الجانب الأيسر: المؤشرات سريعة + زر الوضع */}
        <div className="flex items-center gap-2">
          {/* مؤشرات سريعة */}
          <div className="hidden md:flex items-center gap-2">
            <Chip tone={newInbox ? "cyan" : "default"}>📥 {newInbox}</Chip>
            <Chip tone={needsReview ? "cyan" : "default"}>🧾 {needsReview}</Chip>
            <Chip tone={pendingApprovals ? "cyan" : "default"}>🛡️ {pendingApprovals}</Chip>
            <Chip tone="cyan">📊 {state.stats.ordersToday}</Chip>
          </div>

          {/* زر الوضع (دارك/لايت) */}
          <ModeToggle />

          {/* زر التحديث */}
          <button
            type="button"
            className="btn btn-xs btn-secondary !px-2.5 !py-1"
            onClick={() => void refresh()}
            disabled={refreshing}
            title="تحديث البيانات"
          >
            {refreshing ? "..." : "↻"}
          </button>
        </div>
      </header>

      {/* أزرار التنقل بين الشاشات - شريط وسطي */}
      <nav className="flex items-center gap-1 px-4 py-2 border-b border-border-primary/50 bg-bg-secondary/40">
        <button
          type="button"
          onClick={() => {
            handleSelectAgent("ops");
            setActiveScreen("manager");
            if (!showChat) setShowChat(true);
          }}
          className={`btn btn-sm ${
            activeScreen === "manager"
              ? "btn-outline border-brand-primary text-brand-primary shadow-glow-cyan/20"
              : "btn-ghost text-fg-tertiary hover:text-fg-primary"
          }`}
          title="مديرة العمليات (نور)"
        >
          <span>👑</span>
          <span>نور</span>
        </button>

        <button
          type="button"
          onClick={() => {
            handleSelectAgent(lastNonManagerAgentId);
            setActiveScreen("last_agent");
            if (!showChat) setShowChat(true);
          }}
          className={`btn btn-sm ${
            activeScreen === "last_agent"
              ? "btn-outline border-brand-primary text-brand-primary shadow-glow-cyan/20"
              : "btn-ghost text-fg-tertiary hover:text-fg-primary"
          }`}
          title="شاشة الموظف النشط"
        >
          <span>💻</span>
          <span>{lastNonManagerAgentId === "sultan" ? "خليفة" : lastNonManagerAgentId}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveScreen("office")}
          className={`btn btn-sm ${
            activeScreen === "office"
              ? "btn-outline border-brand-primary text-brand-primary shadow-glow-cyan/20"
              : "btn-ghost text-fg-tertiary hover:text-fg-primary"
          }`}
          title="غرفة العمليات"
        >
          <span>🏢</span>
          <span>المكتب</span>
        </button>

        <button
          type="button"
          onClick={() => setShowChat(!showChat)}
          className={`btn btn-sm ${
            showChat
              ? "btn-outline border-brand-primary text-brand-primary shadow-glow-cyan/20"
              : "btn-ghost text-fg-tertiary hover:text-fg-primary"
          }`}
          title="الدردشة"
        >
          <span>💬</span>
          <span>{showChat ? "إخفاء" : "إظهار"}</span>
        </button>
      </nav>

      {/* منطقة المحتوى الرئيسية */}
      <div className="flex min-h-0 flex-1 gap-3 lg:flex">
        {/* المحتوى الرئيسي */}
        <div className={`flex flex-col gap-3 flex-1 min-w-0 ${showChat ? "lg:w-[70%]" : "lg:w-full"}`}>
          {activeScreen === "office" && (
            <>
              {/* غرفة العمليات والملخص التنفيذي - صف واحد */}
              <div className="grid gap-3 lg:grid-cols-12">
                <div className="min-h-0 lg:col-span-8">
                  <OfficeScene
                    state={state}
                    modelStatus={modelStatus}
                    selectedAgentId={selectedAgentId}
                    onSelectAgent={handleSelectAgent}
                    onOpenChat={(id) => {
                      handleSelectAgent(id);
                      setActiveScreen("office");
                      if (!showChat) setShowChat(true);
                    }}
                    onOpenComputer={(id) => {
                      handleSelectAgent(id);
                      setActiveScreen(id === "ops" ? "manager" : "last_agent");
                    }}
                  />
                </div>
                <div className="h-[320px] lg:col-span-4 lg:h-[320px]">
                  <BriefPanel
                    state={state}
                    modelStatus={modelStatus}
                    onChanged={refresh}
                    onNotify={notify}
                  />
                </div>
              </div>

              {/* صف الوارد والطلبات - عرض كامل */}
              <div className="grid gap-3 lg:grid-cols-12">
                <div className="h-[340px] lg:col-span-5">
                  <InboxPanel items={state.inbox} onChanged={refresh} onNotify={notify} />
                </div>
                <div className="h-[340px] lg:col-span-7">
                  <OrdersPanel orders={state.orders} approvals={state.approvals} onChanged={refresh} onNotify={notify} />
                </div>
              </div>
            </>
          )}

          {activeScreen === "manager" && (
            <div className="flex-1 min-h-0">
              <NourPanel state={state} onChanged={refresh} />
            </div>
          )}

          {activeScreen === "last_agent" && (
            <div className="flex-1 min-h-0">
              <KhalifaPanel state={state} onChanged={refresh} onNotify={notify} />
            </div>
          )}
        </div>

        {/* مستطيل الدردشة الجانبي */}
        {showChat && (
          <div className="hidden lg:flex lg:w-[30%] flex-col gap-3 min-h-[560px]">
            <ChatPanel
              agents={state.agents}
              refreshToken={refreshToken}
              initialAgentId={selectedAgentId}
              onChanged={refresh}
              onNotify={notify}
            />
          </div>
        )}
      </div>

      {/* الشريط السفلي - نظام الحالة */}
      <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 px-4 py-2 border-t border-border-primary/40 bg-bg-secondary/50 rounded-xl">
        <div className="flex items-center gap-2">
          <Led
            tone={
              modelStatus?.freellm.reachable
                ? "green"
                : modelStatus?.freellm.configured
                  ? "amber"
                  : "idle"
            }
          />
          <span className="font-semibold text-fg-secondary">FreeLLM:</span>
          <span className="text-fg-primary">
            {modelStatus?.freellm.configured
              ? modelStatus.freellm.reachable
                ? modelStatus.freellm.model
                : "غير متاح"
              : "غير مفعّل"}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-fg-secondary">Gemini:</span>
          <span className="text-fg-primary">{modelStatus?.gemini.configured ? modelStatus.gemini.model : "غير مفعّل"}</span>
          <span className="text-fg-secondary">Ollama:</span>
          <span className="text-fg-primary">
            {modelStatus?.ollama.reachable ? `${modelStatus.ollama.models.length} نماذج` : "غير متصل"}
          </span>
          <span className="font-bold text-brand-primary">النمط: {modelStatus?.mode ?? "mock"}</span>
        </div>
      </footer>

      {/* التنبيهات المنبثقة (Toasts) */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-[100] flex flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`pointer-events-auto toast ${
              toast.tone === "err" ? "toast-error" : "toast-success"
            } animate-in shadow-xl`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </main>
  );
}
