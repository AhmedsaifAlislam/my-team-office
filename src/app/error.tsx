"use client";

import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center p-4 bg-bg-primary text-fg-primary">
      <div className="max-w-md w-full p-6 bg-bg-secondary border border-border-primary rounded-xl shadow-xl text-center">
        <div className="text-4xl mb-4">⚠️</div>
        <h2 className="text-h3 font-bold text-status-error-fg mb-2">حدث خطأ ما!</h2>
        <p className="text-body-sm text-fg-secondary mb-6">
          {error.message || "عذراً، حدث خطأ غير متوقع في النظام."}
        </p>
        <button
          onClick={reset}
          className="btn btn-primary w-full"
        >
          إعادة المحاولة
        </button>
      </div>
    </main>
  );
}
