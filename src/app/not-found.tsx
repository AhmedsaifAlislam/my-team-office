import Link from "next/link";

export default function NotFound() {
  return (
    <html lang="ar" dir="rtl">
      <body>
        <main className="flex min-h-screen items-center justify-center px-4 bg-bg-primary text-fg-primary">
          <div className="card w-full max-w-md text-center p-8">
            <div className="text-6xl mb-4">🏴‍☠️</div>
            <h1 className="text-2xl font-bold text-fg-primary mb-2">404 - الصفحة غير موجودة</h1>
            <p className="text-fg-tertiary mb-6">المسار الذي تبحث عنه غير موجود في غرفة العمليات.</p>
            <div className="flex gap-2 justify-center">
              <Link href="/" className="btn btn-primary">
                🏠 العودة للرئيسية
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}