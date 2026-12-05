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
import { TEAM_MEMBERS } from "@/lib/team";

const SIDEBAR_AGENTS: ChatAgent[] = TEAM_MEMBERS.map((agent) => ({
  ...agent,
  role: agent.roleTitle,
  title: agent.roleTitle,
  roleTitle: agent.roleTitle,
}));

export const metadata: Metadata = {
  title: "MY TEAM — غرفة عمليات السلطان",
  description: "مكتب افتراضي ذكي يدير خط تشغيل السلطان من Messenger إلى ERP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="bg-bg-primary text-fg-primary h-dvh min-h-0 flex flex-col overflow-hidden">
        <AutonomousHeartbeat />
        <ChatDockProvider>
          <div className="sticky top-0 z-40 w-full shrink-0">
            <TopBar />
            <ContextBar />
            <NavBar />
          </div>
          <div className="flex-1 flex min-h-0 relative overflow-hidden">
            <Sidebar unreadChatCount={0} />
            <main className="flex-1 min-w-0 min-h-0 h-full flex flex-col overflow-x-hidden overflow-y-auto overscroll-contain">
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
