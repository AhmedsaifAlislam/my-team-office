"use client";

import { useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { Chip, EmptyState, Panel, statusLabel, statusTone } from "@/components/ui/Pixel";
import type { AttachmentRef, InboxItem } from "@/lib/types";

function sourceLabel(source: InboxItem["source"]): string {
  const map: Record<string, string> = {
    paste: "لصق",
    upload: "رفع",
    capture: "التقاط",
    api: "API",
    demo: "تجريبي",
  };
  return map[source] ?? source;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return "الآن";
  if (minutes < 60) return `منذ ${minutes} د`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `منذ ${hours} س`;
  return `منذ ${Math.floor(hours / 24)} ي`;
}

export function InboxPanel({
  items,
  onChanged,
  onNotify,
}: {
  items: InboxItem[];
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState<AttachmentRef[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const next: AttachmentRef[] = [];
    for (const file of Array.from(list).slice(0, 6)) {
      if (file.size > 4 * 1024 * 1024) {
        onNotify(`${file.name}: أكبر من 4 ميجا`, "err");
        continue;
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      next.push({ name: file.name, mime: file.type || "image/png", dataUrl });
    }
    setFiles((prev) => [...prev, ...next]);
  }

  async function submit() {
    if (!text.trim() && files.length === 0) {
      onNotify("لا يوجد نص أو صور للإرسال", "err");
      return;
    }
    setBusy("add");
    try {
      await api.addInbox({
        rawText: text.trim(),
        source: files.length > 0 && !text.trim() ? "upload" : "paste",
        attachments: files,
      });
      setText("");
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      onNotify("تمت إضافة الرسائل إلى الـ Inbox", "ok");
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setBusy(null);
    }
  }

  async function processItem(itemId?: string) {
    setBusy(itemId ?? "all");
    try {
      const result = await api.process(itemId);
      if (itemId) {
        const count = result.orders?.length ?? 0;
        onNotify(
          result.error ? result.error : `تم استخراج ${count} طلب`,
          result.error ? "err" : "ok",
        );
      } else {
        onNotify(`تمت معالجة ${result.processed ?? 0} عنصر`, "ok");
      }
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setBusy(null);
    }
  }

  const newCount = items.filter((i) => i.status === "new").length;

  return (
    <Panel
      title="Inbox — رسائل السلطان"
      subtitle={`${newCount} جديد من ${items.length}`}
      icon="📥"
      actions={
        <button
          type="button"
          className="pixel-btn pixel-btn-cyan !px-2 !py-1 !text-[10px]"
          onClick={() => processItem()}
          disabled={busy !== null || newCount === 0}
        >
          {busy === "all" ? "..." : "معالجة الكل"}
        </button>
      }
      bodyClassName="flex flex-col"
    >
      <div className="border-b-2 border-ink-700 p-2.5">
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="الصق رسائل Messenger هنا — رسالة عميل، بيانات فني، أو تقرير صيانة..."
          className="pixel-input min-h-[74px] resize-y !text-[11px] !leading-6"
          dir="auto"
        />

        {files.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-1">
            {files.map((file, index) => (
              <button
                key={`${file.name}-${index}`}
                type="button"
                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                className="pixel-chip hover:border-neon-rose hover:text-neon-rose"
                title="إزالة"
              >
                🖼 {file.name} ✕
              </button>
            ))}
          </div>
        ) : null}

        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            className="pixel-btn pixel-btn-primary flex-1 !py-1.5"
            onClick={submit}
            disabled={busy !== null}
          >
            {busy === "add" ? "جارٍ الإضافة..." : "إضافة للـ Inbox"}
          </button>
          <button
            type="button"
            className="pixel-btn !py-1.5"
            onClick={() => fileRef.current?.click()}
            disabled={busy !== null}
            title="رفع صور ملصقات"
          >
            🖼 صور
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(event) => addFiles(event.target.files)}
          />
        </div>
        <p className="mt-1.5 text-[9px] leading-4 text-ink-500">
          زر «التقاط إلى المكتب» في إضافة المتصفح يضيف رسائل Messenger مباشرة هنا.
        </p>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {items.length === 0 ? (
          <EmptyState
            icon="📭"
            title="الـ Inbox فاضي"
            hint="الصق أول رسالة أو استخدم زر الالتقاط من Messenger."
          />
        ) : (
          <ul className="divide-y divide-ink-800">
            {items.map((item) => (
              <li key={item.id} className="px-2.5 py-2 transition hover:bg-ink-850/60">
                <div className="flex items-center gap-1.5">
                  <Chip tone={statusTone(item.status)}>{statusLabel(item.status)}</Chip>
                  <Chip>{sourceLabel(item.source)}</Chip>
                  {item.attachments.length > 0 ? (
                    <Chip tone="violet">🖼 {item.attachments.length}</Chip>
                  ) : null}
                  <span className="mr-auto text-[9px] text-ink-500">{timeAgo(item.createdAt)}</span>
                </div>
                <p
                  onClick={() =>
                    setExpandedId((prev) => (prev === item.id ? null : item.id))
                  }
                  title="اضغط لعرض النص كاملًا"
                  className={`mt-1 cursor-pointer whitespace-pre-wrap break-words text-[10px] leading-5 text-ink-300 ${
                    expandedId === item.id ? "" : "line-clamp-2"
                  }`}
                >
                  {item.rawText?.trim() ||
                    item.attachments.map((a) => a.name).join("، ") ||
                    "بدون نص"}
                </p>
                {item.error ? (
                  <p className="mt-1 text-[9px] font-bold text-neon-rose">{item.error}</p>
                ) : null}
                {item.status === "new" || item.status === "failed" ? (
                  <button
                    type="button"
                    className="pixel-btn mt-1.5 !px-2 !py-1 !text-[9px]"
                    onClick={() => processItem(item.id)}
                    disabled={busy !== null}
                  >
                    {busy === item.id ? "جارٍ الاستخراج..." : "استخراج الطلبات"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
