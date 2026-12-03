"use client";

import { Button, Card } from "@/components/ui/DesignSystem";
import { usePathname, useRouter } from "next/navigation";

type NavItem = {
  id: string;
  label: string;
  description: string;
  icon: string;
  color: "cyan" | "violet";
  href: string;
};

const navItems: NavItem[] = [
  {
    id: "office",
    label: "غرفة العمليات",
    description: "إدارة المهام والطلبات والموافقات",
    icon: "🏢",
    color: "cyan",
    href: "/office",
  },
  {
    id: "manager",
    label: "مديرة العمليات (نور)",
    description: "مراقبة شاملة • قرارات الحقن • تقارير الأداء",
    icon: "👑",
    color: "violet",
    href: "/manager",
  },
  {
    id: "agent",
    label: "شاشة الموظف (خليفة)",
    description: "تنفيذ الأوامر • حقن ERP • إدارة الذاكرة",
    icon: "💻",
    color: "cyan",
    href: "/agent",
  },
  {
    id: "inbox",
    label: "صندوق الوارد",
    description: "الرسائل المستلمة • الاستخراج • المعالجة",
    icon: "📥",
    color: "violet",
    href: "/inbox",
  },
  {
    id: "orders",
    label: "الطلبات والأوامر",
    description: "إدارة الطلبات • الموافقات • الحقن",
    icon: "📋",
    color: "cyan",
    href: "/orders",
  },
  {
    id: "chat",
    label: "الدردشة والمساعد",
    description: "التواصل مع الفريق • مساعد ذكي",
    icon: "💬",
    color: "violet",
    href: "/chat",
  },
];

export function HomePage() {
  const pathname = usePathname();
  const router = useRouter();

  const handleNavigate = (href: string) => {
    router.push(href);
  };

  return (
    <main className="min-h-screen bg-bg-primary text-fg-primary">
      {/* Background gradient orbs */}
      <div className="fixed inset-0 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute top-1/4 left-1/4 w-[40rem] h-[40rem] rounded-full bg-brand-primary/5 blur-[120px]" />
        <div className="absolute bottom-1/4 right-1/4 w-[40rem] h-[40rem] rounded-full bg-brand-secondary/5 blur-[120px]" />
      </div>

      <div className="relative z-10 flex min-h-screen flex-col items-center justify-center px-4 py-12">
        {/* Header Section */}
        <header className="w-full max-w-4xl text-center mb-12">
          <div className="inline-flex items-center justify-center gap-3 rounded-2xl border border-brand-primary/30 bg-brand-primary/10 px-6 py-3 mb-6 shadow-glow-cyan/20">
            <span className="font-sans text-lg font-black text-brand-primary tracking-tight">MT</span>
          </div>
          <h1 className="text-4xl md:text-5xl lg:text-6xl font-black text-fg-primary tracking-tight leading-tight mb-4">
            MY TEAM
            <span className="text-fg-tertiary"> / </span>
            <span className="text-brand-primary">غرفة عمليات السلطان</span>
          </h1>
          <p className="text-lg md:text-xl text-fg-secondary max-w-2xl mx-auto leading-relaxed">
            مكتب افتراضي ذكي يدير خط تشغيل السلطان من Messenger إلى ERP
          </p>
        </header>

        {/* Navigation Grid */}
        <nav className="w-full max-w-4xl" aria-label="التنقل الرئيسي">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {navItems.map((item) => (
              <Card
                key={item.id}
                variant="outlined"
                interactive
                padding="lg"
                className="group relative overflow-hidden transition-all duration-300 hover:border-brand-primary/50 hover:shadow-glow-cyan/10"
                onClick={() => handleNavigate(item.href)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    handleNavigate(item.href);
                  }
                }}
              >
                {/* Color accent bar */}
                <div
                  className={`absolute left-0 top-0 bottom-0 w-1 transition-all duration-300 ${
                    item.color === "cyan"
                      ? "bg-brand-primary"
                      : "bg-brand-secondary"
                  } group-hover:w-2`}
                  aria-hidden="true"
                />

                <div className="flex flex-col items-start gap-3 relative z-10">
                  {/* Icon */}
                  <div
                    className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl transition-all duration-300 ${
                      item.color === "cyan"
                        ? "bg-brand-primary/10 text-brand-primary group-hover:bg-brand-primary/20 group-hover:scale-105"
                        : "bg-brand-secondary/10 text-brand-secondary group-hover:bg-brand-secondary/20 group-hover:scale-105"
                    }`}
                    aria-hidden="true"
                  >
                    <span className="text-2xl md:text-3xl" aria-hidden="true">{item.icon}</span>
                  </div>

                  {/* Content */}
                  <div className="text-right w-full">
                    <h3 className="text-lg font-bold text-fg-primary group-hover:text-brand-primary transition-colors">
                      {item.label}
                    </h3>
                    <p className="text-sm text-fg-tertiary leading-relaxed">{item.description}</p>
                  </div>

                  {/* Arrow indicator */}
                  <div
                    className="absolute bottom-6 left-6 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-x-1 group-hover:translate-x-0"
                    aria-hidden="true"
                  >
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-bg-tertiary border border-border-primary text-fg-tertiary">
                      <svg
                        width="20"
                        height="20"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M5 12h14M12 5l7 7-7 7" />
                      </svg>
                    </span>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </nav>

        {/* Footer */}
        <footer className="mt-16 text-center">
          <p className="text-sm text-fg-tertiary">
            © 2025 MY TEAM — مكتب افتراضي ذكي
          </p>
        </footer>
      </div>
    </main>
  );
}