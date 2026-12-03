import type { Metadata } from "next";
import "./globals.css";
import { TopBar } from "@/components/layout/TopBar";
import { ContextBar } from "@/components/layout/ContextBar";
import { NavBar } from "@/components/layout/NavBar";
import { StatusBar } from "@/components/layout/StatusBar";
import { AutonomousHeartbeat } from "@/components/layout/AutonomousHeartbeat";
import { Sidebar } from "@/components/layout/Sidebar";
import { ChatDockProvider } from "@/context/ChatDockContext";
import { ChatDock } from "@/components/chat/ChatDock";
import type { ChatAgent } from "@/components/chat/UnifiedChat";

const SIDEBAR_AGENTS: ChatAgent[] = [
  { id: 'agent-nour', name: 'نور', color: '#8b5cf6', role: 'قائدة العمليات', roleCode: 'OPS_LEAD', title: 'قائدة العمليات', roleTitle: 'قائدة العمليات', status: 'working' },
  { id: 'agent-khalifa', name: 'خليفة', color: '#06b6d4', role: 'مهندس الأنظمة', roleCode: 'ELARABY_SYS', title: 'مهندس الأنظمة', roleTitle: 'مهندس الأنظمة', status: 'working' },
  { id: 'agent-zein', name: 'زين', color: '#f59e0b', role: 'كشافة الأفكار', roleCode: 'IDEA_SCOUT', title: 'كشافة الأفكار', roleTitle: 'كشافة الأفكار', status: 'chilling' },
  { id: 'agent-momen', name: 'مؤمن', color: '#22c55e', role: 'مدقق التطبيقات', roleCode: 'APP_AUDITOR', title: 'مدقق التطبيقات', roleTitle: 'مدقق التطبيقات', status: 'idle' },
];

export const metadata: Metadata = {
  title: "MY TEAM — غرفة عمليات السلطان",
  description: "مكتب افتراضي ذكي يدير خط تشغيل السلطان من Messenger إلى ERP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="bg-bg-primary text-fg-primary min-h-screen flex flex-col overflow-x-hidden">
        <AutonomousHeartbeat />
        <ChatDockProvider>
          <div className="sticky top-0 z-40 w-full">
            <TopBar />
            <ContextBar />
            <NavBar />
          </div>
          <div className="flex-1 flex min-h-0 relative pt-[120px] pb-[64px] min-h-[calc(100vh-184px)]">
            <Sidebar unreadChatCount={0} />
            <main className="flex-1 min-w-0 overflow-x-hidden">
              {children}
            </main>
          </div>
          <StatusBar />
          <ChatDock agents={SIDEBAR_AGENTS} />
        </ChatDockProvider>
      </body>
    </html>
  );
}
