"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/DesignSystem";
import { Badge } from "@/components/ui/DesignSystem";
import { Led, statusLabel } from "@/components/ui/Pixel";
import type { Agent, OfficeState, ModelStatus } from "@/lib/types";
import { formatDateTimeAr as formatArabicDate } from "@/lib/utils";

interface OfficeSceneProps {
  state: OfficeState;
  modelStatus: ModelStatus | null;
  selectedAgentId: string;
  onSelectAgent: (agentId: string) => void;
  onOpenChat: (agentId: string) => void;
  onOpenComputer: (agentId: string) => void;
}

/* ========================================
   Professional Virtual Office - Mission Control Style
   ======================================== */

function MetricCard({ 
  label, 
  value, 
  icon, 
  trend, 
  trendUp = true,
  tone = "primary"
}: { 
  label: string; 
  value: string | number; 
  icon: string;
  trend?: string;
  trendUp?: boolean;
  tone?: "primary" | "success" | "warning" | "destructive";
}) {
  const toneColors = {
    primary: "text-brand-primary",
    success: "text-green-400",
    warning: "text-amber-400",
    destructive: "text-rose-400",
  };
  
  return (
    <Card className="relative overflow-hidden p-4 hover:shadow-xl transition-all duration-300 group">
      <div className="absolute inset-0 bg-gradient-to-br from-brand-primary/5 via-transparent to-brand-secondary/5 opacity-0 group-hover:opacity-100 transition-opacity" />
      <div className="relative flex items-start justify-between">
        <div>
          <p className="text-[11px] text-fg-tertiary uppercase tracking-wider font-medium">{label}</p>
          <p className="font-black text-3xl text-fg-primary mt-1">{value}</p>
          {trend && (
            <div className="flex items-center gap-1 mt-2">
              <span className={`text-[10px] font-semibold ${trendUp ? "text-green-400" : "text-rose-400"}`}>
                {trendUp ? "▲" : "▼"} {trend}
              </span>
              <span className="text-[10px] text-fg-tertiary">vs الأمس</span>
            </div>
          )}
        </div>
        <div className={`p-3 rounded-xl bg-${tone === "primary" ? "brand-primary" : tone === "success" ? "green-500" : tone === "warning" ? "amber-500" : "rose-500"}/10 text-${tone === "primary" ? "brand-primary" : tone === "success" ? "green-400" : tone === "warning" ? "amber-400" : "rose-400"}`}>
          <span className="text-2xl">{icon}</span>
        </div>
      </div>
      {/* Bottom accent line */}
      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-brand-primary/30 to-transparent" />
    </Card>
  );
}

function PipelineStage({ 
  title, 
  count, 
  icon, 
  color, 
  bgColor,
  description,
  items
}: {
  title: string;
  count: number;
  icon: string;
  color: string;
  bgColor: string;
  description: string;
  items: Array<{ id: string; label: string; meta: string; status: string }>;
}) {
  return (
    <Card className="flex-1 min-w-[200px] flex flex-col h-full">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className={`p-2 rounded-xl ${bgColor}`}>
              <span className="text-lg">{icon}</span>
            </div>
            <div>
              <h3 className="font-bold text-fg-primary text-sm">{title}</h3>
              <p className="text-[10px] text-fg-tertiary">{description}</p>
            </div>
          </div>
          <div className={`text-2xl font-black ${color}`}>{count}</div>
        </div>
      </CardHeader>
      <CardContent className="flex-1 p-0 overflow-hidden">
        <div className="h-full overflow-y-auto divide-y divide-border-primary/50">
          {items.length === 0 ? (
            <div className="p-4 text-center text-fg-tertiary text-sm">فارغ</div>
          ) : (
            items.slice(0, 8).map((item) => (
              <div 
                key={item.id} 
                className="px-4 py-2.5 hover:bg-bg-secondary transition-colors cursor-pointer border-l-2 border-transparent hover:border-l-brand-primary"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium text-sm text-fg-primary truncate">{item.label}</p>
                  <Badge variant="default" className="text-[9px]">{item.status}</Badge>
                </div>
                <p className="text-[10px] text-fg-tertiary mt-0.5 truncate">{item.meta}</p>
              </div>
            ))
          )}
          {items.length > 8 && (
            <div className="px-4 py-2 text-center text-[10px] text-fg-tertiary border-t divide-border-primary/50">
              +{items.length - 8} عناصر أخرى
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function TeamStatusGrid({ state, selectedAgentId, onSelectAgent, onOpenChat, onOpenComputer }: Omit<OfficeSceneProps, "modelStatus">) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-brand-primary/10 text-brand-primary">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
              </svg>
            </div>
            <h3 className="font-bold text-fg-primary">فريق العمليات</h3>
          </div>
          <Badge variant="default" className="text-[10px]">
            {state.agents.length} نشط
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-0">
          {state.agents.map((agent) => {
            const isOps = agent.id === "ops";
            const queue = isOps 
              ? state.inbox.filter(i => i.status === "new").length
              : state.approvals.filter(a => a.status === "pending").length;
            const status = agent.status === "working" ? "نشط" : agent.status === "waiting" ? "في الانتظار" : "غير نشط";
            const statusTone = agent.status === "working" ? "success" : agent.status === "waiting" ? "warning" : "default";
            
            return (
              <button
                key={agent.id}
                onClick={() => onSelectAgent(agent.id)}
                className={`relative p-4 hover:bg-bg-secondary transition-all duration-200 border-r border-b border-border-primary/50 ${
                  selectedAgentId === agent.id 
                    ? "bg-brand-primary/5 ring-2 ring-inset ring-brand-primary/20" 
                    : ""
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                      isOps 
                        ? "border-brand-primary/30 bg-brand-primary/10" 
                        : "border-brand-secondary/30 bg-brand-secondary/10"
                    }`}>
                      <span className="font-sans text-sm font-black text-brand-primary">
                        {isOps ? "ن" : "خ"}
                      </span>
                    </div>
                    <div>
                      <p className="font-semibold text-fg-primary text-sm">{agent.name}</p>
                      <p className="text-[10px] text-fg-tertiary">
                        {isOps ? "مديرة العمليات" : "تشغيل السلطان"}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Led tone={agent.status === "working" ? "green" : agent.status === "waiting" ? "amber" : "idle"} />
                    {queue > 0 && (
                      <Badge variant={statusTone} className="text-[9px] px-1.5 py-0.5">{queue}</Badge>
                    )}
                  </div>
                </div>
                
                <div className="mt-3 pt-3 border-t border-border-primary/50">
                  <p className="text-[11px] text-fg-secondary line-clamp-1 font-mono bg-bg-tertiary px-2 py-1.5 rounded">
                    {agent.currentTask || `الحالة: ${status}`}
                  </p>
                </div>

                <div className="flex items-center gap-2 mt-3 pt-3 border-t border-border-primary/50">
                  <button
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); onOpenChat(agent.id); }}
                    className="btn btn-xs btn-ghost flex-1 justify-center gap-1 text-[10px] opacity-0 group-hover:opacity-100 transition-opacity"
                    title="دردشة"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
                    </svg>
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); onOpenComputer(agent.id); }}
                    className="btn btn-xs btn-ghost flex-1 justify-center gap-1 text-[10px] opacity-0 group-hover:opacity-100 transition-opacity"
                    title="فتح المحطة"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 14h.01M4 19h16a2 2 0 002-2V5a2 2 0 00-2-2H4a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </button>
                </div>
              </button>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function SystemHealth({ modelStatus }: { modelStatus: ModelStatus | null }) {
  if (!modelStatus) return null;
  
  const healthItems = [
    { 
      label: "FreeLLM API", 
      status: modelStatus.freellm.reachable ? "connected" : modelStatus.freellm.configured ? "degraded" : "offline",
      detail: modelStatus.freellm.model,
      endpoint: modelStatus.freellm.baseUrl
    },
    { 
      label: "Gemini", 
      status: modelStatus.gemini.configured ? "connected" : "offline",
      detail: modelStatus.gemini.model,
      endpoint: "google.ai"
    },
    { 
      label: "Ollama Local", 
      status: modelStatus.ollama.reachable ? "connected" : "offline",
      detail: `${modelStatus.ollama.models.length} نماذج`,
      endpoint: modelStatus.ollama.url
    },
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <div className="p-2 rounded-xl bg-brand-secondary/10 text-brand-secondary">
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 3v2m6-2v2M9 19v2m6-2v2M5 9H3m2 6H3m18-6h-2m2 6h-2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z" />
            </svg>
          </div>
          <h3 className="font-bold text-fg-primary">صحة النظام</h3>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y divide-border-primary/50">
          {healthItems.map((item) => (
            <div key={item.label} className="px-4 py-3 hover:bg-bg-secondary transition-colors">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-2.5 h-2.5 rounded-full ${
                    item.status === "connected" ? "bg-green-400 shadow-glow-green" :
                    item.status === "degraded" ? "bg-amber-400 shadow-glow-amber" :
                    "bg-rose-400"
                  }`} />
                  <div>
                    <p className="font-medium text-sm text-fg-primary">{item.label}</p>
                    <p className="text-[10px] text-fg-tertiary">{item.endpoint}</p>
                  </div>
                </div>
                <div className="text-right">
                  <Badge 
                    variant={
                      item.status === "connected" ? "success" :
                      item.status === "degraded" ? "warning" : "error"
                    } 
                    className="text-[9px]"
                  >
                    {item.status === "connected" ? "متصل" : item.status === "degraded" ? "محدود" : "غير متصل"}
                  </Badge>
                  <p className="text-[10px] text-fg-tertiary mt-0.5 font-mono">{item.detail}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
        
        <div className="p-3 border-t border-border-primary/50">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-fg-tertiary">النمط الحالي:</span>
            <Badge variant="primary" className="font-medium">
              {modelStatus.mode}
            </Badge>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function LiveFeed({ state }: { state: OfficeState }) {
  const recentActivity = [
    ...state.orders
      .filter(o => o.status === "injected")
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 3)
      .map(o => ({
        type: "injected",
        icon: "✅",
        title: `طلب محقون: ${o.erpOrderId || o.serial || o.id.slice(0,8)}`,
        time: o.updatedAt,
        meta: `${o.brand} • ${o.deviceType}`,
        tone: "success" as const,
      })),
    ...state.inbox
      .filter(i => i.status === "processed")
      .sort((a, b) => new Date(b.processedAt || a.createdAt).getTime() - new Date(a.processedAt || a.createdAt).getTime())
      .slice(0, 2)
      .map(i => ({
        type: "processed",
        icon: "⚙️",
        title: `رسالة معالجة: ${i.id.slice(0,8)}`,
        time: i.processedAt || i.createdAt,
        meta: i.structured?.[0]?.casNumber ? `CAS: ${i.structured[0].casNumber}` : "تحليل مكتمل",
        tone: "primary" as const,
      })),
    ...state.approvals
      .filter(a => a.status === "approved")
      .sort((a, b) => new Date(b.decidedAt || a.createdAt).getTime() - new Date(a.decidedAt || a.createdAt).getTime())
      .slice(0, 2)
      .map(a => ({
        type: "approved",
        icon: "🛡️",
        title: `موافقة: ${a.orderId ? a.orderId.slice(0,8) : a.id.slice(0,8)}`,
        time: a.decidedAt || a.createdAt,
        meta: "تمت الموافقة والتحويل لـ ERP",
        tone: "success" as const,
      })),
  ].sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime()).slice(0, 6);

  return (
    <Card className="flex-1 min-h-[200px] overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-green-500/10 text-green-400">
              <svg className="w-5 h-5 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <h3 className="font-bold text-fg-primary">البث المباشر</h3>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-fg-tertiary">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
            </span>
            <span>مباشر</span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="h-[200px] overflow-y-auto divide-y divide-border-primary/50">
          {recentActivity.length === 0 ? (
            <div className="h-full flex items-center justify-center text-fg-tertiary text-sm">في انتظار النشاط...</div>
          ) : (
            recentActivity.map((activity, idx) => (
              <div key={idx} className="px-4 py-3 hover:bg-bg-secondary transition-colors">
                <div className="flex items-start gap-3">
                  <div className={`flex-shrink-0 p-1.5 rounded-lg bg-${activity.tone === "success" ? "green-500" : "brand-primary"}/10 text-${activity.tone === "success" ? "green-400" : "brand-primary"}`}>
                    <span className="text-base">{activity.icon}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-fg-primary truncate">{activity.title}</p>
                    <p className="text-[10px] text-fg-tertiary mt-0.5 truncate">{activity.meta}</p>
                  </div>
                  <time className="flex-shrink-0 text-[10px] text-fg-tertiary whitespace-nowrap">
                    {formatArabicDate(activity.time)}
                  </time>
                </div>
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function OfficeScene({ state, modelStatus, selectedAgentId, onSelectAgent, onOpenChat, onOpenComputer }: OfficeSceneProps) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const stats = {
    newInbox: state.inbox.filter(i => i.status === "new").length,
    needsReview: state.orders.filter(o => o.status === "needs_review").length,
    pendingApprovals: state.approvals.filter(a => a.status === "pending").length,
    ordersToday: state.orders.filter(o => new Date(o.createdAt) >= today).length,
    injectedToday: state.orders.filter(o => o.status === "injected" && new Date(o.updatedAt) >= today).length,
    processing: state.orders.filter(o => o.status === "injecting").length,
    autoInjected: state.orders.filter(o => o.autoApprove && o.status === "injected" && new Date(o.updatedAt) >= today).length,
    manualInjected: state.orders.filter(o => !o.autoApprove && o.status === "injected" && new Date(o.updatedAt) >= today).length,
  };

  // Pipeline data
  const pipelineStages = [
    {
      title: "📥 الوارد الجديد",
      count: stats.newInbox,
      icon: "📥",
      color: "text-amber-400",
      bgColor: "bg-amber-500/10",
      description: "رسائل تنتظر المعالجة",
      items: state.inbox.filter(i => i.status === "new").slice(0, 8).map(i => ({
        id: i.id,
        label: `#${i.id.slice(0,8)}`,
        meta: i.rawText?.slice(0, 40) || "لا يوجد نص",
        status: "جديد"
      }))
    },
    {
      title: "🧾 تحتاج مراجعة",
      count: stats.needsReview,
      icon: "🧾",
      color: "text-amber-400",
      bgColor: "bg-amber-500/10",
      description: "طلبات تحتاج قرار",
      items: state.orders.filter(o => o.status === "needs_review").slice(0, 8).map(o => ({
        id: o.id,
        label: o.erpOrderId || o.serial || o.id.slice(0,8),
        meta: `${o.brand} • ${o.deviceType}`,
        status: "مراجعة"
      }))
    },
    {
      title: "🛡️ موافقات معلقة",
      count: stats.pendingApprovals,
      icon: "🛡️",
      color: "text-rose-400",
      bgColor: "bg-rose-500/10",
      description: "بانتظار اعتماد المدير",
      items: state.approvals.filter(a => a.status === "pending").slice(0, 8).map(a => ({
        id: a.id,
        label: a.orderId ? a.orderId.slice(0,8) : a.id.slice(0,8),
        meta: `النوع: ${a.type}`,
        status: "معلق"
      }))
    },
    {
      title: "⚙️ قيد الحقن",
      count: stats.processing,
      icon: "⚙️",
      color: "text-brand-primary",
      bgColor: "bg-brand-primary/10",
      description: "يرسل إلى ERP حالياً",
      items: state.orders.filter(o => o.status === "injecting").slice(0, 8).map(o => ({
        id: o.id,
        label: o.erpOrderId || o.serial || o.id.slice(0,8),
        meta: `${o.brand} • ${o.deviceType}`,
        status: "حقن..."
      }))
    },
    {
      title: "✅ محقون اليوم",
      count: stats.injectedToday,
      icon: "✅",
      color: "text-green-400",
      bgColor: "bg-green-500/10",
      description: `${stats.autoInjected} تلقائي • ${stats.manualInjected} يدوي`,
      items: state.orders.filter(o => o.status === "injected" && new Date(o.updatedAt) >= today).slice(0, 8).map(o => ({
        id: o.id,
        label: o.erpOrderId || o.serial || o.id.slice(0,8),
        meta: `${o.brand} • ${o.deviceType}`,
        status: o.autoApprove ? "🤖 تلقائي" : "👤 يدوي"
      }))
    },
  ];

  return (
    <div className="flex flex-col gap-4 h-full min-h-[700px]">
      {/* Header Bar - Mission Control Title */}
      <div className="flex items-center justify-between px-4 py-3 bg-bg-secondary/50 backdrop-blur border border-border-primary/50 rounded-xl">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-gradient-to-br from-brand-primary to-brand-secondary">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
            </svg>
          </div>
          <div>
            <h1 className="font-black text-lg text-fg-primary tracking-tight">غرفة عمليات السلطان</h1>
            <p className="text-[11px] text-fg-tertiary">مركز التحكم الافتراضي • Messenger → استخراج → مراجعة → ERP</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-right">
          <div className="text-[11px] text-fg-tertiary">آخر تحديث</div>
          <div className="font-mono text-sm text-fg-primary font-medium">
            {new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </div>
        </div>
      </div>

      {/* Key Metrics Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <MetricCard label="📥 وارد جديد" value={stats.newInbox} icon="📥" tone={stats.newInbox > 0 ? "warning" : "success"} trend={stats.newInbox > 0 ? `${stats.newInbox} عنصر` : undefined} />
        <MetricCard label="🧾 تحتاج مراجعة" value={stats.needsReview} icon="🧾" tone={stats.needsReview > 0 ? "warning" : "success"} />
        <MetricCard label="🛡️ موافقات معلقة" value={stats.pendingApprovals} icon="🛡️" tone={stats.pendingApprovals > 0 ? "destructive" : "success"} />
        <MetricCard label="📊 طلبات اليوم" value={stats.ordersToday} icon="📊" tone="primary" />
        <MetricCard label="✅ محقون اليوم" value={stats.injectedToday} icon="✅" tone="success" trend={`+${stats.autoInjected} تلقائي`} trendUp={true} />
        <MetricCard label="⚙️ قيد المعالجة" value={stats.processing} icon="⚙️" tone="primary" />
      </div>

      {/* Main Grid - Pipeline + Side Panels */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* Pipeline Flow - 8 cols */}
        <div className="lg:col-span-8 space-y-3 min-w-0">
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {pipelineStages.map((stage) => (
              <PipelineStage key={stage.title} {...stage} />
            ))}
          </div>
        </div>

        {/* Side Panel - 4 cols */}
        <div className="lg:col-span-4 space-y-3 min-w-0">
          {/* Team Status */}
          <TeamStatusGrid 
            state={state} 
            selectedAgentId={selectedAgentId} 
            onSelectAgent={onSelectAgent}
            onOpenChat={onOpenChat}
            onOpenComputer={onOpenComputer}
          />
          
          {/* System Health */}
          <SystemHealth modelStatus={modelStatus} />
          
          {/* Live Feed */}
          <LiveFeed state={state} />
        </div>
      </div>
    </div>
  );
}