"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { Button, Badge, Avatar, Input, Textarea } from "@/components/ui/DesignSystem";
import { Led } from "@/components/ui/Pixel";
import type { ChatAgent } from "./UnifiedChat";
import { cleanMarkdownArtifacts } from "@/lib/chat/cleanMarkdown";
import { formatEventDateTime } from "@/lib/utils";

interface DiscussionMessage {
  id: string;
  discussionId: string;
  agentId: string;
  role: string;
  content: string;
  seq: number;
  createdAt: string;
  agentName?: string;
  agentColor?: string;
  agentRoleCode?: string;
}

interface DockedChatWindowProps {
  agent: ChatAgent;
  onClose: () => void;
  onMinimize: () => void;
  minimized: boolean;
  zIndex: number;
  bringToFront: () => void;
}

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

export function DockedChatWindow({
  agent,
  onClose,
  onMinimize,
  minimized,
  zIndex,
  bringToFront,
}: DockedChatWindowProps) {
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const router = useRouter();
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const discussionId = `disc-direct-${agent.id}`;

  // Load messages
  useEffect(() => {
    let alive = true;
    setLoading(true);

    fetch(`/api/discussions/${discussionId}`, { cache: "no-store" })
      .then(res => res.json())
      .then(data => {
        if (alive) {
          const msgs = (data.messages ?? []).map((m: DiscussionMessage) => ({
            ...m,
            role: m.agentId === 'saif-user' ? 'user' : 'assistant',
          }));
          setMessages(msgs);
          setLoading(false);
        }
      })
      .catch(() => {
        if (alive) {
          setMessages([]);
          setLoading(false);
        }
      });

    return () => { alive = false; };
  }, [discussionId]);

  // Keep the dock and full-page chat views synchronized for this discussion.
  useEffect(() => {
    const syncMessages = (event: Event) => {
      const detail = (event as CustomEvent<{ discussionId?: string }>).detail;
      if (detail?.discussionId !== discussionId) return;

      fetch(`/api/discussions/${discussionId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          setMessages((data.messages ?? []).map((message: DiscussionMessage) => ({
            ...message,
            role: message.agentId === "saif-user" ? "user" : "assistant",
          })));
        })
        .catch(() => undefined);
    };

    window.addEventListener("agent-discussion-updated", syncMessages);
    return () => window.removeEventListener("agent-discussion-updated", syncMessages);
  }, [discussionId]);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Bring to front on click
  const handleClick = useCallback(() => {
    bringToFront();
  }, [bringToFront]);

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setText("");
    setIsTyping(true);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000);

      try {
        const res = await fetch(`/api/agents/${agent.id}/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message, discussionId }),
          signal: controller.signal,
        });

        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          console.error("[chat:dock] Agent chat request failed", {
            status: res.status,
            error: err?.error,
            details: err?.details,
          });
          throw new Error(err?.error || 'فشل في الرد');
        }

        const result = await res.json();

        // Update local messages
        setMessages(prev => {
          const newMsgs = [];
          if (result.human) {
            newMsgs.push(result.human);
          }
          if (result.agent || result.reply) {
            newMsgs.push({
              id: `msg-a-${Date.now()}`,
              discussionId,
              agentId: agent.id,
              role: 'assistant',
              content: result.reply ?? result.agent?.content ?? '',
              seq: 0,
              createdAt: new Date().toISOString(),
              agentName: agent.name,
              agentColor: agent.color,
              agentRoleCode: agent.role,
            });
          }
          return [...prev, ...newMsgs];
        });

        setError(null);
        window.dispatchEvent(new CustomEvent("agent-discussion-updated", {
          detail: { discussionId },
        }));
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setError("انتهت مهلة الانتظار — لم يستجب الخادم خلال 90 ثانية");
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
      setText(message);
    } finally {
      setSending(false);
      setIsTyping(false);
    }
  }

  if (minimized) {
    return (
      <div
        onClick={handleClick}
        className="w-72 bg-bg-secondary border border-border-primary rounded-t-xl shadow-xl backdrop-blur-md"
        style={{ zIndex }}
      >
        <div className="flex items-center gap-2 px-3 py-2 bg-bg-tertiary border-b border-border-primary rounded-t-xl cursor-pointer">
          <Avatar size="sm" fallback={agent.name.charAt(0)} className="ring-2" style={{ boxShadow: `0 0 0 2px ${agent.color}` }} />
          <div className="flex-1 min-w-0 text-right">
            <p className="font-bold text-[11px] truncate" style={{ color: agent.color }}>{agent.name}</p>
            <p className="text-[9px] text-ink-400 truncate">انقر للفتح</p>
          </div>
          <Led tone={agent.status === "working" ? "green" : agent.status === "waiting" ? "amber" : "idle"} />
          <button
            onClick={(e) => { e.stopPropagation(); onClose(); }}
            className="w-6 h-6 rounded-full hover:bg-ink-700 flex items-center justify-center text-ink-400 hover:text-ink-100"
            aria-label="إغلاق"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      onClick={handleClick}
      className="w-[min(20rem,calc(100vw-2rem))] max-h-[min(500px,calc(100dvh-7rem))] bg-bg-secondary border border-border-primary rounded-xl shadow-xl backdrop-blur-md flex flex-col"
      style={{ zIndex }}
    >
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 bg-bg-tertiary border-b border-border-primary rounded-t-xl">
        <Avatar size="sm" fallback={agent.name.charAt(0)} className="ring-2" style={{ boxShadow: `0 0 0 2px ${agent.color}` }} />
        <div className="flex-1 min-w-0 text-right">
          <p className="font-bold text-[11px] truncate" style={{ color: agent.color }}>{agent.name}</p>
          <p className="text-[9px] text-ink-400 truncate">{agent.roleTitle}</p>
        </div>
        <Led tone={agent.status === "working" ? "green" : agent.status === "waiting" ? "amber" : "idle"} />
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            router.push(`/chat?agent=${encodeURIComponent(agent.id)}`);
          }}
          className="rounded-md border border-border-primary px-2 py-1 text-[9px] text-fg-secondary hover:bg-bg-hover whitespace-nowrap"
        >
          فتح كاملة
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onMinimize(); }}
          className="w-6 h-6 rounded-full hover:bg-ink-700 flex items-center justify-center text-ink-400 hover:text-ink-100"
          aria-label="تصغير"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
          </svg>
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); onClose(); }}
          className="w-6 h-6 rounded-full hover:bg-ink-700 flex items-center justify-center text-ink-400 hover:text-ink-100"
          aria-label="إغلاق"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
        {loading ? (
          <p className="py-6 text-center text-[10px] text-ink-500">جارٍ التحميل...</p>
        ) : messages.length === 0 ? (
          <p className="py-6 text-center text-[10px] text-ink-500">لا توجد رسائل بعد. ابدأ المحادثة!</p>
        ) : (
          <>
            {messages.map((message, idx) => {
              const isHuman = message.role === "user" || message.agentId === "saif-user";
              const isSystem = message.role === "system";

              if (isSystem) {
                return (
                  <div key={message.id} className="flex justify-center">
                    <p className="max-w-[92%] rounded-md border border-ink-700 bg-ink-950/70 px-2 py-1 text-center text-[9px] leading-4 text-ink-400">
                      {cleanMarkdownArtifacts(message.content)}
                    </p>
                  </div>
                );
              }

              // Check if previous message is from same sender for grouping
              const prevMsg = messages[idx - 1];
              const isSameSender = prevMsg && 
                ((isHuman && (prevMsg.role === "user" || prevMsg.agentId === "saif-user")) ||
                 (!isHuman && prevMsg.agentId === message.agentId));

              return (
                <div
                  key={message.id}
                  className={`flex gap-2 ${isHuman ? "justify-end" : "justify-start"}`}
                >
                  {!isSameSender && !isHuman && (
                    <Avatar
                      size="xs"
                      fallback={agent.name.charAt(0)}
                      className="flex-shrink-0 mt-0.5"
                      style={{ backgroundColor: agent.color + "20" }}
                    />
                  )}
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 ${
                      isHuman
                        ? "bg-brand-primary/90 text-fg-inverse rounded-tr-none"
                        : "bg-ink-900 border border-ink-700 rounded-tl-none"
                    }`}
                    style={
                      !isHuman
                        ? { borderColor: `${agent.color}55`, boxShadow: `0 0 12px ${agent.color}14` }
                        : undefined
                    }
                  >
                    {!isSameSender && (
                      <div className="flex items-center gap-1 mb-1">
                        <span
                          className="text-[9px] font-black"
                          style={{ color: isHuman ? "#5ef2a0" : agent.color }}
                        >
                          {isHuman ? "أنت" : agent.name}
                        </span>
                        <span className="ml-auto text-[8px] text-ink-500">
                          {formatTime(message.createdAt)}
                        </span>
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words text-[10px] leading-5">
                      {cleanMarkdownArtifacts(message.content)}
                    </p>
                  </div>
                  {!isSameSender && isHuman && (
                    <Avatar
                      size="xs"
                      fallback="أنت"
                      className="flex-shrink-0 mt-0.5"
                      style={{ backgroundColor: "#5ef2a020" }}
                    />
                  )}
                </div>
              );
            })}

            {/* Typing Indicator */}
            {isTyping && (
              <div className="flex justify-start">
                <div className="flex gap-2">
                  <Avatar size="xs" fallback={agent.name.charAt(0)} className="flex-shrink-0 mt-0.5" style={{ backgroundColor: agent.color + "20" }} />
                  <div className="rounded-2xl bg-ink-900 border border-ink-700 rounded-tl-none px-3 py-2" style={{ borderColor: `${agent.color}55` }}>
                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-black" style={{ color: agent.color }}>
                        {agent.name}
                      </span>
                      <span className="animate-blink text-[10px] text-neon-cyan">يكتب الآن...</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Error Display */}
      {error && (
        <div className="border-t border-ink-700/50 px-3 py-2 bg-rose-900/20 text-rose-300 text-[10px]">
          {error}
        </div>
      )}

      {/* Input Area */}
      <div className="border-t-2 border-ink-700 p-2 bg-ink-950/50 rounded-b-xl">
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
            rows={1}
            placeholder={`اكتب لـ ${agent.name}... (Enter للإرسال)`}
            className="pixel-input min-h-[36px] max-h-20 flex-1 resize-none !text-[10px] !leading-5"
            dir="rtl"
            disabled={sending}
          />
          <Button
            type="button"
            onClick={send}
            disabled={sending || !text.trim()}
            variant="primary"
            size="sm"
            className="!px-3 self-end"
          >
            {sending ? "..." : "↵"}
          </Button>
        </div>
      </div>
    </div>
  );
}