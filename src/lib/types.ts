export type AgentStatus = "idle" | "working" | "waiting" | "meeting" | "offline";

export type OrderStatus =
  | "draft"
  | "needs_review"
  | "approved"
  | "injecting"
  | "injected"
  | "verified"
  | "failed";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export type ApprovalType =
  | "order_review"
  | "erp_injection"
  | "status_change"
  | "cost"
  | "external_message";

export type MemoryKind = "case" | "correction" | "reflection" | "sop";

export interface ModelStatus {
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
}

export type BridgeJobType = "maintenance_analyze" | "erp_inject";

export type BridgeJobStatus = "pending" | "claimed" | "done" | "failed";

export interface AgentPermissions {
  canReadInbox: boolean;
  canCreateTasks: boolean;
  canPrepareInjection: boolean;
  canInject: boolean;
  canSendExternal: boolean;
  canApprove: boolean;
  canManageAgents: boolean;
  canManageDiscussions: boolean;
  canManageProposals: boolean;
  canTriggerAutonomous: boolean;
  canManageSettings: boolean;
  canManageBridge: boolean;
  canReadState: boolean;
  canReadDebug: boolean;
}

export interface Agent {
  id: string;
  name: string;
  role: string;
  title: string;
  avatar: string;
  color: string;
  persona: string;
  permissions: AgentPermissions;
  status: AgentStatus;
  currentTask: string | null;
  deskX: number;
  deskY: number;
  createdAt: string;
}

export interface Channel {
  id: string;
  type: "dm" | "team" | "meeting";
  name: string;
  participantIds: string[];
  createdAt: string;
}

export interface Message {
  id: string;
  channelId: string;
  senderType: "human" | "agent" | "system";
  senderId: string | null;
  content: string;
  meta: Record<string, unknown> | string | null;
  seq?: number;
  createdAt: string;
}

export interface Task {
  id: string;
  title: string;
  description: string | null;
  project: string | null;
  assigneeId: string | null;
  status: string;
  priority: string;
  dueAt: string | null;
  createdBy: string | null;
  evidence: string | null;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StructuredMessage {
  casNumber?: string;
  altRequestNumber?: string;
  clientName?: string;
  region?: string;
  address?: string;
  productType?: string;
  complaint?: string;
  bookingDate?: string;
  serviceType?: string;
  hasComplaint?: string;
  sapNumber?: string;
  phone?: string;
  officeNotes?: string;
  callCenterNotes?: string;
  confidence: number;
  rawText: string;
}

export interface InboxItem {
  id: string;
  source: "paste" | "upload" | "capture" | "api" | "demo";
  rawText: string | null;
  attachments: AttachmentRef[];
  structured?: StructuredMessage[]; // Khalifa's extracted fields
  bestSerialImage?: AttachmentRef & { score?: number }; // Best image for serial extraction
  status: "new" | "processing" | "processed" | "failed";
  error: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface AttachmentRef {
  name: string;
  mime: string;
  dataUrl?: string;
  url?: string;
}

export interface MaintenanceResult {
  serialNumber?: string;
  brand?: string;
  model?: string;
  productType?: string;
  productionDate?: string;
  warrantyStatus?: string;
  confidence?: number;
  source?: string;
  raw?: unknown;
}

export interface Order {
  id: string;
  inboxId: string | null;
  orderRef: string | null;
  erpOrderId: string | null;
  customerName: string | null;
  phone: string | null;
  address: string | null;
  deviceType: string | null;
  brand: string | null;
  model: string | null;
  serial: string | null;
  serial2: string | null;
  productionDate: string | null;
  warrantyStatus: string | null;
  complaint: string | null;
  technician: string | null;
  parts: string | null;
  cost: number | null;
  status: OrderStatus;
  confidence: number;
  missingFields: string[];
  conflicts: string[];
  maintenanceResult: MaintenanceResult | null;
  erpPayload: Record<string, unknown> | null;
  injectionResult: Record<string, unknown> | null;
  rawText: string | null;
  autoApprove: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Approval {
  id: string;
  type: ApprovalType;
  orderId: string | null;
  agentId: string | null;
  payload: Record<string, unknown>;
  risk: "low" | "medium" | "high" | "critical";
  status: ApprovalStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
  createdAt: string;
}

export interface Memory {
  id: string;
  agentId: string;
  kind: MemoryKind;
  content: string;
  importance: number;
  embedding: number[] | null;
  orderId: string | null;
  createdAt: string;
  lastAccessedAt: string | null;
}

export interface BridgeJob {
  id: string;
  type: BridgeJobType;
  status: BridgeJobStatus;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UsageRecord {
  id: string;
  agentId: string | null;
  model: string;
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  createdAt: string;
}

export interface OfficeState {
  agents: Agent[];
  channels: Channel[];
  orders: Order[];
  approvals: Approval[];
  inbox: InboxItem[];
  tasks: Task[];
  bridgeJobs: BridgeJob[];
  stats: {
    ordersToday: number;
    pendingApprovals: number;
    injectedToday: number;
    failedToday: number;
    tokensToday: number;
    costToday: number;
  };
}
