import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import * as schema from './schema';
import { eq, desc, asc, and, or, sql } from 'drizzle-orm';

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

export async function updateAgent(id: string, data: Partial<schema.NewAgent>) {
  const now = new Date().toISOString();
  await db.update(schema.agents).set({ ...data, updatedAt: now }).where(eq(schema.agents.id, id));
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

export async function createMessage(data: schema.NewDiscussionMessage) {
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

export async function runMigrations() {
  // This will be called from a script
  const { migrate } = await import('drizzle-orm/libsql/migrator');
  await migrate(db, { migrationsFolder: './drizzle' });
}