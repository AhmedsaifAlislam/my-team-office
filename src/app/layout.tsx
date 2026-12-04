import type { Metadata } from "next";
import "./globals.css";
import { OfficeShell } from "@/components/layout/OfficeShell";

export const metadata: Metadata = {
  title: "MY TEAM — غرفة عمليات السلطان",
  description: "مكتب افتراضي ذكي يدير خط تشغيل السلطان من Messenger إلى ERP.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning>
      <body className="bg-bg-primary text-fg-primary min-h-screen flex flex-col overflow-x-hidden">
        <OfficeShell>{children}</OfficeShell>
      </body>
    </html>
  );
}
