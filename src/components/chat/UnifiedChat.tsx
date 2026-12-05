"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { Button, Badge, Card, CardHeader, CardTitle, CardContent, Avatar, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/DesignSystem";
import { Led, Panel } from "@/components/ui/Pixel";
import type { Message } from "@/lib/types";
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

export interface ChatAgent {
  id: string;
  name: string;
  color: string;
  role?: string;
  roleCode?: string;
  title?: string;
  roleTitle?: string;
  status: string;
  avatar?: string;
}

interface UnifiedChatProps {
  agents: ChatAgent[];
  initialAgentId?: string;
  onChanged: () => Promise<void> | void;
  onNotify: (text: string, tone?: "ok" | "err") => void;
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

function formatFullTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function highlightText(text: string, query: string): React.ReactNode {
  if (!query.trim()) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
  return (
    <span>
      {parts.map((part, i) => 
        part.toLowerCase() === query.toLowerCase() 
          ? <mark key={i} className="bg-yellow-400/30 text-yellow-100 px-0.5 rounded">{part}</mark>
          : part
      )}
    </span>
  );
}

export function UnifiedChat({
  agents,
  initialAgentId,
  onChanged,
  onNotify,
}: UnifiedChatProps) {
  const [discussions, setDiscussions] = useState<Map<string, DiscussionMessage[]>>(new Map());
  const [activeDiscussionId, setActiveDiscussionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const typingAgentRef = useRef<string | null>(null);

  // Initialize active discussion
  useEffect(() => {
    if (initialAgentId) {
      const discId = initialAgentId === "team" ? "team" : `disc-direct-${initialAgentId}`;
      setActiveDiscussionId(discId);
    }
  }, [initialAgentId]);

  // Load messages for active discussion
  useEffect(() => {
    if (!activeDiscussionId) {
      setMessages([]);
      setLoading(false);
      return;
    }

    let alive = true;
    setLoading(true);
    
    const cached = discussions.get(activeDiscussionId);
    if (cached) {
      if (alive) {
        setMessages(cached);
        setLoading(false);
      }
      return;
    }

    // For 'team' channel, use old messages API
    if (activeDiscussionId === "team") {
      api.messages("team")
        .then((data) => {
          if (alive) {
            setMessages(data.messages.map((m: Message) => ({
              id: m.id,
              discussionId: "team",
              agentId: m.senderId ?? "system",
              role: m.senderType,
              content: m.content,
              seq: 0,
              createdAt: m.createdAt,
              agentName: agents.find(a => a.id === m.senderId)?.name,
              agentColor: agents.find(a => a.id === m.senderId)?.color,
              agentRoleCode: agents.find(a => a.id === m.senderId)?.role,
            })));
            setLoading(false);
          }
        })
        .catch(() => {
          if (alive) {
            setMessages([]);
            setLoading(false);
          }
        });
    } else {
      // Fetch from discussions API
      fetch(`/api/discussions/${activeDiscussionId}`, { cache: "no-store" })
        .then(res => res.json())
        .then(data => {
          if (alive) {
            const msgs = (data.messages ?? []).map((m: DiscussionMessage) => ({
              ...m,
              role: m.agentId === 'saif-user' ? 'user' : 'assistant',
            }));
            setMessages(msgs);
            setDiscussions(prev => new Map(prev).set(activeDiscussionId, msgs));
            setLoading(false);
          }
        })
        .catch(() => {
          if (alive) {
            setMessages([]);
            setLoading(false);
          }
        });
    }

    return () => { alive = false; };
  }, [activeDiscussionId, discussions, agents]);

  // Refresh the active conversation when its docked window sends a message.
  useEffect(() => {
    const syncMessages = (event: Event) => {
      const detail = (event as CustomEvent<{ discussionId?: string }>).detail;
      if (!activeDiscussionId || detail?.discussionId !== activeDiscussionId || activeDiscussionId === "team") return;

      fetch(`/api/discussions/${activeDiscussionId}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data) return;
          const nextMessages = (data.messages ?? []).map((message: DiscussionMessage) => ({
            ...message,
            role: message.agentId === "saif-user" ? "user" : "assistant",
          }));
          setMessages(nextMessages);
          setDiscussions((previous) => new Map(previous).set(activeDiscussionId, nextMessages));
        })
        .catch(() => undefined);
    };

    window.addEventListener("agent-discussion-updated", syncMessages);
    return () => window.removeEventListener("agent-discussion-updated", syncMessages);
  }, [activeDiscussionId]);

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const targetAgentId = activeDiscussionId === "team" 
    ? "ops" 
    : activeDiscussionId?.replace("disc-direct-", "") ?? "ops";

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setText("");
    typingAgentRef.current = targetAgentId;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000);

      try {
        let result;
        if (activeDiscussionId === "team") {
          result = await api.chat(
            { agentId: targetAgentId, channelId: "team", message },
            controller.signal
          );
        } else {
          const res = await fetch(`/api/agents/${targetAgentId}/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message, discussionId: activeDiscussionId }),
            signal: controller.signal,
          });
          
          if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err?.error || 'فشل في الرد');
          }
          result = await res.json();
        }

        // Update local messages immediately
        setMessages(prev => {
          const newMsgs = [];
          if (activeDiscussionId !== "team" && result.human) {
            newMsgs.push(result.human);
          }
          if (result.agent || result.reply) {
            newMsgs.push({
              id: `msg-a-${Date.now()}`,
              discussionId: activeDiscussionId ?? "",
              agentId: targetAgentId,
              role: 'assistant',
              content: result.reply ?? result.agent?.content ?? '',
              seq: 0,
              createdAt: new Date().toISOString(),
              agentName: agents.find(a => a.id === targetAgentId)?.name,
              agentColor: agents.find(a => a.id === targetAgentId)?.color,
              agentRoleCode: agents.find(a => a.id === targetAgentId)?.role,
            });
          }
          return [...prev, ...newMsgs];
        });

        await onChanged();
        if (activeDiscussionId !== "team") {
          window.dispatchEvent(new CustomEvent("agent-discussion-updated", {
            detail: { discussionId: activeDiscussionId },
          }));
        }
      } finally {
        clearTimeout(timeoutId);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        onNotify("انتهت مهلة الانتظار — لم يستجب الخادم خلال 90 ثانية", "err");
      } else {
        onNotify(error instanceof Error ? error.message : String(error), "err");
      }
      setText(message);
    } finally {
      setSending(false);
      typingAgentRef.current = null;
    }
  }

  function agentFor(agentId: string): ChatAgent | undefined {
    return agents.find((agent) => agent.id === agentId);
  }

  function getLastMessage(discussionId: string): DiscussionMessage | undefined {
    const msgs = discussions.get(discussionId);
    return msgs?.[msgs.length - 1];
  }

  function getUnreadCount(discussionId: string): number {
    // Simplified - could track read receipts
    return 0;
  }

  const filteredMessages = searchQuery.trim()
    ? messages.filter(m => m.content.toLowerCase().includes(searchQuery.toLowerCase()))
    : messages;

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
  };

  const clearSearch = () => setSearchQuery("");

  const sidebarConversations = agents.map(agent => {
    const discId = `disc-direct-${agent.id}`;
    const lastMsg = getLastMessage(discId);
    return {
      agent,
      discId,
      lastMessage: lastMsg?.content ?? "لا توجد رسائل بعد",
      lastTime: lastMsg?.createdAt,
      unread: getUnreadCount(discId),
    };
  });

  return (
    <Panel
      title="الدردشات"
      subtitle={activeDiscussionId === "team" ? "الفريق" : agents.find(a => `disc-direct-${a.id}` === activeDiscussionId)?.name ?? "محادثة"}
      icon="💬"
      bodyClassName="flex min-h-0 flex-col h-full"
      actions={
        <Button variant="ghost" size="xs" onClick={() => setShowSidebar(!showSidebar)} className="px-2">
          {showSidebar ? "إخفاء القائمة" : "إظهار القائمة"}
        </Button>
      }
    >
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Sidebar - Conversations List */}
        {showSidebar && (
          <div className="w-72 min-w-72 border-l border-ink-800 bg-ink-950/50 flex flex-col">
            {/* Search Bar */}
            <div className="p-2 border-b border-ink-800">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="بحث في المحادثات..."
                  className="pixel-input w-full pl-8 pr-8 !text-[10px] !leading-4"
                  dir="auto"
                />
                <svg className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                {searchQuery && (
                  <button
                    onClick={clearSearch}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-ink-400 hover:text-ink-200"
                    aria-label="مسح البحث"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            </div>

            {/* Conversations List */}
            <div className="flex-1 overflow-y-auto">
              {sidebarConversations.map(({ agent, discId, lastMessage, lastTime, unread }) => {
                const isActive = discId === activeDiscussionId;
                const preview = searchQuery.trim()
                  ? lastMessage // Show full last message when searching
                  : lastMessage.length > 50
                    ? lastMessage.slice(0, 50) + "..."
                    : lastMessage;

                return (
                  <button
                    key={discId}
                    onClick={() => setActiveDiscussionId(discId)}
                    className={`w-full text-right p-2 hover:bg-ink-800/50 transition-colors flex items-start gap-2 ${
                      isActive ? "bg-ink-700/50" : ""
                    }`}
                    style={{ borderRight: isActive ? `3px solid ${agent.color}` : "none" }}
                  >
                    <Avatar
                      size="sm"
                      fallback={agent.name.charAt(0)}
                      className={`ring-2 ${isActive ? `ring-[${agent.color}]` : "ring-ink-700"} relative`}
                    >
                      <Led
                        tone={
                          agent.status === "working" ? "green"
                          : agent.status === "waiting" ? "amber"
                          : "idle"
                        }
                      />
                    </Avatar>
                    <div className="flex-1 min-w-0 text-right">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-[10px] truncate" style={{ color: agent.color }}>
                          {agent.name}
                        </span>
                        {lastTime && (
                          <span className="text-[8px] text-ink-500 whitespace-nowrap shrink-0">
                            {formatTime(lastTime)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <p className="text-[9px] text-ink-400 truncate leading-tight">
                          {searchQuery.trim() 
                            ? <>{highlightText(preview, searchQuery)}</>
                            : preview
                          }
                        </p>
                        {unread > 0 && (
                          <Badge variant="success" size="sm" className="shrink-0">
                            {unread}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Team channel */}
              <button
                onClick={() => setActiveDiscussionId("team")}
                className={`w-full text-right p-2 hover:bg-ink-800/50 transition-colors flex items-start gap-2 ${
                  activeDiscussionId === "team" ? "bg-ink-700/50" : ""
                }`}
              >
                <Avatar size="sm" fallback="👥" className="ring-2 ring-ink-700" />
                <div className="flex-1 min-w-0 text-right">
                  <span className="font-bold text-[10px] text-ink-300">الفريق (عام)</span>
                  <p className="text-[9px] text-ink-400 truncate mt-0.5">محادثة جماعية مع الجميع</p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Chat Header */}
          <div className="flex items-center gap-2 border-b border-ink-800 px-3 py-2 bg-ink-950/50">
            <div className="flex items-center gap-2">
              {activeDiscussionId === "team" ? (
                <>
                  <Avatar size="sm" fallback="👥" className="ring-2 ring-ink-700" />
                  <span className="font-bold text-[11px] text-ink-200">الفريق</span>
                </>
              ) : (
                <>
                  {(() => {
                    const agent = agents.find(a => `disc-direct-${a.id}` === activeDiscussionId);
                    return agent ? (
                      <>
                        <Avatar
                          size="sm"
                          fallback={agent.name.charAt(0)}
                          className={`ring-2 ring-[${agent.color}] relative`}
                        >
                          <Led
                            tone={
                              agent.status === "working" ? "green"
                              : agent.status === "waiting" ? "amber"
                              : "idle"
                            }
                          />
                        </Avatar>
                        <span className="font-bold text-[11px]" style={{ color: agent.color }}>
                          {agent.name}
                        </span>
                      </>
                    ) : null;
                  })()}
                </>
              )}
            </div>
            <div className="mr-auto flex items-center gap-2 text-[9px] text-ink-500">
              <Led tone="cyan" /> مباشر
              {searchQuery.trim() && (
                <Badge variant="info" size="sm">
                  {filteredMessages.length} نتيجة
                </Badge>
              )}
            </div>
          </div>

          {/* Messages Area */}
          <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3">
            {loading ? (
              <p className="py-6 text-center text-[10px] text-ink-500">جارٍ تحميل المحادثة...</p>
            ) : filteredMessages.length === 0 ? (
              <p className="py-6 text-center text-[10px] text-ink-500">
                {searchQuery.trim() ? "لا توجد نتائج للبحث" : "ابدأ المحادثة — اكتب رسالة أو اطلب ملخصًا."}
              </p>
            ) : (
              <>
                {filteredMessages.map((message, idx) => {
                  const agent = agentFor(message.agentId);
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
                  const prevMsg = filteredMessages[idx - 1];
                  const isSameSender = prevMsg && 
                    ((isHuman && (prevMsg.role === "user" || prevMsg.agentId === "saif-user")) ||
                     (!isHuman && prevMsg.agentId === message.agentId));

                  return (
                    <div
                      key={message.id}
                      className={`flex gap-2 ${isHuman ? "justify-start" : "justify-end"}`}
                    >
                      {!isSameSender && isHuman && (
                        <Avatar
                          size="sm"
                          fallback="أنت"
                          className="flex-shrink-0 mt-0.5"
                          style={{ backgroundColor: "#5ef2a020" }}
                        />
                      )}
                      <div
                        className={`max-w-[80%] rounded-2xl px-3 py-2 ${
                          isHuman
                            ? "bg-brand-primary/90 text-fg-inverse rounded-tl-none"
                            : "bg-ink-900 border border-ink-700 rounded-tr-none"
                        }`}
                        style={
                          !isHuman && agent
                            ? { borderColor: `${agent.color}55`, boxShadow: `0 0 12px ${agent.color}14` }
                            : undefined
                        }
                      >
                        {!isSameSender && (
                          <div className="flex items-center gap-1 mb-1">
                            <span
                              className="text-[9px] font-black"
                              style={{ color: isHuman ? "#5ef2a0" : agent?.color ?? "#5ee7f2" }}
                            >
                              {isHuman ? "أنت" : agent?.name ?? "وكيل"}
                            </span>
                            <span className="mr-auto text-[8px] text-ink-500">
                              {formatTime(message.createdAt)}
                            </span>
                          </div>
                        )}
                        <p className="whitespace-pre-wrap break-words text-[10px] leading-5">
                          {searchQuery.trim() 
                            ? <>{highlightText(cleanMarkdownArtifacts(message.content), searchQuery)}</>
                            : cleanMarkdownArtifacts(message.content)
                          }
                        </p>
                      </div>
                      {!isSameSender && !isHuman && (
                        <Avatar
                          size="sm"
                          fallback={agent?.name.charAt(0) ?? "🤖"}
                          className="flex-shrink-0 mt-0.5"
                          style={{ backgroundColor: agent?.color + "20" }}
                        />
                      )}
                    </div>
                  );
                })}

                {/* Typing Indicator */}
                {typingAgentRef.current && (
                  <div className="flex justify-start">
                    {(() => {
                      const agent = agents.find(a => a.id === typingAgentRef.current);
                      return agent ? (
                        <div className="flex gap-2">
                          <Avatar size="sm" fallback={agent.name.charAt(0)} className="flex-shrink-0 mt-0.5" style={{ backgroundColor: agent.color + "20" }} />
                          <div className="rounded-2xl bg-ink-900 border border-ink-700 rounded-tl-none px-3 py-2" style={{ borderColor: `${agent.color}55` }}>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] font-black" style={{ color: agent.color }}>
                                {agent.name}
                              </span>
                              <span className="animate-blink text-[10px] text-neon-cyan">يكتب الآن...</span>
                            </div>
                          </div>
                        </div>
                      ) : null;
                    })()}
                  </div>
                )}

                <div ref={messagesEndRef} />
              </>
            )}
          </div>

          {/* Search Results Navigation */}
          {searchQuery.trim() && filteredMessages.length > 0 && (
            <div className="border-t border-ink-800 px-3 py-1.5 bg-ink-950/50 flex items-center gap-2 text-[10px] text-ink-400">
              <span>نتيجة {filteredMessages.findIndex(m => m.content.toLowerCase().includes(searchQuery.toLowerCase())) + 1} من {filteredMessages.length}</span>
              <Button variant="ghost" size="xs" onClick={() => {
                // Scroll to next match
                const nextIdx = filteredMessages.findIndex((m, i) => 
                  i > filteredMessages.findIndex(m => m.content.toLowerCase().includes(searchQuery.toLowerCase())) &&
                  m.content.toLowerCase().includes(searchQuery.toLowerCase())
                );
                if (nextIdx >= 0) {
                  const el = scrollRef.current?.querySelector(`[data-msg-idx="${nextIdx}"]`);
                  el?.scrollIntoView({ behavior: "smooth", block: "center" });
                }
              }}>
                التالي
              </Button>
            </div>
          )}

          {/* Input Area */}
          <div className="border-t-2 border-ink-700 p-2 bg-ink-950/50">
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
                placeholder={activeDiscussionId === "team" ? "اكتب للفريق... (Enter للإرسال)" : `اكتب لـ ${agents.find(a => `disc-direct-${a.id}` === activeDiscussionId)?.name ?? "الموظف"}... (Enter للإرسال)`}
                className="pixel-input min-h-[42px] flex-1 resize-none !text-[10px] !leading-5"
                dir="auto"
                disabled={sending}
              />
              <Button
                type="button"
                onClick={send}
                disabled={sending || !text.trim()}
                variant="primary"
                size="sm"
                className="!px-3"
              >
                {sending ? "جاري..." : "إرسال"}
              </Button>
            </div>
            <p className="text-[8px] text-ink-500 mt-1 text-left">Enter للإرسال • Shift+Enter لسطر جديد</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}