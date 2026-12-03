import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PERSONAS, OPS_AGENT_ID, SULTAN_AGENT_ID } from "../agents/personas";
import { tokenize, todayKey } from "../arabic";
import type {
  Agent,
  AgentStatus,
  Approval,
  ApprovalStatus,
  ApprovalType,
  BridgeJob,
  BridgeJobType,
  Channel,
  InboxItem,
  Memory,
  MemoryKind,
  Message,
  OfficeState,
  Order,
  OrderStatus,
  StructuredMessage,
  Task,
  UsageRecord,
} from "../types";

const globalForDb = globalThis as unknown as { __officeDb?: Database.Database };

const DB_PATH =
  process.env.DATABASE_PATH || path.join(process.cwd(), "data", "office.db");

function createDb(): Database.Database {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const database = new Database(DB_PATH);
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.pragma("busy_timeout = 5000");
  database.exec(SCHEMA);
  migrate(database);
  return database;
}

function migrate(database: Database.Database): void {
  const columns = database.prepare("PRAGMA table_info(orders)").all() as Array<{ name: string }>;
  const names = new Set(columns.map((column) => column.name));
  if (!names.has("erp_order_id")) {
    database.exec("ALTER TABLE orders ADD COLUMN erp_order_id TEXT");
  }
  if (!names.has("auto_approve")) {
    database.exec("ALTER TABLE orders ADD COLUMN auto_approve INTEGER NOT NULL DEFAULT 0");
  }

  // Migration for inbox_items: add structured column
  const inboxColumns = database.prepare("PRAGMA table_info(inbox_items)").all() as Array<{ name: string }>;
  const inboxNames = new Set(inboxColumns.map((column) => column.name));
  if (!inboxNames.has("structured")) {
    database.exec("ALTER TABLE inbox_items ADD COLUMN structured TEXT NOT NULL DEFAULT '[]'");
  }
  // Migration for best_serial_image column
  if (!inboxNames.has("best_serial_image")) {
    database.exec("ALTER TABLE inbox_items ADD COLUMN best_serial_image TEXT");
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS agents (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  title TEXT,
  avatar TEXT,
  color TEXT,
  persona TEXT NOT NULL,
  permissions TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'idle',
  current_task TEXT,
  desk_x INTEGER DEFAULT 0,
  desk_y INTEGER DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  name TEXT,
  participant_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  channel_id TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_id TEXT,
  content TEXT NOT NULL,
  meta TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_messages_channel ON messages(channel_id, created_at);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  project TEXT,
  assignee_id TEXT,
  status TEXT NOT NULL DEFAULT 'INBOX',
  priority TEXT NOT NULL DEFAULT 'medium',
  due_at TEXT,
  created_by TEXT,
  evidence TEXT,
  next_action TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbox_items (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  raw_text TEXT,
  attachments TEXT NOT NULL DEFAULT '[]',
  structured TEXT NOT NULL DEFAULT '[]',
  best_serial_image TEXT, -- Stores the best image for serial extraction
  status TEXT NOT NULL DEFAULT 'new',
  error TEXT,
  created_at TEXT NOT NULL,
  processed_at TEXT
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  inbox_id TEXT,
  order_ref TEXT,
  erp_order_id TEXT,
  customer_name TEXT,
  phone TEXT,
  address TEXT,
  device_type TEXT,
  brand TEXT,
  model TEXT,
  serial TEXT,
  serial2 TEXT,
  production_date TEXT,
  warranty_status TEXT,
  complaint TEXT,
  technician TEXT,
  parts TEXT,
  cost REAL,
  status TEXT NOT NULL DEFAULT 'draft',
  confidence REAL NOT NULL DEFAULT 0,
  missing_fields TEXT NOT NULL DEFAULT '[]',
  conflicts TEXT NOT NULL DEFAULT '[]',
  maintenance_result TEXT,
  erp_payload TEXT,
  injection_result TEXT,
  raw_text TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_serial ON orders(serial);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  order_id TEXT,
  agent_id TEXT,
  payload TEXT NOT NULL DEFAULT '{}',
  risk TEXT NOT NULL DEFAULT 'medium',
  status TEXT NOT NULL DEFAULT 'pending',
  decided_by TEXT,
  decided_at TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status, created_at);

CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  content TEXT NOT NULL,
  importance INTEGER NOT NULL DEFAULT 5,
  embedding TEXT,
  order_id TEXT,
  created_at TEXT NOT NULL,
  last_accessed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_memories_agent ON memories(agent_id, created_at);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS usage (
  id TEXT PRIMARY KEY,
  agent_id TEXT,
  model TEXT,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_usd REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bridge_jobs (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payload TEXT NOT NULL DEFAULT '{}',
  result TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bridge_status ON bridge_jobs(type, status, created_at);
`;

export const db: Database.Database =
  globalForDb.__officeDb ?? createDb();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__officeDb = db;
}

export function newId(prefix = ""): string {
  return `${prefix}${crypto.randomUUID()}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return fallback;
  }
}

function json(value: unknown): string {
  return JSON.stringify(value ?? null);
}

/* ────────────────────────────── Agents ────────────────────────────── */

function mapAgent(row: Record<string, unknown>): Agent {
  return {
    id: String(row.id),
    name: String(row.name),
    role: String(row.role),
    title: String(row.title ?? ""),
    avatar: String(row.avatar ?? "🤖"),
    color: String(row.color ?? "#5ef2a0"),
    persona: String(row.persona ?? ""),
    permissions: parseJson(row.permissions, {
      canReadInbox: false,
      canCreateTasks: false,
      canPrepareInjection: false,
      canInject: false,
      canSendExternal: false,
      canApprove: false,
      canManageAgents: false,
    }),
    status: String(row.status) as AgentStatus,
    currentTask: row.current_task ? String(row.current_task) : null,
    deskX: Number(row.desk_x ?? 0),
    deskY: Number(row.desk_y ?? 0),
    createdAt: String(row.created_at),
  };
}

export function getAgents(): Agent[] {
  return db.prepare("SELECT * FROM agents ORDER BY created_at ASC").all().map((r) => mapAgent(r as Record<string, unknown>));
}

export function getAgent(id: string): Agent | null {
  const row = db.prepare("SELECT * FROM agents WHERE id = ?").get(id);
  return row ? mapAgent(row as Record<string, unknown>) : null;
}

export function updateAgent(
  id: string,
  patch: Partial<Pick<Agent, "status" | "currentTask">>,
): void {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.status !== undefined) {
    sets.push("status = ?");
    values.push(patch.status);
  }
  if (patch.currentTask !== undefined) {
    sets.push("current_task = ?");
    values.push(patch.currentTask);
  }
  if (!sets.length) return;
  values.push(id);
  db.prepare(`UPDATE agents SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

/* ────────────────────────────── Channels / Messages ────────────────────────────── */

function mapChannel(row: Record<string, unknown>): Channel {
  return {
    id: String(row.id),
    type: String(row.type) as Channel["type"],
    name: String(row.name ?? ""),
    participantIds: parseJson<string[]>(row.participant_ids, []),
    createdAt: String(row.created_at),
  };
}

export function getChannels(): Channel[] {
  return db.prepare("SELECT * FROM channels ORDER BY created_at ASC").all().map((r) => mapChannel(r as Record<string, unknown>));
}

function mapMessage(row: Record<string, unknown>): Message {
  return {
    id: String(row.id),
    channelId: String(row.channel_id),
    senderType: String(row.sender_type) as Message["senderType"],
    senderId: row.sender_id ? String(row.sender_id) : null,
    content: String(row.content),
    meta: parseJson<Record<string, unknown> | null>(row.meta, null),
    createdAt: String(row.created_at),
  };
}

export function getMessages(channelId: string, limit = 60): Message[] {
  const rows = db
    .prepare(
      "SELECT * FROM messages WHERE channel_id = ? ORDER BY created_at DESC LIMIT ?",
    )
    .all(channelId, limit);
  return rows.map((r) => mapMessage(r as Record<string, unknown>)).reverse();
}

export function addMessage(
  channelId: string,
  senderType: Message["senderType"],
  senderId: string | null,
  content: string,
  meta: Record<string, unknown> | null = null,
): Message {
  const message: Message = {
    id: newId("msg_"),
    channelId,
    senderType,
    senderId,
    content,
    meta,
    createdAt: nowIso(),
  };
  db.prepare(
    "INSERT INTO messages (id, channel_id, sender_type, sender_id, content, meta, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    message.id,
    message.channelId,
    message.senderType,
    message.senderId,
    message.content,
    message.meta ? json(message.meta) : null,
    message.createdAt,
  );
  return message;
}

/* ────────────────────────────── Tasks ────────────────────────────── */

function mapTask(row: Record<string, unknown>): Task {
  return {
    id: String(row.id),
    title: String(row.title),
    description: row.description ? String(row.description) : null,
    project: row.project ? String(row.project) : null,
    assigneeId: row.assignee_id ? String(row.assignee_id) : null,
    status: String(row.status),
    priority: String(row.priority),
    dueAt: row.due_at ? String(row.due_at) : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    evidence: row.evidence ? String(row.evidence) : null,
    nextAction: row.next_action ? String(row.next_action) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getTasks(): Task[] {
  return db.prepare("SELECT * FROM tasks ORDER BY created_at DESC").all().map((r) => mapTask(r as Record<string, unknown>));
}

export function createTask(input: {
  title: string;
  description?: string | null;
  project?: string | null;
  assigneeId?: string | null;
  status?: string;
  priority?: string;
  dueAt?: string | null;
  createdBy?: string | null;
  evidence?: string | null;
  nextAction?: string | null;
}): Task {
  const now = nowIso();
  const task: Task = {
    id: newId("task_"),
    title: input.title,
    description: input.description ?? null,
    project: input.project ?? null,
    assigneeId: input.assigneeId ?? null,
    status: input.status ?? "INBOX",
    priority: input.priority ?? "medium",
    dueAt: input.dueAt ?? null,
    createdBy: input.createdBy ?? null,
    evidence: input.evidence ?? null,
    nextAction: input.nextAction ?? null,
    createdAt: now,
    updatedAt: now,
  };
  db.prepare(
    "INSERT INTO tasks (id, title, description, project, assignee_id, status, priority, due_at, created_by, evidence, next_action, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    task.id,
    task.title,
    task.description,
    task.project,
    task.assigneeId,
    task.status,
    task.priority,
    task.dueAt,
    task.createdBy,
    task.evidence,
    task.nextAction,
    task.createdAt,
    task.updatedAt,
  );
  return task;
}

export function updateTask(id: string, patch: Partial<Task>): void {
  const map: Record<string, string> = {
    title: "title",
    description: "description",
    project: "project",
    assigneeId: "assignee_id",
    status: "status",
    priority: "priority",
    dueAt: "due_at",
    evidence: "evidence",
    nextAction: "next_action",
  };
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(map)) {
    if (patch[key as keyof Task] !== undefined) {
      sets.push(`${column} = ?`);
      values.push(patch[key as keyof Task]);
    }
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  values.push(nowIso());
  values.push(id);
  db.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

/* ────────────────────────────── Inbox ────────────────────────────── */

function mapInbox(row: Record<string, unknown>): InboxItem {
  return {
    id: String(row.id),
    source: String(row.source) as InboxItem["source"],
    rawText: row.raw_text ? String(row.raw_text) : null,
    attachments: parseJson(row.attachments, []),
    bestSerialImage: row.best_serial_image ? JSON.parse(String(row.best_serial_image)) : undefined,
    status: String(row.status) as InboxItem["status"],
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    processedAt: row.processed_at ? String(row.processed_at) : null,
  };
}

export function getInboxItems(limit = 60): InboxItem[] {
  return db
    .prepare("SELECT * FROM inbox_items ORDER BY created_at DESC LIMIT ?")
    .all(limit)
    .map((r) => mapInbox(r as Record<string, unknown>));
}

export function getInboxItem(id: string): InboxItem | null {
  const row = db.prepare("SELECT * FROM inbox_items WHERE id = ?").get(id);
  return row ? mapInbox(row as Record<string, unknown>) : null;
}

export function addInboxItem(input: {
  source: InboxItem["source"];
  rawText?: string | null;
  attachments?: InboxItem["attachments"];
  structured?: StructuredMessage[];
  bestSerialImage?: InboxItem["bestSerialImage"];
}): InboxItem {
  const item: InboxItem = {
    id: newId("inbox_"),
    source: input.source,
    rawText: input.rawText ?? null,
    attachments: input.attachments ?? [],
    structured: input.structured,
    bestSerialImage: input.bestSerialImage,
    status: "new",
    error: null,
    createdAt: nowIso(),
    processedAt: null,
  };
  db.prepare(
    "INSERT INTO inbox_items (id, source, raw_text, attachments, structured, best_serial_image, status, error, created_at, processed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    item.id,
    item.source,
    item.rawText,
    json(item.attachments),
    json(item.structured ?? []),
    item.bestSerialImage ? json(item.bestSerialImage) : null,
    item.status,
    item.error,
    item.createdAt,
    item.processedAt,
  );
  return item;
}

export function updateInboxItem(
  id: string,
  patch: Partial<Pick<InboxItem, "status" | "error" | "processedAt">>,
): void {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.status !== undefined) {
    sets.push("status = ?");
    values.push(patch.status);
  }
  if (patch.error !== undefined) {
    sets.push("error = ?");
    values.push(patch.error);
  }
  if (patch.processedAt !== undefined) {
    sets.push("processed_at = ?");
    values.push(patch.processedAt);
  }
  if (!sets.length) return;
  values.push(id);
  db.prepare(`UPDATE inbox_items SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

/* ────────────────────────────── Orders ────────────────────────────── */

function mapOrder(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    inboxId: row.inbox_id ? String(row.inbox_id) : null,
    orderRef: row.order_ref ? String(row.order_ref) : null,
    erpOrderId: row.erp_order_id ? String(row.erp_order_id) : null,
    customerName: row.customer_name ? String(row.customer_name) : null,
    phone: row.phone ? String(row.phone) : null,
    address: row.address ? String(row.address) : null,
    deviceType: row.device_type ? String(row.device_type) : null,
    brand: row.brand ? String(row.brand) : null,
    model: row.model ? String(row.model) : null,
    serial: row.serial ? String(row.serial) : null,
    serial2: row.serial2 ? String(row.serial2) : null,
    productionDate: row.production_date ? String(row.production_date) : null,
    warrantyStatus: row.warranty_status ? String(row.warranty_status) : null,
    complaint: row.complaint ? String(row.complaint) : null,
    technician: row.technician ? String(row.technician) : null,
    parts: row.parts ? String(row.parts) : null,
    cost: row.cost === null || row.cost === undefined ? null : Number(row.cost),
    status: String(row.status) as OrderStatus,
    confidence: Number(row.confidence ?? 0),
    missingFields: parseJson<string[]>(row.missing_fields, []),
    conflicts: parseJson<string[]>(row.conflicts, []),
    maintenanceResult: parseJson(row.maintenance_result, null),
    erpPayload: parseJson(row.erp_payload, null),
    injectionResult: parseJson(row.injection_result, null),
    rawText: row.raw_text ? String(row.raw_text) : null,
    autoApprove: Number(row.auto_approve ?? 0) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getOrders(limit = 100): Order[] {
  return db
    .prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT ?")
    .all(limit)
    .map((r) => mapOrder(r as Record<string, unknown>));
}

export function getOrder(id: string): Order | null {
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
  return row ? mapOrder(row as Record<string, unknown>) : null;
}

export function getOrderBySerial(serial: string): Order | null {
  const row = db.prepare("SELECT * FROM orders WHERE serial = ? ORDER BY created_at DESC LIMIT 1").get(serial);
  return row ? mapOrder(row as Record<string, unknown>) : null;
}

export function createOrder(input: {
  inboxId?: string | null;
  orderRef?: string | null;
  erpOrderId?: string | null;
  customerName?: string | null;
  phone?: string | null;
  address?: string | null;
  deviceType?: string | null;
  brand?: string | null;
  model?: string | null;
  serial?: string | null;
  serial2?: string | null;
  productionDate?: string | null;
  warrantyStatus?: string | null;
  complaint?: string | null;
  technician?: string | null;
  parts?: string | null;
  cost?: number | null;
  status?: OrderStatus;
  confidence?: number;
  missingFields?: string[];
  conflicts?: string[];
  rawText?: string | null;
  autoApprove?: boolean;
}): Order {
  const now = nowIso();
  const order: Order = {
    id: newId("ord_"),
    inboxId: input.inboxId ?? null,
    orderRef: input.orderRef ?? null,
    erpOrderId: input.erpOrderId ?? null,
    customerName: input.customerName ?? null,
    phone: input.phone ?? null,
    address: input.address ?? null,
    deviceType: input.deviceType ?? null,
    brand: input.brand ?? null,
    model: input.model ?? null,
    serial: input.serial ?? null,
    serial2: input.serial2 ?? null,
    productionDate: input.productionDate ?? null,
    warrantyStatus: input.warrantyStatus ?? null,
    complaint: input.complaint ?? null,
    technician: input.technician ?? null,
    parts: input.parts ?? null,
    cost: input.cost ?? null,
    status: input.status ?? "draft",
    confidence: input.confidence ?? 0,
    missingFields: input.missingFields ?? [],
    conflicts: input.conflicts ?? [],
    maintenanceResult: null,
    erpPayload: null,
    injectionResult: null,
    rawText: input.rawText ?? null,
    autoApprove: input.autoApprove ?? false,
    createdAt: now,
    updatedAt: now,
  };
  db.prepare(
    `INSERT INTO orders (id, inbox_id, order_ref, erp_order_id, customer_name, phone, address, device_type, brand, model, serial, serial2, production_date, warranty_status, complaint, technician, parts, cost, status, confidence, missing_fields, conflicts, maintenance_result, erp_payload, injection_result, raw_text, auto_approve, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    order.id,
    order.inboxId,
    order.orderRef,
    order.erpOrderId,
    order.customerName,
    order.phone,
    order.address,
    order.deviceType,
    order.brand,
    order.model,
    order.serial,
    order.serial2,
    order.productionDate,
    order.warrantyStatus,
    order.complaint,
    order.technician,
    order.parts,
    order.cost,
    order.status,
    order.confidence,
    json(order.missingFields),
    json(order.conflicts),
    json(order.maintenanceResult),
    json(order.erpPayload),
    json(order.injectionResult),
    order.rawText,
    order.autoApprove ? 1 : 0,
    order.createdAt,
    order.updatedAt,
  );
  return order;
}

export function updateOrder(
  id: string,
  patch: Partial<
    Pick<
      Order,
      | "orderRef"
      | "erpOrderId"
      | "customerName"
      | "phone"
      | "address"
      | "deviceType"
      | "brand"
      | "model"
      | "serial"
      | "serial2"
      | "productionDate"
      | "warrantyStatus"
      | "complaint"
      | "technician"
      | "parts"
      | "cost"
      | "status"
      | "confidence"
      | "missingFields"
      | "conflicts"
      | "maintenanceResult"
      | "erpPayload"
      | "injectionResult"
      | "autoApprove"
    >
  >,
): void {
  const map: Record<string, string> = {
    orderRef: "order_ref",
    erpOrderId: "erp_order_id",
    customerName: "customer_name",
    phone: "phone",
    address: "address",
    deviceType: "device_type",
    brand: "brand",
    model: "model",
    serial: "serial",
    serial2: "serial2",
    productionDate: "production_date",
    warrantyStatus: "warranty_status",
    complaint: "complaint",
    technician: "technician",
    parts: "parts",
    cost: "cost",
    status: "status",
    confidence: "confidence",
    missingFields: "missing_fields",
    conflicts: "conflicts",
    maintenanceResult: "maintenance_result",
    erpPayload: "erp_payload",
    injectionResult: "injection_result",
    autoApprove: "auto_approve",
  };
  const sets: string[] = [];
  const values: unknown[] = [];
  for (const [key, column] of Object.entries(map)) {
    const value = patch[key as keyof typeof patch];
    if (value !== undefined) {
      sets.push(`${column} = ?`);
      if (key === "missingFields" || key === "conflicts" || key === "maintenanceResult" || key === "erpPayload" || key === "injectionResult") {
        values.push(json(value));
      } else if (key === "autoApprove") {
        values.push(value ? 1 : 0);
      } else {
        values.push(value);
      }
    }
  }
  if (!sets.length) return;
  sets.push("updated_at = ?");
  values.push(nowIso());
  values.push(id);
  db.prepare(`UPDATE orders SET ${sets.join(", ")} WHERE id = ?`).run(...values);
}

/* ────────────────────────────── Approvals ────────────────────────────── */

function mapApproval(row: Record<string, unknown>): Approval {
  return {
    id: String(row.id),
    type: String(row.type) as ApprovalType,
    orderId: row.order_id ? String(row.order_id) : null,
    agentId: row.agent_id ? String(row.agent_id) : null,
    payload: parseJson(row.payload, {}),
    risk: String(row.risk) as Approval["risk"],
    status: String(row.status) as ApprovalStatus,
    decidedBy: row.decided_by ? String(row.decided_by) : null,
    decidedAt: row.decided_at ? String(row.decided_at) : null,
    note: row.note ? String(row.note) : null,
    createdAt: String(row.created_at),
  };
}

export function getApprovals(status?: ApprovalStatus): Approval[] {
  const rows = status
    ? db.prepare("SELECT * FROM approvals WHERE status = ? ORDER BY created_at DESC").all(status)
    : db.prepare("SELECT * FROM approvals ORDER BY created_at DESC LIMIT 100").all();
  return rows.map((r) => mapApproval(r as Record<string, unknown>));
}

export function createApproval(input: {
  type: ApprovalType;
  orderId?: string | null;
  agentId?: string | null;
  payload: Record<string, unknown>;
  risk: Approval["risk"];
}): Approval {
  const approval: Approval = {
    id: newId("apr_"),
    type: input.type,
    orderId: input.orderId ?? null,
    agentId: input.agentId ?? null,
    payload: input.payload,
    risk: input.risk,
    status: "pending",
    decidedBy: null,
    decidedAt: null,
    note: null,
    createdAt: nowIso(),
  };
  db.prepare(
    "INSERT INTO approvals (id, type, order_id, agent_id, payload, risk, status, decided_by, decided_at, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    approval.id,
    approval.type,
    approval.orderId,
    approval.agentId,
    json(approval.payload),
    approval.risk,
    approval.status,
    approval.decidedBy,
    approval.decidedAt,
    approval.note,
    approval.createdAt,
  );
  return approval;
}

export function decideApproval(
  id: string,
  decision: "approved" | "rejected",
  note: string | null,
): Approval | null {
  const row = db.prepare("SELECT * FROM approvals WHERE id = ?").get(id);
  if (!row) return null;
  const approval = mapApproval(row as Record<string, unknown>);
  if (approval.status !== "pending") return approval;
  db.prepare(
    "UPDATE approvals SET status = ?, decided_by = ?, decided_at = ?, note = ? WHERE id = ?",
  ).run(decision, "human", nowIso(), note, id);
  if (approval.orderId) {
    if (approval.type === "order_review") {
      updateOrder(approval.orderId, {
        status: decision === "approved" ? "approved" : "needs_review",
      });
    } else if (approval.type === "erp_injection" && decision === "approved") {
      // اعتماد إعادة المحاولة بعد فشل الحقن.
      updateOrder(approval.orderId, { status: "approved" });
    }
  }
  addAudit("human", `approval_${decision}`, approval.type, {
    approvalId: id,
    orderId: approval.orderId,
    note,
  });
  return mapApproval(db.prepare("SELECT * FROM approvals WHERE id = ?").get(id) as Record<string, unknown>);
}

/* ────────────────────────────── Memory ────────────────────────────── */

function mapMemory(row: Record<string, unknown>): Memory {
  return {
    id: String(row.id),
    agentId: String(row.agent_id),
    kind: String(row.kind) as MemoryKind,
    content: String(row.content),
    importance: Number(row.importance ?? 5),
    embedding: parseJson<number[] | null>(row.embedding, null),
    orderId: row.order_id ? String(row.order_id) : null,
    createdAt: String(row.created_at),
    lastAccessedAt: row.last_accessed_at ? String(row.last_accessed_at) : null,
  };
}

export function addMemory(input: {
  agentId: string;
  kind: MemoryKind;
  content: string;
  importance?: number;
  orderId?: string | null;
  embedding?: number[] | null;
}): Memory {
  const memory: Memory = {
    id: newId("mem_"),
    agentId: input.agentId,
    kind: input.kind,
    content: input.content,
    importance: Math.max(1, Math.min(10, Math.round(input.importance ?? 5))),
    embedding: input.embedding ?? null,
    orderId: input.orderId ?? null,
    createdAt: nowIso(),
    lastAccessedAt: null,
  };
  db.prepare(
    "INSERT INTO memories (id, agent_id, kind, content, importance, embedding, order_id, created_at, last_accessed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(
    memory.id,
    memory.agentId,
    memory.kind,
    memory.content,
    memory.importance,
    memory.embedding ? json(memory.embedding) : null,
    memory.orderId,
    memory.createdAt,
    memory.lastAccessedAt,
  );
  return memory;
}

export function getMemories(agentId: string, limit = 40): Memory[] {
  return db
    .prepare("SELECT * FROM memories WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?")
    .all(agentId, limit)
    .map((r) => mapMemory(r as Record<string, unknown>));
}

/**
 * Lightweight retrieval: recency × importance × lexical relevance.
 * Embeddings can be added later without changing the interface.
 */
export function retrieveMemories(
  agentId: string,
  query: string,
  limit = 6,
): Memory[] {
  const rows = db
    .prepare("SELECT * FROM memories WHERE agent_id = ? ORDER BY created_at DESC LIMIT 500")
    .all(agentId)
    .map((r) => mapMemory(r as Record<string, unknown>));
  if (!rows.length) return [];
  const queryTokens = new Set(tokenize(query));
  const now = Date.now();
  const scored = rows.map((memory) => {
    const memTokens = tokenize(memory.content);
    let overlap = 0;
    for (const token of memTokens) if (queryTokens.has(token)) overlap++;
    const relevance = memTokens.length
      ? overlap / Math.sqrt(memTokens.length * Math.max(1, queryTokens.size))
      : 0;
    const hours = Math.max(0, (now - new Date(memory.createdAt).getTime()) / 36e5);
    const recency = Math.pow(0.995, hours);
    const importance = memory.importance / 10;
    return {
      memory,
      score: 0.5 * recency + 0.3 * importance + 0.2 * relevance,
    };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit).map((s) => s.memory);
  const touch = db.prepare("UPDATE memories SET last_accessed_at = ? WHERE id = ?");
  const nowIsoValue = nowIso();
  for (const memory of top) touch.run(nowIsoValue, memory.id);
  return top;
}

/* ────────────────────────────── Audit / Usage / Settings ────────────────────────────── */

export function addAudit(
  actor: string | null,
  action: string,
  target: string | null,
  details: Record<string, unknown> | null = null,
): void {
  db.prepare(
    "INSERT INTO audit_log (id, actor, action, target, details, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(newId("aud_"), actor, action, target, details ? json(details) : null, nowIso());
}

export function addUsage(input: {
  agentId?: string | null;
  model: string;
  promptTokens?: number;
  completionTokens?: number;
  costUsd?: number;
}): UsageRecord {
  const record: UsageRecord = {
    id: newId("use_"),
    agentId: input.agentId ?? null,
    model: input.model,
    promptTokens: input.promptTokens ?? 0,
    completionTokens: input.completionTokens ?? 0,
    costUsd: input.costUsd ?? 0,
    createdAt: nowIso(),
  };
  db.prepare(
    "INSERT INTO usage (id, agent_id, model, prompt_tokens, completion_tokens, cost_usd, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    record.id,
    record.agentId,
    record.model,
    record.promptTokens,
    record.completionTokens,
    record.costUsd,
    record.createdAt,
  );
  return record;
}

export function addAgentActivity(input: {
  agentId: string;
  type: string;
  title: string;
  description: string;
  meta?: Record<string, unknown>;
}): void {
  db.prepare(
    "INSERT INTO agent_activities_v2 (id, agent_id, zone, kind, summary, risk_level, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run(
    newId("act_"),
    input.agentId,
    "boardroom", // zone
    input.type,
    `${input.title}: ${input.description}`,
    "low",
    nowIso()
  );
}

export function getUsageToday(): { tokens: number; cost: number } {
  const today = todayKey();
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(prompt_tokens + completion_tokens), 0) AS tokens, COALESCE(SUM(cost_usd), 0) AS cost FROM usage WHERE substr(created_at, 1, 10) = ?",
    )
    .get(today) as { tokens: number; cost: number };
  return { tokens: Number(row.tokens ?? 0), cost: Number(row.cost ?? 0) };
}

export function getSetting(key: string): string | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string): void {
  db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
  ).run(key, value);
}

export function getBridgeToken(): string {
  const fromEnv = process.env.BRIDGE_TOKEN;
  if (fromEnv && fromEnv.trim() && fromEnv !== "change-me-to-a-long-random-string") {
    return fromEnv.trim();
  }
  const existing = getSetting("bridge_token");
  if (existing) return existing;
  const token = crypto.randomBytes(24).toString("hex");
  setSetting("bridge_token", token);
  return token;
}

/* ────────────────────────────── Bridge Jobs ────────────────────────────── */

function mapBridgeJob(row: Record<string, unknown>): BridgeJob {
  return {
    id: String(row.id),
    type: String(row.type) as BridgeJobType,
    status: String(row.status) as BridgeJob["status"],
    payload: parseJson(row.payload, {}),
    result: parseJson<Record<string, unknown> | null>(row.result, null),
    error: row.error ? String(row.error) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function getBridgeJob(id: string): BridgeJob | null {
  const row = db.prepare("SELECT * FROM bridge_jobs WHERE id = ?").get(id);
  return row ? mapBridgeJob(row as Record<string, unknown>) : null;
}

export function getPendingBridgeJobs(limit = 20): BridgeJob[] {
  return db
    .prepare("SELECT * FROM bridge_jobs WHERE status = 'pending' ORDER BY created_at ASC LIMIT ?")
    .all(limit)
    .map((r) => mapBridgeJob(r as Record<string, unknown>));
}

export function getBridgeJobs(type?: BridgeJobType, limit = 50): BridgeJob[] {
  const rows = type
    ? db
        .prepare(
          "SELECT * FROM bridge_jobs WHERE type = ? AND status IN ('pending','claimed') ORDER BY created_at ASC LIMIT ?",
        )
        .all(type, limit)
    : db.prepare("SELECT * FROM bridge_jobs ORDER BY created_at DESC LIMIT ?").all(limit);
  return rows.map((r) => mapBridgeJob(r as Record<string, unknown>));
}

export function createBridgeJob(
  type: BridgeJobType,
  payload: Record<string, unknown>,
): BridgeJob {
  const now = nowIso();
  const job: BridgeJob = {
    id: newId("job_"),
    type,
    status: "pending",
    payload,
    result: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  };
  db.prepare(
    "INSERT INTO bridge_jobs (id, type, status, payload, result, error, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).run(job.id, job.type, job.status, json(job.payload), null, null, job.createdAt, job.updatedAt);
  return job;
}

export function claimBridgeJob(id: string): BridgeJob | null {
  const result = db
    .prepare(
      "UPDATE bridge_jobs SET status = 'claimed', updated_at = ? WHERE id = ? AND status = 'pending'",
    )
    .run(nowIso(), id);
  if (result.changes === 0) return null;
  const row = db.prepare("SELECT * FROM bridge_jobs WHERE id = ?").get(id);
  return row ? mapBridgeJob(row as Record<string, unknown>) : null;
}

export function completeBridgeJob(
  id: string,
  result: Record<string, unknown> | null,
  error: string | null = null,
): BridgeJob | null {
  db.prepare(
    "UPDATE bridge_jobs SET status = ?, result = ?, error = ?, updated_at = ? WHERE id = ?",
  ).run(error ? "failed" : "done", result ? json(result) : null, error, nowIso(), id);
  const row = db.prepare("SELECT * FROM bridge_jobs WHERE id = ?").get(id);
  return row ? mapBridgeJob(row as Record<string, unknown>) : null;
}

/* ────────────────────────────── Stats / State ────────────────────────────── */

export function getStats(): OfficeState["stats"] {
  const today = todayKey();
  const count = (sql: string): number => {
    const row = db.prepare(sql).get(today) as { c: number } | undefined;
    return Number(row?.c ?? 0);
  };
  const usage = getUsageToday();
  return {
    ordersToday: count("SELECT COUNT(*) AS c FROM orders WHERE substr(created_at, 1, 10) = ?"),
    pendingApprovals: Number(
      (db.prepare("SELECT COUNT(*) AS c FROM approvals WHERE status = 'pending'").get() as { c: number }).c,
    ),
    injectedToday: count(
      "SELECT COUNT(*) AS c FROM orders WHERE status IN ('injected','verified') AND substr(updated_at, 1, 10) = ?",
    ),
    failedToday: count(
      "SELECT COUNT(*) AS c FROM orders WHERE status = 'failed' AND substr(updated_at, 1, 10) = ?",
    ),
    tokensToday: usage.tokens,
    costToday: usage.cost,
  };
}

export function getState(): OfficeState {
  return {
    agents: getAgents(),
    channels: getChannels(),
    orders: getOrders(80),
    approvals: getApprovals(),
    inbox: getInboxItems(40),
    tasks: getTasks(),
    bridgeJobs: getBridgeJobs(undefined, 30),
    stats: getStats(),
  };
}

/* ────────────────────────────── Seed ────────────────────────────── */

function ensureSeed(): void {
  const existing = db.prepare("SELECT COUNT(*) AS c FROM agents").get() as { c: number };
  if (existing.c > 0) return;

  const now = nowIso();
  const insertAgent = db.prepare(
    "INSERT INTO agents (id, name, role, title, avatar, color, persona, permissions, status, current_task, desk_x, desk_y, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'idle', NULL, ?, ?, ?)",
  );
  for (const persona of PERSONAS) {
    insertAgent.run(
      persona.id,
      persona.name,
      persona.role,
      persona.title,
      persona.avatar,
      persona.color,
      persona.persona,
      json(persona.permissions),
      persona.deskX,
      persona.deskY,
      now,
    );
  }

  const insertChannel = db.prepare(
    "INSERT INTO channels (id, type, name, participant_ids, created_at) VALUES (?, ?, ?, ?, ?)",
  );
  insertChannel.run("team", "team", "فريق المكتب", json([OPS_AGENT_ID, SULTAN_AGENT_ID]), now);
  insertChannel.run("dm:ops", "dm", "نور — مديرة العمليات", json([OPS_AGENT_ID]), now);
  insertChannel.run("dm:sultan", "dm", "خليفة — تشغيل السلطان", json([SULTAN_AGENT_ID]), now);

  addMessage(
    "team",
    "system",
    null,
    "تم تجهيز المكتب. الوكيلان جاهزان: نور لمديرية العمليات، وخليفة لتشغيل السلطان.",
    { kind: "office_ready" },
  );
  addMessage(
    "team",
    "agent",
    OPS_AGENT_ID,
    "أنا خليفة — مديرة العمليات. ابعتلي أي طلب أو مهمة، وأنا هفككها وأوزعها وأتابعها معاك. تقدر كمان تبدأ بلصق رسائل السلطان في الـ Inbox.",
    null,
  );
  addMessage(
    "team",
    "agent",
    SULTAN_AGENT_ID,
    "أنا خليفة — مساعد تشغيل السلطان. الصق رسائل الفنيين أو ارفع صور الملصقات، وأنا هستخرج البيانات وأجهز بطاقة الطلب وأراجع النواقص قبل الحقن.",
    null,
  );

  const sops: Array<{ agentId: string; content: string }> = [
    {
      agentId: SULTAN_AGENT_ID,
      content:
        "SOP الحقن: لا يُجهّز حقن ERP إلا بعد توفر رقم بلاغ CAS + سيريال + ماركة + موديل + حالة معتمدة. أي نقص = مراجعة بشرية.",
    },
    {
      agentId: SULTAN_AGENT_ID,
      content:
        "SOP التعارض: عند وجود رسالتين متعارضتين لا تحسم. اعرض التعارض، اذكر المصدرين، واطلب موافقة بشرية قبل أي حقن.",
    },
    {
      agentId: SULTAN_AGENT_ID,
      content:
        "SOP الملصقات: صورة الملصق تُرسل أولًا إلى تطبيق «مساعد الصيانة الذكي». لا تخمّن السيريال أو تاريخ الإنتاج يدويًا.",
    },
    {
      agentId: OPS_AGENT_ID,
      content:
        "SOP الملخص: الملخص اليومي يعتمد أرقام المكتب الفعلية فقط (طلبات، موافقات، محقون، فشل). لا أرقام تقديرية.",
    },
  ];
  for (const sop of sops) {
    addMemory({ agentId: sop.agentId, kind: "sop", content: sop.content, importance: 9 });
  }

  if (process.env.SEED_DEMO !== "false") {
    addInboxItem({
      source: "demo",
      rawText: `بيانات تجريبية — طلبان (يمكن حذفها من الـ Inbox)
---
رقم البلاغ: CAS1234567890
الاسم: محمد أحمد
التليفون: 01012345678
العنوان: 15 شارع النصر، مدينة نصر، القاهرة
الجهاز: تكييف
الماركة: كاريير
الموديل: 53KHS
السيريال: 1234567890
العطل: التكييف لا يبرد وصوت عالي
الفني: أحمد
---
رقم البلاغ: CAS0987654321
الاسم: سارة علي
التليفون: 01198765432
العنوان: 8 شارع الجيش، المهندسين، الجيزة
الجهاز: ثلاجة
الماركة: توشيبا
الموديل: GR-70
العطل: لا تبرد نهائيًا
`,
    });
  }

  addAudit("system", "seed", null, { agents: PERSONAS.length });
}

ensureSeed();
