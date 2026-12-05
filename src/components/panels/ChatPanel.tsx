"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { Led, Panel } from "@/components/ui/Pixel";
import type { Agent, Message } from "@/lib/types";
import { cleanMarkdownArtifacts } from "@/lib/chat/cleanMarkdown";

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function ChatPanel({
  agents,
  refreshToken,
  initialAgentId,
  onChanged,
  onNotify,
}: {
  agents: Agent[];
  refreshToken: number;
  initialAgentId?: string;
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
}) {
  const [channelId, setChannelId] = useState("team");
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!initialAgentId) return;
    setChannelId(initialAgentId === "team" ? "team" : `dm:${initialAgentId}`);
  }, [initialAgentId]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    const loadMessages = async () => {
      if (channelId === "team") {
        const data = await api.messages("team");
        return data.messages;
      }
      const agentId = channelId.slice("dm:".length);
      const response = await fetch(`/api/discussions/${encodeURIComponent(`disc-direct-${agentId}`)}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "تعذر تحميل المحادثة");
      return (data.messages ?? []).map((message: any): Message => ({
        id: message.id,
        channelId,
        senderType: message.role === "system" ? "system" : message.role === "assistant" || message.role === "agent" ? "agent" : "human",
        senderId: message.agentId ?? null,
        content: message.content,
        meta: null,
        createdAt: message.createdAt,
      }));
    };

    loadMessages()
      .then((data) => { if (alive) setMessages(data); })
      .catch(() => { if (alive) setMessages([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [channelId, refreshToken]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, loading]);

  const targetAgentId =
    channelId === "team" ? "ops" : channelId.replace("dm:", "");

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setText("");
    try {
      // Create abort controller with 15s timeout (passed to fetch so it actually cancels)
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      try {
        const isTeamChannel = channelId === "team";
        const result = await api.chat(
          {
            agentId: targetAgentId,
            ...(isTeamChannel ? { channelId: "team" } : {}),
            message,
          },
          controller.signal,
        );

        const toMessage = (item: typeof result.human, fallbackType: Message["senderType"]): Message => ({
          id: item.id,
          channelId: isTeamChannel ? "team" : channelId,
          senderType: item.senderType ?? (item.role === "system" ? "system" : item.role === "assistant" || item.role === "agent" ? "agent" : fallbackType),
          senderId: item.senderId ?? item.agentId ?? null,
          content: item.content,
          meta: null,
          createdAt: item.createdAt,
        });
        const additions = [toMessage(result.human, "human"), toMessage(result.agent, "agent")];
        setMessages((prev) => {
          const ids = new Set(prev.map((item) => item.id));
          const fresh = additions.filter((item) => !ids.has(item.id));
          return fresh.length ? [...prev, ...fresh] : prev;
        });
        if (!isTeamChannel) {
          window.dispatchEvent(new CustomEvent("agent-discussion-updated", {
            detail: { discussionId: `disc-direct-${targetAgentId}` },
          }));
        }
        await onChanged();
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        onNotify("انتهت مهلة الانتظار — لم يستجب الخادم خلال 15 ثانية", "err");
      } else {
        onNotify(error instanceof Error ? error.message : String(error), "err");
      }
      setText(message);
    } finally {
      setSending(false);
    }
  }

  function agentFor(message: Message): Agent | undefined {
    return agents.find((agent) => agent.id === message.senderId);
  }

  return (
    <Panel
      title="غرفة المحادثة"
      subtitle={channelId === "team" ? "الفريق كله" : agents.find((a) => `dm:${a.id}` === channelId)?.name}
      icon="💬"
      bodyClassName="flex min-h-0 flex-col"
      actions={
        <div className="flex gap-0.5 rounded-md border border-ink-700 bg-ink-950 p-0.5">
          <button
            type="button"
            onClick={() => setChannelId("team")}
            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
              channelId === "team" ? "bg-ink-700 text-ink-100" : "text-ink-400"
            }`}
          >
            فريق
          </button>
          {agents.map((agent) => (
            <button
              key={agent.id}
              type="button"
              onClick={() => setChannelId(`dm:${agent.id}`)}
              className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                channelId === `dm:${agent.id}` ? "bg-ink-700 text-ink-100" : "text-ink-400"
              }`}
            >
              {agent.name}
            </button>
          ))}
        </div>
      }
    >
      <div className="flex items-center gap-2 border-b border-ink-800 px-2.5 py-1">
        {agents.map((agent) => (
          <span key={agent.id} className="flex items-center gap-1 text-[8px] font-bold text-ink-400">
            <Led
              tone={
                agent.status === "working"
                  ? "green"
                  : agent.status === "waiting"
                    ? "amber"
                    : "idle"
              }
            />
            {agent.name}
          </span>
        ))}
        <span className="mr-auto flex items-center gap-1 text-[8px] text-ink-500">
          <Led tone="cyan" /> مباشر
        </span>
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2.5 py-2">
        {loading ? (
          <p className="py-6 text-center text-[10px] text-ink-500">جارٍ تحميل المحادثة...</p>
        ) : messages.length === 0 ? (
          <p className="py-6 text-center text-[10px] text-ink-500">
            ابدأ المحادثة — اكتب رسالة أو اطلب ملخصًا.
          </p>
        ) : (
          messages.map((message) => {
            const agent = agentFor(message);
            const isHuman = message.senderType === "human";
            const isSystem = message.senderType === "system";

            if (isSystem) {
              return (
                <div key={message.id} className="flex justify-center">
                  <p className="max-w-[92%] rounded-md border border-ink-700 bg-ink-950/70 px-2 py-1 text-center text-[9px] leading-4 text-ink-400">
                    {cleanMarkdownArtifacts(message.content)}
                  </p>
                </div>
              );
            }

            return (
              <div
                key={message.id}
                className={`flex ${isHuman ? "justify-start" : "justify-end"}`}
              >
                <div
                  className={`max-w-[88%] rounded-lg border-2 px-2.5 py-1.5 ${
                    isHuman
                      ? "border-ink-600 bg-ink-800"
                      : "border-ink-700 bg-ink-900"
                  }`}
                  style={
                    !isHuman && agent
                      ? { borderColor: `${agent.color}55`, boxShadow: `0 0 12px ${agent.color}14` }
                      : undefined
                  }
                >
                  <div className="flex items-center gap-1">
                    <span
                      className="text-[9px] font-black"
                      style={{ color: isHuman ? "#8ba2bd" : agent?.color ?? "#5ee7f2" }}
                    >
                      {isHuman ? "أنت" : agent?.name ?? "وكيل"}
                    </span>
                    <span className="mr-auto text-[8px] text-ink-500">
                      {formatTime(message.createdAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-[10px] leading-5 text-ink-200">
                    {cleanMarkdownArtifacts(message.content)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        {sending ? (
          <div className="flex justify-end">
            <div className="rounded-lg border-2 border-ink-700 bg-ink-900 px-2.5 py-1.5">
              <span className="animate-blink text-[10px] text-neon-cyan">
                {agents.find((a) => a.id === targetAgentId)?.name ?? "الوكيل"} بيكتب...
              </span>
            </div>
          </div>
        ) : null}
      </div>

      <div className="border-t-2 border-ink-700 p-2">
        <div className="flex gap-1.5">
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                send();
              }
            }}
            rows={2}
            placeholder="اكتب رسالة... (Enter للإرسال)"
            className="pixel-input min-h-[42px] flex-1 resize-none !text-[10px] !leading-5"
            dir="auto"
          />
          <button
            type="button"
            onClick={send}
            disabled={sending || !text.trim()}
            className="pixel-btn pixel-btn-cyan !px-3"
          >
            إرسال
          </button>
        </div>
      </div>
    </Panel>
  );
}
