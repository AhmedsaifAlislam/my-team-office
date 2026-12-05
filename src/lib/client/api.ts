import type {
  Approval,
  AttachmentRef,
  InboxItem,
  Message,
  OfficeState,
  Order,
} from "@/lib/types";

type ChatExchangeMessage = {
  id: string;
  discussionId?: string;
  channelId?: string;
  agentId?: string | null;
  senderId?: string | null;
  role?: string;
  senderType?: "human" | "agent" | "system";
  content: string;
  seq?: number;
  createdAt: string;
  agentName?: string;
  agentColor?: string;
  agentRoleCode?: string;
};

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const data = (await response.json().catch(() => ({}))) as T & {
    ok?: boolean;
    error?: string;
  };

  if (!response.ok || data.ok === false) {
    throw new Error(data.error || `HTTP_${response.status}`);
  }
  return data;
}

export const api = {
  state: () => request<{ ok: true; state: OfficeState }>("/api/state"),

  health: () =>
    request<{
      ok: true;
      model: {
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
      };
    }>("/api/health"),

  settings: () =>
    request<{
      ok: true;
      elarabyExtensionId: string;
      bridgeToken: string;
      officeUrl: string;
    }>("/api/settings"),

  saveSettings: (elarabyExtensionId: string) =>
    request<{ ok: true }>("/api/settings", {
      method: "POST",
      body: JSON.stringify({ elarabyExtensionId }),
    }),

  inbox: () => request<{ ok: true; items: InboxItem[] }>("/api/inbox"),

  addInbox: (input: {
    rawText: string;
    source?: InboxItem["source"];
    attachments?: AttachmentRef[];
  }) =>
    request<{ ok: true; item: InboxItem }>("/api/inbox", {
      method: "POST",
      body: JSON.stringify(input),
    }),

  process: (itemId?: string) =>
    request<{
      ok: boolean;
      processed?: number;
      orders?: Order[];
      error?: string | null;
    }>("/api/process", {
      method: "POST",
      body: JSON.stringify(itemId ? { itemId } : {}),
    }),

  approve: (approvalId: string, decision: "approved" | "rejected", note?: string) =>
    request<{ ok: true; approval: Approval }>(`/api/approvals/${approvalId}`, {
      method: "POST",
      body: JSON.stringify({ decision, note: note ?? null }),
    }),

  inject: (orderId: string) =>
    request<{ ok: boolean; jobId: string | null; error: string | null }>("/api/inject", {
      method: "POST",
      body: JSON.stringify({ orderId }),
    }),

  chat: (input: { agentId: string; channelId?: string; message: string }, signal?: AbortSignal) =>
    request<{ ok: true; discussionId?: string; channelId?: string; human: ChatExchangeMessage; agent: ChatExchangeMessage; reply?: string; modelUsed?: string; degraded?: boolean }>(
      `/api/agents/${encodeURIComponent(input.agentId)}/chat`,
      {
        method: "POST",
        body: JSON.stringify({ message: input.message, channelId: input.channelId }),
        signal,
      },
    ),

  messages: (channelId: string) =>
    request<{ ok: true; messages: Message[] }>(
      `/api/messages?channelId=${encodeURIComponent(channelId)}`,
    ),

  brief: () => request<{ ok: true; text: string }>("/api/brief", { method: "POST" }),

  reflection: () =>
    request<{ ok: true; text: string }>("/api/reflection", { method: "POST" }),

  pollBridge: () =>
    fetch("/api/bridge/jobs?type=erp_inject", { cache: "no-store" }).catch(() => null),

  updateOrder: (orderId: string, patch: Partial<Order>) =>
    request<{ ok: true; order: Order }>(`/api/orders/${orderId}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  backup: () =>
    request<{ ok: true; backup: { name: string; path: string; sizeKB: number; createdAt: string } }>("/api/system/backup", {
      method: "POST",
    }),

  listBackups: () =>
    request<{ ok: true; backups: Array<{ name: string; path: string; sizeKB: number; createdAt: string }> }>("/api/system/backup"),
};
