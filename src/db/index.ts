import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';
import { eq, desc, asc, and, or, sql, max, isNull, gt } from 'drizzle-orm';
import crypto from 'node:crypto';
import type {
  MaintenanceResult,
  Order as OrderShape,
  OrderStatus,
} from '../lib/types';

const globalForDb = globalThis as unknown as {
  __drizzleClient?: ReturnType<typeof drizzle>;
};

function createDrizzleClient() {
  const url = process.env.DATABASE_URL || 'file:./data/office.db';
  const client = createClient({ url });
  return drizzle(client, { schema });
}

export const db = globalForDb.__drizzleClient ?? createDrizzleClient();

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__drizzleClient = db;
}

// ============================================
// Agents & Desks Helpers
// ============================================

export async function getAllAgents() {
  return db.select().from(schema.agents).orderBy(asc(schema.agents.createdAt));
}

export async function getAgentById(id: string) {
  const result = await db.select().from(schema.agents).where(eq(schema.agents.id, id)).limit(1);
  return result[0] ?? null;
}

export async function getAgentWithDesk(id: string) {
  const agent = await getAgentById(id);
  if (!agent) return null;
  const desk = await getDeskByAgentId(id);
  return { ...agent, desk };
}

export async function createAgent(data: schema.NewAgent) {
  const now = new Date().toISOString();
  const agent = { ...data, createdAt: now, updatedAt: now };
  await db.insert(schema.agents).values(agent);
  return agent;
}

export async function updateAgent(
  id: string,
  data: Partial<schema.NewAgent> & { currentTask?: string | null }
) {
  const now = new Date().toISOString();
  const { currentTask: _currentTask, ...patch } = data;
  await db.update(schema.agents).set({ ...patch, updatedAt: now }).where(eq(schema.agents.id, id));
  return getAgentById(id);
}

export async function updateAgentZone(id: string, zone: string) {
  return updateAgent(id, { zone });
}

export async function updateAgentStatus(id: string, status: string) {
  return updateAgent(id, { status });
}

export async function updateAgentEnergyMorale(id: string, energy: number, morale: number) {
  return updateAgent(id, { energy, morale });
}

export async function getAllDesks() {
  return db.select().from(schema.desks).orderBy(asc(schema.desks.createdAt));
}

export async function getDeskByAgentId(agentId: string) {
  const result = await db
    .select()
    .from(schema.desks)
    .where(eq(schema.desks.agentId, agentId))
    .limit(1);
  return result[0] ?? null;
}

export async function getDeskById(id: string) {
  const result = await db.select().from(schema.desks).where(eq(schema.desks.id, id)).limit(1);
  return result[0] ?? null;
}

export async function createDesk(data: schema.NewDesk) {
  const now = new Date().toISOString();
  const desk = { ...data, createdAt: now };
  await db.insert(schema.desks).values(desk);
  return desk;
}

export async function assignDeskToAgent(deskId: string, agentId: string) {
  await db
    .update(schema.desks)
    .set({ agentId, isOccupied: true })
    .where(eq(schema.desks.id, deskId));
  return getDeskById(deskId);
}

export async function createDeskForAgent(agentId: string, x: number, y: number) {
  const now = new Date().toISOString();
  const deskCount = (await getAllDesks()).length;
  const newDesk = {
    id: `desk-${deskCount + 1}`,
    label: `DESK-${String(deskCount + 1).padStart(2, '0')}`,
    agentId,
    x,
    y,
    isOccupied: true,
    createdAt: now,
  };
  await db.insert(schema.desks).values(newDesk);
  return newDesk;
}

// ============================================
// Discussions & Messages Helpers
// ============================================

export async function getAllDiscussions() {
  return db.select().from(schema.discussions).orderBy(desc(schema.discussions.createdAt));
}

export async function getDiscussionById(id: string) {
  const result = await db
    .select()
    .from(schema.discussions)
    .where(eq(schema.discussions.id, id))
    .limit(1);
  return result[0] ?? null;
}

export async function getDiscussionWithMessages(id: string) {
  const discussion = await getDiscussionById(id);
  if (!discussion) return null;
  const messages = await getMessagesByDiscussionId(id);
  return { ...discussion, messages };
}

export async function createDiscussion(data: schema.NewDiscussion) {
  const now = new Date().toISOString();
  const discussion = { ...data, createdAt: now, updatedAt: now };
  await db.insert(schema.discussions).values(discussion);
  return discussion;
}

export async function updateDiscussionPhase(id: string, phase: string, status?: string) {
  const now = new Date().toISOString();
  await db
    .update(schema.discussions)
    .set({ currentPhase: phase, status: status ?? 'open', updatedAt: now })
    .where(eq(schema.discussions.id, id));
  return getDiscussionById(id);
}

export async function getMessagesByDiscussionId(discussionId: string) {
  return db
    .select()
    .from(schema.discussionMessages)
    .where(eq(schema.discussionMessages.discussionId, discussionId))
    .orderBy(asc(schema.discussionMessages.createdAt));
}

export async function createDiscussionMessage(data: schema.NewDiscussionMessage) {
  const now = new Date().toISOString();
  const message = { ...data, createdAt: now };
  await db.insert(schema.discussionMessages).values(message);
  return message;
}

// ============================================
// Proposals Helpers
// ============================================

export async function getAllProposals() {
  return db.select().from(schema.proposals).orderBy(desc(schema.proposals.createdAt));
}

export async function getProposalById(id: string) {
  const result = await db.select().from(schema.proposals).where(eq(schema.proposals.id, id)).limit(1);
  return result[0] ?? null;
}

export async function getProposalsByDiscussionId(discussionId: string) {
  return db
    .select()
    .from(schema.proposals)
    .where(eq(schema.proposals.discussionId, discussionId))
    .orderBy(desc(schema.proposals.createdAt));
}

export async function createProposal(data: schema.NewProposal) {
  const now = new Date().toISOString();
  const proposal = { ...data, createdAt: now, updatedAt: now };
  await db.insert(schema.proposals).values(proposal);
  return proposal;
}

export async function updateProposalDecision(id: string, decisionStatus: string, saifNote?: string) {
  const now = new Date().toISOString();
  await db
    .update(schema.proposals)
    .set({ decisionStatus, saifNote, updatedAt: now })
    .where(eq(schema.proposals.id, id));
  return getProposalById(id);
}

// ============================================
// Activity Events Helpers
// ============================================

export async function getRecentEvents(limit = 50) {
  return db
    .select()
    .from(schema.activityEvents)
    .orderBy(desc(schema.activityEvents.createdAt))
    .limit(limit);
}

export async function getEventsByAgent(agentId: string, limit = 20) {
  return db
    .select()
    .from(schema.activityEvents)
    .where(eq(schema.activityEvents.agentId, agentId))
    .orderBy(desc(schema.activityEvents.createdAt))
    .limit(limit);
}

export async function createEvent(data: schema.NewActivityEvent) {
  const now = new Date().toISOString();
  const event = { ...data, createdAt: now };
  await db.insert(schema.activityEvents).values(event);
  return event;
}

// ============================================
// Migration runner
// ============================================

// ============================================
// Tasks Helpers
// ============================================

export async function getAllTasks() {
  return db.select().from(schema.tasksV2).orderBy(desc(schema.tasksV2.createdAt));
}

export async function getTaskById(id: string) {
  const result = await db.select().from(schema.tasksV2).where(eq(schema.tasksV2.id, id)).limit(1);
  return result[0] ?? null;
}

export async function getTasksByAssignee(assigneeId: string) {
  return db
    .select()
    .from(schema.tasksV2)
    .where(eq(schema.tasksV2.assigneeId, assigneeId))
    .orderBy(desc(schema.tasksV2.createdAt));
}

export async function getTasksByStatus(status: string) {
  return db
    .select()
    .from(schema.tasksV2)
    .where(eq(schema.tasksV2.status, status))
    .orderBy(desc(schema.tasksV2.createdAt));
}

export async function createTask(
  data: Omit<schema.NewTaskV2, 'id' | 'createdAt' | 'updatedAt' | 'completedAt'> & { id?: string }
) {
  const now = new Date().toISOString();
  const task = {
    id: data.id ?? `task_${crypto.randomUUID()}`,
    ...data,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };
  await db.transaction(async (tx) => {
    await tx.insert(schema.tasksV2).values(task);
    await tx.insert(schema.activityEvents).values({
      id: `evt-task-created-${task.id}`,
      agentId: null,
      eventType: 'task_created',
      zone: 'tasks',
      summary: `تم إنشاء المهمة: ${task.title}`,
      payloadJson: JSON.stringify({ taskId: task.id, assigneeId: task.assigneeId, status: task.status, priority: task.priority }),
      createdAt: now,
    }).onConflictDoNothing();
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-task-created-${task.id}`,
      eventType: 'task_created',
      payloadJson: JSON.stringify({ taskId: task.id, title: task.title, assigneeId: task.assigneeId, status: task.status, priority: task.priority }),
      correlationId: task.id,
      dedupeKey: `task-created:${task.id}`,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      processedAt: null,
    }).onConflictDoNothing();
  });
  return task;
}

export async function updateTask(id: string, data: Partial<schema.NewTaskV2>) {
  const current = await getTaskById(id);
  if (!current) return null;
  const now = new Date().toISOString();
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx.update(schema.tasksV2)
      .set({ ...data, updatedAt: now })
      .where(and(eq(schema.tasksV2.id, id), eq(schema.tasksV2.updatedAt, current.updatedAt)))
      .returning();
    if (!row) return null;
    const isDone = ['DONE', 'COMPLETED'].includes(String(row.status).toUpperCase());
    const wasDone = ['DONE', 'COMPLETED'].includes(String(current.status).toUpperCase());
    const eventType = isDone && !wasDone ? 'task_completed' : 'task_updated';
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-task-change-${id}-${now}`,
      eventType,
      payloadJson: JSON.stringify({ taskId: id, title: row.title, assigneeId: row.assigneeId, previousStatus: current.status, status: row.status }),
      correlationId: id,
      dedupeKey: `task-helper-change:${id}:${now}`,
      status: 'pending', attempts: 0, availableAt: now,
      leaseOwner: null, leaseExpiresAt: null, lastError: null,
      createdAt: now, updatedAt: now, processedAt: null,
    }).onConflictDoNothing();
    return row;
  });
  return updated ?? getTaskById(id);
}

export async function updateTaskStatus(id: string, status: string) {
  const current = await getTaskById(id);
  if (!current) return null;
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { status, updatedAt: now };
  if (status === 'DONE' || status === 'COMPLETED') patch.completedAt = now;
  else if (current.status === 'DONE' || current.status === 'COMPLETED') patch.completedAt = null;

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx.update(schema.tasksV2)
      .set(patch)
      .where(and(eq(schema.tasksV2.id, id), eq(schema.tasksV2.updatedAt, current.updatedAt)))
      .returning();
    if (!row) return null;
    const isDone = ['DONE', 'COMPLETED'].includes(String(row.status).toUpperCase());
    const wasDone = ['DONE', 'COMPLETED'].includes(String(current.status).toUpperCase());
    const eventType = isDone && !wasDone ? 'task_completed' : 'task_updated';
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-task-status-${id}-${now}`,
      eventType,
      payloadJson: JSON.stringify({ taskId: id, title: row.title, assigneeId: row.assigneeId, previousStatus: current.status, status: row.status }),
      correlationId: id,
      dedupeKey: `task-helper-status:${id}:${now}`,
      status: 'pending', attempts: 0, availableAt: now,
      leaseOwner: null, leaseExpiresAt: null, lastError: null,
      createdAt: now, updatedAt: now, processedAt: null,
    }).onConflictDoNothing();
    return row;
  });
  return updated ?? getTaskById(id);
}

export async function deleteTask(id: string) {
  await db.delete(schema.tasksV2).where(eq(schema.tasksV2.id, id));
}

// ============================================
// Channels & Messages Helpers
// ============================================

export async function getAllChannels() {
  return db.select().from(schema.channelsV2).orderBy(asc(schema.channelsV2.createdAt));
}

export async function getChannelById(id: string) {
  const result = await db.select().from(schema.channelsV2).where(eq(schema.channelsV2.id, id)).limit(1);
  return result[0] ?? null;
}

export async function createChannel(data: schema.NewChannelV2) {
  const now = new Date().toISOString();
  const channel = { ...data, createdAt: now };
  await db.insert(schema.channelsV2).values(channel);
  return channel;
}

export async function getMessagesByChannel(channelId: string, limit = 60) {
  return db
    .select()
    .from(schema.messagesV2)
    .where(eq(schema.messagesV2.channelId, channelId))
    .orderBy(desc(schema.messagesV2.createdAt), desc(schema.messagesV2.seq), desc(schema.messagesV2.id))
    .limit(limit);
}

export async function createMessage(data: schema.NewMessageV2) {
  const now = new Date().toISOString();
  return db.transaction(async (tx) => {
    const [sequence] = await tx.select({ maxSeq: max(schema.messagesV2.seq) })
      .from(schema.messagesV2)
      .where(eq(schema.messagesV2.channelId, data.channelId));
    const [message] = await tx.insert(schema.messagesV2).values({
      ...data,
      seq: data.seq ?? (sequence?.maxSeq ?? 0) + 1,
      createdAt: now,
    }).returning();
    return message;
  });
}

// ============================================
// Inbox Helpers
// ============================================

export async function getInboxItems(limit = 60) {
  return db
    .select()
    .from(schema.inboxItemsV2)
    .orderBy(desc(schema.inboxItemsV2.createdAt))
    .limit(limit);
}

export async function getInboxItemById(id: string) {
  const result = await db.select().from(schema.inboxItemsV2).where(eq(schema.inboxItemsV2.id, id)).limit(1);
  return result[0] ?? null;
}

export async function createInboxItem(data: schema.NewInboxItemV2) {
  const now = new Date().toISOString();
  const item = { ...data, createdAt: now };
  await db.transaction(async (tx) => {
    await tx.insert(schema.inboxItemsV2).values(item);
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-inbox-${item.id}`,
      eventType: 'inbox_item_new',
      payloadJson: JSON.stringify({ inboxId: item.id, source: item.source }),
      correlationId: item.id,
      dedupeKey: `inbox-item-new:${item.id}`,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      processedAt: null,
    }).onConflictDoNothing();
  });
  return item;
}

export async function addInboxItem(data: {
  source: string;
  rawText?: string | null;
  attachments?: unknown;
  structured?: unknown;
  bestSerialImage?: unknown;
  id?: string;
}) {
  const now = new Date().toISOString();
  const id = data.id || `inbox_${crypto.randomUUID()}`;
  const item = {
    id,
    source: data.source,
    rawText: data.rawText ?? null,
    attachments: typeof data.attachments === 'string' ? data.attachments : JSON.stringify(data.attachments ?? []),
    structured: typeof data.structured === 'string' ? data.structured : JSON.stringify(data.structured ?? []),
    bestSerialImage:
      data.bestSerialImage == null
        ? null
        : typeof data.bestSerialImage === 'string'
          ? data.bestSerialImage
          : JSON.stringify(data.bestSerialImage),
    status: 'new',
    error: null,
    createdAt: now,
    processedAt: null,
  };
  await db.transaction(async (tx) => {
    await tx.insert(schema.inboxItemsV2).values(item);
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-inbox-${id}`,
      eventType: 'inbox_item_new',
      payloadJson: JSON.stringify({ inboxId: id, source: item.source }),
      correlationId: id,
      dedupeKey: `inbox-item-new:${id}`,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      processedAt: null,
    }).onConflictDoNothing();
  });
  return item;
}

export async function updateInboxItem(id: string, data: Partial<schema.NewInboxItemV2>) {
  await db.update(schema.inboxItemsV2).set(data).where(eq(schema.inboxItemsV2.id, id));
  return getInboxItemById(id);
}

// ============================================
// Orders Helpers
// ============================================

type OrderRow = typeof schema.ordersV2.$inferSelect;

function parseJsonValue<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function mapOrderRow(row: OrderRow): OrderShape {
  return {
    ...row,
    status: row.status as OrderStatus,
    missingFields: parseJsonValue<string[]>(row.missingFields, []),
    conflicts: parseJsonValue<string[]>(row.conflicts, []),
    maintenanceResult: parseJsonValue<MaintenanceResult | null>(row.maintenanceResult, null),
    erpPayload: parseJsonValue<Record<string, unknown> | null>(row.erpPayload, null),
    injectionResult: parseJsonValue<Record<string, unknown> | null>(row.injectionResult, null),
  };
}

export async function getAllOrders(limit = 100) {
  const rows = await db
    .select()
    .from(schema.ordersV2)
    .orderBy(desc(schema.ordersV2.createdAt))
    .limit(limit);
  return rows.map(mapOrderRow);
}

export async function getOrderById(id: string) {
  const result = await db.select().from(schema.ordersV2).where(eq(schema.ordersV2.id, id)).limit(1);
  return result[0] ? mapOrderRow(result[0]) : null;
}

export async function getOrderBySerial(serial: string) {
  const result = await db
    .select()
    .from(schema.ordersV2)
    .where(eq(schema.ordersV2.serial, serial))
    .orderBy(desc(schema.ordersV2.createdAt))
    .limit(1);
  return result[0] ? mapOrderRow(result[0]) : null;
}

function toJsonText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

type OrderInput = Omit<
  Partial<schema.NewOrderV2>,
  'missingFields' | 'conflicts' | 'erpPayload' | 'injectionResult' | 'maintenanceResult'
> & {
  missingFields?: unknown;
  conflicts?: unknown;
  erpPayload?: unknown;
  injectionResult?: unknown;
  maintenanceResult?: unknown;
};

export async function createOrder(data: OrderInput) {
  const now = new Date().toISOString();
  const order = {
    ...data,
    id: data.id ?? `ord_${crypto.randomUUID()}`,
    missingFields: toJsonText(data.missingFields) ?? '[]',
    conflicts: toJsonText(data.conflicts) ?? '[]',
    erpPayload: toJsonText(data.erpPayload),
    injectionResult: toJsonText(data.injectionResult),
    maintenanceResult: toJsonText(data.maintenanceResult),
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.ordersV2).values(order);
  return order;
}

export async function updateOrder(id: string, data: OrderInput) {
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = {
    ...data,
    missingFields:
      data.missingFields !== undefined ? toJsonText(data.missingFields) ?? '[]' : undefined,
    conflicts: data.conflicts !== undefined ? toJsonText(data.conflicts) ?? '[]' : undefined,
    erpPayload: data.erpPayload !== undefined ? toJsonText(data.erpPayload) : undefined,
    injectionResult:
      data.injectionResult !== undefined ? toJsonText(data.injectionResult) : undefined,
    maintenanceResult:
      data.maintenanceResult !== undefined ? toJsonText(data.maintenanceResult) : undefined,
    updatedAt: now,
  };
  for (const key of Object.keys(patch)) {
    if (patch[key] === undefined) delete patch[key];
  }
  await db.update(schema.ordersV2).set(patch).where(eq(schema.ordersV2.id, id));
  return getOrderById(id);
}

// ============================================
// Approvals Helpers
// ============================================

export async function getApprovals(status?: string) {
  if (status) {
    return db
      .select()
      .from(schema.approvalsV2)
      .where(eq(schema.approvalsV2.status, status))
      .orderBy(desc(schema.approvalsV2.createdAt));
  }
  return db.select().from(schema.approvalsV2).orderBy(desc(schema.approvalsV2.createdAt)).limit(100);
}

export async function getApprovalById(id: string) {
  const result = await db.select().from(schema.approvalsV2).where(eq(schema.approvalsV2.id, id)).limit(1);
  return result[0] ?? null;
}

const APPROVAL_RISK_RANK: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };
const APPROVAL_MINIMUM_RISK: Record<string, string> = { order_review: 'medium', erp_injection: 'high' };

const APPROVAL_TTL_MS: Record<string, number> = {
  low: 7 * 24 * 60 * 60 * 1000,
  medium: 72 * 60 * 60 * 1000,
  high: 24 * 60 * 60 * 1000,
  critical: 4 * 60 * 60 * 1000,
};

function resolveApprovalExpiry(approval: { createdAt: string; risk: string; expiresAt: string | null }) {
  if (approval.expiresAt) return approval.expiresAt;
  const ttl = APPROVAL_TTL_MS[approval.risk];
  const createdAt = Date.parse(approval.createdAt);
  if (!ttl || !Number.isFinite(createdAt)) return new Date(0).toISOString();
  return new Date(createdAt + ttl).toISOString();
}

export async function createApproval(
  data: Omit<Partial<schema.NewApprovalV2>, 'payload'> & { payload?: unknown }
) {
  const now = new Date().toISOString();
  const requestedRisk = data.risk ?? 'medium';
  if (!(requestedRisk in APPROVAL_RISK_RANK)) throw new Error('INVALID_APPROVAL_RISK');
  const minimumRisk = APPROVAL_MINIMUM_RISK[data.type ?? ''] ?? 'medium';
  const risk = APPROVAL_RISK_RANK[requestedRisk] < APPROVAL_RISK_RANK[minimumRisk] ? minimumRisk : requestedRisk;
  const ttl = APPROVAL_TTL_MS[risk];
  const maximumExpiry = Date.parse(now) + ttl;
  const requestedExpiry = data.expiresAt ? Date.parse(data.expiresAt) : maximumExpiry;
  if (!Number.isFinite(requestedExpiry) || requestedExpiry <= Date.parse(now)) {
    throw new Error('INVALID_APPROVAL_EXPIRY');
  }
  if (requestedExpiry > maximumExpiry) {
    throw new Error('APPROVAL_EXPIRY_EXCEEDS_RISK_TTL');
  }
  const expiresAt = new Date(requestedExpiry).toISOString();
  const approval = {
    ...data,
    id: data.id ?? `apr_${crypto.randomUUID()}`,
    risk,
    expiresAt,
    payload: toJsonText(data.payload) ?? '{}',
    createdAt: now,
  };
  await db.insert(schema.approvalsV2).values(approval as schema.NewApprovalV2);
  return approval;
}

export async function updateApproval(
  id: string,
  data: Pick<Partial<schema.NewApprovalV2>, 'payload'>,
) {
  // Metadata updates cannot alter the decision state, risk classification, or expiry.
  await db.update(schema.approvalsV2)
    .set({ payload: data.payload })
    .where(and(eq(schema.approvalsV2.id, id), eq(schema.approvalsV2.status, 'pending')));
  return getApprovalById(id);
}

export async function expireApproval(id: string) {
  const now = new Date().toISOString();
  return db.transaction(async (tx) => {
    const [current] = await tx.select().from(schema.approvalsV2)
      .where(eq(schema.approvalsV2.id, id)).limit(1);
    if (!current || current.status !== 'pending') return false;
    if (Date.parse(resolveApprovalExpiry(current)) > Date.parse(now)) return false;

    const [row] = await tx.update(schema.approvalsV2)
      .set({ status: 'expired', decidedBy: 'system:expiry', decidedAt: now, note: current.note ?? 'Approval expired' })
      .where(and(eq(schema.approvalsV2.id, id), eq(schema.approvalsV2.status, 'pending')))
      .returning({ id: schema.approvalsV2.id });
    if (!row) return false;

    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-approval-${id}-expired`,
      eventType: 'approval_expired',
      payloadJson: JSON.stringify({ approvalId: id, risk: current.risk }),
      correlationId: id,
      dedupeKey: `approval-expired:${id}`,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      processedAt: null,
    }).onConflictDoNothing();
    return true;
  });
}

export async function decideApproval(id: string, decision: 'approved' | 'rejected', decidedBy: string, note?: string) {
  const now = new Date().toISOString();
  const updated = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(schema.approvalsV2)
      .where(eq(schema.approvalsV2.id, id)).limit(1);
    if (!current || current.status !== 'pending') return false;

    if (Date.parse(resolveApprovalExpiry(current)) <= Date.parse(now)) {
      const [expired] = await tx.update(schema.approvalsV2)
        .set({ status: 'expired', decidedBy: 'system:expiry', decidedAt: now, note: current.note ?? 'Approval expired' })
        .where(and(eq(schema.approvalsV2.id, id), eq(schema.approvalsV2.status, 'pending')))
        .returning({ id: schema.approvalsV2.id });
      if (expired) {
        await tx.insert(schema.runtimeEventsV2).values({
          id: `runtime-approval-${id}-expired`,
          eventType: 'approval_expired',
          payloadJson: JSON.stringify({ approvalId: id, risk: current.risk }),
          correlationId: id,
          dedupeKey: `approval-expired:${id}`,
          status: 'pending',
          attempts: 0,
          availableAt: now,
          leaseOwner: null,
          leaseExpiresAt: null,
          lastError: null,
          createdAt: now,
          updatedAt: now,
          processedAt: null,
        }).onConflictDoNothing();
      }
      return false;
    }

    const [row] = await tx.update(schema.approvalsV2)
      .set({ status: decision, decidedBy, decidedAt: now, note: note ?? null })
      .where(and(
        eq(schema.approvalsV2.id, id),
        eq(schema.approvalsV2.status, 'pending'),
        or(isNull(schema.approvalsV2.expiresAt), gt(schema.approvalsV2.expiresAt, now)),
      ))
      .returning({ id: schema.approvalsV2.id });
    if (!row) return false;
    await tx.insert(schema.runtimeEventsV2).values({
      id: `runtime-approval-${id}-${decision}`,
      eventType: 'approval_decided',
      payloadJson: JSON.stringify({ approvalId: id, decisionStatus: decision, decidedBy, note: note ?? null }),
      correlationId: id,
      dedupeKey: `approval-decision:${id}:${decision}`,
      status: 'pending',
      attempts: 0,
      availableAt: now,
      leaseOwner: null,
      leaseExpiresAt: null,
      lastError: null,
      createdAt: now,
      updatedAt: now,
      processedAt: null,
    }).onConflictDoNothing();
    return true;
  });
  return updated ? getApprovalById(id) : null;
}

// ============================================
// Memories Helpers
// ============================================

export async function getMemories(agentId: string, limit = 40) {
  const now = new Date().toISOString();
  return db
    .select()
    .from(schema.memoriesV2)
    .where(and(
      eq(schema.memoriesV2.agentId, agentId),
      isNull(schema.memoriesV2.deletedAt),
      or(isNull(schema.memoriesV2.expiresAt), gt(schema.memoriesV2.expiresAt, now)),
    ))
    .orderBy(desc(schema.memoriesV2.importance), desc(schema.memoriesV2.updatedAt))
    .limit(limit);
}

export async function createMemory(data: schema.NewMemoryV2) {
  const now = new Date().toISOString();
  const memory = { ...data, createdAt: now, updatedAt: data.updatedAt || now };
  const [created] = await db.insert(schema.memoriesV2).values(memory).returning();
  return created ?? memory;
}

export async function updateMemoryAccess(id: string) {
  const now = new Date().toISOString();
  await db.update(schema.memoriesV2).set({ lastAccessedAt: now }).where(eq(schema.memoriesV2.id, id));
}

// ============================================
// Audit Log Helpers
// ============================================

const AUDIT_CHAIN_GENESIS = crypto
  .createHash('sha256')
  .update('my-team-office:audit-chain:v1:genesis')
  .digest('hex');

type AuditInput = Omit<schema.NewAuditLogV2, 'id' | 'createdAt' | 'chainSequence' | 'previousHash' | 'entryHash'> & { id?: string };

function hashAuditEntry(entry: {
  id: string;
  actor: string | null;
  action: string;
  target: string | null;
  details: string | null;
  createdAt: string;
  chainSequence: number;
  previousHash: string;
}) {
  const canonical = JSON.stringify([
    'my-team-office:audit-chain:v1',
    entry.chainSequence,
    entry.id,
    entry.actor,
    entry.action,
    entry.target,
    entry.details,
    entry.createdAt,
    entry.previousHash,
  ]);
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

/**
 * The only supported audit write path. A unique previous_hash index prevents
 * concurrent writers from silently creating two successors to the same head.
 */
export async function appendAuditRecord(data: AuditInput) {
  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await db.transaction(async (tx) => {
        const [head] = await tx.select({
          chainSequence: schema.auditLogV2.chainSequence,
          entryHash: schema.auditLogV2.entryHash,
        })
          .from(schema.auditLogV2)
          .where(sql`${schema.auditLogV2.chainSequence} IS NOT NULL`)
          .orderBy(desc(schema.auditLogV2.chainSequence))
          .limit(1);

        const chainSequence = (head?.chainSequence ?? 0) + 1;
        const previousHash = head?.entryHash ?? AUDIT_CHAIN_GENESIS;
        const entry = {
          ...data,
          id: data.id ?? `aud_${crypto.randomUUID()}`,
          actor: data.actor ?? null,
          target: data.target ?? null,
          details: data.details ?? null,
          createdAt: now,
          chainSequence,
          previousHash,
          entryHash: '',
        };
        entry.entryHash = hashAuditEntry(entry);
        await tx.insert(schema.auditLogV2).values(entry);
        return entry;
      });
    } catch (error) {
      const message = String(error);
      const predecessorConflict = /UNIQUE constraint failed: audit_log_v2\.(previous_hash|chain_sequence)/i.test(message);
      if (!predecessorConflict || attempt === 2) throw error;
    }
  }
  throw new Error('AUDIT_CHAIN_APPEND_RETRY_EXHAUSTED');
}

export async function addAuditLog(data: AuditInput) {
  return appendAuditRecord(data);
}

export async function verifyAuditChain() {
  const rows = await db.select().from(schema.auditLogV2)
    .where(sql`${schema.auditLogV2.chainSequence} IS NOT NULL`)
    .orderBy(asc(schema.auditLogV2.chainSequence));

  let expectedPreviousHash = AUDIT_CHAIN_GENESIS;
  let expectedSequence = 1;
  for (const row of rows) {
    if (row.chainSequence !== expectedSequence) {
      return { valid: false as const, checked: expectedSequence - 1, reason: 'SEQUENCE_GAP' as const, failedAt: row.id };
    }
    if (row.previousHash !== expectedPreviousHash) {
      return { valid: false as const, checked: expectedSequence - 1, reason: 'PREVIOUS_HASH_MISMATCH' as const, failedAt: row.id };
    }
    const expectedHash = hashAuditEntry({
      id: row.id,
      actor: row.actor,
      action: row.action,
      target: row.target,
      details: row.details,
      createdAt: row.createdAt,
      chainSequence: row.chainSequence,
      previousHash: row.previousHash,
    });
    if (row.entryHash !== expectedHash) {
      return { valid: false as const, checked: expectedSequence - 1, reason: 'ENTRY_HASH_MISMATCH' as const, failedAt: row.id };
    }
    expectedPreviousHash = row.entryHash;
    expectedSequence += 1;
  }

  return { valid: true as const, checked: rows.length, headHash: expectedPreviousHash };
}

export async function getAuditLog(limit = 100) {
  return db
    .select()
    .from(schema.auditLogV2)
    .orderBy(desc(schema.auditLogV2.createdAt))
    .limit(limit);
}

// ============================================
// Usage Helpers
// ============================================

export async function addUsage(
  data: Omit<schema.NewUsageV2, 'id' | 'createdAt' | 'promptTokens' | 'completionTokens' | 'costUsd'> & {
    id?: string;
    promptTokens?: number;
    completionTokens?: number;
    costUsd?: number;
  }
) {
  const now = new Date().toISOString();
  const usage = {
    id: data.id ?? `usage_${crypto.randomUUID()}`,
    agentId: data.agentId ?? null,
    model: data.model,
    promptTokens: data.promptTokens ?? 0,
    completionTokens: data.completionTokens ?? 0,
    costUsd: data.costUsd ?? 0,
    createdAt: now,
  };
  await db.insert(schema.usageV2).values(usage);
  return usage;
}

export async function getUsageToday() {
  const today = new Date().toISOString().split('T')[0];
  const result = await db
    .select({
      tokens: sql<number>`COALESCE(SUM(${schema.usageV2.promptTokens} + ${schema.usageV2.completionTokens}), 0)`,
      cost: sql<number>`COALESCE(SUM(${schema.usageV2.costUsd}), 0)`,
    })
    .from(schema.usageV2)
    .where(sql`substr(${schema.usageV2.createdAt}, 1, 10) = ${today}`);
  return { tokens: Number(result[0]?.tokens ?? 0), cost: Number(result[0]?.cost ?? 0) };
}

// ============================================
// Settings Helpers
// ============================================

export async function getSetting(key: string) {
  const result = await db.select().from(schema.settingsV2).where(eq(schema.settingsV2.key, key)).limit(1);
  return result[0]?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  await db
    .insert(schema.settingsV2)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.settingsV2.key, set: { value } });
}

export async function getBridgeToken() {
  const fromEnv = process.env.BRIDGE_TOKEN;
  if (fromEnv && fromEnv.trim() && fromEnv !== 'change-me-to-a-long-random-string') {
    return fromEnv.trim();
  }
  const existing = await getSetting('bridge_token');
  if (existing) return existing;
  const crypto = await import('node:crypto');
  const token = crypto.randomBytes(24).toString('hex');
  await setSetting('bridge_token', token);
  return token;
}

// ============================================
// Bridge Jobs Helpers
// ============================================

export async function getBridgeJobs(type?: string, limit = 50) {
  if (type) {
    return db
      .select()
      .from(schema.bridgeJobsV2)
      .where(eq(schema.bridgeJobsV2.type, type))
      .orderBy(desc(schema.bridgeJobsV2.createdAt))
      .limit(limit);
  }
  return db.select().from(schema.bridgeJobsV2).orderBy(desc(schema.bridgeJobsV2.createdAt)).limit(limit);
}

export async function getPendingBridgeJobs(limit = 20) {
  return db
    .select()
    .from(schema.bridgeJobsV2)
    .where(sql`${schema.bridgeJobsV2.status} IN ('pending', 'claimed')`)
    .orderBy(asc(schema.bridgeJobsV2.createdAt))
    .limit(limit);
}

export async function getBridgeJobById(id: string) {
  const result = await db.select().from(schema.bridgeJobsV2).where(eq(schema.bridgeJobsV2.id, id)).limit(1);
  return result[0] ?? null;
}

export async function createBridgeJob(type: string, payload: Record<string, unknown>) {
  const now = new Date().toISOString();
  const job = {
    id: `job_${crypto.randomUUID()}`,
    type,
    status: 'pending',
    payload: JSON.stringify(payload),
    result: null,
    error: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.insert(schema.bridgeJobsV2).values(job);
  return job;
}

export async function claimBridgeJob(id: string) {
  const now = new Date().toISOString();
  const claimed = await db
    .update(schema.bridgeJobsV2)
    .set({ status: 'claimed', updatedAt: now })
    .where(and(eq(schema.bridgeJobsV2.id, id), eq(schema.bridgeJobsV2.status, 'pending')))
    .returning();
  return claimed[0] ?? null;
}

export async function completeBridgeJob(id: string, resultData: Record<string, unknown> | null, error?: string | null) {
  const now = new Date().toISOString();
  const [completed] = await db
    .update(schema.bridgeJobsV2)
    .set({
      status: error ? 'failed' : 'done',
      result: resultData ? JSON.stringify(resultData) : null,
      error: error ?? null,
      updatedAt: now,
    })
    .where(and(
      eq(schema.bridgeJobsV2.id, id),
      eq(schema.bridgeJobsV2.status, 'claimed'),
    ))
    .returning();
  return completed ?? null;
}

// ============================================
// State Helpers
// ============================================

export async function getState() {
  const [agents, channels, orders, approvals, inbox, tasks, bridgeJobs, stats] = await Promise.all([
    db.select().from(schema.agents).orderBy(asc(schema.agents.createdAt)),
    db.select().from(schema.channelsV2).orderBy(asc(schema.channelsV2.createdAt)),
    db.select().from(schema.ordersV2).orderBy(desc(schema.ordersV2.createdAt)).limit(80),
    db.select().from(schema.approvalsV2).orderBy(desc(schema.approvalsV2.createdAt)).limit(100),
    db.select().from(schema.inboxItemsV2).orderBy(desc(schema.inboxItemsV2.createdAt)).limit(40),
    db.select().from(schema.tasksV2).orderBy(desc(schema.tasksV2.createdAt)).limit(100),
    db.select().from(schema.bridgeJobsV2).orderBy(desc(schema.bridgeJobsV2.createdAt)).limit(30),
    getUsageToday(),
  ]);

  return {
    agents,
    channels,
    orders,
    approvals,
    inbox,
    tasks,
    bridgeJobs,
    stats: {
      tokensToday: stats.tokens,
      costToday: stats.cost,
    },
  };
}

// ============================================
// Windows Helpers
// ============================================

export async function getWindowsByUser(userId: string) {
  return db
    .select()
    .from(schema.windowsV2)
    .where(eq(schema.windowsV2.userId, userId))
    .orderBy(asc(schema.windowsV2.createdAt));
}

export async function getWindowById(id: string, userId: string) {
  const result = await db
    .select()
    .from(schema.windowsV2)
    .where(and(eq(schema.windowsV2.id, id), eq(schema.windowsV2.userId, userId)))
    .limit(1);
  return result[0] ?? null;
}

export async function upsertWindow(data: schema.NewWindowV2) {
  const now = new Date().toISOString();
  const existingById = await db
    .select()
    .from(schema.windowsV2)
    .where(eq(schema.windowsV2.id, data.id))
    .limit(1);

  if (existingById[0]) {
    // A window ID is globally unique. Never let an upsert transfer ownership.
    if (existingById[0].userId !== data.userId) return null;

    const { id, userId } = data;
    const patch = {
      type: data.type,
      title: data.title,
      bounds: data.bounds,
      state: data.state,
      metadata: data.metadata,
    };
    await db
      .update(schema.windowsV2)
      .set({ ...patch, updatedAt: now })
      .where(and(eq(schema.windowsV2.id, id), eq(schema.windowsV2.userId, userId)));
    return getWindowById(id, userId);
  }

  await db.insert(schema.windowsV2).values({
    ...data,
    createdAt: data.createdAt || now,
    updatedAt: now,
  });
  return getWindowById(data.id, data.userId);
}

export async function updateWindow(id: string, userId: string, data: Partial<schema.NewWindowV2>) {
  const now = new Date().toISOString();
  await db
    .update(schema.windowsV2)
    .set({ ...data, updatedAt: now })
    .where(and(eq(schema.windowsV2.id, id), eq(schema.windowsV2.userId, userId)));
  return getWindowById(id, userId);
}

export async function closeWindow(id: string, userId: string) {
  return updateWindow(id, userId, { state: 'closed' });
}

// ============================================
// Legacy-compatible compatibility helpers (async)
// These names mirror the previous synchronous data layer so callers can
// migrate with a simple import swap + await, without behavioural changes.
// ============================================

export function nowIso(): string {
  return new Date().toISOString();
}

export async function getAgents() {
  return getAllAgents();
}

export async function getAgent(id: string) {
  return getAgentById(id);
}

export async function getChannels() {
  return getAllChannels();
}

export async function getMessages(channelId: string, limit = 60) {
  const rows = await getMessagesByChannel(channelId, limit);
  return [...rows].reverse();
}

export async function addMessage(
  channelId: string,
  senderType: string,
  senderId: string | null,
  content: string,
  meta: Record<string, unknown> | null = null
) {
  const now = nowIso();
  const message = {
    id: `msg_${crypto.randomUUID()}`,
    channelId,
    senderType,
    senderId,
    content,
    meta: meta ? JSON.stringify(meta) : null,
    createdAt: now,
  };
  await db.insert(schema.messagesV2).values(message);
  return { ...message, meta };
}

export async function getTasks() {
  return getAllTasks();
}

export async function getOrders(limit = 100) {
  return getAllOrders(limit);
}

export async function getOrder(id: string) {
  return getOrderById(id);
}

export async function getInboxItem(id: string) {
  return getInboxItemById(id);
}

export async function addMemory(input: {
  agentId: string;
  kind: string;
  content: string;
  importance?: number;
  orderId?: string | null;
  embedding?: number[] | null;
}) {
  const now = nowIso();
  const memory = {
    id: `mem_${crypto.randomUUID()}`,
    agentId: input.agentId,
    kind: input.kind,
    content: input.content,
    importance: Math.max(1, Math.min(10, Math.round(input.importance ?? 5))),
    embedding: input.embedding ? JSON.stringify(input.embedding) : null,
    orderId: input.orderId ?? null,
    createdAt: now,
    lastAccessedAt: null,
  };
  await db.insert(schema.memoriesV2).values(memory);
  return memory;
}

export async function retrieveMemories(agentId: string, query: string, limit = 6) {
  const rows = await getMemories(agentId, 500);
  if (!rows.length) return [];
  const tokenize = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 1);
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
    return { memory, score: 0.5 * recency + 0.3 * importance + 0.2 * relevance };
  });
  scored.sort((a, b) => b.score - a.score);
  const top = scored.slice(0, limit).map((s) => s.memory);
  const nowValue = nowIso();
  for (const memory of top) {
    await db
      .update(schema.memoriesV2)
      .set({ lastAccessedAt: nowValue })
      .where(eq(schema.memoriesV2.id, memory.id));
  }
  return top;
}

export async function addAudit(
  actor: string | null,
  action: string,
  target: string | null,
  details: Record<string, unknown> | null = null
) {
  return appendAuditRecord({
    actor,
    action,
    target,
    details: details ? JSON.stringify(details) : null,
  });
}

export async function getStats() {
  const today = nowIso().split('T')[0];
  const count = async (query: ReturnType<typeof sql>) => {
    const result = await db.select({ c: sql<number>`COUNT(*)` }).from(schema.ordersV2).where(query);
    return Number(result[0]?.c ?? 0);
  };
  const usage = await getUsageToday();
  const ordersToday = await count(sql`substr(${schema.ordersV2.createdAt}, 1, 10) = ${today}`);
  const injectedToday = await count(
    sql`${schema.ordersV2.status} IN ('injected','verified') AND substr(${schema.ordersV2.updatedAt}, 1, 10) = ${today}`
  );
  const failedToday = await count(
    sql`${schema.ordersV2.status} = 'failed' AND substr(${schema.ordersV2.updatedAt}, 1, 10) = ${today}`
  );
  const pending = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(schema.approvalsV2)
    .where(eq(schema.approvalsV2.status, 'pending'));
  return {
    ordersToday,
    pendingApprovals: Number(pending[0]?.c ?? 0),
    injectedToday,
    failedToday,
    tokensToday: usage.tokens,
    costToday: usage.cost,
  };
}