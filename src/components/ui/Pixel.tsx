"use client";

import type { ReactNode } from "react";

export function Led({ tone = "idle" }: { tone?: "green" | "cyan" | "amber" | "rose" | "idle" }) {
  const colors: Record<string, string> = {
    green: "bg-status-success-fg shadow-glow-green animate-pulse-slow",
    cyan: "bg-brand-primary shadow-glow-cyan animate-pulse-slow",
    amber: "bg-status-warning-fg shadow-glow-amber animate-pulse-slow",
    rose: "bg-status-error-fg shadow-glow-rose animate-pulse-slow",
    idle: "bg-bg-tertiary shadow-none",
  };
  return <span className={`inline-block w-2.5 h-2.5 rounded-full transition-all duration-300 ${colors[tone]}`} />;
}

export function Chip({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "green" | "cyan" | "amber" | "rose" | "violet";
}) {
  const tones: Record<string, string> = {
    default: "badge-default",
    green: "badge-success",
    cyan: "badge-primary",
    amber: "badge-warning",
    rose: "badge-error",
    violet: "badge-nour",
  };
  return (
    <span className={`badge ${tones[tone]} font-semibold tracking-wide transition-all duration-200 hover:scale-105`}>
      {children}
    </span>
  );
}

export function Panel({
  title,
  subtitle,
  icon,
  actions,
  children,
  className = "",
  bodyClassName = "",
}: {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={`card flex h-full min-h-0 flex-col overflow-hidden backdrop-blur-md transition-all duration-200 hover:border-border-accent/40 ${className}`}>
      <header className="flex items-center justify-between gap-3 border-b border-border-primary bg-bg-tertiary/40 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          {icon ? <span className="text-lg leading-none text-brand-primary">{icon}</span> : null}
          <div className="min-w-0">
            <h2 className="truncate text-body-sm font-bold text-fg-primary tracking-tight">{title}</h2>
            {subtitle ? (
              <p className="truncate text-ui-caption text-fg-tertiary">{subtitle}</p>
            ) : null}
          </div>
        </div>
        {actions ? <div className="flex flex-none items-center gap-1.5">{actions}</div> : null}
      </header>
      <div className={`min-h-0 flex-1 p-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function PixelCard({
  title,
  subtitle,
  icon,
  actions,
  children,
  className = "",
  bodyClassName = "",
  onClick,
  variant = "default",
}: {
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  bodyClassName?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  variant?: "default" | "khalifa" | "nour" | "office" | "inbox";
}) {
  const variantClasses: Record<string, string> = {
    default: "card",
    khalifa: "card-khalifa",
    nour: "card-nour",
    office: "card-office",
    inbox: "card-inbox",
  };

  return (
    <section
      className={`${variantClasses[variant]} flex flex-col transition-all duration-200 ${onClick ? "card-interactive cursor-pointer hover:-translate-y-0.5" : ""} ${className}`}
      onClick={onClick}
    >
      {(title || actions || icon) && (
        <header className="flex items-center justify-between gap-3 border-b border-border-primary/60 px-4 py-3 flex-shrink-0">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon ? <span className="text-lg leading-none text-brand-primary">{icon}</span> : null}
            <div className="min-w-0">
              {title ? <h2 className="truncate text-body-sm font-bold text-fg-primary">{title}</h2> : null}
              {subtitle ? <p className="truncate text-ui-caption text-fg-tertiary">{subtitle}</p> : null}
            </div>
          </div>
          {actions ? <div className="flex flex-none items-center gap-1.5">{actions}</div> : null}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${children ? bodyClassName || "p-4" : ""}`}>{children}</div>
    </section>
  );
}

export function EmptyState({
  icon = "▦",
  title,
  hint,
}: {
  icon?: string;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
      <span className="text-3xl text-fg-tertiary/60 animate-bounce-slow">{icon}</span>
      <p className="text-body-sm font-bold text-fg-secondary">{title}</p>
      {hint ? <p className="text-ui-caption text-fg-tertiary max-w-xs">{hint}</p> : null}
    </div>
  );
}

export function Stat({ label, value, tone = "text-fg-primary" }: { label: string; value: string | number; tone?: string }) {
  return (
    <div className="rounded-xl border border-border-primary bg-bg-secondary/80 px-3 py-2 backdrop-blur-sm shadow-xs transition-all duration-200 hover:border-border-accent/30">
      <div className={`text-h4 font-black leading-none ${tone}`}>{value}</div>
      <div className="mt-1 text-ui-caption font-medium text-fg-tertiary uppercase tracking-wider">{label}</div>
    </div>
  );
}

export function StatChip({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string | number;
  tone?: "default" | "green" | "cyan" | "amber" | "rose" | "violet";
}) {
  const tones: Record<string, string> = {
    default: "border-border-primary bg-bg-secondary text-fg-secondary",
    green: "border-status-success-border/40 bg-status-success-bg text-status-success-fg shadow-glow-green/20",
    cyan: "border-border-accent/40 bg-bg-accent text-brand-primary shadow-glow-cyan/20",
    amber: "border-status-warning-border/40 bg-status-warning-bg text-status-warning-fg shadow-glow-amber/20",
    rose: "border-status-error-border/40 bg-status-error-bg text-status-error-fg shadow-glow-rose/20",
    violet: "border-panel-nour-border/40 bg-panel-nour-bg text-panel-nour-accent shadow-glow-violet/20",
  };

  return (
    <div className={`rounded-xl border ${tones[tone]} px-3.5 py-2.5 text-center min-w-0 backdrop-blur-sm transition-all duration-200 hover:scale-[1.02]`}>
      <div className="text-h3 font-black leading-none tracking-tight">{value}</div>
      <div className="mt-1 text-[10px] font-bold uppercase tracking-wider opacity-90">{label}</div>
    </div>
  );
}

export function ProgressBar({
  value,
  max = 100,
  tone = "cyan",
}: {
  value: number;
  max?: number;
  tone?: "cyan" | "green" | "amber" | "rose" | "violet";
}) {
  const percentage = Math.max(0, Math.min(100, (value / max) * 100));

  const tones: Record<string, string> = {
    cyan: "bg-brand-primary shadow-glow-cyan",
    green: "bg-status-success-fg shadow-glow-green",
    amber: "bg-status-warning-fg shadow-glow-amber",
    rose: "bg-status-error-fg shadow-glow-rose",
    violet: "bg-panel-nour-accent shadow-glow-violet",
  };

  return (
    <div className="w-full bg-bg-tertiary rounded-full h-2 overflow-hidden border border-border-primary/50">
      <div
        className={`h-full rounded-full transition-all duration-500 ease-out ${tones[tone]}`}
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}

export function statusTone(status: string): "green" | "cyan" | "amber" | "rose" | "violet" | "default" {
  switch (status) {
    case "verified":
    case "approved":
    case "processed":
    case "done":
      return "green";
    case "injecting":
    case "claimed":
    case "processing":
      return "cyan";
    case "needs_review":
    case "pending":
    case "draft":
      return "amber";
    case "failed":
    case "rejected":
      return "rose";
    default:
      return "default";
  }
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    draft: "مسودة",
    needs_review: "مراجعة",
    approved: "معتمد",
    injecting: "جارٍ الحقن",
    injected: "محقون",
    verified: "متحقق",
    failed: "فشل",
    pending: "معلق",
    claimed: "مسحوب",
    done: "تم",
    new: "جديد",
    processing: "قيد المعالجة",
    processed: "معالج",
    rejected: "مرفوض",
    low: "منخفض",
    medium: "متوسط",
    high: "عالي",
    critical: "حرج",
    idle: "متاحة",
    working: "تعمل",
    waiting: "انتظار",
    meeting: "اجتماع",
    offline: "غير متصلة",
  };
  return map[status] ?? status;
}
