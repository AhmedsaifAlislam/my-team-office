"use client";

import { useState, useEffect, useCallback } from "react";
import { Card, CardHeader, CardTitle, CardContent, Badge, Button, Avatar } from "@/components/ui/DesignSystem";
import type { OfficeAgentItem } from "@/components/office/OfficeMap";

export interface OfficeWindow {
  id: string;
  title: string;
  icon: string;
  description: string;
  component: React.ReactNode;
  defaultVisible: boolean;
  defaultOrder: number;
}

export interface WindowState {
  visible: boolean;
  order: number;
  collapsed: boolean;
}

const STORAGE_PREFIX = "agent-office-windows-";

function getStorageKey(agentId: string): string {
  return `${STORAGE_PREFIX}${agentId}`;
}

function loadWindowStates(agentId: string): Record<string, WindowState> {
  if (typeof window === "undefined") return {};
  try {
    const stored = localStorage.getItem(getStorageKey(agentId));
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
}

function saveWindowStates(agentId: string, states: Record<string, WindowState>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(agentId), JSON.stringify(states));
  } catch {
    // Ignore storage errors
  }
}

// Generate sample data for each agent's windows
function getAgentWindows(agent: OfficeAgentItem): OfficeWindow[] {
  const baseWindows: OfficeWindow[] = [
    {
      id: "quick-actions",
      title: "الإجراءات السريعة",
      icon: "⚡",
      description: "أهم الإجراءات السريعة للوصول المباشر",
      component: <QuickActionsWindow agent={agent} />,
      defaultVisible: true,
      defaultOrder: 0,
    },
    {
      id: "stats-overview",
      title: "نظرة عامة على الإحصائيات",
      icon: "📊",
      description: "مؤشرات الأداء والطاقة والحالة الحالية",
      component: <StatsOverviewWindow agent={agent} />,
      defaultVisible: true,
      defaultOrder: 1,
    },
  ];

  // Role-specific windows
  switch (agent.id) {
    case "agent-nour": // ops_lead - قائدة العمليات
      return [
        ...baseWindows,
        {
          id: "priorities",
          title: "الأولويات والمهام المعلقة",
          icon: "🎯",
          description: "المهام ذات الأولوية العالية والمهام المعلقة",
          component: <PrioritiesWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 2,
        },
        {
          id: "pending-proposals",
          title: "المقترحات المنتظرة",
          icon: "📋",
          description: "مقترحات تحتاج لمراجعة أو موافقة",
          component: <PendingProposalsWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 3,
        },
        {
          id: "team-status",
          title: "حالة الفريق",
          icon: "👥",
          description: "نظرة سريعة على حالة جميع الموظفين",
          component: <TeamStatusWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 4,
        },
      ];

    case "agent-khalifa": // elaraby_sys - مهندس الأنظمة
      return [
        ...baseWindows,
        {
          id: "paths-tracking",
          title: "تتبع المسارات",
          icon: "🛤️",
          description: "مسارات النظام النشطة والمعلقة",
          component: <PathsTrackingWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 2,
        },
        {
          id: "sync-injection",
          title: "المزامنة والحقن",
          icon: "🔄",
          description: "عمليات المزامنة والحقن الجارية",
          component: <SyncInjectionWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 3,
        },
        {
          id: "blockers",
          title: "التعثرات والعقبات",
          icon: "🚧",
          description: "العقبات التقنية التي تحتاج حل",
          component: <BlockersWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 4,
        },
      ];

    case "agent-zein": // idea_scout - كشافة الأفكار
      return [
        ...baseWindows,
        {
          id: "idea-screening",
          title: "غربلة الأفكار الجديدة",
          icon: "💡",
          description: "الأفكار الواردة والجديدة قيد التقييم",
          component: <IdeaScreeningWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 2,
        },
        {
          id: "tool-recommendations",
          title: "ترشيح الأدوات",
          icon: "🔧",
          description: "أدوات وتقنيات مقترحة للتبني",
          component: <ToolRecommendationsWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 3,
        },
        {
          id: "research-notes",
          title: "ملاحظات البحث",
          icon: "📝",
          description: "نتائج البحث والتحليلات",
          component: <ResearchNotesWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 4,
        },
      ];

    case "agent-momen": // app_auditor - مدقق التطبيقات
      return [
        ...baseWindows,
        {
          id: "apps-audit",
          title: "فحص التطبيقات (للقراءة فقط)",
          icon: "🔍",
          description: "استعراض تطبيقات Apps والملاحظات المكتشفة",
          component: <AppsAuditWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 2,
        },
        {
          id: "projects-review",
          title: "مراجعة المشاريع",
          icon: "📁",
          description: "المشاريع قيد المراجعة والتدقيق",
          component: <ProjectsReviewWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 3,
        },
        {
          id: "audit-findings",
          title: "النتائج والملاحظات",
          icon: "📋",
          description: "الملاحظات والنتائج من عمليات التدقيق",
          component: <AuditFindingsWindow agent={agent} />,
          defaultVisible: true,
          defaultOrder: 4,
        },
      ];

    default:
      return baseWindows;
  }
}

// Window Components
function QuickActionsWindow({ agent }: { agent: OfficeAgentItem }) {
  const actions = [
    { label: "فتح محادثة", action: "chat", icon: "💬" },
    { label: "تغيير المنطقة", action: "zone", icon: "📍" },
    { label: "عرض النشاط", action: "activity", icon: "📋" },
    { label: "تحديث البيانات", action: "refresh", icon: "🔄" },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {actions.map((action) => (
        <Button
          key={action.action}
          variant="ghost"
          size="sm"
          className="h-20 flex flex-col gap-1 justify-center text-xs"
        >
          <span className="text-2xl">{action.icon}</span>
          <span>{action.label}</span>
        </Button>
      ))}
    </div>
  );
}

function StatsOverviewWindow({ agent }: { agent: OfficeAgentItem }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="الطاقة" value={`${agent.energy}%`} color="emerald" icon="⚡" />
        <StatCard label="المعنويات" value={`${agent.morale}%`} color="amber" icon="💪" />
        <StatCard label="الحالة" value={agent.status} color="blue" icon="📍" />
      </div>
      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border-primary">
        <StatCard label="الموديل" value={agent.modelId.split("/").pop() ?? agent.modelId} color="purple" icon="🤖" />
        <StatCard label="المنطقة" value={agent.zone} color="cyan" icon="🏢" />
      </div>
    </div>
  );
}

function StatCard({ label, value, color, icon }: { label: string; value: string; color: string; icon: string }) {
  const colorMap: Record<string, string> = {
    emerald: "bg-emerald-500/10 border-emerald-500/20 text-emerald-400",
    amber: "bg-amber-500/10 border-amber-500/20 text-amber-400",
    blue: "bg-blue-500/10 border-blue-500/20 text-blue-400",
    purple: "bg-purple-500/10 border-purple-500/20 text-purple-400",
    cyan: "bg-cyan-500/10 border-cyan-500/20 text-cyan-400",
  };

  return (
    <div className={`p-3 rounded-xl border ${colorMap[color] ?? colorMap.blue}`}>
      <div className="flex items-center justify-between">
        <span className="text-2xl">{icon}</span>
        <span className="text-xs font-medium">{label}</span>
      </div>
      <p className="text-lg font-bold mt-1 text-fg-primary">{value}</p>
    </div>
  );
}

// نور - قائدة العمليات
function PrioritiesWindow({ agent }: { agent: OfficeAgentItem }) {
  const priorities = [
    { id: 1, title: "مراجعة مقترحات التوظيف", status: "high", due: "اليوم" },
    { id: 2, title: "تخطيط سبرينت الأسبوع القادم", status: "high", due: "غداً" },
    { id: 3, title: "معالجة تقارير الأداء", status: "medium", due: "الأسبوع" },
    { id: 4, title: "تنسيق اجتماع مجلس الإدارة", status: "low", due: "قريباً" },
  ];

  return (
    <div className="space-y-2">
      {priorities.map((p) => (
        <div
          key={p.id}
          className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50 flex items-center justify-between gap-2"
        >
          <div className="flex-1 min-w-0">
            <p className="font-medium text-sm truncate">{p.title}</p>
            <p className="text-[11px] text-fg-tertiary">موعد التسليم: {p.due}</p>
          </div>
          <Badge variant={p.status === "high" ? "error" : p.status === "medium" ? "warning" : "info"} size="sm">
            {p.status === "high" ? "عاجل" : p.status === "medium" ? "مهم" : "عادي"}
          </Badge>
        </div>
      ))}
    </div>
  );
}

function PendingProposalsWindow({ agent }: { agent: OfficeAgentItem }) {
  const proposals = [
    { id: 1, title: "مقترح ميزانية Q3", from: "قسم المالية", status: "مراجعة" },
    { id: 2, title: "تحديث سياسة العمل عن بعد", from: "الموارد البشرية", status: "انتظار موافقة" },
    { id: 3, title: "اقتناء أدوات تطوير جديدة", from: "فريق الهندسة", status: "مراجعة تقنية" },
  ];

  return (
    <div className="space-y-2">
      {proposals.map((p) => (
        <div
          key={p.id}
          className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50"
        >
          <p className="font-medium text-sm">{p.title}</p>
          <p className="text-[11px] text-fg-tertiary mt-0.5">من: {p.from}</p>
          <Badge variant="processing" size="sm" className="mt-1">{p.status}</Badge>
        </div>
      ))}
    </div>
  );
}

function TeamStatusWindow({ agent }: { agent: OfficeAgentItem }) {
  const team = [
    { name: "نور", role: "قائدة العمليات", status: "working", color: "#8b5cf6" },
    { name: "خليفة", role: "مهندس الأنظمة", status: "working", color: "#06b6d4" },
    { name: "زين", role: "كشافة الأفكار", status: "chilling", color: "#f59e0b" },
    { name: "مؤمن", role: "مدقق التطبيقات", status: "idle", color: "#22c55e" },
  ];

  return (
    <div className="space-y-2">
      {team.map((m) => (
        <div key={m.name} className="flex items-center gap-3 p-2 rounded-lg bg-bg-tertiary/50">
          <Avatar size="sm" fallback={m.name.charAt(0)} style={{ backgroundColor: m.color + "20" }} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{m.name}</p>
            <p className="text-[11px] text-fg-tertiary">{m.role}</p>
          </div>
          <Badge
            variant={m.status === "working" ? "success" : m.status === "chilling" ? "info" : "default"}
            size="sm"
            dot
          >
            {m.status === "working" ? "يعمل" : m.status === "chilling" ? "استراحة" : "انتظار"}
          </Badge>
        </div>
      ))}
    </div>
  );
}

// خليفة - مهندس الأنظمة
function PathsTrackingWindow({ agent }: { agent: OfficeAgentItem }) {
  const paths = [
    { name: "مسار المزامنة الرئيسية", status: "active", progress: 75 },
    { name: "مسار نشر الإنتاج", status: "pending", progress: 0 },
    { name: "مسار النسخ الاحتياطي", status: "completed", progress: 100 },
    { name: "مسار مراقبة الصحة", status: "active", progress: 45 },
  ];

  return (
    <div className="space-y-3">
      {paths.map((p) => (
        <div key={p.name} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-center justify-between mb-2">
            <p className="font-medium text-sm">{p.name}</p>
            <Badge
              variant={p.status === "active" ? "success" : p.status === "completed" ? "info" : "default"}
              size="sm"
            >
              {p.status === "active" ? "نشط" : p.status === "completed" ? "مكتمل" : "معلق"}
            </Badge>
          </div>
          <div className="h-2 bg-ink-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-primary transition-all duration-300"
              style={{ width: `${p.progress}%` }}
            />
          </div>
          <p className="text-[11px] text-fg-tertiary mt-1 text-right">{p.progress}%</p>
        </div>
      ))}
    </div>
  );
}

function SyncInjectionWindow({ agent }: { agent: OfficeAgentItem }) {
  const operations = [
    { type: "مزامنة", target: "قاعدة البيانات الرئيسية", status: "جارية", time: "منذ 5 د" },
    { type: "حَقن", target: "خدمة الإشعارات", status: "مكتملة", time: "منذ 12 د" },
    { type: "مزامنة", target: "ذاكرة التخزين المؤقت", status: "فشلت", time: "منذ 45 د" },
  ];

  return (
    <div className="space-y-2">
      {operations.map((op, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-center justify-between">
            <Badge variant={op.type === "مزامنة" ? "primary" : "khalifa"} size="sm">
              {op.type}
            </Badge>
            <Badge
              variant={
                op.status === "جارية" ? "processing" :
                op.status === "مكتملة" ? "success" : "error"
              }
              size="sm"
            >
              {op.status}
            </Badge>
          </div>
          <p className="text-sm text-fg-secondary mt-1">{op.target}</p>
          <p className="text-[11px] text-fg-tertiary mt-0.5">{op.time}</p>
        </div>
      ))}
    </div>
  );
}

function BlockersWindow({ agent }: { agent: OfficeAgentItem }) {
  const blockers = [
    { id: 1, title: "فشل نشر خدمة المصادقة", severity: "high", since: "ساعتين" },
    { id: 2, title: "بطء استجابة API المدفوعات", severity: "medium", since: "يوم واحد" },
    { id: 3, title: "تنبيه سعة التخزين", severity: "low", since: "3 أيام" },
  ];

  return (
    <div className="space-y-2">
      {blockers.map((b) => (
        <div
          key={b.id}
          className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50 border-l-4"
          style={{ borderLeftColor: b.severity === "high" ? "#ef4444" : b.severity === "medium" ? "#f59e0b" : "#22c55e" }}
        >
          <p className="font-medium text-sm">{b.title}</p>
          <div className="flex items-center gap-2 mt-1">
            <Badge
              variant={b.severity === "high" ? "error" : b.severity === "medium" ? "warning" : "info"}
              size="sm"
            >
              {b.severity === "high" ? "حرج" : b.severity === "medium" ? "متوسط" : "منخفض"}
            </Badge>
            <span className="text-[11px] text-fg-tertiary">منذ {b.since}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

// زين - كشافة الأفكار
function IdeaScreeningWindow({ agent }: { agent: OfficeAgentItem }) {
  const ideas = [
    { title: "نظام مكافآت بالعملات الرقمية", score: 87, status: "واعد" },
    { title: "أتمتة التقارير بالذكاء الاصطناعي", score: 92, status: "مقبول" },
    { title: "واجهة صوتية للمكتب", score: 65, status: "قيد الدراسة" },
    { title: "نظام شارات الإنجاز", score: 78, status: "واعد" },
  ];

  return (
    <div className="space-y-2">
      {ideas.map((idea, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm">{idea.title}</p>
              <Badge variant={idea.status === "مقبول" ? "success" : "processing"} size="sm" className="mt-1">
                {idea.status}
              </Badge>
            </div>
            <div className="text-right">
              <p className="text-2xl font-bold text-brand-primary">{idea.score}</p>
              <p className="text-[10px] text-fg-tertiary">/100</p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function ToolRecommendationsWindow({ agent }: { agent: OfficeAgentItem }) {
  const tools = [
    { name: "Cursor AI", category: "محرر كود", reason: "إكمال ذكي وسريع", status: "مقترح" },
    { name: "Linear", category: "إدارة مهام", reason: "سير عمل نظيف للفريق", status: "قيد التقييم" },
    { name: "Turso", category: "قاعدة بيانات", reason: "SQLite على الحافة", status: "مقبول" },
    { name: "Trigger.dev", category: "مهام خلفية", reason: "بديل موثوق للوظائف المجدولة", status: "مقترح" },
  ];

  return (
    <div className="space-y-2">
      {tools.map((t, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-medium text-sm">{t.name}</p>
              <p className="text-[11px] text-fg-tertiary">{t.category} • {t.reason}</p>
            </div>
            <Badge
              variant={t.status === "مقبول" ? "success" : t.status === "مقترح" ? "primary" : "processing"}
              size="sm"
            >
              {t.status}
            </Badge>
          </div>
        </div>
      ))}
    </div>
  );
}

function ResearchNotesWindow({ agent }: { agent: OfficeAgentItem }) {
  const notes = [
    { title: "تحليل أداء النماذج المفتوحة", date: "2024-01-15", tags: ["LLM", "Benchmark"] },
    { title: "دراسة تجربة المستخدم للمنصات المنافسة", date: "2024-01-12", tags: ["UX", "Competitive"] },
    { title: "تقرير جدوى النشر على الحافة", date: "2024-01-10", tags: ["Edge", "Infrastructure"] },
  ];

  return (
    <div className="space-y-2">
      {notes.map((n, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <p className="font-medium text-sm">{n.title}</p>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <span className="text-[11px] text-fg-tertiary">{n.date}</span>
            {n.tags.map((tag) => (
              <Badge key={tag} variant="office" size="sm">{tag}</Badge>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// مؤمن - مدقق التطبيقات
function AppsAuditWindow({ agent }: { agent: OfficeAgentItem }) {
  const apps = [
    { name: "MY TEAM Office", status: "صحي", issues: 0, lastCheck: "منذ ساعة" },
    { name: "Dashboard Analytics", status: "تحذير", issues: 2, lastCheck: "منذ 3 ساعات" },
    { name: "Bridge Service", status: "حرج", issues: 1, lastCheck: "منذ 30 دقيقة" },
    { name: "Auth Service", status: "صحي", issues: 0, lastCheck: "منذ 2 ساعة" },
  ];

  return (
    <div className="space-y-2">
      {apps.map((app, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-center justify-between">
            <p className="font-medium text-sm">{app.name}</p>
            <Badge
              variant={app.status === "صحي" ? "success" : app.status === "تحذير" ? "warning" : "error"}
              size="sm"
            >
              {app.status}
            </Badge>
          </div>
          <div className="flex items-center gap-3 mt-2 text-[11px] text-fg-tertiary">
            <span>🐛 {app.issues} مشاكل</span>
            <span>🕐 {app.lastCheck}</span>
            <Badge variant="default" size="sm">قراءة فقط</Badge>
          </div>
        </div>
      ))}
    </div>
  );
}

function ProjectsReviewWindow({ agent }: { agent: OfficeAgentItem }) {
  const projects = [
    { name: "إعادة هيكلة API", progress: 65, status: "قيد المراجعة" },
    { name: "نظام الإشعارات الجديد", progress: 30, status: "مخطط" },
    { name: "تحسين أداء قاعدة البيانات", progress: 90, status: "جاهز للنشر" },
  ];

  return (
    <div className="space-y-3">
      {projects.map((p, i) => (
        <div key={i} className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
          <div className="flex items-center justify-between mb-2">
            <p className="font-medium text-sm">{p.name}</p>
            <Badge variant={p.status === "جاهز للنشر" ? "success" : p.status === "قيد المراجعة" ? "processing" : "info"} size="sm">
              {p.status}
            </Badge>
          </div>
          <div className="h-2 bg-ink-800 rounded-full overflow-hidden">
            <div className="h-full bg-brand-primary transition-all duration-300" style={{ width: `${p.progress}%` }} />
          </div>
          <p className="text-[11px] text-fg-tertiary mt-1 text-right">{p.progress}% مكتمل</p>
        </div>
      ))}
    </div>
  );
}

function AuditFindingsWindow({ agent }: { agent: OfficeAgentItem }) {
  const findings = [
    { severity: "حرج", title: "تسريب ذاكرة في خدمة الجسر", component: "Bridge Service", date: "اليوم" },
    { severity: "متوسط", title: "فهرس مفقود في جدول الأنشطة", component: "Database", date: "أمس" },
    { severity: "منخفض", title: "متغير بيئة غير مستخدم", component: "Auth Service", date: "قبل 3 أيام" },
  ];

  return (
    <div className="space-y-2">
      {findings.map((f, i) => (
        <div
          key={i}
          className="p-3 rounded-lg border border-border-primary bg-bg-tertiary/50 border-l-4"
          style={{ borderLeftColor: f.severity === "حرج" ? "#ef4444" : f.severity === "متوسط" ? "#f59e0b" : "#22c55e" }}
        >
          <p className="font-medium text-sm">{f.title}</p>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <Badge
              variant={f.severity === "حرج" ? "error" : f.severity === "متوسط" ? "warning" : "info"}
              size="sm"
            >
              {f.severity}
            </Badge>
            <span className="text-[11px] text-fg-tertiary">{f.component}</span>
            <span className="text-[11px] text-fg-tertiary">{f.date}</span>
            <Badge variant="default" size="sm">قراءة فقط</Badge>
          </div>
        </div>
      ))}
    </div>
  );
}

// Main Office Windows Component
export function AgentOfficeWindows({ agent }: { agent: OfficeAgentItem }) {
  const [windowStates, setWindowStates] = useState<Record<string, WindowState>>({});
  const [initialized, setInitialized] = useState(false);

  const windows = getAgentWindows(agent);

  // Initialize from localStorage
  useEffect(() => {
    const stored = loadWindowStates(agent.id);
    const initialStates: Record<string, WindowState> = {};
    
    windows.forEach((w) => {
      initialStates[w.id] = {
        visible: stored[w.id]?.visible ?? w.defaultVisible,
        order: stored[w.id]?.order ?? w.defaultOrder,
        collapsed: stored[w.id]?.collapsed ?? false,
      };
    });
    
    setWindowStates(initialStates);
    setInitialized(true);
  }, [agent.id, windows]);

  // Save to localStorage whenever states change
  useEffect(() => {
    if (initialized) {
      saveWindowStates(agent.id, windowStates);
    }
  }, [agent.id, windowStates, initialized]);

  const toggleVisibility = useCallback((windowId: string) => {
    setWindowStates((prev) => ({
      ...prev,
      [windowId]: { ...prev[windowId], visible: !prev[windowId].visible },
    }));
  }, []);

  const toggleCollapsed = useCallback((windowId: string) => {
    setWindowStates((prev) => ({
      ...prev,
      [windowId]: { ...prev[windowId], collapsed: !prev[windowId].collapsed },
    }));
  }, []);

  const moveUp = useCallback((windowId: string) => {
    setWindowStates((prev) => {
      const current = prev[windowId];
      if (!current || current.order === 0) return prev;
      
      const newOrder = current.order - 1;
      const otherId = Object.entries(prev).find(([_, v]) => v.order === newOrder)?.[0];
      
      const next = { ...prev };
      next[windowId] = { ...current, order: newOrder };
      if (otherId) {
        next[otherId] = { ...next[otherId], order: current.order };
      }
      return next;
    });
  }, []);

  const moveDown = useCallback((windowId: string) => {
    setWindowStates((prev) => {
      const current = prev[windowId];
      const maxOrder = Math.max(...Object.values(prev).map((v) => v.order));
      if (!current || current.order === maxOrder) return prev;
      
      const newOrder = current.order + 1;
      const otherId = Object.entries(prev).find(([_, v]) => v.order === newOrder)?.[0];
      
      const next = { ...prev };
      next[windowId] = { ...current, order: newOrder };
      if (otherId) {
        next[otherId] = { ...next[otherId], order: current.order };
      }
      return next;
    });
  }, []);

  const resetToDefaults = useCallback(() => {
    const defaults: Record<string, WindowState> = {};
    windows.forEach((w) => {
      defaults[w.id] = {
        visible: w.defaultVisible,
        order: w.defaultOrder,
        collapsed: false,
      };
    });
    setWindowStates(defaults);
  }, [windows]);

  // Sort windows by order
  const sortedWindows = [...windows].sort((a, b) => 
    (windowStates[a.id]?.order ?? a.defaultOrder) - (windowStates[b.id]?.order ?? b.defaultOrder)
  );

  const visibleWindows = sortedWindows.filter((w) => windowStates[w.id]?.visible ?? w.defaultVisible);
  const hiddenWindows = sortedWindows.filter((w) => !(windowStates[w.id]?.visible ?? w.defaultVisible));

  if (!initialized) {
    return (
      <Card variant="outlined" className="animate-pulse-slow">
        <CardContent className="space-y-4 p-4">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-32 bg-bg-tertiary/50 rounded-lg border border-border-primary" />
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 p-3 rounded-lg border border-border-primary bg-bg-tertiary/50">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-fg-secondary">نوافذ المكتب</span>
          <Badge variant="office" size="sm">{visibleWindows.length} مرئية</Badge>
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" onClick={resetToDefaults} title="إعادة تعيين للترتيب الافتراضي">
            ↺
          </Button>
        </div>
      </div>

      {/* Visible Windows */}
      <div className="space-y-3" id="office-windows-container">
        {visibleWindows.length === 0 ? (
          <div className="text-center py-8 text-fg-tertiary">
            <p className="text-sm">لا توجد نوافذ مرئية</p>
            <p className="text-[11px] mt-1">استخدم القائمة أدناه لإظهار النوافذ</p>
          </div>
        ) : (
          visibleWindows.map((window) => {
            const state = windowStates[window.id] ?? { visible: true, order: window.defaultOrder, collapsed: false };
            return (
              <div
                key={window.id}
                className="relative"
                data-window-id={window.id}
              >
                <Card variant="outlined" className="overflow-hidden">
                  <CardHeader className="flex items-center justify-between p-3 bg-bg-tertiary/50 border-b border-border-primary">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-lg">{window.icon}</span>
                      <CardTitle className="text-sm truncate">{window.title}</CardTitle>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleCollapsed(window.id)}
                        title={state.collapsed ? "توسيع" : "طي"}
                        className="p-1"
                      >
                        {state.collapsed ? (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                          </svg>
                        ) : (
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => moveUp(window.id)}
                        disabled={state.order === 0}
                        title="رفع لأعلى"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 10l7-7m0 0l7 7m-7-7v18" />
                        </svg>
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => moveDown(window.id)}
                        disabled={state.order === Math.max(...Object.values(windowStates).map((v) => v.order))}
                        title="خفض لأسفل"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 14l-7 7m0 0l-7-7m7 7V3" />
                        </svg>
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => toggleVisibility(window.id)}
                        title="إخفاء النافذة"
                        className="p-1"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </Button>
                    </div>
                  </CardHeader>
                  {!state.collapsed && (
                    <CardContent className="p-3">
                      {window.component}
                    </CardContent>
                  )}
                </Card>
              </div>
            );
          })
        )}
      </div>

      {/* Hidden Windows Panel */}
      {hiddenWindows.length > 0 && (
        <details className="group">
          <summary className="flex items-center justify-between p-3 rounded-lg border border-border-primary bg-bg-tertiary/50 cursor-pointer">
            <div className="flex items-center gap-2">
              <span className="text-lg">📦</span>
              <span className="text-sm font-medium text-fg-secondary">نوافذ مخفية ({hiddenWindows.length})</span>
            </div>
            <svg className="w-4 h-4 text-fg-tertiary group-open:rotate-180 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </summary>
          <div className="mt-2 space-y-2">
            {hiddenWindows.map((window) => (
              <div key={window.id} className="flex items-center justify-between p-2 rounded-lg border border-border-primary bg-bg-tertiary/50">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="text-lg">{window.icon}</span>
                  <span className="text-sm truncate">{window.title}</span>
                  <span className="text-[11px] text-fg-tertiary">{window.description}</span>
                </div>
                <Button variant="primary" size="sm" onClick={() => toggleVisibility(window.id)}>
                  إظهار
                </Button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}