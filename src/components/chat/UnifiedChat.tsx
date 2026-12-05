"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { api } from "@/lib/client/api";
import { Button, Badge, Card, CardHeader, CardTitle, CardContent, Avatar, Input, Textarea, Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/DesignSystem";
import { Led, Panel } from "@/components/ui/Pixel";
import type { Message } from "@/lib/types";
import { cleanMarkdownArtifacts } from "@/lib/chat/cleanMarkdown";
import { formatEventDateTime } from "@/lib/utils";
import { getCanonicalAgentId } from "@/lib/team";

interface ChatChannel {
  id: string;
  type: string;
  name: string | null;
  participantIds: string;
  createdAt: string;
}

interface DiscussionMessage {
  id: string;
  discussionId: string;
  agentId: string | null;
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
  hideSidebarOnMobile?: boolean;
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
          ? <mark key={i} className="bg-status-warning-bg text-status-warning-fg px-0.5 rounded">{part}</mark>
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
  hideSidebarOnMobile = false,
}: UnifiedChatProps) {
  const [discussions, setDiscussions] = useState<Map<string, DiscussionMessage[]>>(new Map());
  const [activeDiscussionId, setActiveDiscussionId] = useState<string | null>(null);
  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [canCreateChannels, setCanCreateChannels] = useState(false);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState("");
  const [newChannelParticipants, setNewChannelParticipants] = useState<string[]>([]);
  const [messages, setMessages] = useState<DiscussionMessage[]>([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [showSidebar, setShowSidebar] = useState(true);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 767px)");
    const syncSidebar = () => setShowSidebar(!(hideSidebarOnMobile && media.matches));
    syncSidebar();
    media.addEventListener("change", syncSidebar);
    return () => media.removeEventListener("change", syncSidebar);
  }, [initialAgentId, hideSidebarOnMobile]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [typingAgentId, setTypingAgentId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch('/api/channels', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'CHANNELS_LOAD_FAILED');
        if (alive) {
          setChannels(data.channels ?? []);
          setCanCreateChannels(Boolean(data.canCreateChannels));
        }
      })
      .catch((error) => console.error('Failed to load channels:', error));
    return () => { alive = false; };
  }, []);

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

    // Team and private channels share the canonical channel-message API.
    if (activeDiscussionId === "team" || activeDiscussionId.startsWith("channel:")) {
      const channelId = activeDiscussionId === "team"
        ? "team"
        : activeDiscussionId.slice("channel:".length);
      api.messages(channelId)

        .then((data) => {
          if (alive) {
            setMessages(data.messages.map((m: Message) => ({
              id: m.id,
              discussionId: activeDiscussionId,
              agentId: m.senderId,
              role: m.senderType === "human" ? "user" : m.senderType === "system" ? "system" : "assistant",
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
              role: m.role === 'owner' ? 'user' : m.role,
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
            role: message.role === "owner" ? "user" : message.role,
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

  const activeChannel = activeDiscussionId?.startsWith("channel:")
    ? channels.find((channel) => channel.id === activeDiscussionId.slice("channel:".length))
    : undefined;
  const targetAgentId = activeDiscussionId === "team"
    ? "ops"
    : activeChannel
      ? (() => {
          try {
            const ids = JSON.parse(activeChannel.participantIds || "[]") as string[];
            return agents.find((agent) => ids.includes(agent.id))?.id ?? "ops";
          } catch { return "ops"; }
        })()
      : activeDiscussionId?.replace("disc-direct-", "") ?? "ops";

  async function send() {
    const message = text.trim();
    if (!message || sending) return;
    setSending(true);
    setText("");
    setTypingAgentId(targetAgentId);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 90000);

      try {
        let result;
        if (activeDiscussionId === "team" || activeDiscussionId?.startsWith("channel:")) {
          const channelId = activeDiscussionId === "team"
            ? "team"
            : activeDiscussionId.slice("channel:".length);
          result = await api.chat(
            { agentId: targetAgentId, channelId, message },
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

        // Reconcile both persisted sides of the exchange immediately.
        const toDiscussionMessage = (item: any, assistant = false): DiscussionMessage => {
          const senderId = item.senderId ?? item.agentId ?? (assistant ? targetAgentId : null);
          const role = item.senderType
            ? item.senderType === 'human' ? 'user' : item.senderType === 'system' ? 'system' : 'assistant'
            : item.role ?? (assistant ? 'assistant' : 'user');
          const agent = agents.find((entry) => entry.id === senderId);
          return {
            id: item.id ?? `local-${Date.now()}-${assistant ? 'a' : 'h'}`,
            discussionId: activeDiscussionId ?? '',
            agentId: senderId,
            role,
            content: item.content ?? '',
            seq: item.seq ?? 0,
            createdAt: item.createdAt ?? new Date().toISOString(),
            agentName: item.agentName ?? agent?.name,
            agentColor: item.agentColor ?? agent?.color,
            agentRoleCode: item.agentRoleCode ?? agent?.role,
          };
        };
        setMessages((previous) => {
          const additions: DiscussionMessage[] = [];
          if (result.human) additions.push(toDiscussionMessage(result.human));
          if (result.agent) additions.push(toDiscussionMessage(result.agent, true));
          else if (result.reply) additions.push(toDiscussionMessage({ content: result.reply }, true));
          return [...previous, ...additions];
        });

        await onChanged();
        if (activeDiscussionId !== "team" && !activeDiscussionId?.startsWith("channel:")) {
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
      setTypingAgentId(null);
    }
  }

  const createChannel = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!newChannelName.trim() || newChannelParticipants.length === 0) return;
    try {
      const response = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newChannelName.trim(), participantIds: newChannelParticipants }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) throw new Error(data.error || 'CHANNEL_CREATE_FAILED');
      const created = data.channel as ChatChannel;
      setChannels((previous) => [...previous.filter((channel) => channel.id !== created.id), created]);
      setActiveDiscussionId(`channel:${created.id}`);
      setNewChannelName('');
      setNewChannelParticipants([]);
      setShowCreateChannel(false);
      onNotify('تم إنشاء القناة الخاصة', 'ok');
    } catch (error) {
      onNotify(error instanceof Error ? error.message : 'تعذر إنشاء القناة', 'err');
    }
  };

  function agentFor(agentId: string | null): ChatAgent | undefined {
    if (!agentId) return undefined;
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
      subtitle={activeDiscussionId === "team" ? "الفريق" : activeChannel ? activeChannel.name || "قناة خاصة" : agents.find(a => `disc-direct-${a.id}` === activeDiscussionId)?.name ?? "محادثة"}
      icon="💬"
      bodyClassName="!p-0 flex min-h-0 flex-col h-full"
      actions={
        <Button variant="ghost" size="xs" onClick={() => setShowSidebar(!showSidebar)} className="px-2">
          {showSidebar ? "إخفاء القائمة" : "إظهار القائمة"}
        </Button>
      }
    >
      <div className="flex-1 flex min-h-0 min-w-0 overflow-hidden">
        {/* Sidebar - Conversations List */}
        {showSidebar && (
          <div className="w-44 sm:w-56 lg:w-72 min-w-0 max-w-[38%] shrink-0 border-l border-border-primary bg-bg-primary/50 flex flex-col">
            {/* Search Bar */}
            <div className="p-2 border-b border-border-primary">
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="بحث في المحادثات..."
                  className="pixel-input w-full pl-8 pr-8 !text-[10px] !leading-4"
                  dir="rtl"
                />
                <svg className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-tertiary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                {searchQuery && (
                  <button
                    onClick={clearSearch}
                    className="absolute left-2 top-1/2 -translate-y-1/2 text-fg-secondary hover:text-fg-primary"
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
                  <div
                    key={discId}
                    className={`w-full text-right p-2 hover:bg-bg-tertiary/50 transition-colors flex items-start gap-2 ${
                      isActive ? "bg-bg-tertiary/50" : ""
                    }`}
                    style={{ borderRight: isActive ? `3px solid ${agent.color}` : "none" }}
                  >
                    <button type="button" onClick={() => setActiveDiscussionId(discId)} aria-label={`فتح محادثة ${agent.name}`} className="shrink-0">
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
                    </button>
                    <div className="flex-1 min-w-0 text-right">
                      <div className="flex items-center justify-between gap-1">
                        <Link href={`/agent/${getCanonicalAgentId(agent)}`} onClick={(event) => event.stopPropagation()} className="font-bold text-[10px] truncate hover:underline" style={{ color: agent.color }}>
                          {agent.name}
                        </Link>
                        {lastTime && (
                          <span className="text-[8px] text-fg-tertiary whitespace-nowrap shrink-0">
                            {formatTime(lastTime)}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <button type="button" onClick={() => setActiveDiscussionId(discId)} className="w-full text-right text-[9px] text-fg-secondary truncate leading-tight">
                          {searchQuery.trim() 
                            ? <>{highlightText(preview, searchQuery)}</>
                            : preview
                          }
                        </button>
                        {unread > 0 && (
                          <Badge variant="success" size="sm" className="shrink-0">
                            {unread}
                          </Badge>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Private channels */}
              {channels.filter((channel) => channel.type !== 'team' && channel.id !== 'team').map((channel) => (
                <button
                  key={channel.id}
                  type="button"
                  onClick={() => setActiveDiscussionId(`channel:${channel.id}`)}
                  className={`w-full text-right p-2 hover:bg-bg-tertiary/50 transition-colors flex items-start gap-2 ${activeDiscussionId === `channel:${channel.id}` ? 'bg-bg-tertiary/50' : ''}`}
                >
                  <Avatar size="sm" fallback="🔒" className="ring-2 ring-ink-700" />
                  <span className="flex-1 min-w-0 text-right text-[10px] font-bold text-fg-secondary truncate">{channel.name || 'قناة خاصة'}</span>
                </button>
              ))}

              {canCreateChannels && <div className="p-2 border-t border-border-primary">
                <button type="button" onClick={() => setShowCreateChannel((value) => !value)} className="w-full rounded-lg border border-border-primary px-2 py-1.5 text-[10px] text-fg-secondary">
                  {showCreateChannel ? 'إلغاء إنشاء قناة' : '+ إنشاء قناة خاصة'}
                </button>
                {showCreateChannel && (
                  <form onSubmit={createChannel} className="mt-2 space-y-2 rounded-lg bg-bg-tertiary p-2">
                    <input value={newChannelName} onChange={(event) => setNewChannelName(event.target.value)} maxLength={80} required className="input w-full text-xs" placeholder="اسم القناة" />
                    <select multiple value={newChannelParticipants} onChange={(event) => setNewChannelParticipants(Array.from(event.target.selectedOptions, (option) => option.value))} className="input w-full min-h-24 text-xs" aria-label="أعضاء القناة">
                      {agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
                    </select>
                    <p className="text-[9px] text-fg-tertiary">اختر عضوًا واحدًا على الأقل. العضو الحالي يُضاف تلقائيًا إذا كان الحساب موظفًا.</p>
                    <Button type="submit" size="xs" disabled={!newChannelName.trim() || newChannelParticipants.length === 0} className="w-full">إنشاء القناة</Button>
                  </form>
                )}
              </div>}

              {/* Team channel */}
              <button
                onClick={() => setActiveDiscussionId("team")}
                className={`w-full text-right p-2 hover:bg-bg-tertiary/50 transition-colors flex items-start gap-2 ${
                  activeDiscussionId === "team" ? "bg-bg-tertiary/50" : ""
                }`}
              >
                <Avatar size="sm" fallback="👥" className="ring-2 ring-ink-700" />
                <div className="flex-1 min-w-0 text-right">
                  <span className="font-bold text-[10px] text-fg-secondary">الفريق (عام)</span>
                  <p className="text-[9px] text-fg-secondary truncate mt-0.5">محادثة جماعية مع الجميع</p>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Chat Header */}
          <div className="flex shrink-0 items-center gap-2 border-b border-border-primary px-3 py-2 bg-bg-primary/50">
            <div className="flex items-center gap-2">
              {activeDiscussionId === "team" ? (
                <>
                  <Avatar size="sm" fallback="👥" className="ring-2 ring-ink-700" />
                  <span className="font-bold text-[11px] text-fg-primary">الفريق</span>
                </>
              ) : activeChannel ? (
                <>
                  <Avatar size="sm" fallback="🔒" className="ring-2 ring-ink-700" />
                  <span className="font-bold text-[11px] text-fg-primary">{activeChannel.name || 'قناة خاصة'}</span>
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
                        <Link href={`/agent/${getCanonicalAgentId(agent)}`} className="font-bold text-[11px] hover:underline" style={{ color: agent.color }}>
                          {agent.name}
                        </Link>
                      </>
                    ) : null;
                  })()}
                </>
              )}
            </div>
            <div className="mr-auto flex items-center gap-2 text-[9px] text-fg-tertiary">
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
              <p className="py-6 text-center text-[10px] text-fg-tertiary">جارٍ تحميل المحادثة...</p>
            ) : filteredMessages.length === 0 ? (
              <p className="py-6 text-center text-[10px] text-fg-tertiary">
                {searchQuery.trim() ? "لا توجد نتائج للبحث" : "ابدأ المحادثة — اكتب رسالة أو اطلب ملخصًا."}
              </p>
            ) : (
              <>
                {filteredMessages.map((message, idx) => {
                  const agent = agentFor(message.agentId);
                  const isHuman = message.role === "user" || message.role === "owner";
                  const isSystem = message.role === "system";

                  if (isSystem) {
                    return (
                      <div key={message.id} className="flex justify-center">
                        <p className="max-w-[92%] rounded-md border border-border-primary bg-bg-primary/70 px-2 py-1 text-center text-[9px] leading-4 text-fg-secondary">
                          {cleanMarkdownArtifacts(message.content)}
                        </p>
                      </div>
                    );
                  }

                  // Check if previous message is from same sender for grouping
                  const prevMsg = filteredMessages[idx - 1];
                  const isSameSender = prevMsg && 
                    ((isHuman && (prevMsg.role === "user" || prevMsg.role === "owner")) ||
                     (!isHuman && prevMsg.agentId === message.agentId));

                  return (
                    <div
                      key={message.id}
                      className={`flex w-full gap-2 ${isHuman ? "justify-start" : "justify-end"}`}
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
                            ? "bg-brand-primary/90 text-fg-inverse rounded-tr-none"
                            : "bg-bg-secondary border border-border-primary rounded-tl-none"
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
                            <span className="mr-auto text-[8px] text-fg-tertiary">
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
                {typingAgentId && (
                  <div className="flex justify-start">
                    {(() => {
                      const agent = agents.find(a => a.id === typingAgentId);
                      return agent ? (
                        <div className="flex gap-2">
                          <Avatar size="sm" fallback={agent.name.charAt(0)} className="flex-shrink-0 mt-0.5" style={{ backgroundColor: agent.color + "20" }} />
                          <div className="rounded-2xl bg-bg-secondary border border-border-primary rounded-tl-none px-3 py-2" style={{ borderColor: `${agent.color}55` }}>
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
            <div className="border-t border-border-primary px-3 py-1.5 bg-bg-primary/50 flex items-center gap-2 text-[10px] text-fg-secondary">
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
          <div className="shrink-0 border-t-2 border-border-primary p-2 bg-bg-primary/50">
            <div className="flex w-full min-w-0 flex-col sm:flex-row items-stretch sm:items-end gap-2">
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
                className="pixel-input min-h-[44px] min-w-0 w-full flex-1 resize-y sm:resize-none !text-sm sm:!text-[10px] !leading-5"
                dir="auto"
                disabled={sending}
              />
              <Button
                type="button"
                onClick={send}
                disabled={sending || !text.trim()}
                variant="primary"
                size="sm"
                className="!px-3 shrink-0 w-full sm:w-auto min-h-[42px] sm:min-w-[72px]"
              >
                {sending ? "جاري..." : "إرسال"}
              </Button>
            </div>
            <p className="text-[8px] text-fg-tertiary mt-1 text-left">Enter للإرسال • Shift+Enter لسطر جديد</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}