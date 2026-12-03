"use client";

import { useState } from "react";
import { api } from "@/lib/client/api";
import { Chip, Led, Panel, statusLabel } from "@/components/ui/Pixel";
import type { Agent, OfficeState } from "@/lib/types";

const BRIDGE_EXTENSION_ID = "jdpinnemnegniohkbkgplcnedhaiiklf";

type ChromeLike = {
  runtime?: {
    sendMessage?: (
      extensionId: string,
      message: unknown,
      callback?: (response: unknown) => void,
    ) => void;
    lastError?: { message?: string };
  };
};

function extMessage<T>(message: unknown, timeoutMs = 2500): Promise<T | null> {
  const chromeApi = (globalThis as unknown as { chrome?: ChromeLike }).chrome;
  const send = chromeApi?.runtime?.sendMessage;
  if (!send) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      send.call(chromeApi.runtime, BRIDGE_EXTENSION_ID, message, (response: unknown) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve((response as T) ?? null);
      });
    } catch {
      settled = true;
      clearTimeout(timer);
      resolve(null);
    }
  });
}

function AgentCard({ agent }: { agent: Agent }) {
  const tone =
    agent.status === "working" ? "green" : agent.status === "waiting" ? "amber" : "idle";
  return (
    <div className="rounded-lg border border-ink-700 bg-ink-950/60 px-2.5 py-2">
      <div className="flex items-center gap-1.5">
        <span className="text-sm">{agent.avatar}</span>
        <span className="text-[11px] font-black" style={{ color: agent.color }}>
          {agent.name}
        </span>
        <span className="mr-auto flex items-center gap-1 text-[8px] font-bold text-ink-400">
          <Led tone={tone} />
          {statusLabel(agent.status)}
        </span>
      </div>
      <p className="mt-1 text-[9px] leading-4 text-ink-400">{agent.title}</p>
      <p className="mt-0.5 truncate text-[9px] text-ink-500">
        {agent.currentTask ?? "لا مهمة حالية"}
      </p>
    </div>
  );
}

export function BriefPanel({
  state,
  modelStatus,
  onChanged,
  onNotify,
}: {
  state: OfficeState;
  modelStatus: {
    freellm: {
      configured: boolean;
      reachable: boolean;
      baseUrl: string;
      model: string;
      modelCount: number;
    };
    gemini: { configured: boolean; model: string };
    ollama: { reachable: boolean; url: string; models: string[] };
    mode: "freellm" | "gemini" | "ollama" | "mock";
  } | null;
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [tab, setTab] = useState<"brief" | "bridge" | "team">("brief");
  const [brief, setBrief] = useState("");
  const [briefing, setBriefing] = useState(false);
  const [reflecting, setReflecting] = useState(false);
  const [extensionId, setExtensionId] = useState("");
  const [savingId, setSavingId] = useState(false);
  const [token, setToken] = useState("");
  const [officeUrl, setOfficeUrl] = useState("http://localhost:3000");
  const [pingState, setPingState] = useState<"unknown" | "checking" | "found" | "missing">(
    "unknown",
  );

  async function loadBridge() {
    try {
      const settings = await api.settings();
      setExtensionId(settings.elarabyExtensionId);
      setToken(settings.bridgeToken);
      setOfficeUrl(settings.officeUrl);
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    }
  }

  async function generateBrief() {
    setBriefing(true);
    try {
      const result = await api.brief();
      setBrief(result.text);
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setBriefing(false);
    }
  }

  async function generateReflection() {
    setReflecting(true);
    try {
      const result = await api.reflection();
      setBrief(result.text);
      await onChanged();
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setReflecting(false);
    }
  }

  async function saveId() {
    setSavingId(true);
    try {
      await api.saveSettings(extensionId.trim());
      await extMessage({
        action: "MT_CONFIGURE",
        officeUrl,
        bridgeToken: token,
        elarabyExtensionId: extensionId.trim(),
      });
      onNotify("تم حفظ معرف إضافة العربي ديف", "ok");
    } catch (error) {
      onNotify(error instanceof Error ? error.message : String(error), "err");
    } finally {
      setSavingId(false);
    }
  }

  async function ping() {
    setPingState("checking");
    const response = await extMessage<{ ok?: boolean }>({ action: "MT_PING" });
    setPingState(response?.ok ? "found" : "missing");
    if (response?.ok) onNotify("إضافة الجسر متصلة ✅", "ok");
    else onNotify("إضافة الجسر غير مثبتة أو المتصفح لا يدعمها", "err");
  }

  const lastBrief = state.orders.length
    ? `آخر تحديث: ${new Intl.DateTimeFormat("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Africa/Cairo",
      }).format(new Date(state.orders[0].updatedAt))}`
    : "لا طلبات بعد";

  return (
    <Panel
      title="غرفة القيادة"
      subtitle="ملخص · جسر · فريق"
      icon="📡"
      bodyClassName="flex min-h-0 flex-col"
      actions={
        <div className="flex gap-0.5 rounded-md border border-ink-700 bg-ink-950 p-0.5">
          {(
            [
              ["brief", "ملخص"],
              ["bridge", "جسر"],
              ["team", "فريق"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                if (key === "bridge" && !token) loadBridge();
              }}
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                tab === key ? "bg-ink-700 text-ink-100" : "text-ink-400"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      }
    >
      {tab === "brief" ? (
        <div className="flex min-h-0 flex-1 flex-col p-2.5">
          <div className="flex items-center gap-1.5">
            <Chip tone="cyan">اليوم</Chip>
            <span className="text-[9px] text-ink-500">{lastBrief}</span>
            <button
              type="button"
              onClick={generateBrief}
              disabled={briefing || reflecting}
              className="pixel-btn pixel-btn-cyan mr-auto !px-2 !py-1 !text-[9px]"
            >
              {briefing ? "..." : "توليد"}
            </button>
            <button
              type="button"
              onClick={generateReflection}
              disabled={briefing || reflecting}
              className="pixel-btn !px-2 !py-1 !text-[9px]"
              title="انعكاس آخر 7 أيام"
            >
              {reflecting ? "..." : "أسبوعي"}
            </button>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1">
            <div className="rounded-md border border-ink-700 bg-ink-950/60 px-1 py-1 text-center">
              <div className="text-sm font-black text-neon-cyan">{state.stats.ordersToday}</div>
              <div className="text-[8px] text-ink-500">طلبات</div>
            </div>
            <div className="rounded-md border border-ink-700 bg-ink-950/60 px-1 py-1 text-center">
              <div className="text-sm font-black text-neon-amber">
                {state.stats.pendingApprovals}
              </div>
              <div className="text-[8px] text-ink-500">موافقات</div>
            </div>
            <div className="rounded-md border border-ink-700 bg-ink-950/60 px-1 py-1 text-center">
              <div className="text-sm font-black text-neon-green">
                {state.stats.injectedToday}
              </div>
              <div className="text-[8px] text-ink-500">محقون</div>
            </div>
            <div className="rounded-md border border-ink-700 bg-ink-950/60 px-1 py-1 text-center">
              <div className="text-sm font-black text-neon-rose">{state.stats.failedToday}</div>
              <div className="text-[8px] text-ink-500">فشل</div>
            </div>
          </div>

          <div className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-lg border border-ink-700 bg-ink-950/50 p-2">
            {brief ? (
              <pre className="whitespace-pre-wrap break-words font-arabic text-[10px] leading-5 text-ink-200">
                {brief}
              </pre>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
                <span className="text-lg opacity-40">🧠</span>
                <p className="text-[10px] font-bold text-ink-300">الملخص اليومي</p>
                <p className="text-[9px] leading-4 text-ink-500">
                  اضغط «توليد» ليكتب نور ملخصًا من أرقام المكتب الحقيقية.
                </p>
              </div>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1 text-[8px] text-ink-500">
            <Led
              tone={
                modelStatus?.freellm.reachable
                  ? "green"
                  : modelStatus?.freellm.configured
                    ? "amber"
                    : "idle"
              }
            />
            FreeLLM{" "}
            {modelStatus?.freellm.configured
              ? modelStatus.freellm.reachable
                ? modelStatus.freellm.model
                : "غير متاح"
              : "غير مفعّل"}
            <Led tone={modelStatus?.gemini.configured ? "green" : "idle"} />
            Gemini {modelStatus?.gemini.configured ? "مفعّل" : "غير مفعّل"}
            <Led tone={modelStatus?.ollama.reachable ? "green" : "idle"} />
            Ollama {modelStatus?.ollama.reachable ? "متاح" : "غير متاح"}
            <span className="mr-auto">
              {state.stats.tokensToday.toLocaleString("ar-EG")} توكن
            </span>
          </div>
        </div>
      ) : tab === "bridge" ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-2.5">
          <div className="rounded-lg border border-ink-700 bg-ink-950/60 p-2">
            <div className="flex items-center gap-1.5">
              <Led
                tone={
                  pingState === "found"
                    ? "green"
                    : pingState === "missing"
                      ? "rose"
                      : "idle"
                }
              />
              <span className="text-[10px] font-black text-ink-200">إضافة MY TEAM</span>
              <button
                type="button"
                onClick={ping}
                disabled={pingState === "checking"}
                className="pixel-btn mr-auto !px-1.5 !py-0.5 !text-[8px]"
              >
                {pingState === "checking" ? "..." : "فحص"}
              </button>
            </div>
            <p className="mt-1 font-pixel text-[7px] leading-4 text-ink-500 break-all">
              {BRIDGE_EXTENSION_ID}
            </p>
          </div>

          <label className="mt-2 block text-[9px] font-bold text-ink-400">
            معرف إضافة العربي ديف (ElArabyDev)
          </label>
          <input
            value={extensionId}
            onChange={(event) => setExtensionId(event.target.value)}
            placeholder="32 حرفًا من chrome://extensions"
            className="pixel-input mt-1 !py-1.5 font-pixel !text-[9px]"
            dir="ltr"
          />
          <div className="mt-1.5 flex gap-1.5">
            <button
              type="button"
              onClick={saveId}
              disabled={savingId}
              className="pixel-btn pixel-btn-primary flex-1 !py-1 !text-[9px]"
            >
              {savingId ? "..." : "حفظ ومزامنة"}
            </button>
            <button
              type="button"
              onClick={() => extMessage({ action: "MT_POLL_NOW" })}
              className="pixel-btn !py-1 !text-[9px]"
            >
              فحص الطابور
            </button>
          </div>

          <label className="mt-2 block text-[9px] font-bold text-ink-400">Bridge Token</label>
          <div className="mt-1 flex items-center gap-1">
            <input
              readOnly
              value={token}
              className="pixel-input !py-1.5 !text-[9px]"
              dir="ltr"
            />
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(token).then(
                  () => onNotify("تم نسخ التوكن", "ok"),
                  () => onNotify("تعذر النسخ", "err"),
                );
              }}
              className="pixel-btn !px-2 !py-1.5 !text-[9px]"
            >
              نسخ
            </button>
          </div>

          <p className="mt-2 rounded-md border border-ink-800 bg-ink-950/40 px-2 py-1.5 text-[8px] leading-4 text-ink-500">
            المكتب لا يحقن ERP بنفسه. يرسل المهمة إلى إضافة العربي ديف عبر إضافة الجسر، وينتظر
            نتيجة الحقن والتحقق من السيريال.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2.5">
          {state.agents.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
          <div className="rounded-lg border border-ink-700 bg-ink-950/60 px-2.5 py-2">
            <p className="text-[9px] font-black text-ink-300">حدود الفريق</p>
            <ul className="mt-1 space-y-0.5 text-[8px] leading-4 text-ink-500">
              <li>• وكيلان فقط: نور + خليفة.</li>
              <li>• الحقن ينفذه العربي ديف، والمكتب يراقب.</li>
              <li>• لا قرار مالي أو حالة نهائية بدون موافقة.</li>
              <li>• الرسائل الخارجية محظورة على الوكلاء.</li>
            </ul>
          </div>
        </div>
      )}
    </Panel>
  );
}
